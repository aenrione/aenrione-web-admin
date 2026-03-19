const express = require('express');
const router = express.Router();
const { execFile } = require('child_process');
const db = require('../db');
const OpenAI = require('openai');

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
    const { text, action, slug, lang, instructions } = req.body;
    if (!text || !action) return res.status(400).json({ error: 'text and action required' });
    const customInstructions = typeof instructions === 'string' ? instructions.trim() : '';

    const actionPrompts = {
      improve:   `Improve this paragraph, preserving the author's technical and personal voice. Return ONLY the improved text, no explanations, no intro:\n\n${text}`,
      shorter:   `Make this more concise without losing the key point. Return ONLY the shorter version, no explanations:\n\n${text}`,
      translate: `Translate this to ${lang === 'en' ? 'Spanish' : 'English'}. Return ONLY the translation, nothing else:\n\n${text}`,
      continue:  `Continue from this text with 2 more natural sentences in the same voice and style. Return ONLY the continuation (do not repeat the original):\n\n${text}`,
    };

    const actionPrompt = actionPrompts[action];
    if (!actionPrompt) return res.status(400).json({ error: 'Invalid action. Use: improve|shorter|translate|continue' });

    let fullMessage = actionPrompt;
    if (customInstructions) {
      fullMessage += `\n\nAdditional instructions: ${customInstructions}\n\nFollow the additional instructions when rewriting, but still return ONLY the requested text.`;
    }
    if (slug) {
      const draft = db.getOne(slug);
      if (draft) {
        const postTitle = lang === 'es' ? (draft.title_es || draft.title_en) : draft.title_en;
        fullMessage = `[Context: blog post titled "${postTitle}". Tone: ${draft.tone || 'technical'}, personal, direct.]\n\n${fullMessage}`;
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

// POST /api/generate-image
router.post('/generate-image', async (req, res) => {
  try {
    const { slug, custom_prompt } = req.body;
    if (!slug) return res.status(400).json({ error: 'slug required' });

    const draft = db.getOne(slug);
    if (!draft) return res.status(404).json({ error: 'Draft not found' });

    let prompt;
    if (custom_prompt && custom_prompt.trim()) {
      prompt = custom_prompt.trim();
    } else {
      const title = draft.title_en || draft.title_es || 'Blog post';
      const description = draft.description || '';
      const content = (draft.content_en || draft.content_es || '').slice(0, 500);
      const contentHint = content ? ` Content excerpt: ${content}` : '';
      prompt = `Blog post cover image for: ${title}. ${description}.${contentHint} Style: modern, minimal, tech-focused, suitable for a developer blog.`;
    }

    if (!process.env.OPENAI_API_KEY) {
      return res.status(500).json({ error: 'OPENAI_API_KEY not configured in .env' });
    }

    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

    const response = await openai.images.generate({
      model: 'dall-e-3',
      prompt,
      n: 1,
      size: '1792x1024',
      quality: 'standard',
    });

    const url = response.data[0].url;
    res.json({ url, prompt_used: prompt });
  } catch (err) {
    console.error('Image gen error:', err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
