import React from 'react';
import { Briefcase, FileCheck2, LogOut, Shield, UserCircle2 } from 'lucide-react';
import { sortModesByPriority, useAuth } from '../context/AuthContext';
import type { AllowedMode } from '../types';

export type MainTab = 'profile' | 'work' | 'users';

interface TopNavbarProps {
  activeTab: MainTab;
  onSelectTab: (tab: MainTab) => void;
  onOpenTemplatePreview: () => void;
}

export const TopNavbar: React.FC<TopNavbarProps> = ({
  activeTab,
  onSelectTab,
  onOpenTemplatePreview,
}) => {
  const { user, activeMode, setActiveMode, logout } = useAuth();
  if (!user) return null;

  const hasModes = user.allowed_modes.length > 0;
  const showModeSwitcher = user.allowed_modes.length > 1;

  const handleModeClick = (mode: AllowedMode) => {
    setActiveMode(mode);
    if (activeTab !== 'work') {
      onSelectTab('work');
    }
  };

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-[#E2E8F0]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="min-h-16 py-2 flex flex-wrap items-center justify-between gap-3">
          {/* App Brand */}
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-[#2563EB] text-white flex items-center justify-center font-bold text-sm shadow-xs">
              CB
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold text-[#0F172A] tracking-tight">
                  Conveyance Bill Management
                </span>
                <button
                  type="button"
                  onClick={onOpenTemplatePreview}
                  className="hidden sm:inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-[#EFF6FF] hover:border-blue-200 px-2 py-0.5 text-[11px] font-medium text-[#475569] hover:text-[#2563EB] transition-colors cursor-pointer"
                >
                  <FileCheck2 className="w-3 h-3" aria-hidden="true" />
                  <span>conveyance.pdf</span>
                </button>
              </div>
              <p className="text-xs text-[#64748B]">Digital Bill Management System</p>
            </div>
          </div>

          {/* Primary Tabs */}
          <nav aria-label="Primary sections" className="order-3 lg:order-2 w-full lg:w-auto">
            <div
              role="tablist"
              aria-label="Dashboard workspace tabs"
              className="flex items-center gap-1 border-t lg:border-t-0 border-[#E2E8F0] pt-2 lg:pt-0 overflow-x-auto"
            >
              {user.is_super_admin && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'users'}
                  onClick={() => onSelectTab('users')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-t-md whitespace-nowrap transition-colors cursor-pointer ${activeTab === 'users'
                    ? 'text-[#2563EB] bg-[#EFF6FF]/60'
                    : 'text-[#475569] hover:text-[#0F172A] hover:bg-slate-50'
                    }`}
                >
                  <Shield className="w-4 h-4" aria-hidden="true" />
                  <span>User Management</span>
                </button>
              )}

              {hasModes && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'work'}
                  onClick={() => onSelectTab('work')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-t-md whitespace-nowrap transition-colors cursor-pointer ${activeTab === 'work'
                    ? 'text-[#2563EB] bg-[#EFF6FF]/60'
                    : 'text-[#475569] hover:text-[#0F172A] hover:bg-slate-50'
                    }`}
                >
                  <Briefcase className="w-4 h-4" aria-hidden="true" />
                  <span>Work</span>
                  {activeMode && (
                    <span className="ml-1 rounded-full bg-blue-100 text-[#2563EB] px-2 py-0.5 text-[11px] font-semibold">
                      {activeMode}
                    </span>
                  )}
                </button>
              )}

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'profile'}
                onClick={() => onSelectTab('profile')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-t-md whitespace-nowrap transition-colors cursor-pointer ${activeTab === 'profile'
                  ? 'text-[#2563EB] bg-[#EFF6FF]/60'
                  : 'text-[#475569] hover:text-[#0F172A] hover:bg-slate-50'
                  }`}
              >
                <UserCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>Profile</span>
              </button>
            </div>
          </nav>

          {/* Mode Switcher + User Badge + Logout */}
          <div className="order-2 lg:order-3 flex items-center gap-3">
            {showModeSwitcher && (
              <div
                role="group"
                aria-label="Active mode switcher"
                className="inline-flex items-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-0.5"
              >
                {sortModesByPriority(user.allowed_modes).map((mode) => {
                  const isActive = activeMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => handleModeClick(mode)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${isActive
                        ? 'bg-[#2563EB] text-white shadow-xs'
                        : 'text-[#475569] hover:text-[#0F172A]'
                        }`}
                    >
                      {mode}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="hidden sm:flex flex-col items-end text-right">
              <span className="text-xs font-semibold text-[#0F172A]">
                {user.employee_name || user.full_name}
              </span>
              <span className="text-[11px] text-[#64748B]">{user.role_type}</span>
            </div>

            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white hover:bg-red-50 hover:border-red-200 hover:text-red-700 px-3 py-1.5 text-xs font-medium text-[#475569] transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Logout</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};
