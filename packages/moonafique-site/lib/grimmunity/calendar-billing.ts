import { boiseMonth, extraPrice, firstOfMonth, onChargeDay } from "./calendar";
import { lockedProgram, one, transaction, type DB } from "./db";
import { addressValid, ClubError, type Invoice, type Membership, type Program } from "./model";
import type { CalendarLine, ManagedBilling } from "./managed-stripe";
import type { Grimmunity } from "./service";
import type { ShippingGateway, ShippingRate } from "../shippo";
import { shippingParcel } from "./shipping-profile";
import { monthlyEdition, acceptsPayment } from "./rolling-enrollment";
import type { BillingCycle } from "./renewals";
import { editionMonth } from "./presentation";

type Plan = {
  membership_id: string;
  reservation_id: string | null;
  first_charge: Date;
  next_charge: Date;
  next_membership: Date;
  stop_at: Date | null;
};

export function calendarLines(gateway: ManagedBilling, m: Membership, start: Date,
  rate: ShippingRate, membershipDue: boolean, extras: string[]): CalendarLine[] {
  const tier = m.tier_snapshot;
  const billing = tier.billing!;
  const month = boiseMonth(start);
  const period = { start: start.getTime() / 1000, end: firstOfMonth(month, 1).getTime() / 1000 };
  return [
    { ...period, key: "delivery", product: gateway.deliveryProduct(m.program_id), amount: 0,
      description: editionMonth(month) + " delivery" },
    ...(membershipDue ? [{ ...period, key: "membership", product: tier.product_id,
      end: firstOfMonth(month, billing.months).getTime() / 1000, amount: billing.amount,
      description: tier.name + " · " + billing.months + (billing.months === 1 ? " month" : " months") }] : []),
    ...extras.map(release => ({ ...period, key: "extra-" + release, product: tier.product_id,
      amount: extraPrice, description: editionMonth(release) + " Grimmoire Grimm · one time" })),
    { ...period, key: "postage", product: gateway.postageProduct(m.program_id), amount: rate.amount,
      description: rate.carrier + " " + rate.service + (extras.length ? " · combined shipping" : " · shipping") },
  ];
}

export function calendarProblem(gateway: ManagedBilling, p: Program, m: Membership, i: Invoice,
  cycle: Pick<BillingCycle, "period_start" | "membership_amount" | "extra_months" | "rate" | "initial">) {
  const month = boiseMonth(cycle.period_start);
  const extras = cycle.extra_months ?? [];
  if (!cycle.rate || !m.tier_snapshot.billing || i.customer !== m.customer_id || i.subscription ||
      i.livemode !== (p.id === "live") || i.metadata?.grim_calendar !== m.id ||
      i.metadata.grim_month !== month || i.metadata.grim_program !== p.id ||
      i.reason !== "manual" || i.collectionMethod !== "send_invoice" || i.autoAdvance !== false ||
      i.adjusted || i.currency !== p.currency || cycle.rate.currency !== p.currency || cycle.rate.amount <= 0 ||
      (extras.length && (!cycle.initial || m.tier_snapshot.id !== "grimm_keeper")) ||
      extras.join() !== (cycle.initial ? m.tier_snapshot.keeper_extras ?? [] : []).join())
    return "invoice_identity_mismatch";
  const expected = calendarLines(gateway, m, cycle.period_start, cycle.rate, !!cycle.membership_amount, extras);
  if (i.lines.length !== expected.length || expected.some(item =>
    !i.lines.some(line => line.metadata?.grim_line === item.key && line.invoice === i.id &&
      line.amount === item.amount && line.product === item.product && line.quantity === 1 &&
      line.start === item.start && line.end === item.end && line.currency === p.currency &&
      !line.proration && !line.recurring))) return "unexpected_invoice_lines";
  const subtotal = expected.reduce((sum, line) => sum + line.amount, 0);
  const tax = p.tax_mode === "exclusive" ? i.taxExclusive : 0;
  if (!Number.isSafeInteger(tax) || tax! < 0 ||
      (p.tax_mode === "exclusive" && (!i.automaticTaxComplete || i.totalExcludingTax !== subtotal)) ||
      i.total !== subtotal + tax! || i.amountDue !== i.total) return "payment_amount_or_adjustment";
  return null;
}

