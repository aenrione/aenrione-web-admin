/**
 * Central API module — all fetch() calls to the backend.
 * Centralizes error handling and base URL so endpoints are easy to swap.
 */

const BASE = '/api';

async function request(method, path, body = null) {
  const opts = {
    method,
    headers: { 'Content-Type': 'application/json' },
  };
  if (body !== null) opts.body = JSON.stringify(body);
  const res = await fetch(`${BASE}${path}`, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

// ── Drafts ────────────────────────────────────────────────────────────────────
export const drafts = {
  list:          ()            => request('GET',    '/drafts'),
  stats:         ()            => request('GET',    '/drafts/stats'),
  get:           (slug)        => request('GET',    `/drafts/${slug}`),
  create:        (body)        => request('POST',   '/drafts', body),
  update:        (slug, body)  => request('PUT',    `/drafts/${slug}`, body),
  setStatus:     (slug, status)=> request('PATCH',  `/drafts/${slug}/status`, { status }),
  approve:       (slug)        => request('POST',   `/drafts/${slug}/approve`),
  reject:        (slug)        => request('POST',   `/drafts/${slug}/reject`),
  delete:        (slug)        => request('DELETE', `/drafts/${slug}`),
  versions:      (slug)        => request('GET',    `/drafts/${slug}/versions`),
  restore:       (slug, ts)    => request('POST',   `/drafts/${slug}/restore/${ts}`),
};

// ── GitHub ─────────────────────────────────────────────────────────────────────
export const github = {
  listPosts:      ()            => request('GET',    '/github/posts'),
  getPost:        (path)        => request('GET',    `/github/post?path=${encodeURIComponent(path)}`),
  savePost:       (body)        => request('PUT',    '/github/post', body),
  updateImage:    (body)        => request('PATCH',  '/github/post/image', body),
  publish:        (slug)        => request('POST',   `/github/publish/${slug}`),
  uploadImage:    (body)        => request('POST',   '/github/images/upload', body),
  syncPublished:  ()            => request('POST',   '/github/sync-published'),
};

// ── Render ─────────────────────────────────────────────────────────────────────
export const render = {
  markdown: (markdown) => request('POST', '/render', { markdown }),
};

// ── AI ─────────────────────────────────────────────────────────────────────────
export const ai = {
  chat:          (body) => request('POST', '/chat', body),
  inline:        (body) => request('POST', '/inline-ai', body),
  generateImage: (body) => request('POST', '/generate-image', body),
};

// ── Feedback ───────────────────────────────────────────────────────────────────
export const feedback = {
  getAll:     ()                 => request('GET',    '/feedback'),
  get:        (slug)             => request('GET',    `/feedback/${slug}`),
  add:        (slug, body)       => request('POST',   `/feedback/${slug}`, body),
  addReview:  (slug, body)       => request('POST',   `/feedback/${slug}/review`, body),
  deleteAll:  (slug)             => request('DELETE', `/feedback/${slug}`),
  generate:   (slug)             => request('POST',   `/feedback/${slug}/generate`),
};

// ── Image upload helper ────────────────────────────────────────────────────────
export function readFileAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = e => resolve(e.target.result);
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}
