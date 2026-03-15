import { ai } from '../api.js';
import { drafts as draftsApi } from '../api.js';

/** Alpine.js component: inline AI text selection toolbar */
export function inlineAI(getEditingSlug, getEditLang, getEditForm, scheduleAutosave, updatePreview) {
  return {
    visible: false,
    x: 0,
    y: 0,
    selectedText: '',
    selStart: 0,
    selEnd: 0,
    lang: 'en',
    loading: false,
    proposal: null,
    error: null,

    onEditorMouseUp(e, lang) {
      const ta = e.target;
      const sel = ta.value.substring(ta.selectionStart, ta.selectionEnd);
      if (sel.length >= 15) {
        this.selectedText = sel;
        this.selStart = ta.selectionStart;
        this.selEnd = ta.selectionEnd;
        this.lang = lang;
        this.proposal = null;
        this.error = null;
        this.visible = true;
        this.x = Math.max(10, Math.min(e.clientX - 20, window.innerWidth - 340));
        this.y = Math.max(10, e.clientY - 100);
      } else if (!e.target.closest || !e.target.closest('[data-inline-ai]')) {
        this.visible = false;
      }
    },

    async runAction(action) {
      if (!this.selectedText || this.loading) return;
      this.loading = true;
      this.proposal = null;
      this.error = null;
      try {
        const data = await ai.inline({
          text: this.selectedText,
          action,
          slug: getEditingSlug(),
          lang: this.lang,
        });
        if (data.error) throw new Error(data.error);
        this.proposal = data.text || '';
      } catch (err) {
        this.error = 'AI failed: ' + (err.message || 'unknown error');
      } finally {
        this.loading = false;
      }
    },

    accept(editForm) {
      if (!this.proposal) return;
      const key = this.lang === 'en' ? 'content_en' : 'content_es';
      const content = editForm[key] || '';
      editForm[key] = content.substring(0, this.selStart) + this.proposal + content.substring(this.selEnd);
      this.visible = false;
      this.proposal = null;
      scheduleAutosave();
      updatePreview(this.lang);
    },

    dismiss() {
      this.visible = false;
      this.proposal = null;
      this.error = null;
    },
  };
}
