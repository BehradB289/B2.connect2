import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  CloudRain,
  Copy,
  Dice5,
  ExternalLink,
  Keyboard,
  LogOut,
  Volume2,
  X,
} from 'lucide-react';
import type { RoomSnapshot, RoomUser, UserPreferences } from '../shared/types';

export const InviteModal: React.FC<{ roomId: string; onClose: () => void }> = ({
  roomId,
  onClose,
}) => {
  const [qrUrl, setQrUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const inviteLink = `${window.location.origin}/?room=${encodeURIComponent(roomId)}`;

  useEffect(() => {
    QRCode.toDataURL(inviteLink, {
      width: 200,
      margin: 2,
      color: { dark: '#F5EBE0', light: '#140E0B' },
    })
      .then(setQrUrl)
      .catch(() => {});
  }, [inviteLink]);

  const copyLink = async () => {
    await navigator.clipboard?.writeText(inviteLink).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="mocha-glass w-full max-w-sm rounded-2xl p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#D4A373]/15 pb-3">
          <h3 className="text-sm font-semibold text-[#F5EBE0]">دعوت به کلاس و QR کد</h3>
          <button type="button" onClick={onClose} aria-label="بستن" className="text-[#B8A69B] hover:text-[#F5EBE0]">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex flex-col items-center gap-3">
          {qrUrl && (
            <img
              src={qrUrl}
              alt="کد QR ورود سریع به کلاس"
              className="h-44 w-44 rounded-xl border border-[#D4A373]/25"
            />
          )}
          <div className="w-full rounded-lg bg-[#140E0B] p-2.5 text-center">
            <div className="text-[11px] text-[#B8A69B]">کد اتاق کلاس</div>
            <div dir="ltr" className="mt-0.5 font-mono text-base font-bold text-[#D4A373]">
              {roomId}
            </div>
          </div>
          <div className="flex w-full gap-1.5">
            <input
              dir="ltr"
              readOnly
              value={inviteLink}
              className="flex-1 rounded-lg border border-[#D4A373]/20 bg-[#140E0B] px-2.5 py-2 font-mono text-[11px] text-[#F5EBE0]"
            />
            <button
              type="button"
              onClick={() => void copyLink()}
              className="flex items-center gap-1 rounded-lg bg-[#D4A373] px-3 text-xs font-semibold text-[#140E0B]"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'کپی شد' : 'کپی'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const AtmosphereModal: React.FC<{
  prefs: UserPreferences;
  onUpdatePrefs: (patch: Partial<UserPreferences>) => void;
  onClose: () => void;
}> = ({ prefs, onUpdatePrefs, onClose }) => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="mocha-glass w-full max-w-sm rounded-2xl p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#D4A373]/15 pb-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#F5EBE0]">
            <CloudRain className="h-4 w-4 text-[#D4A373]" />
            <span>تنظیمات تم پاییز بارونی و بهینه‌سازی</span>
          </div>
          <button type="button" onClick={onClose} aria-label="بستن" className="text-[#B8A69B]">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4 text-xs">
          <label className="flex items-center justify-between text-[#F5EBE0]">
            <span>انیمیشن قطرات باران روی شیشه</span>
            <input
              type="checkbox"
              checked={prefs.rainEnabled}
              onChange={(e) => onUpdatePrefs({ rainEnabled: e.target.checked })}
              className="accent-[#D4A373]"
            />
          </label>

          <label className="block space-y-1 text-[#B8A69B]">
            <div className="flex justify-between">
              <span>شدت باران پس‌زمینه</span>
              <span className="tabular-nums text-[#D4A373]">{prefs.rainIntensity}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={prefs.rainIntensity}
              onChange={(e) =>
                onUpdatePrefs({
                  rainIntensity: Number(e.target.value),
                  rainEnabled: Number(e.target.value) > 0,
                })
              }
              className="w-full accent-[#D4A373]"
            />
          </label>

          <label className="flex items-center justify-between text-[#F5EBE0]">
            <span className="flex items-center gap-1.5">
              <Volume2 className="h-3.5 w-3.5 text-[#D4A373]" />
              صدای آرامش‌بخش باران محیطی
            </span>
            <input
              type="checkbox"
              checked={prefs.rainAudioEnabled}
              onChange={(e) => onUpdatePrefs({ rainAudioEnabled: e.target.checked })}
              className="accent-[#D4A373]"
            />
          </label>

          <label className="block space-y-1 text-[#B8A69B]">
            <div className="flex justify-between">
              <span>ولوم صدای باران</span>
              <span className="tabular-nums text-[#D4A373]">{prefs.rainAudioVolume}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={prefs.rainAudioVolume}
              onChange={(e) =>
                onUpdatePrefs({
                  rainAudioVolume: Number(e.target.value),
                  rainAudioEnabled: Number(e.target.value) > 0,
                })
              }
              className="w-full accent-[#D4A373]"
            />
          </label>

          <label className="flex items-center justify-between text-[#F5EBE0]">
            <span>اعلان‌های صوتی هوشمند (ورود، چت، دست بالا)</span>
            <input
              type="checkbox"
              checked={prefs.soundAlertsEnabled}
              onChange={(e) => onUpdatePrefs({ soundAlertsEnabled: e.target.checked })}
              className="accent-[#D4A373]"
            />
          </label>

          <label className="flex items-center justify-between border-t border-[#D4A373]/15 pt-3 text-[#F5EBE0]">
            <span>حالت سبک و صرفه‌جویی باتری (Lite Mode)</span>
            <input
              type="checkbox"
              checked={prefs.liteMode}
              onChange={(e) => onUpdatePrefs({ liteMode: e.target.checked })}
              className="accent-[#D4A373]"
            />
          </label>
        </div>
      </div>
    </div>
  );
};

export const ShortcutsModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const list = [
    { key: 'M', desc: 'قطع و وصل میکروفون' },
    { key: 'V', desc: 'روشن و خاموش کردن دوربین' },
    { key: 'H', desc: 'بالا بردن یا پایین آوردن دست' },
    { key: 'F', desc: 'فعال/غیرفعال کردن حالت تمرکز' },
    { key: 'Space (نگه‌داشتن)', desc: 'صحبت لحظه‌ای (Push-to-Talk)' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="mocha-glass w-full max-w-sm rounded-2xl p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#D4A373]/15 pb-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#F5EBE0]">
            <Keyboard className="h-4 w-4 text-[#D4A373]" />
            <span>میانبرهای صفحه‌کلید</span>
          </div>
          <button type="button" onClick={onClose} aria-label="بستن" className="text-[#B8A69B]">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-3 space-y-2 text-xs">
          {list.map((item) => (
            <div key={item.key} className="flex items-center justify-between rounded bg-[#140E0B] px-3 py-2">
              <span className="text-[#F5EBE0]">{item.desc}</span>
              <kbd dir="ltr" className="rounded border border-[#D4A373]/30 bg-[#261B16] px-2 py-0.5 font-mono text-[11px] text-[#D4A373]">
                {item.key}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const RandomPickerModal: React.FC<{ users: RoomUser[]; onClose: () => void }> = ({
  users,
  onClose,
}) => {
  const candidates = users.filter((u) => u.online);
  const [spinning, setSpinning] = useState(false);
  const [picked, setPicked] = useState<RoomUser | null>(null);

  const spin = () => {
    if (candidates.length === 0) return;
    setSpinning(true);
    let ticks = 0;
    const id = window.setInterval(() => {
      ticks += 1;
      setPicked(candidates[Math.floor(Math.random() * candidates.length)]);
      if (ticks > 14) {
        window.clearInterval(id);
        setSpinning(false);
      }
    }, 90);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="mocha-glass w-full max-w-sm rounded-2xl p-5 text-center shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#D4A373]/15 pb-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#F5EBE0]">
            <Dice5 className="h-4 w-4 text-[#D4A373]" />
            <span>گردونه شانس انتخاب دانش‌آموز</span>
          </div>
          <button type="button" onClick={onClose} aria-label="بستن" className="text-[#B8A69B]">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="my-6 flex h-24 items-center justify-center rounded-xl border border-[#D4A373]/25 bg-[#140E0B]">
          <span className="text-xl font-bold text-[#D4A373]">
            {picked ? picked.name : 'آماده چرخاندن'}
          </span>
        </div>

        <button
          type="button"
          disabled={spinning || candidates.length === 0}
          onClick={spin}
          className="w-full rounded-xl bg-[#D4A373] py-2.5 text-xs font-bold text-[#140E0B] hover:bg-[#C68B59] disabled:opacity-50"
        >
          {spinning ? 'در حال انتخاب...' : 'انتخاب تصادفی از بین حاضران'}
        </button>
      </div>
    </div>
  );
};

export const SessionSummaryModal: React.FC<{
  snapshot: RoomSnapshot;
  onConfirmLeave: () => void;
  onClose: () => void;
}> = ({ snapshot, onConfirmLeave, onClose }) => {
  const totalAttendees = snapshot.attendance.length;
  const avgMins = totalAttendees
    ? Math.max(
        1,
        Math.round(
          snapshot.attendance.reduce(
            (acc, a) =>
              acc + (a.leftAt ? a.totalDurationMs : a.totalDurationMs + (Date.now() - a.joinedAt)),
            0
          ) /
            totalAttendees /
            60000
        )
      )
    : 1;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="mocha-glass w-full max-w-md rounded-2xl p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#D4A373]/15 pb-3">
          <h3 className="text-sm font-semibold text-[#F5EBE0]">گزارش پایان کلاس و خروج</h3>
          <button type="button" onClick={onClose} aria-label="بستن" className="text-[#B8A69B]">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5 text-xs">
          <div className="rounded-xl bg-[#140E0B] p-3">
            <div className="text-[#B8A69B]">تعداد کل حاضران</div>
            <div className="mt-1 text-xl font-bold tabular-nums text-[#D4A373]">{totalAttendees}</div>
          </div>
          <div className="rounded-xl bg-[#140E0B] p-3">
            <div className="text-[#B8A69B]">میانگین مدت حضور</div>
            <div className="mt-1 text-xl font-bold tabular-nums text-[#6B9080]">{avgMins} دقیقه</div>
          </div>
          <div className="rounded-xl bg-[#140E0B] p-3">
            <div className="text-[#B8A69B]">سوالات پرسش‌وپاسخ</div>
            <div className="mt-1 text-xl font-bold tabular-nums text-[#F5EBE0]">
              {snapshot.qaItems.length}
            </div>
          </div>
          <div className="rounded-xl bg-[#140E0B] p-3">
            <div className="text-[#B8A69B]">نظرسنجی‌های برگزارشده</div>
            <div className="mt-1 text-xl font-bold tabular-nums text-[#E09F3E]">
              {snapshot.polls.length}
            </div>
          </div>
        </div>

        {snapshot.bookmarks.length > 0 && (
          <div className="mt-3 rounded-xl bg-[#140E0B] p-3 text-xs">
            <div className="mb-1 text-[#B8A69B]">بوک‌مارک‌های ثبت‌شده:</div>
            <div className="max-h-24 space-y-1 overflow-y-auto">
              {snapshot.bookmarks.map((b) => (
                <div key={b.id} className="flex justify-between text-[#F5EBE0]">
                  <span>{b.label}</span>
                  <span className="font-mono text-[#D4A373]">
                    {Math.floor(b.offsetSec / 60)}:{String(b.offsetSec % 60).padStart(2, '0')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="mt-5 flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-xl bg-[#261B16] py-2.5 text-xs font-medium text-[#F5EBE0]"
          >
            ادامه حضور در کلاس
          </button>
          <button
            type="button"
            onClick={onConfirmLeave}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#B54848] py-2.5 text-xs font-bold text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>خروج از کلاس</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export const BrowsePromptModal: React.FC<{
  prompt: { title: string; url: string; by: string };
  onClose: () => void;
}> = ({ prompt, onClose }) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
    <div className="mocha-glass w-full max-w-sm rounded-2xl p-5 shadow-2xl">
      <h3 className="text-sm font-semibold text-[#F5EBE0]">لینک پیشنهادی مدرس ({prompt.by})</h3>
      <p className="mt-2 text-xs text-[#B8A69B]">{prompt.title}</p>
      <div dir="ltr" className="mt-2 truncate rounded bg-[#140E0B] p-2 font-mono text-[11px] text-[#D4A373]">
        {prompt.url}
      </div>
      <div className="mt-4 flex gap-2">
        <a
          href={prompt.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={onClose}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#D4A373] py-2 text-xs font-bold text-[#140E0B]"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          <span>باز کردن لینک</span>
        </a>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg bg-[#261B16] px-4 py-2 text-xs text-[#B8A69B]"
        >
          بستن
        </button>
      </div>
    </div>
  </div>
);
