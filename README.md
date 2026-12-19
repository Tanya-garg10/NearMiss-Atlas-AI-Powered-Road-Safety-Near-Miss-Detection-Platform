# NearMiss Atlas

**Detect the danger before the crash.**

NearMiss Atlas is a road safety intelligence platform that analyses recorded road videos, sample road scenes, and live camera feeds to surface potential conflict events between pedestrians and two-wheelers.

---

## Live Architecture (Active Runtime)

Because this workspace runs in a Node.js + Vite container without Python OpenCV/Ultralytics preinstalled, the live interactive application runs **100% real computer vision and persistence** directly on the active stack:

- **Frontend**: React 19, Vite, TypeScript, Tailwind CSS v4, Recharts
- **Real Object Detection**: TensorFlow.js + pretrained **COCO-SSD** (`person`, `motorcycle`, `bicycle`, `car`, `bus`, `truck`) running directly in the browser for uploaded MP4/WebM videos, built-in Indian road sample scenes, and live webcam feeds
- **Multi-Object Tracking**: Two-stage **ByteTrack-inspired** tracker (`src/vision/tracker.ts`) with constant-velocity prediction, occlusion recovery buffer, and trajectory histories
- **Conflict Intelligence Engine**: Explainable risk engine (`src/vision/conflictEngine.ts`) computing uncalibrated image-coordinate proximity, convergence-gated TTC, sequential zone-crossing PET, sudden heading-delta indicators, and plain-language alert reasons
- **Backend & Storage**: Express (`server.ts`) + **Node SQLite** (`data/nearmiss_atlas.sqlite`) storing analysis jobs, conflict events, JPEG frame evidence snapshots, heatmap detection coordinates, polygon conflict zones, and settings
- **Reports**: Real RFC-4180 CSV export (`/api/reports/export/csv`) and downloadable executive PDF export (`jspdf` + `jspdf-autotable`)

## Local Python Reference Backend (`backend/`)

For local CPU/GPU deployment with **Python + FastAPI + Ultralytics YOLOv8 + ByteTrack + OpenCV**, modular backend files are provided in `backend/`:

```
backend/
├── requirements.txt
└── app/
    ├── main.py
    ├── detection/yolo_detector.py
    ├── conflict_engine/analyzer.py
    └── database/db.py
```

### Run the Live Full-Stack Web App
```bash
npm install
npm run dev
# Opens on http://localhost:3000
```

### Run the Optional Local Python Backend
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

---

## Implemented Features vs Planned Extensions

### Implemented (Working Today)
- Landing page with problem/solution, pipeline walkthrough, and honest measurement caveats
- Upload MP4/WebM/MOV video → frame-by-frame COCO-SSD detection → ByteTrack-style ID tracking → conflict detection → playable & downloadable annotated WebM output
- Built-in photorealistic Indian road sample scenes runnable immediately through real COCO-SSD inference
- Live browser webcam mode with real-time bounding boxes, tracking IDs, conflict alerts, session persistence, and graceful permission-error handling
- Explainable Conflict Events explorer with risk/type/zone/search filters, JPEG evidence snapshots, and TTC/PET uncertainty notes
- Interactive video-coordinate Risk Heatmap (clearly separated from geographic maps) with background reference frame selector and zone breakdown
- Interactive polygon Conflict Zone editor persisted in SQLite
- CSV and PDF report export with monocular camera disclaimers
- Real Express + SQLite persistence (`data/nearmiss_atlas.sqlite`) — zero hardcoded analytics

### Planned / Future Scope
- Camera homography calibration for metric speed (km/h) and distance (metres) estimation
- Fine-tuned Indian road dataset weights (auto-rickshaws, e-rickshaws, cattle, mixed encroachments)
- Connecting the frontend directly to the optional local Python YOLOv8 + FastAPI backend endpoint via environment config
- Multi-camera intersection stitching and geographic Leaflet corridor maps once GPS coordinates are attached

---

## Measurement Limitations
1. Single-camera uncalibrated CCTV/dashcam footage cannot yield accurate real-world metres or speeds. All distances are reported in normalised frame-diagonal fraction and pixels.
2. Potential conflict indicators are **not confirmed collisions or true near misses**; human review of stored snapshots and timestamps is required.
3. TTC is reported only when tracked relative velocities show active convergence within a 0.1–10s window; PET is reported only when distinct road users exit and enter the same configured polygon zone sequentially.
