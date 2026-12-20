import React from 'react';
import { FileCheck2, History, Mic, ScanLine } from 'lucide-react';
import { useI18n } from '../../i18n';
import type { AppTab } from './HeaderBar';

export interface BottomNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
}

export function BottomNav({ activeTab, onSelectTab }: BottomNavProps) {
  const { t } = useI18n();

  const items: Array<{ id: AppTab; label: string; icon: React.ReactNode }> = [
    { id: 'scan', label: t.navScan, icon: <ScanLine className="w-5 h-5" /> },
    { id: 'live', label: t.navLive, icon: <Mic className="w-5 h-5" /> },
    {
      id: 'check',
      label: t.navCheck,
      icon: <FileCheck2 className="w-5 h-5" />,
    },
    {
      id: 'history',
      label: t.navHistory,
      icon: <History className="w-5 h-5" />,
    },
  ];

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-surface border-t border-subtle safe-bottom"
    >
      <div className="grid grid-cols-4 h-[64px]">
        {items.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`touch-target relative flex flex-col items-center justify-center gap-1 text-xs font-medium transition-opacity ${
                active ? 'text-primary font-semibold' : 'text-muted'
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 inset-x-6 h-[2.5px] bg-primary rounded-b"
                />
              )}
              {item.icon}
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
