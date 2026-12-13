import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import cors from 'cors';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { fileURLToPath } from 'node:url';
import {
  InMemoryRateLimiter,
  constantTimeEqual,
  isValidNim,
  maskName,
  maskNim,
  sanitizeText,
  validateImageMagicBytes,
} from './security.js';
import {
  fileToBase64DataUrl,
  getSheetsSyncStatus,
  syncToGoogleSheets,
} from './sheetsSync.js';
import {
  BUKTI_DIR,
  NOTA_DIR,
  UPLOADS_DIR,
  computeSummary,
  ensureStorageInitialized,
  readDb,
  updateDb,
} from './store.js';
import type {
  AccountStatus,
  AnalyticsEvent,
  LearningCategory,
  LearningProgressRecord,
  PaymentStatus,
  UserRecord,
} from './types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const PORT = Number(process.env.PORT) || 3001;
const ADMIN_PASSWORD = (process.env.ADMIN_PASSWORD || '').trim();
const SESSION_SECRET =
  (process.env.USER_SESSION_SECRET || '').trim() ||
  ADMIN_PASSWORD ||
  crypto.randomBytes(32).toString('hex');
const GOOGLE_CLIENT_ID = (process.env.GOOGLE_CLIENT_ID || '').trim();

// Session token berlaku 2 jam sesuai kebijakan keamanan
const TOKEN_TTL_MS = 1000 * 60 * 60 * 2;

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5MB raw upload limit
const VALID_CATEGORIES = new Set<LearningCategory>(['coding', 'cyber', 'ai', 'network', 'tfjs']);

const rateLimiter = new InMemoryRateLimiter();

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function getAdminSigningKey(): string {
  return ADMIN_PASSWORD ? `admin:${ADMIN_PASSWORD}` : '';
}

function createSignedToken(role: 'admin' | 'user', subject: string): { token: string; expiresAt: number } {
  const key = role === 'admin' ? getAdminSigningKey() : `user:${SESSION_SECRET}`;
  if (!key) {
    throw new Error('ADMIN_PASSWORD belum dikonfigurasi pada server.');
  }
  const expiresAt = Date.now() + TOKEN_TTL_MS;
  const nonce = crypto.randomBytes(12).toString('hex');
  const encodedSub = Buffer.from(subject, 'utf8').toString('base64url');
  const payload = `${role}.${encodedSub}.${expiresAt}.${nonce}`;
  const signature = crypto.createHmac('sha256', key).update(payload).digest('base64url');
  return {
    token: `${payload}.${signature}`,
    expiresAt,
  };
}

function verifySignedToken(
  token: string,
  expectedRole: 'admin' | 'user'
): { valid: boolean; subject?: string; expiresAt?: number } {
  const key = expectedRole === 'admin' ? getAdminSigningKey() : `user:${SESSION_SECRET}`;
  if (!key || !token) return { valid: false };

  const parts = token.split('.');
  if (parts.length !== 5) return { valid: false };
  const [role, encodedSub, expiresAtStr, nonce, providedSig] = parts;
  if (role !== expectedRole || !encodedSub || !nonce || !providedSig) {
    return { valid: false };
  }

  const expiresAt = Number(expiresAtStr);
  if (!Number.isFinite(expiresAt) || expiresAt < Date.now()) {
    return { valid: false };
  }

  const payload = `${role}.${encodedSub}.${expiresAtStr}.${nonce}`;
  const expectedSig = crypto.createHmac('sha256', key).update(payload).digest('base64url');
  if (!constantTimeEqual(providedSig, expectedSig)) {
    return { valid: false };
  }

  const subject = Buffer.from(encodedSub, 'base64url').toString('utf8');
  return { valid: true, subject, expiresAt };
}

function verifyAdminPassword(input: string): boolean {
  if (!ADMIN_PASSWORD || !input) return false;
  return constantTimeEqual(input, ADMIN_PASSWORD);
}

function extractBearerToken(req: Request): string {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return '';
  return auth.slice('Bearer '.length).trim();
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Sesi bendahara tidak valid atau belum login.' });
    return;
  }
  const verified = verifySignedToken(token, 'admin');
  if (!verified.valid) {
    res.status(401).json({ error: 'Sesi bendahara telah berakhir. Silakan login ulang.' });
    return;
  }
  next();
}

interface AuthedUserRequest extends Request {
  authUser?: UserRecord;
}

async function requireUser(req: AuthedUserRequest, res: Response, next: NextFunction): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Silakan masuk ke akun mahasiswa terlebih dahulu.' });
    return;
  }

  const verified = verifySignedToken(token, 'user');
  if (!verified.valid || !verified.subject) {
    res.status(401).json({ error: 'Sesi login telah berakhir. Silakan masuk ulang.' });
    return;
  }

  const db = await readDb();
  const user = db.users.find((u) => u.email.toLowerCase() === verified.subject!.toLowerCase());
  if (!user) {
    res.status(401).json({ error: 'Akun mahasiswa tidak ditemukan. Silakan masuk ulang.' });
    return;
  }

  req.authUser = user;
  next();
}

