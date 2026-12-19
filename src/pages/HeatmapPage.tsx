import { useEffect, useRef, useState } from 'react';
import { api } from '../services/api';
import type { ConflictZone, HeatmapResponse } from '../types/atlas';

interface HeatmapPageProps {
  zones: ConflictZone[];
  refreshKey: number;
}

export function HeatmapPage({ zones, refreshKey }: HeatmapPageProps) {
  const [data, setData] = useState<HeatmapResponse | null>(null);
  const [jobFilter, setJobFilter] = useState('all');
  const [layer, setLayer] = useState<'both' | 'conflicts' | 'density'>('both');
  const [showZones, setShowZones] = useState(true);
  const [bgFrameUrl, setBgFrameUrl] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getHeatmap(jobFilter)
      .then((res) => {
        if (!active) return;
        setData(res);
        if (!bgFrameUrl && res.referenceFrames.length > 0) {
          setBgFrameUrl(res.referenceFrames[0].url);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load heatmap data.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobFilter, refreshKey]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !data) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = 960;
    const height = 540;
    canvas.width = width;
    canvas.height = height;

    const renderOverlay = () => {
      // Grid lines so coordinate space is unmistakable
      ctx.save();
      ctx.strokeStyle = bgFrameUrl ? 'rgba(255,255,255,0.16)' : 'rgba(23,33,43,0.08)';
      ctx.lineWidth = 1;
      for (let i = 1; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo((width / 4) * i, 0);
        ctx.lineTo((width / 4) * i, height);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, (height / 4) * i);
        ctx.lineTo(width, (height / 4) * i);
        ctx.stroke();
      }
      ctx.restore();

      // Heat density circles
      if (layer === 'both' || layer === 'density') {
        for (const pt of data.points) {
          const px = pt.xNorm * width;
          const py = pt.yNorm * height;
          const radius = pt.riskLevel === 'high' ? 46 : pt.riskLevel === 'medium' ? 38 : 28;
          const grad = ctx.createRadialGradient(px, py, 2, px, py, radius);
          if (pt.riskLevel === 'high') {
            grad.addColorStop(0, 'rgba(185, 28, 28, 0.55)');
            grad.addColorStop(1, 'rgba(185, 28, 28, 0)');
          } else if (pt.riskLevel === 'medium') {
            grad.addColorStop(0, 'rgba(194, 65, 12, 0.45)');
            grad.addColorStop(1, 'rgba(194, 65, 12, 0)');
          } else {
            grad.addColorStop(0, 'rgba(29, 78, 137, 0.28)');
            grad.addColorStop(1, 'rgba(29, 78, 137, 0)');
          }
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(px, py, radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Configured polygon conflict zones
      if (showZones) {
        for (const z of zones) {
          if (!z.isActive || z.points.length < 3) continue;
          ctx.save();
          ctx.beginPath();
          z.points.forEach((p, idx) => {
            if (idx === 0) ctx.moveTo(p.x * width, p.y * height);
            else ctx.lineTo(p.x * width, p.y * height);
          });
          ctx.closePath();
          ctx.fillStyle = 'rgba(15, 118, 110, 0.14)';
          ctx.fill();
          ctx.strokeStyle = '#0F766E';
          ctx.lineWidth = 2;
          ctx.setLineDash([7, 5]);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.font = '600 12px "IBM Plex Mono", monospace';
          ctx.fillStyle = 'rgba(23,33,43,0.8)';
          const tw = ctx.measureText(z.name).width;
          ctx.fillRect(z.points[0].x * width, Math.max(4, z.points[0].y * height - 18), tw + 10, 18);
          ctx.fillStyle = '#FFFFFF';
          ctx.fillText(z.name, z.points[0].x * width + 5, Math.max(17, z.points[0].y * height - 5));
          ctx.restore();
        }
      }

      // Explicit conflict event markers
      if (layer === 'both' || layer === 'conflicts') {
        for (const ev of data.eventLocations) {
          const px = ev.xNorm * width;
          const py = ev.yNorm * height;
          const fill =
            ev.riskLevel === 'high'
              ? '#B91C1C'
              : ev.riskLevel === 'medium'
              ? '#C2410C'
              : '#0F766E';
          ctx.beginPath();
          ctx.arc(px, py, 6.5, 0, Math.PI * 2);
          ctx.fillStyle = fill;
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = '#FFFFFF';
          ctx.stroke();
        }
      }
    };

    ctx.clearRect(0, 0, width, height);
    if (bgFrameUrl) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        ctx.drawImage(img, 0, 0, width, height);
        ctx.fillStyle = 'rgba(23, 33, 43, 0.22)';
        ctx.fillRect(0, 0, width, height);
        renderOverlay();
      };
      img.onerror = () => {
        ctx.fillStyle = '#F1F2EE';
        ctx.fillRect(0, 0, width, height);
        renderOverlay();
      };
      img.src = bgFrameUrl;
    } else {
      ctx.fillStyle = '#F1F2EE';
      ctx.fillRect(0, 0, width, height);
      renderOverlay();
    }
  }, [data, bgFrameUrl, layer, showZones, zones]);

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-[#E2E4DF] bg-white p-4 text-xs leading-relaxed text-[#4A5968]">
        <strong className="font-semibold text-[#17212B]">Coordinate system notice:</strong>{' '}
        This visual shows a <strong className="font-medium text-[#17212B]">video-coordinate frame heatmap (0..1 normalised camera plane)</strong>, not a geographic GPS map. It highlights where tracked road users and potential conflict indicators cluster inside analysed camera views.
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#E2E4DF] bg-white p-4">
        <div className="inline-flex items-center gap-1 rounded-lg bg-[#EAECE6] p-1">
          {(
            [
              { id: 'both', label: 'Density + Events' },
              { id: 'conflicts', label: 'Events Only' },
              { id: 'density', label: 'Track Density' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              onClick={() => setLayer(item.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                layer === item.id ? 'bg-white text-[#17212B] shadow-sm' : 'text-[#4A5968]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <select
          value={jobFilter}
          onChange={(e) => setJobFilter(e.target.value)}
          className="rounded-lg border border-[#D4D8D1] bg-white px-3 py-2 text-xs text-[#17212B]"
          aria-label="Filter heatmap by analysis job"
        >
          <option value="all">All analysed frames</option>
          {data?.referenceFrames.map((rf) => (
            <option key={rf.jobId} value={rf.jobId}>
              {rf.filename}
            </option>
          ))}
        </select>

        <select
          value={bgFrameUrl}
          onChange={(e) => setBgFrameUrl(e.target.value)}
          className="rounded-lg border border-[#D4D8D1] bg-white px-3 py-2 text-xs text-[#17212B]"
          aria-label="Select reference background frame"
        >
          <option value="">Coordinate grid only</option>
          {data?.referenceFrames.map((rf) => (
            <option key={rf.jobId} value={rf.url}>
              Frame: {rf.filename}
            </option>
          ))}
        </select>

        <label className="ml-auto inline-flex items-center gap-2 text-xs font-medium text-[#4A5968] cursor-pointer">
          <input
            type="checkbox"
            checked={showZones}
            onChange={(e) => setShowZones(e.target.checked)}
            className="h-4 w-4 accent-[#1D4E89]"
          />
          Show conflict zones
        </label>
      </div>

      {error && (
        <div className="rounded-xl border border-[#F3C6C6] bg-[#FEF2F2] p-4 text-sm text-[#991B1B]">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-[#E2E4DF] bg-white p-4 lg:col-span-8">
          <div className="overflow-hidden rounded-lg border border-[#E2E4DF] bg-[#F1F2EE]">
            <canvas ref={canvasRef} className="w-full h-auto block" />
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#6C7A89]">
            <div className="flex items-center gap-4">
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#B91C1C]" />
                High Risk Event
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#C2410C]" />
                Medium Risk Event
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#0F766E]" />
                Low Risk Event
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#1D4E89]/60" />
                Track Density
              </span>
            </div>
            <span className="font-mono tabular-nums">
              {loading ? 'Loading...' : `${data?.points.length || 0} samples · ${data?.eventLocations.length || 0} conflict points`}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-[#E2E4DF] bg-white p-5 lg:col-span-4">
          <h2 className="font-display text-base font-semibold text-[#17212B]">
            Conflict zone breakdown
          </h2>
          <p className="mt-0.5 text-xs text-[#6C7A89]">
            Potential conflict events recorded inside each configured polygon zone.
          </p>

          {!data || data.zoneStats.length === 0 ? (
            <p className="mt-6 text-xs text-[#6C7A89]">No conflict zones configured.</p>
          ) : (
            <div className="mt-4 divide-y divide-[#F1F2EE]">
              {data.zoneStats.map((zs) => (
                <div key={zs.zoneId} className="py-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[#17212B]">{zs.zoneName}</span>
                    <span className="font-mono font-semibold tabular-nums text-[#17212B]">
                      {zs.eventCount}
                    </span>
                  </div>
                  <p className="mt-1 font-mono text-[11px] tabular-nums text-[#6C7A89]">
                    <span className="text-[#B91C1C]">{zs.highCount} high</span>
                    {' · '}
                    <span className="text-[#C2410C]">{zs.mediumCount} med</span>
                    {' · '}
                    <span className="text-[#0F766E]">{zs.lowCount} low</span>
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
