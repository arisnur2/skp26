import { scryptSync } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';

interface CfEnv {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SUPABASE_STORAGE_BUCKET?: string;
  SESSION_SECRET?: string;
  PKP_ADMIN_USER_ID?: string;
  PKP_ADMIN_PASSWORD?: string;
  PKP_STAFF_USER_ID?: string;
  PKP_STAFF_PASSWORD?: string;
  FIREBASE_PROJECT_ID?: string;
}

interface CfPagesContext {
  request: Request;
  env: CfEnv;
  params?: Record<string, string | string[]>;
}

interface CredentialRecord {
  userId: string;
  salt: string;
  passwordHash: string;
  version: number;
  updatedAt: string;
  updatedBy: string;
}

interface StaffAccountRecord extends CredentialRecord {
  id: string;
  label: string;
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

interface AdminCredentialRow {
  id: string;
  user_id: string;
  salt: string;
  password_hash: string;
  version: number;
  updated_at: string;
  updated_by: string;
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

interface WorkspaceRecord {
  facilityName: string;
  clusterName: string;
  year: number;
  sections: unknown[];
  evidences: unknown[];
  updatedAt: string;
  updatedBy: string;
}

interface SessionTokenPayload {
  sub: string;
  uid?: string;
  role: 'staff' | 'admin';
  ver: number;
  iat: number;
  exp: number;
}

const ADMIN_GOOGLE_EMAIL = 'arisnurhidayanto@gmail.com';
const DEFAULT_FIREBASE_PROJECT_ID = 'chat1-aa2b0';
const DEFAULT_WORKSPACE_ID = 'kebonagung-2026';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const PBKDF2_ITERATIONS = 100_000;
const SAFE_EVIDENCE_ID_RE = /^[a-zA-Z0-9_-]{4,80}$/;
const MAX_EVIDENCE_BYTES = 10 * 1024 * 1024;
const MAX_STANDARD_BODY_BYTES = 5 * 1024 * 1024;
const MAX_EVIDENCE_BODY_BYTES = 16 * 1024 * 1024;

// Initial salted scrypt digests (no plaintext password stored in source)
const DEFAULT_STAFF_SEED: StaffAccountRecord = {
  id: 'staff-tu',
  userId: 'kebonagung.tu@gmail.com',
  label: 'Tata Usaha / Umum',
  salt: '50b013d122d08e5c76d4cf8f595b0752',
  passwordHash:
    'ee0deb907f65892468a220c4317dba8a692ce26cfabe61dc68af25e9c8f20f8c7112f8e79a7c6dbe0cc25d318aef826a5a0a925563277081f0b7d4e4b52cfaf2',
  version: 1,
  updatedAt: '2026-01-01T00:00:00.000Z',
  updatedBy: 'system',
};

const DEFAULT_KLUSTER1_SEED: StaffAccountRecord = {
  id: 'staff-kluster1',
  userId: 'kluster1',
  label: 'Karyawan Pengisi Data (Klaster 1)',
  salt: 'e6ff7dee296e86695cee5dda42e08c6e',
  passwordHash:
    'a0766efd36763bb7e3dc1edd5e3011a0558ddfa902a5626efc00b4ddbe97f9cd8fb4faf7714d0e7d8524fd99215093ecd69875ea754f4ebfb4a5933bfe547f2e',
  version: 1,
  updatedAt: '2026-12-12T00:00:00.000Z',
  updatedBy: 'system',
};

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

let ephemeralFallbackSigningKey: string | null = null;
let cachedSupabaseClient: SupabaseClient | null = null;
let cachedSupabaseConfigKey = '';
let bucketEnsured = false;

const loginAttempts = new Map<string, { count: number; resetAt: number }>();

interface CachedGoogleJwks {
  expiresAt: number;
  keys: Array<JsonWebKey & { kid?: string; alg?: string; use?: string }>;
}

let cachedGoogleJwks: CachedGoogleJwks | null = null;

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i]!.toString(16).padStart(2, '0');
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array | null {
  if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) {
    return null;
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i]! ^ b[i]!;
  }
  return diff === 0;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(input: string): Uint8Array | null {
  try {
    const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + '='.repeat(padLen);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function decodeBase64Strict(rawBase64: string): Uint8Array | null {
  try {
    const cleaned = rawBase64.replace(/\s+/g, '');
    if (!cleaned || !/^[A-Za-z0-9+/=]+$/.test(cleaned)) return null;
    const binary = atob(cleaned);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function getSigningKey(env: CfEnv): string {
  const configured = env.SESSION_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }
  if (!ephemeralFallbackSigningKey) {
    const randomBytes = new Uint8Array(32);
    crypto.getRandomValues(randomBytes);
    ephemeralFallbackSigningKey = bytesToHex(randomBytes);
  }
  return ephemeralFallbackSigningKey;
}

async function derivePbkdf2Hex(
  password: string,
  salt: string,
  iterations: number,
  byteLength: number,
): Promise<string> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: textEncoder.encode(salt),
      iterations,
    },
    keyMaterial,
    byteLength * 8,
  );
  return bytesToHex(new Uint8Array(derivedBits));
}

async function hashPassword(
  password: string,
  existingSalt?: string,
): Promise<{ salt: string; hash: string }> {
  let salt = existingSalt;
  if (!salt) {
    const randomBytes = new Uint8Array(16);
    crypto.getRandomValues(randomBytes);
    salt = bytesToHex(randomBytes);
  }
  const digestHex = await derivePbkdf2Hex(password, salt, PBKDF2_ITERATIONS, 32);
  return {
    salt,
    hash: `pbkdf2$${PBKDF2_ITERATIONS}$${digestHex}`,
  };
}

async function verifyPassword(
  password: string,
  salt: string,
  expectedHash: string,
): Promise<boolean> {
  if (expectedHash.startsWith('pbkdf2$')) {
    const parts = expectedHash.split('$');
    if (parts.length !== 3) return false;
    const iterations = Number.parseInt(parts[1] ?? '', 10);
    const hexDigest = parts[2] ?? '';
    if (!Number.isFinite(iterations) || iterations < 10_000 || iterations > 300_000) {
      return false;
    }
    const expectedBytes = hexToBytes(hexDigest);
    if (!expectedBytes || expectedBytes.length === 0) return false;
    const derivedHex = await derivePbkdf2Hex(password, salt, iterations, expectedBytes.length);
    const derivedBytes = hexToBytes(derivedHex);
    if (!derivedBytes) return false;
    return constantTimeEqual(derivedBytes, expectedBytes);
  }

  // Legacy scrypt hex verification via Cloudflare nodejs_compat node:crypto
  const expectedBytes = hexToBytes(expectedHash);
  if (!expectedBytes || expectedBytes.length === 0) return false;
  try {
    const derived = scryptSync(password, salt, expectedBytes.length, {
      N: 16384,
      r: 8,
      p: 1,
      maxmem: 32 * 1024 * 1024,
    });
    return constantTimeEqual(new Uint8Array(derived), expectedBytes);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`SCRYPT_VERIFY_ERROR: ${detail}`);
  }
}

