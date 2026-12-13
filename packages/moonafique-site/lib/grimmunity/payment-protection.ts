import { one, type DB } from "./db";
import type { Edition } from "./model";

// Call under the program lock. Two invoices for one release can have different
// Stripe timestamps, especially when changing from anniversary to calendar billing.
export async function paymentConflict(
  db: DB,
  memberId: string,
  edition: Edition,
  invoiceId: string | null,
  includesMembership: boolean,
) {
  const conflict = await one<{ delivery: boolean; membership: boolean }>(
    db,
    `SELECT EXISTS (
       SELECT 1 FROM grim.entitlements
       WHERE membership_id=$1 AND edition_id=$2 AND (allocated OR amount_paid>0)
       UNION ALL
       SELECT 1 FROM grim.billing_cycles
       WHERE membership_id=$1 AND invoice_id IS DISTINCT FROM $3
         AND period_start >= $4 AND period_start < $5 AND state <> 'canceled'
     ) AS delivery,
     EXISTS (
       SELECT 1 FROM grim.prepaid_periods
       WHERE membership_id=$1 AND financial_state='paid'
         AND period_start < $5 AND period_end >= $5
     ) AS membership`,
    [memberId, edition.id, invoiceId, edition.period_open, edition.period_close],
  );
  if (!conflict) return "renewal_needs_review";
  if (conflict.delivery) return "duplicate_edition_payment";
  // A paid term covers its release months even if the old anniversary falls
  // partway through the following month. Postage still needs its own invoice.
  if (includesMembership && conflict.membership) return "membership_already_paid";
}
