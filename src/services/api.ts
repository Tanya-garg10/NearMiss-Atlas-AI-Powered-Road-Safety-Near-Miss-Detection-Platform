import type {
  AnalysisJob,
  ConflictEvent,
  ConflictEventPayload,
  ConflictZone,
  DashboardSummary,
  DetectionHeatPoint,
  DetectionSettings,
  HeatmapResponse,
  RoadUserClass,
} from '../types/atlas';

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody?.error) msg = errBody.error;
    } catch {
      // ignore non-json error body
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getHealth: () =>
    fetchJson<{
      status: string;
      service: string;
      database: string;
      inferenceRuntime: string;
      pythonReferenceBackend: string;
    }>('/api/health'),

  getDashboard: () => fetchJson<DashboardSummary>('/api/dashboard'),

  getJobs: () => fetchJson<AnalysisJob[]>('/api/jobs'),

  getJobDetail: (id: string) =>
    fetchJson<{ job: AnalysisJob; events: ConflictEvent[] }>(`/api/jobs/${encodeURIComponent(id)}`),

  createJob: (payload: {
    id?: string;
    sourceType: 'video_upload' | 'live_camera' | 'sample_scene';
    filename: string;
    durationSec: number;
    width: number;
    height: number;
    framesProcessed: number;
    avgFps: number;
    engineLabel: string;
    totalTrackedUsers: number;
    classCounts: Record<RoadUserClass, number>;
    notes?: string;
    referenceFrameDataUrl?: string;
    events?: ConflictEventPayload[];
    heatPoints?: DetectionHeatPoint[];
  }) =>
    fetchJson<AnalysisJob>('/api/jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  appendJobEvents: (
    jobId: string,
    payload: {
      events: ConflictEventPayload[];
      heatPoints?: DetectionHeatPoint[];
    }
  ) =>
    fetchJson<{ insertedEvents: number; insertedPoints: number }>(
      `/api/jobs/${encodeURIComponent(jobId)}/events`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    ),

  deleteJob: (id: string) =>
    fetchJson<{ deleted: boolean; id: string }>(`/api/jobs/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  getEvents: (params?: {
    risk?: string;
    jobId?: string;
    zoneId?: string;
    userType?: string;
    search?: string;
  }) => {
    const q = new URLSearchParams();
    if (params?.risk && params.risk !== 'all') q.set('risk', params.risk);
    if (params?.jobId && params.jobId !== 'all') q.set('jobId', params.jobId);
    if (params?.zoneId && params.zoneId !== 'all') q.set('zoneId', params.zoneId);
    if (params?.userType && params.userType !== 'all') q.set('userType', params.userType);
    if (params?.search) q.set('search', params.search);
    const qs = q.toString();
    return fetchJson<ConflictEvent[]>(`/api/events${qs ? `?${qs}` : ''}`);
  },

  getHeatmap: (jobId = 'all') =>
    fetchJson<HeatmapResponse>(`/api/heatmap?jobId=${encodeURIComponent(jobId)}`),

  getZones: () => fetchJson<ConflictZone[]>('/api/zones'),

  createZone: (payload: {
    name: string;
    description: string;
    points: Array<{ x: number; y: number }>;
    isActive?: boolean;
  }) =>
    fetchJson<ConflictZone>('/api/zones', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  updateZone: (
    id: string,
    payload: Partial<{
      name: string;
      description: string;
      points: Array<{ x: number; y: number }>;
      isActive: boolean;
    }>
  ) =>
    fetchJson<ConflictZone>(`/api/zones/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  deleteZone: (id: string) =>
    fetchJson<{ deleted: boolean; id: string }>(`/api/zones/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  getSettings: () => fetchJson<DetectionSettings>('/api/settings'),

  updateSettings: (settings: DetectionSettings) =>
    fetchJson<DetectionSettings>('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings),
    }),

  getReportSummary: (jobId = 'all') =>
    fetchJson<{
      generatedAt: string;
      jobs: AnalysisJob[];
      events: ConflictEvent[];
      disclaimer: string;
    }>(`/api/reports/summary?jobId=${encodeURIComponent(jobId)}`),

  getCsvExportUrl: (jobId = 'all') =>
    `/api/reports/export/csv?jobId=${encodeURIComponent(jobId)}`,
};
