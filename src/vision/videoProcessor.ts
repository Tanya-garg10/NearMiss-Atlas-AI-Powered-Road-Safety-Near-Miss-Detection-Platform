import type {
  ConflictEventPayload,
  ConflictZone,
  DetectionHeatPoint,
  DetectionSettings,
  RoadUserClass,
  TrackedObject,
} from '../types/atlas';
import { detectRoadUsers, ensureDetectorLoaded, getEngineLabel } from './detector';
import { ByteTrackLite } from './tracker';
import { ConflictEngine } from './conflictEngine';
import { drawAnnotations } from './overlayRenderer';

export interface VideoProgressUpdate {
  percent: number;
  currentTimeSec: number;
  durationSec: number;
  framesProcessed: number;
  currentFps: number;
  activeTracks: TrackedObject[];
  eventsSoFar: number;
  statusText: string;
}

export interface VideoAnalysisOutput {
  jobId: string;
  filename: string;
  durationSec: number;
  width: number;
  height: number;
  framesProcessed: number;
  avgFps: number;
  engineLabel: string;
  totalTrackedUsers: number;
  classCounts: Record<RoadUserClass, number>;
  events: ConflictEventPayload[];
  heatPoints: DetectionHeatPoint[];
  referenceFrameDataUrl: string;
  annotatedVideoUrl: string | null;
  annotatedVideoMime: string | null;
  lastTracks: TrackedObject[];
}

function chooseSupportedMimeType(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return null;
}

function waitForSeek(video: HTMLVideoElement, targetTime: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const onSeeked = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error('Failed to decode frame while seeking video.'));
    };
    const timer = window.setTimeout(() => {
      cleanup();
      resolve();
    }, 3000);
    const cleanup = () => {
      window.clearTimeout(timer);
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('error', onError);
    };
    video.addEventListener('seeked', onSeeked, { once: true });
    video.addEventListener('error', onError, { once: true });
    video.currentTime = targetTime;
  });
}

function loadVideoMetadata(video: HTMLVideoElement, url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const onLoaded = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error('Unsupported or unreadable video format. Please upload an H.264 MP4 or WebM file.'));
    };
    const cleanup = () => {
      video.removeEventListener('loadedmetadata', onLoaded);
      video.removeEventListener('error', onError);
    };
    video.addEventListener('loadedmetadata', onLoaded, { once: true });
    video.addEventListener('error', onError, { once: true });
    video.src = url;
    video.load();
  });
}

