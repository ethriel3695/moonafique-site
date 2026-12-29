import { beforeAll, beforeEach, afterAll, afterEach, expect, it, vi } from "vitest";
import { randomUUID, createHmac, createHash } from "node:crypto";
import { Pool } from "pg";
import * as storage from "../../lib/grimmunity/db";
import { accountView, adminView, shippingView } from "../../lib/grimmunity/queries";
import { migrate } from "../../lib/grimmunity/migrations";
import { seedSandbox } from "../../lib/grimmunity/fixtures";
import { Grimmunity } from "../../lib/grimmunity/service";
import {
  membershipBilling,
  type BillingMonths,
} from "../../lib/grimmunity/billing-options";
import { sandboxTiers, type Tier } from "../../lib/grimmunity/tiers";
import { FakeBilling, delivery } from "./fake-billing";
import type {
  Invoice,
  Membership,
  Reservation,
} from "../../lib/grimmunity/model";
import type { ManagedBilling } from "../../lib/grimmunity/managed-stripe";
import {
  prepareRenewal,
  finishRenewal,
  collectRenewal,
  cancelManaged,
  runManagedMember,
  type BillingCycle,
  reissueNotice,
} from "../../lib/grimmunity/renewals";
import { deliverStaffSignups } from "../../lib/grimmunity/staff-signup-mail";
import { drainOutbox } from "../../lib/grimmunity/outbox";
import { saveEdition } from "../../lib/grimmunity/editions";
import { replaceRenewal } from "../../lib/grimmunity/renewal-replacement";
import { ClubError } from "../../lib/grimmunity/model";
import { receiveNoticeDelivery } from "../../lib/grimmunity/notice-delivery";
import { quoteMembership } from "../../lib/grimmunity/shipping";
import type { ShippingGateway, ShippingRate } from "../../lib/shippo";

const url = new URL(process.env.GRIM_TEST_DATABASE_URL ?? "http://invalid");
if (
  !["127.0.0.1", "localhost"].includes(url.hostname) ||
  url.pathname !== "/grim_test"
)
  throw Error("Use local grim_test only");
const pool = new Pool({ connectionString: url.toString(), max: 10 });
let now: Date, c: Grimmunity, billing: ManagedFake;
const rate: ShippingRate = {
  id: "rate_fixture",
  amount: 625,
  currency: "usd",
  carrier: "USPS",
  service: "Ground Advantage",
  estimated_days: 4,
};
const shipping: ShippingGateway = {
  quote: async () => ({
    shipment_id: "fixture_shipment",
    rates: [{ ...rate }],
  }),
  buy: async () => {
    throw Error("No labels in billing tests");
  },
  transaction: async () => {
    throw Error("No labels in billing tests");
  },
};
const tiers: Tier[] = sandboxTiers.map((tier) => ({
  ...tier,
  billing_options: ([1, 6, 12] as const).map((months) => {
    const option = membershipBilling(tier.amount, months);
    return {
      months,
      discount: option.discount,
      amount: option.amount,
      price_id: months === 1 ? tier.price_id : `price_${tier.id}_${months}`,
    };
  }),
}));

class ManagedFake extends FakeBilling {
  firstPeriodStart = Date.parse("2026-11-02T18:00:00Z") / 1000;
  replacementRace = false;
  payCalls = 0;
  cancelEnds: Date[] = [];
  paymentUncertain = false;
  managed: ManagedBilling = {
    schedule: async () => {},
    calendarInvoice: async (p, m, month, lines) => {
      const id = "in_calendar_" + month;
      const total = lines.reduce((sum, line) => sum + line.amount, 0);
      const i: Invoice = {
        id, customer: m.customer_id!, subscription: null, livemode: false,
        status: "open", reason: "manual", currency: p.currency, autoAdvance: false,
        collectionMethod: "send_invoice", amountPaid: 0, amountDue: total, total,
        taxExclusive: 0, totalExcludingTax: total, paidAt: null, adjusted: false,
        paymentVerified: false, financialState: "paid",
        metadata: { grim_calendar: m.id, grim_program: p.id, grim_month: month },
        lines: lines.map(line => ({
          invoice: id, subscription: null, price: "price_" + line.key, product: line.product,
          amount: line.amount, currency: p.currency, quantity: 1, recurring: false, proration: false,
          start: line.start, end: line.end, metadata: { grim_line: line.key },
        })),
      };
      this.invoices.set(id, i);
      return structuredClone(i);
    },
    replace: async (_p, m, intent) => {
      const original = this.invoices.get(intent.original_invoice_id)!;
      if (this.replacementRace) this.markPaid(original.id);
      if (original.status === "paid")
        throw new ClubError("replacement_needs_review");
      original.status = "void";
      const existing = [...this.invoices.values()].find(
        (i) => i.metadata?.grim_replacement === intent.request_key,
      );
      if (existing) return existing.id;
      const id = `in_replacement_${intent.request_key}`;
      const i: Invoice = {
        ...structuredClone(original),
        id,
        status: "draft",
        reason: "manual",
        amountPaid: 0,
        total: 0,
        amountDue: 0,
        totalExcludingTax: 0,
        paidAt: null,
        paymentVerified: false,
        metadata: { grim_replacement: intent.request_key },
        lines: [],
      };
      i.lines.push({
        ...this.line(
          i,
          "price_replacement_delivery",
          "prod_delivery",
          0,
          false,
          intent.period_start.getTime() / 1000,
          intent.period_end.getTime() / 1000,
        ),
        metadata: { grim_delivery: intent.request_key },
      });
      if (intent.base_amount)
        i.lines.push({
          ...this.line(
            i,
            "price_replacement_base",
            m.tier_snapshot.product_id,
            intent.base_amount,
            false,
            intent.base_start!.getTime() / 1000,
            intent.base_end!.getTime() / 1000,
          ),
          metadata: {
            grim_membership_price: m.tier_snapshot.billing!.price_id,
          },
        });
      this.invoices.set(id, i);
      return id;
    },
    deliveryProduct: () => "prod_delivery",
    postageProduct: () => "prod_postage",
    postagePrice: async (_p, amount) => ({
      amount,
      price_id: `price_postage_${amount}`,
      product_id: "prod_postage",
    }),
    start: async (_p, m, r) => {
      const subId = `sub_${r.id}`;
      if (!this.subscriptions.has(subId)) {
        const start = this.firstPeriodStart;
        const next = new Date(start * 1000);
        next.setUTCMonth(next.getUTCMonth() + 1);
        const end = next.getTime() / 1000;
        this.subscriptions.set(subId, {
          id: subId,
          customer: m.customer_id!,
          reservation: r.id,
          status: "active",
          livemode: false,
          cancelAtPeriodEnd: false,
          start,
          end,
          validPlan: true,
          priceId: r.tier_snapshot.billing!.price_id,
        });
        this.makeInvoice(
          m,
          r.tier_snapshot,
          subId,
          "in_initial",
          start,
          end,
          true,
        );
      }
      return { subscription: subId, invoice: "in_initial" };
    },
    pending: async (m) =>
      [...this.invoices.values()]
        .filter(
          (i) =>
            i.subscription === m.subscription_id &&
            ["draft", "open"].includes(i.status!),
        )
        .map((i) => i.id),
    prepare: async (_p, m, id, quote, initial) => {
      const i = this.invoices.get(id)!;
      if (i.status === "draft") {
        if (!initial)
          i.lines.push(
            this.line(
              i,
              "price_postage_" + quote.amount,
              "prod_postage",
              quote.amount,
              false,
            ),
          );
        i.status = "open";
        i.total = i.lines.reduce((total, l) => total + l.amount, 0);
        i.amountDue = i.total;
        i.totalExcludingTax = i.total;
      }
      return structuredClone(i);
    },
    pay: async (id) => {
      this.payCalls++;
      if (this.paymentUncertain) throw Error("Ambiguous provider response");
      this.markPaid(id);
    },
    void: async (id) => {
      const i = this.invoices.get(id)!;
      if (i.status === "paid") return false;
      i.status = "void";
      return true;
    },
    cancel: async (id, end, date) => {
      this.cancelEnds.push(end);
      const s = this.subscriptions.get(id)!;
      s.cancelAtPeriodEnd = true;
      if (end <= date) s.status = "canceled";
    },
  };
  markPaid(id: string) {
    const i = this.invoices.get(id)!;
    Object.assign(i, {
      status: "paid",
      amountPaid: i.total,
      paymentVerified: true,
      paidAt: now.getTime() / 1000,
    });
  }
  line(
    i: Invoice,
    price: string,
    product: string,
    amount: number,
    recurring = true,
    start?: number,
    end?: number,
  ) {
    const sub = this.subscriptions.get(i.subscription!)!;
    return {
      invoice: i.id,
      subscription: recurring ? i.subscription : null,
      price,
      product,
      amount,
      recurring,
      proration: false,
      quantity: 1,
      currency: "usd",
      start: start ?? sub.start,
      end: end ?? sub.end,
    };
  }
  makeInvoice(
    m: Membership,
    tier: Tier,
    sub: string,
    id: string,
    start: number,
    end: number,
    includeBase: boolean,
  ) {
    this.subscriptions.get(sub)!.start = start;
    this.subscriptions.get(sub)!.end = end;
    const i: Invoice = {
      id,
      customer: m.customer_id!,
      subscription: sub,
      livemode: false,
      status: "draft",
      reason:
        id === "in_initial" ? "subscription_create" : "subscription_cycle",
      currency: "usd",
      autoAdvance: false,
      collectionMethod: "send_invoice",
      hostedUrl: "https://invoice.stripe.com/i/fixture",
      amountPaid: 0,
      amountDue: 0,
      total: 0,
      taxExclusive: 0,
      totalExcludingTax: 0,
      automaticTaxComplete: false,
      paidAt: null,
      lines: [],
      adjusted: false,
      paymentVerified: false,
      financialState: "paid",
    };
    i.lines.push(this.line(i, "price_delivery", "prod_delivery", 0));
    if (includeBase) {
      const baseEnd = new Date(start * 1000);
      baseEnd.setUTCMonth(baseEnd.getUTCMonth() + tier.billing!.months);
      i.lines.push(
        this.line(
          i,
          tier.billing!.price_id,
          tier.product_id,
          tier.billing!.amount,
          true,
          start,
          baseEnd.getTime() / 1000,
        ),
      );
    }
    if (id === "in_initial")
      i.lines.push(
        this.line(
          i,
          tier.shipping!.price_id,
          "prod_postage",
          tier.shipping!.amount,
          false,
        ),
      );
    i.total = i.lines.reduce((sum, l) => sum + l.amount, 0);
    i.amountDue = i.total;
    i.totalExcludingTax = i.total;
    this.invoices.set(id, i);
    return i;
  }
}