function createMulterUploader(targetDir: string) {
  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => {
      cb(null, targetDir);
    },
    filename: (_req, file, cb) => {
      const extMap: Record<string, string> = {
        'image/jpeg': '.jpg',
        'image/png': '.png',
        'image/webp': '.webp',
      };
      const ext = extMap[file.mimetype] || path.extname(file.originalname).toLowerCase() || '.jpg';
      const unique = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}${ext}`;
      cb(null, unique);
    },
  });

  return multer({
    storage,
    limits: { fileSize: MAX_UPLOAD_BYTES },
    fileFilter: (_req, file, cb) => {
      if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
        cb(new Error('Format gambar harus JPG, PNG, atau WEBP.'));
        return;
      }
      cb(null, true);
    },
  });
}

const uploadBukti = createMulterUploader(BUKTI_DIR);
const uploadNota = createMulterUploader(NOTA_DIR);

async function safeUnlinkUpload(publicUrl: string | undefined): Promise<void> {
  if (!publicUrl || !publicUrl.startsWith('/uploads/')) return;
  const rel = publicUrl.slice('/uploads/'.length);
  const resolved = path.resolve(UPLOADS_DIR, rel);
  if (!resolved.startsWith(path.resolve(UPLOADS_DIR) + path.sep)) return;
  try {
    await fs.unlink(resolved);
  } catch {
    // Ignore missing file
  }
}

async function verifyUploadedMagicBytes(filePath: string, mimeType: string): Promise<boolean> {
  try {
    const fh = await fs.open(filePath, 'r');
    try {
      const buf = Buffer.alloc(16);
      const { bytesRead } = await fh.read(buf, 0, 16, 0);
      if (bytesRead < 12) return false;
      return validateImageMagicBytes(buf, mimeType);
    } finally {
      await fh.close();
    }
  } catch {
    return false;
  }
}

function formatLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatShortIndoDate(date: Date): string {
  return date.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
  });
}

interface GoogleTokenInfo {
  email?: string;
  email_verified?: string | boolean;
  name?: string;
  picture?: string;
  aud?: string;
  exp?: string;
}

async function verifyGoogleIdToken(idToken: string): Promise<{
  email: string;
  name: string;
  avatarUrl: string;
}> {
  if (!idToken || idToken.length > 4096) {
    throw new Error('Token Google tidak valid.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`,
      { signal: controller.signal }
    );
    if (!res.ok) {
      throw new Error('Verifikasi token Google gagal atau token kedaluwarsa.');
    }
    const info = (await res.json()) as GoogleTokenInfo;
    const emailVerified = info.email_verified === 'true' || info.email_verified === true;
    if (!info.email || !emailVerified) {
      throw new Error('Akun Google belum memiliki email terverifikasi.');
    }
    if (GOOGLE_CLIENT_ID && info.aud && info.aud !== GOOGLE_CLIENT_ID) {
      throw new Error('Token Google tidak sesuai dengan aplikasi ini.');
    }
    const expSec = Number(info.exp);
    if (Number.isFinite(expSec) && expSec * 1000 < Date.now()) {
      throw new Error('Sesi Google Sign-In telah kedaluwarsa.');
    }

    const email = info.email.trim().toLowerCase();
    const name = sanitizeText(info.name || email.split('@')[0], 100) || 'Mahasiswa TI 26';
    const rawAvatar = String(info.picture || '').trim();
    const avatarUrl = /^https:\/\//i.test(rawAvatar) ? rawAvatar.slice(0, 400) : '';

    return { email, name, avatarUrl };
  } finally {
    clearTimeout(timer);
  }
}

function computeBadgesForUser(records: LearningProgressRecord[], totalXp: number): string[] {
  const badges = new Set<string>();
  if (records.length >= 1) badges.add('First Step');
  if (records.length >= 5) badges.add('IT Explorer');
  if (totalXp >= 1000) badges.add('Tech Enthusiast');
  if (totalXp >= 3000) badges.add('Master TI 26');

  for (const r of records) {
    if (r.streak >= 5) badges.add('Hot Streak 5x');
    if (r.accuracy >= 90) badges.add('Precision Mind');
    if (r.category === 'cyber' && r.score >= 400) badges.add('Cyber Defender');
    if (r.category === 'tfjs' && (r.tfFinalAccuracy ?? 0) >= 75) badges.add('Neural Trainer');
  }

  return Array.from(badges);
}

const app = express();
app.disable('x-powered-by');
app.use(cors());
app.use(express.json({ limit: '512kb' }));

// Security Headers Middleware
app.use((_req, res, next) => {
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

// General Rate Limit Middleware on /api/*
app.use('/api', (req, res, next) => {
  const ip = getClientIp(req);
  const check = rateLimiter.check(`api:${ip}`, 90, 60_000);
  if (!check.allowed) {
    res.status(429).json({
      error: `Terlalu banyak permintaan. Coba lagi dalam ${check.retryAfterSec} detik.`,
    });
    return;
  }
  next();
});

await ensureStorageInitialized();

app.use('/uploads', express.static(UPLOADS_DIR));

app.get('/', (_req, res) => {
  res.json({
    ok: true,
    service: "Kas TI '26 Backend",
    health: '/api/health',
    time: new Date().toISOString(),
  });
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    time: new Date().toISOString(),
    sheetsSync: getSheetsSyncStatus(),
  });
});

// ==================== GOOGLE AUTH & STUDENT LOGIN ====================

