import React, { useEffect, useState } from 'react';
import { BarChart3, CheckCircle2, Clock, Eye, EyeOff, Plus, Send, Trash2 } from 'lucide-react';
import type { PollItem, PollType, RoomUser } from '../../shared/types';

interface PollQuizPodProps {
  selfUser: RoomUser;
  polls: PollItem[];
  activePollId: string | null;
  onCreatePoll: (payload: {
    question: string;
    pollType: PollType;
    isQuiz: boolean;
    options: Array<{ text: string; isCorrect: boolean }>;
    durationSec: number | null;
    broadcastResults: boolean;
  }) => void;
  onVote: (pollId: string, answers: string[]) => void;
  onUpdatePoll: (
    pollId: string,
    patch: { broadcastResults?: boolean; isOpen?: boolean; select?: boolean }
  ) => void;
}

export const PollQuizPod: React.FC<PollQuizPodProps> = ({
  selfUser,
  polls,
  activePollId,
  onCreatePoll,
  onVote,
  onUpdatePoll,
}) => {
  const isStaff = selfUser.role === 'host' || selfUser.role === 'presenter';
  const [creating, setCreating] = useState(polls.length === 0 && isStaff);
  const [question, setQuestion] = useState('');
  const [pollType, setPollType] = useState<PollType>('single');
  const [isQuiz, setIsQuiz] = useState(false);
  const [durationSec, setDurationSec] = useState<number>(0);
  const [options, setOptions] = useState([
    { text: 'گزینه اول', isCorrect: true },
    { text: 'گزینه دوم', isCorrect: false },
  ]);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [shortAnswer, setShortAnswer] = useState('');
  const [now, setNow] = useState(Date.now());

  const activePoll = polls.find((p) => p.id === activePollId) ?? polls[0] ?? null;

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    if (activePoll) {
      const existing = activePoll.votes[selfUser.id] ?? [];
      setSelectedIds(existing);
      if (activePoll.type === 'short') setShortAnswer(existing[0] ?? '');
    }
  }, [activePoll?.id, selfUser.id]);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;
    const validOpts = options.filter((o) => o.text.trim().length > 0);
    if (pollType !== 'short' && validOpts.length < 2) return;
    onCreatePoll({
      question: question.trim(),
      pollType,
      isQuiz,
      options: validOpts,
      durationSec: durationSec > 0 ? durationSec : null,
      broadcastResults: false,
    });
    setQuestion('');
    setCreating(false);
  };

  const handleVoteSubmit = () => {
    if (!activePoll) return;
    if (activePoll.type === 'short') {
      if (shortAnswer.trim()) onVote(activePoll.id, [shortAnswer.trim()]);
    } else if (selectedIds.length > 0) {
      onVote(activePoll.id, selectedIds);
    }
  };

  const toggleOption = (id: string) => {
    if (!activePoll) return;
    if (activePoll.type === 'single') {
      setSelectedIds([id]);
    } else {
      setSelectedIds((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      );
    }
  };

  const remainingSec =
    activePoll?.endsAt && activePoll.isOpen
      ? Math.max(0, Math.ceil((activePoll.endsAt - now) / 1000))
      : null;

  const totalVotes = activePoll ? Object.keys(activePoll.votes).length : 0;
  const myVote = activePoll?.votes[selfUser.id];
  const canSeeResults = Boolean(activePoll && (isStaff || activePoll.broadcastResults));

  const myQuizCorrect =
    activePoll?.isQuiz &&
    myVote &&
    activePoll.options
      .filter((o) => o.isCorrect)
      .every((o) => myVote.includes(o.id)) &&
    myVote.every((id) => activePoll.options.find((o) => o.id === id)?.isCorrect);

  return (
    <div className="flex h-full w-full flex-col bg-[#16100D] p-3">
      {/* Header controls */}
      <div className="mb-2 flex items-center justify-between gap-2 border-b border-[#D4A373]/15 pb-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F5EBE0]">
          <BarChart3 className="h-4 w-4 text-[#D4A373]" />
          <span>{creating ? 'طراحی نظرسنجی / آزمونک جدید' : 'نظرسنجی زنده'}</span>
        </div>
        {isStaff && (
          <button
            type="button"
            onClick={() => setCreating((c) => !c)}
            className="flex items-center gap-1 rounded bg-[#D4A373]/20 px-2.5 py-1 text-[11px] font-medium text-[#D4A373] hover:bg-[#D4A373] hover:text-[#140E0B]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{creating ? 'بازگشت به نتایج' : 'نظرسنجی جدید'}</span>
          </button>
        )}
      </div>

      {creating && isStaff ? (
        <form onSubmit={handleCreate} className="flex-1 space-y-2.5 overflow-y-auto text-xs">
          <div>
            <label className="mb-1 block text-[11px] text-[#B8A69B]">صورت سوال</label>
            <input
              type="text"
              required
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="مثلاً: کدام پروتکل برای ارتباط صوتی کم‌تاخیر استفاده می‌شود؟"
              className="w-full rounded-lg border border-[#D4A373]/20 bg-[#140E0B] px-3 py-2 text-xs text-[#F5EBE0] outline-none focus:border-[#D4A373]"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <select
              aria-label="نوع سوال"
              value={pollType}
              onChange={(e) => setPollType(e.target.value as PollType)}
              className="rounded-lg border border-[#D4A373]/20 bg-[#140E0B] px-2.5 py-1.5 text-xs text-[#F5EBE0]"
            >
              <option value="single">چهارگزینه‌ای (تک‌انتخابی)</option>
              <option value="multiple">چندانتخابی</option>
              <option value="short">تشریحی کوتاه</option>
            </select>

            <input
              type="number"
              min={0}
              max={600}
              value={durationSec}
              onChange={(e) => setDurationSec(Number(e.target.value))}
              placeholder="زمان آزمون (ثانیه، ۰ = نامحدود)"
              aria-label="زمان آزمون بر حسب ثانیه"
              className="rounded-lg border border-[#D4A373]/20 bg-[#140E0B] px-2.5 py-1.5 text-xs text-[#F5EBE0] tabular-nums"
            />
          </div>

          {pollType !== 'short' && (
            <>
              <label className="flex items-center gap-2 text-[11px] text-[#B8A69B]">
                <input
                  type="checkbox"
                  checked={isQuiz}
                  onChange={(e) => setIsQuiz(e.target.checked)}
                  className="accent-[#D4A373]"
                />
                <span>حالت آزمونک سریع (تعیین پاسخ صحیح و نمره‌دهی خودکار)</span>
              </label>

              <div className="space-y-1.5">
                {options.map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-1.5">
                    {isQuiz && (
                      <input
                        type="checkbox"
                        checked={opt.isCorrect}
                        onChange={(e) =>
                          setOptions((prev) =>
                            prev.map((o, i) => (i === idx ? { ...o, isCorrect: e.target.checked } : o))
                          )
                        }
                        title="گزینه صحیح"
                        className="accent-[#6B9080]"
                      />
                    )}
                    <input
                      type="text"
                      value={opt.text}
                      onChange={(e) =>
                        setOptions((prev) =>
                          prev.map((o, i) => (i === idx ? { ...o, text: e.target.value } : o))
                        )
                      }
                      className="flex-1 rounded border border-[#D4A373]/20 bg-[#140E0B] px-2.5 py-1.5 text-xs text-[#F5EBE0]"
                    />
                    {options.length > 2 && (
                      <button
                        type="button"
                        onClick={() => setOptions((prev) => prev.filter((_, i) => i !== idx))}
                        aria-label="حذف گزینه"
                        className="text-[#B8A69B] hover:text-[#B54848]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    setOptions((prev) => [...prev, { text: `گزینه ${prev.length + 1}`, isCorrect: false }])
                  }
                  className="text-[11px] text-[#D4A373] hover:underline"
                >
                  + افزودن گزینه جدید
                </button>
              </div>
            </>
          )}

          <button
            type="submit"
            className="w-full rounded-lg bg-[#D4A373] py-2 text-xs font-bold text-[#140E0B] hover:bg-[#C68B59]"
          >
            انتشار نظرسنجی در کلاس
          </button>
        </form>
      ) : activePoll ? (
        <div className="flex min-h-0 flex-1 flex-col justify-between overflow-y-auto">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#F5EBE0]">{activePoll.question}</h3>
              {remainingSec !== null && (
                <span className="flex shrink-0 items-center gap-1 font-mono text-xs tabular-nums text-[#E09F3E]">
                  <Clock className="h-3.5 w-3.5" />
                  {remainingSec}s
                </span>
              )}
            </div>

            {activePoll.type === 'short' ? (
              <div className="space-y-2">
                <input
                  type="text"
                  disabled={!activePoll.isOpen}
                  value={shortAnswer}
                  onChange={(e) => setShortAnswer(e.target.value)}
                  placeholder="پاسخ کوتاه خود را بنویسید..."
                  className="w-full rounded-lg border border-[#D4A373]/25 bg-[#140E0B] px-3 py-2 text-xs text-[#F5EBE0]"
                />
                {canSeeResults && (
                  <div className="space-y-1">
                    <div className="text-[11px] text-[#B8A69B]">پاسخ‌های ثبت‌شده ({totalVotes}):</div>
                    {Object.entries(activePoll.votes).map(([uid, ans]) => (
                      <div key={uid} className="rounded bg-[#1C1410] px-2.5 py-1.5 text-xs text-[#F5EBE0]">
                        {ans[0]}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                {activePoll.options.map((opt) => {
                  const count = Object.values(activePoll.votes).filter((arr) =>
                    arr.includes(opt.id)
                  ).length;
                  const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                  const checked = selectedIds.includes(opt.id);

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={!activePoll.isOpen}
                      onClick={() => toggleOption(opt.id)}
                      className={`relative w-full overflow-hidden rounded-lg border p-2.5 text-right text-xs transition-colors ${
                        checked
                          ? 'border-[#D4A373] bg-[#D4A373]/15 text-[#F5EBE0]'
                          : 'border-[#D4A373]/15 bg-[#1C1410] text-[#F5EBE0] hover:border-[#D4A373]/40'
                      }`}
                    >
                      {canSeeResults && (
                        <div
                          className="pointer-events-none absolute inset-y-0 right-0 bg-[#D4A373]/18 transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      )}
                      <div className="relative z-10 flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2">
                          <span
                            className={`h-3.5 w-3.5 rounded-full border ${
                              checked ? 'border-[#D4A373] bg-[#D4A373]' : 'border-[#B8A69B]/50'
                            }`}
                          />
                          <span>{opt.text}</span>
                          {activePoll.isQuiz && canSeeResults && opt.isCorrect && (
                            <CheckCircle2 className="h-3.5 w-3.5 text-[#6B9080]" />
                          )}
                        </span>
                        {canSeeResults && (
                          <span className="font-mono text-[11px] tabular-nums text-[#D4A373]">
                            {pct}% ({count})
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {activePoll.isOpen && (
              <button
                type="button"
                onClick={handleVoteSubmit}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#D4A373] py-2 text-xs font-bold text-[#140E0B] hover:bg-[#C68B59]"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{myVote ? 'به‌روزرسانی رای شما' : 'ثبت پاسخ'}</span>
              </button>
            )}

            {activePoll.isQuiz && myVote && (
              <div
                className={`rounded-lg px-3 py-2 text-xs ${
                  myQuizCorrect
                    ? 'bg-[#6B9080]/20 text-[#6B9080]'
                    : 'bg-[#E09F3E]/15 text-[#E09F3E]'
                }`}
              >
                {myQuizCorrect
                  ? 'نمره آزمونک: ۱۰۰٪ — پاسخ شما کاملاً صحیح بود.'
                  : 'پاسخ شما ثبت شد. پس از نمایش نتایج گزینه صحیح را بررسی کنید.'}
              </div>
            )}
          </div>

          {/* Host Broadcast & Close Controls */}
          {isStaff && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#D4A373]/15 pt-2.5 text-[11px]">
              <span className="tabular-nums text-[#B8A69B]">مجموع آرا: {totalVotes}</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onUpdatePoll(activePoll.id, { broadcastResults: !activePoll.broadcastResults })
                  }
                  className="flex items-center gap-1 rounded bg-[#261B16] px-2.5 py-1 text-[#F5EBE0] hover:bg-[#D4A373] hover:text-[#140E0B]"
                >
                  {activePoll.broadcastResults ? (
                    <EyeOff className="h-3.5 w-3.5" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" />
                  )}
                  <span>{activePoll.broadcastResults ? 'مخفی کردن نتایج' : 'نمایش نتایج به همه'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onUpdatePoll(activePoll.id, { isOpen: !activePoll.isOpen })}
                  className="rounded bg-[#8C5A3C]/50 px-2.5 py-1 text-[#F5EBE0] hover:bg-[#8C5A3C]"
                >
                  {activePoll.isOpen ? 'بستن نظرسنجی' : 'بازگشایی مجدد'}
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center text-center text-xs text-[#B8A69B]">
          <BarChart3 className="mb-2 h-7 w-7 text-[#8C5A3C]" />
          <p>در حال حاضر نظرسنجی فعالی وجود ندارد.</p>
        </div>
      )}
    </div>
  );
};
