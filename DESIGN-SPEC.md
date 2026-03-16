# DESIGN-SPEC.md — Blog Admin Editor Refactor
**Author:** Nami (Senior UI/UX Designer)  
**Version:** 1.0  
**Date:** 2026-03-15  
**Status:** Ready for implementation  
**Target:** Mr. Robot — implement this directly. No ambiguity intended.

---

## Table of Contents
1. [Problem Summary](#1-problem-summary)
2. [Layout Principal (Full-Page)](#2-layout-principal-full-page)
3. [Área Principal — Estructura Detallada](#3-área-principal--estructura-detallada)
4. [Sidebar Derecho](#4-sidebar-derecho)
5. [AI Feedback Redesign](#5-ai-feedback-redesign)
6. [Iconografía — Lucide Icons](#6-iconografía--lucide-icons)
7. [Paleta y Tipografía](#7-paleta-y-tipografía)
8. [Three-Mode Mental Model: Write → Optimize → Publish](#8-three-mode-mental-model-write--optimize--publish)
9. [Mobile / Responsive (Tablet+Desktop)](#9-mobile--responsive-tabletdesktop)
10. [Small High-Impact Details](#10-small-high-impact-details)
11. [Componentes a Crear / Modificar](#11-componentes-a-crear--modificar)
12. [Orden de Implementación](#12-orden-de-implementación)

---

## 1. Problem Summary

El modal actual tiene **demasiado contexto apilado en poco espacio visual**. El usuario escribe, pero también está mirando SEO, historial y feedback al mismo tiempo. Eso genera ansiedad cognitiva.

**Decisión de diseño core:** El editor pasa de ser un modal a ser una **ruta propia full-page**: `/post/:slug`. El dashboard (drafts list) sigue intacto. El botón "Edit" navega a `/post/:slug` en lugar de abrir un modal.

**Filosofía:** Ghost.org + Linear. Clean, sin decoración innecesaria, foco en el contenido.

---

## 2. Layout Principal (Full-Page)

### Ruta: `/post/:slug`

```
┌─────────────────────────────────────────────────────────────────────┐
│  TOP BAR                                                            │
│  ← Back  /  drafts / post-slug        [draft ▾]  [Save]  [Publish] │
└─────────────────────────────────────────────────────────────────────┘
┌────────────────────────────────────────┐  ┌──────────────────────┐
│                                        │  │                      │
│   MAIN AREA                            │  │   SIDEBAR            │
│   (flex-1, min-width: 0)               │  │   (280px fixed)      │
│                                        │  │                      │
│   ┌──────────────────────────────────┐ │  │  Language Switcher   │
│   │ Title (campo único)              │ │  │  ──────────────────  │
│   └──────────────────────────────────┘ │  │  Tags                │
│   ┌──────────────────────────────────┐ │  │  ──────────────────  │
│   │ Key Points (bullets)             │ │  │  Featured Image      │
│   └──────────────────────────────────┘ │  │  ──────────────────  │
│   ┌──────────────────────────────────┐ │  │  SEO [collapsible]   │
│   │ Description                      │ │  │  ──────────────────  │
│   └──────────────────────────────────┘ │  │  AI Feedback [coll]  │
│                                        │  │  ──────────────────  │
│   [Write] [Split] [Preview]            │  │  History [coll]      │
│   ┌──────────────────────────────────┐ │  │                      │
│   │ Markdown Editor / Preview        │ │  │                      │
│   │ (altura dinámica, min 400px)     │ │  │                      │
│   └──────────────────────────────────┘ │  │                      │
│                                        │  │                      │
│   Footer: word count · reading time    │  │                      │
└────────────────────────────────────────┘  └──────────────────────┘
```

### CSS Layout

```html
<!-- Shell de la página editor -->
<div class="editor-page min-h-screen bg-[#FAFAF9] flex flex-col">
  <!-- Top Bar -->
  <header class="editor-topbar"></header>
  
  <!-- Body: main + sidebar -->
  <div class="editor-body flex flex-1 gap-0 max-w-[1280px] mx-auto w-full px-4 pt-4 pb-16">
    <main class="editor-main flex-1 min-w-0 pr-6 flex flex-col gap-5">
      <!-- content here -->
    </main>
    <aside class="editor-sidebar w-[300px] flex-shrink-0 flex flex-col gap-3">
      <!-- sidebar sections -->
    </aside>
  </div>
</div>
```

**Por qué 300px para el sidebar:** 280px es demasiado apretado para chips de tags + SEO char bars. 300px da margen cómodo sin dominar el layout.

---

## 3. Área Principal — Estructura Detallada

### 3.1 Top Bar

```
┌───────────────────────────────────────────────────────────────────┐
│ ← Drafts  /  [slug]                    ● Autosaved   [draft ▾]  │
│                                         [Save]  [Publish →]      │
└───────────────────────────────────────────────────────────────────┘
```

```html
<header class="editor-topbar sticky top-0 z-30 bg-white border-b border-[#E8E8E5] px-4 h-14 flex items-center justify-between">
  <!-- Left: Breadcrumb -->
  <div class="flex items-center gap-2 text-sm">
    <a href="/" class="text-[#9B9B97] hover:text-[#1A1A18] flex items-center gap-1 transition-colors">
      <!-- lucide: arrow-left, 16px -->
      <i data-lucide="arrow-left" class="w-4 h-4"></i>
      Drafts
    </a>
    <span class="text-[#CECEC9]">/</span>
    <span class="text-[#1A1A18] font-mono text-xs bg-[#F4F4F1] px-2 py-0.5 rounded" x-text="post.slug"></span>
    <!-- Mode stepper (ver sección 8) -->
    <div class="hidden md:flex items-center gap-1 ml-4 mode-stepper">
      <!-- ver sección 8 -->
    </div>
  </div>
  
  <!-- Right: Status + Actions -->
  <div class="flex items-center gap-3">
    <!-- Autosave indicator (ver sección 10) -->
    <span class="autosave-indicator text-xs text-[#9B9B97] flex items-center gap-1">
      <i data-lucide="check" class="w-3 h-3 text-[#4CAF50]" x-show="saveState==='saved'"></i>
      <i data-lucide="loader-2" class="w-3 h-3 animate-spin" x-show="saveState==='saving'"></i>
      <span x-text="saveStateText"></span>
    </span>
    
    <!-- Status badge (dropdown) -->
    <select x-model="post.status" class="status-select text-xs border border-[#E8E8E5] rounded-md px-2 py-1.5 bg-white cursor-pointer">
      <option value="draft">Draft</option>
      <option value="review">In Review</option>
      <option value="approved">Approved</option>
      <option value="published">Published</option>
    </select>
    
    <!-- Save -->
    <button @click="savePost()" class="btn-secondary text-sm px-3 py-1.5">
      <i data-lucide="save" class="w-4 h-4"></i>
      Save
    </button>
    
    <!-- Publish -->
    <button @click="publishPost()" :disabled="!canPublish"
      class="btn-primary text-sm px-4 py-1.5 disabled:opacity-40">
      Publish
      <i data-lucide="arrow-right" class="w-4 h-4"></i>
    </button>
  </div>
</header>
```

**Decisiones:**
- `canPublish` = `post.status === 'approved' || post.status === 'published'`
- El status select reemplaza el dropdown de estados del modal actual
- Publish siempre visible pero disabled cuando no corresponde — el usuario entiende el flujo sin leer texto

---

### 3.2 Title — Campo Único (language-aware)

```html
<div class="title-field">
  <input
    x-model="currentTitle"
    @input="scheduleAutosave()"
    type="text"
    placeholder="Post title..."
    class="w-full text-3xl font-semibold text-[#1A1A18] bg-transparent border-none outline-none 
           placeholder:text-[#CECEC9] py-1 leading-tight"
  >
  <!-- Sin borde visible. Focus: border-bottom sutil -->
</div>
```

**`currentTitle` es computed:**
```js
get currentTitle() {
  return this.activeLang === 'en' ? this.post.title_en : this.post.title_es;
},
set currentTitle(val) {
  if (this.activeLang === 'en') this.post.title_en = val;
  else this.post.title_es = val;
}
```

**Por qué un solo campo:** El cerebro no puede escribir dos cosas a la vez. Mostrar EN y ES juntos añade ruido sin beneficio. El language switcher en el sidebar cambia qué título estás editando.

---

### 3.3 Key Points

```
┌────────────────────────────────────────────────────────┐
│  Key Points                                            │
│  ─────────────────────────────────────────────────── │
│  • [punto 1 aquí...]                           [×]   │
│  • [punto 2 aquí...]                           [×]   │
│  + Add key point                                       │
└────────────────────────────────────────────────────────┘
```

```html
<div class="key-points-field">
  <label class="field-label">Key Points</label>
  <ul class="mt-2 flex flex-col gap-1.5">
    <template x-for="(point, idx) in post.key_points" :key="idx">
      <li class="flex items-center gap-2 group">
        <span class="text-[#CECEC9] text-sm flex-shrink-0">•</span>
        <input
          x-model="post.key_points[idx]"
          @input="scheduleAutosave()"
          @keydown.enter="addKeyPoint(idx)"
          @keydown.backspace="point === '' && removeKeyPoint(idx)"
          type="text"
          placeholder="Key point..."
          class="flex-1 text-sm text-[#1A1A18] bg-transparent border-none outline-none
                 placeholder:text-[#CECEC9] py-0.5"
        >
        <button @click="removeKeyPoint(idx)"
          class="opacity-0 group-hover:opacity-100 transition-opacity text-[#CECEC9] hover:text-[#E53E3E]">
          <i data-lucide="x" class="w-3.5 h-3.5"></i>
        </button>
      </li>
    </template>
  </ul>
  <button @click="addKeyPoint()" 
    class="mt-2 flex items-center gap-1.5 text-sm text-[#9B9B97] hover:text-[#1A1A18] transition-colors">
    <i data-lucide="plus" class="w-4 h-4"></i>
    Add key point
  </button>
</div>
```

**Interaction:**
- Enter en un punto → crea el siguiente automáticamente
- Backspace en punto vacío → borra y sube el cursor
- `key_points` es array de strings en el post. Si no existe en el DB schema, añadir campo `key_points TEXT` (JSON array serializado).
- Key points se persisten junto al post. No afectan el HTML publicado (son para el escritor).

---

### 3.4 Description

```html
<div class="description-field">
  <label class="field-label">Description</label>
  <textarea
    x-model="post.description"
    @input="scheduleAutosave(); autoResizeTextarea($event)"
    placeholder="Short description for this post..."
    rows="2"
    class="w-full mt-1 text-sm text-[#4A4A47] bg-transparent border border-[#E8E8E5] 
           rounded-lg px-3 py-2.5 resize-none focus:outline-none focus:border-[#1A1A18]
           focus:ring-1 focus:ring-[#1A1A18] placeholder:text-[#CECEC9] leading-relaxed"
  ></textarea>
</div>
```

---

### 3.5 View Mode Toggle + Toolbar

```
┌──────────────────────────────────────────────────────────────┐
│  [Write]  [Split]  [Preview]              1,240w · 5 min     │
├──────────────────────────────────────────────────────────────┤
│  [B] [I] [~~] | [H2] [H3] | [link] [img] | [code] [quote] | [ul] [ol] │
└──────────────────────────────────────────────────────────────┘
```

```html
<div class="editor-controls flex items-center justify-between mb-1">
  <!-- View mode -->
  <div class="view-mode-toggle flex gap-0.5 bg-[#F4F4F1] rounded-lg p-0.5">
    <button @click="viewMode='write'" :class="viewMode==='write' && 'active'" class="mode-btn">
      <i data-lucide="pen-line" class="w-3.5 h-3.5"></i> Write
    </button>
    <button @click="viewMode='split'" :class="viewMode==='split' && 'active'" class="mode-btn">
      <i data-lucide="columns-2" class="w-3.5 h-3.5"></i> Split
    </button>
    <button @click="viewMode='preview'" :class="viewMode==='preview' && 'active'" class="mode-btn">
      <i data-lucide="eye" class="w-3.5 h-3.5"></i> Preview
    </button>
  </div>
  
  <!-- Stats (word count + reading time) -->
  <span class="text-xs text-[#9B9B97]">
    <span x-text="wordCount + 'w'"></span> · <span x-text="readingTime + ' min'"></span>
  </span>
</div>

<!-- Toolbar -->
<div class="md-toolbar flex items-center gap-0.5 bg-[#F4F4F1] border border-[#E8E8E5] rounded-lg px-2 py-1.5 flex-wrap">
  <!-- Formatting -->
  <button @click="mdInsert('bold')" class="toolbar-btn" title="Bold (Ctrl+B)">
    <i data-lucide="bold" class="w-4 h-4"></i>
  </button>
  <button @click="mdInsert('italic')" class="toolbar-btn" title="Italic (Ctrl+I)">
    <i data-lucide="italic" class="w-4 h-4"></i>
  </button>
  <button @click="mdInsert('strikethrough')" class="toolbar-btn" title="Strikethrough">
    <i data-lucide="strikethrough" class="w-4 h-4"></i>
  </button>
  
  <span class="toolbar-sep"></span>
  
  <!-- Headings: H1 ELIMINADO. Solo H2 y H3 -->
  <button @click="mdInsert('h2')" class="toolbar-btn font-semibold text-xs px-1.5" title="Heading 2">H2</button>
  <button @click="mdInsert('h3')" class="toolbar-btn font-medium text-xs px-1.5" title="Heading 3">H3</button>
  
  <span class="toolbar-sep"></span>
  
  <!-- Inserts -->
  <button @click="mdInsert('link')" class="toolbar-btn" title="Link (Ctrl+K)">
    <i data-lucide="link" class="w-4 h-4"></i>
  </button>
  <button @click="mdInsert('image')" class="toolbar-btn" title="Image">
    <i data-lucide="image" class="w-4 h-4"></i>
  </button>
  
  <span class="toolbar-sep"></span>
  
  <!-- Code / Quote -->
  <button @click="mdInsert('code')" class="toolbar-btn" title="Inline code">
    <i data-lucide="code" class="w-4 h-4"></i>
  </button>
  <button @click="mdInsert('codeblock')" class="toolbar-btn" title="Code block">
    <i data-lucide="square-code" class="w-4 h-4"></i>
  </button>
  <button @click="mdInsert('quote')" class="toolbar-btn" title="Blockquote">
    <i data-lucide="quote" class="w-4 h-4"></i>
  </button>
  
  <span class="toolbar-sep"></span>
  
  <!-- Lists -->
  <button @click="mdInsert('bullet')" class="toolbar-btn" title="Bullet list">
    <i data-lucide="list" class="w-4 h-4"></i>
  </button>
  <button @click="mdInsert('ordered')" class="toolbar-btn" title="Numbered list">
    <i data-lucide="list-ordered" class="w-4 h-4"></i>
  </button>
</div>
```

**Por qué se elimina H1:** El H1 de un blog post es el título. El contenido empieza en H2. Tener H1 en el toolbar genera posts con estructura incorrecta. Eliminarlo es corrección de UX, no capricho.

---

### 3.6 Editor Area

```html
<div class="editor-area border border-[#E8E8E5] rounded-xl overflow-hidden"
  :class="{
    'editor-write': viewMode==='write',
    'editor-split': viewMode==='split',
    'editor-preview': viewMode==='preview'
  }">
  
  <!-- Textarea -->
  <textarea
    x-ref="editorTextarea"
    x-model="currentContent"
    @input="updatePreview(); scheduleAutosave()"
    @keydown="onEditorKeydown($event)"
    @mouseup="onEditorMouseUp($event)"
    @paste="handleEditorPaste($event)"
    @drop.prevent="handleEditorDrop($event)"
    :placeholder="activeLang === 'en' ? 'Write your post in Markdown...' : 'Escribe tu post en Markdown...'"
    class="editor-textarea font-mono text-sm text-[#1A1A18] leading-relaxed bg-white 
           resize-none border-none outline-none p-4 min-h-[400px]"
  ></textarea>
  
  <!-- Preview -->
  <div class="editor-preview-pane prose prose-sm overflow-y-auto p-4 bg-[#FAFAF9] border-l border-[#E8E8E5]"
    x-show="viewMode !== 'write'"
    x-html="renderedContent">
  </div>
</div>
```

**`currentContent` es computed igual que `currentTitle` — language-aware.**

---

## 4. Sidebar Derecho

### Orden de secciones (de arriba a abajo):

```
┌─────────────────────────────────────────┐
│  LANGUAGE SWITCHER                      │  ← siempre visible
│  [EN] [ES]  — versión outdated si aplica │
├─────────────────────────────────────────┤
│  TAGS                                   │  ← siempre visible
│  [tag1 ×] [tag2 ×] [+ add]             │
├─────────────────────────────────────────┤
│  FEATURED IMAGE                         │  ← siempre visible
│  [thumbnail] [Change] [Generate]        │
├─────────────────────────────────────────┤
│  ▼ SEO                          [score] │  ← collapsible, default: open
│    Title · Meta · Google Preview        │
├─────────────────────────────────────────┤
│  ▼ AI FEEDBACK                  [n 🔴] │  ← collapsible, default: open
│    Checklist by category                │
├─────────────────────────────────────────┤
│  ▶ HISTORY                              │  ← collapsible, default: closed
│    Version list                         │
└─────────────────────────────────────────┘
```

### CSS del sidebar

```css
.editor-sidebar {
  width: 300px;
  flex-shrink: 0;
  position: sticky;
  top: 56px; /* height of topbar */
  height: calc(100vh - 56px);
  overflow-y: auto;
  padding-bottom: 2rem;
}

/* Cada sección */
.sidebar-section {
  background: white;
  border: 1px solid #E8E8E5;
  border-radius: 10px;
  overflow: hidden;
}

.sidebar-section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px;
  cursor: pointer;
  user-select: none;
  font-size: 0.75rem;
  font-weight: 600;
  color: #4A4A47;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.sidebar-section-header:hover {
  background: #FAFAF9;
}

.sidebar-section-body {
  padding: 12px 14px;
  border-top: 1px solid #F0F0ED;
}
```

---

### 4.1 Language Switcher

```html
<div class="sidebar-section">
  <div class="lang-switcher flex gap-1 p-3">
    
    <button @click="setActiveLang('en')"
      :class="activeLang==='en' ? 'lang-btn-active' : 'lang-btn'"
      class="flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-sm font-medium transition-all">
      <span class="flag-emoji">🇺🇸</span>
      EN
      <!-- Outdated indicator -->
      <span x-show="isOutdated('en')" 
        class="w-1.5 h-1.5 rounded-full bg-[#F59E0B] flex-shrink-0" 
        title="Content may be outdated"></span>
    </button>
    
    <button @click="setActiveLang('es')"
      :class="activeLang==='es' ? 'lang-btn-active' : 'lang-btn'"
      class="flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-sm font-medium transition-all">
      <span class="flag-emoji">🇪🇸</span>
      ES
      <span x-show="isOutdated('es')"
        class="w-1.5 h-1.5 rounded-full bg-[#F59E0B] flex-shrink-0"
        title="Content may be outdated"></span>
    </button>
    
  </div>
  
  <!-- Outdated warning (only visible when applicable) -->
  <div x-show="isOutdated(activeLang)" 
    class="mx-3 mb-3 px-3 py-2 bg-[#FFFBEB] border border-[#FDE68A] rounded-lg flex items-start gap-2">
    <i data-lucide="alert-triangle" class="w-3.5 h-3.5 text-[#D97706] flex-shrink-0 mt-0.5"></i>
    <p class="text-xs text-[#92400E]">
      This translation may be outdated. 
      <button @click="markAsSync(activeLang)" class="underline hover:no-underline">Mark as synced</button>
    </p>
  </div>
</div>
```

**Lógica "outdated":**  
- Guardar timestamp de última edición por idioma (`last_edited_en`, `last_edited_es`)
- Si `last_edited_en > last_edited_es + 5min` → ES está outdated (y viceversa)
- El dot ámbar sutil es suficiente para alertar sin ser intrusivo

```css
.lang-btn {
  background: #F4F4F1;
  color: #4A4A47;
  border: 1px solid transparent;
}
.lang-btn:hover {
  background: #EEEEEB;
}
.lang-btn-active {
  background: white;
  color: #1A1A18;
  border: 1px solid #E8E8E5;
  box-shadow: 0 1px 3px rgba(0,0,0,0.06);
}
```

---

### 4.2 Tags

```html
<div class="sidebar-section">
  <div class="sidebar-section-header" @click="sidebarSections.tags = !sidebarSections.tags">
    Tags
    <i data-lucide="chevron-down" class="w-3.5 h-3.5 transition-transform"
      :class="sidebarSections.tags ? 'rotate-0' : '-rotate-90'"></i>
  </div>
  <div x-show="sidebarSections.tags" class="sidebar-section-body">
    <div class="chip-input flex flex-wrap gap-1.5 min-h-[32px]">
      <template x-for="tag in post.tags" :key="tag">
        <span class="chip text-xs">
          <span x-text="tag"></span>
          <button @click="removeTag(tag)" class="chip-remove">
            <i data-lucide="x" class="w-2.5 h-2.5"></i>
          </button>
        </span>
      </template>
      <input x-model="tagInput" @keydown="onTagKeydown($event)" @blur="tagInput && addTag()"
        placeholder="Add tag..."
        class="text-xs bg-transparent outline-none flex-1 min-w-[80px] py-0.5 text-[#1A1A18] placeholder:text-[#CECEC9]"
        :disabled="post.tags && post.tags.length >= 10"
      >
    </div>
    <p x-show="post.tags && post.tags.length >= 10" class="text-xs text-[#9B9B97] mt-1">Max 10 tags</p>
  </div>
</div>
```

---

### 4.3 Featured Image

```html
<div class="sidebar-section">
  <div class="sidebar-section-header" @click="sidebarSections.image = !sidebarSections.image">
    Featured Image
    <i data-lucide="chevron-down" class="w-3.5 h-3.5 transition-transform"
      :class="sidebarSections.image ? 'rotate-0' : '-rotate-90'"></i>
  </div>
  <div x-show="sidebarSections.image" class="sidebar-section-body">
    
    <!-- Preview thumbnail -->
    <div x-show="post.og_image" class="mb-3 rounded-lg overflow-hidden border border-[#E8E8E5] aspect-video bg-[#F4F4F1]">
      <img :src="post.og_image" class="w-full h-full object-cover" alt="">
    </div>
    
    <!-- Empty state -->
    <div x-show="!post.og_image"
      class="mb-3 rounded-lg border-2 border-dashed border-[#E8E8E5] aspect-video 
             flex items-center justify-center bg-[#F4F4F1]">
      <div class="text-center">
        <i data-lucide="image-plus" class="w-6 h-6 text-[#CECEC9] mx-auto mb-1"></i>
        <p class="text-xs text-[#CECEC9]">No image yet</p>
      </div>
    </div>
    
    <!-- URL input -->
    <input x-model="post.og_image" @input="scheduleAutosave()" type="text" 
      placeholder="/images/post.jpg"
      class="w-full text-xs border border-[#E8E8E5] rounded-lg px-2.5 py-2 
             focus:outline-none focus:border-[#1A1A18] text-[#4A4A47] mb-2
             placeholder:text-[#CECEC9]">
    
    <!-- Actions row -->
    <div class="flex gap-1.5">
      <label class="flex-1 cursor-pointer">
        <span class="btn-secondary text-xs py-1.5 px-2 w-full flex items-center justify-center gap-1">
          <i data-lucide="upload" class="w-3.5 h-3.5"></i>
          Upload
        </span>
        <input type="file" accept="image/*" class="hidden" @change="handleDraftImageUpload($event)">
      </label>
      <button @click="openImageGen()" class="flex-1 btn-ghost-purple text-xs py-1.5 px-2 flex items-center justify-center gap-1">
        <i data-lucide="wand-2" class="w-3.5 h-3.5"></i>
        Generate
      </button>
    </div>
  </div>
</div>
```

---

### 4.4 SEO (collapsible, default: open)

```html
<div class="sidebar-section">
  <div class="sidebar-section-header" @click="sidebarSections.seo = !sidebarSections.seo">
    <span class="flex items-center gap-2">
      SEO
      <!-- Score pill: se calcula como % de campos llenos con buena longitud -->
      <span class="seo-score-pill text-xs px-1.5 py-0.5 rounded-full font-semibold"
        :class="seoScore >= 80 ? 'bg-[#D1FAE5] text-[#065F46]' : seoScore >= 50 ? 'bg-[#FEF3C7] text-[#92400E]' : 'bg-[#FEE2E2] text-[#991B1B]'"
        x-text="seoScore + '%'">
      </span>
    </span>
    <i data-lucide="chevron-down" class="w-3.5 h-3.5 transition-transform"
      :class="sidebarSections.seo ? 'rotate-0' : '-rotate-90'"></i>
  </div>
  
  <div x-show="sidebarSections.seo" class="sidebar-section-body flex flex-col gap-3">
    
    <!-- Lang-aware: muestra EN o ES según activeLang -->
    
    <!-- SEO Title -->
    <div>
      <div class="flex justify-between items-center mb-1">
        <label class="text-xs font-medium text-[#4A4A47]">Title</label>
        <span class="text-xs font-mono"
          :class="seoTitleLen > 60 ? 'text-[#EF4444]' : seoTitleLen >= 50 ? 'text-[#10B981]' : 'text-[#9B9B97]'"
          x-text="seoTitleLen + '/60'"></span>
      </div>
      <input x-model="currentSeoTitle" @input="scheduleAutosave()" type="text"
        class="seo-input w-full">
      <div class="seo-bar mt-1.5">
        <div class="seo-bar-fill" :style="`width:${Math.min(100, seoTitleLen/60*100)}%`"
          :class="seoTitleLen > 60 ? 'bg-[#EF4444]' : seoTitleLen >= 50 ? 'bg-[#10B981]' : 'bg-[#F59E0B]'">
        </div>
      </div>
    </div>
    
    <!-- Meta Description -->
    <div>
      <div class="flex justify-between items-center mb-1">
        <label class="text-xs font-medium text-[#4A4A47]">Description</label>
        <span class="text-xs font-mono"
          :class="seoDescLen > 160 ? 'text-[#EF4444]' : seoDescLen >= 120 ? 'text-[#10B981]' : 'text-[#9B9B97]'"
          x-text="seoDescLen + '/160'"></span>
      </div>
      <textarea x-model="currentSeoDesc" @input="scheduleAutosave()" rows="3"
        class="seo-input w-full resize-none"></textarea>
      <div class="seo-bar mt-1.5">
        <div class="seo-bar-fill" :style="`width:${Math.min(100, seoDescLen/160*100)}%`"
          :class="seoDescLen > 160 ? 'bg-[#EF4444]' : seoDescLen >= 120 ? 'bg-[#10B981]' : 'bg-[#F59E0B]'">
        </div>
      </div>
    </div>
    
    <!-- Google Preview -->
    <div class="google-preview rounded-lg border border-[#E8E8E5] p-3 bg-[#FAFAF9]">
      <p class="text-xs text-[#9B9B97] mb-2 font-medium uppercase tracking-wide">Google Preview</p>
      <div class="text-xs text-[#1558D6] font-medium leading-5 truncate"
        x-text="currentSeoTitle || post.title_en || 'Post title'">
      </div>
      <div class="text-xs text-[#006621] mt-0.5 truncate">
        aenrione.xyz › blog › <span x-text="post.slug"></span>
      </div>
      <div class="text-xs text-[#545454] mt-1 leading-4 line-clamp-2"
        x-text="currentSeoDesc || post.description || 'Meta description will appear here...'">
      </div>
    </div>
    
  </div>
</div>
```

**`currentSeoTitle` y `currentSeoDesc` son computed igual que el título — cambian según `activeLang`.**

---

## 5. AI Feedback Redesign

### El problema con el diseño actual
Las tarjetas actuales tienen: severity badge + category badge + "by" label + nota + suggestion → 5 elementos visuales por item. Con 5+ items el tab se vuelve un muro de texto con colores random.

### Nueva propuesta: Checklist collapsible por categoría

```
┌────────────────────────────────────────────────┐
│  AI FEEDBACK                        [Generate] │
│  ▼ Structure (2)         ○○●○○  3/5           │
│     ✓ Add a clear introduction                 │
│     ✓ Break long paragraphs                    │
│     ○ Use subheadings every 300 words    [Fix] │
│                                                │
│  ▼ SEO (1)               ●●○○○  2/5           │
│     ○ Include keyword in first paragraph [Fix] │
│                                                │
│  ▶ Readability (0 issues)                      │
│  ▶ Tone (1)                                    │
└────────────────────────────────────────────────┘
```

```html
<div class="sidebar-section">
  <div class="sidebar-section-header" @click="sidebarSections.feedback = !sidebarSections.feedback">
    <span class="flex items-center gap-2">
      AI Feedback
      <!-- Badge: número de issues abiertos -->
      <span x-show="openFeedbackCount > 0"
        class="text-xs px-1.5 py-0.5 rounded-full font-semibold bg-[#FEE2E2] text-[#991B1B]"
        x-text="openFeedbackCount">
      </span>
      <span x-show="openFeedbackCount === 0 && feedbackItems.length > 0"
        class="text-xs px-1.5 py-0.5 rounded-full font-semibold bg-[#D1FAE5] text-[#065F46]">
        ✓ All clear
      </span>
    </span>
    <div class="flex items-center gap-2">
      <button @click.stop="generateFeedback()" :disabled="feedbackGenerating"
        class="text-xs px-2 py-1 bg-[#7C3AED] text-white rounded-md hover:bg-[#6D28D9] 
               disabled:opacity-50 flex items-center gap-1 transition-colors">
        <i data-lucide="sparkles" class="w-3 h-3"></i>
        <span x-show="!feedbackGenerating">Run</span>
        <span x-show="feedbackGenerating">...</span>
      </button>
      <i data-lucide="chevron-down" class="w-3.5 h-3.5 transition-transform"
        :class="sidebarSections.feedback ? 'rotate-0' : '-rotate-90'"></i>
    </div>
  </div>
  
  <div x-show="sidebarSections.feedback" class="sidebar-section-body">
    
    <!-- Score global -->
    <div x-show="lastReviewScore() !== null" class="flex items-center gap-2 mb-3 pb-3 border-b border-[#F0F0ED]">
      <div class="text-xl font-bold"
        :class="lastReviewScore() >= 8 ? 'text-[#10B981]' : lastReviewScore() >= 5 ? 'text-[#F59E0B]' : 'text-[#EF4444]'"
        x-text="lastReviewScore() + '/10'">
      </div>
      <p class="text-xs text-[#9B9B97] flex-1 leading-tight" x-text="feedbackReviews[0]?.summary"></p>
      <!-- Apply All -->
      <button x-show="openFeedbackCount > 1" @click="applyAllFeedbackWithAI()" 
        :disabled="feedbackApplyingAll"
        class="text-xs px-2 py-1 bg-[#1A1A18] text-white rounded-md hover:bg-[#333] 
               disabled:opacity-50 whitespace-nowrap transition-colors flex items-center gap-1">
        <i data-lucide="zap" class="w-3 h-3"></i>
        Fix All
      </button>
    </div>
    
    <!-- Empty state -->
    <div x-show="feedbackItems.length === 0 && !feedbackGenerating && !feedbackLoading"
      class="text-center py-4 flex flex-col items-center gap-2">
      <i data-lucide="clipboard-check" class="w-6 h-6 text-[#CECEC9]"></i>
      <p class="text-xs text-[#9B9B97]">Run feedback to see suggestions</p>
    </div>
    
    <!-- Loading -->
    <div x-show="feedbackLoading || feedbackGenerating" class="flex items-center gap-2 py-2">
      <i data-lucide="loader-2" class="w-4 h-4 animate-spin text-[#7C3AED]"></i>
      <span class="text-xs text-[#9B9B97]">Analyzing content...</span>
    </div>
    
    <!-- Categories checklist -->
    <div class="flex flex-col gap-2">
      <template x-for="category in feedbackCategories" :key="category.name">
        <div class="feedback-category">
          
          <!-- Category header -->
          <button @click="toggleCategory(category.name)"
            class="w-full flex items-center justify-between py-1.5 hover:bg-[#FAFAF9] rounded-md px-1 transition-colors">
            <div class="flex items-center gap-2">
              <i data-lucide="chevron-right" class="w-3.5 h-3.5 text-[#9B9B97] transition-transform"
                :class="openCategories.includes(category.name) ? 'rotate-90' : ''"></i>
              <span class="text-xs font-medium text-[#4A4A47]" x-text="category.name"></span>
              <span x-show="category.openCount > 0"
                class="text-xs w-4 h-4 rounded-full bg-[#F4F4F1] text-[#4A4A47] font-semibold flex items-center justify-center"
                x-text="category.openCount">
              </span>
            </div>
            <!-- Mini progress bar -->
            <div class="flex gap-0.5">
              <template x-for="i in 5" :key="i">
                <div class="w-1.5 h-1.5 rounded-full"
                  :class="i <= category.resolvedCount ? 'bg-[#10B981]' : 'bg-[#E8E8E5]'">
                </div>
              </template>
            </div>
          </button>
          
          <!-- Category items -->
          <div x-show="openCategories.includes(category.name)" class="pl-5 flex flex-col gap-1 mt-1">
            <template x-for="item in category.items" :key="item.id">
              <div class="flex items-start gap-2 py-1 group">
                
                <!-- Checkbox / status icon -->
                <button @click="toggleFeedbackItem(item)"
                  class="flex-shrink-0 mt-0.5 w-4 h-4 rounded border transition-all"
                  :class="item.resolved ? 
                    'bg-[#10B981] border-[#10B981]' : 
                    item.severity === 'high' ? 'border-[#EF4444] hover:bg-[#FEE2E2]' : 
                    'border-[#E8E8E5] hover:border-[#9B9B97]'">
                  <i data-lucide="check" class="w-3 h-3 text-white mx-auto" x-show="item.resolved"></i>
                </button>
                
                <!-- Text -->
                <div class="flex-1 min-w-0">
                  <p class="text-xs leading-relaxed"
                    :class="item.resolved ? 'text-[#9B9B97] line-through' : 'text-[#1A1A18]'"
                    x-text="item.note">
                  </p>
                  <p x-show="item.suggestion && !item.resolved" 
                    class="text-xs text-[#9B9B97] mt-0.5 italic truncate" 
                    x-text="item.suggestion">
                  </p>
                </div>
                
                <!-- Apply button (only visible on hover, only if not resolved) -->
                <button x-show="!item.resolved"
                  @click="applyFeedbackWithAI(item)"
                  :disabled="feedbackApplying === item.id"
                  class="opacity-0 group-hover:opacity-100 flex-shrink-0 text-xs px-1.5 py-0.5 
                         bg-[#F4F4F1] hover:bg-[#7C3AED] hover:text-white text-[#4A4A47]
                         rounded transition-all disabled:opacity-50 whitespace-nowrap">
                  <span x-show="feedbackApplying !== item.id">Fix</span>
                  <i data-lucide="loader-2" class="w-3 h-3 animate-spin" x-show="feedbackApplying === item.id"></i>
                </button>
                
              </div>
            </template>
          </div>
          
        </div>
      </template>
    </div>
    
  </div>
</div>
```

**`feedbackCategories` es computed que agrupa `feedbackItems` por `item.category`:**
```js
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
}
```

**Interaction pattern:**
1. Usuario hace click en "Run" → feedback generado, categorías se muestran colapsadas por defecto
2. Si hay issues en una categoría, aparece el contador numérico pequeño
3. Click en categoría → expande items individuales como checklist
4. Hover sobre item → aparece botón "Fix" a la derecha
5. Click "Fix" → AI aplica el fix directamente al contenido, item queda tachado con check verde
6. Mini dots a la derecha de cada categoría = progreso visual (max 5 dots para no saturar)

---

### 4.5 History (collapsible, default: closed)

```html
<div class="sidebar-section">
  <div class="sidebar-section-header" @click="sidebarSections.history = !sidebarSections.history; sidebarSections.history && loadVersions(post.slug)">
    History
    <i data-lucide="chevron-down" class="w-3.5 h-3.5 transition-transform"
      :class="sidebarSections.history ? 'rotate-0' : '-rotate-90'"></i>
  </div>
  <div x-show="sidebarSections.history" class="sidebar-section-body">
    <div x-show="versionsLoading" class="text-xs text-[#9B9B97] py-2 flex items-center gap-1">
      <i data-lucide="loader-2" class="w-3.5 h-3.5 animate-spin"></i> Loading...
    </div>
    <div class="flex flex-col gap-1">
      <template x-for="v in versions" :key="v.timestamp">
        <div class="flex items-center justify-between py-1.5 px-2 rounded-lg hover:bg-[#F4F4F1] group transition-colors">
          <div>
            <p class="text-xs font-medium text-[#1A1A18]" x-text="formatVersionTs(v.timestamp)"></p>
            <p class="text-xs text-[#9B9B97]" x-text="v.wc_en + 'w EN · ' + v.wc_es + 'w ES'"></p>
          </div>
          <button @click="restoreVersion(v.timestamp)"
            class="text-xs opacity-0 group-hover:opacity-100 px-2 py-1 bg-white border border-[#E8E8E5] 
                   rounded-md hover:border-[#1A1A18] text-[#4A4A47] transition-all">
            Restore
          </button>
        </div>
      </template>
    </div>
  </div>
</div>
```

---

## 6. Iconografía — Lucide Icons

### Por qué Lucide Icons
- Tamaño CDN: ~1KB por icono via CDN, o tree-shaking con el package npm
- Estética coherente: stroke-based, 24px grid, todos consistent
- Funciona perfecto con Vite: `npm install lucide` + import selectivo
- Compatible con Alpine.js: inicializar con `lucide.createIcons()` en `x-init`

### Setup con Vite

**Option A (CDN, más simple para este proyecto):**
```html
<!-- En index.html, antes del closing </body> -->
<script src="https://unpkg.com/lucide@latest"></script>
<script>lucide.createIcons();</script>
```

Para re-render con Alpine.js (después de x-show changes):
```js
// En el componente Alpine, después de cambios dinámicos:
this.$nextTick(() => lucide.createIcons());
```

**Option B (npm, para producción):**
```js
// main.js
import { createIcons, Save, Publish, ArrowLeft, ... } from 'lucide';
createIcons({ icons: { Save, ArrowLeft, ... } });
```

### Mapa de iconos

| Acción | Icono Lucide | Notas |
|--------|-------------|-------|
| Save | `save` | top bar |
| Publish | `send` | más intuitivo que "arrow-up" |
| Back/Breadcrumb | `arrow-left` | 16px |
| Bold | `bold` | toolbar |
| Italic | `italic` | toolbar |
| Strikethrough | `strikethrough` | toolbar |
| Link | `link` | toolbar |
| Image | `image` | toolbar |
| Code inline | `code` | toolbar |
| Code block | `square-code` | toolbar |
| Blockquote | `quote` | toolbar |
| Bullet list | `list` | toolbar |
| Ordered list | `list-ordered` | toolbar |
| Write mode | `pen-line` | view toggle |
| Split mode | `columns-2` | view toggle |
| Preview mode | `eye` | view toggle |
| Add item | `plus` | key points, tags |
| Remove item | `x` | key points, tag chips |
| Collapse/Expand | `chevron-down` / `chevron-right` | sidebar sections |
| Generate AI | `sparkles` | feedback, image gen |
| Upload | `upload` | featured image |
| Generate image | `wand-2` | image gen button |
| Autosaved | `check` | top bar |
| Saving | `loader-2` (animated) | top bar |
| Warning | `alert-triangle` | outdated language |
| History | `clock` | sidebar section icon (opcional) |
| SEO | `search` | sidebar section icon (opcional) |
| Apply all | `zap` | feedback bulk action |
| Tags | `tag` | sidebar section icon (opcional) |
| Image placeholder | `image-plus` | empty state |
| Clipboard | `clipboard-check` | feedback empty state |

---

## 7. Paleta y Tipografía

### Principio de diseño
Ghost editor usa 3 colores max en el editor. Notion usa grises neutros con un accent azul mínimo. Este editor sigue ese camino: **superficie neutra + un solo accent (casi negro) + semáforo funcional (verde/ámbar/rojo).**

### Colores

```css
:root {
  /* Backgrounds */
  --bg-page:    #FAFAF9;  /* página, off-white cálido */
  --bg-surface: #FFFFFF;  /* cards, sidebar sections */
  --bg-subtle:  #F4F4F1;  /* toolbar, chips bg, hover states */
  --bg-hover:   #EEEEEB;  /* hover más marcado */

  /* Borders */
  --border:      #E8E8E5;  /* border estándar */
  --border-subtle: #F0F0ED; /* dividers internos */

  /* Text */
  --text-primary:   #1A1A18;  /* headings, input text */
  --text-secondary: #4A4A47;  /* labels, body text */
  --text-tertiary:  #9B9B97;  /* placeholders, meta info */
  --text-disabled:  #CECEC9;  /* disabled, empty states */

  /* Accent — casi negro (como Ghost) */
  --accent:         #1A1A18;
  --accent-hover:   #333330;

  /* Semantic */
  --success:     #10B981;
  --success-bg:  #D1FAE5;
  --warning:     #F59E0B;
  --warning-bg:  #FEF3C7;
  --danger:      #EF4444;
  --danger-bg:   #FEE2E2;

  /* Purple — solo para AI actions (no abusar) */
  --ai-purple:    #7C3AED;
  --ai-purple-bg: #EDE9FE;
}
```

### Tipografía

```css
/* Sistema tipográfico */
body {
  font-family: -apple-system, BlinkMacSystemFont, 'Inter', 'Segoe UI', sans-serif;
  font-size: 14px;
  line-height: 1.5;
  color: var(--text-primary);
  -webkit-font-smoothing: antialiased;
}

/* Escala */
/* Post title (input) */
.title-field input { font-size: 1.875rem; /* 30px */ font-weight: 600; line-height: 1.2; }

/* Section labels / sidebar headers */
.field-label { font-size: 0.75rem; font-weight: 600; color: var(--text-secondary); letter-spacing: 0.03em; text-transform: uppercase; }

/* Body text general */
body { font-size: 0.875rem; /* 14px */ }

/* Toolbar buttons */
.toolbar-btn { font-size: 0.875rem; }

/* Meta / counters */
.text-meta { font-size: 0.75rem; /* 12px */ }

/* Editor monospace */
.editor-textarea { font-family: 'JetBrains Mono', 'Fira Code', 'Cascadia Code', 'Consolas', monospace; font-size: 0.875rem; }
```

### Espaciado

```css
/* Sistema de spacing (múltiplos de 4px) */
--space-1: 4px;
--space-2: 8px;
--space-3: 12px;
--space-4: 16px;
--space-5: 20px;
--space-6: 24px;
--space-8: 32px;

/* Gap entre secciones del sidebar: 12px (--space-3) */
/* Padding interno de sidebar sections: 12px 14px */
/* Gap entre elementos del formulario en main: 20px (--space-5) */
/* Padding del top bar: 16px (--space-4) */
```

### Componentes de botón estándar

```css
/* Botón primario (Save, Publish) */
.btn-primary {
  background: var(--accent);
  color: white;
  border-radius: 8px;
  font-size: 0.875rem;
  font-weight: 500;
  padding: 7px 16px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  transition: background 0.15s;
  cursor: pointer;
  border: none;
}
.btn-primary:hover { background: var(--accent-hover); }
.btn-primary:disabled { opacity: 0.4; cursor: not-allowed; }

/* Botón secundario (Save, Cancel) */
.btn-secondary {
  background: white;
  color: var(--text-secondary);
  border: 1px solid var(--border);
  border-radius: 8px;
  font-size: 0.875rem;
  font-weight: 500;
  padding: 7px 16px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  transition: all 0.15s;
  cursor: pointer;
}
.btn-secondary:hover { background: var(--bg-subtle); border-color: #D4D4D0; }

/* Ghost purple (AI actions) */
.btn-ghost-purple {
  background: var(--ai-purple-bg);
  color: var(--ai-purple);
  border: 1px solid #DDD6FE;
  border-radius: 8px;
  font-size: 0.75rem;
  font-weight: 500;
  padding: 5px 10px;
  cursor: pointer;
  transition: all 0.15s;
}
.btn-ghost-purple:hover { background: #DDD6FE; }
```

---

## 8. Three-Mode Mental Model: Write → Optimize → Publish

### Decisión de diseño: Mode Stepper en el Top Bar

**No tabs. No sidebar sections jerárquicas. Un stepper visual en el top bar.**

```
← Drafts / my-post-slug    [Write →] [Optimize →] [Publish]    [save] [publish]
```

```html
<!-- Mode stepper (va dentro del top bar, entre breadcrumb y botones de acción) -->
<div class="mode-stepper hidden md:flex items-center gap-1 ml-6">
  
  <button @click="activeMode='write'"
    class="mode-step" :class="activeMode==='write' ? 'mode-step-active' : 'mode-step-inactive'">
    <span class="mode-step-num">1</span>
    Write
  </button>
  
  <i data-lucide="chevron-right" class="w-3 h-3 text-[#CECEC9]"></i>
  
  <button @click="activeMode='optimize'"
    class="mode-step" :class="activeMode==='optimize' ? 'mode-step-active' : 'mode-step-inactive'">
    <span class="mode-step-num">2</span>
    Optimize
    <!-- Dot si hay feedback abierto -->
    <span x-show="openFeedbackCount > 0" class="w-1.5 h-1.5 rounded-full bg-[#F59E0B] ml-1"></span>
  </button>
  
  <i data-lucide="chevron-right" class="w-3 h-3 text-[#CECEC9]"></i>
  
  <button @click="activeMode='publish'"
    class="mode-step" :class="activeMode==='publish' ? 'mode-step-active' : 'mode-step-inactive'">
    <span class="mode-step-num">3</span>
    Publish
  </button>
  
</div>
```

```css
.mode-step {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: 6px;
  font-size: 0.8125rem;
  font-weight: 500;
  transition: all 0.15s;
  cursor: pointer;
  border: none;
  background: transparent;
}
.mode-step-inactive {
  color: var(--text-tertiary);
}
.mode-step-inactive:hover {
  color: var(--text-secondary);
  background: var(--bg-subtle);
}
.mode-step-active {
  color: var(--text-primary);
  background: var(--bg-subtle);
}
.mode-step-num {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: currentColor;
  color: white;
  font-size: 10px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.mode-step-active .mode-step-num {
  background: var(--accent);
}
```

### Comportamiento por modo

| Modo | Main area | Sidebar — qué priorizar |
|------|-----------|------------------------|
| **Write** | Editor visible, full focus | Language + Tags colapsados al mínimo. SEO/Feedback/History cerrados. |
| **Optimize** | Editor visible | SEO abierto + AI Feedback abierto, Language visible. |
| **Publish** | Status selector prominente, Google Preview visible | SEO abierto, checklist de feedback, History cerrado. |

```js
// Al cambiar de modo, el estado del sidebar cambia programáticamente:
setActiveMode(mode) {
  this.activeMode = mode;
  if (mode === 'write') {
    this.sidebarSections = { tags: false, image: false, seo: false, feedback: false, history: false };
  } else if (mode === 'optimize') {
    this.sidebarSections = { tags: false, image: false, seo: true, feedback: true, history: false };
  } else if (mode === 'publish') {
    this.sidebarSections = { tags: true, image: true, seo: true, feedback: true, history: false };
  }
}
```

**Por qué stepper y no tabs:** Los tabs en el top bar compiten visualmente con el breadcrumb y los botones de acción. Un stepper con flechas chevron comunica progresión natural y no ocupa más espacio. El usuario entiende que el flujo es Write → Optimize → Publish. Los modos no son obligatorios (no hay "Next" button bloqueante) — son orientativos.

---

## 9. Mobile / Responsive (Tablet + Desktop)

### Breakpoints relevantes (es admin tool, no mobile-first)

```
Desktop:  ≥1024px — two columns (main + sidebar)
Tablet:   768px–1023px — sidebar collapsa a drawer
```

### Tablet layout

```css
@media (max-width: 1023px) {
  .editor-body {
    flex-direction: column;
    padding-bottom: 80px; /* space for floating sidebar toggle */
  }
  
  .editor-sidebar {
    /* Se convierte en panel deslizable desde la derecha */
    position: fixed;
    top: 56px;
    right: 0;
    width: 300px;
    height: calc(100vh - 56px);
    transform: translateX(100%);
    transition: transform 0.25s ease;
    z-index: 20;
    background: white;
    box-shadow: -4px 0 20px rgba(0,0,0,0.1);
    border-left: 1px solid var(--border);
  }
  
  .editor-sidebar.sidebar-open {
    transform: translateX(0);
  }
  
  /* Overlay detrás del sidebar */
  .sidebar-overlay {
    position: fixed;
    inset: 0;
    background: rgba(0,0,0,0.2);
    z-index: 19;
  }
  
  /* FAB para abrir sidebar en tablet */
  .sidebar-toggle-fab {
    position: fixed;
    bottom: 24px;
    right: 24px;
    z-index: 25;
    width: 48px;
    height: 48px;
    border-radius: 50%;
    background: var(--accent);
    color: white;
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: 0 4px 12px rgba(0,0,0,0.15);
    border: none;
    cursor: pointer;
  }
}
```

**En tablet:**
- Main area ocupa 100% del ancho
- Sidebar = drawer que se abre con un FAB (floating action button) en la esquina inferior derecha
- Mode stepper se oculta (`hidden md:flex` → queda oculto en tablet/mobile). El usuario accede a Optimize/Publish sections desde el sidebar drawer.

---

## 10. Small High-Impact Details

### 10.1 Word Count + Reading Time

**Ubicación:** Debajo del view mode toggle, alineado a la derecha. También en la parte inferior del editor como "footer bar" sutil.

```html
<!-- En la barra de controls del editor (ver sección 3.5) -->
<span class="text-xs text-[#9B9B97]">
  <span x-text="currentWordCount + 'w'"></span> · 
  <span x-text="currentReadingTime + ' min read'"></span>
</span>
```

```js
get currentWordCount() {
  const content = this.activeLang === 'en' ? this.post.content_en : this.post.content_es;
  if (!content) return 0;
  return content.trim().split(/\s+/).filter(w => w).length;
},
get currentReadingTime() {
  return Math.max(1, Math.round(this.currentWordCount / 200)); // 200 wpm
}
```

**Por qué este placement:** Near the editor = near the context. El escritor no tiene que buscar el número, está naturalmente donde la vista termina antes de empezar a escribir.

---

### 10.2 Autosave Indicator

**Ubicación:** Top bar, entre el breadcrumb y el status selector. **NO en la esquina inferior** (lejos de la atención) ni en el título (distrae).

```
← Drafts / slug    ● Saved 2 min ago    [draft ▾] [Save] [Publish →]
```

```html
<div class="autosave-indicator flex items-center gap-1.5 text-xs">
  <!-- Saved state -->
  <template x-if="saveState === 'saved'">
    <span class="text-[#9B9B97] flex items-center gap-1">
      <i data-lucide="check" class="w-3.5 h-3.5 text-[#10B981]"></i>
      <span x-text="lastSavedText">Saved</span>
    </span>
  </template>
  
  <!-- Saving state -->
  <template x-if="saveState === 'saving'">
    <span class="text-[#9B9B97] flex items-center gap-1">
      <i data-lucide="loader-2" class="w-3.5 h-3.5 animate-spin"></i>
      Saving...
    </span>
  </template>
  
  <!-- Unsaved state -->
  <template x-if="saveState === 'unsaved'">
    <span class="text-[#F59E0B] flex items-center gap-1">
      <i data-lucide="dot" class="w-3.5 h-3.5"></i>
      Unsaved changes
    </span>
  </template>
  
  <!-- Error state -->
  <template x-if="saveState === 'error'">
    <span class="text-[#EF4444] flex items-center gap-1">
      <i data-lucide="alert-circle" class="w-3.5 h-3.5"></i>
      Save failed
    </span>
  </template>
</div>
```

**`lastSavedText` = "Saved just now" / "Saved 2 min ago" / "Saved at 14:35"**  
Lógica: si `< 60s` → "just now", si `< 1h` → "X min ago", si `> 1h` → hora exacta.

---

### 10.3 Google Preview en SEO

Incluido en la sección 4.4 del sidebar. **Referencia visual exacta:**

```
┌─────────────────────────────────────────┐
│ Google Preview                          │
│                                         │
│  Post Title Goes Here — SEO Title...    │  ← text-blue, font-size: 18px equiv pequeño
│  aenrione.xyz › blog › my-post-slug     │  ← text-green
│  Meta description text that will app... │  ← text-gray, max 2 lines
└─────────────────────────────────────────┘
```

**El preview actualiza en tiempo real** mientras el usuario escribe el SEO title/description.  
Si SEO title está vacío → usa el post title como fallback.  
Si meta description está vacía → usa el post description como fallback.

---

### 10.4 Language Switcher — Outdated Indicator

```
┌─────────────────────────────────────────┐
│  [ 🇺🇸 EN ]   [ 🇪🇸 ES ●  ]              │
│                                         │
│  ⚠ ES may be outdated. Mark as synced  │
└─────────────────────────────────────────┘
```

**El dot ámbar (●) en ES significa:** el contenido EN fue modificado después del último edit en ES.

**Lógica (server-side):**
```js
// En el objeto post del DB / API:
{
  last_edited_en: "2026-03-15T10:00:00Z",
  last_edited_es: "2026-03-14T09:00:00Z",
  // → ES está outdated porque EN fue editado después
}

// Client-side:
isOutdated(lang) {
  if (!this.post.last_edited_en || !this.post.last_edited_es) return false;
  const en = new Date(this.post.last_edited_en).getTime();
  const es = new Date(this.post.last_edited_es).getTime();
  const THRESHOLD = 5 * 60 * 1000; // 5 minutos de gracia
  if (lang === 'es') return en > es + THRESHOLD;
  if (lang === 'en') return es > en + THRESHOLD;
  return false;
}
```

---

## 11. Componentes a Crear / Modificar

### Nuevos (crear desde cero)

| Componente | Archivo sugerido | Descripción |
|------------|-----------------|-------------|
| `PostEditor` | `src/components/postEditor.js` | Alpine component principal, reemplaza la lógica del modal |
| `SidebarSection` | parte de postEditor.js | wrapper collapsible reutilizable |
| `FeedbackChecklist` | parte de postEditor.js | computed `feedbackCategories` + toggle lógica |
| `LanguageSwitcher` | parte de postEditor.js | lang toggle + outdated detection |
| `KeyPointsInput` | parte de postEditor.js | lista dinámica de bullets |
| `GooglePreview` | parte de postEditor.js | live preview del SERP snippet |
| `AutosaveIndicator` | parte de postEditor.js | states: saved/saving/unsaved/error |
| `ModeSteppper` | parte de postEditor.js | Write→Optimize→Publish + sidebar state side-effect |

### Rutas nuevas (server)

| Ruta | Archivo | Descripción |
|------|---------|-------------|
| `GET /post/:slug` | `server/routes/editor.js` | Devuelve HTML del editor full-page |
| Alternativa: SPA | Usar Alpine router o `@navigate` | Si se prefiere SPA sin server route extra |

**Recomendación:** Dado que el stack ya es Express + Vite SPA, lo más limpio es añadir una **sub-ruta SPA**. Al hacer click "Edit" en el dashboard, Alpine cambia `mainTab` de `'drafts'` a `'editor'` y pasa el `post.slug`. El editor full-page es un componente Alpine que ocupa toda la pantalla. No cambia la URL necesariamente (aunque sería mejor usar `history.pushState`).

```js
// En dashboard.js: al hacer editPost(post)
editPost(post) {
  this.editingSlug = post.slug;
  this.mainTab = 'editor';
  history.pushState({}, '', `/post/${post.slug}`);
}
```

### Modificar

| Componente | Cambio |
|------------|--------|
| `src/components/dashboard.js` | Eliminar modal logic. `editPost()` navega al editor. |
| `src/index.html` | Añadir shell del editor (conditional render o ruta separada). Añadir `<script src="lucide">`. |
| `src/styles/main.css` | Añadir variables CSS, nuevos estilos del editor, remover estilos del modal de edición. |
| `server/routes/drafts.js` | Añadir campo `key_points` a GET/PUT endpoints. |
| `server/db.js` o script de migración | `ALTER TABLE drafts ADD COLUMN key_points TEXT DEFAULT '[]'`. Añadir `last_edited_en`, `last_edited_es` DATETIME columns. |

---

## 12. Orden de Implementación

### Fase 1 — Scaffold (sin romper nada)
1. Añadir Lucide CDN a `index.html`
2. Migrar DB: añadir columnas `key_points`, `last_edited_en`, `last_edited_es`
3. Crear `src/components/postEditor.js` como Alpine component vacío
4. En `dashboard.js`, cambiar `editPost()` para activar `mainTab='editor'` + pasar slug
5. Añadir shell del editor en `index.html` (condicional `x-show="mainTab==='editor'"`)

**Checkpoint:** El botón "Edit" cambia a una pantalla en blanco con "Editor aquí". Nada roto.

### Fase 2 — Top Bar + Main Area básica
6. Implementar top bar: breadcrumb, autosave indicator, status select, Save/Publish buttons
7. Implementar title field (language-aware)
8. Implementar description field
9. Implementar key points input
10. Mover toolbar existente al nuevo editor (eliminar H1, cambiar texto por íconos)
11. Mover split editor (Write/Split/Preview) al nuevo componente

**Checkpoint:** El editor full-page funciona para escribir. La lógica de autosave y preview funciona.

### Fase 3 — Sidebar
12. Implementar Language Switcher con outdated detection
13. Implementar Tags (copiar lógica existente de chip-input)
14. Implementar Featured Image + upload + image gen
15. Implementar SEO collapsible + Google Preview live
16. Copiar History lógica existente al nuevo sidebar

**Checkpoint:** Sidebar completo excepto Feedback.

### Fase 4 — AI Feedback Redesign
17. Implementar `feedbackCategories` computed property
18. Implementar el checklist por categoría (ver sección 5)
19. Conectar "Fix" button a `applyFeedbackWithAI(item)`
20. Implementar `toggleFeedbackItem(item)` para marcar como resolved
21. Implementar `openFeedbackCount` computed

**Checkpoint:** Feedback es un checklist limpio. Se puede marcar items, aplicar fixes.

### Fase 5 — Mode Stepper + Polish
22. Implementar mode stepper (Write → Optimize → Publish)
23. Sidebar state side-effects por modo (ver sección 8)
24. Tablet responsive: sidebar drawer + FAB
25. Refinar colores con las variables CSS nuevas
26. Eliminar todos los estilos del modal de edición del CSS
27. Limpiar `dashboard.js` removiendo lógica del modal
28. Test final: crear draft → editar → SEO → Feedback → Publish flow completo

### Fase 6 — Post-launch polish (opcional)
- `history.pushState` para que la URL cambie a `/post/:slug`
- Keyboard shortcuts: `Ctrl+S` = save, `Esc` = back to drafts
- `Ctrl+B/I/K` en el editor (ya existe, verificar que funcione)
- Animación de transición al entrar al editor (fade in)

---

## Checklist de UX validación

Antes de merge, verificar:

- [ ] El título se actualiza correctamente al cambiar de idioma
- [ ] El dot ámbar aparece cuando corresponde y desaparece al hacer "Mark as synced"
- [ ] El autosave indicator muestra los 4 estados (saved/saving/unsaved/error)
- [ ] El Google Preview se actualiza en tiempo real mientras se escribe
- [ ] Los key points: Enter crea uno nuevo, Backspace en vacío elimina
- [ ] El feedback checklist agrupa por categoría correctamente
- [ ] "Fix All" deshabilita todos los botones "Fix" individuales mientras corre
- [ ] Los modos Write/Optimize/Publish abren las secciones correctas del sidebar
- [ ] En tablet (≤1023px), el sidebar se convierte en drawer con FAB
- [ ] Publish button está disabled cuando status no es 'approved' o 'published'
- [ ] Los iconos de Lucide se renderizan (llamar `lucide.createIcons()` after x-show transitions)

---

*Este spec tiene todo lo que necesitas para implementar. Si algo es ambiguo: la sección correspondiente tiene el HTML/CSS/JS exacto. No improvises — si algo no está cubierto aquí, pregunta antes de inventar.*

**— Nami, UI/UX**
