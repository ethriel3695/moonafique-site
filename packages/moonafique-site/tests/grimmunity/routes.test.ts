import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({
  user: null as null | { id: string; email: string; emailVerified?: boolean },
  checkout: vi.fn(),
  portal: vi.fn(),
  lock: vi.fn(),
  csv: vi.fn(),
  save: vi.fn(),
  price: vi.fn(),
  cart: vi.fn(),
  guard: vi.fn(),
}));
vi.mock("@workos-inc/authkit-nextjs", () => ({
  withAuth: async () => ({ user: state.user }),
}));
vi.mock("@/lib/grimmunity/runtime", () => ({
  club: () => ({
    checkout: state.checkout,
    portal: state.portal,
    lockOrder: state.lock,
    packingCSV: state.csv,
  }),
  grimMode: () => "sandbox",
}));
vi.mock("@/lib/grimmunity/editions", () => ({ saveEdition: state.save }));
vi.mock("@/lib/stripe", () => ({
  stripe: { prices: { retrieve: state.price } },
  createCheckoutSession: state.cart,
}));
vi.mock("@/lib/grimmunity/provider-request-guard", () => ({ guardProviderRequest: state.guard }));
import { POST as checkout } from "@/app/api/grimmunity/checkout/route";
import { POST as portal } from "@/app/api/grimmunity/portal/route";
import { POST as runWorker } from "@/app/api/grimmunity/worker/route";
import { GET as interestExport } from "@/app/api/grimmunity/interest/export/route";
import { GET as reports } from "@/app/admin/whatnot/export/route";
import { GET as costs } from "@/app/admin/whatnot/costs/data/route";
import { staffCan } from "@/lib/grimmunity/http";
import { POST as admin } from "@/app/api/grimmunity/admin/route";
import { POST as editions } from "@/app/api/grimmunity/editions/route";
import { GET as packing } from "@/app/api/grimmunity/packing/route";
import { POST as cart } from "@/app/api/checkout/route";
import { POST as shippingQuote } from "@/app/api/grimmunity/shipping-quote/route";
import { POST as shipping } from "@/app/api/grimmunity/shipping/route";
import { POST as preferences } from "@/app/api/grimmunity/preferences/route";
import { POST as cancelRenewal } from "@/app/api/grimmunity/cancel-renewal/route";
import { NextRequest } from "next/server";
import { isOneTimeProduct } from "@/lib/catalog-policy";
import { ClubError } from "@/lib/grimmunity/model";
import type Stripe from "stripe";
const request = (body: unknown = {}, origin = "http://localhost:3000") =>
  new NextRequest("http://localhost:3000/api/test", {
    method: "POST",
    headers: { origin, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
beforeEach(() => {
  vi.clearAllMocks();
  state.user = null;
  state.guard.mockResolvedValue(undefined);
  process.env.SERVER_URL = "http://localhost:3000";
  process.env.GRIM_STAFF_USER_IDS = "user_staff";
  process.env.RESEND_API_KEY = "re_fixture";
});
afterEach(() => vi.unstubAllEnvs());
describe("route authorization and ordinary storefront regression", () => {
  it("checks full and limited WorkOS IDs independently, including whitespace and exact matches", () => {
    vi.stubEnv("GRIM_ADDITIONAL_STAFF_USER_IDS", "user_other");
    vi.stubEnv("GRIM_SHIPPING_STAFF_USER_IDS", "user_pack, user_both ");
    vi.stubEnv("GRIM_CUSTOMS_STAFF_USER_IDS", " user_both, user_art");
    const permissions = (id: string) => (["admin", "shipping", "customs"] as const).map(scope => staffCan(id, scope));
    expect(permissions("user_other")).toEqual([true, true, true]);
    expect(permissions("user_staff")).toEqual([true, true, true]);
    expect(permissions("user_pack")).toEqual([false, true, false]);
    expect(permissions("user_art")).toEqual([false, false, true]);
    expect(permissions("user_both")).toEqual([false, true, true]);
    expect(permissions("user_pa")).toEqual([false, false, false]);
    expect(permissions("")).toEqual([false, false, false]);
  });
  it.each(["user_pack", "user_art", "user_both"])("prevents %s from managing payments, exports, and Whatnot", async id => {
    vi.stubEnv("GRIM_SHIPPING_STAFF_USER_IDS", "user_pack,user_both");
    vi.stubEnv("GRIM_CUSTOMS_STAFF_USER_IDS", "user_art,user_both");
    state.user = { id, email: "staff@example.invalid" };
    const order = "11111111-1111-4111-8111-111111111111";
    const note = "reviewed by staff";
    for (const action of ["replace_renewal", "renotice", "release", "reconsider"])
      expect((await admin(request({ action, invoice: "in_fixture", note }))).status).toBe(403);
    expect((await admin(request({ action: "resolve", id: order, note }))).status).toBe(403);
    expect((await runWorker(request())).status).toBe(403);
    expect((await editions(request())).status).toBe(403);
    expect((await interestExport()).status).toBe(403);
    expect((await reports(new Request("http://localhost:3000/admin/whatnot/export?kind=ledger"))).status).toBe(403);
    expect((await costs(new Request("http://localhost:3000/admin/whatnot/costs/data"))).status).toBe(403);
    const packer = id !== "user_art";
    expect((await admin(request({ action: "lock", id: order }))).status).toBe(packer ? 200 : 403);
    expect((await shipping(request({ action: "unknown" }))).status).toBe(packer ? 400 : 403);
    expect((await packing(new Request("http://localhost:3000/api/grimmunity/packing?edition=" + order))).status)
      .toBe(packer ? 200 : 403);
    if (packer) expect(state.csv).toHaveBeenCalledWith(id, order, false);
    else expect(state.csv).not.toHaveBeenCalled();
  });
  it("requires WorkOS on checkout, portal, all staff writes and exports", async () => {
    for (const handler of [
      checkout,
      portal,
      admin,
      editions,
      shippingQuote,
      shipping,
      preferences,
      cancelRenewal,
    ])
      expect((await handler(request())).status).toBe(401);
    expect(
      (
        await packing(
          new Request("http://localhost:3000/api/grimmunity/packing"),
        )
      ).status,
    ).toBe(401);
    expect(state.checkout).not.toHaveBeenCalled();
  });
  it("rejects customer access to staff endpoints and exports", async () => {
    state.user = { id: "user_customer", email: "customer@example.invalid" };
    expect((await admin(request())).status).toBe(403);
    expect((await editions(request())).status).toBe(403);
    expect((await shipping(request())).status).toBe(403);
    expect(
      (
        await packing(
          new Request("http://localhost:3000/api/grimmunity/packing"),
        )
      ).status,
    ).toBe(403);
  });
  it("rejects cross-origin state changes before performing work", async () => {
    state.user = { id: "user_staff", email: "staff@example.invalid" };
    expect((await admin(request({}, "https://evil.example"))).status).toBe(403);
    expect((await shipping(request({}, "https://evil.example"))).status).toBe(
      403,
    );
    expect(
      (await shippingQuote(request({}, "https://evil.example"))).status,
    ).toBe(403);
    expect(
      (await preferences(request({}, "https://evil.example"))).status,
    ).toBe(403);
    expect(
      (await cancelRenewal(request({}, "https://evil.example"))).status,
    ).toBe(403);
    expect(state.lock).not.toHaveBeenCalled();
  });
  it("uses the authenticated owner and rejects arbitrary portal customer IDs", async () => {
    state.user = { id: "user_customer", email: "customer@example.invalid" };
    state.portal.mockResolvedValue("https://billing.stripe.com/fixture");
    expect((await portal(request({ customer_id: "cus_other" }))).status).toBe(
      400,
    );
    expect((await portal(request())).status).toBe(200);
    expect(state.portal).toHaveBeenCalledExactlyOnceWith("user_customer");
  });
  it("allows explicit staff IDs and validates tracking URLs", async () => {
    state.user = { id: "user_staff", email: "staff@example.invalid" };
    expect(
      (
        await admin(
          request({
            action: "lock",
            id: "11111111-1111-4111-8111-111111111111",
          }),
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await admin(
          request({
            action: "ship",
            id: "11111111-1111-4111-8111-111111111111",
            number: "TRACK",
            url: "javascript:alert(1)",
          }),
        )
      ).status,
    ).toBe(400);
  });
  it("rejects recurring products from one-time checkout", async () => {
    state.price.mockResolvedValue({
      type: "recurring",
      active: true,
      unit_amount: 2500,
      currency: "usd",
      product: { active: true, metadata: { grim_subscription: "true" } },
    });
    expect(
      (
        await cart(
          request({
            items: [{ priceId: "price_test", quantity: 1, price: 1 }],
          }),
        )
      ).status,
    ).toBe(400);
    expect(state.cart).not.toHaveBeenCalled();
  });
  it("calculates the ordinary cart total using Stripe prices, not client amounts", async () => {
    state.price.mockResolvedValue({
      type: "one_time",
      active: true,
      unit_amount: 1000,
      currency: "usd",
      product: { active: true, metadata: {} },
    });
    state.cart.mockResolvedValue("https://checkout.stripe.com/fixture");
    expect(
      (
        await cart(
          request({
            items: [{ priceId: "price_test", quantity: 2, price: 1 }],
          }),
        )
      ).status,
    ).toBe(200);
    expect(state.cart).toHaveBeenCalledWith(
      [{ priceId: "price_test", quantity: 2 }],
      2000,
    );
    expect((await cart(request({ items: [] }))).status).toBe(200);
  });
  it("rejects internal monthly postage from ordinary cart checkout", async () => {
    state.price.mockResolvedValue({
      type: "one_time",
      active: true,
      unit_amount: 628,
      currency: "usd",
      product: { active: true, metadata: { grim_managed_shipping: "true" } },
    });
    expect(
      (await cart(request({ items: [{ priceId: "price_postage", quantity: 1 }] })))
        .status,
    ).toBe(400);
    expect(state.cart).not.toHaveBeenCalled();
  });
  it("excludes internal shipping products even if a one-time default price is assigned", () => {
    expect(
      isOneTimeProduct({
        active: true,
        metadata: { grim_managed_shipping: "true" },
        default_price: { active: true, type: "one_time" },
      } as unknown as Stripe.Product),
    ).toBe(false);
  });
  it("filters subscription products from catalog listings and direct product lookup", () => {
    expect(
      isOneTimeProduct({
        active: true,
        metadata: {},
        default_price: { active: true, type: "recurring" },
      } as Stripe.Product),
    ).toBe(false);
    expect(
      isOneTimeProduct({
        active: true,
        metadata: { grim_subscription: "true" },
        default_price: { active: true, type: "one_time" },
      } as unknown as Stripe.Product),
    ).toBe(false);
    expect(
      isOneTimeProduct({
        active: true,
        metadata: {},
        default_price: { active: true, type: "one_time" },
      } as Stripe.Product),
    ).toBe(true);
  });
  it("does not let unverified or throttled accounts start card setup", async () => {
    state.user = { id: "user_customer", email: "customer@example.invalid", emailVerified: false };
    expect((await checkout(request())).status).toBe(403);
    expect((await shippingQuote(request())).status).toBe(403);
    expect(state.guard).not.toHaveBeenCalled();
    state.user.emailVerified = true;
    state.guard.mockRejectedValueOnce(new ClubError("checkout_rate_limited", 429));
    expect((await checkout(request())).status).toBe(429);
    expect(state.checkout).not.toHaveBeenCalled();
  });
});
