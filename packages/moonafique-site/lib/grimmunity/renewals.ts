import { calendarProblem, cancelCalendar, prepareCalendar } from "./calendar-billing";
import { onChargeDay } from "./calendar";
import { approvedRenewal, drainOutbox } from "./outbox";
import { paymentConflict } from "./payment-protection";
import { keeperReleaseForPeriod } from "./keeper-releases";
import { tierClub } from "./tiers";
import { acceptsPayment, monthlyEdition, rollingMembershipsConfigured } from "./rolling-enrollment";
import { createHash, randomUUID } from "node:crypto";
import { noticeBody, plannedChargeDate } from "./billing-notice";
import type { ReplacementIntent } from "./renewal-replacement";
import { one, transaction, lockedProgram, type DB } from "./db";
import {
  ClubError,
  addressValid,
  dateLabel,
  type Address,
  type Invoice,
  type Membership,
  type Program,
  type Reservation,
} from "./model";
import type { Grimmunity } from "./service";
import type { ShippingGateway, ShippingRate } from "../shippo";
import { shippingParcel, type Parcel } from "./shipping-profile";
import type { ShippingQuote } from "./shipping";

const DAY = 86400000;
export type BillingCycle = {
  calendar?: boolean;
  extra_months?: string[];
  invoice_id: string;
  membership_id: string;
  initial: boolean;
  period_start: Date;
  period_end: Date;
  state:
    | "initial"
    | "preparing"
    | "noticed"
    | "paying"
    | "paid"
    | "hold"
    | "canceled";
  address_snapshot: Address;
  parcel: Parcel;
  rate: ShippingRate | null;
  membership_amount: number | null;
  shipping_amount: number | null;
  tax_amount: number | null;
  total: number | null;
  fingerprint: string | null;
  invoice_url: string | null;
  notice_id: string | null;
  notice_version: number;
  charge_at: Date | null;
  attempted_at: Date | null;
  coverage_invoice_id: string | null;
  hold_reason: string | null;
};
export type Coverage = {
  invoice_id: string;
  membership_id: string;
  period_start: Date;
  period_end: Date;
  amount: number;
  price_id: string;
  financial_state: "paid" | "hold";
};
export function sameAddress(a: Address | null, b: Address | null) {
  return (
    !!a &&
    !!b &&
    (
      [
        "name",
        "line1",
        "line2",
        "city",
        "state",
        "postal_code",
        "country",
      ] as const
    ).every((key) => a[key] === b[key])
  );
}
export function invoiceFingerprint(i: Invoice) {
  return createHash("sha256")
    .update(
      JSON.stringify({
        id: i.id,
        customer: i.customer,
        subscription: i.subscription,
        currency: i.currency,
        total: i.total,
        amountDue: i.amountDue,
        tax: i.taxExclusive,
        excluding: i.totalExcludingTax,
        automaticTax: i.automaticTaxComplete,
        autoAdvance: i.autoAdvance,
        method: i.collectionMethod,
        adjusted: i.adjusted,
        metadata: Object.entries(i.metadata ?? {}).sort(),
        lines: i.lines
          .map((line) => ({
            invoice: line.invoice,
            price: line.price,
            product: line.product,
            quantity: line.quantity,
            amount: line.amount,
            currency: line.currency,
            start: line.start,
            end: line.end,
            recurring: line.recurring,
            proration: line.proration,
            metadata: Object.entries(line.metadata ?? {}).sort(),
          }))
          .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
      }),
    )
    .digest("hex");
}
export function deliveryLine(c: Grimmunity, p: Program, i: Invoice) {
  return i.lines.find(
    (line) => line.product === c.billing.managed?.deliveryProduct(p.id),
  );
}
function invoiceProblem(
  c: Grimmunity,
  p: Program,
  m: Membership,
  i: Invoice,
  rate: ShippingRate,
  replacement?: ReplacementIntent,
) {
  const replaced =
    replacement?.replacement_invoice_id === i.id &&
    i.metadata?.grim_replacement === replacement.request_key;
  const billing = m.tier_snapshot.billing;
  if (
    !billing ||
    !c.billing.managed ||
    i.customer !== m.customer_id ||
    i.subscription !== m.subscription_id ||
    i.livemode !== (p.id === "live")
  )
    return "invoice_identity_mismatch";
  if (
    i.autoAdvance !== false ||
    i.collectionMethod !== "send_invoice" ||
    i.adjusted ||
    ![
      "subscription_create",
      "subscription_cycle",
      ...(replaced ? ["manual"] : []),
    ].includes(i.reason ?? "")
  )
    return "unsupported_managed_invoice";
  const delivery = deliveryLine(c, p, i);
  const base = i.lines.filter(
    (line) =>
      (line.price === billing.price_id ||
        (replaced &&
          line.metadata?.grim_membership_price === billing.price_id)) &&
      line.product === m.tier_snapshot.product_id,
  );
  const shipping = i.lines.filter(
    (line) => line.product === c.billing.managed!.postageProduct(p.id),
  );
  if (
    !delivery ||
    (!delivery.recurring &&
      !(
        replaced &&
        delivery.metadata?.grim_delivery === replacement!.request_key
      )) ||
    delivery.quantity !== 1 ||
    delivery.amount !== 0 ||
    i.lines.filter((line) => line.product === delivery.product).length !== 1 ||
    base.length > 1 ||
    shipping.length !== 1 ||
    i.lines.length !== 2 + base.length ||
    i.lines.some(
      (line) =>
        line.proration ||
        line.currency !== p.currency ||
        line.invoice !== i.id ||
        line.quantity !== 1,
    )
  )
    return "unexpected_invoice_lines";
  const days = (delivery.end - delivery.start) / 86400;
  if (days < 27 || days > 32 || delivery.start <= 0)
    return "unexpected_billing_period";
  if (
    base.length &&
    ((!base[0].recurring &&
      !(
        replaced && base[0].metadata?.grim_membership_price === billing.price_id
      )) ||
      base[0].amount !== billing.amount ||
      base[0].start !== delivery.start ||
      base[0].end < delivery.end ||
      (base[0].end - base[0].start) / 86400 <
        (billing.months === 1 ? 27 : billing.months === 6 ? 180 : 365) ||
      (base[0].end - base[0].start) / 86400 >
        (billing.months === 1 ? 32 : billing.months === 6 ? 185 : 366))
  )
    return "unexpected_membership_period";
  if (
    replaced &&
    (delivery.start !== replacement!.period_start.getTime() / 1000 ||
      delivery.end !== replacement!.period_end.getTime() / 1000 ||
      (base[0]?.amount ?? 0) !== replacement!.base_amount ||
      (base[0] &&
        (base[0].start !== (replacement!.base_start?.getTime() ?? 0) / 1000 ||
          base[0].end !== (replacement!.base_end?.getTime() ?? 0) / 1000)))
  )
    return "unexpected_replacement_period";
  if (
    shipping[0].recurring ||
    shipping[0].amount !== rate.amount ||
    rate.amount <= 0 ||
    rate.currency !== p.currency
  )
    return "shipping_amount_changed";
  const subtotal = (base[0]?.amount ?? 0) + rate.amount;
  const tax = p.tax_mode === "exclusive" ? i.taxExclusive : 0;
  if (p.tax_mode !== "not_collecting" && !i.automaticTaxComplete)
    return "tax_calculation_incomplete";
  if (
    !Number.isSafeInteger(tax) ||
    tax! < 0 ||
    (p.tax_mode === "exclusive" && i.totalExcludingTax !== subtotal) ||
    i.currency !== p.currency ||
    i.total !== subtotal + tax! ||
    i.amountDue !== i.total
  )
    return "payment_amount_or_adjustment";
  return null;
}
async function hold(
  c: Grimmunity,
  db: DB,
  m: Membership,
  invoice: string,
  reason: string,
) {
  await db.query(
    "UPDATE grim.billing_cycles SET state='hold',hold_reason=$2 WHERE invoice_id=$1 AND state NOT IN ('paid','canceled')",
    [invoice, reason],
  );
  await c.exception(db, `renewal:${invoice}`, reason, m, invoice);
}

