import 'dotenv/config';
import express from 'express';
import steadfastRouter from './routes/steadfast.js';
import pathaoRouter from './routes/pathao.js';
import paperflyRouter from './routes/paperfly.js';
import carrybeeRouter from './routes/carrybee.js';
import redxRouter from './routes/redx.js';
import { checkAll } from './index.js';

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.use('/api/steadfast', steadfastRouter);
app.use('/api/pathao', pathaoRouter);
app.use('/api/paperfly', paperflyRouter);
app.use('/api/carrybee', carrybeeRouter);
app.use('/api/redx', redxRouter);

/**
 * GET /api/fraud-check/:phone
 *
 * Checks the phone number against every courier whose credentials are
 * configured (via .env). Unconfigured providers are reported as skipped.
 */
app.get('/api/fraud-check/:phone', async (req, res) => {
  const results = await checkAll(req.params.phone);
  res.json({ phone: req.params.phone, results });
});

// 404 handler
app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Global error handler
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error', message: err.message });
});

app.listen(PORT, () => {
  console.log(`Fraud checker API listening on http://localhost:${PORT}`);
});
