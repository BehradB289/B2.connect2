import React, { useEffect, useState } from 'react';
import { ArrowLeftRight, DoorOpen, Megaphone, Send, Users } from 'lucide-react';
import type { BreakoutState, RoomUser } from '../../shared/types';

interface BreakoutPodProps {
  selfUser: RoomUser;
  users: RoomUser[];
  breakout: BreakoutState;
  onStartBreakouts: (count: number, autoAssign: boolean) => void;
  onAssignUser: (userId: string, breakoutRoomId: string | null) => void;
  onHopRoom: (breakoutRoomId: string | null) => void;
  onBroadcast: (text: string) => void;
  onEndBreakouts: (immediate: boolean) => void;
  onSendBreakoutChat: (breakoutRoomId: string, text: string) => void;
}

export const BreakoutPod: React.FC<BreakoutPodProps> = ({
  selfUser,
  users,
  breakout,
  onStartBreakouts,
  onAssignUser,
  onHopRoom,
  onBroadcast,
  onEndBreakouts,
  onSendBreakoutChat,
}) => {
  const isHost = selfUser.role === 'host';
  const [roomCount, setRoomCount] = useState(3);
  const [autoAssign, setAutoAssign] = useState(true);
  const [broadcastText, setBroadcastText] = useState('');
  const [chatText, setChatText] = useState('');
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!breakout.closingEndsAt) return;
    const t = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(t);
  }, [breakout.closingEndsAt]);

  const onlineUsers = users.filter((u) => u.online);
  const currentRoom = breakout.rooms.find((r) => r.id === selfUser.breakoutRoomId) ?? null;
  const closingSec = breakout.closingEndsAt
    ? Math.max(0, Math.ceil((breakout.closingEndsAt - now) / 1000))
    : null;

  return (
    <div className="flex h-full w-full flex-col bg-[#16100D] p-2.5 text-xs">
      {breakout.lastBroadcast && (
        <div className="mb-2 flex items-center gap-2 rounded-lg border border-[#D4A373]/30 bg-[#D4A373]/15 px-2.5 py-1.5 text-[11px] text-[#F5EBE0]">
          <Megaphone className="h-3.5 w-3.5 shrink-0 text-[#D4A373]" />
          <span>اعلان مدرس: {breakout.lastBroadcast.text}</span>
        </div>
      )}

      {closingSec !== null && (
        <div className="mb-2 rounded-lg border border-[#E09F3E]/40 bg-[#E09F3E]/15 px-2.5 py-1.5 text-center text-[11px] font-semibold tabular-nums text-[#E09F3E]">
          اتاق‌های گروهی تا {closingSec} ثانیه دیگر بسته می‌شوند و همه به کلاس اصلی برمی‌گردند
        </div>
      )}

      {!breakout.active ? (
        isHost ? (
          <div className="flex flex-1 flex-col justify-between gap-3">
            <div className="space-y-3">
              <div className="flex items-center gap-2 font-semibold text-[#F5EBE0]">
                <Users className="h-4 w-4 text-[#D4A373]" />
                <span>راه‌اندازی اتاق‌های کار گروهی (Breakout Rooms)</span>
              </div>
              <p className="text-[11px] leading-5 text-[#B8A69B]">
                کلاس را به ۲ تا ۱۰ گروه مستقل تقسیم کنید. هر گروه دارای چت و تخته سفید اختصاصی است.
              </p>

              <div className="flex items-center justify-between rounded-lg bg-[#1C1410] p-2.5">
                <label htmlFor="br-count" className="text-[#F5EBE0]">
                  تعداد اتاق‌های فرعی:
                </label>
                <input
                  id="br-count"
                  type="number"
                  min={2}
                  max={10}
                  value={roomCount}
                  onChange={(e) => setRoomCount(Math.max(2, Math.min(10, Number(e.target.value))))}
                  className="w-16 rounded border border-[#D4A373]/25 bg-[#140E0B] px-2 py-1 text-center font-mono text-[#F5EBE0]"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-[#B8A69B]">
                <input
                  type="checkbox"
                  checked={autoAssign}
                  onChange={(e) => setAutoAssign(e.target.checked)}
                  className="accent-[#D4A373]"
                />
                <span>توزیع تصادفی و خودکار دانش‌آموزان در اتاق‌ها</span>
              </label>
            </div>

            <button
              type="button"
              onClick={() => onStartBreakouts(roomCount, autoAssign)}
              className="w-full rounded-lg bg-[#D4A373] py-2 font-bold text-[#140E0B] hover:bg-[#C68B59]"
            >
              شروع کار گروهی
            </button>
          </div>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center text-center text-[#B8A69B]">
            <Users className="mb-2 h-7 w-7 text-[#8C5A3C]" />
            <p>هنوز کار گروهی توسط مدرس فعال نشده است.</p>
          </div>
        )
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
          {/* Active Breakout Room Workspace (Independent Chat + Info) */}
          {currentRoom && (
            <div className="rounded-lg border border-[#6B9080]/35 bg-[#1C1410] p-2.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#6B9080]">
                  فضای فعال شما: {currentRoom.name}
                </span>
                {isHost && (
                  <button
                    type="button"
                    onClick={() => onHopRoom(null)}
                    className="text-[10px] text-[#D4A373] hover:underline"
                  >
                    بازگشت به کلاس اصلی
                  </button>
                )}
              </div>
              <div className="mt-2 max-h-28 space-y-1 overflow-y-auto rounded bg-[#140E0B] p-2">
                {currentRoom.chat.length === 0 ? (
                  <p className="text-[10px] text-[#B8A69B]">چت اختصاصی {currentRoom.name}</p>
                ) : (
                  currentRoom.chat.map((m) => (
                    <div key={m.id} className="text-[11px]">
                      <strong className="text-[#D4A373]">{m.senderName}: </strong>
                      <span className="text-[#F5EBE0]">{m.text}</span>
                    </div>
                  ))
                )}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!chatText.trim()) return;
                  onSendBreakoutChat(currentRoom.id, chatText.trim());
                  setChatText('');
                }}
                className="mt-1.5 flex gap-1"
              >
                <input
                  type="text"
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  placeholder={`پیام به ${currentRoom.name}...`}
                  className="flex-1 rounded border border-[#D4A373]/20 bg-[#140E0B] px-2 py-1 text-[11px] text-[#F5EBE0]"
                />
                <button
                  type="submit"
                  aria-label="ارسال پیام در اتاق گروهی"
                  className="rounded bg-[#D4A373] px-2 text-[#140E0B]"
                >
                  <Send className="h-3 w-3" />
                </button>
              </form>
            </div>
          )}

          {/* Host Controls: Rooms list, Drag/Select assignment, Hop, Broadcast, End */}
          {isHost && (
            <>
              <div className="space-y-1.5">
                {breakout.rooms.map((r) => {
                  const members = onlineUsers.filter((u) => r.memberIds.includes(u.id));
                  return (
                    <div
                      key={r.id}
                      className="rounded-lg border border-[#D4A373]/15 bg-[#1C1410] p-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-[#F5EBE0]">
                          {r.name} ({members.length} نفر)
                        </span>
                        <button
                          type="button"
                          onClick={() => onHopRoom(r.id)}
                          className="flex items-center gap-1 rounded bg-[#261B16] px-2 py-0.5 text-[10px] text-[#D4A373] hover:bg-[#D4A373] hover:text-[#140E0B]"
                        >
                          <DoorOpen className="h-3 w-3" />
                          <span>سر زدن</span>
                        </button>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1 text-[10px] text-[#B8A69B]">
                        {members.length === 0 ? 'خالی' : members.map((m) => m.name).join(' · ')}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Manual Assignment */}
              <div className="rounded-lg border border-[#D4A373]/12 bg-[#1C1410] p-2">
                <div className="mb-1 flex items-center gap-1 text-[11px] font-medium text-[#D4A373]">
                  <ArrowLeftRight className="h-3 w-3" />
                  <span>جابه‌جایی دستی کاربران</span>
                </div>
                <div className="space-y-1">
                  {onlineUsers
                    .filter((u) => u.role === 'participant')
                    .map((u) => (
                      <div key={u.id} className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="truncate text-[#F5EBE0]">{u.name}</span>
                        <select
                          aria-label={`اتاق گروهی ${u.name}`}
                          value={u.breakoutRoomId || ''}
                          onChange={(e) => onAssignUser(u.id, e.target.value || null)}
                          className="rounded border border-[#D4A373]/20 bg-[#140E0B] px-1.5 py-0.5 text-[10px] text-[#B8A69B]"
                        >
                          <option value="">کلاس اصلی</option>
                          {breakout.rooms.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                </div>
              </div>

              {/* Broadcast message to all breakouts */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!broadcastText.trim()) return;
                  onBroadcast(broadcastText.trim());
                  setBroadcastText('');
                }}
                className="flex gap-1"
              >
                <input
                  type="text"
                  value={broadcastText}
                  onChange={(e) => setBroadcastText(e.target.value)}
                  placeholder="ارسال پیام همگانی به همه اتاق‌ها..."
                  className="flex-1 rounded border border-[#D4A373]/20 bg-[#140E0B] px-2 py-1 text-[11px] text-[#F5EBE0]"
                />
                <button
                  type="submit"
                  className="rounded bg-[#D4A373] px-2.5 py-1 text-[11px] font-semibold text-[#140E0B]"
                >
                  اعلان
                </button>
              </form>

              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => onEndBreakouts(false)}
                  className="flex-1 rounded bg-[#E09F3E]/25 py-1.5 text-[11px] font-semibold text-[#E09F3E] hover:bg-[#E09F3E] hover:text-[#140E0B]"
                >
                  فراخوانی (۳۰ ثانیه)
                </button>
                <button
                  type="button"
                  onClick={() => onEndBreakouts(true)}
                  className="rounded bg-[#B54848]/25 px-3 py-1.5 text-[11px] font-semibold text-[#F5EBE0] hover:bg-[#B54848]"
                >
                  بستن فوری
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
