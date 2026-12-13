/**
 * Sensor nama mahasiswa:
 * Menyisakan 2 huruf awal dan 1 huruf akhir per kata.
 * Jika panjang kata <= 3 huruf, sisakan 1 huruf awal saja.
 * Contoh: "MUHAMMAD ARIFIN ILHAM SIREGAR" -> "MU*****D AR***N IL**M SI****R"
 */
export function maskName(fullName: string): string {
  const cleaned = fullName.trim();
  if (!cleaned) return '';

  return cleaned
    .split(/\s+/)
    .map((word) => {
      const len = word.length;
      if (len <= 1) return word;
      if (len <= 3) {
        return `${word[0]}${'*'.repeat(len - 1)}`;
      }
      return `${word.slice(0, 2)}${'*'.repeat(len - 3)}${word.slice(-1)}`;
    })
    .join(' ');
}

/**
 * Sensor NIM mahasiswa:
 * Menyisakan 4 digit awal dan 1 digit akhir.
 * Contoh: "260705073" -> "2607****3"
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
