import {
  ClusterSummary,
  ComputedIndicator,
  MONTH_KEYS,
  MonthKey,
  PerformanceStatus,
  PkpIndicator,
  PkpSection,
  SectionSummary,
} from '../types/pkp';

export function emptyMonths(): Record<MonthKey, number | null> {
  return {
    jan: null,
    feb: null,
    mar: null,
    apr: null,
    mei: null,
    jun: null,
    jul: null,
    agu: null,
    sep: null,
    okt: null,
    nov: null,
    des: null,
  };
}

export function computeTargetSasaran(ind: PkpIndicator): number | null {
  if (ind.targetSasaranOverride !== null && Number.isFinite(ind.targetSasaranOverride)) {
    return ind.targetSasaranOverride;
  }
  if (ind.totalSasaran === null || !Number.isFinite(ind.totalSasaran)) {
    return null;
  }
  if (ind.targetType === 'count') {
    return ind.targetPercent;
  }
  return (ind.targetPercent / 100) * ind.totalSasaran;
}

export function computePencapaian(ind: PkpIndicator): number | null {
  if (ind.aggregationMode === 'manual') {
    return ind.pencapaianManual;
  }
  const vals = MONTH_KEYS.map((k) => ind.months[k]).filter(
    (v): v is number => v !== null && Number.isFinite(v),
  );
  if (vals.length === 0) {
    return ind.pencapaianManual;
  }
  if (ind.aggregationMode === 'sum') {
    return vals.reduce((acc, v) => acc + v, 0);
  }
  if (ind.aggregationMode === 'latest') {
    return vals[vals.length - 1];
  }
  if (ind.aggregationMode === 'max') {
    return Math.max(...vals);
  }
  return ind.pencapaianManual;
}

export function getStatusFromKinerja(kinerja: number | null): PerformanceStatus {
  if (kinerja === null || !Number.isFinite(kinerja)) {
    return 'belum';
  }
  if (kinerja >= 91) return 'baik';
  if (kinerja >= 81) return 'cukup';
  return 'kurang';
}

export function computeIndicator(ind: PkpIndicator): ComputedIndicator {
  const targetSasaran = computeTargetSasaran(ind);
  const pencapaian = computePencapaian(ind);
  const filledMonths = MONTH_KEYS.filter(
    (k) => ind.months[k] !== null && Number.isFinite(ind.months[k]!),
  ).length;

  if (ind.totalSasaran === null || ind.totalSasaran <= 0) {
    return {
      targetSasaran,
      pencapaian,
      hasilCapaianRiil: null,
      hasilKinerja: null,
      status: 'na',
      filledMonths,
    };
  }

  let hasilCapaianRiil: number | null = null;
  if (ind.capaianRiilOverride !== null && Number.isFinite(ind.capaianRiilOverride)) {
    hasilCapaianRiil = ind.capaianRiilOverride;
  } else if (pencapaian !== null && ind.totalSasaran > 0) {
    hasilCapaianRiil = (pencapaian / ind.totalSasaran) * 100;
  }

  let hasilKinerja: number | null = null;
  if (pencapaian !== null && targetSasaran !== null && targetSasaran > 0) {
    hasilKinerja = Math.min(100, (pencapaian / targetSasaran) * 100);
  } else if (hasilCapaianRiil !== null && ind.targetPercent > 0 && ind.targetType === 'percent') {
    hasilKinerja = Math.min(100, (hasilCapaianRiil / ind.targetPercent) * 100);
  }

  const status = getStatusFromKinerja(hasilKinerja);

  return {
    targetSasaran,
    pencapaian,
    hasilCapaianRiil,
    hasilKinerja,
    status,
    filledMonths,
  };
}

