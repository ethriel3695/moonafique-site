import { createHash } from "node:crypto";
import { boiseMonth } from "./calendar";
import { clubIds } from "./tiers";
import { rollingMembershipsConfigured } from "./rolling-enrollment";
import { Resend } from "resend";
import type { Pool } from "pg";
import { one, transaction } from "./db";
import { ClubError, type Mode } from "./model";
import { appOrigin } from "./stripe-gateway";
function parseCutoff(value: string | undefined) {
  if (!value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value))
    return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) &&
    date.toISOString().replace(".000Z", "Z") === value
    ? date
    : null;
}

export function purchaseReceiptCutoff() {
  return parseCutoff(process.env.GRIM_CUSTOMER_PURCHASE_EMAILS_FROM);
}

export function aceoPurchaseEmailCutoff() {
  const value = process.env.ACEO_PURCHASE_EMAILS_FROM;
  const cutoff = parseCutoff(value);
  if (value && !cutoff) throw new ClubError("invalid_aceo_email_cutoff", 503);
  return cutoff;
}

export function automaticMailScope(): "all" | "purchases" | "rolling" | null {
  if (process.env.GRIM_SEND_EMAILS === "approved") return "all";
  if (clubIds.some(rollingMembershipsConfigured)) return "rolling";
  return purchaseReceiptCutoff() ? "purchases" : null;
}

// Each grant is bound to both the Boise edition month and the original Stripe
// invoice. Replacement invoices and subsequent renewals need their own approval.
export function approvedRenewal(setting: string | undefined, invoice: string, period: Date) {
  const hash = createHash("sha256").update(invoice).digest("hex");
  return (setting ?? "").split(",").some(entry => entry.trim() === `${boiseMonth(period)}:${hash}`);
}