export async function recordInitial(
  c: Grimmunity,
  db: DB,
  p: Program,
  m: Membership,
  r: Reservation,
  invoiceId: string,
) {
  const quote = await one<ShippingQuote>(
    db,
    "SELECT * FROM grim.shipping_quotes WHERE id=$1",
    [r.shipping_quote_id],
  );
  if (!quote || !sameAddress(quote.address, r.shipping_address ?? null))
    throw new ClubError("shipping_quote_required");
  const invoice = await c.billing.managed!.prepare(
    p,
    m,
    invoiceId,
    quote.rate,
    true,
  );
  const problem = invoiceProblem(c, p, m, invoice, quote.rate);
  if (problem) throw new ClubError(problem);
  const line = deliveryLine(c, p, invoice)!;
  if (
    !invoice.lines.some(
      (line) => line.price === m.tier_snapshot.billing!.price_id,
    )
  )
    throw new ClubError("membership_payment_required");
  await db.query(
    `INSERT INTO grim.billing_cycles(invoice_id,membership_id,initial,period_start,period_end,state,address_snapshot,parcel,rate,membership_amount,shipping_amount,tax_amount,total,fingerprint,invoice_url)
    VALUES($1,$2,true,$3,$4,'initial',$5,$6,$7,$8,$9,$10,$11,$12,$13) ON CONFLICT(invoice_id) DO NOTHING`,
    [
      invoiceId,
      m.id,
      new Date(line.start * 1000),
      new Date(line.end * 1000),
      quote.address,
      quote.parcel,
      quote.rate,
      m.tier_snapshot.billing!.amount,
      quote.rate.amount,
      invoice.taxExclusive ?? 0,
      invoice.total,
      invoiceFingerprint(invoice),
      invoice.hostedUrl ?? null,
    ],
  );
}

export async function reviewCoverage(
  c: Grimmunity,
  db: DB,
  m: Membership,
  i: Invoice,
) {
  if (i.status !== "paid" || (i.financialState === "paid" && !i.adjusted))
    return;
  await db.query(
    "UPDATE grim.prepaid_periods SET financial_state='hold' WHERE invoice_id=$1",
    [i.id],
  );
  await db.query(
    "UPDATE grim.entitlements SET financial_state='review',review_reason=COALESCE(review_reason,'prepaid_payment_adjustment') WHERE coverage_invoice_id=$1",
    [i.id],
  );
  await db.query(
    "UPDATE grim.fulfillments SET state='hold' WHERE invoice_id IN (SELECT invoice_id FROM grim.entitlements WHERE coverage_invoice_id=$1) AND state<>'shipped'",
    [i.id],
  );
  await db.query(
    "UPDATE grim.billing_cycles SET state='hold',hold_reason='prepaid_payment_adjustment' WHERE membership_id=$1 AND state IN ('preparing','noticed')",
    [m.id],
  );
  await c.exception(
    db,
    `coverage:${i.id}`,
    "Prepaid payment was refunded, disputed, or adjusted. Review remaining deliveries and charges.",
    m,
    i.id,
  );
}

