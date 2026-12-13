import React, { useState } from 'react';
import { X } from 'lucide-react';
import { AggregationMode, PkpIndicator, PkpSection } from '../types/pkp';
import { emptyMonths } from '../utils/pkpCalculations';

interface AddIndicatorModalProps {
  sections: PkpSection[];
  defaultSectionId: string;
  onClose: () => void;
  onAdd: (sectionId: string, indicator: PkpIndicator) => void;
}

export const AddIndicatorModal: React.FC<AddIndicatorModalProps> = ({
  sections,
  defaultSectionId,
  onClose,
  onAdd,
}) => {
  const [sectionId, setSectionId] = useState(
    defaultSectionId === 'all' ? sections[0]?.id || 'sec_1_1' : defaultSectionId,
  );
  const [kegiatan, setKegiatan] = useState('');
  const [indikatorKinerja, setIndikatorKinerja] = useState('');
  const [petugas, setPetugas] = useState('');
  const [targetPercent, setTargetPercent] = useState('100');
  const [satuanSasaran, setSatuanSasaran] = useState('Dokumen');
  const [totalSasaran, setTotalSasaran] = useState('12');
  const [aggregationMode, setAggregationMode] = useState<AggregationMode>('sum');

  const selectedSection = sections.find((s) => s.id === sectionId);
  const isAtLimit = (selectedSection?.indicators.length ?? 0) >= 30;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSection || isAtLimit) return;

    const nextNum = selectedSection.indicators.length + 1;
    const newInd: PkpIndicator = {
      id: `ind_${selectedSection.code.replace(/\./g, '_')}_${Date.now()}`,
      no: `${nextNum}.`,
      subSectionCode: selectedSection.code,
      subSectionTitle: selectedSection.title,
      kegiatan: kegiatan.trim(),
      indikatorKinerja: indikatorKinerja.trim(),
      targetPercent: Number(targetPercent) || 100,
      targetType: 'percent',
      satuanSasaran: satuanSasaran.trim() || 'Dokumen',
      totalSasaran: totalSasaran.trim() === '' ? null : Number(totalSasaran),
      targetSasaranOverride: null,
      pencapaianManual: null,
      capaianRiilOverride: null,
      aggregationMode,
      months: emptyMonths(),
      notes: '',
      petugas: petugas.trim(),
    };

    onAdd(sectionId, newInd);
    onClose();
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">Tambah Indikator PKP Baru</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Bab Klaster</label>
            <select
              value={sectionId}
              onChange={(e) => setSectionId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:border-teal-700"
            >
              {sections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.title} ({s.indicators.length}/30)
                </option>
              ))}
            </select>
            {isAtLimit && (
              <p className="mt-1 text-xs text-rose-700">
                Bab ini sudah mencapai batas maksimal 30 indikator per bab.
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Kegiatan</label>
            <input
              type="text"
              required
              value={kegiatan}
              onChange={(e) => setKegiatan(e.target.value)}
              placeholder="Contoh: Rapat evaluasi mutu tribulanan"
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
              value={indikatorKinerja}
              onChange={(e) => setIndikatorKinerja(e.target.value)}
              placeholder="Contoh: Persentase rapat evaluasi mutu yang terlaksana sesuai jadwal"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Nama Petugas (Opsional)
            </label>
            <input
              type="text"
              maxLength={120}
              value={petugas}
              onChange={(e) => setPetugas(e.target.value)}
              placeholder="Contoh: Nama petugas penanggung jawab kegiatan"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Target (%)</label>
              <input
                type="number"
                step="any"
                required
                value={targetPercent}
                onChange={(e) => setTargetPercent(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Satuan</label>
              <input
                type="text"
                required
                value={satuanSasaran}
                onChange={(e) => setSatuanSasaran(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Total Sasaran</label>
              <input
                type="number"
                step="any"
                value={totalSasaran}
                onChange={(e) => setTotalSasaran(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Metode Penghitungan Pencapaian
            </label>
            <select
              value={aggregationMode}
              onChange={(e) => setAggregationMode(e.target.value as AggregationMode)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:border-teal-700"
            >
              <option value="sum">Jumlahkan 12 Bulan (Sum)</option>
              <option value="latest">Nilai Bulan Terakhir (Latest)</option>
              <option value="max">Nilai Tertinggi (Max)</option>
              <option value="manual">Input Manual Langsung</option>
            </select>
          </div>

          <div className="pt-3 border-t border-slate-200 flex justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isAtLimit}
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
            >
              Tambahkan
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
