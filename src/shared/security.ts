import type { RoomUser, UserRole } from './types';

export const MAX_WS_PAYLOAD_BYTES = 64 * 1024; // 64 KB
export const MAX_FILE_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_EXTENSIONS = new Set([
  '.pdf',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.zip',
  '.txt',
  '.md',
  '.csv',
  '.doc',
  '.docx',
  '.ppt',
  '.pptx',
  '.mp3',
  '.mp4',
  '.webm',
]);

const BLOCKED_EXTENSIONS = new Set([
  '.exe',
  '.bat',
  '.cmd',
  '.sh',
  '.html',
  '.htm',
  '.js',
  '.mjs',
  '.cjs',
  '.svg',
  '.php',
  '.jsp',
  '.dll',
  '.msi',
]);

const ALLOWED_MIME_PREFIXES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/zip',
  'application/x-zip-compressed',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.',
  'application/vnd.ms-powerpoint',
  'audio/mpeg',
  'audio/webm',
  'video/mp4',
  'video/webm',
];

/**
 * Strips raw HTML tags and control characters for zero-XSS safety across server & client.
 */
export function sanitizeText(input: unknown, maxLength = 1500): string {
  if (typeof input !== 'string') return '';
  const cleaned = input
    .replace(/\u0000/g, '')
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .trim();
  return cleaned.length > maxLength ? cleaned.slice(0, maxLength) : cleaned;
}

/**
 * Normalizes a room code into safe alphanumeric uppercase/lowercase slug.
 */
export function normalizeRoomId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '')
    .slice(0, 32);
}

/**
 * Validates that a URL strictly uses http: or https: and blocks javascript:, data:, vbscript:, etc.
 */
export function validateSafeHttpUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Validates uploaded filename, MIME type, and size against strict allow/deny lists.
 */
export function validateUploadedFile(
  fileName: string,
  mimeType: string,
  sizeBytes: number
): { ok: true; safeName: string; isSlideCapable: boolean } | { ok: false; reason: string } {
  if (!fileName || typeof fileName !== 'string') {
    return { ok: false, reason: 'نام فایل نامعتبر است.' };
  }
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0 || sizeBytes > MAX_FILE_UPLOAD_BYTES) {
    return { ok: false, reason: 'حجم فایل باید کمتر از ۵ مگابایت باشد.' };
  }
  const baseName = fileName.replace(/[/\\]/g, '').trim();
  const dotIdx = baseName.lastIndexOf('.');
  const ext = dotIdx >= 0 ? baseName.slice(dotIdx).toLowerCase() : '';

  if (!ext || BLOCKED_EXTENSIONS.has(ext) || !ALLOWED_EXTENSIONS.has(ext)) {
    return { ok: false, reason: `پسوند فایل (${ext || 'نامشخص'}) به دلایل امنیتی مجاز نیست.` };
  }

  const normalizedMime = (mimeType || '').toLowerCase().trim();
  if (
    normalizedMime.includes('svg') ||
    normalizedMime.includes('html') ||
    normalizedMime.includes('javascript')
  ) {
    return { ok: false, reason: 'نوع فایل انتخابی مجاز نیست.' };
  }

  const mimeValid =
    !normalizedMime ||
    normalizedMime === 'application/octet-stream' ||
    ALLOWED_MIME_PREFIXES.some((prefix) => normalizedMime.startsWith(prefix));

  if (!mimeValid) {
    return { ok: false, reason: 'نوع MIME فایل پشتیبانی نمی‌شود.' };
  }

  const safeName = sanitizeText(baseName, 120) || `file${ext}`;
  const isSlideCapable = ['.png', '.jpg', '.jpeg', '.webp', '.pdf'].includes(ext);
  return { ok: true, safeName, isSlideCapable };
}

export type PrivilegedAction =
  | 'layout:change'
  | 'layout:lock'
  | 'pod:update'
  | 'room:lock'
  | 'room:settings'
  | 'user:role'
  | 'user:permission'
  | 'user:kick'
  | 'user:ban'
  | 'user:mute_all'
  | 'user:points'
  | 'waiting:admit'
  | 'chat:delete'
  | 'chat:clear'
  | 'chat:pin'
  | 'chat:presenter'
  | 'qa:answer'
  | 'poll:manage'
  | 'whiteboard:draw'
  | 'whiteboard:manage'
  | 'notes:edit'
  | 'files:upload'
  | 'weblinks:manage'
  | 'timer:manage'
  | 'media:manage'
  | 'breakout:manage'
  | 'recording:manage'
  | 'bookmark:add'
  | 'code:edit';

