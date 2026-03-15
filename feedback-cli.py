#!/usr/bin/env python3
"""
feedback-cli.py — CLI para gestionar feedback de posts del blog.

Comandos:
  add-post      <slug> <title> <url>
  add-feedback  <slug> <category> <severity> <note> [suggestion]
  add-review    <slug> <score> <summary>
  list-posts
  show          <slug>
  report
  export-json

Categorías válidas: tone, redundancy, structure, engagement, humanness, other
Severidades válidas: low, medium, high
"""

import sqlite3
import json
import argparse
import os
import sys
from datetime import datetime, timezone

DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "drafts.db")

VALID_CATEGORIES = {"tone", "redundancy", "structure", "engagement", "humanness", "other"}
VALID_SEVERITIES = {"low", "medium", "high"}


# ─────────────────────────────────────────────
# DB helpers
# ─────────────────────────────────────────────

def get_conn(db_path=DB_PATH):
    if not os.path.exists(db_path):
        print(f"[ERROR] Database not found: {db_path}", file=sys.stderr)
        print("  The server must be started at least once to create the DB.", file=sys.stderr)
        sys.exit(1)
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def assert_slug_exists(conn, slug):
    row = conn.execute("SELECT 1 FROM drafts WHERE slug = ?", (slug,)).fetchone()
    if row is None:
        print(f"[ERROR] Draft not found: '{slug}'", file=sys.stderr)
        print("  Use 'list-posts' to see available slugs.", file=sys.stderr)
        sys.exit(1)


# ─────────────────────────────────────────────
# Commands
# ─────────────────────────────────────────────

def cmd_add_post(args):
    """No-op in the new schema: drafts are managed by the Node.js server."""
    print("[INFO] In the new schema, posts/drafts are managed by the Node.js server.")
    print("       Use the dashboard to create drafts, then add feedback with 'add-feedback'.")


def cmd_add_feedback(args):
    if args.category not in VALID_CATEGORIES:
        print(f"[ERROR] Invalid category '{args.category}'. Valid: {', '.join(sorted(VALID_CATEGORIES))}", file=sys.stderr)
        sys.exit(1)
    if args.severity not in VALID_SEVERITIES:
        print(f"[ERROR] Invalid severity '{args.severity}'. Valid: {', '.join(sorted(VALID_SEVERITIES))}", file=sys.stderr)
        sys.exit(1)

    conn = get_conn()
    assert_slug_exists(conn, args.slug)
    suggestion = args.suggestion if args.suggestion else None
    now = datetime.now(timezone.utc).isoformat()
    conn.execute(
        """INSERT INTO post_feedback (slug, category, severity, note, suggestion, created_at, created_by)
           VALUES (?, ?, ?, ?, ?, ?, 'robin')""",
        (args.slug, args.category, args.severity, args.note, suggestion, now)
    )
    conn.commit()
    conn.close()
    print(f"[OK] Feedback added to '{args.slug}' [{args.category}/{args.severity}]")


def cmd_add_review(args):
    score = int(args.score)
    if not (1 <= score <= 10):
        print("[ERROR] Score must be between 1 and 10.", file=sys.stderr)
        sys.exit(1)

    conn = get_conn()
    assert_slug_exists(conn, args.slug)
    now = datetime.now(timezone.utc).isoformat()
    conn.execute(
        """INSERT INTO post_reviews (slug, overall_score, summary, reviewed_at, reviewed_by)
           VALUES (?, ?, ?, ?, 'robin')""",
        (args.slug, score, args.summary, now)
    )
    conn.commit()
    conn.close()
    print(f"[OK] Review added to '{args.slug}' [score={score}]")


def cmd_list_posts(args):
    conn = get_conn()
    rows = conn.execute("""
        SELECT d.slug, d.title_en AS title,
               COUNT(DISTINCT f.id) AS feedback_count,
               COUNT(DISTINCT r.id) AS review_count,
               ROUND(AVG(r.overall_score), 1) AS avg_score
        FROM drafts d
        LEFT JOIN post_feedback f ON f.slug = d.slug
        LEFT JOIN post_reviews  r ON r.slug  = d.slug
        GROUP BY d.slug
        ORDER BY d.slug
    """).fetchall()
    conn.close()

    if not rows:
        print("No drafts found.")
        return

    print(f"\n{'SLUG':<40} {'TITLE':<35} {'FB':>4} {'REV':>4} {'AVG':>5}")
    print("─" * 95)
    for r in rows:
        avg = str(r["avg_score"]) if r["avg_score"] else "—"
        title = (r["title"] or "")[:33]
        print(f"{r['slug']:<40} {title:<35} {r['feedback_count']:>4} {r['review_count']:>4} {avg:>5}")
    print()


def cmd_show(args):
    conn = get_conn()
    post = conn.execute("SELECT slug, title_en FROM drafts WHERE slug = ?", (args.slug,)).fetchone()
    if post is None:
        print(f"[ERROR] Draft not found: '{args.slug}'", file=sys.stderr)
        sys.exit(1)

    print(f"\n{'='*60}")
    print(f"  DRAFT: {post['slug']}")
    print(f"  Title: {post['title_en']}")
    print(f"{'='*60}")

    feedbacks = conn.execute(
        "SELECT * FROM post_feedback WHERE slug = ? ORDER BY created_at DESC",
        (post["slug"],)
    ).fetchall()

    print(f"\n  FEEDBACK ({len(feedbacks)} entries):")
    if feedbacks:
        for f in feedbacks:
            sev_icon = {"high": "🔴", "medium": "🟡", "low": "🟢"}.get(f["severity"], "⚪")
            print(f"\n  {sev_icon} [{f['category'].upper()}] {f['severity'].upper()}")
            print(f"     Note: {f['note']}")
            if f["suggestion"]:
                print(f"     Suggestion: {f['suggestion']}")
            print(f"     By: {f['created_by']} @ {f['created_at']}")
    else:
        print("  (none)")

    reviews = conn.execute(
        "SELECT * FROM post_reviews WHERE slug = ? ORDER BY reviewed_at DESC",
        (post["slug"],)
    ).fetchall()

    print(f"\n  REVIEWS ({len(reviews)} entries):")
    if reviews:
        for rv in reviews:
            print(f"\n  ⭐ Score: {rv['overall_score']}/10")
            print(f"     Summary: {rv['summary']}")
            print(f"     By: {rv['reviewed_by']} @ {rv['reviewed_at']}")
    else:
        print("  (none)")

    conn.close()
    print()