async function handleStudentEmailLogin(req: Request, res: Response): Promise<void> {
  try {
    const ip = getClientIp(req);
    const rl = rateLimiter.check(`sauth:${ip}`, 15, 60_000);
    if (!rl.allowed) {
      res.status(429).json({
        error: `Terlalu banyak percobaan masuk. Tunggu ${rl.retryAfterSec} detik.`,
      });
      return;
    }

    const rawEmail = String(req.body?.email ?? '').trim().toLowerCase();
    const nama = sanitizeText(req.body?.nama, 100);
    const nim = String(req.body?.nim ?? '').trim();

    if (!/^[a-z0-9._%+-]+@gmail\.com$/i.test(rawEmail) || rawEmail.length > 120) {
      res.status(400).json({ error: 'Gunakan alamat email Google yang valid (@gmail.com).' });
      return;
    }
    if (!nama || nama.length < 2) {
      res.status(400).json({ error: 'Nama lengkap wajib diisi (minimal 2 karakter).' });
      return;
    }
    if (!isValidNim(nim)) {
      res.status(400).json({ error: 'NIM wajib berupa angka 6–15 digit.' });
      return;
    }

    const outcome = await updateDb((db) => {
      const idx = db.users.findIndex((u) => u.email.toLowerCase() === rawEmail);
      const nowIso = new Date().toISOString();
      if (idx >= 0) {
        const existing = db.users[idx];
        if (existing.accountStatus === 'verified' && existing.nim && existing.nim !== nim) {
          return {
            error: 'NIM tidak sesuai dengan data akun terverifikasi untuk email ini.',
          } as const;
        }
        if (existing.accountStatus === 'pending') {
          existing.googleName = nama;
          existing.nim = nim;
        } else if (!existing.nim) {
          existing.nim = nim;
        }
        existing.updatedAt = nowIso;
        return { user: existing } as const;
      }

      const created: UserRecord = {
        email: rawEmail,
        googleName: nama,
        avatarUrl: '',
        nim,
        accountStatus: 'pending',
        xp: 0,
        gamesPlayed: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.users.push(created);
      return { user: created } as const;
    });

    if ('error' in outcome) {
      res.status(403).json({ error: outcome.error });
      return;
    }

    const { token: userToken, expiresAt } = createSignedToken('user', outcome.user.email);

    void syncToGoogleSheets('upsert_user', { user: outcome.user });

    res.json({
      userToken,
      expiresAt,
      user: outcome.user,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Gagal masuk ke akun mahasiswa.',
    });
  }
}

async function handleGoogleOAuthLogin(req: Request, res: Response): Promise<void> {
  try {
    const ip = getClientIp(req);
    const rl = rateLimiter.check(`gauth:${ip}`, 15, 60_000);
    if (!rl.allowed) {
      res.status(429).json({
        error: `Terlalu banyak percobaan login. Tunggu ${rl.retryAfterSec} detik.`,
      });
      return;
    }

    const credential = String(req.body?.credential ?? req.body?.id_token ?? '').trim();
    const rawNim = String(req.body?.nim ?? '').trim();
    if (!credential) {
      res.status(400).json({ error: 'Token kredensial Google tidak ditemukan.' });
      return;
    }

    const verified = await verifyGoogleIdToken(credential);
    const cleanNim = isValidNim(rawNim) ? rawNim : '';

    const user = await updateDb((db) => {
      const idx = db.users.findIndex((u) => u.email.toLowerCase() === verified.email);
      const nowIso = new Date().toISOString();
      if (idx >= 0) {
        const existing = db.users[idx];
        existing.googleName = verified.name;
        if (verified.avatarUrl) existing.avatarUrl = verified.avatarUrl;
        if (!existing.nim && cleanNim) existing.nim = cleanNim;
        existing.updatedAt = nowIso;
        return existing;
      }

      const created: UserRecord = {
        email: verified.email,
        googleName: verified.name,
        avatarUrl: verified.avatarUrl,
        nim: cleanNim,
        accountStatus: 'pending',
        xp: 0,
        gamesPlayed: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.users.push(created);
      return created;
    });

    const { token: userToken, expiresAt } = createSignedToken('user', user.email);

    void syncToGoogleSheets('upsert_user', { user });

    res.json({
      userToken,
      expiresAt,
      user,
    });
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? err.message : 'Gagal memverifikasi akun Google.',
    });
  }
}

app.post('/api/auth/google', async (req, res) => {
  const credential = String(req.body?.credential ?? req.body?.id_token ?? '').trim();
  if (!credential && req.body?.email) {
    await handleStudentEmailLogin(req, res);
    return;
  }
  await handleGoogleOAuthLogin(req, res);
});

// Quick Student Sign-In / Registration (@gmail.com + Nama Lengkap + NIM)
app.post('/api/auth/student', handleStudentEmailLogin);
app.post('/api/auth/login', async (req, res) => {
  const credential = String(req.body?.credential ?? req.body?.id_token ?? '').trim();
  if (credential) {
    await handleGoogleOAuthLogin(req, res);
    return;
  }
  await handleStudentEmailLogin(req, res);
});

app.get('/api/auth/me', requireUser, async (req: AuthedUserRequest, res) => {
  const user = req.authUser!;
  const db = await readDb();
  const records = db.learningProgress
    .filter((item) => item.email.toLowerCase() === user.email.toLowerCase())
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  res.json({
    user,
    badges: computeBadgesForUser(records, user.xp),
    recentProgress: records.slice(0, 20),
  });
});

app.patch('/api/auth/profile', requireUser, async (req: AuthedUserRequest, res) => {
  const user = req.authUser!;
  const nim = String(req.body?.nim ?? '').trim();
  if (!isValidNim(nim)) {
    res.status(400).json({ error: 'NIM wajib berupa angka 6–15 digit.' });
    return;
  }

  const updated = await updateDb((db) => {
    const target = db.users.find((u) => u.email.toLowerCase() === user.email.toLowerCase());
    if (!target) return null;
    target.nim = nim;
    target.updatedAt = new Date().toISOString();
    return target;
  });

  if (!updated) {
    res.status(404).json({ error: 'Profil user tidak ditemukan.' });
    return;
  }

  void syncToGoogleSheets('upsert_user', { user: updated });
  res.json({ user: updated });
});