async function signSessionToken(payload: SessionTokenPayload, env: CfEnv): Promise<string> {
  const encoded = toBase64Url(textEncoder.encode(JSON.stringify(payload)));
  const key = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(getSigningKey(env)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, textEncoder.encode(encoded));
  const sig = toBase64Url(new Uint8Array(sigBuf));
  return `${encoded}.${sig}`;
}

async function verifySessionTokenFormat(
  token: string,
  env: CfEnv,
  expectedRole?: 'staff' | 'admin',
): Promise<SessionTokenPayload | null> {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const providedSigBytes = fromBase64Url(providedSig);
  if (!providedSigBytes) return null;

  const key = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(getSigningKey(env)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  );
  const validSig = await crypto.subtle.verify(
    'HMAC',
    key,
    toArrayBuffer(providedSigBytes),
    textEncoder.encode(encoded),
  );
  if (!validSig) return null;

  try {
    const payloadBytes = fromBase64Url(encoded);
    if (!payloadBytes) return null;
    const parsed = JSON.parse(textDecoder.decode(payloadBytes)) as Partial<SessionTokenPayload>;
    if (
      typeof parsed.sub !== 'string' ||
      (parsed.role !== 'staff' && parsed.role !== 'admin') ||
      typeof parsed.ver !== 'number' ||
      typeof parsed.exp !== 'number' ||
      typeof parsed.iat !== 'number'
    ) {
      return null;
    }
    if (expectedRole && parsed.role !== expectedRole) return null;
    if (Date.now() > parsed.exp) return null;
    return parsed as SessionTokenPayload;
  } catch {
    return null;
  }
}

async function getGoogleSecureTokenJwks(): Promise<
  Array<JsonWebKey & { kid?: string; alg?: string; use?: string }>
> {
  const now = Date.now();
  if (cachedGoogleJwks && now < cachedGoogleJwks.expiresAt) {
    return cachedGoogleJwks.keys;
  }

  const res = await fetch(
    'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com',
  );
  if (!res.ok) {
    throw new Error('Gagal mengambil kunci verifikasi Google Auth.');
  }
  const cacheControl = res.headers.get('cache-control') ?? '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const maxAgeSec = maxAgeMatch ? Number.parseInt(maxAgeMatch[1] ?? '3600', 10) : 3600;
  const body = (await res.json()) as {
    keys?: Array<JsonWebKey & { kid?: string; alg?: string; use?: string }>;
  };
  const keys = Array.isArray(body.keys) ? body.keys : [];
  cachedGoogleJwks = {
    keys,
    expiresAt: now + Math.max(60, Math.min(maxAgeSec, 86400)) * 1000,
  };
  return keys;
}

async function verifyFirebaseGoogleIdToken(
  token: string,
  env: CfEnv,
): Promise<{ uid: string; email?: string; email_verified?: boolean } | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) return null;

  try {
    const headerBytes = fromBase64Url(headerB64);
    const payloadBytes = fromBase64Url(payloadB64);
    const sigBytes = fromBase64Url(sigB64);
    if (!headerBytes || !payloadBytes || !sigBytes) return null;

    const header = JSON.parse(textDecoder.decode(headerBytes)) as {
      alg?: string;
      kid?: string;
    };
    const payload = JSON.parse(textDecoder.decode(payloadBytes)) as {
      aud?: unknown;
      iss?: unknown;
      sub?: unknown;
      exp?: unknown;
      iat?: unknown;
      auth_time?: unknown;
      email?: unknown;
      email_verified?: unknown;
    };

    if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
      return null;
    }

    const projectId = env.FIREBASE_PROJECT_ID?.trim() || DEFAULT_FIREBASE_PROJECT_ID;
    const expectedIss = `https://securetoken.google.com/${projectId}`;
    const nowSec = Math.floor(Date.now() / 1000);

    if (
      payload.aud !== projectId ||
      payload.iss !== expectedIss ||
      typeof payload.sub !== 'string' ||
      payload.sub.length === 0 ||
      payload.sub.length > 128 ||
      typeof payload.exp !== 'number' ||
      payload.exp <= nowSec ||
      typeof payload.iat !== 'number' ||
      payload.iat > nowSec + 300
    ) {
      return null;
    }

    const keys = await getGoogleSecureTokenJwks();
    const matchedJwk = keys.find((k) => k.kid === header.kid);
    if (!matchedJwk) return null;

    const cryptoKey = await crypto.subtle.importKey(
      'jwk',
      matchedJwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    );

    const verified = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      cryptoKey,
      toArrayBuffer(sigBytes),
      textEncoder.encode(`${headerB64}.${payloadB64}`),
    );
    if (!verified) return null;

    return {
      uid: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : undefined,
      email_verified: payload.email_verified === true,
    };
  } catch {
    return null;
  }
}

function normalizeSupabaseUrl(rawUrl: string | undefined): string | null {
  if (!rawUrl) return null;
  const cleaned = rawUrl.trim().replace(/\/+$/, '').replace(/\/rest\/v1$/i, '');
  if (!cleaned.startsWith('https://') && !cleaned.startsWith('http://')) {
    return null;
  }
  return cleaned;
}

function getSupabaseClient(env: CfEnv): SupabaseClient | null {
  const url = normalizeSupabaseUrl(env.SUPABASE_URL);
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceKey) return null;

  const configKey = `${url}::${serviceKey.length}`;
  if (!cachedSupabaseClient || cachedSupabaseConfigKey !== configKey) {
    cachedSupabaseClient = createClient(url, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
      global: {
        headers: {
          'User-Agent': 'pkp-kebonagung-worker/1.0',
        },
      },
    });
    cachedSupabaseConfigKey = configKey;
    bucketEnsured = false;
  }
  return cachedSupabaseClient;
}

function getSupabaseBucket(env: CfEnv): string {
  const raw = env.SUPABASE_STORAGE_BUCKET?.trim();
  return raw && /^[a-z0-9._-]{3,63}$/.test(raw) ? raw : 'pkp-bukti-dukung';
}

async function ensureSupabaseBucket(client: SupabaseClient, env: CfEnv): Promise<void> {
  if (bucketEnsured) return;
  const bucket = getSupabaseBucket(env);
  const { data } = await client.storage.getBucket(bucket);
  if (!data) {
    await client.storage.createBucket(bucket, {
      public: false,
      fileSizeLimit: 12 * 1024 * 1024,
    });
  }
  bucketEnsured = true;
}

