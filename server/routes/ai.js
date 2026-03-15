const express = require('express');
const router = express.Router();
const { execFile } = require('child_process');
const db = require('../db');

const OPENCLAW_BIN = '/home/linuxbrew/.linuxbrew/bin/openclaw';

function runOpenClaw(args, opts = {}) {
  return new Promise((resolve, reject) => {
    execFile(OPENCLAW_BIN, args, { maxBuffer: 10 * 1024 * 1024, ...opts }, (err, stdout, stderr) => {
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

// POST /api/chat
router.post('/chat', async (req, res) => {
  try {
    const { message, slug, lang } = req.body;

    let fullMessage = message;
    let draft = null;

    if (slug) {
      draft = db.getOne(slug);
      if (draft) {
        const contentKey = lang === 'es' ? 'content_es' : 'content_en';
        const title = lang === 'es' ? (draft.title_es || draft.title_en) : draft.title_en;
        fullMessage = `[Context: working on post "${title}" (slug: ${slug}, lang: ${lang || 'en'})]

Current content:
\`\`\`markdown
${draft[contentKey] || '(empty)'}
\`\`\`

${message}

If you update the content, wrap it in <updated_content>...</updated_content>.`;
      }
    }

    const text = await runOpenClaw(
      ['agent', '--agent', 'blog', '--message', fullMessage, '--json', '--timeout', '120'],
      { timeout: 130000 }
    );

    // Auto-save if response contains updated content
    let updatedContent = null;
    if (slug && draft) {
      const match = text.match(/<updated_content>\n?([\s\S]*?)\n?<\/updated_content>/);
      if (match) {
        const contentKey = lang === 'es' ? 'content_es' : 'content_en';
        updatedContent = match[1].trim();
        db.update(slug, { [contentKey]: updatedContent });
      }
    }

    res.json({ text, updatedContent });
  } catch (err) {
    console.error('Chat error:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/inline-ai
router.post('/inline-ai', async (req, res) => {
  try {
    const { text, action, slug, lang } = req.body;
    if (!text || !action) return res.status(400).json({ error: 'text and action required' });

    const actionPrompts = {
      improve:   `Improve this paragraph, preserving the author's technical and personal voice. Return ONLY the improved text, no explanations, no intro:\n\n${text}`,
      shorter:   `Make this more concise without losing the key point. Return ONLY the shorter version, no explanations:\n\n${text}`,
      translate: `Translate this to ${lang === 'en' ? 'Spanish' : 'English'}. Return ONLY the translation, nothing else:\n\n${text}`,
      continue:  `Continue from this text with 2 more natural sentences in the same voice and style. Return ONLY the continuation (do not repeat the original):\n\n${text}`,
    };

    const actionPrompt = actionPrompts[action];
    if (!actionPrompt) return res.status(400).json({ error: 'Invalid action. Use: improve|shorter|translate|continue' });

    let fullMessage = actionPrompt;
    if (slug) {
      const draft = db.getOne(slug);
      if (draft) {
        const postTitle = lang === 'es' ? (draft.title_es || draft.title_en) : draft.title_en;
        fullMessage = `[Context: blog post titled "${postTitle}". Tone: ${draft.tone || 'technical'}, personal, direct.]\n\n${actionPrompt}`;
      }
    }

    let responseText = await runOpenClaw(
      ['agent', '--agent', 'blog', '--message', fullMessage, '--json', '--timeout', '90'],
      { timeout: 100000 }
    );
    // Strip accidental updated_content tags
    responseText = responseText.replace(/<updated_content>[\s\S]*?<\/updated_content>/g, '').trim();
    res.json({ text: responseText });
  } catch (err) {
    console.error('Inline AI error:', err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
