import React, { useState } from 'react';
import { Trash2, X } from 'lucide-react';
import {
  AggregationMode,
  MONTH_KEYS,
  MONTH_LABELS,
  MonthKey,
  PkpEvidence,
  PkpIndicator,
} from '../types/pkp';
import { computeIndicator, formatCompactNumber, formatIdNumber } from '../utils/pkpCalculations';
import { EvidenceActionMenu } from './EvidenceActionMenu';

interface IndicatorDrawerProps {
  sectionId: string;
  indicator: PkpIndicator;
  evidencesByKey: Record<string, PkpEvidence[]>;
  onClose: () => void;
  onSave: (sectionId: string, updated: PkpIndicator) => void;
  onDelete: (sectionId: string, indicatorId: string) => void;
  onQuickUploadEvidence: (
    sectionId: string,
    indicator: PkpIndicator,
    month: MonthKey,
    files: FileList,
  ) => void;
  onOpenEvidenceModal: (
    sectionId: string,
    indicator: PkpIndicator,
    month: MonthKey,
    mode: 'upload' | 'view',
  ) => void;
  onDownloadEvidence: (ev: PkpEvidence) => void;
  onPrintEvidence: (indicator: PkpIndicator, ev: PkpEvidence) => void;
}

const AGGREGATION_OPTIONS: { value: AggregationMode; label: string; hint: string }[] = [
  {
    value: 'sum',
    label: 'Jumlahkan 12 Bulan (Sum)',
    hint: 'Cocok untuk kegiatan akumulatif seperti Lokmin, Audit, atau Kunjungan.',
  },
  {
    value: 'latest',
    label: 'Nilai Bulan Terakhir (Latest)',
    hint: 'Cocok untuk indikator status/stok seperti Obat, Vaksin, atau Posyandu Aktif.',
  },
  {
    value: 'max',
    label: 'Nilai Tertinggi (Max)',
    hint: 'Mengambil nilai tertinggi dari Januari hingga Desember.',
  },
  {
    value: 'manual',
    label: 'Input Manual Langsung',
    hint: 'Nilai kolom Pencapaian diisi langsung tanpa dihitung otomatis dari bulanan.',
  },
];