// ==================== LEARNING PROGRESS ====================

app.get('/api/learning/progress', requireUser, async (req: AuthedUserRequest, res) => {
  const user = req.authUser!;
  const db = await readDb();
  const records = db.learningProgress
    .filter((r) => r.email.toLowerCase() === user.email.toLowerCase())
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const bestScores: Record<LearningCategory, number> = {
    coding: 0,
    cyber: 0,
    ai: 0,
    network: 0,
    tfjs: 0,
  };
  let totalAccuracy = 0;
  let bestStreak = 0;

  for (const r of records) {
    if (r.score > bestScores[r.category]) {
      bestScores[r.category] = r.score;
    }
    totalAccuracy += r.accuracy;
    if (r.streak > bestStreak) bestStreak = r.streak;
  }

  res.json({
    user,
    stats: {
      xp: user.xp,
      gamesPlayed: user.gamesPlayed,
      averageAccuracy: records.length > 0 ? Math.round(totalAccuracy / records.length) : 0,
      bestStreak,
      bestScores,
      badges: computeBadgesForUser(records, user.xp),
    },
    records: records.slice(0, 30),
  });
});

app.post('/api/learning/progress', requireUser, async (req: AuthedUserRequest, res) => {
  const user = req.authUser!;
  const category = String(req.body?.category ?? '').trim() as LearningCategory;
  const score = Math.max(0, Math.min(100000, Math.round(Number(req.body?.score) || 0)));
  const accuracy = Math.max(0, Math.min(100, Math.round(Number(req.body?.accuracy) || 0)));
  const streak = Math.max(0, Math.min(500, Math.round(Number(req.body?.streak) || 0)));
  const tfTrainedSamples =
    req.body?.tfTrainedSamples !== undefined
      ? Math.max(0, Math.min(1000, Math.round(Number(req.body.tfTrainedSamples) || 0)))
      : undefined;
  const tfFinalAccuracy =
    req.body?.tfFinalAccuracy !== undefined
      ? Math.max(0, Math.min(100, Math.round(Number(req.body.tfFinalAccuracy) || 0)))
      : undefined;

  const rawBadges = Array.isArray(req.body?.badges) ? req.body.badges : [];
  const badges = rawBadges
    .map((b: unknown) => sanitizeText(b, 40))
    .filter(Boolean)
    .slice(0, 10);

  if (!VALID_CATEGORIES.has(category)) {
    res.status(400).json({ error: 'Kategori belajar tidak valid.' });
    return;
  }

  const xpEarned = Math.max(15, Math.round(score * 0.25) + (accuracy >= 80 ? 40 : 10));

  const result = await updateDb((db) => {
    const targetUser = db.users.find((u) => u.email.toLowerCase() === user.email.toLowerCase());
    if (!targetUser) return null;

    const record: LearningProgressRecord = {
      id: `lrn_${crypto.randomUUID().slice(0, 12)}`,
      email: targetUser.email,
      googleName: targetUser.googleName,
      category,
      score,
      accuracy,
      streak,
      badges,
      tfTrainedSamples,
      tfFinalAccuracy,
      createdAt: new Date().toISOString(),
    };
    db.learningProgress.push(record);

    targetUser.xp = (targetUser.xp || 0) + xpEarned;
    targetUser.gamesPlayed = (targetUser.gamesPlayed || 0) + 1;
    targetUser.updatedAt = new Date().toISOString();

    const userRecords = db.learningProgress.filter(
      (item) => item.email.toLowerCase() === targetUser.email.toLowerCase()
    );

    return {
      record,
      user: targetUser,
      allBadges: computeBadgesForUser(userRecords, targetUser.xp),
    };
  });

  if (!result) {
    res.status(404).json({ error: 'User tidak ditemukan.' });
    return;
  }

  void syncToGoogleSheets('save_learning_progress', {
    record: result.record,
    user: result.user,
  });

  res.status(201).json({
    ok: true,
    xpEarned,
    ...result,
  });
});

// ==================== PUBLIC SUMMARY & LEDGER ====================

app.get('/api/public/summary', async (_req, res) => {
  const db = await readDb();
  const summary = computeSummary(db);
  res.json({
    summary,
    settings: db.settings,
  });
});

// Public Ledger: server-side identity masking unless caller is verified student or admin
app.get('/api/public/ledger', async (req, res) => {
  const db = await readDb();
  const summary = computeSummary(db);

  let canViewFullIdentity = false;
  let viewerStatus: AccountStatus | 'guest' = 'guest';

  const token = extractBearerToken(req);
  if (token) {
    const adminCheck = verifySignedToken(token, 'admin');
    if (adminCheck.valid) {
      canViewFullIdentity = true;
      viewerStatus = 'verified';
    } else {
      const userCheck = verifySignedToken(token, 'user');
      if (userCheck.valid && userCheck.subject) {
        const user = db.users.find(
          (u) => u.email.toLowerCase() === userCheck.subject!.toLowerCase()
        );
        if (user) {
          viewerStatus = user.accountStatus;
          if (user.accountStatus === 'verified') {
            canViewFullIdentity = true;
          }
        }
      }
    }
  }

  // Return chronologically from oldest (#1 Awal) to newest (Akhir)
  const publicPayments = [...db.payments]
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
    .map((p) => ({
      id: p.id,
      nama: canViewFullIdentity ? p.nama : maskName(p.nama),
      nim: canViewFullIdentity ? p.nim : maskNim(p.nim),
      nominal: p.nominal,
      kelipatan: p.kelipatan,
      keterangan: p.keterangan,
      status: p.status,
      createdAt: p.createdAt,
      verifiedAt: p.verifiedAt,
      cancelledAt: p.cancelledAt,
    }));

  const publicExpenses = [...db.expenses].sort(
    (a, b) =>
      new Date(a.tanggal).getTime() - new Date(b.tanggal).getTime() ||
      new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );

  res.json({
    canViewFullIdentity,
    viewerStatus,
    summary,
    settings: db.settings,
    payments: publicPayments,
    expenses: publicExpenses,
  });
});

