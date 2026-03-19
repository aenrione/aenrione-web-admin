import { drafts as draftsApi, github as githubApi, ai as aiApi, feedback as feedbackApi, readFileAsDataURL } from '../api.js';
import { renderWithEmbeds } from './helpers.js';

/** Alpine.js Post Editor component — full-page editor at /post/:slug */
export function postEditor() {
  return {
    // ── Core state ──
    slug: null,
    post: null,
    loading: false,
    error: null,

    // ── Language ──
    activeLang: 'en',

    // ── Editor ──
    viewMode: localStorage.getItem('editorViewMode') || 'split',
    renderedContent: '',

    // ── Save state ──
    saveState: 'idle', // idle | saving | saved | unsaved | error
    lastSavedAt: null,
    _saveAgoText: '',
    _autosaveTimer: null,
    _saveAgoInterval: null,

    // ── Mode stepper ──
    activeMode: 'write',

    // ── Sidebar sections ──
    sidebarSections: {
      tags: true,
      image: true,
      seo: false,
      feedback: false,
      history: false,
    },

    // ── Sidebar tablet ──
    sidebarOpen: false,

    // ── Tags ──
    tagInput: '',

    // ── Feedback ──
    feedbackItems: [],
    feedbackReviews: [],
    feedbackLoading: false,
    feedbackGenerating: false,
    feedbackApplying: null,
    feedbackApplyingAll: false,
    openCategories: [],

    // ── Version history ──
    versions: [],
    versionsLoading: false,

    // ── Image gen ──
    imageGen: { open: false, prompt: '', loading: false, result: null, error: null },

    // ── Inline AI ──
    inlineAI: {
      visible: false, x: 0, y: 0,
      selectedText: '', selStart: 0, selEnd: 0,
      lang: 'en', loading: false, proposal: null, error: null, instructions: '',
    },

    // ── Publish ──
    publishLoading: false,
    publishResult: null,

    // ─────────────────────────────────────────────────────────────────────────
    // INIT
    // ─────────────────────────────────────────────────────────────────────────
    async init() {
      // Load if slug is already set (direct URL navigation)
      const slug = this.$store.router.slug;
      if (slug) {
        this.slug = slug;
        await this.loadPost(slug);
      }

      // Watch for slug changes (navigation from dashboard)
      this.$watch(() => this.$store.router.slug, async (newSlug) => {
        if (newSlug && this.$store.router.view === 'editor') {
          this.slug = newSlug;
          await this.loadPost(newSlug);
        }
      });

      // Persist view mode
      this.$watch('viewMode', (val) => {
        localStorage.setItem('editorViewMode', val);
      });

      // Keyboard shortcuts
      window.addEventListener('keydown', (e) => {
        if (this.$store.router.view !== 'editor') return;
        if ((e.metaKey || e.ctrlKey) && e.key === 's') {
          e.preventDefault();
          this.savePost();
        }
        if (e.key === 'Escape') {
          this.inlineAI.visible = false;
          if (this.imageGen.open) this.imageGen.open = false;
        }
      });
    },

    // ─────────────────────────────────────────────────────────────────────────
    // LOAD POST
    // ─────────────────────────────────────────────────────────────────────────
    async loadPost(slug) {
      this.loading = true;
      this.post = null;
      this.feedbackItems = [];
      this.feedbackReviews = [];
      this.versions = [];
      this.saveState = 'idle';
      this.openCategories = [];

      try {
        this.post = await draftsApi.get(slug);
        if (this.post) {
          // Ensure key_points is an array
          if (!Array.isArray(this.post.key_points)) {
            this.post.key_points = [];
          }
          if (!Array.isArray(this.post.tags)) {
            this.post.tags = [];
          }
          this.setActiveMode('write');
          this.updatePreview();
          await this.loadFeedback(slug);
          // Init lucide after content loads
          this.$nextTick(() => {
            if (window.lucide) window.lucide.createIcons();
          });
        }
      } catch (err) {
        this.error = err.message;
      } finally {
        this.loading = false;
      }
    },

    // ─────────────────────────────────────────────────────────────────────────
    // COMPUTED GETTERS
    // ─────────────────────────────────────────────────────────────────────────
    get currentContent() {
      if (!this.post) return '';
      return this.activeLang === 'en' ? (this.post.content_en || '') : (this.post.content_es || '');
    },

    get seoTitleLen() {
      if (!this.post) return 0;
      const t = this.activeLang === 'en' ? (this.post.seo_title_en || '') : (this.post.seo_title_es || '');
      return t.length;
    },

    get seoDescLen() {
      if (!this.post) return 0;
      const d = this.activeLang === 'en' ? (this.post.seo_desc_en || '') : (this.post.seo_desc_es || '');
      return d.length;
    },

    get seoScore() {
      let score = 0;
      const titleLen = this.seoTitleLen;
      const descLen = this.seoDescLen;
      if (titleLen >= 50 && titleLen <= 60) score += 50;
      else if (titleLen > 0) score += 25;
      if (descLen >= 120 && descLen <= 160) score += 50;
      else if (descLen > 0) score += 25;
      return score;
    },

    get currentWordCount() {
      if (!this.post) return 0;
      const content = this.activeLang === 'en' ? (this.post.content_en || '') : (this.post.content_es || '');
      if (!content.trim()) return 0;
      return content.trim().split(/\s+/).filter(w => w).length;
    },

    get currentReadingTime() {
      return Math.max(1, Math.round(this.currentWordCount / 200));
    },

    get feedbackCategories() {
      const cats = {};
      for (const item of this.feedbackItems) {
        const cat = item.category || 'General';
        if (!cats[cat]) cats[cat] = { name: cat, items: [], openCount: 0, resolvedCount: 0 };
        cats[cat].items.push(item);
        if (!item.resolved) cats[cat].openCount++;
        else cats[cat].resolvedCount++;
      }
      return Object.values(cats);
    },

    get openFeedbackCount() {
      return this.feedbackItems.filter(i => !i.resolved).length;
    },

    get canPublish() {
      return this.post?.status === 'approved' || this.post?.status === 'published';
    },

    get saveStateText() {
      if (this.saveState === 'saved') return this._saveAgoText || 'Saved';
      if (this.saveState === 'saving') return 'Saving...';
      if (this.saveState === 'unsaved') return 'Unsaved changes';
      if (this.saveState === 'error') return 'Save failed';
      return '';
    },

    // ─────────────────────────────────────────────────────────────────────────
    // LANGUAGE METHODS
    // ─────────────────────────────────────────────────────────────────────────
    setActiveLang(lang) {
      this.activeLang = lang;
      this.updatePreview();
      this.$nextTick(() => {
        if (window.lucide) window.lucide.createIcons();
      });
    },

    isOutdated(lang) {
      if (!this.post?.last_edited_en || !this.post?.last_edited_es) return false;
      const en = new Date(this.post.last_edited_en).getTime();
      const es = new Date(this.post.last_edited_es).getTime();
      const THRESHOLD = 5 * 60 * 1000; // 5 min
      if (lang === 'es') return en > es + THRESHOLD;
      if (lang === 'en') return es > en + THRESHOLD;
      return false;
    },

    markAsSync(lang) {
      if (!this.post) return;
      const now = new Date().toISOString();
      if (lang === 'en') this.post.last_edited_en = now;
      else this.post.last_edited_es = now;
    },

    // ─────────────────────────────────────────────────────────────────────────
    // FIELD SETTERS (language-aware)
    // ─────────────────────────────────────────────────────────────────────────
    setTitle(val) {
      if (!this.post) return;
      const now = new Date().toISOString();
      if (this.activeLang === 'en') {
        this.post.title_en = val;
        this.post.last_edited_en = now;
      } else {
        this.post.title_es = val;
        this.post.last_edited_es = now;
      }
      this.scheduleAutosave();
    },

    setContent(val) {
      if (!this.post) return;
      const now = new Date().toISOString();
      if (this.activeLang === 'en') {
        this.post.content_en = val;
        this.post.last_edited_en = now;
      } else {
        this.post.content_es = val;
        this.post.last_edited_es = now;
      }
    },

    setSeoTitle(val) {
      if (!this.post) return;
      if (this.activeLang === 'en') this.post.seo_title_en = val;
      else this.post.seo_title_es = val;
      this.scheduleAutosave();
    },

    setSeoDesc(val) {
      if (!this.post) return;
      if (this.activeLang === 'en') this.post.seo_desc_en = val;
      else this.post.seo_desc_es = val;
      this.scheduleAutosave();
    },

    // ─────────────────────────────────────────────────────────────────────────
    // KEY POINTS
    // ─────────────────────────────────────────────────────────────────────────
    addKeyPoint(idx = null) {
      if (!this.post) return;
      if (!Array.isArray(this.post.key_points)) this.post.key_points = [];
      if (idx !== null) {
        this.post.key_points.splice(idx + 1, 0, '');
      } else {
        this.post.key_points.push('');
      }
      this.scheduleAutosave();
      this.$nextTick(() => {
        const inputs = this.$el.querySelectorAll('.key-points-field input');
        const targetIdx = idx !== null ? idx + 1 : this.post.key_points.length - 1;
        if (inputs[targetIdx]) inputs[targetIdx].focus();
      });
    },

    removeKeyPoint(idx, e = null) {
      if (!this.post || !this.post.key_points) return;
      if (e) e.preventDefault();
      if (this.post.key_points.length === 0) return;
      this.post.key_points.splice(idx, 1);
      this.scheduleAutosave();
      this.$nextTick(() => {
        const inputs = this.$el.querySelectorAll('.key-points-field input');
        const focusIdx = Math.max(0, idx - 1);
        if (inputs[focusIdx]) inputs[focusIdx].focus();
      });
    },

    setKeyPoint(idx, val) {
      if (!this.post || !this.post.key_points) return;
      this.post.key_points[idx] = val;
      this.scheduleAutosave();
    },

    // ─────────────────────────────────────────────────────────────────────────
    // AUTOSAVE
    // ─────────────────────────────────────────────────────────────────────────
    scheduleAutosave() {
      this.saveState = 'unsaved';
      if (this._autosaveTimer) clearTimeout(this._autosaveTimer);
      if (this.post?.status === 'published') return;
      this._autosaveTimer = setTimeout(() => {
        this.savePost(true);
      }, 15000);
    },

    _startSaveAgoTicker() {
      if (this._saveAgoInterval) clearInterval(this._saveAgoInterval);
      this._saveAgoInterval = setInterval(() => {
        if (!this.lastSavedAt) { clearInterval(this._saveAgoInterval); return; }
        const secs = Math.round((Date.now() - this.lastSavedAt) / 1000);
        if (secs < 60) {
          this._saveAgoText = secs < 5 ? 'Saved just now' : `Saved ${secs}s ago`;
        } else {
          const d = new Date(this.lastSavedAt);
          this._saveAgoText = `Saved at ${d.getHours().toString().padStart(2,'0')}:${d.getMinutes().toString().padStart(2,'0')}`;
          clearInterval(this._saveAgoInterval);
          this._saveAgoInterval = null;
        }
      }, 1000);
    },

    // ─────────────────────────────────────────────────────────────────────────
    // SAVE
    // ─────────────────────────────────────────────────────────────────────────
    async savePost(silent = false) {
      if (!this.post) return;
      if (this.saveState === 'saving') return;

      this.saveState = 'saving';
      if (this._autosaveTimer) { clearTimeout(this._autosaveTimer); this._autosaveTimer = null; }

      try {
        const updated = await draftsApi.update(this.post.slug, {
          title_en:     this.post.title_en,
          title_es:     this.post.title_es,
          description:  this.post.description,
          key_points:   Array.isArray(this.post.key_points) ? this.post.key_points : [],
          tags:         Array.isArray(this.post.tags) ? this.post.tags : [],
          tone:         this.post.tone || 'technical',
          status:       this.post.status,
          content_en:   this.post.content_en,
          content_es:   this.post.content_es,
          seo_title_en: this.post.seo_title_en,
          seo_title_es: this.post.seo_title_es,
          seo_desc_en:  this.post.seo_desc_en,
          seo_desc_es:  this.post.seo_desc_es,
          og_image:     this.post.og_image,
          last_edited_en: this.post.last_edited_en,
          last_edited_es: this.post.last_edited_es,
        });

        // Merge updated fields back (preserves any server-set values)
        if (updated) {
          this.post.updated_at = updated.updated_at;
        }

        this.lastSavedAt = Date.now();
        this._saveAgoText = 'Saved just now';
        this.saveState = 'saved';
        this._startSaveAgoTicker();
        setTimeout(() => { if (this.saveState === 'saved') this.saveState = 'idle'; }, 60000);
      } catch (err) {
        this.saveState = 'error';
        if (!silent) alert('Save failed: ' + err.message);
        setTimeout(() => { if (this.saveState === 'error') this.saveState = 'idle'; }, 5000);
      }
    },

    // ─────────────────────────────────────────────────────────────────────────
    // PUBLISH
    // ─────────────────────────────────────────────────────────────────────────
    async publishPost() {
      if (!this.post || !this.canPublish) return;
      if (!confirm(`Publish "${this.post.title_en}" to GitHub?\n\nThis will commit EN + ES markdown files directly to master.`)) return;

      this.publishLoading = true;
      try {
        // Save first
        await this.savePost(true);
        await githubApi.publish(this.post.slug);
        this.publishResult = { ok: true, message: 'Published! Files committed to master.' };
      } catch (err) {
        this.publishResult = { ok: false, message: 'Publish failed: ' + err.message };
      } finally {
        this.publishLoading = false;
        setTimeout(() => { this.publishResult = null; }, 5000);
      }
    },

    // ─────────────────────────────────────────────────────────────────────────
    // PREVIEW
    // ─────────────────────────────────────────────────────────────────────────
    updatePreview() {
      if (!window.marked || !this.post) return;
      const content = this.activeLang === 'en' ? (this.post.content_en || '') : (this.post.content_es || '');
      this.renderedContent = renderWithEmbeds(content, window.marked);
    },

    autoResizeTextarea(e) {
      const ta = e.target;
      ta.style.height = 'auto';
      ta.style.height = ta.scrollHeight + 'px';
    },

    // ─────────────────────────────────────────────────────────────────────────
    // MODE STEPPER
    // ─────────────────────────────────────────────────────────────────────────
    setActiveMode(mode) {
      this.activeMode = mode;
      if (mode === 'write') {
        this.sidebarSections = { tags: false, image: false, seo: false, feedback: false, history: false };
      } else if (mode === 'optimize') {
        this.sidebarSections = { tags: false, image: false, seo: true, feedback: true, history: false };
      } else if (mode === 'publish') {
        this.sidebarSections = { tags: true, image: true, seo: true, feedback: true, history: false };
      }
      this.$nextTick(() => { if (window.lucide) window.lucide.createIcons(); });
    },

    // ─────────────────────────────────────────────────────────────────────────
    // TAGS
    // ─────────────────────────────────────────────────────────────────────────
    addTag(tag) {
      const t = (tag || this.tagInput).trim().toLowerCase();
      if (!t) return;
      if (!Array.isArray(this.post.tags)) this.post.tags = [];
      if (this.post.tags.includes(t)) { this.tagInput = ''; return; }
      if (this.post.tags.length >= 10) { this.tagInput = ''; return; }
      this.post.tags.push(t);
      this.tagInput = '';
      this.scheduleAutosave();
    },

    removeTag(tag) {
      if (!Array.isArray(this.post?.tags)) return;
      this.post.tags = this.post.tags.filter(t => t !== tag);
      this.scheduleAutosave();
    },

    onTagKeydown(e) {
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        this.addTag();
      } else if (e.key === 'Backspace' && !this.tagInput && this.post?.tags?.length) {
        this.post.tags.pop();
        this.scheduleAutosave();
      }
    },

    // ─────────────────────────────────────────────────────────────────────────
    // MARKDOWN TOOLBAR
    // ─────────────────────────────────────────────────────────────────────────
    mdInsert(action) {
      const ta = this.$refs.editorTextarea;
      if (!ta) return;
      const key = this.activeLang === 'en' ? 'content_en' : 'content_es';
      const val = this.post[key] || '';
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const selected = val.slice(start, end);
      let before = val.slice(0, start);
      let after = val.slice(end);
      let insert = '';
      let cursorOffset = 0;

      switch (action) {
        case 'h2': {
          const lineStart = before.lastIndexOf('\n') + 1;
          const linePrefix = val.slice(lineStart, start);
          const cleanPrefix = linePrefix.replace(/^#+\s*/, '');
          before = val.slice(0, lineStart) + '## ' + cleanPrefix;
          insert = selected;
          after = val.slice(end);
          cursorOffset = before.length + insert.length;
          break;
        }
        case 'h3': {
          const lineStart = before.lastIndexOf('\n') + 1;
          const linePrefix = val.slice(lineStart, start);
          const cleanPrefix = linePrefix.replace(/^#+\s*/, '');
          before = val.slice(0, lineStart) + '### ' + cleanPrefix;
          insert = selected;
          after = val.slice(end);
          cursorOffset = before.length + insert.length;
          break;
        }
        case 'bold':
          insert = selected ? `**${selected}**` : '**bold**';
          cursorOffset = before.length + insert.length - (selected ? 0 : 2);
          break;
        case 'italic':
          insert = selected ? `_${selected}_` : '_italic_';
          cursorOffset = before.length + insert.length - (selected ? 0 : 1);
          break;
        case 'strikethrough':
          insert = selected ? `~~${selected}~~` : '~~text~~';
          cursorOffset = before.length + insert.length - (selected ? 0 : 2);
          break;
        case 'link':
          insert = selected ? `[${selected}](url)` : '[text](url)';
          cursorOffset = selected ? before.length + insert.length - 1 : before.length + 1;
          break;
        case 'image':
          insert = `![alt](/images/)`;
          cursorOffset = before.length + 2;
          break;
        case 'code':
          if (selected && selected.includes('\n')) {
            insert = `\`\`\`\n${selected}\n\`\`\``;
          } else if (selected) {
            insert = `\`${selected}\``;
          } else {
            insert = '`code`';
            cursorOffset = before.length + 1;
          }
          if (!cursorOffset) cursorOffset = before.length + insert.length;
          break;
        case 'codeblock':
          insert = `\`\`\`\n${selected || 'code'}\n\`\`\``;
          cursorOffset = before.length + 4;
          break;
        case 'quote': {
          const lineStart = before.lastIndexOf('\n') + 1;
          before = val.slice(0, lineStart) + '> ' + val.slice(lineStart, start);
          insert = selected;
          after = val.slice(end);
          cursorOffset = before.length + insert.length;
          break;
        }
        case 'bullet': {
          const lineStart = before.lastIndexOf('\n') + 1;
          before = val.slice(0, lineStart) + '- ' + val.slice(lineStart, start);
          insert = selected || 'item';
          after = val.slice(end);
          cursorOffset = before.length + insert.length;
          break;
        }
        case 'ordered': {
          const lineStart = before.lastIndexOf('\n') + 1;
          before = val.slice(0, lineStart) + '1. ' + val.slice(lineStart, start);
          insert = selected || 'item';
          after = val.slice(end);
          cursorOffset = before.length + insert.length;
          break;
        }
        default:
          return;
      }

      this.post[key] = before + insert + after;
      const now = new Date().toISOString();
      if (this.activeLang === 'en') this.post.last_edited_en = now;
      else this.post.last_edited_es = now;

      this.updatePreview();
      this.scheduleAutosave();

      this.$nextTick(() => {
        ta.focus();
        ta.setSelectionRange(cursorOffset, cursorOffset);
      });
    },

    onEditorKeydown(e) {
      if (!(e.metaKey || e.ctrlKey)) return;
      if (e.key === 'b') { e.preventDefault(); this.mdInsert('bold'); }
      if (e.key === 'i') { e.preventDefault(); this.mdInsert('italic'); }
      if (e.key === 'k') { e.preventDefault(); this.mdInsert('link'); }
    },

    // ─────────────────────────────────────────────────────────────────────────
    // IMAGE UPLOAD (paste / drop into editor)
    // ─────────────────────────────────────────────────────────────────────────
    async handleEditorPaste(e) {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (!item.type.startsWith('image/')) continue;
        e.preventDefault();
        const file = item.getAsFile();
        if (file) await this._insertUploadedImage(file, e.target);
        return;
      }
    },

    async handleEditorDrop(e) {
      const files = e.dataTransfer?.files;
      if (!files?.length) return;
      for (const file of files) {
        if (!file.type.startsWith('image/')) continue;
        e.preventDefault();
        await this._insertUploadedImage(file, e.target);
        return;
      }
    },

    async _insertUploadedImage(file, textarea) {
      const key = this.activeLang === 'en' ? 'content_en' : 'content_es';
      const pos = textarea?.selectionStart ?? (this.post[key] || '').length;
      const placeholder = `![Uploading ${file.name}...]()`;
      const before = (this.post[key] || '').slice(0, pos);
      const after = (this.post[key] || '').slice(pos);
      this.post[key] = `${before}${placeholder}${after}`;
      this.updatePreview();

      try {
        const data = await readFileAsDataURL(file);
        const ext = file.name.match(/\.[^.]+$/)?.[0] || '.png';
        const ts = Date.now();
        const filename = `${this.post.slug}-${ts}${ext}`;
        const json = await githubApi.uploadImage({ filename, data, slug: this.post.slug });
        if (!json.ok) throw new Error(json.error || 'Upload failed');
        const mdImage = `![${file.name}](${json.path})`;
        this.post[key] = this.post[key].replace(placeholder, mdImage);
        if (!this.post.og_image) this.post.og_image = json.path;
      } catch (err) {
        this.post[key] = this.post[key].replace(placeholder, `<!-- upload failed: ${err.message} -->`);
      } finally {
        this.updatePreview();
        this.scheduleAutosave();
      }
    },

    async handleDraftImageUpload(event) {
      const file = event.target.files?.[0];
      if (!file) return;
      const data = await readFileAsDataURL(file);
      try {
        const json = await githubApi.uploadImage({ filename: file.name, data, slug: this.post?.slug || null });
        if (json.ok) {
          this.post.og_image = json.path;
          this.scheduleAutosave();
        }
      } catch (err) {
        alert('Upload failed: ' + err.message);
      }
      event.target.value = '';
    },

    // ─────────────────────────────────────────────────────────────────────────
    // INLINE AI TOOLBAR
    // ─────────────────────────────────────────────────────────────────────────
    onEditorMouseUp(e) {
      const ta = e.target;
      if (!ta || ta.tagName !== 'TEXTAREA') return;
      const sel = ta.value.substring(ta.selectionStart, ta.selectionEnd);
      if (sel.length >= 15) {
        this.inlineAI.selectedText = sel;
        this.inlineAI.selStart = ta.selectionStart;
        this.inlineAI.selEnd = ta.selectionEnd;
        this.inlineAI.lang = this.activeLang;
        this.inlineAI.proposal = null;
        this.inlineAI.error = null;
        this.inlineAI.instructions = '';
        this.inlineAI.visible = true;
        this.inlineAI.x = Math.max(10, Math.min(e.clientX - 20, window.innerWidth - 340));
        this.inlineAI.y = Math.max(10, e.clientY - 100);
      } else if (!e.target.closest || !e.target.closest('[data-inline-ai]')) {
        this.inlineAI.visible = false;
      }
    },

    async runInlineAI(action) {
      if (!this.inlineAI.selectedText || this.inlineAI.loading) return;
      this.inlineAI.loading = true;
      this.inlineAI.proposal = null;
      this.inlineAI.error = null;
      try {
        const data = await aiApi.inline({
          text: this.inlineAI.selectedText,
          action,
          slug: this.post?.slug,
          lang: this.inlineAI.lang,
          instructions: this.inlineAI.instructions.trim() || undefined,
        });
        if (data.error) throw new Error(data.error);
        this.inlineAI.proposal = data.text || '';
      } catch (err) {
        this.inlineAI.error = 'AI failed: ' + (err.message || 'unknown');
      } finally {
        this.inlineAI.loading = false;
      }
    },

    acceptInlineProposal() {
      if (!this.inlineAI.proposal) return;
      const key = this.inlineAI.lang === 'en' ? 'content_en' : 'content_es';
      const content = this.post[key] || '';
      const { selStart, selEnd } = this.inlineAI;
      this.post[key] = content.substring(0, selStart) + this.inlineAI.proposal + content.substring(selEnd);
      this.inlineAI.visible = false;
      this.inlineAI.proposal = null;
      this.inlineAI.instructions = '';
      this.updatePreview();
      this.scheduleAutosave();
    },

    dismissInlineAI() {
      this.inlineAI.visible = false;
      this.inlineAI.proposal = null;
      this.inlineAI.error = null;
      this.inlineAI.instructions = '';
    },

    // ─────────────────────────────────────────────────────────────────────────
    // AI IMAGE GENERATION
    // ─────────────────────────────────────────────────────────────────────────
    openImageGen() {
      const title = this.post?.title_en || this.post?.title_es || 'Blog post';
      const desc = this.post?.description || '';
      this.imageGen.prompt = `Blog post cover image for: ${title}. ${desc}. Style: modern, minimal, tech-focused, suitable for a developer blog.`;
      this.imageGen.result = null;
      this.imageGen.error = null;
      this.imageGen.open = true;
    },

    async generateImage() {
      if (this.imageGen.loading) return;
      this.imageGen.loading = true;
      this.imageGen.error = null;
      this.imageGen.result = null;
      try {
        const data = await aiApi.generateImage({
          slug: this.post.slug,
          custom_prompt: this.imageGen.prompt.trim() || undefined,
        });
        this.imageGen.result = data;
      } catch (err) {
        this.imageGen.error = err.message;
      } finally {
        this.imageGen.loading = false;
      }
    },

    async useAscover() {
      if (!this.imageGen.result?.url) return;
      this.post.og_image = this.imageGen.result.url;
      this.imageGen.open = false;
      this.scheduleAutosave();
    },

    // ─────────────────────────────────────────────────────────────────────────
    // FEEDBACK
    // ─────────────────────────────────────────────────────────────────────────
    async loadFeedback(slug) {
      if (!slug) return;
      this.feedbackLoading = true;
      try {
        const data = await feedbackApi.get(slug);
        // Add client-side resolved flag
        this.feedbackItems = (data.feedback || []).map(i => ({ ...i, resolved: false }));
        this.feedbackReviews = data.reviews || [];
      } catch {
        this.feedbackItems = [];
        this.feedbackReviews = [];
      } finally {
        this.feedbackLoading = false;
      }
    },

    async generateFeedback() {
      if (!this.post || this.feedbackGenerating) return;
      if (this.feedbackItems.length > 0) {
        if (!confirm('Already has feedback. Add more?')) return;
      }
      this.feedbackGenerating = true;
      try {
        await feedbackApi.generate(this.post.slug);
        await this.loadFeedback(this.post.slug);
        // Auto-open feedback section and first category
        this.sidebarSections.feedback = true;
        this.$nextTick(() => { if (window.lucide) window.lucide.createIcons(); });
      } catch (err) {
        alert('Generate feedback failed: ' + err.message);
      } finally {
        this.feedbackGenerating = false;
      }
    },

    toggleFeedbackItem(item) {
      item.resolved = !item.resolved;
    },

    toggleCategory(name) {
      const idx = this.openCategories.indexOf(name);
      if (idx >= 0) this.openCategories.splice(idx, 1);
      else this.openCategories.push(name);
      this.$nextTick(() => { if (window.lucide) window.lucide.createIcons(); });
    },

    lastReviewScore() {
      if (!this.feedbackReviews.length) return null;
      return this.feedbackReviews[0].overall_score;
    },

    async applyFeedbackWithAI(item) {
      if (!this.post) return;
      this.feedbackApplying = item.id;
      try {
        const lang = this.activeLang;
        const contentKey = lang === 'es' ? 'content_es' : 'content_en';
        const instruction = `Apply this feedback to the post content:
Category: ${item.category} | Severity: ${item.severity}
Note: ${item.note}${item.suggestion ? '\nSuggestion: ' + item.suggestion : ''}

Current content:
\`\`\`markdown
${this.post[contentKey] || '(empty)'}
\`\`\`

Return the improved content wrapped in <updated_content>...</updated_content>.`;

        const data = await aiApi.chat({ message: instruction, slug: this.post.slug, lang });
        if (data.updatedContent) {
          this.post[contentKey] = data.updatedContent;
          const now = new Date().toISOString();
          if (lang === 'en') this.post.last_edited_en = now;
          else this.post.last_edited_es = now;
          this.updatePreview();
          this.scheduleAutosave();
          item.resolved = true;
        }
      } catch (err) {
        alert('AI apply failed: ' + err.message);
      } finally {
        this.feedbackApplying = null;
      }
    },

    async applyAllFeedbackWithAI() {
      if (!this.post || !this.feedbackItems.length) return;
      this.feedbackApplyingAll = true;
      try {
        const lang = this.activeLang;
        const contentKey = lang === 'es' ? 'content_es' : 'content_en';
        const openItems = this.feedbackItems.filter(f => !f.resolved);
        const allFeedback = openItems.map((f, i) =>
          `${i + 1}. [${f.category}/${f.severity}] ${f.note}${f.suggestion ? ' → ' + f.suggestion : ''}`
        ).join('\n');

        const instruction = `Apply ALL of the following feedback items to the post content:

${allFeedback}

Current content:
\`\`\`markdown
${this.post[contentKey] || '(empty)'}
\`\`\`

Return the improved content wrapped in <updated_content>...</updated_content>.`;

        const data = await aiApi.chat({ message: instruction, slug: this.post.slug, lang });
        if (data.updatedContent) {
          this.post[contentKey] = data.updatedContent;
          const now = new Date().toISOString();
          if (lang === 'en') this.post.last_edited_en = now;
          else this.post.last_edited_es = now;
          this.updatePreview();
          this.scheduleAutosave();
          // Mark all as resolved
          openItems.forEach(f => { f.resolved = true; });
        }
      } catch (err) {
        alert('AI apply all failed: ' + err.message);
      } finally {
        this.feedbackApplyingAll = false;
      }
    },

    // ─────────────────────────────────────────────────────────────────────────
    // VERSION HISTORY
    // ─────────────────────────────────────────────────────────────────────────
    async loadVersions(slug) {
      this.versionsLoading = true;
      try {
        this.versions = await draftsApi.versions(slug);
      } catch {
        this.versions = [];
      } finally {
        this.versionsLoading = false;
      }
    },

    async restoreVersion(timestamp) {
      if (!confirm('Restore this version? Current content will be snapshotted first.')) return;
      this.saveState = 'saving';
      try {
        const restoredPost = await draftsApi.restore(this.post.slug, timestamp);
        this.post.content_en = restoredPost.content_en || '';
        this.post.content_es = restoredPost.content_es || '';
        this.post.title_en = restoredPost.title_en;
        this.post.title_es = restoredPost.title_es;
        this.updatePreview();
        this.saveState = 'saved';
        await this.loadVersions(this.post.slug);
        setTimeout(() => { if (this.saveState === 'saved') this.saveState = 'idle'; }, 2000);
      } catch (e) {
        this.saveState = 'idle';
        alert('Error restoring version: ' + e.message);
      }
    },

    formatVersionTs(ts) {
      try {
        const normalized = ts.replace(/^(\d{4}-\d{2}-\d{2}T\d{2})-(\d{2})-(\d{2})-(\d{3})Z$/, '$1:$2:$3.$4Z');
        const d = new Date(normalized);
        if (isNaN(d)) return ts;
        return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
      } catch { return ts; }
    },
  };
}