export async function managedPayment(
  c: Grimmunity,
  db: DB,
  p: Program,
  m: Membership,
  i: Invoice,
  release = false,
) {
  const cycle = await one<BillingCycle>(
    db,
    "SELECT * FROM grim.billing_cycles WHERE invoice_id=$1 AND membership_id=$2",
    [i.id, m.id],
  );
  if (!cycle?.rate || !cycle.fingerprint)
    return { reason: "unknown_shipping_cycle", coverage: null };
  if (!sameAddress(m.address, cycle.address_snapshot))
    return { reason: "shipping_address_changed", coverage: null };
  if (
    !release &&
    cycle.state === "hold" &&
    cycle.hold_reason !== "payment_needs_attention"
  )
    return {
      reason: cycle.hold_reason ?? "renewal_needs_review",
      coverage: null,
    };
  const replacement = await one<ReplacementIntent>(
    db,
    "SELECT * FROM grim.billing_replacements WHERE replacement_invoice_id=$1 AND membership_id=$2",
    [i.id, m.id],
  );
  const problem = cycle.calendar
    ? calendarProblem(c.billing.managed!, p, m, i, cycle)
    : invoiceProblem(c, p, m, i, cycle.rate, replacement);
  if (
    problem ||
    invoiceFingerprint(i) !== cycle.fingerprint ||
    i.amountPaid !== i.total ||
    !i.paymentVerified ||
    i.financialState !== "paid"
  )
    return {
      reason: problem ?? "payment_amount_or_adjustment",
      coverage: null,
    };
  const line = deliveryLine(c, p, i)!;
  if (!i.paidAt || i.paidAt < line.start || (cycle.calendar && !onChargeDay(new Date(i.paidAt * 1000), cycle.period_start)))
    return { reason: "unexpected_billing_period", coverage: null };
  const base = i.lines.find(
    (line) =>
      (cycle.calendar && line.metadata?.grim_line === "membership") ||
      line.price === m.tier_snapshot.billing!.price_id ||
      (replacement &&
        line.metadata?.grim_membership_price ===
          m.tier_snapshot.billing!.price_id),
  );
  let coverage: Coverage | undefined;
  if (base) {
    await db.query(
      `INSERT INTO grim.prepaid_periods(invoice_id,membership_id,period_start,period_end,amount,price_id,financial_state)
      VALUES($1,$2,$3,$4,$5,$6,'paid') ON CONFLICT(invoice_id) DO NOTHING`,
      [
        i.id,
        m.id,
        new Date(base.start * 1000),
        new Date(base.end * 1000),
        base.amount,
        m.tier_snapshot.billing!.price_id,
      ],
    );
    coverage = await one<Coverage>(
      db,
      "SELECT * FROM grim.prepaid_periods WHERE invoice_id=$1",
      [i.id],
    );
    if (release && coverage?.financial_state === "hold") {
      await db.query(
        "UPDATE grim.prepaid_periods SET financial_state='paid' WHERE invoice_id=$1",
        [i.id],
      );
      coverage.financial_state = "paid";
    }
  } else
    coverage = await one<Coverage>(
      db,
      `SELECT * FROM grim.prepaid_periods WHERE membership_id=$1 AND (financial_state='paid' OR $4) AND period_start<=$2 AND period_end>=$3 ORDER BY period_start DESC LIMIT 1`,
      [m.id, cycle.period_start, cycle.period_end, release],
    );
  if (!coverage || (!release && coverage.financial_state !== "paid"))
    return { reason: "membership_payment_required", coverage: null };
  // A missed refund webhook must not permit an extra prepaid delivery.
  if (coverage.invoice_id !== i.id) {
    const paid = await c.billing.invoice(coverage.invoice_id, p);
    if (
      paid.status !== "paid" ||
      paid.financialState !== "paid" ||
      paid.adjusted ||
      !paid.paymentVerified
    ) {
      await reviewCoverage(c, db, m, paid);
      return { reason: "prepaid_payment_adjustment", coverage: null };
    }
  }
  if (release)
    await db.query(
      "UPDATE grim.prepaid_periods SET financial_state='paid' WHERE invoice_id=$1",
      [coverage.invoice_id],
    );
  await db.query(
    "UPDATE grim.billing_cycles SET state='paid',coverage_invoice_id=$2,hold_reason=NULL WHERE invoice_id=$1",
    [i.id, coverage.invoice_id],
  );
  await db.query(
    "UPDATE grim.outbox SET state='review' WHERE id=$1 AND state='pending'",
    [cycle.notice_id],
  );
  return { reason: null, coverage: coverage.invoice_id, initial: cycle.initial };
}

async function queueNotice(
  c: Grimmunity,
  db: DB,
  p: Program,
  m: Membership,
  cycle: BillingCycle,
) {
  const at = cycle.calendar ? cycle.period_start : plannedChargeDate(c.now());
  const rolling = !!(m.tier_snapshot.rolling_signup_at || m.tier_snapshot.calendar_start);
  const edition = await monthlyEdition(db, p, cycle.period_start, rolling);
  if (
    !edition ||
    !acceptsPayment(edition, at, rolling) ||
    !(await keeperReleaseForPeriod(db, m, edition))
  )
    return hold(c, db, m, cycle.invoice_id, "edition_not_ready_for_payment");
  const conflict = await paymentConflict(db, m.id, edition, cycle.invoice_id, cycle.membership_amount !== 0);
  if (conflict) return hold(c, db, m, cycle.invoice_id, conflict);
  // Clear only this invoice's readiness exception after the edition passes
  // all checks. Preserve any staff acknowledgment and unrelated holds.
  await db.query(
    `UPDATE grim.exceptions SET resolved_at=$2,resolution='Edition ready for renewal'
     WHERE dedupe_key=$1 AND resolved_at IS NULL AND reason='edition_not_ready_for_payment'`,
    [`${p.id}:renewal:${cycle.invoice_id}`, c.now()],
  );
  const message = randomUUID(),
    version = cycle.notice_version + 1;
  await db.query(
    `INSERT INTO grim.outbox(id,program_id,membership_id,dedupe_key,subject,body) VALUES($1,$2,$3,$4,$5,$6)`,
    [
      message,
      p.id,
      m.id,
      `${p.id}:renewal:${cycle.invoice_id}:${version}`,
      `Your ${m.tier_snapshot.name} total for ${dateLabel(at)}`,
      noticeBody(p, m, cycle, at),
    ],
  );
  await db.query(
    "UPDATE grim.billing_cycles SET state='noticed',notice_id=$2,notice_version=$3,charge_at=$4,hold_reason=NULL WHERE invoice_id=$1",
    [cycle.invoice_id, message, version, at],
  );
  return message;
}

