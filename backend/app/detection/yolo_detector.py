from __future__ import annotations

from dataclasses import dataclass
from typing import List

import numpy as np

# COCO class IDs relevant to road-safety conflict monitoring
ROAD_USER_CLASSES = {
    0: "person",
    1: "bicycle",
    2: "car",
    3: "motorcycle",
    5: "bus",
    7: "truck",
}


@dataclass
class Detection:
    x1: float
    y1: float
    x2: float
    y2: float
    class_name: str
    confidence: float


class YOLODetector:
    """Wrapper around Ultralytics YOLOv8 pretrained weights for road users."""

    def __init__(self, weights_path: str = "yolov8n.pt", conf_threshold: float = 0.35) -> None:
        from ultralytics import YOLO  # lazy import so module loads cleanly before install

        self.model = YOLO(weights_path)
        self.conf_threshold = conf_threshold

    def detect_and_track(self, frame: np.ndarray, tracker_cfg: str = "bytetrack.yaml") -> List[dict]:
        """Run YOLO detection paired with ByteTrack multi-object tracking on a single BGR frame."""
        results = self.model.track(
            source=frame,
            persist=True,
            tracker=tracker_cfg,
            conf=self.conf_threshold,
            classes=list(ROAD_USER_CLASSES.keys()),
            verbose=False,
        )
        tracks: List[dict] = []
        if not results or results[0].boxes is None:
            return tracks

        boxes = results[0].boxes
        xyxy = boxes.xyxy.cpu().numpy()
        confs = boxes.conf.cpu().numpy()
        clss = boxes.cls.cpu().numpy()
        ids = boxes.id.cpu().numpy() if boxes.id is not None else [None] * len(xyxy)

        for (x1, y1, x2, y2), conf, cls_id, track_id in zip(xyxy, confs, clss, ids):
            cls_name = ROAD_USER_CLASSES.get(int(cls_id))
            if cls_name is None or track_id is None:
                continue
            tracks.append(
                {
                    "track_id": int(track_id),
                    "class_name": cls_name,
                    "confidence": float(conf),
                    "bbox": [float(x1), float(y1), float(x2), float(y2)],
                }
            )
        return tracks