function mapStaffRow(row: StaffAccountRow): StaffAccountRecord {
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

async function buildInitialStaffSeeds(env: CfEnv): Promise<StaffAccountRecord[]> {
  const envUserId = env.PKP_STAFF_USER_ID?.trim().toLowerCase();
  const envPassword = env.PKP_STAFF_PASSWORD;

  let primaryRecord: StaffAccountRecord = {
    ...DEFAULT_STAFF_SEED,
    userId: envUserId && envUserId.length >= 3 ? envUserId : DEFAULT_STAFF_SEED.userId,
  };

  if (envPassword && envPassword.length >= 6) {
    const { salt, hash } = await hashPassword(envPassword);
    primaryRecord = {
      id: DEFAULT_STAFF_SEED.id,
      userId: envUserId && envUserId.length >= 3 ? envUserId : DEFAULT_STAFF_SEED.userId,
      label: DEFAULT_STAFF_SEED.label,
      salt,
      passwordHash: hash,
      version: 1,
      updatedAt: new Date().toISOString(),
      updatedBy: 'env',
    };
  }

  const accounts: StaffAccountRecord[] = [primaryRecord];
  if (primaryRecord.userId.toLowerCase() !== DEFAULT_KLUSTER1_SEED.userId.toLowerCase()) {
    accounts.push({ ...DEFAULT_KLUSTER1_SEED });
  }
  return accounts;
}

async function listStaffAccounts(
  client: SupabaseClient,
  env: CfEnv,
): Promise<StaffAccountRecord[]> {
  const { data, error } = await client
    .from('pkp_staff_accounts')
    .select('id, user_id, label, salt, password_hash, version, updated_at, updated_by')
    .order('updated_at', { ascending: true });

  if (error) {
    throw new Error(
      `Supabase staff query failed [${error.code ?? 'err'}]: ${error.message || error.details || error.hint || 'unknown'}`,
    );
  }

  const rows = (data ?? []) as StaffAccountRow[];
  if (rows.length === 0) {
    const seeds = await buildInitialStaffSeeds(env);
    if (seeds.length > 0) {
      const { error: upsertErr } = await client.from('pkp_staff_accounts').upsert(
        seeds.map((acc) => ({
          id: acc.id,
          user_id: acc.userId,
          label: acc.label,
          salt: acc.salt,
          password_hash: acc.passwordHash,
          version: acc.version,
          updated_at: acc.updatedAt,
          updated_by: acc.updatedBy,
        })),
        { onConflict: 'id', ignoreDuplicates: true },
      );

      if (upsertErr) {
        throw new Error(
          `Supabase staff seed upsert failed [${upsertErr.code ?? 'err'}]: ${upsertErr.message || upsertErr.details || 'unknown'}`,
        );
      }

      const { data: reRead, error: reErr } = await client
        .from('pkp_staff_accounts')
        .select('id, user_id, label, salt, password_hash, version, updated_at, updated_by')
        .order('updated_at', { ascending: true });

      if (reErr) {
        throw new Error(
          `Supabase staff re-read failed [${reErr.code ?? 'err'}]: ${reErr.message || reErr.details || 'unknown'}`,
        );
      }
      return ((reRead ?? []) as StaffAccountRow[]).map(mapStaffRow);
    }
  }

  return rows.map(mapStaffRow);
}

function isEnvAdminConfigured(env: CfEnv): boolean {
  return typeof env.PKP_ADMIN_PASSWORD === 'string' && env.PKP_ADMIN_PASSWORD.length >= 6;
}

async function getActiveAdminCredential(
  client: SupabaseClient | null,
  env: CfEnv,
): Promise<{ record: CredentialRecord | null; envManaged: boolean }> {
  if (isEnvAdminConfigured(env)) {
    const envUserId = env.PKP_ADMIN_USER_ID?.trim().toLowerCase() || 'admin@kebonagung.id';
    const envPassword = env.PKP_ADMIN_PASSWORD as string;
    const { salt, hash } = await hashPassword(envPassword);
    return {
      envManaged: true,
      record: {
        userId: envUserId,
        salt,
        passwordHash: hash,
        version: 1,
        updatedAt: 'env',
        updatedBy: 'env',
      },
    };
  }

  if (!client) {
    return { envManaged: false, record: null };
  }

  const { data, error } = await client
    .from('pkp_admin_credentials')
    .select('id, user_id, salt, password_hash, version, updated_at, updated_by')
    .eq('id', 'primary')
    .maybeSingle();

  if (error) {
    throw new Error(`Supabase admin read failed: ${error.message}`);
  }
  if (!data) {
    return { envManaged: false, record: null };
  }
  const row = data as AdminCredentialRow;
  return {
    envManaged: false,
    record: {
      userId: row.user_id,
      salt: row.salt,
      passwordHash: row.password_hash,
      version: row.version,
      updatedAt: row.updated_at,
      updatedBy: row.updated_by,
    },
  };
}

async function verifySessionTokenFull(
  token: string,
  client: SupabaseClient | null,
  env: CfEnv,
): Promise<SessionTokenPayload | null> {
  const payload = await verifySessionTokenFormat(token, env);
  if (!payload) return null;

  if (payload.role === 'staff') {
    if (!client) return null;
    const accounts = await listStaffAccounts(client, env);
    const matched =
      (typeof payload.uid === 'string'
        ? accounts.find((a) => a.id === payload.uid)
        : undefined) ??
      accounts.find((a) => a.userId.toLowerCase() === payload.sub.toLowerCase());
    if (!matched || payload.ver !== matched.version) return null;
  } else {
    const { record, envManaged } = await getActiveAdminCredential(client, env);
    if (!record) return null;
    if (!envManaged && payload.ver !== record.version) return null;
  }

  return payload;
}

async function resolveBearerActor(
  request: Request,
  client: SupabaseClient | null,
  env: CfEnv,
): Promise<{ actorId: string; role: 'staff' | 'admin' } | null> {
  const authHeader = request.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return null;

  const sessionPayload = await verifySessionTokenFull(token, client, env);
  if (sessionPayload) {
    return {
      actorId: sessionPayload.sub,
      role: sessionPayload.role,
    };
  }

  const decoded = await verifyFirebaseGoogleIdToken(token, env);
  if (decoded) {
    const email = (decoded.email ?? '').toLowerCase();
    const isGoogleAdmin = Boolean(decoded.email_verified && email === ADMIN_GOOGLE_EMAIL);
    return {
      actorId: email || decoded.uid,
      role: isGoogleAdmin ? 'admin' : 'staff',
    };
  }

  return null;
}

function getClientIp(request: Request): string {
  const cfIp = request.headers.get('cf-connecting-ip')?.trim();
  if (cfIp) return cfIp;
  const fwd = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return fwd || 'unknown';
}

function checkLoginRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 5 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 15) {
    return false;
  }
  entry.count += 1;
  return true;
}

