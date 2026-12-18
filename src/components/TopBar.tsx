import { KeyRound } from 'lucide-react';

export type AppTab = 'workbench' | 'explorer' | 'inspector';

interface TopBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onOpenByok: () => void;
  byokActive: boolean;
}

const NAV_ITEMS: { id: AppTab; label: string }[] = [
  { id: 'workbench', label: 'Workbench' },
  { id: 'explorer', label: 'Grant Explorer' },
  { id: 'inspector', label: 'Manifest & Firewall' },
];

export function TopBar({ activeTab, onSelectTab, onOpenByok, byokActive }: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#1F2A44] bg-[#0B1020]/95 backdrop-blur-sm">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('workbench')}
          className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 rounded-md"
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <rect
              x="2"
              y="2"
              width="20"
              height="20"
              rx="5"
              fill="#131A2E"
              stroke="#6366F1"
              strokeWidth="1.5"
            />
            <circle cx="8" cy="8" r="2" fill="#818CF8" />
            <circle cx="16" cy="8" r="2" fill="#34D399" />
            <circle cx="12" cy="16" r="2" fill="#FBBF24" />
            <path
              d="M9.6 8H14.4M8.9 9.7L11.1 14.3M15.1 9.7L12.9 14.3"
              stroke="#64748B"
              strokeWidth="1.25"
            />
          </svg>
          <span className="font-display text-base sm:text-lg font-semibold tracking-tight text-slate-100">
            OpenGrant Mesh
          </span>
        </button>

        {/* Zone 2: Clean Typography Navigation Links */}
        <nav
          aria-label="Primary sections"
          className="flex items-center gap-5 sm:gap-7 overflow-x-auto"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative py-5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:text-white ${
                  isActive ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {item.label}
                {isActive && (
                  <span className="absolute inset-x-0 bottom-0 h-0.5 bg-indigo-400 rounded-full" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={onOpenByok}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
              byokActive
                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/20'
                : 'bg-indigo-600 text-white hover:bg-indigo-500'
            }`}
          >
            <KeyRound className="w-4 h-4 shrink-0" />
            <span>{byokActive ? 'API Key Active' : 'API Key / Model'}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
