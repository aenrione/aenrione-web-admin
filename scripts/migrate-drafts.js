/**
 * Migration script: import existing JSON draft files from
 * ~/.openclaw/workspace-blog/drafts/ into SQLite.
 *
 * Run once:  npm run migrate
 * Safe to re-run: existing slugs are skipped (not overwritten).
 */
const fs = require('fs');
const path = require('path');
const os = require('os');

// Load dotenv in case of custom DB path
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const DRAFTS_DIR = path.join(os.homedir(), '.openclaw', 'workspace-blog', 'drafts');

// Import db AFTER dotenv so DB_PATH is correct
const db = require('../server/db');

if (!fs.existsSync(DRAFTS_DIR)) {
  console.log('No drafts directory found at', DRAFTS_DIR);
  console.log('Nothing to migrate.');
  process.exit(0);
}

const files = fs.readdirSync(DRAFTS_DIR).filter(f => f.endsWith('.json') && !f.startsWith('.'));
console.log(`Found ${files.length} draft files in ${DRAFTS_DIR}`);

let inserted = 0;
let skipped = 0;
let errors = 0;

for (const file of files) {
  const slug = file.replace(/\.json$/, '');
  try {
    const data = JSON.parse(fs.readFileSync(path.join(DRAFTS_DIR, file), 'utf-8'));

    if (db.slugExists(slug)) {
      console.log(`  SKIP  ${slug} (already in DB)`);
      skipped++;
      continue;
    }

    const now = new Date().toISOString();
    const draft = {
      slug: data.slug || slug,
      title_en:    data.title_en    || '',
      title_es:    data.title_es    || '',
      description: data.description || '',
      key_points:  Array.isArray(data.key_points) ? data.key_points : [],
      tags:        Array.isArray(data.tags) ? data.tags : [],
      tone:        data.tone        || 'technical',
      status:      data.status      || 'idea',
      content_en:  data.content_en  || '',
      content_es:  data.content_es  || '',
      seo_title_en: data.seo_title_en || '',
      seo_title_es: data.seo_title_es || '',
      seo_desc_en:  data.seo_desc_en  || '',
      seo_desc_es:  data.seo_desc_es  || '',
      og_image:    data.og_image    || '',
      created_at:  data.created_at  || now,
      updated_at:  data.updated_at  || now,
      approved_at: data.approved_at || null,
    };

    db.insert(draft);
    console.log(`  INSERT ${slug}`);
    inserted++;
  } catch (err) {
    console.error(`  ERROR  ${slug}: ${err.message}`);
    errors++;
  }
}

console.log(`\nMigration complete: ${inserted} inserted, ${skipped} skipped, ${errors} errors.`);

// Also migrate version history files if they exist
const historyDir = path.join(DRAFTS_DIR, 'history');
const dataHistoryDir = path.join(__dirname, '..', 'data', 'history');

if (fs.existsSync(historyDir)) {
  console.log('\nMigrating version history...');
  fs.mkdirSync(dataHistoryDir, { recursive: true });
  const slugDirs = fs.readdirSync(historyDir);
  let historyCopied = 0;
  for (const slugDir of slugDirs) {
    const src = path.join(historyDir, slugDir);
    const dst = path.join(dataHistoryDir, slugDir);
    if (!fs.statSync(src).isDirectory()) continue;
    fs.mkdirSync(dst, { recursive: true });
    const versionFiles = fs.readdirSync(src).filter(f => f.endsWith('.json'));
    for (const vf of versionFiles) {
      const dstFile = path.join(dst, vf);
      if (!fs.existsSync(dstFile)) {
        fs.copyFileSync(path.join(src, vf), dstFile);
        historyCopied++;
      }
    }
  }
  console.log(`History migration: ${historyCopied} version files copied.`);
}

process.exit(0);
