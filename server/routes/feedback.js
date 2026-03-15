const express = require('express');
const router = express.Router();
const { execFile } = require('child_process');
const dbModule = require('../db');
const { db } = dbModule;

const OPENCLAW_BIN = '/home/linuxbrew/.linuxbrew/bin/openclaw';

function runOpenClaw(args, opts = {}) {
  return new Promise((resolve, reject) => {
    execFile(OPENCLAW_BIN, args, { maxBuffer: 10 * 1024 * 1024, ...opts }, (err, stdout) => {
      if (err) return reject(err);
      try {
        const result = JSON.parse(stdout);
        const text = result?.result?.payloads?.[0]?.text || '';
        resolve(text);
      } catch {
        reject(new Error('Failed to parse openclaw response'));
      }
    });
  });
}

// Prepared statements (lazy, created on first use)
let stmts = null;
function getStmts() {
  if (stmts) return stmts;
  stmts = {
    listFeedback: db.prepare(`SELECT * FROM post_feedback WHERE slug = ? ORDER BY created_at DESC`),
    listReviews:  db.prepare(`SELECT * FROM post_reviews  WHERE slug = ? ORDER BY reviewed_at DESC`),
    insertFeedback: db.prepare(`
      INSERT INTO post_feedback (slug, category, severity, note, suggestion, created_at, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `),
    insertReview: db.prepare(`
      INSERT INTO post_reviews (slug, overall_score, summary, reviewed_at, reviewed_by)
      VALUES (?, ?, ?, ?, ?)
    `),
    deleteFeedback: db.prepare(`DELETE FROM post_feedback WHERE slug = ?`),
    deleteReviews:  db.prepare(`DELETE FROM post_reviews  WHERE slug = ?`),
    allStats: db.prepare(`
      SELECT
        f.slug,
        COUNT(DISTINCT f.id)  AS feedback_count,
        COUNT(DISTINCT r.id)  AS review_count,
        MAX(r.overall_score)  AS last_score
      FROM post_feedback f
      LEFT JOIN post_reviews r ON r.slug = f.slug
      GROUP BY f.slug
      ORDER BY feedback_count DESC
    `),
    slugExists: db.prepare(`SELECT 1 AS found FROM drafts WHERE slug = ?`),
  };
  return stmts;
}

