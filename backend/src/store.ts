import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DatabaseSchema } from './types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKEND_ROOT = path.resolve(__dirname, '..');

export const DATA_DIR = path.join(BACKEND_ROOT, 'data');
export const DB_PATH = path.join(DATA_DIR, 'db.json');
export const UPLOADS_DIR = path.join(BACKEND_ROOT, 'uploads');
export const BUKTI_DIR = path.join(UPLOADS_DIR, 'bukti');
export const NOTA_DIR = path.join(UPLOADS_DIR, 'nota');

const DEFAULT_DB: DatabaseSchema = {
  settings: {
    tarifDasar: 10000,
    namaAngkatan: 'Teknologi Informasi 2026 — UIN Ar-Raniry Banda Aceh',
  },
  users: [],
  payments: [],
  expenses: [],
  learningProgress: [],
  analytics: [],
};

let writeQueue: Promise<void> = Promise.resolve();

function normalizeDb(raw: Partial<DatabaseSchema> | null | undefined): DatabaseSchema {
  return {
    settings: {
      tarifDasar:
        typeof raw?.settings?.tarifDasar === 'number' && raw.settings.tarifDasar > 0
          ? raw.settings.tarifDasar
          : DEFAULT_DB.settings.tarifDasar,
      namaAngkatan:
        typeof raw?.settings?.namaAngkatan === 'string' && raw.settings.namaAngkatan.trim()
          ? raw.settings.namaAngkatan
          : DEFAULT_DB.settings.namaAngkatan,
    },
    users: Array.isArray(raw?.users) ? raw.users : [],
    payments: Array.isArray(raw?.payments) ? raw.payments : [],
    expenses: Array.isArray(raw?.expenses) ? raw.expenses : [],
    learningProgress: Array.isArray(raw?.learningProgress) ? raw.learningProgress : [],
    analytics: Array.isArray(raw?.analytics) ? raw.analytics : [],
  };
}

async function atomicWrite(data: DatabaseSchema): Promise<void> {
  const tmpPath = `${DB_PATH}.${process.pid}.${Date.now()}.tmp`;
  const payload = JSON.stringify(data, null, 2);
  await fs.writeFile(tmpPath, payload, 'utf8');
  await fs.rename(tmpPath, DB_PATH);
}

export async function ensureStorageInitialized(): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.mkdir(BUKTI_DIR, { recursive: true });
  await fs.mkdir(NOTA_DIR, { recursive: true });

  try {
    await fs.access(DB_PATH);
  } catch {
    await atomicWrite(DEFAULT_DB);
  }
}

export async function readDb(): Promise<DatabaseSchema> {
  await writeQueue;
  await ensureStorageInitialized();
  try {
    const raw = await fs.readFile(DB_PATH, 'utf8');
    return normalizeDb(JSON.parse(raw) as Partial<DatabaseSchema>);
  } catch {
    return normalizeDb(DEFAULT_DB);
  }
}

export function updateDb<T>(mutator: (db: DatabaseSchema) => T | Promise<T>): Promise<T> {
  const next = writeQueue.then(async () => {
    await ensureStorageInitialized();
    let current: DatabaseSchema;
    try {
      const raw = await fs.readFile(DB_PATH, 'utf8');
      current = normalizeDb(JSON.parse(raw) as Partial<DatabaseSchema>);
    } catch {
      current = normalizeDb(DEFAULT_DB);
    }

    const result = await mutator(current);
    await atomicWrite(current);
    return result;
  });

  writeQueue = next.then(
    () => undefined,
    () => undefined
  );

  return next;
}

export function computeSummary(db: DatabaseSchema) {
  let totalPemasukanVerified = 0;
  let pendingCount = 0;
  let verifiedCount = 0;
  let cancelledCount = 0;
  let rejectedCount = 0;

  for (const p of db.payments) {
    if (p.status === 'verified') {
      totalPemasukanVerified += p.nominal;
      verifiedCount += 1;
    } else if (p.status === 'pending') {
      pendingCount += 1;
    } else if (p.status === 'cancelled') {
      cancelledCount += 1;
    } else if (p.status === 'rejected') {
      rejectedCount += 1;
    }
  }

  let totalPengeluaran = 0;
  for (const e of db.expenses) {
    totalPengeluaran += e.nominal;
  }

  return {
    tarifDasar: db.settings.tarifDasar,
    totalPemasukanVerified,
    totalPengeluaran,
    sisaSaldo: totalPemasukanVerified - totalPengeluaran,
    pendingCount,
    verifiedCount,
    cancelledCount,
    rejectedCount,
  };
}
