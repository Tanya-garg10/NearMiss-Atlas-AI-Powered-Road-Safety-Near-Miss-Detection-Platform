import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Download,
  Image as ImageIcon,
  Play,
  Square,
  Upload,
} from 'lucide-react';
import { SAMPLE_SCENES } from '../data/sampleScenes';
import { api } from '../services/api';
import type {
  ConflictEventPayload,
  ConflictZone,
  DetectionHeatPoint,
  DetectionSettings,
  RiskLevel,
  TrackedObject,
} from '../types/atlas';
import { detectRoadUsers, ensureDetectorLoaded, getEngineLabel } from '../vision/detector';
import { ByteTrackLite } from '../vision/tracker';
import { ConflictEngine } from '../vision/conflictEngine';
import { drawAnnotations } from '../vision/overlayRenderer';
import {
  analyzeStillImage,
  processVideoFile,
  type VideoAnalysisOutput,
} from '../vision/videoProcessor';
import { RiskText, formatClassLabel, formatTimestamp } from '../components/RiskText';

type AnalysisMode = 'upload' | 'sample' | 'camera';

interface VideoAnalysisPageProps {
  zones: ConflictZone[];
  settings: DetectionSettings;
  onJobSaved: (jobId: string) => void;
  onOpenEvents: (jobId: string) => void;
}