export async function advanceCalendar(db: DB, m: Membership, cycle: BillingCycle) {
  const next = cycle.period_end;
  const renewal = cycle.membership_amount
    ? firstOfMonth(boiseMonth(cycle.period_start), m.tier_snapshot.billing!.months)
    : null;
  const plan = await one<Plan>(db,
    `UPDATE grim.calendar_plans SET next_charge=$2,next_membership=COALESCE($3,next_membership)
     WHERE membership_id=$1 AND next_charge=$4 RETURNING *`,
    [m.id, next, renewal, cycle.period_start]);
  if (!plan) return;
  await db.query(
    "UPDATE grim.memberships SET status='active',period_start=$2,period_end=$3 WHERE id=$1",
    [m.id, cycle.period_start, next]);
}

// The worker creates a renewal in advance so the email delivery window is
// independent of Stripe's former anniversary. The first order uses the quote
// and explicit dated authorization saved at checkout.
export async function prepareCalendar(c: Grimmunity, shipping: ShippingGateway | null, member: Membership) {
  return transaction(c.pool, async db => {
    const p = await lockedProgram(db, c.mode);
    const plan = await one<Plan>(db, "SELECT * FROM grim.calendar_plans WHERE membership_id=$1 FOR UPDATE", [member.id]);
    if (!plan) return null;
    const start = plan.next_charge;
    const m = (await one<Membership>(db, "SELECT * FROM grim.memberships WHERE id=$1 FOR UPDATE", [member.id]))!;
    if (plan.stop_at && start >= plan.stop_at) {
      if (c.now() >= plan.stop_at)
        await db.query("UPDATE grim.memberships SET status='canceled',seat_held=false WHERE id=$1", [m.id]);
      return {};
    }
    if (!m.seat_held || !m.tier_snapshot.billing || !c.billing.managed?.calendarInvoice)
      return {};
    const initial = !!plan.reservation_id && start.getTime() === plan.first_charge.getTime();
    const existing = await one<BillingCycle>(db,
      "SELECT * FROM grim.billing_cycles WHERE calendar AND membership_id=$1 AND period_start=$2",
      [m.id, start]);
    if (existing) {
      if (existing.state === "noticed" && c.now() < start) return {};
      return { invoice: existing.invoice_id };
    }
    if (c.now().getTime() < start.getTime() - (initial ? 0 : 12 * 86400000)) return {};
    const key = "calendar:" + m.id + ":" + boiseMonth(start);
    const stop = async (reason: string) => {
      await c.exception(db, key, reason, m);
      return {};
    };
    if (m.subscription_id) {
      const sub = await c.billing.subscription(m.subscription_id, p, m.tier_snapshot);
      if (sub.status !== "active" || !sub.validPlan || sub.customer !== m.customer_id ||
          (sub.cancelAtPeriodEnd && start >= plan.next_membership))
        return stop("subscription_changed_after_notice");
    }
    if (c.now() >= start && !onChargeDay(c.now(), start))
      return stop("calendar_payment_date_missed");
    if (!initial && start.getTime() - c.now().getTime() < 7 * 86400000)
      return stop("calendar_notice_window_missed");
    const edition = await monthlyEdition(db, p, start, true);
    if (!edition || !acceptsPayment(edition, start, true)) return stop("edition_not_ready_for_payment");
    const cap = edition.tier_allocations?.[m.tier_snapshot.id];
    if (!cap || (cap.capacity !== null && await c.occupants(db, edition, m.id, m.tier_snapshot.id) >= cap.capacity))
      return stop("edition_capacity_exceeded");
    if (await one(db, "SELECT 1 FROM grim.entitlements WHERE membership_id=$1 AND edition_id=$2 AND allocated", [m.id, edition.id]))
      return stop("duplicate_edition_payment");
    if (await one(db, "SELECT 1 FROM grim.prepaid_periods WHERE membership_id=$1 AND financial_state='hold'", [m.id]))
      return stop("prepaid_payment_adjustment");
    await c.syncAddress(db, p, m);
    if (!addressValid(m.address, p.countries)) return stop("shipping_address_changed");
    const extras = initial ? m.tier_snapshot.keeper_extras ?? [] : [];
    const parcel = shippingParcel({id: m.tier_snapshot.id, keeper_extras: extras});
    let rate: ShippingRate | undefined;
    if (initial) {
      const quote = await one<{rate: ShippingRate}>(db,
        `SELECT q.rate FROM grim.reservations r JOIN grim.shipping_quotes q ON q.id=r.shipping_quote_id
         WHERE r.id=$1 AND r.state='converted' AND r.membership_id=$2 AND q.address=$3
           AND q.extra_months=$4 AND q.parcel=$5`, [plan.reservation_id, m.id, m.address, extras, parcel]);
      if (!quote || quote.rate.amount !== m.tier_snapshot.shipping?.amount)
        return stop("shipping_address_changed");
      rate = quote.rate;
    } else if (shipping) {
      const result = await shipping.quote(m.address!, parcel, key);
      rate = result.rates.find(r => r.carrier.toUpperCase() === "USPS" && /ground advantage/i.test(r.service));
    }
    if (!rate || rate.currency !== p.currency || !Number.isSafeInteger(rate.amount) || rate.amount <= 0)
      return stop("shipping_quote_failed");
    const due = start >= plan.next_membership;
    const end = firstOfMonth(boiseMonth(start), 1);
    if (due && await one(db,
      "SELECT 1 FROM grim.prepaid_periods WHERE membership_id=$1 AND financial_state='paid' AND period_start<=$2 AND period_end>=$3",
      [m.id, start, end])) return stop("membership_already_paid");
    if (!due && !await one(db,
      "SELECT 1 FROM grim.prepaid_periods WHERE membership_id=$1 AND financial_state='paid' AND period_start<=$2 AND period_end>=$3",
      [m.id, start, end])) return stop("membership_payment_required");
    const lines = calendarLines(c.billing.managed, m, start, rate, due, extras);
    const invoice = await c.billing.managed.calendarInvoice(p, m, boiseMonth(start), lines);
    const membership = due ? m.tier_snapshot.billing.amount : 0;
    const problem = calendarProblem(c.billing.managed, p, m, invoice, {
      initial, membership_amount: membership, extra_months: extras, period_start: start, rate,
    });
    if (problem || invoice.status !== "open" || invoice.amountPaid)
      return stop(problem ?? "unexpected_invoice_state");
    await db.query(
      `INSERT INTO grim.billing_cycles(invoice_id,membership_id,calendar,initial,period_start,period_end,
        state,address_snapshot,parcel,rate,membership_amount,shipping_amount,tax_amount,total,
        invoice_url,charge_at,extra_months)
       VALUES($1,$2,true,$3,$4,$5,'preparing',$6,$7,$8,$9,$10,$11,$12,$13,$4,$14)`,
      [invoice.id, m.id, initial, start, end, m.address, parcel, rate, membership, rate.amount,
        invoice.taxExclusive ?? 0, invoice.total, invoice.hostedUrl, extras]);
    return { invoice: invoice.id, prepared: invoice };
  });
}

