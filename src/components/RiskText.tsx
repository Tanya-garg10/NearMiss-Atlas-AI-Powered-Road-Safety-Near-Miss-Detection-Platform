import type { RiskLevel } from '../types/atlas';

export function riskLabelText(level: RiskLevel): string {
  if (level === 'high') return 'High Risk';
  if (level === 'medium') return 'Medium Risk';
  return 'Low Risk';
}

export function riskTextColor(level: RiskLevel): string {
  if (level === 'high') return 'text-[#B91C1C]';
  if (level === 'medium') return 'text-[#C2410C]';
  return 'text-[#0F766E]';
}

export function RiskText({ level }: { level: RiskLevel }) {
  return (
    <span className={`font-medium whitespace-nowrap ${riskTextColor(level)}`}>
      {riskLabelText(level)}
    </span>
  );
}

export function formatTimestamp(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00.0';
  const m = Math.floor(sec / 60);
  const s = (sec % 60).toFixed(1).padStart(4, '0');
  return `${String(m).padStart(2, '0')}:${s}`;
}

export function formatSourceType(sourceType?: string): string {
  if (sourceType === 'live_camera') return 'Live Camera';
  if (sourceType === 'sample_scene') return 'Sample Scene';
  return 'Video Upload';
}

export function formatClassLabel(cls: string): string {
  if (cls === 'person') return 'Pedestrian';
  return cls.charAt(0).toUpperCase() + cls.slice(1);
}
