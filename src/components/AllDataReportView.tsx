import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Download,
  Eye,
  FileSpreadsheet,
  Paperclip,
  Printer,
  Search,
} from 'lucide-react';
import { formatFileSize } from '../services/evidenceStorage';
import {
  MONTH_KEYS,
  MONTH_LABELS,
  MONTH_SHORT,
  MonthKey,
  PkpEvidence,
  PkpIndicator,
  PkpSection,
} from '../types/pkp';
import {
  computeClusterSummary,
  computeIndicator,
  computeSectionSummary,
  formatCompactNumber,
  formatIdNumber,
} from '../utils/pkpCalculations';
import {
  exportEvidencesRegisterCsv,
  exportSectionsToExcel,
  printPkpReportViaIframe,
} from '../utils/pkpReportExport';

interface AllDataReportViewProps {
  facilityName: string;
  clusterName: string;
  year: number;
  sections: PkpSection[];
  evidences: PkpEvidence[];
  evidencesByKey: Record<string, PkpEvidence[]>;
  onDownloadCsv: () => void;
  onOpenEvidenceModal: (
    sectionId: string,
    indicator: PkpIndicator,
    month: MonthKey,
    mode: 'upload' | 'view',
  ) => void;
  onDownloadEvidence: (ev: PkpEvidence) => void;
  onPrintEvidence: (indicator: PkpIndicator, ev: PkpEvidence) => void;
}

