import React, { useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import {
  MONTH_KEYS,
  MONTH_SHORT,
  MonthKey,
  PkpEvidence,
  PkpIndicator,
  PkpSection,
} from '../types/pkp';
import {
  computeIndicator,
  computeSectionSummary,
  formatCompactNumber,
  formatIdNumber,
} from '../utils/pkpCalculations';
import { EvidenceActionMenu } from './EvidenceActionMenu';

export type QuarterFilter = 'all' | 'q1' | 'q2' | 'q3' | 'q4';

interface IndicatorDataGridProps {
  sections: PkpSection[];
  evidencesByKey: Record<string, PkpEvidence[]>;
  onUpdateIndicator: (sectionId: string, updated: PkpIndicator) => void;
  onOpenDetail: (sectionId: string, indicator: PkpIndicator) => void;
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

const QUARTER_MONTHS: Record<QuarterFilter, MonthKey[]> = {
  all: MONTH_KEYS,
  q1: ['jan', 'feb', 'mar'],
  q2: ['apr', 'mei', 'jun'],
  q3: ['jul', 'agu', 'sep'],
  q4: ['okt', 'nov', 'des'],
};

const QUARTER_LABELS: { id: QuarterFilter; label: string }[] = [
  { id: 'all', label: 'Semua (Jan–Des)' },
  { id: 'q1', label: 'Triwulan I' },
  { id: 'q2', label: 'Triwulan II' },
  { id: 'q3', label: 'Triwulan III' },
  { id: 'q4', label: 'Triwulan IV' },
];

export const IndicatorDataGrid: React.FC<IndicatorDataGridProps> = ({
  sections,
  evidencesByKey,
  onUpdateIndicator,
  onOpenDetail,
  onQuickUploadEvidence,
  onOpenEvidenceModal,
  onDownloadEvidence,
  onPrintEvidence,
}) => {
  const [quarter, setQuarter] = useState<QuarterFilter>('q4');
  const visibleMonths = QUARTER_MONTHS[quarter];

  const handleNumberInput = (raw: string): number | null => {
    const trimmed = raw.trim().replace(',', '.');
    if (trimmed === '') return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  };

  if (sections.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-10 text-center">
        <p className="text-sm font-medium text-slate-800">
          Tidak ada indikator yang cocok dengan filter pencarian.
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Ubah kata kunci pencarian atau pilih "Semua Bab" untuk menampilkan seluruh 98 indikator PKP 2026.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Month Range Segmented Control */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-lg px-4 py-2.5">
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <span className="font-medium text-slate-800">Kolom Bulan:</span>
          <span>Klik langsung angka pada tabel untuk mengubah data.</span>
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md overflow-x-auto">
          {QUARTER_LABELS.map((q) => (
            <button
              key={q.id}
              type="button"
              onClick={() => setQuarter(q.id)}
              className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                quarter === q.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {q.label}
            </button>
          ))}
        </div>
      </div>

      {/* Section Tables */}
      {sections.map((section) => {
        const secSummary = computeSectionSummary(section);
        let lastSubCode = '';

        return (
          <div
            key={section.id}
            className="bg-white border border-slate-200 rounded-lg overflow-hidden"
          >
            {/* Section Header */}
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-baseline gap-2.5 min-w-0">
                <span className="font-mono-num text-sm font-semibold text-teal-800">
                  {section.code}
                </span>
                <h3 className="text-sm font-semibold text-slate-900 truncate">
                  {section.title}
                </h3>
              </div>
              <div className="flex items-center gap-4 text-xs text-slate-600 font-mono-num shrink-0">
                <span>
                  Capaian Riil:{' '}
                  <strong className="text-slate-900">
                    {secSummary.avgCapaianRiil !== null
                      ? `${formatIdNumber(secSummary.avgCapaianRiil, 1)}%`
                      : '—'}
                  </strong>
                </span>
                <span className="text-slate-300">|</span>
                <div className="flex items-center gap-2">
                  <span>
                    Kinerja:{' '}
                    <strong className="text-slate-900">
                      {secSummary.avgKinerja !== null
                        ? `${formatIdNumber(secSummary.avgKinerja, 1)}%`
                        : '—'}
                    </strong>
                  </span>
                  <div className="hidden sm:block w-20 h-1.5 bg-slate-200 rounded-sm overflow-hidden">
                    <div
                      style={{
                        width: `${
                          secSummary.avgKinerja !== null
                            ? Math.min(100, Math.max(0, secSummary.avgKinerja))
                            : 0
                        }%`,
                      }}
                      className={`h-full transition-all duration-300 ${
                        (secSummary.avgKinerja ?? 0) >= 91
                          ? 'bg-teal-700'
                          : (secSummary.avgKinerja ?? 0) >= 81
                            ? 'bg-amber-500'
                            : 'bg-rose-600'
                      }`}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/70 border-b border-slate-200 text-[11px] font-medium text-slate-600">
                    <th className="py-2.5 px-3 w-12">No</th>
                    <th className="py-2.5 px-3 min-w-[260px]">Kegiatan & Indikator Kinerja</th>
                    <th className="py-2.5 px-2 w-40">Nama Petugas</th>
                    <th className="py-2.5 px-2 text-right w-20">Target</th>
                    <th className="py-2.5 px-2 w-24">Satuan</th>
                    <th className="py-2.5 px-2 text-right w-24">Total Sasaran</th>
                    <th className="py-2.5 px-2 text-right w-20">Target Sasaran</th>
                    <th className="py-2.5 px-2 text-right w-24">Pencapaian</th>
                    <th className="py-2.5 px-2 text-right w-20">Riil (%)</th>
                    <th className="py-2.5 px-2 text-right w-20">Kinerja (%)</th>
                    <th className="py-2.5 px-2 w-20">Status</th>
                    {visibleMonths.map((m) => (
                      <th key={m} className="py-2.5 px-1.5 text-center w-16">
                        {MONTH_SHORT[m]}
                      </th>
                    ))}
                    <th className="no-print py-2.5 px-2 text-center w-12">Edit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {section.indicators.map((ind) => {
                    const comp = computeIndicator(ind);
                    const showSubHeader =
                      ind.subSectionCode !== section.code && ind.subSectionCode !== lastSubCode;
                    if (ind.subSectionCode !== section.code) {
                      lastSubCode = ind.subSectionCode;
                    }

                    const statusLabel =
                      comp.status === 'baik'
                        ? 'Baik'
                        : comp.status === 'cukup'
                          ? 'Cukup'
                          : comp.status === 'kurang'
                            ? 'Kurang'
                            : comp.status === 'na'
                              ? 'N/A'
                              : 'Belum';
                    const statusColor =
                      comp.status === 'baik'
                        ? 'text-emerald-700 font-semibold'
                        : comp.status === 'cukup'
                          ? 'text-amber-700 font-semibold'
                          : comp.status === 'kurang'
                            ? 'text-rose-700 font-semibold'
                            : 'text-slate-500';

                    return (
                      <React.Fragment key={ind.id}>
                        {showSubHeader && (
                          <tr className="bg-slate-100/80 border-y border-slate-200">
                            <td
                              colSpan={12 + visibleMonths.length}
                              className="py-2 px-3 text-xs font-semibold text-slate-800"
                            >
                              <span className="font-mono-num mr-2 text-slate-600">
                                {ind.subSectionCode}
                              </span>
                              {ind.subSectionTitle}
                            </td>
                          </tr>
                        )}
                        <tr className="hover:bg-slate-50/90 transition-colors align-top">
                          <td className="py-2.5 px-3 font-mono-num text-slate-500">{ind.no}</td>
                          <td className="py-2.5 px-3">
                            <div className="font-medium text-slate-900 leading-snug">
                              {ind.kegiatan}
                            </div>
                            <div className="mt-0.5 text-[11px] text-slate-600 leading-snug">
                              {ind.indikatorKinerja}
                            </div>
                            {ind.notes && (
                              <div className="mt-1 text-[11px] text-amber-700">
                                {ind.notes}
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-1.5">
                            <input
                              type="text"
                              placeholder="Nama petugas..."
                              aria-label={`Nama petugas ${ind.kegiatan}`}
                              value={ind.petugas ?? ''}
                              maxLength={120}
                              onChange={(e) => {
                                onUpdateIndicator(section.id, {
                                  ...ind,
                                  petugas: e.target.value,
                                });
                              }}
                              className="w-36 px-2 py-1 text-xs text-slate-800 bg-white border border-slate-200 rounded focus:outline-none focus:border-teal-700 placeholder:text-slate-400"
                            />
                          </td>
                          <td className="py-2 px-1.5 text-right">
                            <div className="inline-flex items-center justify-end gap-0.5">
                              <input
                                type="number"
                                step="any"
                                aria-label={`Target ${ind.kegiatan}`}
                                value={ind.targetPercent}
                                onChange={(e) => {
                                  const v = handleNumberInput(e.target.value);
                                  onUpdateIndicator(section.id, {
                                    ...ind,
                                    targetPercent: v ?? 0,
                                  });
                                }}
                                className="w-14 px-1.5 py-1 text-right font-mono-num text-xs bg-white border border-slate-200 rounded focus:outline-none focus:border-teal-700"
                              />
                              <span className="text-[11px] text-slate-500">
                                {ind.targetType === 'count' ? '' : '%'}
                              </span>
                            </div>
                          </td>
                          <td className="py-2.5 px-2 text-slate-600">{ind.satuanSasaran}</td>
                          <td className="py-2 px-1.5 text-right">
                            <input
                              type="number"
                              step="any"
                              placeholder="—"
                              aria-label={`Total sasaran ${ind.kegiatan}`}
                              value={ind.totalSasaran ?? ''}
                              onChange={(e) => {
                                onUpdateIndicator(section.id, {
                                  ...ind,
                                  totalSasaran: handleNumberInput(e.target.value),
                                });
                              }}
                              className={`w-20 px-1.5 py-1 text-right font-mono-num text-xs border rounded focus:outline-none focus:border-teal-700 ${
                                ind.totalSasaran === null
                                  ? 'bg-amber-50 border-amber-300 placeholder:text-amber-700'
                                  : 'bg-white border-slate-200'
                              }`}
                            />
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono-num text-slate-700">
                            {formatCompactNumber(comp.targetSasaran)}
                          </td>
                          <td className="py-2 px-1.5 text-right">
                            {ind.aggregationMode === 'manual' ? (
                              <input
                                type="number"
                                step="any"
                                placeholder="—"
                                aria-label={`Pencapaian manual ${ind.kegiatan}`}
                                value={ind.pencapaianManual ?? ''}
                                onChange={(e) => {
                                  onUpdateIndicator(section.id, {
                                    ...ind,
                                    pencapaianManual: handleNumberInput(e.target.value),
                                  });
                                }}
                                className="w-20 px-1.5 py-1 text-right font-mono-num text-xs font-semibold text-teal-900 bg-teal-50/60 border border-teal-300 rounded focus:outline-none focus:border-teal-700"
                              />
                            ) : (
                              <span
                                title={`Dihitung otomatis (${ind.aggregationMode})`}
                                className="inline-block py-1 font-mono-num font-semibold text-slate-900"
                              >
                                {formatCompactNumber(comp.pencapaian)}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono-num text-slate-700">
                            {comp.hasilCapaianRiil !== null
                              ? `${formatIdNumber(comp.hasilCapaianRiil, 1)}%`
                              : '—'}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono-num font-semibold text-slate-900">
                            {comp.hasilKinerja !== null
                              ? `${formatIdNumber(comp.hasilKinerja, 1)}%`
                              : '—'}
                          </td>
                          <td className={`py-2.5 px-2 ${statusColor}`}>{statusLabel}</td>
                          {visibleMonths.map((m) => {
                            const monthEvidences = evidencesByKey[`${ind.id}__${m}`] ?? [];
                            return (
                              <td key={m} className="py-2 px-1 text-center align-top">
                                <div className="flex flex-col items-center">
                                  <input
                                    type="number"
                                    step="any"
                                    placeholder="·"
                                    aria-label={`${MONTH_SHORT[m]} ${ind.kegiatan}`}
                                    value={ind.months[m] ?? ''}
                                    onChange={(e) => {
                                      const nextVal = handleNumberInput(e.target.value);
                                      onUpdateIndicator(section.id, {
                                        ...ind,
                                        months: {
                                          ...ind.months,
                                          [m]: nextVal,
                                        },
                                      });
                                    }}
                                    className={`w-14 px-1 py-1 text-right font-mono-num text-xs border rounded focus:outline-none focus:border-teal-700 placeholder:text-slate-300 ${
                                      m === 'des' && ind.months[m] === null
                                        ? 'bg-amber-50/50 border-amber-300'
                                        : 'bg-white border-slate-200'
                                    }`}
                                  />
                                  <div className="no-print">
                                    <EvidenceActionMenu
                                      month={m}
                                      evidences={monthEvidences}
                                      variant="compact"
                                      onQuickUpload={(files) =>
                                        onQuickUploadEvidence(section.id, ind, m, files)
                                      }
                                      onOpenManager={(mode) =>
                                        onOpenEvidenceModal(section.id, ind, m, mode)
                                      }
                                      onDownload={onDownloadEvidence}
                                      onPrint={(ev) => onPrintEvidence(ind, ev)}
                                    />
                                  </div>
                                </div>
                              </td>
                            );
                          })}
                          <td className="no-print py-2 px-2 text-center">
                            <button
                              type="button"
                              onClick={() => onOpenDetail(section.id, ind)}
                              title="Edit detail & rumus indikator"
                              className="p-1.5 text-slate-500 hover:text-teal-700 hover:bg-teal-50 rounded transition-colors cursor-pointer"
                            >
                              <SlidersHorizontal className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </div>
  );
};
