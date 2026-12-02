import express from 'express';
import http from 'http';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import 'dotenv/config';

import type {
  AttendanceRecord,
  BreakoutRoom,
  ChatMessage,
  LayoutPreset,
  PodGeometry,
  PodType,
  PollItem,
  QAItem,
  RoomSnapshot,
  RoomUser,
  SharedFile,
  UserRole,
  UserStatus,
  WhiteboardElement,
  WhiteboardState,
} from './src/shared/types';
import {
  BruteForceGuard,
  MAX_FILE_UPLOAD_BYTES,
  MAX_WS_PAYLOAD_BYTES,
  SlidingWindowLimiter,
  canPerformAction,
  normalizeRoomId,
  sanitizeText,
  validateSafeHttpUrl,
  validateUploadedFile,
} from './src/shared/security';
import { clampPodGeometry, createDefaultLayouts } from './src/shared/layouts';

const PORT = 3000;
const DATA_DIR = path.resolve(process.cwd(), '.b2connect-data');
const STORE_FILE = path.join(DATA_DIR, 'store.json');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

// Server-side HMAC session secret (never exposed to client)
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

interface SessionPayload {
  userId: string;
  roomId: string;
  name: string;
  role: UserRole;
  exp: number;
}

function signToken(payload: SessionPayload): string {
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token: string): SessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const derived = crypto.scryptSync(password, salt, 32);
  const hashBuf = Buffer.from(hash, 'hex');
  if (derived.length !== hashBuf.length) return false;
  return crypto.timingSafeEqual(derived, hashBuf);
}

interface StoredRoom {
  snapshot: RoomSnapshot;
  hostPasswordHash: string | null;
  studentPasswordHash: string | null;
  bannedIps: string[];
  bannedFingerprints: string[];
}

interface ConnectedClient {
  ws: WebSocket;
  userId: string;
  roomId: string;
  ip: string;
  fingerprint: string;
  isWaiting: boolean;
  isAlive: boolean;
}

const rooms = new Map<string, StoredRoom>();
const clientsByRoom = new Map<string, Map<string, ConnectedClient>>();
const waitingClientsByRoom = new Map<string, Map<string, ConnectedClient>>();

const rateLimiter = new SlidingWindowLimiter();
const bruteForceGuard = new BruteForceGuard();

function createInitialWhiteboard(): WhiteboardState {
  const pageId = 'page-1';
  return {
    pages: [{ id: pageId, title: 'صفحه ۱', bg: 'dark' }],
    activePageId: pageId,
    elements: [],
    multiUserEnabled: false,
    syncSlides: true,
  };
}

function createRoomState(
  roomId: string,
  roomTitle: string,
  hostPassword?: string,
  studentPassword?: string,
  waitingRoomEnabled = false
): StoredRoom {
  const now = Date.now();
  const layouts = createDefaultLayouts();
  const snapshot: RoomSnapshot = {
    roomId,
    createdAt: now,
    settings: {
      roomTitle: sanitizeText(roomTitle, 80) || 'کلاس آنلاین b2کانکت',
      welcomeMessage:
        'به کلاس آنلاین b2کانکت خوش آمدید. لطفاً هنگام تدریس میکروفون خود را بسته نگه دارید و برای پرسش از دکمه دست بالا استفاده کنید.',
      waitingRoomEnabled,
      roomLocked: false,
      chatMuted: false,
      privateChatAllowed: true,
      slowModeSec: 0,
      layoutLocked: false,
      leaderboardVisible: true,
      isRecording: false,
      recordingStartedAt: null,
      sharedNotesAllowAll: false,
    },
    users: [],
    waitingUsers: [],
    attendance: [],
    activeLayoutId: layouts[0].id,
    layouts,
    whiteboard: createInitialWhiteboard(),
    publicChat: [
      {
        id: `sys-${now}`,
        senderId: 'system',
        senderName: 'b2کانکت',
        senderRole: 'host',
        text: 'اتاق کلاس با موفقیت راه‌اندازی شد. تمام ارتباطات تحت کنترل دسترسی سرور همگام‌سازی می‌شوند.',
        timestamp: now,
        channel: 'public',
      },
    ],
    pinnedMessageId: null,
    presenterChat: [],
    presenterNotes: 'نکات پشت‌صحنه مدرس: این بخش فقط برای میزبان و ارائه‌دهندگان قابل مشاهده است.',
    qaItems: [],
    polls: [],
    activePollId: null,
    sharedNotes: '# یادداشت‌های جلسه\n\n- سرفصل اول: مرور مباحث کلیدی\n- تمرین‌های جلسه بعد',
    files: [],
    webLinks: [
      {
        id: 'link-welcome',
        title: 'مستندات استاندارد WebRTC',
        url: 'https://webrtc.org/',
        addedBy: 'b2کانکت',
        addedAt: now,
      },
    ],
    timer: {
      mode: 'countdown',
      running: false,
      durationMs: 5 * 60 * 1000,
      remainingMs: 5 * 60 * 1000,
      elapsedMs: 0,
      updatedAt: now,
    },
    mediaPlayer: {
      url: '',
      title: 'پخش‌کننده همگام کلاس',
      isPlaying: false,
      currentTime: 0,
      updatedAt: now,
    },
    codePad: {
      language: 'javascript',
      code: '// کد ادیتور اشتراکی b2کانکت\nfunction calculateAverage(scores) {\n  const total = scores.reduce((a, b) => a + b, 0);\n  return scores.length ? total / scores.length : 0;\n}\n',
      allowAllEdit: false,
    },
    breakout: {
      active: false,
      rooms: [],
      closingEndsAt: null,
      lastBroadcast: null,
    },
    bookmarks: [],
    activeScreenSharerId: null,
  };

  return {
    snapshot,
    hostPasswordHash: hostPassword ? hashPassword(hostPassword) : null,
    studentPasswordHash: studentPassword ? hashPassword(studentPassword) : null,
    bannedIps: [],
    bannedFingerprints: [],
  };
}

