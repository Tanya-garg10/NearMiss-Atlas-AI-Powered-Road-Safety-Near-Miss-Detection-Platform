# NearMiss Atlas — System Architecture

```
Video Upload / Sample Scene / Live Webcam
                  │
                  ▼
      Frame Extraction (Canvas)
                  │
                  ▼
   Object Detection (COCO-SSD / TF.js)
   [person, motorcycle, bicycle, car, bus, truck]
                  │
                  ▼
 Two-Stage Multi-Object Tracker (ByteTrackLite)
   [IoU + velocity prediction + lost buffer]
                  │
                  ▼
   Potential Conflict Engine (Explainable)
   ├── Foot-point image-coordinate distance
   ├── Relative velocity & convergence (gated TTC)
   ├── Polygon zone crossing sequence (gated PET)
   ├── Sudden heading-change indicator
   └── Cooldown deduplication + plain-text reason
                  │
                  ▼
  Annotated WebM Video + JPEG Evidence Snapshots
                  │
                  ▼
      Express API + SQLite (node:sqlite)
                  │
                  ▼
 React Dashboard · Events · Heatmap · CSV/PDF Reports
```

## Testing Scenarios
1. Normal pedestrian crossing — low-density separation check
2. Motorcycle passing a pedestrian — proximity threshold calibration
3. Pedestrian entering road while motorcycle approaches — converging TTC check
4. Multiple road users moving simultaneously — multi-ID stability check
5. Partial occlusion near stopped bus — two-stage track recovery check
6. Clear / empty roadway — false-positive baseline check

Compare detected timestamps and snapshots manually against source video playback to quantify false positives and missed detections for your specific camera angle and lighting.