export async function prepareRenewal(
  c: Grimmunity,
  shipping: ShippingGateway,
  membershipId: string,
  invoiceId: string,
) {
  const context = await transaction(c.pool, async (db) => {
    const p = await lockedProgram(db, c.mode);
    const m = await one<Membership>(
      db,
      "SELECT * FROM grim.memberships WHERE id=$1 AND program_id=$2 FOR UPDATE",
      [membershipId, c.mode],
    );
    if (m?.tier_snapshot.calendar_start) return;
    if (!m?.tier_snapshot.billing || !m.subscription_id || !m.customer_id)
      return;
    const existing = await one<BillingCycle>(
      db,
      "SELECT * FROM grim.billing_cycles WHERE invoice_id=$1",
      [invoiceId],
    );
    if (existing && (existing.state !== "preparing" || existing.rate)) return;
    const sub = await c.billing.subscription(
      m.subscription_id,
      p,
      m.tier_snapshot,
    );
    if (!sub.validPlan || !["active", "past_due"].includes(sub.status))
      return hold(c, db, m, invoiceId, "renewal_needs_review");
    await c.syncAddress(db, p, m);
    if (!addressValid(m.address, p.countries))
      return hold(c, db, m, invoiceId, "shipping_address_changed");
    const invoice = await c.billing.invoice(invoiceId, p),
      line = deliveryLine(c, p, invoice);
    if (!line || invoice.status !== "draft")
      return hold(c, db, m, invoiceId, "renewal_needs_review");
    if (
      await one(
        db,
        "SELECT invoice_id FROM grim.prepaid_periods WHERE membership_id=$1 AND financial_state='hold' LIMIT 1",
        [m.id],
      )
    )
      return hold(c, db, m, invoiceId, "prepaid_payment_adjustment");
    if (
      sub.cancelAtPeriodEnd &&
      !(await one(
        db,
        "SELECT invoice_id FROM grim.prepaid_periods WHERE membership_id=$1 AND financial_state='paid' AND period_end>=$2 LIMIT 1",
        [m.id, new Date(line.end * 1000)],
      ))
    )
      return;
    const rolling = !!(m.tier_snapshot.rolling_signup_at || m.tier_snapshot.calendar_start);
    const edition = await monthlyEdition(db, p, new Date(line.start * 1000), rolling);
    if (
      !edition ||
      !acceptsPayment(edition, plannedChargeDate(c.now()), rolling) ||
      !(await keeperReleaseForPeriod(db, m, edition))
    )
      return hold(c, db, m, invoiceId, "edition_not_ready_for_payment");
    const conflict = await paymentConflict(db, m.id, edition, invoiceId,
      invoice.lines.some(item => item.price === m.tier_snapshot.billing!.price_id));
    if (conflict) return hold(c, db, m, invoiceId, conflict);
    const parcel = shippingParcel(m.tier_snapshot);
    if (!existing)
      await db.query(
        `INSERT INTO grim.billing_cycles(invoice_id,membership_id,period_start,period_end,state,address_snapshot,parcel)
      VALUES($1,$2,$3,$4,'preparing',$5,$6)`,
        [
          invoiceId,
          m.id,
          new Date(line.start * 1000),
          new Date(line.end * 1000),
          m.address,
          parcel,
        ],
      );
    return { m, parcel };
  });
  if (!context) return;
  // A quote failure is durable and visible. Retrying a quote cannot charge a
  // customer or buy postage, so the next worker may safely try it again.
  try {
    const result = await shipping.quote(
      context.m.address!,
      context.parcel,
      `renewal:${invoiceId}`,
    );
    const rate = result.rates.find(
      (rate) =>
        rate.carrier.toUpperCase() === "USPS" &&
        /ground advantage/i.test(rate.service),
    );
    if (!rate) throw new ClubError("shipping_quote_failed");
    await transaction(c.pool, async (db) => {
      await lockedProgram(db, c.mode);
      await db.query(
        "UPDATE grim.billing_cycles SET rate=$2,hold_reason=NULL WHERE invoice_id=$1 AND state='preparing' AND rate IS NULL",
        [invoiceId, rate],
      );
      await db.query(
        "UPDATE grim.exceptions SET resolved_at=$2,resolution='Shipping quote recovered' WHERE dedupe_key=$1 AND reason LIKE 'Shipping quote failed.%'",
        [`${c.mode}:renewal:${invoiceId}`, c.now()],
      );
    });
  } catch {
    await transaction(c.pool, async (db) => {
      await lockedProgram(db, c.mode);
      await db.query(
        "UPDATE grim.billing_cycles SET hold_reason='shipping_quote_failed' WHERE invoice_id=$1 AND state='preparing'",
        [invoiceId],
      );
      await c.exception(
        db,
        `renewal:${invoiceId}`,
        "Shipping quote failed. No notice or automatic charge can proceed until a rate is available.",
        context.m,
        invoiceId,
      );
    });
  }
}

