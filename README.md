# Kas Letting TI '26 — UIN Ar-Raniry Banda Aceh

Portal kas kolektif angkatan **Teknologi Informasi 2026 — FST UIN Ar-Raniry Banda Aceh** dengan desain **Nordic Cobalt & Slate Tech Hub**, autentikasi **Google Identity Services**, kontrol akses bertingkat, integrasi **Google Sheets + Google Drive**, kompresi bukti bayar di browser (`<180KB`), serta **Zona Belajar & IT Arcade (Wordwall-style + TensorFlow.js)**.

Bendahara Angkatan: **Muhammad Arifin Ilham Siregar**

## Struktur Monorepo

```
project4/
├── frontend/                  # React + Vite + TypeScript + Tailwind + Recharts + @tensorflow/tfjs + @react-oauth/google
│   ├── public/qris26.png      # Gambar QRIS asli Kas TI '26
│   ├── vercel.json            # Security Headers (CSP, X-Frame-Options) + SPA rewrite rule
│   └── .env.example
├── backend/                   # Server Node.js + Express + Multer + Rate Limiter + Google Tokeninfo + Sheets Sync
│   ├── data/db.json           # Database JSON lokal (tidak di-commit)
│   ├── uploads/               # Folder penyimpanan foto bukti & nota lokal (tidak di-commit)
│   └── .env.example
├── google-apps-script/
│   └── Code.gs                # Script API serverless siap paste ke Google Sheets + Google Drive
└── package.json               # Helper script monorepo
```

## 1. Menjalankan Secara Lokal

1. Pastikan dependency sudah terpasang (`npm run install:all`).
2. Salin `backend/.env.example` menjadi `backend/.env` dan atur `ADMIN_PASSWORD`, `USER_SESSION_SECRET`, dan `GOOGLE_CLIENT_ID`.
3. Salin `frontend/.env.example` menjadi `frontend/.env` dan atur `VITE_GOOGLE_CLIENT_ID` (Web Client ID dari Google Cloud Console — **jangan pernah** menaruh password admin atau secret key di `frontend/.env`).
4. Jalankan backend & frontend sekaligus:
   ```bash
   npm run dev
   ```
   - Frontend: `http://localhost:5173`
   - Backend: `http://localhost:3001`
   - Ruang Bendahara (Rahasia): `http://localhost:5173/ruang-bendahara-ti26` atau klik **5x** pada logo `<TI/26>` di navbar.

## 2. Menghubungkan Google Sheets (`google-apps-script/Code.gs`)

1. Buat Google Sheets baru, lalu buka **Extensions -> Apps Script**.
2. Hapus isi default, copy-paste seluruh isi file `google-apps-script/Code.gs`.
3. Buka **Project Settings -> Script Properties** dan wajib tambahkan:
   - `ADMIN_PASSWORD` = password bendahara Anda
   - (Opsional) `GOOGLE_CLIENT_ID` = Web Client ID Google OAuth
   - (Opsional) `USER_SESSION_SECRET` = random string panjang untuk tanda tangan sesi user
   - (Opsional) `SHEETS_WEBHOOK_SECRET` = secret sinkronisasi dari `backend/.env`
4. Klik **Deploy -> New deployment -> Web app**:
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
5. Salin **Web App URL** (akhiran `/exec`):
   - **Mode Hybrid (Lokal + Backup Sheets):** Isi ke `backend/.env` pada `GOOGLE_SHEETS_WEBHOOK_URL=...`.
   - **Mode Serverless 100% di Vercel:** Isi di Vercel Environment Variables:
     ```env
     VITE_DATA_MODE=sheets
     VITE_GOOGLE_SHEETS_URL=https://script.google.com/macros/s/XXXX/exec
     VITE_GOOGLE_CLIENT_ID=xxxx.apps.googleusercontent.com
     ```

## 3. Deploy `frontend/` ke Vercel

1. Push repositori ini ke GitHub (`.gitignore` sudah mengecualikan `.env`, `node_modules`, dan data lokal sensitif).
2. Di Vercel -> **Add New Project** -> pilih **Root Directory: `frontend`**.
3. Framework Preset **Vite** (`npm run build`, output `dist`).
4. `frontend/vercel.json` sudah mengaktifkan header keamanan (`Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`) dan SPA rewrite rules.