beforeAll(() => migrate(pool));
afterEach(() => vi.unstubAllEnvs());
afterAll(() => pool.end());
beforeEach(async () => {
  rate.amount = 625;
  await pool.query("TRUNCATE grim.program,grim.staff_signup_notices CASCADE");
  await seedSandbox(pool);
  await pool.query(
    "UPDATE grim.program SET enabled=true,billing_policy='notice_shipping_v1',tiers=$1",
    [JSON.stringify(tiers)],
  );
  now = new Date("2026-11-02T18:00:00Z");
  billing = new ManagedFake();
  c = new Grimmunity(pool, billing, "sandbox", () => now);
});

it("retains all twelve prepaid monthly deliveries and charges membership again only at annual renewal", async () => {
  const m = await firstPaid();
  vi.stubEnv("GRIM_CUSTOMER_PURCHASE_EMAILS_FROM", "2026-11-24T00:00:00Z");
  for (let month = 1; month <= 12; month++) {
    const start = new Date(Date.UTC(2026, 10 + month, 2, 18));
    const end = new Date(Date.UTC(2026, 11 + month, 2, 18));
    const monthKey = start.toISOString().slice(0, 7),
      nextKey = end.toISOString().slice(0, 7);
    now = start;
    await saveEdition(c, "staff", {
      action: "edition",
      month: monthKey,
      title: `Paid delivery ${month}`,
      enrollment_open: `${monthKey}-01T00:00`,
      enrollment_close: `${nextKey}-01T00:00`,
      payment_cutoff: `${nextKey}-08T00:00`,
      address_cutoff: `${nextKey}-08T00:00`,
      dispatch_start: `${nextKey}-08T00:00`,
      dispatch_end: `${nextKey}-15T00:00`,
      state: "open",
    });
    const invoice = billing.makeInvoice(
      m,
      m.tier_snapshot,
      m.subscription_id!,
      `in_month_${month}`,
      start.getTime() / 1000,
      end.getTime() / 1000,
      month === 12,
    );
    rate.amount = 600 + month;
    await prepareRenewal(c, shipping, m.id, invoice.id);
    await finishRenewal(c, invoice.id);
    const cycle = (
      await pool.query<BillingCycle>(
        "SELECT * FROM grim.billing_cycles WHERE invoice_id=$1",
        [invoice.id],
      )
    ).rows[0];
    expect(cycle.membership_amount).toBe(month === 12 ? 32400 : 0);
    await delivered(cycle, start);
    now = new Date(cycle.charge_at!);
    await collectRenewal(c, invoice.id, true);
    expect((await pool.query("SELECT * FROM grim.fulfillments")).rowCount).toBe(
      month + 1,
    );
  }
  expect(
    (await pool.query("SELECT * FROM grim.prepaid_periods")).rowCount,
  ).toBe(2);
  expect(billing.payCalls).toBe(12);
  const receipts = await pool.query("SELECT dedupe_key, subject FROM grim.outbox WHERE dedupe_key LIKE 'sandbox:purchase:%'");
  expect(receipts.rows).toEqual([{
    dedupe_key: "sandbox:purchase:in_month_12",
    subject: `Payment confirmed: ${m.tier_snapshot.name} (12 months prepaid)`,
  }]);
});

it("replaying an old completed checkout never turns a later invoice into a new initial payment", async () => {
  const m = await firstPaid(),
    cycle = await renewal(m);
  await c.process({
    id: `evt_${randomUUID()}`,
    type: "checkout.session.completed",
    object_id: [...billing.sessions.keys()][0],
    livemode: false,
  });
  expect(
    (await pool.query("SELECT * FROM grim.billing_cycles WHERE initial"))
      .rowCount,
  ).toBe(1);
  expect(
    (
      await pool.query(
        "SELECT initial FROM grim.billing_cycles WHERE invoice_id=$1",
        [cycle.invoice_id],
      )
    ).rows[0].initial,
  ).toBe(false);
});

it("staff can issue a fresh notice after delivery review, without bypassing the new seven-day wait", async () => {
  const m = await firstPaid(),
    cycle = await renewal(m);
  await delivered(cycle);
  await pool.query("UPDATE grim.outbox SET delivery_failed_at=$2 WHERE id=$1", [
    cycle.notice_id,
    now,
  ]);
  await collectRenewal(c, cycle.invoice_id, true);
  await reissueNotice(
    c,
    "staff",
    cycle.invoice_id,
    "Email delivery reviewed with the member",
  );
  const next = (
    await pool.query<BillingCycle>(
      "SELECT * FROM grim.billing_cycles WHERE invoice_id=$1",
      [cycle.invoice_id],
    )
  ).rows[0];
  expect(next.notice_version).toBe(2);
  expect(next.notice_id).not.toBe(cycle.notice_id);
  now = new Date(next.charge_at!);
  await collectRenewal(c, cycle.invoice_id, true);
  expect(billing.payCalls).toBe(0);
});

it("a staff review note cannot authorize a changed invoice or address", async () => {
  const m = await firstPaid(),
    cycle = await renewal(m);
  billing.invoices.get(cycle.invoice_id)!.total++;
  await expect(
    reissueNotice(c, "staff", cycle.invoice_id, "Reviewed with the customer"),
  ).rejects.toThrow("renewal_needs_review");
  expect(billing.payCalls).toBe(0);
});

it("restored payment after a won dispute requires staff review before a held delivery is released", async () => {
  await firstPaid();
  billing.invoices.get("in_initial")!.financialState = "disputed";
  await c.reconcileInvoice("in_initial");
  await expect(
    c.releaseHold("staff", "in_initial", "Checking the dispute"),
  ).rejects.toThrow("financial_hold_active");
  billing.invoices.get("in_initial")!.financialState = "paid";
  await c.releaseHold(
    "staff",
    "in_initial",
    "Stripe confirmed the dispute is won",
  );
  expect(
    (await pool.query("SELECT financial_state FROM grim.prepaid_periods"))
      .rows[0].financial_state,
  ).toBe("paid");
  expect(
    (await pool.query("SELECT state FROM grim.fulfillments")).rows[0].state,
  ).toBe("paid");
});

