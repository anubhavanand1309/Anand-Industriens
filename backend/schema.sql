-- Anand's Industries: database schema (PostgreSQL)
-- App name is not hard-coded anywhere in the schema, so renaming later is easy.

CREATE TABLE users (
  id            SERIAL PRIMARY KEY,
  name          TEXT NOT NULL,
  phone         TEXT UNIQUE NOT NULL,
  email         TEXT UNIQUE,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('customer', 'worker', 'admin')),
  created_at    TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE services (
  id    SERIAL PRIMARY KEY,
  name  TEXT UNIQUE NOT NULL,          -- Plumber, Electrician, Carpenter...
  base_price INTEGER                   -- optional starting price in INR
);

-- Extra details only workers have
CREATE TABLE worker_profiles (
  user_id      INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  city         TEXT NOT NULL,
  area         TEXT,
  lat          DOUBLE PRECISION,
  lng          DOUBLE PRECISION,
  is_available BOOLEAN DEFAULT true,
  experience_years INTEGER DEFAULT 0
);

-- A worker can have several skills
CREATE TABLE worker_skills (
  worker_id  INTEGER REFERENCES users(id) ON DELETE CASCADE,
  service_id INTEGER REFERENCES services(id) ON DELETE CASCADE,
  PRIMARY KEY (worker_id, service_id)
);

CREATE TABLE bookings (
  id              SERIAL PRIMARY KEY,
  customer_id     INTEGER NOT NULL REFERENCES users(id),
  service_id      INTEGER NOT NULL REFERENCES services(id),
  worker_id       INTEGER REFERENCES users(id),      -- NULL until assigned
  address         TEXT NOT NULL,
  lat             DOUBLE PRECISION,
  lng             DOUBLE PRECISION,
  description     TEXT,
  scheduled_at    TIMESTAMPTZ NOT NULL,
  status          TEXT NOT NULL DEFAULT 'requested'
                  CHECK (status IN ('requested','assigned','in_progress','completed','cancelled')),
  assignment_type TEXT CHECK (assignment_type IN ('auto', 'worker_accepted')),
  created_at      TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE reviews (
  booking_id INTEGER PRIMARY KEY REFERENCES bookings(id) ON DELETE CASCADE,
  rating     INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment    TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_bookings_status ON bookings(status);
CREATE INDEX idx_bookings_worker ON bookings(worker_id);
CREATE INDEX idx_bookings_customer ON bookings(customer_id);

-- Starter data
INSERT INTO services (name, base_price) VALUES
  ('Plumber', 299), ('Electrician', 299), ('Carpenter', 349);
