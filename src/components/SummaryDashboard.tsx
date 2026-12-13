import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  FileSpreadsheet,
  Table2,
} from 'lucide-react';
import { MonthKey, PkpIndicator, PkpSection } from '../types/pkp';
import {
  computeClusterSummary,
  computeIndicator,
  computeSectionSummary,
  formatIdNumber,
} from '../utils/pkpCalculations';
import {
  ClusterRadialGauge,
  MonthlyTimelineStrip,
  SectionComparisonChart,
} from './PerformanceCharts';

interface SummaryDashboardProps {
  facilityName: string;
  clusterName: string;
  year: number;
  sections: PkpSection[];
  onSelectSection: (sectionId: string) => void;
  onEditIndicator: (sectionId: string, indicator: PkpIndicator) => void;
  onGoToMonthlyFocus: (month?: MonthKey) => void;
  onGoToMatrix: () => void;
  onGoToAllData: () => void;
}

export const SummaryDashboard: React.FC<SummaryDashboardProps> = ({
  facilityName,
  clusterName,
  year,
  sections,
  onSelectSection,
  onEditIndicator,
  onGoToMonthlyFocus,
  onGoToMatrix,
  onGoToAllData,
}) => {
  const cluster = computeClusterSummary(sections);
  const sectionSummaries = sections.map((s) => computeSectionSummary(s));

  const bestSection = [...sectionSummaries]
    .filter((s) => s.avgKinerja !== null)
    .sort((a, b) => (b.avgKinerja ?? 0) - (a.avgKinerja ?? 0))[0];

  const attentionItems: {
    sectionId: string;
    sectionCode: string;
    indicator: PkpIndicator;
    reason: string;
  }[] = [];
  for (const sec of sections) {
    for (const ind of sec.indicators) {
      const comp = computeIndicator(ind);
      if (ind.totalSasaran === null) {
        attentionItems.push({
          sectionId: sec.id,
          sectionCode: sec.code,
          indicator: ind,
          reason: 'Total sasaran belum diisi',
        });
      } else if (comp.status === 'kurang') {
        attentionItems.push({
          sectionId: sec.id,
          sectionCode: sec.code,
          indicator: ind,
          reason: `Kinerja ${formatIdNumber(comp.hasilKinerja, 1)}% (< 81%)`,
        });
      }
    }
  }

  const decMissingCount = sections.reduce(
    (acc, sec) => acc + sec.indicators.filter((i) => i.months.des === null).length,
    0,
  );

  const ratingColor =
    cluster.rating === 'Baik'
      ? 'text-emerald-700'
      : cluster.rating === 'Cukup'
        ? 'text-amber-700'
        : cluster.rating === 'Kurang'
          ? 'text-rose-700'
          : 'text-slate-600';

  return (
    <div className="space-y-6">
      {/* Hero Executive Split (Single Dominant Focal Anchor) */}
      <div className="bg-gradient-to-br from-slate-900 via-slate-900 to-teal-950 text-slate-50 rounded-xl border border-slate-800 overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-6">
            <div>
              <p className="text-xs font-medium text-teal-300 tracking-wide">
                Penilaian Kinerja Puskesmas · Tahun {year}
              </p>
              <h1 className="mt-2 text-2xl sm:text-3xl font-semibold text-white tracking-tight text-balance">
                {clusterName} — {facilityName}
              </h1>
              <p className="mt-2.5 text-sm text-slate-300 max-w-xl leading-relaxed">
                Pantau capaian {cluster.totalIndicators} indikator kinerja lintas 9 bab manajemen secara real-time.
                {bestSection && (
                  <>
                    {' '}
                    Bab dengan capaian tertinggi saat ini adalah{' '}
                    <span className="text-white font-medium">
                      {bestSection.code} {bestSection.title} (
                      {formatIdNumber(bestSection.avgKinerja, 1)}%)
                    </span>
                    .
                  </>
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onGoToMonthlyFocus('des')}
                className="px-4 py-2.5 text-sm font-medium text-slate-950 bg-emerald-400 rounded-md hover:bg-emerald-300 transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <CalendarCheck className="w-4 h-4" />
                Isi Bulan Desember ({decMissingCount} tersisa)
              </button>
              <button
                type="button"
                onClick={onGoToMatrix}
                className="px-4 py-2.5 text-sm font-medium text-white bg-white/10 border border-white/20 rounded-md hover:bg-white/15 transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                Buka Matriks Lengkap
              </button>
              <button
                type="button"
                onClick={onGoToAllData}
                className="px-4 py-2.5 text-sm font-medium text-white bg-white/10 border border-white/20 rounded-md hover:bg-white/15 transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Table2 className="w-4 h-4" />
                Hasil Semua Data
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 p-6 sm:p-8 bg-white/[0.04] border-t lg:border-t-0 lg:border-l border-white/10 flex flex-col justify-center">
            <ClusterRadialGauge cluster={cluster} />
          </div>
        </div>
      </div>

      {/* 4-Column KPI Strip Below Hero */}
      <div className="bg-white border border-slate-200 rounded-lg grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Rata-rata Hasil Kinerja</p>
          <div className="mt-2 flex items-baseline gap-2.5">
            <span className="text-3xl font-semibold text-slate-900 font-mono-num">
              {cluster.avgKinerja !== null ? `${formatIdNumber(cluster.avgKinerja, 1)}%` : '—'}
            </span>
            <span className={`text-xs font-semibold ${ratingColor}`}>
              Kategori: {cluster.rating}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Dari {cluster.activeIndicators} indikator dengan sasaran aktif
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Rata-rata Capaian Riil</p>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-semibold text-slate-900 font-mono-num">
              {cluster.avgCapaianRiil !== null ? `${formatIdNumber(cluster.avgCapaianRiil, 1)}%` : '—'}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Pencapaian dibandingkan total sasaran 100%
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Status Indikator Aktif</p>
          <div className="mt-2 flex items-baseline gap-2.5 font-mono-num">
            <span className="text-2xl font-semibold text-emerald-700">{cluster.baikCount}</span>
            <span className="text-xs text-slate-500">Baik</span>
            <span className="text-slate-300">/</span>
            <span className="text-2xl font-semibold text-amber-700">{cluster.cukupCount}</span>
            <span className="text-xs text-slate-500">Cukup</span>
            <span className="text-slate-300">/</span>
            <span className="text-2xl font-semibold text-rose-700">{cluster.kurangCount}</span>
            <span className="text-xs text-slate-500">Kurang</span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Baik ≥ 91% · Cukup 81–90,9% · Kurang &lt; 81%
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Sasaran Kosong / Nol (N/A)</p>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-semibold text-slate-900 font-mono-num">
              {cluster.naCount}
            </span>
            <span className="text-xs text-slate-500">indikator</span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Dikecualikan dari pembagi agar tidak terjadi #DIV/0!
          </p>
        </div>
      </div>

      {/* Interactive Charts Row */}
      <SectionComparisonChart
        summaries={sectionSummaries}
        onSelectSection={onSelectSection}
      />

      <MonthlyTimelineStrip
        sections={sections}
        onJumpToMonth={(m) => onGoToMonthlyFocus(m)}
      />

      {/* 9-Section Breakdown Table with Inline Progress Meters */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Rekapitulasi Detail per Bab Klaster Pelayanan Manajemen
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Klik nama bab atau tombol Isi Bab untuk membuka tabel pengisian indikator secara langsung.
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                <th className="py-3 px-4 w-20">Bab</th>
                <th className="py-3 px-4">Kelompok Pelayanan / Manajemen</th>
                <th className="py-3 px-4 text-right">Indikator</th>
                <th className="py-3 px-4 text-right">Baik / Cukup / Kurang</th>
                <th className="py-3 px-4 text-right">Capaian Riil</th>
                <th className="py-3 px-4 w-44">Hasil Kinerja</th>
                <th className="py-3 px-4">Kategori</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {sectionSummaries.map((sec) => {
                const statusLabel =
                  sec.avgKinerja === null
                    ? 'N/A'
                    : sec.avgKinerja >= 91
                      ? 'Baik'
                      : sec.avgKinerja >= 81
                        ? 'Cukup'
                        : 'Kurang';
                const statusClass =
                  statusLabel === 'Baik'
                    ? 'text-emerald-700 font-semibold'
                    : statusLabel === 'Cukup'
                      ? 'text-amber-700 font-semibold'
                      : statusLabel === 'Kurang'
                        ? 'text-rose-700 font-semibold'
                        : 'text-slate-500';
                const barFillClass =
                  statusLabel === 'Baik'
                    ? 'bg-teal-700'
                    : statusLabel === 'Cukup'
                      ? 'bg-amber-500'
                      : statusLabel === 'Kurang'
                        ? 'bg-rose-600'
                        : 'bg-slate-300';
                const fillPct = sec.avgKinerja !== null ? Math.min(100, Math.max(0, sec.avgKinerja)) : 0;

                return (
                  <tr key={sec.sectionId} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 font-mono-num font-semibold text-slate-800">
                      {sec.code}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900">
                      <button
                        type="button"
                        onClick={() => onSelectSection(sec.sectionId)}
                        className="text-left hover:text-teal-700 transition-colors cursor-pointer"
                      >
                        {sec.title}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num text-slate-700">
                      {sec.activeIndicators}
                      {sec.naCount > 0 && (
                        <span className="text-xs text-slate-400"> (+{sec.naCount} N/A)</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num text-xs text-slate-600">
                      <span className="text-emerald-700 font-medium">{sec.baikCount}</span>
                      {' · '}
                      <span className="text-amber-700 font-medium">{sec.cukupCount}</span>
                      {' · '}
                      <span className="text-rose-700 font-medium">{sec.kurangCount}</span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num text-slate-700">
                      {sec.avgCapaianRiil !== null ? `${formatIdNumber(sec.avgCapaianRiil, 1)}%` : '—'}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        <div className="flex-1 h-2 bg-slate-100 rounded-sm overflow-hidden">
                          <div
                            style={{ width: `${fillPct}%` }}
                            className={`h-full transition-all duration-300 ${barFillClass}`}
                          />
                        </div>
                        <span className="font-mono-num text-xs font-semibold text-slate-900 w-12 text-right">
                          {sec.avgKinerja !== null ? `${formatIdNumber(sec.avgKinerja, 1)}%` : '—'}
                        </span>
                      </div>
                    </td>
                    <td className={`py-3 px-4 text-xs ${statusClass}`}>{statusLabel}</td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onSelectSection(sec.sectionId)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-900 whitespace-nowrap cursor-pointer"
                      >
                        Isi Bab
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Attention Items */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            {attentionItems.length > 0 ? (
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            )}
            <h2 className="text-base font-semibold text-slate-900">
              Indikator Memerlukan Perhatian ({attentionItems.length})
            </h2>
          </div>
          <span className="text-xs text-slate-500">
            Menampilkan indikator dengan capaian &lt; 81% atau total sasaran belum terisi
          </span>
        </div>

        {attentionItems.length === 0 ? (
          <div className="p-6 text-sm text-slate-600">
            Seluruh indikator aktif telah mencapai kategori Cukup atau Baik dan memiliki total sasaran lengkap.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 max-h-96 overflow-y-auto">
            {attentionItems.map((item) => (
              <div
                key={item.indicator.id}
                className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 hover:bg-slate-50 transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono-num font-medium text-slate-700">
                      Bab {item.indicator.subSectionCode}
                    </span>
                    <span>·</span>
                    <span
                      className={
                        item.indicator.totalSasaran === null
                          ? 'text-amber-700 font-medium'
                          : 'text-rose-700 font-medium'
                      }
                    >
                      {item.reason}
                    </span>
                    {item.indicator.petugas?.trim() && (
                      <>
                        <span>·</span>
                        <span className="text-teal-800 font-medium">
                          Petugas: {item.indicator.petugas.trim()}
                        </span>
                      </>
                    )}
                  </div>
                  <p className="mt-0.5 text-sm font-medium text-slate-900 truncate">
                    {item.indicator.kegiatan}
                  </p>
                  <p className="text-xs text-slate-600 truncate">
                    {item.indicator.indikatorKinerja}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onEditIndicator(item.sectionId, item.indicator)}
                  className="px-3 py-1.5 text-xs font-medium text-teal-700 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-center"
                >
                  Lengkapi Data
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