it("missing prepaid coverage prevents a shipping-only payment from granting a delivery", async () => {
  const m = await firstPaid(),
    cycle = await renewal(m);
  await delivered(cycle);
  now = new Date(cycle.charge_at!);
  await pool.query(
    "UPDATE grim.prepaid_periods SET period_end='2026-12-02T18:00:00Z'",
  );
  await collectRenewal(c, cycle.invoice_id, true);
  expect(billing.payCalls).toBe(0);
});
async function join(months: BillingMonths = 12, tierId: Tier["id"] = "grimm_keeper",
  calendar?: { firstMonth: string; extras: string[] }) {
  const quote = await quoteMembership(c, shipping, "collector", {
    tierId,
    extras: calendar?.extras,
    address: delivery,
  });
  await c.checkout(
    { id: "collector", email: "collector@example.invalid" },
    {
      requestKey: randomUUID(),
      tierId,
      ...calendar,
      ...(tierId === "grimm_starter" && { preferences: { preferred_colors: ["Purple","Blue","Red","Teal","Pink","Yellow"], avoided_colors: [] } }),
      billingMonths: months,
      termsVersion: "sandbox-review-v1",
      country: "US",
      consent: true,
      shippingQuoteId: quote.id,
    },
  );
  const r = (
    await pool.query<Reservation>("SELECT * FROM grim.reservations LIMIT 1")
  ).rows[0];
  const s = billing.sessions.get(r.session_id!)!;
  s.state = "complete";
  s.setupIntent = "seti_fixture";
  await c.process({
    id: `evt_${randomUUID()}`,
    type: "checkout.session.completed",
    object_id: s.id,
    livemode: false,
  });
  return (
    await pool.query<Membership>("SELECT * FROM grim.memberships LIMIT 1")
  ).rows[0];
}
async function firstPaid(months: BillingMonths = 12) {
  const m = await join(months);
  billing.markPaid("in_initial");
  await c.reconcileInvoice("in_initial");
  return m;
}
async function renewal(m: Membership, includeBase = false) {
  now = new Date("2026-12-02T18:00:00Z");
  const i = billing.makeInvoice(
    m,
    m.tier_snapshot,
    m.subscription_id!,
    "in_renewal",
    now.getTime() / 1000,
    Date.parse("2027-01-02T18:00:00Z") / 1000,
    includeBase,
  );
  rate.amount = 695;
  await prepareRenewal(c, shipping, m.id, i.id);
  await finishRenewal(c, i.id);
  return (
    await pool.query<BillingCycle>(
      "SELECT * FROM grim.billing_cycles WHERE invoice_id=$1",
      [i.id],
    )
  ).rows[0];
}
async function delivered(cycle: BillingCycle, when = now) {
  await pool.query(
    "UPDATE grim.outbox SET state='sent',sent_at=$2,delivered_at=$2,provider_id=$3 WHERE id=$1",
    [cycle.notice_id, when, `email_${cycle.notice_id}`],
  );
}

it.each([1, 6, 12] as const)(
  "saves the %i-month choice and requires a separate first invoice payment",
  async (months) => {
    rate.amount = 625;
    const m = await join(months);
    vi.stubEnv("GRIM_CUSTOMER_PURCHASE_EMAILS_FROM", "2026-11-02T18:00:00Z");
    expect(m.tier_snapshot.billing?.months).toBe(months);
    expect((await pool.query("SELECT id FROM grim.staff_signup_notices")).rowCount).toBe(0);
    expect(billing.payCalls).toBe(0);
    expect((await pool.query("SELECT * FROM grim.fulfillments")).rowCount).toBe(
      0,
    );
    const info = await c.confirmation(
      "collector",
      [...billing.sessions.keys()][0],
    );
    expect(info.invoiceUrl).toBe("https://invoice.stripe.com/i/fixture");
    billing.markPaid("in_initial");
    await c.reconcileInvoice("in_initial");
    expect((await pool.query("SELECT * FROM grim.fulfillments")).rowCount).toBe(
      1,
    );
    await c.reconcileInvoice("in_initial");
    const receipts = await pool.query("SELECT subject, body FROM grim.outbox WHERE dedupe_key='sandbox:purchase:in_initial'");
    expect(receipts.rowCount).toBe(1);
    const term = months === 1 ? "monthly" : `${months} months prepaid`;
    expect(receipts.rows[0].subject).toBe(`Payment confirmed: ${m.tier_snapshot.name} (${term})`);
    expect(receipts.rows[0].body).toContain(`Membership: ${m.tier_snapshot.name}\nBilling term: ${term}`);
    expect((await pool.query("SELECT kind, subject FROM grim.staff_signup_notices")).rows).toEqual([{
      kind: "subscription", subject: `New paid membership: ${m.tier_snapshot.name} (${months === 1 ? "monthly" : months + " months prepaid"})`,
    }]);
    expect(
      (await pool.query("SELECT * FROM grim.prepaid_periods")).rows[0].amount,
    ).toBe(membershipBilling(3000, months).amount);
  },
);
it("quotes monthly postage, itemizes a shipping-only renewal, and charges once after a delivered seven-day notice", async () => {
  vi.stubEnv("GRIM_CUSTOMER_PURCHASE_EMAILS_FROM", "2026-11-01T00:00:00Z");
  const m = await firstPaid(),
    cycle = await renewal(m);
  expect(cycle).toMatchObject({
    membership_amount: 0,
    shipping_amount: 695,
    total: 695,
    state: "noticed",
  });
  const message = (
    await pool.query("SELECT * FROM grim.outbox WHERE id=$1", [cycle.notice_id])
  ).rows[0];
  expect(message.body).toContain("Membership: $0.00 (already prepaid)");
  expect(message.body).toContain("Shipping: $6.95");
  expect(message.body).toContain("Total: $6.95");
  now = new Date(cycle.charge_at!);
  await collectRenewal(c, cycle.invoice_id, true);
  expect(billing.payCalls).toBe(0);
  await delivered(cycle, new Date("2026-12-02T18:00:00Z"));
  now = new Date("2026-12-08T18:00:00Z");
  await collectRenewal(c, cycle.invoice_id, true);
  expect(billing.payCalls).toBe(0);
  now = new Date(cycle.charge_at!);
  await Promise.all([
    collectRenewal(c, cycle.invoice_id, true),
    collectRenewal(c, cycle.invoice_id, true),
  ]);
  expect(billing.payCalls).toBe(1);
  expect((await pool.query("SELECT id FROM grim.staff_signup_notices")).rowCount).toBe(1);
  expect((await pool.query("SELECT dedupe_key FROM grim.outbox WHERE dedupe_key LIKE 'sandbox:purchase:%'")).rows).toEqual([{dedupe_key: "sandbox:purchase:in_initial"}]);
  expect((await pool.query("SELECT tier_snapshot FROM grim.entitlements WHERE invoice_id='in_renewal'")).rows[0].tier_snapshot.shipping.amount).toBe(695);
  expect((await pool.query("SELECT * FROM grim.fulfillments")).rowCount).toBe(
    2,
  );
  expect(
    (
      await pool.query(
        "SELECT coverage_invoice_id FROM grim.entitlements WHERE invoice_id='in_renewal'",
      )
    ).rows[0].coverage_invoice_id,
  ).toBe("in_initial");
});
it("includes membership again in each monthly renewal", async () => {
  const m = await firstPaid(1),
    cycle = await renewal(m, true);
  expect(cycle.membership_amount).toBe(3000);
  expect(cycle.total).toBe(3695);
});

it.each([
  ["grimm_keeper", 1],
  ["grimm_starter", 6],
] as const)("does not rebill December signup or postage on a shifted %s invoice", async (tier, months) => {
  now = new Date("2026-12-02T17:00:00Z");
  billing.firstPeriodStart = now.getTime() / 1000;
  const m = await join(months, tier);
  billing.markPaid("in_initial");
  await c.reconcileInvoice("in_initial");
  expect((await pool.query("SELECT allocated FROM grim.entitlements")).rows).toEqual([{ allocated: true }]);
  await renewal(m, months === 1);
  expect(billing.invoices.get("in_renewal")!.status).toBe("draft");
  expect((await pool.query("SELECT reason FROM grim.exceptions WHERE invoice_id='in_renewal'")).rows)
    .toEqual([{ reason: "duplicate_edition_payment" }]);
  expect((await pool.query("SELECT 1 FROM grim.billing_cycles WHERE NOT initial")).rowCount).toBe(0);
  expect(billing.payCalls).toBe(0);
});

it.each([6, 12] as const)("allows only December postage for a prepaid %i-month Grimm Path", async months => {
  const m = await join(months, "grimm_starter");
  billing.markPaid("in_initial");
  await c.reconcileInvoice("in_initial");
  await renewal(m, true);
  expect((await pool.query("SELECT reason FROM grim.exceptions WHERE invoice_id='in_renewal'")).rows)
    .toEqual([{ reason: "membership_already_paid" }]);
  expect(billing.invoices.get("in_renewal")!.status).toBe("draft");
  expect(billing.payCalls).toBe(0);
  // A corrected shipping-only draft can be processed after review.
  const cycle = await renewal(m);
  expect(cycle.membership_amount).toBe(0);
  await delivered(cycle);
  now = new Date(cycle.charge_at!);
  await collectRenewal(c, cycle.invoice_id, true);
  expect(billing.invoices.get("in_renewal")!.amountPaid).toBe(rate.amount);
  expect(billing.payCalls).toBe(1);
});

it("rechecks a Grimmoire payment recorded between notice and collection", async () => {
  const m = await firstPaid(1);
  const cycle = await renewal(m, true);
  await delivered(cycle);
  await pool.query(`INSERT INTO grim.entitlements
    (invoice_id,membership_id,edition_id,amount_paid,currency,paid_at,allocated,tier_snapshot)
    SELECT 'in_other',$1,id,3695,'usd',$2,true,$3 FROM grim.editions WHERE month='2026-12'`,
    [m.id, now, m.tier_snapshot]);
  now = new Date(cycle.charge_at!);
  await collectRenewal(c, cycle.invoice_id, true);
  expect(billing.payCalls).toBe(0);
  expect((await pool.query("SELECT hold_reason FROM grim.billing_cycles WHERE NOT initial")).rows)
    .toEqual([{ hold_reason: "duplicate_edition_payment" }]);
});

