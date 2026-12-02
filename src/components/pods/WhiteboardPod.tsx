import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Circle,
  Download,
  Eraser,
  Grid,
  Highlighter,
  Layers,
  Minus,
  Monitor,
  PenTool,
  Plus,
  Redo2,
  RotateCcw,
  Sparkles,
  Square,
  Trash2,
  Triangle,
  Type,
  Undo2,
  Users,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  Point2D,
  WhiteboardBg,
  WhiteboardElement,
  WhiteboardState,
  WhiteboardTool,
} from '../../shared/types';
import { computeSmoothSegments, hitTestElement, simplifyPoints } from '../../shared/whiteboardMath';

export interface RemoteCursor {
  userId: string;
  userName: string;
  x: number;
  y: number;
  isLaser: boolean;
  pageId: string;
  updatedAt: number;
}

interface WhiteboardPodProps {
  whiteboard: WhiteboardState;
  canDraw: boolean;
  canManage: boolean;
  selfUserId: string;
  selfName: string;
  remoteCursors: Record<string, RemoteCursor>;
  activeScreenStream: MediaStream | null;
  screenSharerName: string | null;
  breakoutRoomId?: string | null;
  onAddElement: (el: WhiteboardElement) => void;
  onRemoveElement: (elementId: string) => void;
  onClearPage: (pageId: string) => void;
  onAddPage: () => void;
  onSelectPage: (pageId: string) => void;
  onChangeBg: (pageId: string, bg: WhiteboardBg) => void;
  onToggleMultiUser: (enabled: boolean) => void;
  onToggleSyncSlides: (sync: boolean) => void;
  onClearSlide: () => void;
  onCursorMove: (x: number, y: number, isLaser: boolean, pageId: string) => void;
}

const COLORS = ['#F5EBE0', '#D4A373', '#E09F3E', '#6B9080', '#C68B59', '#B54848', '#5FA8D3'];

const BG_LABELS: Record<WhiteboardBg, string> = {
  dark: 'شب اسپرسو',
  light: 'روز کاغذی',
  grid: 'شطرنجی مختصات',
  lined: 'خط‌دار',
  dotted: 'نقطه‌چین',
};

const CANVAS_W = 1280;
const CANVAS_H = 720;

