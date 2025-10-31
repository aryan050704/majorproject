// server.js
require('dotenv').config();
const express = require('express');
const rateLimit = require('express-rate-limit');
const fs = require('fs');
const path = require('path');
const optimizer = require('./optimizer');
const metrics = require('./metrics/metrics');

const app = express();

// Security headers & CORS
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// History stats
app.get('/api/history/stats', (req, res) => {
  try {
    const { items } = store.listHistory({ page: 1, limit: 100000 });
    const total = items.length;
    const favorites = items.filter(x => x.favorite).length;
    const avgLength = total ? Math.round(items.map(x => x.chosen?.text?.split(/\s+/).length || 0).reduce((a,b)=>a+b,0) / total) : 0;
    res.json({ total, favorites, avgLength });
  } catch (err) {
    res.status(500).json({ error: 'Internal Server Error', details: err.message });
  }
});

// Mount new routers
try {
  app.use('/api/auth', require('./routes/auth'));
} catch (_) {}
try {
  app.use('/api/analyze', require('./routes/analyze'));
} catch (_) {}
try {
  app.use('/api/feedback', require('./routes/feedback'));
} catch (_) {}
try {
  app.use('/api/dashboard', require('./routes/dashboard'));
} catch (_) {}

// CORS configuration (allow localhost:any and IDE preview proxy on 127.0.0.1:any)
const cors = require('cors');
const allowedOrigins = [
  /^http:\/\/localhost:\d+$/,
  /^http:\/\/127\.0\.0\.1:\d+$/,
];
app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    const ok = allowedOrigins.some(o => (o instanceof RegExp ? o.test(origin) : o === origin));
    return ok ? callback(null, true) : callback(new Error('Not allowed by CORS'));
  },
  methods: ['POST', 'GET', 'DELETE', 'PUT', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

// Handle CORS preflight for all routes
app.options('*', cors());

// Middleware
app.use(express.json({ limit: '1mb' }));

// Data store
const store = require('./data/store');
// Optional DB + auth
let getDb = null;
try { ({ getDb } = require('./db/connection')); } catch (_) {}
const { authOptional } = (() => { try { return require('./middleware/auth'); } catch (_) { return { authOptional: (_req,_res,next)=>next() } } })();

// Rate limiter (basic protection)
const limiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 60, // 60 requests/min
  message: { error: 'Too many requests, please try again later.' }
});
app.use(limiter);
app.use(authOptional);

// Simple request logger
app.use((req, res, next) => {
  const logEntry = `[${new Date().toISOString()}] ${req.method} ${req.url}\n`;
  fs.appendFileSync(path.join(__dirname, 'logs', 'requests.log'), logEntry);
  next();
});

// Health check
app.get('/healthz', (req, res) => {
  res.json({ status: 'ok', uptime: process.uptime() });
});

// Metrics endpoint
app.get('/metrics', (req, res) => {
  try {
    const aggregatedMetrics = metrics.getAggregatedMetrics();
    res.json(aggregatedMetrics);
  } catch (err) {
    console.error('Error in /metrics:', err.message);
    res.status(500).json({ error: 'Internal Server Error', details: err.message });
  }
});

// History APIs
app.get('/api/history', (req, res) => {
  try {
    const { query, mode, goal, from, to, page, limit } = req.query;
    const data = store.listHistory({ query, mode, goal, from, to, page, limit });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: 'Internal Server Error', details: err.message });
  }
});

app.post('/api/history', (req, res) => {
  try {
    const created = store.addHistory(req.body || {});
    res.json(created);
  } catch (err) {
    res.status(500).json({ error: 'Internal Server Error', details: err.message });
  }
});

app.delete('/api/history/:id', (req, res) => {
  try {
    const ok = store.deleteHistory(req.params.id);
    res.json({ ok });
  } catch (err) {
    res.status(500).json({ error: 'Internal Server Error', details: err.message });
  }
});

app.delete('/api/history', (req, res) => {
  try {
    store.clearHistory();
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Internal Server Error', details: err.message });
  }
});

// Favorites
app.get('/api/favorites', (req, res) => {
  try {
    res.json({ items: store.listFavorites() });
  } catch (err) {
    res.status(500).json({ error: 'Internal Server Error', details: err.message });
  }
});

app.post('/api/favorites/:id', (req, res) => {
  try {
    const updated = store.toggleFavorite(req.params.id, true);
    res.json(updated || { ok: false });
  } catch (err) {
    res.status(500).json({ error: 'Internal Server Error', details: err.message });
  }
});

