import React, { useEffect, useRef, useState } from 'react';
import { Download, Eye, Paperclip, Printer, Upload } from 'lucide-react';
import { MONTH_LABELS, MonthKey, PkpEvidence } from '../types/pkp';

interface EvidenceActionMenuProps {
  month: MonthKey;
  evidences: PkpEvidence[];
  variant?: 'compact' | 'button';
  onQuickUpload: (files: FileList) => void;
  onOpenManager: (initialMode: 'upload' | 'view') => void;
  onDownload: (ev: PkpEvidence) => void;
  onPrint: (ev: PkpEvidence) => void;
}

export const EvidenceActionMenu: React.FC<EvidenceActionMenuProps> = ({
  month,
  evidences,
  variant = 'button',
  onQuickUpload,
  onOpenManager,
  onDownload,
  onPrint,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const count = evidences.length;
  const latestEvidence = evidences[0] ?? null;

  return (
    <div ref={containerRef} className="relative inline-block">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx,.csv,.txt"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onQuickUpload(e.target.files);
          }
          e.target.value = '';
          setOpen(false);
        }}
      />

      {variant === 'compact' ? (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          title={`Menu Bukti Dukung ${MONTH_LABELS[month]} (${count} berkas)`}
          className={`mt-1 w-14 px-1 py-0.5 text-[10px] font-mono-num rounded border transition-colors inline-flex items-center justify-center gap-1 cursor-pointer ${
            count > 0
              ? 'bg-teal-50 border-teal-300 text-teal-800 font-semibold hover:bg-teal-100'
              : 'bg-slate-50 border-slate-200 text-slate-500 hover:text-slate-800 hover:border-slate-300'
          }`}
        >
          <Paperclip className="w-2.5 h-2.5 shrink-0" />
          <span>{count > 0 ? count : 'Bukti'}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
            count > 0
              ? 'bg-teal-50 border-teal-300 text-teal-900 hover:bg-teal-100'
              : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Paperclip className="w-3.5 h-3.5" />
          <span>{count > 0 ? `Bukti Dukung (${count})` : 'Bukti Dukung'}</span>
        </button>
      )}

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-1.5 w-52 bg-white border border-slate-200 rounded-lg shadow-lg py-1 z-40 text-left"
        >
          <div className="px-3 py-1.5 border-b border-slate-100 text-[11px] font-medium text-slate-500 flex items-center justify-between">
            <span>Bukti · {MONTH_LABELS[month]}</span>
            <span className="font-mono-num">{count} berkas</span>
          </div>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              fileInputRef.current?.click();
            }}
            className="w-full px-3 py-2 text-xs text-slate-800 hover:bg-teal-50 hover:text-teal-900 flex items-center gap-2.5 transition-colors cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-teal-700" />
            <span>Upload Bukti Dukung</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onOpenManager(count > 0 ? 'view' : 'upload');
            }}
            disabled={count === 0}
            className="w-full px-3 py-2 text-xs text-slate-800 hover:bg-teal-50 hover:text-teal-900 disabled:text-slate-400 disabled:hover:bg-transparent flex items-center gap-2.5 transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <Eye className="w-3.5 h-3.5 text-slate-600" />
            <span>View Bukti Dukung</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              if (count === 1 && latestEvidence) {
                onDownload(latestEvidence);
              } else if (count > 1) {
                onOpenManager('view');
              }
            }}
            disabled={count === 0}
            className="w-full px-3 py-2 text-xs text-slate-800 hover:bg-teal-50 hover:text-teal-900 disabled:text-slate-400 disabled:hover:bg-transparent flex items-center gap-2.5 transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <Download className="w-3.5 h-3.5 text-slate-600" />
            <span>Download Bukti Dukung</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              if (count === 1 && latestEvidence) {
                onPrint(latestEvidence);
              } else if (count > 1) {
                onOpenManager('view');
              }
            }}
            disabled={count === 0}
            className="w-full px-3 py-2 text-xs text-slate-800 hover:bg-teal-50 hover:text-teal-900 disabled:text-slate-400 disabled:hover:bg-transparent flex items-center gap-2.5 transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <Printer className="w-3.5 h-3.5 text-slate-600" />
            <span>Print Bukti Dukung</span>
          </button>

          <div className="mt-1 pt-1 border-t border-slate-100">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenManager('upload');
              }}
              className="w-full px-3 py-1.5 text-[11px] font-medium text-teal-700 hover:bg-slate-50 text-left cursor-pointer"
            >
              Kelola Semua & Tautan...
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
