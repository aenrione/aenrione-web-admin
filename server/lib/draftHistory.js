/**
 * Version snapshot system for drafts.
 * Stores JSON files in: data/history/<slug>/<timestamp>.json
 * Keeps last 20 versions per draft.
 */
const fs = require('fs');
const path = require('path');

const HISTORY_DIR = path.join(__dirname, '..', '..', 'data', 'history');

function historyDir(slug) {
  return path.join(HISTORY_DIR, slug);
}

function saveSnapshot(slug, draftData) {
  const dir = historyDir(slug);
  fs.mkdirSync(dir, { recursive: true });
  const ts = new Date().toISOString().replace(/:/g, '-').replace(/\./g, '-');
  fs.writeFileSync(path.join(dir, `${ts}.json`), JSON.stringify(draftData, null, 2));

  // Prune: keep only last 20
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort();
  if (files.length > 20) {
    files.slice(0, files.length - 20).forEach(f => {
      try { fs.unlinkSync(path.join(dir, f)); } catch {}
    });
  }
}

function listVersions(slug) {
  const dir = historyDir(slug);
  if (!fs.existsSync(dir)) return [];
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort().reverse();
  return files.slice(0, 30).map(f => {
    try {
      const data = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf-8'));
      const wc_en = (data.content_en || '').trim().split(/\s+/).filter(Boolean).length;
      const wc_es = (data.content_es || '').trim().split(/\s+/).filter(Boolean).length;
      return { timestamp: f.replace('.json', ''), title_en: data.title_en, wc_en, wc_es };
    } catch { return null; }
  }).filter(Boolean);
}

function getVersion(slug, timestamp) {
  const file = path.join(historyDir(slug), `${timestamp}.json`);
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf-8'));
}

function deleteHistory(slug) {
  const dir = historyDir(slug);
  if (fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

module.exports = { saveSnapshot, listVersions, getVersion, deleteHistory };
