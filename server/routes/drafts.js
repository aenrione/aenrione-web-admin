const express = require('express');
const router = express.Router();
const db = require('../db');
const history = require('../lib/draftHistory');

const VALID_STATUSES = ['idea', 'writing', 'draft', 'approved', 'published'];

// GET /api/drafts
router.get('/', (req, res) => {
  try {
    res.json(db.getAll());
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/drafts/stats
router.get('/stats', (req, res) => {
  try {
    res.json(db.stats());
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/drafts/:slug
router.get('/:slug', (req, res) => {
  try {
    const draft = db.getOne(req.params.slug);
    if (!draft) return res.status(404).json({ error: 'Draft not found' });
    res.json(draft);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/drafts
router.post('/', (req, res) => {
  try {
    const { title_en, title_es, description } = req.body;
    if (!title_en) return res.status(400).json({ error: 'title_en required' });

    // Generate unique slug
    let base = title_en.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
    let slug = base;
    let counter = 2;
    while (db.slugExists(slug)) {
      slug = `${base}-${counter++}`;
    }

    const now = new Date().toISOString();
    const draft = {
      slug,
      title_en: title_en.trim(),
      title_es: (title_es || '').trim(),
      description: (description || '').trim(),
      key_points: [],
      tags: [],
      tone: 'technical',
      status: 'idea',
      content_en: '',
      content_es: '',
      seo_title_en: '',
      seo_title_es: '',
      seo_desc_en: '',
      seo_desc_es: '',
      og_image: '',
      created_at: now,
      updated_at: now,
      approved_at: null,
      last_edited_en: now,
      last_edited_es: now,
    };

    res.json(db.insert(draft));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/drafts/:slug
router.put('/:slug', (req, res) => {
  try {
    const existing = db.getOne(req.params.slug);
    if (!existing) return res.status(404).json({ error: 'Draft not found' });

    // Save version snapshot before overwriting
    history.saveSnapshot(req.params.slug, existing);

    const updated = db.update(req.params.slug, req.body);
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/drafts/:slug/status
router.patch('/:slug/status', (req, res) => {
  try {
    const { status } = req.body;
    if (!VALID_STATUSES.includes(status)) return res.status(400).json({ error: 'Invalid status' });
    const draft = db.getOne(req.params.slug);
    if (!draft) return res.status(404).json({ error: 'Draft not found' });

    const approvedAt = status === 'approved' ? new Date().toISOString() : (draft.approved_at || null);
    res.json(db.updateStatus(req.params.slug, status, approvedAt));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/drafts/:slug/approve
router.post('/:slug/approve', (req, res) => {
  try {
    const draft = db.getOne(req.params.slug);
    if (!draft) return res.status(404).json({ error: 'Draft not found' });
    res.json(db.updateStatus(req.params.slug, 'approved', new Date().toISOString()));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/drafts/:slug/reject
router.post('/:slug/reject', (req, res) => {
  try {
    const draft = db.getOne(req.params.slug);
    if (!draft) return res.status(404).json({ error: 'Draft not found' });
    res.json(db.updateStatus(req.params.slug, 'draft', null));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/drafts/:slug/versions
router.get('/:slug/versions', (req, res) => {
  try {
    res.json(history.listVersions(req.params.slug));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/drafts/:slug/restore/:timestamp
router.post('/:slug/restore/:timestamp', (req, res) => {
  try {
    const versionData = history.getVersion(req.params.slug, req.params.timestamp);
    if (!versionData) return res.status(404).json({ error: 'Version not found' });

    // Save current as snapshot before restoring
    const current = db.getOne(req.params.slug);
    if (current) history.saveSnapshot(req.params.slug, current);

    const updated = db.update(req.params.slug, {
      ...versionData,
      updated_at: new Date().toISOString(),
    });
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/drafts/:slug
router.delete('/:slug', (req, res) => {
  try {
    const draft = db.getOne(req.params.slug);
    if (!draft) return res.status(404).json({ error: 'Draft not found' });
    db.delete(req.params.slug);
    history.deleteHistory(req.params.slug);
    res.json({ ok: true, slug: req.params.slug });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
