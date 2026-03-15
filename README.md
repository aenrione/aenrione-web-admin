# Blog Dashboard

Local web dashboard for managing bilingual blog drafts.

## Quick Start

```bash
cd ~/blog-dashboard
npm install
node server.js
```

Open http://localhost:3131

## How It Works

- Reads/writes draft JSON files from `~/.openclaw/workspace-blog/drafts/`
- Each draft is a JSON file named `<slug>.json`
- Supports full post lifecycle: idea -> writing -> draft -> approved -> published

## Adding New Drafts

Create a JSON file at `~/.openclaw/workspace-blog/drafts/<slug>.json`:

```json
{
  "id": "any-unique-id",
  "slug": "my-new-post",
  "title_en": "My New Post",
  "title_es": "Mi Nuevo Post",
  "description": "What this post is about",
  "key_points": ["point1", "point2"],
  "tone": "technical",
  "status": "idea",
  "created_at": "2026-03-10T00:00:00-03:00",
  "approved_at": null,
  "published_at": null,
  "hugo_file_en": "content/en/posts/my-new-post.md",
  "hugo_file_es": "content/es/posts/my-new-post.md",
  "content_en": "",
  "content_es": ""
}
```

Or use the blog agent to generate ideas and content automatically.

## Features

- View all posts filtered by status
- Preview rendered markdown (EN + ES)
- Edit titles, descriptions, key points, and content inline
- Approve drafts for publishing
- Reject approved posts back to draft status
- Stats overview by status