export const IndicatorDrawer: React.FC<IndicatorDrawerProps> = ({
  sectionId,
  indicator,
  evidencesByKey,
  onClose,
  onSave,
  onDelete,
  onQuickUploadEvidence,
  onOpenEvidenceModal,
  onDownloadEvidence,
  onPrintEvidence,
}) => {
  const [draft, setDraft] = useState<PkpIndicator>({
    ...indicator,
    months: { ...indicator.months },
  });
  const [confirmDelete, setConfirmDelete] = useState(false);

  const comp = computeIndicator(draft);

  const parseNum = (raw: string): number | null => {
    const cleaned = raw.trim().replace(',', '.');
    if (!cleaned) return null;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(sectionId, draft);
    onClose();
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex justify-end bg-slate-900/40">
      <div className="w-full max-w-2xl bg-white h-full overflow-y-auto border-l border-slate-200 flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 sticky top-0 bg-white z-10">
          <div>
            <p className="text-xs font-mono-num text-slate-500">
              Sub-bab {draft.subSectionCode} · No. {draft.no}
            </p>
            <h2 className="text-base font-semibold text-slate-900">
              Detail & Pengaturan Indikator
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 cursor-pointer"
            aria-label="Tutup panel detail"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Live Calculation Summary */}
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div>
            <p className="text-[11px] text-slate-500">Target Sasaran</p>
            <p className="text-sm font-semibold font-mono-num text-slate-900">
              {formatCompactNumber(comp.targetSasaran)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">Pencapaian</p>
            <p className="text-sm font-semibold font-mono-num text-slate-900">
              {formatCompactNumber(comp.pencapaian)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">Hasil Capaian Riil</p>
            <p className="text-sm font-semibold font-mono-num text-slate-900">
              {comp.hasilCapaianRiil !== null ? `${formatIdNumber(comp.hasilCapaianRiil, 2)}%` : '—'}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">Hasil Kinerja</p>
            <p
              className={`text-sm font-semibold font-mono-num ${
                comp.status === 'baik'
                  ? 'text-emerald-700'
                  : comp.status === 'cukup'
                    ? 'text-amber-700'
                    : comp.status === 'kurang'
                      ? 'text-rose-700'
                      : 'text-slate-600'
              }`}
            >
              {comp.hasilKinerja !== null ? `${formatIdNumber(comp.hasilKinerja, 1)}%` : 'N/A'}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 flex-1">
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Kegiatan</label>
              <input
                type="text"
                required
                value={draft.kegiatan}
                onChange={(e) => setDraft({ ...draft, kegiatan: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Indikator Kinerja
              </label>
              <textarea
                rows={2}
                required
                value={draft.indikatorKinerja}
                onChange={(e) => setDraft({ ...draft, indikatorKinerja: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nama Petugas Penanggung Jawab
              </label>
              <input
                type="text"
                maxLength={120}
                value={draft.petugas ?? ''}
                onChange={(e) => setDraft({ ...draft, petugas: e.target.value })}
                placeholder="Contoh: dr. Siti Aminah / Ahmad, S.KM"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Target Tahun 2026
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="any"
                    required
                    value={draft.targetPercent}
                    onChange={(e) =>
                      setDraft({ ...draft, targetPercent: parseNum(e.target.value) ?? 0 })
                    }
                    className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
                  />
                  <select
                    value={draft.targetType}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        targetType: e.target.value === 'count' ? 'count' : 'percent',
                      })
                    }
                    className="px-2 py-2 text-xs border border-slate-300 rounded-md bg-white"
                  >
                    <option value="percent">%</option>
                    <option value="count">Jumlah</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Satuan Sasaran
                </label>
                <input
                  type="text"
                  required
                  value={draft.satuanSasaran}
                  onChange={(e) => setDraft({ ...draft, satuanSasaran: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Total Sasaran (100%)
                </label>
                <input
                  type="number"
                  step="any"
                  placeholder="Kosongkan jika N/A"
                  value={draft.totalSasaran ?? ''}
                  onChange={(e) => setDraft({ ...draft, totalSasaran: parseNum(e.target.value) })}
                  className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
                />
              </div>
            </div>

            {/* Aggregation Mode */}
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Metode Penghitungan Kolom Pencapaian
                </label>
                <select
                  value={draft.aggregationMode}
                  onChange={(e) =>
                    setDraft({ ...draft, aggregationMode: e.target.value as AggregationMode })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:border-teal-700"
                >
                  {AGGREGATION_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-slate-500">
                  {AGGREGATION_OPTIONS.find((o) => o.value === draft.aggregationMode)?.hint}
                </p>
              </div>

              {draft.aggregationMode === 'manual' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nilai Pencapaian Manual
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={draft.pencapaianManual ?? ''}
                    onChange={(e) =>
                      setDraft({ ...draft, pencapaianManual: parseNum(e.target.value) })
                    }
                    className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-md bg-white focus:outline-none focus:border-teal-700"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Override Target Sasaran (Opsional)
                  </label>
                  <input
                    type="number"
                    step="any"
                    placeholder="Otomatis dari rumus"
                    value={draft.targetSasaranOverride ?? ''}
                    onChange={(e) =>
                      setDraft({ ...draft, targetSasaranOverride: parseNum(e.target.value) })
                    }
                    className="w-full px-3 py-1.5 text-xs font-mono-num border border-slate-300 rounded-md bg-white focus:outline-none focus:border-teal-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Override Capaian Riil % (Opsional)
                  </label>
                  <input
                    type="number"
                    step="any"
                    placeholder="Otomatis dari rumus"
                    value={draft.capaianRiilOverride ?? ''}
                    onChange={(e) =>
                      setDraft({ ...draft, capaianRiilOverride: parseNum(e.target.value) })
                    }
                    className="w-full px-3 py-1.5 text-xs font-mono-num border border-slate-300 rounded-md bg-white focus:outline-none focus:border-teal-700"
                  />
                </div>
              </div>
            </div>

            {/* 12 Months Grid */}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-2">
                Rincian Data Bulanan (Januari – Desember)
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                {MONTH_KEYS.map((m) => (
                  <div key={m} className="p-2 border border-slate-200 rounded-md bg-slate-50/40">
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-medium text-slate-600">
                        {MONTH_LABELS[m]}
                      </label>
                    </div>
                    <input
                      type="number"
                      step="any"
                      placeholder="—"
                      value={draft.months[m] ?? ''}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          months: {
                            ...draft.months,
                            [m]: parseNum(e.target.value),
                          },
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-sm font-mono-num bg-white border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
                    />
                    <div className="mt-1.5 flex justify-end">
                      <EvidenceActionMenu
                        month={m}
                        evidences={evidencesByKey[`${draft.id}__${m}`] ?? []}
                        variant="compact"
                        onQuickUpload={(files) =>
                          onQuickUploadEvidence(sectionId, draft, m, files)
                        }
                        onOpenManager={(mode) =>
                          onOpenEvidenceModal(sectionId, draft, m, mode)
                        }
                        onDownload={onDownloadEvidence}
                        onPrint={(ev) => onPrintEvidence(draft, ev)}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Catatan / Keterangan Tambahan
              </label>
              <textarea
                rows={2}
                value={draft.notes}
                onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                placeholder="Contoh: Kendala lapangan, sumber data, atau catatan verifikasi..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 flex items-center justify-between gap-3">
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="px-3 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50 rounded-md inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Hapus Indikator
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onDelete(sectionId, draft.id);
                    onClose();
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-rose-600 rounded-md hover:bg-rose-700 cursor-pointer"
                >
                  Konfirmasi Hapus
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-2.5 py-1.5 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Batal
                </button>
              </div>
            )}

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 cursor-pointer"
              >
                Simpan Perubahan
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
