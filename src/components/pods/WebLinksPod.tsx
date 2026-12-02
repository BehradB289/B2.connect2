import React, { useState } from 'react';
import { ExternalLink, Globe, Plus, Trash2 } from 'lucide-react';
import type { RoomUser, WebLinkItem } from '../../shared/types';

interface WebLinksPodProps {
  selfUser: RoomUser;
  links: WebLinkItem[];
  onAddLink: (title: string, url: string) => void;
  onRemoveLink: (linkId: string) => void;
  onBrowseAll: (title: string, url: string) => void;
}

export const WebLinksPod: React.FC<WebLinksPodProps> = ({
  selfUser,
  links,
  onAddLink,
  onRemoveLink,
  onBrowseAll,
}) => {
  const isStaff = selfUser.role === 'host' || selfUser.role === 'presenter';
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    onAddLink(title.trim() || url.trim(), url.trim());
    setTitle('');
    setUrl('');
  };

  return (
    <div className="flex h-full w-full flex-col bg-[#16100D] p-2.5">
      {isStaff && (
        <form onSubmit={handleSubmit} className="mb-2 space-y-1.5 border-b border-[#D4A373]/15 pb-2">
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="عنوان لینک"
              className="rounded border border-[#D4A373]/20 bg-[#140E0B] px-2 py-1 text-xs text-[#F5EBE0] outline-none"
            />
            <input
              type="url"
              dir="ltr"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com"
              className="rounded border border-[#D4A373]/20 bg-[#140E0B] px-2 py-1 font-mono text-xs text-[#F5EBE0] outline-none"
            />
          </div>
          <button
            type="submit"
            className="flex w-full items-center justify-center gap-1 rounded bg-[#D4A373] py-1 text-[11px] font-semibold text-[#140E0B] hover:bg-[#C68B59]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>افزودن لینک امن (HTTP/HTTPS)</span>
          </button>
        </form>
      )}

      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto">
        {links.map((lnk) => (
          <div
            key={lnk.id}
            className="flex items-center justify-between gap-2 rounded-lg border border-[#D4A373]/12 bg-[#1C1410] px-2.5 py-2 text-xs"
          >
            <div className="min-w-0">
              <a
                href={lnk.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 truncate font-medium text-[#D4A373] hover:underline"
              >
                <Globe className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{lnk.title}</span>
              </a>
              <div dir="ltr" className="truncate font-mono text-[10px] text-[#B8A69B]">
                {lnk.url}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {isStaff && (
                <button
                  type="button"
                  onClick={() => onBrowseAll(lnk.title, lnk.url)}
                  title="پیشنهاد باز کردن لینک برای تمام دانش‌آموزان"
                  className="flex items-center gap-1 rounded bg-[#261B16] px-2 py-1 text-[10px] text-[#F5EBE0] hover:bg-[#D4A373] hover:text-[#140E0B]"
                >
                  <ExternalLink className="h-3 w-3" />
                  <span>برای همه</span>
                </button>
              )}
              {isStaff && (
                <button
                  type="button"
                  onClick={() => onRemoveLink(lnk.id)}
                  aria-label={`حذف لینک ${lnk.title}`}
                  className="rounded p-1 text-[#B8A69B] hover:text-[#B54848]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
