export type MonthKey =
  | 'jan'
  | 'feb'
  | 'mar'
  | 'apr'
  | 'mei'
  | 'jun'
  | 'jul'
  | 'agu'
  | 'sep'
  | 'okt'
  | 'nov'
  | 'des';

export const MONTH_KEYS: MonthKey[] = [
  'jan',
  'feb',
  'mar',
  'apr',
  'mei',
  'jun',
  'jul',
  'agu',
  'sep',
  'okt',
  'nov',
  'des',
];

export const MONTH_LABELS: Record<MonthKey, string> = {
  jan: 'Januari',
  feb: 'Pebruari',
  mar: 'Maret',
  apr: 'April',
  mei: 'Mei',
  jun: 'Juni',
  jul: 'Juli',
  agu: 'Agustus',
  sep: 'September',
  okt: 'Oktober',
  nov: 'Nopember',
  des: 'Desember',
};

export const MONTH_SHORT: Record<MonthKey, string> = {
  jan: 'Jan',
  feb: 'Peb',
  mar: 'Mar',
  apr: 'Apr',
  mei: 'Mei',
  jun: 'Jun',
  jul: 'Jul',
  agu: 'Agu',
  sep: 'Sep',
  okt: 'Okt',
  nov: 'Nop',
  des: 'Des',
};

export type AggregationMode = 'sum' | 'latest' | 'max' | 'manual';

export type PerformanceStatus = 'baik' | 'cukup' | 'kurang' | 'na' | 'belum';

export interface PkpIndicator {
  id: string;
  no: string;
  subSectionCode: string;
  subSectionTitle: string;
  kegiatan: string;
  indikatorKinerja: string;
  targetPercent: number;
  targetType: 'percent' | 'count';
  satuanSasaran: string;
  totalSasaran: number | null;
  targetSasaranOverride: number | null;
  pencapaianManual: number | null;
  capaianRiilOverride: number | null;
  aggregationMode: AggregationMode;
  months: Record<MonthKey, number | null>;
  notes: string;
  petugas?: string;
}

export interface PkpSection {
  id: string;
  workspaceId: string;
  code: string;
  title: string;
  order: number;
  ownerId: string;
  indicators: PkpIndicator[];
  updatedAt?: unknown;
}

export interface PkpWorkspace {
  id: string;
  facilityName: string;
  clusterName: string;
  year: number;
  ownerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ComputedIndicator {
  targetSasaran: number | null;
  pencapaian: number | null;
  hasilCapaianRiil: number | null;
  hasilKinerja: number | null;
  status: PerformanceStatus;
  filledMonths: number;
}

export interface SectionSummary {
  sectionId: string;
  code: string;
  title: string;
  totalIndicators: number;
  activeIndicators: number;
  baikCount: number;
  cukupCount: number;
  kurangCount: number;
  naCount: number;
  avgCapaianRiil: number | null;
  avgKinerja: number | null;
  monthCoverage: Record<MonthKey, number>;
}

export interface ClusterSummary {
  totalIndicators: number;
  activeIndicators: number;
  baikCount: number;
  cukupCount: number;
  kurangCount: number;
  naCount: number;
  avgCapaianRiil: number | null;
  avgKinerja: number | null;
  rating: 'Baik' | 'Cukup' | 'Kurang' | 'Belum Dinilai';
}

export interface PkpEvidence {
  id: string;
  workspaceId: string;
  sectionId: string;
  indicatorId: string;
  month: MonthKey;
  fileName: string;
  mimeType: string;
  fileSize: number;
  externalUrl: string;
  notes: string;
  ownerId: string;
  createdAt?: unknown;
  createdAtIso?: string;
}

export interface AppAuthSession {
  token: string;
  userId: string;
  role: 'staff' | 'admin';
  expiresAt: number;
}

export interface StaffAccountSummary {
  id: string;
  userId: string;
  label: string;
  updatedAt: string;
  updatedBy: string;
}
