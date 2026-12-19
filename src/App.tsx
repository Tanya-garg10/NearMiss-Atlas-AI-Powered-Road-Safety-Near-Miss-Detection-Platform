import { useCallback, useEffect, useState } from 'react';
import { LandingPage } from './pages/LandingPage';
import { WorkspaceLayout, type WorkspaceTab } from './layouts/WorkspaceLayout';
import { DashboardPage } from './pages/DashboardPage';
import { VideoAnalysisPage } from './pages/VideoAnalysisPage';
import { ConflictEventsPage } from './pages/ConflictEventsPage';
import { HeatmapPage } from './pages/HeatmapPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { api } from './services/api';
import { DEFAULT_SETTINGS, type ConflictZone, type DetectionSettings } from './types/atlas';

const PAGE_META: Record<WorkspaceTab, { title: string; subtitle: string }> = {
  dashboard: {
    title: 'Dashboard',
    subtitle: 'Summary analytics from real analysed footage and sample road scenes',
  },
  analyze: {
    title: 'Video Analysis',
    subtitle: 'Upload MP4/WebM footage, run built-in road scenes, or monitor a live camera feed',
  },
  events: {
    title: 'Conflict Events',
    subtitle: 'Filterable list of potential conflict indicators with evidence snapshots',
  },
  heatmap: {
    title: 'Risk Heatmap',
    subtitle: 'Normalised video-coordinate density and conflict zone distribution',
  },
  reports: {
    title: 'Reports',
    subtitle: 'Export timestamped event logs and executive summaries as CSV or PDF',
  },
  settings: {
    title: 'Settings',
    subtitle: 'Configure detection thresholds, model variant, and polygon conflict zones',
  },
};

export default function App() {
  const [view, setView] = useState<'landing' | 'workspace'>('landing');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('dashboard');
  const [settings, setSettings] = useState<DetectionSettings>(DEFAULT_SETTINGS);
  const [zones, setZones] = useState<ConflictZone[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const [focusedJobId, setFocusedJobId] = useState<string>('all');

  const loadConfig = useCallback(async () => {
    try {
      const [s, z] = await Promise.all([api.getSettings(), api.getZones()]);
      setSettings(s);
      setZones(z);
    } catch {
      // keep defaults cleanly if initial health check races startup
    }
  }, []);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const bumpRefresh = () => setRefreshKey((k) => k + 1);

  if (view === 'landing') {
    return (
      <LandingPage
        onStartAnalysing={() => {
          setActiveTab('analyze');
          setView('workspace');
        }}
        onOpenDashboard={() => {
          setActiveTab('dashboard');
          setView('workspace');
        }}
      />
    );
  }

  const meta = PAGE_META[activeTab];

  return (
    <WorkspaceLayout
      activeTab={activeTab}
      onSelectTab={(tab) => {
        if (tab !== 'events') setFocusedJobId('all');
        setActiveTab(tab);
      }}
      onGoHome={() => setView('landing')}
      pageTitle={meta.title}
      pageSubtitle={meta.subtitle}
      headerAction={
        activeTab !== 'analyze' ? (
          <button
            onClick={() => setActiveTab('analyze')}
            className="rounded-lg bg-[#1D4E89] px-4 py-2 text-xs font-medium text-white hover:bg-[#163D6B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            New Analysis
          </button>
        ) : undefined
      }
    >
      {activeTab === 'dashboard' && (
        <DashboardPage
          refreshKey={refreshKey}
          onNavigateAnalyze={() => setActiveTab('analyze')}
          onNavigateEvents={(jobId) => {
            setFocusedJobId(jobId || 'all');
            setActiveTab('events');
          }}
          onDataChanged={bumpRefresh}
        />
      )}

      {activeTab === 'analyze' && (
        <VideoAnalysisPage
          zones={zones}
          settings={settings}
          onJobSaved={() => bumpRefresh()}
          onOpenEvents={(jobId) => {
            setFocusedJobId(jobId);
            setActiveTab('events');
          }}
        />
      )}

      {activeTab === 'events' && (
        <ConflictEventsPage
          initialJobId={focusedJobId}
          zones={zones}
          refreshKey={refreshKey}
        />
      )}

      {activeTab === 'heatmap' && <HeatmapPage zones={zones} refreshKey={refreshKey} />}

      {activeTab === 'reports' && <ReportsPage refreshKey={refreshKey} />}

      {activeTab === 'settings' && (
        <SettingsPage
          settings={settings}
          zones={zones}
          onSettingsSaved={(next) => {
            setSettings(next);
            bumpRefresh();
          }}
          onZonesChanged={() => {
            void loadConfig();
            bumpRefresh();
          }}
        />
      )}
    </WorkspaceLayout>
  );
}
