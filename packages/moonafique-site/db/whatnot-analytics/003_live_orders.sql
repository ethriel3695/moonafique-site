CREATE SEQUENCE whatnot_private.sale_sequence;
CREATE TABLE whatnot_private.live_deliveries (
  delivery_id uuid PRIMARY KEY,
  received_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE whatnot_private.live_orders (
  order_id text PRIMARY KEY,
  show_id text NOT NULL,
  sale_sequence bigint UNIQUE,
  sale_at timestamptz,
  event_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  buyer text,
  status text NOT NULL,
  subtotal text,
  currency text,
  items text,
  lookup_after timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX live_orders_recent ON whatnot_private.live_orders(received_at DESC);
REVOKE ALL ON whatnot_private.live_deliveries, whatnot_private.live_orders FROM PUBLIC;
REVOKE ALL ON SEQUENCE whatnot_private.sale_sequence FROM PUBLIC;
