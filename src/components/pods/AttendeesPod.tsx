import React, { useMemo, useState } from 'react';
import {
  Award,
  Ban,
  Camera,
  Check,
  Clock,
  Coffee,
  Crown,
  Dice5,
  Download,
  FastForward,
  Hand,
  Mic,
  MicOff,
  Monitor,
  PenTool,
  Rewind,
  Shield,
  Star,
  ThumbsDown,
  ThumbsUp,
  UserMinus,
  X,
} from 'lucide-react';
import type {
  AttendanceRecord,
  RoomSettings,
  RoomUser,
  UnderstandingVote,
  UserRole,
  UserStatus,
  WaitingUser,
} from '../../shared/types';

interface AttendeesPodProps {
  selfUser: RoomUser;
  users: RoomUser[];
  waitingUsers: WaitingUser[];
  attendance: AttendanceRecord[];
  settings: RoomSettings;
  roomId: string;
  token: string;
  onSetStatus: (status: UserStatus) => void;
  onLowerAllHands: () => void;
  onMuteAll: () => void;
  onChangeRole: (userId: string, role: UserRole) => void;
  onTogglePermission: (
    userId: string,
    permission: keyof RoomUser['permissions'],
    value: boolean
  ) => void;
  onGivePoint: (userId: string, delta: number) => void;
  onKickUser: (userId: string) => void;
  onBanUser: (userId: string) => void;
  onAdmitWaiting: (userId: string, approve: boolean) => void;
  onVoteUnderstanding: (vote: UnderstandingVote) => void;
  onToggleLeaderboard: (visible: boolean) => void;
  onOpenRandomPicker: () => void;
}

const STATUS_OPTIONS: Array<{
  id: UserStatus;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'raise_hand', label: 'دست بالا', icon: Hand },
  { id: 'agree', label: 'موافق', icon: ThumbsUp },
  { id: 'disagree', label: 'مخالف', icon: ThumbsDown },
  { id: 'speed_up', label: 'تندتر', icon: FastForward },
  { id: 'slow_down', label: 'آهسته‌تر', icon: Rewind },
  { id: 'applause', label: 'تشویق', icon: Award },
  { id: 'step_away', label: 'غایب موقت', icon: Coffee },
];