// ==================== PAYMENT SUBMISSION (GOOGLE AUTH REQUIRED) ====================

app.post('/api/payments', requireUser, uploadBukti.single('bukti'), async (req: AuthedUserRequest, res) => {
  const uploadedPath = req.file ? `/uploads/bukti/${req.file.filename}` : undefined;
  try {
    const user = req.authUser!;
    const ip = getClientIp(req);

    // Honeypot anti-bot field
    const honeypot = String(req.body.website ?? req.body.hpField ?? '').trim();
    if (honeypot) {
      await safeUnlinkUpload(uploadedPath);
      res.status(400).json({ error: 'Permintaan ditolak oleh filter anti-bot.' });
      return;
    }

    // Rate limit max 3 payment proof uploads per 10 minutes
    const rl = rateLimiter.check(`pay:${user.email}:${ip}`, 3, 10 * 60_000);
    if (!rl.allowed) {
      await safeUnlinkUpload(uploadedPath);
      res.status(429).json({
        error: `Batas pengiriman bukti tercapai (maks 3x / 10 menit). Tunggu ${rl.retryAfterSec} detik.`,
      });
      return;
    }

    const nama = sanitizeText(req.body.nama, 100);
    const nim = String(req.body.nim ?? '').trim();
    const nominal = Number(req.body.nominal);
    const kelipatan = Math.max(1, Math.min(100, Math.round(Number(req.body.kelipatan) || 1)));
    const keterangan = sanitizeText(req.body.keterangan, 160);
    const sessionId = sanitizeText(req.body.sessionId, 80) || undefined;

    if (!nama || nama.length < 2) {
      await safeUnlinkUpload(uploadedPath);
      res.status(400).json({ error: 'Nama lengkap wajib diisi (minimal 2 karakter).' });
      return;
    }

    if (!isValidNim(nim)) {
      await safeUnlinkUpload(uploadedPath);
      res.status(400).json({ error: 'NIM wajib diisi dengan angka yang valid (6–15 digit).' });
      return;
    }

    if (!Number.isInteger(nominal) || nominal <= 0 || nominal > 50_000_000) {
      await safeUnlinkUpload(uploadedPath);
      res.status(400).json({ error: 'Nominal pembayaran tidak valid.' });
      return;
    }

    if (!req.file) {
      res.status(400).json({ error: 'Bukti pembayaran wajib diunggah (JPG/PNG/WEBP).' });
      return;
    }

    const validMagic = await verifyUploadedMagicBytes(req.file.path, req.file.mimetype);
    if (!validMagic) {
      await safeUnlinkUpload(uploadedPath);
      res.status(400).json({ error: 'File gambar bukti tidak valid atau rusak (magic-bytes ditolak).' });
      return;
    }

    const buktiUrl = uploadedPath!;
    const payment = await updateDb((db) => {
      const targetUser = db.users.find((u) => u.email.toLowerCase() === user.email.toLowerCase());
      if (targetUser && !targetUser.nim) {
        targetUser.nim = nim;
        targetUser.updatedAt = new Date().toISOString();
      }

      const record = {
        id: `pay_${crypto.randomUUID().slice(0, 12)}`,
        nama,
        nim,
        nominal: Math.round(nominal),
        kelipatan,
        keterangan: keterangan || `Kas Letting TI '26 (${kelipatan} Bulan)`,
        buktiUrl,
        status: 'pending' as const,
        userEmail: user.email,
        sessionId,
        createdAt: new Date().toISOString(),
      };
      db.payments.push(record);
      return record;
    });

    // Fire-and-forget Google Sheets sync if configured
    void (async () => {
      const buktiBase64 = await fileToBase64DataUrl(payment.buktiUrl);
      await syncToGoogleSheets('submit_payment', {
        payment,
        buktiBase64,
        buktiFilename: req.file?.filename,
      });
    })();

    res.status(201).json({
      payment: {
        id: payment.id,
        nama: payment.nama,
        nim: payment.nim,
        nominal: payment.nominal,
        kelipatan: payment.kelipatan,
        keterangan: payment.keterangan,
        status: payment.status,
        userEmail: payment.userEmail,
        createdAt: payment.createdAt,
      },
    });
  } catch (err) {
    await safeUnlinkUpload(uploadedPath);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Gagal menyimpan pembayaran.',
    });
  }
});

// ==================== BACKGROUND ANALYTICS ====================