function isValidUserIdFormat(id: string): boolean {
  return id.length >= 3 && id.length <= 160 && /^[a-zA-Z0-9._@+\-]+$/.test(id);
}

async function readJsonBody(
  request: Request,
  maxBytes: number,
): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; response: Response }> {
  const contentLengthRaw = request.headers.get('content-length');
  if (contentLengthRaw) {
    const declared = Number.parseInt(contentLengthRaw, 10);
    if (Number.isFinite(declared) && declared > maxBytes) {
      return {
        ok: false,
        response: jsonResponse({ error: 'Ukuran payload melebihi batas maksimal.' }, 413),
      };
    }
  }

  try {
    const rawText = await request.text();
    if (rawText.length > maxBytes) {
      return {
        ok: false,
        response: jsonResponse({ error: 'Ukuran payload melebihi batas maksimal.' }, 413),
      };
    }
    const parsed = JSON.parse(rawText) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        ok: false,
        response: jsonResponse({ error: 'Format payload JSON tidak valid.' }, 400),
      };
    }
    return { ok: true, data: parsed as Record<string, unknown> };
  } catch {
    return {
      ok: false,
      response: jsonResponse({ error: 'Permintaan JSON tidak dapat dibaca.' }, 400),
    };
  }
}

function requireSupabaseConfigured(client: SupabaseClient | null): Response | null {
  if (!client) {
    return jsonResponse(
      {
        error:
          'Database Supabase belum dikonfigurasi pada Cloudflare (SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY).',
      },
      503,
    );
  }
  return null;
}

function redactErrorDetail(raw: string): string {
  return raw
    .replace(/https?:\/\/[^\s]+/gi, '[url]')
    .replace(/sb_[a-z0-9_-]+/gi, '[key]')
    .replace(/eyJ[a-zA-Z0-9._-]+/g, '[jwt]')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, 120);
}

function classifyServerError(err: unknown, fallbackMessage: string): string {
  const raw = err instanceof Error ? err.message : String(err);
  const msg = raw.toLowerCase();
  if (
    msg.includes('could not find the table') ||
    msg.includes('does not exist') ||
    msg.includes('pgrst205') ||
    msg.includes('42p01')
  ) {
    return 'Tabel database di Supabase belum dibuat. Jalankan isi file supabase/schema.sql pada menu SQL Editor di Supabase Dashboard terlebih dahulu.';
  }
  if (
    msg.includes('forbidden') ||
    msg.includes('secret api key') ||
    msg.includes('invalid api key') ||
    msg.includes('no api key') ||
    msg.includes('jwt') ||
    msg.includes('permission denied') ||
    msg.includes('unauthorized') ||
    msg.includes('fetch failed')
  ) {
    return `Koneksi atau kunci SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY ditolak oleh Supabase (${redactErrorDetail(raw)}).`;
  }
  if (msg.includes('scrypt') || msg.includes('node:crypto')) {
    return `Runtime Workers gagal memverifikasi hash kata sandi (${redactErrorDetail(raw)}).`;
  }
  return `${fallbackMessage} (${redactErrorDetail(raw)})`;
}