export const AttendeesPod: React.FC<AttendeesPodProps> = ({
  selfUser,
  users,
  waitingUsers,
  attendance,
  settings,
  roomId,
  token,
  onSetStatus,
  onLowerAllHands,
  onMuteAll,
  onChangeRole,
  onTogglePermission,
  onGivePoint,
  onKickUser,
  onBanUser,
  onAdmitWaiting,
  onVoteUnderstanding,
  onToggleLeaderboard,
  onOpenRandomPicker,
}) => {
  const [subTab, setSubTab] = useState<'list' | 'leaderboard' | 'attendance'>('list');
  const isHost = selfUser.role === 'host';
  const isStaff = selfUser.role === 'host' || selfUser.role === 'presenter';

  const onlineUsers = useMemo(() => users.filter((u) => u.online), [users]);

  const handQueue = useMemo(
    () =>
      onlineUsers
        .filter((u) => u.status === 'raise_hand')
        .sort((a, b) => (a.handRaisedAt ?? 0) - (b.handRaisedAt ?? 0)),
    [onlineUsers]
  );

  const understandingStats = useMemo(() => {
    const understood = onlineUsers.filter((u) => u.understanding === 'understood').length;
    const needMore = onlineUsers.filter((u) => u.understanding === 'need_more').length;
    return { understood, needMore, total: understood + needMore };
  }, [onlineUsers]);

  const leaderboard = useMemo(
    () => [...onlineUsers].sort((a, b) => b.points - a.points),
    [onlineUsers]
  );

  const downloadAttendanceCSV = async () => {
    const res = await fetch(`/api/rooms/${roomId}/attendance.csv`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `attendance-${roomId}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  return (
    <div className="flex h-full w-full flex-col bg-[#16100D]">
      {/* Sub-navigation & quick host controls */}
      <div className="flex items-center justify-between gap-1 border-b border-[#D4A373]/15 bg-[#1C1410]/90 px-2 py-1">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSubTab('list')}
            className={`rounded px-2 py-1 text-[11px] font-medium ${
              subTab === 'list' ? 'bg-[#D4A373] text-[#140E0B]' : 'text-[#B8A69B] hover:text-[#F5EBE0]'
            }`}
          >
            افراد ({onlineUsers.length})
          </button>
          {(settings.leaderboardVisible || isStaff) && (
            <button
              type="button"
              onClick={() => setSubTab('leaderboard')}
              className={`rounded px-2 py-1 text-[11px] font-medium ${
                subTab === 'leaderboard'
                  ? 'bg-[#D4A373] text-[#140E0B]'
                  : 'text-[#B8A69B] hover:text-[#F5EBE0]'
              }`}
            >
              برترین‌ها
            </button>
          )}
          {isStaff && (
            <button
              type="button"
              onClick={() => setSubTab('attendance')}
              className={`rounded px-2 py-1 text-[11px] font-medium ${
                subTab === 'attendance'
                  ? 'bg-[#D4A373] text-[#140E0B]'
                  : 'text-[#B8A69B] hover:text-[#F5EBE0]'
              }`}
            >
              حضور و غیاب
            </button>
          )}
        </div>

        {isStaff && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onOpenRandomPicker}
              title="گردونه شانس / انتخاب تصادفی دانش‌آموز"
              aria-label="انتخاب تصادفی دانش‌آموز"
              className="rounded p-1 text-[#D4A373] hover:bg-[#261B16]"
            >
              <Dice5 className="h-3.5 w-3.5" />
            </button>
            {isHost && (
              <button
                type="button"
                onClick={onMuteAll}
                title="بستن همگانی میکروفون‌ها"
                aria-label="بستن همگانی میکروفون‌ها"
                className="rounded p-1 text-[#B54848] hover:bg-[#261B16]"
              >
                <MicOff className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Waiting Room Queue (Host Only) */}
      {isHost && waitingUsers.length > 0 && (
        <div className="border-b border-[#E09F3E]/25 bg-[#E09F3E]/10 px-2.5 py-2">
          <div className="mb-1 text-[11px] font-semibold text-[#E09F3E]">
            اتاق انتظار ({waitingUsers.length} نفر منتظر تایید)
          </div>
          <div className="space-y-1">
            {waitingUsers.map((w) => (
              <div
                key={w.id}
                className="flex items-center justify-between rounded bg-[#140E0B]/80 px-2 py-1 text-xs"
              >
                <span className="truncate text-[#F5EBE0]">{w.name}</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onAdmitWaiting(w.id, true)}
                    aria-label={`تایید ورود ${w.name}`}
                    className="rounded bg-[#6B9080] p-1 text-[#140E0B]"
                  >
                    <Check className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onAdmitWaiting(w.id, false)}
                    aria-label={`رد ورود ${w.name}`}
                    className="rounded bg-[#B54848] p-1 text-white"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Raise Hand Queue */}
      {handQueue.length > 0 && (
        <div className="flex items-center justify-between border-b border-[#E09F3E]/20 bg-[#E09F3E]/10 px-2.5 py-1.5 text-[11px]">
          <div className="flex items-center gap-1.5 truncate text-[#E09F3E]">
            <Hand className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">
              صف دست‌ها: {handQueue.map((u, i) => `${i + 1}. ${u.name}`).join(' · ')}
            </span>
          </div>
          {isStaff && (
            <button
              type="button"
              onClick={onLowerAllHands}
              className="shrink-0 rounded bg-[#261B16] px-2 py-0.5 text-[10px] text-[#F5EBE0] hover:bg-[#D4A373] hover:text-[#140E0B]"
            >
              پایین آوردن همه
            </button>
          )}
        </div>
      )}

      {/* Main Content */}
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {subTab === 'list' && (
          <div className="space-y-1.5">
            {onlineUsers.map((u) => {
              const statusMeta = STATUS_OPTIONS.find((s) => s.id === u.status);
              const StatusIcon = statusMeta?.icon;
              return (
                <div
                  key={u.id}
                  className="rounded-lg border border-[#D4A373]/12 bg-[#1C1410]/85 px-2.5 py-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      {u.role === 'host' && <Crown className="h-3.5 w-3.5 shrink-0 text-[#D4A373]" />}
                      {u.role === 'presenter' && <Shield className="h-3.5 w-3.5 shrink-0 text-[#6B9080]" />}
                      <span className="truncate font-medium text-[#F5EBE0]">
                        {u.name} {u.id === selfUser.id ? '(شما)' : ''}
                      </span>
                      {u.points > 0 && (
                        <span className="flex items-center gap-0.5 text-[10px] tabular-nums text-[#E09F3E]">
                          <Star className="h-2.5 w-2.5 fill-[#E09F3E]" />
                          {u.points}
                        </span>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      {StatusIcon && (
                        <span
                          title={statusMeta?.label}
                          className="flex items-center gap-0.5 text-[10px] text-[#E09F3E]"
                        >
                          <StatusIcon className="h-3.5 w-3.5" />
                        </span>
                      )}
                      {isStaff && (
                        <button
                          type="button"
                          onClick={() => onGivePoint(u.id, 1)}
                          title="اعطای امتیاز مشارکت (+1)"
                          aria-label={`اعطای امتیاز به ${u.name}`}
                          className="rounded p-1 text-[#B8A69B] hover:bg-[#261B16] hover:text-[#E09F3E]"
                        >
                          <Star className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Host Granular Controls Row */}
                  {isHost && u.id !== selfUser.id && (
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 border-t border-[#D4A373]/10 pt-1.5">
                      <select
                        aria-label={`نقش ${u.name}`}
                        value={u.role}
                        onChange={(e) => onChangeRole(u.id, e.target.value as UserRole)}
                        className="rounded border border-[#D4A373]/20 bg-[#140E0B] px-1.5 py-0.5 text-[10px] text-[#B8A69B]"
                      >
                        <option value="host">میزبان</option>
                        <option value="presenter">ارائه‌دهنده</option>
                        <option value="participant">دانش‌آموز</option>
                      </select>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onTogglePermission(u.id, 'mic', !u.permissions.mic)}
                          title="مجوز میکروفون"
                          aria-label={`مجوز میکروفون ${u.name}`}
                          className={`rounded p-1 ${
                            u.permissions.mic ? 'bg-[#6B9080]/25 text-[#6B9080]' : 'text-[#B8A69B]/50'
                          }`}
                        >
                          <Mic className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onTogglePermission(u.id, 'cam', !u.permissions.cam)}
                          title="مجوز دوربین"
                          aria-label={`مجوز دوربین ${u.name}`}
                          className={`rounded p-1 ${
                            u.permissions.cam ? 'bg-[#6B9080]/25 text-[#6B9080]' : 'text-[#B8A69B]/50'
                          }`}
                        >
                          <Camera className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onTogglePermission(u.id, 'whiteboard', !u.permissions.whiteboard)
                          }
                          title="مجوز قلم تخته سفید"
                          aria-label={`مجوز تخته ${u.name}`}
                          className={`rounded p-1 ${
                            u.permissions.whiteboard
                              ? 'bg-[#D4A373]/25 text-[#D4A373]'
                              : 'text-[#B8A69B]/50'
                          }`}
                        >
                          <PenTool className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onTogglePermission(u.id, 'screen', !u.permissions.screen)}
                          title="مجوز اشتراک صفحه"
                          aria-label={`مجوز اشتراک صفحه ${u.name}`}
                          className={`rounded p-1 ${
                            u.permissions.screen
                              ? 'bg-[#D4A373]/25 text-[#D4A373]'
                              : 'text-[#B8A69B]/50'
                          }`}
                        >
                          <Monitor className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onKickUser(u.id)}
                          title="اخراج از کلاس"
                          aria-label={`اخراج ${u.name}`}
                          className="rounded p-1 text-[#B8A69B] hover:text-[#E09F3E]"
                        >
                          <UserMinus className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onBanUser(u.id)}
                          title="مسدودسازی دائمی"
                          aria-label={`مسدودسازی ${u.name}`}
                          className="rounded p-1 text-[#B8A69B] hover:text-[#B54848]"
                        >
                          <Ban className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {subTab === 'leaderboard' && (
          <div className="space-y-2">
            {isHost && (
              <label className="flex items-center justify-between rounded bg-[#1C1410] px-2.5 py-1.5 text-[11px] text-[#B8A69B]">
                <span>نمایش تابلو برترین‌ها برای دانش‌آموزان</span>
                <input
                  type="checkbox"
                  checked={settings.leaderboardVisible}
                  onChange={(e) => onToggleLeaderboard(e.target.checked)}
                  className="accent-[#D4A373]"
                />
              </label>
            )}
            {leaderboard.map((u, idx) => (
              <div
                key={u.id}
                className="flex items-center justify-between rounded-lg border border-[#D4A373]/12 bg-[#1C1410] px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2">
                  <span className="w-5 font-mono text-[#D4A373] tabular-nums">#{idx + 1}</span>
                  <span className="text-[#F5EBE0]">{u.name}</span>
                </div>
                <span className="flex items-center gap-1 font-semibold tabular-nums text-[#E09F3E]">
                  <Star className="h-3.5 w-3.5 fill-[#E09F3E]" />
                  {u.points} امتیاز
                </span>
              </div>
            ))}
          </div>
        )}

        {subTab === 'attendance' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-[#B8A69B]">
                ثبت خودکار ورود و مدت حضور ({attendance.length} نفر)
              </span>
              <button
                type="button"
                onClick={() => void downloadAttendanceCSV()}
                className="flex items-center gap-1 rounded bg-[#D4A373] px-2.5 py-1 text-[11px] font-semibold text-[#140E0B]"
              >
                <Download className="h-3 w-3" />
                <span>خروجی CSV</span>
              </button>
            </div>
            {attendance.map((rec) => {
              const durMin = Math.max(
                1,
                Math.round(
                  ((rec.leftAt ? rec.totalDurationMs : rec.totalDurationMs + (Date.now() - rec.joinedAt))) /
                    60000
                )
              );
              return (
                <div
                  key={rec.userId}
                  className="flex items-center justify-between rounded border border-[#D4A373]/12 bg-[#1C1410] px-2.5 py-1.5 text-[11px]"
                >
                  <div>
                    <div className="font-medium text-[#F5EBE0]">{rec.name}</div>
                    <div className="text-[10px] text-[#B8A69B]">
                      ورود: {new Date(rec.joinedAt).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' })}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 tabular-nums text-[#D4A373]">
                    <Clock className="h-3 w-3" />
                    <span>{durMin} دقیقه</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Understanding Meter & Interactive Status Bar */}
      <div className="space-y-1.5 border-t border-[#D4A373]/15 bg-[#1C1410]/90 p-2">
        {/* Understanding Meter */}
        <div className="flex items-center justify-between gap-1 text-[11px]">
          {isStaff ? (
            <div className="flex w-full items-center justify-between rounded bg-[#140E0B] px-2 py-1">
              <span className="text-[#B8A69B]">سنجش درک مطلب:</span>
              <div className="flex items-center gap-2 tabular-nums">
                <span className="text-[#6B9080]">متوجه شدند: {understandingStats.understood}</span>
                <span className="text-[#E09F3E]">نیاز به توضیح: {understandingStats.needMore}</span>
              </div>
            </div>
          ) : (
            <div className="grid w-full grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() =>
                  onVoteUnderstanding(
                    selfUser.understanding === 'understood' ? 'none' : 'understood'
                  )
                }
                className={`rounded py-1 text-[10px] font-medium transition-colors ${
                  selfUser.understanding === 'understood'
                    ? 'bg-[#6B9080] text-[#140E0B]'
                    : 'bg-[#261B16] text-[#B8A69B]'
                }`}
              >
                متوجه شدم
              </button>
              <button
                type="button"
                onClick={() =>
                  onVoteUnderstanding(
                    selfUser.understanding === 'need_more' ? 'none' : 'need_more'
                  )
                }
                className={`rounded py-1 text-[10px] font-medium transition-colors ${
                  selfUser.understanding === 'need_more'
                    ? 'bg-[#E09F3E] text-[#140E0B]'
                    : 'bg-[#261B16] text-[#B8A69B]'
                }`}
              >
                نیاز به توضیح بیشتر
              </button>
            </div>
          )}
        </div>

        {/* Interactive Status Buttons */}
        <div className="flex flex-wrap items-center gap-1">
          {STATUS_OPTIONS.map((st) => {
            const Icon = st.icon;
            const active = selfUser.status === st.id;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => onSetStatus(active ? 'none' : st.id)}
                title={st.label}
                aria-label={st.label}
                className={`flex items-center gap-1 rounded px-1.5 py-1 text-[10px] transition-colors ${
                  active
                    ? 'bg-[#E09F3E] font-semibold text-[#140E0B]'
                    : 'bg-[#261B16] text-[#B8A69B] hover:text-[#F5EBE0]'
                }`}
              >
                <Icon className="h-3 w-3" />
                <span className="hidden xl:inline">{st.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
