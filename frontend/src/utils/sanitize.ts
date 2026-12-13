/**
 * Hapus tag HTML/script dan karakter berbahaya (< > " ' &) untuk mencegah XSS.
 */
export function sanitizeInputText(value: string, maxLength = 200): string {
  return value
    .replace(/<[^>]*>/g, '')
    .replace(/[<>"'&`]/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, maxLength);
}

/**
 * Validasi NIM wajib angka 6-15 digit.
 */
export function isValidNim(nim: string): boolean {
  return /^\d{6,15}$/.test(nim.trim());
}
