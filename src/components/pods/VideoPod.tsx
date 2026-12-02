import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  FlipHorizontal,
  Headphones,
  LayoutGrid,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  RefreshCw,
  Sparkles,
  User,
} from 'lucide-react';
import type { RoomUser } from '../../shared/types';
import type { BandwidthProfile } from '../../engines/webrtcEngine';

interface VideoPodProps {
  selfUser: RoomUser;
  users: RoomUser[];
  localStream: MediaStream | null;
  remoteStreams: Map<string, MediaStream>;
  audioLevels: Record<string, number>;
  activeSpeakerId: string | null;
  bandwidth: BandwidthProfile;
  audioOnly: boolean;
  onToggleMic: () => void;
  onToggleCam: () => void;
  onToggleScreen: () => void;
  onFlipCamera: () => void;
  onChangeBandwidth: (profile: BandwidthProfile) => void;
  onToggleAudioOnly: () => void;
  onPushToTalkChange: (pressed: boolean) => void;
}

const VideoTile: React.FC<{
  user: RoomUser;
  stream: MediaStream | null;
  isSelf: boolean;
  mirror: boolean;
  blurBg: boolean;
  audioOnly: boolean;
  audioLevel: number;
  isSpeaking: boolean;
}> = ({ user, stream, isSelf, mirror, blurBg, audioOnly, audioLevel, isSpeaking }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hasVideoTrack = !audioOnly && Boolean(stream?.getVideoTracks().some((t) => t.enabled));

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (stream) {
      el.srcObject = stream;
      void el.play().catch(() => {});
    } else {
      el.srcObject = null;
    }
  }, [stream, hasVideoTrack]);

  return (
    <div
      className={`relative flex aspect-video min-h-[112px] items-center justify-center overflow-hidden rounded-lg bg-[#140E0B] transition-all ${
        isSpeaking
          ? 'ring-2 ring-[#D4A373] shadow-[0_0_18px_rgba(212,163,115,0.28)]'
          : 'border border-[#D4A373]/15'
      }`}
    >
      {stream && (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={isSelf}
          className={`h-full w-full object-cover ${hasVideoTrack ? 'block' : 'hidden'} ${
            mirror ? '-scale-x-100' : ''
          } ${blurBg ? 'blur-[2px] brightness-95' : ''}`}
        />
      )}

      {!hasVideoTrack && (
        <div className="flex flex-col items-center gap-1.5 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-full border border-[#D4A373]/25 bg-[#261B16] text-sm font-bold text-[#D4A373]">
            {user.name.slice(0, 1)}
          </div>
          <span className="text-[11px] text-[#B8A69B]">
            {audioOnly ? 'حالت فقط صدا' : 'دوربین خاموش'}
          </span>
        </div>
      )}

      {/* Scrim Overlay with Name + Audio Visualizer */}
      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/80 via-black/40 to-transparent px-2 py-1.5 text-[11px]">
        <div className="flex min-w-0 items-center gap-1.5">
          {user.isMicOn ? (
            <Mic className="h-3 w-3 shrink-0 text-[#6B9080]" />
          ) : (
            <MicOff className="h-3 w-3 shrink-0 text-[#B54848]" />
          )}
          <span className="truncate font-medium text-[#F5EBE0]">
            {user.name} {isSelf ? '(شما)' : ''}
          </span>
        </div>

        {/* Live Audio Waveform Bars */}
        {user.isMicOn && (
          <div className="flex h-3 items-end gap-0.5" aria-hidden="true">
            {[0.4, 0.9, 0.65, 1].map((mult, idx) => (
              <span
                key={idx}
                className="w-0.5 rounded-full bg-[#D4A373] transition-all duration-100"
                style={{ height: `${Math.max(20, Math.min(100, audioLevel * 380 * mult))}%` }}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export const VideoPod: React.FC<VideoPodProps> = ({
  selfUser,
  users,
  localStream,
  remoteStreams,
  audioLevels,
  activeSpeakerId,
  bandwidth,
  audioOnly,
  onToggleMic,
  onToggleCam,
  onToggleScreen,
  onFlipCamera,
  onChangeBandwidth,
  onToggleAudioOnly,
  onPushToTalkChange,
}) => {
  const [viewMode, setViewMode] = useState<'grid' | 'speaker'>('grid');
  const [mirror, setMirror] = useState(true);
  const [blurBg, setBlurBg] = useState(false);

  const canMic = selfUser.role !== 'participant' || selfUser.permissions.mic;
  const canCam = selfUser.role !== 'participant' || selfUser.permissions.cam;
  const canScreen = selfUser.role !== 'participant' || selfUser.permissions.screen;

  const visibleUsers = users.filter(
    (u) => u.online && (u.id === selfUser.id || u.isCamOn || u.isMicOn || u.role !== 'participant')
  );

  const activeSpeaker =
    visibleUsers.find((u) => u.id === activeSpeakerId) ?? visibleUsers[0] ?? selfUser;

  return (
    <div className="flex h-full w-full flex-col bg-[#16100D]">
      {/* Video Grid or Active Speaker */}
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {viewMode === 'speaker' ? (
          <div className="flex h-full flex-col gap-2">
            <VideoTile
              user={activeSpeaker}
              stream={
                activeSpeaker.id === selfUser.id
                  ? localStream
                  : remoteStreams.get(activeSpeaker.id) ?? null
              }
              isSelf={activeSpeaker.id === selfUser.id}
              mirror={activeSpeaker.id === selfUser.id && mirror}
              blurBg={activeSpeaker.id === selfUser.id && blurBg}
              audioOnly={audioOnly}
              audioLevel={audioLevels[activeSpeaker.id] ?? 0}
              isSpeaking={activeSpeakerId === activeSpeaker.id}
            />
          </div>
        ) : (
          <div
            className={`grid gap-2 ${
              visibleUsers.length <= 1
                ? 'grid-cols-1'
                : visibleUsers.length <= 4
                  ? 'grid-cols-2'
                  : 'grid-cols-2 lg:grid-cols-3'
            }`}
          >
            {visibleUsers.map((u) => (
              <VideoTile
                key={u.id}
                user={u}
                stream={u.id === selfUser.id ? localStream : remoteStreams.get(u.id) ?? null}
                isSelf={u.id === selfUser.id}
                mirror={u.id === selfUser.id && mirror}
                blurBg={u.id === selfUser.id && blurBg}
                audioOnly={audioOnly}
                audioLevel={audioLevels[u.id] ?? 0}
                isSpeaking={activeSpeakerId === u.id}
              />
            ))}
          </div>
        )}
      </div>

      {/* Media Control Deck */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-[#D4A373]/15 bg-[#1C1410]/90 px-2 py-1.5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={!canMic}
            onClick={onToggleMic}
            aria-label={selfUser.isMicOn ? 'بستن میکروفون' : 'باز کردن میکروفون'}
            title={canMic ? 'میکروفون (M)' : 'مجوز میکروفون غیرفعال است'}
            className={`rounded-md p-1.5 transition-colors ${
              selfUser.isMicOn
                ? 'bg-[#6B9080] text-[#140E0B]'
                : 'bg-[#261B16] text-[#B8A69B] hover:text-[#F5EBE0]'
            } disabled:opacity-40`}
          >
            {selfUser.isMicOn ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            disabled={!canCam}
            onClick={onToggleCam}
            aria-label={selfUser.isCamOn ? 'بستن دوربین' : 'باز کردن دوربین'}
            title={canCam ? 'دوربین (V)' : 'مجوز دوربین غیرفعال است'}
            className={`rounded-md p-1.5 transition-colors ${
              selfUser.isCamOn
                ? 'bg-[#6B9080] text-[#140E0B]'
                : 'bg-[#261B16] text-[#B8A69B] hover:text-[#F5EBE0]'
            } disabled:opacity-40`}
          >
            {selfUser.isCamOn ? <Camera className="h-3.5 w-3.5" /> : <CameraOff className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            disabled={!canScreen}
            onClick={onToggleScreen}
            aria-label={selfUser.isScreenSharing ? 'توقف اشتراک صفحه' : 'اشتراک‌گذاری صفحه'}
            title="اشتراک‌گذاری صفحه و صدا"
            className={`rounded-md p-1.5 transition-colors ${
              selfUser.isScreenSharing
                ? 'bg-[#D4A373] text-[#140E0B]'
                : 'bg-[#261B16] text-[#B8A69B] hover:text-[#F5EBE0]'
            } disabled:opacity-40`}
          >
            {selfUser.isScreenSharing ? (
              <MonitorOff className="h-3.5 w-3.5" />
            ) : (
              <Monitor className="h-3.5 w-3.5" />
            )}
          </button>

          {/* Push-to-Talk Touch Button */}
          {canMic && (
            <button
              type="button"
              onPointerDown={() => onPushToTalkChange(true)}
              onPointerUp={() => onPushToTalkChange(false)}
              onPointerLeave={() => onPushToTalkChange(false)}
              title="نگه‌دارید برای صحبت لحظه‌ای (یا کلید Space)"
              className="rounded-md border border-[#D4A373]/25 bg-[#261B16] px-2 py-1 text-[10px] font-medium text-[#D4A373] active:bg-[#D4A373] active:text-[#140E0B] whitespace-nowrap"
            >
              فشار برای صحبت
            </button>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onFlipCamera}
            aria-label="تغییر دوربین جلو و عقب"
            title="تغییر دوربین جلو/عقب موبایل"
            className="rounded p-1 text-[#B8A69B] hover:bg-[#261B16] hover:text-[#F5EBE0]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setMirror((m) => !m)}
            aria-pressed={mirror}
            title="حالت آینه‌ای ویدیو"
            className={`rounded p-1 ${mirror ? 'text-[#D4A373]' : 'text-[#B8A69B]'}`}
          >
            <FlipHorizontal className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setBlurBg((b) => !b)}
            aria-pressed={blurBg}
            title="تار کردن نرم‌افزاری تصویر"
            className={`rounded p-1 ${blurBg ? 'text-[#D4A373]' : 'text-[#B8A69B]'}`}
          >
            <Sparkles className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onToggleAudioOnly}
            aria-pressed={audioOnly}
            title="حالت فقط صدا (صرفه‌جویی در اینترنت)"
            className={`rounded p-1 ${audioOnly ? 'bg-[#E09F3E]/20 text-[#E09F3E]' : 'text-[#B8A69B]'}`}
          >
            <Headphones className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setViewMode((v) => (v === 'grid' ? 'speaker' : 'grid'))}
            title={viewMode === 'grid' ? 'نمای گوینده فعال' : 'نمای شبکه‌ای'}
            className="rounded p-1 text-[#B8A69B] hover:text-[#F5EBE0]"
          >
            {viewMode === 'grid' ? <User className="h-3.5 w-3.5" /> : <LayoutGrid className="h-3.5 w-3.5" />}
          </button>
          <select
            aria-label="تنظیم کیفیت پهنای باند"
            value={bandwidth}
            onChange={(e) => onChangeBandwidth(e.target.value as BandwidthProfile)}
            className="rounded border border-[#D4A373]/20 bg-[#140E0B] px-1 py-0.5 text-[10px] text-[#B8A69B] outline-none"
          >
            <option value="low">کم‌مصرف</option>
            <option value="medium">متوسط</option>
            <option value="high">بالا</option>
          </select>
        </div>
      </div>
    </div>
  );
};
