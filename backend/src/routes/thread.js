// Chat + quote for one booking. Mounted at /api/bookings/:id
const express = require('express');
const { query, withTransaction } = require('../db');
const { requireAuth, requireRole, wrap } = require('../middleware/auth');

const router = express.Router({ mergeParams: true });
router.use(requireAuth);

// Only the booking's customer or worker may use these routes, and only once a worker is assigned.
router.use(wrap(async (req, res, next) => {
  if (!/^\d+$/.test(req.params.id)) return res.status(404).json({ error: 'Not found' });
  const { rows } = await query('SELECT * FROM bookings WHERE id = $1', [req.params.id]);
  const b = rows[0];
  if (!b || (b.customer_id !== req.user.id && b.worker_id !== req.user.id)) {
    return res.status(404).json({ error: 'Booking not found' });
  }
  if (!b.worker_id) return res.status(400).json({ error: 'No worker assigned yet' });
  req.booking = b;
  next();
}));

// ---- chat ----
router.get('/messages', wrap(async (req, res) => {
  const { rows } = await query(
    `SELECT m.id, m.body, m.created_at, m.sender_id, u.name AS sender_name
       FROM messages m JOIN users u ON u.id = m.sender_id
      WHERE m.booking_id = $1 ORDER BY m.id`, [req.booking.id]);
  res.json({ messages: rows.map((m) => ({ ...m, mine: m.sender_id === req.user.id })) });
}));

router.post('/messages', wrap(async (req, res) => {
  const body = (req.body.body || '').trim();
  if (!body || body.length > 1000) return res.status(400).json({ error: 'Message must be 1 to 1000 characters' });
  await query('INSERT INTO messages (booking_id, sender_id, body) VALUES ($1, $2, $3)', [req.booking.id, req.user.id, body]);
  res.status(201).json({ ok: true });
}));

// ---- quote (materials list + estimate, doubles as the final bill) ----
// Platform rules (shown to both sides). Kept simple and visible.
const DAY = 86400000;
const MAX_LATE_DEDUCTION = 0.2;   // worker late fee capped at 20% of the labour charge
const GRACE_DAYS = 3;             // customer has 3 days after completion to pay the balance
const INTEREST_PER_MONTH = 2;     // % per month on the unpaid balance after the grace period

function computeBill(q, totals) {
  if (!q.completed_at) return null;
  const r = (n) => Math.round(n * 100) / 100;
  const done = new Date(q.completed_at);
  const doneDay = Date.UTC(done.getUTCFullYear(), done.getUTCMonth(), done.getUTCDate());
  const lateDays = q.deadline ? Math.max(0, Math.floor((doneDay - new Date(q.deadline).getTime()) / DAY)) : 0;
  const deduction = Math.min(totals.labour * (Number(q.late_penalty_percent) / 100) * lateDays, totals.labour * MAX_LATE_DEDUCTION);
  const finalTotal = totals.total - deduction;
  const advance = q.advance_paid ? Math.round(totals.total * q.advance_percent) / 100 : 0;
  const balance = Math.max(0, finalTotal - advance);
  const overdue = q.balance_paid_at ? 0 : Math.max(0, Math.floor((Date.now() - done.getTime()) / DAY) - GRACE_DAYS);
  const interest = balance * (INTEREST_PER_MONTH / 100 / 30) * overdue;
  return { late_days: lateDays, late_deduction: r(deduction), final_total: r(finalTotal), advance: r(advance),
           balance: r(balance), overdue_days: overdue, interest: r(interest), payable: r(balance + interest),
           paid: !!q.balance_paid_at, grace_days: GRACE_DAYS, interest_per_month: INTEREST_PER_MONTH };
}

async function loadQuote(bookingId) {
  const q = (await query(
    `SELECT q.id, q.booking_id, q.status, q.advance_percent, q.advance_paid, q.deadline::text AS deadline,
            q.late_penalty_percent, q.balance_paid_at, b.completed_at
       FROM quotes q JOIN bookings b ON b.id = q.booking_id WHERE q.booking_id = $1`, [bookingId])).rows[0];
  if (!q) return null;
  const items = (await query(
    'SELECT id, kind, description, quantity, unit_price FROM quote_items WHERE quote_id = $1 ORDER BY id', [q.id])).rows;
  const totals = { labour: 0, material: 0, transport: 0 };
  for (const i of items) totals[i.kind] += Number(i.quantity) * Number(i.unit_price);
  totals.total = totals.labour + totals.material + totals.transport;
  return { ...q, items, totals, advance_amount: Math.round(totals.total * q.advance_percent) / 100, bill: computeBill(q, totals) };
}

router.get('/quote', wrap(async (req, res) => res.json({ quote: await loadQuote(req.booking.id) })));

