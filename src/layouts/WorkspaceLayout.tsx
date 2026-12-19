import { useState } from 'react';
import {
  BarChart3,
  FileText,
  Flame,
  Home,
  LayoutDashboard,
  Menu,
  Settings,
  ShieldAlert,
  Video,
  X,
} from 'lucide-react';

export type WorkspaceTab =
  | 'dashboard'
  | 'analyze'
  | 'events'
  | 'heatmap'
  | 'reports'
  | 'settings';

interface WorkspaceLayoutProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  onGoHome: () => void;
  pageTitle: string;
  pageSubtitle?: string;
  headerAction?: React.ReactNode;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{ id: WorkspaceTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'analyze', label: 'Video Analysis', icon: Video },
  { id: 'events', label: 'Conflict Events', icon: ShieldAlert },
  { id: 'heatmap', label: 'Risk Heatmap', icon: Flame },
  { id: 'reports', label: 'Reports', icon: FileText },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function WorkspaceLayout({
  activeTab,
  onSelectTab,
  onGoHome,
  pageTitle,
  pageSubtitle,
  headerAction,
  children,
}: WorkspaceLayoutProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (tab: WorkspaceTab) => {
    onSelectTab(tab);
    setMobileOpen(false);
  };

  return (
    <div className="flex min-h-screen bg-[#F8F8F5] text-[#17212B]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:border-r lg:border-[#E2E4DF] lg:bg-white lg:shrink-0">
        <div className="flex h-16 items-center justify-between border-b border-[#E2E4DF] px-6">
          <button
            onClick={onGoHome}
            className="font-display text-base font-bold tracking-tight text-[#17212B] whitespace-nowrap cursor-pointer"
          >
            NearMiss Atlas
          </button>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-5" aria-label="Primary workspace navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleNav(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#EEF3F8] text-[#1D4E89]'
                    : 'text-[#4A5968] hover:bg-[#F1F2EE] hover:text-[#17212B]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#E2E4DF] p-4 space-y-2">
          <div className="flex items-start gap-2.5 text-xs text-[#6C7A89]">
            <BarChart3 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0F766E]" aria-hidden="true" />
            <p className="leading-snug">
              In-browser COCO-SSD detection · SQLite persistence
            </p>
          </div>
          <button
            onClick={onGoHome}
            className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-medium text-[#4A5968] hover:bg-[#F1F2EE] hover:text-[#17212B] transition-colors cursor-pointer"
          >
            <Home className="h-3.5 w-3.5" aria-hidden="true" />
            Overview Landing Page
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-[#17212B]/40"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="fixed inset-y-0 left-0 flex w-64 flex-col bg-white shadow-xl">
            <div className="flex h-16 items-center justify-between border-b border-[#E2E4DF] px-5">
              <span className="font-display text-base font-bold text-[#17212B]">NearMiss Atlas</span>
              <button
                onClick={() => setMobileOpen(false)}
                className="rounded-lg p-1.5 text-[#4A5968] hover:bg-[#F1F2EE]"
                aria-label="Close navigation menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 px-3 py-4">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => handleNav(item.id)}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#EEF3F8] text-[#1D4E89]'
                        : 'text-[#4A5968] hover:bg-[#F1F2EE] hover:text-[#17212B]'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="border-t border-[#E2E4DF] p-3">
              <button
                onClick={() => {
                  setMobileOpen(false);
                  onGoHome();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-[#4A5968] hover:bg-[#F1F2EE]"
              >
                <Home className="h-3.5 w-3.5" />
                Back to Landing Page
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-[#E2E4DF] bg-[#F8F8F5]/95 px-4 backdrop-blur-sm sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-[#4A5968] hover:bg-[#E8EBE5] lg:hidden cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate font-display text-lg font-semibold text-[#17212B]">
                {pageTitle}
              </h1>
              {pageSubtitle && (
                <p className="hidden truncate text-xs text-[#6C7A89] sm:block">
                  {pageSubtitle}
                </p>
              )}
            </div>
          </div>
          {headerAction && <div className="shrink-0">{headerAction}</div>}
        </header>

        <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
