import React, { useEffect, useRef, useState } from 'react';
import { Film, Pause, Play } from 'lucide-react';
import type { MediaPlayerState, RoomUser, SharedFile } from '../../shared/types';

interface MediaPlayerPodProps {
  selfUser: RoomUser;
  mediaPlayer: MediaPlayerState;
  files: SharedFile[];
  onUpdateMedia: (patch: Partial<MediaPlayerState>) => void;
}

export const MediaPlayerPod: React.FC<MediaPlayerPodProps> = ({
  selfUser,
  mediaPlayer,
  files,
  onUpdateMedia,
}) => {
  const isStaff = selfUser.role === 'host' || selfUser.role === 'presenter';
  const [urlInput, setUrlInput] = useState(mediaPlayer.url);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const syncingRef = useRef(false);

  const mediaFiles = files.filter(
    (f) => f.mimeType.startsWith('video/') || f.mimeType.startsWith('audio/')
  );

  useEffect(() => {
    setUrlInput(mediaPlayer.url);
  }, [mediaPlayer.url]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !mediaPlayer.url) return;
    syncingRef.current = true;
    const expectedTime = mediaPlayer.isPlaying
      ? mediaPlayer.currentTime + (Date.now() - mediaPlayer.updatedAt) / 1000
      : mediaPlayer.currentTime;
    if (Math.abs(el.currentTime - expectedTime) > 1.2) {
      el.currentTime = Math.max(0, expectedTime);
    }
    if (mediaPlayer.isPlaying) {
      void el.play().catch(() => {});
    } else {
      el.pause();
    }
    setTimeout(() => {
      syncingRef.current = false;
    }, 300);
  }, [mediaPlayer]);

  const loadUrl = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateMedia({ url: urlInput.trim(), isPlaying: false, currentTime: 0 });
  };

  return (
    <div className="flex h-full w-full flex-col bg-[#16100D] p-2.5">
      {isStaff && (
        <form onSubmit={loadUrl} className="mb-2 flex gap-1.5">
          <input
            dir="ltr"
            type="text"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="لینک مستقیم ویدیو یا صوت (MP4/WebM/MP3)..."
            className="flex-1 rounded border border-[#D4A373]/20 bg-[#140E0B] px-2.5 py-1 font-mono text-xs text-[#F5EBE0] outline-none"
          />
          <button
            type="submit"
            className="rounded bg-[#D4A373] px-3 py-1 text-xs font-semibold text-[#140E0B]"
          >
            بارگذاری
          </button>
        </form>
      )}

      {isStaff && mediaFiles.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-1">
          {mediaFiles.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() =>
                onUpdateMedia({ url: f.url, title: f.name, isPlaying: false, currentTime: 0 })
              }
              className="rounded bg-[#261B16] px-2 py-0.5 text-[10px] text-[#D4A373] hover:bg-[#D4A373] hover:text-[#140E0B]"
            >
              {f.name}
            </button>
          ))}
        </div>
      )}

      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-lg border border-[#D4A373]/15 bg-[#120C09]">
        {mediaPlayer.url ? (
          <video
            ref={videoRef}
            src={mediaPlayer.url}
            controls={isStaff}
            playsInline
            onPlay={() => {
              if (!syncingRef.current && isStaff && videoRef.current) {
                onUpdateMedia({ isPlaying: true, currentTime: videoRef.current.currentTime });
              }
            }}
            onPause={() => {
              if (!syncingRef.current && isStaff && videoRef.current) {
                onUpdateMedia({ isPlaying: false, currentTime: videoRef.current.currentTime });
              }
            }}
            onSeeked={() => {
              if (!syncingRef.current && isStaff && videoRef.current) {
                onUpdateMedia({ currentTime: videoRef.current.currentTime });
              }
            }}
            className="h-full w-full object-contain"
          />
        ) : (
          <div className="flex flex-col items-center gap-2 text-center text-xs text-[#B8A69B]">
            <Film className="h-7 w-7 text-[#8C5A3C]" />
            <p>لینک مستقیم فایل صوتی یا ویدیویی را برای پخش همگام وارد کنید.</p>
          </div>
        )}
      </div>

      {isStaff && mediaPlayer.url && (
        <div className="mt-2 flex items-center justify-between text-[11px]">
          <span className="text-[#B8A69B]">پخش همگام برای تمام دانش‌آموزان</span>
          <button
            type="button"
            onClick={() =>
              onUpdateMedia({
                isPlaying: !mediaPlayer.isPlaying,
                currentTime: videoRef.current?.currentTime ?? mediaPlayer.currentTime,
              })
            }
            className="flex items-center gap-1 rounded bg-[#D4A373] px-3 py-1 font-semibold text-[#140E0B]"
          >
            {mediaPlayer.isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{mediaPlayer.isPlaying ? 'توقف همگانی' : 'پخش همگانی'}</span>
          </button>
        </div>
      )}
    </div>
  );
};