export async function cancelCalendar(c: Grimmunity, db: DB, m: Membership) {
  const plan = await one<Plan>(db, "SELECT * FROM grim.calendar_plans WHERE membership_id=$1 FOR UPDATE", [m.id]);
  if (!plan) return false;
  const open = await db.query<BillingCycle>(
    "SELECT * FROM grim.billing_cycles WHERE membership_id=$1 AND calendar AND period_start>=$2 AND state NOT IN ('paid','canceled')",
    [m.id, plan.next_membership]);
  for (const cycle of open.rows) {
    if (cycle.state === "paying" || !await c.billing.managed!.void(cycle.invoice_id))
      throw new ClubError("cancel_payment_review");
    await db.query("UPDATE grim.billing_cycles SET state='canceled' WHERE invoice_id=$1", [cycle.invoice_id]);
    await db.query("UPDATE grim.outbox SET state='review' WHERE id=$1 AND state='pending'", [cycle.notice_id]);
  }
  const immediate = plan.next_charge >= plan.next_membership;
  if (m.subscription_id)
    await c.billing.managed!.cancel(m.subscription_id, immediate ? c.now() : plan.next_membership, c.now());
  await db.query("UPDATE grim.calendar_plans SET stop_at=$2 WHERE membership_id=$1",
    [m.id, immediate ? c.now() : plan.next_membership]);
  await db.query(`UPDATE grim.memberships SET cancel_at_period_end=true,
    seat_held=NOT $2,status=CASE WHEN $2 THEN 'canceled' ELSE status END WHERE id=$1`, [m.id, immediate]);
  if (immediate && plan.reservation_id && m.status === "scheduled")
    await db.query("UPDATE grim.reservations SET state='released' WHERE id=$1", [plan.reservation_id]);
  await c.audit(db, m.owner_id, "calendar_renewal_canceled", m.id);
  return true;
}
