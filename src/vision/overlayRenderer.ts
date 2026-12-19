import type { ConflictZone, RiskLevel, RoadUserClass, TrackedObject } from '../types/atlas';

const CLASS_COLORS: Record<RoadUserClass, string> = {
  person: '#0F766E',
  motorcycle: '#C2410C',
  bicycle: '#D97706',
  car: '#1D4E89',
  bus: '#4338CA',
  truck: '#475569',
};

const RISK_COLORS: Record<RiskLevel, string> = {
  low: '#0F766E',
  medium: '#C2410C',
  high: '#B91C1C',
};

export interface OverlayOptions {
  tracks: TrackedObject[];
  zones: ConflictZone[];
  activePairs: Array<{
    a: TrackedObject;
    b: TrackedObject;
    riskLevel: RiskLevel;
    distanceNorm: number;
  }>;
  showZones?: boolean;
  showTrails?: boolean;
  timestampSec?: number;
}

export function drawAnnotations(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  options: OverlayOptions
): void {
  const { tracks, zones, activePairs, showZones = true, showTrails = true, timestampSec } = options;

  // 1. Draw configured conflict zones
  if (showZones) {
    for (const z of zones) {
      if (!z.isActive || z.points.length < 3) continue;
      ctx.save();
      ctx.beginPath();
      z.points.forEach((p, idx) => {
        const px = p.x * width;
        const py = p.y * height;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fillStyle = 'rgba(29, 78, 137, 0.12)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(29, 78, 137, 0.85)';
      ctx.lineWidth = Math.max(1.5, width / 520);
      ctx.setLineDash([8, 5]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Zone label
      const labelX = z.points[0].x * width + 6;
      const labelY = Math.max(18, z.points[0].y * height + 16);
      ctx.font = `600 ${Math.max(11, Math.round(width / 82))}px "IBM Plex Mono", monospace`;
      const tw = ctx.measureText(z.name).width;
      ctx.fillStyle = 'rgba(23, 33, 43, 0.78)';
      ctx.fillRect(labelX - 4, labelY - 12, tw + 8, 17);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(z.name, labelX, labelY);
      ctx.restore();
    }
  }

  // 2. Draw proximity risk links between interacting road users
  for (const pair of activePairs) {
    const color = RISK_COLORS[pair.riskLevel];
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pair.a.footPoint.x, pair.a.footPoint.y);
    ctx.lineTo(pair.b.footPoint.x, pair.b.footPoint.y);
    ctx.strokeStyle = color;
    ctx.lineWidth = pair.riskLevel === 'high' ? Math.max(3, width / 280) : Math.max(2, width / 380);
    ctx.setLineDash(pair.riskLevel === 'low' ? [5, 5] : []);
    ctx.stroke();

    const mx = (pair.a.footPoint.x + pair.b.footPoint.x) / 2;
    const my = (pair.a.footPoint.y + pair.b.footPoint.y) / 2;
    const label = `${pair.riskLevel.toUpperCase()} ${(pair.distanceNorm * 100).toFixed(0)}%`;
    ctx.font = `600 ${Math.max(10, Math.round(width / 86))}px "IBM Plex Mono", monospace`;
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = color;
    ctx.fillRect(mx - tw / 2 - 4, my - 11, tw + 8, 17);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(label, mx - tw / 2, my + 2);
    ctx.restore();
  }

  // 3. Draw trajectory trails & bounding boxes
  const fontSize = Math.max(11, Math.round(width / 80));
  for (const tr of tracks) {
    const color = CLASS_COLORS[tr.className] || '#1D4E89';

    if (showTrails && tr.history.length > 1) {
      ctx.save();
      ctx.beginPath();
      tr.history.forEach((pt, idx) => {
        const px = pt.x * width;
        const py = pt.y * height;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.65;
      ctx.lineWidth = Math.max(1.8, width / 480);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(2, width / 420);
    ctx.strokeRect(tr.bbox.x, tr.bbox.y, tr.bbox.w, tr.bbox.h);

    const text = `#${tr.trackId} ${tr.className} ${Math.round(tr.confidence * 100)}%`;
    ctx.font = `600 ${fontSize}px "IBM Plex Mono", monospace`;
    const metrics = ctx.measureText(text);
    const labelH = fontSize + 7;
    const lx = Math.max(0, tr.bbox.x);
    const ly = tr.bbox.y > labelH + 2 ? tr.bbox.y - labelH : tr.bbox.y;

    ctx.fillStyle = color;
    ctx.fillRect(lx, ly, metrics.width + 10, labelH);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(text, lx + 5, ly + labelH - 5);

    // Subtle foot-point marker used as road-plane proxy
    ctx.beginPath();
    ctx.arc(tr.footPoint.x, tr.footPoint.y, Math.max(3, width / 320), 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
  }

  // 4. Optional timestamp watermark in top-right corner of annotated frames
  if (typeof timestampSec === 'number') {
    const mins = Math.floor(timestampSec / 60);
    const secs = (timestampSec % 60).toFixed(1).padStart(4, '0');
    const stamp = `t=${String(mins).padStart(2, '0')}:${secs}s · image coords`;
    ctx.save();
    ctx.font = `500 ${Math.max(11, Math.round(width / 84))}px "IBM Plex Mono", monospace`;
    const tw = ctx.measureText(stamp).width;
    ctx.fillStyle = 'rgba(23, 33, 43, 0.72)';
    ctx.fillRect(width - tw - 22, 10, tw + 12, 20);
    ctx.fillStyle = '#F8F8F5';
    ctx.fillText(stamp, width - tw - 16, 24);
    ctx.restore();
  }
}
