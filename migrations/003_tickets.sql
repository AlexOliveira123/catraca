CREATE TABLE tickets (
  id            text PRIMARY KEY,
  code          text NOT NULL UNIQUE,
  event_id      text NOT NULL REFERENCES events (id),
  user_id       text REFERENCES users (id),
  buyer_email   text NOT NULL,
  channel       text NOT NULL CHECK (channel IN ('storefront', 'partner')),
  price_cents   integer NOT NULL CHECK (price_cents > 0),
  status        text NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending', 'confirmed', 'declined', 'cancelled', 'refunded')),
  checked_in_at timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (checked_in_at IS NULL OR status IN ('confirmed', 'refunded')),
  CHECK ((channel = 'storefront') = (user_id IS NOT NULL))
);

CREATE INDEX tickets_event ON tickets (event_id, status);
CREATE INDEX tickets_user ON tickets (user_id) WHERE user_id IS NOT NULL;

-- Lado do gateway simulado: resposta já sorteada, entregue pelo worker quando vence.
CREATE TABLE gateway_charges (
  id           text PRIMARY KEY,
  ticket_id    text NOT NULL UNIQUE REFERENCES tickets (id),
  card_last4   text NOT NULL,
  outcome      text NOT NULL CHECK (outcome IN ('approved', 'declined')),
  respond_at   timestamptz NOT NULL,
  delivered_at timestamptz
);

CREATE INDEX gateway_charges_due ON gateway_charges (respond_at) WHERE delivered_at IS NULL;
