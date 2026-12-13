import { dataSourceConfig } from '../config/kasConfig';
import type {
  AccountStatus,
  AdminDashboardData,
  ExpenseItem,
  KasSettings,
  KasSummary,
  LearningCategory,
  LearningProgressRecord,
  LearningStatsSummary,
  PaymentStatus,
  PublicPayment,
  UserProfile,
} from '../types/kas';
import type { CompressedImageResult } from '../utils/compressImage';

const API_TIMEOUT_MS = 8000;

export class ApiUnauthorizedError extends Error {
  constructor(message = 'Sesi tidak valid atau telah berakhir.') {
    super(message);
    this.name = 'ApiUnauthorizedError';
  }
}

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = API_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(input, {
      ...init,
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Koneksi ke server melebihi batas waktu.');
    }
    throw err;
  } finally {
    globalThis.clearTimeout(timeoutId);
  }
}

function backendPath(path: string): string {
  return dataSourceConfig.backendUrl ? `${dataSourceConfig.backendUrl}${path}` : path;
}

export function resolveMediaUrl(url: string | undefined): string {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) {
    return url;
  }
  if (dataSourceConfig.backendUrl && url.startsWith('/')) {
    return `${dataSourceConfig.backendUrl}${url}`;
  }
  return url;
}

async function postToSheets<T>(payload: Record<string, unknown>): Promise<T> {
  const url = dataSourceConfig.googleSheetsUrl;
  if (!url) {
    throw new Error('Layanan data cloud sedang tidak tersedia.');
  }
  const res = await fetchWithTimeout(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as T & { ok?: boolean; error?: string };
  if (!res.ok || data.ok === false) {
    const errLower = (data.error || '').toLowerCase();
    if (errLower.includes('token') || errLower.includes('sesi')) {
      throw new ApiUnauthorizedError(data.error);
    }
    throw new Error(data.error || 'Gagal berkomunikasi dengan Google Sheets.');
  }
  return data;
}

async function getFromSheets<T>(params: Record<string, string>): Promise<T> {
  const base = dataSourceConfig.googleSheetsUrl;
  if (!base) {
    throw new Error('Layanan data cloud sedang tidak tersedia.');
  }
  const qs = new URLSearchParams(params).toString();
  const sep = base.includes('?') ? '&' : '?';
  const res = await fetchWithTimeout(`${base}${sep}${qs}`);
  const data = (await res.json()) as T & { ok?: boolean; error?: string };
  if (!res.ok || data.ok === false) {
    const errLower = (data.error || '').toLowerCase();
    if (errLower.includes('sesi') || errLower.includes('token')) {
      throw new ApiUnauthorizedError(data.error);
    }
    throw new Error(data.error || 'Gagal mengambil data dari Google Sheets.');
  }
  return data;
}

// ==================== GOOGLE AUTH & PROFILE ====================

export async function loginWithGoogleToken(
  credential: string,
  nim?: string
): Promise<{ userToken: string; expiresAt: number; user: UserProfile }> {
  if (dataSourceConfig.mode === 'sheets') {
    return postToSheets({ action: 'google_login', credential, nim });
  }
  const res = await fetchWithTimeout(backendPath('/api/auth/google'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ credential, nim }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Gagal login dengan Google.');
  }
  return data;
}

export async function loginStudentQuick(input: {
  email: string;
  nama: string;
  nim: string;
}): Promise<{ userToken: string; expiresAt: number; user: UserProfile }> {
  if (dataSourceConfig.mode === 'sheets') {
    return postToSheets({
      action: 'student_login',
      email: input.email,
      nama: input.nama,
      nim: input.nim,
    });
  }
  const res = await fetchWithTimeout(backendPath('/api/auth/student'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Gagal masuk ke akun mahasiswa.');
  }
  return data;
}

export async function fetchCurrentUser(userToken: string): Promise<{
  user: UserProfile;
  badges: string[];
  recentProgress: LearningProgressRecord[];
}> {
  if (dataSourceConfig.mode === 'sheets') {
    return getFromSheets({ action: 'auth_me', userToken });
  }
  const res = await fetchWithTimeout(backendPath('/api/auth/me'), {
    headers: { Authorization: `Bearer ${userToken}` },
  });
  if (res.status === 401) throw new ApiUnauthorizedError('Sesi Google telah berakhir.');
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || 'Gagal memuat profil akun.');
  return data;
}

export async function updateProfileNim(
  userToken: string,
  nim: string
): Promise<{ user: UserProfile }> {
  if (dataSourceConfig.mode === 'sheets') {
    return postToSheets({ action: 'update_user_profile', userToken, nim });
  }
  const res = await fetchWithTimeout(backendPath('/api/auth/profile'), {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${userToken}`,
    },
    body: JSON.stringify({ nim }),
  });
  if (res.status === 401) throw new ApiUnauthorizedError();
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || 'Gagal memperbarui NIM.');
  return data;
}

// ==================== LEARNING PROGRESS ====================

export async function fetchLearningProgress(userToken: string): Promise<{
  user: UserProfile;
  stats: LearningStatsSummary;
  records: LearningProgressRecord[];
}> {
  if (dataSourceConfig.mode === 'sheets') {
    return getFromSheets({ action: 'learning_progress', userToken });
  }
  const res = await fetchWithTimeout(backendPath('/api/learning/progress'), {
    headers: { Authorization: `Bearer ${userToken}` },
  });
  if (res.status === 401) throw new ApiUnauthorizedError();
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || 'Gagal memuat track record belajar.');
  return data;
}

export async function saveLearningProgress(
  userToken: string,
  payload: {
    category: LearningCategory;
    score: number;
    accuracy: number;
    streak: number;
    badges?: string[];
    tfTrainedSamples?: number;
    tfFinalAccuracy?: number;
  }
): Promise<{ ok: boolean; xpEarned: number; user: UserProfile; allBadges: string[] }> {
  if (dataSourceConfig.mode === 'sheets') {
    return postToSheets({
      action: 'save_learning_progress',
      userToken,
      record: payload,
    });
  }
  const res = await fetchWithTimeout(backendPath('/api/learning/progress'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${userToken}`,
    },
    body: JSON.stringify(payload),
  });
  if (res.status === 401) throw new ApiUnauthorizedError();
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || 'Gagal menyimpan progress belajar.');
  return data;
}

