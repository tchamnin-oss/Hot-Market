import { ShoppingBasket } from 'lucide-react';
import type { AppTab } from '../types';

interface TopBarProps {
  activeTab: AppTab;
  onChangeTab: (tab: AppTab) => void;
  cartCount: number;
  historyCount: number;
  teamName: string | null;
  memberCount: number;
  onOpenTeam: () => void;
  onOpenOrder: () => void;
}

export function TopBar({
  activeTab,
  onChangeTab,
  cartCount,
  historyCount,
  teamName,
  memberCount,
  onOpenTeam,
  onOpenOrder,
}: TopBarProps) {
  const navItems: { id: AppTab; label: string }[] = [
    { id: 'order', label: 'สั่งตลาด' },
    { id: 'history', label: historyCount > 0 ? `ประวัติ (${historyCount})` : 'ประวัติใบสั่ง' },
  ];

  const teamLabel = teamName
    ? `ทีม: ${teamName}${memberCount > 1 ? ` (${memberCount})` : ''}`
    : 'ใช้ร่วมกันในทีม';

  return (
    <header className="no-print sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-zinc-200">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => onChangeTab('order')}
          className="font-display text-lg sm:text-xl font-bold tracking-tight text-zinc-900 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 rounded"
        >
          ครัวร้อน
        </button>

        {/* Zone 2: Clean single-line text navigation links */}
        <nav aria-label="เมนูหลัก" className="flex items-center gap-4 sm:gap-7 overflow-x-auto">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeTab(item.id)}
                className={`relative py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 rounded tabular-nums ${
                  isActive
                    ? 'text-emerald-900 font-semibold'
                    : 'text-zinc-500 hover:text-zinc-900'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-0.5 bg-emerald-800 rounded-full"
                  />
                )}
              </button>
            );
          })}
          <button
            type="button"
            onClick={onOpenTeam}
            className={`py-2 text-sm font-medium whitespace-nowrap shrink-0 max-w-[160px] truncate transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 rounded tabular-nums ${
              teamName
                ? 'text-emerald-800 hover:text-emerald-950 font-semibold'
                : 'text-zinc-500 hover:text-zinc-900'
            }`}
          >
            {teamLabel}
          </button>
        </nav>

        {/* Zone 3: 1 primary action */}
        <button
          type="button"
          onClick={onOpenOrder}
          className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
        >
          <ShoppingBasket className="w-4 h-4 shrink-0" />
          <span>{cartCount > 0 ? `ใบสั่ง (${cartCount})` : 'ใบสั่งวันนี้'}</span>
        </button>
      </div>
    </header>
  );
}
