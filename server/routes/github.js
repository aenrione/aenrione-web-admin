const express = require('express');
const router = express.Router();
const github = require('../lib/githubApi');
const { buildPostMarkdown, getPostPaths, parseFrontmatter, setFrontmatterField } = require('../lib/astroFrontmatter');
const db = require('../db');

// GET /api/github/posts - list all posts from src/content/posts/
router.get('/posts', async (req, res) => {
  try {
    const files = await github.listPosts();
    const posts = [];

    for (const file of files) {
      // Determine language from filename convention:
      // en-<slug>.md → EN, <slug>.md → ES
      const name = file.name.replace(/\.md$/, '');
      const isEN = name.startsWith('en-');
      const lang = isEN ? 'en' : 'es';
      const slug = isEN ? name.slice(3) : name;

      // Fetch file content to parse frontmatter
      const { content } = await github.getFile(file.path);
      const fm = parseFrontmatter(content || '');

      posts.push({
        file: file.path,
        name: file.name,
        sha: file.sha,
        lang,
        slug,
        title:       fm.title || slug,
        published:   fm.published || fm.date || '',
        draft:       fm.draft === 'true' || fm.draft === true,
        description: fm.description || '',
        tags:        Array.isArray(fm.tags) ? fm.tags : (fm.tags ? [fm.tags] : []),
        category:    fm.category || '',
        image:       fm.image || '',
      });
    }

    // Sort by published date descending
    posts.sort((a, b) => (b.published || '').localeCompare(a.published || ''));
    res.json(posts);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/github/post?path=src/content/posts/en-finosync.md
router.get('/post', async (req, res) => {
  try {
    const filePath = req.query.path;
    if (!filePath) return res.status(400).json({ error: 'path required' });
    const { content, sha, exists } = await github.getFile(filePath);
    if (!exists) return res.status(404).json({ error: 'File not found in repo' });
    res.json({ content, sha, path: filePath });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/github/post - save edited content back to repo
router.put('/post', async (req, res) => {
  try {
    const { path: filePath, content, sha } = req.body;
    if (!filePath || content === undefined) return res.status(400).json({ error: 'path and content required' });
    const result = await github.putFile(
      filePath,
      content,
      `update post: ${filePath.split('/').pop()}`,
      sha || null
    );
    res.json({ ok: true, path: filePath, sha: result.content?.sha });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/github/post/image - update image field in frontmatter then commit
router.patch('/post/image', async (req, res) => {
  try {
    const { path: filePath, imagePath } = req.body;
    if (!filePath || !imagePath) return res.status(400).json({ error: 'path and imagePath required' });

    const { content, sha, exists } = await github.getFile(filePath);
    if (!exists) return res.status(404).json({ error: 'File not found in repo' });

    const updated = setFrontmatterField(content, 'image', imagePath);
    const result = await github.putFile(filePath, updated, `set image for ${filePath.split('/').pop()}`, sha);
    res.json({ ok: true, path: filePath, sha: result.content?.sha });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/github/publish/:slug - publish a draft to the blog repo
router.post('/publish/:slug', async (req, res) => {
  try {
    const draft = db.getOne(req.params.slug);
    if (!draft) return res.status(404).json({ error: 'Draft not found' });

    const { enPath, esPath } = getPostPaths(draft.slug);
    const enContent = buildPostMarkdown(draft, 'en');
    const esContent = buildPostMarkdown(draft, 'es');

    const results = await github.publishPost(enPath, enContent, esPath, esContent, draft.slug);

    // Mark draft as published
    db.updateStatus(draft.slug, 'published', draft.approved_at);

    res.json({ ok: true, results, slug: draft.slug });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/github/sync-published - sync published posts from blog repo into drafts DB
router.post('/sync-published', async (req, res) => {
  try {
    const BLOG_DIR = 'src/content/posts';
    const files = await github.listDir(BLOG_DIR);
    const blogFiles = files.filter(f =>
      (f.name.endsWith('.md') || f.name.endsWith('.mdx')) && f.type === 'file'
    );

    let imported = 0;
    let skipped = 0;
    const importedSlugs = [];

    for (const file of blogFiles) {
      const { content, exists } = await github.getFile(file.path);
      if (!exists || !content) { skipped++; continue; }

      const fm = parseFrontmatter(content);

      // Determine slug and lang from filename or frontmatter lang field
      const name = file.name.replace(/\.(md|mdx)$/, '');
      const fmLang = fm.lang || '';
      const isEN = name.startsWith('en-') || fmLang === 'en';
      const lang = fmLang || (isEN ? 'en' : 'es');
      const slug = name.startsWith('en-') ? name.slice(3) : name;

      // Skip if slug already exists in drafts (don't overwrite)
      if (db.slugExists(slug)) {
        skipped++;
        continue;
      }

      // Extract body (content after frontmatter)
      const bodyMatch = content.match(/^---[\s\S]*?---\n?([\s\S]*)$/);
      const body = bodyMatch ? bodyMatch[1].trim() : '';

      const tags = Array.isArray(fm.tags) ? fm.tags : (fm.tags ? [fm.tags] : []);
      const now = new Date().toISOString();
      const publishedAt = fm.published
        ? new Date(fm.published).toISOString()
        : now;

      db.insert({
        slug,
        title_en: lang === 'en' ? (fm.title || slug) : '',
        title_es: lang === 'es' ? (fm.title || slug) : '',
        description: fm.description || '',
        key_points: [],
        tags,
        tone: 'technical',
        status: 'published',
        content_en: lang === 'en' ? body : '',
        content_es: lang === 'es' ? body : '',
        seo_title_en: '',
        seo_title_es: '',
        seo_desc_en: '',
        seo_desc_es: '',
        og_image: fm.image || '',
        created_at: publishedAt,
        updated_at: now,
        approved_at: publishedAt,
      });

      imported++;
      importedSlugs.push(slug);
    }

    res.json({ imported, skipped, slugs: importedSlugs });
  } catch (err) {
    console.error('sync-published error:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/github/images/upload - upload an image to public/images/ in repo
router.post('/images/upload', async (req, res) => {
  try {
    const { filename, data, slug } = req.body;
    if (!data || !filename) return res.status(400).json({ error: 'filename and data required' });

    const path = require('path');
    const ext = path.extname(filename).toLowerCase();
    if (!['.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg'].includes(ext)) {
      return res.status(400).json({ error: 'Unsupported image type' });
    }

    const base64 = data.replace(/^data:image\/[a-z+]+;base64,/, '');
    const buffer = Buffer.from(base64, 'base64');

    const safeName = slug
      ? `${slug.replace(/[^a-z0-9-]/g, '-')}${ext}`
      : filename.replace(/[^a-z0-9._-]/gi, '-').toLowerCase();

    await github.uploadImage(safeName, buffer);

    const imagePath = `/images/${safeName}`;
    res.json({ ok: true, path: imagePath, filename: safeName });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
