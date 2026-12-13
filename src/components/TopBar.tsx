import React from 'react';
import { User } from 'firebase/auth';

export type ActiveTab = 'ringkasan' | 'input' | 'bulanan' | 'hasil' | 'panduan';

interface TopBarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  user: User | null;
  isAdmin: boolean;
  staffUserId: string | null;
  authReady: boolean;
  onOpenAccountModal: () => void;
}

const NAV_ITEMS: { id: ActiveTab; label: string }[] = [
  { id: 'ringkasan', label: 'Ringkasan' },
  { id: 'input', label: 'Input Data' },
  { id: 'bulanan', label: 'Rekap Bulanan' },
  { id: 'hasil', label: 'Hasil Data' },
  { id: 'panduan', label: 'Panduan Rumus' },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  user,
  isAdmin,
  staffUserId,
  authReady,
  onOpenAccountModal,
}) => {
  const accountLabel = isAdmin
    ? 'Akun Admin'
    : user
      ? `Akun (${(user.displayName || user.email || 'Pengguna').split(' ')[0]})`
      : staffUserId
        ? `Akun (${staffUserId.split('@')[0]})`
        : 'Akun';

  return (
    <header className="no-print sticky top-0 z-30 bg-white border-b border-slate-200">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('ringkasan')}
          className="text-lg font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 rounded"
        >
          PKP Kebonagung 2026
        </button>

        {/* Zone 2: 5 single-line text navigation links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`py-1 whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 ${
                  isActive
                    ? 'border-teal-700 text-teal-800 font-semibold'
                    : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center shrink-0">
          {!authReady ? (
            <span className="px-4 py-2 text-xs font-medium text-slate-500 whitespace-nowrap shrink-0">
              Memeriksa sesi...
            </span>
          ) : (
            <button
              type="button"
              onClick={onOpenAccountModal}
              title={user?.email || staffUserId || 'Pengaturan Akun'}
              className={`px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 ${
                isAdmin
                  ? 'text-white bg-teal-700 hover:bg-teal-800'
                  : 'text-slate-700 bg-slate-100 border border-slate-200 hover:bg-slate-200'
              }`}
            >
              {accountLabel}
            </button>
          )}
        </div>
      </div>

      {/* Mobile Nav Strip */}
      <div className="md:hidden border-t border-slate-200 bg-slate-50 px-4 flex items-center gap-4 overflow-x-auto">
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`py-2.5 text-xs font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                isActive
                  ? 'border-teal-700 text-teal-800 font-semibold'
                  : 'border-transparent text-slate-600'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </header>
  );
};
