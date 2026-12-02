import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  CloudRain,
  Coffee,
  KeyRound,
  Mic,
  MicOff,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { UserPreferences, UserRole } from '../shared/types';
import { PWAInstallButton } from './PWAInstallButton';
import { rainAudioEngine } from '../engines/rainAudio';

export interface JoinedSession {
  roomId: string;
  roomTitle: string;
  userId: string;
  displayName: string;
  role: UserRole;
  token: string;
  initialMicOn: boolean;
  initialCamOn: boolean;
  selectedAudioId?: string;
  selectedVideoId?: string;
}

interface LobbyScreenProps {
  prefs: UserPreferences;
  onUpdatePrefs: (patch: Partial<UserPreferences>) => void;
  onEnterSession: (session: JoinedSession) => void;
  fingerprint: string;
}

export const LobbyScreen: React.FC<LobbyScreenProps> = ({
  prefs,
  onUpdatePrefs,
  onEnterSession,
  fingerprint,
}) => {
  const urlRoom =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('room') || ''
      : '';

  const [mode, setMode] = useState<'join' | 'create'>(urlRoom ? 'join' : 'create');
  const [displayName, setDisplayName] = useState(prefs.displayName || '');
  const [roomId, setRoomId] = useState(urlRoom || 'rainy-101');
  const [roomTitle, setRoomTitle] = useState('کارگاه معماری وب و سیستم‌های Real-Time');
  const [joinAsHost, setJoinAsHost] = useState(false);
  const [password, setPassword] = useState('');
  const [hostPassword, setHostPassword] = useState('');
  const [studentPassword, setStudentPassword] = useState('');
  const [waitingRoomEnabled, setWaitingRoomEnabled] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Device test preview state
  const [previewMicOn, setPreviewMicOn] = useState(false);
  const [previewCamOn, setPreviewCamOn] = useState(false);
  const [deviceWarning, setDeviceWarning] = useState('');
  const [audioLevel, setAudioLevel] = useState(0);
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedAudioId, setSelectedAudioId] = useState('');
  const [selectedVideoId, setSelectedVideoId] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const previewStreamRef = useRef<MediaStream | null>(null);

  // Enumerate devices safely if available
  useEffect(() => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    navigator.mediaDevices
      .enumerateDevices()
      .then((list) => {
        setAudioDevices(list.filter((d) => d.kind === 'audioinput'));
        setVideoDevices(list.filter((d) => d.kind === 'videoinput'));
      })
      .catch(() => {});

    return () => {
      previewStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // Support ?autostart=1 for instant demo/verification entry
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      const autoName = prefs.displayName || 'استاد کاظمی';
      void createQuickSession(autoName);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const createQuickSession = async (name: string) => {
    setLoading(true);
    try {
      const res = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomTitle: 'کلاس طراحی معماری و وب پیشرفته',
          displayName: name,
          waitingRoomEnabled: false,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        onEnterSession({
          roomId: data.roomId,
          roomTitle: data.roomTitle,
          userId: data.userId,
          displayName: name,
          role: 'host',
          token: data.token,
          initialMicOn: false,
          initialCamOn: false,
        });
      }
    } finally {
      setLoading(false);
    }
  };

  const togglePreviewDevice = async (kind: 'mic' | 'cam') => {
    setDeviceWarning('');
    const nextMic = kind === 'mic' ? !previewMicOn : previewMicOn;
    const nextCam = kind === 'cam' ? !previewCamOn : previewCamOn;

    previewStreamRef.current?.getTracks().forEach((t) => t.stop());
    previewStreamRef.current = null;
    setAudioLevel(0);

    if (!nextMic && !nextCam) {
      setPreviewMicOn(false);
      setPreviewCamOn(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: nextMic
          ? {
              deviceId: selectedAudioId ? { exact: selectedAudioId } : undefined,
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            }
          : false,
        video: nextCam
          ? {
              deviceId: selectedVideoId ? { exact: selectedVideoId } : undefined,
              width: { ideal: 640 },
            }
          : false,
      });
      previewStreamRef.current = stream;
      setPreviewMicOn(nextMic);
      setPreviewCamOn(nextCam);
      if (videoRef.current && nextCam) {
        videoRef.current.srcObject = stream;
        void videoRef.current.play().catch(() => {});
      }
      if (nextMic) {
        setAudioLevel(42);
      }
    } catch {
      setDeviceWarning(
        'دوربین یا میکروفون در دسترس نیست؛ می‌توانید بدون هیچ مشکلی در حالت شنونده وارد کلاس شوید.'
      );
      setPreviewMicOn(false);
      setPreviewCamOn(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanName = displayName.trim();
    if (cleanName.length < 2) {
      setError('لطفاً نام خود را (حداقل ۲ کاراکتر) وارد کنید.');
      return;
    }

    // Unlock Web Audio API on first user click for Safari/iOS compatibility
    rainAudioEngine.unlock();
    onUpdatePrefs({ displayName: cleanName });

    previewStreamRef.current?.getTracks().forEach((t) => t.stop());
    previewStreamRef.current = null;

    setLoading(true);
    try {
      if (mode === 'create') {
        const res = await fetch('/api/rooms', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            roomTitle: roomTitle.trim() || 'کلاس جدید b2کانکت',
            displayName: cleanName,
            hostPassword: hostPassword.trim() || undefined,
            studentPassword: studentPassword.trim() || undefined,
            waitingRoomEnabled,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || 'خطا در ایجاد کلاس.');
          return;
        }
        onEnterSession({
          roomId: data.roomId,
          roomTitle: data.roomTitle,
          userId: data.userId,
          displayName: cleanName,
          role: 'host',
          token: data.token,
          initialMicOn: previewMicOn,
          initialCamOn: previewCamOn,
          selectedAudioId: selectedAudioId || undefined,
          selectedVideoId: selectedVideoId || undefined,
        });
      } else {
        const cleanRoom = roomId.trim();
        if (!cleanRoom) {
          setError('لطفاً کد اتاق کلاس را وارد کنید.');
          return;
        }
        const res = await fetch(`/api/rooms/${encodeURIComponent(cleanRoom)}/join`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            displayName: cleanName,
            password: password.trim() || undefined,
            asHost: joinAsHost,
            fingerprint,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || 'ورود به کلاس ممکن نشد.');
          return;
        }
        onEnterSession({
          roomId: data.roomId,
          roomTitle: data.roomTitle,
          userId: data.userId,
          displayName: cleanName,
          role: data.role,
          token: data.token,
          initialMicOn: previewMicOn,
          initialCamOn: previewCamOn,
          selectedAudioId: selectedAudioId || undefined,
          selectedVideoId: selectedVideoId || undefined,
        });
      }
    } catch {
      setError('ارتباط با سرور کلاس برقرار نشد. لطفاً دوباره تلاش کنید.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative z-10 flex h-full w-full flex-col overflow-y-auto">
      {/* Top 3-zone header */}
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-8 px-6 py-4">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <svg viewBox="0 0 36 36" className="h-8 w-8" fill="none">
            <rect width="36" height="36" rx="9" fill="#261B16" stroke="#D4A373" strokeOpacity="0.4" />
            <path
              d="M11 11.5H18.5C21 11.5 23 13.4 23 15.8C23 17.3 22.1 18.6 20.8 19.3C22.7 20 24 21.8 24 23.8C24 26.4 21.8 28.5 19.2 28.5H11V11.5Z"
              stroke="#D4A373"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            <path d="M15 19.3H20" stroke="#D4A373" strokeWidth="2.2" strokeLinecap="round" />
            <circle cx="27.5" cy="11.5" r="2.2" fill="#C68B59" />
          </svg>
          <span className="text-lg font-bold tracking-tight text-[#F5EBE0]">b2کانکت</span>
        </div>

        <nav className="hidden items-center gap-6 text-xs font-medium text-[#B8A69B] md:flex">
          <button
            type="button"
            onClick={() => onUpdatePrefs({ rainEnabled: !prefs.rainEnabled })}
            className="flex items-center gap-1.5 transition-colors hover:text-[#F5EBE0] whitespace-nowrap shrink-0"
          >
            <CloudRain className="h-3.5 w-3.5 text-[#D4A373]" />
            <span>{prefs.rainEnabled ? 'باران پس‌زمینه: روشن' : 'باران پس‌زمینه: خاموش'}</span>
          </button>
          <button
            type="button"
            onClick={() => onUpdatePrefs({ rainAudioEnabled: !prefs.rainAudioEnabled })}
            className="flex items-center gap-1.5 transition-colors hover:text-[#F5EBE0] whitespace-nowrap shrink-0"
          >
            {prefs.rainAudioEnabled ? (
              <Volume2 className="h-3.5 w-3.5 text-[#D4A373]" />
            ) : (
              <VolumeX className="h-3.5 w-3.5 text-[#B8A69B]" />
            )}
            <span>{prefs.rainAudioEnabled ? 'صدای باران: فعال' : 'صدای باران: خاموش'}</span>
          </button>
          <button
            type="button"
            onClick={() => onUpdatePrefs({ liteMode: !prefs.liteMode })}
            className="transition-colors hover:text-[#F5EBE0] whitespace-nowrap shrink-0"
          >
            {prefs.liteMode ? 'حالت سبک: فعال' : 'حالت گرافیکی کامل'}
          </button>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton compact />
        </div>
      </header>

      {/* Main Split Lobby Workspace */}
      <main className="mx-auto flex w-full max-w-6xl flex-1 items-center px-6 py-6">
        <div className="grid w-full grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
          {/* Right column (in RTL): Form Card */}
          <div className="mocha-glass flex flex-col justify-between rounded-2xl p-6 lg:col-span-6">
            <div>
              <p className="text-xs font-medium text-[#D4A373]">
                فضای تدریس آنلاین · معماری پادمحور
              </p>
              <h1 className="mt-2 text-2xl font-bold leading-tight text-[#F5EBE0] sm:text-3xl [text-wrap:balance]">
                کلاس آنلاین آرام، امن و دقیق در هوای بارونی
              </h1>
              <p className="mt-2 text-xs leading-6 text-[#B8A69B]">
                تمامی پادهای تخته سفید، ویدیو، گفتگو، نظرسنجی و اتاق‌های گروهی به‌صورت لحظه‌ای تحت کنترل سرور همگام می‌شوند.
              </p>

              {/* Mode Switcher */}
              <div
                role="tablist"
                aria-label="نحوه ورود به کلاس"
                className="mt-5 grid grid-cols-2 gap-1 rounded-xl bg-[#140E0B]/80 p-1 border border-[#D4A373]/15"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'create'}
                  onClick={() => {
                    setMode('create');
                    setError('');
                  }}
                  className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    mode === 'create'
                      ? 'bg-[#D4A373] text-[#140E0B]'
                      : 'text-[#B8A69B] hover:text-[#F5EBE0]'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>ساخت کلاس جدید</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'join'}
                  onClick={() => {
                    setMode('join');
                    setError('');
                  }}
                  className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    mode === 'join'
                      ? 'bg-[#D4A373] text-[#140E0B]'
                      : 'text-[#B8A69B] hover:text-[#F5EBE0]'
                  }`}
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>ورود به کلاس</span>
                </button>
              </div>

              <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
                <div>
                  <label htmlFor="lobby-name" className="mb-1 block text-xs font-medium text-[#F5EBE0]">
                    نام و نام خانوادگی
                  </label>
                  <input
                    id="lobby-name"
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="مثلاً: دکتر سارا کاظمی"
                    className="w-full rounded-lg border border-[#D4A373]/20 bg-[#140E0B]/85 px-3.5 py-2.5 text-sm text-[#F5EBE0] placeholder-[#B8A69B]/50 focus:border-[#D4A373] focus:outline-none"
                  />
                </div>

                {mode === 'create' ? (
                  <>
                    <div>
                      <label htmlFor="lobby-title" className="mb-1 block text-xs font-medium text-[#F5EBE0]">
                        عنوان کلاس
                      </label>
                      <input
                        id="lobby-title"
                        type="text"
                        value={roomTitle}
                        onChange={(e) => setRoomTitle(e.target.value)}
                        placeholder="عنوان جلسه یا درس"
                        className="w-full rounded-lg border border-[#D4A373]/20 bg-[#140E0B]/85 px-3.5 py-2.5 text-sm text-[#F5EBE0] placeholder-[#B8A69B]/50 focus:border-[#D4A373] focus:outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label htmlFor="host-pass" className="mb-1 block text-xs font-medium text-[#B8A69B]">
                          رمز میزبان (اختیاری)
                        </label>
                        <input
                          id="host-pass"
                          type="password"
                          value={hostPassword}
                          onChange={(e) => setHostPassword(e.target.value)}
                          placeholder="محافظت ورود مدرس"
                          className="w-full rounded-lg border border-[#D4A373]/20 bg-[#140E0B]/85 px-3 py-2 text-xs text-[#F5EBE0] placeholder-[#B8A69B]/50 focus:border-[#D4A373] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label htmlFor="student-pass" className="mb-1 block text-xs font-medium text-[#B8A69B]">
                          رمز دانش‌آموز (اختیاری)
                        </label>
                        <input
                          id="student-pass"
                          type="password"
                          value={studentPassword}
                          onChange={(e) => setStudentPassword(e.target.value)}
                          placeholder="رمز ورود کلاس"
                          className="w-full rounded-lg border border-[#D4A373]/20 bg-[#140E0B]/85 px-3 py-2 text-xs text-[#F5EBE0] placeholder-[#B8A69B]/50 focus:border-[#D4A373] focus:outline-none"
                        />
                      </div>
                    </div>

                    <label className="flex cursor-pointer items-center gap-2.5 pt-1 text-xs text-[#B8A69B]">
                      <input
                        type="checkbox"
                        checked={waitingRoomEnabled}
                        onChange={(e) => setWaitingRoomEnabled(e.target.checked)}
                        className="h-4 w-4 accent-[#D4A373]"
                      />
                      <span>فعال‌سازی اتاق انتظار واقعی (تایید دستی ورود دانش‌آموزان توسط مدرس)</span>
                    </label>
                  </>
                ) : (
                  <>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label htmlFor="join-code" className="mb-1 block text-xs font-medium text-[#F5EBE0]">
                          کد اتاق کلاس
                        </label>
                        <input
                          id="join-code"
                          type="text"
                          required
                          dir="ltr"
                          value={roomId}
                          onChange={(e) => setRoomId(e.target.value)}
                          placeholder="rainy-101"
                          className="w-full rounded-lg border border-[#D4A373]/20 bg-[#140E0B]/85 px-3.5 py-2.5 font-mono text-sm text-[#F5EBE0] placeholder-[#B8A69B]/50 focus:border-[#D4A373] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label htmlFor="join-pass" className="mb-1 block text-xs font-medium text-[#B8A69B]">
                          رمز عبور کلاس (در صورت نیاز)
                        </label>
                        <input
                          id="join-pass"
                          type="password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="اختیاری"
                          className="w-full rounded-lg border border-[#D4A373]/20 bg-[#140E0B]/85 px-3.5 py-2.5 text-sm text-[#F5EBE0] placeholder-[#B8A69B]/50 focus:border-[#D4A373] focus:outline-none"
                        />
                      </div>
                    </div>

                    <label className="flex cursor-pointer items-center gap-2.5 pt-1 text-xs text-[#B8A69B]">
                      <input
                        type="checkbox"
                        checked={joinAsHost}
                        onChange={(e) => setJoinAsHost(e.target.checked)}
                        className="h-4 w-4 accent-[#D4A373]"
                      />
                      <span>ورود با نقش میزبان / مدرس</span>
                    </label>
                  </>
                )}

                {error && (
                  <div
                    role="alert"
                    className="rounded-lg border border-[#B54848]/40 bg-[#B54848]/15 px-3 py-2 text-xs text-[#F5EBE0]"
                  >
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-[#D4A373] px-5 py-3 text-sm font-bold text-[#140E0B] transition-colors hover:bg-[#C68B59] disabled:opacity-60"
                >
                  <span>
                    {loading
                      ? 'در حال برقراری اتصال امن...'
                      : mode === 'create'
                        ? 'شروع کلاس به عنوان مدرس'
                        : 'ورود به کلاس آنلاین'}
                  </span>
                </button>
              </form>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[#D4A373]/12 pt-3 text-[11px] text-[#B8A69B]">
              <span className="flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 text-[#6B9080]" />
                احراز هویت HMAC-SHA256
              </span>
              <span aria-hidden="true">·</span>
              <span className="flex items-center gap-1">
                <KeyRound className="h-3.5 w-3.5 text-[#D4A373]" />
                کنترل دسترسی سمت سرور
              </span>
              <span aria-hidden="true">·</span>
              <span className="flex items-center gap-1">
                <Users className="h-3.5 w-3.5 text-[#C68B59]" />
                اتاق دمو: rainy-101
              </span>
            </div>
          </div>

          {/* Left column (in RTL): Studio Media Preview & Rainy Cafe Atmosphere */}
          <div className="mocha-glass flex flex-col justify-between rounded-2xl p-6 lg:col-span-6">
            <div>
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#F5EBE0]">تست صدا و تصویر قبل از ورود</h2>
                <span className="text-[11px] text-[#B8A69B]">حذف اکو و نویز فعال است</span>
              </div>

              {/* Camera preview stage */}
              <div className="relative mt-3 flex aspect-video w-full items-center justify-center overflow-hidden rounded-xl border border-[#D4A373]/18 bg-[#140E0B]">
                {previewCamOn ? (
                  <video
                    ref={videoRef}
                    autoPlay
                    muted
                    playsInline
                    className="h-full w-full -scale-x-100 object-cover"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-2.5 text-center px-6">
                    <div className="flex h-16 w-16 items-center justify-center rounded-full border border-[#D4A373]/25 bg-[#261B16]">
                      <Coffee className="h-7 w-7 text-[#D4A373]" />
                    </div>
                    <p className="text-sm font-medium text-[#F5EBE0]">
                      {displayName.trim() || 'آماده برای ورود به کلاس'}
                    </p>
                    <p className="text-xs text-[#B8A69B]">
                      دوربین خاموش است · می‌توانید با دوربین بسته یا در حالت شنونده وارد شوید
                    </p>
                  </div>
                )}

                {/* Audio level strip */}
                {previewMicOn && (
                  <div className="absolute bottom-3 left-3 flex items-center gap-1.5 rounded-lg bg-[#140E0B]/80 px-2.5 py-1 text-[11px] text-[#6B9080]">
                    <Mic className="h-3 w-3" />
                    <div className="h-1.5 w-16 overflow-hidden rounded-full bg-[#261B16]">
                      <div
                        className="h-full bg-[#6B9080] transition-all"
                        style={{ width: `${audioLevel}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {deviceWarning && (
                <p className="mt-2 text-xs text-[#E09F3E]">{deviceWarning}</p>
              )}

              {/* Toggle mic/cam buttons */}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void togglePreviewDevice('mic')}
                  className={`flex flex-1 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                    previewMicOn
                      ? 'border-[#6B9080]/50 bg-[#6B9080]/20 text-[#F5EBE0]'
                      : 'border-[#D4A373]/20 bg-[#140E0B]/70 text-[#B8A69B] hover:text-[#F5EBE0]'
                  }`}
                >
                  {previewMicOn ? <Mic className="h-4 w-4 text-[#6B9080]" /> : <MicOff className="h-4 w-4" />}
                  <span>{previewMicOn ? 'میکروفون روشن' : 'تست میکروفون'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void togglePreviewDevice('cam')}
                  className={`flex flex-1 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                    previewCamOn
                      ? 'border-[#6B9080]/50 bg-[#6B9080]/20 text-[#F5EBE0]'
                      : 'border-[#D4A373]/20 bg-[#140E0B]/70 text-[#B8A69B] hover:text-[#F5EBE0]'
                  }`}
                >
                  {previewCamOn ? <Camera className="h-4 w-4 text-[#6B9080]" /> : <CameraOff className="h-4 w-4" />}
                  <span>{previewCamOn ? 'دوربین روشن' : 'تست دوربین'}</span>
                </button>
              </div>

              {/* Device selectors */}
              {(audioDevices.length > 0 || videoDevices.length > 0) && (
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <select
                    aria-label="انتخاب میکروفون"
                    value={selectedAudioId}
                    onChange={(e) => setSelectedAudioId(e.target.value)}
                    className="rounded-lg border border-[#D4A373]/18 bg-[#140E0B]/85 px-2.5 py-2 text-xs text-[#B8A69B] outline-none"
                  >
                    <option value="">میکروفون پیش‌فرض سیستم</option>
                    {audioDevices.map((d, i) => (
                      <option key={d.deviceId || i} value={d.deviceId}>
                        {d.label || `میکروفون ${i + 1}`}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="انتخاب دوربین"
                    value={selectedVideoId}
                    onChange={(e) => setSelectedVideoId(e.target.value)}
                    className="rounded-lg border border-[#D4A373]/18 bg-[#140E0B]/85 px-2.5 py-2 text-xs text-[#B8A69B] outline-none"
                  >
                    <option value="">دوربین پیش‌فرض سیستم</option>
                    {videoDevices.map((d, i) => (
                      <option key={d.deviceId || i} value={d.deviceId}>
                        {d.label || `دوربین ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* Atmosphere Controls */}
            <div className="mt-5 rounded-xl border border-[#D4A373]/15 bg-[#140E0B]/65 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#F5EBE0]">تنظیمات فضای پاییز بارونی</span>
                <span className="text-[11px] tabular-nums text-[#D4A373]">
                  شدت باران {prefs.rainIntensity}%
                </span>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-[11px] text-[#B8A69B]">
                  <span>باران شیشه بخارگرفته</span>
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
                    className="accent-[#D4A373]"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[11px] text-[#B8A69B]">
                  <span>ولوم صدای باران محیطی ({prefs.rainAudioVolume}%)</span>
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
                    className="accent-[#D4A373]"
                  />
                </label>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
