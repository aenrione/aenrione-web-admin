/** Shared utility functions for all components */

export function wordCount(text) {
  if (!text) return 0;
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export function readTime(wc) {
  return Math.max(1, Math.ceil(wc / 238));
}

export function escHtml(t) {
  return String(t)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function highlight(text, query) {
  if (!text) return '';
  if (!query || !query.trim()) return escHtml(text);
  const safe = escHtml(text);
  const escaped = query.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return safe.replace(new RegExp(`(${escaped})`, 'gi'), '<mark class="bg-yellow-200 rounded px-0.5">$1</mark>');
}

export function readFileAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = e => resolve(e.target.result);
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

/** Render markdown with embed support (YouTube, Twitter, GitHub Gist) */
export function renderWithEmbeds(markdown, markedLib) {
  if (!markdown || !markedLib) return '';

  let processed = markdown
    .replace(
      /(?:^|\n)(https?:\/\/(?:www\.youtube\.com\/watch\?v=|youtu\.be\/)([\w-]{11})[^\s]*)/gm,
      (_, __, id) =>
        `\n<div class="embed-video"><iframe width="100%" height="315" src="https://www.youtube.com/embed/${id}" frameborder="0" allowfullscreen></iframe></div>\n`
    )
    .replace(
      /(?:^|\n)(https?:\/\/gist\.github\.com\/[\w-]+\/([\w]+)[^\s]*)/gm,
      (_, url, id) =>
        `\n<div class="embed-gist"><a href="${url.trim()}" target="_blank" class="gist-link">GitHub Gist: ${id}</a></div>\n`
    )
    .replace(
      /(?:^|\n)(https?:\/\/(?:twitter\.com|x\.com)\/([\w]+)\/status\/(\d+)[^\s]*)/gm,
      (_, url, user) =>
        `\n<div class="embed-tweet"><a href="${url.trim()}" target="_blank" class="tweet-link">@${user} on X/Twitter</a></div>\n`
    );

  return markedLib.parse(processed);
}

export const STATUS_COLORS = {
  idea:      'bg-purple-100 text-purple-800',
  writing:   'bg-yellow-100 text-yellow-800',
  draft:     'bg-blue-100 text-blue-800',
  approved:  'bg-green-100 text-green-800',
  published: 'bg-gray-100 text-gray-800',
};

export const STATUS_COLORS_LIGHT = {
  idea:      'bg-purple-200 text-purple-900 hover:bg-purple-300',
  writing:   'bg-yellow-200 text-yellow-900 hover:bg-yellow-300',
  draft:     'bg-blue-200   text-blue-900   hover:bg-blue-300',
  approved:  'bg-green-200  text-green-900  hover:bg-green-300',
  published: 'bg-gray-200   text-gray-800   hover:bg-gray-300',
};

export const KANBAN_COL_COLORS = {
  idea:      'border-t-purple-400 bg-purple-50',
  writing:   'border-t-yellow-400 bg-yellow-50',
  draft:     'border-t-blue-400  bg-blue-50',
  approved:  'border-t-green-500 bg-green-50',
  published: 'border-t-gray-400  bg-gray-50',
};

export const STATUSES = ['idea', 'writing', 'draft', 'approved', 'published'];
