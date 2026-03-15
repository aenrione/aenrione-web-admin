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

    // Step 1: Group files by slug
    // en-dotfiles.md → slug "dotfiles", lang "en"
    // dotfiles.md    → slug "dotfiles", lang "es"
    const slugMap = {}; // { slug: { en: fileObj, es: fileObj } }
    for (const file of blogFiles) {
      const name = file.name.replace(/\.(md|mdx)$/, '');
      const isEN = name.startsWith('en-');
      const slug = isEN ? name.slice(3) : name;
      const lang = isEN ? 'en' : 'es';
      if (!slugMap[slug]) slugMap[slug] = {};
      slugMap[slug][lang] = file;
    }

    const details = [];
    let imported = 0;
    let updated = 0;
    let skipped = 0;

    // Step 2: Process each slug group
    for (const slug of Object.keys(slugMap)) {
      const group = slugMap[slug];

      // Fetch content for both langs if they exist
      let enContent = null, esFm = null, enFm = null, esContent = null;
      let enBody = '', esBody = '';
      let now = new Date().toISOString();

      if (group.en) {
        const { content, exists } = await github.getFile(group.en.path);
        if (exists && content) {
          enFm = parseFrontmatter(content);
          const m = content.match(/^---[\s\S]*?---\n?([\s\S]*)$/);
          enBody = m ? m[1].trim() : '';
          enContent = content;
        }
      }

      if (group.es) {
        const { content, exists } = await github.getFile(group.es.path);
        if (exists && content) {
          esFm = parseFrontmatter(content);
          const m = content.match(/^---[\s\S]*?---\n?([\s\S]*)$/);
          esBody = m ? m[1].trim() : '';
          esContent = content;
        }
      }

      // If we couldn't fetch anything, skip
      if (!enContent && !esContent) {
        skipped++;
        details.push({ slug, action: 'skipped', reason: 'no content fetched' });
        continue;
      }

      const primaryFm = enFm || esFm || {};
      const tags = Array.isArray(primaryFm.tags) ? primaryFm.tags : (primaryFm.tags ? [primaryFm.tags] : []);
      const publishedAt = primaryFm.published
        ? new Date(primaryFm.published).toISOString()
        : now;

      if (!db.slugExists(slug)) {
        // Step 3c: INSERT new record with both langs
        db.insert({
          slug,
          title_en: enFm ? (enFm.title || slug) : '',
          title_es: esFm ? (esFm.title || slug) : '',
          description: primaryFm.description || '',
          key_points: [],
          tags,
          tone: 'technical',
          status: 'published',
          content_en: enBody,
          content_es: esBody,
          seo_title_en: '',
          seo_title_es: '',
          seo_desc_en: '',
          seo_desc_es: '',
          og_image: primaryFm.image || '',
          created_at: publishedAt,
          updated_at: now,
          approved_at: publishedAt,
        });
        imported++;
        details.push({ slug, action: 'imported' });

      } else {
        // Step 3d: Slug already exists → check for empty content to fill in
        const existing = db.getOne(slug);
        const updates = {};
        let needsUpdate = false;

        if (!existing.content_en && enBody) {
          updates.content_en = enBody;
          if (!existing.title_en && enFm && enFm.title) updates.title_en = enFm.title;
          needsUpdate = true;
        }
        if (!existing.content_es && esBody) {
          updates.content_es = esBody;
          if (!existing.title_es && esFm && esFm.title) updates.title_es = esFm.title;
          needsUpdate = true;
        }
        if (existing.status !== 'published') {
          updates.status = 'published';
          updates.approved_at = existing.approved_at || publishedAt;
          needsUpdate = true;
        }

        if (needsUpdate) {
          db.update(slug, updates);
          updated++;
          details.push({ slug, action: 'updated', fields: Object.keys(updates) });
        } else {
          skipped++;
          details.push({ slug, action: 'skipped', reason: 'already complete' });
        }
      }
    }

    res.json({ imported, updated, skipped, details });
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
