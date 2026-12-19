from __future__ import annotations

import shutil
import tempfile
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import List

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from .conflict_engine.analyzer import ConflictAnalyzer
from .database.db import get_connection, init_db
from .detection.yolo_detector import YOLODetector

app = FastAPI(title="NearMiss Atlas Python Backend", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

UPLOAD_DIR = Path(__file__).resolve().parents[1] / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
init_db()


@app.get("/api/health")
def health() -> dict:
    return {
        "status": "ok",
        "runtime": "python-fastapi-yolov8-bytetrack",
        "note": "Reference local backend using Ultralytics YOLOv8 + ByteTrack + OpenCV.",
    }


@app.post("/api/analyze-video")
async def analyze_video(file: UploadFile = File(...), sample_fps: int = 5) -> dict:
    if not file.filename or not file.filename.lower().endswith((".mp4", ".mov", ".avi", ".mkv", ".webm")):
        raise HTTPException(status_code=400, detail="Upload an MP4, MOV, AVI, MKV, or WebM video file.")

    import cv2  # local import so FastAPI boots cleanly even before OpenCV is installed

    job_id = f"py-{uuid.uuid4().hex[:8]}"
    tmp_path = Path(tempfile.mkdtemp()) / Path(file.filename).name
    with tmp_path.open("wb") as out:
        shutil.copyfileobj(file.file, out)

    cap = cv2.VideoCapture(str(tmp_path))
    if not cap.isOpened():
        raise HTTPException(status_code=400, detail="Could not open uploaded video stream.")

    video_fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    step = max(1, int(round(video_fps / max(1, min(12, sample_fps)))))

    detector = YOLODetector(weights_path="yolov8n.pt", conf_threshold=0.35)
    analyzer = ConflictAnalyzer()

    frame_idx = 0
    processed = 0
    all_events: List[dict] = []
    unique_ids: set[int] = set()

    try:
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            if frame_idx % step == 0:
                t_sec = frame_idx / video_fps
                detections = detector.detect_and_track(frame)
                for d in detections:
                    unique_ids.add(d["track_id"])
                active = analyzer.update_tracks(detections, t_sec, width, height)
                events = analyzer.analyze_frame(active, zones=[], t_sec=t_sec, width=width, height=height)
                all_events.extend(events)
                processed += 1
            frame_idx += 1
    finally:
        cap.release()
        shutil.rmtree(tmp_path.parent, ignore_errors=True)

    duration_sec = round(frame_idx / video_fps, 2)
    with get_connection() as conn:
        conn.execute(
            """INSERT INTO analysis_jobs (id, filename, duration_sec, frames_processed, total_tracked_users, status, created_at)
               VALUES (?, ?, ?, ?, ?, 'completed', ?)""",
            (job_id, file.filename, duration_sec, processed, len(unique_ids), datetime.now(timezone.utc).isoformat()),
        )
        for idx, ev in enumerate(all_events, start=1):
            conn.execute(
                """INSERT INTO conflict_events (
                       id, job_id, timestamp_sec, risk_level, primary_class, secondary_class,
                       primary_track_id, secondary_track_id, min_distance_norm, min_distance_px,
                       ttc_sec, pet_sec, zone_name, reason
                   ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (
                    f"{job_id}-{idx:03d}",
                    job_id,
                    ev["timestamp_sec"],
                    ev["risk_level"],
                    ev["primary_class"],
                    ev["secondary_class"],
                    ev["primary_track_id"],
                    ev["secondary_track_id"],
                    ev["min_distance_norm"],
                    ev["min_distance_px"],
                    ev["ttc_sec"],
                    ev["pet_sec"],
                    ev["zone_name"],
                    ev["reason"],
                ),
            )

    return {
        "job_id": job_id,
        "filename": file.filename,
        "duration_sec": duration_sec,
        "frames_processed": processed,
        "total_tracked_users": len(unique_ids),
        "events": all_events,
    }