export const AllDataReportView: React.FC<AllDataReportViewProps> = ({
  facilityName,
  clusterName,
  year,
  sections,
  evidences,
  evidencesByKey,
  onDownloadCsv,
  onOpenEvidenceModal,
  onDownloadEvidence,
  onPrintEvidence,
}) => {
  const [subTab, setSubTab] = useState<'data' | 'evidences'>('data');
  const [sectionFilter, setSectionFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showMonths, setShowMonths] = useState(true);
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);
  const [printMenuOpen, setPrintMenuOpen] = useState(false);

  const downloadRef = useRef<HTMLDivElement | null>(null);
  const printRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (downloadRef.current && !downloadRef.current.contains(e.target as Node)) {
        setDownloadMenuOpen(false);
      }
      if (printRef.current && !printRef.current.contains(e.target as Node)) {
        setPrintMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const cluster = useMemo(() => computeClusterSummary(sections), [sections]);

  const indicatorLookup = useMemo(() => {
    const map = new Map<string, { sectionId: string; indicator: PkpIndicator }>();
    for (const sec of sections) {
      for (const ind of sec.indicators) {
        map.set(ind.id, { sectionId: sec.id, indicator: ind });
      }
    }
    return map;
  }, [sections]);

  const filteredSections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sections
      .filter((s) => sectionFilter === 'all' || s.id === sectionFilter)
      .map((s) => ({
        ...s,
        indicators: s.indicators.filter(
          (i) =>
            !q ||
            i.kegiatan.toLowerCase().includes(q) ||
            i.indikatorKinerja.toLowerCase().includes(q) ||
            (i.petugas ?? '').toLowerCase().includes(q) ||
            i.subSectionCode.toLowerCase().includes(q),
        ),
      }))
      .filter((s) => s.indicators.length > 0);
  }, [sections, sectionFilter, searchQuery]);

  const filteredEvidences = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return evidences.filter((ev) => {
      if (sectionFilter !== 'all' && ev.sectionId !== sectionFilter) return false;
      if (!q) return true;
      const info = indicatorLookup.get(ev.indicatorId);
      return (
        ev.fileName.toLowerCase().includes(q) ||
        (ev.notes ?? '').toLowerCase().includes(q) ||
        MONTH_LABELS[ev.month].toLowerCase().includes(q) ||
        (info?.indicator.kegiatan.toLowerCase().includes(q) ?? false) ||
        (info?.indicator.petugas?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [evidences, sectionFilter, searchQuery, indicatorLookup]);

  return (
    <div className="space-y-5">
      {/* Header & Action Menus (Lihat Semua · Download · Print) */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-teal-800">
            Laporan Terpadu · {facilityName} · Tahun {year}
          </p>
          <h1 className="mt-0.5 text-xl font-semibold text-slate-900">
            Hasil Semua Data & Rekap Bukti Dukung
          </h1>
          <p className="mt-1 text-xs text-slate-600 font-mono-num">
            {cluster.totalIndicators} indikator ({cluster.activeIndicators} aktif) ·{' '}
            Rata-rata Kinerja:{' '}
            <strong className="text-slate-900">
              {cluster.avgKinerja !== null ? `${formatIdNumber(cluster.avgKinerja, 1)}%` : '—'}
            </strong>{' '}
            ({cluster.rating}) · {evidences.length} berkas bukti dukung
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {/* Download Dropdown Menu */}
          <div ref={downloadRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setDownloadMenuOpen((v) => !v);
                setPrintMenuOpen(false);
              }}
              className="px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-4 h-4 text-teal-700" />
              <span>Download</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
            </button>
            {downloadMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-64 bg-white border border-slate-200 rounded-lg shadow-lg py-1.5 z-40">
                <button
                  type="button"
                  onClick={() => {
                    setDownloadMenuOpen(false);
                    exportSectionsToExcel(
                      facilityName,
                      clusterName,
                      year,
                      sections,
                      evidencesByKey,
                    );
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs text-slate-800 hover:bg-teal-50 hover:text-teal-900 flex items-center gap-2.5 cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-700 shrink-0" />
                  <div>
                    <div className="font-medium">Download Excel (.xls)</div>
                    <div className="text-[11px] text-slate-500">
                      Tabel terformat lengkap semua bab & 12 bulan
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDownloadMenuOpen(false);
                    onDownloadCsv();
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs text-slate-800 hover:bg-teal-50 hover:text-teal-900 flex items-center gap-2.5 cursor-pointer"
                >
                  <Download className="w-4 h-4 text-teal-700 shrink-0" />
                  <div>
                    <div className="font-medium">Download CSV Resmi (.csv)</div>
                    <div className="text-[11px] text-slate-500">
                      Format instrumen standar + Nama Petugas
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDownloadMenuOpen(false);
                    exportEvidencesRegisterCsv(facilityName, year, sections, evidences);
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs text-slate-800 hover:bg-teal-50 hover:text-teal-900 flex items-center gap-2.5 cursor-pointer"
                >
                  <Paperclip className="w-4 h-4 text-slate-600 shrink-0" />
                  <div>
                    <div className="font-medium">Download Daftar Bukti Dukung (.csv)</div>
                    <div className="text-[11px] text-slate-500">
                      Rekapitulasi {evidences.length} lampiran & tautan
                    </div>
                  </div>
                </button>
              </div>
            )}
          </div>

          {/* Print Dropdown Menu */}
          <div ref={printRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setPrintMenuOpen((v) => !v);
                setDownloadMenuOpen(false);
              }}
              className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Print Laporan</span>
              <ChevronDown className="w-3.5 h-3.5 text-teal-200" />
            </button>
            {printMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-64 bg-white border border-slate-200 rounded-lg shadow-lg py-1.5 z-40">
                <button
                  type="button"
                  onClick={() => {
                    setPrintMenuOpen(false);
                    printPkpReportViaIframe({
                      mode: 'full',
                      facilityName,
                      clusterName,
                      year,
                      sections,
                      evidences,
                      evidencesByKey,
                    });
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs text-slate-800 hover:bg-teal-50 hover:text-teal-900 flex items-center gap-2.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4 text-teal-700 shrink-0" />
                  <div>
                    <div className="font-medium">Print Semua Data (Landscape)</div>
                    <div className="text-[11px] text-slate-500">
                      Seluruh 98 indikator, 12 bulan & kolom tanda tangan
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPrintMenuOpen(false);
                    printPkpReportViaIframe({
                      mode: 'summary',
                      facilityName,
                      clusterName,
                      year,
                      sections,
                      evidences,
                      evidencesByKey,
                    });
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs text-slate-800 hover:bg-teal-50 hover:text-teal-900 flex items-center gap-2.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4 text-slate-600 shrink-0" />
                  <div>
                    <div className="font-medium">Print Ringkasan 9 Bab (Portrait)</div>
                    <div className="text-[11px] text-slate-500">
                      Rekap eksekutif capaian per bab klaster
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPrintMenuOpen(false);
                    printPkpReportViaIframe({
                      mode: 'evidences',
                      facilityName,
                      clusterName,
                      year,
                      sections,
                      evidences,
                      evidencesByKey,
                    });
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs text-slate-800 hover:bg-teal-50 hover:text-teal-900 flex items-center gap-2.5 cursor-pointer"
                >
                  <Paperclip className="w-4 h-4 text-slate-600 shrink-0" />
                  <div>
                    <div className="font-medium">Print Daftar Bukti Dukung</div>
                    <div className="text-[11px] text-slate-500">
                      Lampiran indeks berkas bukti per bulan
                    </div>
                  </div>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Filter & View Switcher Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            <button
              type="button"
              onClick={() => setSubTab('data')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                subTab === 'data'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Semua Data PKP ({cluster.totalIndicators})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('evidences')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                subTab === 'evidences'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Semua Bukti Dukung ({evidences.length})
            </button>
          </div>

          <select
            aria-label="Filter bab klaster"
            value={sectionFilter}
            onChange={(e) => setSectionFilter(e.target.value)}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
          >
            <option value="all">Semua Bab (1.1 – 1.9)</option>
            {sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} — {s.title}
              </option>
            ))}
          </select>

          {subTab === 'data' && (
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 px-2 py-1 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showMonths}
                onChange={(e) => setShowMonths(e.target.checked)}
                className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
              />
              Tampilkan kolom Jan–Des
            </label>
          )}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari kegiatan, indikator, nama petugas, atau berkas..."
            className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
          />
        </div>
      </div>

      {/* Content View */}
      {subTab === 'data' ? (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-700">
                  <th className="py-3 px-3 w-12">No</th>
                  <th className="py-3 px-3 min-w-[260px]">Kegiatan & Indikator Kinerja</th>
                  <th className="py-3 px-2 min-w-[140px]">Nama Petugas</th>
                  <th className="py-3 px-2 text-right w-16">Target</th>
                  <th className="py-3 px-2 w-24">Satuan</th>
                  <th className="py-3 px-2 text-right w-20">Total</th>
                  <th className="py-3 px-2 text-right w-20">Target Sasaran</th>
                  <th className="py-3 px-2 text-right w-20">Capaian</th>
                  <th className="py-3 px-2 text-right w-20">Riil %</th>
                  <th className="py-3 px-2 text-right w-20">Kinerja %</th>
                  <th className="py-3 px-2 w-20">Status</th>
                  {showMonths &&
                    MONTH_KEYS.map((m) => (
                      <th key={m} className="py-3 px-2 text-right w-14">
                        {MONTH_SHORT[m]}
                      </th>
                    ))}
                  <th className="py-3 px-3 text-center w-20">Bukti</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {filteredSections.map((sec) => {
                  const secSummary = computeSectionSummary(sec);
                  let lastSub = '';
                  return (
                    <React.Fragment key={sec.id}>
                      <tr className="bg-slate-100 border-y border-slate-300 font-semibold text-slate-900">
                        <td className="py-2.5 px-3 font-mono-num text-teal-800">{sec.code}</td>
                        <td colSpan={7} className="py-2.5 px-3">
                          {sec.title}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono-num">
                          {secSummary.avgCapaianRiil !== null
                            ? `${formatIdNumber(secSummary.avgCapaianRiil, 1)}%`
                            : '—'}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono-num">
                          {secSummary.avgKinerja !== null
                            ? `${formatIdNumber(secSummary.avgKinerja, 1)}%`
                            : '—'}
                        </td>
                        <td colSpan={showMonths ? 14 : 2} />
                      </tr>

                      {sec.indicators.map((ind) => {
                        const comp = computeIndicator(ind);
                        const showSub =
                          ind.subSectionCode !== sec.code && ind.subSectionCode !== lastSub;
                        if (ind.subSectionCode !== sec.code) {
                          lastSub = ind.subSectionCode;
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
                        const statusClass =
                          comp.status === 'baik'
                            ? 'text-emerald-700 font-semibold'
                            : comp.status === 'cukup'
                              ? 'text-amber-700 font-semibold'
                              : comp.status === 'kurang'
                                ? 'text-rose-700 font-semibold'
                                : 'text-slate-500';

                        const totalEvidencesForInd = MONTH_KEYS.reduce(
                          (acc, m) => acc + (evidencesByKey[`${ind.id}__${m}`]?.length ?? 0),
                          0,
                        );
                        const firstMonthWithEv =
                          MONTH_KEYS.find(
                            (m) => (evidencesByKey[`${ind.id}__${m}`]?.length ?? 0) > 0,
                          ) ?? 'des';

                        return (
                          <React.Fragment key={ind.id}>
                            {showSub && (
                              <tr className="bg-slate-50/90 border-y border-slate-200 font-semibold text-slate-700">
                                <td className="py-2 px-3 font-mono-num">{ind.subSectionCode}</td>
                                <td colSpan={showMonths ? 23 : 11} className="py-2 px-3">
                                  {ind.subSectionTitle}
                                </td>
                              </tr>
                            )}
                            <tr className="hover:bg-slate-50 transition-colors align-top">
                              <td className="py-2.5 px-3 font-mono-num text-slate-500">{ind.no}</td>
                              <td className="py-2.5 px-3">
                                <div className="font-medium text-slate-900">{ind.kegiatan}</div>
                                <div className="text-[11px] text-slate-600 mt-0.5">
                                  {ind.indikatorKinerja}
                                </div>
                              </td>
                              <td className="py-2.5 px-2 text-slate-700">
                                {ind.petugas?.trim() || '—'}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono-num text-slate-700">
                                {ind.targetPercent}
                                {ind.targetType === 'count' ? '' : '%'}
                              </td>
                              <td className="py-2.5 px-2 text-slate-600">{ind.satuanSasaran}</td>
                              <td className="py-2.5 px-2 text-right font-mono-num text-slate-700">
                                {formatCompactNumber(ind.totalSasaran)}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono-num text-slate-700">
                                {formatCompactNumber(comp.targetSasaran)}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono-num font-semibold text-slate-900">
                                {formatCompactNumber(comp.pencapaian)}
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
                              <td className={`py-2.5 px-2 ${statusClass}`}>{statusLabel}</td>
                              {showMonths &&
                                MONTH_KEYS.map((m) => (
                                  <td
                                    key={m}
                                    className="py-2.5 px-2 text-right font-mono-num text-slate-700"
                                  >
                                    {ind.months[m] !== null
                                      ? formatCompactNumber(ind.months[m])
                                      : '·'}
                                  </td>
                                ))}
                              <td className="py-2.5 px-3 text-center">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onOpenEvidenceModal(
                                      sec.id,
                                      ind,
                                      firstMonthWithEv,
                                      totalEvidencesForInd > 0 ? 'view' : 'upload',
                                    )
                                  }
                                  className={`px-2 py-1 text-[11px] font-mono-num rounded border transition-colors inline-flex items-center gap-1 cursor-pointer ${
                                    totalEvidencesForInd > 0
                                      ? 'bg-teal-50 border-teal-300 text-teal-800 font-semibold hover:bg-teal-100'
                                      : 'bg-white border-slate-200 text-slate-500 hover:border-slate-300'
                                  }`}
                                >
                                  <Paperclip className="w-3 h-3" />
                                  {totalEvidencesForInd}
                                </button>
                              </td>
                            </tr>
                          </React.Fragment>
                        );
                      })}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          {filteredEvidences.length === 0 ? (
            <div className="p-10 text-center">
              <Paperclip className="w-7 h-7 text-slate-300 mx-auto" />
              <p className="mt-2 text-sm font-medium text-slate-800">
                Belum ada berkas bukti dukung yang tersimpan
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Unggah bukti dukung langsung pada tiap kegiatan per bulan di tab Input Data atau kolom Bukti pada tabel hasil.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                    <th className="py-3 px-4 w-12">No</th>
                    <th className="py-3 px-3 w-20">Bab</th>
                    <th className="py-3 px-3">Kegiatan & Indikator</th>
                    <th className="py-3 px-3 w-28">Bulan</th>
                    <th className="py-3 px-3">Berkas Bukti Dukung</th>
                    <th className="py-3 px-3 w-24 text-right">Ukuran</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {filteredEvidences.map((ev, idx) => {
                    const info = indicatorLookup.get(ev.indicatorId);
                    return (
                      <tr key={ev.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-3 px-4 font-mono-num text-slate-500">{idx + 1}</td>
                        <td className="py-3 px-3 font-mono-num font-semibold text-slate-800">
                          {info?.indicator.subSectionCode ?? '—'}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-medium text-slate-900">
                            {info?.indicator.kegiatan ?? 'Indikator'}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {info?.indicator.indikatorKinerja ?? ''}
                          </div>
                          {info?.indicator.petugas?.trim() && (
                            <div className="text-[11px] text-teal-800 mt-0.5">
                              Petugas: {info.indicator.petugas}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 font-medium text-slate-800">
                          {MONTH_LABELS[ev.month]}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-semibold text-slate-900">{ev.fileName}</div>
                          {ev.notes && <div className="text-[11px] text-slate-500">{ev.notes}</div>}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num text-slate-600">
                          {formatFileSize(ev.fileSize)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {info && (
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenEvidenceModal(
                                    info.sectionId,
                                    info.indicator,
                                    ev.month,
                                    'view',
                                  )
                                }
                                className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Eye className="w-3 h-3" />
                                View
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onDownloadEvidence(ev)}
                              className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Download className="w-3 h-3" />
                              Download
                            </button>
                            {info && (
                              <button
                                type="button"
                                onClick={() => onPrintEvidence(info.indicator, ev)}
                                className="px-2.5 py-1 text-[11px] font-medium text-white bg-teal-700 rounded hover:bg-teal-800 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Printer className="w-3 h-3" />
                                Print
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
