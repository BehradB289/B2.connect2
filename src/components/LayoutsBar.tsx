import React, { useState } from 'react';
import {
  CheckSquare,
  EyeOff,
  LayoutGrid,
  Lock,
  MessageSquare,
  Plus,
  Presentation,
  Unlock,
  Users,
} from 'lucide-react';
import type { LayoutPreset } from '../shared/types';

interface LayoutsBarProps {
  layouts: LayoutPreset[];
  activeLayoutId: string;
  canManage: boolean;
  layoutLocked: boolean;
  presenterAreaOpen: boolean;
  onSelectLayout: (layoutId: string) => void;
  onCreateLayout: (name: string) => void;
  onToggleLockLayout: () => void;
  onTogglePresenterArea: () => void;
}

function getLayoutIcon(id: string) {
  switch (id) {
    case 'sharing':
      return Presentation;
    case 'discussion':
      return MessageSquare;
    case 'collaboration':
      return Users;
    case 'quiz':
      return CheckSquare;
    default:
      return LayoutGrid;
  }
}

export const LayoutsBar: React.FC<LayoutsBarProps> = ({
  layouts,
  activeLayoutId,
  canManage,
  layoutLocked,
  presenterAreaOpen,
  onSelectLayout,
  onCreateLayout,
  onToggleLockLayout,
  onTogglePresenterArea,
}) => {
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');

  const submitNew = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    onCreateLayout(newName.trim());
    setNewName('');
    setCreating(false);
  };

  return (
    <aside
      aria-label="نوار چیدمان‌های کلاس"
      className="mocha-panel hidden w-[74px] shrink-0 flex-col items-center justify-between border-l border-[#D4A373]/15 py-3 md:flex"
    >
      <div className="flex w-full flex-col items-center gap-1.5 px-1.5">
        <span className="mb-1 text-[10px] font-medium text-[#B8A69B]">چیدمان‌ها</span>
        {layouts.map((layout) => {
          const Icon = getLayoutIcon(layout.id);
          const active = layout.id === activeLayoutId;
          return (
            <button
              key={layout.id}
              type="button"
              disabled={!canManage}
              onClick={() => onSelectLayout(layout.id)}
              title={canManage ? `چیدمان ${layout.name}` : `چیدمان فعال: ${layout.name}`}
              className={`flex w-full flex-col items-center justify-center gap-1 rounded-lg px-1 py-2 text-[11px] font-medium transition-colors ${
                active
                  ? 'border border-[#D4A373]/40 bg-[#D4A373]/20 text-[#F5EBE0]'
                  : 'border border-transparent text-[#B8A69B] hover:bg-[#261B16] hover:text-[#F5EBE0]'
              } ${!canManage ? 'cursor-default opacity-80' : ''}`}
            >
              <Icon className={`h-4 w-4 ${active ? 'text-[#D4A373]' : 'text-[#B8A69B]'}`} />
              <span className="max-w-full truncate">{layout.name}</span>
            </button>
          );
        })}

        {canManage && !creating && (
          <button
            type="button"
            onClick={() => setCreating(true)}
            aria-label="ساخت چیدمان سفارشی جدید"
            title="ذخیره چیدمان فعلی به عنوان چیدمان جدید"
            className="mt-1 flex w-full flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-[#D4A373]/25 py-2 text-[10px] text-[#B8A69B] hover:border-[#D4A373]/60 hover:text-[#F5EBE0]"
          >
            <Plus className="h-3.5 w-3.5 text-[#D4A373]" />
            <span>جدید</span>
          </button>
        )}

        {canManage && creating && (
          <form onSubmit={submitNew} className="mt-1 flex w-full flex-col gap-1">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="نام..."
              maxLength={18}
              autoFocus
              className="w-full rounded border border-[#D4A373]/30 bg-[#140E0B] px-1.5 py-1 text-[10px] text-[#F5EBE0] outline-none"
            />
            <div className="flex gap-1">
              <button
                type="submit"
                className="flex-1 rounded bg-[#D4A373] py-0.5 text-[10px] font-semibold text-[#140E0B]"
              >
                ثبت
              </button>
              <button
                type="button"
                onClick={() => setCreating(false)}
                className="flex-1 rounded bg-[#261B16] py-0.5 text-[10px] text-[#B8A69B]"
              >
                لغو
              </button>
            </div>
          </form>
        )}
      </div>

      {canManage && (
        <div className="flex w-full flex-col items-center gap-2 border-t border-[#D4A373]/15 px-1.5 pt-3">
          <button
            type="button"
            onClick={onTogglePresenterArea}
            aria-pressed={presenterAreaOpen}
            title="ناحیه پشت‌صحنه مدرس (فقط برای اساتید)"
            className={`flex w-full flex-col items-center gap-1 rounded-lg px-1 py-2 text-[10px] transition-colors ${
              presenterAreaOpen
                ? 'bg-[#8C5A3C]/40 text-[#F5EBE0]'
                : 'text-[#B8A69B] hover:bg-[#261B16] hover:text-[#F5EBE0]'
            }`}
          >
            <EyeOff className="h-4 w-4 text-[#D4A373]" />
            <span className="truncate">پشت‌صحنه</span>
          </button>

          <button
            type="button"
            onClick={onToggleLockLayout}
            aria-pressed={layoutLocked}
            title={layoutLocked ? 'باز کردن قفل چیدمان' : 'قفل کردن چیدمان پادها'}
            className={`flex w-full flex-col items-center gap-1 rounded-lg px-1 py-2 text-[10px] transition-colors ${
              layoutLocked
                ? 'bg-[#E09F3E]/20 text-[#E09F3E]'
                : 'text-[#B8A69B] hover:bg-[#261B16] hover:text-[#F5EBE0]'
            }`}
          >
            {layoutLocked ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
            <span>{layoutLocked ? 'قفل است' : 'قفل چیدمان'}</span>
          </button>
        </div>
      )}
    </aside>
  );
};
