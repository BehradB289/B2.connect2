import React from 'react';
import { MessageSquare, PenTool, Users, Video, Wrench } from 'lucide-react';

export type MobileTab = 'whiteboard' | 'video' | 'chat' | 'attendees' | 'tools';

interface MobileNavBarProps {
  activeTab: MobileTab;
  unreadChatCount: number;
  onlineCount: number;
  onSelectTab: (tab: MobileTab) => void;
}

export const MobileNavBar: React.FC<MobileNavBarProps> = ({
  activeTab,
  unreadChatCount,
  onlineCount,
  onSelectTab,
}) => {
  const items: Array<{
    id: MobileTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'whiteboard', label: 'تخته', icon: PenTool },
    { id: 'video', label: 'ویدیو', icon: Video },
    { id: 'chat', label: 'چت', icon: MessageSquare, badge: unreadChatCount },
    { id: 'attendees', label: 'کاربران', icon: Users, badge: onlineCount },
    { id: 'tools', label: 'ابزارها', icon: Wrench },
  ];

  return (
    <nav
      aria-label="ناوبری موبایل کلاس"
      className="mocha-panel z-40 flex h-14 shrink-0 items-center justify-around border-t border-[#D4A373]/18 px-1 landscape:h-11 md:hidden"
    >
      {items.map((item) => {
        const Icon = item.icon;
        const active = activeTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectTab(item.id)}
            aria-current={active ? 'page' : undefined}
            className={`relative flex min-h-[44px] min-w-[56px] flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-1 text-[10px] font-medium transition-colors ${
              active ? 'bg-[#D4A373]/18 text-[#D4A373]' : 'text-[#B8A69B]'
            }`}
          >
            <Icon className="h-4 w-4" />
            <span>{item.label}</span>
            {item.badge !== undefined && item.badge > 0 && item.id === 'chat' && (
              <span className="absolute top-1 left-2 rounded-full bg-[#B54848] px-1 text-[9px] font-bold text-white tabular-nums">
                {item.badge > 9 ? '9+' : item.badge}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
};
