/**
 * Build Astro-compatible YAML frontmatter for blog posts.
 *
 * Astro blog uses the Fuwari theme with this schema (from src/content/config.ts):
 *   title, published (date), updated?, draft, description, image, tags[], category, lang
 *
 * Conventions in aenrione/aenrione-web:
 *   - ES post: src/content/posts/<slug>.md  (lang: "es")
 *   - EN post: src/content/posts/en-<slug>.md  (lang: "en")
 */

/**
 * Build a complete markdown string (frontmatter + body) for one language.
 * @param {object} draft  - The draft record from SQLite
 * @param {'en'|'es'} lang
 * @returns {string}  full .md file content
 */
function buildPostMarkdown(draft, lang) {
  const isEN = lang === 'en';
  const title = isEN ? (draft.title_en || draft.slug) : (draft.title_es || draft.title_en || draft.slug);
  const content = isEN ? (draft.content_en || '') : (draft.content_es || '');
  const description = draft.description || '';

  // Use created_at as published date, updated_at for updated
  const published = draft.created_at
    ? new Date(draft.created_at).toISOString()
    : new Date().toISOString();
  const updated = draft.updated_at && draft.updated_at !== draft.created_at
    ? new Date(draft.updated_at).toISOString()
    : null;

  const isDraft = draft.status !== 'published';
  const tags = Array.isArray(draft.tags) ? draft.tags : [];
  const category = draft.category || '';

  // Build frontmatter lines
  const lines = [
    '---',
    `title: ${yamlString(title)}`,
    `published: ${published}`,
  ];

  if (updated) lines.push(`updated: ${updated}`);
  lines.push(`draft: ${isDraft}`);
  if (description) lines.push(`description: ${yamlString(description)}`);
  if (draft.og_image) lines.push(`image: ${yamlString(draft.og_image)}`);

  if (tags.length) {
    lines.push('tags:');
    tags.forEach(t => lines.push(`- ${t}`));
  }

  if (category) lines.push(`category: ${yamlString(category)}`);
  lines.push(`lang: ${yamlString(lang)}`);
  lines.push('---');

  return `${lines.join('\n')}\n\n${content}`;
}

/**
 * Get the repo file paths for a given slug.
 * @param {string} slug
 * @returns {{ enPath: string, esPath: string }}
 */
function getPostPaths(slug) {
  return {
    enPath: `src/content/posts/en-${slug}.md`,
    esPath: `src/content/posts/${slug}.md`,
  };
}

/**
 * Parse frontmatter from a raw markdown string.
 * Returns a plain object with all frontmatter keys.
 */
function parseFrontmatter(raw) {
  const match = raw.match(/^---\n([\s\S]*?)\n---/);
  if (!match) return {};
  const fm = {};
  const lines = match[1].split('\n');
  let currentKey = null;
  let currentArr = null;
  for (const line of lines) {
    // Array item
    if (/^\s*-\s+/.test(line) && currentKey) {
      if (!currentArr) { currentArr = []; fm[currentKey] = currentArr; }
      currentArr.push(line.replace(/^\s*-\s+/, '').trim().replace(/^["']|["']$/g, ''));
      continue;
    }
    // Key: value
    const idx = line.indexOf(':');
    if (idx > 0 && !/^\s/.test(line)) {
      currentArr = null;
      const key = line.slice(0, idx).trim();
      let val = line.slice(idx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      currentKey = key;
      if (val !== '') fm[key] = val;
    }
  }
  return fm;
}

/**
 * Inject or replace the `image:` field in a raw markdown string's frontmatter.
 */
function setFrontmatterField(raw, key, value) {
  const fmMatch = raw.match(/^(---\n)([\s\S]*?)(\n---)/);
  if (!fmMatch) return `---\n${key}: ${yamlString(value)}\n---\n\n${raw}`;
  const fmBody = fmMatch[2];
  const keyRegex = new RegExp(`^${key}:.*$`, 'm');
  const newFm = keyRegex.test(fmBody)
    ? fmBody.replace(keyRegex, `${key}: ${yamlString(value)}`)
    : fmBody + `\n${key}: ${yamlString(value)}`;
  return raw.replace(/^---\n[\s\S]*?\n---/, `---\n${newFm}\n---`);
}

/** Escape a string for YAML output */
function yamlString(str) {
  const s = String(str || '');
  // Use double quotes if string contains special chars
  if (/[:#\[\]{}&*!|>'"%@`,]/.test(s) || s.includes('\n') || s.startsWith(' ') || s.endsWith(' ')) {
    return `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  }
  return s;
}

module.exports = { buildPostMarkdown, getPostPaths, parseFrontmatter, setFrontmatterField };
