import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Image as ImageIcon,
  Lock,
  MessageCircle,
  Pin,
  Reply,
  Send,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import type { ChatMessage, QAItem, RoomSettings, RoomUser } from '../../shared/types';
import { formatLatexToUnicode } from '../../shared/whiteboardMath';

interface ChatPodProps {
  selfUser: RoomUser;
  users: RoomUser[];
  messages: ChatMessage[];
  pinnedMessageId: string | null;
  qaItems: QAItem[];
  settings: RoomSettings;
  roomId: string;
  token: string;
  onSendMessage: (payload: {
    text: string;
    channel: 'public' | 'private';
    recipientId?: string;
    recipientName?: string;
    replyToId?: string;
    replyToPreview?: string;
    imageUrl?: string;
  }) => void;
  onPinMessage: (messageId: string | null) => void;
  onDeleteMessage: (messageId: string) => void;
  onClearChat: () => void;
  onUpdateChatSettings: (patch: Partial<RoomSettings>) => void;
  onAskQA: (question: string) => void;
  onAnswerQA: (qaId: string, answer: string, isPrivate: boolean) => void;
}

/**
 * XSS-safe message renderer supporting inline `code`, $math$, and @mentions via pure React nodes.
 */
function renderFormattedMessage(text: string): React.ReactNode {
  const parts = text.split(/(`[^`]+`|\$[^$]+\$|@\S+)/g);
  return parts.map((part, i) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={i}
          dir="ltr"
          className="mx-0.5 rounded bg-[#140E0B] px-1.5 py-0.5 font-mono text-[11px] text-[#D4A373]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('$') && part.endsWith('$') && part.length > 2) {
      return (
        <span
          key={i}
          dir="ltr"
          className="mx-0.5 inline-block rounded bg-[#261B16] px-1.5 py-0.5 font-mono text-xs text-[#E09F3E]"
        >
          {formatLatexToUnicode(part.slice(1, -1))}
        </span>
      );
    }
    if (part.startsWith('@') && part.length > 1) {
      return (
        <span key={i} className="font-semibold text-[#D4A373]">
          {part}
        </span>
      );
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

export const ChatPod: React.FC<ChatPodProps> = ({
  selfUser,
  users,
  messages,
  pinnedMessageId,
  qaItems,
  settings,
  roomId,
  token,
  onSendMessage,
  onPinMessage,
  onDeleteMessage,
  onClearChat,
  onUpdateChatSettings,
  onAskQA,
  onAnswerQA,
}) => {
  const [tab, setTab] = useState<'public' | 'private' | 'qa'>('public');
  const [input, setInput] = useState('');
  const [recipientId, setRecipientId] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [qaInput, setQaInput] = useState('');
  const [answeringQaId, setAnsweringQaId] = useState<string | null>(null);
  const [qaAnswerText, setQaAnswerText] = useState('');
  const [qaPrivate, setQaPrivate] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isStaff = selfUser.role === 'host' || selfUser.role === 'presenter';

  const pinnedMessage = useMemo(
    () => messages.find((m) => m.id === pinnedMessageId && !m.deleted) ?? null,
    [messages, pinnedMessageId]
  );

  const filteredMessages = useMemo(() => {
    if (tab === 'public') return messages.filter((m) => m.channel === 'public');
    return messages.filter((m) => m.channel === 'private');
  }, [messages, tab]);

  const otherUsers = users.filter((u) => u.online && u.id !== selfUser.id);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed) return;
    if (tab === 'private') {
      const target = otherUsers.find((u) => u.id === recipientId) ?? otherUsers[0];
      if (!target) return;
      onSendMessage({
        text: trimmed,
        channel: 'private',
        recipientId: target.id,
        recipientName: target.name,
        replyToId: replyTo?.id,
        replyToPreview: replyTo ? `${replyTo.senderName}: ${replyTo.text.slice(0, 40)}` : undefined,
      });
    } else {
      onSendMessage({
        text: trimmed,
        channel: 'public',
        replyToId: replyTo?.id,
        replyToPreview: replyTo ? `${replyTo.senderName}: ${replyTo.text.slice(0, 40)}` : undefined,
      });
    }
    setInput('');
    setReplyTo(null);
  };

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImg(true);
    try {
      const reader = new FileReader();
      const base64: string = await new Promise((resolve, reject) => {
        reader.onload = () => {
          const result = String(reader.result || '');
          resolve(result.includes(',') ? result.split(',')[1] : result);
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });

      const res = await fetch(`/api/rooms/${roomId}/upload`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type,
          dataBase64: base64,
          purpose: 'chat_image',
        }),
      });
      if (res.ok) {
        const data = await res.json();
        onSendMessage({
          text: input.trim() || file.name,
          channel: tab === 'private' ? 'private' : 'public',
          recipientId: tab === 'private' ? recipientId || otherUsers[0]?.id : undefined,
          imageUrl: data.file.url,
        });
        setInput('');
      }
    } finally {
      setUploadingImg(false);
      e.target.value = '';
    }
  };

  const handleExportChat = () => {
    const lines = messages
      .filter((m) => m.channel === 'public')
      .map(
        (m) =>
          `[${new Date(m.timestamp).toLocaleTimeString('fa-IR')}] ${m.senderName} (${m.senderRole}): ${m.text}`
      )
      .join('\n');
    const blob = new Blob([lines], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `b2connect-chat-${roomId}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  return (
    <div className="flex h-full w-full flex-col bg-[#16100D]">
      {/* Sub-Tabs & Host Controls */}
      <div className="flex items-center justify-between gap-1 border-b border-[#D4A373]/15 bg-[#1C1410]/90 px-2 py-1">
        <div role="tablist" className="flex items-center gap-1">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'public'}
            onClick={() => setTab('public')}
            className={`rounded px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
              tab === 'public' ? 'bg-[#D4A373] text-[#140E0B]' : 'text-[#B8A69B] hover:text-[#F5EBE0]'
            }`}
          >
            عمومی
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'private'}
            onClick={() => setTab('private')}
            className={`rounded px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
              tab === 'private' ? 'bg-[#D4A373] text-[#140E0B]' : 'text-[#B8A69B] hover:text-[#F5EBE0]'
            }`}
          >
            خصوصی
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'qa'}
            onClick={() => setTab('qa')}
            className={`rounded px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
              tab === 'qa' ? 'bg-[#D4A373] text-[#140E0B]' : 'text-[#B8A69B] hover:text-[#F5EBE0]'
            }`}
          >
            پرسش‌وپاسخ ({qaItems.length})
          </button>
        </div>

        <div className="flex items-center gap-1">
          {isStaff && tab === 'public' && (
            <>
              <select
                aria-label="حالت آهسته چت"
                value={settings.slowModeSec}
                onChange={(e) => onUpdateChatSettings({ slowModeSec: Number(e.target.value) })}
                title="فاصله ارسال پیام دانش‌آموزان (Slow Mode)"
                className="rounded border border-[#D4A373]/20 bg-[#140E0B] px-1 py-0.5 text-[10px] text-[#B8A69B] outline-none"
              >
                <option value={0}>عادی</option>
                <option value={5}>آهسته ۵ث</option>
                <option value={10}>آهسته ۱۰ث</option>
                <option value={30}>آهسته ۳۰ث</option>
              </select>
              <button
                type="button"
                onClick={() => onUpdateChatSettings({ chatMuted: !settings.chatMuted })}
                title={settings.chatMuted ? 'باز کردن چت عمومی' : 'قفل کردن چت عمومی'}
                aria-label={settings.chatMuted ? 'باز کردن چت عمومی' : 'قفل کردن چت عمومی'}
                className={`rounded p-1 ${
                  settings.chatMuted ? 'bg-[#B54848]/25 text-[#B54848]' : 'text-[#B8A69B] hover:text-[#F5EBE0]'
                }`}
              >
                {settings.chatMuted ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={onClearChat}
                title="پاکسازی کل چت"
                aria-label="پاکسازی کل چت"
                className="rounded p-1 text-[#B8A69B] hover:text-[#B54848]"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleExportChat}
            title="دانلود تاریخچه چت (.txt)"
            aria-label="خروجی متن چت"
            className="rounded p-1 text-[#B8A69B] hover:text-[#F5EBE0]"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Pinned Banner */}
      {tab === 'public' && pinnedMessage && (
        <div className="flex items-center justify-between gap-2 border-b border-[#D4A373]/20 bg-[#D4A373]/12 px-3 py-1.5 text-[11px]">
          <div className="flex min-w-0 items-center gap-1.5">
            <Pin className="h-3 w-3 shrink-0 text-[#D4A373]" />
            <span className="truncate text-[#F5EBE0]">
              <strong className="text-[#D4A373]">{pinnedMessage.senderName}: </strong>
              {pinnedMessage.text}
            </span>
          </div>
          {isStaff && (
            <button
              type="button"
              onClick={() => onPinMessage(null)}
              aria-label="برداشتن سنجاق پیام"
              className="text-[#B8A69B] hover:text-[#F5EBE0]"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      )}

      {/* Body */}
      {tab === 'qa' ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-2 overflow-y-auto p-2.5">
            {qaItems.length === 0 && (
              <div className="flex h-full flex-col items-center justify-center text-center text-xs text-[#B8A69B]">
                <MessageCircle className="mb-2 h-6 w-6 text-[#8C5A3C]" />
                <p>هنوز سوالی ثبت نشده است. سوال درسی خود را اینجا بپرسید.</p>
              </div>
            )}
            {qaItems.map((qa) => (
              <div
                key={qa.id}
                className="rounded-lg border border-[#D4A373]/15 bg-[#1C1410]/85 p-2.5 text-xs"
              >
                <div className="flex items-center justify-between text-[11px] text-[#B8A69B]">
                  <span className="font-semibold text-[#F5EBE0]">{qa.authorName}</span>
                  <span className="flex items-center gap-1">
                    {qa.resolved && <CheckCircle2 className="h-3.5 w-3.5 text-[#6B9080]" />}
                    {new Date(qa.timestamp).toLocaleTimeString('fa-IR', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <p className="mt-1 text-[#F5EBE0]">{qa.question}</p>
                {qa.answer && (
                  <div className="mt-2 rounded bg-[#140E0B] p-2 text-[11px] text-[#D4A373]">
                    <span className="text-[#6B9080]">
                      پاسخ {qa.answeredBy} {qa.isPrivateAnswer ? '(خصوصی)' : ''}:{' '}
                    </span>
                    <span className="text-[#F5EBE0]">{qa.answer}</span>
                  </div>
                )}
                {isStaff && answeringQaId !== qa.id && (
                  <button
                    type="button"
                    onClick={() => {
                      setAnsweringQaId(qa.id);
                      setQaAnswerText(qa.answer || '');
                    }}
                    className="mt-2 text-[11px] font-medium text-[#D4A373] hover:underline"
                  >
                    {qa.answer ? 'ویرایش پاسخ' : 'پاسخ به این سوال'}
                  </button>
                )}
                {isStaff && answeringQaId === qa.id && (
                  <div className="mt-2 space-y-1.5">
                    <input
                      type="text"
                      value={qaAnswerText}
                      onChange={(e) => setQaAnswerText(e.target.value)}
                      placeholder="متن پاسخ..."
                      className="w-full rounded border border-[#D4A373]/25 bg-[#140E0B] px-2 py-1 text-xs text-[#F5EBE0] outline-none"
                    />
                    <div className="flex items-center justify-between">
                      <label className="flex items-center gap-1 text-[11px] text-[#B8A69B]">
                        <input
                          type="checkbox"
                          checked={qaPrivate}
                          onChange={(e) => setQaPrivate(e.target.checked)}
                          className="accent-[#D4A373]"
                        />
                        <span>پاسخ خصوصی</span>
                      </label>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            if (qaAnswerText.trim()) {
                              onAnswerQA(qa.id, qaAnswerText.trim(), qaPrivate);
                            }
                            setAnsweringQaId(null);
                          }}
                          className="rounded bg-[#D4A373] px-2.5 py-0.5 text-[11px] font-semibold text-[#140E0B]"
                        >
                          ارسال پاسخ
                        </button>
                        <button
                          type="button"
                          onClick={() => setAnsweringQaId(null)}
                          className="rounded bg-[#261B16] px-2 py-0.5 text-[11px] text-[#B8A69B]"
                        >
                          لغو
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!qaInput.trim()) return;
              onAskQA(qaInput.trim());
              setQaInput('');
            }}
            className="flex items-center gap-1.5 border-t border-[#D4A373]/15 bg-[#1C1410] p-2"
          >
            <input
              type="text"
              value={qaInput}
              onChange={(e) => setQaInput(e.target.value)}
              placeholder="سوال خود را برای مدرس بنویسید..."
              className="flex-1 rounded-lg border border-[#D4A373]/20 bg-[#140E0B] px-2.5 py-1.5 text-xs text-[#F5EBE0] outline-none focus:border-[#D4A373]"
            />
            <button
              type="submit"
              aria-label="ثبت سوال"
              className="rounded-lg bg-[#D4A373] p-2 text-[#140E0B] hover:bg-[#C68B59]"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Private recipient selector */}
          {tab === 'private' && (
            <div className="flex items-center gap-2 border-b border-[#D4A373]/12 bg-[#140E0B]/70 px-2.5 py-1.5 text-[11px]">
              <span className="text-[#B8A69B]">گیرنده:</span>
              <select
                aria-label="انتخاب گیرنده پیام خصوصی"
                value={recipientId || otherUsers[0]?.id || ''}
                onChange={(e) => setRecipientId(e.target.value)}
                className="flex-1 rounded border border-[#D4A373]/20 bg-[#1C1410] px-2 py-0.5 text-[#F5EBE0] outline-none"
              >
                {otherUsers.length === 0 ? (
                  <option value="">کاربر دیگری آنلاین نیست</option>
                ) : (
                  otherUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.role === 'host' ? 'مدرس' : u.role === 'presenter' ? 'ارائه‌دهنده' : 'دانش‌آموز'})
                    </option>
                  ))
                )}
              </select>
            </div>
          )}

          {/* Messages List */}
          <div className="flex-1 space-y-2 overflow-y-auto p-2.5">
            {filteredMessages.map((m) => {
              const isHostMsg = m.senderRole === 'host' || m.senderRole === 'presenter';
              return (
                <div
                  key={m.id}
                  className={`group rounded-lg px-2.5 py-2 text-xs ${
                    m.senderId === selfUser.id
                      ? 'bg-[#261B16]/90 border border-[#D4A373]/20'
                      : 'bg-[#1C1410]/85 border border-[#D4A373]/10'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <div className="flex items-center gap-1.5">
                      <span className={`font-semibold ${isHostMsg ? 'text-[#D4A373]' : 'text-[#F5EBE0]'}`}>
                        {m.senderName}
                      </span>
                      {isHostMsg && <span className="text-[#C68B59]">· مدرس</span>}
                      {m.channel === 'private' && m.recipientName && (
                        <span className="text-[#B8A69B]">← {m.recipientName}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="tabular-nums text-[#B8A69B]">
                        {new Date(m.timestamp).toLocaleTimeString('fa-IR', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                      {!m.deleted && (
                        <button
                          type="button"
                          onClick={() => setReplyTo(m)}
                          title="پاسخ به پیام"
                          aria-label="پاسخ به پیام"
                          className="opacity-0 transition-opacity group-hover:opacity-100 text-[#B8A69B] hover:text-[#D4A373]"
                        >
                          <Reply className="h-3 w-3" />
                        </button>
                      )}
                      {isStaff && !m.deleted && m.channel === 'public' && (
                        <>
                          <button
                            type="button"
                            onClick={() => onPinMessage(m.id)}
                            title="سنجاق کردن پیام"
                            aria-label="سنجاق کردن پیام"
                            className="opacity-0 transition-opacity group-hover:opacity-100 text-[#B8A69B] hover:text-[#D4A373]"
                          >
                            <Pin className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteMessage(m.id)}
                            title="حذف پیام"
                            aria-label="حذف پیام"
                            className="opacity-0 transition-opacity group-hover:opacity-100 text-[#B8A69B] hover:text-[#B54848]"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {m.replyToPreview && (
                    <div className="mt-1 rounded bg-[#140E0B]/80 px-2 py-0.5 text-[10px] text-[#B8A69B]">
                      پاسخ به: {m.replyToPreview}
                    </div>
                  )}

                  <p className={`mt-1 leading-5 ${m.deleted ? 'italic text-[#B8A69B]' : 'text-[#F5EBE0]'}`}>
                    {renderFormattedMessage(m.text)}
                  </p>

                  {m.imageUrl && (
                    <img
                      src={m.imageUrl}
                      alt="تصویر پیوست‌شده در چت"
                      referrerPolicy="no-referrer"
                      className="mt-2 max-h-40 rounded-lg border border-[#D4A373]/20 object-contain"
                    />
                  )}
                </div>
              );
            })}
          </div>

          {/* Reply preview strip */}
          {replyTo && (
            <div className="flex items-center justify-between border-t border-[#D4A373]/15 bg-[#261B16] px-2.5 py-1 text-[10px] text-[#B8A69B]">
              <span className="truncate">پاسخ به {replyTo.senderName}: {replyTo.text}</span>
              <button type="button" onClick={() => setReplyTo(null)} aria-label="لغو پاسخ">
                <X className="h-3 w-3" />
              </button>
            </div>
          )}

          {/* Input Bar */}
          <form
            onSubmit={handleSend}
            className="flex items-center gap-1.5 border-t border-[#D4A373]/15 bg-[#1C1410] p-2"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={(e) => void handleImagePick(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploadingImg || (settings.chatMuted && !isStaff)}
              onClick={() => fileInputRef.current?.click()}
              aria-label="ارسال تصویر در چت"
              title="ارسال تصویر"
              className="rounded-lg p-1.5 text-[#B8A69B] hover:bg-[#261B16] hover:text-[#D4A373] disabled:opacity-40"
            >
              <ImageIcon className="h-4 w-4" />
            </button>
            <input
              type="text"
              disabled={settings.chatMuted && !isStaff}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                settings.chatMuted && !isStaff
                  ? 'چت عمومی قفل است'
                  : 'پیام، `کد`، $فرمول$ یا @منشن...'
              }
              className="flex-1 rounded-lg border border-[#D4A373]/20 bg-[#140E0B] px-2.5 py-1.5 text-xs text-[#F5EBE0] outline-none focus:border-[#D4A373] disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={settings.chatMuted && !isStaff}
              aria-label="ارسال پیام"
              className="rounded-lg bg-[#D4A373] p-2 text-[#140E0B] hover:bg-[#C68B59] disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