def cmd_report(args):
    conn = get_conn()

    total_drafts   = conn.execute("SELECT COUNT(*) FROM drafts").fetchone()[0]
    total_feedback = conn.execute("SELECT COUNT(*) FROM post_feedback").fetchone()[0]
    total_reviews  = conn.execute("SELECT COUNT(*) FROM post_reviews").fetchone()[0]
    avg_score      = conn.execute("SELECT ROUND(AVG(overall_score),2) FROM post_reviews").fetchone()[0]

    print(f"\n{'='*50}")
    print("  FEEDBACK SYSTEM — GENERAL REPORT")
    print(f"{'='*50}")
    print(f"  Total drafts     : {total_drafts}")
    print(f"  Total feedback   : {total_feedback}")
    print(f"  Total reviews    : {total_reviews}")
    print(f"  Average score    : {avg_score or '—'}")

    print("\n  Feedback by category:")
    rows = conn.execute("""
        SELECT category, COUNT(*) as cnt
        FROM post_feedback GROUP BY category ORDER BY cnt DESC
    """).fetchall()
    for r in rows:
        print(f"    {r['category']:<15} {r['cnt']}")

    print("\n  Feedback by severity:")
    rows = conn.execute("""
        SELECT severity, COUNT(*) as cnt
        FROM post_feedback GROUP BY severity ORDER BY cnt DESC
    """).fetchall()
    for r in rows:
        print(f"    {r['severity']:<10} {r['cnt']}")

    print("\n  Top drafts by feedback count:")
    rows = conn.execute("""
        SELECT d.slug, COUNT(f.id) as cnt
        FROM drafts d LEFT JOIN post_feedback f ON f.slug = d.slug
        GROUP BY d.slug ORDER BY cnt DESC LIMIT 5
    """).fetchall()
    for r in rows:
        print(f"    {r['slug']:<40} {r['cnt']} feedback")

    conn.close()
    print()


def cmd_export_json(args):
    conn = get_conn()

    drafts_list = [dict(r) for r in conn.execute("SELECT slug, title_en, title_es, status FROM drafts").fetchall()]
    feedbacks   = [dict(r) for r in conn.execute("SELECT * FROM post_feedback").fetchall()]
    reviews     = [dict(r) for r in conn.execute("SELECT * FROM post_reviews").fetchall()]
    conn.close()

    out_path = args.output if args.output else os.path.join(
        os.path.dirname(os.path.abspath(__file__)),
        f"feedback-export-{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')}.json"
    )

    data = {
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "drafts": drafts_list,
        "feedback": feedbacks,
        "reviews": reviews,
    }

    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)

    print(f"[OK] Exported to: {out_path}")
    print(f"     Drafts: {len(drafts_list)}, Feedback: {len(feedbacks)}, Reviews: {len(reviews)}")


# ─────────────────────────────────────────────
# Argument parser
# ─────────────────────────────────────────────

def build_parser():
    parser = argparse.ArgumentParser(
        prog="feedback-cli",
        description="Blog post feedback management system (SQLite backend)"
    )
    sub = parser.add_subparsers(dest="command", required=True)

    # add-post
    p = sub.add_parser("add-post", help="Register a new blog post")
    p.add_argument("slug", help="Unique slug (e.g. 'my-first-post')")
    p.add_argument("title", help="Post title")
    p.add_argument("url", help="Post URL")
    p.set_defaults(func=cmd_add_post)

    # add-feedback
    p = sub.add_parser("add-feedback", help="Add feedback to a post")
    p.add_argument("slug")
    p.add_argument("category", choices=sorted(VALID_CATEGORIES))
    p.add_argument("severity", choices=sorted(VALID_SEVERITIES))
    p.add_argument("note", help="Feedback note (required)")
    p.add_argument("suggestion", nargs="?", default=None, help="Optional improvement suggestion")
    p.set_defaults(func=cmd_add_feedback)

    # add-review
    p = sub.add_parser("add-review", help="Add an overall review to a post")
    p.add_argument("slug")
    p.add_argument("score", type=int, help="Overall score 1-10")
    p.add_argument("summary", help="Review summary")
    p.set_defaults(func=cmd_add_review)

    # list-posts
    p = sub.add_parser("list-posts", help="List all posts with stats")
    p.set_defaults(func=cmd_list_posts)

    # show
    p = sub.add_parser("show", help="Show all feedback for a post")
    p.add_argument("slug")
    p.set_defaults(func=cmd_show)

    # report
    p = sub.add_parser("report", help="General stats report")
    p.set_defaults(func=cmd_report)

    # export-json
    p = sub.add_parser("export-json", help="Export all data to JSON")
    p.add_argument("-o", "--output", default=None, help="Output file path (default: auto-named)")
    p.set_defaults(func=cmd_export_json)

    return parser


if __name__ == "__main__":
    parser = build_parser()
    args = parser.parse_args()
    args.func(args)
