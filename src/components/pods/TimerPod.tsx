import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Timer } from 'lucide-react';
import type { RoomUser, TimerState } from '../../shared/types';
import { rainAudioEngine } from '../../engines/rainAudio';

interface TimerPodProps {
  selfUser: RoomUser;
  timer: TimerState;
  soundAlertsEnabled: boolean;
  onUpdateTimer: (patch: Partial<TimerState>) => void;
}

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const TimerPod: React.FC<TimerPodProps> = ({
  selfUser,
  timer,
  soundAlertsEnabled,
  onUpdateTimer,
}) => {
  const isStaff = selfUser.role === 'host' || selfUser.role === 'presenter';
  const [displayMs, setDisplayMs] = useState(timer.remainingMs);
  const [minutesInput, setMinutesInput] = useState(Math.max(1, Math.round(timer.durationMs / 60000)));
  const chimedRef = useRef(false);

  useEffect(() => {
    const tick = () => {
      const elapsedSinceUpdate = timer.running ? Date.now() - timer.updatedAt : 0;
      if (timer.mode === 'countdown') {
        const rem = Math.max(0, timer.remainingMs - elapsedSinceUpdate);
        setDisplayMs(rem);
        if (rem === 0 && timer.running && !chimedRef.current) {
          chimedRef.current = true;
          if (soundAlertsEnabled) rainAudioEngine.playChime('timer');
        }
      } else {
        setDisplayMs(timer.elapsedMs + elapsedSinceUpdate);
      }
    };

    chimedRef.current = false;
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [timer, soundAlertsEnabled]);

  const toggleRun = () => {
    const elapsedSinceUpdate = timer.running ? Date.now() - timer.updatedAt : 0;
    if (timer.running) {
      if (timer.mode === 'countdown') {
        onUpdateTimer({
          running: false,
          remainingMs: Math.max(0, timer.remainingMs - elapsedSinceUpdate),
        });
      } else {
        onUpdateTimer({
          running: false,
          elapsedMs: timer.elapsedMs + elapsedSinceUpdate,
        });
      }
    } else {
      onUpdateTimer({ running: true });
    }
  };

  const resetTimer = () => {
    const dur = Math.max(1, minutesInput) * 60 * 1000;
    onUpdateTimer({
      running: false,
      durationMs: dur,
      remainingMs: dur,
      elapsedMs: 0,
    });
  };

  return (
    <div className="flex h-full w-full flex-col items-center justify-between bg-[#16100D] p-3">
      <div className="flex w-full items-center justify-between text-[11px] text-[#B8A69B]">
        <span className="flex items-center gap-1">
          <Timer className="h-3.5 w-3.5 text-[#D4A373]" />
          {timer.mode === 'countdown' ? 'شمارش معکوس' : 'کرنومتر'}
        </span>
        {isStaff && (
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => onUpdateTimer({ mode: 'countdown', running: false })}
              className={`rounded px-1.5 py-0.5 ${
                timer.mode === 'countdown' ? 'bg-[#D4A373] text-[#140E0B]' : 'bg-[#261B16]'
              }`}
            >
              تایمر
            </button>
            <button
              type="button"
              onClick={() => onUpdateTimer({ mode: 'stopwatch', running: false, elapsedMs: 0 })}
              className={`rounded px-1.5 py-0.5 ${
                timer.mode === 'stopwatch' ? 'bg-[#D4A373] text-[#140E0B]' : 'bg-[#261B16]'
              }`}
            >
              کرنومتر
            </button>
          </div>
        )}
      </div>

      <div
        dir="ltr"
        className={`my-2 font-mono text-4xl font-bold tracking-wider tabular-nums ${
          timer.mode === 'countdown' && displayMs === 0 ? 'text-[#B54848]' : 'text-[#F5EBE0]'
        }`}
      >
        {formatClock(displayMs)}
      </div>

      {isStaff && (
        <div className="flex w-full items-center justify-center gap-2">
          {timer.mode === 'countdown' && (
            <input
              type="number"
              min={1}
              max={120}
              aria-label="مدت تایمر به دقیقه"
              value={minutesInput}
              onChange={(e) => setMinutesInput(Number(e.target.value))}
              className="w-14 rounded border border-[#D4A373]/25 bg-[#140E0B] px-2 py-1 text-center font-mono text-xs text-[#F5EBE0] tabular-nums"
            />
          )}
          <button
            type="button"
            onClick={toggleRun}
            className="flex items-center gap-1 rounded-lg bg-[#D4A373] px-3 py-1.5 text-xs font-semibold text-[#140E0B] hover:bg-[#C68B59]"
          >
            {timer.running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{timer.running ? 'توقف' : 'شروع'}</span>
          </button>
          <button
            type="button"
            onClick={resetTimer}
            aria-label="ریست تایمر"
            className="rounded-lg bg-[#261B16] p-1.5 text-[#B8A69B] hover:text-[#F5EBE0]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};
