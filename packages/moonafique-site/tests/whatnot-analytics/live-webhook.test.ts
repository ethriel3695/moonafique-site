import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { verifyOrderDelivery } from "../../lib/whatnot-analytics/live-webhook";
import { liveFeed, saveDelivery, enrichLiveOrder } from "../../lib/whatnot-analytics/live-store";
import { migrateAnalytics } from "../../lib/whatnot-analytics/store";
import { WhatnotReports } from "../../lib/whatnot-analytics/api";
import { POST } from "../../app/api/whatnot/webhook/route";

import sharp from "sharp";
import * as staff from "../../lib/grimmunity/http";
import { GET as getPhoto, POST as postPhoto } from "../../app/admin/whatnot/photos/[orderId]/route";
import { showPhotoIds } from "../../lib/whatnot-analytics/sale-photos";
import { saleFrame } from "../../lib/whatnot-analytics/photo-times";
import * as liveDatabase from "../../lib/grimmunity/db";
vi.mock("@workos-inc/authkit-nextjs", () => ({ withAuth: vi.fn() }));
vi.mock("next/server", async importOriginal => ({
  ...await importOriginal<typeof import("next/server")>(), after: vi.fn(),
}));

const key = randomBytes(32);
const showId = randomUUID();
function signedRequest(opts: { created?: boolean; id?: string; deliveryTime?: number; eventAt?: string; status?: string; seller?: string; show?: string | null } = {}) {
  vi.stubEnv("WHATNOT_WEBHOOK_SECRET", "wn_wh_" + key.toString("base64"));
  const id = opts.id ?? randomUUID(), ts = String(opts.deliveryTime ?? Math.floor(Date.now()/1000));
  const body = JSON.stringify({ type: opts.created === false ? "orders.updated" : "orders.created", version: "v2",
    timestamp: opts.eventAt ?? new Date().toISOString(), seller_id: opts.seller ?? "8765",
    data: { id: "10101", status: opts.status ?? "pending_fulfillment", show_id: opts.show === undefined ? showId : opts.show,
      buyer: { username: "sample" }, amounts: { subtotal: { amount: "12.00", currency: "USD" } } } });
  const sig = createHmac("sha256", key).update(id+"."+ts+"."+body).digest("base64");
  return new Request("https://example.invalid/api/whatnot/webhook", {method:"POST", body, headers:{
    "webhook-id":id, "webhook-timestamp":ts, "webhook-signature":"v1,old v1,"+sig }});
}
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });
it("verifies the signed raw body and rejects changed bytes, old timestamps and unsigned requests", async () => {
  await expect(verifyOrderDelivery(signedRequest())).resolves.toMatchObject({created:true,orderId:"10101",buyer:"sample"});
  const original = signedRequest();
  const changed = new Request(original.url,{method:"POST",headers:original.headers,body:(await original.text())+" "});
  expect((await POST(changed)).status).toBe(401);
  expect((await POST(signedRequest({ deliveryTime: Math.floor(Date.now()/1000)-301 }))).status).toBe(401);
  expect((await POST(new Request(original.url,{method:"POST"}))).status).toBe(401);
  const req = signedRequest();
  vi.stubEnv("WHATNOT_WEBHOOK_SECRET","");
  expect((await POST(req)).status).toBe(503);
  expect((await POST(signedRequest({show:null}))).status).toBe(204);
});
it("accepts Whatnot's published signed example with the original delivery timestamp", async () => {
  vi.stubEnv("WHATNOT_WEBHOOK_SECRET","wn_wh_AQIDBAUGBwgJCgsMDQ4PEBESExQVFhcYGRobHB0eHyA=");
  vi.spyOn(Date,"now").mockReturnValue(1792512005*1000);
  const req = new Request("https://example.invalid",{method:"POST",headers:{
    "webhook-id":"0b7e4f6c-3d1a-4a8e-9f2b-5c6d7e8f9a0b","webhook-timestamp":"1792512005",
    "webhook-signature":"v1,8m/VX9GLLqhNZJndMpPw7OTUKSDI4szDXAmIFY8ffBI="},
    body:'{"type": "shows.started", "timestamp": "2026-10-20T16:00:00.123Z", "data": {"show_id": "9b2f6c1e-4d3a-4f8b-a1c2-3d4e5f6a7b8c"}, "version": "v2", "seller_id": "1234567"}'});
  await expect(verifyOrderDelivery(req)).resolves.toBeNull();
});
const connection = process.env.WHATNOT_TEST_DATABASE_URL;
if (connection) { const u = new URL(connection); if (!["127.0.0.1","localhost"].includes(u.hostname) || u.pathname!=="/grim_test") throw Error("Disposable local database required."); }
describe.skipIf(!connection)("live order storage", () => {
  const pool = new Pool({ connectionString: connection });
  beforeAll(async () => {
    await migrateAnalytics(pool);
    await pool.query("TRUNCATE whatnot_private.sale_photos,whatnot_private.live_deliveries,whatnot_private.live_orders,whatnot_private.snapshot,whatnot_private.refreshes");
    await pool.query(`WITH r AS (INSERT INTO whatnot_private.refreshes(id,status,seller_id,currency,coverage_start,coverage_end,requested_by)
      VALUES(gen_random_uuid(),'ready','8765','USD',now()-interval '1 day',now(),'fixture') RETURNING id)
      INSERT INTO whatnot_private.snapshot(refresh_id,data) SELECT id,'{}'::jsonb FROM r`);
  });
  afterAll(async () => { await pool.end(); });
  it("delivers one popup across retries, keeps newer status and recovers item names", async () => {
    const created = (await verifyOrderDelivery(signedRequest({eventAt:"2026-11-02T00:00:00Z"})))!;
    const updated = (await verifyOrderDelivery(signedRequest({created:false,status:"cancelled",eventAt:"2026-11-02T02:00:00Z"})))!;
    await expect(saveDelivery(pool,{...updated,seller:"999"})).rejects.toMatchObject({status:403});
    await saveDelivery(pool,updated);
    const before = await liveFeed(pool);
    expect(before.cursor).toBe(0);
    vi.spyOn(liveDatabase,"database").mockReturnValue(pool);
    const request = () => signedRequest({ id: created.id, eventAt: created.at });
    expect((await Promise.all([POST(request()), POST(request())])).map(r => r.status)).toEqual([204,204]);
    await saveDelivery(pool,{...created,id:randomUUID()});
    vi.stubEnv("WHATNOT_ANALYTICS_API_TOKEN","fixture");
    vi.spyOn(WhatnotReports.prototype,"liveItemLabel").mockResolvedValue("1 × Violet fox art card");
    await enrichLiveOrder(pool);
    const next = await liveFeed(pool,before.cursor);
    expect(next.added).toHaveLength(1);
    expect(next.added[0]).toMatchObject({buyer:"sample",status:"cancelled",subtotal:"12.00",items:"1 × Violet fox art card"});
    expect((await liveFeed(pool,next.cursor)).added).toEqual([]);
  });

  it("only accepts a staff photo of the matching signed show order at sale time, and keeps the first photo", async () => {
    const event = (await verifyOrderDelivery(signedRequest()))!;
    const orderId = "20202";
    await saveDelivery(pool, { ...event, orderId });
    const context = { params: Promise.resolve({ orderId }) };
    vi.spyOn(liveDatabase, "database").mockReturnValue(pool);
    vi.stubEnv("GRIM_SITE_URL", "https://example.invalid");
    const auth = vi.spyOn(staff, "requireStaff").mockRejectedValue(new (await import("../../lib/grimmunity/model")).ClubError("staff_only",403));
    const jpeg = await sharp({create:{width:8,height:8,channels:3,background:"red"}}).jpeg().toBuffer();
    const url = "https://example.invalid/admin/whatnot/photos/" + orderId;
    function req(show = showId, at = event.at, bytes = jpeg, origin = "https://example.invalid") {
      return new Request(url, { method:"POST", headers:{ origin, "content-type":"image/jpeg", "x-whatnot-show":show, "x-frame-time":at }, body:new Uint8Array(bytes) });
    }
    expect((await getPhoto(new Request(url), context)).status).toBe(403);
    expect((await postPhoto(req(), context)).status).toBe(403);
    auth.mockResolvedValue({id:"staff", email:"staff@example.invalid", emailVerified:true});
    expect((await postPhoto(req(showId,event.at,jpeg,"https://other.invalid"), context)).status).toBe(403);
    expect((await postPhoto(req(randomUUID()), context)).status).toBe(409);
    expect((await postPhoto(req(showId,new Date(Date.parse(event.at)-1200).toISOString()), context)).status).toBe(409);
    expect((await postPhoto(req(showId,event.at,Buffer.from("not an image")), context)).status).toBe(400);
    expect((await postPhoto(req(), context)).status).toBe(204);
    const first = await getPhoto(new Request(url), context);
    expect(first.headers.get("cache-control")).toContain("private");
    expect(first.headers.get("content-type")).toBe("image/webp");
    const pixels = Buffer.from(await first.arrayBuffer());
    const blue = await sharp({create:{width:8,height:8,channels:3,background:"blue"}}).jpeg().toBuffer();
    expect((await postPhoto(req(showId,event.at,blue), context)).status).toBe(204);
    expect(Buffer.from(await (await getPhoto(new Request(url),context)).arrayBuffer())).toEqual(pixels);
    expect(await showPhotoIds(pool,showId)).toEqual(new Set([orderId]));
    expect(await showPhotoIds(pool,randomUUID())).toEqual(new Set());
    expect((await liveFeed(pool)).recent.find(row => row.id === orderId)?.hasPhoto).toBe(true);
  });
});
it("never uses a later item or a stale frame for a delayed sale", () => {
  const frames = [{at:900}, {at:1100}];
  expect(saleFrame(frames,1000)).toEqual(frames[0]);
  expect(saleFrame(frames,1120)).toEqual(frames[1]);
  expect(saleFrame(frames,2300)).toBeUndefined();
  expect(saleFrame(frames,100)).toBeUndefined();
});
