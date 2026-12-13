import { boiseMonth, firstOfMonth, nextFirst } from "./calendar";
import { lockedProgram, one, transaction } from "./db";
import { ClubError, type Membership } from "./model";
import type { Grimmunity } from "./service";

// Explicit per-member cutover. The schema migration and signup flag never move
// an existing account. A past-due delivery must be resolved independently.
export async function transitionMember(c: Grimmunity, memberId: string, notifiedAt: Date, apply = false) {
  return transaction(c.pool, async db => {
    const p = await lockedProgram(db, c.mode);
    const now = c.now();
    const first = nextFirst(now);
    if (!Number.isFinite(notifiedAt.getTime()) || notifiedAt > now ||
        first.getTime() - now.getTime() < 9 * 86400000)
      throw new ClubError("calendar_notice_window_missed");
    const m = await one<Membership & { created_at: Date }>(db,
      "SELECT * FROM grim.memberships WHERE id=$1 AND program_id=$2 FOR UPDATE", [memberId, c.mode]);
    if (!m?.subscription_id || !m.seat_held || !m.tier_snapshot.billing ||
        m.tier_snapshot.calendar_start || m.cancel_at_period_end || !c.billing.managed ||
        p.billing_policy !== "notice_shipping_v1")
      throw new ClubError("calendar_transition_unavailable");
    const sub = await c.billing.subscription(m.subscription_id, p, m.tier_snapshot);
    if (!sub.validPlan || sub.status !== "active" || sub.cancelAtPeriodEnd ||
        sub.customer !== m.customer_id || sub.livemode !== (p.id === "live") ||
        (await c.billing.managed.pending(m)).length)
      throw new ClubError("calendar_review_old_invoices");
    const latest = await one<{month:string; ending: Date; invoice_id: string}>(db,
      `SELECT e.month, pp.period_end AS ending, pp.invoice_id
       FROM grim.entitlements i JOIN grim.editions e ON e.id=i.edition_id
       JOIN grim.prepaid_periods pp ON pp.invoice_id=i.coverage_invoice_id
       WHERE i.membership_id=$1 AND i.allocated AND i.financial_state='paid'
         AND i.review_reason IS NULL AND pp.financial_state='paid'
       ORDER BY e.month DESC LIMIT 1`, [memberId]);
    if (!latest || latest.month !== boiseMonth(now) || notifiedAt < m.created_at ||
        await one(db, `SELECT 1 FROM grim.billing_cycles WHERE membership_id=$1 AND state NOT IN ('paid','canceled')
           UNION SELECT 1 FROM grim.exceptions WHERE membership_id=$1 AND resolved_at IS NULL
           UNION SELECT 1 FROM grim.prepaid_periods WHERE membership_id=$1 AND financial_state='hold' LIMIT 1`, [memberId]))
      throw new ClubError("calendar_review_old_invoices");
    const coverage = await c.billing.invoice(latest.invoice_id, p);
    if (coverage.customer !== m.customer_id || coverage.status !== "paid" ||
        coverage.financialState !== "paid" || coverage.adjusted || !coverage.paymentVerified)
      throw new ClubError("prepaid_payment_adjustment");
    const membership = firstOfMonth(boiseMonth(latest.ending));
    if (membership < first) throw new ClubError("calendar_review_old_invoices");
    if (apply) {
      if (process.env.GRIM_FIRST_OF_MONTH !== "approved" ||
          process.env.GRIM_CALENDAR_TRANSITION !== "approved")
        throw new ClubError("calendar_transition_not_approved");
      await db.query(`INSERT INTO grim.calendar_plans(membership_id,first_charge,next_charge,next_membership)
        VALUES($1,$2,$2,$3)`, [memberId, first, membership]);
      await db.query("UPDATE grim.memberships SET tier_snapshot=$2 WHERE id=$1", [
        memberId, { ...m.tier_snapshot, calendar_start: boiseMonth(first) },
      ]);
      await c.audit(db, "operator", "calendar_transition", memberId, { notifiedAt, first, membership });
    }
    return { applied: apply, firstDeliveryCharge: first, nextMembershipCharge: membership };
  });
}
