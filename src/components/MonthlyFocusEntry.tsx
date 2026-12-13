import React from 'react';
import { Copy, SlidersHorizontal } from 'lucide-react';
import {
  MONTH_KEYS,
  MONTH_LABELS,
  MonthKey,
  PkpEvidence,
  PkpIndicator,
  PkpSection,
} from '../types/pkp';
import { computeIndicator, formatCompactNumber, formatIdNumber } from '../utils/pkpCalculations';
import { EvidenceActionMenu } from './EvidenceActionMenu';

interface MonthlyFocusEntryProps {
  sections: PkpSection[];
  selectedMonth: MonthKey;
  evidencesByKey: Record<string, PkpEvidence[]>;
  onSelectMonth: (month: MonthKey) => void;
  onUpdateIndicator: (sectionId: string, updated: PkpIndicator) => void;
  onOpenDetail: (sectionId: string, indicator: PkpIndicator) => void;
  onCopyPreviousMonthAll: (targetMonth: MonthKey) => void;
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

export const MonthlyFocusEntry: React.FC<MonthlyFocusEntryProps> = ({
  sections,
  selectedMonth,
  evidencesByKey,
  onSelectMonth,
  onUpdateIndicator,
  onOpenDetail,
  onCopyPreviousMonthAll,
  onQuickUploadEvidence,
  onOpenEvidenceModal,
  onDownloadEvidence,
  onPrintEvidence,
}) => {
  const monthIndex = MONTH_KEYS.indexOf(selectedMonth);
  const prevMonth: MonthKey | null = monthIndex > 0 ? MONTH_KEYS[monthIndex - 1] : null;

  const totalCount = sections.reduce((acc, s) => acc + s.indicators.length, 0);
  const filledCount = sections.reduce(
    (acc, s) =>
      acc +
      s.indicators.filter(
        (i) => i.months[selectedMonth] !== null && Number.isFinite(i.months[selectedMonth]!),
      ).length,
    0,
  );
  const fillPct = totalCount > 0 ? Math.round((filledCount / totalCount) * 100) : 0;

  const handleNumberInput = (raw: string): number | null => {
    const trimmed = raw.trim().replace(',', '.');
    if (trimmed === '') return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  };

  return (
    <div className="space-y-4">
      {/* Month Picker & Live Completion Progress Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="focus-month-select" className="text-xs font-medium text-slate-700">
              Bulan Pengisian:
            </label>
            <select
              id="focus-month-select"
              value={selectedMonth}
              onChange={(e) => onSelectMonth(e.target.value as MonthKey)}
              className="px-3 py-1.5 text-sm font-semibold text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
            >
              {MONTH_KEYS.map((m) => (
                <option key={m} value={m}>
                  {MONTH_LABELS[m]} 2026
                </option>
              ))}
            </select>
            <span className="text-xs font-mono-num text-slate-600">
              {filledCount}/{totalCount} indikator terisi ({fillPct}%)
            </span>
          </div>

          {prevMonth && (
            <button
              type="button"
              onClick={() => onCopyPreviousMonthAll(selectedMonth)}
              className="px-3.5 py-2 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              Isi Sel Kosong dari {MONTH_LABELS[prevMonth]}
            </button>
          )}
        </div>

        <div className="h-2 w-full bg-slate-100 rounded-sm overflow-hidden">
          <div
            style={{ width: `${fillPct}%` }}
            className="h-full bg-teal-700 transition-all duration-300"
          />
        </div>
      </div>

      {/* Sections List */}
      {sections.map((section) => (
        <div key={section.id} className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              <span className="font-mono-num text-teal-800 mr-2">{section.code}</span>
              {section.title}
            </h3>
            <span className="text-xs font-mono-num text-slate-500">
              {section.indicators.length} indikator
            </span>
          </div>

          <div className="divide-y divide-slate-200">
            {section.indicators.map((ind) => {
              const comp = computeIndicator(ind);
              const currentVal = ind.months[selectedMonth];
              const prevVal = prevMonth ? ind.months[prevMonth] : null;
              const barPct =
                comp.hasilKinerja !== null ? Math.min(100, Math.max(0, comp.hasilKinerja)) : 0;
              const barColor =
                comp.status === 'baik'
                  ? 'bg-emerald-600'
                  : comp.status === 'cukup'
                    ? 'bg-amber-500'
                    : comp.status === 'kurang'
                      ? 'bg-rose-600'
                      : 'bg-slate-300';

              return (
                <div
                  key={ind.id}
                  className="px-5 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono-num font-medium text-slate-700">
                        {ind.subSectionCode} · No. {ind.no}
                      </span>
                      <span>·</span>
                      <span>
                        Target {ind.targetPercent}
                        {ind.targetType === 'count' ? '' : '%'} ({ind.satuanSasaran})
                      </span>
                      <span>·</span>
                      <span className="font-mono-num">
                        Total Sasaran: {formatCompactNumber(ind.totalSasaran)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-sm font-medium text-slate-900">{ind.kegiatan}</p>
                    <p className="text-xs text-slate-600">{ind.indikatorKinerja}</p>
                    <div className="mt-2 flex items-center gap-2">
                      <label
                        htmlFor={`petugas-${ind.id}`}
                        className="text-[11px] font-medium text-slate-500 whitespace-nowrap"
                      >
                        Nama Petugas:
                      </label>
                      <input
                        id={`petugas-${ind.id}`}
                        type="text"
                        placeholder="Isi nama petugas penanggung jawab..."
                        value={ind.petugas ?? ''}
                        maxLength={120}
                        onChange={(e) => {
                          onUpdateIndicator(section.id, {
                            ...ind,
                            petugas: e.target.value,
                          });
                        }}
                        className="w-full max-w-xs px-2.5 py-1 text-xs text-slate-800 bg-white border border-slate-200 rounded focus:outline-none focus:border-teal-700 placeholder:text-slate-400"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 shrink-0">
                    {prevMonth && prevVal !== null && currentVal === null && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateIndicator(section.id, {
                            ...ind,
                            months: { ...ind.months, [selectedMonth]: prevVal },
                          })
                        }
                        className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded hover:bg-slate-200 transition-colors cursor-pointer"
                        title={`Salin nilai ${MONTH_LABELS[prevMonth]} (${prevVal})`}
                      >
                        Salin {formatCompactNumber(prevVal)}
                      </button>
                    )}

                    <div className="flex items-center gap-1.5">
                      <label
                        htmlFor={`focus-${ind.id}-${selectedMonth}`}
                        className="text-xs text-slate-500"
                      >
                        {MONTH_LABELS[selectedMonth]}:
                      </label>
                      <input
                        id={`focus-${ind.id}-${selectedMonth}`}
                        type="number"
                        step="any"
                        placeholder="·"
                        value={currentVal ?? ''}
                        onChange={(e) => {
                          onUpdateIndicator(section.id, {
                            ...ind,
                            months: {
                              ...ind.months,
                              [selectedMonth]: handleNumberInput(e.target.value),
                            },
                          });
                        }}
                        className={`w-24 px-2.5 py-1.5 text-right font-mono-num text-sm border rounded-md focus:outline-none focus:border-teal-700 ${
                          currentVal === null
                            ? 'bg-amber-50/40 border-amber-300'
                            : 'bg-white border-slate-300'
                        }`}
                      />
                    </div>

                    <div className="w-32 font-mono-num">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-900">
                          {formatCompactNumber(comp.pencapaian)}/{formatCompactNumber(comp.targetSasaran)}
                        </span>
                        <span
                          className={`text-[11px] ${
                            comp.status === 'baik'
                              ? 'text-emerald-700 font-semibold'
                              : comp.status === 'cukup'
                                ? 'text-amber-700 font-semibold'
                                : comp.status === 'kurang'
                                  ? 'text-rose-700 font-semibold'
                                  : 'text-slate-500'
                          }`}
                        >
                          {comp.hasilKinerja !== null
                            ? `${formatIdNumber(comp.hasilKinerja, 0)}%`
                            : 'N/A'}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full bg-slate-100 rounded-sm overflow-hidden">
                        <div
                          style={{ width: `${barPct}%` }}
                          className={`h-full transition-all duration-300 ${barColor}`}
                        />
                      </div>
                    </div>

                    <EvidenceActionMenu
                      month={selectedMonth}
                      evidences={evidencesByKey[`${ind.id}__${selectedMonth}`] ?? []}
                      variant="button"
                      onQuickUpload={(files) =>
                        onQuickUploadEvidence(section.id, ind, selectedMonth, files)
                      }
                      onOpenManager={(mode) =>
                        onOpenEvidenceModal(section.id, ind, selectedMonth, mode)
                      }
                      onDownload={onDownloadEvidence}
                      onPrint={(ev) => onPrintEvidence(ind, ev)}
                    />

                    <button
                      type="button"
                      onClick={() => onOpenDetail(section.id, ind)}
                      title="Edit detail indikator"
                      className="p-2 text-slate-500 hover:text-teal-700 hover:bg-teal-50 rounded-md transition-colors cursor-pointer"
                    >
                      <SlidersHorizontal className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
};