it("stops a membership charge if prepaid coverage was confirmed after notice", async () => {
  const m = await firstPaid(1);
  const cycle = await renewal(m, true);
  await delivered(cycle);
  await pool.query("UPDATE grim.prepaid_periods SET period_end=$1", [cycle.period_end]);
  now = new Date(cycle.charge_at!);
  await collectRenewal(c, cycle.invoice_id, true);
  expect(billing.payCalls).toBe(0);
  expect((await pool.query("SELECT hold_reason FROM grim.billing_cycles WHERE NOT initial")).rows)
    .toEqual([{ hold_reason: "membership_already_paid" }]);
});
it.each([
  "address",
  "amount",
  "delivery_failed",
  "subscription",
  "collection_disabled",
])(
  "blocks automatic payment when %s changes or is unavailable",
  async (kind) => {
    const m = await firstPaid(),
      cycle = await renewal(m);
    await delivered(cycle);
    now = new Date(cycle.charge_at!);
    if (kind === "address")
      billing.customers.get(m.customer_id!)!.address!.postal_code = "83442";
    if (kind === "amount") billing.invoices.get(cycle.invoice_id)!.total++;
    if (kind === "delivery_failed")
      await pool.query(
        "UPDATE grim.outbox SET delivery_failed_at=$2 WHERE id=$1",
        [cycle.notice_id, now],
      );
    if (kind === "subscription")
      billing.subscriptions.get(m.subscription_id!)!.validPlan = false;
    await collectRenewal(c, cycle.invoice_id, kind !== "collection_disabled");
    expect(billing.payCalls).toBe(0);
  },
);
it("sends a new notice when delivery is too late for the scheduled date", async () => {
  await pool.query(
    "UPDATE grim.editions SET payment_cutoff='2027-01-08T00:00:00Z',address_cutoff='2027-01-08T00:00:00Z',dispatch_start='2027-01-08T00:00:00Z',dispatch_end='2027-01-15T00:00:00Z' WHERE month='2026-12'",
  );
  const m = await firstPaid(),
    cycle = await renewal(m);
  now = new Date(cycle.charge_at!);
  await delivered(cycle, now);
  await collectRenewal(c, cycle.invoice_id, true);
  const next = (
    await pool.query<BillingCycle>(
      "SELECT * FROM grim.billing_cycles WHERE invoice_id=$1",
      [cycle.invoice_id],
    )
  ).rows[0];
  expect(next.notice_id).not.toBe(cycle.notice_id);
  expect(next.notice_version).toBe(2);
  expect(billing.payCalls).toBe(0);
});
it("does not retry an ambiguous payment", async () => {
  const m = await firstPaid(),
    cycle = await renewal(m);
  await delivered(cycle);
  now = new Date(cycle.charge_at!);
  billing.paymentUncertain = true;
  await collectRenewal(c, cycle.invoice_id, true);
  await collectRenewal(c, cycle.invoice_id, true);
  expect(billing.payCalls).toBe(1);
  expect(
    (
      await pool.query(
        "SELECT state FROM grim.billing_cycles WHERE invoice_id=$1",
        [cycle.invoice_id],
      )
    ).rows[0].state,
  ).toBe("hold");
});
it("cancels annual membership renewal at the end of paid coverage while retaining monthly delivery", async () => {
  const m = await firstPaid();
  await cancelManaged(c, "collector", m.id);
  expect(billing.cancelEnds[0].toISOString()).toBe("2027-11-02T18:00:00.000Z");
  const cycle = await renewal(m);
  expect(cycle.state).toBe("noticed");
  expect(cycle.membership_amount).toBe(0);
});
it("blocks cancellation by a different account", async () => {
  const m = await firstPaid();
  await expect(cancelManaged(c, "somebody_else", m.id)).rejects.toThrow(
    "membership_not_found",
  );
  expect(billing.cancelEnds).toHaveLength(0);
});
it("a refund of prepaid membership holds remaining deliveries even if its webhook was missed", async () => {
  const m = await firstPaid(),
    cycle = await renewal(m);
  await delivered(cycle);
  now = new Date(cycle.charge_at!);
  billing.invoices.get("in_initial")!.financialState = "refunded";
  await collectRenewal(c, cycle.invoice_id, true);
  expect(billing.payCalls).toBe(0);
  expect(
    (await pool.query("SELECT financial_state FROM grim.prepaid_periods"))
      .rows[0].financial_state,
  ).toBe("hold");
  expect(
    (await pool.query("SELECT state FROM grim.fulfillments")).rows[0].state,
  ).toBe("hold");
});
it("expires an unpaid initial invoice without buying postage or charging a card", async () => {
  const m = await join();
  now = new Date("2026-11-02T20:00:00Z");
  await runManagedMember(c, shipping, m, true);
  expect(billing.invoices.get("in_initial")!.status).toBe("void");
  expect(billing.payCalls).toBe(0);
  expect(
    (await pool.query("SELECT seat_held FROM grim.memberships")).rows[0]
      .seat_held,
  ).toBe(false);
  expect(
    (await pool.query("SELECT state FROM grim.reservations")).rows[0].state,
  ).toBe("released");
});

it("verifies signed delivery receipts, rejects forgeries, and never clears a later bounce", async () => {
  const m = await firstPaid(),
    cycle = await renewal(m);
  const email = "email_signed_fixture",
    secret = Buffer.from("a-strong-fixture-webhook-secret").toString("base64");
  process.env.GRIM_RESEND_WEBHOOK_SECRET = `whsec_${secret}`;
  await pool.query(
    "UPDATE grim.outbox SET state='sent',provider_id=$2 WHERE id=$1",
    [cycle.notice_id, email],
  );
  const deliveredAt = new Date("2026-12-03T00:00:00Z");
  const bouncedAt = new Date("2026-12-04T00:00:00Z");
  const req = (type: string, occurredAt: Date, valid = true) => {
    const payload = JSON.stringify({
      type,
      created_at: occurredAt.toISOString(),
      data: {
        email_id: email,
        tags: { grim_outbox: cycle.notice_id, grim_mode: "sandbox" },
      },
    });
    const stamp = String(Math.floor(Date.now() / 1000)),
      id = "msg_fixture";
    const signature = createHmac("sha256", Buffer.from(secret, "base64"))
      .update(`${id}.${stamp}.${payload}`)
      .digest("base64");
    return new Request("http://localhost/api/grimmunity/notice-delivery", {
      method: "POST",
      body: payload,
      headers: {
        "svix-id": id,
        "svix-timestamp": stamp,
        "svix-signature": `v1,${valid ? signature : "invalid"}`,
      },
    });
  };
  await expect(
    receiveNoticeDelivery(
      pool,
      "sandbox",
      req("email.delivered", deliveredAt, false),
      deliveredAt,
    ),
  ).rejects.toThrow("invalid_webhook");
  await receiveNoticeDelivery(
    pool,
    "sandbox",
    req("email.delivered", deliveredAt),
    deliveredAt,
  );
  await receiveNoticeDelivery(
    pool,
    "sandbox",
    req("email.bounced", bouncedAt),
    bouncedAt,
  );
  await receiveNoticeDelivery(
    pool,
    "sandbox",
    req("email.delivered", deliveredAt),
    new Date("2026-12-05"),
  );
  const record = (
    await pool.query("SELECT * FROM grim.outbox WHERE id=$1", [cycle.notice_id])
  ).rows[0];
  expect(record.delivered_at.toISOString()).toBe("2026-12-03T00:00:00.000Z");
  expect(record.delivery_failed_at).not.toBeNull();
});

it.each([1, 12] as const)(
  "replaces an unpaid %i-month member's invoice after a new address and quote, with a fresh notice",
  async (months) => {
    const m = await firstPaid(months),
      old = await renewal(m, months === 1);
    await delivered(old);
    billing.customers.get(m.customer_id!)!.address!.postal_code = "83442";
    now = new Date(old.charge_at!);
    await collectRenewal(c, old.invoice_id, true);
    expect(billing.payCalls).toBe(0);
    await pool.query(
      "UPDATE grim.editions SET payment_cutoff='2027-01-08T00:00:00Z',address_cutoff='2027-01-08T00:00:00Z',dispatch_start='2027-01-08T00:00:00Z',dispatch_end='2027-01-15T00:00:00Z' WHERE month='2026-12'",
    );
    rate.amount = 825;
    const replacement = await replaceRenewal(
      c,
      shipping,
      "staff",
      old.invoice_id,
      "New delivery address confirmed with the member",
    );
    expect(billing.invoices.get(old.invoice_id)!.status).toBe("void");
    const cycle = (
      await pool.query<BillingCycle>(
        "SELECT * FROM grim.billing_cycles WHERE invoice_id=$1",
        [replacement],
      )
    ).rows[0];
    expect(cycle.state).toBe("noticed");
    expect(cycle.address_snapshot.postal_code).toBe("83442");
    expect(cycle.shipping_amount).toBe(825);
    expect(cycle.membership_amount).toBe(months === 1 ? 3000 : 0);
    expect(cycle.notice_id).not.toBe(old.notice_id);
    expect(
      await replaceRenewal(
        c,
        shipping,
        "staff",
        old.invoice_id,
        "Retry after confirming provider result",
      ),
    ).toBe(replacement);
    expect(
      (await pool.query("SELECT * FROM grim.billing_cycles")).rowCount,
    ).toBe(3);
    await collectRenewal(c, replacement, true);
    expect(billing.payCalls).toBe(0);
    await delivered(cycle, now);
    now = new Date(cycle.charge_at!);
    await collectRenewal(c, replacement, true);
    expect(billing.payCalls).toBe(1);
    expect((await pool.query("SELECT * FROM grim.fulfillments")).rowCount).toBe(
      2,
    );
  },
);

