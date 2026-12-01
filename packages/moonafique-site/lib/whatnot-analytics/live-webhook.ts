import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { ClubError } from "../grimmunity/model";
import { readBytes } from "../request-bytes";

export function signingKey(secret = process.env.WHATNOT_WEBHOOK_SECRET) {
  const encoded = secret?.trim().match(/^wn_wh_([A-Za-z0-9+/]+={0,2})$/)?.[1];
  if (!encoded) return null;
  const key = Buffer.from(encoded, "base64");
  return key.length && key.toString("base64") === encoded ? key : null;
}

const envelope = z.object({ seller_id: z.string().regex(/^\d+$/), timestamp: z.iso.datetime({ offset: true }),
  version: z.literal("v2"), type: z.string(), data: z.unknown() });
const order = z.object({
  id: z.string().regex(/^\d+$/), show_id: z.uuid().nullish(),
  buyer: z.object({ username: z.string().max(200).nullish() }).nullish(), status: z.string().min(1).max(100),
  amounts: z.object({ subtotal: z.object({ amount: z.string().regex(/^\d{1,15}(\.\d{1,8})?$/), currency: z.string().regex(/^[A-Z]{3}$/) }).nullish() }).nullish(),
});
export async function verifyOrderDelivery(request: Request) {
  const id = request.headers.get("webhook-id") ?? "";
  const ts = request.headers.get("webhook-timestamp") ?? "";
  const signatures = request.headers.get("webhook-signature") ?? "";
  if (!z.uuid().safeParse(id).success || !/^\d{1,12}$/.test(ts) || !signatures || Math.abs(Date.now()/1000 - Number(ts)) > 300)
    throw new ClubError("invalid_signature", 401);
  const key = signingKey();
  if (!key) throw new ClubError("signing_key_unavailable", 503);
  const body = await readBytes(request, 128 * 1024);
  const expected = createHmac("sha256", key).update(id + "." + ts + ".").update(body).digest("base64");
  const valid = signatures.split(/\s+/).some(value => {
    const encoded = value.startsWith("v1,") ? value.slice(3) : "";
    const candidate = Buffer.from(encoded);
    return candidate.length === expected.length && timingSafeEqual(candidate, Buffer.from(expected));
  });
  if (!valid) throw new ClubError("invalid_signature", 401);
  const event = envelope.parse(JSON.parse(body.toString("utf8")));
  if (event.type !== "orders.created" && event.type !== "orders.updated") return null;
  const data = order.parse(event.data);
  if (!data.show_id) return null;
  return { id, seller: event.seller_id, at: event.timestamp, created: event.type === "orders.created", orderId: data.id,
    showId: data.show_id, buyer: data.buyer?.username ?? null, status: data.status,
    subtotal: data.amounts?.subtotal?.amount ?? null, currency: data.amounts?.subtotal?.currency ?? null };
}
export type OrderDelivery = NonNullable<Awaited<ReturnType<typeof verifyOrderDelivery>>>;
