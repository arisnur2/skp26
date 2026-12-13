import React, { useState } from 'react';
import { RotateCcw, ShieldCheck } from 'lucide-react';

interface FormulaGuideViewProps {
  facilityName: string;
  year: number;
  isAdmin: boolean;
  onUpdateWorkspaceMeta: (facilityName: string, year: number) => void;
  onResetToBaseline: () => void;
  onOpenAccountModal: () => void;
}

const COLUMN_DEFS = [
  { col: '(2)', name: 'Kegiatan', desc: 'Pelayanan atau aktivitas manajemen yang dilakukan klaster.' },
  { col: '(3)', name: 'Indikator Kinerja', desc: 'Alat ukur untuk masing-masing pelayanan yang dilakukan dalam klaster.' },
  { col: '(4)', name: 'Target Tahun 2026', desc: 'Target persentase (%) atau jumlah minimal yang ditetapkan pada tahun berjalan.' },
  { col: '(5)', name: 'Satuan Sasaran', desc: 'Satuan kegiatan program, misalnya Dokumen, Notulen, Laporan, Data, atau Sertifikat.' },
  { col: '(6)', name: 'Total Sasaran', desc: 'Sasaran target keseluruhan (100%), yaitu jumlah populasi atau area di wilayah kerja Puskesmas.' },
  { col: '(7)', name: 'Target Sasaran', desc: 'Kolom (4) Target tahun 2026 dikali Kolom (6) Total sasaran — jumlah sasaran/area yang akan diberi pelayanan oleh Puskesmas.' },
  { col: '(8)', name: 'Pencapaian', desc: 'Hasil masing-masing kegiatan Puskesmas dalam satuan sasaran, terhubung dari input bulanan Januari–Desember.' },
  { col: '(9)', name: 'Hasil Capaian Riil', desc: 'Pencapaian kinerja Puskesmas dibandingkan total sasaran: (Kolom 8 ÷ Kolom 6) × 100%.' },
  { col: '(10)', name: 'Hasil Kinerja Puskesmas', desc: 'Pencapaian kinerja Puskesmas dibandingkan target sasaran: (Kolom 8 ÷ Kolom 7) × 100% (maksimal 100%).' },
];

export const FormulaGuideView: React.FC<FormulaGuideViewProps> = ({
  facilityName,
  year,
  isAdmin,
  onUpdateWorkspaceMeta,
  onResetToBaseline,
  onOpenAccountModal,
}) => {
  const [nameInput, setNameInput] = useState(facilityName);
  const [yearInput, setYearInput] = useState(String(year));
  const [confirmReset, setConfirmReset] = useState(false);

  const handleSaveMeta = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedYear = Number(yearInput) || 2026;
    onUpdateWorkspaceMeta(nameInput.trim() || 'Puskesmas Kebonagung', parsedYear);
  };

  return (
    <div className="space-y-6">
      {/* Workspace Settings */}
      <div className="bg-white border border-slate-200 rounded-lg p-6">
        <h2 className="text-base font-semibold text-slate-900">
          Identitas Puskesmas & Pengaturan Lembar Kerja
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Sesuaikan nama fasilitas atau tahun penilaian yang tercetak pada ekspor CSV dan laporan resmi.
        </p>

        <form onSubmit={handleSaveMeta} className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Nama Puskesmas
            </label>
            <input
              type="text"
              required
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Tahun Penilaian
            </label>
            <input
              type="number"
              min={2020}
              max={2050}
              required
              value={yearInput}
              onChange={(e) => setYearInput(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
            />
          </div>
          <div>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 transition-colors cursor-pointer"
            >
              Simpan Identitas
            </button>
          </div>
        </form>

        <div className="mt-6 pt-5 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-slate-900">
              Pulihkan Data Awal PKP 2026 Kebonagung
            </p>
            <p className="text-xs text-slate-500">
              Mengembalikan seluruh 98 indikator ke isi file CSV asli PKP 2026 Puskesmas Kebonagung.
            </p>
          </div>
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset ke Data Awal
            </button>
          ) : (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onResetToBaseline();
                  setConfirmReset(false);
                }}
                className="px-3.5 py-2 text-xs font-medium text-white bg-rose-600 rounded-md hover:bg-rose-700 cursor-pointer"
              >
                Ya, Pulihkan Sekarang
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-3 py-2 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Batal
              </button>
            </div>
          )}
        </div>

        <div className="mt-6 pt-5 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-slate-900">
              Akun Admin & Kredensial Login Pengguna
            </p>
            <p className="text-xs text-slate-500">
              {isAdmin
                ? 'Ubah User ID dan Password login pengguna maupun Admin melalui Akun Admin.'
                : 'Masuk ke Akun Admin Mandiri atau Google Admin untuk mengubah User ID dan Password.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenAccountModal}
            className="px-3.5 py-2 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            {isAdmin ? 'Kelola User ID & Password' : 'Buka Akun Admin'}
          </button>
        </div>
      </div>

      {/* Formula Reference */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            Keterangan Kolom & Rumus Penghitungan PKP
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Sesuai pedoman Instrumen Penghitungan Klaster Pelayanan Manajemen Puskesmas Kebonagung Tahun 2026.
          </p>
        </div>

        <div className="divide-y divide-slate-200">
          {COLUMN_DEFS.map((item) => (
            <div key={item.col} className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-baseline gap-2 sm:gap-6">
              <div className="sm:w-56 shrink-0 flex items-baseline gap-2">
                <span className="font-mono-num text-xs font-semibold text-teal-800">{item.col}</span>
                <span className="text-sm font-medium text-slate-900">{item.name}</span>
              </div>
              <p className="text-sm text-slate-600">{item.desc}</p>
            </div>
          ))}
        </div>

        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center gap-6 text-xs text-slate-700">
          <span>
            <strong className="text-emerald-700">Baik:</strong> Hasil Kinerja ≥ 91%
          </span>
          <span>
            <strong className="text-amber-700">Cukup:</strong> Hasil Kinerja 81% – 90,9%
          </span>
          <span>
            <strong className="text-rose-700">Kurang:</strong> Hasil Kinerja &lt; 81%
          </span>
          <span>
            <strong className="text-slate-600">N/A:</strong> Total Sasaran 0 atau belum diisi
          </span>
        </div>
      </div>
    </div>
  );
};
