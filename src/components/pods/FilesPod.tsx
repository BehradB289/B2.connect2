import React, { useRef, useState } from 'react';
import { Download, FileText, Presentation, Upload } from 'lucide-react';
import type { RoomUser, SharedFile } from '../../shared/types';

interface FilesPodProps {
  selfUser: RoomUser;
  files: SharedFile[];
  roomId: string;
  token: string;
  onPresentSlide: (url: string, name: string) => void;
}

export const FilesPod: React.FC<FilesPodProps> = ({
  selfUser,
  files,
  roomId,
  token,
  onPresentSlide,
}) => {
  const isStaff = selfUser.role === 'host' || selfUser.role === 'presenter';
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setUploading(true);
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
          purpose: 'file_pod',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'خطا در بارگذاری فایل.');
      }
    } catch {
      setError('ارسال فایل ناموفق بود.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  return (
    <div className="flex h-full w-full flex-col bg-[#16100D] p-2.5">
      {isStaff && (
        <div className="mb-2 flex items-center justify-between gap-2 border-b border-[#D4A373]/15 pb-2">
          <span className="text-[11px] text-[#B8A69B]">کتابخانه محتوا (PDF, PNG, JPG, ZIP تا ۵MB)</span>
          <input ref={inputRef} type="file" onChange={(e) => void handleUpload(e)} className="hidden" />
          <button
            type="button"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
            className="flex items-center gap-1 rounded bg-[#D4A373] px-2.5 py-1 text-[11px] font-semibold text-[#140E0B] hover:bg-[#C68B59] disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>{uploading ? 'در حال آپلود...' : 'آپلود جزوه'}</span>
          </button>
        </div>
      )}

      {error && (
        <div className="mb-2 rounded border border-[#B54848]/40 bg-[#B54848]/15 px-2.5 py-1.5 text-[11px] text-[#F5EBE0]">
          {error}
        </div>
      )}

      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto">
        {files.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center text-xs text-[#B8A69B]">
            <FileText className="mb-2 h-6 w-6 text-[#8C5A3C]" />
            <p>هنوز جزوه یا فایلی در این جلسه به اشتراک گذاشته نشده است.</p>
          </div>
        ) : (
          files.map((f) => (
            <div
              key={f.id}
              className="flex items-center justify-between gap-2 rounded-lg border border-[#D4A373]/12 bg-[#1C1410] px-2.5 py-2 text-xs"
            >
              <div className="min-w-0">
                <div className="truncate font-medium text-[#F5EBE0]">{f.name}</div>
                <div className="text-[10px] text-[#B8A69B] tabular-nums">
                  {(f.size / 1024).toFixed(0)} KB · توسط {f.uploadedBy}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {isStaff && f.isSlideCapable && (
                  <button
                    type="button"
                    onClick={() => onPresentSlide(f.url, f.name)}
                    title="نمایش روی تخته سفید و اسلاید"
                    className="flex items-center gap-1 rounded bg-[#D4A373]/20 px-2 py-1 text-[10px] text-[#D4A373] hover:bg-[#D4A373] hover:text-[#140E0B]"
                  >
                    <Presentation className="h-3 w-3" />
                    <span>نمایش</span>
                  </button>
                )}
                <a
                  href={f.url}
                  download={f.name}
                  className="rounded bg-[#261B16] p-1.5 text-[#F5EBE0] hover:bg-[#6B9080] hover:text-[#140E0B]"
                  aria-label={`دانلود ${f.name}`}
                >
                  <Download className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