type Message = {
  id: string;
  email: string;
  subject: string;
  body: string;
  first_attempt_at: Date;
  dedupe_key: string;
};
export async function drainOutbox(
  pool: Pool,
  mode: Mode,
  send = false,
  options: { limit?: number; deadline?: number } & (
    | { scope?: "all" | "purchases" | "rolling" }
    | { scope: "existing"; noticeId: string }
  ) = {},
) {
  if (!send)
    return (
      await pool.query(
        "SELECT id,subject,state,attempts FROM grim.outbox WHERE program_id=$1 AND state<>'sent' ORDER BY created_at",
        [mode],
      )
    ).rows;
  const sink = process.env.GRIM_TEST_EMAIL;
  if (mode === "sandbox" && !sink) throw new ClubError("test_email_required");
  // Only the renewal worker can supply a specific, freshly checked notice.
  // Never open the general backlog (including dispatch emails) for this path.
  const existing = options.scope === "existing";
  const scoped = options.scope === "purchases" || options.scope === "rolling";
  const rollingClubs = options.scope === "rolling" ? clubIds.filter(rollingMembershipsConfigured) : [];
  const cutoff = purchaseReceiptCutoff();
  if (scoped && !cutoff && !rollingClubs.length) throw new ClubError("email_disabled");
  if (
    !existing && !scoped &&
    mode === "live" &&
    process.env.GRIM_SEND_EMAILS !== "approved"
  )
    throw new ClubError("email_disabled");
  if (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL)
    throw new ClubError("email_not_configured");
  const resend = new Resend(process.env.RESEND_API_KEY);
  const pending = existing ? (
    await pool.query<{ id: string; invoice_id: string; period_start: Date }>(
      `SELECT o.id,b.invoice_id,b.period_start FROM grim.outbox o
       JOIN grim.billing_cycles b ON b.notice_id=o.id AND b.membership_id=o.membership_id
       JOIN grim.memberships m ON m.id=b.membership_id AND m.program_id=o.program_id
       WHERE o.program_id=$1 AND o.id=$2 AND o.state='pending'
         AND b.state='noticed' AND NOT b.initial AND NOT b.calendar
         AND m.subscription_id IS NOT NULL AND m.tier_snapshot ? 'billing'
         AND NOT (m.tier_snapshot ?| ARRAY['calendar_start','rolling_signup_at'])`,
      [mode, options.noticeId],
    )
  ).rows.filter(row => process.env.GRIM_EXISTING_RENEWAL_NOTICES === "approved" ||
    approvedRenewal(process.env.GRIM_EXISTING_RENEWAL_NOTICES, row.invoice_id, row.period_start)) : (
    await pool.query<{ id: string }>(
      `SELECT o.id FROM grim.outbox o
       WHERE o.program_id=$1 AND o.state='pending'
         AND (NOT $4::boolean OR EXISTS (
           SELECT 1 FROM grim.billing_cycles b JOIN grim.memberships m ON m.id=b.membership_id
           WHERE b.notice_id=o.id AND m.id=o.membership_id AND m.club = ANY($5::text[]) AND b.state='noticed'
             AND (b.calendar OR b.period_start >= (m.tier_snapshot->>'rolling_signup_at')::timestamptz)
         ) OR EXISTS (
           SELECT 1 FROM grim.entitlements e WHERE e.membership_id=o.membership_id
             AND o.dedupe_key=o.program_id||':purchase:'||e.invoice_id
             AND e.financial_state='paid' AND e.paid_at >= $3
             AND (e.allocated OR (e.tier_snapshot->>'id' IN ('aceo_prints','aceo_originals')
               AND e.coverage_invoice_id=e.invoice_id AND EXISTS (
                 SELECT 1 FROM grim.billing_cycles b WHERE b.invoice_id=e.invoice_id AND b.initial AND b.state='paid'
               )))
         ))
         AND ($6::timestamptz IS NULL OR NOT EXISTS (
           SELECT 1 FROM grim.entitlements e WHERE e.membership_id=o.membership_id
             AND e.tier_snapshot->>'id' IN ('aceo_prints','aceo_originals')
             AND (e.coverage_invoice_id IS NULL OR e.coverage_invoice_id=e.invoice_id)
             AND o.dedupe_key IN (o.program_id||':purchase:'||e.invoice_id, o.program_id||':paid:'||e.invoice_id)
             AND e.paid_at < $6
         ))
       ORDER BY o.attempts,o.created_at LIMIT $2`,
      [
        mode,
        Math.max(1, Math.min(options.limit ?? 100, 100)),
        cutoff, scoped, rollingClubs, aceoPurchaseEmailCutoff(),
      ],
    )
  ).rows;
  let sent = 0;
  for (const row of pending) {
    if (Date.now() >= (options.deadline ?? Infinity)) break;
    // Persist the ambiguity window before delivery; do not blindly retry beyond Resend's 24-hour deduplication period.
    await pool.query(
      "UPDATE grim.outbox SET first_attempt_at=COALESCE(first_attempt_at,now()),attempts=attempts+1 WHERE id=$1 AND state='pending'",
      [row.id],
    );
    if (sent) await new Promise((resolve) => setTimeout(resolve, 550));
    await transaction(pool, async (db) => {
      const m = await one<Message>(
        db,
        `SELECT o.*,m.email FROM grim.outbox o JOIN grim.memberships m ON m.id=o.membership_id WHERE o.id=$1 AND o.state='pending' FOR UPDATE OF o SKIP LOCKED`,
        [row.id],
      );
      if (!m) return;
      if (Date.now() - m.first_attempt_at.getTime() > 23 * 60 * 60000) {
        await db.query("UPDATE grim.outbox SET state='review' WHERE id=$1", [
          m.id,
        ]);
        return;
      }
      const { data, error } = await resend.emails.send(
        {
          from: process.env.RESEND_FROM_EMAIL!,
          to: mode === "sandbox" ? sink! : m.email,
          subject: mode === "sandbox" ? `[SANDBOX] ${m.subject}` : m.subject,
          text: `${m.body}\n\nManage your membership: ${appOrigin()}/account/grimmunity`,
          tags: [
            { name: "grim_outbox", value: m.id },
            { name: "grim_mode", value: mode },
          ],
        },
        { idempotencyKey: `grim/${m.id}` },
      );
      if (error || !data) throw new ClubError("notification_pending", 503);
      await db.query(
        "UPDATE grim.outbox SET state='sent',provider_id=$2,sent_at=now() WHERE id=$1",
        [m.id, data.id],
      );
      sent++;
    });
  }
  return { sent };
}
