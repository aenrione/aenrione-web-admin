/**
 * GitHub REST API wrapper.
 * Uses the GitHub token from .env to read/write files directly
 * to aenrione/aenrione-web — no local git clone required.
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '..', '.env') });

const BASE = 'https://api.github.com';
const OWNER = process.env.GITHUB_OWNER || 'aenrione';
const REPO  = process.env.GITHUB_REPO  || 'aenrione-web';
const TOKEN = process.env.GITHUB_TOKEN;

function headers() {
  return {
    'Authorization': `Bearer ${TOKEN}`,
    'Accept': 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'Content-Type': 'application/json',
  };
}

async function apiRequest(method, endpoint, body = null) {
  const url = `${BASE}${endpoint}`;
  const opts = { method, headers: headers() };
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch(url, opts);
  const data = await res.json();
  if (!res.ok) {
    throw new Error(`GitHub API ${method} ${endpoint} → ${res.status}: ${data.message || JSON.stringify(data)}`);
  }
  return data;
}

/**
 * Get a file from the repo.
 * Returns { content: string (decoded), sha: string }
 */
async function getFile(filePath) {
  try {
    const data = await apiRequest('GET', `/repos/${OWNER}/${REPO}/contents/${filePath}`);
    const content = Buffer.from(data.content, 'base64').toString('utf-8');
    return { content, sha: data.sha, exists: true };
  } catch (err) {
    if (err.message.includes('404')) return { content: null, sha: null, exists: false };
    throw err;
  }
}

/**
 * Create or update a file in the repo.
 * If sha is provided, it's an update; otherwise a create.
 */
async function putFile(filePath, content, message, sha = null) {
  const body = {
    message,
    content: Buffer.from(content, 'utf-8').toString('base64'),
  };
  if (sha) body.sha = sha;
  return apiRequest('PUT', `/repos/${OWNER}/${REPO}/contents/${filePath}`, body);
}

/**
 * List files in a directory.
 * Returns array of { name, path, sha, type }
 */
async function listDir(dirPath) {
  try {
    const data = await apiRequest('GET', `/repos/${OWNER}/${REPO}/contents/${dirPath}`);
    return Array.isArray(data) ? data : [];
  } catch (err) {
    if (err.message.includes('404')) return [];
    throw err;
  }
}

/**
 * Publish a draft to the blog repo.
 * Writes both EN and ES markdown files directly to master.
 * @param {string} enPath  e.g. src/content/posts/en-finosync.md
 * @param {string} enContent  full markdown with frontmatter
 * @param {string} esPath  e.g. src/content/posts/finosync.md
 * @param {string} esContent  full markdown with frontmatter
 * @param {string} slug  for commit message
 */
async function publishPost(enPath, enContent, esPath, esContent, slug) {
  const results = [];

  for (const [filePath, content, lang] of [[enPath, enContent, 'EN'], [esPath, esContent, 'ES']]) {
    if (!content || !content.trim()) continue;
    const { sha } = await getFile(filePath);
    const message = sha
      ? `update ${lang} post: ${slug}`
      : `add ${lang} post: ${slug}`;
    const result = await putFile(filePath, content, message, sha);
    results.push({ lang, filePath, sha: result.content?.sha });
  }

  return results;
}

/**
 * Upload an image to the repo's public/ images directory.
 * @param {string} filename
 * @param {Buffer} buffer
 */
async function uploadImage(filename, buffer) {
  const filePath = `public/images/${filename}`;
  const { sha } = await getFile(filePath);
  const message = sha ? `update image: ${filename}` : `add image: ${filename}`;
  const content = buffer.toString('base64');
  const body = { message, content };
  if (sha) body.sha = sha;
  return apiRequest('PUT', `/repos/${OWNER}/${REPO}/contents/${filePath}`, body);
}

/**
 * List all posts from src/content/posts/
 */
async function listPosts() {
  const files = await listDir('src/content/posts');
  return files.filter(f => f.name.endsWith('.md') && f.type === 'file');
}

module.exports = { getFile, putFile, listDir, publishPost, uploadImage, listPosts };
