import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BruteForceGuard,
  SlidingWindowLimiter,
  canPerformAction,
  normalizeRoomId,
  sanitizeText,
  validateSafeHttpUrl,
  validateUploadedFile,
} from './security';
import { clampPodGeometry, createDefaultLayouts, snapToGrid } from './layouts';
import {
  computeSmoothSegments,
  formatLatexToUnicode,
  hitTestElement,
  simplifyPoints,
  tokenizeCodeLine,
} from './whiteboardMath';
import type { WhiteboardElement } from './types';

test('sanitizeText strips script tags and raw HTML', () => {
  assert.equal(sanitizeText('سلام <script>alert(1)</script> دنیا'), 'سلام  دنیا');
  assert.equal(sanitizeText('<img src=x onerror=alert(1)>متن امن'), 'متن امن');
  assert.equal(sanitizeText('  کلاس ریاضی  '), 'کلاس ریاضی');
});

test('validateSafeHttpUrl blocks javascript and data URIs while allowing http/https', () => {
  assert.equal(validateSafeHttpUrl('javascript:alert(1)'), null);
  assert.equal(validateSafeHttpUrl('data:text/html,<script>1</script>'), null);
  assert.equal(validateSafeHttpUrl('https://b2connect.ir/class?id=1'), 'https://b2connect.ir/class?id=1');
  assert.equal(validateSafeHttpUrl('http://example.com/notes.pdf'), 'http://example.com/notes.pdf');
});

test('validateUploadedFile blocks dangerous extensions and SVG while permitting PDF/PNG', () => {
  const blockedExe = validateUploadedFile('malware.exe', 'application/octet-stream', 1024);
  assert.equal(blockedExe.ok, false);

  const blockedSvg = validateUploadedFile('icon.svg', 'image/svg+xml', 1024);
  assert.equal(blockedSvg.ok, false);

  const blockedHtml = validateUploadedFile('page.html', 'text/html', 1024);
  assert.equal(blockedHtml.ok, false);

  const okPdf = validateUploadedFile('lesson-1.pdf', 'application/pdf', 200_000);
  assert.equal(okPdf.ok, true);
  if (okPdf.ok) {
    assert.equal(okPdf.isSlideCapable, true);
  }
});

test('canPerformAction enforces strict server-side RBAC and granular permissions', () => {
  const host = {
    role: 'host' as const,
    permissions: { mic: true, cam: true, whiteboard: true, screen: true, chat: true },
  };
  const presenter = {
    role: 'presenter' as const,
    permissions: { mic: true, cam: true, whiteboard: true, screen: true, chat: true },
  };
  const participant = {
    role: 'participant' as const,
    permissions: { mic: false, cam: false, whiteboard: false, screen: false, chat: true },
  };

  assert.equal(canPerformAction(host, 'user:ban'), true);
  assert.equal(canPerformAction(presenter, 'user:ban'), false);
  assert.equal(canPerformAction(presenter, 'poll:manage'), true);
  assert.equal(canPerformAction(participant, 'layout:change'), false);
  assert.equal(canPerformAction(participant, 'whiteboard:draw'), false);
  assert.equal(
    canPerformAction(participant, 'whiteboard:draw', { multiUserWhiteboard: true }),
    true
  );
  assert.equal(
    canPerformAction(
      { ...participant, permissions: { ...participant.permissions, whiteboard: true } },
      'whiteboard:draw'
    ),
    true
  );
});

test('SlidingWindowLimiter and BruteForceGuard enforce limits accurately', () => {
  const limiter = new SlidingWindowLimiter();
  assert.equal(limiter.check('u1', 2, 1000, 100), true);
  assert.equal(limiter.check('u1', 2, 1000, 200), true);
  assert.equal(limiter.check('u1', 2, 1000, 300), false);
  assert.equal(limiter.check('u1', 2, 1000, 1200), true);

  const guard = new BruteForceGuard();
  for (let i = 0; i < 4; i++) {
    assert.equal(guard.recordFailure('ip1', 5, 60_000, 1000 + i), false);
  }
  assert.equal(guard.recordFailure('ip1', 5, 60_000, 2000), true);
  assert.equal(guard.isBlocked('ip1', 3000).blocked, true);
  assert.equal(guard.isBlocked('ip1', 65_000).blocked, false);
});

test('layout presets, snapToGrid, and clampPodGeometry maintain valid bounds', () => {
  const presets = createDefaultLayouts();
  assert.equal(presets.length, 4);
  assert.equal(snapToGrid(12.6, 1), 13);
  const clamped = clampPodGeometry({
    id: 'chat',
    title: 'چت',
    visible: true,
    x: 95,
    y: -10,
    w: 30,
    h: 10,
    zIndex: 1,
  });
  assert.equal(clamped.x, 70);
  assert.equal(clamped.y, 0);
  assert.equal(clamped.h, 18);
  assert.equal(normalizeRoomId(' Class_101! '), 'class_101');
});

test('whiteboard math simplifies points, smooths Bezier curves, hit-tests, and formats LaTeX', () => {
  const simplified = simplifyPoints([
    { x: 0, y: 0 },
    { x: 0.5, y: 0.5 },
    { x: 10, y: 10 },
    { x: 20, y: 15 },
  ]);
  assert.equal(simplified.length, 3);

  const segs = computeSmoothSegments(simplified);
  assert.equal(segs.length, 2);

  const el: WhiteboardElement = {
    id: 'e1',
    pageId: 'p1',
    authorId: 'u1',
    authorName: 'مدرس',
    tool: 'line',
    color: '#D4A373',
    width: 3,
    opacity: 1,
    points: [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ],
    createdAt: Date.now(),
  };
  assert.equal(hitTestElement(el, { x: 50, y: 5 }), true);
  assert.equal(hitTestElement(el, { x: 50, y: 40 }), false);

  assert.equal(formatLatexToUnicode('\\frac{x^2 + 1}{\\pi}'), '(x² + 1) / (π)');
  const tokens = tokenizeCodeLine('const x = 42; // demo');
  assert.equal(tokens.some((t) => t.type === 'keyword' && t.text === 'const'), true);
  assert.equal(tokens.some((t) => t.type === 'comment'), true);
});