// Worker writes or rewrites the quote (until the customer approves it)
router.put('/quote', requireRole('worker'), wrap(async (req, res) => {
  const { items, deadline, advance_percent = 50, late_penalty_percent = 2 } = req.body;
  const late = Number(late_penalty_percent);
  const pct = Number(advance_percent);
  const valid = Array.isArray(items) && items.length > 0 && items.length <= 50 && items.every((i) =>
    ['labour', 'material', 'transport'].includes(i.kind) && typeof i.description === 'string' && i.description.trim()
    && Number(i.quantity) > 0 && Number(i.unit_price) >= 0);
  if (!valid) return res.status(400).json({ error: 'Each item needs a type, description, quantity above 0 and a price' });
  if (!Number.isInteger(pct) || pct < 0 || pct > 100) return res.status(400).json({ error: 'Advance must be 0 to 100 percent' });
  if (!(late >= 0 && late <= 10)) return res.status(400).json({ error: 'Late penalty must be 0 to 10 percent per day' });
  if (deadline && Number.isNaN(new Date(deadline).getTime())) return res.status(400).json({ error: 'Invalid finish date' });
  if (['completed', 'cancelled'].includes(req.booking.status)) return res.status(400).json({ error: 'This job is closed' });

  const existing = await query('SELECT status FROM quotes WHERE booking_id = $1', [req.booking.id]);
  if (existing.rows[0]?.status === 'approved') return res.status(409).json({ error: 'Quote already approved and cannot be changed' });

  await withTransaction(async (client) => {
    const { rows } = await client.query(
      `INSERT INTO quotes (booking_id, advance_percent, deadline, late_penalty_percent) VALUES ($1, $2, $3, $4)
       ON CONFLICT (booking_id) DO UPDATE
         SET advance_percent = EXCLUDED.advance_percent, deadline = EXCLUDED.deadline,
             late_penalty_percent = EXCLUDED.late_penalty_percent,
             status = 'proposed', updated_at = now()
       RETURNING id`, [req.booking.id, pct, deadline || null, late]);
    await client.query('DELETE FROM quote_items WHERE quote_id = $1', [rows[0].id]);
    for (const i of items) {
      await client.query(
        'INSERT INTO quote_items (quote_id, kind, description, quantity, unit_price) VALUES ($1, $2, $3, $4, $5)',
        [rows[0].id, i.kind, i.description.trim(), Number(i.quantity), Number(i.unit_price)]);
    }
  });
  res.json({ quote: await loadQuote(req.booking.id) });
}));

// Customer approves or rejects
for (const [path, status] of [['approve', 'approved'], ['reject', 'rejected']]) {
  router.post(`/quote/${path}`, requireRole('customer'), wrap(async (req, res) => {
    const { rowCount } = await query(
      `UPDATE quotes SET status = $2, updated_at = now() WHERE booking_id = $1 AND status = 'proposed'`,
      [req.booking.id, status]);
    if (!rowCount) return res.status(409).json({ error: 'There is no pending quote to ' + path });
    res.json({ quote: await loadQuote(req.booking.id) });
  }));
}

// Worker confirms the customer's advance payment reached them (real payments come later)
router.post('/quote/confirm-advance', requireRole('worker'), wrap(async (req, res) => {
  const { rowCount } = await query(
    `UPDATE quotes SET advance_paid = true, updated_at = now()
      WHERE booking_id = $1 AND status = 'approved' AND advance_paid = false`, [req.booking.id]);
  if (!rowCount) return res.status(409).json({ error: 'Quote must be approved first' });
  res.json({ quote: await loadQuote(req.booking.id) });
}));

// Worker confirms the final balance was received (after the job is completed)
router.post('/quote/confirm-balance', requireRole('worker'), wrap(async (req, res) => {
  const { rowCount } = await query(
    `UPDATE quotes SET balance_paid_at = now(), updated_at = now()
      WHERE booking_id = $1 AND balance_paid_at IS NULL
        AND EXISTS (SELECT 1 FROM bookings WHERE id = $1 AND status = 'completed')`, [req.booking.id]);
  if (!rowCount) return res.status(409).json({ error: 'The job must be completed and the balance not yet confirmed' });
  res.json({ quote: await loadQuote(req.booking.id) });
}));

// Customer closes a completed job and rates the worker in one step
router.post('/close', requireRole('customer'), wrap(async (req, res) => {
  const { rating, comment } = req.body;
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return res.status(400).json({ error: 'Rating must be a whole number from 1 to 5' });
  }
  if (req.booking.status !== 'completed' || req.booking.closed_at) {
    return res.status(409).json({ error: 'Only a completed, still-open job can be closed' });
  }
  try {
    await withTransaction(async (client) => {
      await client.query('UPDATE bookings SET closed_at = now() WHERE id = $1', [req.booking.id]);
      await client.query('INSERT INTO reviews (booking_id, rating, comment) VALUES ($1, $2, $3)',
        [req.booking.id, rating, (comment || '').trim() || null]);
    });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'This job already has a review' });
    throw err;
  }
  res.json({ ok: true });
}));

module.exports = router;
