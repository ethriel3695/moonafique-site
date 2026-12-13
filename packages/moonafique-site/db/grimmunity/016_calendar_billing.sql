-- No existing memberships are enrolled by this migration.
CREATE TABLE grim.calendar_plans (
  membership_id uuid PRIMARY KEY REFERENCES grim.memberships(id),
  first_charge timestamptz NOT NULL,
  next_charge timestamptz NOT NULL,
  next_membership timestamptz NOT NULL,
  reservation_id uuid REFERENCES grim.reservations(id),
  stop_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE grim.billing_cycles ADD COLUMN calendar boolean NOT NULL DEFAULT false;
ALTER TABLE grim.billing_cycles ADD COLUMN extra_months text[] NOT NULL DEFAULT '{}';
CREATE UNIQUE INDEX calendar_delivery ON grim.billing_cycles(membership_id,period_start)
  WHERE calendar AND state <> 'canceled';
ALTER TABLE grim.shipping_quotes ADD COLUMN extra_months text[] NOT NULL DEFAULT '{}';
