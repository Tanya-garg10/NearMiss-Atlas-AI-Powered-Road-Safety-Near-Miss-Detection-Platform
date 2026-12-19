import type {
  ConflictEventPayload,
  ConflictZone,
  DetectionSettings,
  RiskLevel,
  RoadUserClass,
  TrackedObject,
} from '../types/atlas';

function isTwoWheeler(c: RoadUserClass): boolean {
  return c === 'motorcycle' || c === 'bicycle';
}

function isVulnerablePair(a: RoadUserClass, b: RoadUserClass): boolean {
  return (a === 'person' && isTwoWheeler(b)) || (b === 'person' && isTwoWheeler(a));
}

function isPedestrianVehiclePair(a: RoadUserClass, b: RoadUserClass): boolean {
  return (
    (a === 'person' && b !== 'person') ||
    (b === 'person' && a !== 'person')
  );
}

function formatClassName(c: RoadUserClass): string {
  if (c === 'person') return 'Pedestrian';
  return c.charAt(0).toUpperCase() + c.slice(1);
}

interface ZoneExitRecord {
  trackId: number;
  className: RoadUserClass;
  exitTimeSec: number;
  point: { x: number; y: number };
}

export interface ConflictAnalysisResult {
  events: ConflictEventPayload[];
  activePairs: Array<{
    a: TrackedObject;
    b: TrackedObject;
    riskLevel: RiskLevel;
    distanceNorm: number;
  }>;
}

/**
 * Explainable Potential Conflict Detection Engine.
 * IMPORTANT: All distances are uncalibrated monocular image coordinates.
 * TTC is emitted only when relative velocity indicates active convergence along a reliable horizon.
 * PET is emitted only when two distinct road users cross the same configured polygon zone sequentially.
 */
export class ConflictEngine {
  private cooldownMap: Map<string, number> = new Map();
  private prevTrackZones: Map<number, Set<string>> = new Map();
  private zoneExitHistory: Map<string, ZoneExitRecord[]> = new Map();
  private eventSeq = 0;

  public reset(): void {
    this.cooldownMap.clear();
    this.prevTrackZones.clear();
    this.zoneExitHistory.clear();
    this.eventSeq = 0;
  }