export async function finishRenewal(c: Grimmunity, invoiceId: string) {
  await transaction(c.pool, async (db) => {
    const p = await lockedProgram(db, c.mode);
    const cycle = await one<BillingCycle>(
      db,
      "SELECT * FROM grim.billing_cycles WHERE invoice_id=$1 FOR UPDATE",
      [invoiceId],
    );
    if (!cycle || cycle.state !== "preparing") return;
    const m = (await one<Membership>(
      db,
      "SELECT * FROM grim.memberships WHERE id=$1",
      [cycle.membership_id],
    ))!;
    if (!m.tier_snapshot.billing || m.program_id !== c.mode)
      throw new ClubError("invoice_identity_mismatch");
    if (!cycle.rate) return;
    const i = await c.billing.managed!.prepare(p, m, invoiceId, cycle.rate);
    const replacement = await one<ReplacementIntent>(
      db,
      "SELECT * FROM grim.billing_replacements WHERE replacement_invoice_id=$1 AND membership_id=$2",
      [i.id, m.id],
    );
    const problem = invoiceProblem(c, p, m, i, cycle.rate, replacement);
    if (problem || i.status !== "open")
      return hold(c, db, m, invoiceId, problem ?? "unexpected_invoice_state");
    const base = i.lines.find(
      (line) =>
        line.price === m.tier_snapshot.billing!.price_id ||
        (replacement &&
          line.metadata?.grim_membership_price ===
            m.tier_snapshot.billing!.price_id),
    );
    if (
      !base &&
      !(await one(
        db,
        "SELECT invoice_id FROM grim.prepaid_periods WHERE membership_id=$1 AND financial_state='paid' AND period_start<=$2 AND period_end>=$3 LIMIT 1",
        [m.id, cycle.period_start, cycle.period_end],
      ))
    )
      return hold(c, db, m, invoiceId, "membership_payment_required");
    await db.query(
      "UPDATE grim.billing_cycles SET membership_amount=$2,shipping_amount=$3,tax_amount=$4,total=$5,fingerprint=$6,invoice_url=$7 WHERE invoice_id=$1",
      [
        invoiceId,
        base?.amount ?? 0,
        cycle.rate.amount,
        i.taxExclusive ?? 0,
        i.total,
        invoiceFingerprint(i),
        i.hostedUrl ?? null,
      ],
    );
    Object.assign(cycle, {
      membership_amount: base?.amount ?? 0,
      shipping_amount: cycle.rate.amount,
      tax_amount: i.taxExclusive ?? 0,
      total: i.total,
      fingerprint: invoiceFingerprint(i),
    });
    await queueNotice(c, db, p, m, cycle);
  });
}

