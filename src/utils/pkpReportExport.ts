import {
  MONTH_KEYS,
  MONTH_LABELS,
  MONTH_SHORT,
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
} from './pkpCalculations';

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function exportSectionsToExcel(
  facilityName: string,
  clusterName: string,
  year: number,
  sections: PkpSection[],
  evidencesByKey: Record<string, PkpEvidence[]>,
): void {
  const cluster = computeClusterSummary(sections);
  const sorted = [...sections].sort((a, b) => a.order - b.order);

  const rowsHtml: string[] = [];

  for (const sec of sorted) {
    const sum = computeSectionSummary(sec);
    rowsHtml.push(`
      <tr style="background-color:#e2e8f0;font-weight:bold;">
        <td>${esc(sec.code)}</td>
        <td colspan="8">${esc(sec.title)}</td>
        <td style="text-align:right;">${sum.avgCapaianRiil !== null ? formatIdNumber(sum.avgCapaianRiil, 2) + '%' : '-'}</td>
        <td style="text-align:right;">${sum.avgKinerja !== null ? formatIdNumber(sum.avgKinerja, 1) + '%' : '-'}</td>
        <td colspan="13"></td>
      </tr>
    `);

    let lastSub = '';
    for (const ind of sec.indicators) {
      if (ind.subSectionCode && ind.subSectionCode !== sec.code && ind.subSectionCode !== lastSub) {
        lastSub = ind.subSectionCode;
        rowsHtml.push(`
          <tr style="background-color:#f1f5f9;font-weight:bold;">
            <td>${esc(ind.subSectionCode)}</td>
            <td colspan="23">${esc(ind.subSectionTitle)}</td>
          </tr>
        `);
      }

      const comp = computeIndicator(ind);
      const evCount = MONTH_KEYS.reduce(
        (acc, m) => acc + (evidencesByKey[`${ind.id}__${m}`]?.length ?? 0),
        0,
      );

      rowsHtml.push(`
        <tr>
          <td>${esc(ind.no)}</td>
          <td>${esc(ind.kegiatan)}</td>
          <td>${esc(ind.indikatorKinerja)}</td>
          <td>${esc(ind.petugas?.trim() || '-')}</td>
          <td style="text-align:right;">${ind.targetPercent}${ind.targetType === 'count' ? '' : '%'}</td>
          <td>${esc(ind.satuanSasaran)}</td>
          <td style="text-align:right;">${formatCompactNumber(ind.totalSasaran)}</td>
          <td style="text-align:right;">${formatCompactNumber(comp.targetSasaran)}</td>
          <td style="text-align:right;">${formatCompactNumber(comp.pencapaian)}</td>
          <td style="text-align:right;">${comp.hasilCapaianRiil !== null ? formatIdNumber(comp.hasilCapaianRiil, 2) + '%' : '-'}</td>
          <td style="text-align:right;">${comp.hasilKinerja !== null ? formatIdNumber(comp.hasilKinerja, 1) + '%' : '-'}</td>
          ${MONTH_KEYS.map(
            (m) =>
              `<td style="text-align:right;">${ind.months[m] !== null ? formatCompactNumber(ind.months[m]) : ''}</td>`,
          ).join('')}
          <td style="text-align:center;">${evCount}</td>
        </tr>
      `);
    }
  }

  const html = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
      <head>
        <meta charset="utf-8" />
        <style>
          table { border-collapse: collapse; font-family: Arial, sans-serif; font-size: 11px; }
          th, td { border: 1px solid #94a3b8; padding: 4px 6px; vertical-align: top; }
          th { background-color: #0f766e; color: #ffffff; font-weight: bold; text-align: center; }
        </style>
      </head>
      <body>
        <table>
          <tr>
            <td colspan="24" style="font-size:14px;font-weight:bold;border:none;">
              Instrumen Penghitungan ${esc(clusterName)} — ${esc(facilityName)} Tahun ${year}
            </td>
          </tr>
          <tr>
            <td colspan="24" style="font-size:11px;border:none;">
              Rata-rata Hasil Kinerja Klaster: ${cluster.avgKinerja !== null ? formatIdNumber(cluster.avgKinerja, 1) + '%' : '-'} (${esc(cluster.rating)}) |
              Capaian Riil: ${cluster.avgCapaianRiil !== null ? formatIdNumber(cluster.avgCapaianRiil, 1) + '%' : '-'}
            </td>
          </tr>
          <tr>
            <th>No</th>
            <th>Kegiatan</th>
            <th>Indikator Kinerja</th>
            <th>Nama Petugas</th>
            <th>Target ${year}</th>
            <th>Satuan Sasaran</th>
            <th>Total Sasaran</th>
            <th>Target Sasaran</th>
            <th>Pencapaian</th>
            <th>Hasil Capaian Riil</th>
            <th>Hasil Kinerja Puskesmas</th>
            ${MONTH_KEYS.map((m) => `<th>${esc(MONTH_LABELS[m])}</th>`).join('')}
            <th>Bukti Dukung</th>
          </tr>
          ${rowsHtml.join('')}
        </table>
      </body>
    </html>
  `;

  const blob = new Blob(['\uFEFF' + html], {
    type: 'application/vnd.ms-excel;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const safeName = facilityName.toUpperCase().replace(/\s+/g, '_');
  a.download = `LAPORAN_PKP_${year}_${safeName}.xls`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportEvidencesRegisterCsv(
  facilityName: string,
  year: number,
  sections: PkpSection[],
  evidences: PkpEvidence[],
): void {
  const indMap = new Map<string, { sectionCode: string; indicator: PkpIndicator }>();
  for (const sec of sections) {
    for (const ind of sec.indicators) {
      indMap.set(ind.id, { sectionCode: sec.code, indicator: ind });
    }
  }

  const escapeCsv = (v: string) =>
    v.includes(',') || v.includes('"') || v.includes('\n')
      ? `"${v.replace(/"/g, '""')}"`
      : v;

  const lines: string[] = [
    `Daftar Bukti Dukung PKP ${year} — ${facilityName}`,
    'No,Bab,Kegiatan,Indikator Kinerja,Nama Petugas,Bulan,Nama Berkas/Dokumen,Ukuran (Byte),Tautan Eksternal,Catatan',
  ];

  evidences.forEach((ev, idx) => {
    const info = indMap.get(ev.indicatorId);
    lines.push(
      [
        String(idx + 1),
        escapeCsv(info?.indicator.subSectionCode ?? ev.sectionId),
        escapeCsv(info?.indicator.kegiatan ?? '-'),
        escapeCsv(info?.indicator.indikatorKinerja ?? '-'),
        escapeCsv(info?.indicator.petugas?.trim() || '-'),
        escapeCsv(MONTH_LABELS[ev.month]),
        escapeCsv(ev.fileName),
        String(ev.fileSize),
        escapeCsv(ev.externalUrl || ''),
        escapeCsv(ev.notes || ''),
      ].join(','),
    );
  });

  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const safeName = facilityName.toUpperCase().replace(/\s+/g, '_');
  a.download = `BUKTI_DUKUNG_PKP_${year}_${safeName}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function printPkpReportViaIframe(params: {
  mode: 'full' | 'summary' | 'evidences';
  facilityName: string;
  clusterName: string;
  year: number;
  sections: PkpSection[];
  evidences: PkpEvidence[];
  evidencesByKey: Record<string, PkpEvidence[]>;
}): void {
  const { mode, facilityName, clusterName, year, sections, evidences, evidencesByKey } = params;
  const cluster = computeClusterSummary(sections);
  const sorted = [...sections].sort((a, b) => a.order - b.order);

  const isLandscape = mode === 'full';
  const todayStr = new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  let bodyContent = '';

  if (mode === 'summary') {
    const summaries = sorted.map((s) => computeSectionSummary(s));
    bodyContent = `
      <table>
        <thead>
          <tr>
            <th style="width:60px;">Bab</th>
            <th>Kelompok Pelayanan / Manajemen</th>
            <th style="text-align:right;width:70px;">Aktif</th>
            <th style="text-align:right;width:110px;">Baik / Cukup / Kurang</th>
            <th style="text-align:right;width:95px;">Capaian Riil</th>
            <th style="text-align:right;width:95px;">Hasil Kinerja</th>
            <th style="width:75px;">Kategori</th>
          </tr>
        </thead>
        <tbody>
          ${summaries
            .map((s) => {
              const cat =
                s.avgKinerja === null
                  ? 'N/A'
                  : s.avgKinerja >= 91
                    ? 'Baik'
                    : s.avgKinerja >= 81
                      ? 'Cukup'
                      : 'Kurang';
              return `
                <tr>
                  <td class="num"><strong>${esc(s.code)}</strong></td>
                  <td>${esc(s.title)}</td>
                  <td class="num">${s.activeIndicators}${s.naCount > 0 ? ` (+${s.naCount})` : ''}</td>
                  <td class="num">${s.baikCount} / ${s.cukupCount} / ${s.kurangCount}</td>
                  <td class="num">${s.avgCapaianRiil !== null ? formatIdNumber(s.avgCapaianRiil, 1) + '%' : '—'}</td>
                  <td class="num"><strong>${s.avgKinerja !== null ? formatIdNumber(s.avgKinerja, 1) + '%' : '—'}</strong></td>
                  <td>${cat}</td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
        <tfoot>
          <tr style="background:#f1f5f9;font-weight:bold;">
            <td colspan="2">Total Keseluruhan Klaster Pelayanan Manajemen</td>
            <td class="num">${cluster.activeIndicators}</td>
            <td class="num">${cluster.baikCount} / ${cluster.cukupCount} / ${cluster.kurangCount}</td>
            <td class="num">${cluster.avgCapaianRiil !== null ? formatIdNumber(cluster.avgCapaianRiil, 1) + '%' : '—'}</td>
            <td class="num">${cluster.avgKinerja !== null ? formatIdNumber(cluster.avgKinerja, 1) + '%' : '—'}</td>
            <td>${esc(cluster.rating)}</td>
          </tr>
        </tfoot>
      </table>
    `;
  } else if (mode === 'evidences') {
    const indMap = new Map<string, PkpIndicator>();
    for (const sec of sorted) {
      for (const ind of sec.indicators) {
        indMap.set(ind.id, ind);
      }
    }
    bodyContent =
      evidences.length === 0
        ? `<p style="padding:16px;border:1px solid #cbd5e1;">Belum ada berkas atau tautan bukti dukung yang diunggah.</p>`
        : `
      <table>
        <thead>
          <tr>
            <th style="width:36px;">No</th>
            <th style="width:65px;">Bab</th>
            <th>Kegiatan & Indikator</th>
            <th style="width:85px;">Bulan</th>
            <th>Nama Berkas / Tautan</th>
            <th>Catatan</th>
          </tr>
        </thead>
        <tbody>
          ${evidences
            .map((ev, idx) => {
              const ind = indMap.get(ev.indicatorId);
              return `
                <tr>
                  <td class="num">${idx + 1}</td>
                  <td class="num">${esc(ind?.subSectionCode ?? '-')}</td>
                  <td>
                    <strong>${esc(ind?.kegiatan ?? '-')}</strong><br/>
                    <span style="color:#475569;font-size:10px;">${esc(ind?.indikatorKinerja ?? '')}</span>${ind?.petugas?.trim() ? `<br/><span style="color:#0f766e;font-size:10px;">Petugas: ${esc(ind.petugas.trim())}</span>` : ''}
                  </td>
                  <td>${esc(MONTH_LABELS[ev.month])}</td>
                  <td>${esc(ev.fileName)}${ev.externalUrl ? `<br/><span style="font-size:9px;color:#0f766e;">${esc(ev.externalUrl)}</span>` : ''}</td>
                  <td>${esc(ev.notes || '—')}</td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    `;
  } else {
    const rowsHtml: string[] = [];
    for (const sec of sorted) {
      const sum = computeSectionSummary(sec);
      rowsHtml.push(`
        <tr style="background:#e2e8f0;font-weight:bold;">
          <td class="num">${esc(sec.code)}</td>
          <td colspan="7">${esc(sec.title)}</td>
          <td class="num">${sum.avgCapaianRiil !== null ? formatIdNumber(sum.avgCapaianRiil, 1) + '%' : '—'}</td>
          <td class="num">${sum.avgKinerja !== null ? formatIdNumber(sum.avgKinerja, 1) + '%' : '—'}</td>
          <td colspan="13"></td>
        </tr>
      `);

      let lastSub = '';
      for (const ind of sec.indicators) {
        if (ind.subSectionCode && ind.subSectionCode !== sec.code && ind.subSectionCode !== lastSub) {
          lastSub = ind.subSectionCode;
          rowsHtml.push(`
            <tr style="background:#f8fafc;font-weight:bold;">
              <td class="num">${esc(ind.subSectionCode)}</td>
              <td colspan="22">${esc(ind.subSectionTitle)}</td>
            </tr>
          `);
        }
        const comp = computeIndicator(ind);
        const evCount = MONTH_KEYS.reduce(
          (acc, m) => acc + (evidencesByKey[`${ind.id}__${m}`]?.length ?? 0),
          0,
        );
        rowsHtml.push(`
          <tr>
            <td class="num">${esc(ind.no)}</td>
            <td><strong>${esc(ind.kegiatan)}</strong><br/><span style="color:#475569;">${esc(ind.indikatorKinerja)}</span></td>
            <td>${esc(ind.petugas?.trim() || '—')}</td>
            <td class="num">${ind.targetPercent}${ind.targetType === 'count' ? '' : '%'}</td>
            <td>${esc(ind.satuanSasaran)}</td>
            <td class="num">${formatCompactNumber(ind.totalSasaran)}</td>
            <td class="num">${formatCompactNumber(comp.targetSasaran)}</td>
            <td class="num"><strong>${formatCompactNumber(comp.pencapaian)}</strong></td>
            <td class="num">${comp.hasilCapaianRiil !== null ? formatIdNumber(comp.hasilCapaianRiil, 1) + '%' : '—'}</td>
            <td class="num"><strong>${comp.hasilKinerja !== null ? formatIdNumber(comp.hasilKinerja, 1) + '%' : '—'}</strong></td>
            ${MONTH_KEYS.map(
              (m) => `<td class="num">${ind.months[m] !== null ? formatCompactNumber(ind.months[m]) : ''}</td>`,
            ).join('')}
            <td class="num">${evCount > 0 ? evCount : '·'}</td>
          </tr>
        `);
      }
    }

    bodyContent = `
      <table style="font-size:9px;">
        <thead>
          <tr>
            <th style="width:28px;">No</th>
            <th style="min-width:170px;">Kegiatan & Indikator Kinerja</th>
            <th style="width:90px;">Nama Petugas</th>
            <th style="width:38px;">Target</th>
            <th style="width:52px;">Satuan</th>
            <th style="width:44px;">Total Sasaran</th>
            <th style="width:44px;">Target Sasaran</th>
            <th style="width:46px;">Capai</th>
            <th style="width:44px;">Riil %</th>
            <th style="width:44px;">Kinerja %</th>
            ${MONTH_KEYS.map((m) => `<th style="width:26px;">${esc(MONTH_SHORT[m])}</th>`).join('')}
            <th style="width:30px;">Bukti</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml.join('')}
        </tbody>
      </table>
    `;
  }

  const titleLabel =
    mode === 'summary'
      ? 'Rekapitulasi Hasil Kinerja 9 Bab'
      : mode === 'evidences'
        ? 'Rekapitulasi Daftar Bukti Dukung'
        : 'Laporan Lengkap Instrumen Penghitungan';

  const html = `<!doctype html>
  <html lang="id">
    <head>
      <meta charset="utf-8" />
      <title>${esc(titleLabel)} — ${esc(facilityName)} ${year}</title>
      <style>
        @page { size: ${isLandscape ? 'A4 landscape' : 'A4 portrait'}; margin: 12mm; }
        body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; font-size: 11px; margin: 0; }
        .doc-header { border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 12px; display: flex; justify-content: space-between; align-items: flex-end; }
        .doc-title { font-size: 14px; font-weight: 700; margin: 2px 0 0 0; }
        .doc-sub { font-size: 11px; color: #475569; margin: 2px 0 0 0; }
        table { width: 100%; border-collapse: collapse; }
        th, td { border: 1px solid #cbd5e1; padding: 4px 5px; vertical-align: top; }
        th { background: #f1f5f9; font-weight: 700; text-align: left; }
        .num { text-align: right; font-variant-numeric: tabular-nums; }
        .sign-grid { margin-top: 24px; display: flex; justify-content: space-between; page-break-inside: avoid; font-size: 11px; }
        .sign-box { width: 240px; text-align: center; }
        .sign-space { height: 56px; }
      </style>
    </head>
    <body>
      <div class="doc-header">
        <div>
          <div style="font-size:10px;text-transform:uppercase;color:#475569;letter-spacing:0.04em;">
            Penilaian Kinerja Puskesmas (PKP) Tahun ${year}
          </div>
          <h1 class="doc-title">${esc(titleLabel)} — ${esc(clusterName)}</h1>
          <p class="doc-sub">${esc(facilityName)} · Capaian Kinerja Klaster: <strong>${cluster.avgKinerja !== null ? formatIdNumber(cluster.avgKinerja, 1) + '%' : '—'} (${esc(cluster.rating)})</strong></p>
        </div>
        <div style="text-align:right;font-size:10px;color:#475569;">
          Dicetak: ${esc(todayStr)}
        </div>
      </div>

      ${bodyContent}

      <div class="sign-grid">
        <div class="sign-box">
          <div>Mengetahui,</div>
          <div>Kepala ${esc(facilityName)}</div>
          <div class="sign-space"></div>
          <div><strong>( ................................................ )</strong></div>
        </div>
        <div class="sign-box">
          <div>Kebonagung, ${esc(todayStr)}</div>
          <div>Koordinator ${esc(clusterName)}</div>
          <div class="sign-space"></div>
          <div><strong>( ................................................ )</strong></div>
        </div>
      </div>
    </body>
  </html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  iframe.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      window.setTimeout(() => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      }, 1500);
    }
  };
  iframe.srcdoc = html;
}