  public analyzeFrame(
    tracks: TrackedObject[],
    zones: ConflictZone[],
    settings: DetectionSettings,
    jobId: string,
    timestampSec: number,
    frameWidth: number,
    frameHeight: number,
    isStaticSingleFrame = false
  ): ConflictAnalysisResult {
    const safeW = Math.max(1, frameWidth);
    const safeH = Math.max(1, frameHeight);
    const diag = Math.hypot(safeW, safeH);
    const events: ConflictEventPayload[] = [];
    const activePairs: ConflictAnalysisResult['activePairs'] = [];

    // Update zone-exit history for Post-Encroachment Time (PET)
    const activeTrackIds = new Set(tracks.map((t) => t.trackId));
    for (const [trackId, prevZones] of this.prevTrackZones.entries()) {
      if (!activeTrackIds.has(trackId)) {
        this.prevTrackZones.delete(trackId);
      } else {
        const current = tracks.find((t) => t.trackId === trackId)!;
        const currSet = new Set(current.zoneIds);
        for (const zId of prevZones) {
          if (!currSet.has(zId)) {
            const list = this.zoneExitHistory.get(zId) || [];
            list.push({
              trackId: current.trackId,
              className: current.className,
              exitTimeSec: timestampSec,
              point: current.footPointNorm,
            });
            // Retain only recent exits within 8 seconds
            this.zoneExitHistory.set(
              zId,
              list.filter((r) => timestampSec - r.exitTimeSec <= 8.0)
            );
          }
        }
        this.prevTrackZones.set(trackId, currSet);
      }
    }
    for (const tr of tracks) {
      if (!this.prevTrackZones.has(tr.trackId)) {
        this.prevTrackZones.set(tr.trackId, new Set(tr.zoneIds));
      }
    }

    const activeZonesMap = new Map(zones.filter((z) => z.isActive).map((z) => [z.id, z]));

    for (let i = 0; i < tracks.length; i++) {
      for (let j = i + 1; j < tracks.length; j++) {
        const a = tracks[i];
        const b = tracks[j];

        // Prioritize pedestrian-vehicle and two-wheeler interactions; skip distant car-car noise
        const pedTwo = isVulnerablePair(a.className, b.className);
        const pedVeh = isPedestrianVehiclePair(a.className, b.className);
        const twoWheelerVeh =
          (isTwoWheeler(a.className) && b.className !== 'person') ||
          (isTwoWheeler(b.className) && a.className !== 'person');

        if (!pedVeh && !twoWheelerVeh) continue;

        // Ground-plane proxy distance using bbox bottom-center foot points in image coordinates
        const dx = a.footPoint.x - b.footPoint.x;
        const dy = a.footPoint.y - b.footPoint.y;
        const distPx = Math.hypot(dx, dy);
        const distNorm = distPx / diag;

        // Shared or touched active conflict zone
        const sharedZoneId =
          a.zoneIds.find((id) => b.zoneIds.includes(id)) ||
          a.zoneIds[0] ||
          b.zoneIds[0] ||
          null;
        const sharedZone = sharedZoneId ? activeZonesMap.get(sharedZoneId) || null : null;

        if (settings.enableZoneFiltering && !sharedZone) {
          continue;
        }

        // Compute effective proximity cutoff (slightly stricter for vulnerable pedestrian ↔ two-wheeler)
        const pairWeight = pedTwo ? 1.15 : pedVeh ? 1.0 : 0.85;
        const highThresh = settings.highRiskDistanceNorm * pairWeight;
        const medThresh = settings.mediumRiskDistanceNorm * pairWeight;
        const lowThresh = settings.lowRiskDistanceNorm * pairWeight;

        if (distNorm > lowThresh) continue;

        // Evaluate relative motion and convergence for TTC eligibility
        let closingSpeedPx = 0;
        let ttcSec: number | null = null;
        let ttcValid = false;
        let ttcNote = isStaticSingleFrame
          ? 'Unavailable on single frame (requires multi-frame trajectory).'
          : 'Not computed: tracks lack reliable converging motion.';

        const rvx = a.velocityPx.vx - b.velocityPx.vx;
        const rvy = a.velocityPx.vy - b.velocityPx.vy;
        const relSpeed = Math.hypot(rvx, rvy);

        if (!isStaticSingleFrame && a.framesSeen >= 2 && b.framesSeen >= 2 && distPx > 1) {
          // Negative dot product means distance is decreasing (closing)
          const unitX = dx / distPx;
          const unitY = dy / distPx;
          closingSpeedPx = -(rvx * unitX + rvy * unitY);

          if (closingSpeedPx > 14 && relSpeed > 18) {
            const rawTtc = distPx / closingSpeedPx;
            if (rawTtc >= 0.1 && rawTtc <= 10.0) {
              ttcSec = rawTtc;
              ttcValid = true;
              ttcNote =
                'Image-plane estimate assuming constant velocity in an uncalibrated view; verify manually.';
            } else {
              ttcNote = 'Relative motion outside reliable 0.1–10s estimation window.';
            }
          } else if (closingSpeedPx <= 0) {
            ttcNote = 'Objects appear stationary or moving apart in image coordinates.';
          } else {
            ttcNote = 'Low relative closing speed; TTC omitted to avoid misleading values.';
          }
        }

        // Evaluate Post-Encroachment Time (PET) inside shared conflict zone
        let petSec: number | null = null;
        let petValid = false;
        let petNote = sharedZone
          ? 'No prior sequential exit recorded in this zone within 8s.'
          : 'Not applicable: interaction occurred outside a configured conflict zone.';

        if (!isStaticSingleFrame && sharedZone) {
          const exits = this.zoneExitHistory.get(sharedZone.id) || [];
          const otherExit = [...exits]
            .reverse()
            .find((r) => r.trackId !== a.trackId && r.trackId !== b.trackId && timestampSec - r.exitTimeSec >= 0.15);
          if (otherExit) {
            const delta = timestampSec - otherExit.exitTimeSec;
            if (delta >= 0.15 && delta <= 6.0) {
              petSec = delta;
              petValid = true;
              petNote = `Sequential entry into "${sharedZone.name}" after ${formatClassName(otherExit.className)} #${otherExit.trackId} exited (uncalibrated zone boundary).`;
            }
          }
        }

        // Sudden heading-change indicator
        const suddenManeuver = a.headingDeltaDeg >= 32 || b.headingDeltaDeg >= 32;

        // Classify explainable risk level
        let riskLevel: RiskLevel = 'low';
        if (
          distNorm <= highThresh ||
          (ttcValid && ttcSec !== null && ttcSec <= 1.8 && pedTwo) ||
          (petValid && petSec !== null && petSec <= 1.5 && pedVeh)
        ) {
          riskLevel = 'high';
        } else if (
          distNorm <= medThresh ||
          (ttcValid && ttcSec !== null && ttcSec <= 3.2) ||
          (pedTwo && suddenManeuver) ||
          (sharedZone && pedTwo)
        ) {
          riskLevel = 'medium';
        } else {
          riskLevel = 'low';
        }

        activePairs.push({ a, b, riskLevel, distanceNorm: distNorm });

        // Per-pair cooldown deduplication
        const pairKey = [Math.min(a.trackId, b.trackId), Math.max(a.trackId, b.trackId)].join(':');
        const lastAlert = this.cooldownMap.get(pairKey);
        if (lastAlert !== undefined && timestampSec - lastAlert < settings.alertCooldownSec) {
          continue;
        }
        this.cooldownMap.set(pairKey, timestampSec);

        // Compose clear human-readable explanation
        const reasons: string[] = [];
        if (pedTwo) {
          reasons.push(
            `Vulnerable interaction between ${formatClassName(a.className)} #${a.trackId} and ${formatClassName(b.className)} #${b.trackId}.`
          );
        } else {
          reasons.push(
            `${formatClassName(a.className)} #${a.trackId} and ${formatClassName(b.className)} #${b.trackId} came into close image-coordinate proximity.`
          );
        }
        reasons.push(
          `Estimated separation is ${(distNorm * 100).toFixed(1)}% of frame diagonal (${Math.round(distPx)} px).`
        );
        if (sharedZone) {
          reasons.push(`Observed inside configured zone "${sharedZone.name}".`);
        }
        if (ttcValid && ttcSec !== null) {
          reasons.push(`Relative paths are converging (image-plane TTC approx. ${ttcSec.toFixed(1)}s).`);
        }
        if (petValid && petSec !== null) {
          reasons.push(`Sequential zone occupancy gap (PET) approx. ${petSec.toFixed(1)}s.`);
        }
        if (suddenManeuver) {
          reasons.push('Sudden change in tracked heading detected.');
        }

        const midXNorm = (a.footPointNorm.x + b.footPointNorm.x) / 2;
        const midYNorm = (a.footPointNorm.y + b.footPointNorm.y) / 2;
        this.eventSeq += 1;
        const eventId = `evt-${jobId.slice(-6)}-${String(this.eventSeq).padStart(3, '0')}`;

        events.push({
          id: eventId,
          jobId,
          timestampSec,
          riskLevel,
          primaryClass: a.className,
          secondaryClass: b.className,
          primaryTrackId: a.trackId,
          secondaryTrackId: b.trackId,
          minDistanceNorm: Number(distNorm.toFixed(4)),
          minDistancePx: Math.round(distPx),
          ttcSec: ttcSec !== null ? Number(ttcSec.toFixed(2)) : null,
          ttcValid,
          ttcNote,
          petSec: petSec !== null ? Number(petSec.toFixed(2)) : null,
          petValid,
          petNote,
          zoneId: sharedZone ? sharedZone.id : null,
          zoneName: sharedZone ? sharedZone.name : null,
          centerXNorm: Number(midXNorm.toFixed(4)),
          centerYNorm: Number(midYNorm.toFixed(4)),
          reason: reasons.join(' '),
        });
      }
    }

    return { events, activePairs };
  }
}
