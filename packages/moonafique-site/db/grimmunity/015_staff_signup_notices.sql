CREATE TABLE grim.staff_signup_notices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mode text NOT NULL CHECK (mode IN ('live','sandbox')),
  kind text NOT NULL CHECK (kind IN ('interest','subscription')),
  event_key text NOT NULL,
  subject text NOT NULL,
  body text NOT NULL,
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','sent','review')),
  created_at timestamptz NOT NULL DEFAULT now(),
  payload jsonb,
  first_attempt_at timestamptz,
  attempts integer NOT NULL DEFAULT 0,
  provider_id text,
  sent_at timestamptz,
  delivered_at timestamptz,
  delivery_failed_at timestamptz,
  UNIQUE(mode,kind,event_key)
);
CREATE INDEX staff_signup_pending ON grim.staff_signup_notices(mode,attempts,created_at) WHERE state='pending';