export function computeSectionSummary(section: PkpSection): SectionSummary {
  let activeIndicators = 0;
  let baikCount = 0;
  let cukupCount = 0;
  let kurangCount = 0;
  let naCount = 0;
  const riilValues: number[] = [];
  const kinerjaValues: number[] = [];

  const monthCoverage = {
    jan: 0,
    feb: 0,
    mar: 0,
    apr: 0,
    mei: 0,
    jun: 0,
    jul: 0,
    agu: 0,
    sep: 0,
    okt: 0,
    nov: 0,
    des: 0,
  };

  for (const ind of section.indicators) {
    const comp = computeIndicator(ind);
    if (comp.status === 'na') {
      naCount += 1;
    } else {
      activeIndicators += 1;
      if (comp.status === 'baik') baikCount += 1;
      else if (comp.status === 'cukup') cukupCount += 1;
      else if (comp.status === 'kurang') kurangCount += 1;
    }

    if (comp.hasilCapaianRiil !== null && Number.isFinite(comp.hasilCapaianRiil)) {
      riilValues.push(comp.hasilCapaianRiil);
    }
    if (comp.hasilKinerja !== null && Number.isFinite(comp.hasilKinerja)) {
      kinerjaValues.push(comp.hasilKinerja);
    }

    for (const m of MONTH_KEYS) {
      if (ind.months[m] !== null && Number.isFinite(ind.months[m]!)) {
        monthCoverage[m] += 1;
      }
    }
  }

  return {
    sectionId: section.id,
    code: section.code,
    title: section.title,
    totalIndicators: section.indicators.length,
    activeIndicators,
    baikCount,
    cukupCount,
    kurangCount,
    naCount,
    avgCapaianRiil:
      riilValues.length > 0
        ? riilValues.reduce((a, b) => a + b, 0) / riilValues.length
        : null,
    avgKinerja:
      kinerjaValues.length > 0
        ? kinerjaValues.reduce((a, b) => a + b, 0) / kinerjaValues.length
        : null,
    monthCoverage,
  };
}

export function computeClusterSummary(sections: PkpSection[]): ClusterSummary {
  let totalIndicators = 0;
  let activeIndicators = 0;
  let baikCount = 0;
  let cukupCount = 0;
  let kurangCount = 0;
  let naCount = 0;
  const allRiil: number[] = [];
  const allKinerja: number[] = [];

  for (const sec of sections) {
    for (const ind of sec.indicators) {
      totalIndicators += 1;
      const comp = computeIndicator(ind);
      if (comp.status === 'na') {
        naCount += 1;
      } else {
        activeIndicators += 1;
        if (comp.status === 'baik') baikCount += 1;
        else if (comp.status === 'cukup') cukupCount += 1;
        else if (comp.status === 'kurang') kurangCount += 1;
      }
      if (comp.hasilCapaianRiil !== null && Number.isFinite(comp.hasilCapaianRiil)) {
        allRiil.push(comp.hasilCapaianRiil);
      }
      if (comp.hasilKinerja !== null && Number.isFinite(comp.hasilKinerja)) {
        allKinerja.push(comp.hasilKinerja);
      }
    }
  }

  const avgKinerja =
    allKinerja.length > 0
      ? allKinerja.reduce((a, b) => a + b, 0) / allKinerja.length
      : null;
  const avgCapaianRiil =
    allRiil.length > 0 ? allRiil.reduce((a, b) => a + b, 0) / allRiil.length : null;

  let rating: ClusterSummary['rating'] = 'Belum Dinilai';
  if (avgKinerja !== null) {
    if (avgKinerja >= 91) rating = 'Baik';
    else if (avgKinerja >= 81) rating = 'Cukup';
    else rating = 'Kurang';
  }

  return {
    totalIndicators,
    activeIndicators,
    baikCount,
    cukupCount,
    kurangCount,
    naCount,
    avgCapaianRiil,
    avgKinerja,
    rating,
  };
}

export function formatIdNumber(val: number | null, decimals = 1): string {
  if (val === null || !Number.isFinite(val)) return '—';
  return new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: Number.isInteger(val) && decimals === 0 ? 0 : decimals,
    maximumFractionDigits: decimals,
  }).format(val);
}

export function formatCompactNumber(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '—';
  if (Number.isInteger(val)) {
    return new Intl.NumberFormat('id-ID').format(val);
  }
  return new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(val);
}
