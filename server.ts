import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import {
  isSupabaseEnabled,
  sbDeleteEvidenceFile,
  sbDeleteStaffAccount,
  sbDownloadEvidenceFile,
  sbGetAdminCredential,
  sbGetWorkspace,
  sbInsertAdminCredentialOnce,
  sbListStaffAccounts,
  sbUploadEvidenceFile,
  sbUpsertAdminCredential,
  sbUpsertStaffAccount,
  sbUpsertWorkspace,
} from './server/supabaseStore.ts';

const PORT = Number(process.env.PORT) || 3000;
const ADMIN_GOOGLE_EMAIL = 'arisnurhidayanto@gmail.com';
const DATA_DIR = path.resolve(process.cwd(), '.data');
const EVIDENCE_DIR = path.resolve(DATA_DIR, 'evidences');
const STAFF_CREDENTIALS_FILE = path.resolve(DATA_DIR, 'staff-credentials.json');
const ADMIN_CREDENTIALS_FILE = path.resolve(DATA_DIR, 'admin-credentials.json');
const WORKSPACE_FILE = path.resolve(DATA_DIR, 'workspace.json');
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const SAFE_EVIDENCE_ID_RE = /^[a-zA-Z0-9_-]{4,80}$/;
const MAX_EVIDENCE_BYTES = 10 * 1024 * 1024;

// Ephemeral in-memory fallback signing key when SESSION_SECRET is unset
const SESSION_SIGNING_KEY =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

interface FirebaseAppletConfig {
  projectId: string;
}

function loadFirebaseConfig(): FirebaseAppletConfig {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  const raw = fs.readFileSync(cfgPath, 'utf8');
  return JSON.parse(raw) as FirebaseAppletConfig;
}

const firebaseConfig = loadFirebaseConfig();
const firebaseAdminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const firebaseAdminAuth = getAuth(firebaseAdminApp);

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

interface StaffCredentialsStore {
  accounts: StaffAccountRecord[];
  seededIds: string[];
}

interface SessionTokenPayload {
  sub: string;
  uid?: string;
  role: 'staff' | 'admin';
  ver: number;
  iat: number;
  exp: number;
}

// Initial salted scrypt digests (no plaintext password stored in code or disk)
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

const PBKDF2_ITERATIONS = 100_000;

function hashPassword(password: string, existingSalt?: string): { salt: string; hash: string } {
  const salt = existingSalt ?? crypto.randomBytes(16).toString('hex');
  const hashHex = crypto
    .pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, 32, 'sha256')
    .toString('hex');
  return { salt, hash: `pbkdf2$${PBKDF2_ITERATIONS}$${hashHex}` };
}

function verifyPassword(password: string, salt: string, expectedHashHex: string): boolean {
  if (expectedHashHex.startsWith('pbkdf2$')) {
    const parts = expectedHashHex.split('$');
    if (parts.length !== 3) return false;
    const iterations = Number.parseInt(parts[1] ?? '', 10);
    const hexDigest = parts[2] ?? '';
    if (!Number.isFinite(iterations) || iterations < 10_000 || iterations > 300_000) {
      return false;
    }
    if (hexDigest.length === 0 || hexDigest.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hexDigest)) {
      return false;
    }
    const expected = Buffer.from(hexDigest, 'hex');
    const derived = crypto.pbkdf2Sync(password, salt, iterations, expected.length, 'sha256');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  }

  if (
    expectedHashHex.length === 0 ||
    expectedHashHex.length % 2 !== 0 ||
    !/^[0-9a-fA-F]+$/.test(expectedHashHex)
  ) {
    return false;
  }
  const expected = Buffer.from(expectedHashHex, 'hex');
  const derived = crypto.scryptSync(password, salt, expected.length);
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
}

function saveJsonRecord(filePath: string, payload: unknown): void {
  ensureDataDir();
  fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  });
}

function normalizeStaffAccount(
  raw: Partial<StaffAccountRecord>,
  fallbackId: string,
  fallbackLabel: string,
): StaffAccountRecord | null {
  if (
    typeof raw.userId !== 'string' ||
    typeof raw.salt !== 'string' ||
    typeof raw.passwordHash !== 'string' ||
    typeof raw.version !== 'number'
  ) {
    return null;
  }
  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : fallbackId,
    label: typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim() : fallbackLabel,
    userId: raw.userId.trim(),
    salt: raw.salt,
    passwordHash: raw.passwordHash,
    version: raw.version,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
    updatedBy: typeof raw.updatedBy === 'string' ? raw.updatedBy : 'system',
  };
}

