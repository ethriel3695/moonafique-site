import type { Pool } from "pg";
import { transaction } from "../grimmunity/db";
import { ClubError } from "../grimmunity/model";
import { WhatnotReports } from "./api";
import type { OrderDelivery } from "./live-webhook";

export async function saveDelivery(pool: Pool, e: OrderDelivery) {
  return transaction(pool, async db => {
    const identity = await db.query<{seller_id: string}>(
      "SELECT r.seller_id FROM whatnot_private.snapshot s JOIN whatnot_private.refreshes r ON r.id=s.refresh_id WHERE s.singleton");
    if (!identity.rowCount) throw new ClubError("seller_unavailable", 503);
    if (identity.rows[0].seller_id !== e.seller) throw new ClubError("seller_mismatch", 403);
    // Serialize sequence allocation through commit so a polling browser cannot skip a sale.
    await db.query("SELECT pg_advisory_xact_lock(hashtext('whatnot:live-orders'))");
    const receipt = await db.query("INSERT INTO whatnot_private.live_deliveries(delivery_id) VALUES($1) ON CONFLICT DO NOTHING RETURNING delivery_id", [e.id]);
    if (!receipt.rowCount) return false;
    await db.query(`INSERT INTO whatnot_private.live_orders AS o
      (order_id,show_id,sale_sequence,sale_at,event_at,buyer,status,subtotal,currency)
      VALUES($1,$2,CASE WHEN $3 THEN nextval('whatnot_private.sale_sequence') END,CASE WHEN $3 THEN $4::timestamptz END,$4,$5,$6,$7,$8)
      ON CONFLICT(order_id) DO UPDATE SET
        sale_sequence=COALESCE(o.sale_sequence,excluded.sale_sequence), sale_at=COALESCE(o.sale_at,excluded.sale_at),
        received_at=now(), event_at=greatest(o.event_at,excluded.event_at),
        status=CASE WHEN excluded.event_at>o.event_at OR (excluded.event_at=o.event_at AND NOT $3) THEN excluded.status ELSE o.status END,
        buyer=COALESCE(o.buyer,excluded.buyer),
        subtotal=CASE WHEN excluded.event_at>=o.event_at THEN COALESCE(excluded.subtotal,o.subtotal) ELSE COALESCE(o.subtotal,excluded.subtotal) END,
        currency=CASE WHEN excluded.event_at>=o.event_at THEN COALESCE(excluded.currency,o.currency) ELSE COALESCE(o.currency,excluded.currency) END`,
      [e.orderId,e.showId,e.created,e.at,e.buyer,e.status,e.subtotal,e.currency]);
    return true;
  });
}

// Claim one lookup for all workers. A later poll can retry a throttled or interrupted lookup.
export async function enrichLiveOrder(pool: Pool) {
  const claim = await pool.query<{order_id:string}>(`UPDATE whatnot_private.live_orders SET lookup_after=now()+interval '60 seconds'
    WHERE order_id=(SELECT order_id FROM whatnot_private.live_orders WHERE items IS NULL AND lookup_after<=now()
    AND received_at>=now()-interval '24 hours' ORDER BY received_at DESC LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING order_id`);
  const id = claim.rows[0]?.order_id;
  if (!id) return;
  const label = await new WhatnotReports(process.env.WHATNOT_ANALYTICS_API_TOKEN ?? "").liveItemLabel(id);
  await pool.query("UPDATE whatnot_private.live_orders SET items=$2 WHERE order_id=$1", [id,label]);
}

export type LiveSale = { id: string; seq: number; showId: string; hasPhoto: boolean; soldAt: string | null; buyer: string | null; status: string;
  subtotal: string | null; currency: string | null; items: string | null };
export type LiveFeed = { recent: LiveSale[]; added: LiveSale[]; serverStartedAt?: number; serverTime?: number; cursor: number };
const columns = `order_id AS id, show_id AS "showId", EXISTS(SELECT 1 FROM whatnot_private.sale_photos p WHERE p.order_id=live_orders.order_id) AS "hasPhoto", COALESCE(sale_sequence,0)::float8 AS seq, to_char(sale_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "soldAt",
  buyer,status,subtotal,currency,items`;
export async function liveFeed(pool: Pool, cursor?: number): Promise<LiveFeed> {
  const recent = (await pool.query<LiveSale>(`SELECT ${columns}, (SELECT max(sale_sequence)::float8 FROM whatnot_private.live_orders) AS watermark
    FROM whatnot_private.live_orders ORDER BY received_at DESC,order_id LIMIT 30`)).rows as (LiveSale & {watermark:number|null})[];
  const added = cursor === undefined ? [] : (await pool.query<LiveSale>(
    `SELECT ${columns} FROM whatnot_private.live_orders WHERE sale_sequence>$1 ORDER BY sale_sequence LIMIT 50`, [cursor])).rows;
  return { recent, added, serverTime: Date.now(), cursor: added.at(-1)?.seq ?? cursor ?? recent[0]?.watermark ?? 0 };
}
