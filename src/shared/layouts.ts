import type { LayoutPreset, PodGeometry, PodType } from './types';

export const POD_CATALOG: Record<PodType, { title: string; defaultW: number; defaultH: number }> = {
  whiteboard: { title: 'تخته سفید و اسلاید', defaultW: 68, defaultH: 72 },
  video: { title: 'وب‌کم و صدا', defaultW: 30, defaultH: 34 },
  chat: { title: 'گفتگو و پرسش‌وپاسخ', defaultW: 30, defaultH: 36 },
  attendees: { title: 'حاضران و دسترسی‌ها', defaultW: 30, defaultH: 28 },
  poll: { title: 'نظرسنجی و آزمونک', defaultW: 34, defaultH: 46 },
  notes: { title: 'یادداشت مشترک', defaultW: 32, defaultH: 38 },
  files: { title: 'فایل‌ها و جزوات', defaultW: 30, defaultH: 34 },
  weblinks: { title: 'لینک‌های درسی', defaultW: 28, defaultH: 30 },
  timer: { title: 'تایمر و کرنومتر', defaultW: 26, defaultH: 26 },
  codemath: { title: 'کد ادیتور و فرمول‌نویس', defaultW: 46, defaultH: 52 },
  media: { title: 'پخش مدیای همگام', defaultW: 42, defaultH: 46 },
  breakout: { title: 'اتاق‌های گروهی', defaultW: 38, defaultH: 50 },
};

function buildBasePods(
  overrides: Partial<Record<PodType, Partial<PodGeometry>>>
): Record<PodType, PodGeometry> {
  const result = {} as Record<PodType, PodGeometry>;
  const types = Object.keys(POD_CATALOG) as PodType[];
  types.forEach((id, idx) => {
    const meta = POD_CATALOG[id];
    const custom = overrides[id] ?? {};
    result[id] = {
      id,
      title: meta.title,
      visible: false,
      x: 10 + (idx % 3) * 14,
      y: 8 + (idx % 3) * 10,
      w: meta.defaultW,
      h: meta.defaultH,
      zIndex: idx + 1,
      ...custom,
    };
  });
  return result;
}

export function createDefaultLayouts(): LayoutPreset[] {
  return [
    {
      id: 'sharing',
      name: 'تدریس',
      pods: buildBasePods({
        whiteboard: { visible: true, x: 1, y: 1, w: 69, h: 98, zIndex: 2 },
        video: { visible: true, x: 71, y: 1, w: 28, h: 31, zIndex: 3 },
        attendees: { visible: true, x: 71, y: 33, w: 28, h: 28, zIndex: 4 },
        chat: { visible: true, x: 71, y: 62, w: 28, h: 37, zIndex: 5 },
      }),
    },
    {
      id: 'discussion',
      name: 'گفتگو',
      pods: buildBasePods({
        video: { visible: true, x: 1, y: 1, w: 66, h: 62, zIndex: 3 },
        notes: { visible: true, x: 1, y: 64, w: 66, h: 35, zIndex: 2 },
        attendees: { visible: true, x: 68, y: 1, w: 31, h: 42, zIndex: 4 },
        chat: { visible: true, x: 68, y: 44, w: 31, h: 55, zIndex: 5 },
      }),
    },
    {
      id: 'collaboration',
      name: 'همکاری',
      pods: buildBasePods({
        whiteboard: { visible: true, x: 1, y: 1, w: 52, h: 62, zIndex: 2 },
        codemath: { visible: true, x: 54, y: 1, w: 45, h: 62, zIndex: 3 },
        files: { visible: true, x: 1, y: 64, w: 28, h: 35, zIndex: 4 },
        notes: { visible: true, x: 30, y: 64, w: 34, h: 35, zIndex: 5 },
        chat: { visible: true, x: 65, y: 64, w: 34, h: 35, zIndex: 6 },
      }),
    },
    {
      id: 'quiz',
      name: 'آزمون',
      pods: buildBasePods({
        poll: { visible: true, x: 1, y: 1, w: 62, h: 66, zIndex: 3 },
        timer: { visible: true, x: 1, y: 68, w: 30, h: 31, zIndex: 4 },
        weblinks: { visible: true, x: 32, y: 68, w: 31, h: 31, zIndex: 2 },
        attendees: { visible: true, x: 64, y: 1, w: 35, h: 48, zIndex: 5 },
        chat: { visible: true, x: 64, y: 50, w: 35, h: 49, zIndex: 6 },
      }),
    },
  ];
}

/**
 * Snap percentage coordinate to clean grid step (default 1%).
 */
export function snapToGrid(value: number, step = 1): number {
  if (!Number.isFinite(value) || step <= 0) return 0;
  return Math.round(value / step) * step;
}

/**
 * Clamps pod geometry safely inside 0..100% workspace canvas with minimum legible bounds.
 */
export function clampPodGeometry(pod: PodGeometry, gridStep = 1): PodGeometry {
  const minW = 18;
  const minH = 18;
  const w = Math.min(100, Math.max(minW, snapToGrid(pod.w, gridStep)));
  const h = Math.min(100, Math.max(minH, snapToGrid(pod.h, gridStep)));
  const x = Math.min(100 - w, Math.max(0, snapToGrid(pod.x, gridStep)));
  const y = Math.min(100 - h, Math.max(0, snapToGrid(pod.y, gridStep)));
  return { ...pod, x, y, w, h };
}
