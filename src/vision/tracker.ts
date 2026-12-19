import type { ConflictZone, DetectionBox, NormalizedPoint, RoadUserClass, TrackedObject } from '../types/atlas';

function computeIoU(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number }
): number {
  const ax2 = a.x + a.w;
  const ay2 = a.y + a.h;
  const bx2 = b.x + b.w;
  const by2 = b.y + b.h;

  const ix1 = Math.max(a.x, b.x);
  const iy1 = Math.max(a.y, b.y);
  const ix2 = Math.min(ax2, bx2);
  const iy2 = Math.min(ay2, by2);

  const iw = Math.max(0, ix2 - ix1);
  const ih = Math.max(0, iy2 - iy1);
  const inter = iw * ih;
  const union = a.w * a.h + b.w * b.h - inter;
  return union <= 0 ? 0 : inter / union;
}

export function pointInPolygon(point: NormalizedPoint, polygon: NormalizedPoint[]): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;

    const intersect =
      yi > point.y !== yj > point.y &&
      point.x < ((xj - xi) * (point.y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

interface InternalTrack {
  trackId: number;
  className: RoadUserClass;
  confidence: number;
  bbox: { x: number; y: number; w: number; h: number };
  predictedBbox: { x: number; y: number; w: number; h: number };
  center: { x: number; y: number };
  footPoint: { x: number; y: number };
  velocityPx: { vx: number; vy: number };
  headingRad: number;
  prevHeadingRad: number | null;
  headingDeltaDeg: number;
  framesSeen: number;
  framesLost: number;
  lastSeenSec: number;
  history: Array<{ x: number; y: number; t: number }>;
  zoneIds: string[];
}

/**
 * ByteTrack-inspired two-stage multi-object tracker.
 * Stage 1: associates high-confidence detections with active/lost tracks using IoU + class compatibility.
 * Stage 2: associates lower-confidence detections with remaining unmatched tracks to survive partial occlusions.
 */
export class ByteTrackLite {
  private nextId = 1;
  private tracks: Map<number, InternalTrack> = new Map();
  private seenUniqueIds: Map<number, RoadUserClass> = new Map();

  public reset(): void {
    this.nextId = 1;
    this.tracks.clear();
    this.seenUniqueIds.clear();
  }

  public getUniqueCounts(): { total: number; classCounts: Record<RoadUserClass, number> } {
    const classCounts: Record<RoadUserClass, number> = {
      person: 0,
      motorcycle: 0,
      bicycle: 0,
      car: 0,
      bus: 0,
      truck: 0,
    };
    for (const cls of this.seenUniqueIds.values()) {
      classCounts[cls] = (classCounts[cls] || 0) + 1;
    }
    return {
      total: this.seenUniqueIds.size,
      classCounts,
    };
  }

  public update(
    detections: DetectionBox[],
    timestampSec: number,
    frameWidth: number,
    frameHeight: number,
    options: {
      highThresh: number;
      lowThresh?: number;
      maxLostFrames: number;
      iouThresh?: number;
      zones: ConflictZone[];
    }
  ): TrackedObject[] {
    const lowThresh = options.lowThresh ?? Math.max(0.15, options.highThresh * 0.55);
    const iouThresh = options.iouThresh ?? 0.22;
    const safeW = Math.max(1, frameWidth);
    const safeH = Math.max(1, frameHeight);
    const diag = Math.hypot(safeW, safeH);

    // 1. Predict next bounding box position for each existing track
    for (const tr of this.tracks.values()) {
      const dt = Math.max(0, Math.min(1.0, timestampSec - tr.lastSeenSec));
      tr.predictedBbox = {
        x: tr.bbox.x + tr.velocityPx.vx * dt,
        y: tr.bbox.y + tr.velocityPx.vy * dt,
        w: tr.bbox.w,
        h: tr.bbox.h,
      };
    }

    const highDets = detections.filter((d) => d.confidence >= options.highThresh);
    const lowDets = detections.filter((d) => d.confidence >= lowThresh && d.confidence < options.highThresh);

    const matchedTrackIds = new Set<number>();
    const matchedHighIdx = new Set<number>();
    const trackList = Array.from(this.tracks.values());

    // Helper for greedy best-match IoU assignment
    const associate = (candidates: DetectionBox[], usedDetIdx: Set<number>, minIou: number) => {
      const pairs: Array<{ trackId: number; detIdx: number; score: number }> = [];
      for (const tr of trackList) {
        if (matchedTrackIds.has(tr.trackId)) continue;
        for (let i = 0; i < candidates.length; i++) {
          if (usedDetIdx.has(i)) continue;
          const det = candidates[i];
          if (det.className !== tr.className) continue;
          const iou = computeIoU(tr.predictedBbox, det);
          if (iou >= minIou) {
            pairs.push({ trackId: tr.trackId, detIdx: i, score: iou });
          } else {
            // Distance-gated fallback for fast-moving two-wheelers across sampled frames
            const trCx = tr.predictedBbox.x + tr.predictedBbox.w / 2;
            const trCy = tr.predictedBbox.y + tr.predictedBbox.h / 2;
            const dCx = det.x + det.w / 2;
            const dCy = det.y + det.h / 2;
            const normDist = Math.hypot(trCx - dCx, trCy - dCy) / diag;
            if (normDist < 0.085) {
              pairs.push({ trackId: tr.trackId, detIdx: i, score: 0.2 - normDist });
            }
          }
        }
      }
      pairs.sort((a, b) => b.score - a.score);
      for (const p of pairs) {
        if (matchedTrackIds.has(p.trackId) || usedDetIdx.has(p.detIdx)) continue;
        matchedTrackIds.add(p.trackId);
        usedDetIdx.add(p.detIdx);
        const tr = this.tracks.get(p.trackId);
        if (tr) {
          this.updateTrack(tr, candidates[p.detIdx], timestampSec, safeW, safeH, options.zones);
        }
      }
    };

    // Stage 1: High-confidence detections
    associate(highDets, matchedHighIdx, iouThresh);

    // Stage 2: Low-confidence detections recover occluded tracks (never spawn new tracks)
    const matchedLowIdx = new Set<number>();
    associate(lowDets, matchedLowIdx, Math.max(0.16, iouThresh - 0.06));

    // Mark unmatched tracks as lost and purge expired tracks
    for (const [id, tr] of this.tracks.entries()) {
      if (!matchedTrackIds.has(id)) {
        tr.framesLost += 1;
        if (tr.framesLost > options.maxLostFrames) {
          this.tracks.delete(id);
        }
      }
    }

    // Spawn new tracks only from unmatched high-confidence detections
    for (let i = 0; i < highDets.length; i++) {
      if (matchedHighIdx.has(i)) continue;
      const det = highDets[i];
      const id = this.nextId++;
      const center = { x: det.x + det.w / 2, y: det.y + det.h / 2 };
      const footPoint = { x: det.x + det.w / 2, y: det.y + det.h };
      const footNorm = { x: footPoint.x / safeW, y: footPoint.y / safeH };
      const zoneIds = options.zones
        .filter((z) => z.isActive && pointInPolygon(footNorm, z.points))
        .map((z) => z.id);

      const newTrack: InternalTrack = {
        trackId: id,
        className: det.className,
        confidence: det.confidence,
        bbox: { x: det.x, y: det.y, w: det.w, h: det.h },
        predictedBbox: { x: det.x, y: det.y, w: det.w, h: det.h },
        center,
        footPoint,
        velocityPx: { vx: 0, vy: 0 },
        headingRad: 0,
        prevHeadingRad: null,
        headingDeltaDeg: 0,
        framesSeen: 1,
        framesLost: 0,
        lastSeenSec: timestampSec,
        history: [{ x: footNorm.x, y: footNorm.y, t: timestampSec }],
        zoneIds,
      };
      this.tracks.set(id, newTrack);
      this.seenUniqueIds.set(id, det.className);
    }

    // Emit currently visible active tracks
    const outputs: TrackedObject[] = [];
    for (const tr of this.tracks.values()) {
      if (tr.framesLost > 0) continue;
      const speedPx = Math.hypot(tr.velocityPx.vx, tr.velocityPx.vy);
      outputs.push({
        trackId: tr.trackId,
        className: tr.className,
        confidence: tr.confidence,
        bbox: tr.bbox,
        center: tr.center,
        centerNorm: { x: tr.center.x / safeW, y: tr.center.y / safeH },
        footPoint: tr.footPoint,
        footPointNorm: { x: tr.footPoint.x / safeW, y: tr.footPoint.y / safeH },
        velocityPx: tr.velocityPx,
        speedNormPerSec: speedPx / diag,
        headingRad: tr.headingRad,
        prevHeadingRad: tr.prevHeadingRad,
        headingDeltaDeg: tr.headingDeltaDeg,
        framesSeen: tr.framesSeen,
        framesLost: tr.framesLost,
        lastSeenSec: tr.lastSeenSec,
        history: tr.history,
        zoneIds: tr.zoneIds,
      });
    }
    return outputs;
  }

  private updateTrack(
    tr: InternalTrack,
    det: DetectionBox,
    timestampSec: number,
    safeW: number,
    safeH: number,
    zones: ConflictZone[]
  ): void {
    const dt = Math.max(0.05, timestampSec - tr.lastSeenSec);
    const nextFoot = { x: det.x + det.w / 2, y: det.y + det.h };
    const instVx = (nextFoot.x - tr.footPoint.x) / dt;
    const instVy = (nextFoot.y - tr.footPoint.y) / dt;

    // Exponential smoothing to dampen detector bounding-box jitter
    const alpha = 0.45;
    const vx = alpha * instVx + (1 - alpha) * tr.velocityPx.vx;
    const vy = alpha * instVy + (1 - alpha) * tr.velocityPx.vy;
    const speed = Math.hypot(vx, vy);

    if (speed > 4) {
      const nextHeading = Math.atan2(vy, vx);
      if (tr.prevHeadingRad !== null) {
        let diff = Math.abs(nextHeading - tr.headingRad);
        if (diff > Math.PI) diff = 2 * Math.PI - diff;
        tr.headingDeltaDeg = (diff * 180) / Math.PI;
      }
      tr.prevHeadingRad = tr.headingRad;
      tr.headingRad = nextHeading;
    } else {
      tr.headingDeltaDeg = 0;
    }

    const footNorm = { x: nextFoot.x / safeW, y: nextFoot.y / safeH };
    tr.bbox = { x: det.x, y: det.y, w: det.w, h: det.h };
    tr.center = { x: det.x + det.w / 2, y: det.y + det.h / 2 };
    tr.footPoint = nextFoot;
    tr.velocityPx = { vx, vy };
    tr.confidence = det.confidence;
    tr.framesSeen += 1;
    tr.framesLost = 0;
    tr.lastSeenSec = timestampSec;
    tr.history.push({ x: footNorm.x, y: footNorm.y, t: timestampSec });
    if (tr.history.length > 28) {
      tr.history.shift();
    }
    tr.zoneIds = zones
      .filter((z) => z.isActive && pointInPolygon(footNorm, z.points))
      .map((z) => z.id);
  }
}
