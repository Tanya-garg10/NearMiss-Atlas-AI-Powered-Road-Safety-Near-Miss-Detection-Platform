# NearMiss Atlas

**Detect the danger before the crash.**

NearMiss Atlas is a road safety intelligence platform that analyses recorded road videos, built-in sample scenes, and live camera feeds to surface potential conflict events between pedestrians and two-wheelers — with explainable risk scoring, evidence snapshots, and exportable reports.

---

## Features

- **Video analysis** — upload MP4 / WebM / MOV footage for frame-by-frame object detection, tracking, and conflict detection, with a playable annotated WebM output
- **Real-time webcam mode** — live bounding boxes, tracking IDs, and conflict alerts with graceful permission-error handling
- **Built-in sample scenes** — photorealistic Indian road scenarios runnable immediately through real inference
- **Explainable Conflict Events explorer** — risk/type/zone/search filters, JPEG evidence snapshots, and TTC/PET uncertainty notes
- **Risk Heatmap** — interactive video-coordinate heatmap (clearly separated from geographic maps) with zone breakdown
- **Conflict Zone editor** — draw and persist polygon zones in SQLite
- **Reports** — CSV and executive PDF export with monocular camera disclaimers
- **Persistence** — Express + Node SQLite backend; every event, snapshot, and detection is stored — zero hardcoded analytics

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite, TypeScript, Tailwind CSS v4, Recharts |
| Detection | TensorFlow.js + pretrained COCO-SSD (`person`, `motorcycle`, `bicycle`, `car`, `bus`, `truck`) |
| Tracking | ByteTrack-inspired multi-object tracker (constant-velocity prediction, occlusion recovery, trajectory history) |
| Backend | Express (`server.ts`) + Node SQLite (`data/nearmiss_atlas.sqlite`) |
| Reports | CSV export + PDF via `jspdf` / `jspdf-autotable` |

## How It Works

1. **Detect** — COCO-SSD runs in the browser on each video frame (or live webcam stream)
2. **Track** — a two-stage tracker assigns stable IDs and maintains trajectory histories across frames
3. **Analyse** — the conflict engine computes proximity, convergence-gated TTC, sequential zone-crossing PET, and heading-change indicators, each with plain-language alert reasons
4. **Review** — events land in the explorer with evidence frames, filters, and risk scores
5. **Report** — export filtered events as CSV or an executive PDF

## Quick Start

```bash
npm install
npm run dev
# Opens on http://localhost:3000
```

Copy `.env.example` to `.env` and fill in your values if you use optional integrations.

## Project Structure

```
├── server.ts                  # Express API + SQLite persistence
├── src/
│   ├── pages/                 # Landing, Dashboard, Video Analysis,
│   │                          #   Heatmap, Conflict Events, Reports, Settings
│   ├── vision/                # detector.ts, tracker.ts, conflictEngine.ts,
│   │                          #   videoProcessor.ts, overlayRenderer.ts
│   ├── services/              # API client, PDF exporter
│   └── types/                 # Shared TypeScript types
├── backend/                   # Optional Python reference backend
│   └── app/
│       ├── detection/yolo_detector.py
│       ├── conflict_engine/analyzer.py
│       └── database/db.py
└── docs/architecture.md       # Architecture notes
```

## Optional Python Backend

For local CPU/GPU deployment with **Python + FastAPI + Ultralytics YOLOv8 + ByteTrack + OpenCV**:

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

## Measurement Limitations

Single-camera, uncalibrated footage has real constraints — please read these before interpreting results:

1. **No metric scale** — distances are reported in normalised frame-diagonal fraction and pixels, not metres; speeds are not real-world km/h.
2. **Not confirmed incidents** — flagged events are *potential* conflicts, not confirmed collisions or true near misses. Human review of stored snapshots is required.
3. **Conditional metrics** — TTC is only reported when tracked relative velocities show active convergence within a 0.1–10s window; PET is only reported when distinct road users exit and enter the same configured polygon zone sequentially.

## Roadmap

- Camera homography calibration for metric speed and distance estimation
- Fine-tuned Indian road dataset weights (auto-rickshaws, e-rickshaws, cattle, mixed encroachments)
- Direct frontend ↔ local Python YOLOv8 + FastAPI backend integration via environment config
- Multi-camera intersection stitching and geographic Leaflet corridor maps once GPS coordinates are attached

## License

MIT
