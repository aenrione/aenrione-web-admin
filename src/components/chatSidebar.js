import { ai } from '../api.js';
import { drafts as draftsApi, render as renderApi } from '../api.js';

/** Alpine.js component: floating AI chat sidebar */
export function chatSidebar() {
  return {
    chatOpen: false,
    chatInput: '',
    chatMessages: [],
    chatLoading: false,
    chatLang: 'en',
    chatPostTitle: '',
    _currentSlug: null,
    _currentLang: 'en',
    suggestedPrompts: [
      'Write a full post based on the key points',
      'Improve the introduction',
      'Make this more technical',
      'Translate/improve the Spanish version',
    ],

    initChat() {
      this._pollContext();
    },

    _pollContext() {
      setInterval(() => {
        const dashboardEl = document.querySelector('[x-data]');
        if (dashboardEl && dashboardEl._x_dataStack) {
          const d = dashboardEl._x_dataStack[0];
          const post = d.viewing || d.editing;
          this.chatPostTitle = post ? (post.title_en || post.slug) : '';
          this._currentSlug = post ? post.slug : null;
          this._currentLang = d.editLang || d.viewLang || 'en';
        }
      }, 500);
    },

    sendSuggested(prompt) {
      this.chatInput = prompt;
      this.sendChat();
    },

    clearChat() {
      this.chatMessages = [];
    },

    async sendChat() {
      const msg = this.chatInput.trim();
      if (!msg || this.chatLoading) return;

      this.chatInput = '';
      this.chatMessages.push({ role: 'user', content: msg });
      this.chatLoading = true;
      this._scrollToBottom();

      const history = this.chatMessages
        .filter(m => m.role === 'user' || m.role === 'assistant')
        .slice(-11, -1)
        .map(m => ({ role: m.role, content: m.content }));

      try {
        const placeholder = { role: 'assistant', content: '...', html: '<em>Thinking...</em>' };
        this.chatMessages.push(placeholder);
        const agentIdx = this.chatMessages.length - 1;
        this._scrollToBottom();

        const data = await ai.chat({
          message: msg,
          slug: this._currentSlug || null,
          lang: this.chatLang,
          history,
        });

        const agentContent = data.text || data.error || 'No response';
        this.chatMessages.splice(agentIdx, 1, {
          role: 'assistant',
          content: agentContent,
          html: window.marked ? window.marked.parse(agentContent) : agentContent,
        });

        if (data.updatedContent) {
          this._refreshPostView();
        }
      } catch (err) {
        this.chatMessages.push({ role: 'assistant', content: 'Error: ' + err.message, html: 'Error: ' + err.message });
      }

      this.chatLoading = false;
      this._scrollToBottom();
    },

    _scrollToBottom() {
      this.$nextTick(() => {
        const el = this.$refs.chatMessages;
        if (el) el.scrollTop = el.scrollHeight;
      });
    },

    _refreshPostView() {
      const dashboardEl = document.querySelector('[x-data]');
      if (!dashboardEl || !dashboardEl._x_dataStack) return;
      const d = dashboardEl._x_dataStack[0];

      if (d.editing && d.editing.slug === this._currentSlug) {
        draftsApi.get(this._currentSlug).then(post => {
          d.editForm.content_en = post.content_en || '';
          d.editForm.content_es = post.content_es || '';
          d.updatePreview('en');
          d.updatePreview('es');
        });
      } else if (d.viewing && d.viewing.slug === this._currentSlug) {
        draftsApi.get(this._currentSlug).then(post => {
          d.viewing = post;
          const idx = d.drafts.findIndex(p => p.slug === post.slug);
          if (idx >= 0) d.drafts[idx] = post;
          Promise.all([
            renderApi.markdown(post.content_en || '*No content yet*'),
            renderApi.markdown(post.content_es || '*Sin contenido aún*'),
          ]).then(([en, es]) => {
            d.renderedEN = en.html;
            d.renderedES = es.html;
          });
        });
      }
    },
  };
}
