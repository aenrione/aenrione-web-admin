require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

// Suppress node:sqlite experimental warning — it's stable enough for our use
const { emitWarning } = process;
process.emitWarning = (warning, ...args) => {
  if (typeof warning === 'string' && warning.includes('SQLite is an experimental')) return;
  emitWarning(warning, ...args);
};

const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3131;
const IS_PROD = process.env.NODE_ENV === 'production';

// ── Body parsing ──────────────────────────────────────────────────────────────
app.use(express.json({ limit: '20mb' }));

// ── Static: serve Vite dist in production, or public/ in dev ─────────────────
if (IS_PROD) {
  app.use(express.static(path.join(__dirname, '..', 'dist')));
} else {
  app.use(express.static(path.join(__dirname, '..', 'public')));
}

// ── API Routes ────────────────────────────────────────────────────────────────
app.use('/api/drafts',     require('./routes/drafts'));
app.use('/api/github',     require('./routes/github'));
app.use('/api/render',     require('./routes/render'));
app.use('/api/feedback',   require('./routes/feedback'));
app.use('/api',            require('./routes/ai'));   // handles /api/chat and /api/inline-ai

// ── Editor SPA route: /post/:slug ────────────────────────────────────────────
// Serves the SPA index.html so Alpine can read the slug from the URL
app.get('/post/:slug', (req, res) => {
  if (IS_PROD) {
    res.sendFile(path.join(__dirname, '..', 'dist', 'index.html'));
  } else {
    // In dev mode Vite handles SPA routing; redirect to root with query param
    res.redirect(`http://localhost:5173/?post=${encodeURIComponent(req.params.slug)}`);
  }
});

// ── SPA fallback for production ───────────────────────────────────────────────
if (IS_PROD) {
  app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'dist', 'index.html'));
  });
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Blog Dashboard API  →  http://0.0.0.0:${PORT}`);
  if (!IS_PROD) console.log('Frontend dev server  →  run `npm run dev:vite` (port 5173)');
});
