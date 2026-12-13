import React from 'react';
import { MONTH_KEYS, MONTH_SHORT, MonthKey, PkpSection } from '../types/pkp';
import { computeSectionSummary } from '../utils/pkpCalculations';

interface MonthlyRecapViewProps {
  sections: PkpSection[];
  year: number;
  onJumpToMonthEntry: (month: MonthKey, sectionId?: string) => void;
}

export const MonthlyRecapView: React.FC<MonthlyRecapViewProps> = ({
  sections,
  year,
  onJumpToMonthEntry,
}) => {
  const summaries = sections.map((s) => computeSectionSummary(s));

  const totalsByMonth: Record<MonthKey, { filled: number; total: number }> = {
    jan: { filled: 0, total: 0 },
    feb: { filled: 0, total: 0 },
    mar: { filled: 0, total: 0 },
    apr: { filled: 0, total: 0 },
    mei: { filled: 0, total: 0 },
    jun: { filled: 0, total: 0 },
    jul: { filled: 0, total: 0 },
    agu: { filled: 0, total: 0 },
    sep: { filled: 0, total: 0 },
    okt: { filled: 0, total: 0 },
    nov: { filled: 0, total: 0 },
    des: { filled: 0, total: 0 },
  };

  for (const sum of summaries) {
    for (const m of MONTH_KEYS) {
      totalsByMonth[m].filled += sum.monthCoverage[m];
      totalsByMonth[m].total += sum.totalIndicators;
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-6">
        <h2 className="text-lg font-semibold text-slate-900">
          Rekapitulasi Kelengkapan Input Bulanan Tahun {year}
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Menunjukkan jumlah indikator yang sudah memiliki entri angka pada tiap bulan. Klik header bulan atau sel untuk langsung mengisi data bulan tersebut.
        </p>

        <div className="mt-5 overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                <th className="py-3 px-4 min-w-[240px]">Bab Klaster Manajemen</th>
                <th className="py-3 px-3 text-right">Total</th>
                {MONTH_KEYS.map((m) => (
                  <th key={m} className="py-2.5 px-2 text-center min-w-[62px]">
                    <button
                      type="button"
                      onClick={() => onJumpToMonthEntry(m)}
                      className="px-2 py-1 rounded hover:bg-teal-50 hover:text-teal-800 transition-colors cursor-pointer font-semibold"
                      title={`Buka pengisian bulan ${MONTH_SHORT[m]}`}
                    >
                      {MONTH_SHORT[m]}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {summaries.map((sum) => (
                <tr key={sum.sectionId} className="hover:bg-slate-50 transition-colors">
                  <td className="py-3 px-4 font-medium text-slate-900">
                    <span className="font-mono-num text-slate-500 mr-2">{sum.code}</span>
                    {sum.title}
                  </td>
                  <td className="py-3 px-3 text-right font-mono-num text-slate-600">
                    {sum.totalIndicators}
                  </td>
                  {MONTH_KEYS.map((m) => {
                    const count = sum.monthCoverage[m];
                    const pct = sum.totalIndicators > 0 ? (count / sum.totalIndicators) * 100 : 0;
                    const cellTone =
                      pct >= 85
                        ? 'bg-emerald-50 text-emerald-800 font-semibold'
                        : pct > 0
                          ? 'bg-amber-50 text-amber-800'
                          : 'bg-slate-50 text-slate-400';

                    return (
                      <td key={m} className="p-1.5 text-center">
                        <button
                          type="button"
                          onClick={() => onJumpToMonthEntry(m, sum.sectionId)}
                          className={`w-full py-1.5 px-1 rounded font-mono-num transition-opacity hover:opacity-80 cursor-pointer ${cellTone}`}
                        >
                          {count}/{sum.totalIndicators}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-slate-100 border-t border-slate-300 text-xs font-semibold text-slate-800">
                <td className="py-3 px-4">Total Keseluruhan Klaster</td>
                <td className="py-3 px-3 text-right font-mono-num">
                  {totalsByMonth.jan.total}
                </td>
                {MONTH_KEYS.map((m) => {
                  const t = totalsByMonth[m];
                  return (
                    <td key={m} className="py-3 px-2 text-center font-mono-num">
                      {t.filled}/{t.total}
                    </td>
                  );
                })}
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
};
