import { MONTH_KEYS, PkpIndicator, PkpSection } from '../types/pkp';
import { computeIndicator } from './pkpCalculations';

function escapeCsvCell(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function formatCsvNum(val: number | null, decimals?: number): string {
  if (val === null || !Number.isFinite(val)) return '';
  if (decimals !== undefined) {
    return val.toFixed(decimals).replace('.', ',');
  }
  return String(val).replace('.', ',');
}

export function exportSectionsToCsv(
  facilityName: string,
  clusterName: string,
  year: number,
  sections: PkpSection[],
): string {
  const lines: string[] = [];
  lines.push(',,,,,,,,,,,,,,,,,,,,,,');
  lines.push(`Instrumen Penghitungan ${clusterName} — ${facilityName} (${year}),,,,,,,,,,,,,,,,,,,,,,`);
  lines.push(',,,,,,,,,,,,,,,,,,,,,,');
  lines.push(
    'No,Kegiatan,Indikator Kinerja,Target  tahun ' +
      year +
      ',Satuan Sasaran,Total sasaran,Target Sasaran,Pencapaian (dalam satuan sasaran),Hasil Capaian Riil,Hasil Kinerja Puskesmas,JANUARI,PEBRUARI,MARET,APRIL,MEI,JUNI,JULI,AGUSTUS,SEPTEMBER,OKTOBER,NOPEMBER,DESEMBER,Nama Petugas',
  );
  lines.push('(1),(2),(3),(4),(5),(6),(7),(8),(9),(10),(1),(2),(3),(4),(5),(6),(7),(8),(9),(10),(11),(12),Petugas');

  const sortedSections = [...sections].sort((a, b) => a.order - b.order);

  for (const sec of sortedSections) {
    const secValues = sec.indicators
      .map((i) => computeIndicator(i))
      .filter((c) => c.hasilKinerja !== null);
    const secAvgRiil =
      secValues.length > 0
        ? secValues.reduce((a, c) => a + (c.hasilCapaianRiil ?? 0), 0) / secValues.length
        : null;
    const secAvgKinerja =
      secValues.length > 0
        ? secValues.reduce((a, c) => a + (c.hasilKinerja ?? 0), 0) / secValues.length
        : null;

    lines.push(
      [
        escapeCsvCell(`${sec.code} ${sec.title}`),
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        escapeCsvCell(formatCsvNum(secAvgRiil, 2)),
        escapeCsvCell(formatCsvNum(secAvgKinerja, 1)),
        ...Array(13).fill(''),
      ].join(','),
    );

    let lastSubCode = '';
    for (const ind of sec.indicators) {
      if (ind.subSectionCode && ind.subSectionCode !== sec.code && ind.subSectionCode !== lastSubCode) {
        lastSubCode = ind.subSectionCode;
        lines.push(
          [
            escapeCsvCell(`${ind.subSectionCode} ${ind.subSectionTitle}`),
            ...Array(22).fill(''),
          ].join(','),
        );
      }

      const comp = computeIndicator(ind);
      const targetDisplay =
        ind.targetType === 'count' ? String(ind.targetPercent) : `${ind.targetPercent}%`;

      lines.push(
        [
          escapeCsvCell(ind.no),
          escapeCsvCell(ind.kegiatan),
          escapeCsvCell(ind.indikatorKinerja),
          escapeCsvCell(targetDisplay),
          escapeCsvCell(ind.satuanSasaran),
          escapeCsvCell(formatCsvNum(ind.totalSasaran)),
          escapeCsvCell(formatCsvNum(comp.targetSasaran)),
          escapeCsvCell(formatCsvNum(comp.pencapaian)),
          escapeCsvCell(formatCsvNum(comp.hasilCapaianRiil, 2)),
          escapeCsvCell(formatCsvNum(comp.hasilKinerja, 1)),
          ...MONTH_KEYS.map((m) => escapeCsvCell(formatCsvNum(ind.months[m]))),
          escapeCsvCell(ind.petugas ?? ''),
        ].join(','),
      );
    }
  }

  return lines.join('\r\n');
}

export function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i += 1) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        current += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(current);
      current = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(current);
      rows.push(row);
      row = [];
      current = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(current);
      rows.push(row);
      row = [];
      current = '';
    } else {
      current += ch;
    }
  }

  if (current.length > 0 || row.length > 0) {
    row.push(current);
    rows.push(row);
  }
  return rows;
}

function parseLocaleNum(raw: string | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace('%', '');
  if (!cleaned || cleaned === '#DIV/0!' || cleaned === '#VALUE!' || cleaned === '—') {
    return null;
  }
  const normalized = cleaned.replace(',', '.');
  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

export function applyImportedCsvToSections(
  csvText: string,
  currentSections: PkpSection[],
): { updatedSections: PkpSection[]; matchedCount: number } {
  const rows = parseCsvRows(csvText);
  let matchedCount = 0;

  const lookup = new Map<string, { sectionIdx: number; indIdx: number }>();
  currentSections.forEach((sec, sIdx) => {
    sec.indicators.forEach((ind, iIdx) => {
      const key = `${ind.kegiatan.trim().toLowerCase()}||${ind.indikatorKinerja.trim().toLowerCase()}`;
      lookup.set(key, { sectionIdx: sIdx, indIdx: iIdx });
    });
  });

  const cloned: PkpSection[] = currentSections.map((sec) => ({
    ...sec,
    indicators: sec.indicators.map((ind) => ({
      ...ind,
      months: { ...ind.months },
    })),
  }));

  for (const cols of rows) {
    if (cols.length < 10) continue;
    const kegiatan = (cols[1] ?? '').trim();
    const indikator = (cols[2] ?? '').trim();
    if (!kegiatan || !indikator || kegiatan === 'Kegiatan' || kegiatan === '(2)') continue;

    const key = `${kegiatan.toLowerCase()}||${indikator.toLowerCase()}`;
    const match = lookup.get(key);
    if (!match) continue;

    const targetRaw = (cols[3] ?? '').trim();
    const targetNum = parseLocaleNum(targetRaw);
    const totalSasaran = parseLocaleNum(cols[5]);
    const pencapaian = parseLocaleNum(cols[7]);

    const targetInd: PkpIndicator = cloned[match.sectionIdx].indicators[match.indIdx];
    if (targetNum !== null) {
      targetInd.targetPercent = targetNum;
      targetInd.targetType = targetRaw.includes('%') ? 'percent' : targetInd.targetType;
    }
    if ((cols[4] ?? '').trim()) {
      targetInd.satuanSasaran = cols[4].trim();
    }
    if (cols[5] !== undefined && cols[5].trim() !== '') {
      targetInd.totalSasaran = totalSasaran;
    }

    MONTH_KEYS.forEach((m, idx) => {
      const cellVal = parseLocaleNum(cols[10 + idx]);
      targetInd.months[m] = cellVal;
    });

    if (pencapaian !== null && targetInd.aggregationMode === 'manual') {
      targetInd.pencapaianManual = pencapaian;
    }
    if (cols[22] !== undefined && cols[22].trim() !== '') {
      targetInd.petugas = cols[22].trim().slice(0, 120);
    }

    matchedCount += 1;
  }

  return { updatedSections: cloned, matchedCount };
}
