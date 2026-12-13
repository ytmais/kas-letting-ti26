const rawSheetsUrl = (import.meta.env.VITE_GOOGLE_SHEETS_URL || '').trim();
const rawDataMode = (import.meta.env.VITE_DATA_MODE || '').trim().toLowerCase();
const rawBackendUrl = (import.meta.env.VITE_BACKEND_URL || '').trim().replace(/\/$/, '');
const rawGoogleClientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();

export const dataSourceConfig = {
  mode: (rawDataMode === 'sheets' && rawSheetsUrl ? 'sheets' : 'backend') as 'backend' | 'sheets',
  googleSheetsUrl: rawSheetsUrl,
  backendUrl: rawBackendUrl,
  googleClientId: rawGoogleClientId,
};

export const kasConfig = {
  namaAngkatan: 'Teknologi Informasi 2026',
  namaLengkap:
    'Kas Letting Mahasiswa Teknologi Informasi 2026 — Universitas Islam Negeri Ar-Raniry Banda Aceh',
  singkatanLogo: "TI '26",
  kampus: 'UIN Ar-Raniry Banda Aceh',
  tarifDasarDefault: 15000,
  qrisImagePath: '/qris26.png',
  adminRoute: '/ruang-bendahara-ti26',
  bendaharaNama: 'Muhammad Arifin Ilham Siregar',
} as const;
