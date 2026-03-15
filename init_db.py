#!/usr/bin/env python3
"""
init_db.py — Inicializa la base de datos de feedback (idempotente).
Crea feedback.db con el schema completo si no existe.
"""

import sqlite3
import os
import sys

DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "feedback.db")

SCHEMA = """
CREATE TABLE IF NOT EXISTS posts (
    id          INTEGER PRIMARY KEY,
    slug        TEXT UNIQUE NOT NULL,
    title       TEXT,
    url         TEXT,
    lang        TEXT DEFAULT 'es',
    fetched_at  TIMESTAMP,
    content_hash TEXT
);

CREATE TABLE IF NOT EXISTS feedback (
    id          INTEGER PRIMARY KEY,
    post_id     INTEGER REFERENCES posts(id),
    category    TEXT,        -- 'tone', 'redundancy', 'structure', 'engagement', 'humanness', 'other'
    severity    TEXT,        -- 'low', 'medium', 'high'
    note        TEXT NOT NULL,
    suggestion  TEXT,
    created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    created_by  TEXT DEFAULT 'robin'
);

CREATE TABLE IF NOT EXISTS reviews (
    id          INTEGER PRIMARY KEY,
    post_id     INTEGER REFERENCES posts(id),
    reviewed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    overall_score INTEGER,
    summary     TEXT,
    reviewed_by TEXT DEFAULT 'robin'
);
"""


def init_db(db_path=DB_PATH):
    conn = sqlite3.connect(db_path)
    conn.executescript(SCHEMA)
    conn.commit()
    conn.close()
    print(f"[OK] Database initialized: {db_path}")
    return db_path


if __name__ == "__main__":
    init_db()