// Persistence helpers (JSON store simulating Deno KV)
let saveTimer: NodeJS.Timeout | null = null;
function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      const serializable: Record<string, StoredRoom> = {};
      for (const [id, room] of rooms.entries()) {
        serializable[id] = {
          ...room,
          snapshot: {
            ...room.snapshot,
            // Mark users offline on disk snapshot so restarts stay clean
            users: room.snapshot.users.map((u) => ({ ...u, online: false })),
            waitingUsers: [],
          },
        };
      }
      const tmp = `${STORE_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(serializable, null, 2), 'utf8');
      fs.renameSync(tmp, STORE_FILE);
    } catch (err) {
      console.error('[Store] Failed to persist rooms:', err);
    }
  }, 600);
}

function loadStore() {
  try {
    if (fs.existsSync(STORE_FILE)) {
      const raw = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8')) as Record<string, StoredRoom>;
      for (const [id, room] of Object.entries(raw)) {
        room.snapshot.users = [];
        room.snapshot.waitingUsers = [];
        rooms.set(id, room);
      }
    }
  } catch (err) {
    console.error('[Store] Failed to load persisted store:', err);
  }
  // Ensure default demo room always exists
  if (!rooms.has('rainy-101')) {
    rooms.set('rainy-101', createRoomState('rainy-101', 'کلاس طراحی معماری و وب پیشرفته'));
  }
}

loadStore();

function getClientIp(req: http.IncomingMessage): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function broadcastToRoom(roomId: string, event: unknown, excludeUserId?: string) {
  const map = clientsByRoom.get(roomId);
  if (!map) return;
  const serialized = JSON.stringify(event);
  for (const [uid, client] of map.entries()) {
    if (excludeUserId && uid === excludeUserId) continue;
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(serialized);
    }
  }
}

function sendToUser(roomId: string, userId: string, event: unknown) {
  const client = clientsByRoom.get(roomId)?.get(userId);
  if (client && client.ws.readyState === WebSocket.OPEN) {
    client.ws.send(JSON.stringify(event));
  }
}

function broadcastToPresenters(roomId: string, room: StoredRoom, event: unknown) {
  const map = clientsByRoom.get(roomId);
  if (!map) return;
  const serialized = JSON.stringify(event);
  for (const [uid, client] of map.entries()) {
    const u = room.snapshot.users.find((x) => x.id === uid);
    if (u && (u.role === 'host' || u.role === 'presenter') && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(serialized);
    }
  }
}

function buildUserSnapshot(room: StoredRoom, user: RoomUser): RoomSnapshot {
  const isStaff = user.role === 'host' || user.role === 'presenter';
  return {
    ...room.snapshot,
    // Strip presenter-only data from regular participants server-side
    waitingUsers: user.role === 'host' ? room.snapshot.waitingUsers : [],
    presenterChat: isStaff ? room.snapshot.presenterChat : [],
    presenterNotes: isStaff ? room.snapshot.presenterNotes : '',
    qaItems: room.snapshot.qaItems.filter(
      (q) => !q.isPrivateAnswer || isStaff || q.authorId === user.id
    ),
    publicChat: room.snapshot.publicChat.filter(
      (m) =>
        m.channel === 'public' ||
        (m.channel === 'private' && (m.senderId === user.id || m.recipientId === user.id))
    ),
  };
}

function upsertAttendanceJoin(room: StoredRoom, user: RoomUser) {
  const existing = room.snapshot.attendance.find((a) => a.userId === user.id);
  if (existing) {
    existing.leftAt = null;
    existing.role = user.role;
  } else {
    room.snapshot.attendance.push({
      userId: user.id,
      name: user.name,
      role: user.role,
      joinedAt: Date.now(),
      leftAt: null,
      totalDurationMs: 0,
    });
  }
}

function markAttendanceLeave(room: StoredRoom, userId: string) {
  const rec = room.snapshot.attendance.find((a) => a.userId === userId);
  if (rec && rec.leftAt === null) {
    const now = Date.now();
    rec.leftAt = now;
    rec.totalDurationMs += Math.max(0, now - rec.joinedAt);
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '8mb' }));

  // Enterprise security HTTP headers (iframe-compatible for AI Studio preview)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader(
      'Permissions-Policy',
      'camera=(self), microphone=(self), display-capture=(self), fullscreen=(self)'
    );
    next();
  });

  // WebRTC ICE server config (STUN + optional server-side TURN env)
  app.get('/api/rtc-config', (_req, res) => {
    const iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }> = [
      {
        urls: [
          'stun:stun.l.google.com:19302',
          'stun:stun1.l.google.com:19302',
          'stun:stun.cloudflare.com:3478',
        ],
      },
    ];
    if (process.env.TURN_URL) {
      iceServers.push({
        urls: process.env.TURN_URL,
        username: process.env.TURN_USER || undefined,
        credential: process.env.TURN_PASS || undefined,
      });
    }
    res.json({ iceServers });
  });

  // Public room directory metadata (non-sensitive)
  app.get('/api/rooms/:roomId/info', (req, res) => {
    const roomId = normalizeRoomId(req.params.roomId);
    const room = rooms.get(roomId);
    if (!room) {
      res.status(404).json({ error: 'اتاقی با این کد یافت نشد.' });
      return;
    }
    res.json({
      roomId,
      roomTitle: room.snapshot.settings.roomTitle,
      hasStudentPassword: Boolean(room.studentPasswordHash),
      hasHostPassword: Boolean(room.hostPasswordHash),
      waitingRoomEnabled: room.snapshot.settings.waitingRoomEnabled,
      roomLocked: room.snapshot.settings.roomLocked,
      onlineCount: room.snapshot.users.filter((u) => u.online).length,
    });
  });

  // Create a new classroom
  app.post('/api/rooms', (req, res) => {
    const rawId = req.body?.roomId ? normalizeRoomId(req.body.roomId) : '';
    const roomId = rawId || `cls-${crypto.randomBytes(3).toString('hex')}`;
    const roomTitle = sanitizeText(req.body?.roomTitle, 80) || 'کلاس جدید b2کانکت';
    const hostName = sanitizeText(req.body?.displayName, 40) || 'مدرس کلاس';
    const hostPassword =
      typeof req.body?.hostPassword === 'string' && req.body.hostPassword.trim()
        ? req.body.hostPassword.trim()
        : undefined;
    const studentPassword =
      typeof req.body?.studentPassword === 'string' && req.body.studentPassword.trim()
        ? req.body.studentPassword.trim()
        : undefined;
    const waitingRoomEnabled = Boolean(req.body?.waitingRoomEnabled);

    if (rooms.has(roomId)) {
      res.status(409).json({ error: 'این کد اتاق قبلاً ثبت شده است. کد دیگری انتخاب کنید یا وارد آن شوید.' });
      return;
    }

    const room = createRoomState(roomId, roomTitle, hostPassword, studentPassword, waitingRoomEnabled);
    rooms.set(roomId, room);
    scheduleSave();

    const userId = `u-${crypto.randomUUID().slice(0, 8)}`;
    const token = signToken({
      userId,
      roomId,
      name: hostName,
      role: 'host',
      exp: Date.now() + 12 * 60 * 60 * 1000,
    });

    res.status(201).json({
      roomId,
      userId,
      role: 'host',
      token,
      roomTitle: room.snapshot.settings.roomTitle,
    });
  });

  // Join existing classroom with password check, brute-force guard, ban check, duplicate name guard
  app.post('/api/rooms/:roomId/join', (req, res) => {
    const ip = getClientIp(req);
    const brute = bruteForceGuard.isBlocked(ip);
    if (brute.blocked) {
      res.status(429).json({
        error: `تعداد تلاش ناموفق بیش از حد مجاز بود. لطفاً ${brute.retryAfterSec} ثانیه دیگر تلاش کنید.`,
      });
      return;
    }

    const roomId = normalizeRoomId(req.params.roomId);
    let room = rooms.get(roomId);
    if (!room) {
      // Allow instant joining of default demo room
      if (roomId === 'rainy-101') {
        room = createRoomState('rainy-101', 'کلاس طراحی معماری و وب پیشرفته');
        rooms.set('rainy-101', room);
      } else {
        res.status(404).json({ error: 'کلاس مورد نظر پیدا نشد.' });
        return;
      }
    }

    const displayName = sanitizeText(req.body?.displayName, 40);
    if (!displayName || displayName.length < 2) {
      res.status(400).json({ error: 'لطفاً نام معتبر (حداقل ۲ کاراکتر) وارد کنید.' });
      return;
    }

    const fingerprint = sanitizeText(req.body?.fingerprint || '', 64);
    if (
      room.bannedIps.includes(ip) ||
      (fingerprint && room.bannedFingerprints.includes(fingerprint))
    ) {
      res.status(403).json({ error: 'دسترسی شما به این کلاس مسدود شده است.' });
      return;
    }

    const requestedRole: UserRole = req.body?.asHost ? 'host' : 'participant';
    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';

    // Verify passwords
    if (requestedRole === 'host') {
      if (room.hostPasswordHash && !verifyPassword(password, room.hostPasswordHash)) {
        bruteForceGuard.recordFailure(ip);
        res.status(401).json({ error: 'رمز عبور میزبان اشتباه است.' });
        return;
      }
      // If room already has an online host and no host password was set, assign participant unless first user
      const hasOnlineHost = room.snapshot.users.some((u) => u.online && u.role === 'host');
      if (hasOnlineHost && !room.hostPasswordHash) {
        res.status(403).json({ error: 'میزبان فعلاً در کلاس حضور دارد. لطفاً به عنوان شرکت‌کننده وارد شوید.' });
        return;
      }
    } else {
      if (room.snapshot.settings.roomLocked) {
        res.status(423).json({ error: 'درب کلاس توسط مدرس قفل شده است.' });
        return;
      }
      if (room.studentPasswordHash && !verifyPassword(password, room.studentPasswordHash)) {
        bruteForceGuard.recordFailure(ip);
        res.status(401).json({ error: 'رمز عبور ورود به کلاس اشتباه است.' });
        return;
      }
    }

    // Prevent duplicate active display names
    const duplicate = room.snapshot.users.some(
      (u) => u.online && u.name.toLowerCase() === displayName.toLowerCase()
    );
    if (duplicate) {
      res.status(409).json({ error: 'کاربری با این نام هم‌اکنون در کلاس حضور دارد. نام دیگری انتخاب کنید.' });
      return;
    }

    bruteForceGuard.recordSuccess(ip);

    const userId = `u-${crypto.randomUUID().slice(0, 8)}`;
    // If joining an empty default room and requesting host, grant host
    const finalRole: UserRole = requestedRole;

    const token = signToken({
      userId,
      roomId,
      name: displayName,
      role: finalRole,
      exp: Date.now() + 12 * 60 * 60 * 1000,
    });

    res.json({
      roomId,
      userId,
      role: finalRole,
      token,
      roomTitle: room.snapshot.settings.roomTitle,
    });
  });

  // Authenticated file upload (base64 JSON) with MIME/extension/size validation & path confinement
  app.post('/api/rooms/:roomId/upload', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    const session = verifyToken(token);
    if (!session) {
      res.status(401).json({ error: 'احراز هویت نامعتبر است.' });
      return;
    }
    const roomId = normalizeRoomId(req.params.roomId);
    if (session.roomId !== roomId) {
      res.status(403).json({ error: 'عدم دسترسی به این اتاق.' });
      return;
    }
    const room = rooms.get(roomId);
    if (!room) {
      res.status(404).json({ error: 'اتاق یافت نشد.' });
      return;
    }
    const user = room.snapshot.users.find((u) => u.id === session.userId);
    const purpose = req.body?.purpose === 'chat_image' ? 'chat_image' : 'file_pod';
    if (purpose === 'file_pod' && (!user || !canPerformAction(user, 'files:upload'))) {
      res.status(403).json({ error: 'فقط میزبان یا ارائه‌دهنده می‌تواند فایل در پاد فایل‌ها بارگذاری کند.' });
      return;
    }

    const fileName = String(req.body?.fileName || '');
    const mimeType = String(req.body?.mimeType || '');
    const dataBase64 = String(req.body?.dataBase64 || '');
    const buffer = Buffer.from(dataBase64, 'base64');

    const check = validateUploadedFile(fileName, mimeType, buffer.length);
    if (!check.ok) {
      res.status(400).json({ error: check.reason });
      return;
    }
    if (buffer.length > MAX_FILE_UPLOAD_BYTES) {
      res.status(413).json({ error: 'حجم فایل بیشتر از ۵ مگابایت است.' });
      return;
    }

    const ext = path.extname(check.safeName).toLowerCase();
    const fileId = `${crypto.randomUUID()}${ext}`;
    const roomUploadDir = path.resolve(UPLOADS_DIR, roomId);
    if (!roomUploadDir.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'مسیر اتاق نامعتبر است.' });
      return;
    }
    fs.mkdirSync(roomUploadDir, { recursive: true });
    const targetPath = path.resolve(roomUploadDir, fileId);
    if (!targetPath.startsWith(roomUploadDir + path.sep)) {
      res.status(400).json({ error: 'نام فایل نامعتبر است.' });
      return;
    }

    fs.writeFileSync(targetPath, buffer);

    const fileRecord: SharedFile = {
      id: fileId,
      name: check.safeName,
      size: buffer.length,
      mimeType: mimeType || 'application/octet-stream',
      url: `/api/uploads/${roomId}/${fileId}`,
      uploadedBy: session.name,
      uploadedAt: Date.now(),
      isSlideCapable: check.isSlideCapable,
    };

    if (purpose === 'file_pod') {
      room.snapshot.files.unshift(fileRecord);
      broadcastToRoom(roomId, { type: 'files:added', file: fileRecord });
      scheduleSave();
    }

    res.status(201).json({ file: fileRecord });
  });

  // Safe file serving with strict path traversal check
  app.get('/api/uploads/:roomId/:fileId', (req, res) => {
    const roomId = normalizeRoomId(req.params.roomId);
    const fileId = path.basename(String(req.params.fileId || ''));
    const roomDir = path.resolve(UPLOADS_DIR, roomId);
    const fullPath = path.resolve(roomDir, fileId);
    if (!roomDir.startsWith(UPLOADS_DIR + path.sep) || !fullPath.startsWith(roomDir + path.sep)) {
      res.status(400).end();
      return;
    }
    if (!fs.existsSync(fullPath)) {
      res.status(404).end();
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.sendFile(fullPath);
  });

  // Attendance CSV Export (Host/Presenter only)
  app.get('/api/rooms/:roomId/attendance.csv', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    const session = verifyToken(token);
    const roomId = normalizeRoomId(req.params.roomId);
    if (!session || session.roomId !== roomId || (session.role !== 'host' && session.role !== 'presenter')) {
      res.status(403).json({ error: 'فقط مدرس به گزارش حضور و غیاب دسترسی دارد.' });
      return;
    }
    const room = rooms.get(roomId);
    if (!room) {
      res.status(404).end();
      return;
    }
    const header = 'Name,Role,JoinedAt,LeftAt,DurationMinutes\n';
    const now = Date.now();
    const rows = room.snapshot.attendance
      .map((a: AttendanceRecord) => {
        const durMs = a.leftAt ? a.totalDurationMs : a.totalDurationMs + Math.max(0, now - a.joinedAt);
        const mins = (durMs / 60000).toFixed(1);
        const safeName = `"${a.name.replace(/"/g, '""')}"`;
        return `${safeName},${a.role},${new Date(a.joinedAt).toISOString()},${a.leftAt ? new Date(a.leftAt).toISOString() : 'Online'},${mins}`;
      })
      .join('\n');

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="attendance-${roomId}.csv"`);
    res.send('\uFEFF' + header + rows);
  });

  const server = http.createServer(app);

  // Mount Vite middleware in dev (HMR disabled for reverse-proxy / AI Studio stability) or static dist in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    // Vite 8 still serves /@vite/client with a fallback WebSocket to port 24678
    // even when server.hmr & server.ws are false in middlewareMode. Serving a
    // clean HMR-disabled client shim keeps CSS injection and React Refresh working
    // while preventing "[vite] Error: WebSocket closed without opened." behind proxies.
    const NO_HMR_VITE_CLIENT = `
