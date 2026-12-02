import React, { useState } from 'react';
import {
  Award,
  Bookmark,
  CheckCircle2,
  ChevronDown,
  CloudRain,
  Coffee,
  Eye,
  Heart,
  HelpCircle,
  Keyboard,
  LayoutGrid,
  Lock,
  LogOut,
  Radio,
  Share2,
  Shield,
  Sparkles,
  Unlock,
  Wifi,
} from 'lucide-react';
import type { PodGeometry, PodType, ReactionEvent, RoomSettings, RoomUser } from '../shared/types';
import type { ConnectionStatus } from '../engines/wsClient';
import { POD_CATALOG } from '../shared/layouts';
import { PWAInstallButton } from './PWAInstallButton';

interface TopBarProps {
  roomId: string;
  settings: RoomSettings;
  selfUser: RoomUser;
  pods: Record<PodType, PodGeometry>;
  connectionStatus: ConnectionStatus;
  pingMs: number | null;
  focusMode: boolean;
  onTogglePod: (podId: PodType) => void;
  onToggleFocusMode: () => void;
  onToggleRoomLock: () => void;
  onToggleWaitingRoom: () => void;
  onToggleRecording: () => void;
  onQuickBookmark: () => void;
  onSendReaction: (kind: ReactionEvent['kind']) => void;
  onOpenInvite: () => void;
  onOpenAtmosphere: () => void;
  onOpenShortcuts: () => void;
  onOpenSummary: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  roomId,
  settings,
  selfUser,
  pods,
  connectionStatus,
  pingMs,
  focusMode,
  onTogglePod,
  onToggleFocusMode,
  onToggleRoomLock,
  onToggleWaitingRoom,
  onToggleRecording,
  onQuickBookmark,
  onSendReaction,
  onOpenInvite,
  onOpenAtmosphere,
  onOpenShortcuts,
  onOpenSummary,
}) => {
  const [podsMenuOpen, setPodsMenuOpen] = useState(false);
  const [reactionsOpen, setReactionsOpen] = useState(false);
  const isHost = selfUser.role === 'host';
  const isStaff = selfUser.role === 'host' || selfUser.role === 'presenter';

  return (
    <header className="mocha-panel relative z-40 flex h-12 shrink-0 items-center justify-between gap-3 border-b border-[#D4A373]/18 px-3">
      {/* Brand + Room Info */}
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex items-center gap-2 whitespace-nowrap shrink-0">
          <svg viewBox="0 0 36 36" className="h-6 w-6" fill="none">
            <rect width="36" height="36" rx="8" fill="#261B16" stroke="#D4A373" strokeOpacity="0.4" />
            <path
              d="M11 11.5H18.5C21 11.5 23 13.4 23 15.8C23 17.3 22.1 18.6 20.8 19.3C22.7 20 24 21.8 24 23.8C24 26.4 21.8 28.5 19.2 28.5H11V11.5Z"
              stroke="#D4A373"
              strokeWidth="2.3"
              strokeLinejoin="round"
            />
            <path d="M15 19.3H20" stroke="#D4A373" strokeWidth="2.3" strokeLinecap="round" />
          </svg>
          <span className="text-sm font-bold text-[#F5EBE0]">b2کانکت</span>
        </div>

        <span className="hidden text-[#D4A373]/30 sm:inline" aria-hidden="true">
          /
        </span>
        <span className="hidden max-w-[200px] truncate text-xs font-medium text-[#F5EBE0] sm:inline">
          {settings.roomTitle}
        </span>
        <span className="hidden font-mono text-[11px] text-[#B8A69B] lg:inline" dir="ltr">
          {roomId}
        </span>

        {settings.isRecording && (
          <div
            role="status"
            className="flex items-center gap-1.5 rounded bg-[#B54848]/25 px-2 py-0.5 text-[11px] font-semibold text-[#F5EBE0] whitespace-nowrap shrink-0"
          >
            <Radio className="h-3.5 w-3.5 text-[#B54848]" />
            <span>در حال ضبط</span>
          </div>
        )}
      </div>

      {/* Center Workspace Menus (Pods, Reactions, Host Security) */}
      <div className="flex items-center gap-1.5">
        {/* Pods Dynamic Menu */}
        {isStaff && (
          <div className="relative">
            <button
              type="button"
              aria-expanded={podsMenuOpen}
              onClick={() => {
                setPodsMenuOpen((o) => !o);
                setReactionsOpen(false);
              }}
              className="flex items-center gap-1.5 rounded-lg border border-[#D4A373]/25 bg-[#261B16] px-2.5 py-1.5 text-xs font-medium text-[#F5EBE0] hover:border-[#D4A373] whitespace-nowrap shrink-0"
            >
              <LayoutGrid className="h-3.5 w-3.5 text-[#D4A373]" />
              <span>پادها</span>
              <ChevronDown className="h-3 w-3 text-[#B8A69B]" />
            </button>

            {podsMenuOpen && (
              <div className="mocha-glass absolute top-10 right-0 z-50 w-56 rounded-xl p-2 shadow-2xl">
                <div className="mb-1 px-2 text-[10px] font-semibold text-[#B8A69B]">
                  باز و بسته کردن پویای پادها
                </div>
                {(Object.keys(POD_CATALOG) as PodType[]).map((pid) => {
                  const visible = pods[pid]?.visible;
                  return (
                    <button
                      key={pid}
                      type="button"
                      onClick={() => onTogglePod(pid)}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs text-[#F5EBE0] hover:bg-[#D4A373]/15"
                    >
                      <span>{POD_CATALOG[pid].title}</span>
                      <span
                        className={`text-[10px] font-semibold ${
                          visible ? 'text-[#6B9080]' : 'text-[#B8A69B]/50'
                        }`}
                      >
                        {visible ? 'فعال' : 'مخفی'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Floating Reactions Menu */}
        <div className="relative">
          <button
            type="button"
            aria-expanded={reactionsOpen}
            onClick={() => {
              setReactionsOpen((o) => !o);
              setPodsMenuOpen(false);
            }}
            title="ارسال واکنش شناور"
            className="flex items-center gap-1 rounded-lg bg-[#261B16] px-2 py-1.5 text-xs text-[#D4A373] hover:bg-[#D4A373]/20 whitespace-nowrap shrink-0"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">واکنش</span>
          </button>

          {reactionsOpen && (
            <div className="mocha-glass absolute top-10 left-0 z-50 flex items-center gap-1 rounded-xl p-1.5 shadow-2xl">
              {(
                [
                  { kind: 'applause', icon: Award, label: 'تشویق' },
                  { kind: 'heart', icon: Heart, label: 'عالی' },
                  { kind: 'spark', icon: Sparkles, label: 'ایده' },
                  { kind: 'check', icon: CheckCircle2, label: 'متوجه شدم' },
                  { kind: 'question', icon: HelpCircle, label: 'سوال' },
                  { kind: 'coffee', icon: Coffee, label: 'استراحت' },
                ] as const
              ).map((r) => {
                const Icon = r.icon;
                return (
                  <button
                    key={r.kind}
                    type="button"
                    aria-label={r.label}
                    title={r.label}
                    onClick={() => {
                      onSendReaction(r.kind);
                      setReactionsOpen(false);
                    }}
                    className="rounded-lg p-2 text-[#D4A373] hover:bg-[#D4A373]/20"
                  >
                    <Icon className="h-4 w-4" />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Host Security & Recording Controls */}
        {isHost && (
          <>
            <button
              type="button"
              onClick={onToggleRoomLock}
              aria-pressed={settings.roomLocked}
              title={settings.roomLocked ? 'باز کردن درب کلاس' : 'قفل کردن درب کلاس'}
              aria-label={settings.roomLocked ? 'باز کردن درب کلاس' : 'قفل کردن درب کلاس'}
              className={`hidden rounded-lg p-1.5 sm:flex ${
                settings.roomLocked
                  ? 'bg-[#B54848]/25 text-[#B54848]'
                  : 'text-[#B8A69B] hover:bg-[#261B16] hover:text-[#F5EBE0]'
              }`}
            >
              {settings.roomLocked ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={onToggleWaitingRoom}
              aria-pressed={settings.waitingRoomEnabled}
              title={settings.waitingRoomEnabled ? 'اتاق انتظار فعال است' : 'فعال‌سازی اتاق انتظار'}
              aria-label="تنظیم اتاق انتظار"
              className={`hidden rounded-lg p-1.5 sm:flex ${
                settings.waitingRoomEnabled
                  ? 'bg-[#6B9080]/25 text-[#6B9080]'
                  : 'text-[#B8A69B] hover:bg-[#261B16] hover:text-[#F5EBE0]'
              }`}
            >
              <Shield className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={onToggleRecording}
              title={settings.isRecording ? 'توقف ضبط جلسه' : 'ضبط کلاس (WebM)'}
              aria-label={settings.isRecording ? 'توقف ضبط جلسه' : 'شروع ضبط جلسه'}
              className={`rounded-lg p-1.5 ${
                settings.isRecording
                  ? 'bg-[#B54848] text-white'
                  : 'text-[#B8A69B] hover:bg-[#261B16] hover:text-[#F5EBE0]'
              }`}
            >
              <Radio className="h-4 w-4" />
            </button>
          </>
        )}

        {isStaff && (
          <button
            type="button"
            onClick={onQuickBookmark}
            title="ثبت بوک‌مارک زمانی حین تدریس"
            aria-label="ثبت بوک‌مارک زمانی"
            className="hidden rounded-lg p-1.5 text-[#B8A69B] hover:bg-[#261B16] hover:text-[#D4A373] md:flex"
          >
            <Bookmark className="h-4 w-4" />
          </button>
        )}

        {/* Focus Mode */}
        <button
          type="button"
          onClick={onToggleFocusMode}
          aria-pressed={focusMode}
          title="حالت تمرکز (نمایش فقط محتوای اصلی)"
          aria-label="حالت تمرکز"
          className={`hidden rounded-lg p-1.5 md:flex ${
            focusMode
              ? 'bg-[#D4A373] text-[#140E0B]'
              : 'text-[#B8A69B] hover:bg-[#261B16] hover:text-[#F5EBE0]'
          }`}
        >
          <Eye className="h-4 w-4" />
        </button>

        {/* Atmosphere / Rain / Audio / Lite Settings */}
        <button
          type="button"
          onClick={onOpenAtmosphere}
          title="تنظیمات باران، صدا و حالت سبک"
          aria-label="تنظیمات محیط بارونی"
          className="rounded-lg p-1.5 text-[#D4A373] hover:bg-[#261B16]"
        >
          <CloudRain className="h-4 w-4" />
        </button>

        {/* Invite & QR Code */}
        <button
          type="button"
          onClick={onOpenInvite}
          title="دعوت به کلاس و QR کد"
          aria-label="لینک دعوت و کد اتاق"
          className="rounded-lg p-1.5 text-[#B8A69B] hover:bg-[#261B16] hover:text-[#F5EBE0]"
        >
          <Share2 className="h-4 w-4" />
        </button>

        {/* Keyboard Shortcuts */}
        <button
          type="button"
          onClick={onOpenShortcuts}
          title="میانبرهای صفحه‌کلید"
          aria-label="میانبرهای صفحه‌کلید"
          className="hidden rounded-lg p-1.5 text-[#B8A69B] hover:bg-[#261B16] hover:text-[#F5EBE0] lg:flex"
        >
          <Keyboard className="h-4 w-4" />
        </button>
      </div>

      {/* Right Zone: Connection Health, PWA, Exit */}
      <div className="flex items-center gap-2 shrink-0">
        <div
          title={
            connectionStatus === 'connected'
              ? `متصل به سرور (${pingMs ?? '--'}ms)`
              : 'در حال اتصال مجدد...'
          }
          className="hidden items-center gap-1 text-[11px] tabular-nums xl:flex"
        >
          <Wifi
            className={`h-3.5 w-3.5 ${
              connectionStatus === 'connected' ? 'text-[#6B9080]' : 'text-[#E09F3E]'
            }`}
          />
          <span className="text-[#B8A69B]">
            {connectionStatus === 'connected' ? (pingMs !== null ? `${pingMs}ms` : 'متصل') : 'اتصال مجدد'}
          </span>
        </div>

        <div className="hidden xl:block">
          <PWAInstallButton compact />
        </div>

        <button
          type="button"
          onClick={onOpenSummary}
          className="flex items-center gap-1.5 rounded-lg border border-[#B54848]/40 bg-[#B54848]/18 px-2.5 py-1.5 text-xs font-semibold text-[#F5EBE0] hover:bg-[#B54848] whitespace-nowrap shrink-0"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>{isHost ? 'پایان / گزارش' : 'خروج'}</span>
        </button>
      </div>
    </header>
  );
};
