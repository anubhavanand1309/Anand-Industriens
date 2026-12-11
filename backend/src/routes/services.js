const express = require('express');
const { query } = require('../db');
const { wrap } = require('../middleware/auth');

const router = express.Router();

// GET /api/services  (public)
router.get('/', wrap(async (_req, res) => {
  const { rows } = await query(
    'SELECT id, name, base_price, category FROM services ORDER BY category NULLS LAST, name'
  );
  res.json({ services: rows });
}));

module.exports = router;