// ==================== PUBLIC SUMMARY & LEDGER ====================

export async function fetchPublicSummary(): Promise<{
  summary: KasSummary;
  settings: KasSettings;
}> {
  if (dataSourceConfig.mode === 'sheets') {
    return getFromSheets({ action: 'summary' });
  }
  const res = await fetchWithTimeout(backendPath('/api/public/summary'));
  if (!res.ok) throw new Error('Gagal memuat ringkasan kas.');
  return res.json();
}

export async function fetchPublicLedger(userToken?: string | null): Promise<{
  canViewFullIdentity: boolean;
  viewerStatus: AccountStatus | 'guest';
  summary: KasSummary;
  settings: KasSettings;
  payments: PublicPayment[];
  expenses: ExpenseItem[];
}> {
  if (dataSourceConfig.mode === 'sheets') {
    const params: Record<string, string> = { action: 'ledger' };
    if (userToken) params.userToken = userToken;
    return getFromSheets(params);
  }
  const headers: HeadersInit = {};
  if (userToken) {
    headers.Authorization = `Bearer ${userToken}`;
  }
  const res = await fetchWithTimeout(backendPath('/api/public/ledger'), { headers });
  if (!res.ok) throw new Error('Gagal memuat catatan kas.');
  return res.json();
}

export async function submitPayment(
  userToken: string,
  input: {
    nama: string;
    nim: string;
    nominal: number;
    kelipatan: number;
    keterangan: string;
    sessionId: string;
    hpField?: string;
    compressed: CompressedImageResult;
  }
): Promise<{ payment: PublicPayment }> {
  if (dataSourceConfig.mode === 'sheets') {
    return postToSheets({
      action: 'submit_payment',
      userToken,
      hpField: input.hpField || '',
      payment: {
        nama: input.nama,
        nim: input.nim,
        nominal: input.nominal,
        kelipatan: input.kelipatan,
        keterangan: input.keterangan,
        sessionId: input.sessionId,
      },
      buktiBase64: input.compressed.dataUrl,
      buktiFilename: input.compressed.file.name,
    });
  }

  const formData = new FormData();
  formData.append('nama', input.nama);
  formData.append('nim', input.nim);
  formData.append('nominal', String(input.nominal));
  formData.append('kelipatan', String(input.kelipatan));
  formData.append('keterangan', input.keterangan);
  formData.append('sessionId', input.sessionId);
  formData.append('hpField', input.hpField || '');
  formData.append('bukti', input.compressed.file);

  const res = await fetchWithTimeout(backendPath('/api/payments'), {
    method: 'POST',
    headers: { Authorization: `Bearer ${userToken}` },
    body: formData,
  });
  if (res.status === 401) throw new ApiUnauthorizedError();
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Gagal mengirim bukti pembayaran.');
  }
  return data;
}

// ==================== ADMIN ENDPOINTS ====================

