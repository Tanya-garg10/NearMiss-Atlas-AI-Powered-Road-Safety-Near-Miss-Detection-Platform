import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(__dirname, 'data');
const SNAPSHOT_DIR = path.resolve(DATA_DIR, 'snapshots');
const DB_PATH = path.resolve(DATA_DIR, 'nearmiss_atlas.sqlite');

fs.mkdirSync(SNAPSHOT_DIR, { recursive: true });

// ---------------------------------------------------------------------------
// SQLite Database Setup (Node 22 built-in node:sqlite)
// ---------------------------------------------------------------------------
const db = new DatabaseSync(DB_PATH);
db.exec(`PRAGMA journal_mode = WAL;`);
db.exec(`PRAGMA foreign_keys = ON;`);

db.exec(`
  CREATE TABLE IF NOT EXISTS analysis_jobs (
    id TEXT PRIMARY KEY,
    source_type TEXT NOT NULL,
    filename TEXT NOT NULL,
    duration_sec REAL NOT NULL DEFAULT 0,
    width INTEGER NOT NULL DEFAULT 0,
    height INTEGER NOT NULL DEFAULT 0,
    frames_processed INTEGER NOT NULL DEFAULT 0,
    avg_fps REAL NOT NULL DEFAULT 0,
    engine_label TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'completed',
    total_tracked_users INTEGER NOT NULL DEFAULT 0,
    class_counts_json TEXT NOT NULL DEFAULT '{}',
    notes TEXT NOT NULL DEFAULT '',
    reference_frame_path TEXT,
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
    min_distance_px REAL NOT NULL,
    ttc_sec REAL,
    ttc_valid INTEGER NOT NULL DEFAULT 0,
    ttc_note TEXT NOT NULL DEFAULT '',
    pet_sec REAL,
    pet_valid INTEGER NOT NULL DEFAULT 0,
    pet_note TEXT NOT NULL DEFAULT '',
    zone_id TEXT,
    zone_name TEXT,
    center_x_norm REAL NOT NULL,
    center_y_norm REAL NOT NULL,
    reason TEXT NOT NULL,
    snapshot_path TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (job_id) REFERENCES analysis_jobs(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS detection_points (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    job_id TEXT NOT NULL,
    x_norm REAL NOT NULL,
    y_norm REAL NOT NULL,
    class_name TEXT NOT NULL,
    weight REAL NOT NULL DEFAULT 1.0,
    risk_level TEXT,
    FOREIGN KEY (job_id) REFERENCES analysis_jobs(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS conflict_zones (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    points_json TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL
  );
`);

const DEFAULT_SETTINGS = {
  confidenceThreshold: 0.35,
  samplingFps: 5,
  lowRiskDistanceNorm: 0.22,
  mediumRiskDistanceNorm: 0.14,
  highRiskDistanceNorm: 0.08,
  alertCooldownSec: 2.0,
  maxLostFrames: 12,
  enableZoneFiltering: false,
  modelVariant: 'lite_mobilenet_v2',
};

// Seed default settings and one sensible crosswalk zone configuration (configuration only, NOT fake analytics)
const existingSettingsRow = db.prepare(`SELECT value_json FROM settings WHERE key = ?`).get('detection') as { value_json: string } | undefined;
if (!existingSettingsRow) {
  db.prepare(`INSERT INTO settings (key, value_json) VALUES (?, ?)`).run('detection', JSON.stringify(DEFAULT_SETTINGS));
}

