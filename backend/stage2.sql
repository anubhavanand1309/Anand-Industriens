-- Stage 2: chat + quote. Run once in psql (connected to anands_industries).
CREATE TABLE IF NOT EXISTS messages (
  id         SERIAL PRIMARY KEY,
  booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  sender_id  INTEGER NOT NULL REFERENCES users(id),
  body       TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS quotes (
  id              SERIAL PRIMARY KEY,
  booking_id      INTEGER UNIQUE NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  status          TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'approved', 'rejected')),
  advance_percent INTEGER NOT NULL DEFAULT 50 CHECK (advance_percent BETWEEN 0 AND 100),
  advance_paid    BOOLEAN NOT NULL DEFAULT false,
  deadline        DATE,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS quote_items (
  id          SERIAL PRIMARY KEY,
  quote_id    INTEGER NOT NULL REFERENCES quotes(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('labour', 'material', 'transport')),
  description TEXT NOT NULL,
  quantity    NUMERIC NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_price  NUMERIC NOT NULL CHECK (unit_price >= 0)
);
