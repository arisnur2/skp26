import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  ClusterSummary,
  MONTH_KEYS,
  MONTH_LABELS,
  MONTH_SHORT,
  MonthKey,
  PkpSection,
  SectionSummary,
} from '../types/pkp';
import { formatIdNumber } from '../utils/pkpCalculations';

interface ClusterRadialGaugeProps {
  cluster: ClusterSummary;
}

export const ClusterRadialGauge: React.FC<ClusterRadialGaugeProps> = ({ cluster }) => {
  const score = cluster.avgKinerja ?? 0;
  const clamped = Math.max(0, Math.min(100, score));
  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (clamped / 100) * circumference;

  const strokeColor =
    cluster.rating === 'Baik'
      ? '#34d399'
      : cluster.rating === 'Cukup'
        ? '#fbbf24'
        : cluster.rating === 'Kurang'
          ? '#fb7185'
          : '#94a3b8';

  const total = Math.max(1, cluster.totalIndicators);
  const baikPct = (cluster.baikCount / total) * 100;
  const cukupPct = (cluster.cukupCount / total) * 100;
  const kurangPct = (cluster.kurangCount / total) * 100;
  const naPct = (cluster.naCount / total) * 100;

  return (
    <div className="flex flex-col justify-between h-full">
      <div className="flex items-center gap-6">
        <div className="relative w-36 h-36 shrink-0 flex items-center justify-center">
          <svg className="w-36 h-36 -rotate-90" viewBox="0 0 140 140" aria-hidden="true">
            <circle
              cx="70"
              cy="70"
              r={radius}
              fill="none"
              stroke="rgba(255,255,255,0.12)"
              strokeWidth="12"
            />
            <motion.circle
              cx="70"
              cy="70"
              r={radius}
              fill="none"
              stroke={strokeColor}
              strokeWidth="12"
              strokeLinecap="round"
              strokeDasharray={circumference}
              initial={{ strokeDashoffset: circumference }}
              animate={{ strokeDashoffset }}
              transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-2xl font-bold font-mono-num text-white tracking-tight">
              {cluster.avgKinerja !== null ? `${formatIdNumber(cluster.avgKinerja, 1)}%` : '—'}
            </span>
            <span className="text-[11px] font-medium text-teal-200 mt-0.5">
              {cluster.rating}
            </span>
          </div>
        </div>

        <div className="space-y-2.5 flex-1 min-w-0">
          <div>
            <p className="text-xs text-slate-300">Capaian Riil Rata-rata</p>
            <p className="text-lg font-semibold font-mono-num text-white">
              {cluster.avgCapaianRiil !== null ? `${formatIdNumber(cluster.avgCapaianRiil, 1)}%` : '—'}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-300">Cakupan Indikator Aktif</p>
            <p className="text-sm font-medium font-mono-num text-teal-200">
              {cluster.activeIndicators} aktif · {cluster.naCount} sasaran 0/kosong
            </p>
          </div>
        </div>
      </div>

      {/* Stacked Status Distribution Bar */}
      <div className="mt-5 pt-4 border-t border-white/10">
        <div className="flex items-center justify-between text-[11px] text-slate-300 mb-2">
          <span>Distribusi {cluster.totalIndicators} Indikator</span>
          <span className="font-mono-num">
            {cluster.baikCount} Baik · {cluster.cukupCount} Cukup · {cluster.kurangCount} Kurang
          </span>
        </div>
        <div className="h-2.5 w-full bg-white/10 rounded-sm overflow-hidden flex">
          <div
            style={{ width: `${baikPct}%` }}
            className="bg-emerald-400 transition-all duration-300"
            title={`Baik: ${cluster.baikCount}`}
          />
          <div
            style={{ width: `${cukupPct}%` }}
            className="bg-amber-400 transition-all duration-300"
            title={`Cukup: ${cluster.cukupCount}`}
          />
          <div
            style={{ width: `${kurangPct}%` }}
            className="bg-rose-400 transition-all duration-300"
            title={`Kurang: ${cluster.kurangCount}`}
          />
          <div
            style={{ width: `${naPct}%` }}
            className="bg-slate-500 transition-all duration-300"
            title={`N/A: ${cluster.naCount}`}
          />
        </div>
      </div>
    </div>
  );
};

interface SectionComparisonChartProps {
  summaries: SectionSummary[];
  onSelectSection: (sectionId: string) => void;
}

