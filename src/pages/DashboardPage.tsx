import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Trash2, Video } from 'lucide-react';
import { api } from '../services/api';
import type { DashboardSummary } from '../types/atlas';
import { RiskText, formatClassLabel, formatSourceType, formatTimestamp } from '../components/RiskText';

interface DashboardPageProps {
  refreshKey: number;
  onNavigateAnalyze: () => void;
  onNavigateEvents: (jobId?: string) => void;
  onDataChanged: () => void;
}

const RISK_COLORS = {
  low: '#0F766E',
  medium: '#C2410C',
  high: '#B91C1C',
};

export function DashboardPage({
  refreshKey,
  onNavigateAnalyze,
  onNavigateEvents,
  onDataChanged,
}: DashboardPageProps) {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getDashboard()
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load dashboard metrics.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  const handleDeleteJob = async (jobId: string) => {
    setDeletingId(jobId);
    try {
      await api.deleteJob(jobId);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete analysis job.');
    } finally {
      setDeletingId(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-xl border border-[#E2E4DF] bg-white" />
          ))}
        </div>
        <div className="h-72 animate-pulse rounded-xl border border-[#E2E4DF] bg-white" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-[#F3C6C6] bg-[#FEF2F2] p-6 text-sm text-[#991B1B]">
        {error}
      </div>
    );
  }

  if (!data || data.totalJobs === 0) {
    return (
      <div className="rounded-xl border border-[#E2E4DF] bg-white p-10 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#EEF3F8] text-[#1D4E89]">
          <Video className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="mt-4 font-display text-xl font-semibold text-[#17212B]">
          No road footage analysed yet
        </h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[#4A5968]">
          NearMiss Atlas never displays fake placeholder analytics. Upload an MP4 video, enable your live camera, or run detection on a built-in Indian road sample scene to populate this dashboard with real measurements.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button
            onClick={onNavigateAnalyze}
            className="inline-flex items-center gap-2 rounded-lg bg-[#1D4E89] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#163D6B] transition-colors cursor-pointer"
          >
            Start First Analysis
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  }

  const riskChartData = [
    { name: 'Low Risk', value: data.riskDistribution.low, color: RISK_COLORS.low },
    { name: 'Medium Risk', value: data.riskDistribution.medium, color: RISK_COLORS.medium },
    { name: 'High Risk', value: data.riskDistribution.high, color: RISK_COLORS.high },
  ].filter((d) => d.value > 0);

  const classChartData = Object.entries(data.classTotals).map(([key, count]) => ({
    name: formatClassLabel(key),
    count,
  }));

  return (
    <div className="space-y-6">
      {/* Primary KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E2E4DF] bg-white p-5">
          <p className="text-xs font-medium text-[#6C7A89]">Videos & scenes analysed</p>
          <p className="mt-2 font-mono text-3xl font-semibold text-[#17212B] tabular-nums">
            {data.totalJobs}
          </p>
          <p className="mt-1 text-xs text-[#6C7A89]">Stored in local SQLite</p>
        </div>
        <div className="rounded-xl border border-[#E2E4DF] bg-white p-5">
          <p className="text-xs font-medium text-[#6C7A89]">Tracked road users</p>
          <p className="mt-2 font-mono text-3xl font-semibold text-[#17212B] tabular-nums">
            {data.totalTrackedUsers}
          </p>
          <p className="mt-1 text-xs text-[#6C7A89]">Unique track IDs assigned</p>
        </div>
        <div className="rounded-xl border border-[#E2E4DF] bg-white p-5">
          <p className="text-xs font-medium text-[#6C7A89]">Potential conflict events</p>
          <p className="mt-2 font-mono text-3xl font-semibold text-[#17212B] tabular-nums">
            {data.totalEvents}
          </p>
          <p className="mt-1 text-xs text-[#6C7A89]">
            <span className="text-[#B91C1C] font-medium tabular-nums">{data.riskDistribution.high} high</span>
            {' · '}
            <span className="text-[#C2410C] font-medium tabular-nums">{data.riskDistribution.medium} medium</span>
            {' · '}
            <span className="text-[#0F766E] font-medium tabular-nums">{data.riskDistribution.low} low</span>
          </p>
        </div>
        <div className="rounded-xl border border-[#E2E4DF] bg-white p-5">
          <p className="text-xs font-medium text-[#6C7A89]">Vulnerable interactions</p>
          <p className="mt-2 font-mono text-3xl font-semibold text-[#1D4E89] tabular-nums">
            {data.pedTwoWheelerEvents}
          </p>
          <p className="mt-1 text-xs text-[#6C7A89] tabular-nums">
            {data.pedestrianEvents} pedestrian · {data.twoWheelerEvents} two-wheeler
          </p>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-[#E2E4DF] bg-white p-6 lg:col-span-7">
          <div className="flex items-baseline justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-[#17212B]">
                Potential conflict timeline by analysis
              </h2>
              <p className="mt-0.5 text-xs text-[#6C7A89]">
                Actual recorded risk indicators per run (stacked Low, Medium, High)
              </p>
            </div>
          </div>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.timeline} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E4DF" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6C7A89' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#6C7A89' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #E2E4DF',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="low" stackId="a" name="Low Risk" fill={RISK_COLORS.low} radius={[0, 0, 0, 0]} />
                <Bar dataKey="medium" stackId="a" name="Medium Risk" fill={RISK_COLORS.medium} />
                <Bar dataKey="high" stackId="a" name="High Risk" fill={RISK_COLORS.high} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-[#E2E4DF] bg-white p-6 lg:col-span-5">
          <h2 className="font-display text-base font-semibold text-[#17212B]">
            Risk distribution
          </h2>
          <p className="mt-0.5 text-xs text-[#6C7A89]">
            Classification share across {data.totalEvents} recorded event{data.totalEvents === 1 ? '' : 's'}
          </p>
          {riskChartData.length === 0 ? (
            <div className="mt-8 flex h-48 items-center justify-center text-sm text-[#6C7A89]">
              No conflict events triggered across analysed scenes.
            </div>
          ) : (
            <div className="mt-3 grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={riskChartData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={48}
                      outerRadius={76}
                      paddingAngle={2}
                    >
                      {riskChartData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        border: '1px solid #E2E4DF',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-3 text-sm">
                {[
                  { label: 'High Risk', value: data.riskDistribution.high, color: RISK_COLORS.high },
                  { label: 'Medium Risk', value: data.riskDistribution.medium, color: RISK_COLORS.medium },
                  { label: 'Low Risk', value: data.riskDistribution.low, color: RISK_COLORS.low },
                ].map((item) => (
                  <div key={item.label} className="flex items-center justify-between border-b border-[#F1F2EE] pb-2">
                    <span className="flex items-center gap-2 text-[#4A5968]">
                      <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: item.color }} />
                      {item.label}
                    </span>
                    <span className="font-mono font-semibold text-[#17212B] tabular-nums">{item.value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Road User Mix + Recent Analyses */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-[#E2E4DF] bg-white p-6 lg:col-span-5">
          <h2 className="font-display text-base font-semibold text-[#17212B]">
            Detected road-user mix
          </h2>
          <p className="mt-0.5 text-xs text-[#6C7A89]">
            Unique tracked IDs across all stored analyses
          </p>
          <div className="mt-4 h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={classChartData} layout="vertical" margin={{ top: 4, right: 16, left: 12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E4DF" horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#6C7A89' }} />
                <YAxis type="category" dataKey="name" width={78} tick={{ fontSize: 11, fill: '#4A5968' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #E2E4DF',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" name="Tracked Users" fill="#1D4E89" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-[#E2E4DF] bg-white p-6 lg:col-span-7">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-base font-semibold text-[#17212B]">
              Recent analyses
            </h2>
            <button
              onClick={onNavigateAnalyze}
              className="text-xs font-medium text-[#1D4E89] hover:underline whitespace-nowrap cursor-pointer"
            >
              New analysis →
            </button>
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E2E4DF] text-xs font-medium text-[#6C7A89]">
                  <th className="py-2 pr-4">Source</th>
                  <th className="py-2 pr-4">Type</th>
                  <th className="py-2 pr-4 text-right">Users</th>
                  <th className="py-2 pr-4 text-right">Events</th>
                  <th className="py-2 pr-4 text-right">FPS</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F2EE]">
                {data.recentJobs.map((job) => (
                  <tr key={job.id} className="hover:bg-[#F8F8F5] transition-colors">
                    <td className="py-2.5 pr-4">
                      <div className="font-medium text-[#17212B] truncate max-w-[200px]" title={job.filename}>
                        {job.filename}
                      </div>
                      <div className="text-xs text-[#6C7A89] tabular-nums">
                        {job.framesProcessed} frame{job.framesProcessed === 1 ? '' : 's'}
                        {' · '}
                        {new Date(job.createdAt).toLocaleDateString()}
                      </div>
                    </td>
                    <td className="py-2.5 pr-4 text-xs text-[#4A5968] whitespace-nowrap">
                      {formatSourceType(job.sourceType)}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono text-xs tabular-nums text-[#17212B]">
                      {job.totalTrackedUsers}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono text-xs tabular-nums text-[#17212B]">
                      {job.eventCount}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono text-xs tabular-nums text-[#6C7A89]">
                      {job.avgFps.toFixed(1)}
                    </td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      <button
                        onClick={() => onNavigateEvents(job.id)}
                        className="mr-3 text-xs font-medium text-[#1D4E89] hover:underline cursor-pointer"
                      >
                        Inspect
                      </button>
                      <button
                        onClick={() => handleDeleteJob(job.id)}
                        disabled={deletingId === job.id}
                        className="inline-flex items-center text-[#6C7A89] hover:text-[#B91C1C] transition-colors cursor-pointer disabled:opacity-40"
                        title="Delete analysis run"
                        aria-label={`Delete ${job.filename}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Recent Conflict Events */}
      {data.recentEvents.length > 0 && (
        <div className="rounded-xl border border-[#E2E4DF] bg-white p-6">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-base font-semibold text-[#17212B]">
              Latest potential conflict indicators
            </h2>
            <button
              onClick={() => onNavigateEvents()}
              className="text-xs font-medium text-[#1D4E89] hover:underline cursor-pointer"
            >
              View all events →
            </button>
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E2E4DF] text-xs font-medium text-[#6C7A89]">
                  <th className="py-2 pr-4">Event ID</th>
                  <th className="py-2 pr-4">Time</th>
                  <th className="py-2 pr-4">Risk</th>
                  <th className="py-2 pr-4">Interaction</th>
                  <th className="py-2 pr-4">Zone</th>
                  <th className="py-2">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F2EE]">
                {data.recentEvents.map((ev) => (
                  <tr
                    key={ev.id}
                    onClick={() => onNavigateEvents(ev.jobId)}
                    className="cursor-pointer hover:bg-[#F8F8F5] transition-colors"
                  >
                    <td className="py-2.5 pr-4 font-mono text-xs text-[#17212B] whitespace-nowrap">
                      {ev.id}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-xs tabular-nums text-[#4A5968] whitespace-nowrap">
                      {formatTimestamp(ev.timestampSec)}
                    </td>
                    <td className="py-2.5 pr-4 text-xs">
                      <RiskText level={ev.riskLevel} />
                    </td>
                    <td className="py-2.5 pr-4 text-xs text-[#17212B] whitespace-nowrap">
                      {formatClassLabel(ev.primaryClass)} #{ev.primaryTrackId} / {formatClassLabel(ev.secondaryClass)} #{ev.secondaryTrackId}
                    </td>
                    <td className="py-2.5 pr-4 text-xs text-[#4A5968] whitespace-nowrap">
                      {ev.zoneName || 'Outside zone'}
                    </td>
                    <td className="py-2.5 text-xs text-[#4A5968] max-w-md truncate" title={ev.reason}>
                      {ev.reason}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
