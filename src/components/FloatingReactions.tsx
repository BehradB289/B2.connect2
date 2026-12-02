import React from 'react';
import { Award, CheckCircle2, Coffee, Heart, HelpCircle, Sparkles } from 'lucide-react';
import type { ReactionEvent } from '../shared/types';

const REACTION_META: Record<
  ReactionEvent['kind'],
  { label: string; icon: React.ComponentType<{ className?: string }>; color: string }
> = {
  applause: { label: 'تشویق', icon: Award, color: '#D4A373' },
  heart: { label: 'عالی', icon: Heart, color: '#C68B59' },
  spark: { label: 'ایده درخشان', icon: Sparkles, color: '#E09F3E' },
  check: { label: 'متوجه شدم', icon: CheckCircle2, color: '#6B9080' },
  question: { label: 'سوال دارم', icon: HelpCircle, color: '#D4A373' },
  coffee: { label: 'وقت استراحت', icon: Coffee, color: '#B8A69B' },
};

export const FloatingReactions: React.FC<{ reactions: ReactionEvent[] }> = ({ reactions }) => {
  if (reactions.length === 0) return null;
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-20 left-6 z-40 flex flex-col gap-2"
    >
      {reactions.map((rx) => {
        const meta = REACTION_META[rx.kind] ?? REACTION_META.applause;
        const Icon = meta.icon;
        return (
          <div
            key={rx.id}
            className="animate-float-reaction mocha-glass flex items-center gap-2 rounded-lg px-3 py-1.5 shadow-lg"
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span className="text-xs font-medium text-[#F5EBE0]">{rx.userName}</span>
            <span className="text-[11px] text-[#B8A69B]">{meta.label}</span>
          </div>
        );
      })}
    </div>
  );
};
