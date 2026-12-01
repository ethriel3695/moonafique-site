import type { Pool } from "pg";
import { ClubError } from "../grimmunity/model";
import { maxFrameAge } from "./photo-times";

export async function saveSalePhoto(pool: Pool, orderId: string, showId: string, capturedAt: Date, pixels: Buffer) {
  const match = await pool.query(`WITH matching AS (
    SELECT order_id FROM whatnot_private.live_orders WHERE order_id=$1 AND lower(show_id)=$2
      AND sale_at BETWEEN $3::timestamptz AND $3::timestamptz + $5 * interval '1 millisecond'
      AND status !~* 'cancel|refund'
  ), saved AS (
    INSERT INTO whatnot_private.sale_photos(order_id,captured_at,pixels)
    SELECT order_id,$3,$4 FROM matching ON CONFLICT DO NOTHING
  ) SELECT order_id FROM matching`, [orderId, showId, capturedAt, pixels, maxFrameAge]);
  if (!match.rowCount) throw new ClubError("sale_photo_mismatch", 409);
}

export async function showPhotoIds(pool: Pool, showId: string) {
  const result = await pool.query<{ order_id: string }>(`SELECT order_id FROM whatnot_private.sale_photos
    JOIN whatnot_private.live_orders USING(order_id) WHERE show_id=$1`, [showId]);
  return new Set(result.rows.map(row => row.order_id));
}
