import { Resend, type CreateEmailOptions } from "resend";
import type { Pool } from "pg";
import { z } from "zod";
import { one, transaction, type DB } from "./db";
import { ClubError, type Mode } from "./model";
import { aceoPurchaseEmailCutoff } from "./outbox";
import { appOrigin } from "./stripe-gateway";

export async function queueStaffSignup(
  db: DB,
  mode: Mode,
  kind: "interest" | "subscription",
  eventKey: string,
  subject: string,
  body: string,
) {
  await db.query(
    `INSERT INTO grim.staff_signup_notices(mode,kind,event_key,subject,body)
     VALUES($1,$2,$3,$4,$5) ON CONFLICT(mode,kind,event_key) DO NOTHING`,
    [mode, kind, eventKey, subject, body],
  );
}

type Notice = {
  id: string;
  subject: string;
  body: string;
  payload: CreateEmailOptions | null;
  first_attempt_at: Date | null;
};

export async function deliverStaffSignups(
  pool: Pool,
  mode: Mode,
  deadline = Date.now() + 10_000,
) {
  const pending = (
    await pool.query<{ id: string }>(
      `SELECT n.id FROM grim.staff_signup_notices n WHERE n.mode=$1 AND n.state='pending'
         AND ($2::timestamptz IS NULL OR n.kind<>'subscription' OR NOT EXISTS (
           SELECT 1 FROM grim.memberships m WHERE m.program_id=n.mode
             AND m.subscription_id=n.event_key AND m.club='aceo' AND (
               SELECT e.paid_at FROM grim.billing_cycles b JOIN grim.entitlements e ON e.invoice_id=b.invoice_id
               WHERE b.membership_id=m.id AND b.initial AND e.created_at<=n.created_at
               ORDER BY e.created_at DESC LIMIT 1
             ) < $2
         ))
       ORDER BY n.attempts,n.created_at LIMIT 10`,
      [mode, aceoPurchaseEmailCutoff()],
    )
  ).rows;
  if (!pending.length) return;
  const to = z
    .email()
    .safeParse(
      mode === "sandbox"
        ? process.env.GRIM_TEST_EMAIL
        : process.env.GRIM_STAFF_NOTIFICATION_EMAIL ||
            process.env.CUSTOM_REQUEST_STAFF_EMAIL,
    );
  const from = process.env.RESEND_FROM_EMAIL;
  if (!to.success || !from || !process.env.RESEND_API_KEY)
    throw new ClubError("email_not_configured");
  const resend = new Resend(process.env.RESEND_API_KEY);
  for (const { id } of pending) {
    if (Date.now() >= deadline) break;
    try {
      // Freeze the exact message before a network call, including its recipient.
      await transaction(pool, async (db) => {
        const row = await one<Notice>(
          db,
          "SELECT * FROM grim.staff_signup_notices WHERE id=$1 AND state='pending' FOR UPDATE SKIP LOCKED",
          [id],
        );
        if (!row) return;
        const payload = row.payload ?? {
          from,
          to: to.data,
          subject: (mode === "sandbox" ? "[TEST] " : "") + row.subject,
          text:
            row.body +
            "\n\nMembership dashboard: " +
            appOrigin() +
            "/admin/grimmunity",
          tags: [
            { name: "grim_staff_signup", value: id },
            { name: "grim_mode", value: mode },
          ],
        };
        await db.query(
          `UPDATE grim.staff_signup_notices SET attempts=attempts+1,
          payload=$2,first_attempt_at=COALESCE(first_attempt_at,now()) WHERE id=$1`,
          [id, payload],
        );
      });
      await transaction(pool, async (db) => {
        const row = await one<Notice>(
          db,
          "SELECT * FROM grim.staff_signup_notices WHERE id=$1 AND state='pending' FOR UPDATE SKIP LOCKED",
          [id],
        );
        if (!row?.payload || !row.first_attempt_at) return;
        if (Date.now() - row.first_attempt_at.getTime() >= 23 * 3_600_000) {
          await db.query(
            "UPDATE grim.staff_signup_notices SET state='review' WHERE id=$1",
            [id],
          );
          console.error("A membership staff email needs delivery review.");
          return;
        }
        const { data, error } = await resend.emails.send(row.payload, {
          idempotencyKey: "grim-staff/" + id,
        });
        if (error || !data) throw new ClubError("notification_pending", 503);
        await db.query(
          "UPDATE grim.staff_signup_notices SET state='sent',provider_id=$2,sent_at=now() WHERE id=$1",
          [id, data.id],
        );
      });
    } catch {
      console.error("A membership staff email is pending retry.");
    }
  }
}
