import { useEffect, useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { api } from '../services/api';
import { exportReportPdf } from '../services/pdfExporter';
import type { AnalysisJob, ConflictEvent } from '../types/atlas';
import { RiskText, formatClassLabel, formatTimestamp } from '../components/RiskText';

interface ReportsPageProps {
  refreshKey: number;
}

export function ReportsPage({ refreshKey }: ReportsPageProps) {
  const [scopeJobId, setScopeJobId] = useState('all');
  const [allJobs, setAllJobs] = useState<AnalysisJob[]>([]);
  const [summary, setSummary] = useState<{
    generatedAt: string;
    jobs: AnalysisJob[];
    events: ConflictEvent[];
    disclaimer: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);

  useEffect(() => {
    api.getJobs().then(setAllJobs).catch(() => {});
  }, [refreshKey]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getReportSummary(scopeJobId)
      .then((res) => {
        if (active) setSummary(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load report data.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [scopeJobId, refreshKey]);

  const handleDownloadPdf = () => {
    if (!summary) return;
    setPdfBusy(true);
    try {
      const selectedJob = allJobs.find((j) => j.id === scopeJobId);
      exportReportPdf({
        ...summary,
        scopeLabel: selectedJob ? selectedJob.filename : 'All stored analyses',
      });
    } finally {
      setPdfBusy(false);
    }
  };

  const highCnt = summary?.events.filter((e) => e.riskLevel === 'high').length || 0;
  const medCnt = summary?.events.filter((e) => e.riskLevel === 'medium').length || 0;
  const lowCnt = summary?.events.filter((e) => e.riskLevel === 'low').length || 0;
  const trackedSum = summary?.jobs.reduce((acc, j) => acc + j.totalTrackedUsers, 0) || 0;

  return (
    <div className="space-y-6">
      {/* Export Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E2E4DF] bg-white p-5">
        <div>
          <h2 className="font-display text-base font-semibold text-[#17212B]">
            Export road safety analysis report
          </h2>
          <p className="mt-0.5 text-xs text-[#4A5968]">
            Generated directly from real SQLite records with uncertainty notes included.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={scopeJobId}
            onChange={(e) => setScopeJobId(e.target.value)}
            className="rounded-lg border border-[#D4D8D1] bg-white px-3 py-2 text-xs text-[#17212B]"
            aria-label="Select analysis report scope"
          >
            <option value="all">All analyses ({allJobs.length})</option>
            {allJobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.filename}
              </option>
            ))}
          </select>

          <a
            href={api.getCsvExportUrl(scopeJobId)}
            download
            className="inline-flex items-center gap-2 rounded-lg border border-[#D4D8D1] bg-[#F8F8F5] px-4 py-2 text-xs font-medium text-[#17212B] hover:bg-[#EAECE6] transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-[#0F766E]" aria-hidden="true" />
            Download CSV
          </a>

          <button
            onClick={handleDownloadPdf}
            disabled={pdfBusy || !summary}
            className="inline-flex items-center gap-2 rounded-lg bg-[#1D4E89] px-4 py-2 text-xs font-medium text-white hover:bg-[#163D6B] transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            {pdfBusy ? 'Generating PDF...' : 'Download PDF'}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-[#F3C6C6] bg-[#FEF2F2] p-4 text-sm text-[#991B1B]">
          {error}
        </div>
      )}

      {/* Report Preview */}
      <div className="rounded-xl border border-[#E2E4DF] bg-white p-6">
        <div className="flex items-start justify-between gap-4 border-b border-[#E2E4DF] pb-4">
          <div className="flex items-start gap-3">
            <FileText className="mt-0.5 h-5 w-5 text-[#1D4E89]" aria-hidden="true" />
            <div>
              <h3 className="font-display text-base font-semibold text-[#17212B]">
                Report preview
              </h3>
              <p className="text-xs text-[#6C7A89]">
                {summary ? `Snapshot compiled ${new Date(summary.generatedAt).toLocaleString()}` : 'Loading preview...'}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          <div>
            <p className="text-xs text-[#6C7A89]">Analyses</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#17212B]">
              {summary?.jobs.length ?? 0}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#6C7A89]">Tracked users</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#17212B]">
              {trackedSum}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#6C7A89]">High risk</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#B91C1C]">
              {highCnt}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#6C7A89]">Medium risk</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#C2410C]">
              {medCnt}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#6C7A89]">Low risk</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#0F766E]">
              {lowCnt}
            </p>
          </div>
        </div>

        {summary && (
          <div className="mt-5 rounded-lg bg-[#F8F8F5] p-3.5 text-xs leading-relaxed text-[#4A5968]">
            <strong className="font-semibold text-[#17212B]">Methodology disclaimer: </strong>
            {summary.disclaimer}
          </div>
        )}

        <div className="mt-6 overflow-x-auto">
          {loading ? (
            <div className="h-32 animate-pulse rounded-lg bg-[#F1F2EE]" />
          ) : !summary || summary.events.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#6C7A89]">
              No potential conflict events available for this report scope yet. Run a video or sample scene analysis first.
            </p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2E4DF] font-medium text-[#6C7A89]">
                  <th className="py-2 pr-3">Event ID</th>
                  <th className="py-2 pr-3">Time</th>
                  <th className="py-2 pr-3">Risk</th>
                  <th className="py-2 pr-3">Road Users</th>
                  <th className="py-2 pr-3">Img Dist</th>
                  <th className="py-2 pr-3">TTC</th>
                  <th className="py-2 pr-3">PET</th>
                  <th className="py-2">Zone</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F2EE]">
                {summary.events.slice(0, 60).map((ev) => (
                  <tr key={ev.id}>
                    <td className="py-2 pr-3 font-mono text-[#17212B] whitespace-nowrap">{ev.id}</td>
                    <td className="py-2 pr-3 font-mono tabular-nums text-[#4A5968] whitespace-nowrap">
                      {formatTimestamp(ev.timestampSec)}
                    </td>
                    <td className="py-2 pr-3 whitespace-nowrap">
                      <RiskText level={ev.riskLevel} />
                    </td>
                    <td className="py-2 pr-3 text-[#17212B] whitespace-nowrap">
                      {formatClassLabel(ev.primaryClass)} #{ev.primaryTrackId} / {formatClassLabel(ev.secondaryClass)} #{ev.secondaryTrackId}
                    </td>
                    <td className="py-2 pr-3 font-mono tabular-nums text-[#4A5968] whitespace-nowrap">
                      {(ev.minDistanceNorm * 100).toFixed(1)}% ({ev.minDistancePx}px)
                    </td>
                    <td className="py-2 pr-3 font-mono tabular-nums text-[#4A5968] whitespace-nowrap">
                      {ev.ttcValid && ev.ttcSec !== null ? `≈${ev.ttcSec.toFixed(1)}s` : 'N/A'}
                    </td>
                    <td className="py-2 pr-3 font-mono tabular-nums text-[#4A5968] whitespace-nowrap">
                      {ev.petValid && ev.petSec !== null ? `≈${ev.petSec.toFixed(1)}s` : 'N/A'}
                    </td>
                    <td className="py-2 text-[#4A5968] whitespace-nowrap">
                      {ev.zoneName || 'Outside zone'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
