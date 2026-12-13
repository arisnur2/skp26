import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';

export interface SupabaseCredentialRecord {
  userId: string;
  salt: string;
  passwordHash: string;
  version: number;
  updatedAt: string;
  updatedBy: string;
}

export interface SupabaseStaffAccountRecord extends SupabaseCredentialRecord {
  id: string;
  label: string;
}

export interface SupabaseWorkspaceRecord {
  facilityName: string;
  clusterName: string;
  year: number;
  sections: unknown[];
  evidences: unknown[];
  updatedAt: string;
  updatedBy: string;
}

const DEFAULT_WORKSPACE_ID = 'kebonagung-2026';

let cachedClient: SupabaseClient | null = null;
let cachedConfigKey = '';
let bucketEnsured = false;

function getSupabaseCredentials(): { url: string; serviceKey: string } | null {
  const rawUrl = process.env.SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!rawUrl || !serviceKey) return null;
  const url = rawUrl.replace(/\/+$/, '').replace(/\/rest\/v1$/i, '');
  if (!url.startsWith('https://') && !url.startsWith('http://')) return null;
  return { url, serviceKey };
}

export function isSupabaseEnabled(): boolean {
  return getSupabaseCredentials() !== null;
}

export function getSupabaseStorageBucket(): string {
  const raw = process.env.SUPABASE_STORAGE_BUCKET?.trim();
  return raw && /^[a-z0-9._-]{3,63}$/.test(raw) ? raw : 'pkp-bukti-dukung';
}

function getClient(): SupabaseClient | null {
  const creds = getSupabaseCredentials();
  if (!creds) return null;
  const key = `${creds.url}::${creds.serviceKey.length}`;
  if (!cachedClient || cachedConfigKey !== key) {
    cachedClient = createClient(creds.url, creds.serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
      global: {
        headers: {
          'User-Agent': 'pkp-kebonagung-server/1.0',
        },
      },
    });
    cachedConfigKey = key;
    bucketEnsured = false;
  }
  return cachedClient;
}

export async function ensureSupabaseStorageBucket(): Promise<void> {
  if (bucketEnsured) return;
  const client = getClient();
  if (!client) return;
  const bucket = getSupabaseStorageBucket();

  const { data } = await client.storage.getBucket(bucket);
  if (!data) {
    await client.storage.createBucket(bucket, {
      public: false,
      fileSizeLimit: 12 * 1024 * 1024,
    });
  }
  bucketEnsured = true;
}

interface StaffAccountRow {
  id: string;
  user_id: string;
  label: string | null;
  salt: string;
  password_hash: string;
  version: number;
  updated_at: string;
  updated_by: string;
}

function mapStaffRow(row: StaffAccountRow): SupabaseStaffAccountRecord {
  return {
    id: row.id,
    userId: row.user_id,
    label: row.label ?? '',
    salt: row.salt,
    passwordHash: row.password_hash,
    version: row.version,
    updatedAt: row.updated_at,
    updatedBy: row.updated_by,
  };
}

export async function sbListStaffAccounts(
  seedDefaults: SupabaseStaffAccountRecord[],
): Promise<SupabaseStaffAccountRecord[] | null> {
  const client = getClient();
  if (!client) return null;

  const { data, error } = await client
    .from('pkp_staff_accounts')
    .select('id, user_id, label, salt, password_hash, version, updated_at, updated_by')
    .order('updated_at', { ascending: true });

  if (error) {
    throw new Error(`Supabase staff query failed: ${error.message}`);
  }

  const rows = (data ?? []) as StaffAccountRow[];
  if (rows.length === 0 && seedDefaults.length > 0) {
    const payload = seedDefaults.map((acc) => ({
      id: acc.id,
      user_id: acc.userId,
      label: acc.label,
      salt: acc.salt,
      password_hash: acc.passwordHash,
      version: acc.version,
      updated_at: acc.updatedAt,
      updated_by: acc.updatedBy,
    }));
    await client
      .from('pkp_staff_accounts')
      .upsert(payload, { onConflict: 'id', ignoreDuplicates: true });

    const { data: reRead, error: reErr } = await client
      .from('pkp_staff_accounts')
      .select('id, user_id, label, salt, password_hash, version, updated_at, updated_by')
      .order('updated_at', { ascending: true });

    if (reErr) {
      throw new Error(`Supabase staff re-read failed: ${reErr.message}`);
    }
    return ((reRead ?? []) as StaffAccountRow[]).map(mapStaffRow);
  }

  return rows.map(mapStaffRow);
}

export async function sbUpsertStaffAccount(acc: SupabaseStaffAccountRecord): Promise<void> {
  const client = getClient();
  if (!client) return;

  const { error } = await client.from('pkp_staff_accounts').upsert(
    {
      id: acc.id,
      user_id: acc.userId,
      label: acc.label,
      salt: acc.salt,
      password_hash: acc.passwordHash,
      version: acc.version,
      updated_at: acc.updatedAt,
      updated_by: acc.updatedBy,
    },
    { onConflict: 'id' },
  );
  if (error) {
    throw new Error(`Supabase staff upsert failed: ${error.message}`);
  }
}

export async function sbDeleteStaffAccount(accountId: string): Promise<boolean> {
  const client = getClient();
  if (!client) return false;

  const { data, error } = await client
    .from('pkp_staff_accounts')
    .delete()
    .eq('id', accountId)
    .select('id');

  if (error) {
    throw new Error(`Supabase staff delete failed: ${error.message}`);
  }
  return Array.isArray(data) && data.length > 0;
}