export const SectionComparisonChart: React.FC<SectionComparisonChartProps> = ({
  summaries,
  onSelectSection,
}) => {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const hovered = summaries.find((s) => s.sectionId === hoveredId) ?? null;

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Perbandingan Kinerja 9 Bab Klaster Manajemen
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Garis batas menunjukkan standar Baik (91%) dan Cukup (81%). Klik batang bab untuk langsung mengisi data.
          </p>
        </div>
        <div className="text-xs font-mono-num text-slate-600 min-h-[20px]">
          {hovered ? (
            <span>
              <strong className="text-slate-900">Bab {hovered.code}:</strong>{' '}
              Kinerja {hovered.avgKinerja !== null ? `${formatIdNumber(hovered.avgKinerja, 1)}%` : 'N/A'} ·{' '}
              Riil {hovered.avgCapaianRiil !== null ? `${formatIdNumber(hovered.avgCapaianRiil, 1)}%` : 'N/A'}
            </span>
          ) : (
            <span className="text-slate-400">Arahkan kursor ke batang untuk detail</span>
          )}
        </div>
      </div>

      <div className="mt-6 relative">
        {/* Horizontal Threshold Reference Lines */}
        <div className="relative h-52 flex items-end gap-2 sm:gap-4 pt-6 pb-2 border-b border-slate-300">
          {/* 91% Baik Line */}
          <div
            style={{ bottom: 'calc(91% * 0.85 + 8px)' }}
            className="absolute inset-x-0 border-t border-dashed border-emerald-500/70 pointer-events-none flex justify-end"
          >
            <span className="text-[10px] font-mono-num font-medium text-emerald-700 bg-white px-1 -translate-y-2.5">
              91% Baik
            </span>
          </div>
          {/* 81% Cukup Line */}
          <div
            style={{ bottom: 'calc(81% * 0.85 + 8px)' }}
            className="absolute inset-x-0 border-t border-dashed border-amber-500/70 pointer-events-none flex justify-end"
          >
            <span className="text-[10px] font-mono-num font-medium text-amber-700 bg-white px-1 -translate-y-2.5">
              81% Cukup
            </span>
          </div>

          {summaries.map((sec) => {
            const val = sec.avgKinerja ?? 0;
            const hasValue = sec.avgKinerja !== null;
            const barHeightPct = hasValue ? Math.max(6, Math.min(100, val)) * 0.85 : 4;
            const barColor = !hasValue
              ? 'bg-slate-200'
              : val >= 91
                ? 'bg-teal-700 group-hover:bg-teal-800'
                : val >= 81
                  ? 'bg-amber-500 group-hover:bg-amber-600'
                  : 'bg-rose-600 group-hover:bg-rose-700';

            return (
              <button
                key={sec.sectionId}
                type="button"
                onClick={() => onSelectSection(sec.sectionId)}
                onMouseEnter={() => setHoveredId(sec.sectionId)}
                onMouseLeave={() => setHoveredId(null)}
                className="group flex-1 h-full flex flex-col items-center justify-end gap-1.5 cursor-pointer focus-visible:outline-none"
                title={`Bab ${sec.code} ${sec.title}: ${hasValue ? formatIdNumber(val, 1) + '%' : 'N/A'}`}
              >
                <span className="text-[11px] font-mono-num font-semibold text-slate-700 group-hover:text-slate-900">
                  {hasValue ? `${formatIdNumber(val, 0)}%` : 'N/A'}
                </span>
                <motion.div
                  initial={{ scaleY: 0 }}
                  animate={{ scaleY: 1 }}
                  transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                  style={{ height: `${barHeightPct}%`, transformOrigin: 'bottom' }}
                  className={`w-full max-w-[48px] rounded-t-sm transition-colors ${barColor}`}
                />
              </button>
            );
          })}
        </div>

        {/* X-Axis Labels */}
        <div className="flex gap-2 sm:gap-4 pt-2.5">
          {summaries.map((sec) => (
            <button
              key={sec.sectionId}
              type="button"
              onClick={() => onSelectSection(sec.sectionId)}
              className="flex-1 text-center cursor-pointer group"
            >
              <div className="text-xs font-mono-num font-semibold text-slate-800 group-hover:text-teal-700">
                {sec.code}
              </div>
              <div className="hidden md:block text-[10px] text-slate-500 truncate mt-0.5 px-0.5">
                {sec.title.replace('Manajemen ', '')}
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

interface MonthlyTimelineStripProps {
  sections: PkpSection[];
  onJumpToMonth: (month: MonthKey) => void;
}

export const MonthlyTimelineStrip: React.FC<MonthlyTimelineStripProps> = ({
  sections,
  onJumpToMonth,
}) => {
  const totalIndicators = sections.reduce((acc, s) => acc + s.indicators.length, 0);

  const monthStats = MONTH_KEYS.map((m) => {
    let filled = 0;
    for (const sec of sections) {
      for (const ind of sec.indicators) {
        if (ind.months[m] !== null && Number.isFinite(ind.months[m]!)) {
          filled += 1;
        }
      }
    }
    const pct = totalIndicators > 0 ? Math.round((filled / totalIndicators) * 100) : 0;
    return { month: m, filled, pct };
  });

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-200">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Kelengkapan Entri Bulanan (Januari – Desember)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Klik bulan manapun untuk membuka formulir pengisian cepat khusus bulan tersebut.
          </p>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-12 gap-2.5">
        {monthStats.map((item) => {
          const isComplete = item.pct >= 80;
          const isEmpty = item.filled === 0;
          return (
            <button
              key={item.month}
              type="button"
              onClick={() => onJumpToMonth(item.month)}
              className={`p-3 rounded-md border text-left transition-all cursor-pointer hover:-translate-y-0.5 ${
                isEmpty
                  ? 'bg-amber-50/70 border-amber-200 hover:border-amber-400'
                  : isComplete
                    ? 'bg-slate-50 border-slate-200 hover:border-teal-600'
                    : 'bg-white border-slate-200 hover:border-teal-600'
              }`}
              title={`Isi data ${MONTH_LABELS[item.month]} (${item.filled}/${totalIndicators} indikator)`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">
                  {MONTH_SHORT[item.month]}
                </span>
                <span className="text-[11px] font-mono-num text-slate-500">{item.pct}%</span>
              </div>
              <div className="mt-2 h-1.5 w-full bg-slate-200 rounded-sm overflow-hidden">
                <div
                  style={{ width: `${item.pct}%` }}
                  className={`h-full transition-all duration-300 ${
                    isComplete ? 'bg-teal-700' : item.filled > 0 ? 'bg-amber-500' : 'bg-slate-300'
                  }`}
                />
              </div>
              <div className="mt-1.5 text-[10px] font-mono-num text-slate-500">
                {item.filled}/{totalIndicators}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