it("a payment racing invoice replacement blocks the replacement without charging twice", async () => {
  const m = await firstPaid(),
    cycle = await renewal(m);
  billing.replacementRace = true;
  await expect(
    replaceRenewal(
      c,
      shipping,
      "staff",
      cycle.invoice_id,
      "Confirm address before sending another notice",
    ),
  ).rejects.toThrow("replacement_needs_review");
  expect(
    (await pool.query("SELECT state FROM grim.billing_replacements")).rows[0]
      .state,
  ).toBe("review");
  expect(billing.payCalls).toBe(0);
  expect(
    [...billing.invoices.values()].filter((i) => i.reason === "manual"),
  ).toHaveLength(0);
});

it("a failed carrier quote is visible and safely retryable without payment or a notice", async () => {
  const m = await firstPaid();
  now = new Date("2026-12-02T18:00:00Z");
  const i = billing.makeInvoice(
    m,
    m.tier_snapshot,
    m.subscription_id!,
    "in_quote_failed",
    now.getTime() / 1000,
    Date.parse("2027-01-02T18:00:00Z") / 1000,
    false,
  );
  await prepareRenewal(
    c,
    {
      ...shipping,
      quote: async () => {
        throw Error("Provider unavailable");
      },
    },
    m.id,
    i.id,
  );
  await finishRenewal(c, i.id);
  let cycle = (
    await pool.query<BillingCycle>(
      "SELECT * FROM grim.billing_cycles WHERE invoice_id=$1",
      [i.id],
    )
  ).rows[0];
  expect(cycle.state).toBe("preparing");
  expect(cycle.rate).toBeNull();
  expect(cycle.notice_id).toBeNull();
  expect(cycle.hold_reason).toBe("shipping_quote_failed");
  await prepareRenewal(c, shipping, m.id, i.id);
  await finishRenewal(c, i.id);
  cycle = (
    await pool.query<BillingCycle>(
      "SELECT * FROM grim.billing_cycles WHERE invoice_id=$1",
      [i.id],
    )
  ).rows[0];
  expect(cycle.state).toBe("noticed");
  expect(billing.payCalls).toBe(0);
});

it("does not automatically charge for an edition after its payment cutoff", async () => {
  const m = await firstPaid(),
    cycle = await renewal(m);
  await delivered(cycle);
  now = new Date("2026-12-12T18:00:00Z");
  await collectRenewal(c, cycle.invoice_id, true);
  expect(billing.payCalls).toBe(0);
  expect(
    (
      await pool.query(
        "SELECT hold_reason FROM grim.billing_cycles WHERE invoice_id=$1",
        [cycle.invoice_id],
      )
    ).rows[0].hold_reason,
  ).toBe("edition_not_ready_for_payment");
});

it.each([
  ["grimm_keeper", "GRIM_ROLLING_MEMBERSHIPS"],
  ["aceo_prints", "ACEO_ROLLING_MEMBERSHIPS"],
  ["aceo_originals", "ACEO_ROLLING_MEMBERSHIPS"],
] as const)("fulfills the reserved %s edition when Stripe starts the subscription after midnight", async (tierId, setting) => {
  vi.stubEnv(setting, "open");
  now = new Date("2026-11-01T05:59:50Z"); // October in Boise.
  billing.firstPeriodStart = Date.parse("2026-11-01T06:00:10Z") / 1000;
  await join(1, tierId);
  now = new Date("2026-11-01T06:01:00Z");
  billing.markPaid("in_initial");
  await c.reconcileInvoice("in_initial");
  const result = await pool.query("SELECT e.month FROM grim.fulfillments f JOIN grim.editions e ON e.id=f.edition_id");
  expect(result.rows).toEqual([{ month: "2026-10" }]);
});

it("keeps Grimm checkout open across the Boise month boundary and supports an explicit pause", async () => {
  vi.stubEnv("GRIM_ROLLING_MEMBERSHIPS", "open");
  now = new Date("2027-03-01T06:59:45Z");
  const quote = await quoteMembership(c, shipping, "collector", { tierId: "grimm_keeper", address: delivery });
  const input = { requestKey: randomUUID(), consent: true, termsVersion: "sandbox-review-v1", country: "US",
    tierId: "grimm_keeper", billingMonths: 6, shippingQuoteId: quote.id };
  const owner = { id: "collector", email: "collector@example.invalid" };
  const reservation = await c.reserve(owner, input);
  expect(reservation.expires_at.getTime() - now.getTime()).toBe(45 * 60000);
  expect(reservation.tier_snapshot.rolling_signup_at).toBe(now.toISOString());
  expect(reservation.tier_snapshot.billing?.months).toBe(6);
  now = new Date("2027-03-01T07:00:01Z");
  expect((await c.reserve(owner, input)).id).toBe(reservation.id);
  const months = await pool.query("SELECT month,state FROM grim.editions WHERE month>='2027-02' ORDER BY month");
  expect(months.rows).toEqual([{ month: "2027-02", state: "closed" }, { month: "2027-03", state: "closed" }]);
  await expect(quoteMembership(c, shipping, "collector", { tierId: "aceo_prints", address: delivery }))
    .rejects.toThrow("enrollment_closed");
  vi.stubEnv("GRIM_ROLLING_MEMBERSHIPS", "paused");
  await expect(c.reserve(owner, input)).rejects.toThrow("enrollment_closed");
  await expect(c.materialize(reservation.id)).rejects.toThrow("enrollment_closed");
});

it.each([
  ["grimm_keeper", 1, 3000],
  ["grimm_starter", 6, 0],
  ["grimm_keeper", 12, 0],
] as const)("recovers a draft edition for an existing %s (%i months) without releasing other mail", async (tier, months, fee) => {
  const m = await join(months, tier);
  billing.markPaid("in_initial");
  await c.reconcileInvoice("in_initial");
  vi.stubEnv("GRIM_ROLLING_MEMBERSHIPS", "open");
  vi.stubEnv("GRIM_FIRST_OF_MONTH", "approved");
  vi.stubEnv("GRIM_SEND_EMAILS", "disabled");
  vi.stubEnv("GRIM_EXISTING_RENEWAL_NOTICES", "disabled");
  vi.stubEnv("GRIM_TEST_EMAIL", "sink@example.invalid");
  vi.stubEnv("RESEND_API_KEY", "re_fixture");
  vi.stubEnv("RESEND_FROM_EMAIL", "test@example.invalid");
  const mail = vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
    new Response(JSON.stringify({ id: "email_renewal" }), { status: 200 }));
  try {
    await pool.query(`UPDATE grim.editions SET state='draft',
      payment_cutoff='2027-01-08',address_cutoff='2027-01-08',
      dispatch_start='2027-01-08',dispatch_end='2027-01-15' WHERE month='2026-12'`);
    await pool.query(`INSERT INTO grim.outbox(id,program_id,membership_id,dedupe_key,subject,body)
      VALUES($1,'sandbox',$2,'sandbox:shipped:old','Old shipping update','Unrelated')`, [randomUUID(), m.id]);
    await renewal(m, months === 1);
    const getCycle = async () => (await pool.query<BillingCycle>(
      "SELECT * FROM grim.billing_cycles WHERE invoice_id='in_renewal'")).rows[0];
    expect(await getCycle()).toBeUndefined();
    expect((await pool.query("SELECT reason FROM grim.exceptions WHERE resolved_at IS NULL")).rows)
      .toEqual([{ reason: "edition_not_ready_for_payment" }]);
    now = new Date("2026-12-16T12:30:00Z");
    await pool.query("UPDATE grim.editions SET state='open' WHERE month='2026-12'");
    const run = (approved = false) => runManagedMember(c, shipping, m, approved);
    await run();
    const original = await getCycle();
    expect(original).toMatchObject({ state: "noticed", membership_amount: fee, shipping_amount: 695, total: fee + 695 });
    expect((await pool.query("SELECT 1 FROM grim.exceptions WHERE resolved_at IS NULL")).rowCount).toBe(0);
    await drainOutbox(pool, "sandbox", true, { scope: "rolling" });
    expect(mail).not.toHaveBeenCalled();
    expect(billing.payCalls).toBe(0);

    // Approval comes too late for the queued date. Only the revised notice can leave.
    now = new Date("2026-12-19T12:30:00Z");
    const hash = createHash("sha256").update("in_renewal").digest("hex");
    vi.stubEnv("GRIM_EXISTING_RENEWAL_NOTICES", "2027-01:" + hash);
    await run();
    expect(mail).not.toHaveBeenCalled();
    vi.stubEnv("GRIM_EXISTING_RENEWAL_NOTICES", "2026-12:" + hash);
    await run();
    await run();
    const current = await getCycle();
    expect(current.notice_id).not.toBe(original.notice_id);
    expect(current.charge_at).toEqual(new Date("2026-12-27T12:00:00Z"));
    expect(mail).toHaveBeenCalledTimes(1);
    const message = JSON.parse(String(mail.mock.calls[0][1]?.body));
    expect(message.text).toContain("Dec 27, 2026");
    expect(message.text).toContain(fee ? "Membership: $30.00" : "Membership: $0.00 (already prepaid)");
    expect((await pool.query("SELECT state FROM grim.outbox WHERE dedupe_key='sandbox:shipped:old'")).rows[0].state).toBe("pending");
    expect((await pool.query("SELECT id FROM grim.outbox WHERE state='sent'")).rows).toEqual([{ id: current.notice_id }]);
    vi.stubEnv("GRIM_EXISTING_RENEWAL_COLLECTION", "2026-12:" + hash);
    await run();
    expect(billing.payCalls).toBe(0);
    const at = current.charge_at!.getTime();
    await delivered(current, new Date(at - 7 * 86400000));
    now = new Date(at - 1);
    await run();
    expect(billing.payCalls).toBe(0);
    now = new Date(at);
    for (const grant of ["disabled", "2027-01:" + hash, "2026-12:" + "0".repeat(64)]) {
      vi.stubEnv("GRIM_EXISTING_RENEWAL_COLLECTION", grant);
      await run();
      expect(billing.payCalls).toBe(0);
    }
    vi.stubEnv("GRIM_EXISTING_RENEWAL_COLLECTION", "2026-12:" + hash);
    await run();
    await run();
    expect(billing.payCalls).toBe(1);
    expect(billing.invoices.get("in_renewal")!.amountPaid).toBe(fee + 695);
    expect((await pool.query("SELECT coverage_invoice_id FROM grim.entitlements WHERE invoice_id='in_renewal'")).rows)
      .toEqual([{ coverage_invoice_id: fee ? "in_renewal" : "in_initial" }]);
    expect((await pool.query("SELECT 1 FROM grim.fulfillments WHERE invoice_id='in_renewal'")).rowCount).toBe(1);
  } finally {
    mail.mockRestore();
  }
});

