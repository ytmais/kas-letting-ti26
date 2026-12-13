import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { UPLOADS_DIR } from './store.js';

export type SheetsSyncAction =
  | 'submit_payment'
  | 'update_payment_status'
  | 'delete_payment'
  | 'create_expense'
  | 'delete_expense'
  | 'update_settings'
  | 'upsert_user'
  | 'update_user_status'
  | 'save_learning_progress'
  | 'full_sync';

export interface SheetsSyncStatus {
  configured: boolean;
  lastSyncedAt: string | null;
  lastError: string | null;
}

let lastSyncedAt: string | null = null;
let lastError: string | null = null;

function getWebhookUrl(): string {
  return (process.env.GOOGLE_SHEETS_WEBHOOK_URL || '').trim();
}

function getWebhookSecret(): string {
  return (process.env.SHEETS_WEBHOOK_SECRET || process.env.ADMIN_PASSWORD || '').trim();
}

export function getSheetsSyncStatus(): SheetsSyncStatus {
  return {
    configured: Boolean(getWebhookUrl()),
    lastSyncedAt,
    lastError,
  };
}

export async function fileToBase64DataUrl(publicUrl: string | undefined): Promise<string | undefined> {
  if (!publicUrl || !publicUrl.startsWith('/uploads/')) return undefined;
  const rel = publicUrl.slice('/uploads/'.length);
  const resolved = path.resolve(UPLOADS_DIR, rel);
  if (!resolved.startsWith(path.resolve(UPLOADS_DIR) + path.sep)) return undefined;

  try {
    const buffer = await fs.readFile(resolved);
    const ext = path.extname(resolved).toLowerCase();
    const mime =
      ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    return `data:${mime};base64,${buffer.toString('base64')}`;
  } catch {
    return undefined;
  }
}

export async function syncToGoogleSheets(
  action: SheetsSyncAction,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
  const url = getWebhookUrl();
  if (!url) {
    return { ok: true, skipped: true };
  }

  const secret = getWebhookSecret();
  const webhookTs = String(Date.now());
  const webhookSig = secret
    ? crypto.createHmac('sha256', secret).update(`${action}.${webhookTs}`).digest('hex')
    : '';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action,
        source: 'backend-express',
        webhookTs,
        webhookSig,
        ...payload,
      }),
      signal: controller.signal,
    });

    const text = await res.text();
    let parsed: { ok?: boolean; error?: string } | null = null;
    try {
      parsed = JSON.parse(text) as { ok?: boolean; error?: string };
    } catch {
      parsed = null;
    }

    if (!res.ok || (parsed && parsed.ok === false)) {
      const msg = parsed?.error || `HTTP ${res.status}`;
      lastError = msg;
      return { ok: false, error: msg };
    }

    lastSyncedAt = new Date().toISOString();
    lastError = null;
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal sinkron ke Google Sheets';
    lastError = msg;
    return { ok: false, error: msg };
  } finally {
    clearTimeout(timer);
  }
}
