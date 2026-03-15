import { github, render as renderApi, readFileAsDataURL } from '../api.js';
import { renderWithEmbeds } from './helpers.js';

/** Alpine.js component: repo browser (published Astro posts via GitHub API) */
export function repoView() {
  return {
    repoPosts: [],
    repoLoading: false,
    repoViewing: null,
    repoEditingFile: null,
    repoEditContent: '',
    repoEditSha: null,
    repoRenderedEN: '',
    repoRenderedES: '',
    publishLoading: false,
    publishResult: null,
    publishResultHtml: '',

    repoGrouped() {
      const groups = {};
      for (const p of this.repoPosts) {
        if (!groups[p.slug]) {
          groups[p.slug] = { slug: p.slug, title: p.title, published: p.published, draft: p.draft, image: p.image || '', tags: p.tags || [] };
        }
        groups[p.slug][p.lang] = p;
        if (p.lang === 'en') {
          groups[p.slug].title = p.title;
          groups[p.slug].tags = p.tags || [];
        }
        if (p.image) groups[p.slug].image = p.image;
      }
      return Object.values(groups).sort((a, b) => (b.published || '').localeCompare(a.published || ''));
    },

    async loadRepoPosts() {
      this.repoLoading = true;
      try {
        this.repoPosts = await github.listPosts();
      } catch (e) {
        console.error('Failed to load repo posts:', e);
        this.repoPosts = [];
      }
      this.repoLoading = false;
    },

    async viewRepoPost(group) {
      this.repoViewing = group;
      this.repoEditingFile = null;
      this.repoRenderedEN = '';
      this.repoRenderedES = '';

      const loads = [];
      if (group.en) {
        loads.push(
          github.getPost(group.en.file).then(data => {
            const body = data.content.replace(/^---\n[\s\S]*?\n---\n*/, '');
            this.repoRenderedEN = renderWithEmbeds(body, window.marked);
            group.en._rawContent = data.content;
            group.en._sha = data.sha;
          })
        );
      }
      if (group.es) {
        loads.push(
          github.getPost(group.es.file).then(data => {
            const body = data.content.replace(/^---\n[\s\S]*?\n---\n*/, '');
            this.repoRenderedES = renderWithEmbeds(body, window.marked);
            group.es._rawContent = data.content;
            group.es._sha = data.sha;
          })
        );
      }
      await Promise.all(loads);
    },

    editRepoPost(lang) {
      const post = this.repoViewing?.[lang];
      if (!post) return;
      this.repoEditingFile = post.file;
      this.repoEditContent = post._rawContent || '';
      this.repoEditSha = post._sha || null;
    },

    async saveRepoPost(lang) {
      const post = this.repoViewing?.[lang];
      if (!post) return;
      const result = await github.savePost({
        path: post.file,
        content: this.repoEditContent,
        sha: this.repoEditSha,
      });
      post._rawContent = this.repoEditContent;
      post._sha = result.sha;
      const body = this.repoEditContent.replace(/^---\n[\s\S]*?\n---\n*/, '');
      const { html } = await renderApi.markdown(body);
      if (lang === 'en') this.repoRenderedEN = html;
      else this.repoRenderedES = html;
      this.repoEditingFile = null;
    },

    repoImageUploading: false,

    async handleRepoImageUpload(event, group, lang) {
      const file = event.target.files?.[0];
      if (!file) return;
      this.repoImageUploading = true;
      try {
        const data = await readFileAsDataURL(file);
        const json = await github.uploadImage({ filename: file.name, data, slug: group.slug });
        if (!json.ok) throw new Error(json.error || 'Upload failed');

        // Update frontmatter image in both language files via GitHub API
        for (const l of ['en', 'es']) {
          const post = group[l];
          if (!post) continue;
          await github.updateImage({ path: post.file, imagePath: json.path });
        }

        group.image = json.path;
        if (group.en) group.en.image = json.path;
        if (group.es) group.es.image = json.path;
        alert(`Image uploaded: ${json.filename}`);
      } catch (e) {
        alert('Upload error: ' + e.message);
      } finally {
        this.repoImageUploading = false;
        event.target.value = '';
      }
    },
  };
}