it("holds an existing renewal when a stale notice might already have been sent", async () => {
  const m = await firstPaid(6);
  const cycle = await renewal(m);
  await pool.query("UPDATE grim.outbox SET first_attempt_at=$2 WHERE id=$1", [cycle.notice_id, now]);
  vi.stubEnv("GRIM_EXISTING_RENEWAL_NOTICES", "approved");
  now = new Date("2026-12-04T18:00:00Z");
  await runManagedMember(c, shipping, m, true);
  expect((await pool.query("SELECT state,hold_reason FROM grim.billing_cycles WHERE invoice_id=$1", [cycle.invoice_id])).rows[0])
    .toEqual({ state: "hold", hold_reason: "renewal_notice_delivery_uncertain" });
  expect(billing.payCalls).toBe(0);
});

it.each([true, false])("scopes new renewal notices and collection to rolling signups (rolling=%s)", async (isNew) => {
  if (isNew) vi.stubEnv("GRIM_ROLLING_MEMBERSHIPS", "open");
  const member = await firstPaid(6);
  vi.stubEnv("GRIM_ROLLING_MEMBERSHIPS", "paused");
  const cycle = await renewal(member);
  vi.stubEnv("GRIM_TEST_EMAIL", "sink@example.invalid");
  vi.stubEnv("RESEND_API_KEY", "re_fixture");
  vi.stubEnv("RESEND_FROM_EMAIL", "test@example.invalid");
  const sent = vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify({ id: "email_fixture" }), { status: 200 }));
  try {
    const { drainOutbox } = await import("../../lib/grimmunity/outbox");
    await drainOutbox(pool, "sandbox", true, { scope: "rolling" });
    expect(sent).toHaveBeenCalledTimes(isNew ? 1 : 0);
    await delivered(cycle);
    now = new Date(cycle.charge_at!);
    await runManagedMember(c, shipping, member, false);
    expect(billing.payCalls).toBe(isNew ? 1 : 0);
  } finally {
    sent.mockRestore();
  }
});

it("pauses new ACEO quotes and checkouts independently of Grimm enrollment", async () => {
  vi.stubEnv("ACEO_ROLLING_MEMBERSHIPS", "open");
  vi.stubEnv("GRIM_ROLLING_MEMBERSHIPS", "paused");
  now = new Date("2027-03-01T06:59:45Z");
  const owner = { id: "collector", email: "collector@example.invalid" };
  const quote = await quoteMembership(c, shipping, owner.id, { tierId: "aceo_originals", address: delivery });
  const input = { requestKey: randomUUID(), consent: true, termsVersion: "sandbox-review-v1",
    country: "US", tierId: "aceo_originals", billingMonths: 6, shippingQuoteId: quote.id };
  const reservation = await c.reserve(owner, input);
  now = new Date("2027-03-01T07:00:01Z");
  expect((await c.reserve(owner, input)).id).toBe(reservation.id);
  expect(reservation.tier_snapshot.billing?.months).toBe(6);
  vi.stubEnv("ACEO_ROLLING_MEMBERSHIPS", "paused");
  vi.stubEnv("GRIM_ROLLING_MEMBERSHIPS", "open");
  await expect(quoteMembership(c, shipping, owner.id, { tierId: "aceo_prints", address: delivery }))
    .rejects.toThrow("enrollment_closed");
  await expect(c.reserve(owner, input)).rejects.toThrow("enrollment_closed");
  await expect(c.materialize(reservation.id)).rejects.toThrow("enrollment_closed");
  await expect(quoteMembership(c, shipping, owner.id, { tierId: "grimm_keeper", address: delivery }))
    .resolves.toHaveProperty("id");
});

async function deliverAceoTestMail() {
  vi.stubEnv("RESEND_API_KEY", "re_fixture");
  vi.stubEnv("RESEND_FROM_EMAIL", "sender@example.invalid");
  const messages: { subject: string; text: string; to: string[] }[] = [];
  const provider = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    messages.push(JSON.parse(String(init?.body)));
    return Response.json({ id: randomUUID() });
  });
  try {
    vi.stubEnv("GRIM_TEST_EMAIL", "owners@example.invalid");
    await deliverStaffSignups(pool, "sandbox");
    vi.stubEnv("GRIM_TEST_EMAIL", "buyer@example.invalid");
    await drainOutbox(pool, "sandbox", true, { scope: "rolling" });
    return messages;
  } finally {
    provider.mockRestore();
  }
}

const aceoCases = (["aceo_prints", "aceo_originals"] as const).flatMap(tierId =>
  ([1, 6, 12] as const).map(months => ({ tierId, months })));

it.each(aceoCases)("delivers one owner notice and one buyer receipt for a paid $months-month $tierId signup", async ({ tierId, months }) => {
  vi.stubEnv("ACEO_ROLLING_MEMBERSHIPS", "open");
  vi.stubEnv("GRIM_CUSTOMER_PURCHASE_EMAILS_FROM", "2026-11-01T00:00:00Z");
  vi.stubEnv("ACEO_PURCHASE_EMAILS_FROM", "2026-11-02T18:00:00Z");
  await join(months, tierId);
  expect(await deliverAceoTestMail()).toEqual([]);
  billing.markPaid("in_initial");
  await c.reconcileInvoice("in_initial");
  await c.reconcileInvoice("in_initial");
  const messages = await deliverAceoTestMail();
  const tier = tierId === "aceo_prints" ? "ACEO Prints" : "ACEO Originals";
  const term = months === 1 ? "monthly" : `${months} months prepaid`;
  expect(messages).toHaveLength(2);
  expect(messages[0].subject).toContain(`New paid membership: ${tier} (${term})`);
  expect(messages[0].to).toContain("owners@example.invalid");
  expect(messages[1].subject).toContain(`Payment confirmed: ${tier} (${term})`);
  expect(messages[1].to).toContain("buyer@example.invalid");
  expect(messages[1].text).toContain(`Membership: ${tier}\nBilling term: ${term}`);
  expect(await deliverAceoTestMail()).toEqual([]);
});

it.each([true, false])("skips a purchase paid before ACEO activation, already queued=%s", async (queued) => {
  vi.stubEnv("ACEO_ROLLING_MEMBERSHIPS", "open");
  vi.stubEnv("GRIM_CUSTOMER_PURCHASE_EMAILS_FROM", "2026-11-01T00:00:00Z");
  await join(6, "aceo_originals");
  billing.markPaid("in_initial");
  if (queued) await c.reconcileInvoice("in_initial");
  vi.stubEnv("ACEO_PURCHASE_EMAILS_FROM", "2026-11-02T18:00:01Z");
  now = new Date("2026-11-03T18:00:00Z");
  await c.reconcileInvoice("in_initial");
  expect(await deliverAceoTestMail()).toEqual([]);
  expect((await pool.query("SELECT id FROM grim.fulfillments")).rowCount).toBe(1);
});

