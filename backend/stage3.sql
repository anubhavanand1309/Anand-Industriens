-- Stage 3: customer closes the job. Run once in psql (connected to anands_industries).
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS closed_at TIMESTAMPTZ;