export function VideoAnalysisPage({
  zones,
  settings,
  onJobSaved,
  onOpenEvents,
}: VideoAnalysisPageProps) {
  const [mode, setMode] = useState<AnalysisMode>('upload');
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fps, setFps] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [framesDone, setFramesDone] = useState(0);
  const [activeTracks, setActiveTracks] = useState<TrackedObject[]>([]);
  const [result, setResult] = useState<VideoAnalysisOutput | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [savingMsg, setSavingMsg] = useState<string | null>(null);

  // Live camera state
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [liveEvents, setLiveEvents] = useState<ConflictEventPayload[]>([]);
  const [liveFrames, setLiveFrames] = useState(0);
  const [liveTrackedTotal, setLiveTrackedTotal] = useState(0);
  const [liveSaving, setLiveSaving] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const videoElemRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const camActiveRef = useRef(false);
  const liveTrackerRef = useRef(new ByteTrackLite());
  const liveConflictRef = useRef(new ConflictEngine());
  const liveJobIdRef = useRef('');
  const liveStartMsRef = useRef(0);
  const liveEventsRef = useRef<ConflictEventPayload[]>([]);
  const liveHeatPointsRef = useRef<DetectionHeatPoint[]>([]);
  const liveRefFrameRef = useRef<string>('');
  const liveFramesRef = useRef(0);

  // Cleanup camera stream and abort video processing on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      stopCamera();
      if (result?.annotatedVideoUrl) {
        URL.revokeObjectURL(result.annotatedVideoUrl);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stopCamera = () => {
    camActiveRef.current = false;
    setCameraActive(false);
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoElemRef.current) {
      videoElemRef.current.srcObject = null;
    }
  };

  const handleModeChange = (next: AnalysisMode) => {
    if (processing) return;
    if (next !== 'camera' && cameraActive) {
      stopCamera();
    }
    setError(null);
    setCameraError(null);
    setSavingMsg(null);
    setMode(next);
  };

  const persistAnalysisOutput = async (
    output: VideoAnalysisOutput,
    sourceType: 'video_upload' | 'sample_scene'
  ) => {
    await api.createJob({
      id: output.jobId,
      sourceType,
      filename: output.filename,
      durationSec: output.durationSec,
      width: output.width,
      height: output.height,
      framesProcessed: output.framesProcessed,
      avgFps: output.avgFps,
      engineLabel: output.engineLabel,
      totalTrackedUsers: output.totalTrackedUsers,
      classCounts: output.classCounts,
      notes:
        sourceType === 'sample_scene'
          ? 'Single-frame photorealistic Indian road scene test (TTC/PET require multi-frame video).'
          : `Processed at ${settings.samplingFps} sampled FPS with confidence ≥ ${(settings.confidenceThreshold * 100).toFixed(0)}%.`,
      referenceFrameDataUrl: output.referenceFrameDataUrl,
      events: output.events,
      heatPoints: output.heatPoints,
    });
    onJobSaved(output.jobId);
  };

  const startVideoProcessing = async (file: File) => {
    if (!canvasRef.current) return;
    const validType =
      file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/i.test(file.name);
    if (!validType) {
      setError('Unsupported file type. Please upload an MP4, WebM, or MOV road video.');
      return;
    }

    if (result?.annotatedVideoUrl) {
      URL.revokeObjectURL(result.annotatedVideoUrl);
    }

    setSelectedFile(file);
    setError(null);
    setSavingMsg(null);
    setResult(null);
    setProcessing(true);
    setProgress(2);
    setStatusText('Preparing video pipeline...');
    setActiveTracks([]);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const output = await processVideoFile(
        file,
        zones,
        settings,
        canvasRef.current,
        (u) => {
          setProgress(u.percent);
          setCurrentTime(u.currentTimeSec);
          setDuration(u.durationSec);
          setFramesDone(u.framesProcessed);
          setFps(u.currentFps);
          setActiveTracks(u.activeTracks);
          setStatusText(u.statusText);
        },
        controller.signal
      );

      setResult(output);
      setSavingMsg('Saving job and evidence snapshots to SQLite...');
      await persistAnalysisOutput(output, 'video_upload');
      setSavingMsg(
        `Saved ${output.framesProcessed} analysed frame${output.framesProcessed === 1 ? '' : 's'} and ${output.events.length} potential conflict event${output.events.length === 1 ? '' : 's'}.`
      );
      setStatusText('Completed');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Video analysis failed.');
      setStatusText('');
    } finally {
      setProcessing(false);
      abortRef.current = null;
    }
  };

  const runSampleScene = async (sceneId: string) => {
    const scene = SAMPLE_SCENES.find((s) => s.id === sceneId);
    if (!scene || !canvasRef.current) return;

    setError(null);
    setSavingMsg(null);
    setResult(null);
    setProcessing(true);
    setProgress(15);
    setStatusText('Initialising detector for sample road scene...');
    setActiveTracks([]);

    try {
      const output = await analyzeStillImage(
        scene.imageUrl,
        `${scene.id}.jpg`,
        zones,
        settings,
        canvasRef.current,
        (msg) => setStatusText(msg)
      );
      setProgress(90);
      setActiveTracks(output.lastTracks);
      setFramesDone(1);
      setFps(output.avgFps);
      setResult(output);
      await persistAnalysisOutput(output, 'sample_scene');
      setProgress(100);
      setStatusText('Sample scene analysis complete.');
      setSavingMsg(
        `Detected ${output.totalTrackedUsers} road user${output.totalTrackedUsers === 1 ? '' : 's'} and ${output.events.length} proximity indicator${output.events.length === 1 ? '' : 's'}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to analyse sample scene.');
      setStatusText('');
    } finally {
      setProcessing(false);
    }
  };

  const startCamera = async () => {
    setCameraError(null);
    setError(null);
    setSavingMsg(null);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        'Live camera access is not supported in this browser or context. Uploaded video and sample scene modes remain fully available.'
      );
      return;
    }

    try {
      setStatusText('Requesting camera permission...');
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 960 }, height: { ideal: 540 } },
        audio: false,
      });

      streamRef.current = stream;
      const vid = videoElemRef.current;
      if (!vid) throw new Error('Video element unavailable.');
      vid.srcObject = stream;
      await vid.play();

      setStatusText('Loading pretrained neural detector...');
      await ensureDetectorLoaded(settings.modelVariant, (msg) => setStatusText(msg));

      liveTrackerRef.current.reset();
      liveConflictRef.current.reset();
      liveJobIdRef.current = `live-${Date.now().toString(36)}`;
      liveStartMsRef.current = performance.now();
      liveEventsRef.current = [];
      liveHeatPointsRef.current = [];
      liveRefFrameRef.current = '';
      liveFramesRef.current = 0;

      setLiveEvents([]);
      setLiveFrames(0);
      setLiveTrackedTotal(0);
      setActiveTracks([]);
      camActiveRef.current = true;
      setCameraActive(true);
      setStatusText('Live camera monitoring active.');

      let lastInferMs = 0;
      const minIntervalMs = Math.max(120, Math.round(1000 / Math.max(1, settings.samplingFps)));

      const loop = async () => {
        if (!camActiveRef.current || !videoElemRef.current || !canvasRef.current) return;
        const nowMs = performance.now();
        const videoEl = videoElemRef.current;
        const canvasEl = canvasRef.current;

        if (videoEl.readyState >= 2 && nowMs - lastInferMs >= minIntervalMs) {
          lastInferMs = nowMs;
          const w = videoEl.videoWidth || 640;
          const h = videoEl.videoHeight || 360;
          if (canvasEl.width !== w || canvasEl.height !== h) {
            canvasEl.width = w;
            canvasEl.height = h;
          }
          const ctx = canvasEl.getContext('2d');
          if (ctx) {
            ctx.drawImage(videoEl, 0, 0, w, h);
            if (!liveRefFrameRef.current) {
              liveRefFrameRef.current = canvasEl.toDataURL('image/jpeg', 0.72);
            }
            const tSec = (nowMs - liveStartMsRef.current) / 1000;
            try {
              const dets = await detectRoadUsers(
                canvasEl,
                settings.confidenceThreshold,
                settings.modelVariant
              );
              const tracks = liveTrackerRef.current.update(dets, tSec, w, h, {
                highThresh: settings.confidenceThreshold,
                maxLostFrames: settings.maxLostFrames,
                zones,
              });
              const analysis = liveConflictRef.current.analyzeFrame(
                tracks,
                zones,
                settings,
                liveJobIdRef.current,
                tSec,
                w,
                h,
                false
              );
              drawAnnotations(ctx, w, h, {
                tracks,
                zones,
                activePairs: analysis.activePairs,
                showZones: true,
                showTrails: true,
                timestampSec: tSec,
              });

              liveFramesRef.current += 1;
              const elapsedSec = Math.max(0.1, (performance.now() - liveStartMsRef.current) / 1000);
              setFps(liveFramesRef.current / elapsedSec);
              setLiveFrames(liveFramesRef.current);
              setActiveTracks(tracks);
              setLiveTrackedTotal(liveTrackerRef.current.getUniqueCounts().total);

              if (liveHeatPointsRef.current.length < 1500) {
                for (const tr of tracks) {
                  liveHeatPointsRef.current.push({
                    xNorm: tr.footPointNorm.x,
                    yNorm: tr.footPointNorm.y,
                    className: tr.className,
                    weight: 0.7,
                    riskLevel: null,
                  });
                }
              }

              if (analysis.events.length > 0) {
                const snap = canvasEl.toDataURL('image/jpeg', 0.75);
                const enriched = analysis.events.map((ev) => ({ ...ev, snapshotDataUrl: snap }));
                liveEventsRef.current = [...enriched, ...liveEventsRef.current].slice(0, 120);
                setLiveEvents([...liveEventsRef.current]);
                for (const ev of analysis.events) {
                  liveHeatPointsRef.current.push({
                    xNorm: ev.centerXNorm,
                    yNorm: ev.centerYNorm,
                    className: ev.primaryClass,
                    weight: ev.riskLevel === 'high' ? 3.5 : 2.2,
                    riskLevel: ev.riskLevel,
                  });
                }
              }
            } catch {
              // skip transient single-frame detection errors
            }
          }
        }
        if (camActiveRef.current) {
          rafRef.current = window.requestAnimationFrame(loop);
        }
      };

      rafRef.current = window.requestAnimationFrame(loop);
    } catch (err) {
      stopCamera();
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setCameraError(
          'Camera permission was denied. Please allow camera access in your browser settings, or switch to Video Upload / Sample Road Scenes.'
        );
      } else if (name === 'NotFoundError') {
        setCameraError(
          'No camera device was detected on this machine. Uploaded video analysis and sample road scenes remain fully available.'
        );
      } else {
        setCameraError(
          err instanceof Error
            ? `Unable to start camera: ${err.message}`
            : 'Unable to access the camera stream.'
        );
      }
      setStatusText('');
    }
  };

  const saveLiveSession = async () => {
    if (liveFramesRef.current === 0) return;
    setLiveSaving(true);
    setError(null);
    try {
      const durationSec = Math.max(0.5, (performance.now() - liveStartMsRef.current) / 1000);
      const counts = liveTrackerRef.current.getUniqueCounts();
      const jobId = liveJobIdRef.current || `live-${Date.now().toString(36)}`;
      await api.createJob({
        id: jobId,
        sourceType: 'live_camera',
        filename: `live-camera-${new Date().toISOString().slice(11, 19).replace(/:/g, '-')}`,
        durationSec: Number(durationSec.toFixed(1)),
        width: canvasRef.current?.width || 640,
        height: canvasRef.current?.height || 360,
        framesProcessed: liveFramesRef.current,
        avgFps: Number((liveFramesRef.current / durationSec).toFixed(2)),
        engineLabel: getEngineLabel(settings.modelVariant),
        totalTrackedUsers: counts.total,
        classCounts: counts.classCounts,
        notes: 'Recorded from browser webcam live stream.',
        referenceFrameDataUrl: liveRefFrameRef.current || undefined,
        events: liveEventsRef.current,
        heatPoints: liveHeatPointsRef.current,
      });
      onJobSaved(jobId);
      setSavingMsg(
        `Live session saved (${liveFramesRef.current} frames, ${liveEventsRef.current.length} potential conflict events).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save live camera session.');
    } finally {
      setLiveSaving(false);
    }
  };

  const displayedEvents: Array<ConflictEventPayload & { riskLevel: RiskLevel }> =
    mode === 'camera' ? liveEvents : result?.events || [];

  return (
    <div className="space-y-6">
      {/* Mode selector */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center gap-1 rounded-lg bg-[#EAECE6] p-1">
          {(
            [
              { id: 'upload', label: 'Upload Video', icon: Upload },
              { id: 'sample', label: 'Sample Road Scenes', icon: ImageIcon },
              { id: 'camera', label: 'Live Camera', icon: Camera },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => handleModeChange(tab.id)}
                disabled={processing}
                className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60 ${
                  active
                    ? 'bg-white text-[#17212B] shadow-sm'
                    : 'text-[#4A5968] hover:text-[#17212B]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <p className="text-xs text-[#6C7A89]">
          Engine: {getEngineLabel(settings.modelVariant)} · Conf ≥ {(settings.confidenceThreshold * 100).toFixed(0)}% · {zones.filter((z) => z.isActive).length} active zone{zones.filter((z) => z.isActive).length === 1 ? '' : 's'}
        </p>
      </div>

      {/* Mode Input Panel */}
      {mode === 'upload' && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            const file = e.dataTransfer.files?.[0];
            if (file) void startVideoProcessing(file);
          }}
          className={`rounded-xl border border-dashed p-8 text-center transition-colors ${
            dragOver
              ? 'border-[#1D4E89] bg-[#EEF3F8]'
              : 'border-[#C9CEC5] bg-white'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void startVideoProcessing(file);
              e.target.value = '';
            }}
          />
          <Upload className="mx-auto h-7 w-7 text-[#1D4E89]" aria-hidden="true" />
          <h2 className="mt-3 font-display text-base font-semibold text-[#17212B]">
            Upload road CCTV or dashcam footage
          </h2>
          <p className="mx-auto mt-1 max-w-lg text-sm text-[#4A5968]">
            Drag and drop an MP4, WebM, or MOV video file here. Frames are processed locally in your browser with real object detection, tracking IDs, and conflict analysis.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={processing}
              className="rounded-lg bg-[#1D4E89] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#163D6B] transition-colors cursor-pointer disabled:opacity-50"
            >
              {processing ? 'Processing Video...' : 'Choose Video File'}
            </button>
            {processing && (
              <button
                onClick={() => abortRef.current?.abort()}
                className="rounded-lg border border-[#D4D8D1] bg-white px-4 py-2.5 text-sm font-medium text-[#B91C1C] hover:bg-[#FEF2F2] transition-colors cursor-pointer"
              >
                Cancel
              </button>
            )}
          </div>
          {selectedFile && (
            <p className="mt-3 font-mono text-xs text-[#6C7A89]">
              Selected: {selectedFile.name} ({(selectedFile.size / (1024 * 1024)).toFixed(2)} MB)
            </p>
          )}
        </div>
      )}

      {mode === 'sample' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {SAMPLE_SCENES.map((scene) => (
            <div key={scene.id} className="flex flex-col overflow-hidden rounded-xl border border-[#E2E4DF] bg-white">
              <div className="aspect-[16/9] overflow-hidden bg-[#E8EBE5]">
                <img
                  src={scene.imageUrl}
                  alt={scene.title}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="flex flex-1 flex-col p-4">
                <p className="text-xs text-[#6C7A89]">{scene.scenario}</p>
                <h3 className="mt-1 font-display text-sm font-semibold text-[#17212B]">{scene.title}</h3>
                <p className="mt-1.5 flex-1 text-xs leading-relaxed text-[#4A5968]">{scene.description}</p>
                <button
                  onClick={() => void runSampleScene(scene.id)}
                  disabled={processing}
                  className="mt-4 inline-flex items-center justify-center gap-2 rounded-lg bg-[#1D4E89] px-4 py-2 text-xs font-medium text-white hover:bg-[#163D6B] transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  Run Detection on Scene
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {mode === 'camera' && (
        <div className="rounded-xl border border-[#E2E4DF] bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-[#17212B]">
                Live browser camera monitoring
              </h2>
              <p className="mt-0.5 text-xs text-[#4A5968]">
                Analyses webcam frames in real time at up to {settings.samplingFps} FPS and logs potential conflict alerts.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              {!cameraActive ? (
                <button
                  onClick={() => void startCamera()}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#1D4E89] px-4 py-2 text-sm font-medium text-white hover:bg-[#163D6B] transition-colors cursor-pointer"
                >
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  Start Camera
                </button>
              ) : (
                <>
                  <button
                    onClick={() => void saveLiveSession()}
                    disabled={liveSaving || liveFrames === 0}
                    className="rounded-lg bg-[#0F766E] px-4 py-2 text-sm font-medium text-white hover:bg-[#0D625C] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {liveSaving ? 'Saving...' : 'Save Session'}
                  </button>
                  <button
                    onClick={stopCamera}
                    className="inline-flex items-center gap-2 rounded-lg border border-[#D4D8D1] bg-white px-4 py-2 text-sm font-medium text-[#B91C1C] hover:bg-[#FEF2F2] transition-colors cursor-pointer"
                  >
                    <Square className="h-3.5 w-3.5" aria-hidden="true" />
                    Stop Camera
                  </button>
                </>
              )}
            </div>
          </div>

          {cameraError && (
            <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-[#F3C6C6] bg-[#FEF2F2] p-3.5 text-xs text-[#991B1B]">
              <CameraOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{cameraError}</span>
            </div>
          )}

          {/* Hidden backing video element fed by MediaStream */}
          <video ref={videoElemRef} muted playsInline className="hidden" />
        </div>
      )}

      {/* Error or success feedback */}
      {error && (
        <div className="rounded-xl border border-[#F3C6C6] bg-[#FEF2F2] p-4 text-sm text-[#991B1B]">
          {error}
        </div>
      )}
      {savingMsg && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#BCE0DC] bg-[#F0FBF9] p-4 text-sm text-[#0F766E]">
          <span>{savingMsg}</span>
          {result && (
            <button
              onClick={() => onOpenEvents(result.jobId)}
              className="text-xs font-semibold text-[#0F766E] underline cursor-pointer"
            >
              Inspect Conflict Events →
            </button>
          )}
        </div>
      )}

      {/* Processing Progress */}
      {(processing || statusText) && (
        <div className="rounded-xl border border-[#E2E4DF] bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-[#17212B]">{statusText}</span>
            <span className="font-mono tabular-nums text-[#6C7A89]">
              {processing && mode === 'upload' ? `${progress}% · ` : ''}
              {framesDone > 0 || liveFrames > 0 ? `${mode === 'camera' ? liveFrames : framesDone} frames · ` : ''}
              {fps > 0 ? `${fps.toFixed(1)} FPS` : ''}
              {duration > 0 && mode === 'upload' ? ` · ${formatTimestamp(currentTime)} / ${formatTimestamp(duration)}` : ''}
            </span>
          </div>
          {processing && mode === 'upload' && (
            <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#EAECE6]">
              <div
                className="h-full bg-[#1D4E89] transition-all duration-150"
                style={{ width: `${Math.min(100, Math.max(2, progress))}%` }}
              />
            </div>
          )}
        </div>
      )}

      {/* Annotated Canvas & Live Telemetry Side-by-Side */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-[#E2E4DF] bg-white p-4 lg:col-span-8">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-sm font-semibold text-[#17212B]">
              Annotated detection canvas
            </h2>
            <div className="flex items-center gap-3 text-xs text-[#6C7A89]">
              <span>Green: Pedestrian</span>
              <span>Orange: Two-Wheeler</span>
              <span>Blue: Vehicle</span>
            </div>
          </div>

          <div className="relative flex min-h-[280px] items-center justify-center overflow-hidden rounded-lg bg-[#17212B]">
            <canvas
              ref={canvasRef}
              className="max-h-[480px] w-full object-contain"
            />
            {!processing && !result && !cameraActive && (
              <p className="pointer-events-none absolute px-6 text-center text-sm text-[#CBD5E1]">
                Upload a video, run a sample road scene, or start the live camera to render detection boxes, tracking IDs, and conflict overlays here.
              </p>
            )}
          </div>

          {/* Annotated playable & downloadable WebM output after video processing */}
          {result?.annotatedVideoUrl && (
            <div className="mt-5 border-t border-[#E2E4DF] pt-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-sm font-semibold text-[#17212B]">
                    Generated annotated video output
                  </h3>
                  <p className="text-xs text-[#6C7A89]">
                    Rendered with detection boxes, tracking IDs, trajectories, and conflict zone overlays.
                  </p>
                </div>
                <a
                  href={result.annotatedVideoUrl}
                  download={`annotated-${result.filename.replace(/\.[^.]+$/, '')}.webm`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4D8D1] bg-[#F8F8F5] px-3.5 py-2 text-xs font-medium text-[#17212B] hover:bg-[#EAECE6] transition-colors"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Download WebM
                </a>
              </div>
              <video
                src={result.annotatedVideoUrl}
                controls
                className="max-h-[380px] w-full rounded-lg bg-black"
              />
            </div>
          )}
        </div>

        {/* Right Panel: Active Tracks & Detected Conflict Indicators */}
        <div className="space-y-6 lg:col-span-4">
          <div className="rounded-xl border border-[#E2E4DF] bg-white p-5">
            <h3 className="font-display text-sm font-semibold text-[#17212B]">
              Tracked road users ({activeTracks.length} visible)
            </h3>
            {mode === 'camera' && (
              <p className="mt-0.5 text-xs text-[#6C7A89] tabular-nums">
                {liveTrackedTotal} unique IDs assigned this session
              </p>
            )}
            {result && (
              <p className="mt-0.5 text-xs text-[#6C7A89] tabular-nums">
                {result.totalTrackedUsers} unique IDs · {result.framesProcessed} frames · {result.avgFps.toFixed(1)} FPS
              </p>
            )}

            {activeTracks.length === 0 ? (
              <p className="mt-4 text-xs text-[#6C7A89]">
                No road users currently tracked on canvas.
              </p>
            ) : (
              <div className="mt-3 max-h-56 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E2E4DF] text-[#6C7A89]">
                      <th className="py-1.5 pr-2">ID</th>
                      <th className="py-1.5 pr-2">Class</th>
                      <th className="py-1.5 text-right">Conf</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F2EE]">
                    {activeTracks.map((tr) => (
                      <tr key={tr.trackId}>
                        <td className="py-1.5 pr-2 font-mono text-[#17212B]">#{tr.trackId}</td>
                        <td className="py-1.5 pr-2 text-[#4A5968]">{formatClassLabel(tr.className)}</td>
                        <td className="py-1.5 text-right font-mono tabular-nums text-[#17212B]">
                          {Math.round(tr.confidence * 100)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[#E2E4DF] bg-white p-5">
            <h3 className="font-display text-sm font-semibold text-[#17212B]">
              Potential conflict alerts ({displayedEvents.length})
            </h3>
            <p className="mt-0.5 text-xs text-[#6C7A89]">
              Uncalibrated image-coordinate indicators; verify snapshots manually.
            </p>
            {displayedEvents.length === 0 ? (
              <p className="mt-4 text-xs text-[#6C7A89]">
                No proximity or zone-conflict events detected yet.
              </p>
            ) : (
              <div className="mt-3 max-h-72 space-y-3 overflow-y-auto pr-1">
                {displayedEvents.slice(0, 20).map((ev) => (
                  <div key={ev.id} className="rounded-lg border border-[#E2E4DF] bg-[#F8F8F5] p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <RiskText level={ev.riskLevel} />
                      <span className="font-mono tabular-nums text-[#6C7A89]">
                        {formatTimestamp(ev.timestampSec)}
                      </span>
                    </div>
                    <p className="mt-1 font-medium text-[#17212B]">
                      {formatClassLabel(ev.primaryClass)} #{ev.primaryTrackId} / {formatClassLabel(ev.secondaryClass)} #{ev.secondaryTrackId}
                    </p>
                    <p className="mt-1 leading-relaxed text-[#4A5968]">{ev.reason}</p>
                    {(ev.ttcValid || ev.petValid) && (
                      <p className="mt-1.5 font-mono text-[11px] text-[#1D4E89] tabular-nums">
                        {ev.ttcValid && ev.ttcSec !== null ? `TTC≈${ev.ttcSec.toFixed(1)}s ` : ''}
                        {ev.petValid && ev.petSec !== null ? `PET≈${ev.petSec.toFixed(1)}s` : ''}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