const zoneCountRow = db.prepare(`SELECT COUNT(*) AS cnt FROM conflict_zones`).get() as { cnt: number };
if (zoneCountRow.cnt === 0) {
  db.prepare(`
    INSERT INTO conflict_zones (id, name, description, points_json, is_active, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    'zone-crosswalk-primary',
    'Primary Crosswalk Corridor',
    'Default lower-center crossing zone where pedestrians intersect approaching two-wheeler lanes (image-coordinate polygon).',
    JSON.stringify([
      { x: 0.16, y: 0.48 },
      { x: 0.84, y: 0.48 },
      { x: 0.90, y: 0.88 },
      { x: 0.10, y: 0.88 },
    ]),
    1,
    new Date().toISOString()
  );
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const EMPTY_CLASS_COUNTS = () => ({
  person: 0,
  motorcycle: 0,
  bicycle: 0,
  car: 0,
  bus: 0,
  truck: 0,
});

function safeParseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function saveDataUrlImage(dataUrl: string | undefined, filePrefix: string): string | null {
  if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    return null;
  }
  const match = dataUrl.match(/^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/);
  if (!match) return null;
  const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
  const safePrefix = filePrefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || crypto.randomUUID();
  const filename = `${safePrefix}.${ext}`;
  const fullPath = path.join(SNAPSHOT_DIR, filename);
  const buffer = Buffer.from(match[2], 'base64');
  // Limit individual snapshot to 5 MB
  if (buffer.length > 5 * 1024 * 1024) return null;
  fs.writeFileSync(fullPath, buffer);
  return filename;
}

function csvEscape(val: unknown): string {
  const str = val === null || val === undefined ? '' : String(val);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function mapJobRow(row: Record<string, unknown>) {
  const id = String(row.id);
  const counts = db
    .prepare(
      `SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN risk_level = 'high' THEN 1 ELSE 0 END) AS high_cnt,
        SUM(CASE WHEN risk_level = 'medium' THEN 1 ELSE 0 END) AS med_cnt,
        SUM(CASE WHEN risk_level = 'low' THEN 1 ELSE 0 END) AS low_cnt
       FROM conflict_events WHERE job_id = ?`
    )
    .get(id) as { total: number; high_cnt: number | null; med_cnt: number | null; low_cnt: number | null };

  const refPath = row.reference_frame_path ? String(row.reference_frame_path) : null;
  return {
    id,
    sourceType: String(row.source_type),
    filename: String(row.filename),
    durationSec: Number(row.duration_sec || 0),
    width: Number(row.width || 0),
    height: Number(row.height || 0),
    framesProcessed: Number(row.frames_processed || 0),
    avgFps: Number(row.avg_fps || 0),
    engineLabel: String(row.engine_label),
    status: String(row.status),
    totalTrackedUsers: Number(row.total_tracked_users || 0),
    classCounts: {
      ...EMPTY_CLASS_COUNTS(),
      ...safeParseJson<Record<string, number>>(String(row.class_counts_json || '{}'), {}),
    },
    eventCount: Number(counts?.total || 0),
    highRiskCount: Number(counts?.high_cnt || 0),
    mediumRiskCount: Number(counts?.med_cnt || 0),
    lowRiskCount: Number(counts?.low_cnt || 0),
    notes: String(row.notes || ''),
    referenceFrameUrl: refPath ? `/api/snapshots/${path.basename(refPath)}` : null,
    createdAt: String(row.created_at),
  };
}

function mapEventRow(row: Record<string, unknown>) {
  const snap = row.snapshot_path ? String(row.snapshot_path) : null;
  return {
    id: String(row.id),
    jobId: String(row.job_id),
    timestampSec: Number(row.timestamp_sec || 0),
    riskLevel: String(row.risk_level),
    primaryClass: String(row.primary_class),
    secondaryClass: String(row.secondary_class),
    primaryTrackId: Number(row.primary_track_id),
    secondaryTrackId: Number(row.secondary_track_id),
    minDistanceNorm: Number(row.min_distance_norm || 0),
    minDistancePx: Number(row.min_distance_px || 0),
    ttcSec: row.ttc_sec !== null && row.ttc_sec !== undefined ? Number(row.ttc_sec) : null,
    ttcValid: Boolean(row.ttc_valid),
    ttcNote: String(row.ttc_note || ''),
    petSec: row.pet_sec !== null && row.pet_sec !== undefined ? Number(row.pet_sec) : null,
    petValid: Boolean(row.pet_valid),
    petNote: String(row.pet_note || ''),
    zoneId: row.zone_id ? String(row.zone_id) : null,
    zoneName: row.zone_name ? String(row.zone_name) : null,
    centerXNorm: Number(row.center_x_norm || 0),
    centerYNorm: Number(row.center_y_norm || 0),
    reason: String(row.reason || ''),
    snapshotUrl: snap ? `/api/snapshots/${path.basename(snap)}` : null,
    createdAt: String(row.created_at),
    jobFilename: row.job_filename ? String(row.job_filename) : undefined,
    sourceType: row.source_type ? String(row.source_type) : undefined,
  };
}

// ---------------------------------------------------------------------------
// Express App
// ---------------------------------------------------------------------------
const app = express();
app.use(express.json({ limit: '25mb' }));

// Health endpoint
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    service: 'NearMiss Atlas API',
    database: 'sqlite',
    inferenceRuntime: 'browser-tfjs-coco-ssd',
    pythonReferenceBackend: 'available in /backend (FastAPI + YOLOv8 + ByteTrack)',
    timestamp: new Date().toISOString(),
  });
});

// Serve saved evidence snapshot images safely
app.get('/api/snapshots/:filename', (req: Request, res: Response) => {
  const filename = path.basename(String(req.params.filename || ''));
  const filePath = path.join(SNAPSHOT_DIR, filename);
  if (!filePath.startsWith(SNAPSHOT_DIR) || !fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Snapshot not found' });
    return;
  }
  res.sendFile(filePath);
});

// Settings
app.get('/api/settings', (_req: Request, res: Response) => {
  const row = db.prepare(`SELECT value_json FROM settings WHERE key = ?`).get('detection') as { value_json: string } | undefined;
  const saved = safeParseJson<Record<string, unknown>>(row?.value_json, {});
  res.json({ ...DEFAULT_SETTINGS, ...saved });
});

app.put('/api/settings', (req: Request, res: Response) => {
  const body = req.body || {};
  const next = {
    confidenceThreshold: Math.min(0.9, Math.max(0.15, Number(body.confidenceThreshold ?? DEFAULT_SETTINGS.confidenceThreshold))),
    samplingFps: Math.min(12, Math.max(1, Math.round(Number(body.samplingFps ?? DEFAULT_SETTINGS.samplingFps)))),
    lowRiskDistanceNorm: Math.min(0.5, Math.max(0.08, Number(body.lowRiskDistanceNorm ?? DEFAULT_SETTINGS.lowRiskDistanceNorm))),
    mediumRiskDistanceNorm: Math.min(0.4, Math.max(0.05, Number(body.mediumRiskDistanceNorm ?? DEFAULT_SETTINGS.mediumRiskDistanceNorm))),
    highRiskDistanceNorm: Math.min(0.3, Math.max(0.02, Number(body.highRiskDistanceNorm ?? DEFAULT_SETTINGS.highRiskDistanceNorm))),
    alertCooldownSec: Math.min(15, Math.max(0.5, Number(body.alertCooldownSec ?? DEFAULT_SETTINGS.alertCooldownSec))),
    maxLostFrames: Math.min(60, Math.max(1, Math.round(Number(body.maxLostFrames ?? DEFAULT_SETTINGS.maxLostFrames)))),
    enableZoneFiltering: Boolean(body.enableZoneFiltering),
    modelVariant: body.modelVariant === 'mobilenet_v2' ? 'mobilenet_v2' : 'lite_mobilenet_v2',
  };
  db.prepare(`INSERT INTO settings (key, value_json) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json`).run(
    'detection',
    JSON.stringify(next)
  );
  res.json(next);
});

// Conflict Zones CRUD
app.get('/api/zones', (_req: Request, res: Response) => {
  const rows = db.prepare(`SELECT * FROM conflict_zones ORDER BY created_at ASC`).all() as Array<Record<string, unknown>>;
  res.json(
    rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      description: String(r.description || ''),
      points: safeParseJson(String(r.points_json), []),
      isActive: Boolean(r.is_active),
      createdAt: String(r.created_at),
    }))
  );
});

app.post('/api/zones', (req: Request, res: Response) => {
  const { name, description, points, isActive } = req.body || {};
  if (!name || typeof name !== 'string' || !Array.isArray(points) || points.length < 3) {
    res.status(400).json({ error: 'Zone requires a name and at least 3 polygon points.' });
    return;
  }
  const cleanPoints = points.map((p: { x: unknown; y: unknown }) => ({
    x: Math.min(1, Math.max(0, Number(p.x))),
    y: Math.min(1, Math.max(0, Number(p.y))),
  }));
  const id = `zone-${crypto.randomUUID().slice(0, 8)}`;
  const createdAt = new Date().toISOString();
  db.prepare(
    `INSERT INTO conflict_zones (id, name, description, points_json, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?)`
  ).run(id, name.trim().slice(0, 80), String(description || '').trim().slice(0, 260), JSON.stringify(cleanPoints), isActive === false ? 0 : 1, createdAt);
  res.status(201).json({
    id,
    name: name.trim().slice(0, 80),
    description: String(description || '').trim().slice(0, 260),
    points: cleanPoints,
    isActive: isActive !== false,
    createdAt,
  });
});

app.put('/api/zones/:id', (req: Request, res: Response) => {
  const id = String(req.params.id);
  const existing = db.prepare(`SELECT * FROM conflict_zones WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Conflict zone not found' });
    return;
  }
  const { name, description, points, isActive } = req.body || {};
  const nextPoints =
    Array.isArray(points) && points.length >= 3
      ? points.map((p: { x: unknown; y: unknown }) => ({
          x: Math.min(1, Math.max(0, Number(p.x))),
          y: Math.min(1, Math.max(0, Number(p.y))),
        }))
      : safeParseJson(String(existing.points_json), []);
  const nextName = typeof name === 'string' && name.trim() ? name.trim().slice(0, 80) : String(existing.name);
  const nextDesc = typeof description === 'string' ? description.trim().slice(0, 260) : String(existing.description || '');
  const nextActive = typeof isActive === 'boolean' ? (isActive ? 1 : 0) : Number(existing.is_active);
  db.prepare(`UPDATE conflict_zones SET name = ?, description = ?, points_json = ?, is_active = ? WHERE id = ?`).run(
    nextName,
    nextDesc,
    JSON.stringify(nextPoints),
    nextActive,
    id
  );
  res.json({
    id,
    name: nextName,
    description: nextDesc,
    points: nextPoints,
    isActive: Boolean(nextActive),
    createdAt: String(existing.created_at),
  });
});

