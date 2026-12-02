export type UserRole = 'host' | 'presenter' | 'participant';

export type UserStatus =
  | 'none'
  | 'raise_hand'
  | 'agree'
  | 'disagree'
  | 'speed_up'
  | 'slow_down'
  | 'applause'
  | 'step_away';

export type UnderstandingVote = 'none' | 'understood' | 'need_more';

export interface UserPermissions {
  mic: boolean;
  cam: boolean;
  whiteboard: boolean;
  screen: boolean;
  chat: boolean;
}

export interface RoomUser {
  id: string;
  name: string;
  role: UserRole;
  status: UserStatus;
  handRaisedAt: number | null;
  permissions: UserPermissions;
  isMicOn: boolean;
  isCamOn: boolean;
  isScreenSharing: boolean;
  points: number;
  understanding: UnderstandingVote;
  joinedAt: number;
  breakoutRoomId: string | null;
  online: boolean;
}

export interface WaitingUser {
  id: string;
  name: string;
  requestedAt: number;
}

export interface AttendanceRecord {
  userId: string;
  name: string;
  role: UserRole;
  joinedAt: number;
  leftAt: number | null;
  totalDurationMs: number;
}

export type PodType =
  | 'whiteboard'
  | 'video'
  | 'chat'
  | 'attendees'
  | 'poll'
  | 'notes'
  | 'files'
  | 'weblinks'
  | 'timer'
  | 'codemath'
  | 'media'
  | 'breakout';

export interface PodGeometry {
  id: PodType;
  title: string;
  visible: boolean;
  x: number; // percentage 0..100
  y: number; // percentage 0..100
  w: number; // percentage 12..100
  h: number; // percentage 15..100
  zIndex: number;
}

export interface LayoutPreset {
  id: string;
  name: string;
  isCustom?: boolean;
  pods: Record<PodType, PodGeometry>;
}

export type WhiteboardTool =
  | 'pen'
  | 'highlighter'
  | 'line'
  | 'arrow'
  | 'rect'
  | 'circle'
  | 'triangle'
  | 'axis'
  | 'text'
  | 'eraser_obj'
  | 'eraser_point'
  | 'laser';

export type WhiteboardBg = 'dark' | 'light' | 'grid' | 'lined' | 'dotted';

export interface Point2D {
  x: number;
  y: number;
}

export interface WhiteboardElement {
  id: string;
  pageId: string;
  authorId: string;
  authorName: string;
  tool: WhiteboardTool;
  color: string;
  width: number;
  opacity: number;
  points: Point2D[];
  text?: string;
  fontSize?: number;
  createdAt: number;
}

export interface WhiteboardPage {
  id: string;
  title: string;
  bg: WhiteboardBg;
  slideUrl?: string;
  slideName?: string;
}

export interface WhiteboardState {
  pages: WhiteboardPage[];
  activePageId: string;
  elements: WhiteboardElement[];
  multiUserEnabled: boolean;
  syncSlides: boolean;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderRole: UserRole;
  text: string;
  timestamp: number;
  channel: 'public' | 'private' | 'presenter' | 'breakout';
  recipientId?: string;
  recipientName?: string;
  breakoutRoomId?: string;
  replyToId?: string;
  replyToPreview?: string;
  imageUrl?: string;
  deleted?: boolean;
}

export interface QAItem {
  id: string;
  authorId: string;
  authorName: string;
  question: string;
  answer?: string;
  answeredBy?: string;
  isPrivateAnswer?: boolean;
  resolved: boolean;
  timestamp: number;
}

export type PollType = 'single' | 'multiple' | 'short';

export interface PollOption {
  id: string;
  text: string;
  isCorrect?: boolean;
}

export interface PollItem {
  id: string;
  question: string;
  type: PollType;
  isQuiz: boolean;
  options: PollOption[];
  votes: Record<string, string[]>; // userId -> optionIds or [shortText]
  broadcastResults: boolean;
  isOpen: boolean;
  durationSec: number | null;
  endsAt: number | null;
  createdAt: number;
}

export interface SharedFile {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  url: string;
  uploadedBy: string;
  uploadedAt: number;
  isSlideCapable: boolean;
}

export interface WebLinkItem {
  id: string;
  title: string;
  url: string;
  addedBy: string;
  addedAt: number;
}

export interface TimerState {
  mode: 'countdown' | 'stopwatch';
  running: boolean;
  durationMs: number;
  remainingMs: number;
  elapsedMs: number;
  updatedAt: number;
}

export interface MediaPlayerState {
  url: string;
  title: string;
  isPlaying: boolean;
  currentTime: number;
  updatedAt: number;
}

export interface CodePadState {
  language: 'javascript' | 'python' | 'cpp' | 'html' | 'css';
  code: string;
  allowAllEdit: boolean;
}

export interface BreakoutRoom {
  id: string;
  name: string;
  memberIds: string[];
  whiteboard: WhiteboardState;
  chat: ChatMessage[];
}

export interface BreakoutState {
  active: boolean;
  rooms: BreakoutRoom[];
  closingEndsAt: number | null;
  lastBroadcast: { text: string; at: number } | null;
}

export interface ChapterBookmark {
  id: string;
  label: string;
  offsetSec: number;
  createdAt: number;
}

export interface RoomSettings {
  roomTitle: string;
  welcomeMessage: string;
  waitingRoomEnabled: boolean;
  roomLocked: boolean;
  chatMuted: boolean;
  privateChatAllowed: boolean;
  slowModeSec: number;
  layoutLocked: boolean;
  leaderboardVisible: boolean;
  isRecording: boolean;
  recordingStartedAt: number | null;
  sharedNotesAllowAll: boolean;
}

export interface RoomSnapshot {
  roomId: string;
  createdAt: number;
  settings: RoomSettings;
  users: RoomUser[];
  waitingUsers: WaitingUser[];
  attendance: AttendanceRecord[];
  activeLayoutId: string;
  layouts: LayoutPreset[];
  whiteboard: WhiteboardState;
  publicChat: ChatMessage[];
  pinnedMessageId: string | null;
  presenterChat: ChatMessage[];
  presenterNotes: string;
  qaItems: QAItem[];
  polls: PollItem[];
  activePollId: string | null;
  sharedNotes: string;
  files: SharedFile[];
  webLinks: WebLinkItem[];
  timer: TimerState;
  mediaPlayer: MediaPlayerState;
  codePad: CodePadState;
  breakout: BreakoutState;
  bookmarks: ChapterBookmark[];
  activeScreenSharerId: string | null;
}

export interface ReactionEvent {
  id: string;
  userId: string;
  userName: string;
  kind: 'applause' | 'heart' | 'spark' | 'check' | 'question' | 'coffee';
  createdAt: number;
}

export interface UserPreferences {
  displayName: string;
  rainEnabled: boolean;
  rainIntensity: number; // 0..100
  rainAudioEnabled: boolean;
  rainAudioVolume: number; // 0..100
  soundAlertsEnabled: boolean;
  liteMode: boolean;
  bandwidth: 'low' | 'medium' | 'high';
  audioOnly: boolean;
}