/**
 * Server-side authoritative RBAC + granular permission check.
 */
export function canPerformAction(
  user: Pick<RoomUser, 'role' | 'permissions'>,
  action: PrivilegedAction,
  context?: { multiUserWhiteboard?: boolean; notesAllowAll?: boolean; codeAllowAll?: boolean }
): boolean {
  const role: UserRole = user.role;
  if (role === 'host') return true;

  switch (action) {
    case 'room:lock':
    case 'room:settings':
    case 'user:role':
    case 'user:permission':
    case 'user:kick':
    case 'user:ban':
    case 'user:mute_all':
    case 'waiting:admit':
    case 'breakout:manage':
    case 'recording:manage':
    case 'layout:lock':
      return false;

    case 'layout:change':
    case 'pod:update':
    case 'user:points':
    case 'chat:delete':
    case 'chat:clear':
    case 'chat:pin':
    case 'chat:presenter':
    case 'qa:answer':
    case 'poll:manage':
    case 'whiteboard:manage':
    case 'files:upload':
    case 'weblinks:manage':
    case 'timer:manage':
    case 'media:manage':
    case 'bookmark:add':
      return role === 'presenter';

    case 'whiteboard:draw':
      return role === 'presenter' || user.permissions.whiteboard || Boolean(context?.multiUserWhiteboard);

    case 'notes:edit':
      return role === 'presenter' || Boolean(context?.notesAllowAll);

    case 'code:edit':
      return role === 'presenter' || Boolean(context?.codeAllowAll);

    default:
      return false;
  }
}

/**
 * Sliding-window rate limiter for chat messages, whiteboard strokes, and brute-force attempts.
 */
export class SlidingWindowLimiter {
  private buckets = new Map<string, number[]>();

  check(key: string, maxRequests: number, windowMs: number, now = Date.now()): boolean {
    const timestamps = this.buckets.get(key) ?? [];
    const cutoff = now - windowMs;
    const recent = timestamps.filter((t) => t > cutoff);
    if (recent.length >= maxRequests) {
      this.buckets.set(key, recent);
      return false;
    }
    recent.push(now);
    this.buckets.set(key, recent);
    return true;
  }

  remainingWaitMs(key: string, maxRequests: number, windowMs: number, now = Date.now()): number {
    const timestamps = this.buckets.get(key) ?? [];
    const recent = timestamps.filter((t) => t > now - windowMs);
    if (recent.length < maxRequests) return 0;
    return Math.max(0, recent[0] + windowMs - now);
  }

  reset(key: string): void {
    this.buckets.delete(key);
  }
}

/**
 * Brute-force IP protection for room password verification (blocks for lockoutMs after maxFailures).
 */
export class BruteForceGuard {
  private failures = new Map<string, { count: number; lockedUntil: number }>();

  isBlocked(key: string, now = Date.now()): { blocked: boolean; retryAfterSec: number } {
    const entry = this.failures.get(key);
    if (!entry) return { blocked: false, retryAfterSec: 0 };
    if (entry.lockedUntil > now) {
      return { blocked: true, retryAfterSec: Math.ceil((entry.lockedUntil - now) / 1000) };
    }
    return { blocked: false, retryAfterSec: 0 };
  }

  recordFailure(key: string, maxFailures = 5, lockoutMs = 5 * 60 * 1000, now = Date.now()): boolean {
    const entry = this.failures.get(key) ?? { count: 0, lockedUntil: 0 };
    if (entry.lockedUntil <= now && entry.count >= maxFailures) {
      entry.count = 0;
    }
    entry.count += 1;
    if (entry.count >= maxFailures) {
      entry.lockedUntil = now + lockoutMs;
      this.failures.set(key, entry);
      return true;
    }
    this.failures.set(key, entry);
    return false;
  }

  recordSuccess(key: string): void {
    this.failures.delete(key);
  }
}
