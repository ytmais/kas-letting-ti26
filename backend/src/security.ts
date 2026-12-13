import crypto from 'node:crypto';

/**
 * Hapus tag HTML/script dan karakter berbahaya (< > " ' &) untuk mencegah XSS.
 */
export function sanitizeText(value: unknown, maxLength = 200): string {
  const raw = String(value ?? '');
  return raw
    .replace(/<[^>]*>/g, '')
    .replace(/[<>"'&`]/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

/**
 * Cegah CSV / Google Sheets Formula Injection dengan menambahkan petik tunggal
 * di depan nilai yang diawali =, +, -, @, tab, atau newline.
 */
export function sanitizeSheetCell(value: unknown): string {
  const str = sanitizeText(value, 500);
  if (!str) return '';
  if (/^[=+\-@\t\r\n]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

/**
 * Validasi NIM mahasiswa (6-15 digit angka).
 */
export function isValidNim(nim: string): boolean {
  return /^\d{6,15}$/.test(nim.trim());
}

/**
 * Sensor nama mahasiswa di sisi server agar identitas terlindungi sebelum verifikasi akun.
 */
export function maskName(fullName: string): string {
  const cleaned = fullName.trim();
  if (!cleaned) return '';

  return cleaned
    .split(/\s+/)
    .map((word) => {
      const len = word.length;
      if (len <= 1) return word;
      if (len <= 3) return `${word[0]}${'*'.repeat(len - 1)}`;
      return `${word.slice(0, 2)}${'*'.repeat(len - 3)}${word.slice(-1)}`;
    })
    .join(' ');
}

/**
 * Sensor NIM mahasiswa di sisi server (4 digit awal + bintang + 1 digit akhir).
 */
export function maskNim(nim: string): string {
  const cleaned = nim.trim();
  if (!cleaned || cleaned === '-') return cleaned;

  const len = cleaned.length;
  if (len > 5) {
    return `${cleaned.slice(0, 4)}${'*'.repeat(len - 5)}${cleaned.slice(-1)}`;
  }
  if (len > 2) {
    return `${cleaned[0]}${'*'.repeat(len - 2)}${cleaned.slice(-1)}`;
  }
  return cleaned;
}

/**
 * Perbandingan string constant-time menggunakan digest SHA-256.
 */
export function constantTimeEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

/**
 * Validasi magic-bytes header file gambar (JPEG, PNG, WEBP) agar file palsu ditolak.
 */
export function validateImageMagicBytes(buffer: Buffer, claimedMime: string): boolean {
  if (!buffer || buffer.length < 12) return false;

  if (claimedMime === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }

  if (claimedMime === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }

  if (claimedMime === 'image/webp') {
    const riff = buffer.subarray(0, 4).toString('ascii');
    const webp = buffer.subarray(8, 12).toString('ascii');
    return riff === 'RIFF' && webp === 'WEBP';
  }

  return false;
}

interface BucketEntry {
  timestamps: number[];
}

/**
 * Sliding-window in-memory rate limiter untuk proteksi spam & DDoS ringan.
 */
export class InMemoryRateLimiter {
  private readonly buckets = new Map<string, BucketEntry>();

  check(key: string, maxRequests: number, windowMs: number): { allowed: boolean; retryAfterSec: number } {
    const now = Date.now();
    const cutoff = now - windowMs;
    const entry = this.buckets.get(key) ?? { timestamps: [] };
    const active = entry.timestamps.filter((ts) => ts > cutoff);

    if (active.length >= maxRequests) {
      const oldest = active[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      this.buckets.set(key, { timestamps: active });
      return { allowed: false, retryAfterSec };
    }

    active.push(now);
    this.buckets.set(key, { timestamps: active });

    // Opportunistic cleanup when map grows
    if (this.buckets.size > 1500) {
      for (const [k, v] of this.buckets.entries()) {
        if (v.timestamps.every((ts) => ts <= cutoff)) {
          this.buckets.delete(k);
        }
      }
    }

    return { allowed: true, retryAfterSec: 0 };
  }
}