export async function processVideoFile(
  file: File,
  zones: ConflictZone[],
  settings: DetectionSettings,
  previewCanvas: HTMLCanvasElement,
  onProgress: (update: VideoProgressUpdate) => void,
  signal: AbortSignal
): Promise<VideoAnalysisOutput> {
  const jobId = `job-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.crossOrigin = 'anonymous';

  try {
    onProgress({
      percent: 2,
      currentTimeSec: 0,
      durationSec: 0,
      framesProcessed: 0,
      currentFps: 0,
      activeTracks: [],
      eventsSoFar: 0,
      statusText: 'Loading pretrained neural detector...',
    });

    await ensureDetectorLoaded(settings.modelVariant, (msg) => {
      onProgress({
        percent: 4,
        currentTimeSec: 0,
        durationSec: 0,
        framesProcessed: 0,
        currentFps: 0,
        activeTracks: [],
        eventsSoFar: 0,
        statusText: msg,
      });
    });

    if (signal.aborted) throw new Error('Analysis cancelled by user.');

    onProgress({
      percent: 6,
      currentTimeSec: 0,
      durationSec: 0,
      framesProcessed: 0,
      currentFps: 0,
      activeTracks: [],
      eventsSoFar: 0,
      statusText: 'Reading video metadata...',
    });

    await loadVideoMetadata(video, objectUrl);

    const rawDuration = video.duration;
    if (!Number.isFinite(rawDuration) || rawDuration <= 0) {
      throw new Error('Could not determine video duration. Please try a standard MP4 or WebM video.');
    }

    // Limit extreme durations gently for browser responsiveness while keeping full demo support
    const maxWidth = 960;
    const scale = video.videoWidth > maxWidth ? maxWidth / video.videoWidth : 1;
    const width = Math.max(320, Math.round(video.videoWidth * scale));
    const height = Math.max(180, Math.round(video.videoHeight * scale));

    previewCanvas.width = width;
    previewCanvas.height = height;
    const ctx = previewCanvas.getContext('2d');
    if (!ctx) throw new Error('Could not create 2D drawing context for video annotation.');

    // Setup optional MediaRecorder to generate playable annotated WebM output
    const mimeType = chooseSupportedMimeType();
    let recorder: MediaRecorder | null = null;
    const chunks: BlobPart[] = [];
    if (mimeType && typeof previewCanvas.captureStream === 'function') {
      try {
        const stream = previewCanvas.captureStream(Math.max(1, settings.samplingFps));
        recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 2_200_000 });
        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) chunks.push(ev.data);
        };
        recorder.start(250);
      } catch {
        recorder = null;
      }
    }

    const tracker = new ByteTrackLite();
    const conflictEngine = new ConflictEngine();
    const events: ConflictEventPayload[] = [];
    const heatPoints: DetectionHeatPoint[] = [];
    let referenceFrameDataUrl = '';
    let lastTracks: TrackedObject[] = [];

    const stepSec = 1 / Math.max(1, Math.min(12, settings.samplingFps));
    const totalSteps = Math.max(1, Math.ceil(rawDuration / stepSec));
    const startWall = performance.now();
    let framesProcessed = 0;

    for (let step = 0; step <= totalSteps; step++) {
      if (signal.aborted) {
        if (recorder && recorder.state !== 'inactive') recorder.stop();
        throw new Error('Analysis cancelled by user.');
      }
      const targetTime = Math.min(Math.max(0, rawDuration - 0.04), step * stepSec);
      await waitForSeek(video, targetTime);

      ctx.drawImage(video, 0, 0, width, height);
      if (step === 0) {
        referenceFrameDataUrl = previewCanvas.toDataURL('image/jpeg', 0.72);
      }

      const rawDetections = await detectRoadUsers(
        previewCanvas,
        settings.confidenceThreshold,
        settings.modelVariant
      );

      const tracks = tracker.update(rawDetections, targetTime, width, height, {
        highThresh: settings.confidenceThreshold,
        maxLostFrames: settings.maxLostFrames,
        zones,
      });
      lastTracks = tracks;

      const analysis = conflictEngine.analyzeFrame(
        tracks,
        zones,
        settings,
        jobId,
        targetTime,
        width,
        height,
        false
      );

      drawAnnotations(ctx, width, height, {
        tracks,
        zones,
        activePairs: analysis.activePairs,
        showZones: true,
        showTrails: true,
        timestampSec: targetTime,
      });

      // Record heatmap points (sampled to avoid unbounded payload size)
      if (heatPoints.length < 2200) {
        for (const tr of tracks) {
          heatPoints.push({
            xNorm: tr.footPointNorm.x,
            yNorm: tr.footPointNorm.y,
            className: tr.className,
            weight: 0.7,
            riskLevel: null,
          });
        }
      }

      // Attach evidence JPEG snapshot to each newly triggered potential conflict event
      if (analysis.events.length > 0) {
        const snapshotUrl = previewCanvas.toDataURL('image/jpeg', 0.78);
        for (const ev of analysis.events) {
          events.push({ ...ev, snapshotDataUrl: snapshotUrl });
          heatPoints.push({
            xNorm: ev.centerXNorm,
            yNorm: ev.centerYNorm,
            className: ev.primaryClass,
            weight: ev.riskLevel === 'high' ? 3.5 : ev.riskLevel === 'medium' ? 2.4 : 1.5,
            riskLevel: ev.riskLevel,
          });
        }
      }

      framesProcessed += 1;
      const elapsedSec = Math.max(0.05, (performance.now() - startWall) / 1000);
      const currentFps = framesProcessed / elapsedSec;
      const pct = Math.min(99, Math.round(8 + (targetTime / rawDuration) * 90));

      onProgress({
        percent: pct,
        currentTimeSec: targetTime,
        durationSec: rawDuration,
        framesProcessed,
        currentFps,
        activeTracks: tracks,
        eventsSoFar: events.length,
        statusText: `Processing frame ${framesProcessed} of ~${totalSteps + 1} (${tracks.length} active road users)`,
      });

      // Yield a tiny tick so the browser paints progress cleanly and MediaRecorder grabs the frame
      await new Promise((r) => window.setTimeout(r, 16));
      if (targetTime >= rawDuration - 0.05) break;
    }

    let annotatedVideoUrl: string | null = null;
    if (recorder && recorder.state !== 'inactive') {
      annotatedVideoUrl = await new Promise<string | null>((resolve) => {
        recorder!.onstop = () => {
          if (chunks.length === 0) {
            resolve(null);
            return;
          }
          const blob = new Blob(chunks, { type: mimeType || 'video/webm' });
          resolve(URL.createObjectURL(blob));
        };
        recorder!.stop();
      });
    }

    const totalWallSec = Math.max(0.05, (performance.now() - startWall) / 1000);
    const unique = tracker.getUniqueCounts();

    onProgress({
      percent: 100,
      currentTimeSec: rawDuration,
      durationSec: rawDuration,
      framesProcessed,
      currentFps: framesProcessed / totalWallSec,
      activeTracks: lastTracks,
      eventsSoFar: events.length,
      statusText: 'Analysis complete. Saving results to database...',
    });

    return {
      jobId,
      filename: file.name,
      durationSec: Number(rawDuration.toFixed(2)),
      width,
      height,
      framesProcessed,
      avgFps: Number((framesProcessed / totalWallSec).toFixed(2)),
      engineLabel: getEngineLabel(settings.modelVariant),
      totalTrackedUsers: unique.total,
      classCounts: unique.classCounts,
      events,
      heatPoints,
      referenceFrameDataUrl,
      annotatedVideoUrl,
      annotatedVideoMime: mimeType,
      lastTracks,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function analyzeStillImage(
  imageUrl: string,
  filename: string,
  zones: ConflictZone[],
  settings: DetectionSettings,
  previewCanvas: HTMLCanvasElement,
  onStatus?: (msg: string) => void
): Promise<VideoAnalysisOutput> {
  const jobId = `job-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  await ensureDetectorLoaded(settings.modelVariant, onStatus);

  onStatus?.('Loading sample road scene frame...');
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not load road scene image.'));
    el.src = imageUrl;
  });

  const maxWidth = 960;
  const scale = img.naturalWidth > maxWidth ? maxWidth / img.naturalWidth : 1;
  const width = Math.max(320, Math.round(img.naturalWidth * scale));
  const height = Math.max(180, Math.round(img.naturalHeight * scale));
  previewCanvas.width = width;
  previewCanvas.height = height;
  const ctx = previewCanvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize canvas context.');

  ctx.drawImage(img, 0, 0, width, height);
  const referenceFrameDataUrl = previewCanvas.toDataURL('image/jpeg', 0.8);

  onStatus?.('Running real neural object detection...');
  const start = performance.now();
  const detections = await detectRoadUsers(
    previewCanvas,
    settings.confidenceThreshold,
    settings.modelVariant
  );

  const tracker = new ByteTrackLite();
  const tracks = tracker.update(detections, 0, width, height, {
    highThresh: settings.confidenceThreshold,
    maxLostFrames: settings.maxLostFrames,
    zones,
  });

  const conflictEngine = new ConflictEngine();
  const analysis = conflictEngine.analyzeFrame(
    tracks,
    zones,
    settings,
    jobId,
    0,
    width,
    height,
    true
  );

  drawAnnotations(ctx, width, height, {
    tracks,
    zones,
    activePairs: analysis.activePairs,
    showZones: true,
    showTrails: false,
    timestampSec: 0,
  });

  const snapshotUrl = previewCanvas.toDataURL('image/jpeg', 0.82);
  const events: ConflictEventPayload[] = analysis.events.map((ev) => ({
    ...ev,
    snapshotDataUrl: snapshotUrl,
  }));

  const heatPoints: DetectionHeatPoint[] = tracks.map((t) => ({
    xNorm: t.footPointNorm.x,
    yNorm: t.footPointNorm.y,
    className: t.className,
    weight: 1.0,
    riskLevel: null,
  }));
  for (const ev of events) {
    heatPoints.push({
      xNorm: ev.centerXNorm,
      yNorm: ev.centerYNorm,
      className: ev.primaryClass,
      weight: ev.riskLevel === 'high' ? 3.5 : ev.riskLevel === 'medium' ? 2.4 : 1.5,
      riskLevel: ev.riskLevel,
    });
  }

  const elapsedSec = Math.max(0.05, (performance.now() - start) / 1000);
  const unique = tracker.getUniqueCounts();

  return {
    jobId,
    filename,
    durationSec: 0,
    width,
    height,
    framesProcessed: 1,
    avgFps: Number((1 / elapsedSec).toFixed(2)),
    engineLabel: getEngineLabel(settings.modelVariant),
    totalTrackedUsers: unique.total,
    classCounts: unique.classCounts,
    events,
    heatPoints,
    referenceFrameDataUrl,
    annotatedVideoUrl: null,
    annotatedVideoMime: null,
    lastTracks: tracks,
  };
}
