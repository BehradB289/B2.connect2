import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Coffee, ShieldAlert, X } from 'lucide-react';

import type {
  ChatMessage,
  LayoutPreset,
  PodGeometry,
  PodType,
  PollItem,
  QAItem,
  ReactionEvent,
  RoomSettings,
  RoomSnapshot,
  RoomUser,
  SharedFile,
  UserPreferences,
  WhiteboardElement,
  WhiteboardState,
} from './shared/types';
import { POD_CATALOG } from './shared/layouts';
import { ClassroomSocket, type ConnectionStatus } from './engines/wsClient';
import { WebRTCEngine } from './engines/webrtcEngine';
import { rainAudioEngine } from './engines/rainAudio';

import { RainCanvas } from './components/RainCanvas';
import { LobbyScreen, type JoinedSession } from './components/LobbyScreen';
import { TopBar } from './components/TopBar';
import { LayoutsBar } from './components/LayoutsBar';
import { PodContainer } from './components/PodContainer';
import { PresenterOnlyArea } from './components/PresenterOnlyArea';
import { FloatingReactions } from './components/FloatingReactions';
import { MobileNavBar, type MobileTab } from './components/MobileNavBar';
import { OfflineIndicator } from './components/PWAInstallButton';
import {
  AtmosphereModal,
  BrowsePromptModal,
  InviteModal,
  RandomPickerModal,
  SessionSummaryModal,
  ShortcutsModal,
} from './components/Modals';

import { WhiteboardPod, type RemoteCursor } from './components/pods/WhiteboardPod';
import { VideoPod } from './components/pods/VideoPod';
import { ChatPod } from './components/pods/ChatPod';
import { AttendeesPod } from './components/pods/AttendeesPod';
import { PollQuizPod } from './components/pods/PollQuizPod';
import { NotesPod } from './components/pods/NotesPod';
import { FilesPod } from './components/pods/FilesPod';
import { WebLinksPod } from './components/pods/WebLinksPod';
import { TimerPod } from './components/pods/TimerPod';
import { CodeMathPod } from './components/pods/CodeMathPod';
import { MediaPlayerPod } from './components/pods/MediaPlayerPod';
import { BreakoutPod } from './components/pods/BreakoutPod';

const PREFS_KEY = 'b2connect_prefs_v1';
const FP_KEY = 'b2connect_device_fp';

function loadPrefs(): UserPreferences {
  const defaults: UserPreferences = {
    displayName: '',
    rainEnabled: true,
    rainIntensity: 48,
    rainAudioEnabled: false,
    rainAudioVolume: 30,
    soundAlertsEnabled: true,
    liteMode: false,
    bandwidth: 'medium',
    audioOnly: false,
  };
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) return { ...defaults, ...JSON.parse(raw) };
  } catch {
    // Ignore storage errors
  }
  return defaults;
}

