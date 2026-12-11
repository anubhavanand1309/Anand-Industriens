const express = require('express');
const { query, withTransaction } = require('../db');
const { requireAuth, requireRole, wrap } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

// Finds the best free worker for a service: has the skill, is available,
// has no other active job within 2 hours of the slot, nearest first
// (falls back to most experienced when coordinates are missing).
async function findWorker(client, { serviceId, lat, lng, scheduledAt }) {
  const { rows } = await client.query(
    `SELECT u.id,
       CASE WHEN $2::float8 IS NULL OR $3::float8 IS NULL OR wp.lat IS NULL OR wp.lng IS NULL THEN NULL
            ELSE 6371 * acos(LEAST(1,
                 cos(radians($2::float8)) * cos(radians(wp.lat)) * cos(radians(wp.lng) - radians($3::float8))
               + sin(radians($2::float8)) * sin(radians(wp.lat)))) END AS distance_km
     FROM users u
     JOIN worker_profiles wp ON wp.user_id = u.id
     JOIN worker_skills ws   ON ws.worker_id = u.id AND ws.service_id = $1
     WHERE wp.is_available = true
       AND NOT EXISTS (
         SELECT 1 FROM bookings b
         WHERE b.worker_id = u.id
           AND b.status IN ('assigned', 'in_progress')
           AND b.scheduled_at BETWEEN $4::timestamptz - interval '2 hours'
                                  AND $4::timestamptz + interval '2 hours')
     ORDER BY distance_km ASC NULLS LAST, wp.experience_years DESC
     LIMIT 1`,
    [serviceId, lat ?? null, lng ?? null, scheduledAt]
  );
  return rows[0] || null;
}

const BOOKING_SELECT = `
  SELECT b.*, s.name AS service_name,
         c.name AS customer_name, c.phone AS customer_phone,
         w.name AS worker_name,   w.phone AS worker_phone,
         (SELECT round(avg(r.rating), 1) FROM reviews r JOIN bookings wb ON wb.id = r.booking_id
           WHERE wb.worker_id = b.worker_id) AS worker_rating,
         (SELECT count(*) FROM reviews r JOIN bookings wb ON wb.id = r.booking_id
           WHERE wb.worker_id = b.worker_id) AS worker_reviews
  FROM bookings b
  JOIN services s ON s.id = b.service_id
  JOIN users c ON c.id = b.customer_id
  LEFT JOIN users w ON w.id = b.worker_id`;

