const express = require('express');
const router = express.Router();
const { marked } = require('marked');

// POST /api/render
router.post('/', (req, res) => {
  try {
    const { markdown } = req.body;
    const html = marked(markdown || '');
    res.json({ html });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
