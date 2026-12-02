import React from 'react';
import { Download, FileText } from 'lucide-react';
import type { RoomUser } from '../../shared/types';

interface NotesPodProps {
  selfUser: RoomUser;
  content: string;
  allowAllEdit: boolean;
  onChange: (text: string) => void;
  onToggleAllowAll: (allow: boolean) => void;
}

export const NotesPod: React.FC<NotesPodProps> = ({
  selfUser,
  content,
  allowAllEdit,
  onChange,
  onToggleAllowAll,
}) => {
  const isStaff = selfUser.role === 'host' || selfUser.role === 'presenter';
  const canEdit = isStaff || allowAllEdit;

  const exportNotes = (ext: 'md' | 'txt') => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `b2connect-notes.${ext}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  return (
    <div className="flex h-full w-full flex-col bg-[#16100D]">
      <div className="flex items-center justify-between gap-2 border-b border-[#D4A373]/15 bg-[#1C1410]/90 px-2.5 py-1.5 text-[11px]">
        <div className="flex items-center gap-2">
          <FileText className="h-3.5 w-3.5 text-[#D4A373]" />
          {isStaff ? (
            <label className="flex cursor-pointer items-center gap-1.5 text-[#B8A69B]">
              <input
                type="checkbox"
                checked={allowAllEdit}
                onChange={(e) => onToggleAllowAll(e.target.checked)}
                className="accent-[#D4A373]"
              />
              <span>ویرایش همزمان برای همه</span>
            </label>
          ) : (
            <span className="text-[#B8A69B]">{canEdit ? 'قابل ویرایش' : 'فقط خواندنی'}</span>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => exportNotes('md')}
            className="flex items-center gap-1 rounded bg-[#261B16] px-2 py-0.5 text-[#D4A373] hover:bg-[#D4A373] hover:text-[#140E0B]"
          >
            <Download className="h-3 w-3" />
            <span>MD</span>
          </button>
          <button
            type="button"
            onClick={() => exportNotes('txt')}
            className="rounded bg-[#261B16] px-2 py-0.5 text-[#B8A69B] hover:text-[#F5EBE0]"
          >
            TXT
          </button>
        </div>
      </div>

      <textarea
        value={content}
        readOnly={!canEdit}
        onChange={(e) => onChange(e.target.value)}
        placeholder="نکات کلیدی جلسه را اینجا بنویسید..."
        className="min-h-0 flex-1 resize-none bg-transparent p-3 text-xs leading-6 text-[#F5EBE0] outline-none placeholder:text-[#B8A69B]/50"
      />
    </div>
  );
};