export async function collectRenewal(
  c: Grimmunity,
  invoiceId: string,
  approved: boolean,
) {
  const ready = await transaction(c.pool, async (db) => {
    const p = await lockedProgram(db, c.mode);
    const cycle = await one<BillingCycle>(
      db,
      "SELECT * FROM grim.billing_cycles WHERE invoice_id=$1 FOR UPDATE",
      [invoiceId],
    );
    if (!cycle || (cycle.initial && !cycle.calendar) ||
        !["noticed", "paying", ...(cycle.calendar ? ["initial"] : [])].includes(cycle.state))
      return false;
    const m = await one<Membership>(
      db,
      "SELECT * FROM grim.memberships WHERE id=$1 AND program_id=$2",
      [cycle.membership_id, c.mode],
    );
    if (!m?.tier_snapshot.billing || (!cycle.calendar && !m.subscription_id))
      throw new ClubError("invoice_identity_mismatch");
    if (!cycle.calendar && m.tier_snapshot.calendar_start)
      return hold(c, db, m, invoiceId, "calendar_review_old_invoices");
    const i = await c.billing.invoice(invoiceId, p);
    if (i.status === "paid") return false; // Reconciler applies the authoritative paid invoice.
    if (cycle.state === "paying")
      return hold(c, db, m, invoiceId, "payment_outcome_needs_review");
    if (
      i.status !== "open" ||
      i.amountPaid !== 0 ||
      i.autoAdvance !== false ||
      invoiceFingerprint(i) !== cycle.fingerprint
    )
      return hold(c, db, m, invoiceId, "invoice_changed_after_notice");
    await c.syncAddress(db, p, m);
    if (!sameAddress(m.address, cycle.address_snapshot))
      return hold(c, db, m, invoiceId, "shipping_address_changed");
    let canceling = m.cancel_at_period_end;
    if (cycle.calendar) {
      const plan = await one(db, `SELECT 1 FROM grim.calendar_plans WHERE membership_id=$1
        AND next_charge=$2 AND (stop_at IS NULL OR stop_at>$2)`, [m.id, cycle.period_start]);
      if (!plan || !m.seat_held || !cycle.charge_at || !cycle.rate ||
          cycle.charge_at.getTime() !== cycle.period_start.getTime() ||
          calendarProblem(c.billing.managed!, p, m, i, cycle))
        return hold(c, db, m, invoiceId, "calendar_payment_needs_review");
      if (c.now() < cycle.charge_at) return false;
      if (m.subscription_id) {
        const sub = await c.billing.subscription(m.subscription_id, p, m.tier_snapshot);
        if (!sub.validPlan || sub.status !== "active" || sub.customer !== m.customer_id ||
            (sub.cancelAtPeriodEnd && cycle.membership_amount !== 0))
          return hold(c, db, m, invoiceId, "subscription_changed_after_notice");
      }
      if (!onChargeDay(c.now(), cycle.charge_at))
        return hold(c, db, m, invoiceId, "calendar_payment_date_missed");
    } else {
      const s = await c.billing.subscription(m.subscription_id!, p, m.tier_snapshot);
      if (!s.validPlan || !["active", "past_due"].includes(s.status))
        return hold(c, db, m, invoiceId, "subscription_changed_after_notice");
      canceling = s.cancelAtPeriodEnd;
    }
    const rolling = !!(m.tier_snapshot.rolling_signup_at || m.tier_snapshot.calendar_start);
    const edition = await monthlyEdition(db, p, cycle.period_start, rolling);
    if (
      !edition ||
      !acceptsPayment(edition, c.now(), rolling) ||
      !(await keeperReleaseForPeriod(db, m, edition))
    )
      return hold(c, db, m, invoiceId, "edition_not_ready_for_payment");
    // A payment may have arrived after the notice was sent. Check again
    // before reserving this attempt, while other workers are locked out.
    const conflict = await paymentConflict(db, m.id, edition, invoiceId, cycle.membership_amount !== 0);
    if (conflict) return hold(c, db, m, invoiceId, conflict);
    const coverage = await one<Coverage>(
      db,
      "SELECT * FROM grim.prepaid_periods WHERE membership_id=$1 AND financial_state='paid' AND period_start<=$2 AND period_end>=$3 ORDER BY period_start DESC LIMIT 1",
      [m.id, cycle.period_start, cycle.period_end],
    );
    if (canceling && !coverage)
      return hold(c, db, m, invoiceId, "membership_renewal_canceled");
    if (cycle.membership_amount === 0 && !coverage)
      return hold(c, db, m, invoiceId, "membership_payment_required");
    if (
      await one(
        db,
        "SELECT invoice_id FROM grim.prepaid_periods WHERE membership_id=$1 AND financial_state='hold' LIMIT 1",
        [m.id],
      )
    )
      return hold(c, db, m, invoiceId, "prepaid_payment_adjustment");
    if (coverage) {
      const paid = await c.billing.invoice(coverage.invoice_id, p);
      if (
        paid.financialState !== "paid" ||
        paid.adjusted ||
        !paid.paymentVerified ||
        paid.status !== "paid"
      ) {
        await reviewCoverage(c, db, m, paid);
        return hold(c, db, m, invoiceId, "prepaid_payment_adjustment");
      }
    }
    if (cycle.calendar && (!approved || (c.mode === "live" && process.env.GRIM_FIRST_COLLECTION !== "approved")))
      return false;
    // Signup explicitly authorizes the first dated total. Renewals always
    // require a delivered seven-day notice, including postage-only months.
    if (!cycle.initial) {
      const notice = await one<{
        state: string;
        first_attempt_at: Date | null;
        delivered_at: Date | null;
        delivery_failed_at: Date | null;
      }>(
        db,
        `SELECT state,first_attempt_at,delivered_at,delivery_failed_at FROM grim.outbox
         WHERE id=$1 AND membership_id=$2 AND program_id=$3 FOR UPDATE`,
        [cycle.notice_id, m.id, p.id],
      );
      if (notice?.delivery_failed_at)
        return hold(c, db, m, invoiceId, "renewal_notice_delivery_failed");
      const existing = !cycle.calendar && !m.tier_snapshot.rolling_signup_at;
      const notices = process.env.GRIM_EXISTING_RENEWAL_NOTICES;
      if (existing && notice?.state === "pending" && cycle.notice_id &&
          (notices === "approved" || approvedRenewal(notices, invoiceId, cycle.period_start))) {
        // Approval can arrive days after preparation. Replace an unsent notice
        // if its promised payment date no longer allows a full seven days.
        if (!cycle.charge_at || cycle.charge_at.getTime() <= c.now().getTime() + 7 * DAY) {
          if (notice.first_attempt_at)
            return hold(c, db, m, invoiceId, "renewal_notice_delivery_uncertain");
          await db.query("UPDATE grim.outbox SET state='review' WHERE id=$1", [cycle.notice_id]);
          const fresh = await queueNotice(c, db, p, m, cycle);
          return fresh ? { noticeId: fresh } : false;
        }
        return { noticeId: cycle.notice_id };
      }
      if (notice?.state !== "sent" || !notice.delivered_at) {
        if (cycle.calendar) return hold(c, db, m, invoiceId, "calendar_notice_missing");
        return false;
      }
      if (
        !cycle.charge_at ||
        notice.delivered_at.getTime() + 7 * DAY > cycle.charge_at.getTime() ||
        c.now().getTime() > cycle.charge_at.getTime() + DAY
      ) {
        if (cycle.calendar) return hold(c, db, m, invoiceId, "calendar_notice_window_missed");
        await queueNotice(c, db, p, m, cycle);
        return false;
      }
      if (
        !(approved || (existing && approvedRenewal(process.env.GRIM_EXISTING_RENEWAL_COLLECTION, invoiceId, cycle.period_start))) ||
        c.now() < cycle.charge_at ||
        c.now().getTime() < notice.delivered_at.getTime() + 7 * DAY
      )
        return false;
    }
    await db.query(
      "UPDATE grim.billing_cycles SET state='paying',attempted_at=$2 WHERE invoice_id=$1",
      [invoiceId, c.now()],
    );
    await c.audit(db, "renewal_worker", "payment_requested", invoiceId, {
      total: cycle.total,
      notice: cycle.notice_id,
    });
    return cycle.notice_version;
  });
  if (!ready) return;
  if (typeof ready === "object") return ready;
  // The payment intent is durable before external I/O; ambiguous attempts never
  // automatically retry. Invoice reconciliation can still confirm a success.
  try {
    await c.billing.managed!.pay(invoiceId, ready);
    await c.reconcileInvoice(invoiceId);
  } catch {
    await transaction(c.pool, async (db) => {
      const p = await lockedProgram(db, c.mode);
      const cycle = await one<BillingCycle>(
        db,
        "SELECT * FROM grim.billing_cycles WHERE invoice_id=$1",
        [invoiceId],
      );
      const m =
        cycle &&
        (await one<Membership>(
          db,
          "SELECT * FROM grim.memberships WHERE id=$1",
          [cycle.membership_id],
        ));
      if (!m || m.program_id !== p.id) return;
      const invoice = await c.billing.invoice(invoiceId, p);
      if (invoice.status === "paid") return;
      await hold(c, db, m, invoiceId, "payment_needs_attention");
      await c.notify(
        db,
        m,
        `renewal-payment:${invoiceId}`,
        "Your membership payment needs attention",
        "We could not confirm your payment. Open your membership account to review the invoice and complete payment authentication. We will not automatically retry this charge.",
      );
    });
  }
}