// ── GET /api/feedback ── all slugs with feedback + stats
router.get('/', (req, res) => {
  try {
    const rows = getStmts().allStats.all();
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── GET /api/feedback/:slug ── feedback + reviews for a draft
router.get('/:slug', (req, res) => {
  try {
    const { slug } = req.params;
    const s = getStmts();
    const feedback = s.listFeedback.all(slug);
    const reviews  = s.listReviews.all(slug);
    res.json({ slug, feedback, reviews });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── POST /api/feedback/:slug ── add feedback item
router.post('/:slug', (req, res) => {
  try {
    const { slug } = req.params;
    const s = getStmts();

    if (!s.slugExists.get(slug)) {
      return res.status(404).json({ error: `Draft not found: ${slug}` });
    }

    const { category, severity, note, suggestion = null, created_by = 'robin' } = req.body;
    if (!category || !severity || !note) {
      return res.status(400).json({ error: 'category, severity and note are required' });
    }

    const VALID_CATEGORIES = ['tone', 'redundancy', 'structure', 'engagement', 'humanness', 'other'];
    const VALID_SEVERITIES  = ['low', 'medium', 'high'];
    if (!VALID_CATEGORIES.includes(category)) return res.status(400).json({ error: `Invalid category. Use: ${VALID_CATEGORIES.join('|')}` });
    if (!VALID_SEVERITIES.includes(severity))  return res.status(400).json({ error: `Invalid severity. Use: ${VALID_SEVERITIES.join('|')}` });

    const now = new Date().toISOString();
    s.insertFeedback.run(slug, category, severity, note, suggestion, now, created_by);

    const feedback = s.listFeedback.all(slug);
    res.status(201).json({ slug, feedback });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── POST /api/feedback/:slug/review ── add review
router.post('/:slug/review', (req, res) => {
  try {
    const { slug } = req.params;
    const s = getStmts();

    if (!s.slugExists.get(slug)) {
      return res.status(404).json({ error: `Draft not found: ${slug}` });
    }

    const { overall_score, summary, reviewed_by = 'robin' } = req.body;
    const now = new Date().toISOString();
    s.insertReview.run(slug, overall_score ?? null, summary ?? null, now, reviewed_by);

    const reviews = s.listReviews.all(slug);
    res.status(201).json({ slug, reviews });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── POST /api/feedback/:slug/generate ── AI-generated feedback
router.post('/:slug/generate', async (req, res) => {
  try {
    const { slug } = req.params;
    const s = getStmts();

    if (!s.slugExists.get(slug)) {
      return res.status(404).json({ error: `Draft not found: ${slug}` });
    }

    const draft = dbModule.getOne(slug);
    if (!draft) return res.status(404).json({ error: 'Draft not found' });

    const title = draft.title_en || draft.title_es || slug;
    const content = draft.content_en || draft.content_es || '';

    if (!content.trim()) {
      return res.status(400).json({ error: 'Draft has no content to analyze' });
    }

    const prompt = `Eres un editor experto. Analiza este post de blog y genera feedback estructurado para mejorarlo.

Título: ${title}
Contenido:
${content}

Genera entre 3-8 items de feedback en formato JSON array:
[
  {
    "category": "tone|redundancy|structure|engagement|humanness|other",
    "severity": "low|medium|high",
    "note": "descripción del problema específico con cita del texto si aplica",
    "suggestion": "cómo mejorarlo concretamente"
  }
]

Criterios de análisis:
- humanness: ¿suena a humano o a robot?
- redundancy: ¿hay repetición innecesaria?
- engagement: ¿engancha al lector? ¿el intro es fuerte?
- tone: ¿el tono es consistente y apropiado?
- structure: ¿la estructura fluye bien? ¿headers útiles?

Responde SOLO el JSON array, sin markdown ni explicaciones.`;

    const text = await runOpenClaw(
      ['agent', '--agent', 'blog', '--message', prompt, '--json', '--timeout', '120'],
      { timeout: 130000 }
    );

    // Extract JSON array from AI response
    let items;
    try {
      const jsonMatch = text.match(/\[[\s\S]*\]/);
      if (!jsonMatch) throw new Error('No JSON array in AI response');
      items = JSON.parse(jsonMatch[0]);
    } catch (parseErr) {
      console.error('Failed to parse AI response:', text);
      return res.status(500).json({ error: 'Failed to parse AI response as JSON', raw: text.slice(0, 500) });
    }

    if (!Array.isArray(items)) {
      return res.status(500).json({ error: 'AI response is not a JSON array' });
    }

    const now = new Date().toISOString();
    const created = [];

    for (const item of items) {
      const { category, severity, note, suggestion } = item;
      if (!category || !severity || !note) continue;
      s.insertFeedback.run(slug, category, severity, note, suggestion || null, now, 'ai-generated');
      created.push({
        slug,
        category,
        severity,
        note,
        suggestion: suggestion || null,
        created_by: 'ai-generated',
        created_at: now,
      });
    }

    res.status(201).json({ slug, generated: created.length, feedback: created });
  } catch (err) {
    console.error('Generate feedback error:', err);
    res.status(500).json({ error: err.message });
  }
});

// ── DELETE /api/feedback/:slug ── delete all feedback + reviews for a draft
router.delete('/:slug', (req, res) => {
  try {
    const { slug } = req.params;
    const s = getStmts();
    s.deleteFeedback.run(slug);
    s.deleteReviews.run(slug);
    res.json({ ok: true, slug });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
