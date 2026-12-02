import React, { useRef } from 'react';
import { Maximize2, Minimize2, Move, X } from 'lucide-react';
import type { PodGeometry } from '../shared/types';
import { clampPodGeometry } from '../shared/layouts';

interface PodContainerProps {
  pod: PodGeometry;
  canEditLayout: boolean;
  layoutLocked: boolean;
  isMaximized: boolean;
  isMobile: boolean;
  onFocus: () => void;
  onUpdateGeometry: (patch: Partial<PodGeometry>) => void;
  onToggleMaximize: () => void;
  onClosePod: () => void;
  headerExtra?: React.ReactNode;
  children: React.ReactNode;
}

export const PodContainer: React.FC<PodContainerProps> = ({
  pod,
  canEditLayout,
  layoutLocked,
  isMaximized,
  isMobile,
  onFocus,
  onUpdateGeometry,
  onToggleMaximize,
  onClosePod,
  headerExtra,
  children,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  const startPointerDrag = (e: React.PointerEvent, mode: 'move' | 'resize') => {
    if (!canEditLayout || layoutLocked || isMaximized || isMobile) return;
    if ((e.target as HTMLElement).closest('button, input, select, textarea, a')) return;

    e.preventDefault();
    onFocus();

    const parent = containerRef.current?.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const initial = { ...pod };

    const handleMove = (ev: PointerEvent) => {
      const dxPct = ((ev.clientX - startX) / rect.width) * 100;
      const dyPct = ((ev.clientY - startY) / rect.height) * 100;

      if (mode === 'move') {
        // In RTL, left CSS percentage is still from viewport left edge
        const next = clampPodGeometry({
          ...initial,
          x: initial.x + dxPct,
          y: initial.y + dyPct,
        });
        onUpdateGeometry({ x: next.x, y: next.y });
      } else {
        const next = clampPodGeometry({
          ...initial,
          w: initial.w + dxPct,
          h: initial.h + dyPct,
        });
        onUpdateGeometry({ w: next.w, h: next.h });
      }
    };

    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const style: React.CSSProperties = isMobile
    ? { position: 'relative', width: '100%', height: '100%' }
    : isMaximized
      ? {
          position: 'absolute',
          left: '0.5%',
          top: '0.5%',
          width: '99%',
          height: '99%',
          zIndex: 45,
        }
      : {
          position: 'absolute',
          left: `${pod.x}%`,
          top: `${pod.y}%`,
          width: `${pod.w}%`,
          height: `${pod.h}%`,
          zIndex: pod.zIndex,
        };

  return (
    <section
      ref={containerRef}
      style={style}
      onPointerDown={onFocus}
      data-testid={`pod-${pod.id}`}
      aria-label={pod.title}
      className="mocha-glass flex flex-col overflow-hidden rounded-xl shadow-[0_8px_30px_rgba(0,0,0,0.35)] transition-shadow"
    >
      {/* Pod Header (Drag Handle) */}
      <div
        onPointerDown={(e) => startPointerDrag(e, 'move')}
        className={`flex h-9 shrink-0 items-center justify-between border-b border-[#D4A373]/15 bg-[#1C1410]/85 px-3 select-none ${
          canEditLayout && !layoutLocked && !isMaximized && !isMobile ? 'cursor-grab active:cursor-grabbing' : ''
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          {canEditLayout && !layoutLocked && !isMobile && (
            <Move className="h-3.5 w-3.5 shrink-0 text-[#8C5A3C]" aria-hidden="true" />
          )}
          <h2 className="truncate text-xs font-semibold text-[#F5EBE0]">{pod.title}</h2>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {headerExtra}
          {!isMobile && (
            <button
              type="button"
              onClick={onToggleMaximize}
              aria-label={isMaximized ? `خروج از تمام‌صفحه ${pod.title}` : `تمام‌صفحه کردن ${pod.title}`}
              title={isMaximized ? 'بازگشت به اندازه عادی' : 'تمام‌صفحه'}
              className="rounded p-1 text-[#B8A69B] transition-colors hover:bg-[#D4A373]/15 hover:text-[#F5EBE0]"
            >
              {isMaximized ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
          )}
          {canEditLayout && !isMobile && (
            <button
              type="button"
              onClick={onClosePod}
              aria-label={`بستن پاد ${pod.title}`}
              title="بستن پاد"
              className="rounded p-1 text-[#B8A69B] transition-colors hover:bg-[#B54848]/25 hover:text-[#F5EBE0]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Pod Content */}
      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">{children}</div>

      {/* Resize corner handle (bottom-right visually in LTR coordinates) */}
      {canEditLayout && !layoutLocked && !isMaximized && !isMobile && (
        <div
          role="separator"
          aria-label={`تغییر اندازه پاد ${pod.title}`}
          onPointerDown={(e) => startPointerDrag(e, 'resize')}
          title="کشیدن برای تغییر اندازه"
          className="absolute right-0 bottom-0 z-20 flex h-4 w-4 cursor-nwse-resize items-end justify-end p-0.5 text-[#D4A373]/50 hover:text-[#D4A373]"
        >
          <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M11 5L5 11M11 9L9 11" strokeLinecap="round" />
          </svg>
        </div>
      )}
    </section>
  );
};