interface AdminCredentialRow {
  id: string;
  user_id: string;
  salt: string;
  password_hash: string;
  version: number;
  updated_at: string;
  updated_by: string;
}

export async function sbGetAdminCredential(): Promise<SupabaseCredentialRecord | null> {
  const client = getClient();
  if (!client) return null;

  const { data, error } = await client
    .from('pkp_admin_credentials')
    .select('id, user_id, salt, password_hash, version, updated_at, updated_by')
    .eq('id', 'primary')
    .maybeSingle();

  if (error) {
    throw new Error(`Supabase admin read failed: ${error.message}`);
  }
  if (!data) return null;
  const row = data as AdminCredentialRow;
  return {
    userId: row.user_id,
    salt: row.salt,
    passwordHash: row.password_hash,
    version: row.version,
    updatedAt: row.updated_at,
    updatedBy: row.updated_by,
  };
}

export async function sbInsertAdminCredentialOnce(
  record: SupabaseCredentialRecord,
): Promise<'ok' | 'conflict'> {
  const client = getClient();
  if (!client) return 'conflict';

  const { error } = await client.from('pkp_admin_credentials').insert({
    id: 'primary',
    user_id: record.userId,
    salt: record.salt,
    password_hash: record.passwordHash,
    version: record.version,
    updated_at: record.updatedAt,
    updated_by: record.updatedBy,
  });

  if (error) {
    if (error.code === '23505') return 'conflict';
    throw new Error(`Supabase admin claim failed: ${error.message}`);
  }
  return 'ok';
}

export async function sbUpsertAdminCredential(record: SupabaseCredentialRecord): Promise<void> {
  const client = getClient();
  if (!client) return;

  const { error } = await client.from('pkp_admin_credentials').upsert(
    {
      id: 'primary',
      user_id: record.userId,
      salt: record.salt,
      password_hash: record.passwordHash,
      version: record.version,
      updated_at: record.updatedAt,
      updated_by: record.updatedBy,
    },
    { onConflict: 'id' },
  );

  if (error) {
    throw new Error(`Supabase admin upsert failed: ${error.message}`);
  }
}

interface WorkspaceRow {
  id: string;
  facility_name: string;
  cluster_name: string;
  year: number;
  sections: unknown;
  evidences: unknown;
  updated_at: string;
  updated_by: string;
}

export async function sbGetWorkspace(): Promise<SupabaseWorkspaceRecord | null> {
  const client = getClient();
  if (!client) return null;

  const { data, error } = await client
    .from('pkp_workspaces')
    .select('id, facility_name, cluster_name, year, sections, evidences, updated_at, updated_by')
    .eq('id', DEFAULT_WORKSPACE_ID)
    .maybeSingle();

  if (error) {
    throw new Error(`Supabase workspace read failed: ${error.message}`);
  }
  if (!data) return null;
  const row = data as WorkspaceRow;
  return {
    facilityName: row.facility_name,
    clusterName: row.cluster_name,
    year: row.year,
    sections: Array.isArray(row.sections) ? row.sections : [],
    evidences: Array.isArray(row.evidences) ? row.evidences : [],
    updatedAt: row.updated_at,
    updatedBy: row.updated_by,
  };
}

export async function sbUpsertWorkspace(record: SupabaseWorkspaceRecord): Promise<void> {
  const client = getClient();
  if (!client) return;

  const { error } = await client.from('pkp_workspaces').upsert(
    {
      id: DEFAULT_WORKSPACE_ID,
      facility_name: record.facilityName,
      cluster_name: record.clusterName,
      year: record.year,
      sections: record.sections,
      evidences: record.evidences,
      updated_at: record.updatedAt,
      updated_by: record.updatedBy,
    },
    { onConflict: 'id' },
  );

  if (error) {
    throw new Error(`Supabase workspace save failed: ${error.message}`);
  }
}

export async function sbUploadEvidenceFile(
  evidenceId: string,
  mimeType: string,
  buffer: Buffer,
): Promise<void> {
  const client = getClient();
  if (!client) return;
  await ensureSupabaseStorageBucket();

  const bucket = getSupabaseStorageBucket();
  const objectPath = `evidences/${evidenceId}`;
  const { error } = await client.storage.from(bucket).upload(objectPath, buffer, {
    contentType: mimeType || 'application/octet-stream',
    upsert: true,
  });

  if (error) {
    throw new Error(`Supabase storage upload failed: ${error.message}`);
  }
}

export async function sbDownloadEvidenceFile(
  evidenceId: string,
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  const client = getClient();
  if (!client) return null;

  const bucket = getSupabaseStorageBucket();
  const objectPath = `evidences/${evidenceId}`;
  const { data, error } = await client.storage.from(bucket).download(objectPath);
  if (error || !data) {
    return null;
  }
  const arrayBuf = await data.arrayBuffer();
  return {
    buffer: Buffer.from(arrayBuf),
    mimeType: data.type || 'application/octet-stream',
  };
}

export async function sbDeleteEvidenceFile(evidenceId: string): Promise<void> {
  const client = getClient();
  if (!client) return;

  const bucket = getSupabaseStorageBucket();
  const objectPath = `evidences/${evidenceId}`;
  await client.storage.from(bucket).remove([objectPath]);
}
