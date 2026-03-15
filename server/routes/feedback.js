const express = require('express');
const router = express.Router();
const { db } = require('../db');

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