app.delete('/api/zones/:id', (req: Request, res: Response) => {
  const id = String(req.params.id);
  db.prepare(`DELETE FROM conflict_zones WHERE id = ?`).run(id);
  res.json({ deleted: true, id });
});

// Analysis Jobs CRUD
app.get('/api/jobs', (_req: Request, res: Response) => {
  const rows = db.prepare(`SELECT * FROM analysis_jobs ORDER BY created_at DESC LIMIT 100`).all() as Array<Record<string, unknown>>;
  res.json(rows.map(mapJobRow));
});

app.post('/api/jobs', (req: Request, res: Response) => {
  const body = req.body || {};
  const id = typeof body.id === 'string' && body.id.trim() ? body.id.trim().slice(0, 64) : `job-${crypto.randomUUID().slice(0, 8)}`;
  const sourceType = ['video_upload', 'live_camera', 'sample_scene'].includes(body.sourceType) ? body.sourceType : 'video_upload';
  const filename = String(body.filename || 'untitled-session').slice(0, 160);
  const createdAt = new Date().toISOString();
  const refFilename = saveDataUrlImage(body.referenceFrameDataUrl, `${id}-ref`);

  db.prepare(`
    INSERT INTO analysis_jobs (
      id, source_type, filename, duration_sec, width, height, frames_processed,
      avg_fps, engine_label, status, total_tracked_users, class_counts_json, notes, reference_frame_path, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    sourceType,
    filename,
    Number(body.durationSec || 0),
    Math.round(Number(body.width || 0)),
    Math.round(Number(body.height || 0)),
    Math.round(Number(body.framesProcessed || 0)),
    Number(body.avgFps || 0),
    String(body.engineLabel || 'COCO-SSD (TensorFlow.js, in-browser)'),
    body.status === 'processing' || body.status === 'failed' ? body.status : 'completed',
    Math.round(Number(body.totalTrackedUsers || 0)),
    JSON.stringify(body.classCounts || EMPTY_CLASS_COUNTS()),
    String(body.notes || '').slice(0, 500),
    refFilename,
    createdAt
  );

  // Optionally accept bulk events and detection points in the same request
  const events = Array.isArray(body.events) ? body.events : [];
  if (events.length > 0) {
    insertEventsForJob(id, events);
  }
  const heatPoints = Array.isArray(body.heatPoints) ? body.heatPoints : [];
  if (heatPoints.length > 0) {
    insertHeatPoints(id, heatPoints);
  }

  const row = db.prepare(`SELECT * FROM analysis_jobs WHERE id = ?`).get(id) as Record<string, unknown>;
  res.status(201).json(mapJobRow(row));
});

app.get('/api/jobs/:id', (req: Request, res: Response) => {
  const id = String(req.params.id);
  const row = db.prepare(`SELECT * FROM analysis_jobs WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'Analysis job not found' });
    return;
  }
  const eventRows = db
    .prepare(
      `SELECT e.*, j.filename AS job_filename, j.source_type AS source_type
       FROM conflict_events e JOIN analysis_jobs j ON j.id = e.job_id
       WHERE e.job_id = ? ORDER BY e.timestamp_sec ASC`
    )
    .all(id) as Array<Record<string, unknown>>;
  res.json({
    job: mapJobRow(row),
    events: eventRows.map(mapEventRow),
  });
});