app.post('/api/analytics/track', async (req, res) => {
  try {
    const sessionId = sanitizeText(req.body.sessionId, 80);
    const action = sanitizeText(req.body.action, 50);
    const label = sanitizeText(req.body.label, 180);
    const page = sanitizeText(req.body.page || '/', 120);
    const deviceType = req.body.deviceType === 'Mobile' ? 'Mobile' : 'Desktop';
    const browser = sanitizeText(req.body.browser || 'Browser', 60);
    const nama = req.body.nama ? sanitizeText(req.body.nama, 100) : undefined;
    const nim = req.body.nim ? sanitizeText(req.body.nim, 20) : undefined;

    if (!sessionId || !action || !label) {
      res.status(400).json({ error: 'Payload analitik tidak lengkap.' });
      return;
    }

    const event: AnalyticsEvent = {
      id: `evt_${crypto.randomUUID().slice(0, 12)}`,
      sessionId,
      action,
      label,
      page,
      deviceType,
      browser,
      nama,
      nim,
      timestamp: new Date().toISOString(),
    };

    await updateDb((db) => {
      db.analytics.push(event);
      if (db.analytics.length > 5000) {
        db.analytics = db.analytics.slice(-5000);
      }
    });

    res.status(201).json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Gagal mencatat aktivitas.' });
  }
});

// ==================== ADMIN AUTH & DASHBOARD ====================

app.post('/api/admin/login', (req, res) => {
  const ip = getClientIp(req);
  const rl = rateLimiter.check(`admin_login:${ip}`, 10, 5 * 60_000);
  if (!rl.allowed) {
    res.status(429).json({
      error: `Terlalu banyak percobaan login bendahara. Coba lagi dalam ${rl.retryAfterSec} detik.`,
    });
    return;
  }

  if (!ADMIN_PASSWORD) {
    res.status(500).json({ error: 'Konfigurasi password bendahara pada server belum diatur.' });
    return;
  }

  const password = String(req.body?.password ?? '');
  if (!password || !verifyAdminPassword(password)) {
    res.status(401).json({ error: 'Password bendahara salah. Coba cek kembali.' });
    return;
  }

  const { token, expiresAt } = createSignedToken('admin', 'bendahara');
  res.json({ token, expiresAt });
});