function getDeviceFingerprint(): string {
  try {
    let fp = localStorage.getItem(FP_KEY);
    if (!fp) {
      fp = `fp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(FP_KEY, fp);
    }
    return fp;
  } catch {
    return 'fp-ephemeral';
  }
}

export default function App() {
  const [prefs, setPrefs] = useState<UserPreferences>(loadPrefs);
  const [fingerprint] = useState<string>(getDeviceFingerprint);
  const [session, setSession] = useState<JoinedSession | null>(null);
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [waitingRoomTitle, setWaitingRoomTitle] = useState<string | null>(null);
  const [kickedNotice, setKickedNotice] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('disconnected');
  const [pingMs, setPingMs] = useState<number | null>(null);

  // Layout & UI state
  const [maximizedPod, setMaximizedPod] = useState<PodType | null>(null);
  const [focusMode, setFocusMode] = useState(false);
  const [presenterAreaOpen, setPresenterAreaOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [mobileTab, setMobileTab] = useState<MobileTab>('whiteboard');
  const [mobileToolPod, setMobileToolPod] = useState<PodType>('poll');
  const [unreadChat, setUnreadChat] = useState(0);
  const [welcomeDismissed, setWelcomeDismissed] = useState(false);

  // Modals
  const [inviteOpen, setInviteOpen] = useState(false);
  const [atmosphereOpen, setAtmosphereOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [randomPickerOpen, setRandomPickerOpen] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [browsePrompt, setBrowsePrompt] = useState<{
    title: string;
    url: string;
    by: string;
  } | null>(null);

  // Real-time ephemeral state
  const [reactions, setReactions] = useState<ReactionEvent[]>([]);
  const [remoteCursors, setRemoteCursors] = useState<Record<string, RemoteCursor>>({});
  const [audioLevels, setAudioLevels] = useState<Record<string, number>>({});
  const [activeSpeakerId, setActiveSpeakerId] = useState<string | null>(null);
  const [streamTick, setStreamTick] = useState(0);

  const socketRef = useRef<ClassroomSocket | null>(null);
  const rtcRef = useRef<WebRTCEngine | null>(null);
  const touchStartXRef = useRef<number | null>(null);
  const pttWasMutedRef = useRef<boolean>(true);
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3500);
  }, []);

  const updatePrefs = useCallback((patch: Partial<UserPreferences>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
  }, []);

  // Sync Rain Audio engine with prefs
  useEffect(() => {
    if (prefs.rainAudioEnabled && !prefs.liteMode && prefs.rainAudioVolume > 0) {
      rainAudioEngine.startRain(prefs.rainAudioVolume);
    } else {
      rainAudioEngine.stopRain();
    }
  }, [prefs.rainAudioEnabled, prefs.rainAudioVolume, prefs.liteMode]);

  // Responsive viewport listener
  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const sendWS = useCallback((payload: Record<string, unknown>) => {
    socketRef.current?.send(payload);
  }, []);

  // Main session WebSocket & WebRTC lifecycle
  useEffect(() => {
    if (!session) return;

    const rtc = new WebRTCEngine();
    rtcRef.current = rtc;

    const sock = new ClassroomSocket({
      onStatus: setConnectionStatus,
      onPing: setPingMs,
      onMessage: (msg) => {
        const type = String(msg.type || '');
        switch (type) {
          case 'waiting:queued':
            setWaitingRoomTitle(String(msg.roomTitle || session.roomTitle));
            return;
          case 'waiting:rejected':
          case 'auth:failed':
          case 'user:kicked':
            setKickedNotice(String(msg.message || 'اتصال شما به کلاس قطع شد.'));
            setSession(null);
            setSnapshot(null);
            setWaitingRoomTitle(null);
            return;
          case 'error':
            showToast(String(msg.message || 'خطایی رخ داد.'));
            return;

          case 'ROOM_SNAPSHOT': {
            const snap = msg.snapshot as RoomSnapshot;
            setWaitingRoomTitle(null);
            setSnapshot(snap);
            // Connect WebRTC peers for online users
            for (const u of snap.users) {
              if (u.online && u.id !== session.userId) {
                rtc.connectToPeer(u.id);
              }
            }
            return;
          }

          case 'user:joined': {
            const joined = msg.user as RoomUser;
            setSnapshot((prev) => {
              if (!prev) return prev;
              const exists = prev.users.some((u) => u.id === joined.id);
              const users = exists
                ? prev.users.map((u) => (u.id === joined.id ? joined : u))
                : [...prev.users, joined];
              return { ...prev, users };
            });
            rtc.connectToPeer(joined.id);
            if (prefsRef.current.soundAlertsEnabled) rainAudioEngine.playChime('join');
            return;
          }

          case 'user:left': {
            const uid = String(msg.userId || '');
            rtc.removePeer(uid);
            setSnapshot((prev) =>
              prev
                ? {
                    ...prev,
                    users: prev.users.map((u) => (u.id === uid ? { ...u, online: false } : u)),
                  }
                : prev
            );
            return;
          }

          case 'user:updated': {
            const updated = msg.user as RoomUser;
            if (updated.status === 'raise_hand' && prefsRef.current.soundAlertsEnabled) {
              rainAudioEngine.playChime('hand');
            }
            setSnapshot((prev) =>
              prev
                ? {
                    ...prev,
                    users: prev.users.map((u) => (u.id === updated.id ? updated : u)),
                  }
                : prev
            );
            return;
          }

          case 'users:sync': {
            const list = msg.users as RoomUser[];
            setSnapshot((prev) => (prev ? { ...prev, users: list } : prev));
            return;
          }

          case 'users:muted_all': {
            if (session.role === 'participant') {
              rtc.disableAudio();
              showToast('میکروفون همه دانش‌آموزان توسط مدرس بسته شد.');
            }
            return;
          }

          case 'waiting:updated': {
            const waitingUsers = msg.waitingUsers as RoomSnapshot['waitingUsers'];
            setSnapshot((prev) => (prev ? { ...prev, waitingUsers } : prev));
            return;
          }

          case 'rtc:signal': {
            void rtc.handleSignal(String(msg.fromId || ''), msg.signal);
            return;
          }

          case 'rtc:screen_state': {
            const sharerId = (msg.sharerId as string | null) ?? null;
            const updatedUser = msg.user as RoomUser | undefined;
            setSnapshot((prev) => {
              if (!prev) return prev;
              return {
                ...prev,
                activeScreenSharerId: sharerId,
                users: updatedUser
                  ? prev.users.map((u) => (u.id === updatedUser.id ? updatedUser : u))
                  : prev.users,
              };
            });
            return;
          }

          case 'layout:selected': {
            const layoutId = String(msg.layoutId || '');
            setSnapshot((prev) => (prev ? { ...prev, activeLayoutId: layoutId } : prev));
            return;
          }

          case 'layouts:updated': {
            const layouts = msg.layouts as LayoutPreset[];
            const activeLayoutId = String(msg.activeLayoutId || '');
            setSnapshot((prev) => (prev ? { ...prev, layouts, activeLayoutId } : prev));
            return;
          }

          case 'pod:updated': {
            const layoutId = String(msg.layoutId || '');
            const pod = msg.pod as PodGeometry;
            setSnapshot((prev) => {
              if (!prev) return prev;
              return {
                ...prev,
                layouts: prev.layouts.map((l) =>
                  l.id === layoutId ? { ...l, pods: { ...l.pods, [pod.id]: pod } } : l
                ),
              };
            });
            return;
          }

          case 'room:settings_updated': {
            const settings = msg.settings as RoomSettings;
            setSnapshot((prev) => (prev ? { ...prev, settings } : prev));
            return;
          }

          case 'bookmark:added': {
            const bm = msg.bookmark as RoomSnapshot['bookmarks'][number];
            setSnapshot((prev) =>
              prev ? { ...prev, bookmarks: [...prev.bookmarks, bm] } : prev
            );
            showToast(`بوک‌مارک ثبت شد: ${bm.label}`);
            return;
          }

          case 'reaction:received': {
            const rx = msg.reaction as ReactionEvent;
            setReactions((prev) => [...prev.slice(-6), rx]);
            window.setTimeout(() => {
              setReactions((prev) => prev.filter((item) => item.id !== rx.id));
            }, 2700);
            return;
          }

          case 'chat:message': {
            const message = msg.message as ChatMessage;
            if (message.senderId !== session.userId) {
              setUnreadChat((c) => c + 1);
              if (prefsRef.current.soundAlertsEnabled) rainAudioEngine.playChime('chat');
            }
            setSnapshot((prev) => {
              if (!prev) return prev;
              if (message.channel === 'presenter') {
                if (prev.presenterChat.some((m) => m.id === message.id)) return prev;
                return { ...prev, presenterChat: [...prev.presenterChat, message] };
              }
              if (message.channel === 'breakout' && message.breakoutRoomId) {
                return {
                  ...prev,
                  breakout: {
                    ...prev.breakout,
                    rooms: prev.breakout.rooms.map((r) =>
                      r.id === message.breakoutRoomId
                        ? { ...r, chat: [...r.chat, message] }
                        : r
                    ),
                  },
                };
              }
              if (prev.publicChat.some((m) => m.id === message.id)) return prev;
              return { ...prev, publicChat: [...prev.publicChat, message] };
            });
            return;
          }

          case 'chat:pinned': {
            const pinnedMessageId = (msg.messageId as string | null) ?? null;
            setSnapshot((prev) => (prev ? { ...prev, pinnedMessageId } : prev));
            return;
          }

          case 'chat:deleted': {
            const mid = String(msg.messageId || '');
            setSnapshot((prev) =>
              prev
                ? {
                    ...prev,
                    publicChat: prev.publicChat.map((m) =>
                      m.id === mid
                        ? { ...m, deleted: true, text: 'این پیام توسط مدرس حذف شد.', imageUrl: undefined }
                        : m
                    ),
                  }
                : prev
            );
            return;
          }

          case 'chat:cleared': {
            setSnapshot((prev) =>
              prev ? { ...prev, publicChat: [], pinnedMessageId: null } : prev
            );
            return;
          }

          case 'qa:added': {
            const item = msg.item as QAItem;
            setSnapshot((prev) =>
              prev && !prev.qaItems.some((q) => q.id === item.id)
                ? { ...prev, qaItems: [...prev.qaItems, item] }
                : prev
            );
            return;
          }

          case 'qa:updated': {
            const item = msg.item as QAItem;
            setSnapshot((prev) =>
              prev
                ? { ...prev, qaItems: prev.qaItems.map((q) => (q.id === item.id ? item : q)) }
                : prev
            );
            return;
          }

          case 'wb:element_added': {
            const el = msg.element as WhiteboardElement;
            const brId = (msg.breakoutRoomId as string | null) ?? null;
            setSnapshot((prev) => {
              if (!prev) return prev;
              if (brId) {
                return {
                  ...prev,
                  breakout: {
                    ...prev.breakout,
                    rooms: prev.breakout.rooms.map((r) =>
                      r.id === brId && !r.whiteboard.elements.some((e) => e.id === el.id)
                        ? { ...r, whiteboard: { ...r.whiteboard, elements: [...r.whiteboard.elements, el] } }
                        : r
                    ),
                  },
                };
              }
              if (prev.whiteboard.elements.some((e) => e.id === el.id)) return prev;
              return {
                ...prev,
                whiteboard: { ...prev.whiteboard, elements: [...prev.whiteboard.elements, el] },
              };
            });
            return;
          }

          case 'wb:element_removed': {
            const elementId = String(msg.elementId || '');
            const brId = (msg.breakoutRoomId as string | null) ?? null;
            setSnapshot((prev) => {
              if (!prev) return prev;
              if (brId) {
                return {
                  ...prev,
                  breakout: {
                    ...prev.breakout,
                    rooms: prev.breakout.rooms.map((r) =>
                      r.id === brId
                        ? {
                            ...r,
                            whiteboard: {
                              ...r.whiteboard,
                              elements: r.whiteboard.elements.filter((e) => e.id !== elementId),
                            },
                          }
                        : r
                    ),
                  },
                };
              }
              return {
                ...prev,
                whiteboard: {
                  ...prev.whiteboard,
                  elements: prev.whiteboard.elements.filter((e) => e.id !== elementId),
                },
              };
            });
            return;
          }

          case 'wb:page_cleared': {
            const pageId = String(msg.pageId || '');
            const brId = (msg.breakoutRoomId as string | null) ?? null;
            setSnapshot((prev) => {
              if (!prev) return prev;
              if (brId) {
                return {
                  ...prev,
                  breakout: {
                    ...prev.breakout,
                    rooms: prev.breakout.rooms.map((r) =>
                      r.id === brId
                        ? {
                            ...r,
                            whiteboard: {
                              ...r.whiteboard,
                              elements: r.whiteboard.elements.filter((e) => e.pageId !== pageId),
                            },
                          }
                        : r
                    ),
                  },
                };
              }
              return {
                ...prev,
                whiteboard: {
                  ...prev.whiteboard,
                  elements: prev.whiteboard.elements.filter((e) => e.pageId !== pageId),
                },
              };
            });
            return;
          }

          case 'wb:state_sync': {
            const wb = msg.whiteboard as WhiteboardState;
            const brId = (msg.breakoutRoomId as string | null) ?? null;
            setSnapshot((prev) => {
              if (!prev) return prev;
              if (brId) {
                return {
                  ...prev,
                  breakout: {
                    ...prev.breakout,
                    rooms: prev.breakout.rooms.map((r) =>
                      r.id === brId ? { ...r, whiteboard: wb } : r
                    ),
                  },
                };
              }
              return { ...prev, whiteboard: wb };
            });
            return;
          }

          case 'wb:cursor': {
            const uid = String(msg.userId || '');
            if (!uid) return;
            setRemoteCursors((prev) => ({
              ...prev,
              [uid]: {
                userId: uid,
                userName: String(msg.userName || ''),
                x: Number(msg.x) || 0,
                y: Number(msg.y) || 0,
                isLaser: Boolean(msg.isLaser),
                pageId: String(msg.pageId || ''),
                updatedAt: Date.now(),
              },
            }));
            return;
          }

          case 'polls:sync': {
            const polls = msg.polls as PollItem[];
            const activePollId = (msg.activePollId as string | null) ?? null;
            setSnapshot((prev) => (prev ? { ...prev, polls, activePollId } : prev));
            return;
          }

          case 'notes:updated': {
            const content = String(msg.content || '');
            setSnapshot((prev) => (prev ? { ...prev, sharedNotes: content } : prev));
            return;
          }

          case 'notes:presenter_updated': {
            const content = String(msg.content || '');
            setSnapshot((prev) => (prev ? { ...prev, presenterNotes: content } : prev));
            return;
          }

          case 'files:added': {
            const file = msg.file as SharedFile;
            setSnapshot((prev) =>
              prev ? { ...prev, files: [file, ...prev.files.filter((f) => f.id !== file.id)] } : prev
            );
            return;
          }

          case 'weblinks:sync': {
            const webLinks = msg.webLinks as RoomSnapshot['webLinks'];
            setSnapshot((prev) => (prev ? { ...prev, webLinks } : prev));
            return;
          }

          case 'weblinks:browse_prompt': {
            setBrowsePrompt({
              title: String(msg.title || ''),
              url: String(msg.url || ''),
              by: String(msg.by || 'مدرس'),
            });
            return;
          }

          case 'timer:sync': {
            const timer = msg.timer as RoomSnapshot['timer'];
            setSnapshot((prev) => (prev ? { ...prev, timer } : prev));
            return;
          }

          case 'media:sync': {
            const mediaPlayer = msg.mediaPlayer as RoomSnapshot['mediaPlayer'];
            setSnapshot((prev) => (prev ? { ...prev, mediaPlayer } : prev));
            return;
          }

          case 'code:sync': {
            const codePad = msg.codePad as RoomSnapshot['codePad'];
            setSnapshot((prev) => (prev ? { ...prev, codePad } : prev));
            return;
          }

          case 'breakout:sync': {
            const breakout = msg.breakout as RoomSnapshot['breakout'];
            const users = msg.users as RoomUser[];
            setSnapshot((prev) => (prev ? { ...prev, breakout, users } : prev));
            return;
          }
        }
      },
    });

    socketRef.current = sock;

    void rtc
      .init(session.userId, {
        sendSignal: (targetId, signal) => sock.send({ type: 'rtc:signal', targetId, signal }),
        onStreamsChanged: () => setStreamTick((t) => t + 1),
        onAudioLevels: (levels, activeId) => {
          setAudioLevels(levels);
          setActiveSpeakerId(activeId);
        },
        onScreenEnded: () => {
          sock.send({ type: 'rtc:screen_state', isScreenSharing: false });
        },
      })
      .then(async () => {
        sock.connect(session.token, fingerprint);
        if (session.initialMicOn) {
          const r = await rtc.enableAudio(session.selectedAudioId);
          if (r.ok) sock.send({ type: 'rtc:media_state', isMicOn: true, isCamOn: session.initialCamOn });
        }
        if (session.initialCamOn) {
          const r = await rtc.enableVideo(session.selectedVideoId);
          if (r.ok) sock.send({ type: 'rtc:media_state', isMicOn: session.initialMicOn, isCamOn: true });
        }
      });

    return () => {
      sock.disconnect();
      rtc.dispose();
      socketRef.current = null;
      rtcRef.current = null;
    };
  }, [session, fingerprint, showToast]);

  const selfUser = useMemo(() => {
    if (!snapshot || !session) return null;
    return snapshot.users.find((u) => u.id === session.userId) ?? null;
  }, [snapshot, session]);

  const activeLayout = useMemo(() => {
    if (!snapshot) return null;
    return (
      snapshot.layouts.find((l) => l.id === snapshot.activeLayoutId) ?? snapshot.layouts[0] ?? null
    );
  }, [snapshot]);

  // Media toggles
  const handleToggleMic = useCallback(async () => {
    if (!selfUser || !rtcRef.current) return;
    if (selfUser.role === 'participant' && !selfUser.permissions.mic) {
      showToast('مجوز میکروفون توسط مدرس برای شما فعال نشده است.');
      return;
    }
    if (selfUser.isMicOn) {
      rtcRef.current.disableAudio();
      sendWS({ type: 'rtc:media_state', isMicOn: false, isCamOn: selfUser.isCamOn });
    } else {
      const res = await rtcRef.current.enableAudio();
      if (!res.ok) {
        showToast(res.error || 'خطا در دسترسی میکروفون.');
        return;
      }
      sendWS({ type: 'rtc:media_state', isMicOn: true, isCamOn: selfUser.isCamOn });
    }
  }, [selfUser, sendWS, showToast]);

  const handleToggleCam = useCallback(async () => {
    if (!selfUser || !rtcRef.current) return;
    if (selfUser.role === 'participant' && !selfUser.permissions.cam) {
      showToast('مجوز دوربین توسط مدرس فعال نشده است.');
      return;
    }
    if (selfUser.isCamOn) {
      rtcRef.current.disableVideo();
      sendWS({ type: 'rtc:media_state', isMicOn: selfUser.isMicOn, isCamOn: false });
    } else {
      const res = await rtcRef.current.enableVideo();
      if (!res.ok) {
        showToast(res.error || 'خطا در دسترسی دوربین.');
        return;
      }
      sendWS({ type: 'rtc:media_state', isMicOn: selfUser.isMicOn, isCamOn: true });
    }
  }, [selfUser, sendWS, showToast]);

  const handleToggleScreen = useCallback(async () => {
    if (!selfUser || !rtcRef.current) return;
    if (selfUser.isScreenSharing) {
      rtcRef.current.stopScreenShare();
      sendWS({ type: 'rtc:screen_state', isScreenSharing: false });
    } else {
      const res = await rtcRef.current.startScreenShare();
      if (!res.ok) {
        showToast(res.error || 'اشتراک‌گذاری صفحه ممکن نشد.');
        return;
      }
      sendWS({ type: 'rtc:screen_state', isScreenSharing: true });
    }
  }, [selfUser, sendWS, showToast]);

  const handlePushToTalk = useCallback(
    async (pressed: boolean) => {
      if (!selfUser || !rtcRef.current) return;
      if (selfUser.role === 'participant' && !selfUser.permissions.mic) return;
      if (pressed) {
        pttWasMutedRef.current = !selfUser.isMicOn;
        if (!selfUser.isMicOn) {
          const res = await rtcRef.current.enableAudio();
          if (res.ok) sendWS({ type: 'rtc:media_state', isMicOn: true, isCamOn: selfUser.isCamOn });
        }
      } else if (pttWasMutedRef.current) {
        rtcRef.current.disableAudio();
        sendWS({ type: 'rtc:media_state', isMicOn: false, isCamOn: selfUser.isCamOn });
      }
    },
    [selfUser, sendWS]
  );

  // Global keyboard shortcuts (M, V, H, F, Space Push-to-Talk)
  useEffect(() => {
    if (!selfUser || !snapshot) return;

    const isTypingTarget = (el: EventTarget | null) => {
      const tag = (el as HTMLElement | null)?.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'm') {
        void handleToggleMic();
      } else if (k === 'v') {
        void handleToggleCam();
      } else if (k === 'h') {
        sendWS({
          type: 'user:status',
          status: selfUser.status === 'raise_hand' ? 'none' : 'raise_hand',
        });
      } else if (k === 'f') {
        setFocusMode((f) => !f);
      } else if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        void handlePushToTalk(true);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      if (e.code === 'Space') {
        void handlePushToTalk(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [selfUser, snapshot, handleToggleMic, handleToggleCam, handlePushToTalk, sendWS]);

  // Mobile swipe gesture between bottom tabs
  const handleTouchStart = (e: React.TouchEvent) => {
    if (!isMobile || e.touches.length !== 1) return;
    if ((e.target as HTMLElement).closest('canvas')) return;
    touchStartXRef.current = e.touches[0].clientX;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!isMobile || touchStartXRef.current === null) return;
    const dx = e.changedTouches[0].clientX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (Math.abs(dx) < 70) return;
    const order: MobileTab[] = ['whiteboard', 'video', 'chat', 'attendees', 'tools'];
    const idx = order.indexOf(mobileTab);
    const nextIdx = dx > 0 ? Math.max(0, idx - 1) : Math.min(order.length - 1, idx + 1);
    setMobileTab(order[nextIdx]);
  };

  // --- SCREEN 1: LOBBY ---
  if (!session) {
    return (
      <div className={`relative h-full w-full overflow-hidden ${prefs.liteMode ? 'lite-mode' : ''}`}>
        <RainCanvas
          enabled={prefs.rainEnabled}
          intensity={prefs.rainIntensity}
          liteMode={prefs.liteMode}
        />
        {kickedNotice && (
          <div className="fixed top-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-xl border border-[#B54848]/50 bg-[#261B16] px-4 py-2.5 text-xs text-[#F5EBE0] shadow-2xl">
            <ShieldAlert className="h-4 w-4 text-[#B54848]" />
            <span>{kickedNotice}</span>
            <button type="button" onClick={() => setKickedNotice(null)} aria-label="بستن اعلان">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
        <LobbyScreen
          prefs={prefs}
          onUpdatePrefs={updatePrefs}
          onEnterSession={(s) => {
            setKickedNotice(null);
            setWelcomeDismissed(false);
            setSession(s);
          }}
          fingerprint={fingerprint}
        />
        <OfflineIndicator />
      </div>
    );
  }

  // --- SCREEN 2: TRUE WAITING ROOM ---
  if (waitingRoomTitle && !snapshot) {
    return (
      <div className="relative flex h-full w-full items-center justify-center p-6">
        <RainCanvas
          enabled={prefs.rainEnabled}
          intensity={prefs.rainIntensity}
          liteMode={prefs.liteMode}
        />
        <div className="mocha-glass relative z-10 w-full max-w-md rounded-2xl p-6 text-center shadow-2xl">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-[#D4A373]/30 bg-[#261B16]">
            <Coffee className="h-7 w-7 text-[#D4A373]" />
          </div>
          <h1 className="mt-4 text-lg font-bold text-[#F5EBE0]">اتاق انتظار کلاس</h1>
          <p className="mt-1 text-xs text-[#D4A373]">{waitingRoomTitle}</p>
          <p className="mt-3 text-xs leading-6 text-[#B8A69B]">
            درخواست ورود شما با نام <strong>{session.displayName}</strong> برای مدرس ارسال شد. به محض تایید مدرس، به‌صورت خودکار وارد کلاس می‌شوید.
          </p>
          <button
            type="button"
            onClick={() => {
              setSession(null);
              setWaitingRoomTitle(null);
            }}
            className="mt-5 rounded-xl bg-[#261B16] px-5 py-2 text-xs font-medium text-[#F5EBE0] hover:bg-[#B54848]"
          >
            انصراف و بازگشت به لابی
          </button>
        </div>
      </div>
    );
  }

  // --- LOADING SNAPSHOT ---
  if (!snapshot || !selfUser || !activeLayout) {
    return (
      <div className="flex h-full w-full items-center justify-center text-sm text-[#D4A373]">
        در حال همگام‌سازی کامل اتاق کلاس...
      </div>
    );
  }

  const isStaff = selfUser.role === 'host' || selfUser.role === 'presenter';
  const activeBreakout = snapshot.breakout.active
    ? snapshot.breakout.rooms.find((r) => r.id === selfUser.breakoutRoomId) ?? null
    : null;
  const activeWhiteboard = activeBreakout ? activeBreakout.whiteboard : snapshot.whiteboard;

  const canDrawOnWhiteboard =
    Boolean(activeBreakout) ||
    isStaff ||
    selfUser.permissions.whiteboard ||
    activeWhiteboard.multiUserEnabled;

  // Determine screen share stream (local or remote)
  const localScreen = rtcRef.current?.getScreenStream() ?? null;
  const remoteStreams = rtcRef.current?.getRemoteStreams() ?? new Map<string, MediaStream>();
  void streamTick;

  const activeScreenStream =
    snapshot.activeScreenSharerId === selfUser.id
      ? localScreen
      : snapshot.activeScreenSharerId
        ? remoteStreams.get(snapshot.activeScreenSharerId) ?? null
        : null;
  const screenSharerName =
    snapshot.users.find((u) => u.id === snapshot.activeScreenSharerId)?.name ?? null;

  const focusPod = (podId: PodType) => {
    if (!isStaff) return;
    const maxZ = Math.max(...Object.values(activeLayout.pods).map((p) => p.zIndex), 5);
    if (activeLayout.pods[podId].zIndex < maxZ) {
      sendWS({ type: 'pod:update', podId, patch: { zIndex: maxZ + 1 }, geometryOnly: true });
    }
  };

  const renderPodContent = (podId: PodType) => {
    switch (podId) {
      case 'whiteboard':
        return (
          <WhiteboardPod
            whiteboard={activeWhiteboard}
            canDraw={canDrawOnWhiteboard}
            canManage={isStaff || Boolean(activeBreakout)}
            selfUserId={selfUser.id}
            selfName={selfUser.name}
            remoteCursors={remoteCursors}
            activeScreenStream={activeScreenStream}
            screenSharerName={screenSharerName}
            breakoutRoomId={activeBreakout?.id ?? null}
            onAddElement={(element) =>
              sendWS({
                type: 'wb:add_element',
                breakoutRoomId: activeBreakout?.id ?? null,
                element,
              })
            }
            onRemoveElement={(elementId) =>
              sendWS({
                type: 'wb:remove_element',
                breakoutRoomId: activeBreakout?.id ?? null,
                elementId,
              })
            }
            onClearPage={(pageId) =>
              sendWS({
                type: 'wb:clear_page',
                breakoutRoomId: activeBreakout?.id ?? null,
                pageId,
              })
            }
            onAddPage={() =>
              sendWS({ type: 'wb:page_add', breakoutRoomId: activeBreakout?.id ?? null })
            }
            onSelectPage={(pageId) =>
              sendWS({
                type: 'wb:page_select',
                breakoutRoomId: activeBreakout?.id ?? null,
                pageId,
              })
            }
            onChangeBg={(pageId, bg) =>
              sendWS({
                type: 'wb:page_bg',
                breakoutRoomId: activeBreakout?.id ?? null,
                pageId,
                bg,
              })
            }
            onToggleMultiUser={(multiUserEnabled) =>
              sendWS({
                type: 'wb:settings',
                breakoutRoomId: activeBreakout?.id ?? null,
                multiUserEnabled,
              })
            }
            onToggleSyncSlides={(syncSlides) =>
              sendWS({
                type: 'wb:settings',
                breakoutRoomId: activeBreakout?.id ?? null,
                syncSlides,
              })
            }
            onClearSlide={() =>
              sendWS({
                type: 'wb:set_slide',
                breakoutRoomId: activeBreakout?.id ?? null,
                slideUrl: '',
                slideName: '',
              })
            }
            onCursorMove={(x, y, isLaser, pageId) =>
              sendWS({ type: 'wb:cursor', x, y, isLaser, pageId })
            }
          />
        );

      case 'video':
        return (
          <VideoPod
            selfUser={selfUser}
            users={snapshot.users}
            localStream={rtcRef.current?.getLocalStream() ?? null}
            remoteStreams={remoteStreams}
            audioLevels={audioLevels}
            activeSpeakerId={activeSpeakerId}
            bandwidth={prefs.bandwidth}
            audioOnly={prefs.audioOnly}
            onToggleMic={() => void handleToggleMic()}
            onToggleCam={() => void handleToggleCam()}
            onToggleScreen={() => void handleToggleScreen()}
            onFlipCamera={() => void rtcRef.current?.flipMobileCamera()}
            onChangeBandwidth={(bw) => {
              updatePrefs({ bandwidth: bw });
              void rtcRef.current?.setBandwidth(bw);
            }}
            onToggleAudioOnly={() => {
              const next = !prefs.audioOnly;
              updatePrefs({ audioOnly: next });
              rtcRef.current?.setAudioOnly(next);
            }}
            onPushToTalkChange={(p) => void handlePushToTalk(p)}
          />
        );

      case 'chat':
        return (
          <ChatPod
            selfUser={selfUser}
            users={snapshot.users}
            messages={snapshot.publicChat}
            pinnedMessageId={snapshot.pinnedMessageId}
            qaItems={snapshot.qaItems}
            settings={snapshot.settings}
            roomId={snapshot.roomId}
            token={session.token}
            onSendMessage={(payload) => sendWS({ type: 'chat:send', ...payload })}
            onPinMessage={(messageId) => sendWS({ type: 'chat:pin', messageId })}
            onDeleteMessage={(messageId) => sendWS({ type: 'chat:delete', messageId })}
            onClearChat={() => sendWS({ type: 'chat:clear' })}
            onUpdateChatSettings={(patch) => sendWS({ type: 'room:settings', patch })}
            onAskQA={(question) => sendWS({ type: 'qa:ask', question })}
            onAnswerQA={(qaId, answer, isPrivate) =>
              sendWS({ type: 'qa:answer', qaId, answer, isPrivate })
            }
          />
        );

      case 'attendees':
        return (
          <AttendeesPod
            selfUser={selfUser}
            users={snapshot.users}
            waitingUsers={snapshot.waitingUsers}
            attendance={snapshot.attendance}
            settings={snapshot.settings}
            roomId={snapshot.roomId}
            token={session.token}
            onSetStatus={(status) => sendWS({ type: 'user:status', status })}
            onLowerAllHands={() => sendWS({ type: 'user:lower_all_hands' })}
            onMuteAll={() => sendWS({ type: 'user:mute_all' })}
            onChangeRole={(targetId, role) => sendWS({ type: 'user:role', targetId, role })}
            onTogglePermission={(targetId, permission, value) =>
              sendWS({ type: 'user:permission', targetId, permission, value })
            }
            onGivePoint={(targetId, delta) => sendWS({ type: 'user:points', targetId, delta })}
            onKickUser={(targetId) => sendWS({ type: 'user:kick', targetId })}
            onBanUser={(targetId) => sendWS({ type: 'user:ban', targetId })}
            onAdmitWaiting={(targetId, approve) =>
              sendWS({ type: 'waiting:decision', targetId, approve })
            }
            onVoteUnderstanding={(vote) => sendWS({ type: 'user:understanding', vote })}
            onToggleLeaderboard={(leaderboardVisible) =>
              sendWS({ type: 'room:settings', patch: { leaderboardVisible } })
            }
            onOpenRandomPicker={() => setRandomPickerOpen(true)}
          />
        );

      case 'poll':
        return (
          <PollQuizPod
            selfUser={selfUser}
            polls={snapshot.polls}
            activePollId={snapshot.activePollId}
            onCreatePoll={(payload) => sendWS({ type: 'poll:create', ...payload })}
            onVote={(pollId, answers) => sendWS({ type: 'poll:vote', pollId, answers })}
            onUpdatePoll={(pollId, patch) => sendWS({ type: 'poll:update', pollId, ...patch })}
          />
        );

      case 'notes':
        return (
          <NotesPod
            selfUser={selfUser}
            content={snapshot.sharedNotes}
            allowAllEdit={snapshot.settings.sharedNotesAllowAll}
            onChange={(content) => {
              setSnapshot((prev) => (prev ? { ...prev, sharedNotes: content } : prev));
              sendWS({ type: 'notes:update', content, isPresenterOnly: false });
            }}
            onToggleAllowAll={(sharedNotesAllowAll) =>
              sendWS({ type: 'room:settings', patch: { sharedNotesAllowAll } })
            }
          />
        );

      case 'files':
        return (
          <FilesPod
            selfUser={selfUser}
            files={snapshot.files}
            roomId={snapshot.roomId}
            token={session.token}
            onPresentSlide={(slideUrl, slideName) => {
              sendWS({ type: 'wb:set_slide', slideUrl, slideName });
              if (!activeLayout.pods.whiteboard.visible) {
                sendWS({ type: 'pod:update', podId: 'whiteboard', patch: { visible: true } });
              }
              showToast(`اسلاید «${slideName}» روی تخته نمایش داده شد.`);
            }}
          />
        );

      case 'weblinks':
        return (
          <WebLinksPod
            selfUser={selfUser}
            links={snapshot.webLinks}
            onAddLink={(title, url) => sendWS({ type: 'weblinks:add', title, url })}
            onRemoveLink={(linkId) => sendWS({ type: 'weblinks:remove', linkId })}
            onBrowseAll={(title, url) => sendWS({ type: 'weblinks:browse_all', title, url })}
          />
        );

      case 'timer':
        return (
          <TimerPod
            selfUser={selfUser}
            timer={snapshot.timer}
            soundAlertsEnabled={prefs.soundAlertsEnabled}
            onUpdateTimer={(timer) => sendWS({ type: 'timer:update', timer })}
          />
        );

      case 'codemath':
        return (
          <CodeMathPod
            selfUser={selfUser}
            codePad={snapshot.codePad}
            onUpdateCode={(patch) => {
              setSnapshot((prev) =>
                prev ? { ...prev, codePad: { ...prev.codePad, ...patch } } : prev
              );
              sendWS({ type: 'code:update', ...patch });
            }}
            onSendFormulaToChat={(formula) => {
              sendWS({ type: 'chat:send', channel: 'public', text: formula });
              showToast('فرمول در چت عمومی ارسال شد.');
            }}
            onInsertFormulaOnWhiteboard={(formula) => {
              sendWS({
                type: 'wb:add_element',
                breakoutRoomId: activeBreakout?.id ?? null,
                element: {
                  id: `math-${Date.now()}`,
                  pageId: activeWhiteboard.activePageId,
                  authorId: selfUser.id,
                  authorName: selfUser.name,
                  tool: 'text',
                  color: '#E09F3E',
                  width: 2,
                  opacity: 1,
                  points: [{ x: 640, y: 200 }],
                  text: formula,
                  fontSize: 28,
                  createdAt: Date.now(),
                },
              });
              showToast('فرمول روی تخته سفید درج شد.');
            }}
          />
        );

      case 'media':
        return (
          <MediaPlayerPod
            selfUser={selfUser}
            mediaPlayer={snapshot.mediaPlayer}
            files={snapshot.files}
            onUpdateMedia={(patch) => sendWS({ type: 'media:update', ...patch })}
          />
        );

      case 'breakout':
        return (
          <BreakoutPod
            selfUser={selfUser}
            users={snapshot.users}
            breakout={snapshot.breakout}
            onStartBreakouts={(count, autoAssign) =>
              sendWS({ type: 'breakout:start', count, autoAssign })
            }
            onAssignUser={(userId, breakoutRoomId) =>
              sendWS({ type: 'breakout:assign', userId, breakoutRoomId })
            }
            onHopRoom={(breakoutRoomId) => sendWS({ type: 'breakout:hop', breakoutRoomId })}
            onBroadcast={(text) => sendWS({ type: 'breakout:broadcast', text })}
            onEndBreakouts={(immediate) => sendWS({ type: 'breakout:end', immediate })}
            onSendBreakoutChat={(breakoutRoomId, text) =>
              sendWS({ type: 'chat:send', channel: 'breakout', breakoutRoomId, text })
            }
          />
        );
    }
  };

  const visibleDesktopPods = (Object.values(activeLayout.pods) as PodGeometry[]).filter((p) => {
    if (focusMode) return p.id === 'whiteboard';
    return p.visible;
  });

  const handleToggleRecording = async () => {
    if (!rtcRef.current) return;
    if (snapshot.settings.isRecording) {
      rtcRef.current.stopRecording();
      sendWS({ type: 'recording:toggle', isRecording: false });
      showToast('ضبط جلسه متوقف و فایل ویدیو ذخیره شد.');
    } else {
      const res = await rtcRef.current.startRecording();
      if (res.ok) {
        sendWS({ type: 'recording:toggle', isRecording: true });
      } else {
        showToast(res.error || 'شروع ضبط ممکن نشد.');
      }
    }
  };

  return (
    <div
      data-state="classroom"
      className={`relative flex h-full w-full flex-col overflow-hidden ${prefs.liteMode ? 'lite-mode' : ''}`}
    >
      <RainCanvas
        enabled={prefs.rainEnabled}
        intensity={prefs.rainIntensity}
        liteMode={prefs.liteMode}
      />

      {/* Top Workspace Bar */}
      <TopBar
        roomId={snapshot.roomId}
        settings={snapshot.settings}
        selfUser={selfUser}
        pods={activeLayout.pods}
        connectionStatus={connectionStatus}
        pingMs={pingMs}
        focusMode={focusMode}
        onTogglePod={(podId) =>
          sendWS({
            type: 'pod:update',
            podId,
            patch: { visible: !activeLayout.pods[podId].visible },
          })
        }
        onToggleFocusMode={() => setFocusMode((f) => !f)}
        onToggleRoomLock={() =>
          sendWS({ type: 'room:settings', patch: { roomLocked: !snapshot.settings.roomLocked } })
        }
        onToggleWaitingRoom={() =>
          sendWS({
            type: 'room:settings',
            patch: { waitingRoomEnabled: !snapshot.settings.waitingRoomEnabled },
          })
        }
        onToggleRecording={() => void handleToggleRecording()}
        onQuickBookmark={() =>
          sendWS({
            type: 'bookmark:add',
            label: `نکته مهم ${snapshot.bookmarks.length + 1}`,
          })
        }
        onSendReaction={(kind) => sendWS({ type: 'reaction:send', kind })}
        onOpenInvite={() => setInviteOpen(true)}
        onOpenAtmosphere={() => setAtmosphereOpen(true)}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onOpenSummary={() => setSummaryOpen(true)}
      />

      {/* Welcome Rules Banner (dismissible) */}
      {!welcomeDismissed && snapshot.settings.welcomeMessage && (
        <div className="relative z-30 flex items-center justify-between gap-3 border-b border-[#D4A373]/18 bg-[#261B16]/90 px-4 py-1.5 text-xs">
          <span className="truncate text-[#F5EBE0]">{snapshot.settings.welcomeMessage}</span>
          <button
            type="button"
            onClick={() => setWelcomeDismissed(true)}
            aria-label="بستن پیام خوش‌آمدگویی"
            className="shrink-0 text-[#B8A69B] hover:text-[#F5EBE0]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main Classroom Stage */}
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="relative z-10 flex min-h-0 flex-1 overflow-hidden"
      >
        {/* Right-side Layouts Bar (Adobe Connect style) */}
        {!focusMode && (
          <LayoutsBar
            layouts={snapshot.layouts}
            activeLayoutId={snapshot.activeLayoutId}
            canManage={isStaff}
            layoutLocked={snapshot.settings.layoutLocked}
            presenterAreaOpen={presenterAreaOpen}
            onSelectLayout={(layoutId) => sendWS({ type: 'layout:select', layoutId })}
            onCreateLayout={(name) => sendWS({ type: 'layout:create', name })}
            onToggleLockLayout={() =>
              sendWS({
                type: 'room:settings',
                patch: { layoutLocked: !snapshot.settings.layoutLocked },
              })
            }
            onTogglePresenterArea={() => setPresenterAreaOpen((o) => !o)}
          />
        )}

        {/* Workspace Canvas: Desktop Free-Form Pods vs Mobile Adaptive Single-Stage */}
        {isMobile ? (
          <main className="relative flex min-h-0 flex-1 flex-col overflow-hidden p-1.5">
            {mobileTab === 'tools' ? (
              <div className="flex h-full flex-col gap-1.5">
                <div className="flex items-center gap-1 overflow-x-auto pb-1">
                  {(['poll', 'notes', 'files', 'weblinks', 'timer', 'codemath', 'media', 'breakout'] as PodType[]).map(
                    (pid) => (
                      <button
                        key={pid}
                        type="button"
                        onClick={() => setMobileToolPod(pid)}
                        className={`rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                          mobileToolPod === pid
                            ? 'bg-[#D4A373] text-[#140E0B]'
                            : 'bg-[#261B16] text-[#B8A69B]'
                        }`}
                      >
                        {POD_CATALOG[pid].title}
                      </button>
                    )
                  )}
                </div>
                <div className="min-h-0 flex-1">
                  <PodContainer
                    pod={activeLayout.pods[mobileToolPod]}
                    canEditLayout={false}
                    layoutLocked={true}
                    isMaximized={false}
                    isMobile={true}
                    onFocus={() => {}}
                    onUpdateGeometry={() => {}}
                    onToggleMaximize={() => {}}
                    onClosePod={() => {}}
                  >
                    {renderPodContent(mobileToolPod)}
                  </PodContainer>
                </div>
              </div>
            ) : (
              <PodContainer
                pod={activeLayout.pods[mobileTab]}
                canEditLayout={false}
                layoutLocked={true}
                isMaximized={false}
                isMobile={true}
                onFocus={() => {}}
                onUpdateGeometry={() => {}}
                onToggleMaximize={() => {}}
                onClosePod={() => {}}
              >
                {renderPodContent(mobileTab)}
              </PodContainer>
            )}
          </main>
        ) : (
          <main className="relative min-h-0 flex-1 overflow-hidden">
            {visibleDesktopPods.map((pod) => (
              <PodContainer
                key={pod.id}
                pod={focusMode ? { ...pod, x: 0.5, y: 0.5, w: 99, h: 99 } : pod}
                canEditLayout={isStaff}
                layoutLocked={snapshot.settings.layoutLocked}
                isMaximized={maximizedPod === pod.id}
                isMobile={false}
                onFocus={() => focusPod(pod.id)}
                onUpdateGeometry={(patch) =>
                  sendWS({ type: 'pod:update', podId: pod.id, patch, geometryOnly: true })
                }
                onToggleMaximize={() =>
                  setMaximizedPod((curr) => (curr === pod.id ? null : pod.id))
                }
                onClosePod={() =>
                  sendWS({ type: 'pod:update', podId: pod.id, patch: { visible: false } })
                }
              >
                {renderPodContent(pod.id)}
              </PodContainer>
            ))}
          </main>
        )}

        {/* Presenter Only Area (Left Dock in RTL, strictly Staff Only) */}
        {isStaff && presenterAreaOpen && !isMobile && (
          <PresenterOnlyArea
            presenterChat={snapshot.presenterChat}
            presenterNotes={snapshot.presenterNotes}
            bookmarks={snapshot.bookmarks}
            onSendPresenterChat={(text) => sendWS({ type: 'chat:send', channel: 'presenter', text })}
            onUpdatePresenterNotes={(content) => {
              setSnapshot((prev) => (prev ? { ...prev, presenterNotes: content } : prev));
              sendWS({ type: 'notes:update', content, isPresenterOnly: true });
            }}
            onAddBookmark={(label) => sendWS({ type: 'bookmark:add', label })}
            onClose={() => setPresenterAreaOpen(false)}
          />
        )}
      </div>

      {/* Mobile Bottom Navigation */}
      <MobileNavBar
        activeTab={mobileTab}
        unreadChatCount={unreadChat}
        onlineCount={snapshot.users.filter((u) => u.online).length}
        onSelectTab={(t) => {
          setMobileTab(t);
          if (t === 'chat') setUnreadChat(0);
        }}
      />

      {/* Floating Reactions & Toast */}
      <FloatingReactions reactions={reactions} />

      {toast && (
        <div
          role="status"
          className="mocha-glass fixed bottom-16 left-1/2 z-50 -translate-x-1/2 rounded-xl border border-[#D4A373]/35 px-4 py-2 text-xs font-medium text-[#F5EBE0] shadow-2xl"
        >
          {toast}
        </div>
      )}

      {/* Modals */}
      {inviteOpen && <InviteModal roomId={snapshot.roomId} onClose={() => setInviteOpen(false)} />}
      {atmosphereOpen && (
        <AtmosphereModal
          prefs={prefs}
          onUpdatePrefs={updatePrefs}
          onClose={() => setAtmosphereOpen(false)}
        />
      )}
      {shortcutsOpen && <ShortcutsModal onClose={() => setShortcutsOpen(false)} />}
      {randomPickerOpen && (
        <RandomPickerModal users={snapshot.users} onClose={() => setRandomPickerOpen(false)} />
      )}
      {summaryOpen && (
        <SessionSummaryModal
          snapshot={snapshot}
          onClose={() => setSummaryOpen(false)}
          onConfirmLeave={() => {
            setSummaryOpen(false);
            setSession(null);
            setSnapshot(null);
          }}
        />
      )}
      {browsePrompt && (
        <BrowsePromptModal prompt={browsePrompt} onClose={() => setBrowsePrompt(null)} />
      )}

      <OfflineIndicator />
    </div>
  );
}
