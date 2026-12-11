const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { query, withTransaction } = require('../db');
const { JWT_SECRET, JWT_EXPIRES_IN } = require('../config');
const { requireAuth, wrap } = require('../middleware/auth');

const router = express.Router();

const signToken = (user) =>
  jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });

const publicUser = (u) => ({ id: u.id, name: u.name, phone: u.phone, email: u.email, role: u.role });

// POST /api/auth/register
// customer: { name, phone, password, email? }
// worker:   { name, phone, password, role: 'worker', city, area?, lat?, lng?, experience_years?, skills: [service_id,...] }
router.post('/register', wrap(async (req, res) => {
  const { name, phone, email, password, role = 'customer' } = req.body;

  if (!name || !phone || !password) {
    return res.status(400).json({ error: 'name, phone and password are required' });
  }
  if (!/^[6-9]\d{9}$/.test(phone)) {
    return res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }
  if (!['customer', 'worker'].includes(role)) {
    return res.status(400).json({ error: 'role must be customer or worker' });
  }

  let worker = null;
  if (role === 'worker') {
    const { city, area, lat, lng, experience_years = 0, skills } = req.body;
    if (!city || !Array.isArray(skills) || skills.length === 0) {
      return res.status(400).json({ error: 'Workers need a city and at least one skill' });
    }
    worker = { city, area, lat, lng, experience_years, skills };
  }

  const password_hash = await bcrypt.hash(password, 10);

  try {
    const user = await withTransaction(async (client) => {
      const { rows } = await client.query(
        `INSERT INTO users (name, phone, email, password_hash, role)
         VALUES ($1, $2, $3, $4, $5) RETURNING *`,
        [name.trim(), phone, email || null, password_hash, role]
      );
      const u = rows[0];

      if (worker) {
        await client.query(
          `INSERT INTO worker_profiles (user_id, city, area, lat, lng, experience_years)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [u.id, worker.city, worker.area || null, worker.lat ?? null, worker.lng ?? null, worker.experience_years]
        );
        for (const serviceId of worker.skills) {
          await client.query(
            'INSERT INTO worker_skills (worker_id, service_id) VALUES ($1, $2)',
            [u.id, serviceId]
          );
        }
      }
      return u;
    });

    res.status(201).json({ token: signToken(user), user: publicUser(user) });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Phone or email already registered' });
    if (err.code === '23503') return res.status(400).json({ error: 'One of the selected skills does not exist' });
    throw err;
  }
}));

// POST /api/auth/login  { phone, password }
router.post('/login', wrap(async (req, res) => {
  const { phone, password } = req.body;
  if (!phone || !password) return res.status(400).json({ error: 'phone and password are required' });

  const { rows } = await query('SELECT * FROM users WHERE phone = $1', [phone]);
  const user = rows[0];
  const ok = user && (await bcrypt.compare(password, user.password_hash));
  if (!ok) return res.status(401).json({ error: 'Wrong phone number or password' });

  res.json({ token: signToken(user), user: publicUser(user) });
}));

// GET /api/auth/me
router.get('/me', requireAuth, wrap(async (req, res) => {
  const { rows } = await query('SELECT * FROM users WHERE id = $1', [req.user.id]);
  if (!rows[0]) return res.status(404).json({ error: 'User not found' });
  res.json({ user: publicUser(rows[0]) });
}));

module.exports = router;