it("confirms a verified, paid ACEO signup when staff need to review its first delivery", async () => {
  vi.stubEnv("ACEO_ROLLING_MEMBERSHIPS", "open");
  vi.stubEnv("GRIM_CUSTOMER_PURCHASE_EMAILS_FROM", "2026-11-01T00:00:00Z");
  vi.stubEnv("ACEO_PURCHASE_EMAILS_FROM", "2026-11-02T18:00:00Z");
  await join(12, "aceo_prints");
  await pool.query("UPDATE grim.editions SET state='vaulted' WHERE month='2026-11'");
  billing.markPaid("in_initial");
  await c.reconcileInvoice("in_initial");
  expect((await pool.query("SELECT id FROM grim.fulfillments")).rowCount).toBe(0);
  const messages = await deliverAceoTestMail();
  expect(messages).toHaveLength(2);
  expect(messages[1].text).toContain("ACEO Prints");
  expect(messages[1].text).toContain("Your first delivery is under review.");
});

it("ships past Grimmoire releases in order without moving billing, shipping, or the packing batch", async () => {
  vi.stubEnv("GRIM_ROLLING_MEMBERSHIPS", "open");
  await pool.query("UPDATE grim.program SET fulfillment_lead_days=7");
  now = new Date("2027-01-02T18:00:00Z");
  billing.firstPeriodStart = now.getTime() / 1000;
  // A customer who enrolled before the switch keeps the original sequence.
  const m = await join(6, "grimm_keeper");
  m.tier_snapshot.keeper_sequence = ["2026-11","2026-12","2027-01"];
  await pool.query("UPDATE grim.memberships SET tier_snapshot=$1", [m.tier_snapshot]);
  await pool.query("UPDATE grim.reservations SET tier_snapshot=$1", [m.tier_snapshot]);
  expect(m.tier_snapshot.keeper_sequence).toEqual(["2026-11", "2026-12", "2027-01"]);
  billing.markPaid("in_initial");
  await c.reconcileInvoice("in_initial");
  await c.reconcileInvoice("in_initial");
  const first = (await pool.query("SELECT * FROM grim.fulfillments")).rows[0];
  expect(first.ship_by).toEqual(new Date("2027-01-09T18:00:00Z"));
  vi.stubEnv("GRIM_MODE", "sandbox");
  const connection = vi.spyOn(storage, "database").mockReturnValue(pool);
  try {
    expect((await accountView("collector")).orders[0].month).toBe("2026-11");
    const batch = await adminView("2027-01");
    expect(batch.orders[0].title).toContain("2026-11");
    expect(batch.orders[0].edition_id).toBe(batch.edition?.id);
    const shipping = await shippingView("2027-01");
    expect(shipping.orders).toHaveLength(1);
    expect(shipping.orders[0].title).toBe(batch.orders[0].title);
    expect(JSON.stringify(shipping)).not.toMatch(/invoice_id|amount_paid|billing|price_id|membership_id|email|customer_id|financial_state/);
    await pool.query("UPDATE grim.fulfillments SET state='hold' WHERE id=$1", [first.id]);
    expect((await shippingView("2027-01")).orders).toHaveLength(0);
    await pool.query("UPDATE grim.fulfillments SET state='paid' WHERE id=$1", [first.id]);
  } finally {
    connection.mockRestore();
  }
  await c.lockOrder("staff", first.id);
  expect(await c.packingCSV("staff", first.edition_id)).toContain("2026-11");
  const packingList = await c.packingCSV("user_pack", first.edition_id, false);
  expect(packingList).toContain("2026-11");
  expect(packingList).not.toMatch(/Invoice|in_initial/);
  expect((await pool.query("SELECT body FROM grim.staff_signup_notices")).rows[0].body).toContain("November 2026");
  for (let n = 1; n <= 3; n++) {
    now = new Date(Date.UTC(2027, n, 2, 18));
    const invoice = billing.makeInvoice(m, m.tier_snapshot, m.subscription_id!, `in_next_${n}`,
      now.getTime() / 1000, Date.UTC(2027, n + 1, 2, 18) / 1000, false);
    await prepareRenewal(c, shipping, m.id, invoice.id);
    await finishRenewal(c, invoice.id);
    const cycle = (await pool.query<BillingCycle>("SELECT * FROM grim.billing_cycles WHERE invoice_id=$1", [invoice.id])).rows[0];
    expect(cycle.membership_amount).toBe(0);
    await delivered(cycle);
    now = new Date(cycle.charge_at!);
    await collectRenewal(c, invoice.id, true);
  }
  expect((await pool.query(`SELECT e.month AS batch,i.tier_snapshot->>'keeper_release' AS design
    FROM grim.fulfillments f JOIN grim.entitlements i USING(invoice_id)
    JOIN grim.editions e ON e.id=f.edition_id ORDER BY e.month`)).rows).toEqual([
    { batch: "2027-01", design: "2026-11" },
    { batch: "2027-02", design: "2026-12" },
    { batch: "2027-03", design: "2027-01" },
    { batch: "2027-04", design: "2027-02" },
  ]);
});

it("recognizes a released rolling Grimm on a draft schedule and hides unused drafts", async () => {
  vi.stubEnv("GRIM_ROLLING_MEMBERSHIPS", "open");
  await pool.query("UPDATE grim.editions SET state='draft'");
  await firstPaid();
  now = new Date("2027-01-02T18:00:00Z");
  const current = (await pool.query("SELECT * FROM grim.editions WHERE month='2027-01'")).rows[0];
  const { keeperReleases } = await import("../../lib/grimmunity/keeper-releases");
  expect(await keeperReleases(pool, current, now)).toEqual([{ month: "2027-01" }, { month: "2026-11" }]);
  await pool.query("UPDATE grim.editions SET state='vaulted' WHERE month='2026-11'");
  expect(await keeperReleases(pool, current, now)).toEqual([{ month: "2027-01" }]);
});

function calendarSignup() {
  vi.stubEnv("GRIM_ROLLING_MEMBERSHIPS", "open");
  vi.stubEnv("ACEO_ROLLING_MEMBERSHIPS", "open");
  vi.stubEnv("GRIM_FIRST_OF_MONTH", "approved");
  now = new Date("2026-12-12T18:00:00Z");
}
const january = { firstMonth: "2027-01", extras: ["2026-11", "2026-12"] };

it.each([6, 12] as const)("charges only shipping through the final month of a %i-month prepaid term", async months => {
  calendarSignup();
  const m = await join(months, "grimm_starter", { ...january, extras: [] });
  const termPrice = m.tier_snapshot.billing!.amount;
  now = new Date("2027-01-01T12:30:00Z");
  await runManagedMember(c, shipping, m, true);
  expect(billing.invoices.get("in_calendar_2027-01")!.amountPaid).toBe(termPrice + rate.amount);

  // January is delivery one. The next term begins with delivery seven or thirteen.
  for (let offset = 1; offset <= months; offset++) {
    const chargeAt = new Date(Date.UTC(2027, offset, 1, 12));
    now = new Date(chargeAt.getTime() - 10 * 86400000);
    await runManagedMember(c, shipping, m, true);
    const cycle = (await pool.query<BillingCycle>(
      "SELECT * FROM grim.billing_cycles WHERE membership_id=$1 AND period_start=$2", [m.id, chargeAt],
    )).rows[0];
    const membership = offset === months ? termPrice : 0;
    expect(cycle.membership_amount).toBe(membership);
    expect(cycle.total).toBe(membership + rate.amount);
    await delivered(cycle);
    now = chargeAt;
    await runManagedMember(c, shipping, m, true);
    await runManagedMember(c, shipping, m, true);
    expect(billing.invoices.get(cycle.invoice_id)!.amountPaid).toBe(membership + rate.amount);
    expect(billing.payCalls).toBe(offset + 1);
  }
  expect((await pool.query("SELECT 1 FROM grim.prepaid_periods")).rowCount).toBe(2);
});

it("holds a calendar renewal if another invoice for the same release is already being collected", async () => {
  calendarSignup();
  const m = await join(1, "grimm_keeper", january);
  now = new Date("2027-01-01T12:30:00Z");
  await runManagedMember(c, shipping, m, true);
  expect(billing.payCalls).toBe(1);
  now = new Date("2027-01-21T12:30:00Z");
  await runManagedMember(c, shipping, m, true);
  const cycle = (await pool.query<BillingCycle>("SELECT * FROM grim.billing_cycles WHERE NOT initial")).rows[0];
  expect(cycle.membership_amount).toBe(3000);
  await delivered(cycle);
  await pool.query(`INSERT INTO grim.billing_cycles
    (invoice_id,membership_id,period_start,period_end,state,address_snapshot,parcel,rate,fingerprint,total)
    SELECT 'in_other',membership_id,period_start + interval '1 hour',period_end + interval '1 hour',
           'paying',address_snapshot,parcel,rate,fingerprint,total
    FROM grim.billing_cycles WHERE invoice_id=$1`, [cycle.invoice_id]);
  now = new Date("2027-02-01T12:30:00Z");
  await runManagedMember(c, shipping, m, true);
  expect(billing.payCalls).toBe(1);
  expect((await pool.query("SELECT hold_reason FROM grim.billing_cycles WHERE invoice_id=$1", [cycle.invoice_id])).rows)
    .toEqual([{ hold_reason: "duplicate_edition_payment" }]);
});

