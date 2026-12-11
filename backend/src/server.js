const express = require('express');
const cors = require('cors');
const { APP_NAME, PORT } = require('./config');

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' })); // photos arrive as small JPEG data

app.get('/api/health', (_req, res) => res.json({ ok: true, app: APP_NAME }));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/services', require('./routes/services'));
app.use('/api/bookings', require('./routes/bookings'));
app.use('/api/bookings/:id/photos', require('./routes/photos'));
app.use('/api/bookings/:id', require('./routes/thread'));

app.use((_req, res) => res.status(404).json({ error: 'Not found' }));

// Last-resort error handler: log details, send a safe message
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on our side' });
});

app.listen(PORT, () => console.log(`${APP_NAME} API running on http://localhost:${PORT}`));