app.delete('/api/favorites/:id', (req, res) => {
  try {
    const updated = store.toggleFavorite(req.params.id, false);
    res.json(updated || { ok: false });
  } catch (err) {
    res.status(500).json({ error: 'Internal Server Error', details: err.message });
  }
});

// Settings
app.get('/api/settings', (req, res) => {
  try {
    res.json(store.getSettings());
  } catch (err) {
    res.status(500).json({ error: 'Internal Server Error', details: err.message });
  }
});

app.put('/api/settings', (req, res) => {
  try {
    const saved = store.setSettings(req.body || {});
    res.json(saved);
  } catch (err) {
    res.status(500).json({ error: 'Internal Server Error', details: err.message });
  }
});

// Export
app.get('/api/export', (req, res) => {
  try {
    const scope = req.query.scope || 'all';
    const format = (req.query.format || 'json').toLowerCase();
    const items = store.exportHistory(scope);
    if (format === 'csv') {
      const cols = ['id','createdAt','mode','goal','tones','original_tokens','optimized_tokens','tokens_saved_pct','chosen_source'];
      const escape = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
      const lines = [cols.join(',')];
      for (const it of items) {
        lines.push([
          it.id,
          it.createdAt,
          it.mode,
          it.goal,
          Array.isArray(it.tones)?it.tones.join('|'):'' ,
          it.original?.tokens ?? '',
          it.chosen?.tokens ?? '',
          it.metrics?.tokens_saved_pct ?? '',
          it.chosen?.source ?? ''
        ].map(escape).join(','));
      }
      res.setHeader('Content-Type','text/csv');
      res.setHeader('Content-Disposition','attachment; filename="history.csv"');
      return res.send(lines.join('\n'));
    }
    res.json({ items });
  } catch (err) {
    res.status(500).json({ error: 'Internal Server Error', details: err.message });
  }
});

// Main /optimize route
app.post('/api/optimize', async (req, res) => {
  const startTime = Date.now();
  
  try {
    const result = await optimizer.optimize(req.body);
    
    // Log successful request metrics
    metrics.logRequest({
      time_ms: Date.now() - startTime,
      llm_calls: result.metrics.llm_calls,
      tokens_saved: result.metrics.tokens_saved_pct,
      chosen_source: result.chosen.source,
      semantic_score: result.chosen.semantic_score,
      prompt_length: req.body.prompt?.length || 0,
    });
    
    let savedId = null;
    try {
      const settings = {
        mode: req.body.mode || 'Quality',
        goal: req.body.goal || 'Professional',
        tones: req.body.tones || []
      };
      const entry = {
        title: req.body.title || (req.body.prompt || '').slice(0, 60),
        mode: settings.mode,
        goal: settings.goal,
        tones: settings.tones,
        original: { text: result.original.prompt, tokens: result.original.tokens },
        chosen: { source: result.chosen.source, text: result.chosen.prompt, tokens: result.chosen.tokens, reason: result.chosen.reason },
        metrics: result.metrics
      };
      const saved = store.addHistory(entry);
      savedId = saved.id;
    } catch (_) {}

    // Insert into SQLite if available
    try {
      if (getDb) {
        const db = getDb();
        const createdAt = new Date().toISOString();
        db.prepare(`INSERT INTO optimizations
          (user_id, mode, goal, tones, original_text, original_tokens, chosen_source, optimized_text, optimized_tokens, tokens_saved_pct, time_ms, llm_calls, created_at)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
            req.user?.id || null,
            req.body.mode || 'Quality',
            req.body.goal || 'Professional',
            JSON.stringify(req.body.tones || []),
            result.original.prompt,
            result.original.tokens,
            result.chosen.source,
            result.chosen.prompt,
            result.chosen.tokens,
            Number(result.metrics.tokens_saved_pct),
            result.metrics.time_ms,
            result.metrics.llm_calls,
            createdAt
          );
      }
    } catch (e) {
      console.warn('[DB] insert optimization failed:', e.message);
    }
    res.json({ ...result, saved_id: savedId });
  } catch (err) {
    console.error('Error in /optimize:', err.message);
    
    // Log error metrics
    metrics.logError({
      error_type: err.name,
      error_message: err.message,
      time_ms: Date.now() - startTime,
      prompt_length: req.body.prompt?.length || 0,
    });
    
    res.status(500).json({ error: 'Internal Server Error', details: err.message });
  }
});

// Start server
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`🚀 Prompt Optimizer API running on http://localhost:${PORT}`);
});

