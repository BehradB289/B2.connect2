import React, { useState } from 'react';
import { Bookmark, EyeOff, Send, X } from 'lucide-react';
import type { ChapterBookmark, ChatMessage } from '../shared/types';

interface PresenterOnlyAreaProps {
  presenterChat: ChatMessage[];
  presenterNotes: string;
  bookmarks: ChapterBookmark[];
  onSendPresenterChat: (text: string) => void;
  onUpdatePresenterNotes: (text: string) => void;
  onAddBookmark: (label: string) => void;
  onClose: () => void;
}

export const PresenterOnlyArea: React.FC<PresenterOnlyAreaProps> = ({
  presenterChat,
  presenterNotes,
  bookmarks,
  onSendPresenterChat,
  onUpdatePresenterNotes,
  onAddBookmark,
  onClose,
}) => {
  const [chatInput, setChatInput] = useState('');
  const [bmInput, setBmInput] = useState('');

  return (
    <aside
      aria-label="ناحیه پشت‌صحنه مدرس"
      className="mocha-panel z-30 flex h-full w-72 shrink-0 flex-col border-r border-[#D4A373]/25 bg-[#19110D]/95"
    >
      <div className="flex items-center justify-between border-b border-[#D4A373]/20 px-3 py-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#D4A373]">
          <EyeOff className="h-3.5 w-3.5" />
          <span>پشت‌صحنه مدرس (محرمانه)</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="بستن پشت‌صحنه مدرس"
          className="rounded p-1 text-[#B8A69B] hover:text-[#F5EBE0]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Private Teaching Notes */}
      <div className="flex flex-col border-b border-[#D4A373]/15 p-2.5">
        <span className="mb-1 text-[11px] font-medium text-[#B8A69B]">
          یادداشت‌های خصوصی تدریس
        </span>
        <textarea
          value={presenterNotes}
          onChange={(e) => onUpdatePresenterNotes(e.target.value)}
          rows={4}
          className="resize-none rounded-lg border border-[#D4A373]/15 bg-[#140E0B] p-2 text-xs leading-5 text-[#F5EBE0] outline-none focus:border-[#D4A373]"
        />
      </div>

      {/* Chapter Bookmarks */}
      <div className="border-b border-[#D4A373]/15 p-2.5">
        <div className="mb-1.5 flex items-center gap-1 text-[11px] font-medium text-[#B8A69B]">
          <Bookmark className="h-3 w-3 text-[#D4A373]" />
          <span>بوک‌مارک‌های زمانی کلاس ({bookmarks.length})</span>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!bmInput.trim()) return;
            onAddBookmark(bmInput.trim());
            setBmInput('');
          }}
          className="flex gap-1"
        >
          <input
            type="text"
            value={bmInput}
            onChange={(e) => setBmInput(e.target.value)}
            placeholder="عنوان لحظه مهم..."
            className="flex-1 rounded border border-[#D4A373]/20 bg-[#140E0B] px-2 py-1 text-[11px] text-[#F5EBE0]"
          />
          <button
            type="submit"
            className="rounded bg-[#D4A373] px-2 py-1 text-[11px] font-semibold text-[#140E0B]"
          >
            ثبت
          </button>
        </form>
        {bookmarks.length > 0 && (
          <div className="mt-1.5 max-h-24 space-y-1 overflow-y-auto text-[11px]">
            {bookmarks.map((b) => (
              <div
                key={b.id}
                className="flex items-center justify-between rounded bg-[#140E0B] px-2 py-1"
              >
                <span className="truncate text-[#F5EBE0]">{b.label}</span>
                <span className="font-mono text-[10px] tabular-nums text-[#D4A373]">
                  {Math.floor(b.offsetSec / 60)}:{String(b.offsetSec % 60).padStart(2, '0')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Private Staff Chat */}
      <div className="flex min-h-0 flex-1 flex-col p-2.5">
        <span className="mb-1.5 text-[11px] font-medium text-[#B8A69B]">چت محرمانه اساتید</span>
        <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto rounded-lg bg-[#140E0B] p-2">
          {presenterChat.length === 0 ? (
            <p className="text-[11px] text-[#B8A69B]/70">پیام‌های این بخش برای دانش‌آموزان مخفی است.</p>
          ) : (
            presenterChat.map((m) => (
              <div key={m.id} className="text-xs">
                <span className="font-semibold text-[#D4A373]">{m.senderName}: </span>
                <span className="text-[#F5EBE0]">{m.text}</span>
              </div>
            ))
          )}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!chatInput.trim()) return;
            onSendPresenterChat(chatInput.trim());
            setChatInput('');
          }}
          className="mt-2 flex gap-1"
        >
          <input
            type="text"
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            placeholder="پیام محرمانه..."
            className="flex-1 rounded border border-[#D4A373]/20 bg-[#140E0B] px-2 py-1 text-xs text-[#F5EBE0]"
          />
          <button
            type="submit"
            aria-label="ارسال پیام محرمانه"
            className="rounded bg-[#D4A373] p-1.5 text-[#140E0B]"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </form>
      </div>
    </aside>
  );
};
