import { useEffect, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { SAMPLE_SCENES } from '../data/sampleScenes';
import { api } from '../services/api';
import { DEFAULT_SETTINGS, type ConflictZone, type DetectionSettings, type NormalizedPoint } from '../types/atlas';

interface SettingsPageProps {
  settings: DetectionSettings;
  zones: ConflictZone[];
  onSettingsSaved: (next: DetectionSettings) => void;
  onZonesChanged: () => void;
}

export function SettingsPage({
  settings,
  zones,
  onSettingsSaved,
  onZonesChanged,
}: SettingsPageProps) {
  const [draft, setDraft] = useState<DetectionSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Polygon zone editor state
  const [zoneName, setZoneName] = useState('');
  const [zoneDesc, setZoneDesc] = useState('');
  const [draftPoints, setDraftPoints] = useState<NormalizedPoint[]>([]);
  const [previewImg, setPreviewImg] = useState(SAMPLE_SCENES[0].imageUrl);
  const [zoneSaving, setZoneSaving] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  // Draw existing zones + draft polygon onto editor canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = 720;
    const h = 405;
    canvas.width = w;
    canvas.height = h;

    const drawPolys = () => {
      // Existing zones
      for (const z of zones) {
        if (z.points.length < 3) continue;
        ctx.save();
        ctx.beginPath();
        z.points.forEach((p, idx) => {
          if (idx === 0) ctx.moveTo(p.x * w, p.y * h);
          else ctx.lineTo(p.x * w, p.y * h);
        });
        ctx.closePath();
        ctx.fillStyle = z.isActive ? 'rgba(15, 118, 110, 0.16)' : 'rgba(108, 122, 137, 0.12)';
        ctx.fill();
        ctx.strokeStyle = z.isActive ? '#0F766E' : '#6C7A89';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.font = '600 11px "IBM Plex Mono", monospace';
        ctx.fillStyle = 'rgba(23,33,43,0.82)';
        const tw = ctx.measureText(z.name).width;
        ctx.fillRect(z.points[0].x * w, Math.max(4, z.points[0].y * h - 17), tw + 8, 17);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(z.name, z.points[0].x * w + 4, Math.max(16, z.points[0].y * h - 5));
        ctx.restore();
      }

      // Draft polygon
      if (draftPoints.length > 0) {
        ctx.save();
        ctx.beginPath();
        draftPoints.forEach((p, idx) => {
          if (idx === 0) ctx.moveTo(p.x * w, p.y * h);
          else ctx.lineTo(p.x * w, p.y * h);
        });
        if (draftPoints.length >= 3) ctx.closePath();
        ctx.fillStyle = 'rgba(194, 65, 12, 0.22)';
        ctx.fill();
        ctx.strokeStyle = '#C2410C';
        ctx.lineWidth = 2.5;
        ctx.stroke();

        for (const p of draftPoints) {
          ctx.beginPath();
          ctx.arc(p.x * w, p.y * h, 5, 0, Math.PI * 2);
          ctx.fillStyle = '#C2410C';
          ctx.fill();
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
        ctx.restore();
      }
    };

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      ctx.drawImage(img, 0, 0, w, h);
      drawPolys();
    };
    img.onerror = () => {
      ctx.fillStyle = '#EAECE6';
      ctx.fillRect(0, 0, w, h);
      drawPolys();
    };
    img.src = previewImg;
  }, [zones, draftPoints, previewImg]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    setDraftPoints((prev) => [...prev, { x: Number(x.toFixed(3)), y: Number(y.toFixed(3)) }]);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    setError(null);
    try {
      const saved = await api.updateSettings(draft);
      onSettingsSaved(saved);
      setMsg('Detection thresholds and model settings saved to SQLite.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveZone = async () => {
    if (!zoneName.trim() || draftPoints.length < 3) {
      setError('Enter a zone name and click at least 3 points on the frame to form a polygon.');
      return;
    }
    setZoneSaving(true);
    setError(null);
    setMsg(null);
    try {
      await api.createZone({
        name: zoneName.trim(),
        description: zoneDesc.trim(),
        points: draftPoints,
        isActive: true,
      });
      setZoneName('');
      setZoneDesc('');
      setDraftPoints([]);
      onZonesChanged();
      setMsg('New polygon conflict zone created.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create zone.');
    } finally {
      setZoneSaving(false);
    }
  };

  const handleToggleZone = async (z: ConflictZone) => {
    await api.updateZone(z.id, { isActive: !z.isActive });
    onZonesChanged();
  };

  const handleDeleteZone = async (id: string) => {
    await api.deleteZone(id);
    onZonesChanged();
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-xl border border-[#F3C6C6] bg-[#FEF2F2] p-4 text-sm text-[#991B1B]">
          {error}
        </div>
      )}
      {msg && (
        <div className="rounded-xl border border-[#BCE0DC] bg-[#F0FBF9] p-4 text-sm text-[#0F766E]">
          {msg}
        </div>
      )}

      {/* Detection & Conflict Thresholds */}
      <form onSubmit={handleSaveSettings} className="rounded-xl border border-[#E2E4DF] bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E2E4DF] pb-4">
          <div>
            <h2 className="font-display text-base font-semibold text-[#17212B]">
              Detection &amp; conflict thresholds
            </h2>
            <p className="mt-0.5 text-xs text-[#6C7A89]">
              Thresholds operate in normalised uncalibrated frame coordinates.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setDraft(DEFAULT_SETTINGS)}
              className="rounded-lg border border-[#D4D8D1] bg-white px-3.5 py-2 text-xs font-medium text-[#4A5968] hover:bg-[#F1F2EE] cursor-pointer"
            >
              Reset Defaults
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#1D4E89] px-4 py-2 text-xs font-medium text-white hover:bg-[#163D6B] transition-colors cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="flex items-center justify-between text-xs font-medium text-[#17212B]">
              <span>Confidence threshold</span>
              <span className="font-mono tabular-nums text-[#1D4E89]">{Math.round(draft.confidenceThreshold * 100)}%</span>
            </label>
            <input
              type="range"
              min={0.15}
              max={0.85}
              step={0.05}
              value={draft.confidenceThreshold}
              onChange={(e) => setDraft({ ...draft, confidenceThreshold: Number(e.target.value) })}
              className="mt-2 w-full accent-[#1D4E89]"
            />
            <p className="mt-1 text-[11px] text-[#6C7A89]">Minimum score for high-confidence track initialisation.</p>
          </div>

          <div>
            <label className="flex items-center justify-between text-xs font-medium text-[#17212B]">
              <span>Frame sampling rate</span>
              <span className="font-mono tabular-nums text-[#1D4E89]">{draft.samplingFps} FPS</span>
            </label>
            <input
              type="range"
              min={1}
              max={10}
              step={1}
              value={draft.samplingFps}
              onChange={(e) => setDraft({ ...draft, samplingFps: Number(e.target.value) })}
              className="mt-2 w-full accent-[#1D4E89]"
            />
            <p className="mt-1 text-[11px] text-[#6C7A89]">Higher FPS improves tracking smoothness at higher CPU/GPU cost.</p>
          </div>

          <div>
            <label className="flex items-center justify-between text-xs font-medium text-[#17212B]">
              <span>Alert cooldown</span>
              <span className="font-mono tabular-nums text-[#1D4E89]">{draft.alertCooldownSec.toFixed(1)}s</span>
            </label>
            <input
              type="range"
              min={0.5}
              max={10}
              step={0.5}
              value={draft.alertCooldownSec}
              onChange={(e) => setDraft({ ...draft, alertCooldownSec: Number(e.target.value) })}
              className="mt-2 w-full accent-[#1D4E89]"
            />
            <p className="mt-1 text-[11px] text-[#6C7A89]">Suppresses duplicate alerts for the same tracked pair.</p>
          </div>

          <div>
            <label className="flex items-center justify-between text-xs font-medium text-[#17212B]">
              <span>High-risk proximity cutoff</span>
              <span className="font-mono tabular-nums text-[#B91C1C]">{Math.round(draft.highRiskDistanceNorm * 100)}%</span>
            </label>
            <input
              type="range"
              min={0.03}
              max={0.2}
              step={0.01}
              value={draft.highRiskDistanceNorm}
              onChange={(e) => setDraft({ ...draft, highRiskDistanceNorm: Number(e.target.value) })}
              className="mt-2 w-full accent-[#B91C1C]"
            />
          </div>

          <div>
            <label className="flex items-center justify-between text-xs font-medium text-[#17212B]">
              <span>Medium-risk proximity cutoff</span>
              <span className="font-mono tabular-nums text-[#C2410C]">{Math.round(draft.mediumRiskDistanceNorm * 100)}%</span>
            </label>
            <input
              type="range"
              min={0.08}
              max={0.3}
              step={0.01}
              value={draft.mediumRiskDistanceNorm}
              onChange={(e) => setDraft({ ...draft, mediumRiskDistanceNorm: Number(e.target.value) })}
              className="mt-2 w-full accent-[#C2410C]"
            />
          </div>

          <div>
            <label className="flex items-center justify-between text-xs font-medium text-[#17212B]">
              <span>Low-risk proximity cutoff</span>
              <span className="font-mono tabular-nums text-[#0F766E]">{Math.round(draft.lowRiskDistanceNorm * 100)}%</span>
            </label>
            <input
              type="range"
              min={0.12}
              max={0.42}
              step={0.01}
              value={draft.lowRiskDistanceNorm}
              onChange={(e) => setDraft({ ...draft, lowRiskDistanceNorm: Number(e.target.value) })}
              className="mt-2 w-full accent-[#0F766E]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#17212B]">
              In-browser model variant
            </label>
            <select
              value={draft.modelVariant}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  modelVariant: e.target.value === 'mobilenet_v2' ? 'mobilenet_v2' : 'lite_mobilenet_v2',
                })
              }
              className="mt-2 w-full rounded-lg border border-[#D4D8D1] bg-white px-3 py-2 text-xs text-[#17212B]"
            >
              <option value="lite_mobilenet_v2">COCO-SSD Lite MobileNet v2 (Faster)</option>
              <option value="mobilenet_v2">COCO-SSD MobileNet v2 (Higher recall)</option>
            </select>
          </div>

          <div className="flex items-center gap-2.5 pt-5">
            <input
              id="zone-filter-toggle"
              type="checkbox"
              checked={draft.enableZoneFiltering}
              onChange={(e) => setDraft({ ...draft, enableZoneFiltering: e.target.checked })}
              className="h-4 w-4 accent-[#1D4E89]"
            />
            <label htmlFor="zone-filter-toggle" className="text-xs text-[#17212B]">
              Trigger conflict alerts only inside active polygon zones
            </label>
          </div>
        </div>
      </form>

      {/* Interactive Conflict Zone Polygon Editor */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-[#E2E4DF] bg-white p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-[#17212B]">
                Conflict zone polygon editor
              </h2>
              <p className="mt-0.5 text-xs text-[#6C7A89]">
                Click points on the frame to trace a crossing or conflict corridor polygon.
              </p>
            </div>
            <select
              value={previewImg}
              onChange={(e) => setPreviewImg(e.target.value)}
              className="rounded-lg border border-[#D4D8D1] bg-white px-3 py-1.5 text-xs text-[#17212B]"
              aria-label="Select reference image for zone drawing"
            >
              {SAMPLE_SCENES.map((s) => (
                <option key={s.id} value={s.imageUrl}>
                  {s.title}
                </option>
              ))}
            </select>
          </div>

          <div className="mt-4 overflow-hidden rounded-lg border border-[#E2E4DF] bg-[#EAECE6]">
            <canvas
              ref={canvasRef}
              onClick={handleCanvasClick}
              className="w-full h-auto block cursor-crosshair"
            />
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input
              type="text"
              value={zoneName}
              onChange={(e) => setZoneName(e.target.value)}
              placeholder="Zone name (e.g., West Crosswalk)"
              className="rounded-lg border border-[#D4D8D1] bg-[#F8F8F5] px-3 py-2 text-xs text-[#17212B]"
            />
            <input
              type="text"
              value={zoneDesc}
              onChange={(e) => setZoneDesc(e.target.value)}
              placeholder="Optional description"
              className="rounded-lg border border-[#D4D8D1] bg-[#F8F8F5] px-3 py-2 text-xs text-[#17212B]"
            />
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <span className="font-mono text-xs tabular-nums text-[#6C7A89]">
              {draftPoints.length} point{draftPoints.length === 1 ? '' : 's'} placed (min 3 required)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDraftPoints([])}
                disabled={draftPoints.length === 0}
                className="rounded-lg border border-[#D4D8D1] bg-white px-3 py-1.5 text-xs font-medium text-[#4A5968] hover:bg-[#F1F2EE] cursor-pointer disabled:opacity-40"
              >
                Clear Points
              </button>
              <button
                type="button"
                onClick={() => void handleSaveZone()}
                disabled={zoneSaving || draftPoints.length < 3 || !zoneName.trim()}
                className="rounded-lg bg-[#0F766E] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#0D625C] cursor-pointer disabled:opacity-40"
              >
                {zoneSaving ? 'Saving...' : 'Save Zone'}
              </button>
            </div>
          </div>
        </div>

        <div className="space-y-6 lg:col-span-5">
          <div className="rounded-xl border border-[#E2E4DF] bg-white p-6">
            <h3 className="font-display text-sm font-semibold text-[#17212B]">
              Configured zones ({zones.length})
            </h3>
            {zones.length === 0 ? (
              <p className="mt-4 text-xs text-[#6C7A89]">No conflict zones configured yet.</p>
            ) : (
              <div className="mt-4 divide-y divide-[#F1F2EE]">
                {zones.map((z) => (
                  <div key={z.id} className="flex items-start justify-between gap-3 py-3 text-xs">
                    <div>
                      <p className="font-medium text-[#17212B]">{z.name}</p>
                      <p className="mt-0.5 text-[#6C7A89]">
                        {z.description || 'Custom polygon region'} · {z.points.length} vertices
                      </p>
                      <button
                        onClick={() => void handleToggleZone(z)}
                        className="mt-1.5 text-[11px] font-medium text-[#1D4E89] hover:underline cursor-pointer"
                      >
                        {z.isActive ? 'Active (click to pause)' : 'Paused (click to activate)'}
                      </button>
                    </div>
                    <button
                      onClick={() => void handleDeleteZone(z.id)}
                      className="text-[#6C7A89] hover:text-[#B91C1C] cursor-pointer"
                      title="Delete zone"
                      aria-label={`Delete ${z.name}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[#E2E4DF] bg-white p-6">
            <h3 className="font-display text-sm font-semibold text-[#17212B]">
              Inference stack status
            </h3>
            <dl className="mt-3 space-y-2.5 text-xs">
              <div>
                <dt className="text-[#6C7A89]">Active live detector</dt>
                <dd className="mt-0.5 font-medium text-[#0F766E]">
                  TensorFlow.js COCO-SSD (in-browser, connected)
                </dd>
              </div>
              <div>
                <dt className="text-[#6C7A89]">Active storage</dt>
                <dd className="mt-0.5 font-medium text-[#17212B]">
                  Express + SQLite (<code className="font-mono">data/nearmiss_atlas.sqlite</code>)
                </dd>
              </div>
              <div>
                <dt className="text-[#6C7A89]">Local Python backend</dt>
                <dd className="mt-0.5 text-[#4A5968]">
                  Modular FastAPI + YOLOv8 + ByteTrack + OpenCV code is provided in <code className="font-mono text-[#17212B]">backend/</code> for local execution when Python and Ultralytics are installed. Not connected in this hosted browser runtime.
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </div>
    </div>
  );
}
