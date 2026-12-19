from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple


@dataclass
class TrackState:
    track_id: int
    class_name: str
    foot_px: Tuple[float, float]
    foot_norm: Tuple[float, float]
    velocity_px: Tuple[float, float] = (0.0, 0.0)
    last_time_sec: float = 0.0
    frames_seen: int = 1
    history: List[Tuple[float, float, float]] = field(default_factory=list)


def point_in_polygon(pt: Tuple[float, float], polygon: List[Tuple[float, float]]) -> bool:
    if len(polygon) < 3:
        return False
    x, y = pt
    inside = False
    j = len(polygon) - 1
    for i in range(len(polygon)):
        xi, yi = polygon[i]
        xj, yj = polygon[j]
        intersect = ((yi > y) != (yj > y)) and (x < (xj - xi) * (y - yi) / (yj - yi + 1e-9) + xi)
        if intersect:
            inside = not inside
        j = i
    return inside


class ConflictAnalyzer:
    """
    Explainable potential conflict detection engine for uncalibrated monocular video.
    - Reports image-coordinate distances (normalised diagonal + pixels).
    - Emits TTC only when converging relative motion is reliable.
    - Emits PET only when distinct road users exit/enter the same polygon zone sequentially.
    """

    def __init__(
        self,
        high_norm: float = 0.08,
        med_norm: float = 0.14,
        low_norm: float = 0.22,
        cooldown_sec: float = 2.0,
    ) -> None:
        self.high_norm = high_norm
        self.med_norm = med_norm
        self.low_norm = low_norm
        self.cooldown_sec = cooldown_sec
        self.tracks: Dict[int, TrackState] = {}
        self.cooldowns: Dict[Tuple[int, int], float] = {}
        self.zone_exits: Dict[str, List[Tuple[int, str, float]]] = {}
        self.prev_zones: Dict[int, set[str]] = {}

    def update_tracks(
        self, detections: List[dict], t_sec: float, width: int, height: int
    ) -> List[TrackState]:
        active: List[TrackState] = []
        for det in detections:
            tid = int(det["track_id"])
            x1, y1, x2, y2 = det["bbox"]
            foot_px = ((x1 + x2) / 2.0, float(y2))
            foot_norm = (foot_px[0] / max(1, width), foot_px[1] / max(1, height))
            prev = self.tracks.get(tid)
            if prev is None:
                state = TrackState(
                    track_id=tid,
                    class_name=det["class_name"],
                    foot_px=foot_px,
                    foot_norm=foot_norm,
                    last_time_sec=t_sec,
                    history=[(foot_norm[0], foot_norm[1], t_sec)],
                )
                self.tracks[tid] = state
            else:
                dt = max(0.04, t_sec - prev.last_time_sec)
                vx = 0.45 * ((foot_px[0] - prev.foot_px[0]) / dt) + 0.55 * prev.velocity_px[0]
                vy = 0.45 * ((foot_px[1] - prev.foot_px[1]) / dt) + 0.55 * prev.velocity_px[1]
                prev.foot_px = foot_px
                prev.foot_norm = foot_norm
                prev.velocity_px = (vx, vy)
                prev.last_time_sec = t_sec
                prev.frames_seen += 1
                prev.history.append((foot_norm[0], foot_norm[1], t_sec))
                prev.history = prev.history[-30:]
                state = prev
            active.append(state)
        return active

    def analyze_frame(
        self,
        active: List[TrackState],
        zones: List[dict],
        t_sec: float,
        width: int,
        height: int,
    ) -> List[dict]:
        diag = math.hypot(max(1, width), max(1, height))
        events: List[dict] = []

        # Track zone exits for PET
        track_zone_map: Dict[int, List[dict]] = {}
        for tr in active:
            curr_zones = [
                z for z in zones if z.get("is_active", True) and point_in_polygon(tr.foot_norm, z["points"])
            ]
            track_zone_map[tr.track_id] = curr_zones
            curr_ids = {z["id"] for z in curr_zones}
            prev_ids = self.prev_zones.get(tr.track_id, set())
            for exited in prev_ids - curr_ids:
                self.zone_exits.setdefault(exited, []).append((tr.track_id, tr.class_name, t_sec))
                self.zone_exits[exited] = [r for r in self.zone_exits[exited] if t_sec - r[2] <= 8.0]
            self.prev_zones[tr.track_id] = curr_ids

        for i in range(len(active)):
            for j in range(i + 1, len(active)):
                a, b = active[i], active[j]
                is_ped_two = {a.class_name, b.class_name}.intersection({"person"}) and {
                    a.class_name,
                    b.class_name,
                }.intersection({"motorcycle", "bicycle"})
                is_ped_veh = ("person" in (a.class_name, b.class_name)) and a.class_name != b.class_name
                if not is_ped_veh and not is_ped_two:
                    continue

                dx = a.foot_px[0] - b.foot_px[0]
                dy = a.foot_px[1] - b.foot_px[1]
                dist_px = math.hypot(dx, dy)
                dist_norm = dist_px / diag
                weight = 1.15 if is_ped_two else 1.0
                if dist_norm > self.low_norm * weight:
                    continue

                pair_key = (min(a.track_id, b.track_id), max(a.track_id, b.track_id))
                if t_sec - self.cooldowns.get(pair_key, -999.0) < self.cooldown_sec:
                    continue

                # Gated TTC estimate
                ttc_sec: Optional[float] = None
                ttc_valid = False
                ttc_note = "Insufficient converging relative motion in image coordinates."
                if a.frames_seen >= 2 and b.frames_seen >= 2 and dist_px > 1.0:
                    rvx = a.velocity_px[0] - b.velocity_px[0]
                    rvy = a.velocity_px[1] - b.velocity_px[1]
                    closing = -((rvx * dx + rvy * dy) / dist_px)
                    if closing > 14.0 and math.hypot(rvx, rvy) > 18.0:
                        est = dist_px / closing
                        if 0.1 <= est <= 10.0:
                            ttc_sec = round(est, 2)
                            ttc_valid = True
                            ttc_note = "Uncalibrated image-plane estimate assuming constant velocity."

                # Shared zone & gated PET estimate
                shared_zones = track_zone_map[a.track_id] or track_zone_map[b.track_id]
                zone = shared_zones[0] if shared_zones else None
                pet_sec: Optional[float] = None
                pet_valid = False
                pet_note = "Outside configured conflict zone."
                if zone:
                    exits = self.zone_exits.get(zone["id"], [])
                    prior = [r for r in reversed(exits) if r[0] not in (a.track_id, b.track_id) and t_sec - r[2] >= 0.15]
                    if prior:
                        delta = t_sec - prior[0][2]
                        if 0.15 <= delta <= 6.0:
                            pet_sec = round(delta, 2)
                            pet_valid = True
                            pet_note = f"Sequential crossing inside '{zone['name']}' (uncalibrated boundary)."
                    else:
                        pet_note = "No sequential exit recorded in this zone within 8s."

                if dist_norm <= self.high_norm * weight or (ttc_valid and ttc_sec is not None and ttc_sec <= 1.8 and is_ped_two):
                    risk = "high"
                elif dist_norm <= self.med_norm * weight or (ttc_valid and ttc_sec is not None and ttc_sec <= 3.2):
                    risk = "medium"
                else:
                    risk = "low"

                self.cooldowns[pair_key] = t_sec
                events.append(
                    {
                        "timestamp_sec": round(t_sec, 2),
                        "risk_level": risk,
                        "primary_class": a.class_name,
                        "secondary_class": b.class_name,
                        "primary_track_id": a.track_id,
                        "secondary_track_id": b.track_id,
                        "min_distance_norm": round(dist_norm, 4),
                        "min_distance_px": int(round(dist_px)),
                        "ttc_sec": ttc_sec,
                        "ttc_valid": ttc_valid,
                        "ttc_note": ttc_note,
                        "pet_sec": pet_sec,
                        "pet_valid": pet_valid,
                        "pet_note": pet_note,
                        "zone_id": zone["id"] if zone else None,
                        "zone_name": zone["name"] if zone else None,
                        "center_x_norm": round((a.foot_norm[0] + b.foot_norm[0]) / 2.0, 4),
                        "center_y_norm": round((a.foot_norm[1] + b.foot_norm[1]) / 2.0, 4),
                        "reason": (
                            f"{a.class_name.title()} #{a.track_id} and {b.class_name.title()} #{b.track_id} "
                            f"reached {dist_norm * 100:.1f}% frame-diagonal separation ({int(round(dist_px))} px)."
                        ),
                    }
                )
        return events
