import { LayoutDashboard, RefreshCw, Settings, Sparkles, Wallet, X } from "lucide-react";
import type { NavTab } from "../types";

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  trackedCount: number;
  cooldownSec: number;
  lastSyncAt: number | null;
  hasMonobankToken: boolean;
  isSyncing: boolean;
  onQuickSync: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  activeTab,
  onSelectTab,
  trackedCount,
  cooldownSec,
  lastSyncAt,
  hasMonobankToken,
  isSyncing,
  onQuickSync,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navItems: { id: NavTab; label: string; icon: typeof LayoutDashboard }[] = [
    { id: "dashboard", label: "Дашборд", icon: LayoutDashboard },
    { id: "ai", label: "AI-Аналіз", icon: Sparkles },
    { id: "settings", label: "Налаштування", icon: Settings },
  ];

  const lastSyncLabel = lastSyncAt
    ? new Intl.DateTimeFormat("uk-UA", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(lastSyncAt * 1000))
    : "не виконувалась";

  const content = (
    <div className="flex h-full w-[240px] flex-col bg-[#0F1013] border-r border-[#26292E]">
      <div className="flex h-14 items-center justify-between px-4 border-b border-[#26292E]">
        <div className="flex items-center gap-2.5">
          <Wallet className="h-4 w-4 text-[#3B82F6]" />
          <span className="text-[14px] font-semibold tracking-tight text-[#F2F4F7]">
            Фінансовий трекер
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden rounded-[6px] p-1 text-[#9CA3AF] hover:bg-[#1A1D21] hover:text-[#F2F4F7] transition-colors duration-150"
          aria-label="Закрити меню"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 px-2.5 py-3 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                onCloseMobile();
              }}
              className={`flex w-full items-center gap-2.5 rounded-[6px] px-3 py-2 text-[13px] font-medium transition-colors duration-150 ${
                active
                  ? "bg-[#1A1D21] text-[#F2F4F7] border border-[#26292E]"
                  : "text-[#9CA3AF] border border-transparent hover:bg-[#141619] hover:text-[#F2F4F7]"
              }`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${active ? "text-[#3B82F6]" : "text-[#6B7280]"}`} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="border-t border-[#26292E] p-3 space-y-2.5">
        <div className="space-y-1 text-[12px]">
          <div className="flex items-center justify-between text-[#9CA3AF]">
            <span>Рахунків у трекінгу</span>
            <span className="tabular-nums font-medium text-[#F2F4F7]">{trackedCount}</span>
          </div>
          <div className="flex items-center justify-between text-[#9CA3AF]">
            <span>Синхронізація</span>
            <span className="tabular-nums text-[#6B7280]">{lastSyncLabel}</span>
          </div>
        </div>

        <button
          type="button"
          disabled={!hasMonobankToken || cooldownSec > 0 || isSyncing}
          onClick={onQuickSync}
          className="flex w-full items-center justify-center gap-2 rounded-[6px] border border-[#26292E] bg-[#141619] px-3 py-1.5 text-[12px] font-medium text-[#F2F4F7] hover:bg-[#1A1D21] disabled:cursor-not-allowed disabled:opacity-50 transition-colors duration-150"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? "animate-spin" : ""}`} />
          <span className="tabular-nums">
            {isSyncing
              ? "Завантаження..."
              : cooldownSec > 0
                ? `Кулдаун ${cooldownSec} с`
                : "Синхронізувати"}
          </span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block sticky top-0 h-screen shrink-0">{content}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/60"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