const sheetsMap = new Map();
let lastInsertedStyle;

export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement('afterend', style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}

export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}

export function createHotContext() {
  const noop = () => {};
  return {
    data: {},
    accept: noop,
    acceptExports: noop,
    dispose: noop,
    prune: noop,
    decline: noop,
    invalidate: noop,
    on: noop,
    off: noop,
    send: noop,
  };
}

export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}

export class ErrorOverlay extends HTMLElement {
  constructor(err) {
    super();
    this.textContent = err && err.message ? err.message : '';
  }
}
`.trim();

    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.send(NO_HMR_VITE_CLIENT);
    });

    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_WS_PAYLOAD_BYTES,
  });

  server.on('upgrade', (request, socket, head) => {
    try {
      const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
      if (reqUrl.pathname === '/ws') {
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit('connection', ws, request);
        });
      } else {
        socket.destroy();
      }
    } catch {
      socket.destroy();
    }
  });

  // 15-second heartbeat ping-pong to clear ghost users
  const heartbeatInterval = setInterval(() => {
    for (const [roomId, roomClients] of clientsByRoom.entries()) {
      for (const [uid, client] of roomClients.entries()) {
        if (!client.isAlive) {
          client.ws.terminate();
          roomClients.delete(uid);
          const room = rooms.get(roomId);
          if (room) {
            const u = room.snapshot.users.find((x) => x.id === uid);
            if (u) {
              u.online = false;
              markAttendanceLeave(room, uid);
              broadcastToRoom(roomId, { type: 'user:left', userId: uid });
            }
          }
          continue;
        }
        client.isAlive = false;
        client.ws.ping();
      }
    }
  }, 15_000);

  wss.on('close', () => clearInterval(heartbeatInterval));

  wss.on('connection', (ws, req) => {
    const ip = getClientIp(req);
    let clientMeta: ConnectedClient | null = null;

    ws.on('pong', () => {
      if (clientMeta) clientMeta.isAlive = true;
    });

    ws.on('message', (raw) => {
      if (Buffer.byteLength(raw as Buffer) > MAX_WS_PAYLOAD_BYTES) {
        ws.send(JSON.stringify({ type: 'error', message: 'حجم بسته بیش از حد مجاز است.' }));
        return;
      }

      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString('utf8')) as Record<string, unknown>;
      } catch {
        return;
      }

      const msgType = typeof msg.type === 'string' ? msg.type : '';

      // Ping/Pong latency measurement
      if (msgType === 'ping') {
        ws.send(JSON.stringify({ type: 'pong', ts: msg.ts }));
        return;
      }

      // First message MUST authenticate with HMAC token
      if (msgType === 'auth') {
        const token = typeof msg.token === 'string' ? msg.token : '';
        const fingerprint = sanitizeText(msg.fingerprint || '', 64);
        const session = verifyToken(token);
        if (!session) {
          ws.send(JSON.stringify({ type: 'auth:failed', message: 'توکن نشست نامعتبر یا منقضی است.' }));
          ws.close();
          return;
        }

        const room = rooms.get(session.roomId);
        if (!room) {
          ws.send(JSON.stringify({ type: 'auth:failed', message: 'کلاس پیدا نشد.' }));
          ws.close();
          return;
        }

        if (
          room.bannedIps.includes(ip) ||
          (fingerprint && room.bannedFingerprints.includes(fingerprint))
        ) {
          ws.send(JSON.stringify({ type: 'auth:failed', message: 'دسترسی شما به این کلاس مسدود است.' }));
          ws.close();
          return;
        }

        const existingUser = room.snapshot.users.find((u) => u.id === session.userId);
        const needsWaiting =
          room.snapshot.settings.waitingRoomEnabled &&
          session.role === 'participant' &&
          !existingUser;

        if (needsWaiting) {
          clientMeta = {
            ws,
            userId: session.userId,
            roomId: session.roomId,
            ip,
            fingerprint,
            isWaiting: true,
            isAlive: true,
          };
          if (!waitingClientsByRoom.has(session.roomId)) {
            waitingClientsByRoom.set(session.roomId, new Map());
          }
          waitingClientsByRoom.get(session.roomId)!.set(session.userId, clientMeta);

          if (!room.snapshot.waitingUsers.some((w) => w.id === session.userId)) {
            room.snapshot.waitingUsers.push({
              id: session.userId,
              name: session.name,
              requestedAt: Date.now(),
            });
          }

          ws.send(
            JSON.stringify({
              type: 'waiting:queued',
              roomTitle: room.snapshot.settings.roomTitle,
            })
          );
          // Notify hosts only
          broadcastToPresenters(session.roomId, room, {
            type: 'waiting:updated',
            waitingUsers: room.snapshot.waitingUsers,
          });
          return;
        }

        // Admit immediately
        admitClientToRoom(ws, session, ip, fingerprint, room);
        clientMeta = clientsByRoom.get(session.roomId)?.get(session.userId) ?? null;
        return;
      }

      if (!clientMeta || clientMeta.isWaiting) {
        ws.send(JSON.stringify({ type: 'error', message: 'دسترسی قبل از تایید ورود مجاز نیست.' }));
        return;
      }

      const room = rooms.get(clientMeta.roomId);
      if (!room) return;
      const user = room.snapshot.users.find((u) => u.id === clientMeta!.userId);
      if (!user) return;

      handleAuthenticatedMessage(room, user, clientMeta, msgType, msg);
    });

    ws.on('close', () => {
      if (!clientMeta) return;
      const { roomId, userId, isWaiting } = clientMeta;
      const room = rooms.get(roomId);
      if (isWaiting) {
        waitingClientsByRoom.get(roomId)?.delete(userId);
        if (room) {
          room.snapshot.waitingUsers = room.snapshot.waitingUsers.filter((w) => w.id !== userId);
          broadcastToPresenters(roomId, room, {
            type: 'waiting:updated',
            waitingUsers: room.snapshot.waitingUsers,
          });
        }
        return;
      }

      const roomClients = clientsByRoom.get(roomId);
      if (roomClients?.get(userId)?.ws === ws) {
        roomClients.delete(userId);
        if (room) {
          const u = room.snapshot.users.find((x) => x.id === userId);
          if (u) {
            u.online = false;
            u.isMicOn = false;
            u.isCamOn = false;
            u.isScreenSharing = false;
            if (room.snapshot.activeScreenSharerId === userId) {
              room.snapshot.activeScreenSharerId = null;
              broadcastToRoom(roomId, { type: 'rtc:screen_state', sharerId: null });
            }
            markAttendanceLeave(room, userId);
            broadcastToRoom(roomId, { type: 'user:left', userId });
            scheduleSave();
          }
        }
      }
    });
  });

  function admitClientToRoom(
    ws: WebSocket,
    session: SessionPayload,
    ip: string,
    fingerprint: string,
    room: StoredRoom
  ) {
    const client: ConnectedClient = {
      ws,
      userId: session.userId,
      roomId: session.roomId,
      ip,
      fingerprint,
      isWaiting: false,
      isAlive: true,
    };
    if (!clientsByRoom.has(session.roomId)) {
      clientsByRoom.set(session.roomId, new Map());
    }
    clientsByRoom.get(session.roomId)!.set(session.userId, client);

    let user = room.snapshot.users.find((u) => u.id === session.userId);
    if (!user) {
      const isStaff = session.role === 'host' || session.role === 'presenter';
      user = {
        id: session.userId,
        name: session.name,
        role: session.role,
        status: 'none',
        handRaisedAt: null,
        permissions: {
          mic: isStaff,
          cam: isStaff,
          whiteboard: isStaff,
          screen: isStaff,
          chat: true,
        },
        isMicOn: false,
        isCamOn: false,
        isScreenSharing: false,
        points: 0,
        understanding: 'none',
        joinedAt: Date.now(),
        breakoutRoomId: null,
        online: true,
      };
      room.snapshot.users.push(user);
    } else {
      user.online = true;
    }

    upsertAttendanceJoin(room, user);

    ws.send(
      JSON.stringify({
        type: 'ROOM_SNAPSHOT',
        selfUserId: user.id,
        snapshot: buildUserSnapshot(room, user),
      })
    );

    broadcastToRoom(session.roomId, { type: 'user:joined', user }, user.id);
    scheduleSave();
  }

  function rejectUnauthorized(client: ConnectedClient, action: string) {
    console.warn(`[RBAC] Unauthorized action "${action}" blocked for user ${client.userId} in ${client.roomId}`);
    client.ws.send(
      JSON.stringify({
        type: 'error',
        message: 'شما مجوز انجام این عملیات را ندارید.',
      })
    );
  }

  function handleAuthenticatedMessage(
    room: StoredRoom,
    user: RoomUser,
    client: ConnectedClient,
    type: string,
    msg: Record<string, unknown>
  ) {
    const roomId = room.snapshot.roomId;

    switch (type) {
      // --- WEBRTC SIGNALING ---
      case 'rtc:signal': {
        const targetId = typeof msg.targetId === 'string' ? msg.targetId : '';
        if (!targetId) return;
        sendToUser(roomId, targetId, {
          type: 'rtc:signal',
          fromId: user.id,
          signal: msg.signal,
        });
        return;
      }

      case 'rtc:media_state': {
        const wantsMic = Boolean(msg.isMicOn);
        const wantsCam = Boolean(msg.isCamOn);
        user.isMicOn = wantsMic && (user.role !== 'participant' || user.permissions.mic);
        user.isCamOn = wantsCam && (user.role !== 'participant' || user.permissions.cam);
        broadcastToRoom(roomId, {
          type: 'user:updated',
          user,
        });
        return;
      }

      case 'rtc:screen_state': {
        const sharing = Boolean(msg.isScreenSharing);
        if (sharing && user.role === 'participant' && !user.permissions.screen) {
          rejectUnauthorized(client, 'rtc:screen_state');
          return;
        }
        user.isScreenSharing = sharing;
        room.snapshot.activeScreenSharerId = sharing
          ? user.id
          : room.snapshot.activeScreenSharerId === user.id
            ? null
            : room.snapshot.activeScreenSharerId;
        broadcastToRoom(roomId, {
          type: 'rtc:screen_state',
          sharerId: room.snapshot.activeScreenSharerId,
          user,
        });
        return;
      }

      // --- PODS & LAYOUTS ---
      case 'layout:select': {
        if (!canPerformAction(user, 'layout:change')) {
          rejectUnauthorized(client, type);
          return;
        }
        const layoutId = String(msg.layoutId || '');
        if (!room.snapshot.layouts.some((l) => l.id === layoutId)) return;
        room.snapshot.activeLayoutId = layoutId;
        broadcastToRoom(roomId, { type: 'layout:selected', layoutId });
        scheduleSave();
        return;
      }

      case 'layout:create': {
        if (!canPerformAction(user, 'layout:change')) {
          rejectUnauthorized(client, type);
          return;
        }
        const name = sanitizeText(msg.name, 30);
        if (!name) return;
        const current = room.snapshot.layouts.find((l) => l.id === room.snapshot.activeLayoutId);
        if (!current) return;
        const cloned: LayoutPreset = {
          id: `custom-${crypto.randomUUID().slice(0, 6)}`,
          name,
          isCustom: true,
          pods: JSON.parse(JSON.stringify(current.pods)),
        };
        room.snapshot.layouts.push(cloned);
        room.snapshot.activeLayoutId = cloned.id;
        broadcastToRoom(roomId, {
          type: 'layouts:updated',
          layouts: room.snapshot.layouts,
          activeLayoutId: cloned.id,
        });
        scheduleSave();
        return;
      }

      case 'pod:update': {
        if (!canPerformAction(user, 'pod:update')) {
          rejectUnauthorized(client, type);
          return;
        }
        if (room.snapshot.settings.layoutLocked && msg.geometryOnly) {
          return;
        }
        const podId = msg.podId as PodType;
        const activeLayout = room.snapshot.layouts.find(
          (l) => l.id === room.snapshot.activeLayoutId
        );
        if (!activeLayout || !activeLayout.pods[podId]) return;
        const patch = (msg.patch || {}) as Partial<PodGeometry>;
        const merged: PodGeometry = clampPodGeometry({
          ...activeLayout.pods[podId],
          ...patch,
          id: podId,
        });
        activeLayout.pods[podId] = merged;
        broadcastToRoom(roomId, {
          type: 'pod:updated',
          layoutId: activeLayout.id,
          pod: merged,
        });
        scheduleSave();
        return;
      }

      // --- ROOM SETTINGS & MODERATION ---
      case 'room:settings': {
        if (!canPerformAction(user, 'room:settings')) {
          rejectUnauthorized(client, type);
          return;
        }
        const patch = (msg.patch || {}) as Record<string, unknown>;
        if (typeof patch.roomLocked === 'boolean') room.snapshot.settings.roomLocked = patch.roomLocked;
        if (typeof patch.waitingRoomEnabled === 'boolean')
          room.snapshot.settings.waitingRoomEnabled = patch.waitingRoomEnabled;
        if (typeof patch.chatMuted === 'boolean') room.snapshot.settings.chatMuted = patch.chatMuted;
        if (typeof patch.privateChatAllowed === 'boolean')
          room.snapshot.settings.privateChatAllowed = patch.privateChatAllowed;
        if (typeof patch.slowModeSec === 'number')
          room.snapshot.settings.slowModeSec = Math.max(0, Math.min(60, Math.floor(patch.slowModeSec)));
        if (typeof patch.layoutLocked === 'boolean')
          room.snapshot.settings.layoutLocked = patch.layoutLocked;
        if (typeof patch.leaderboardVisible === 'boolean')
          room.snapshot.settings.leaderboardVisible = patch.leaderboardVisible;
        if (typeof patch.sharedNotesAllowAll === 'boolean')
          room.snapshot.settings.sharedNotesAllowAll = patch.sharedNotesAllowAll;
        if (typeof patch.welcomeMessage === 'string')
          room.snapshot.settings.welcomeMessage = sanitizeText(patch.welcomeMessage, 400);

        broadcastToRoom(roomId, { type: 'room:settings_updated', settings: room.snapshot.settings });
        scheduleSave();
        return;
      }

      case 'recording:toggle': {
        if (!canPerformAction(user, 'recording:manage')) {
          rejectUnauthorized(client, type);
          return;
        }
        const active = Boolean(msg.isRecording);
        room.snapshot.settings.isRecording = active;
        room.snapshot.settings.recordingStartedAt = active ? Date.now() : null;
        broadcastToRoom(roomId, { type: 'room:settings_updated', settings: room.snapshot.settings });
        return;
      }

      case 'bookmark:add': {
        if (!canPerformAction(user, 'bookmark:add')) {
          rejectUnauthorized(client, type);
          return;
        }
        const label = sanitizeText(msg.label, 80) || 'نکته کلیدی';
        const offsetSec = Math.floor((Date.now() - room.snapshot.createdAt) / 1000);
        const bm = {
          id: `bm-${crypto.randomUUID().slice(0, 6)}`,
          label,
          offsetSec,
          createdAt: Date.now(),
        };
        room.snapshot.bookmarks.push(bm);
        broadcastToRoom(roomId, { type: 'bookmark:added', bookmark: bm });
        scheduleSave();
        return;
      }

      case 'waiting:decision': {
        if (!canPerformAction(user, 'waiting:admit')) {
          rejectUnauthorized(client, type);
          return;
        }
        const targetId = String(msg.targetId || '');
        const approve = Boolean(msg.approve);
        const waitingMap = waitingClientsByRoom.get(roomId);
        const waitingClient = waitingMap?.get(targetId);
        const waitingRecord = room.snapshot.waitingUsers.find((w) => w.id === targetId);
        room.snapshot.waitingUsers = room.snapshot.waitingUsers.filter((w) => w.id !== targetId);
        waitingMap?.delete(targetId);

        if (waitingClient && waitingRecord) {
          if (approve) {
            admitClientToRoom(
              waitingClient.ws,
              {
                userId: waitingRecord.id,
                roomId,
                name: waitingRecord.name,
                role: 'participant',
                exp: Date.now() + 12 * 60 * 60 * 1000,
              },
              waitingClient.ip,
              waitingClient.fingerprint,
              room
            );
          } else {
            waitingClient.ws.send(
              JSON.stringify({ type: 'waiting:rejected', message: 'درخواست ورود شما توسط میزبان تایید نشد.' })
            );
            waitingClient.ws.close();
          }
        }
        broadcastToPresenters(roomId, room, {
          type: 'waiting:updated',
          waitingUsers: room.snapshot.waitingUsers,
        });
        return;
      }

      case 'user:role': {
        if (!canPerformAction(user, 'user:role')) {
          rejectUnauthorized(client, type);
          return;
        }
        const target = room.snapshot.users.find((u) => u.id === msg.targetId);
        const newRole = msg.role as UserRole;
        if (!target || !['host', 'presenter', 'participant'].includes(newRole)) return;
        target.role = newRole;
        if (newRole === 'host' || newRole === 'presenter') {
          target.permissions = { mic: true, cam: true, whiteboard: true, screen: true, chat: true };
        }
        broadcastToRoom(roomId, { type: 'user:updated', user: target });
        // Send updated staff data if promoted
        sendToUser(roomId, target.id, {
          type: 'ROOM_SNAPSHOT',
          selfUserId: target.id,
          snapshot: buildUserSnapshot(room, target),
        });
        scheduleSave();
        return;
      }

      case 'user:permission': {
        if (!canPerformAction(user, 'user:permission')) {
          rejectUnauthorized(client, type);
          return;
        }
        const target = room.snapshot.users.find((u) => u.id === msg.targetId);
        const perm = String(msg.permission || '') as keyof RoomUser['permissions'];
        if (!target || !(perm in target.permissions)) return;
        target.permissions[perm] = Boolean(msg.value);
        if (perm === 'mic' && !target.permissions.mic) target.isMicOn = false;
        if (perm === 'cam' && !target.permissions.cam) target.isCamOn = false;
        broadcastToRoom(roomId, { type: 'user:updated', user: target });
        return;
      }

      case 'user:mute_all': {
        if (!canPerformAction(user, 'user:mute_all')) {
          rejectUnauthorized(client, type);
          return;
        }
        for (const u of room.snapshot.users) {
          if (u.role === 'participant') {
            u.isMicOn = false;
          }
        }
        broadcastToRoom(roomId, { type: 'users:muted_all' });
        broadcastToRoom(roomId, { type: 'users:sync', users: room.snapshot.users });
        return;
      }

      case 'user:kick':
      case 'user:ban': {
        if (!canPerformAction(user, type)) {
          rejectUnauthorized(client, type);
          return;
        }
        const targetId = String(msg.targetId || '');
        if (!targetId || targetId === user.id) return;
        const targetClient = clientsByRoom.get(roomId)?.get(targetId);
        if (type === 'user:ban' && targetClient) {
          if (targetClient.ip && !room.bannedIps.includes(targetClient.ip)) {
            room.bannedIps.push(targetClient.ip);
          }
          if (targetClient.fingerprint && !room.bannedFingerprints.includes(targetClient.fingerprint)) {
            room.bannedFingerprints.push(targetClient.fingerprint);
          }
        }
        if (targetClient) {
          targetClient.ws.send(
            JSON.stringify({
              type: 'user:kicked',
              banned: type === 'user:ban',
              message:
                type === 'user:ban'
                  ? 'شما توسط میزبان از کلاس مسدود شدید.'
                  : 'شما توسط میزبان از کلاس خارج شدید.',
            })
          );
          targetClient.ws.close();
        }
        room.snapshot.users = room.snapshot.users.filter((u) => u.id !== targetId);
        broadcastToRoom(roomId, { type: 'user:left', userId: targetId });
        scheduleSave();
        return;
      }

      case 'user:status': {
        const st = String(msg.status || 'none') as UserStatus;
        const valid: UserStatus[] = [
          'none',
          'raise_hand',
          'agree',
          'disagree',
          'speed_up',
          'slow_down',
          'applause',
          'step_away',
        ];
        if (!valid.includes(st)) return;
        user.status = st;
        user.handRaisedAt = st === 'raise_hand' ? Date.now() : null;
        broadcastToRoom(roomId, { type: 'user:updated', user });
        return;
      }

      case 'user:lower_all_hands': {
        if (!canPerformAction(user, 'user:points')) {
          rejectUnauthorized(client, type);
          return;
        }
        for (const u of room.snapshot.users) {
          if (u.status === 'raise_hand') {
            u.status = 'none';
            u.handRaisedAt = null;
          }
        }
        broadcastToRoom(roomId, { type: 'users:sync', users: room.snapshot.users });
        return;
      }

      case 'user:points': {
        if (!canPerformAction(user, 'user:points')) {
          rejectUnauthorized(client, type);
          return;
        }
        const target = room.snapshot.users.find((u) => u.id === msg.targetId);
        const delta = Number(msg.delta) || 1;
        if (!target) return;
        target.points = Math.max(0, target.points + Math.max(-10, Math.min(10, delta)));
        broadcastToRoom(roomId, { type: 'user:updated', user: target });
        scheduleSave();
        return;
      }

      case 'user:understanding': {
        const vote = msg.vote === 'understood' || msg.vote === 'need_more' ? msg.vote : 'none';
        user.understanding = vote;
        broadcastToRoom(roomId, { type: 'user:updated', user });
        return;
      }

      case 'reaction:send': {
        const allowed = ['applause', 'heart', 'spark', 'check', 'question', 'coffee'];
        const kind = typeof msg.kind === 'string' && allowed.includes(msg.kind) ? msg.kind : 'applause';
        if (!rateLimiter.check(`react:${user.id}`, 6, 5000)) return;
        broadcastToRoom(roomId, {
          type: 'reaction:received',
          reaction: {
            id: `rx-${crypto.randomUUID().slice(0, 6)}`,
            userId: user.id,
            userName: user.name,
            kind,
            createdAt: Date.now(),
          },
        });
        return;
      }

      // --- CHAT & Q&A ---
      case 'chat:send': {
        const channel = msg.channel === 'private' || msg.channel === 'presenter' || msg.channel === 'breakout'
          ? msg.channel
          : 'public';

        if (channel === 'presenter' && !canPerformAction(user, 'chat:presenter')) {
          rejectUnauthorized(client, type);
          return;
        }
        if (channel === 'public' && room.snapshot.settings.chatMuted && user.role === 'participant') {
          client.ws.send(JSON.stringify({ type: 'error', message: 'گفتگوی عمومی توسط مدرس قفل شده است.' }));
          return;
        }
        if (channel === 'private' && !room.snapshot.settings.privateChatAllowed && user.role === 'participant') {
          client.ws.send(JSON.stringify({ type: 'error', message: 'گفتگوی خصوصی غیرفعال است.' }));
          return;
        }

        // Rate limit & slow mode for participants
        if (user.role === 'participant') {
          if (!rateLimiter.check(`chat:${user.id}`, 5, 10_000)) {
            client.ws.send(JSON.stringify({ type: 'error', message: 'سرعت ارسال پیام بیش از حد مجاز است.' }));
            return;
          }
          if (room.snapshot.settings.slowModeSec > 0) {
            const windowMs = room.snapshot.settings.slowModeSec * 1000;
            if (!rateLimiter.check(`slow:${user.id}`, 1, windowMs)) {
              const waitSec = Math.ceil(rateLimiter.remainingWaitMs(`slow:${user.id}`, 1, windowMs) / 1000);
              client.ws.send(
                JSON.stringify({
                  type: 'error',
                  message: `حالت آهسته فعال است. لطفاً ${waitSec} ثانیه صبر کنید.`,
                })
              );
              return;
            }
          }
        }

        const text = sanitizeText(msg.text, 1000);
        const imageUrl =
          typeof msg.imageUrl === 'string' && msg.imageUrl.startsWith(`/api/uploads/${roomId}/`)
            ? msg.imageUrl
            : undefined;
        if (!text && !imageUrl) return;

        const chatMsg: ChatMessage = {
          id: `msg-${crypto.randomUUID().slice(0, 8)}`,
          senderId: user.id,
          senderName: user.name,
          senderRole: user.role,
          text,
          timestamp: Date.now(),
          channel,
          recipientId: typeof msg.recipientId === 'string' ? msg.recipientId : undefined,
          recipientName: sanitizeText(msg.recipientName, 40) || undefined,
          breakoutRoomId: typeof msg.breakoutRoomId === 'string' ? msg.breakoutRoomId : undefined,
          replyToId: typeof msg.replyToId === 'string' ? msg.replyToId : undefined,
          replyToPreview: sanitizeText(msg.replyToPreview, 90) || undefined,
          imageUrl,
        };

        if (channel === 'presenter') {
          room.snapshot.presenterChat.push(chatMsg);
          broadcastToPresenters(roomId, room, { type: 'chat:message', message: chatMsg });
        } else if (channel === 'breakout' && chatMsg.breakoutRoomId) {
          const br = room.snapshot.breakout.rooms.find((r) => r.id === chatMsg.breakoutRoomId);
          if (br) {
            br.chat.push(chatMsg);
            broadcastToRoom(roomId, { type: 'chat:message', message: chatMsg });
          }
        } else if (channel === 'private' && chatMsg.recipientId) {
          room.snapshot.publicChat.push(chatMsg);
          sendToUser(roomId, user.id, { type: 'chat:message', message: chatMsg });
          if (chatMsg.recipientId !== user.id) {
            sendToUser(roomId, chatMsg.recipientId, { type: 'chat:message', message: chatMsg });
          }
        } else {
          room.snapshot.publicChat.push(chatMsg);
          if (room.snapshot.publicChat.length > 300) {
            room.snapshot.publicChat = room.snapshot.publicChat.slice(-300);
          }
          broadcastToRoom(roomId, { type: 'chat:message', message: chatMsg });
        }
        scheduleSave();
        return;
      }

      case 'chat:pin': {
        if (!canPerformAction(user, 'chat:pin')) {
          rejectUnauthorized(client, type);
          return;
        }
        room.snapshot.pinnedMessageId = typeof msg.messageId === 'string' ? msg.messageId : null;
        broadcastToRoom(roomId, { type: 'chat:pinned', messageId: room.snapshot.pinnedMessageId });
        scheduleSave();
        return;
      }

      case 'chat:delete': {
        if (!canPerformAction(user, 'chat:delete')) {
          rejectUnauthorized(client, type);
          return;
        }
        const targetId = String(msg.messageId || '');
        const found = room.snapshot.publicChat.find((m) => m.id === targetId);
        if (found) {
          found.deleted = true;
          found.text = 'این پیام توسط مدرس حذف شد.';
          found.imageUrl = undefined;
          broadcastToRoom(roomId, { type: 'chat:deleted', messageId: targetId });
          scheduleSave();
        }
        return;
      }

      case 'chat:clear': {
        if (!canPerformAction(user, 'chat:clear')) {
          rejectUnauthorized(client, type);
          return;
        }
        room.snapshot.publicChat = [];
        room.snapshot.pinnedMessageId = null;
        broadcastToRoom(roomId, { type: 'chat:cleared' });
        scheduleSave();
        return;
      }

      case 'qa:ask': {
        const question = sanitizeText(msg.question, 400);
        if (!question) return;
        const item: QAItem = {
          id: `qa-${crypto.randomUUID().slice(0, 8)}`,
          authorId: user.id,
          authorName: user.name,
          question,
          resolved: false,
          timestamp: Date.now(),
        };
        room.snapshot.qaItems.push(item);
        broadcastToRoom(roomId, { type: 'qa:added', item });
        scheduleSave();
        return;
      }

      case 'qa:answer': {
        if (!canPerformAction(user, 'qa:answer')) {
          rejectUnauthorized(client, type);
          return;
        }
        const qa = room.snapshot.qaItems.find((q) => q.id === msg.qaId);
        if (!qa) return;
        qa.answer = sanitizeText(msg.answer, 600);
        qa.answeredBy = user.name;
        qa.isPrivateAnswer = Boolean(msg.isPrivate);
        qa.resolved = true;
        if (qa.isPrivateAnswer) {
          broadcastToPresenters(roomId, room, { type: 'qa:updated', item: qa });
          sendToUser(roomId, qa.authorId, { type: 'qa:updated', item: qa });
        } else {
          broadcastToRoom(roomId, { type: 'qa:updated', item: qa });
        }
        scheduleSave();
        return;
      }

      // --- WHITEBOARD ---
      case 'wb:add_element': {
        const breakoutRoomId = typeof msg.breakoutRoomId === 'string' ? msg.breakoutRoomId : null;
        const targetWb = breakoutRoomId
          ? room.snapshot.breakout.rooms.find((r) => r.id === breakoutRoomId)?.whiteboard
          : room.snapshot.whiteboard;
        if (!targetWb) return;

        if (
          !breakoutRoomId &&
          !canPerformAction(user, 'whiteboard:draw', {
            multiUserWhiteboard: targetWb.multiUserEnabled,
          })
        ) {
          rejectUnauthorized(client, type);
          return;
        }
        if (!rateLimiter.check(`wb:${user.id}`, 40, 2000)) return;

        const el = msg.element as WhiteboardElement;
        if (!el || !el.id || !el.pageId || !Array.isArray(el.points)) return;
        const cleanEl: WhiteboardElement = {
          ...el,
          authorId: user.id,
          authorName: user.name,
          text: el.text ? sanitizeText(el.text, 240) : undefined,
          points: el.points.slice(0, 600),
        };

        if (!targetWb.elements.some((e) => e.id === cleanEl.id)) {
          targetWb.elements.push(cleanEl);
          if (targetWb.elements.length > 1500) {
            targetWb.elements = targetWb.elements.slice(-1500);
          }
          broadcastToRoom(roomId, {
            type: 'wb:element_added',
            breakoutRoomId,
            element: cleanEl,
          });
          scheduleSave();
        }
        return;
      }

      case 'wb:remove_element': {
        const breakoutRoomId = typeof msg.breakoutRoomId === 'string' ? msg.breakoutRoomId : null;
        const targetWb = breakoutRoomId
          ? room.snapshot.breakout.rooms.find((r) => r.id === breakoutRoomId)?.whiteboard
          : room.snapshot.whiteboard;
        if (!targetWb) return;

        if (
          !breakoutRoomId &&
          !canPerformAction(user, 'whiteboard:draw', {
            multiUserWhiteboard: targetWb.multiUserEnabled,
          })
        ) {
          rejectUnauthorized(client, type);
          return;
        }
        const elementId = String(msg.elementId || '');
        targetWb.elements = targetWb.elements.filter((e) => e.id !== elementId);
        broadcastToRoom(roomId, { type: 'wb:element_removed', breakoutRoomId, elementId });
        scheduleSave();
        return;
      }

      case 'wb:clear_page': {
        const breakoutRoomId = typeof msg.breakoutRoomId === 'string' ? msg.breakoutRoomId : null;
        const targetWb = breakoutRoomId
          ? room.snapshot.breakout.rooms.find((r) => r.id === breakoutRoomId)?.whiteboard
          : room.snapshot.whiteboard;
        if (!targetWb) return;
        if (!breakoutRoomId && !canPerformAction(user, 'whiteboard:manage')) {
          rejectUnauthorized(client, type);
          return;
        }
        const pageId = String(msg.pageId || targetWb.activePageId);
        targetWb.elements = targetWb.elements.filter((e) => e.pageId !== pageId);
        broadcastToRoom(roomId, { type: 'wb:page_cleared', breakoutRoomId, pageId });
        scheduleSave();
        return;
      }

      case 'wb:page_add':
      case 'wb:page_select':
      case 'wb:page_bg':
      case 'wb:set_slide':
      case 'wb:settings': {
        const breakoutRoomId = typeof msg.breakoutRoomId === 'string' ? msg.breakoutRoomId : null;
        const targetWb = breakoutRoomId
          ? room.snapshot.breakout.rooms.find((r) => r.id === breakoutRoomId)?.whiteboard
          : room.snapshot.whiteboard;
        if (!targetWb) return;
        if (!breakoutRoomId && !canPerformAction(user, 'whiteboard:manage')) {
          rejectUnauthorized(client, type);
          return;
        }

        if (type === 'wb:page_add') {
          const newId = `page-${crypto.randomUUID().slice(0, 6)}`;
          targetWb.pages.push({
            id: newId,
            title: sanitizeText(msg.title, 30) || `صفحه ${targetWb.pages.length + 1}`,
            bg: 'dark',
          });
          targetWb.activePageId = newId;
        } else if (type === 'wb:page_select') {
          const pid = String(msg.pageId || '');
          if (targetWb.pages.some((p) => p.id === pid)) targetWb.activePageId = pid;
        } else if (type === 'wb:page_bg') {
          const pg = targetWb.pages.find((p) => p.id === (msg.pageId || targetWb.activePageId));
          if (pg && ['dark', 'light', 'grid', 'lined', 'dotted'].includes(String(msg.bg))) {
            pg.bg = msg.bg as WhiteboardState['pages'][number]['bg'];
          }
        } else if (type === 'wb:set_slide') {
          const slideUrl = String(msg.slideUrl || '');
          const slideName = sanitizeText(msg.slideName, 80) || 'اسلاید';
          if (slideUrl.startsWith(`/api/uploads/${roomId}/`) || slideUrl === '') {
            const pg = targetWb.pages.find((p) => p.id === targetWb.activePageId);
            if (pg) {
              pg.slideUrl = slideUrl || undefined;
              pg.slideName = slideUrl ? slideName : undefined;
            }
          }
        } else if (type === 'wb:settings') {
          if (typeof msg.multiUserEnabled === 'boolean')
            targetWb.multiUserEnabled = msg.multiUserEnabled;
          if (typeof msg.syncSlides === 'boolean') targetWb.syncSlides = msg.syncSlides;
        }

        broadcastToRoom(roomId, {
          type: 'wb:state_sync',
          breakoutRoomId,
          whiteboard: targetWb,
        });
        scheduleSave();
        return;
      }

      case 'wb:cursor': {
        broadcastToRoom(
          roomId,
          {
            type: 'wb:cursor',
            userId: user.id,
            userName: user.name,
            x: Number(msg.x) || 0,
            y: Number(msg.y) || 0,
            isLaser: Boolean(msg.isLaser),
            pageId: String(msg.pageId || ''),
          },
          user.id
        );
        return;
      }

      // --- POLLS & QUIZZES ---
      case 'poll:create': {
        if (!canPerformAction(user, 'poll:manage')) {
          rejectUnauthorized(client, type);
          return;
        }
        const question = sanitizeText(msg.question, 220);
        if (!question) return;
        const pollType =
          msg.pollType === 'multiple' || msg.pollType === 'short' ? msg.pollType : 'single';
        const rawOptions = Array.isArray(msg.options) ? msg.options : [];
        const options = rawOptions
          .map((o: unknown, idx: number) => {
            const obj = o as { text?: string; isCorrect?: boolean };
            return {
              id: `opt-${idx + 1}`,
              text: sanitizeText(obj?.text, 120),
              isCorrect: Boolean(obj?.isCorrect),
            };
          })
          .filter((o) => o.text.length > 0);

        if (pollType !== 'short' && options.length < 2) return;

        const durationSec =
          typeof msg.durationSec === 'number' && msg.durationSec > 0
            ? Math.min(3600, Math.floor(msg.durationSec))
            : null;
        const now = Date.now();
        const poll: PollItem = {
          id: `poll-${crypto.randomUUID().slice(0, 8)}`,
          question,
          type: pollType,
          isQuiz: Boolean(msg.isQuiz),
          options,
          votes: {},
          broadcastResults: Boolean(msg.broadcastResults),
          isOpen: true,
          durationSec,
          endsAt: durationSec ? now + durationSec * 1000 : null,
          createdAt: now,
        };
        room.snapshot.polls.unshift(poll);
        room.snapshot.activePollId = poll.id;
        broadcastToRoom(roomId, {
          type: 'polls:sync',
          polls: room.snapshot.polls,
          activePollId: room.snapshot.activePollId,
        });
        scheduleSave();
        return;
      }

      case 'poll:vote': {
        const poll = room.snapshot.polls.find((p) => p.id === msg.pollId);
        if (!poll || !poll.isOpen) return;
        if (poll.endsAt && Date.now() > poll.endsAt) {
          poll.isOpen = false;
          broadcastToRoom(roomId, {
            type: 'polls:sync',
            polls: room.snapshot.polls,
            activePollId: room.snapshot.activePollId,
          });
          return;
        }
        const rawAnswers = Array.isArray(msg.answers) ? msg.answers : [];
        const cleanAnswers = rawAnswers
          .map((a) => sanitizeText(a, 160))
          .filter((a) => a.length > 0)
          .slice(0, poll.type === 'multiple' ? 10 : 1);
        if (!cleanAnswers.length) return;
        poll.votes[user.id] = cleanAnswers;
        broadcastToRoom(roomId, {
          type: 'polls:sync',
          polls: room.snapshot.polls,
          activePollId: room.snapshot.activePollId,
        });
        scheduleSave();
        return;
      }

      case 'poll:update': {
        if (!canPerformAction(user, 'poll:manage')) {
          rejectUnauthorized(client, type);
          return;
        }
        const poll = room.snapshot.polls.find((p) => p.id === msg.pollId);
        if (!poll) return;
        if (typeof msg.broadcastResults === 'boolean') poll.broadcastResults = msg.broadcastResults;
        if (typeof msg.isOpen === 'boolean') poll.isOpen = msg.isOpen;
        if (typeof msg.select === 'boolean' && msg.select) room.snapshot.activePollId = poll.id;
        broadcastToRoom(roomId, {
          type: 'polls:sync',
          polls: room.snapshot.polls,
          activePollId: room.snapshot.activePollId,
        });
        scheduleSave();
        return;
      }

      // --- NOTES, LINKS, TIMER, MEDIA, CODE ---
      case 'notes:update': {
        const isPresenterNotes = Boolean(msg.isPresenterOnly);
        if (isPresenterNotes) {
          if (!canPerformAction(user, 'chat:presenter')) {
            rejectUnauthorized(client, type);
            return;
          }
          room.snapshot.presenterNotes = sanitizeText(msg.content, 8000);
          broadcastToPresenters(roomId, room, {
            type: 'notes:presenter_updated',
            content: room.snapshot.presenterNotes,
          });
        } else {
          if (
            !canPerformAction(user, 'notes:edit', {
              notesAllowAll: room.snapshot.settings.sharedNotesAllowAll,
            })
          ) {
            rejectUnauthorized(client, type);
            return;
          }
          room.snapshot.sharedNotes = sanitizeText(msg.content, 12000);
          broadcastToRoom(
            roomId,
            { type: 'notes:updated', content: room.snapshot.sharedNotes },
            user.id
          );
        }
        scheduleSave();
        return;
      }

      case 'weblinks:add': {
        if (!canPerformAction(user, 'weblinks:manage')) {
          rejectUnauthorized(client, type);
          return;
        }
        const safeUrl = validateSafeHttpUrl(msg.url);
        if (!safeUrl) {
          client.ws.send(
            JSON.stringify({ type: 'error', message: 'فقط لینک‌های معتبر http و https مجاز هستند.' })
          );
          return;
        }
        const title = sanitizeText(msg.title, 80) || safeUrl;
        const item = {
          id: `lnk-${crypto.randomUUID().slice(0, 6)}`,
          title,
          url: safeUrl,
          addedBy: user.name,
          addedAt: Date.now(),
        };
        room.snapshot.webLinks.unshift(item);
        broadcastToRoom(roomId, { type: 'weblinks:sync', webLinks: room.snapshot.webLinks });
        scheduleSave();
        return;
      }

      case 'weblinks:remove': {
        if (!canPerformAction(user, 'weblinks:manage')) {
          rejectUnauthorized(client, type);
          return;
        }
        room.snapshot.webLinks = room.snapshot.webLinks.filter((l) => l.id !== msg.linkId);
        broadcastToRoom(roomId, { type: 'weblinks:sync', webLinks: room.snapshot.webLinks });
        scheduleSave();
        return;
      }

      case 'weblinks:browse_all': {
        if (!canPerformAction(user, 'weblinks:manage')) {
          rejectUnauthorized(client, type);
          return;
        }
        const safeUrl = validateSafeHttpUrl(msg.url);
        if (!safeUrl) return;
        broadcastToRoom(roomId, {
          type: 'weblinks:browse_prompt',
          url: safeUrl,
          title: sanitizeText(msg.title, 80) || safeUrl,
          by: user.name,
        });
        return;
      }

      case 'timer:update': {
        if (!canPerformAction(user, 'timer:manage')) {
          rejectUnauthorized(client, type);
          return;
        }
        const patch = (msg.timer || {}) as Partial<RoomSnapshot['timer']>;
        room.snapshot.timer = {
          ...room.snapshot.timer,
          ...patch,
          updatedAt: Date.now(),
        };
        broadcastToRoom(roomId, { type: 'timer:sync', timer: room.snapshot.timer });
        return;
      }

      case 'media:update': {
        if (!canPerformAction(user, 'media:manage')) {
          rejectUnauthorized(client, type);
          return;
        }
        const rawUrl = typeof msg.url === 'string' ? msg.url.trim() : room.snapshot.mediaPlayer.url;
        let finalUrl = room.snapshot.mediaPlayer.url;
        if (rawUrl === '' || rawUrl.startsWith(`/api/uploads/${roomId}/`)) {
          finalUrl = rawUrl;
        } else {
          const valid = validateSafeHttpUrl(rawUrl);
          if (valid) finalUrl = valid;
        }
        room.snapshot.mediaPlayer = {
          url: finalUrl,
          title: sanitizeText(msg.title, 80) || room.snapshot.mediaPlayer.title,
          isPlaying: typeof msg.isPlaying === 'boolean' ? msg.isPlaying : room.snapshot.mediaPlayer.isPlaying,
          currentTime:
            typeof msg.currentTime === 'number' && Number.isFinite(msg.currentTime)
              ? Math.max(0, msg.currentTime)
              : room.snapshot.mediaPlayer.currentTime,
          updatedAt: Date.now(),
        };
        broadcastToRoom(roomId, { type: 'media:sync', mediaPlayer: room.snapshot.mediaPlayer });
        return;
      }

      case 'code:update': {
        if (
          !canPerformAction(user, 'code:edit', {
            codeAllowAll: room.snapshot.codePad.allowAllEdit,
          })
        ) {
          rejectUnauthorized(client, type);
          return;
        }
        if (typeof msg.code === 'string') {
          room.snapshot.codePad.code = msg.code.slice(0, 15000);
        }
        if (
          typeof msg.language === 'string' &&
          ['javascript', 'python', 'cpp', 'html', 'css'].includes(msg.language)
        ) {
          room.snapshot.codePad.language = msg.language as RoomSnapshot['codePad']['language'];
        }
        if (typeof msg.allowAllEdit === 'boolean' && (user.role === 'host' || user.role === 'presenter')) {
          room.snapshot.codePad.allowAllEdit = msg.allowAllEdit;
        }
        broadcastToRoom(
          roomId,
          { type: 'code:sync', codePad: room.snapshot.codePad },
          typeof msg.code === 'string' && msg.allowAllEdit === undefined ? user.id : undefined
        );
        scheduleSave();
        return;
      }

      // --- BREAKOUT ROOMS ---
      case 'breakout:start': {
        if (!canPerformAction(user, 'breakout:manage')) {
          rejectUnauthorized(client, type);
          return;
        }
        const count = Math.max(2, Math.min(10, Math.floor(Number(msg.count) || 2)));
        const autoAssign = Boolean(msg.autoAssign);
        const created: BreakoutRoom[] = Array.from({ length: count }, (_, idx) => ({
          id: `br-${idx + 1}`,
          name: `اتاق گروهی ${idx + 1}`,
          memberIds: [],
          whiteboard: createInitialWhiteboard(),
          chat: [],
        }));

        const participants = room.snapshot.users.filter((u) => u.online && u.role === 'participant');
        if (autoAssign) {
          participants.forEach((p, idx) => {
            const target = created[idx % count];
            target.memberIds.push(p.id);
            p.breakoutRoomId = target.id;
          });
        }

        room.snapshot.breakout = {
          active: true,
          rooms: created,
          closingEndsAt: null,
          lastBroadcast: null,
        };
        broadcastToRoom(roomId, {
          type: 'breakout:sync',
          breakout: room.snapshot.breakout,
          users: room.snapshot.users,
        });
        return;
      }

      case 'breakout:assign': {
        if (!canPerformAction(user, 'breakout:manage')) {
          rejectUnauthorized(client, type);
          return;
        }
        const targetUserId = String(msg.userId || '');
        const breakoutRoomId = msg.breakoutRoomId ? String(msg.breakoutRoomId) : null;
        const targetUser = room.snapshot.users.find((u) => u.id === targetUserId);
        if (!targetUser) return;

        for (const r of room.snapshot.breakout.rooms) {
          r.memberIds = r.memberIds.filter((id) => id !== targetUserId);
          if (breakoutRoomId && r.id === breakoutRoomId) {
            r.memberIds.push(targetUserId);
          }
        }
        targetUser.breakoutRoomId = breakoutRoomId;
        broadcastToRoom(roomId, {
          type: 'breakout:sync',
          breakout: room.snapshot.breakout,
          users: room.snapshot.users,
        });
        return;
      }

      case 'breakout:hop': {
        if (!canPerformAction(user, 'breakout:manage')) {
          rejectUnauthorized(client, type);
          return;
        }
        const targetBr = msg.breakoutRoomId ? String(msg.breakoutRoomId) : null;
        user.breakoutRoomId = targetBr;
        broadcastToRoom(roomId, { type: 'user:updated', user });
        return;
      }

      case 'breakout:broadcast': {
        if (!canPerformAction(user, 'breakout:manage')) {
          rejectUnauthorized(client, type);
          return;
        }
        const text = sanitizeText(msg.text, 300);
        if (!text) return;
        room.snapshot.breakout.lastBroadcast = { text, at: Date.now() };
        broadcastToRoom(roomId, {
          type: 'breakout:sync',
          breakout: room.snapshot.breakout,
          users: room.snapshot.users,
        });
        return;
      }

      case 'breakout:end': {
        if (!canPerformAction(user, 'breakout:manage')) {
          rejectUnauthorized(client, type);
          return;
        }
        const immediate = Boolean(msg.immediate);
        if (immediate) {
          for (const u of room.snapshot.users) u.breakoutRoomId = null;
          room.snapshot.breakout = {
            active: false,
            rooms: [],
            closingEndsAt: null,
            lastBroadcast: null,
          };
          broadcastToRoom(roomId, {
            type: 'breakout:sync',
            breakout: room.snapshot.breakout,
            users: room.snapshot.users,
          });
        } else {
          const endsAt = Date.now() + 30_000;
          room.snapshot.breakout.closingEndsAt = endsAt;
          broadcastToRoom(roomId, {
            type: 'breakout:sync',
            breakout: room.snapshot.breakout,
            users: room.snapshot.users,
          });
          setTimeout(() => {
            if (room.snapshot.breakout.active && room.snapshot.breakout.closingEndsAt === endsAt) {
              for (const u of room.snapshot.users) u.breakoutRoomId = null;
              room.snapshot.breakout = {
                active: false,
                rooms: [],
                closingEndsAt: null,
                lastBroadcast: null,
              };
              broadcastToRoom(roomId, {
                type: 'breakout:sync',
                breakout: room.snapshot.breakout,
                users: room.snapshot.users,
              });
            }
          }, 30_000);
        }
        return;
      }

      default:
        return;
    }
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[b2کانکت] Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
