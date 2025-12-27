const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

// In-memory storage of canonical events
// Each event has: { id, client_id, metric, amount, timestamp }
let nextEventId = 1;
const events = [];
const rejectedEvents = [];

// Normalize a raw event into canonical shape or throw an Error on validation issues.
function normalizeEvent(raw) {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Request body must be a JSON object');
  }

  const { source, payload } = raw;

  if (typeof source !== 'string' || !source.trim()) {
    throw new Error('`source` is required and must be a non-empty string');
  }
  const client_id = source.trim();

  const p = payload && typeof payload === 'object' ? payload : {};

  // Metric: best-effort, default to "unknown"
  let metric = typeof p.metric === 'string' && p.metric.trim() ? p.metric.trim() : 'unknown';

  // Amount: required, must parse to a finite number
  const amountRaw = p.amount;
  let amount;
  if (typeof amountRaw === 'number') {
    amount = amountRaw;
  } else if (typeof amountRaw === 'string') {
    const n = Number(amountRaw.trim());
    if (!Number.isFinite(n)) {
      throw new Error('`payload.amount` must be a number or numeric string');
    }
    amount = n;
  } else {
    throw new Error('`payload.amount` is required');
  }

  if (!Number.isFinite(amount)) {
    throw new Error('`payload.amount` must be a finite number');
  }

  // Timestamp: required, must be parseable by Date
  const tsRaw = p.timestamp;
  if (!tsRaw) {
    throw new Error('`payload.timestamp` is required');
  }
  const d = new Date(tsRaw);
  if (Number.isNaN(d.getTime())) {
    throw new Error('`payload.timestamp` is invalid');
  }
  const timestamp = d.toISOString();

  return { client_id, metric, amount, timestamp };
}

// Health check
app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// Root: serve the assessment UI
app.get('/', (_req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

// Ingest and normalize a single event (shared handler)
function handlePostEvent(req, res) {
  const simulateFailure = req.query.simulateFailure;

  // Minimal handling of simulated failures: record as rejected and return 500
  if (simulateFailure === 'before_validation') {
    const id = nextEventId++;
    rejectedEvents.push({
      id,
      error: 'Simulated failure: before_validation',
      raw_event_json: JSON.stringify(req.body ?? {}),
    });
    return res.status(500).json({ error: 'Simulated failure: before_validation' });
  }

  let canonical;
  try {
    canonical = normalizeEvent(req.body);
  } catch (err) {
    const id = nextEventId++;
    rejectedEvents.push({
      id,
      error: err.message || 'Invalid event',
      raw_event_json: JSON.stringify(req.body ?? {}),
    });
    return res.status(400).json({ error: err.message || 'Invalid event' });
  }

  // For other simulateFailure modes, treat as generic simulated failure after validation
  if (simulateFailure && simulateFailure !== 'before_validation') {
    const id = nextEventId++;
    rejectedEvents.push({
      id,
      error: `Simulated failure: ${simulateFailure}`,
      raw_event_json: JSON.stringify(req.body ?? {}),
    });
    return res.status(500).json({ error: `Simulated failure: ${simulateFailure}` });
  }

  const id = nextEventId++;
  const stored = { id, ...canonical };
  events.push(stored);
  return res.status(201).json({ status: 'processed', event: stored });
}

app.post('/events', handlePostEvent);
app.post('/api/events', handlePostEvent);

// Helper to compute aggregates with optional filters
function computeAggregates({ clientId, from, to }) {
  let filtered = events;

  if (clientId) {
    filtered = filtered.filter((e) => e.client_id === clientId);
  }

  if (from) {
    const fromTime = new Date(from).getTime();
    if (!Number.isNaN(fromTime)) {
      filtered = filtered.filter((e) => new Date(e.timestamp).getTime() >= fromTime);
    }
  }

  if (to) {
    const toTime = new Date(to).getTime();
    if (!Number.isNaN(toTime)) {
      filtered = filtered.filter((e) => new Date(e.timestamp).getTime() <= toTime);
    }
  }

  const groups = new Map();

  for (const e of filtered) {
    const key = `${e.client_id}|${e.metric}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        client_id: e.client_id,
        metric: e.metric,
        total_amount: 0,
        count: 0,
      };
      groups.set(key, group);
    }
    group.total_amount += e.amount;
    group.count += 1;
  }

  return Array.from(groups.values());
}

// Compute simple aggregates from in-memory events
app.get('/aggregates', (req, res) => {
  const aggregates = computeAggregates({
    clientId: req.query.client_id,
    from: req.query.from,
    to: req.query.to,
  });
  res.json(aggregates);
});

app.get('/api/aggregates', (req, res) => {
  const aggregates = computeAggregates({
    clientId: req.query.client_id,
    from: req.query.from,
    to: req.query.to,
  });
  res.json({ aggregates });
});

// Events log for UI
app.get('/api/events', (req, res) => {
  const { status, limit } = req.query;
  let list = [];

  if (status === 'processed') {
    list = events;
  } else if (status === 'rejected') {
    list = rejectedEvents;
  }

  let result = list;
  const lim = Number(limit);
  if (Number.isFinite(lim) && lim > 0) {
    result = list.slice(-lim);
  }

  res.json({ events: result });
});

app.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});
