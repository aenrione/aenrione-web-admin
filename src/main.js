import './styles/main.css';
import { dashboard } from './components/dashboard.js';
import { postEditor } from './components/postEditor.js';
import { repoView }  from './components/repo.js';
import { chatSidebar } from './components/chatSidebar.js';

// Import Alpine first so window.Alpine is set before alpine:init fires
import Alpine from 'alpinejs';
window.Alpine = Alpine;

// Bundle marked and lucide instead of loading from CDN (avoids Permissions-Policy warnings)
import { marked } from 'marked';
window.marked = marked;

import { createIcons, icons } from 'lucide';
// Expose a compatible API: window.lucide.createIcons() used throughout the app
window.lucide = { createIcons: () => createIcons({ icons }) };

// ── Router Store ──────────────────────────────────────────────────────────────
// Manages navigation between dashboard and post editor
Alpine.store('router', {
  view: 'dashboard',
  slug: null,

  init() {
    this._checkUrl();

    // Handle browser back/forward
    window.addEventListener('popstate', () => this._checkUrl());
  },

  _checkUrl() {
    // Check URL path: /post/:slug
    const pathMatch = window.location.pathname.match(/^\/post\/(.+)$/);
    // Check query param: ?post=:slug (dev mode redirect fallback)
    const params = new URLSearchParams(window.location.search);
    const qSlug = params.get('post');

    if (pathMatch) {
      this.slug = decodeURIComponent(pathMatch[1]);
      this.view = 'editor';
    } else if (qSlug) {
      this.slug = decodeURIComponent(qSlug);
      this.view = 'editor';
    } else {
      this.slug = null;
      this.view = 'dashboard';
    }
  },

  goToEditor(slug) {
    this.slug = slug;
    this.view = 'editor';
    history.pushState({}, '', `/post/${encodeURIComponent(slug)}`);
    // Initialize Lucide icons after navigation
    if (window.lucide) window.lucide.createIcons();
  },

  goToDashboard() {
    this.slug = null;
    this.view = 'dashboard';
    history.pushState({}, '', '/');
  }
});

// Register components before start()
Alpine.data('dashboard',   dashboard);
Alpine.data('postEditor',  postEditor);
Alpine.data('repoView',    repoView);
Alpine.data('chatSidebar', chatSidebar);

Alpine.start();

// Initialize Lucide icons after Alpine mounts
document.addEventListener('DOMContentLoaded', () => {
  if (window.lucide) window.lucide.createIcons();
});