app.delete('/api/jobs/:id', (req: Request, res: Response) => {
  const id = String(req.params.id);
  const job = db.prepare(`SELECT reference_frame_path FROM analysis_jobs WHERE id = ?`).get(id) as { reference_frame_path: string | null } | undefined;
  const eventSnaps = db.prepare(`SELECT snapshot_path FROM conflict_events WHERE job_id = ?`).all(id) as Array<{ snapshot_path: string | null }>;
  for (const s of eventSnaps) {
    if (s.snapshot_path) {
      const p = path.join(SNAPSHOT_DIR, path.basename(s.snapshot_path));
      if (fs.existsSync(p)) fs.unlinkSync(p);
    }
  }
  if (job?.reference_frame_path) {
    const p = path.join(SNAPSHOT_DIR, path.basename(job.reference_frame_path));
    if (fs.existsSync(p)) fs.unlinkSync(p);
  }
  db.prepare(`DELETE FROM analysis_jobs WHERE id = ?`).run(id);
  res.json({ deleted: true, id });
});

function insertEventsForJob(jobId: string, events: Array<Record<string, unknown>>) {
  const stmt = db.prepare(`
    INSERT OR IGNORE INTO conflict_events (
      id, job_id, timestamp_sec, risk_level, primary_class, secondary_class,
      primary_track_id, secondary_track_id, min_distance_norm, min_distance_px,
      ttc_sec, ttc_valid, ttc_note, pet_sec, pet_valid, pet_note,
      zone_id, zone_name, center_x_norm, center_y_norm, reason, snapshot_path, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const now = new Date().toISOString();
  for (const ev of events.slice(0, 500)) {
    const evId = typeof ev.id === 'string' && ev.id.trim() ? ev.id.trim().slice(0, 64) : `evt-${crypto.randomUUID().slice(0, 8)}`;
    const snapFilename = saveDataUrlImage(typeof ev.snapshotDataUrl === 'string' ? ev.snapshotDataUrl : undefined, evId);
    const risk = ev.riskLevel === 'high' || ev.riskLevel === 'medium' ? ev.riskLevel : 'low';
    stmt.run(
      evId,
      jobId,
      Number(ev.timestampSec || 0),
      risk,
      String(ev.primaryClass || 'person'),
      String(ev.secondaryClass || 'motorcycle'),
      Math.round(Number(ev.primaryTrackId || 0)),
      Math.round(Number(ev.secondaryTrackId || 0)),
      Number(ev.minDistanceNorm || 0),
      Number(ev.minDistancePx || 0),
      ev.ttcSec !== null && ev.ttcSec !== undefined ? Number(ev.ttcSec) : null,
      ev.ttcValid ? 1 : 0,
      String(ev.ttcNote || '').slice(0, 260),
      ev.petSec !== null && ev.petSec !== undefined ? Number(ev.petSec) : null,
      ev.petValid ? 1 : 0,
      String(ev.petNote || '').slice(0, 260),
      ev.zoneId ? String(ev.zoneId) : null,
      ev.zoneName ? String(ev.zoneName) : null,
      Math.min(1, Math.max(0, Number(ev.centerXNorm || 0))),
      Math.min(1, Math.max(0, Number(ev.centerYNorm || 0))),
      String(ev.reason || '').slice(0, 500),
      snapFilename,
      now
    );
  }
}

function insertHeatPoints(jobId: string, points: Array<Record<string, unknown>>) {
  const stmt = db.prepare(`
    INSERT INTO detection_points (job_id, x_norm, y_norm, class_name, weight, risk_level)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  for (const p of points.slice(0, 3000)) {
    stmt.run(
      jobId,
      Math.min(1, Math.max(0, Number(p.xNorm || 0))),
      Math.min(1, Math.max(0, Number(p.yNorm || 0))),
      String(p.className || 'person'),
      Math.min(5, Math.max(0.2, Number(p.weight || 1))),
      p.riskLevel ? String(p.riskLevel) : null
    );
  }
}

app.post('/api/jobs/:id/events', (req: Request, res: Response) => {
  const jobId = String(req.params.id);
  const exists = db.prepare(`SELECT id FROM analysis_jobs WHERE id = ?`).get(jobId);
  if (!exists) {
    res.status(404).json({ error: 'Analysis job not found' });
    return;
  }
  const events = Array.isArray(req.body?.events) ? req.body.events : [];
  const heatPoints = Array.isArray(req.body?.heatPoints) ? req.body.heatPoints : [];
  insertEventsForJob(jobId, events);
  insertHeatPoints(jobId, heatPoints);
  res.json({ insertedEvents: events.length, insertedPoints: heatPoints.length });
});

// Events query with filters
app.get('/api/events', (req: Request, res: Response) => {
  const risk = typeof req.query.risk === 'string' ? req.query.risk : '';
  const jobId = typeof req.query.jobId === 'string' ? req.query.jobId : '';
  const zoneId = typeof req.query.zoneId === 'string' ? req.query.zoneId : '';
  const userType = typeof req.query.userType === 'string' ? req.query.userType : '';
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

  const clauses: string[] = [];
  const params: Array<string> = [];

  if (risk === 'low' || risk === 'medium' || risk === 'high') {
    clauses.push('e.risk_level = ?');
    params.push(risk);
  }
  if (jobId) {
    clauses.push('e.job_id = ?');
    params.push(jobId);
  }
  if (zoneId) {
    clauses.push('e.zone_id = ?');
    params.push(zoneId);
  }
  if (userType === 'pedestrian') {
    clauses.push(`(e.primary_class = 'person' OR e.secondary_class = 'person')`);
  } else if (userType === 'two_wheeler') {
    clauses.push(`(e.primary_class IN ('motorcycle', 'bicycle') OR e.secondary_class IN ('motorcycle', 'bicycle'))`);
  } else if (userType === 'ped_two_wheeler') {
    clauses.push(
      `((e.primary_class = 'person' AND e.secondary_class IN ('motorcycle', 'bicycle')) OR (e.secondary_class = 'person' AND e.primary_class IN ('motorcycle', 'bicycle')))`
    );
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT e.*, j.filename AS job_filename, j.source_type AS source_type
       FROM conflict_events e
       JOIN analysis_jobs j ON j.id = e.job_id
       ${whereSql}
       ORDER BY e.created_at DESC, e.timestamp_sec ASC
       LIMIT 500`
    )
    .all(...params) as Array<Record<string, unknown>>;

  let mapped = rows.map(mapEventRow);
  if (search) {
    mapped = mapped.filter(
      (ev) =>
        ev.id.toLowerCase().includes(search) ||
        ev.reason.toLowerCase().includes(search) ||
        ev.primaryClass.toLowerCase().includes(search) ||
        ev.secondaryClass.toLowerCase().includes(search) ||
        (ev.zoneName || '').toLowerCase().includes(search) ||
        (ev.jobFilename || '').toLowerCase().includes(search)
    );
  }
  res.json(mapped);
});

// Dashboard summary strictly from real SQLite records
app.get('/api/dashboard', (_req: Request, res: Response) => {
  const jobRows = db.prepare(`SELECT * FROM analysis_jobs ORDER BY created_at DESC`).all() as Array<Record<string, unknown>>;
  const jobs = jobRows.map(mapJobRow);

  const eventRows = db
    .prepare(
      `SELECT e.*, j.filename AS job_filename, j.source_type AS source_type
       FROM conflict_events e
       JOIN analysis_jobs j ON j.id = e.job_id
       ORDER BY e.created_at DESC, e.timestamp_sec ASC`
    )
    .all() as Array<Record<string, unknown>>;
  const events = eventRows.map(mapEventRow);

  const riskDistribution = { low: 0, medium: 0, high: 0 };
  let pedestrianEvents = 0;
  let twoWheelerEvents = 0;
  let pedTwoWheelerEvents = 0;

  for (const ev of events) {
    if (ev.riskLevel === 'high') riskDistribution.high++;
    else if (ev.riskLevel === 'medium') riskDistribution.medium++;
    else riskDistribution.low++;

    const hasPed = ev.primaryClass === 'person' || ev.secondaryClass === 'person';
    const hasTwoWheeler =
      ev.primaryClass === 'motorcycle' ||
      ev.primaryClass === 'bicycle' ||
      ev.secondaryClass === 'motorcycle' ||
      ev.secondaryClass === 'bicycle';
    if (hasPed) pedestrianEvents++;
    if (hasTwoWheeler) twoWheelerEvents++;
    if (hasPed && hasTwoWheeler) pedTwoWheelerEvents++;
  }

  const classTotals = EMPTY_CLASS_COUNTS();
  let totalTrackedUsers = 0;
  for (const job of jobs) {
    totalTrackedUsers += job.totalTrackedUsers;
    for (const key of Object.keys(classTotals) as Array<keyof typeof classTotals>) {
      classTotals[key] += Number(job.classCounts[key] || 0);
    }
  }

  // Timeline bucketed by analysis job (most informative when users run multiple videos or sessions)
  const timelineMap = new Map<string, { date: string; label: string; low: number; medium: number; high: number; total: number }>();
  for (const job of [...jobs].reverse().slice(-12)) {
    const shortLabel =
      job.filename.length > 16 ? `${job.filename.slice(0, 14)}…` : job.filename;
    timelineMap.set(job.id, {
      date: job.createdAt,
      label: shortLabel,
      low: 0,
      medium: 0,
      high: 0,
      total: 0,
    });
  }
  for (const ev of events) {
    const bucket = timelineMap.get(ev.jobId);
    if (bucket) {
      bucket[ev.riskLevel as 'low' | 'medium' | 'high']++;
      bucket.total++;
    }
  }

  res.json({
    totalJobs: jobs.length,
    totalTrackedUsers,
    totalEvents: events.length,
    riskDistribution,
    pedestrianEvents,
    twoWheelerEvents,
    pedTwoWheelerEvents,
    classTotals,
    timeline: Array.from(timelineMap.values()),
    recentJobs: jobs.slice(0, 6),
    recentEvents: events.slice(0, 8),
  });
});

// Heatmap data (real video-coordinate detection & conflict coordinates)
app.get('/api/heatmap', (req: Request, res: Response) => {
  const jobId = typeof req.query.jobId === 'string' && req.query.jobId !== 'all' ? req.query.jobId : '';
  const pointsRows = (
    jobId
      ? db.prepare(`SELECT * FROM detection_points WHERE job_id = ? LIMIT 3000`).all(jobId)
      : db.prepare(`SELECT * FROM detection_points LIMIT 3000`).all()
  ) as Array<Record<string, unknown>>;

  const eventRows = (
    jobId
      ? db.prepare(`SELECT * FROM conflict_events WHERE job_id = ? ORDER BY timestamp_sec ASC`).all(jobId)
      : db.prepare(`SELECT * FROM conflict_events ORDER BY created_at DESC LIMIT 500`).all()
  ) as Array<Record<string, unknown>>;

  const zones = db.prepare(`SELECT id, name FROM conflict_zones`).all() as Array<{ id: string; name: string }>;
  const zoneMap = new Map<string, { zoneId: string; zoneName: string; eventCount: number; highCount: number; mediumCount: number; lowCount: number }>();
  for (const z of zones) {
    zoneMap.set(z.id, { zoneId: z.id, zoneName: z.name, eventCount: 0, highCount: 0, mediumCount: 0, lowCount: 0 });
  }
  for (const e of eventRows) {
    const zId = e.zone_id ? String(e.zone_id) : null;
    if (zId && zoneMap.has(zId)) {
      const entry = zoneMap.get(zId)!;
      entry.eventCount++;
      if (e.risk_level === 'high') entry.highCount++;
      else if (e.risk_level === 'medium') entry.mediumCount++;
      else entry.lowCount++;
    }
  }

  const refJobs = db
    .prepare(`SELECT id, filename, reference_frame_path, created_at FROM analysis_jobs WHERE reference_frame_path IS NOT NULL ORDER BY created_at DESC LIMIT 12`)
    .all() as Array<{ id: string; filename: string; reference_frame_path: string; created_at: string }>;

  res.json({
    points: pointsRows.map((p) => ({
      xNorm: Number(p.x_norm),
      yNorm: Number(p.y_norm),
      className: String(p.class_name),
      weight: Number(p.weight || 1),
      riskLevel: p.risk_level ? String(p.risk_level) : null,
      jobId: String(p.job_id),
    })),
    eventLocations: eventRows.map((e) => ({
      id: String(e.id),
      xNorm: Number(e.center_x_norm),
      yNorm: Number(e.center_y_norm),
      riskLevel: String(e.risk_level),
      primaryClass: String(e.primary_class),
      secondaryClass: String(e.secondary_class),
      timestampSec: Number(e.timestamp_sec),
      zoneName: e.zone_name ? String(e.zone_name) : null,
      reason: String(e.reason),
    })),
    zoneStats: Array.from(zoneMap.values()),
    referenceFrames: refJobs.map((r) => ({
      jobId: r.id,
      filename: r.filename,
      url: `/api/snapshots/${path.basename(r.reference_frame_path)}`,
      createdAt: r.created_at,
    })),
  });
});

// CSV Export
app.get('/api/reports/export/csv', (req: Request, res: Response) => {
  const jobId = typeof req.query.jobId === 'string' && req.query.jobId !== 'all' ? req.query.jobId : '';
  const rows = (
    jobId
      ? db
          .prepare(
            `SELECT e.*, j.filename AS job_filename, j.source_type AS source_type
             FROM conflict_events e JOIN analysis_jobs j ON j.id = e.job_id
             WHERE e.job_id = ? ORDER BY e.timestamp_sec ASC`
          )
          .all(jobId)
      : db
          .prepare(
            `SELECT e.*, j.filename AS job_filename, j.source_type AS source_type
             FROM conflict_events e JOIN analysis_jobs j ON j.id = e.job_id
             ORDER BY e.created_at DESC, e.timestamp_sec ASC`
          )
          .all()
  ) as Array<Record<string, unknown>>;

  const headers = [
    'Event ID',
    'Analysis File',
    'Source Type',
    'Timestamp (sec)',
    'Risk Category',
    'Road User 1',
    'Track ID 1',
    'Road User 2',
    'Track ID 2',
    'Image Distance (normalized)',
    'Image Distance (px)',
    'TTC Estimate (sec)',
    'TTC Reliable',
    'TTC Uncertainty Note',
    'PET Estimate (sec)',
    'PET Reliable',
    'PET Uncertainty Note',
    'Conflict Zone',
    'Frame X (norm)',
    'Frame Y (norm)',
    'Alert Explanation',
    'Measurement Caveat',
  ];

  const lines = [headers.map(csvEscape).join(',')];
  for (const r of rows) {
    lines.push(
      [
        r.id,
        r.job_filename,
        r.source_type,
        Number(r.timestamp_sec).toFixed(2),
        String(r.risk_level).toUpperCase(),
        r.primary_class,
        r.primary_track_id,
        r.secondary_class,
        r.secondary_track_id,
        Number(r.min_distance_norm).toFixed(4),
        Math.round(Number(r.min_distance_px)),
        r.ttc_sec !== null && r.ttc_sec !== undefined ? Number(r.ttc_sec).toFixed(2) : '',
        r.ttc_valid ? 'Yes' : 'No',
        r.ttc_note,
        r.pet_sec !== null && r.pet_sec !== undefined ? Number(r.pet_sec).toFixed(2) : '',
        r.pet_valid ? 'Yes' : 'No',
        r.pet_note,
        r.zone_name || 'Outside configured zones',
        Number(r.center_x_norm).toFixed(3),
        Number(r.center_y_norm).toFixed(3),
        r.reason,
        'Uncalibrated monocular image-coordinate estimate; potential conflict indicator only.',
      ]
        .map(csvEscape)
        .join(',')
    );
  }

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="nearmiss-atlas-report-${jobId || 'all'}.csv"`);
  res.send(lines.join('\n'));
});

// Report summary payload for PDF generation
app.get('/api/reports/summary', (req: Request, res: Response) => {
  const jobId = typeof req.query.jobId === 'string' && req.query.jobId !== 'all' ? req.query.jobId : '';
  const jobRows = (
    jobId
      ? db.prepare(`SELECT * FROM analysis_jobs WHERE id = ?`).all(jobId)
      : db.prepare(`SELECT * FROM analysis_jobs ORDER BY created_at DESC`).all()
  ) as Array<Record<string, unknown>>;
  const eventRows = (
    jobId
      ? db
          .prepare(
            `SELECT e.*, j.filename AS job_filename, j.source_type AS source_type
             FROM conflict_events e JOIN analysis_jobs j ON j.id = e.job_id
             WHERE e.job_id = ? ORDER BY e.timestamp_sec ASC`
          )
          .all(jobId)
      : db
          .prepare(
            `SELECT e.*, j.filename AS job_filename, j.source_type AS source_type
             FROM conflict_events e JOIN analysis_jobs j ON j.id = e.job_id
             ORDER BY e.created_at DESC, e.timestamp_sec ASC`
          )
          .all()
  ) as Array<Record<string, unknown>>;

  res.json({
    generatedAt: new Date().toISOString(),
    jobs: jobRows.map(mapJobRow),
    events: eventRows.map(mapEventRow),
    disclaimer:
      'All proximity distances and trajectory indicators are derived from uncalibrated monocular image coordinates. TTC and PET values are reported only when kinematic or zone-crossing criteria are satisfied and must be treated as potential conflict risk indicators rather than confirmed collisions or calibrated real-world speeds.',
  });
});

// ---------------------------------------------------------------------------
// Vite Dev Middleware or Static Production Build
// ---------------------------------------------------------------------------
async function startServer() {
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NearMiss Atlas server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start NearMiss Atlas server:', err);
  process.exit(1);
});
