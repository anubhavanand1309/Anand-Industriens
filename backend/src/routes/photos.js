// Photos and colour previews for a booking. Mounted at /api/bookings/:id/photos
const express = require('express');
const { query } = require('../db');
const { requireAuth, wrap } = require('../middleware/auth');

const router = express.Router({ mergeParams: true });
router.use(requireAuth);

// Customer and assigned worker can view and add. Workers may also LOOK at photos of
// unassigned jobs, so they can decide whether to accept.
router.use(wrap(async (req, res, next) => {
  if (!/^\d+$/.test(req.params.id)) return res.status(404).json({ error: 'Not found' });
  const b = (await query('SELECT * FROM bookings WHERE id = $1', [req.params.id])).rows[0];
  const member = b && (b.customer_id === req.user.id || b.worker_id === req.user.id);
  const peek = b && req.user.role === 'worker' && b.status === 'requested' && !b.worker_id;
  if (!member && !peek) return res.status(404).json({ error: 'Booking not found' });
  req.booking = b; req.canPost = member;
  next();
}));

router.get('/', wrap(async (req, res) => {
  const { rows } = await query(
    'SELECT id, kind, note, data, uploader_id, created_at FROM booking_photos WHERE booking_id = $1 ORDER BY id', [req.booking.id]);
  res.json({ photos: rows });
}));

router.post('/', wrap(async (req, res) => {
  if (!req.canPost) return res.status(403).json({ error: 'Accept the job first to add photos' });
  const { data, note, kind = 'photo' } = req.body;
  if (!['photo', 'preview'].includes(kind)) return res.status(400).json({ error: 'Invalid kind' });
  if (typeof data !== 'string' || !data.startsWith('data:image/jpeg;base64,') || data.length > 700000) {
    return res.status(400).json({ error: 'Send a JPEG image under about 500 KB' });
  }
  const n = await query('SELECT count(*)::int AS n FROM booking_photos WHERE booking_id = $1', [req.booking.id]);
  if (n.rows[0].n >= 12) return res.status(400).json({ error: 'Maximum 12 pictures per booking' });
  await query('INSERT INTO booking_photos (booking_id, uploader_id, kind, note, data) VALUES ($1, $2, $3, $4, $5)',
    [req.booking.id, req.user.id, kind, (note || '').slice(0, 200) || null, data]);
  res.status(201).json({ ok: true });
}));

module.exports = router;
