export type RoadUserClass =
  | 'person'
  | 'motorcycle'
  | 'bicycle'
  | 'car'
  | 'bus'
  | 'truck';

export type RiskLevel = 'low' | 'medium' | 'high';

export type AnalysisSourceType = 'video_upload' | 'live_camera' | 'sample_scene';

export interface NormalizedPoint {
  x: number; // 0..1 relative to frame width
  y: number; // 0..1 relative to frame height
}

export interface ConflictZone {
  id: string;
  name: string;
  description: string;
  points: NormalizedPoint[];
  isActive: boolean;
  createdAt: string;
}

export interface DetectionSettings {
  confidenceThreshold: number; // 0.15 - 0.90
  samplingFps: number; // 1 - 12
  lowRiskDistanceNorm: number; // normalized frame diagonal fraction
  mediumRiskDistanceNorm: number;
  highRiskDistanceNorm: number;
  alertCooldownSec: number;
  maxLostFrames: number;
  enableZoneFiltering: boolean;
  modelVariant: 'lite_mobilenet_v2' | 'mobilenet_v2';
}

export const DEFAULT_SETTINGS: DetectionSettings = {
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

export interface DetectionBox {
  x: number; // px in frame coordinates
  y: number;
  w: number;
  h: number;
  className: RoadUserClass;
  confidence: number;
}

export interface TrackedObject {
  trackId: number;
  className: RoadUserClass;
  confidence: number;
  bbox: { x: number; y: number; w: number; h: number };
  center: { x: number; y: number }; // px
  centerNorm: NormalizedPoint;
  footPoint: { x: number; y: number }; // bottom-center px (road plane proxy)
  footPointNorm: NormalizedPoint;
  velocityPx: { vx: number; vy: number }; // px / sec
  speedNormPerSec: number;
  headingRad: number;
  prevHeadingRad: number | null;
  headingDeltaDeg: number;
  framesSeen: number;
  framesLost: number;
  lastSeenSec: number;
  history: Array<{ x: number; y: number; t: number }>; // normalized foot points
  zoneIds: string[];
}

export interface ConflictEventPayload {
  id: string;
  jobId: string;
  timestampSec: number;
  riskLevel: RiskLevel;
  primaryClass: RoadUserClass;
  secondaryClass: RoadUserClass;
  primaryTrackId: number;
  secondaryTrackId: number;
  minDistanceNorm: number;
  minDistancePx: number;
  ttcSec: number | null;
  ttcValid: boolean;
  ttcNote: string;
  petSec: number | null;
  petValid: boolean;
  petNote: string;
  zoneId: string | null;
  zoneName: string | null;
  centerXNorm: number;
  centerYNorm: number;
  reason: string;
  snapshotDataUrl?: string; // sent on upload, converted to file on server
}

export interface ConflictEvent extends Omit<ConflictEventPayload, 'snapshotDataUrl'> {
  snapshotUrl: string | null;
  createdAt: string;
  jobFilename?: string;
  sourceType?: AnalysisSourceType;
}

export interface DetectionHeatPoint {
  xNorm: number;
  yNorm: number;
  className: RoadUserClass;
  weight: number;
  riskLevel?: RiskLevel | null;
}

export interface AnalysisJob {
  id: string;
  sourceType: AnalysisSourceType;
  filename: string;
  durationSec: number;
  width: number;
  height: number;
  framesProcessed: number;
  avgFps: number;
  engineLabel: string;
  status: 'processing' | 'completed' | 'failed';
  totalTrackedUsers: number;
  classCounts: Record<RoadUserClass, number>;
  eventCount: number;
  highRiskCount: number;
  mediumRiskCount: number;
  lowRiskCount: number;
  notes: string;
  referenceFrameUrl: string | null;
  createdAt: string;
}

export interface DashboardSummary {
  totalJobs: number;
  totalTrackedUsers: number;
  totalEvents: number;
  riskDistribution: {
    low: number;
    medium: number;
    high: number;
  };
  pedestrianEvents: number;
  twoWheelerEvents: number;
  pedTwoWheelerEvents: number;
  classTotals: Record<RoadUserClass, number>;
  timeline: Array<{
    date: string;
    label: string;
    low: number;
    medium: number;
    high: number;
    total: number;
  }>;
  recentJobs: AnalysisJob[];
  recentEvents: ConflictEvent[];
}

export interface HeatmapResponse {
  points: Array<{
    xNorm: number;
    yNorm: number;
    className: string;
    weight: number;
    riskLevel: string | null;
    jobId: string;
  }>;
  eventLocations: Array<{
    id: string;
    xNorm: number;
    yNorm: number;
    riskLevel: RiskLevel;
    primaryClass: RoadUserClass;
    secondaryClass: RoadUserClass;
    timestampSec: number;
    zoneName: string | null;
    reason: string;
  }>;
  zoneStats: Array<{
    zoneId: string;
    zoneName: string;
    eventCount: number;
    highCount: number;
    mediumCount: number;
    lowCount: number;
  }>;
  referenceFrames: Array<{
    jobId: string;
    filename: string;
    url: string;
    createdAt: string;
  }>;
}

export interface SampleScene {
  id: string;
  title: string;
  scenario: string;
  description: string;
  imageUrl: string;
  defaultZoneName: string;
}