function loadStaffCredentialsStore(): StaffCredentialsStore {
  if (fs.existsSync(STAFF_CREDENTIALS_FILE)) {
    try {
      const raw = fs.readFileSync(STAFF_CREDENTIALS_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<StaffCredentialsStore> & Partial<CredentialRecord>;

      if (Array.isArray(parsed.accounts) && parsed.accounts.length > 0) {
        const accounts = parsed.accounts
          .map((item, idx) =>
            normalizeStaffAccount(
              item,
              `staff-${idx + 1}`,
              idx === 0 ? 'Tata Usaha / Umum' : 'Karyawan Pengisi Data',
            ),
          )
          .filter((item): item is StaffAccountRecord => item !== null);

        if (accounts.length > 0) {
          const seededIds = Array.isArray(parsed.seededIds)
            ? parsed.seededIds.filter((s): s is string => typeof s === 'string')
            : ['staff-tu'];

          let mutated = false;
          if (!seededIds.includes(DEFAULT_KLUSTER1_SEED.id)) {
            const exists = accounts.some(
              (a) =>
                a.id === DEFAULT_KLUSTER1_SEED.id ||
                a.userId.toLowerCase() === DEFAULT_KLUSTER1_SEED.userId.toLowerCase(),
            );
            if (!exists) {
              accounts.push({ ...DEFAULT_KLUSTER1_SEED });
            }
            seededIds.push(DEFAULT_KLUSTER1_SEED.id);
            mutated = true;
          }

          const store: StaffCredentialsStore = { accounts, seededIds };
          if (mutated) {
            try {
              saveJsonRecord(STAFF_CREDENTIALS_FILE, store);
            } catch {
              // Non-fatal on read-only paths
            }
          }
          return store;
        }
      }

      // Migrate legacy single-record file into multi-account store
      const legacy = normalizeStaffAccount(parsed, 'staff-tu', 'Tata Usaha / Umum');
      if (legacy) {
        const accounts: StaffAccountRecord[] = [legacy];
        if (legacy.userId.toLowerCase() !== DEFAULT_KLUSTER1_SEED.userId.toLowerCase()) {
          accounts.push({ ...DEFAULT_KLUSTER1_SEED });
        }
        const migrated: StaffCredentialsStore = {
          accounts,
          seededIds: [DEFAULT_STAFF_SEED.id, DEFAULT_KLUSTER1_SEED.id],
        };
        try {
          saveJsonRecord(STAFF_CREDENTIALS_FILE, migrated);
        } catch {
          // Non-fatal
        }
        return migrated;
      }
    } catch {
      // Fall back to seed initialization
    }
  }

  const envUserId = process.env.PKP_STAFF_USER_ID?.trim().toLowerCase();
  const envPassword = process.env.PKP_STAFF_PASSWORD;

  let primaryRecord: StaffAccountRecord = {
    ...DEFAULT_STAFF_SEED,
    userId: envUserId && envUserId.length >= 3 ? envUserId : DEFAULT_STAFF_SEED.userId,
  };

  if (envPassword && envPassword.length >= 6) {
    const { salt, hash } = hashPassword(envPassword);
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

  const initialStore: StaffCredentialsStore = {
    accounts,
    seededIds: [DEFAULT_STAFF_SEED.id, DEFAULT_KLUSTER1_SEED.id],
  };

  try {
    saveJsonRecord(STAFF_CREDENTIALS_FILE, initialStore);
  } catch {
    // Non-fatal on read-only startup paths
  }
  return initialStore;
}

function buildInitialStaffSeedList(): StaffAccountRecord[] {
  const envUserId = process.env.PKP_STAFF_USER_ID?.trim().toLowerCase();
  const envPassword = process.env.PKP_STAFF_PASSWORD;

  let primaryRecord: StaffAccountRecord = {
    ...DEFAULT_STAFF_SEED,
    userId: envUserId && envUserId.length >= 3 ? envUserId : DEFAULT_STAFF_SEED.userId,
  };

  if (envPassword && envPassword.length >= 6) {
    const { salt, hash } = hashPassword(envPassword);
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

async function loadStaffCredentialsStoreAsync(): Promise<StaffCredentialsStore> {
  if (isSupabaseEnabled()) {
    const rows = await sbListStaffAccounts(buildInitialStaffSeedList());
    if (rows) {
      return {
        accounts: rows,
        seededIds: rows.map((r) => r.id),
      };
    }
  }
  return loadStaffCredentialsStore();
}

function isEnvAdminConfigured(): boolean {
  return typeof process.env.PKP_ADMIN_PASSWORD === 'string' && process.env.PKP_ADMIN_PASSWORD.length >= 6;
}

function loadClaimedAdminRecord(): CredentialRecord | null {
  if (!fs.existsSync(ADMIN_CREDENTIALS_FILE)) return null;
  try {
    const raw = fs.readFileSync(ADMIN_CREDENTIALS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<CredentialRecord>;
    if (
      typeof parsed.userId === 'string' &&
      typeof parsed.salt === 'string' &&
      typeof parsed.passwordHash === 'string' &&
      typeof parsed.version === 'number'
    ) {
      return {
        userId: parsed.userId,
        salt: parsed.salt,
        passwordHash: parsed.passwordHash,
        version: parsed.version,
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
        updatedBy: typeof parsed.updatedBy === 'string' ? parsed.updatedBy : 'admin',
      };
    }
  } catch {
    return null;
  }
  return null;
}

async function getActiveAdminCredentialAsync(): Promise<{
  record: CredentialRecord | null;
  envManaged: boolean;
}> {
  if (isEnvAdminConfigured()) {
    const envUserId = (process.env.PKP_ADMIN_USER_ID?.trim().toLowerCase()) || 'admin@kebonagung.id';
    const envPassword = process.env.PKP_ADMIN_PASSWORD as string;
    const { salt, hash } = hashPassword(envPassword);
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

  if (isSupabaseEnabled()) {
    const sbRecord = await sbGetAdminCredential();
    return {
      envManaged: false,
      record: sbRecord,
    };
  }

  return {
    envManaged: false,
    record: loadClaimedAdminRecord(),
  };
}

function signSessionToken(payload: SessionTokenPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

async function verifySessionTokenAsync(
  token: string,
  expectedRole?: 'staff' | 'admin',
): Promise<SessionTokenPayload | null> {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(encoded)
    .digest('base64url');

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as Partial<SessionTokenPayload>;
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

    if (parsed.role === 'staff') {
      const sub = parsed.sub;
      const uid = typeof parsed.uid === 'string' ? parsed.uid : undefined;
      const store = await loadStaffCredentialsStoreAsync();
      const matched =
        (uid ? store.accounts.find((a) => a.id === uid) : undefined) ??
        store.accounts.find((a) => a.userId.toLowerCase() === sub.toLowerCase());
      if (!matched || parsed.ver !== matched.version) return null;
    } else {
      const { record, envManaged } = await getActiveAdminCredentialAsync();
      if (!record) return null;
      if (!envManaged && parsed.ver !== record.version) return null;
    }

    return parsed as SessionTokenPayload;
  } catch {
    return null;
  }
}

// Simple in-memory rate limiter for login attempts
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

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

interface AuthedRequest extends Request {
  authActor?: {
    actorId: string;
    role: 'staff' | 'admin';
  };
}

async function resolveBearerActor(
  req: AuthedRequest,
): Promise<{ actorId: string; role: 'staff' | 'admin' } | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return null;

  // Check server-signed HMAC token first (for both staff & standalone admin)
  const hmacPayload = await verifySessionTokenAsync(token);
  if (hmacPayload) {
    return {
      actorId: hmacPayload.sub,
      role: hmacPayload.role,
    };
  }

  // Fallback: verify Firebase ID token if provided
  try {
    const decoded = await firebaseAdminAuth.verifyIdToken(token);
    const email = (decoded.email ?? '').toLowerCase();
    const isGoogleAdmin = Boolean(decoded.email_verified && email === ADMIN_GOOGLE_EMAIL);
    return {
      actorId: email || decoded.uid,
      role: isGoogleAdmin ? 'admin' : 'staff',
    };
  } catch {
    return null;
  }
}

async function requireAnyAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const actor = await resolveBearerActor(req);
  if (!actor) {
    res.status(401).json({ error: 'Sesi login diperlukan.' });
    return;
  }
  req.authActor = actor;
  next();
}

async function requireAdmin(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const actor = await resolveBearerActor(req);
  if (!actor) {
    res.status(401).json({ error: 'Autentikasi akun admin diperlukan.' });
    return;
  }
  if (actor.role !== 'admin') {
    res.status(403).json({
      error: 'Akses ditolak. Hanya Akun Admin yang dapat melakukan perubahan ini.',
    });
    return;
  }
  req.authActor = actor;
  next();
}

function resolveSafeEvidencePath(
  evId: string,
  ext: '.bin' | '.meta.json',
): string | null {
  if (!SAFE_EVIDENCE_ID_RE.test(evId)) return null;
  const resolved = path.resolve(EVIDENCE_DIR, `${evId}${ext}`);
  if (!resolved.startsWith(EVIDENCE_DIR + path.sep)) return null;
  return resolved;
}

async function startServer(): Promise<void> {
  if (!isSupabaseEnabled()) {
    loadStaffCredentialsStore();
  }

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use('/api/evidences', express.json({ limit: '16mb' }));
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, storage: isSupabaseEnabled() ? 'supabase' : 'local' });
  });

  // --- Staff Login ---
  app.post('/api/auth/login', async (req, res) => {
    const clientIp = req.ip || 'unknown';
    if (!checkLoginRateLimit(clientIp)) {
      res.status(429).json({
        error: 'Terlalu banyak percobaan login. Silakan coba lagi dalam 5 menit.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Permintaan tidak valid.' });
      return;
    }

    const rawUserId = body.userId;
    const rawPassword = body.password;
    if (typeof rawUserId !== 'string' || typeof rawPassword !== 'string') {
      res.status(400).json({ error: 'User ID dan Password wajib diisi.' });
      return;
    }

    const userId = rawUserId.trim().toLowerCase();
    const password = rawPassword;

    if (userId.length < 3 || userId.length > 160 || password.length < 1 || password.length > 128) {
      res.status(400).json({ error: 'Format User ID atau Password tidak valid.' });
      return;
    }

    try {
      const store = await loadStaffCredentialsStoreAsync();
      const record = store.accounts.find((a) => a.userId.toLowerCase() === userId);
      if (!record) {
        // Constant-time dummy check to avoid timing-based User ID enumeration
        verifyPassword(password, DEFAULT_STAFF_SEED.salt, DEFAULT_STAFF_SEED.passwordHash);
        res.status(401).json({ error: 'User ID atau Password tidak sesuai.' });
        return;
      }

      const passMatch = verifyPassword(password, record.salt, record.passwordHash);
      if (!passMatch) {
        res.status(401).json({ error: 'User ID atau Password tidak sesuai.' });
        return;
      }

      const now = Date.now();
      const exp = now + SESSION_TTL_MS;
      const token = signSessionToken({
        sub: record.userId,
        uid: record.id,
        role: 'staff',
        ver: record.version,
        iat: now,
        exp,
      });

      res.json({
        token,
        userId: record.userId,
        label: record.label,
        role: 'staff',
        expiresAt: exp,
      });
    } catch (err) {
      console.error('Login error:', err);
      res.status(500).json({ error: 'Gagal memverifikasi login pada server.' });
    }
  });

  // --- Standalone Admin Status, First-Run Claim, & Login ---
  app.get('/api/admin/status', async (_req, res) => {
    try {
      const envConfigured = isEnvAdminConfigured();
      const { record } = await getActiveAdminCredentialAsync();
      const claimed = envConfigured || Boolean(record);
      res.json({ claimed, envConfigured });
    } catch (err) {
      console.error('Admin status error:', err);
      res.json({ claimed: isEnvAdminConfigured(), envConfigured: isEnvAdminConfigured() });
    }
  });

  app.post('/api/admin/claim', async (req, res) => {
    try {
      const existing = await getActiveAdminCredentialAsync();
      if (existing.envManaged || existing.record) {
        res.status(409).json({
          error: 'Akun Admin sudah diaktifkan sebelumnya. Silakan login menggunakan User ID dan Password Admin.',
        });
        return;
      }

      const body = req.body as Record<string, unknown> | null;
      if (!body || typeof body !== 'object') {
        res.status(400).json({ error: 'Data aktivasi admin tidak valid.' });
        return;
      }

      const rawUserId = body.userId;
      const rawPassword = body.password;
      if (typeof rawUserId !== 'string' || typeof rawPassword !== 'string') {
        res.status(400).json({ error: 'User ID dan Password Admin wajib diisi.' });
        return;
      }

      const userId = rawUserId.trim().toLowerCase();
      if (!isValidUserIdFormat(userId)) {
        res.status(400).json({
          error: 'User ID Admin harus 3–160 karakter huruf, angka, titik, garis bawah, atau email valid.',
        });
        return;
      }

      if (rawPassword.length < 6 || rawPassword.length > 128) {
        res.status(400).json({
          error: 'Password Admin minimal 6 karakter dan maksimal 128 karakter.',
        });
        return;
      }

      const { salt, hash } = hashPassword(rawPassword);
      const nowIso = new Date().toISOString();
      const adminRecord: CredentialRecord = {
        userId,
        salt,
        passwordHash: hash,
        version: 1,
        updatedAt: nowIso,
        updatedBy: userId,
      };

      if (isSupabaseEnabled()) {
        const outcome = await sbInsertAdminCredentialOnce(adminRecord);
        if (outcome === 'conflict') {
          res.status(409).json({
            error: 'Akun Admin sudah diaktifkan oleh permintaan lain. Silakan login dengan Akun Admin.',
          });
          return;
        }
      } else {
        try {
          ensureDataDir();
          // Exclusive write ('wx') guarantees atomic single-claim even under concurrent requests
          fs.writeFileSync(ADMIN_CREDENTIALS_FILE, JSON.stringify(adminRecord, null, 2), {
            encoding: 'utf8',
            mode: 0o600,
            flag: 'wx',
          });
        } catch {
          res.status(409).json({
            error: 'Akun Admin sudah diaktifkan oleh permintaan lain. Silakan login dengan Akun Admin.',
          });
          return;
        }
      }

      const now = Date.now();
      const exp = now + SESSION_TTL_MS;
      const token = signSessionToken({
        sub: adminRecord.userId,
        role: 'admin',
        ver: adminRecord.version,
        iat: now,
        exp,
      });

      res.status(201).json({
        token,
        userId: adminRecord.userId,
        role: 'admin',
        expiresAt: exp,
      });
    } catch (err) {
      console.error('Admin claim error:', err);
      res.status(500).json({ error: 'Gagal mengaktifkan Akun Admin pada server.' });
    }
  });

  app.post('/api/admin/login', async (req, res) => {
    const clientIp = req.ip || 'unknown';
    if (!checkLoginRateLimit(clientIp)) {
      res.status(429).json({
        error: 'Terlalu banyak percobaan login Admin. Silakan coba lagi dalam 5 menit.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Permintaan tidak valid.' });
      return;
    }

    const rawUserId = body.userId;
    const rawPassword = body.password;
    if (typeof rawUserId !== 'string' || typeof rawPassword !== 'string') {
      res.status(400).json({ error: 'User ID dan Password Admin wajib diisi.' });
      return;
    }

    const userId = rawUserId.trim().toLowerCase();
    const password = rawPassword;

    try {
      const { record } = await getActiveAdminCredentialAsync();
      if (!record) {
        res.status(400).json({
          error: 'Akun Admin belum diaktifkan. Buat User ID dan Password Admin terlebih dahulu.',
        });
        return;
      }

      const userMatch = userId === record.userId.toLowerCase();
      const passMatch = verifyPassword(password, record.salt, record.passwordHash);
      if (!userMatch || !passMatch) {
        res.status(401).json({ error: 'User ID atau Password Admin tidak sesuai.' });
        return;
      }

      const now = Date.now();
      const exp = now + SESSION_TTL_MS;
      const token = signSessionToken({
        sub: record.userId,
        role: 'admin',
        ver: record.version,
        iat: now,
        exp,
      });

      res.json({
        token,
        userId: record.userId,
        role: 'admin',
        expiresAt: exp,
      });
    } catch (err) {
      console.error('Admin login error:', err);
      res.status(500).json({ error: 'Gagal memverifikasi login Admin pada server.' });
    }
  });

  app.get('/api/auth/session', async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ authenticated: false });
      return;
    }
    const token = authHeader.slice('Bearer '.length).trim();
    const payload = await verifySessionTokenAsync(token);
    if (!payload) {
      res.status(401).json({ authenticated: false });
      return;
    }
    res.json({
      authenticated: true,
      userId: payload.sub,
      role: payload.role,
      expiresAt: payload.exp,
    });
  });

  // --- Admin Credential Management (Multiple Staff Accounts + Self Admin) ---
  app.get('/api/admin/credentials', requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const store = await loadStaffCredentialsStoreAsync();
      const primary = store.accounts[0];
      const { record: adminRec, envManaged } = await getActiveAdminCredentialAsync();
      res.json({
        userId: primary?.userId ?? '',
        updatedAt: primary?.updatedAt ?? '',
        updatedBy: primary?.updatedBy ?? '',
        staffAccounts: store.accounts.map((acc) => ({
          id: acc.id,
          userId: acc.userId,
          label: acc.label,
          updatedAt: acc.updatedAt,
          updatedBy: acc.updatedBy,
        })),
        adminUserId: adminRec?.userId ?? req.authActor?.actorId ?? ADMIN_GOOGLE_EMAIL,
        adminEnvManaged: envManaged,
        adminClaimed: Boolean(adminRec),
      });
    } catch (err) {
      console.error('Get credentials error:', err);
      res.status(500).json({ error: 'Gagal memuat daftar kredensial dari database.' });
    }
  });

  app.put('/api/admin/credentials', requireAdmin, async (req: AuthedRequest, res) => {
    const body = req.body as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Data pembaruan tidak valid.' });
      return;
    }

    const rawAccountId = body.accountId;
    const rawUserId = body.userId;
    const rawNewPassword = body.newPassword;
    const rawLabel = body.label;

    if (typeof rawUserId !== 'string') {
      res.status(400).json({ error: 'User ID baru wajib diisi.' });
      return;
    }

    const nextUserId = rawUserId.trim().toLowerCase();
    if (!isValidUserIdFormat(nextUserId)) {
      res.status(400).json({
        error: 'User ID harus terdiri dari 3–160 karakter huruf, angka, titik, garis bawah, atau email yang valid.',
      });
      return;
    }

    if (rawNewPassword !== undefined && rawNewPassword !== null && rawNewPassword !== '') {
      if (typeof rawNewPassword !== 'string' || rawNewPassword.length < 6 || rawNewPassword.length > 128) {
        res.status(400).json({
          error: 'Password baru minimal 6 karakter dan maksimal 128 karakter.',
        });
        return;
      }
    }

    try {
      const store = await loadStaffCredentialsStoreAsync();
      const targetIdx =
        typeof rawAccountId === 'string' && rawAccountId.trim()
          ? store.accounts.findIndex((a) => a.id === rawAccountId.trim())
          : 0;

      if (targetIdx < 0 || !store.accounts[targetIdx]) {
        res.status(404).json({ error: 'Akun pengguna tidak ditemukan.' });
        return;
      }

      const duplicate = store.accounts.some(
        (a, idx) => idx !== targetIdx && a.userId.toLowerCase() === nextUserId,
      );
      if (duplicate) {
        res.status(409).json({ error: 'User ID tersebut sudah digunakan oleh akun lain.' });
        return;
      }

      const current = store.accounts[targetIdx];
      const passwordChanged = typeof rawNewPassword === 'string' && rawNewPassword.length > 0;
      const { salt, hash } = passwordChanged
        ? hashPassword(rawNewPassword)
        : { salt: current.salt, hash: current.passwordHash };

      const nextLabel =
        typeof rawLabel === 'string' && rawLabel.trim()
          ? rawLabel.trim().slice(0, 80)
          : current.label;

      const updated: StaffAccountRecord = {
        id: current.id,
        userId: nextUserId,
        label: nextLabel,
        salt,
        passwordHash: hash,
        version: current.version + 1,
        updatedAt: new Date().toISOString(),
        updatedBy: req.authActor?.actorId ?? 'admin',
      };

      if (isSupabaseEnabled()) {
        await sbUpsertStaffAccount(updated);
      } else {
        store.accounts[targetIdx] = updated;
        saveJsonRecord(STAFF_CREDENTIALS_FILE, store);
      }

      res.json({
        id: updated.id,
        userId: updated.userId,
        label: updated.label,
        updatedAt: updated.updatedAt,
        updatedBy: updated.updatedBy,
        passwordUpdated: passwordChanged,
      });
    } catch (err) {
      console.error('Update credentials error:', err);
      res.status(500).json({ error: 'Gagal memperbarui akun pengguna di database.' });
    }
  });

  app.post('/api/admin/staff-accounts', requireAdmin, async (req: AuthedRequest, res) => {
    const body = req.body as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Data akun karyawan tidak valid.' });
      return;
    }

    const rawUserId = body.userId;
    const rawPassword = body.password;
    const rawLabel = body.label;

    if (typeof rawUserId !== 'string' || typeof rawPassword !== 'string') {
      res.status(400).json({ error: 'User ID dan Password karyawan wajib diisi.' });
      return;
    }

    const nextUserId = rawUserId.trim().toLowerCase();
    if (!isValidUserIdFormat(nextUserId)) {
      res.status(400).json({
        error: 'User ID harus 3–160 karakter huruf, angka, titik, garis bawah, atau email valid.',
      });
      return;
    }

    if (rawPassword.length < 6 || rawPassword.length > 128) {
      res.status(400).json({
        error: 'Password minimal 6 karakter dan maksimal 128 karakter.',
      });
      return;
    }

    try {
      const store = await loadStaffCredentialsStoreAsync();
      if (store.accounts.length >= 50) {
        res.status(400).json({ error: 'Batas maksimal 50 akun karyawan tercapai.' });
        return;
      }

      if (store.accounts.some((a) => a.userId.toLowerCase() === nextUserId)) {
        res.status(409).json({ error: 'User ID tersebut sudah terdaftar.' });
        return;
      }

      const { salt, hash } = hashPassword(rawPassword);
      const created: StaffAccountRecord = {
        id: `staff-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        userId: nextUserId,
        label:
          typeof rawLabel === 'string' && rawLabel.trim()
            ? rawLabel.trim().slice(0, 80)
            : 'Karyawan Pengisi Data',
        salt,
        passwordHash: hash,
        version: 1,
        updatedAt: new Date().toISOString(),
        updatedBy: req.authActor?.actorId ?? 'admin',
      };

      if (isSupabaseEnabled()) {
        await sbUpsertStaffAccount(created);
      } else {
        store.accounts.push(created);
        saveJsonRecord(STAFF_CREDENTIALS_FILE, store);
      }

      res.status(201).json({
        account: {
          id: created.id,
          userId: created.userId,
          label: created.label,
          updatedAt: created.updatedAt,
          updatedBy: created.updatedBy,
        },
      });
    } catch (err) {
      console.error('Create staff error:', err);
      res.status(500).json({ error: 'Gagal membuat akun karyawan baru di database.' });
    }
  });

  app.delete('/api/admin/staff-accounts/:id', requireAdmin, async (req: AuthedRequest, res) => {
    const accountId = String(req.params.id ?? '').trim();
    if (!accountId) {
      res.status(400).json({ error: 'ID akun tidak valid.' });
      return;
    }

    try {
      const store = await loadStaffCredentialsStoreAsync();
      if (store.accounts.length <= 1) {
        res.status(400).json({ error: 'Minimal harus terdapat satu akun pengguna aktif.' });
        return;
      }

      if (!store.accounts.some((a) => a.id === accountId)) {
        res.status(404).json({ error: 'Akun karyawan tidak ditemukan.' });
        return;
      }

      if (isSupabaseEnabled()) {
        await sbDeleteStaffAccount(accountId);
      } else {
        store.accounts = store.accounts.filter((a) => a.id !== accountId);
        saveJsonRecord(STAFF_CREDENTIALS_FILE, store);
      }

      res.json({ ok: true, deletedId: accountId });
    } catch (err) {
      console.error('Delete staff error:', err);
      res.status(500).json({ error: 'Gagal menghapus akun karyawan dari database.' });
    }
  });

  app.put('/api/admin/self-credentials', requireAdmin, async (req: AuthedRequest, res) => {
    if (isEnvAdminConfigured()) {
      res.status(400).json({
        error: 'Kredensial Admin saat ini dikunci oleh Environment Secrets (PKP_ADMIN_PASSWORD).',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Data pembaruan admin tidak valid.' });
      return;
    }

    const rawUserId = body.userId;
    const rawNewPassword = body.newPassword;
    if (typeof rawUserId !== 'string') {
      res.status(400).json({ error: 'User ID Admin baru wajib diisi.' });
      return;
    }

    const nextUserId = rawUserId.trim().toLowerCase();
    if (!isValidUserIdFormat(nextUserId)) {
      res.status(400).json({
        error: 'User ID Admin harus 3–160 karakter huruf, angka, titik, garis bawah, atau email valid.',
      });
      return;
    }

    try {
      const { record: existing } = await getActiveAdminCredentialAsync();
      const passwordChanged = typeof rawNewPassword === 'string' && rawNewPassword.length > 0;
      if (!existing && !passwordChanged) {
        res.status(400).json({ error: 'Password Admin awal minimal 6 karakter wajib diisi.' });
        return;
      }

      if (passwordChanged && (rawNewPassword.length < 6 || rawNewPassword.length > 128)) {
        res.status(400).json({
          error: 'Password Admin baru minimal 6 karakter dan maksimal 128 karakter.',
        });
        return;
      }

      const { salt, hash } = passwordChanged
        ? hashPassword(rawNewPassword as string)
        : { salt: existing!.salt, hash: existing!.passwordHash };

      const nextVersion = (existing?.version ?? 0) + 1;
      const updated: CredentialRecord = {
        userId: nextUserId,
        salt,
        passwordHash: hash,
        version: nextVersion,
        updatedAt: new Date().toISOString(),
        updatedBy: req.authActor?.actorId ?? nextUserId,
      };

      if (isSupabaseEnabled()) {
        await sbUpsertAdminCredential(updated);
      } else {
        saveJsonRecord(ADMIN_CREDENTIALS_FILE, updated);
      }

      const now = Date.now();
      const exp = now + SESSION_TTL_MS;
      const refreshedToken = signSessionToken({
        sub: updated.userId,
        role: 'admin',
        ver: updated.version,
        iat: now,
        exp,
      });

      res.json({
        userId: updated.userId,
        updatedAt: updated.updatedAt,
        passwordUpdated: passwordChanged,
        token: refreshedToken,
        expiresAt: exp,
      });
    } catch (err) {
      console.error('Admin self-credentials error:', err);
      res.status(500).json({ error: 'Gagal memperbarui kredensial Admin.' });
    }
  });

  // --- Server-Side Workspace Persistence (Supabase or Local Fallback) ---
  app.get('/api/workspace', requireAnyAuth, async (_req: AuthedRequest, res) => {
    try {
      if (isSupabaseEnabled()) {
        const sbWorkspace = await sbGetWorkspace();
        if (sbWorkspace) {
          res.json({ exists: true, ...sbWorkspace });
          return;
        }
        res.json({ exists: false });
        return;
      }

      if (!fs.existsSync(WORKSPACE_FILE)) {
        res.json({ exists: false });
        return;
      }
      const raw = fs.readFileSync(WORKSPACE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      res.json({ exists: true, ...parsed });
    } catch (err) {
      console.error('Workspace load error:', err);
      res.status(500).json({ error: 'Gagal memuat data lembar kerja dari server.' });
    }
  });

  app.put('/api/workspace', requireAnyAuth, async (req: AuthedRequest, res) => {
    const body = req.body as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Payload lembar kerja tidak valid.' });
      return;
    }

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
      res.status(400).json({ error: 'Struktur data lembar kerja tidak memenuhi batas validasi.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const record = {
      facilityName: facilityName.trim(),
      clusterName: clusterName.trim(),
      year,
      sections,
      evidences: Array.isArray(evidences) ? evidences : [],
      updatedAt: nowIso,
      updatedBy: req.authActor?.actorId ?? 'user',
    };

    try {
      if (isSupabaseEnabled()) {
        await sbUpsertWorkspace(record);
      } else {
        saveJsonRecord(WORKSPACE_FILE, record);
      }
      res.json({ ok: true, updatedAt: nowIso });
    } catch (err) {
      console.error('Workspace save error:', err);
      res.status(500).json({ error: 'Gagal menyimpan data lembar kerja di server.' });
    }
  });

  // --- Evidence File Binary Persistence (Supabase Storage or Confined Local Folder) ---
  app.post('/api/evidences/:id/file', requireAnyAuth, async (req: AuthedRequest, res) => {
    const evId = String(req.params.id ?? '').trim();
    if (!SAFE_EVIDENCE_ID_RE.test(evId)) {
      res.status(400).json({ error: 'ID bukti dukung tidak valid.' });
      return;
    }

    const body = req.body as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Payload berkas tidak valid.' });
      return;
    }

    const rawBase64 = body.dataBase64;
    const rawMime = body.mimeType;
    if (typeof rawBase64 !== 'string' || rawBase64.length === 0) {
      res.status(400).json({ error: 'Isi berkas bukti dukung wajib disertakan.' });
      return;
    }

    const buffer = Buffer.from(rawBase64, 'base64');
    if (buffer.length === 0 || buffer.length > MAX_EVIDENCE_BYTES) {
      res.status(400).json({ error: 'Ukuran berkas melebihi batas maksimal 10 MB.' });
      return;
    }

    const mimeType =
      typeof rawMime === 'string' && rawMime.trim()
        ? rawMime.trim().slice(0, 120)
        : 'application/octet-stream';

    try {
      if (isSupabaseEnabled()) {
        await sbUploadEvidenceFile(evId, mimeType, buffer);
      } else {
        const binPath = resolveSafeEvidencePath(evId, '.bin');
        const metaPath = resolveSafeEvidencePath(evId, '.meta.json');
        if (!binPath || !metaPath) {
          res.status(400).json({ error: 'Lokasi penyimpanan tidak valid.' });
          return;
        }
        if (!fs.existsSync(EVIDENCE_DIR)) {
          fs.mkdirSync(EVIDENCE_DIR, { recursive: true, mode: 0o700 });
        }
        fs.writeFileSync(binPath, buffer, { mode: 0o600 });
        fs.writeFileSync(
          metaPath,
          JSON.stringify({ mimeType, uploadedAt: new Date().toISOString() }),
          { encoding: 'utf8', mode: 0o600 },
        );
      }
      res.status(201).json({ ok: true, id: evId, size: buffer.length });
    } catch (err) {
      console.error('Evidence upload error:', err);
      res.status(500).json({ error: 'Gagal menyimpan berkas bukti dukung di server.' });
    }
  });

  app.get('/api/evidences/:id/file', requireAnyAuth, async (req: AuthedRequest, res) => {
    const evId = String(req.params.id ?? '').trim();
    if (!SAFE_EVIDENCE_ID_RE.test(evId)) {
      res.status(400).json({ error: 'ID bukti dukung tidak valid.' });
      return;
    }

    try {
      let result: { buffer: Buffer; mimeType: string } | null = null;
      if (isSupabaseEnabled()) {
        result = await sbDownloadEvidenceFile(evId);
      } else {
        const binPath = resolveSafeEvidencePath(evId, '.bin');
        const metaPath = resolveSafeEvidencePath(evId, '.meta.json');
        if (binPath && fs.existsSync(binPath)) {
          const buffer = fs.readFileSync(binPath);
          let mimeType = 'application/octet-stream';
          if (metaPath && fs.existsSync(metaPath)) {
            try {
              const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as { mimeType?: string };
              if (meta.mimeType) mimeType = meta.mimeType;
            } catch {
              // Ignore metadata read errors
            }
          }
          result = { buffer, mimeType };
        }
      }

      if (!result) {
        res.status(404).json({ error: 'Berkas bukti dukung tidak ditemukan.' });
        return;
      }

      res.setHeader('Content-Type', result.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Disposition', 'attachment');
      res.send(result.buffer);
    } catch (err) {
      console.error('Evidence download error:', err);
      res.status(500).json({ error: 'Gagal mengunduh berkas bukti dukung.' });
    }
  });

  app.delete('/api/evidences/:id/file', requireAnyAuth, async (req: AuthedRequest, res) => {
    const evId = String(req.params.id ?? '').trim();
    if (!SAFE_EVIDENCE_ID_RE.test(evId)) {
      res.status(400).json({ error: 'ID bukti dukung tidak valid.' });
      return;
    }

    try {
      if (isSupabaseEnabled()) {
        await sbDeleteEvidenceFile(evId);
      } else {
        const binPath = resolveSafeEvidencePath(evId, '.bin');
        const metaPath = resolveSafeEvidencePath(evId, '.meta.json');
        if (binPath && fs.existsSync(binPath)) fs.unlinkSync(binPath);
        if (metaPath && fs.existsSync(metaPath)) fs.unlinkSync(metaPath);
      }
      res.json({ ok: true });
    } catch (err) {
      console.error('Evidence delete error:', err);
      res.status(500).json({ error: 'Gagal menghapus berkas bukti dukung.' });
    }
  });

  const distDir = path.resolve(process.cwd(), 'dist');
  const distIndex = path.resolve(distDir, 'index.html');
  const hasDist = fs.existsSync(distIndex);
  const isExplicitDev =
    process.env.npm_lifecycle_event === 'dev' ||
    process.env.NODE_ENV === 'development';
  const useProdStatic =
    !isExplicitDev &&
    hasDist &&
    (process.env.NODE_ENV === 'production' ||
      process.env.npm_lifecycle_event === 'start' ||
      Boolean(process.env.K_SERVICE));

  if (!useProdStatic) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Endpoint tidak ditemukan.' });
        return;
      }
      res.sendFile(distIndex);
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