// POST /api/bookings   (customer)
// { service_id, address, scheduled_at, description?, lat?, lng?, assignment?: 'auto' | 'open' }
// 'auto' tries to assign a worker immediately; 'open' (or no worker found) leaves it
// in the open-jobs list for workers to accept.
router.post('/', requireRole('customer'), wrap(async (req, res) => {
  const { service_id, address, description, scheduled_at, lat, lng, assignment = 'auto' } = req.body;

  if (!Number.isInteger(service_id) || !address || !address.trim() || !scheduled_at) {
    return res.status(400).json({ error: 'service_id, address and scheduled_at are required' });
  }
  const when = new Date(scheduled_at);
  if (Number.isNaN(when.getTime()) || when <= new Date()) {
    return res.status(400).json({ error: 'scheduled_at must be a valid future date and time' });
  }
  if (!['auto', 'open'].includes(assignment)) {
    return res.status(400).json({ error: "assignment must be 'auto' or 'open'" });
  }

  const service = await query('SELECT id FROM services WHERE id = $1', [service_id]);
  if (!service.rows[0]) return res.status(400).json({ error: 'Unknown service' });

  const bookingId = await withTransaction(async (client) => {
    const ins = await client.query(
      `INSERT INTO bookings (customer_id, service_id, address, lat, lng, description, scheduled_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [req.user.id, service_id, address.trim(), lat ?? null, lng ?? null, description || null, when.toISOString()]
    );
    const id = ins.rows[0].id;

    if (assignment === 'auto') {
      const worker = await findWorker(client, {
        serviceId: service_id, lat, lng, scheduledAt: when.toISOString(),
      });
      if (worker) {
        await client.query(
          `UPDATE bookings SET worker_id = $1, status = 'assigned', assignment_type = 'auto' WHERE id = $2`,
          [worker.id, id]
        );
      }
    }
    return id;
  });

  const { rows } = await query(`${BOOKING_SELECT} WHERE b.id = $1`, [bookingId]);
  res.status(201).json({ booking: rows[0] });
}));

// GET /api/bookings/mine   (customer: their bookings, worker: jobs assigned to them)
router.get('/mine', wrap(async (req, res) => {
  const column = req.user.role === 'worker' ? 'b.worker_id' : 'b.customer_id';
  const { rows } = await query(
    `${BOOKING_SELECT} WHERE ${column} = $1 ORDER BY b.scheduled_at DESC`,
    [req.user.id]
  );
  res.json({ bookings: rows });
}));

// GET /api/bookings/open   (worker: unassigned jobs matching their skills)
router.get('/open', requireRole('worker'), wrap(async (req, res) => {
  const { rows } = await query(
    `${BOOKING_SELECT}
     WHERE b.status = 'requested' AND b.worker_id IS NULL
       AND b.scheduled_at > now()
       AND b.service_id IN (SELECT service_id FROM worker_skills WHERE worker_id = $1)
     ORDER BY b.scheduled_at ASC`,
    [req.user.id]
  );
  // customer phone stays private until a worker accepts
  res.json({ bookings: rows.map(({ customer_phone, ...rest }) => rest) });
}));

// POST /api/bookings/:id/accept   (worker takes an open job)
router.post('/:id/accept', requireRole('worker'), wrap(async (req, res) => {
  // Single atomic UPDATE: if two workers tap Accept at once, only one row matches.
  const { rows } = await query(
    `UPDATE bookings
        SET worker_id = $1, status = 'assigned', assignment_type = 'worker_accepted'
      WHERE id = $2 AND status = 'requested' AND worker_id IS NULL
        AND service_id IN (SELECT service_id FROM worker_skills WHERE worker_id = $1)
      RETURNING id`,
    [req.user.id, req.params.id]
  );
  if (!rows[0]) {
    return res.status(409).json({ error: 'This job is no longer available (or is not in your skills)' });
  }
  const full = await query(`${BOOKING_SELECT} WHERE b.id = $1`, [rows[0].id]);
  res.json({ booking: full.rows[0] });
}));

// PATCH /api/bookings/:id/status   { status }
// worker:   assigned -> in_progress -> completed (only their own jobs)
// customer: requested/assigned -> cancelled (only their own bookings)
const WORKER_NEXT = { assigned: 'in_progress', in_progress: 'completed' };

router.patch('/:id/status', wrap(async (req, res) => {
  const { status } = req.body;
  const { rows } = await query('SELECT * FROM bookings WHERE id = $1', [req.params.id]);
  const booking = rows[0];
  if (!booking) return res.status(404).json({ error: 'Booking not found' });

  let allowed = false;
  if (req.user.role === 'worker') {
    allowed = booking.worker_id === req.user.id && WORKER_NEXT[booking.status] === status;
  } else if (req.user.role === 'customer') {
    allowed = booking.customer_id === req.user.id
      && status === 'cancelled'
      && ['requested', 'assigned'].includes(booking.status);
  }
  if (allowed && status === 'in_progress') {
    const q = await query('SELECT status, advance_paid FROM quotes WHERE booking_id = $1', [booking.id]);
    if (q.rows[0] && !(q.rows[0].status === 'approved' && q.rows[0].advance_paid)) {
      return res.status(400).json({ error: 'The quote must be approved and the advance confirmed before starting' });
    }
  }
  if (!allowed) return res.status(400).json({ error: `Cannot change status from ${booking.status} to ${status}` });

  await query('UPDATE bookings SET status = $1 WHERE id = $2 AND status = $3', [status, booking.id, booking.status]);
  if (status === 'completed') await query('UPDATE bookings SET completed_at = now() WHERE id = $1', [booking.id]);
  const full = await query(`${BOOKING_SELECT} WHERE b.id = $1`, [booking.id]);
  res.json({ booking: full.rows[0] });
}));

// POST /api/bookings/:id/review   (customer, after completion)  { rating: 1-5, comment? }
router.post('/:id/review', requireRole('customer'), wrap(async (req, res) => {
  const { rating, comment } = req.body;
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return res.status(400).json({ error: 'rating must be a whole number from 1 to 5' });
  }
  const { rows } = await query(
    `SELECT id FROM bookings WHERE id = $1 AND customer_id = $2 AND status = 'completed'`,
    [req.params.id, req.user.id]
  );
  if (!rows[0]) return res.status(400).json({ error: 'You can only review your own completed bookings' });

  try {
    await query('INSERT INTO reviews (booking_id, rating, comment) VALUES ($1, $2, $3)',
      [req.params.id, rating, comment || null]);
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'You already reviewed this booking' });
    throw err;
  }
  res.status(201).json({ ok: true });
}));

module.exports = router;