export async function adminLogin(password: string): Promise<{ token: string; expiresAt?: number }> {
  if (dataSourceConfig.mode === 'sheets') {
    return postToSheets({ action: 'admin_login', password });
  }
  const res = await fetchWithTimeout(backendPath('/api/admin/login'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Password salah.');
  }
  return data;
}

export async function adminVerify(token: string): Promise<boolean> {
  if (dataSourceConfig.mode === 'sheets') {
    try {
      const data = await postToSheets<{ ok: boolean }>({ action: 'admin_verify', token });
      return Boolean(data.ok);
    } catch {
      return false;
    }
  }
  const res = await fetchWithTimeout(backendPath('/api/admin/verify'), {
    headers: { Authorization: `Bearer ${token}` },
  });
  return res.ok;
}

export async function fetchAdminDashboard(token: string): Promise<AdminDashboardData> {
  if (dataSourceConfig.mode === 'sheets') {
    return getFromSheets({ action: 'admin_dashboard', token });
  }
  const res = await fetchWithTimeout(backendPath('/api/admin/dashboard'), {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) {
    throw new ApiUnauthorizedError();
  }
  if (!res.ok) {
    throw new Error('Gagal memuat dashboard admin.');
  }
  return res.json();
}

export async function adminUpdateUserStatus(
  token: string,
  email: string,
  status: AccountStatus
): Promise<void> {
  if (dataSourceConfig.mode === 'sheets') {
    await postToSheets({
      action: 'update_user_status',
      token,
      email,
      accountStatus: status,
    });
    return;
  }
  const res = await fetchWithTimeout(
    backendPath(`/api/admin/users/${encodeURIComponent(email)}/status`),
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status }),
    }
  );
  if (res.status === 401) throw new ApiUnauthorizedError();
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new Error(data?.error || 'Gagal memperbarui status akun mahasiswa.');
  }
}

export async function adminUpdatePaymentStatus(
  token: string,
  id: string,
  status: PaymentStatus
): Promise<void> {
  if (dataSourceConfig.mode === 'sheets') {
    await postToSheets({ action: 'update_payment_status', token, id, status });
    return;
  }
  const res = await fetchWithTimeout(backendPath(`/api/admin/payments/${id}/status`), {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ status }),
  });
  if (res.status === 401) throw new ApiUnauthorizedError();
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new Error(data?.error || 'Gagal memperbarui status pembayaran.');
  }
}

export async function adminDeletePayment(token: string, id: string): Promise<void> {
  if (dataSourceConfig.mode === 'sheets') {
    await postToSheets({ action: 'delete_payment', token, id });
    return;
  }
  const res = await fetchWithTimeout(backendPath(`/api/admin/payments/${id}`), {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) throw new ApiUnauthorizedError();
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new Error(data?.error || 'Gagal menghapus data pembayaran.');
  }
}

export async function adminCreateExpense(
  token: string,
  input: {
    keperluan: string;
    nominal: number;
    tanggal: string;
    compressedNota?: CompressedImageResult | null;
  }
): Promise<void> {
  if (dataSourceConfig.mode === 'sheets') {
    await postToSheets({
      action: 'create_expense',
      token,
      expense: {
        keperluan: input.keperluan,
        nominal: input.nominal,
        tanggal: input.tanggal,
      },
      notaBase64: input.compressedNota?.dataUrl,
      notaFilename: input.compressedNota?.file.name,
    });
    return;
  }

  const formData = new FormData();
  formData.append('keperluan', input.keperluan);
  formData.append('nominal', String(input.nominal));
  formData.append('tanggal', input.tanggal);
  if (input.compressedNota) {
    formData.append('nota', input.compressedNota.file);
  }

  const res = await fetchWithTimeout(backendPath('/api/admin/expenses'), {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  });
  if (res.status === 401) throw new ApiUnauthorizedError();
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new Error(data?.error || 'Gagal menyimpan pengeluaran.');
  }
}

export async function adminDeleteExpense(token: string, id: string): Promise<void> {
  if (dataSourceConfig.mode === 'sheets') {
    await postToSheets({ action: 'delete_expense', token, id });
    return;
  }
  const res = await fetchWithTimeout(backendPath(`/api/admin/expenses/${id}`), {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) throw new ApiUnauthorizedError();
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new Error(data?.error || 'Gagal menghapus data pengeluaran.');
  }
}

export async function adminUpdateTarif(token: string, tarifDasar: number): Promise<void> {
  if (dataSourceConfig.mode === 'sheets') {
    await postToSheets({ action: 'update_settings', token, settings: { tarifDasar } });
    return;
  }
  const res = await fetchWithTimeout(backendPath('/api/admin/settings'), {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ tarifDasar }),
  });
  if (res.status === 401) throw new ApiUnauthorizedError();
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new Error(data?.error || 'Gagal memperbarui tarif kas.');
  }
}

export async function adminTriggerSheetsSync(token: string): Promise<void> {
  if (dataSourceConfig.mode === 'sheets') return;
  const res = await fetchWithTimeout(backendPath('/api/admin/sync-sheets'), {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) throw new ApiUnauthorizedError();
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.error || 'Gagal melakukan sinkronisasi ke Google Sheets.');
  }
}