export async function cancelManaged(
  c: Grimmunity,
  owner: string,
  membershipId: string,
) {
  await transaction(c.pool, async (db) => {
    const p = await lockedProgram(db, c.mode);
    const m = await one<Membership>(
      db,
      "SELECT * FROM grim.memberships WHERE id=$1 AND owner_id=$2 AND program_id=$3 FOR UPDATE",
      [membershipId, owner, c.mode],
    );
    if (m?.tier_snapshot.calendar_start && await cancelCalendar(c, db, m)) return;
    if (!m?.tier_snapshot.billing || !m.subscription_id)
      throw new ClubError("membership_not_found", 404);
    const coverage = await one<{ ending: Date | null }>(
      db,
      "SELECT max(period_end) AS ending FROM grim.prepaid_periods WHERE membership_id=$1 AND financial_state='paid'",
      [m.id],
    );
    const end = coverage?.ending ?? c.now();
    // Cancel only renewal of the membership. Prepaid deliveries and their
    // monthly postage continue through the paid coverage, without proration.
    const cycles = (
      await db.query<BillingCycle>(
        "SELECT * FROM grim.billing_cycles WHERE membership_id=$1 AND period_start>=$2 AND state NOT IN ('paid','canceled') FOR UPDATE",
        [m.id, end],
      )
    ).rows;
    for (const cycle of cycles) {
      if (!(await c.billing.managed!.void(cycle.invoice_id)))
        throw new ClubError("cancel_payment_review");
      await db.query(
        "UPDATE grim.billing_cycles SET state='canceled' WHERE invoice_id=$1",
        [cycle.invoice_id],
      );
      await db.query(
        "UPDATE grim.outbox SET state='review' WHERE id=$1 AND state='pending'",
        [cycle.notice_id],
      );
    }
    await c.billing.managed!.cancel(m.subscription_id, end, c.now());
    await c.syncSubscription(db, p, m.subscription_id);
    await c.audit(db, owner, "renewal_canceled", m.id, {
      paid_until: end.toISOString(),
    });
  });
}

export async function reissueNotice(
  c: Grimmunity,
  actor: string,
  invoiceId: string,
  note: string,
) {
  await transaction(c.pool, async (db) => {
    const p = await lockedProgram(db, c.mode);
    const cycle = await one<BillingCycle>(
      db,
      "SELECT * FROM grim.billing_cycles WHERE invoice_id=$1 FOR UPDATE",
      [invoiceId],
    );
    const m =
      cycle &&
      (await one<Membership>(
        db,
        "SELECT * FROM grim.memberships WHERE id=$1 AND program_id=$2",
        [cycle.membership_id, c.mode],
      ));
    if (
      !cycle ||
      !m?.tier_snapshot.billing ||
      !m.subscription_id ||
      cycle.initial ||
      !["hold", "noticed"].includes(cycle.state)
    )
      throw new ClubError("renewal_needs_review");
    const invoice = await c.billing.invoice(invoiceId, p);
    await c.syncAddress(db, p, m);
    const sub = await c.billing.subscription(
      m.subscription_id,
      p,
      m.tier_snapshot,
    );
    if (
      !cycle.rate ||
      invoice.status !== "open" ||
      invoice.amountPaid !== 0 ||
      !sub.validPlan ||
      !sameAddress(m.address, cycle.address_snapshot) ||
      invoiceFingerprint(invoice) !== cycle.fingerprint ||
      invoiceProblem(
        c,
        p,
        m,
        invoice,
        cycle.rate,
        await one<ReplacementIntent>(
          db,
          "SELECT * FROM grim.billing_replacements WHERE replacement_invoice_id=$1",
          [invoiceId],
        ),
      ) ||
      (await one(
        db,
        "SELECT invoice_id FROM grim.prepaid_periods WHERE membership_id=$1 AND financial_state='hold' LIMIT 1",
        [m.id],
      ))
    )
      throw new ClubError("renewal_needs_review");
    if (cycle.notice_id)
      await db.query(
        "UPDATE grim.outbox SET state='review' WHERE id=$1 AND state='pending'",
        [cycle.notice_id],
      );
    await queueNotice(c, db, p, m, cycle);
    await c.audit(db, actor, "billing_notice_reissued", invoiceId, {
      note,
      previous_notice: cycle.notice_id,
    });
  });
}

