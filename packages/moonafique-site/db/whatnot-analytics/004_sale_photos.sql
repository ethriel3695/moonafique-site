CREATE TABLE whatnot_private.sale_photos (
  order_id text PRIMARY KEY REFERENCES whatnot_private.live_orders(order_id),
  captured_at timestamptz NOT NULL,
  pixels bytea NOT NULL CHECK (octet_length(pixels) BETWEEN 1 AND 1048576)
);
REVOKE ALL ON whatnot_private.sale_photos FROM PUBLIC;