app.get('/api/admin/verify', requireAdmin, (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/admin/dashboard', requireAdmin, async (_req, res) => {
  const db = await readDb();
  const baseSummary = computeSummary(db);

  const now = new Date();
  const todayKey = formatLocalDateKey(now);

  const todayVisitors = new Set<string>();
  const allVisitors = new Set<string>();
  let totalActivitiesToday = 0;

  for (const evt of db.analytics) {
    allVisitors.add(evt.sessionId);
    const evtDateKey = formatLocalDateKey(new Date(evt.timestamp));
    if (evtDateKey === todayKey) {
      todayVisitors.add(evt.sessionId);
      totalActivitiesToday += 1;
    }
  }

  const trafficHourly: Array<{ time: string; kunjungan: number; interaksi: number }> = [];
  const hourBuckets = new Map<string, { time: string; kunjungan: number; interaksi: number }>();

  for (let i = 11; i >= 0; i--) {
    const d = new Date(now);
    d.setMinutes(0, 0, 0);
    d.setHours(d.getHours() - i);
    const key = `${formatLocalDateKey(d)}-${String(d.getHours()).padStart(2, '0')}`;
    const label = `${String(d.getHours()).padStart(2, '0')}:00`;
    const item = { time: label, kunjungan: 0, interaksi: 0 };
    hourBuckets.set(key, item);
    trafficHourly.push(item);
  }

  for (const evt of db.analytics) {
    const d = new Date(evt.timestamp);
    const key = `${formatLocalDateKey(d)}-${String(d.getHours()).padStart(2, '0')}`;
    const bucket = hourBuckets.get(key);
    if (bucket) {
      if (evt.action === 'page_view') {
        bucket.kunjungan += 1;
      } else {
        bucket.interaksi += 1;
      }
    }
  }

  const cashFlowDaily: Array<{ date: string; label: string; masuk: number; keluar: number }> = [];
  const dayBuckets = new Map<
    string,
    { date: string; label: string; masuk: number; keluar: number }
  >();

  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    const key = formatLocalDateKey(d);
    const item = {
      date: key,
      label: formatShortIndoDate(d),
      masuk: 0,
      keluar: 0,
    };
    dayBuckets.set(key, item);
    cashFlowDaily.push(item);
  }

  for (const p of db.payments) {
    if (p.status !== 'verified') continue;
    const key = formatLocalDateKey(new Date(p.verifiedAt || p.createdAt));
    const bucket = dayBuckets.get(key);
    if (bucket) {
      bucket.masuk += p.nominal;
    }
  }

  for (const e of db.expenses) {
    const key = e.tanggal.slice(0, 10);
    const bucket = dayBuckets.get(key);
    if (bucket) {
      bucket.keluar += e.nominal;
    }
  }

  const paymentStatus = [
    { name: 'Terverifikasi', value: baseSummary.verifiedCount, color: '#10B981' },
    { name: 'Menunggu Dicek', value: baseSummary.pendingCount, color: '#F59E0B' },
    { name: 'Dibatalkan', value: baseSummary.cancelledCount, color: '#EF4444' },
    { name: 'Ditolak', value: baseSummary.rejectedCount, color: '#64748B' },
  ];

  const priorityOrder: Record<PaymentStatus, number> = {
    pending: 0,
    verified: 1,
    cancelled: 2,
    rejected: 3,
  };

  const payments = [...db.payments].sort((a, b) => {
    const diff = priorityOrder[a.status] - priorityOrder[b.status];
    if (diff !== 0) return diff;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  const expenses = [...db.expenses].sort(
    (a, b) =>
      new Date(b.tanggal).getTime() - new Date(a.tanggal).getTime() ||
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  const userPriority: Record<AccountStatus, number> = {
    pending: 0,
    verified: 1,
    rejected: 2,
  };
  const users = [...db.users].sort((a, b) => {
    const diff = userPriority[a.accountStatus] - userPriority[b.accountStatus];
    if (diff !== 0) return diff;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  const sessionPayments: Record<
    string,
    Array<{ id: string; nama: string; nim: string; nominal: number; status: PaymentStatus; createdAt: string }>
  > = {};

  for (const p of db.payments) {
    if (!p.sessionId) continue;
    if (!sessionPayments[p.sessionId]) {
      sessionPayments[p.sessionId] = [];
    }
    sessionPayments[p.sessionId].push({
      id: p.id,
      nama: p.nama,
      nim: p.nim,
      nominal: p.nominal,
      status: p.status,
      createdAt: p.createdAt,
    });
  }

  const analytics = [...db.analytics]
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, 200);

  // Learning statistics summary
  const categoryCounts: Record<LearningCategory, number> = {
    coding: 0,
    cyber: 0,
    ai: 0,
    network: 0,
    tfjs: 0,
  };
  let accSum = 0;
  for (const lp of db.learningProgress) {
    if (lp.category in categoryCounts) {
      categoryCounts[lp.category] += 1;
    }
    accSum += lp.accuracy;
  }
  const totalXpDistributed = db.users.reduce((sum, u) => sum + (u.xp || 0), 0);

  const learningStats = {
    totalLearners: db.users.filter((u) => u.gamesPlayed > 0).length,
    totalGamesPlayed: db.learningProgress.length,
    averageAccuracy:
      db.learningProgress.length > 0 ? Math.round(accSum / db.learningProgress.length) : 0,
    totalXpDistributed,
    byCategory: [
      { category: 'Codingan', count: categoryCounts.coding },
      { category: 'Cybersec', count: categoryCounts.cyber },
      { category: 'AI Dasar', count: categoryCounts.ai },
      { category: 'Jaringan', count: categoryCounts.network },
      { category: 'TF.js AI', count: categoryCounts.tfjs },
    ],
    topLearners: [...db.users]
      .filter((u) => u.xp > 0)
      .sort((a, b) => b.xp - a.xp)
      .slice(0, 5)
      .map((u) => ({
        email: u.email,
        googleName: u.googleName,
        nim: u.nim,
        xp: u.xp,
        gamesPlayed: u.gamesPlayed,
      })),
  };

  const pendingUsersCount = db.users.filter((u) => u.accountStatus === 'pending').length;
  const verifiedUsersCount = db.users.filter((u) => u.accountStatus === 'verified').length;

  res.json({
    serverTime: now.toISOString(),
    settings: db.settings,
    sheetsSync: getSheetsSyncStatus(),
    summary: {
      ...baseSummary,
      uniqueVisitorsToday: todayVisitors.size,
      totalActivitiesToday,
      totalVisitorsAllTime: allVisitors.size,
      pendingUsersCount,
      verifiedUsersCount,
      totalUsersCount: db.users.length,
    },
    users,
    payments,
    expenses,
    analytics,
    learningStats,
    sessionPayments,
    charts: {
      trafficHourly,
      cashFlowDaily,
      paymentStatus,
    },
  });
});

// Admin: Verify / Reject / Revoke Student Google Account
app.patch('/api/admin/users/:email/status', requireAdmin, async (req, res) => {
  const email = decodeURIComponent(req.params.email).trim().toLowerCase();
  const status = req.body?.status as AccountStatus;

  if (!['pending', 'verified', 'rejected'].includes(status)) {
    res.status(400).json({ error: 'Status akun mahasiswa tidak valid.' });
    return;
  }

  const updated = await updateDb((db) => {
    const target = db.users.find((u) => u.email.toLowerCase() === email);
    if (!target) return null;
    target.accountStatus = status;
    target.updatedAt = new Date().toISOString();
    return target;
  });

  if (!updated) {
    res.status(404).json({ error: 'Akun mahasiswa tidak ditemukan.' });
    return;
  }

  void syncToGoogleSheets('update_user_status', {
    email: updated.email,
    accountStatus: updated.accountStatus,
    updatedAt: updated.updatedAt || '',
  });

  res.json({ user: updated });
});

// Admin: Update Payment Status (Approve / Cancel Approval / Reject)
app.patch('/api/admin/payments/:id/status', requireAdmin, async (req, res) => {
  const { id } = req.params;
  const status = req.body?.status as PaymentStatus;
  if (!['pending', 'verified', 'cancelled', 'rejected'].includes(status)) {
    res.status(400).json({ error: 'Status pembayaran tidak valid.' });
    return;
  }

  const updated = await updateDb((db) => {
    const target = db.payments.find((p) => p.id === id);
    if (!target) return null;
    target.status = status;
    if (status === 'verified') {
      target.verifiedAt = new Date().toISOString();
      delete target.cancelledAt;
    } else if (status === 'cancelled') {
      delete target.verifiedAt;
      target.cancelledAt = new Date().toISOString();
    } else {
      delete target.verifiedAt;
      delete target.cancelledAt;
    }
    return target;
  });

  if (!updated) {
    res.status(404).json({ error: 'Data pembayaran tidak ditemukan.' });
    return;
  }

  void syncToGoogleSheets('update_payment_status', {
    id: updated.id,
    status: updated.status,
    verifiedAt: updated.verifiedAt || '',
    cancelledAt: updated.cancelledAt || '',
  });

  res.json({ payment: updated });
});

// Admin: Delete Payment Permanently
app.delete('/api/admin/payments/:id', requireAdmin, async (req, res) => {
  const { id } = req.params;
  const deleted = await updateDb((db) => {
    const idx = db.payments.findIndex((p) => p.id === id);
    if (idx === -1) return null;
    const [removed] = db.payments.splice(idx, 1);
    return removed;
  });

  if (!deleted) {
    res.status(404).json({ error: 'Data pembayaran tidak ditemukan.' });
    return;
  }

  await safeUnlinkUpload(deleted.buktiUrl);
  void syncToGoogleSheets('delete_payment', { id: deleted.id });
  res.json({ ok: true });
});

// Admin: Create Expense
app.post('/api/admin/expenses', requireAdmin, uploadNota.single('nota'), async (req, res) => {
  const uploadedPath = req.file ? `/uploads/nota/${req.file.filename}` : undefined;
  try {
    const keperluan = sanitizeText(req.body.keperluan, 180);
    const nominal = Number(req.body.nominal);
    const tanggal = sanitizeText(req.body.tanggal, 20) || formatLocalDateKey(new Date());

    if (!keperluan || keperluan.length < 2) {
      await safeUnlinkUpload(uploadedPath);
      res.status(400).json({ error: 'Keperluan pengeluaran wajib diisi.' });
      return;
    }

    if (!Number.isInteger(nominal) || nominal <= 0 || nominal > 100_000_000) {
      await safeUnlinkUpload(uploadedPath);
      res.status(400).json({ error: 'Nominal pengeluaran harus berupa angka bulat lebih dari 0.' });
      return;
    }

    if (req.file) {
      const validMagic = await verifyUploadedMagicBytes(req.file.path, req.file.mimetype);
      if (!validMagic) {
        await safeUnlinkUpload(uploadedPath);
        res.status(400).json({ error: 'Foto nota tidak valid (magic-bytes ditolak).' });
        return;
      }
    }

    const expense = await updateDb((db) => {
      const record = {
        id: `exp_${crypto.randomUUID().slice(0, 12)}`,
        keperluan,
        nominal: Math.round(nominal),
        tanggal,
        notaUrl: uploadedPath,
        createdAt: new Date().toISOString(),
      };
      db.expenses.push(record);
      return record;
    });

    void (async () => {
      const notaBase64 = await fileToBase64DataUrl(expense.notaUrl);
      await syncToGoogleSheets('create_expense', {
        expense,
        notaBase64,
        notaFilename: req.file?.filename,
      });
    })();

    res.status(201).json({ expense });
  } catch (err) {
    await safeUnlinkUpload(uploadedPath);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Gagal menyimpan pengeluaran.',
    });
  }
});

// Admin: Delete Expense
app.delete('/api/admin/expenses/:id', requireAdmin, async (req, res) => {
  const { id } = req.params;
  const deleted = await updateDb((db) => {
    const idx = db.expenses.findIndex((e) => e.id === id);
    if (idx === -1) return null;
    const [removed] = db.expenses.splice(idx, 1);
    return removed;
  });

  if (!deleted) {
    res.status(404).json({ error: 'Data pengeluaran tidak ditemukan.' });
    return;
  }

  await safeUnlinkUpload(deleted.notaUrl);
  void syncToGoogleSheets('delete_expense', { id: deleted.id });
  res.json({ ok: true });
});

// Admin: Update Quick Settings (tarifDasar)
app.patch('/api/admin/settings', requireAdmin, async (req, res) => {
  const tarifDasar = Number(req.body?.tarifDasar);
  if (!Number.isInteger(tarifDasar) || tarifDasar < 1000 || tarifDasar > 10_000_000) {
    res.status(400).json({ error: 'Tarif kas harus bilangan bulat minimal Rp 1.000.' });
    return;
  }

  const settings = await updateDb((db) => {
    db.settings.tarifDasar = Math.round(tarifDasar);
    return db.settings;
  });

  void syncToGoogleSheets('update_settings', { settings });
  res.json({ settings });
});

// Admin: Manual Full Sync to Google Sheets
app.post('/api/admin/sync-sheets', requireAdmin, async (_req, res) => {
  const status = getSheetsSyncStatus();
  if (!status.configured) {
    res.status(400).json({
      error: 'Sinkronisasi Google Sheets belum dikonfigurasi pada server.',
    });
    return;
  }

  const db = await readDb();
  const result = await syncToGoogleSheets('full_sync', {
    settings: db.settings,
    users: db.users,
    payments: db.payments,
    expenses: db.expenses,
    learningProgress: db.learningProgress,
  });

  if (!result.ok) {
    res.status(502).json({
      error: result.error || 'Gagal melakukan sinkronisasi ke Google Sheets.',
      sheetsSync: getSheetsSyncStatus(),
    });
    return;
  }

  res.json({ ok: true, sheetsSync: getSheetsSyncStatus() });
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      res.status(400).json({ error: 'Ukuran gambar maksimal 5MB.' });
      return;
    }
    res.status(400).json({ error: `Gagal upload gambar: ${err.message}` });
    return;
  }
  if (err instanceof Error) {
    res.status(400).json({ error: err.message });
    return;
  }
  res.status(500).json({ error: 'Terjadi kesalahan pada server lokal.' });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[Kas TI '26 Backend] Berjalan di http://127.0.0.1:${PORT} (0.0.0.0:${PORT})`);
});