export async function runManagedMember(
  c: Grimmunity,
  shipping: ShippingGateway | null,
  m: Membership,
  approved: boolean,
  deadline = Infinity,
) {
  if (!m.tier_snapshot.billing || !c.billing.managed) return;
  if (m.tier_snapshot.calendar_start) {
    if (c.mode === "live" && process.env.GRIM_FIRST_COLLECTION !== "approved") return;
    const result = await prepareCalendar(c, shipping, m);
    if (!result?.invoice) return;
    const id = result.invoice;
    await transaction(c.pool, async db => {
      const p = await lockedProgram(db, c.mode);
      const cycle = await one<BillingCycle>(db,
        "SELECT * FROM grim.billing_cycles WHERE invoice_id=$1 AND calendar FOR UPDATE", [id]);
      if (cycle?.state !== "preparing") return;
      const invoice = result.prepared ?? await c.billing.invoice(id, p);
      if (invoice.status !== "open" || calendarProblem(c.billing.managed!, p, m, invoice, cycle))
        return hold(c, db, m, id, "calendar_payment_needs_review");
      await db.query(`UPDATE grim.billing_cycles SET fingerprint=$2,
        state=CASE WHEN initial THEN 'initial' ELSE state END,
        notice_version=CASE WHEN initial THEN 1 ELSE notice_version END WHERE invoice_id=$1`,
        [id, invoiceFingerprint(invoice)]);
      if (!cycle.initial) await queueNotice(c, db, p, m, cycle);
    });
    await c.reconcileInvoice(id);
    await collectRenewal(c, id, c.mode === "sandbox" || process.env.GRIM_FIRST_COLLECTION === "approved");
    return;
  }
  if (!m.subscription_id) return;
  const pending = await c.billing.managed.pending(m);
  const cycles = (
    await c.pool.query<BillingCycle>(
      "SELECT * FROM grim.billing_cycles WHERE membership_id=$1 AND state NOT IN ('paid','canceled','hold') ORDER BY period_start",
      [m.id],
    )
  ).rows;
  for (const invoiceId of [
    ...new Set([...cycles.map((cycle) => cycle.invoice_id), ...pending]),
  ]) {
    if (Date.now() >= deadline) return;
    let cycle = await one<BillingCycle>(
      c.pool,
      "SELECT * FROM grim.billing_cycles WHERE invoice_id=$1",
      [invoiceId],
    );
    if (cycle?.initial) {
      await c.reconcileInvoice(invoiceId);
      cycle = await one<BillingCycle>(
        c.pool,
        "SELECT * FROM grim.billing_cycles WHERE invoice_id=$1",
        [invoiceId],
      );
      if (cycle?.state !== "initial") continue;
      await expireInitialPayments(c, 1, invoiceId);
      continue;
    }
    if (!cycle || (cycle.state === "preparing" && !cycle.rate)) {
      if (!shipping) continue;
      await prepareRenewal(c, shipping, m.id, invoiceId);
      cycle = await one<BillingCycle>(
        c.pool,
        "SELECT * FROM grim.billing_cycles WHERE invoice_id=$1",
        [invoiceId],
      );
    }
    if (!cycle) continue;
    if (cycle.state === "preparing") await finishRenewal(c, invoiceId);
    await c.reconcileInvoice(invoiceId);
    const enrolledAt = m.tier_snapshot.rolling_signup_at;
    const rollingCycle = rollingMembershipsConfigured(tierClub(m.tier_snapshot)) && !!enrolledAt && cycle.period_start.getTime() >= Date.parse(enrolledAt);
    const pendingNotice = await collectRenewal(c, invoiceId, approved || rollingCycle);
    if (pendingNotice && Date.now() < deadline)
      await drainOutbox(c.pool, c.mode, true, { scope: "existing", noticeId: pendingNotice.noticeId });
    await c.reconcileInvoice(invoiceId);
  }
}

export async function expireInitialPayments(
  c: Grimmunity,
  limit = 1,
  onlyInvoice?: string,
) {
  if (!c.billing.managed) return;
  const rows = (
    await c.pool.query<{ invoice_id: string }>(
      `SELECT b.invoice_id FROM grim.billing_cycles b JOIN grim.memberships m ON m.id=b.membership_id
    JOIN grim.reservations r ON r.membership_id=m.id WHERE m.program_id=$1 AND b.initial AND NOT b.calendar AND b.state='initial' AND r.state='converted'
    AND r.expires_at<$2 AND ($3::text IS NULL OR b.invoice_id=$3) ORDER BY r.expires_at LIMIT $4`,
      [
        c.mode,
        new Date(c.now().getTime() - 120000),
        onlyInvoice ?? null,
        limit,
      ],
    )
  ).rows;
  for (const row of rows)
    await transaction(c.pool, async (db) => {
      const p = await lockedProgram(db, c.mode);
      const cycle = await one<BillingCycle>(
        db,
        "SELECT * FROM grim.billing_cycles WHERE invoice_id=$1 FOR UPDATE",
        [row.invoice_id],
      );
      if (cycle?.state !== "initial") return;
      const m = (await one<Membership>(
        db,
        "SELECT * FROM grim.memberships WHERE id=$1",
        [cycle.membership_id],
      ))!;
      if (!(await c.billing.managed!.void(cycle.invoice_id))) {
        await c.applyInvoice(db, p, cycle.invoice_id);
        return;
      }
      await c.billing.managed!.cancel(m.subscription_id!, c.now(), c.now());
      await c.syncSubscription(db, p, m.subscription_id!);
      await db.query(
        "UPDATE grim.billing_cycles SET state='canceled' WHERE invoice_id=$1",
        [cycle.invoice_id],
      );
      await db.query(
        "UPDATE grim.reservations SET state='released' WHERE membership_id=$1 AND state='converted'",
        [m.id],
      );
      await c.audit(
        db,
        "expiry_worker",
        "unpaid_first_invoice_expired",
        cycle.invoice_id,
      );
    });
}
