from __future__ import annotations

import sqlite3
from pathlib import Path

DB_PATH = Path(__file__).resolve().parents[2] / "nearmiss_atlas.db"


def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with get_connection() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS analysis_jobs (
                id TEXT PRIMARY KEY,
                filename TEXT NOT NULL,
                duration_sec REAL DEFAULT 0,
                frames_processed INTEGER DEFAULT 0,
                total_tracked_users INTEGER DEFAULT 0,
                status TEXT DEFAULT 'completed',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS conflict_events (
                id TEXT PRIMARY KEY,
                job_id TEXT NOT NULL,
                timestamp_sec REAL NOT NULL,
                risk_level TEXT NOT NULL,
                primary_class TEXT NOT NULL,
                secondary_class TEXT NOT NULL,
                primary_track_id INTEGER NOT NULL,
                secondary_track_id INTEGER NOT NULL,
                min_distance_norm REAL NOT NULL,
                min_distance_px INTEGER NOT NULL,
                ttc_sec REAL,
                pet_sec REAL,
                zone_name TEXT,
                reason TEXT NOT NULL,
                FOREIGN KEY (job_id) REFERENCES analysis_jobs(id) ON DELETE CASCADE
            );
            """
        )