it.each(["grimm_keeper", "grimm_starter", "aceo_prints", "aceo_originals"] as const)(
  "charges %s on the first, preserves prepaid coverage and only includes extras once", async tierId => {
    calendarSignup();
    await pool.query("UPDATE grim.program SET fulfillment_lead_days=7");
    const premium = tierId === "grimm_keeper";
    const m = await join(6, tierId, { ...january, extras: premium ? january.extras : [] });
    expect(m.status).toBe("scheduled");
    expect(m.seat_held).toBe(true);
    expect(billing.invoices.size).toBe(0);
    now = new Date("2027-01-01T06:59:00Z");
    await runManagedMember(c, shipping, m, true);
    expect(billing.payCalls).toBe(0);
    now = new Date("2027-01-01T12:30:00Z");
    await runManagedMember(c, shipping, m, false);
    await runManagedMember(c, shipping, m, false);
    expect(billing.payCalls).toBe(1);
    const invoice = billing.invoices.get("in_calendar_2027-01")!;
    expect(invoice.amountPaid).toBe(m.tier_snapshot.billing!.amount + 625 + (premium ? 6000 : 0));
    expect((await pool.query("SELECT * FROM grim.fulfillments")).rowCount).toBe(1);
    if (premium) {
      const first = (await pool.query("SELECT * FROM grim.fulfillments")).rows[0];
      await c.lockOrder("staff", first.id);
      expect(await c.packingCSV("staff", first.edition_id)).toContain("2026-11; 2026-12");
    }
    now = new Date("2027-01-21T12:30:00Z");
    await runManagedMember(c, shipping, m, false);
    const cycle = (await pool.query<BillingCycle>("SELECT * FROM grim.billing_cycles WHERE NOT initial")).rows[0];
    expect(cycle.state).toBe("noticed");
    expect(cycle.charge_at).toEqual(new Date("2027-02-01T12:00:00Z"));
    expect(cycle.total).toBe(625);
    expect(cycle.extra_months).toEqual([]);
    await delivered(cycle);
    now = new Date("2027-02-01T12:30:00Z");
    await runManagedMember(c, shipping, m, true);
    expect(billing.payCalls).toBe(2);
    const deliveries = (await pool.query("SELECT tier_snapshot FROM grim.entitlements WHERE allocated ORDER BY period_start")).rows;
    expect(deliveries).toHaveLength(2);
    expect(deliveries[1].tier_snapshot.keeper_extras).toBeUndefined();
  },
);

it("does not collect a canceled signup", async () => {
  calendarSignup();
  const m = await join(1, "grimm_keeper", january);
  await cancelManaged(c, m.owner_id, m.id);
  now = new Date("2027-01-01T12:00:00Z");
  await runManagedMember(c, shipping, m, true);
  expect(billing.payCalls).toBe(0);
  expect((await pool.query("SELECT state FROM grim.reservations")).rows[0].state).toBe("released");
});

it.each(["late","missing","changed"] as const)("holds calendar payment if notice is %s", async kind => {
  calendarSignup();
  const m = await join(1, "grimm_keeper", january);
  now = new Date("2027-01-01T12:00:00Z");
  await runManagedMember(c, shipping, m, true);
  now = new Date("2027-01-21T12:00:00Z");
  await runManagedMember(c, shipping, m, true);
  const cycle = (await pool.query<BillingCycle>("SELECT * FROM grim.billing_cycles WHERE NOT initial")).rows[0];
  if (kind !== "missing") await delivered(cycle, kind === "late" ? new Date("2027-01-31T12:00:00Z") : now);
  if (kind === "changed") billing.invoices.get(cycle.invoice_id)!.total++;
  now = new Date("2027-02-01T12:00:00Z");
  await runManagedMember(c, shipping, m, true);
  expect(billing.payCalls).toBe(1);
  expect((await pool.query("SELECT state FROM grim.billing_cycles WHERE NOT initial")).rows[0].state).toBe("hold");
});

it("ties combined postage to the exact releases and serializes the last copy", async () => {
  calendarSignup();
  await pool.query(`UPDATE grim.editions SET tier_allocations=jsonb_set(tier_allocations,'{grimm_keeper,capacity}','1') WHERE month='2026-11'`);
  const requests = await Promise.all(["a","b"].map(async id => {
    const tierId = "grimm_keeper";
    const extras = ["2026-11"];
    const quote = await quoteMembership(c, shipping, id, { tierId, address: delivery, extras });
    const body = { tierId, extras, firstMonth:"2027-01", requestKey: randomUUID(), shippingQuoteId: quote.id,
      termsVersion:"sandbox-review-v1", country:"US", consent:true };
    const owner = { id, email: id + "@example.invalid" };
    await expect(c.reserve(owner, { ...body, extras:["2026-12"] })).rejects.toThrow("shipping_quote_required");
    await expect(c.reserve(owner, { ...body, extras:["2027-01"] })).rejects.toThrow("keeper_release_unavailable");
    await expect(c.reserve(owner, { ...body, extras:["2026-11","2026-11"] })).rejects.toThrow();
    await expect(c.reserve(owner, { ...body, firstMonth:"2026-12" })).rejects.toThrow("terms_changed");
    return { owner, body };
  }));
  expect((await pool.query("SELECT parcel FROM grim.shipping_quotes LIMIT 1")).rows[0].parcel)
    .toEqual({ length:8, width:8, height:8, weight:16 });
  const attempts = await Promise.allSettled(requests.map(({owner,body}) => c.reserve(owner,body)));
  expect(attempts.filter(a => a.status === "fulfilled")).toHaveLength(1);
  expect(attempts.find(a => a.status === "rejected")?.reason.code).toBe("keeper_release_unavailable");
});

it("requires notification and explicit approval before transitioning a paid existing member", async () => {
  const { transitionMember } = await import("../../lib/grimmunity/calendar-transition");
  const m = await firstPaid(6);
  await pool.query("UPDATE grim.memberships SET created_at=$1", [now]);
  now = new Date("2026-11-15T12:00:00Z");
  const notified = new Date("2026-11-14T12:00:00Z");
  const preview = await transitionMember(c, m.id, notified);
  expect(preview.applied).toBe(false);
  expect(preview.firstDeliveryCharge).toEqual(new Date("2026-12-01T12:00:00Z"));
  expect(preview.nextMembershipCharge).toEqual(new Date("2027-05-01T12:00:00Z"));
  await expect(transitionMember(c, m.id, notified, true)).rejects.toThrow("calendar_transition_not_approved");
  expect((await pool.query("SELECT * FROM grim.calendar_plans")).rowCount).toBe(0);
  vi.stubEnv("GRIM_FIRST_OF_MONTH", "approved");
  vi.stubEnv("GRIM_CALENDAR_TRANSITION", "approved");
  await expect(transitionMember(c, m.id, new Date("2026-11-18T12:00:00Z"), true)).rejects.toThrow("calendar_notice_window_missed");
  await transitionMember(c, m.id, notified, true);
  const changed = (await pool.query<Membership>("SELECT * FROM grim.memberships")).rows[0];
  expect(billing.payCalls).toBe(0);
  now = new Date("2026-11-20T12:30:00Z");
  await runManagedMember(c, shipping, changed, true);
  const cycle = (await pool.query<BillingCycle>("SELECT * FROM grim.billing_cycles WHERE calendar")).rows[0];
  expect(cycle.total).toBe(625);
  await delivered(cycle);
  now = new Date("2026-12-01T12:30:00Z");
  await runManagedMember(c, shipping, changed, true);
  expect(billing.payCalls).toBe(1);
  expect((await pool.query("SELECT * FROM grim.fulfillments")).rowCount).toBe(2);
});

it("never catches up a missed first automatically", async () => {
  calendarSignup();
  const m = await join(1, "grimm_keeper", january);
  now = new Date("2027-01-02T12:00:00Z");
  await runManagedMember(c, shipping, m, true);
  expect(billing.payCalls).toBe(0);
  expect((await pool.query("SELECT reason FROM grim.exceptions")).rows[0].reason).toBe("calendar_payment_date_missed");
});

it("rejects an extra line added after signup and prevents an automatic charge", async () => {
  calendarSignup();
  const m = await join(1, "grimm_keeper", january);
  const create = billing.managed.calendarInvoice!;
  billing.managed.calendarInvoice = async (...args) => {
    const invoice = await create(...args);
    invoice.lines.push(invoice.lines[1]);
    return invoice;
  };
  now = new Date("2027-01-01T12:00:00Z");
  await runManagedMember(c, shipping, m, true);
  expect(billing.payCalls).toBe(0);
  expect((await pool.query("SELECT reason FROM grim.exceptions")).rows[0].reason).toBe("unexpected_invoice_lines");
});
