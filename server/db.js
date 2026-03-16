/**
 * SQLite database layer using Node.js built-in `node:sqlite`.
 * Available since Node 22.5 — no native bindings, works across all Node versions.
 */
const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const fs = require('fs');

const DB_PATH = path.join(__dirname, '..', 'data', 'drafts.db');

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new DatabaseSync(DB_PATH);

// WAL mode + foreign keys
db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');

// Schema
db.exec(`
  CREATE TABLE IF NOT EXISTS drafts (
    slug         TEXT PRIMARY KEY,
    title_en     TEXT NOT NULL DEFAULT '',
    title_es     TEXT NOT NULL DEFAULT '',
    description  TEXT NOT NULL DEFAULT '',
    key_points   TEXT NOT NULL DEFAULT '[]',
    tags         TEXT NOT NULL DEFAULT '[]',
    tone         TEXT NOT NULL DEFAULT 'technical',
    status       TEXT NOT NULL DEFAULT 'idea',
    content_en   TEXT NOT NULL DEFAULT '',
    content_es   TEXT NOT NULL DEFAULT '',
    seo_title_en TEXT NOT NULL DEFAULT '',
    seo_title_es TEXT NOT NULL DEFAULT '',
    seo_desc_en  TEXT NOT NULL DEFAULT '',
    seo_desc_es  TEXT NOT NULL DEFAULT '',
    og_image     TEXT NOT NULL DEFAULT '',
    created_at   TEXT NOT NULL,
    updated_at   TEXT NOT NULL,
    approved_at  TEXT,
    last_edited_en TEXT,
    last_edited_es TEXT
  )
`);

// Migrations: add new columns if they don't exist (safe with try/catch)
try { db.exec(`ALTER TABLE drafts ADD COLUMN last_edited_en TEXT`); } catch(_) {}
try { db.exec(`ALTER TABLE drafts ADD COLUMN last_edited_es TEXT`); } catch(_) {}

// Feedback tables (migrated into main DB)
db.exec(`
  CREATE TABLE IF NOT EXISTS post_feedback (
    id         INTEGER PRIMARY KEY,
    slug       TEXT NOT NULL REFERENCES drafts(slug) ON DELETE CASCADE,
    category   TEXT NOT NULL,
    severity   TEXT NOT NULL,
    note       TEXT NOT NULL,
    suggestion TEXT,
    created_at TEXT NOT NULL,
    created_by TEXT NOT NULL DEFAULT 'robin'
  );

  CREATE TABLE IF NOT EXISTS post_reviews (
    id            INTEGER PRIMARY KEY,
    slug          TEXT NOT NULL REFERENCES drafts(slug) ON DELETE CASCADE,
    overall_score INTEGER,
    summary       TEXT,
    reviewed_at   TEXT NOT NULL,
    reviewed_by   TEXT NOT NULL DEFAULT 'robin'
  );
`);

function parseDraft(row) {
  if (!row) return null;
  return {
    ...row,
    key_points: JSON.parse(row.key_points || '[]'),
    tags:       JSON.parse(row.tags || '[]'),
  };
}

function serializeDraft(draft) {
  return {
    ...draft,
    key_points: JSON.stringify(Array.isArray(draft.key_points) ? draft.key_points : []),
    tags:       JSON.stringify(Array.isArray(draft.tags) ? draft.tags : []),
  };
}

// Prepared statements
const stmts = {
  getAll:      db.prepare(`SELECT * FROM drafts ORDER BY created_at DESC`),
  getOne:      db.prepare(`SELECT * FROM drafts WHERE slug = ?`),
  slugExists:  db.prepare(`SELECT 1 AS found FROM drafts WHERE slug = ?`),
  delete:      db.prepare(`DELETE FROM drafts WHERE slug = ?`),
  stats:       db.prepare(`SELECT status, COUNT(*) AS count FROM drafts GROUP BY status`),
  updateStatus: db.prepare(`UPDATE drafts SET status = ?, updated_at = ?, approved_at = ? WHERE slug = ?`),
  insert: db.prepare(`
    INSERT INTO drafts
      (slug, title_en, title_es, description, key_points, tags, tone, status,
       content_en, content_es, seo_title_en, seo_title_es, seo_desc_en, seo_desc_es,
       og_image, created_at, updated_at, approved_at, last_edited_en, last_edited_es)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `),
  update: db.prepare(`
    UPDATE drafts SET
      title_en = ?, title_es = ?, description = ?, key_points = ?, tags = ?, tone = ?,
      status = ?, content_en = ?, content_es = ?, seo_title_en = ?, seo_title_es = ?,
      seo_desc_en = ?, seo_desc_es = ?, og_image = ?, updated_at = ?, approved_at = ?,
      last_edited_en = ?, last_edited_es = ?
    WHERE slug = ?
  `),
};

module.exports = {
  getAll() {
    return stmts.getAll.all().map(parseDraft);
  },

  getOne(slug) {
    return parseDraft(stmts.getOne.get(slug));
  },

  slugExists(slug) {
    return !!stmts.slugExists.get(slug);
  },

  insert(draft) {
    const d = serializeDraft(draft);
    stmts.insert.run(
      d.slug, d.title_en, d.title_es, d.description, d.key_points, d.tags, d.tone,
      d.status, d.content_en, d.content_es, d.seo_title_en, d.seo_title_es,
      d.seo_desc_en, d.seo_desc_es, d.og_image, d.created_at, d.updated_at,
      d.approved_at ?? null, d.last_edited_en ?? null, d.last_edited_es ?? null
    );
    return this.getOne(draft.slug);
  },

  update(slug, fields) {
    const existing = this.getOne(slug);
    if (!existing) return null;
    const merged = serializeDraft({ ...existing, ...fields, slug, updated_at: new Date().toISOString() });
    stmts.update.run(
      merged.title_en, merged.title_es, merged.description, merged.key_points, merged.tags,
      merged.tone, merged.status, merged.content_en, merged.content_es,
      merged.seo_title_en, merged.seo_title_es, merged.seo_desc_en, merged.seo_desc_es,
      merged.og_image, merged.updated_at, merged.approved_at ?? null,
      merged.last_edited_en ?? null, merged.last_edited_es ?? null, slug
    );
    return this.getOne(slug);
  },

  updateStatus(slug, status, approvedAt = null) {
    stmts.updateStatus.run(status, new Date().toISOString(), approvedAt, slug);
    return this.getOne(slug);
  },

  delete(slug) {
    stmts.delete.run(slug);
  },

  stats() {
    const rows = stmts.stats.all();
    const result = { idea: 0, writing: 0, draft: 0, approved: 0, published: 0, total: 0 };
    for (const r of rows) {
      if (r.status in result) result[r.status] = r.count;
      result.total += r.count;
    }
    return result;
  },

  db, // expose for migrations
};
