import { drafts as draftsApi, github as githubApi, render as renderApi, readFileAsDataURL, ai as aiApi, feedback as feedbackApi } from '../api.js';
import {
  wordCount, readTime, highlight, renderWithEmbeds,
  STATUS_COLORS, STATUS_COLORS_LIGHT, KANBAN_COL_COLORS, STATUSES,
} from './helpers.js';

/** Alpine.js root dashboard component */
export function dashboard() {
  return {
    // ── State ──
    mainTab: 'drafts',
    drafts: [],
    stats: { idea: 0, writing: 0, draft: 0, approved: 0, published: 0, total: 0 },
    filter: 'all',
    searchQuery: '',
    activeTags: [],
    viewMode: 'grid',
    statuses: STATUSES,

    // Drag & drop (kanban)
    draggedSlug: null,
    dragOverCol: null,

    // Calendar
    calendarYear:  new Date().getFullYear(),
    calendarMonth: new Date().getMonth(),

    // View modal (read-only)
    viewing: null,
    viewLang: 'en',
    renderedEN: '',
    renderedES: '',

    // Edit modal
    editing: null,
    editForm: {},
    editTab: 'content',
    editLang: 'en',
    previewEN: '',
    previewES: '',
    saveStatus: 'idle',
    _autosaveTimer: null,

    // Version history
    versions: [],
    versionsLoading: false,

    // Sync published posts
    syncLoading: false,
    syncResult: null,

    // Feedback panel
    feedbackItems: [],
    feedbackReviews: [],
    feedbackLoading: false,
    feedbackOpen: false,
    feedbackApplying: null,  // slug of item being applied
    feedbackApplyingAll: false,
    feedbackGenerating: false,

    // New draft modal
    newDraftOpen: false,
    newDraftForm: { title_en: '', title_es: '', description: '' },
    newDraftSaving: false,
    newDraftError: '',

    // Image uploads
    imgUploading: false,
    imageUploading: false,
    imageUploadError: '',

    // Mobile
    mobileEditorTab: 'write',
    isMobile: window.innerWidth < 640,

    // Inline AI toolbar state (used by inline-ai component)
    inlineAI: {
      visible: false, x: 0, y: 0,
      selectedText: '', selStart: 0, selEnd: 0,
      lang: 'en', loading: false, proposal: null, error: null,
    },

    // Publish to GitHub
    publishLoading: false,
    publishResult: null,

    // ── Feature 1: AI Image Generation ──
    imageGen: {
      open: false,
      prompt: '',
      loading: false,
      result: null,   // { url, prompt_used }
      error: null,
    },

    // ── Feature 3: Autosave (enhanced) ──
    _hasUnsavedChanges: false,
    lastSavedAt: null,
    saveAgoText: '',
    _saveAgoInterval: null,

    // ── Feature 4: Tag chips ──
    tagInput: '',

    // ── Feature 5: Preview mode ──
    previewMode: localStorage.getItem('editorPreviewMode') || 'split',

    async init() {
      await Promise.all([this.loadDrafts(), this.loadStats()]);

      // Keyboard shortcuts
      window.addEventListener('keydown', (e) => {
        if ((e.metaKey || e.ctrlKey) && e.key === 's') {
          if (this.editing) { e.preventDefault(); this.saveEdit(true); }
        }
        if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
          if (!this.editing) {
            e.preventDefault();
            this.$nextTick(() => this.$refs.searchInput?.focus());
          }
        }
        if (e.key === 'Escape') {
          this.inlineAI.visible = false;
          if (this.imageGen.open && !this.imageGen.loading) this.imageGen.open = false;
        }
      });

      this.$watch('newDraftOpen', (val) => {
        if (val) {
          this.newDraftForm = { title_en: '', title_es: '', description: '' };
          this.newDraftError = '';
          this.$nextTick(() => this.$refs.newDraftTitleInput?.focus());
        }
      });
    },

    // ── Data loading ──
    async loadDrafts() {
      this.drafts = await draftsApi.list();
    },
    async loadStats() {
      this.stats = await draftsApi.stats();
    },

    // ── Filtering ──
    filteredDrafts() {
      let list = this.filter === 'all' ? this.drafts : this.drafts.filter(d => d.status === this.filter);
      if (this.activeTags.length) {
        list = list.filter(d => {
          const dt = Array.isArray(d.tags) ? d.tags : [];
          return this.activeTags.every(t => dt.map(x => x.toLowerCase()).includes(t.toLowerCase()));
        });
      }
      if (this.searchQuery.trim()) {
        const q = this.searchQuery.trim().toLowerCase();
        list = list.filter(d =>
          (d.title_en || '').toLowerCase().includes(q) ||
          (d.title_es || '').toLowerCase().includes(q) ||
          (d.description || '').toLowerCase().includes(q) ||
          (d.slug || '').toLowerCase().includes(q) ||
          (d.content_en || '').toLowerCase().includes(q) ||
          (d.content_es || '').toLowerCase().includes(q) ||
          (Array.isArray(d.tags) ? d.tags : []).some(t => t.toLowerCase().includes(q))
        );
      }
      return list;
    },

    allTags() {
      const set = new Set();
      for (const d of this.drafts) {
        if (Array.isArray(d.tags)) d.tags.forEach(t => t && set.add(t));
      }
      return [...set].sort();
    },

    toggleTag(tag) {
      const idx = this.activeTags.findIndex(t => t.toLowerCase() === tag.toLowerCase());
      if (idx >= 0) this.activeTags.splice(idx, 1);
      else this.activeTags.push(tag);
    },

    highlight(text, query) { return highlight(text, query); },

    // ── Status helpers ──
    statusColor(status) { return STATUS_COLORS[status] || 'bg-gray-100 text-gray-800'; },
    statusColorLight(status) { return STATUS_COLORS_LIGHT[status] || 'bg-gray-200 text-gray-800'; },

    // ── Word count / read time ──
    wordCount(text) { return wordCount(text); },
    readTime(wc)    { return readTime(wc); },

    // ── Kanban ──
    kanbanColumns() {
      const q = this.searchQuery.trim().toLowerCase();
      return STATUSES.map(s => {
        let cards = this.drafts.filter(d => d.status === s);
        if (this.activeTags.length) {
          cards = cards.filter(d => {
            const dt = Array.isArray(d.tags) ? d.tags : [];
            return this.activeTags.every(t => dt.map(x => x.toLowerCase()).includes(t.toLowerCase()));
          });
        }
        if (q) cards = cards.filter(d =>
          (d.title_en || '').toLowerCase().includes(q) ||
          (d.title_es || '').toLowerCase().includes(q) ||
          (d.description || '').toLowerCase().includes(q) ||
          (d.slug || '').toLowerCase().includes(q) ||
          (Array.isArray(d.tags) ? d.tags : []).some(t => t.toLowerCase().includes(q))
        );
        return { status: s, cards };
      });
    },
    kanbanColColor(status) { return KANBAN_COL_COLORS[status] || 'border-t-gray-400 bg-gray-50'; },
    onDragStart(e, slug) { this.draggedSlug = slug; e.dataTransfer.effectAllowed = 'move'; },
    onDragOver(e, status) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; this.dragOverCol = status; },
    onDragLeave(e, status) { if (this.dragOverCol === status) this.dragOverCol = null; },
    async onDrop(e, status) {
      e.preventDefault();
      this.dragOverCol = null;
      if (!this.draggedSlug) return;
      const post = this.drafts.find(d => d.slug === this.draggedSlug);
      this.draggedSlug = null;
      if (!post || post.status === status) return;
      await this.changeStatus(post, status);
    },

    // ── Calendar ──
    calendarMonthLabel() {
      const months = ['January','February','March','April','May','June','July','August','September','October','November','December'];
      return `${months[this.calendarMonth]} ${this.calendarYear}`;
    },
    calendarPrevMonth() {
      if (this.calendarMonth === 0) { this.calendarMonth = 11; this.calendarYear--; }
      else this.calendarMonth--;
    },
    calendarNextMonth() {
      if (this.calendarMonth === 11) { this.calendarMonth = 0; this.calendarYear++; }
      else this.calendarMonth++;
    },
    calendarGoToday() {
      this.calendarYear = new Date().getFullYear();
      this.calendarMonth = new Date().getMonth();
    },
    calendarDays() {
      const year = this.calendarYear, month = this.calendarMonth;
      const firstDay = new Date(year, month, 1);
      const startDate = new Date(firstDay);
      startDate.setDate(1 - firstDay.getDay());
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const draftsList = this.filteredDrafts();
      const days = [];
      const d = new Date(startDate);
      for (let i = 0; i < 42; i++) {
        const dy = d.getFullYear(), dm = d.getMonth(), dd = d.getDate();
        const posts = draftsList.filter(p => {
          if (!p.created_at) return false;
          const pd = new Date(p.created_at);
          return pd.getFullYear() === dy && pd.getMonth() === dm && pd.getDate() === dd;
        });
        const dt = new Date(d); dt.setHours(0, 0, 0, 0);
        days.push({ key: `${dy}-${dm}-${dd}`, dateNum: dd, isCurrentMonth: dm === month, isToday: dt.getTime() === today.getTime(), posts });
        d.setDate(d.getDate() + 1);
      }
      return days;
    },
    calendarTotalPosts() { return this.calendarDays().reduce((n, d) => n + d.posts.length, 0); },

    // ── Status change ──
    async changeStatus(post, newStatus) {
      await draftsApi.setStatus(post.slug, newStatus);
      await this.loadDrafts();
      await this.loadStats();
    },

    // ── View modal ──
    async viewPost(post) {
      this.viewing = post;
      this.viewLang = 'en';
      this.renderedEN = renderWithEmbeds(post.content_en || '*No content yet*', window.marked);
      this.renderedES = renderWithEmbeds(post.content_es || '*Sin contenido aún*', window.marked);
    },

    // ── Edit modal ──
    editPost(post) {
      this.editing = post;
      this.editTab = 'content';
      this.editLang = 'en';
      this.saveStatus = 'idle';
      this._hasUnsavedChanges = false;
      this.versions = [];
      this.feedbackItems = [];
      this.feedbackReviews = [];
      this.feedbackOpen = false;
      this.tagInput = '';
      this.imageGen = { open: false, prompt: '', loading: false, result: null, error: null };
      this.loadFeedback(post.slug);
      this.editForm = {
        title_en:       post.title_en || '',
        title_es:       post.title_es || '',
        description:    post.description || '',
        key_points_str: (post.key_points || []).join(', '),
        tags:           Array.isArray(post.tags) ? [...post.tags] : [],
        tags_str:       (Array.isArray(post.tags) ? post.tags : []).join(', '),
        content_en:     post.content_en || '',
        content_es:     post.content_es || '',
        seo_title_en:   post.seo_title_en || '',
        seo_title_es:   post.seo_title_es || '',
        seo_desc_en:    post.seo_desc_en || '',
        seo_desc_es:    post.seo_desc_es || '',
        og_image:       post.og_image || '',
      };
      this.$nextTick(() => { this.updatePreview('en'); this.updatePreview('es'); });
    },

    updatePreview(lang) {
      if (!window.marked) return;
      const src = lang === 'en' ? (this.editForm.content_en || '') : (this.editForm.content_es || '');
      const html = renderWithEmbeds(src, window.marked);
      if (lang === 'en') this.previewEN = html;
      else this.previewES = html;
    },

    // ── Autosave (Feature 3) ──
    scheduleAutosave() {
      this._hasUnsavedChanges = true;
      this.saveStatus = 'pending';
      if (this._autosaveTimer) clearTimeout(this._autosaveTimer);
      // Autosave after 15s of inactivity, but not if published
      this._autosaveTimer = setTimeout(() => {
        if (this.editing?.status === 'published') return;
        this.saveEdit(true);
      }, 15000);
    },
    saveStatusText() {
      if (this.saveStatus === 'saving')  return 'Saving...';
      if (this.saveStatus === 'saved')   return this.saveAgoText || '💾 Saved';
      if (this.saveStatus === 'pending') return '⚠️ Unsaved changes';
      return '';
    },
    saveIndicatorClass() {
      if (this.saveStatus === 'saving')  return 'text-yellow-600 text-xs font-medium';
      if (this.saveStatus === 'saved')   return 'text-green-600 text-xs font-medium';
      if (this.saveStatus === 'pending') return 'text-orange-500 text-xs font-medium';
      return 'text-gray-400 text-xs';
    },
    _startSaveAgoTicker() {
      if (this._saveAgoInterval) clearInterval(this._saveAgoInterval);
      this._saveAgoInterval = setInterval(() => {
        if (!this.lastSavedAt) { clearInterval(this._saveAgoInterval); return; }
        const secs = Math.round((Date.now() - this.lastSavedAt) / 1000);
        if (secs < 60) {
          this.saveAgoText = `💾 Saved ${secs}s ago`;
        } else {
          this.saveAgoText = '💾 Saved';
          clearInterval(this._saveAgoInterval);
          this._saveAgoInterval = null;
        }
      }, 1000);
    },

    // ── SEO helpers ──
    seoTitleColor(text) {
      const len = (text || '').length;
      if (!len) return 'text-gray-400';
      if (len >= 50 && len <= 60) return 'text-green-600 font-medium';
      if ((len > 60 && len <= 72) || (len > 0 && len < 50)) return 'text-yellow-600 font-medium';
      return 'text-red-600 font-medium';
    },
    seoDescColor(text) {
      const len = (text || '').length;
      if (!len) return 'text-gray-400';
      if (len >= 120 && len <= 160) return 'text-green-600 font-medium';
      if ((len > 160 && len <= 180) || (len > 0 && len < 120)) return 'text-yellow-600 font-medium';
      return 'text-red-600 font-medium';
    },
    seoBarClass(len, max) {
      const pct = len / max * 100;
      if (pct > 100) return 'bg-red-500';
      if (pct > 80)  return 'bg-yellow-400';
      return 'bg-green-500';
    },

    // ── Save ──
    async saveEdit(silent = false) {
      if (!this.editing) return;
      this.saveStatus = 'saving';
      if (this._autosaveTimer) { clearTimeout(this._autosaveTimer); this._autosaveTimer = null; }

      const data = {
        title_en:     this.editForm.title_en,
        title_es:     this.editForm.title_es,
        description:  this.editForm.description,
        key_points:   this.editForm.key_points_str.split(',').map(s => s.trim()).filter(Boolean),
        tags:         Array.isArray(this.editForm.tags) ? this.editForm.tags : this.editForm.tags_str.split(',').map(s => s.trim()).filter(Boolean),
        content_en:   this.editForm.content_en,
        content_es:   this.editForm.content_es,
        seo_title_en: this.editForm.seo_title_en,
        seo_title_es: this.editForm.seo_title_es,
        seo_desc_en:  this.editForm.seo_desc_en,
        seo_desc_es:  this.editForm.seo_desc_es,
        og_image:     this.editForm.og_image,
      };

      await draftsApi.update(this.editing.slug, data);
      this._hasUnsavedChanges = false;
      this.lastSavedAt = Date.now();
      this.saveAgoText = '💾 Saved 0s ago';
      this.saveStatus = 'saved';
      this._startSaveAgoTicker();
      setTimeout(() => { if (this.saveStatus === 'saved') this.saveStatus = 'idle'; }, 60000);

      if (!silent) {
        this.editing = null;
        if (this._saveAgoInterval) { clearInterval(this._saveAgoInterval); this._saveAgoInterval = null; }
        await this.loadDrafts();
        await this.loadStats();
      } else {
        await this.loadDrafts();
      }
    },

    // ── Image upload ──
    async uploadImage(file, slug) {
      if (!file) return null;
      this.imageUploading = true;
      this.imageUploadError = '';
      try {
        const data = await readFileAsDataURL(file);
        const json = await githubApi.uploadImage({ filename: file.name, data, slug: slug || null });
        if (!json.ok) throw new Error(json.error || 'Upload failed');
        return json;
      } catch (e) {
        this.imageUploadError = e.message;
        return null;
      } finally {
        this.imageUploading = false;
      }
    },

    async handleDraftImageUpload(event) {
      const file = event.target.files?.[0];
      if (!file) return;
      const result = await this.uploadImage(file, this.editing?.slug);
      if (result) {
        this.editForm.og_image = result.path;
        this.scheduleAutosave();
      }
      event.target.value = '';
    },

    // Paste / drop image into editor textarea
    async handleEditorPaste(e, lang) {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (!item.type.startsWith('image/')) continue;
        e.preventDefault();
        const file = item.getAsFile();
        if (file) await this._insertUploadedImage(file, lang, e.target);
        return;
      }
    },

    async handleEditorDrop(e, lang) {
      const files = e.dataTransfer?.files;
      if (!files?.length) return;
      for (const file of files) {
        if (!file.type.startsWith('image/')) continue;
        e.preventDefault();
        await this._insertUploadedImage(file, lang, e.target);
        return;
      }
    },

    async _insertUploadedImage(file, lang, textarea) {
      const slug = this.editing?.slug || 'draft';
      const key = lang === 'en' ? 'content_en' : 'content_es';
      const pos = textarea?.selectionStart ?? (this.editForm[key] || '').length;

      const placeholder = `![Uploading ${file.name}...]()`;
      const before = (this.editForm[key] || '').slice(0, pos);
      const after  = (this.editForm[key] || '').slice(pos);
      this.editForm[key] = `${before}${placeholder}${after}`;
      this.updatePreview(lang);
      this.imgUploading = true;

      try {
        const data = await readFileAsDataURL(file);
        const ext = file.name.match(/\.[^.]+$/)?.[0] || '.png';
        const ts = Date.now();
        const filename = `${slug}-${ts}${ext}`;
        const json = await githubApi.uploadImage({ filename, data, slug });
        if (!json.ok) throw new Error(json.error || 'Upload failed');

        const mdImage = `![${file.name}](${json.path})`;
        this.editForm[key] = this.editForm[key].replace(placeholder, mdImage);
        if (!this.editForm.og_image) this.editForm.og_image = json.path;
      } catch (err) {
        this.editForm[key] = this.editForm[key].replace(placeholder, `<!-- upload failed: ${err.message} -->`);
      } finally {
        this.imgUploading = false;
        this.updatePreview(lang);
        this.scheduleAutosave();
      }
    },

    // ── Inline AI toolbar (delegated to inlineAI state) ──
    onEditorMouseUp(e, lang) {
      const ta = e.target;
      const sel = ta.value.substring(ta.selectionStart, ta.selectionEnd);
      if (sel.length >= 15) {
        this.inlineAI.selectedText = sel;
        this.inlineAI.selStart = ta.selectionStart;
        this.inlineAI.selEnd = ta.selectionEnd;
        this.inlineAI.lang = lang;
        this.inlineAI.proposal = null;
        this.inlineAI.error = null;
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
          slug: this.editing?.slug,
          lang: this.inlineAI.lang,
        });
        if (data.error) throw new Error(data.error);
        this.inlineAI.proposal = data.text || '';
      } catch (err) {
        this.inlineAI.error = 'AI failed: ' + (err.message || 'unknown error');
      } finally {
        this.inlineAI.loading = false;
      }
    },

    acceptInlineProposal() {
      if (!this.inlineAI.proposal) return;
      const key = this.inlineAI.lang === 'en' ? 'content_en' : 'content_es';
      const content = this.editForm[key] || '';
      const { selStart, selEnd } = this.inlineAI;
      this.editForm[key] = content.substring(0, selStart) + this.inlineAI.proposal + content.substring(selEnd);
      this.inlineAI.visible = false;
      this.inlineAI.proposal = null;
      this.scheduleAutosave();
      this.updatePreview(this.inlineAI.lang);
    },

    dismissInlineAI() {
      this.inlineAI.visible = false;
      this.inlineAI.proposal = null;
      this.inlineAI.error = null;
    },

    // ── Approve / Reject ──
    async approve(post) {
      await draftsApi.approve(post.slug);
      await this.loadDrafts();
      await this.loadStats();
    },
    async reject(post) {
      await draftsApi.reject(post.slug);
      await this.loadDrafts();
      await this.loadStats();
    },

    // ── Publish to GitHub ──
    async publishToGitHub(post) {
      if (!confirm(`Publish "${post.title_en}" to GitHub (aenrione-web)?\n\nThis will commit EN + ES markdown files directly to master.`)) return;
      this.publishLoading = true;
      this.publishResult = null;
      try {
        const result = await githubApi.publish(post.slug);
        this.publishResult = { ok: true, message: `Published! Files committed to master.`, results: result.results };
        await this.loadDrafts();
        await this.loadStats();
      } catch (err) {
        this.publishResult = { ok: false, message: 'Publish failed: ' + err.message };
      } finally {
        this.publishLoading = false;
      }
    },

    // ── Sync Published ──
    async syncPublishedPosts() {
      if (this.syncLoading) return;
      this.syncLoading = true;
      this.syncResult = null;
      try {
        const result = await githubApi.syncPublished();
        this.syncResult = result;
        if (result.imported > 0) {
          // Reload drafts list so new published posts appear
          await this.loadDrafts();
        }
      } catch (err) {
        this.syncResult = { error: err.message };
      } finally {
        this.syncLoading = false;
      }
    },

    // ── Feedback ──
    async loadFeedback(slug) {
      if (!slug) return;
      this.feedbackLoading = true;
      try {
        const data = await feedbackApi.get(slug);
        this.feedbackItems   = data.feedback || [];
        this.feedbackReviews = data.reviews  || [];
      } catch {
        this.feedbackItems = [];
        this.feedbackReviews = [];
      } finally {
        this.feedbackLoading = false;
      }
    },

    async generateFeedback() {
      if (!this.editing || this.feedbackGenerating) return;

      // If feedback already exists, confirm before adding more
      if (this.feedbackItems.length > 0) {
        const proceed = confirm('Already has feedback. Add more?');
        if (!proceed) return;
      }

      this.feedbackGenerating = true;
      try {
        const result = await feedbackApi.generate(this.editing.slug);
        // Reload feedback panel to show new items
        await this.loadFeedback(this.editing.slug);
      } catch (err) {
        alert('Generate feedback failed: ' + err.message);
      } finally {
        this.feedbackGenerating = false;
      }
    },

    feedbackSeverityClass(severity) {
      if (severity === 'high')   return 'bg-red-100 text-red-700 border-red-200';
      if (severity === 'medium') return 'bg-yellow-100 text-yellow-700 border-yellow-200';
      return 'bg-green-100 text-green-700 border-green-200';
    },

    feedbackCategoryClass(category) {
      const map = {
        tone:        'bg-purple-100 text-purple-700',
        redundancy:  'bg-orange-100 text-orange-700',
        structure:   'bg-blue-100   text-blue-700',
        engagement:  'bg-pink-100   text-pink-700',
        humanness:   'bg-teal-100   text-teal-700',
        other:       'bg-gray-100   text-gray-700',
      };
      return map[category] || 'bg-gray-100 text-gray-700';
    },

    lastReviewScore() {
      if (!this.feedbackReviews.length) return null;
      return this.feedbackReviews[0].overall_score;
    },

    async applyFeedbackWithAI(item) {
      if (!this.editing) return;
      this.feedbackApplying = item.id;
      try {
        const lang = this.editLang;
        const contentKey = lang === 'es' ? 'content_es' : 'content_en';
        const instruction = `Apply this feedback to the post content:
Category: ${item.category} | Severity: ${item.severity}
Note: ${item.note}${item.suggestion ? '\nSuggestion: ' + item.suggestion : ''}

Current content:
\`\`\`markdown
${this.editForm[contentKey] || '(empty)'}
\`\`\`

Return the improved content wrapped in <updated_content>...</updated_content>.`;

        const data = await aiApi.chat({
          message: instruction,
          slug: this.editing.slug,
          lang,
        });
        if (data.updatedContent) {
          this.editForm[contentKey] = data.updatedContent;
          this.updatePreview(lang);
          this.scheduleAutosave();
        }
      } catch (err) {
        alert('AI apply failed: ' + err.message);
      } finally {
        this.feedbackApplying = null;
      }
    },

    async applyAllFeedbackWithAI() {
      if (!this.editing || !this.feedbackItems.length) return;
      this.feedbackApplyingAll = true;
      try {
        const lang = this.editLang;
        const contentKey = lang === 'es' ? 'content_es' : 'content_en';
        const allFeedback = this.feedbackItems.map((f, i) =>
          `${i + 1}. [${f.category}/${f.severity}] ${f.note}${f.suggestion ? ' → ' + f.suggestion : ''}`
        ).join('\n');

        const instruction = `Apply ALL of the following feedback items to the post content:

${allFeedback}

Current content:
\`\`\`markdown
${this.editForm[contentKey] || '(empty)'}
\`\`\`

Return the improved content wrapped in <updated_content>...</updated_content>.`;

        const data = await aiApi.chat({
          message: instruction,
          slug: this.editing.slug,
          lang,
        });
        if (data.updatedContent) {
          this.editForm[contentKey] = data.updatedContent;
          this.updatePreview(lang);
          this.scheduleAutosave();
        }
      } catch (err) {
        alert('AI apply all failed: ' + err.message);
      } finally {
        this.feedbackApplyingAll = false;
      }
    },

    // ── Delete ──
    async deleteDraft(post) {
      if (!confirm(`Delete "${post.title_en}"?\n\nThis will permanently remove the draft and all its version history.`)) return;
      try {
        await draftsApi.delete(post.slug);
        if (this.viewing?.slug === post.slug) this.viewing = null;
        if (this.editing?.slug === post.slug) this.editing = null;
        await this.loadDrafts();
        await this.loadStats();
      } catch (e) {
        alert('Error deleting draft: ' + e.message);
      }
    },

    // ── New Draft ──
    async createDraft() {
      if (!this.newDraftForm.title_en.trim()) return;
      this.newDraftSaving = true;
      this.newDraftError = '';
      try {
        const data = await draftsApi.create(this.newDraftForm);
        this.newDraftOpen = false;
        await this.loadDrafts();
        await this.loadStats();
        this.$nextTick(() => {
          const draft = this.drafts.find(d => d.slug === data.slug);
          if (draft) this.editPost(draft);
        });
      } catch (e) {
        this.newDraftError = e.message;
      } finally {
        this.newDraftSaving = false;
      }
    },

    // ── Version history ──
    async loadVersions(slug) {
      this.versionsLoading = true;
      try {
        this.versions = await draftsApi.versions(slug);
      } catch {
        this.versions = [];
      }
      this.versionsLoading = false;
    },

    async restoreVersion(timestamp) {
      if (!confirm('Restore this version? Current content will be snapshotted first.')) return;
      this.saveStatus = 'saving';
      try {
        const post = await draftsApi.restore(this.editing.slug, timestamp);
        this.editForm.content_en = post.content_en || '';
        this.editForm.content_es = post.content_es || '';
        this.editForm.title_en = post.title_en;
        this.editForm.title_es = post.title_es;
        this.updatePreview('en');
        this.updatePreview('es');
        this.saveStatus = 'saved';
        await this.loadVersions(this.editing.slug);
        setTimeout(() => { if (this.saveStatus === 'saved') this.saveStatus = 'idle'; }, 2000);
      } catch (e) {
        this.saveStatus = 'idle';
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

    // ═══════════════════════════════════════════════════════════════
    // Feature 1: AI Image Generation
    // ═══════════════════════════════════════════════════════════════
    openImageGen() {
      const title = this.editForm.title_en || this.editForm.title_es || 'Blog post';
      const desc = this.editForm.description || '';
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
          slug: this.editing.slug,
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
      this.editForm.og_image = this.imageGen.result.url;
      this.imageGen.open = false;
      this.scheduleAutosave();
    },

    downloadGeneratedImage() {
      if (!this.imageGen.result?.url) return;
      const a = document.createElement('a');
      a.href = this.imageGen.result.url;
      a.download = `${this.editing?.slug || 'cover'}-ai.jpg`;
      a.target = '_blank';
      a.click();
    },

    // ═══════════════════════════════════════════════════════════════
    // Feature 2: Editor Toolbar (Markdown)
    // ═══════════════════════════════════════════════════════════════
    _getEditorRef(lang) {
      return lang === 'en' ? this.$refs.editorEN : this.$refs.editorES;
    },

    mdInsert(action, lang) {
      const ta = this._getEditorRef(lang);
      if (!ta) return;
      const key = lang === 'en' ? 'content_en' : 'content_es';
      const val = this.editForm[key] || '';
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const selected = val.slice(start, end);
      let before = val.slice(0, start);
      let after = val.slice(end);
      let insert = '';
      let cursorOffset = 0;

      switch (action) {
        case 'h1': {
          const lineStart = before.lastIndexOf('\n') + 1;
          const linePrefix = val.slice(lineStart, start);
          const cleanPrefix = linePrefix.replace(/^#+\s*/, '');
          before = val.slice(0, lineStart) + '# ' + cleanPrefix;
          insert = selected;
          after = val.slice(end);
          cursorOffset = before.length + insert.length;
          break;
        }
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
        case 'bold': {
          if (selected) {
            insert = `**${selected}**`;
          } else {
            insert = '**bold**';
          }
          cursorOffset = before.length + insert.length - (selected ? 0 : 2);
          break;
        }
        case 'italic': {
          if (selected) {
            insert = `_${selected}_`;
          } else {
            insert = '_italic_';
          }
          cursorOffset = before.length + insert.length - (selected ? 0 : 1);
          break;
        }
        case 'link': {
          if (selected) {
            insert = `[${selected}](url)`;
            cursorOffset = before.length + insert.length - 1;
          } else {
            insert = '[text](url)';
            cursorOffset = before.length + 1;
          }
          break;
        }
        case 'image': {
          insert = `![alt](/images/)`;
          cursorOffset = before.length + 2;
          break;
        }
        case 'code': {
          if (selected && selected.includes('\n')) {
            insert = `\`\`\`\n${selected}\n\`\`\``;
          } else if (selected) {
            insert = `\`${selected}\``;
          } else {
            insert = '`code`';
            cursorOffset = before.length + 1;
          }
          if (cursorOffset === 0) cursorOffset = before.length + insert.length;
          break;
        }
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

      this.editForm[key] = before + insert + after;
      this.updatePreview(lang);
      this.scheduleAutosave();
      this.$nextTick(() => {
        ta.focus();
        ta.setSelectionRange(cursorOffset, cursorOffset);
      });
    },

    onEditorKeydown(e, lang) {
      if (!(e.metaKey || e.ctrlKey)) return;
      if (e.key === 'b') { e.preventDefault(); this.mdInsert('bold', lang); }
      if (e.key === 'i') { e.preventDefault(); this.mdInsert('italic', lang); }
      if (e.key === 'k') { e.preventDefault(); this.mdInsert('link', lang); }
    },

    // ═══════════════════════════════════════════════════════════════
    // Feature 4: Tag Chips
    // ═══════════════════════════════════════════════════════════════
    addTag(tag) {
      const t = (tag || this.tagInput).trim().toLowerCase();
      if (!t) return;
      if (!Array.isArray(this.editForm.tags)) this.editForm.tags = [];
      if (this.editForm.tags.includes(t)) { this.tagInput = ''; return; }
      if (this.editForm.tags.length >= 10) { this.tagInput = ''; return; }
      this.editForm.tags.push(t);
      this.tagInput = '';
      this.scheduleAutosave();
    },

    removeTag(tag) {
      if (!Array.isArray(this.editForm.tags)) return;
      this.editForm.tags = this.editForm.tags.filter(t => t !== tag);
      this.scheduleAutosave();
    },

    onTagKeydown(e) {
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        this.addTag();
      } else if (e.key === 'Backspace' && !this.tagInput && this.editForm.tags?.length) {
        this.editForm.tags.pop();
        this.scheduleAutosave();
      }
    },

    // ═══════════════════════════════════════════════════════════════
    // Feature 5: Preview Mode Toggle
    // ═══════════════════════════════════════════════════════════════
    setPreviewMode(mode) {
      this.previewMode = mode;
      localStorage.setItem('editorPreviewMode', mode);
    },

    editorClass(lang) {
      // Returns CSS class for the split-editor wrapper based on mode
      if (this.previewMode === 'write') return 'editor-mode-write';
      if (this.previewMode === 'preview') return 'editor-mode-preview';
      return ''; // split = default
    },
  };
}
