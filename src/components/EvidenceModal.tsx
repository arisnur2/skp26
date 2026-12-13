import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  ExternalLink,
  Eye,
  FileText,
  Link2,
  Printer,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { formatFileSize, getEvidenceBlob } from '../services/evidenceStorage';
import { MONTH_LABELS, MonthKey, PkpEvidence, PkpIndicator } from '../types/pkp';

interface EvidenceModalProps {
  indicator: PkpIndicator;
  month: MonthKey;
  year: number;
  evidences: PkpEvidence[];
  initialMode: 'upload' | 'view';
  authToken?: string | null;
  onClose: () => void;
  onUploadFiles: (files: FileList, notes: string) => Promise<void>;
  onAddExternalLink: (title: string, url: string, notes: string) => Promise<void>;
  onDeleteEvidence: (ev: PkpEvidence) => Promise<void>;
  onDownloadEvidence: (ev: PkpEvidence) => void;
  onPrintEvidence: (ev: PkpEvidence) => void;
}

export const EvidenceModal: React.FC<EvidenceModalProps> = ({
  indicator,
  month,
  year,
  evidences,
  initialMode,
  authToken,
  onClose,
  onUploadFiles,
  onAddExternalLink,
  onDeleteEvidence,
  onDownloadEvidence,
  onPrintEvidence,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(
    evidences[0]?.id ?? null,
  );
  const [notes, setNotes] = useState('');
  const [linkTitle, setLinkTitle] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [showLinkForm, setShowLinkForm] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewText, setPreviewText] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (evidences.length === 0) {
      setSelectedId(null);
    } else if (!selectedId || !evidences.some((e) => e.id === selectedId)) {
      setSelectedId(evidences[0].id);
    }
  }, [evidences, selectedId]);

  const activeEvidence = evidences.find((e) => e.id === selectedId) ?? null;

  useEffect(() => {
    let revokedUrl: string | null = null;
    let cancelled = false;

    async function loadPreview() {
      setPreviewUrl(null);
      setPreviewText(null);
      if (!activeEvidence) return;

      setPreviewLoading(true);
      try {
        const blob = await getEvidenceBlob(activeEvidence.id, authToken);
        if (cancelled) return;
        if (!blob) {
          setPreviewLoading(false);
          return;
        }

        if (
          activeEvidence.mimeType.startsWith('text/') ||
          activeEvidence.fileName.toLowerCase().endsWith('.csv')
        ) {
          const txt = await blob.text();
          if (!cancelled) {
            setPreviewText(txt.slice(0, 30000));
          }
        } else {
          revokedUrl = URL.createObjectURL(blob);
          setPreviewUrl(revokedUrl);
        }
      } finally {
        if (!cancelled) {
          setPreviewLoading(false);
        }
      }
    }

    void loadPreview();

    return () => {
      cancelled = true;
      if (revokedUrl) {
        URL.revokeObjectURL(revokedUrl);
      }
    };
  }, [activeEvidence, authToken]);

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      await onUploadFiles(files, notes.trim());
      setNotes('');
    } finally {
      setUploading(false);
    }
  };

  const handleLinkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkUrl.trim()) return;
    setUploading(true);
    try {
      await onAddExternalLink(
        linkTitle.trim() || 'Tautan Bukti Dukung',
        linkUrl.trim(),
        notes.trim(),
      );
      setLinkTitle('');
      setLinkUrl('');
      setNotes('');
      setShowLinkForm(false);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
      <div className="w-full max-w-5xl max-h-[90vh] bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4 bg-slate-50">
          <div className="min-w-0">
            <p className="text-xs font-mono-num font-medium text-teal-800">
              Bab {indicator.subSectionCode} · No. {indicator.no} · {MONTH_LABELS[month]} {year}
            </p>
            <h2 className="mt-0.5 text-base font-semibold text-slate-900 truncate">
              Bukti Dukung: {indicator.kegiatan}
            </h2>
            <p className="text-xs text-slate-600 truncate">{indicator.indikatorKinerja}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal bukti dukung"
            className="p-2 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-200/70 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body Split */}
        <div className="flex-1 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          {/* Left: Upload & Evidence List */}
          <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-slate-200 p-5 overflow-y-auto space-y-5">
            {/* Upload Box */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-800">
                  {initialMode === 'upload' ? 'Unggah Berkas Baru' : 'Tambah Bukti Dukung'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowLinkForm((v) => !v)}
                  className="text-xs font-medium text-teal-700 hover:text-teal-900 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  {showLinkForm ? 'Unggah File' : 'Tambah Tautan'}
                </button>
              </div>

              <div>
                <label className="block text-[11px] text-slate-600 mb-1">
                  Catatan / Keterangan (opsional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Misal: Notulen Lokmin Januari & Daftar Hadir"
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
                />
              </div>

              {!showLinkForm ? (
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    void handleFilesSelected(e.dataTransfer.files);
                  }}
                  className="border border-dashed border-slate-300 rounded-lg p-4 text-center bg-slate-50/70 hover:border-teal-600 transition-colors"
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx,.csv,.txt"
                    className="hidden"
                    onChange={(e) => {
                      void handleFilesSelected(e.target.files);
                      e.target.value = '';
                    }}
                  />
                  <Upload className="w-5 h-5 text-teal-700 mx-auto" />
                  <p className="mt-1.5 text-xs font-medium text-slate-800">
                    {uploading ? 'Mengunggah berkas...' : 'Tarik file ke sini atau klik untuk memilih'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Mendukung PDF, JPG, PNG, Word, Excel, dan CSV
                  </p>
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                    className="mt-3 px-3.5 py-1.5 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    Pilih Berkas Bukti Dukung
                  </button>
                </div>
              ) : (
                <form onSubmit={handleLinkSubmit} className="space-y-2.5 p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Judul Dokumen
                    </label>
                    <input
                      type="text"
                      required
                      value={linkTitle}
                      onChange={(e) => setLinkTitle(e.target.value)}
                      placeholder="Contoh: SK Tim Mutu 2026 (Google Drive)"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      URL Tautan
                    </label>
                    <input
                      type="url"
                      required
                      value={linkUrl}
                      onChange={(e) => setLinkUrl(e.target.value)}
                      placeholder="https://drive.google.com/..."
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={uploading}
                    className="w-full py-1.5 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 transition-colors cursor-pointer"
                  >
                    Simpan Tautan Bukti Dukung
                  </button>
                </form>
              )}
            </div>

            {/* List of uploaded evidences */}
            <div className="pt-4 border-t border-slate-200">
              <h3 className="text-xs font-semibold text-slate-800 mb-2.5">
                Daftar Bukti Dukung ({evidences.length})
              </h3>

              {evidences.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center border border-slate-200 rounded-md bg-slate-50">
                  Belum ada bukti dukung untuk bulan {MONTH_LABELS[month]}.
                </p>
              ) : (
                <div className="space-y-2">
                  {evidences.map((ev) => {
                    const isSelected = ev.id === selectedId;
                    return (
                      <div
                        key={ev.id}
                        className={`p-3 rounded-lg border transition-colors ${
                          isSelected
                            ? 'bg-teal-50/60 border-teal-400'
                            : 'bg-white border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedId(ev.id)}
                          className="w-full text-left cursor-pointer"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-900 break-all">
                              {ev.fileName}
                            </span>
                            <span className="text-[10px] font-mono-num text-slate-500 shrink-0">
                              {formatFileSize(ev.fileSize)}
                            </span>
                          </div>
                          {ev.notes && (
                            <p className="mt-1 text-[11px] text-slate-600">{ev.notes}</p>
                          )}
                        </button>

                        <div className="mt-2.5 pt-2 border-t border-slate-200/70 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedId(ev.id)}
                              className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Eye className="w-3 h-3" />
                              View
                            </button>
                            <button
                              type="button"
                              onClick={() => onDownloadEvidence(ev)}
                              className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Download className="w-3 h-3" />
                              Download
                            </button>
                            <button
                              type="button"
                              onClick={() => onPrintEvidence(ev)}
                              className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Printer className="w-3 h-3" />
                              Print
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => void onDeleteEvidence(ev)}
                            title="Hapus bukti dukung"
                            className="p-1 text-slate-400 hover:text-rose-700 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right: Live Viewer Pane */}
          <div className="lg:col-span-7 bg-slate-100 p-5 flex flex-col overflow-hidden min-h-[340px]">
            {!activeEvidence ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-6 border border-slate-200 rounded-lg bg-white">
                <FileText className="w-8 h-8 text-slate-300" />
                <p className="mt-2 text-sm font-medium text-slate-700">
                  Pratinjau Bukti Dukung
                </p>
                <p className="mt-1 text-xs text-slate-500 max-w-sm">
                  Pilih atau unggah berkas di sebelah kiri untuk melihat isi dokumen, mengunduh, atau mencetak bukti dukung.
                </p>
              </div>
            ) : (
              <div className="flex-1 flex flex-col bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate">
                      {activeEvidence.fileName}
                    </p>
                    <p className="text-[11px] text-slate-500 font-mono-num">
                      {activeEvidence.mimeType} · {formatFileSize(activeEvidence.fileSize)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onDownloadEvidence(activeEvidence)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download
                    </button>
                    <button
                      type="button"
                      onClick={() => onPrintEvidence(activeEvidence)}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Print
                    </button>
                  </div>
                </div>

                <div className="flex-1 overflow-auto p-4 flex items-center justify-center bg-slate-50">
                  {previewLoading ? (
                    <p className="text-xs text-slate-500">Memuat pratinjau berkas...</p>
                  ) : previewUrl && activeEvidence.mimeType.startsWith('image/') ? (
                    <img
                      src={previewUrl}
                      alt={activeEvidence.fileName}
                      className="max-w-full max-h-[58vh] object-contain border border-slate-200 rounded bg-white"
                    />
                  ) : previewUrl && activeEvidence.mimeType === 'application/pdf' ? (
                    <iframe
                      src={previewUrl}
                      title={activeEvidence.fileName}
                      className="w-full h-[58vh] border border-slate-200 rounded bg-white"
                    />
                  ) : previewText !== null ? (
                    <pre className="w-full h-[58vh] overflow-auto p-4 bg-white border border-slate-200 rounded text-xs font-mono text-slate-800 whitespace-pre-wrap break-words">
                      {previewText}
                    </pre>
                  ) : (
                    <div className="text-center max-w-md p-6 bg-white border border-slate-200 rounded-lg space-y-3">
                      <FileText className="w-8 h-8 text-teal-700 mx-auto" />
                      <p className="text-sm font-semibold text-slate-900">
                        {activeEvidence.fileName}
                      </p>
                      {activeEvidence.externalUrl ? (
                        <>
                          <p className="text-xs text-slate-600 break-all">
                            {activeEvidence.externalUrl}
                          </p>
                          <a
                            href={activeEvidence.externalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            Buka Tautan Bukti Dukung
                          </a>
                        </>
                      ) : (
                        <p className="text-xs text-slate-600">
                          Format berkas ini tidak dapat dipratinjau langsung di browser. Gunakan tombol{' '}
                          <strong>Download</strong> untuk membuka atau <strong>Print</strong> untuk mencetak lembar verifikasi.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
