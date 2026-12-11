-- Stage 4: photos, colour preview, late rules. Run once in psql (connected to anands_industries).
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS late_penalty_percent NUMERIC NOT NULL DEFAULT 2 CHECK (late_penalty_percent BETWEEN 0 AND 10);
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS balance_paid_at TIMESTAMPTZ;
CREATE TABLE IF NOT EXISTS booking_photos (
  id          SERIAL PRIMARY KEY,
  booking_id  INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  uploader_id INTEGER NOT NULL REFERENCES users(id),
  kind        TEXT NOT NULL CHECK (kind IN ('photo', 'preview')),
  note        TEXT,
  data        TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
