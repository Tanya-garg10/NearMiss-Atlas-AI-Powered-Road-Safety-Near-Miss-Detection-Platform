import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { api } from '../services/api';
import type { AnalysisJob, ConflictEvent, ConflictZone } from '../types/atlas';
import { RiskText, formatClassLabel, formatSourceType, formatTimestamp } from '../components/RiskText';

interface ConflictEventsPageProps {
  initialJobId?: string;
  zones: ConflictZone[];
  refreshKey: number;
}

export function ConflictEventsPage({
  initialJobId = 'all',
  zones,
  refreshKey,
}: ConflictEventsPageProps) {
  const [events, setEvents] = useState<ConflictEvent[]>([]);
  const [jobs, setJobs] = useState<AnalysisJob[]>([]);
  const [selectedEvent, setSelectedEvent] = useState<ConflictEvent | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [riskFilter, setRiskFilter] = useState<'all' | 'high' | 'medium' | 'low'>('all');
  const [userTypeFilter, setUserTypeFilter] = useState('all');
  const [zoneFilter, setZoneFilter] = useState('all');
  const [jobFilter, setJobFilter] = useState(initialJobId || 'all');
  const [search, setSearch] = useState('');

  useEffect(() => {
    setJobFilter(initialJobId || 'all');
  }, [initialJobId]);

  useEffect(() => {
    api.getJobs().then(setJobs).catch(() => {});
  }, [refreshKey]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getEvents({
        risk: riskFilter,
        userType: userTypeFilter,
        zoneId: zoneFilter,
        jobId: jobFilter,
        search,
      })
      .then((rows) => {
        if (!active) return;
        setEvents(rows);
        setSelectedEvent((prev) =>
          prev && rows.some((r) => r.id === prev.id) ? rows.find((r) => r.id === prev.id) || rows[0] : rows[0] || null
        );
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load conflict events.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [riskFilter, userTypeFilter, zoneFilter, jobFilter, search, refreshKey]);

  return (
    <div className="space-y-5">
      {/* Filters Bar */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#E2E4DF] bg-white p-4">
        <div className="inline-flex items-center gap-1 rounded-lg bg-[#EAECE6] p-1">
          {(['all', 'high', 'medium', 'low'] as const).map((r) => (
            <button
              key={r}
              onClick={() => setRiskFilter(r)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors cursor-pointer whitespace-nowrap ${
                riskFilter === r
                  ? 'bg-white text-[#17212B] shadow-sm'
                  : 'text-[#4A5968] hover:text-[#17212B]'
              }`}
            >
              {r === 'all' ? 'All Risk' : r}
            </button>
          ))}
        </div>

        <select
          value={userTypeFilter}
          onChange={(e) => setUserTypeFilter(e.target.value)}
          className="rounded-lg border border-[#D4D8D1] bg-white px-3 py-2 text-xs text-[#17212B]"
          aria-label="Filter by road user interaction"
        >
          <option value="all">All road users</option>
          <option value="ped_two_wheeler">Pedestrian + Two-wheeler</option>
          <option value="pedestrian">Pedestrian involved</option>
          <option value="two_wheeler">Two-wheeler involved</option>
        </select>

        <select
          value={zoneFilter}
          onChange={(e) => setZoneFilter(e.target.value)}
          className="rounded-lg border border-[#D4D8D1] bg-white px-3 py-2 text-xs text-[#17212B]"
          aria-label="Filter by conflict zone"
        >
          <option value="all">All conflict zones</option>
          {zones.map((z) => (
            <option key={z.id} value={z.id}>
              {z.name}
            </option>
          ))}
        </select>

        <select
          value={jobFilter}
          onChange={(e) => setJobFilter(e.target.value)}
          className="max-w-[200px] rounded-lg border border-[#D4D8D1] bg-white px-3 py-2 text-xs text-[#17212B]"
          aria-label="Filter by analysis source"
        >
          <option value="all">All analyses</option>
          {jobs.map((j) => (
            <option key={j.id} value={j.id}>
              {j.filename}
            </option>
          ))}
        </select>

        <div className="relative min-w-[180px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#6C7A89]" aria-hidden="true" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search event ID, reason, zone..."
            className="w-full rounded-lg border border-[#D4D8D1] bg-[#F8F8F5] py-2 pl-8 pr-3 text-xs text-[#17212B] placeholder:text-[#6C7A89]"
          />
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-[#F3C6C6] bg-[#FEF2F2] p-4 text-sm text-[#991B1B]">
          {error}
        </div>
      )}

      {/* Split List + Inspector */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-[#E2E4DF] bg-white lg:col-span-7">
          <div className="border-b border-[#E2E4DF] px-5 py-3.5 flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-[#17212B]">
              Potential conflict events ({events.length})
            </h2>
            <span className="text-xs text-[#6C7A89]">Click any row to inspect snapshot</span>
          </div>

          {loading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-12 animate-pulse rounded-lg bg-[#F1F2EE]" />
              ))}
            </div>
          ) : events.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#6C7A89]">
              No potential conflict events match the current filters.
            </div>
          ) : (
            <div className="max-h-[600px] overflow-y-auto divide-y divide-[#F1F2EE]">
              {events.map((ev) => {
                const isSelected = selectedEvent?.id === ev.id;
                return (
                  <button
                    key={ev.id}
                    onClick={() => setSelectedEvent(ev)}
                    className={`flex w-full items-start justify-between gap-4 px-5 py-3.5 text-left transition-colors cursor-pointer ${
                      isSelected ? 'bg-[#EEF3F8]' : 'hover:bg-[#F8F8F5]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-medium text-[#17212B]">{ev.id}</span>
                        <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
                        <RiskText level={ev.riskLevel} />
                        <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
                        <span className="font-mono tabular-nums text-[#4A5968]">
                          {formatTimestamp(ev.timestampSec)}
                        </span>
                      </div>
                      <p className="mt-1 text-sm font-medium text-[#17212B]">
                        {formatClassLabel(ev.primaryClass)} #{ev.primaryTrackId} &amp; {formatClassLabel(ev.secondaryClass)} #{ev.secondaryTrackId}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-[#4A5968]">
                        {ev.zoneName || 'Outside configured zones'} · {ev.jobFilename}
                      </p>
                    </div>
                    <div className="shrink-0 text-right font-mono text-xs tabular-nums text-[#4A5968]">
                      {(ev.minDistanceNorm * 100).toFixed(1)}%
                      <div className="text-[11px] text-[#6C7A89]">{ev.minDistancePx} px</div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[#E2E4DF] bg-white p-5 lg:col-span-5">
          {!selectedEvent ? (
            <div className="flex h-64 items-center justify-center text-sm text-[#6C7A89]">
              Select a potential conflict event to view evidence details.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-mono text-xs text-[#6C7A89]">{selectedEvent.id}</p>
                  <h3 className="mt-0.5 font-display text-base font-semibold text-[#17212B]">
                    {formatClassLabel(selectedEvent.primaryClass)} #{selectedEvent.primaryTrackId} &amp; {formatClassLabel(selectedEvent.secondaryClass)} #{selectedEvent.secondaryTrackId}
                  </h3>
                </div>
                <RiskText level={selectedEvent.riskLevel} />
              </div>

              {selectedEvent.snapshotUrl ? (
                <div className="overflow-hidden rounded-lg border border-[#E2E4DF] bg-[#17212B]">
                  <img
                    src={selectedEvent.snapshotUrl}
                    alt={`Evidence snapshot for ${selectedEvent.id}`}
                    className="w-full object-contain max-h-64"
                  />
                </div>
              ) : (
                <div className="flex h-40 items-center justify-center rounded-lg border border-[#E2E4DF] bg-[#F8F8F5] text-xs text-[#6C7A89]">
                  No frame snapshot stored for this event.
                </div>
              )}

              <div className="rounded-lg bg-[#F8F8F5] p-3.5 text-xs leading-relaxed text-[#17212B]">
                <span className="font-semibold">Alert explanation: </span>
                {selectedEvent.reason}
              </div>

              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-[#E2E4DF] pt-4 text-xs">
                <div>
                  <dt className="text-[#6C7A89]">Video timestamp</dt>
                  <dd className="mt-0.5 font-mono font-medium tabular-nums text-[#17212B]">
                    {formatTimestamp(selectedEvent.timestampSec)} ({selectedEvent.timestampSec.toFixed(2)}s)
                  </dd>
                </div>
                <div>
                  <dt className="text-[#6C7A89]">Source</dt>
                  <dd className="mt-0.5 font-medium text-[#17212B]">
                    {formatSourceType(selectedEvent.sourceType)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#6C7A89]">Image separation</dt>
                  <dd className="mt-0.5 font-mono font-medium tabular-nums text-[#17212B]">
                    {(selectedEvent.minDistanceNorm * 100).toFixed(1)}% diag ({selectedEvent.minDistancePx} px)
                  </dd>
                </div>
                <div>
                  <dt className="text-[#6C7A89]">Conflict zone</dt>
                  <dd className="mt-0.5 font-medium text-[#17212B]">
                    {selectedEvent.zoneName || 'Outside configured zones'}
                  </dd>
                </div>
                <div className="col-span-2 border-t border-[#F1F2EE] pt-3">
                  <dt className="text-[#6C7A89]">Time-to-Collision (TTC) estimate</dt>
                  <dd className="mt-0.5 text-[#17212B]">
                    {selectedEvent.ttcValid && selectedEvent.ttcSec !== null ? (
                      <span className="font-mono font-semibold text-[#1D4E89] tabular-nums">
                        ≈ {selectedEvent.ttcSec.toFixed(2)}s
                      </span>
                    ) : (
                      <span className="font-medium text-[#6C7A89]">Not reliably estimable</span>
                    )}
                    <p className="mt-0.5 text-[11px] text-[#6C7A89]">{selectedEvent.ttcNote}</p>
                  </dd>
                </div>
                <div className="col-span-2 border-t border-[#F1F2EE] pt-3">
                  <dt className="text-[#6C7A89]">Post-Encroachment Time (PET) estimate</dt>
                  <dd className="mt-0.5 text-[#17212B]">
                    {selectedEvent.petValid && selectedEvent.petSec !== null ? (
                      <span className="font-mono font-semibold text-[#0F766E] tabular-nums">
                        ≈ {selectedEvent.petSec.toFixed(2)}s
                      </span>
                    ) : (
                      <span className="font-medium text-[#6C7A89]">Not reliably estimable</span>
                    )}
                    <p className="mt-0.5 text-[11px] text-[#6C7A89]">{selectedEvent.petNote}</p>
                  </dd>
                </div>
              </dl>

              <p className="border-t border-[#E2E4DF] pt-3 text-[11px] text-[#6C7A89]">
                Note: Frame coordinates ({selectedEvent.centerXNorm.toFixed(3)}, {selectedEvent.centerYNorm.toFixed(3)}) are uncalibrated monocular image measurements, not real-world GPS or metric distance.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