export async function onRequest(context: CfPagesContext): Promise<Response> {
  const { request, env } = context;
  const url = new URL(request.url);
  const rawPath = url.pathname;
  const pathname = rawPath.length > 1 && rawPath.endsWith('/') ? rawPath.slice(0, -1) : rawPath;
  const method = request.method.toUpperCase();
  const client = getSupabaseClient(env);

  // --- Health Check ---
  if (pathname === '/api/health' && method === 'GET') {
    if (url.searchParams.get('check') === 'db') {
      if (!client) {
        return jsonResponse({
          ok: true,
          runtime: 'cloudflare-pages',
          version: 'cf-worker-v2',
          storage: 'unconfigured',
          dbOk: false,
        });
      }
      try {
        await listStaffAccounts(client, env);
        return jsonResponse({
          ok: true,
          runtime: 'cloudflare-pages',
          version: 'cf-worker-v2',
          storage: 'supabase',
          dbOk: true,
        });
      } catch (err) {
        return jsonResponse({
          ok: true,
          runtime: 'cloudflare-pages',
          version: 'cf-worker-v2',
          storage: 'supabase',
          dbOk: false,
          dbError: classifyServerError(err, 'Koneksi tabel Supabase gagal'),
        });
      }
    }

    return jsonResponse({
      ok: true,
      runtime: 'cloudflare-pages',
      version: 'cf-worker-v2',
      storage: client ? 'supabase' : 'unconfigured',
    });
  }

  // --- Staff Login ---
  if (pathname === '/api/auth/login' && method === 'POST') {
    const missingDb = requireSupabaseConfigured(client);
    if (missingDb) return missingDb;

    if (!checkLoginRateLimit(getClientIp(request))) {
      return jsonResponse(
        { error: 'Terlalu banyak percobaan login. Silakan coba lagi dalam 5 menit.' },
        429,
      );
    }

    const bodyRes = await readJsonBody(request, MAX_STANDARD_BODY_BYTES);
    if (!bodyRes.ok) return bodyRes.response;
    const body = bodyRes.data;

    if (typeof body.userId !== 'string' || typeof body.password !== 'string') {
      return jsonResponse({ error: 'User ID dan Password wajib diisi.' }, 400);
    }

    const userId = body.userId.trim().toLowerCase();
    const password = body.password;
    if (userId.length < 3 || userId.length > 160 || password.length < 1 || password.length > 128) {
      return jsonResponse({ error: 'Format User ID atau Password tidak valid.' }, 400);
    }

    try {
      const accounts = await listStaffAccounts(client!, env);
      const record = accounts.find((a) => a.userId.toLowerCase() === userId);
      if (!record) {
        await verifyPassword(password, DEFAULT_STAFF_SEED.salt, DEFAULT_STAFF_SEED.passwordHash);
        return jsonResponse({ error: 'User ID atau Password tidak sesuai.' }, 401);
      }

      const passMatch = await verifyPassword(password, record.salt, record.passwordHash);
      if (!passMatch) {
        return jsonResponse({ error: 'User ID atau Password tidak sesuai.' }, 401);
      }

      const now = Date.now();
      const exp = now + SESSION_TTL_MS;
      const token = await signSessionToken(
        {
          sub: record.userId,
          uid: record.id,
          role: 'staff',
          ver: record.version,
          iat: now,
          exp,
        },
        env,
      );

      return jsonResponse({
        token,
        userId: record.userId,
        label: record.label,
        role: 'staff',
        expiresAt: exp,
      });
    } catch (err) {
      console.error('CF login error:', err);
      return jsonResponse(
        { error: classifyServerError(err, 'Gagal memverifikasi login pada server.') },
        500,
      );
    }
  }

  // --- Admin Status ---
  if (pathname === '/api/admin/status' && method === 'GET') {
    const envConfigured = isEnvAdminConfigured(env);
    try {
      const { record } = await getActiveAdminCredential(client, env);
      const claimed = envConfigured || Boolean(record);
      return jsonResponse({ claimed, envConfigured });
    } catch (err) {
      console.error('CF admin status error:', err);
      return jsonResponse({ claimed: envConfigured, envConfigured });
    }
  }

  // --- Admin First-Run Claim ---
  if (pathname === '/api/admin/claim' && method === 'POST') {
    const missingDb = isEnvAdminConfigured(env) ? null : requireSupabaseConfigured(client);
    if (missingDb) return missingDb;

    try {
      const existing = await getActiveAdminCredential(client, env);
      if (existing.envManaged || existing.record) {
        return jsonResponse(
          {
            error:
              'Akun Admin sudah diaktifkan sebelumnya. Silakan login menggunakan User ID dan Password Admin.',
          },
          409,
        );
      }

      const bodyRes = await readJsonBody(request, MAX_STANDARD_BODY_BYTES);
      if (!bodyRes.ok) return bodyRes.response;
      const body = bodyRes.data;

      if (typeof body.userId !== 'string' || typeof body.password !== 'string') {
        return jsonResponse({ error: 'User ID dan Password Admin wajib diisi.' }, 400);
      }

      const userId = body.userId.trim().toLowerCase();
      if (!isValidUserIdFormat(userId)) {
        return jsonResponse(
          {
            error:
              'User ID Admin harus 3–160 karakter huruf, angka, titik, garis bawah, atau email valid.',
          },
          400,
        );
      }

      if (body.password.length < 6 || body.password.length > 128) {
        return jsonResponse(
          { error: 'Password Admin minimal 6 karakter dan maksimal 128 karakter.' },
          400,
        );
      }

      const { salt, hash } = await hashPassword(body.password);
      const nowIso = new Date().toISOString();
      const adminRecord: CredentialRecord = {
        userId,
        salt,
        passwordHash: hash,
        version: 1,
        updatedAt: nowIso,
        updatedBy: userId,
      };

      const { error } = await client!.from('pkp_admin_credentials').insert({
        id: 'primary',
        user_id: adminRecord.userId,
        salt: adminRecord.salt,
        password_hash: adminRecord.passwordHash,
        version: adminRecord.version,
        updated_at: adminRecord.updatedAt,
        updated_by: adminRecord.updatedBy,
      });

      if (error) {
        if (error.code === '23505') {
          return jsonResponse(
            {
              error:
                'Akun Admin sudah diaktifkan oleh permintaan lain. Silakan login dengan Akun Admin.',
            },
            409,
          );
        }
        throw new Error(`Supabase admin claim failed: ${error.message}`);
      }

      const now = Date.now();
      const exp = now + SESSION_TTL_MS;
      const token = await signSessionToken(
        {
          sub: adminRecord.userId,
          role: 'admin',
          ver: adminRecord.version,
          iat: now,
          exp,
        },
        env,
      );

      return jsonResponse(
        {
          token,
          userId: adminRecord.userId,
          role: 'admin',
          expiresAt: exp,
        },
        201,
      );
    } catch (err) {
      console.error('CF admin claim error:', err);
      return jsonResponse(
        { error: classifyServerError(err, 'Gagal mengaktifkan Akun Admin pada server.') },
        500,
      );
    }
  }

  // --- Admin Login ---
  if (pathname === '/api/admin/login' && method === 'POST') {
    const missingDb = isEnvAdminConfigured(env) ? null : requireSupabaseConfigured(client);
    if (missingDb) return missingDb;

    if (!checkLoginRateLimit(getClientIp(request))) {
      return jsonResponse(
        { error: 'Terlalu banyak percobaan login Admin. Silakan coba lagi dalam 5 menit.' },
        429,
      );
    }

    const bodyRes = await readJsonBody(request, MAX_STANDARD_BODY_BYTES);
    if (!bodyRes.ok) return bodyRes.response;
    const body = bodyRes.data;

    if (typeof body.userId !== 'string' || typeof body.password !== 'string') {
      return jsonResponse({ error: 'User ID dan Password Admin wajib diisi.' }, 400);
    }

    const userId = body.userId.trim().toLowerCase();
    const password = body.password;

    try {
      const { record } = await getActiveAdminCredential(client, env);
      if (!record) {
        return jsonResponse(
          {
            error:
              'Akun Admin belum diaktifkan. Buat User ID dan Password Admin terlebih dahulu.',
          },
          400,
        );
      }

      const userMatch = userId === record.userId.toLowerCase();
      const passMatch = await verifyPassword(password, record.salt, record.passwordHash);
      if (!userMatch || !passMatch) {
        return jsonResponse({ error: 'User ID atau Password Admin tidak sesuai.' }, 401);
      }

      const now = Date.now();
      const exp = now + SESSION_TTL_MS;
      const token = await signSessionToken(
        {
          sub: record.userId,
          role: 'admin',
          ver: record.version,
          iat: now,
          exp,
        },
        env,
      );

      return jsonResponse({
        token,
        userId: record.userId,
        role: 'admin',
        expiresAt: exp,
      });
    } catch (err) {
      console.error('CF admin login error:', err);
      return jsonResponse(
        { error: classifyServerError(err, 'Gagal memverifikasi login Admin pada server.') },
        500,
      );
    }
  }

  // --- Session Check ---
  if (pathname === '/api/auth/session' && method === 'GET') {
    const authHeader = request.headers.get('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return jsonResponse({ authenticated: false }, 401);
    }
    const token = authHeader.slice('Bearer '.length).trim();
    const payload = await verifySessionTokenFull(token, client, env);
    if (!payload) {
      return jsonResponse({ authenticated: false }, 401);
    }
    return jsonResponse({
      authenticated: true,
      userId: payload.sub,
      role: payload.role,
      expiresAt: payload.exp,
    });
  }

  // --- Admin Credential Management ---
  if (pathname === '/api/admin/credentials' && method === 'GET') {
    const actor = await resolveBearerActor(request, client, env);
    if (!actor) return jsonResponse({ error: 'Autentikasi akun admin diperlukan.' }, 401);
    if (actor.role !== 'admin') {
      return jsonResponse(
        { error: 'Akses ditolak. Hanya Akun Admin yang dapat melakukan perubahan ini.' },
        403,
      );
    }

    const missingDb = requireSupabaseConfigured(client);
    if (missingDb) return missingDb;

    try {
      const accounts = await listStaffAccounts(client!, env);
      const primary = accounts[0];
      const { record: adminRec, envManaged } = await getActiveAdminCredential(client, env);
      return jsonResponse({
        userId: primary?.userId ?? '',
        updatedAt: primary?.updatedAt ?? '',
        updatedBy: primary?.updatedBy ?? '',
        staffAccounts: accounts.map((acc) => ({
          id: acc.id,
          userId: acc.userId,
          label: acc.label,
          updatedAt: acc.updatedAt,
          updatedBy: acc.updatedBy,
        })),
        adminUserId: adminRec?.userId ?? actor.actorId ?? ADMIN_GOOGLE_EMAIL,
        adminEnvManaged: envManaged,
        adminClaimed: Boolean(adminRec),
      });
    } catch (err) {
      console.error('CF get credentials error:', err);
      return jsonResponse({ error: 'Gagal memuat daftar kredensial dari database.' }, 500);
    }
  }

  if (pathname === '/api/admin/credentials' && method === 'PUT') {
    const actor = await resolveBearerActor(request, client, env);
    if (!actor) return jsonResponse({ error: 'Autentikasi akun admin diperlukan.' }, 401);
    if (actor.role !== 'admin') {
      return jsonResponse(
        { error: 'Akses ditolak. Hanya Akun Admin yang dapat melakukan perubahan ini.' },
        403,
      );
    }

    const missingDb = requireSupabaseConfigured(client);
    if (missingDb) return missingDb;

    const bodyRes = await readJsonBody(request, MAX_STANDARD_BODY_BYTES);
    if (!bodyRes.ok) return bodyRes.response;
    const body = bodyRes.data;

    if (typeof body.userId !== 'string') {
      return jsonResponse({ error: 'User ID baru wajib diisi.' }, 400);
    }

    const nextUserId = body.userId.trim().toLowerCase();
    if (!isValidUserIdFormat(nextUserId)) {
      return jsonResponse(
        {
          error:
            'User ID harus terdiri dari 3–160 karakter huruf, angka, titik, garis bawah, atau email yang valid.',
        },
        400,
      );
    }

    const rawNewPassword = body.newPassword;
    if (rawNewPassword !== undefined && rawNewPassword !== null && rawNewPassword !== '') {
      if (typeof rawNewPassword !== 'string' || rawNewPassword.length < 6 || rawNewPassword.length > 128) {
        return jsonResponse(
          { error: 'Password baru minimal 6 karakter dan maksimal 128 karakter.' },
          400,
        );
      }
    }

    try {
      const accounts = await listStaffAccounts(client!, env);
      const targetIdx =
        typeof body.accountId === 'string' && body.accountId.trim()
          ? accounts.findIndex((a) => a.id === (body.accountId as string).trim())
          : 0;

      if (targetIdx < 0 || !accounts[targetIdx]) {
        return jsonResponse({ error: 'Akun pengguna tidak ditemukan.' }, 404);
      }

      const duplicate = accounts.some(
        (a, idx) => idx !== targetIdx && a.userId.toLowerCase() === nextUserId,
      );
      if (duplicate) {
        return jsonResponse({ error: 'User ID tersebut sudah digunakan oleh akun lain.' }, 409);
      }

      const current = accounts[targetIdx]!;
      const passwordChanged = typeof rawNewPassword === 'string' && rawNewPassword.length > 0;
      const { salt, hash } = passwordChanged
        ? await hashPassword(rawNewPassword)
        : { salt: current.salt, hash: current.passwordHash };

      const nextLabel =
        typeof body.label === 'string' && body.label.trim()
          ? body.label.trim().slice(0, 80)
          : current.label;

      const updated: StaffAccountRecord = {
        id: current.id,
        userId: nextUserId,
        label: nextLabel,
        salt,
        passwordHash: hash,
        version: current.version + 1,
        updatedAt: new Date().toISOString(),
        updatedBy: actor.actorId,
      };

      const { error } = await client!.from('pkp_staff_accounts').upsert(
        {
          id: updated.id,
          user_id: updated.userId,
          label: updated.label,
          salt: updated.salt,
          password_hash: updated.passwordHash,
          version: updated.version,
          updated_at: updated.updatedAt,
          updated_by: updated.updatedBy,
        },
        { onConflict: 'id' },
      );
      if (error) {
        throw new Error(`Supabase staff upsert failed: ${error.message}`);
      }

      return jsonResponse({
        id: updated.id,
        userId: updated.userId,
        label: updated.label,
        updatedAt: updated.updatedAt,
        updatedBy: updated.updatedBy,
        passwordUpdated: passwordChanged,
      });
    } catch (err) {
      console.error('CF update credentials error:', err);
      return jsonResponse({ error: 'Gagal memperbarui akun pengguna di database.' }, 500);
    }
  }

  if (pathname === '/api/admin/staff-accounts' && method === 'POST') {
    const actor = await resolveBearerActor(request, client, env);
    if (!actor) return jsonResponse({ error: 'Autentikasi akun admin diperlukan.' }, 401);
    if (actor.role !== 'admin') {
      return jsonResponse(
        { error: 'Akses ditolak. Hanya Akun Admin yang dapat melakukan perubahan ini.' },
        403,
      );
    }

    const missingDb = requireSupabaseConfigured(client);
    if (missingDb) return missingDb;

    const bodyRes = await readJsonBody(request, MAX_STANDARD_BODY_BYTES);
    if (!bodyRes.ok) return bodyRes.response;
    const body = bodyRes.data;

    if (typeof body.userId !== 'string' || typeof body.password !== 'string') {
      return jsonResponse({ error: 'User ID dan Password karyawan wajib diisi.' }, 400);
    }

    const nextUserId = body.userId.trim().toLowerCase();
    if (!isValidUserIdFormat(nextUserId)) {
      return jsonResponse(
        {
          error:
            'User ID harus 3–160 karakter huruf, angka, titik, garis bawah, atau email valid.',
        },
        400,
      );
    }

    if (body.password.length < 6 || body.password.length > 128) {
      return jsonResponse(
        { error: 'Password minimal 6 karakter dan maksimal 128 karakter.' },
        400,
      );
    }

    try {
      const accounts = await listStaffAccounts(client!, env);
      if (accounts.length >= 50) {
        return jsonResponse({ error: 'Batas maksimal 50 akun karyawan tercapai.' }, 400);
      }
      if (accounts.some((a) => a.userId.toLowerCase() === nextUserId)) {
        return jsonResponse({ error: 'User ID tersebut sudah terdaftar.' }, 409);
      }

      const { salt, hash } = await hashPassword(body.password);
      const randBytes = new Uint8Array(3);
      crypto.getRandomValues(randBytes);

      const created: StaffAccountRecord = {
        id: `staff-${Date.now()}-${bytesToHex(randBytes)}`,
        userId: nextUserId,
        label:
          typeof body.label === 'string' && body.label.trim()
            ? body.label.trim().slice(0, 80)
            : 'Karyawan Pengisi Data',
        salt,
        passwordHash: hash,
        version: 1,
        updatedAt: new Date().toISOString(),
        updatedBy: actor.actorId,
      };

      const { error } = await client!.from('pkp_staff_accounts').upsert(
        {
          id: created.id,
          user_id: created.userId,
          label: created.label,
          salt: created.salt,
          password_hash: created.passwordHash,
          version: created.version,
          updated_at: created.updatedAt,
          updated_by: created.updatedBy,
        },
        { onConflict: 'id' },
      );
      if (error) {
        throw new Error(`Supabase staff insert failed: ${error.message}`);
      }

      return jsonResponse(
        {
          account: {
            id: created.id,
            userId: created.userId,
            label: created.label,
            updatedAt: created.updatedAt,
            updatedBy: created.updatedBy,
          },
        },
        201,
      );
    } catch (err) {
      console.error('CF create staff error:', err);
      return jsonResponse({ error: 'Gagal membuat akun karyawan baru di database.' }, 500);
    }
  }

  const deleteStaffMatch = /^\/api\/admin\/staff-accounts\/([^/]+)$/.exec(pathname);
  if (deleteStaffMatch && method === 'DELETE') {
    const actor = await resolveBearerActor(request, client, env);
    if (!actor) return jsonResponse({ error: 'Autentikasi akun admin diperlukan.' }, 401);
    if (actor.role !== 'admin') {
      return jsonResponse(
        { error: 'Akses ditolak. Hanya Akun Admin yang dapat melakukan perubahan ini.' },
        403,
      );
    }

    const missingDb = requireSupabaseConfigured(client);
    if (missingDb) return missingDb;

    let accountId = '';
    try {
      accountId = decodeURIComponent(deleteStaffMatch[1] ?? '').trim();
    } catch {
      return jsonResponse({ error: 'ID akun tidak valid.' }, 400);
    }
    if (!accountId) {
      return jsonResponse({ error: 'ID akun tidak valid.' }, 400);
    }

    try {
      const accounts = await listStaffAccounts(client!, env);
      if (accounts.length <= 1) {
        return jsonResponse({ error: 'Minimal harus terdapat satu akun pengguna aktif.' }, 400);
      }
      if (!accounts.some((a) => a.id === accountId)) {
        return jsonResponse({ error: 'Akun karyawan tidak ditemukan.' }, 404);
      }

      const { error } = await client!
        .from('pkp_staff_accounts')
        .delete()
        .eq('id', accountId)
        .select('id');
      if (error) {
        throw new Error(`Supabase staff delete failed: ${error.message}`);
      }

      return jsonResponse({ ok: true, deletedId: accountId });
    } catch (err) {
      console.error('CF delete staff error:', err);
      return jsonResponse({ error: 'Gagal menghapus akun karyawan dari database.' }, 500);
    }
  }

  if (pathname === '/api/admin/self-credentials' && method === 'PUT') {
    const actor = await resolveBearerActor(request, client, env);
    if (!actor) return jsonResponse({ error: 'Autentikasi akun admin diperlukan.' }, 401);
    if (actor.role !== 'admin') {
      return jsonResponse(
        { error: 'Akses ditolak. Hanya Akun Admin yang dapat melakukan perubahan ini.' },
        403,
      );
    }

    if (isEnvAdminConfigured(env)) {
      return jsonResponse(
        {
          error: 'Kredensial Admin saat ini dikunci oleh Environment Secrets (PKP_ADMIN_PASSWORD).',
        },
        400,
      );
    }

    const missingDb = requireSupabaseConfigured(client);
    if (missingDb) return missingDb;

    const bodyRes = await readJsonBody(request, MAX_STANDARD_BODY_BYTES);
    if (!bodyRes.ok) return bodyRes.response;
    const body = bodyRes.data;

    if (typeof body.userId !== 'string') {
      return jsonResponse({ error: 'User ID Admin baru wajib diisi.' }, 400);
    }

    const nextUserId = body.userId.trim().toLowerCase();
    if (!isValidUserIdFormat(nextUserId)) {
      return jsonResponse(
        {
          error:
            'User ID Admin harus 3–160 karakter huruf, angka, titik, garis bawah, atau email valid.',
        },
        400,
      );
    }

    try {
      const { record: existing } = await getActiveAdminCredential(client, env);
      const rawNewPassword = body.newPassword;
      const passwordChanged = typeof rawNewPassword === 'string' && rawNewPassword.length > 0;
      if (!existing && !passwordChanged) {
        return jsonResponse(
          { error: 'Password Admin awal minimal 6 karakter wajib diisi.' },
          400,
        );
      }

      if (passwordChanged && (rawNewPassword.length < 6 || rawNewPassword.length > 128)) {
        return jsonResponse(
          { error: 'Password Admin baru minimal 6 karakter dan maksimal 128 karakter.' },
          400,
        );
      }

      const { salt, hash } = passwordChanged
        ? await hashPassword(rawNewPassword as string)
        : { salt: existing!.salt, hash: existing!.passwordHash };

      const nextVersion = (existing?.version ?? 0) + 1;
      const updated: CredentialRecord = {
        userId: nextUserId,
        salt,
        passwordHash: hash,
        version: nextVersion,
        updatedAt: new Date().toISOString(),
        updatedBy: actor.actorId || nextUserId,
      };

      const { error } = await client!.from('pkp_admin_credentials').upsert(
        {
          id: 'primary',
          user_id: updated.userId,
          salt: updated.salt,
          password_hash: updated.passwordHash,
          version: updated.version,
          updated_at: updated.updatedAt,
          updated_by: updated.updatedBy,
        },
        { onConflict: 'id' },
      );
      if (error) {
        throw new Error(`Supabase admin upsert failed: ${error.message}`);
      }

      const now = Date.now();
      const exp = now + SESSION_TTL_MS;
      const refreshedToken = await signSessionToken(
        {
          sub: updated.userId,
          role: 'admin',
          ver: updated.version,
          iat: now,
          exp,
        },
        env,
      );

      return jsonResponse({
        userId: updated.userId,
        updatedAt: updated.updatedAt,
        passwordUpdated: passwordChanged,
        token: refreshedToken,
        expiresAt: exp,
      });
    } catch (err) {
      console.error('CF admin self-credentials error:', err);
      return jsonResponse({ error: 'Gagal memperbarui kredensial Admin.' }, 500);
    }
  }

  // --- Workspace Persistence ---
  if (pathname === '/api/workspace' && method === 'GET') {
    const actor = await resolveBearerActor(request, client, env);
    if (!actor) return jsonResponse({ error: 'Sesi login diperlukan.' }, 401);

    const missingDb = requireSupabaseConfigured(client);
    if (missingDb) return missingDb;

    try {
      const { data, error } = await client!
        .from('pkp_workspaces')
        .select('id, facility_name, cluster_name, year, sections, evidences, updated_at, updated_by')
        .eq('id', DEFAULT_WORKSPACE_ID)
        .maybeSingle();

      if (error) {
        throw new Error(`Supabase workspace read failed: ${error.message}`);
      }
      if (!data) {
        return jsonResponse({ exists: false });
      }
      const row = data as WorkspaceRow;
      return jsonResponse({
        exists: true,
        facilityName: row.facility_name,
        clusterName: row.cluster_name,
        year: row.year,
        sections: Array.isArray(row.sections) ? row.sections : [],
        evidences: Array.isArray(row.evidences) ? row.evidences : [],
        updatedAt: row.updated_at,
        updatedBy: row.updated_by,
      });
    } catch (err) {
      console.error('CF workspace load error:', err);
      return jsonResponse({ error: 'Gagal memuat data lembar kerja dari server.' }, 500);
    }
  }

  if (pathname === '/api/workspace' && method === 'PUT') {
    const actor = await resolveBearerActor(request, client, env);
    if (!actor) return jsonResponse({ error: 'Sesi login diperlukan.' }, 401);

    const missingDb = requireSupabaseConfigured(client);
    if (missingDb) return missingDb;

    const bodyRes = await readJsonBody(request, MAX_STANDARD_BODY_BYTES);
    if (!bodyRes.ok) return bodyRes.response;
    const body = bodyRes.data;

    const { facilityName, clusterName, year, sections, evidences } = body;
    if (
      typeof facilityName !== 'string' ||
      facilityName.trim().length < 2 ||
      facilityName.length > 160 ||
      typeof clusterName !== 'string' ||
      clusterName.trim().length < 2 ||
      clusterName.length > 160 ||
      typeof year !== 'number' ||
      !Number.isInteger(year) ||
      year < 2020 ||
      year > 2050 ||
      !Array.isArray(sections) ||
      sections.length === 0 ||
      sections.length > 25 ||
      (evidences !== undefined && (!Array.isArray(evidences) || evidences.length > 500))
    ) {
      return jsonResponse(
        { error: 'Struktur data lembar kerja tidak memenuhi batas validasi.' },
        400,
      );
    }

    const nowIso = new Date().toISOString();
    const record: WorkspaceRecord = {
      facilityName: facilityName.trim(),
      clusterName: clusterName.trim(),
      year,
      sections,
      evidences: Array.isArray(evidences) ? evidences : [],
      updatedAt: nowIso,
      updatedBy: actor.actorId || 'user',
    };

    try {
      const { error } = await client!.from('pkp_workspaces').upsert(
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
      return jsonResponse({ ok: true, updatedAt: nowIso });
    } catch (err) {
      console.error('CF workspace save error:', err);
      return jsonResponse({ error: 'Gagal menyimpan data lembar kerja di server.' }, 500);
    }
  }

  // --- Evidence File Binary Persistence ---
  const evidenceMatch = /^\/api\/evidences\/([^/]+)\/file$/.exec(pathname);
  if (evidenceMatch) {
    const actor = await resolveBearerActor(request, client, env);
    if (!actor) return jsonResponse({ error: 'Sesi login diperlukan.' }, 401);

    const missingDb = requireSupabaseConfigured(client);
    if (missingDb) return missingDb;

    let evId = '';
    try {
      evId = decodeURIComponent(evidenceMatch[1] ?? '').trim();
    } catch {
      return jsonResponse({ error: 'ID bukti dukung tidak valid.' }, 400);
    }
    if (!SAFE_EVIDENCE_ID_RE.test(evId)) {
      return jsonResponse({ error: 'ID bukti dukung tidak valid.' }, 400);
    }

    const bucket = getSupabaseBucket(env);
    const objectPath = `evidences/${evId}`;

    if (method === 'POST') {
      const bodyRes = await readJsonBody(request, MAX_EVIDENCE_BODY_BYTES);
      if (!bodyRes.ok) return bodyRes.response;
      const body = bodyRes.data;

      if (typeof body.dataBase64 !== 'string' || body.dataBase64.length === 0) {
        return jsonResponse({ error: 'Isi berkas bukti dukung wajib disertakan.' }, 400);
      }

      const fileBytes = decodeBase64Strict(body.dataBase64);
      if (!fileBytes || fileBytes.length === 0 || fileBytes.length > MAX_EVIDENCE_BYTES) {
        return jsonResponse({ error: 'Ukuran berkas melebihi batas maksimal 10 MB.' }, 400);
      }

      const rawMime = body.mimeType;
      const mimeType =
        typeof rawMime === 'string' && rawMime.trim()
          ? rawMime.replace(/[\r\n]/g, '').trim().slice(0, 120)
          : 'application/octet-stream';

      try {
        await ensureSupabaseBucket(client!, env);
        const { error } = await client!.storage.from(bucket).upload(objectPath, fileBytes, {
          contentType: mimeType,
          upsert: true,
        });
        if (error) {
          throw new Error(`Supabase storage upload failed: ${error.message}`);
        }
        return jsonResponse({ ok: true, id: evId, size: fileBytes.length }, 201);
      } catch (err) {
        console.error('CF evidence upload error:', err);
        return jsonResponse({ error: 'Gagal menyimpan berkas bukti dukung di server.' }, 500);
      }
    }

    if (method === 'GET') {
      try {
        const { data, error } = await client!.storage.from(bucket).download(objectPath);
        if (error || !data) {
          return jsonResponse({ error: 'Berkas bukti dukung tidak ditemukan.' }, 404);
        }
        const buf = await data.arrayBuffer();
        const safeMime = (data.type || 'application/octet-stream').replace(/[\r\n]/g, '');
        return new Response(buf, {
          status: 200,
          headers: {
            'Content-Type': safeMime,
            'X-Content-Type-Options': 'nosniff',
            'Content-Disposition': 'attachment',
            'Cache-Control': 'private, no-store',
          },
        });
      } catch (err) {
        console.error('CF evidence download error:', err);
        return jsonResponse({ error: 'Gagal mengunduh berkas bukti dukung.' }, 500);
      }
    }

    if (method === 'DELETE') {
      try {
        await client!.storage.from(bucket).remove([objectPath]);
        return jsonResponse({ ok: true });
      } catch (err) {
        console.error('CF evidence delete error:', err);
        return jsonResponse({ error: 'Gagal menghapus berkas bukti dukung.' }, 500);
      }
    }
  }

  return jsonResponse({ error: 'Endpoint tidak ditemukan.' }, 404);
}