export const WhiteboardPod: React.FC<WhiteboardPodProps> = ({
  whiteboard,
  canDraw,
  canManage,
  selfUserId,
  selfName,
  remoteCursors,
  activeScreenStream,
  screenSharerName,
  onAddElement,
  onRemoveElement,
  onClearPage,
  onAddPage,
  onSelectPage,
  onChangeBg,
  onToggleMultiUser,
  onToggleSyncSlides,
  onClearSlide,
  onCursorMove,
}) => {
  const [tool, setTool] = useState<WhiteboardTool>('pen');
  const [color, setColor] = useState('#D4A373');
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [zoom, setZoom] = useState(1);
  const [localPageId, setLocalPageId] = useState(whiteboard.activePageId);
  const [textDraft, setTextDraft] = useState<{ x: number; y: number; value: string } | null>(null);
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<WhiteboardElement[]>([]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const drawingRef = useRef<{ active: boolean; points: Point2D[] }>({ active: false, points: [] });
  const laserTrailRef = useRef<Array<{ x: number; y: number; t: number }>>([]);
  const lastCursorEmitRef = useRef(0);
  const pinchDistRef = useRef<number | null>(null);

  const effectivePageId = whiteboard.syncSlides ? whiteboard.activePageId : localPageId;

  useEffect(() => {
    if (whiteboard.syncSlides || !whiteboard.pages.some((p) => p.id === localPageId)) {
      setLocalPageId(whiteboard.activePageId);
    }
  }, [whiteboard.activePageId, whiteboard.pages, whiteboard.syncSlides, localPageId]);

  const activePage = useMemo(
    () => whiteboard.pages.find((p) => p.id === effectivePageId) ?? whiteboard.pages[0],
    [whiteboard.pages, effectivePageId]
  );

  const pageElements = useMemo(
    () => whiteboard.elements.filter((el) => el.pageId === activePage?.id),
    [whiteboard.elements, activePage?.id]
  );

  // Attach screen share video stream when active
  useEffect(() => {
    if (screenVideoRef.current && activeScreenStream) {
      screenVideoRef.current.srcObject = activeScreenStream;
      void screenVideoRef.current.play().catch(() => {});
    }
  }, [activeScreenStream]);

  const drawElement = useCallback((ctx: CanvasRenderingContext2D, el: WhiteboardElement) => {
    if (!el.points.length) return;
    ctx.save();
    ctx.strokeStyle = el.color;
    ctx.fillStyle = el.color;
    ctx.lineWidth = el.width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = el.opacity;

    if (el.tool === 'pen' || el.tool === 'highlighter' || el.tool === 'eraser_point') {
      if (el.tool === 'eraser_point') {
        ctx.strokeStyle = activePage?.bg === 'light' ? '#F8F4EE' : '#18110E';
      }
      ctx.beginPath();
      ctx.moveTo(el.points[0].x, el.points[0].y);
      if (el.points.length === 1) {
        ctx.lineTo(el.points[0].x + 0.5, el.points[0].y + 0.5);
      } else {
        const segs = computeSmoothSegments(el.points);
        for (const s of segs) {
          ctx.quadraticCurveTo(s.cp.x, s.cp.y, s.end.x, s.end.y);
        }
      }
      ctx.stroke();
    } else if (el.tool === 'line' || el.tool === 'arrow') {
      const a = el.points[0];
      const b = el.points[el.points.length - 1];
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      if (el.tool === 'arrow') {
        const angle = Math.atan2(b.y - a.y, b.x - a.x);
        const head = Math.max(12, el.width * 3.5);
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x - head * Math.cos(angle - Math.PI / 6), b.y - head * Math.sin(angle - Math.PI / 6));
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x - head * Math.cos(angle + Math.PI / 6), b.y - head * Math.sin(angle + Math.PI / 6));
        ctx.stroke();
      }
    } else if (el.tool === 'rect') {
      const a = el.points[0];
      const b = el.points[el.points.length - 1];
      ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
    } else if (el.tool === 'circle') {
      const a = el.points[0];
      const b = el.points[el.points.length - 1];
      const rx = Math.abs(b.x - a.x) / 2;
      const ry = Math.abs(b.y - a.y) / 2;
      const cx = (a.x + b.x) / 2;
      const cy = (a.y + b.y) / 2;
      ctx.beginPath();
      ctx.ellipse(cx, cy, Math.max(2, rx), Math.max(2, ry), 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (el.tool === 'triangle') {
      const a = el.points[0];
      const b = el.points[el.points.length - 1];
      ctx.beginPath();
      ctx.moveTo((a.x + b.x) / 2, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(a.x, b.y);
      ctx.closePath();
      ctx.stroke();
    } else if (el.tool === 'axis') {
      const a = el.points[0];
      const b = el.points[el.points.length - 1];
      const cx = (a.x + b.x) / 2;
      const cy = (a.y + b.y) / 2;
      ctx.beginPath();
      // X axis
      ctx.moveTo(Math.min(a.x, b.x), cy);
      ctx.lineTo(Math.max(a.x, b.x), cy);
      // Y axis
      ctx.moveTo(cx, Math.min(a.y, b.y));
      ctx.lineTo(cx, Math.max(a.y, b.y));
      ctx.stroke();
      // Tick marks
      const step = 24;
      for (let x = cx + step; x < Math.max(a.x, b.x) - 8; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, cy - 4);
        ctx.lineTo(x, cy + 4);
        ctx.stroke();
      }
      for (let x = cx - step; x > Math.min(a.x, b.x) + 8; x -= step) {
        ctx.beginPath();
        ctx.moveTo(x, cy - 4);
        ctx.lineTo(x, cy + 4);
        ctx.stroke();
      }
      for (let y = cy + step; y < Math.max(a.y, b.y) - 8; y += step) {
        ctx.beginPath();
        ctx.moveTo(cx - 4, y);
        ctx.lineTo(cx + 4, y);
        ctx.stroke();
      }
      for (let y = cy - step; y > Math.min(a.y, b.y) + 8; y -= step) {
        ctx.beginPath();
        ctx.moveTo(cx - 4, y);
        ctx.lineTo(cx + 4, y);
        ctx.stroke();
      }
    } else if (el.tool === 'text' && el.text) {
      const p = el.points[0];
      ctx.font = `600 ${el.fontSize ?? 22}px Vazirmatn, sans-serif`;
      ctx.textAlign = 'right';
      ctx.fillText(el.text, p.x, p.y);
    }

    ctx.restore();
  }, [activePage?.bg]);

  const redrawCanvas = useCallback(
    (previewPoints?: Point2D[]) => {
      const canvas = canvasRef.current;
      if (!canvas || !activePage) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

      // Background fill (transparent if screen share or slide active)
      if (!activeScreenStream && !activePage.slideUrl) {
        ctx.fillStyle = activePage.bg === 'light' ? '#F8F4EE' : '#18110E';
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

        const patternColor =
          activePage.bg === 'light' ? 'rgba(140, 90, 60, 0.14)' : 'rgba(212, 163, 115, 0.1)';
        ctx.strokeStyle = patternColor;
        ctx.fillStyle = patternColor;
        ctx.lineWidth = 1;

        if (activePage.bg === 'grid') {
          for (let x = 0; x <= CANVAS_W; x += 32) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, CANVAS_H);
            ctx.stroke();
          }
          for (let y = 0; y <= CANVAS_H; y += 32) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(CANVAS_W, y);
            ctx.stroke();
          }
        } else if (activePage.bg === 'lined') {
          for (let y = 36; y <= CANVAS_H; y += 36) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(CANVAS_W, y);
            ctx.stroke();
          }
        } else if (activePage.bg === 'dotted') {
          for (let x = 24; x < CANVAS_W; x += 28) {
            for (let y = 24; y < CANVAS_H; y += 28) {
              ctx.beginPath();
              ctx.arc(x, y, 1.3, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
      }

      // Draw committed elements
      for (const el of pageElements) {
        drawElement(ctx, el);
      }

      // Draw active live stroke preview
      if (previewPoints && previewPoints.length > 0 && tool !== 'laser' && tool !== 'eraser_obj') {
        drawElement(ctx, {
          id: 'preview',
          pageId: activePage.id,
          authorId: selfUserId,
          authorName: selfName,
          tool,
          color,
          width: tool === 'highlighter' ? strokeWidth * 4 : strokeWidth,
          opacity: tool === 'highlighter' ? 0.34 : 1,
          points: previewPoints,
          createdAt: 0,
        });
      }

      // Draw fading laser trail
      const now = Date.now();
      laserTrailRef.current = laserTrailRef.current.filter((p) => now - p.t < 750);
      if (laserTrailRef.current.length > 1) {
        for (let i = 1; i < laserTrailRef.current.length; i++) {
          const prev = laserTrailRef.current[i - 1];
          const curr = laserTrailRef.current[i];
          const alpha = Math.max(0, 1 - (now - curr.t) / 750);
          ctx.save();
          ctx.strokeStyle = `rgba(224, 159, 62, ${alpha})`;
          ctx.lineWidth = 4;
          ctx.lineCap = 'round';
          ctx.shadowColor = '#E09F3E';
          ctx.shadowBlur = 12;
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(curr.x, curr.y);
          ctx.stroke();
          ctx.restore();
        }
      }
    },
    [activePage, activeScreenStream, color, drawElement, pageElements, selfName, selfUserId, strokeWidth, tool]
  );

  useEffect(() => {
    redrawCanvas();
  }, [redrawCanvas]);

  const toCanvasPoint = (clientX: number, clientY: number): Point2D => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * CANVAS_W,
      y: ((clientY - rect.top) / rect.height) * CANVAS_H,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canDraw || !activePage) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = toCanvasPoint(e.clientX, e.clientY);

    if (tool === 'text') {
      setTextDraft({ x: pt.x, y: pt.y, value: '' });
      return;
    }

    if (tool === 'eraser_obj') {
      const hit = [...pageElements].reverse().find((el) => hitTestElement(el, pt));
      if (hit) {
        onRemoveElement(hit.id);
      }
      return;
    }

    if (tool === 'laser') {
      laserTrailRef.current.push({ x: pt.x, y: pt.y, t: Date.now() });
      onCursorMove(pt.x, pt.y, true, activePage.id);
      redrawCanvas();
      return;
    }

    drawingRef.current = { active: true, points: [pt] };
    redrawCanvas([pt]);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activePage) return;
    const pt = toCanvasPoint(e.clientX, e.clientY);

    // Emit cursor/laser throttled
    const now = Date.now();
    if (canDraw && now - lastCursorEmitRef.current > 45) {
      lastCursorEmitRef.current = now;
      onCursorMove(pt.x, pt.y, tool === 'laser' && e.buttons > 0, activePage.id);
    }

    if (tool === 'laser' && e.buttons > 0 && canDraw) {
      laserTrailRef.current.push({ x: pt.x, y: pt.y, t: now });
      redrawCanvas();
      return;
    }

    if (!drawingRef.current.active) return;

    if (tool === 'pen' || tool === 'highlighter' || tool === 'eraser_point') {
      drawingRef.current.points.push(pt);
    } else {
      drawingRef.current.points = [drawingRef.current.points[0], pt];
    }
    redrawCanvas(drawingRef.current.points);
  };

  const handlePointerUp = () => {
    if (!drawingRef.current.active || !activePage) return;
    const rawPts = drawingRef.current.points;
    drawingRef.current = { active: false, points: [] };

    const pts =
      tool === 'pen' || tool === 'highlighter' || tool === 'eraser_point'
        ? simplifyPoints(rawPts, 2.5)
        : rawPts;
    if (!pts.length) return;

    const newEl: WhiteboardElement = {
      id: `el-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      pageId: activePage.id,
      authorId: selfUserId,
      authorName: selfName,
      tool,
      color,
      width: tool === 'highlighter' ? strokeWidth * 4 : tool === 'eraser_point' ? strokeWidth * 5 : strokeWidth,
      opacity: tool === 'highlighter' ? 0.34 : 1,
      points: pts,
      createdAt: Date.now(),
    };
    setUndoStack((prev) => [...prev, newEl.id]);
    setRedoStack([]);
    onAddElement(newEl);
  };

  const commitText = () => {
    if (!textDraft || !activePage) return;
    const val = textDraft.value.trim();
    if (val) {
      const el: WhiteboardElement = {
        id: `el-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        pageId: activePage.id,
        authorId: selfUserId,
        authorName: selfName,
        tool: 'text',
        color,
        width: 2,
        opacity: 1,
        points: [{ x: textDraft.x, y: textDraft.y }],
        text: val,
        fontSize: Math.max(18, strokeWidth * 5 + 10),
        createdAt: Date.now(),
      };
      setUndoStack((prev) => [...prev, el.id]);
      setRedoStack([]);
      onAddElement(el);
    }
    setTextDraft(null);
  };

  const handleUndo = () => {
    const lastId = undoStack[undoStack.length - 1];
    if (!lastId) return;
    const found = pageElements.find((e) => e.id === lastId);
    setUndoStack((prev) => prev.slice(0, -1));
    if (found) {
      setRedoStack((prev) => [...prev, found]);
      onRemoveElement(lastId);
    }
  };

  const handleRedo = () => {
    const item = redoStack[redoStack.length - 1];
    if (!item) return;
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev, item.id]);
    onAddElement(item);
  };

  const handleExportPNG = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `b2connect-whiteboard-${activePage?.title || 'page'}.png`;
    a.click();
  };

  // Pinch-to-zoom on mobile touch
  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const d = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      if (pinchDistRef.current !== null) {
        const delta = (d - pinchDistRef.current) * 0.004;
        setZoom((z) => Math.max(0.6, Math.min(2.4, Number((z + delta).toFixed(2)))));
      }
      pinchDistRef.current = d;
    }
  };

  const handleTouchEnd = () => {
    pinchDistRef.current = null;
  };

  const toolButtons: Array<{ id: WhiteboardTool; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'pen', label: 'قلم روان', icon: PenTool },
    { id: 'highlighter', label: 'هایلایتر', icon: Highlighter },
    { id: 'line', label: 'خط راست', icon: Minus },
    { id: 'arrow', label: 'فلش', icon: ArrowUpRight },
    { id: 'rect', label: 'مستطیل', icon: Square },
    { id: 'circle', label: 'دایره', icon: Circle },
    { id: 'triangle', label: 'مثلث', icon: Triangle },
    { id: 'axis', label: 'محور مختصات', icon: Grid },
    { id: 'text', label: 'متن فارسی/انگلیسی', icon: Type },
    { id: 'laser', label: 'پوینتر لیزری', icon: Sparkles },
    { id: 'eraser_obj', label: 'پاک‌کن شیءمحور', icon: Eraser },
    { id: 'eraser_point', label: 'پاک‌کن نقطه‌ای', icon: RotateCcw },
  ];

  const activeRemoteCursors = Object.values(remoteCursors).filter(
    (c) => c.pageId === activePage?.id && Date.now() - c.updatedAt < 4000
  );

  return (
    <div className="flex h-full w-full flex-col bg-[#140E0B]">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-[#D4A373]/15 bg-[#1C1410]/90 px-2.5 py-1.5">
        {/* Drawing tools */}
        <div className="flex flex-wrap items-center gap-1">
          {toolButtons.map((tb) => {
            const Icon = tb.icon;
            const active = tool === tb.id;
            return (
              <button
                key={tb.id}
                type="button"
                disabled={!canDraw}
                onClick={() => setTool(tb.id)}
                title={tb.label}
                aria-label={tb.label}
                className={`rounded-md p-1.5 transition-colors ${
                  active
                    ? 'bg-[#D4A373] text-[#140E0B]'
                    : 'text-[#B8A69B] hover:bg-[#261B16] hover:text-[#F5EBE0]'
                } disabled:opacity-40`}
              >
                <Icon className="h-3.5 w-3.5" />
              </button>
            );
          })}

          <span className="mx-1 h-4 w-px bg-[#D4A373]/20" aria-hidden="true" />

          {/* Color palette */}
          <div className="flex items-center gap-1">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                disabled={!canDraw}
                aria-label={`رنگ ${c}`}
                onClick={() => setColor(c)}
                className={`h-4 w-4 rounded-full border transition-transform ${
                  color === c ? 'scale-115 border-white' : 'border-white/20'
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>

          <input
            type="range"
            min={1}
            max={12}
            value={strokeWidth}
            disabled={!canDraw}
            aria-label="ضخامت قلم"
            onChange={(e) => setStrokeWidth(Number(e.target.value))}
            className="mx-1 w-14 accent-[#D4A373]"
          />
        </div>

        {/* Actions: Undo/Redo, BG, Multi-user, Export */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={!canDraw || undoStack.length === 0}
            onClick={handleUndo}
            aria-label="بازگشت (Undo)"
            title="بازگشت (Undo)"
            className="rounded p-1.5 text-[#B8A69B] hover:bg-[#261B16] hover:text-[#F5EBE0] disabled:opacity-35"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={!canDraw || redoStack.length === 0}
            onClick={handleRedo}
            aria-label="انجام مجدد (Redo)"
            title="انجام مجدد (Redo)"
            className="rounded p-1.5 text-[#B8A69B] hover:bg-[#261B16] hover:text-[#F5EBE0] disabled:opacity-35"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>

          {canManage && activePage && (
            <>
              <select
                aria-label="پس‌زمینه تخته"
                value={activePage.bg}
                onChange={(e) => onChangeBg(activePage.id, e.target.value as WhiteboardBg)}
                className="rounded border border-[#D4A373]/20 bg-[#140E0B] px-1.5 py-1 text-[11px] text-[#F5EBE0] outline-none"
              >
                {Object.entries(BG_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => onToggleMultiUser(!whiteboard.multiUserEnabled)}
                aria-pressed={whiteboard.multiUserEnabled}
                title="تخته همکاری گروهی (قلم برای همه دانش‌آموزان)"
                className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] transition-colors ${
                  whiteboard.multiUserEnabled
                    ? 'bg-[#6B9080]/25 text-[#F5EBE0]'
                    : 'text-[#B8A69B] hover:bg-[#261B16]'
                }`}
              >
                <Users className="h-3.5 w-3.5 text-[#D4A373]" />
                <span className="hidden xl:inline">همکاری</span>
              </button>

              <button
                type="button"
                onClick={() => onClearPage(activePage.id)}
                aria-label="پاک کردن صفحه فعلی"
                title="پاک کردن صفحه فعلی"
                className="rounded p-1.5 text-[#B8A69B] hover:bg-[#B54848]/25 hover:text-[#F5EBE0]"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={handleExportPNG}
            aria-label="ذخیره تصویر تخته (PNG)"
            title="خروجی PNG از تخته"
            className="rounded p-1.5 text-[#B8A69B] hover:bg-[#261B16] hover:text-[#F5EBE0]"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Stage Area (Screen Share / PDF Slide + Annotation Vector Canvas) */}
      <div
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-auto bg-[#120C09] p-2"
      >
        <div
          className="relative aspect-video w-full max-w-full overflow-hidden rounded-lg border border-[#D4A373]/15 shadow-inner"
          style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
        >
          {/* Active Screen Share Layer */}
          {activeScreenStream && (
            <div className="absolute inset-0 z-0 bg-black">
              <video
                ref={screenVideoRef}
                autoPlay
                playsInline
                className="h-full w-full object-contain"
              />
              <div className="absolute top-2 right-2 flex items-center gap-1.5 rounded bg-[#140E0B]/85 px-2.5 py-1 text-[11px] text-[#D4A373]">
                <Monitor className="h-3.5 w-3.5" />
                <span>اشتراک صفحه توسط {screenSharerName || 'مدرس'} (حاشیه‌نویسی فعال)</span>
              </div>
            </div>
          )}

          {/* Active Slide / PDF Layer */}
          {!activeScreenStream && activePage?.slideUrl && (
            <div className="absolute inset-0 z-0 flex items-center justify-center bg-[#18110E]">
              {activePage.slideUrl.toLowerCase().endsWith('.pdf') ? (
                <iframe
                  src={activePage.slideUrl}
                  title={activePage.slideName || 'اسلاید PDF'}
                  className="h-full w-full border-0"
                />
              ) : (
                <img
                  src={activePage.slideUrl}
                  alt={activePage.slideName || 'اسلاید کلاس'}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-contain"
                />
              )}
              {canManage && (
                <button
                  type="button"
                  onClick={onClearSlide}
                  className="absolute top-2 left-2 z-30 rounded bg-[#140E0B]/85 px-2 py-1 text-[11px] text-[#F5EBE0] hover:bg-[#B54848]"
                >
                  بستن اسلاید
                </button>
              )}
            </div>
          )}

          {/* Vector Canvas */}
          <canvas
            ref={canvasRef}
            width={CANVAS_W}
            height={CANVAS_H}
            data-testid="whiteboard-canvas"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className={`relative z-10 h-full w-full touch-none ${
              canDraw ? 'cursor-crosshair' : 'cursor-default'
            }`}
          />

          {/* Multi-User Remote Cursors */}
          {activeRemoteCursors.map((cur) => (
            <div
              key={cur.userId}
              className="pointer-events-none absolute z-20 flex items-center gap-1 transition-transform duration-75"
              style={{
                left: `${(cur.x / CANVAS_W) * 100}%`,
                top: `${(cur.y / CANVAS_H) * 100}%`,
              }}
            >
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  cur.isLaser
                    ? 'bg-[#E09F3E] shadow-[0_0_12px_4px_#E09F3E]'
                    : 'bg-[#D4A373] border border-[#140E0B]'
                }`}
              />
              <span className="rounded bg-[#140E0B]/85 px-1.5 py-0.5 text-[10px] text-[#F5EBE0]">
                {cur.userName}
              </span>
            </div>
          ))}

          {/* Floating Text Input on Canvas */}
          {textDraft && (
            <div
              className="absolute z-30 flex items-center gap-1 rounded-lg border border-[#D4A373]/40 bg-[#1C1410] p-1 shadow-xl"
              style={{
                left: `${Math.min(70, (textDraft.x / CANVAS_W) * 100)}%`,
                top: `${Math.min(82, (textDraft.y / CANVAS_H) * 100)}%`,
              }}
            >
              <input
                type="text"
                autoFocus
                value={textDraft.value}
                onChange={(e) => setTextDraft({ ...textDraft, value: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitText();
                  if (e.key === 'Escape') setTextDraft(null);
                }}
                placeholder="متن روی تخته..."
                className="w-40 bg-transparent px-2 py-1 text-xs text-[#F5EBE0] outline-none"
              />
              <button
                type="button"
                onClick={commitText}
                className="rounded bg-[#D4A373] px-2 py-1 text-[11px] font-semibold text-[#140E0B]"
              >
                ثبت
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Footer: Multi-Page Switcher, Sync/Unsync Slides, Zoom */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#D4A373]/15 bg-[#1C1410]/90 px-3 py-1.5 text-[11px]">
        <div className="flex items-center gap-1 overflow-x-auto">
          <Layers className="h-3.5 w-3.5 shrink-0 text-[#D4A373]" />
          {whiteboard.pages.map((p) => {
            const active = p.id === activePage?.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  if (canManage && whiteboard.syncSlides) {
                    onSelectPage(p.id);
                  } else if (!whiteboard.syncSlides) {
                    setLocalPageId(p.id);
                  }
                }}
                className={`rounded px-2 py-0.5 transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#D4A373] font-semibold text-[#140E0B]'
                    : 'bg-[#261B16] text-[#B8A69B] hover:text-[#F5EBE0]'
                }`}
              >
                {p.title}
              </button>
            );
          })}
          {canManage && (
            <button
              type="button"
              onClick={onAddPage}
              aria-label="افزودن صفحه جدید تخته"
              className="flex items-center gap-0.5 rounded border border-dashed border-[#D4A373]/30 px-2 py-0.5 text-[#D4A373] hover:bg-[#261B16]"
            >
              <Plus className="h-3 w-3" />
              <span>صفحه جدید</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {canManage && (
            <button
              type="button"
              onClick={() => onToggleSyncSlides(!whiteboard.syncSlides)}
              className={`rounded px-2 py-0.5 transition-colors ${
                whiteboard.syncSlides
                  ? 'bg-[#6B9080]/20 text-[#F5EBE0]'
                  : 'bg-[#261B16] text-[#B8A69B]'
              }`}
              title="همگام‌سازی ورق زدن صفحات برای همه یا مرور آزاد توسط دانش‌آموز"
            >
              {whiteboard.syncSlides ? 'همگام‌سازی صفحه: روشن' : 'مرور آزاد دانش‌آموز'}
            </button>
          )}
          <div className="flex items-center gap-1 tabular-nums text-[#B8A69B]">
            <button
              type="button"
              aria-label="کوچک‌نمایی تخته"
              onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.15).toFixed(2))))}
              className="rounded p-1 hover:bg-[#261B16] hover:text-[#F5EBE0]"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span>{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              aria-label="بزرگ‌نمایی تخته"
              onClick={() => setZoom((z) => Math.min(2.4, Number((z + 0.15).toFixed(2))))}
              className="rounded p-1 hover:bg-[#261B16] hover:text-[#F5EBE0]"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
