/**
 * Google Apps Script — Kas Letting TI '26 UIN Ar-Raniry (Hardened Security + Google Auth)
 *
 * Cara Pasang:
 * 1. Buka Google Sheets baru -> Extensions -> Apps Script.
 * 2. Hapus kode default, lalu copy-paste seluruh isi file ini.
 * 3. WAJIB: Buka Project Settings -> Script Properties, lalu tambahkan:
 *    - ADMIN_PASSWORD = <password bendahara yang kuat>
 *    - (Opsional) GOOGLE_CLIENT_ID = <Web Client ID Google OAuth Anda>
 *    - (Opsional) USER_SESSION_SECRET = <string acak panjang>
 *    - (Opsional) SHEETS_WEBHOOK_SECRET = <secret sinkronisasi backend lokal>
 * 4. Klik Deploy -> New deployment -> Type: Web app.
 *    - Execute as: Me
 *    - Who has access: Anyone
 */

var DEFAULT_TARIF_DASAR = 15000;
var DEFAULT_NAMA_ANGKATAN = 'Teknologi Informasi 2026 — UIN Ar-Raniry Banda Aceh';
var DRIVE_FOLDER_NAME = 'Kas TI 26 - Bukti & Nota';
var TOKEN_TTL_MS = 1000 * 60 * 60 * 2; // 2 jam
var MAX_BASE64_CHARS = 350 * 1024; // Maks 350KB base64

var SHEET_MASUK = 'KasMasuk';
var SHEET_KELUAR = 'KasPengeluaran';
var SHEET_SETTINGS = 'Settings';
var SHEET_USERS = 'Users';
var SHEET_LEARNING = 'LearningProgress';

function getScriptProp_(key) {
  return String(PropertiesService.getScriptProperties().getProperty(key) || '').trim();
}

function getAdminPassword_() {
  return getScriptProp_('ADMIN_PASSWORD');
}

function getUserSessionSecret_() {
  var secret = getScriptProp_('USER_SESSION_SECRET') || getAdminPassword_();
  if (!secret) {
    secret = Utilities.getUuid() + '-' + Utilities.getUuid();
    PropertiesService.getScriptProperties().setProperty('USER_SESSION_SECRET', secret);
  }
  return secret;
}

function getWebhookSecret_() {
  return getScriptProp_('SHEETS_WEBHOOK_SECRET') || getAdminPassword_();
}

function getGoogleClientId_() {
  return getScriptProp_('GOOGLE_CLIENT_ID');
}

function getSpreadsheet_() {
  return SpreadsheetApp.getActiveSpreadsheet();
}

function sanitizeText_(value, maxLen) {
  var limit = maxLen || 200;
  var str = String(value === undefined || value === null ? '' : value);
  str = str
    .replace(/<[^>]*>/g, '')
    .replace(/[<>"'&`]/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return str.slice(0, limit);
}

function sanitizeSheetCell_(value) {
  var str = sanitizeText_(value, 500);
  if (!str) return '';
  if (/^[=+\-@\t\r\n]/.test(str)) {
    return "'" + str;
  }
  return str;
}

function unsanitizeCellDisplay_(value) {
  var str = String(value === undefined || value === null ? '' : value);
  if (str.charAt(0) === "'" && /^[=+\-@\t\r\n]/.test(str.charAt(1))) {
    return str.slice(1);
  }
  return str;
}

function isValidNim_(nim) {
  return /^\d{6,15}$/.test(String(nim || '').trim());
}

function maskName_(fullName) {
  var cleaned = String(fullName || '').trim();
  if (!cleaned) return '';
  var words = cleaned.split(/\s+/);
  var out = [];
  for (var i = 0; i < words.length; i++) {
    var w = words[i];
    var len = w.length;
    if (len <= 1) out.push(w);
    else if (len <= 3) out.push(w.charAt(0) + new Array(len).join('*'));
    else out.push(w.slice(0, 2) + new Array(len - 2).join('*') + w.slice(-1));
  }
  return out.join(' ');
}

function maskNim_(nim) {
  var cleaned = String(nim || '').trim();
  if (!cleaned || cleaned === '-') return cleaned;
  var len = cleaned.length;
  if (len > 5) return cleaned.slice(0, 4) + new Array(len - 4).join('*') + cleaned.slice(-1);
  if (len > 2) return cleaned.charAt(0) + new Array(len - 1).join('*') + cleaned.slice(-1);
  return cleaned;
}

function constantTimeEquals_(a, b) {
  var hashA = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(a || ''));
  var hashB = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(b || ''));
  if (hashA.length !== hashB.length) return false;
  var diff = 0;
  for (var i = 0; i < hashA.length; i++) {
    diff |= (hashA[i] ^ hashB[i]);
  }
  return diff === 0;
}

function checkRateLimit_(key, maxRequests, windowSeconds) {
  try {
    var cache = CacheService.getScriptCache();
    var cacheKey = 'rl_' + Utilities.base64EncodeWebSafe(key).slice(0, 48);
    var raw = cache.get(cacheKey);
    var now = Date.now();
    var cutoff = now - windowSeconds * 1000;
    var list = [];
    if (raw) {
      var parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (var i = 0; i < parsed.length; i++) {
          if (Number(parsed[i]) > cutoff) list.push(Number(parsed[i]));
        }
      }
    }
    if (list.length >= maxRequests) {
      return false;
    }
    list.push(now);
    cache.put(cacheKey, JSON.stringify(list), windowSeconds);
    return true;
  } catch (err) {
    return true;
  }
}

function ensureSheets_() {
  var ss = getSpreadsheet_();

  var sMasuk = ss.getSheetByName(SHEET_MASUK);
  if (!sMasuk) {
    sMasuk = ss.insertSheet(SHEET_MASUK);
    sMasuk.appendRow([
      'id',
      'nama',
      'nim',
      'nominal',
      'kelipatan',
      'keterangan',
      'status',
      'buktiUrl',
      'sessionId',
      'createdAt',
      'verifiedAt',
      'cancelledAt',
      'userEmail',
    ]);
    sMasuk.getRange(1, 1, 1, 13).setFontWeight('bold');
  } else if (sMasuk.getLastColumn() < 13) {
    sMasuk.getRange(1, 13).setValue('userEmail').setFontWeight('bold');
  }

  var sKeluar = ss.getSheetByName(SHEET_KELUAR);
  if (!sKeluar) {
    sKeluar = ss.insertSheet(SHEET_KELUAR);
    sKeluar.appendRow(['id', 'keperluan', 'nominal', 'tanggal', 'notaUrl', 'createdAt']);
    sKeluar.getRange(1, 1, 1, 6).setFontWeight('bold');
  }

  var sSettings = ss.getSheetByName(SHEET_SETTINGS);
  if (!sSettings) {
    sSettings = ss.insertSheet(SHEET_SETTINGS);
    sSettings.appendRow(['key', 'value']);
    sSettings.appendRow(['tarifDasar', String(DEFAULT_TARIF_DASAR)]);
    sSettings.appendRow(['namaAngkatan', DEFAULT_NAMA_ANGKATAN]);
    sSettings.getRange(1, 1, 1, 2).setFontWeight('bold');
  }

  var sUsers = ss.getSheetByName(SHEET_USERS);
  if (!sUsers) {
    sUsers = ss.insertSheet(SHEET_USERS);
    sUsers.appendRow([
      'email',
      'googleName',
      'avatarUrl',
      'nim',
      'accountStatus',
      'xp',
      'gamesPlayed',
      'createdAt',
      'updatedAt',
    ]);
    sUsers.getRange(1, 1, 1, 9).setFontWeight('bold');
  }

  var sLearning = ss.getSheetByName(SHEET_LEARNING);
  if (!sLearning) {
    sLearning = ss.insertSheet(SHEET_LEARNING);
    sLearning.appendRow([
      'id',
      'email',
      'googleName',
      'category',
      'score',
      'accuracy',
      'streak',
      'badges',
      'tfTrainedSamples',
      'tfFinalAccuracy',
      'createdAt',
    ]);
    sLearning.getRange(1, 1, 1, 11).setFontWeight('bold');
  }

  return {
    sMasuk: sMasuk,
    sKeluar: sKeluar,
    sSettings: sSettings,
    sUsers: sUsers,
    sLearning: sLearning,
  };
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function createSignedToken_(role, subject) {
  var secret = role === 'admin' ? 'admin:' + getAdminPassword_() : 'user:' + getUserSessionSecret_();
  var expiresAt = Date.now() + TOKEN_TTL_MS;
  var nonce = Utilities.getUuid().slice(0, 12);
  var encodedSub = Utilities.base64EncodeWebSafe(subject);
  var payload = role + '.' + encodedSub + '.' + expiresAt + '.' + nonce;
  var sigBytes = Utilities.computeHmacSha256Signature(payload, secret);
  var sig = Utilities.base64EncodeWebSafe(sigBytes);
  return { token: payload + '.' + sig, expiresAt: expiresAt };
}

function verifySignedToken_(token, expectedRole) {
  if (!token) return { valid: false };
  var secret =
    expectedRole === 'admin'
      ? getAdminPassword_()
        ? 'admin:' + getAdminPassword_()
        : ''
      : 'user:' + getUserSessionSecret_();
  if (!secret) return { valid: false };

  var parts = String(token).split('.');
  if (parts.length !== 5) return { valid: false };
  var role = parts[0];
  var encodedSub = parts[1];
  var expiresAt = Number(parts[2]);
  var nonce = parts[3];
  var providedSig = parts[4];
  if (role !== expectedRole || !encodedSub || !expiresAt || expiresAt < Date.now() || !nonce || !providedSig) {
    return { valid: false };
  }

  var payload = role + '.' + encodedSub + '.' + parts[2] + '.' + nonce;
  var sigBytes = Utilities.computeHmacSha256Signature(payload, secret);
  var expectedSig = Utilities.base64EncodeWebSafe(sigBytes);
  if (!constantTimeEquals_(providedSig, expectedSig)) {
    return { valid: false };
  }
  var subBytes = Utilities.base64DecodeWebSafe(encodedSub);
  var subject = Utilities.newBlob(subBytes).getDataAsString();
  return { valid: true, subject: subject, expiresAt: expiresAt };
}

function verifyAdminToken_(token) {
  return verifySignedToken_(token, 'admin').valid;
}

function isAuthorizedAdminOrWebhook_(body) {
  if (body && body.token && verifyAdminToken_(body.token)) {
    return true;
  }
  if (body && body.source === 'backend-express' && body.webhookTs && body.webhookSig) {
    var secret = getWebhookSecret_();
    if (!secret) return false;
    var ts = Number(body.webhookTs);
    if (!ts || Math.abs(Date.now() - ts) > 300000) return false; // 5 min replay window
    var sigBytes = Utilities.computeHmacSha256Signature(
      String(body.action || '') + '.' + String(body.webhookTs),
      secret
    );
    var hexSig = '';
    for (var i = 0; i < sigBytes.length; i++) {
      var v = (sigBytes[i] < 0 ? sigBytes[i] + 256 : sigBytes[i]).toString(16);
      hexSig += v.length === 1 ? '0' + v : v;
    }
    return constantTimeEquals_(String(body.webhookSig), hexSig);
  }
  return false;
}

function validateImageBytes_(bytes, mimeType) {
  if (!bytes || bytes.length < 12) return false;
  var b0 = bytes[0] & 0xff;
  var b1 = bytes[1] & 0xff;
  var b2 = bytes[2] & 0xff;
  var b3 = bytes[3] & 0xff;

  if (mimeType === 'image/jpeg') {
    return b0 === 0xff && b1 === 0xd8 && b2 === 0xff;
  }
  if (mimeType === 'image/png') {
    return b0 === 0x89 && b1 === 0x50 && b2 === 0x4e && b3 === 0x47;
  }
  if (mimeType === 'image/webp') {
    var riff = String.fromCharCode(b0, b1, b2, b3);
    var webp = String.fromCharCode(
      bytes[8] & 0xff,
      bytes[9] & 0xff,
      bytes[10] & 0xff,
      bytes[11] & 0xff
    );
    return riff === 'RIFF' && webp === 'WEBP';
  }
  return false;
}

function getOrCreateDriveFolder_() {
  var folders = DriveApp.getFoldersByName(DRIVE_FOLDER_NAME);
  if (folders.hasNext()) {
    return folders.next();
  }
  return DriveApp.createFolder(DRIVE_FOLDER_NAME);
}

function saveBase64ToDrive_(dataUrl, prefix, filename) {
  if (!dataUrl || typeof dataUrl !== 'string' || dataUrl.indexOf('base64,') === -1) {
    return '';
  }
  if (dataUrl.length > MAX_BASE64_CHARS) {
    throw new Error('Ukuran gambar melebihi batas 350KB.');
  }

  var parts = dataUrl.split('base64,');
  var meta = parts[0] || '';
  var base64Data = parts[1] || '';
  var mimeMatch = meta.match(/data:([^;]+);/);
  var mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  if (['image/jpeg', 'image/png', 'image/webp'].indexOf(mimeType) === -1) {
    throw new Error('Format gambar harus JPG, PNG, atau WEBP.');
  }

  var decoded = Utilities.base64Decode(base64Data);
  if (!validateImageBytes_(decoded, mimeType)) {
    throw new Error('File gambar tidak valid atau gagal validasi magic-bytes.');
  }

  var ext = mimeType === 'image/png' ? '.png' : mimeType === 'image/webp' ? '.webp' : '.jpg';
  var safeName = (filename || prefix + '-' + Date.now() + ext).replace(/[^a-zA-Z0-9._-]/g, '_');
  var blob = Utilities.newBlob(decoded, mimeType, safeName);
  var folder = getOrCreateDriveFolder_();
  var file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w1200';
}

function trashDriveFileByUrl_(url) {
  if (!url) return;
  var match = String(url).match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (!match) return;
  try {
    DriveApp.getFileById(match[1]).setTrashed(true);
  } catch (err) {
    // Ignore missing file
  }
}

function readSettings_(sSettings) {
  var rows = sSettings.getDataRange().getValues();
  var tarifDasar = DEFAULT_TARIF_DASAR;
  var namaAngkatan = DEFAULT_NAMA_ANGKATAN;
  for (var i = 1; i < rows.length; i++) {
    var k = String(rows[i][0] || '').trim();
    var v = rows[i][1];
    if (k === 'tarifDasar' && Number(v) >= 1000) {
      tarifDasar = Math.round(Number(v));
    } else if (k === 'namaAngkatan' && String(v || '').trim()) {
      namaAngkatan = unsanitizeCellDisplay_(String(v).trim());
    }
  }
  return { tarifDasar: tarifDasar, namaAngkatan: namaAngkatan };
}

function readUsers_(sUsers) {
  var rows = sUsers.getDataRange().getValues();
  var list = [];
  for (var i = 1; i < rows.length; i++) {
    var r = rows[i];
    if (!r[0]) continue;
    list.push({
      email: unsanitizeCellDisplay_(String(r[0])).toLowerCase(),
      googleName: unsanitizeCellDisplay_(String(r[1] || '')),
      avatarUrl: String(r[2] || ''),
      nim: unsanitizeCellDisplay_(String(r[3] || '')),
      accountStatus: String(r[4] || 'pending'),
      xp: Number(r[5]) || 0,
      gamesPlayed: Number(r[6]) || 0,
      createdAt: r[7] instanceof Date ? r[7].toISOString() : String(r[7] || ''),
      updatedAt: r[8] instanceof Date ? r[8].toISOString() : r[8] ? String(r[8]) : undefined,
    });
  }
  return list;
}

function readLearning_(sLearning) {
  var rows = sLearning.getDataRange().getValues();
  var list = [];
  for (var i = 1; i < rows.length; i++) {
    var r = rows[i];
    if (!r[0]) continue;
    var badges = [];
    try {
      badges = r[7] ? JSON.parse(String(r[7])) : [];
    } catch (e) {
      badges = String(r[7] || '')
        .split(',')
        .map(function (x) {
          return x.trim();
        })
        .filter(Boolean);
    }
    list.push({
      id: String(r[0]),
      email: unsanitizeCellDisplay_(String(r[1] || '')).toLowerCase(),
      googleName: unsanitizeCellDisplay_(String(r[2] || '')),
      category: String(r[3] || 'coding'),
      score: Number(r[4]) || 0,
      accuracy: Number(r[5]) || 0,
      streak: Number(r[6]) || 0,
      badges: Array.isArray(badges) ? badges : [],
      tfTrainedSamples: r[8] !== '' && r[8] !== undefined ? Number(r[8]) : undefined,
      tfFinalAccuracy: r[9] !== '' && r[9] !== undefined ? Number(r[9]) : undefined,
      createdAt: r[10] instanceof Date ? r[10].toISOString() : String(r[10] || ''),
    });
  }
  return list;
}

function readPayments_(sMasuk) {
  var rows = sMasuk.getDataRange().getValues();
  var list = [];
  for (var i = 1; i < rows.length; i++) {
    var r = rows[i];
    if (!r[0]) continue;
    list.push({
      id: String(r[0]),
      nama: unsanitizeCellDisplay_(String(r[1] || '')),
      nim: unsanitizeCellDisplay_(String(r[2] || '')),
      nominal: Number(r[3]) || 0,
      kelipatan: Number(r[4]) || 1,
      keterangan: unsanitizeCellDisplay_(String(r[5] || '')),
      status: String(r[6] || 'pending'),
      buktiUrl: String(r[7] || ''),
      sessionId: r[8] ? String(r[8]) : undefined,
      createdAt: r[9] instanceof Date ? r[9].toISOString() : String(r[9] || ''),
      verifiedAt: r[10] instanceof Date ? r[10].toISOString() : r[10] ? String(r[10]) : undefined,
      cancelledAt: r[11] instanceof Date ? r[11].toISOString() : r[11] ? String(r[11]) : undefined,
      userEmail: r[12] ? unsanitizeCellDisplay_(String(r[12])).toLowerCase() : undefined,
    });
  }
  return list;
}

function readExpenses_(sKeluar) {
  var rows = sKeluar.getDataRange().getValues();
  var list = [];
  for (var i = 1; i < rows.length; i++) {
    var r = rows[i];
    if (!r[0]) continue;
    list.push({
      id: String(r[0]),
      keperluan: unsanitizeCellDisplay_(String(r[1] || '')),
      nominal: Number(r[2]) || 0,
      tanggal: r[3] instanceof Date ? r[3].toISOString().slice(0, 10) : String(r[3] || ''),
      notaUrl: r[4] ? String(r[4]) : undefined,
      createdAt: r[5] instanceof Date ? r[5].toISOString() : String(r[5] || ''),
    });
  }
  return list;
}

function computeBadgesForUser_(records, totalXp) {
  var set = {};
  if (records.length >= 1) set['First Step'] = true;
  if (records.length >= 5) set['IT Explorer'] = true;
  if (totalXp >= 1000) set['Tech Enthusiast'] = true;
  if (totalXp >= 3000) set['Master TI 26'] = true;
  for (var i = 0; i < records.length; i++) {
    var r = records[i];
    if (r.streak >= 5) set['Hot Streak 5x'] = true;
    if (r.accuracy >= 90) set['Precision Mind'] = true;
    if (r.category === 'cyber' && r.score >= 400) set['Cyber Defender'] = true;
    if (r.category === 'tfjs' && (r.tfFinalAccuracy || 0) >= 75) set['Neural Trainer'] = true;
  }
  return Object.keys(set);
}

function computeSummary_(settings, payments, expenses) {
  var totalPemasukanVerified = 0;
  var pendingCount = 0;
  var verifiedCount = 0;
  var cancelledCount = 0;
  var rejectedCount = 0;

  for (var i = 0; i < payments.length; i++) {
    var p = payments[i];
    if (p.status === 'verified') {
      totalPemasukanVerified += p.nominal;
      verifiedCount++;
    } else if (p.status === 'pending') {
      pendingCount++;
    } else if (p.status === 'cancelled') {
      cancelledCount++;
    } else if (p.status === 'rejected') {
      rejectedCount++;
    }
  }

  var totalPengeluaran = 0;
  for (var j = 0; j < expenses.length; j++) {
    totalPengeluaran += expenses[j].nominal;
  }

  return {
    tarifDasar: settings.tarifDasar,
    totalPemasukanVerified: totalPemasukanVerified,
    totalPengeluaran: totalPengeluaran,
    sisaSaldo: totalPemasukanVerified - totalPengeluaran,
    pendingCount: pendingCount,
    verifiedCount: verifiedCount,
    cancelledCount: cancelledCount,
    rejectedCount: rejectedCount,
  };
}

function findRowIndexByCol0_(sheet, key) {
  var rows = sheet.getDataRange().getValues();
  var target = String(key || '').toLowerCase();
  for (var i = 1; i < rows.length; i++) {
    if (unsanitizeCellDisplay_(String(rows[i][0] || '')).toLowerCase() === target) {
      return i + 1;
    }
  }
  return -1;
}

function findRowIndexById_(sheet, id) {
  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === String(id)) {
      return i + 1;
    }
  }
  return -1;
}

function verifyGoogleTokenRemote_(idToken) {
  if (!idToken || String(idToken).length > 4096) {
    throw new Error('Token Google tidak valid.');
  }
  var url = 'https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken);
  var resp = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  if (resp.getResponseCode() !== 200) {
    throw new Error('Verifikasi token Google gagal atau kedaluwarsa.');
  }
  var info = JSON.parse(resp.getContentText() || '{}');
  var verified = info.email_verified === 'true' || info.email_verified === true;
  if (!info.email || !verified) {
    throw new Error('Akun Google tidak memiliki email terverifikasi.');
  }
  var expectedClientId = getGoogleClientId_();
  if (expectedClientId && info.aud && info.aud !== expectedClientId) {
    throw new Error('Token Google tidak cocok dengan Client ID aplikasi.');
  }
  return {
    email: String(info.email).trim().toLowerCase(),
    name: sanitizeText_(info.name || String(info.email).split('@')[0], 100) || 'Mahasiswa TI 26',
    avatarUrl: /^https:\/\//i.test(String(info.picture || '')) ? String(info.picture).slice(0, 400) : '',
  };
}

function upsertUserRow_(sUsers, userObj) {
  var rowIdx = findRowIndexByCol0_(sUsers, userObj.email);
  var values = [
    sanitizeSheetCell_(userObj.email),
    sanitizeSheetCell_(userObj.googleName),
    String(userObj.avatarUrl || ''),
    sanitizeSheetCell_(userObj.nim || ''),
    String(userObj.accountStatus || 'pending'),
    Number(userObj.xp) || 0,
    Number(userObj.gamesPlayed) || 0,
    userObj.createdAt || new Date().toISOString(),
    userObj.updatedAt || new Date().toISOString(),
  ];
  if (rowIdx > 0) {
    sUsers.getRange(rowIdx, 1, 1, 9).setValues([values]);
  } else {
    sUsers.appendRow(values);
  }
}

function buildAdminDashboard_(sheets) {
  var settings = readSettings_(sheets.sSettings);
  var users = readUsers_(sheets.sUsers);
  var payments = readPayments_(sheets.sMasuk);
  var expenses = readExpenses_(sheets.sKeluar);
  var learning = readLearning_(sheets.sLearning);
  var baseSummary = computeSummary_(settings, payments, expenses);

  var now = new Date();
  var cashFlowDaily = [];
  var dayMap = {};
  var months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

  for (var i = 6; i >= 0; i--) {
    var d = new Date(now.getTime());
    d.setDate(d.getDate() - i);
    var y = d.getFullYear();
    var m = ('0' + (d.getMonth() + 1)).slice(-2);
    var day = ('0' + d.getDate()).slice(-2);
    var key = y + '-' + m + '-' + day;
    var item = {
      date: key,
      label: day + ' ' + months[d.getMonth()],
      masuk: 0,
      keluar: 0,
    };
    dayMap[key] = item;
    cashFlowDaily.push(item);
  }

  for (var pIdx = 0; pIdx < payments.length; pIdx++) {
    var pay = payments[pIdx];
    if (pay.status !== 'verified') continue;
    var pDate = String(pay.verifiedAt || pay.createdAt).slice(0, 10);
    if (dayMap[pDate]) dayMap[pDate].masuk += pay.nominal;
  }

  for (var eIdx = 0; eIdx < expenses.length; eIdx++) {
    var exp = expenses[eIdx];
    var eDate = String(exp.tanggal).slice(0, 10);
    if (dayMap[eDate]) dayMap[eDate].keluar += exp.nominal;
  }

  var priority = { pending: 0, verified: 1, cancelled: 2, rejected: 3 };
  payments.sort(function (a, b) {
    var diff = (priority[a.status] || 9) - (priority[b.status] || 9);
    if (diff !== 0) return diff;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  expenses.sort(function (a, b) {
    return new Date(b.tanggal).getTime() - new Date(a.tanggal).getTime();
  });

  var userPriority = { pending: 0, verified: 1, rejected: 2 };
  users.sort(function (a, b) {
    var diff = (userPriority[a.accountStatus] || 9) - (userPriority[b.accountStatus] || 9);
    if (diff !== 0) return diff;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  var catCounts = { coding: 0, cyber: 0, ai: 0, network: 0, tfjs: 0 };
  var accSum = 0;
  for (var li = 0; li < learning.length; li++) {
    var lItem = learning[li];
    if (catCounts[lItem.category] !== undefined) catCounts[lItem.category]++;
    accSum += lItem.accuracy || 0;
  }
  var totalXp = 0;
  var learnersCount = 0;
  var pendingUsersCount = 0;
  var verifiedUsersCount = 0;
  for (var ui = 0; ui < users.length; ui++) {
    totalXp += users[ui].xp || 0;
    if (users[ui].gamesPlayed > 0) learnersCount++;
    if (users[ui].accountStatus === 'pending') pendingUsersCount++;
    if (users[ui].accountStatus === 'verified') verifiedUsersCount++;
  }

  var topLearners = users
    .filter(function (u) {
      return u.xp > 0;
    })
    .sort(function (a, b) {
      return b.xp - a.xp;
    })
    .slice(0, 5)
    .map(function (u) {
      return {
        email: u.email,
        googleName: u.googleName,
        nim: u.nim,
        xp: u.xp,
        gamesPlayed: u.gamesPlayed,
      };
    });

  return {
    serverTime: now.toISOString(),
    settings: settings,
    sheetsSync: { configured: true, lastSyncedAt: now.toISOString(), lastError: null },
    summary: {
      tarifDasar: baseSummary.tarifDasar,
      totalPemasukanVerified: baseSummary.totalPemasukanVerified,
      totalPengeluaran: baseSummary.totalPengeluaran,
      sisaSaldo: baseSummary.sisaSaldo,
      pendingCount: baseSummary.pendingCount,
      verifiedCount: baseSummary.verifiedCount,
      cancelledCount: baseSummary.cancelledCount,
      rejectedCount: baseSummary.rejectedCount,
      uniqueVisitorsToday: 0,
      totalActivitiesToday: 0,
      totalVisitorsAllTime: 0,
      pendingUsersCount: pendingUsersCount,
      verifiedUsersCount: verifiedUsersCount,
      totalUsersCount: users.length,
    },
    users: users,
    payments: payments,
    expenses: expenses,
    analytics: [],
    learningStats: {
      totalLearners: learnersCount,
      totalGamesPlayed: learning.length,
      averageAccuracy: learning.length > 0 ? Math.round(accSum / learning.length) : 0,
      totalXpDistributed: totalXp,
      byCategory: [
        { category: 'Codingan', count: catCounts.coding },
        { category: 'Cybersec', count: catCounts.cyber },
        { category: 'AI Dasar', count: catCounts.ai },
        { category: 'Jaringan', count: catCounts.network },
        { category: 'TF.js AI', count: catCounts.tfjs },
      ],
      topLearners: topLearners,
    },
    sessionPayments: {},
    charts: {
      trafficHourly: [],
      cashFlowDaily: cashFlowDaily,
      paymentStatus: [
        { name: 'Terverifikasi', value: baseSummary.verifiedCount, color: '#10B981' },
        { name: 'Menunggu Dicek', value: baseSummary.pendingCount, color: '#F59E0B' },
        { name: 'Dibatalkan', value: baseSummary.cancelledCount, color: '#EF4444' },
        { name: 'Ditolak', value: baseSummary.rejectedCount, color: '#64748B' },
      ],
    },
  };
}

function doGet(e) {
  var sheets = ensureSheets_();
  var action = (e && e.parameter && e.parameter.action) || 'ledger';

  if (action === 'health') {
    return jsonResponse_({ ok: true, mode: 'sheets', time: new Date().toISOString() });
  }

  if (action === 'summary') {
    var settings = readSettings_(sheets.sSettings);
    var payments = readPayments_(sheets.sMasuk);
    var expenses = readExpenses_(sheets.sKeluar);
    return jsonResponse_({
      settings: settings,
      summary: computeSummary_(settings, payments, expenses),
    });
  }

  if (action === 'ledger') {
    var userToken = e && e.parameter && e.parameter.userToken;
    var adminToken = e && e.parameter && e.parameter.token;
    var canViewFullIdentity = false;
    var viewerStatus = 'guest';

    if (adminToken && verifyAdminToken_(adminToken)) {
      canViewFullIdentity = true;
      viewerStatus = 'verified';
    } else if (userToken) {
      var uCheck = verifySignedToken_(userToken, 'user');
      if (uCheck.valid && uCheck.subject) {
        var allUsers = readUsers_(sheets.sUsers);
        for (var ui = 0; ui < allUsers.length; ui++) {
          if (allUsers[ui].email === uCheck.subject.toLowerCase()) {
            viewerStatus = allUsers[ui].accountStatus;
            if (allUsers[ui].accountStatus === 'verified') canViewFullIdentity = true;
            break;
          }
        }
      }
    }

    var lSettings = readSettings_(sheets.sSettings);
    var lPayments = readPayments_(sheets.sMasuk)
      .sort(function (a, b) {
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      })
      .map(function (p) {
        return {
          id: p.id,
          nama: canViewFullIdentity ? p.nama : maskName_(p.nama),
          nim: canViewFullIdentity ? p.nim : maskNim_(p.nim),
          nominal: p.nominal,
          kelipatan: p.kelipatan,
          keterangan: p.keterangan,
          status: p.status,
          createdAt: p.createdAt,
          verifiedAt: p.verifiedAt,
          cancelledAt: p.cancelledAt,
        };
      });
    var lExpenses = readExpenses_(sheets.sKeluar).sort(function (a, b) {
      return new Date(a.tanggal).getTime() - new Date(b.tanggal).getTime();
    });
    return jsonResponse_({
      canViewFullIdentity: canViewFullIdentity,
      viewerStatus: viewerStatus,
      settings: lSettings,
      summary: computeSummary_(lSettings, lPayments, lExpenses),
      payments: lPayments,
      expenses: lExpenses,
    });
  }

  if (action === 'auth_me' || action === 'learning_progress') {
    var uTok = e && e.parameter && e.parameter.userToken;
    var uVerified = verifySignedToken_(uTok, 'user');
    if (!uVerified.valid || !uVerified.subject) {
      return jsonResponse_({ ok: false, error: 'Sesi Google berakhir. Silakan masuk ulang.' });
    }
    var usersList = readUsers_(sheets.sUsers);
    var foundUser = null;
    for (var i = 0; i < usersList.length; i++) {
      if (usersList[i].email === uVerified.subject.toLowerCase()) {
        foundUser = usersList[i];
        break;
      }
    }
    if (!foundUser) {
      return jsonResponse_({ ok: false, error: 'Akun Google tidak ditemukan.' });
    }
    var allLearning = readLearning_(sheets.sLearning)
      .filter(function (r) {
        return r.email === foundUser.email;
      })
      .sort(function (a, b) {
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });

    var bestScores = { coding: 0, cyber: 0, ai: 0, network: 0, tfjs: 0 };
    var accTotal = 0;
    var bestStreak = 0;
    for (var li = 0; li < allLearning.length; li++) {
      var rec = allLearning[li];
      if (rec.score > (bestScores[rec.category] || 0)) bestScores[rec.category] = rec.score;
      accTotal += rec.accuracy;
      if (rec.streak > bestStreak) bestStreak = rec.streak;
    }

    var badges = computeBadgesForUser_(allLearning, foundUser.xp);
    return jsonResponse_({
      ok: true,
      user: foundUser,
      badges: badges,
      recentProgress: allLearning.slice(0, 20),
      records: allLearning.slice(0, 30),
      stats: {
        xp: foundUser.xp,
        gamesPlayed: foundUser.gamesPlayed,
        averageAccuracy: allLearning.length > 0 ? Math.round(accTotal / allLearning.length) : 0,
        bestStreak: bestStreak,
        bestScores: bestScores,
        badges: badges,
      },
    });
  }

  if (action === 'admin_dashboard') {
    var token = e && e.parameter && e.parameter.token;
    if (!verifyAdminToken_(token)) {
      return jsonResponse_({ ok: false, error: 'Sesi bendahara tidak valid atau berakhir.' });
    }
    return jsonResponse_(buildAdminDashboard_(sheets));
  }

  return jsonResponse_({ ok: false, error: 'Aksi GET tidak dikenal.' });
}

function handleStudentLogin_(sheets, body) {
  var sEmail = String(body.email || '').trim().toLowerCase();
  var sNama = sanitizeText_(body.nama, 100);
  var sNim = String(body.nim || '').trim();

  if (!/^[a-z0-9._%+-]+@gmail\.com$/i.test(sEmail) || sEmail.length > 120) {
    return jsonResponse_({ ok: false, error: 'Gunakan alamat email Google yang valid (@gmail.com).' });
  }
  if (!sNama || sNama.length < 2) {
    return jsonResponse_({ ok: false, error: 'Nama lengkap wajib diisi (minimal 2 karakter).' });
  }
  if (!isValidNim_(sNim)) {
    return jsonResponse_({ ok: false, error: 'NIM wajib berupa angka 6–15 digit.' });
  }

  var sUsersList = readUsers_(sheets.sUsers);
  var existingStudent = null;
  for (var si = 0; si < sUsersList.length; si++) {
    if (sUsersList[si].email === sEmail) {
      existingStudent = sUsersList[si];
      break;
    }
  }
  if (existingStudent && existingStudent.accountStatus === 'verified' && existingStudent.nim && existingStudent.nim !== sNim) {
    return jsonResponse_({
      ok: false,
      error: 'NIM tidak sesuai dengan data akun terverifikasi untuk email ini.',
    });
  }

  var sNowIso = new Date().toISOString();
  var studentObj = existingStudent
    ? {
        email: existingStudent.email,
        googleName: existingStudent.accountStatus === 'pending' ? sNama : existingStudent.googleName || sNama,
        avatarUrl: existingStudent.avatarUrl || '',
        nim: existingStudent.accountStatus === 'pending' ? sNim : existingStudent.nim || sNim,
        accountStatus: existingStudent.accountStatus || 'pending',
        xp: existingStudent.xp || 0,
        gamesPlayed: existingStudent.gamesPlayed || 0,
        createdAt: existingStudent.createdAt || sNowIso,
        updatedAt: sNowIso,
      }
    : {
        email: sEmail,
        googleName: sNama,
        avatarUrl: '',
        nim: sNim,
        accountStatus: 'pending',
        xp: 0,
        gamesPlayed: 0,
        createdAt: sNowIso,
        updatedAt: sNowIso,
      };

  upsertUserRow_(sheets.sUsers, studentObj);
  var sAuth = createSignedToken_('user', studentObj.email);
  return jsonResponse_({
    ok: true,
    userToken: sAuth.token,
    expiresAt: sAuth.expiresAt,
    user: studentObj,
  });
}

function doPost(e) {
  try {
    var sheets = ensureSheets_();
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var action = String(body.action || '');

    // Rate limiter global berbasis CacheService (maks 15 req / menit per sesi/user)
    var tokenFallback = body.credential || body.id_token ? String(body.credential || body.id_token).slice(-24) : '';
    var rlSubject = String(
      body.sessionId || body.userToken || body.token || body.email || body.nim || tokenFallback || 'anon'
    ).slice(0, 48);
    if (!isAuthorizedAdminOrWebhook_(body)) {
      if (!checkRateLimit_('global:' + rlSubject, 15, 60)) {
        return jsonResponse_({
          ok: false,
          error: 'Terlalu banyak permintaan dalam 1 menit. Tunggu sebentar.',
        });
      }
    }

    if (action === 'google_login' || action === 'login') {
      var idToken = String(body.credential || body.id_token || '').trim();
      if (!idToken && body.email) {
        return handleStudentLogin_(sheets, body);
      }
      var info = verifyGoogleTokenRemote_(idToken);
      var cleanNim = isValidNim_(body.nim) ? String(body.nim).trim() : '';
      var existingUsers = readUsers_(sheets.sUsers);
      var existing = null;
      for (var i = 0; i < existingUsers.length; i++) {
        if (existingUsers[i].email === info.email) {
          existing = existingUsers[i];
          break;
        }
      }
      var nowIso = new Date().toISOString();
      var userObj = existing
        ? {
            email: existing.email,
            googleName: info.name,
            avatarUrl: info.avatarUrl || existing.avatarUrl,
            nim: existing.nim || cleanNim,
            accountStatus: existing.accountStatus || 'pending',
            xp: existing.xp || 0,
            gamesPlayed: existing.gamesPlayed || 0,
            createdAt: existing.createdAt || nowIso,
            updatedAt: nowIso,
          }
        : {
            email: info.email,
            googleName: info.name,
            avatarUrl: info.avatarUrl,
            nim: cleanNim,
            accountStatus: 'pending',
            xp: 0,
            gamesPlayed: 0,
            createdAt: nowIso,
            updatedAt: nowIso,
          };

      upsertUserRow_(sheets.sUsers, userObj);
      var uAuth = createSignedToken_('user', userObj.email);
      return jsonResponse_({
        ok: true,
        userToken: uAuth.token,
        expiresAt: uAuth.expiresAt,
        user: userObj,
      });
    }

    if (action === 'student_login') {
      return handleStudentLogin_(sheets, body);
    }

    if (action === 'update_user_profile') {
      var profAuth = verifySignedToken_(body.userToken, 'user');
      if (!profAuth.valid || !profAuth.subject) {
        return jsonResponse_({ ok: false, error: 'Sesi login Google tidak valid.' });
      }
      var newNim = String(body.nim || '').trim();
      if (!isValidNim_(newNim)) {
        return jsonResponse_({ ok: false, error: 'NIM wajib angka 6–15 digit.' });
      }
      var uList = readUsers_(sheets.sUsers);
      var targetU = null;
      for (var ui = 0; ui < uList.length; ui++) {
        if (uList[ui].email === profAuth.subject.toLowerCase()) {
          targetU = uList[ui];
          break;
        }
      }
      if (!targetU) {
        return jsonResponse_({ ok: false, error: 'Profil user tidak ditemukan.' });
      }
      targetU.nim = newNim;
      targetU.updatedAt = new Date().toISOString();
      upsertUserRow_(sheets.sUsers, targetU);
      return jsonResponse_({ ok: true, user: targetU });
    }

    if (action === 'save_learning_progress') {
      var isWebhook = isAuthorizedAdminOrWebhook_(body);
      var learnEmail = '';
      if (!isWebhook) {
        var learnAuth = verifySignedToken_(body.userToken, 'user');
        if (!learnAuth.valid || !learnAuth.subject) {
          return jsonResponse_({ ok: false, error: 'Login Google untuk menyimpan progress.' });
        }
        learnEmail = learnAuth.subject.toLowerCase();
      } else {
        learnEmail = String((body.record && body.record.email) || (body.user && body.user.email) || '').toLowerCase();
      }

      var recInput = body.record || body;
      var category = String(recInput.category || '').trim();
      if (['coding', 'cyber', 'ai', 'network', 'tfjs'].indexOf(category) === -1) {
        return jsonResponse_({ ok: false, error: 'Kategori belajar tidak valid.' });
      }
      var score = Math.max(0, Math.min(100000, Math.round(Number(recInput.score) || 0)));
      var accuracy = Math.max(0, Math.min(100, Math.round(Number(recInput.accuracy) || 0)));
      var streak = Math.max(0, Math.min(500, Math.round(Number(recInput.streak) || 0)));
      var badgesArr = Array.isArray(recInput.badges)
        ? recInput.badges.map(function (b) { return sanitizeText_(b, 40); }).filter(Boolean).slice(0, 10)
        : [];

      var allUsersL = readUsers_(sheets.sUsers);
      var uRec = null;
      for (var j = 0; j < allUsersL.length; j++) {
        if (allUsersL[j].email === learnEmail) {
          uRec = allUsersL[j];
          break;
        }
      }
      if (!uRec && isWebhook && body.user) {
        uRec = body.user;
      }
      if (!uRec) {
        return jsonResponse_({ ok: false, error: 'User tidak ditemukan.' });
      }

      var learnId = recInput.id ? String(recInput.id) : 'lrn_' + Utilities.getUuid().slice(0, 12);
      var learnCreatedAt = recInput.createdAt || new Date().toISOString();
      var xpEarned = Math.max(15, Math.round(score * 0.25) + (accuracy >= 80 ? 40 : 10));

      var existLearnRow = findRowIndexById_(sheets.sLearning, learnId);
      var rowData = [
        learnId,
        sanitizeSheetCell_(uRec.email),
        sanitizeSheetCell_(uRec.googleName),
        category,
        score,
        accuracy,
        streak,
        JSON.stringify(badgesArr),
        recInput.tfTrainedSamples !== undefined ? Number(recInput.tfTrainedSamples) : '',
        recInput.tfFinalAccuracy !== undefined ? Number(recInput.tfFinalAccuracy) : '',
        learnCreatedAt,
      ];
      if (existLearnRow > 0) {
        sheets.sLearning.getRange(existLearnRow, 1, 1, 11).setValues([rowData]);
      } else {
        sheets.sLearning.appendRow(rowData);
      }

      if (!isWebhook) {
        uRec.xp = (uRec.xp || 0) + xpEarned;
        uRec.gamesPlayed = (uRec.gamesPlayed || 0) + 1;
        uRec.updatedAt = new Date().toISOString();
      }
      upsertUserRow_(sheets.sUsers, uRec);

      var uRecords = readLearning_(sheets.sLearning).filter(function (r) {
        return r.email === uRec.email;
      });

      return jsonResponse_({
        ok: true,
        xpEarned: xpEarned,
        user: uRec,
        allBadges: computeBadgesForUser_(uRecords, uRec.xp),
      });
    }

    if (action === 'admin_login') {
      var expectedPwd = getAdminPassword_();
      if (!expectedPwd) {
        return jsonResponse_({
          ok: false,
          error: 'Konfigurasi password bendahara belum diatur.',
        });
      }
      if (!constantTimeEquals_(String(body.password || ''), expectedPwd)) {
        return jsonResponse_({ ok: false, error: 'Password bendahara salah. Coba cek kembali.' });
      }
      var auth = createSignedToken_('admin', 'bendahara');
      return jsonResponse_({ ok: true, token: auth.token, expiresAt: auth.expiresAt });
    }

    if (action === 'admin_verify') {
      return jsonResponse_({ ok: verifyAdminToken_(body.token) });
    }

    if (action === 'submit_payment') {
      var isSync = isAuthorizedAdminOrWebhook_(body);
      var linkedEmail = '';

      if (!isSync) {
        var hp = String(body.website || body.hpField || '').trim();
        if (hp) {
          return jsonResponse_({ ok: false, error: 'Permintaan ditolak oleh filter anti-bot.' });
        }

        var payAuth = verifySignedToken_(body.userToken, 'user');
        if (!payAuth.valid || !payAuth.subject) {
          return jsonResponse_({
            ok: false,
            error: 'Silakan login dengan akun Google sebelum mengirim bukti pembayaran.',
          });
        }
        linkedEmail = payAuth.subject.toLowerCase();

        // Maksimal 3 kali kirim bukti bayar per 10 menit
        if (!checkRateLimit_('pay:' + linkedEmail, 3, 600)) {
          return jsonResponse_({
            ok: false,
            error: 'Batas kirim bukti tercapai (maks 3x / 10 menit). Silakan tunggu sebentar.',
          });
        }
      }

      var p = body.payment || body;
      var nama = sanitizeText_(p.nama, 100);
      var nim = String(p.nim || '').trim();
      var nominal = Math.round(Number(p.nominal) || 0);
      var kelipatan = Math.max(1, Math.min(100, Math.round(Number(p.kelipatan) || 1)));
      var keterangan = sanitizeText_(p.keterangan, 160) || "Kas Letting TI '26 (" + kelipatan + ' Bulan)';
      var id = p.id ? String(p.id) : 'pay_' + Utilities.getUuid().slice(0, 12);
      var createdAt = p.createdAt || new Date().toISOString();
      var status = p.status || 'pending';
      var userEmail = linkedEmail || (p.userEmail ? String(p.userEmail).toLowerCase() : '');

      if (nama.length < 2 || !isValidNim_(nim) || nominal <= 0 || nominal > 50000000) {
        return jsonResponse_({
          ok: false,
          error: 'Data nama, NIM (6–15 digit angka), atau nominal tidak valid.',
        });
      }

      var buktiUrl = body.buktiBase64
        ? saveBase64ToDrive_(body.buktiBase64, 'bukti-' + nim, body.buktiFilename)
        : String(p.buktiUrl || '');

      if (userEmail) {
        var curUsers = readUsers_(sheets.sUsers);
        for (var k = 0; k < curUsers.length; k++) {
          if (curUsers[k].email === userEmail && !curUsers[k].nim) {
            curUsers[k].nim = nim;
            curUsers[k].updatedAt = new Date().toISOString();
            upsertUserRow_(sheets.sUsers, curUsers[k]);
            break;
          }
        }
      }

      var existingRow = findRowIndexById_(sheets.sMasuk, id);
      var rowValues = [
        id,
        sanitizeSheetCell_(nama),
        sanitizeSheetCell_(nim),
        nominal,
        kelipatan,
        sanitizeSheetCell_(keterangan),
        status,
        buktiUrl,
        sanitizeSheetCell_(p.sessionId || ''),
        createdAt,
        p.verifiedAt || '',
        p.cancelledAt || '',
        sanitizeSheetCell_(userEmail),
      ];

      if (existingRow > 0) {
        sheets.sMasuk.getRange(existingRow, 1, 1, 13).setValues([rowValues]);
      } else {
        sheets.sMasuk.appendRow(rowValues);
      }

      return jsonResponse_({
        ok: true,
        payment: {
          id: id,
          nama: nama,
          nim: nim,
          nominal: nominal,
          kelipatan: kelipatan,
          keterangan: keterangan,
          status: status,
          userEmail: userEmail || undefined,
          createdAt: createdAt,
        },
      });
    }

    if (!isAuthorizedAdminOrWebhook_(body)) {
      return jsonResponse_({ ok: false, error: 'Akses ditolak. Token admin tidak valid.' });
    }

    if (action === 'upsert_user' && body.user) {
      upsertUserRow_(sheets.sUsers, body.user);
      return jsonResponse_({ ok: true });
    }

    if (action === 'update_user_status') {
      var targetEmail = String(body.email || '').trim().toLowerCase();
      var newAccStatus = String(body.accountStatus || '');
      if (['pending', 'verified', 'rejected'].indexOf(newAccStatus) === -1) {
        return jsonResponse_({ ok: false, error: 'Status akun mahasiswa tidak valid.' });
      }
      var uRowIdx = findRowIndexByCol0_(sheets.sUsers, targetEmail);
      if (uRowIdx === -1) {
        return jsonResponse_({ ok: false, error: 'Akun mahasiswa tidak ditemukan.' });
      }
      sheets.sUsers.getRange(uRowIdx, 5).setValue(newAccStatus);
      sheets.sUsers.getRange(uRowIdx, 9).setValue(body.updatedAt || new Date().toISOString());
      return jsonResponse_({ ok: true, email: targetEmail, accountStatus: newAccStatus });
    }

    if (action === 'update_payment_status') {
      var rowIdx = findRowIndexById_(sheets.sMasuk, body.id);
      if (rowIdx === -1) {
        return jsonResponse_({ ok: false, error: 'Data pembayaran tidak ditemukan.' });
      }
      var newStatus = String(body.status || '');
      if (['pending', 'verified', 'cancelled', 'rejected'].indexOf(newStatus) === -1) {
        return jsonResponse_({ ok: false, error: 'Status pembayaran tidak valid.' });
      }
      var verifiedAt = newStatus === 'verified' ? body.verifiedAt || new Date().toISOString() : '';
      var cancelledAt =
        newStatus === 'cancelled' ? body.cancelledAt || new Date().toISOString() : '';

      sheets.sMasuk.getRange(rowIdx, 7).setValue(newStatus);
      sheets.sMasuk.getRange(rowIdx, 11).setValue(verifiedAt);
      sheets.sMasuk.getRange(rowIdx, 12).setValue(cancelledAt);
      return jsonResponse_({ ok: true, id: body.id, status: newStatus });
    }

    if (action === 'delete_payment') {
      var delIdx = findRowIndexById_(sheets.sMasuk, body.id);
      if (delIdx === -1) {
        return jsonResponse_({ ok: false, error: 'Data pembayaran tidak ditemukan.' });
      }
      var buktiLink = sheets.sMasuk.getRange(delIdx, 8).getValue();
      trashDriveFileByUrl_(buktiLink);
      sheets.sMasuk.deleteRow(delIdx);
      return jsonResponse_({ ok: true });
    }

    if (action === 'create_expense') {
      var exp = body.expense || body;
      var expId = exp.id ? String(exp.id) : 'exp_' + Utilities.getUuid().slice(0, 12);
      var keperluan = sanitizeText_(exp.keperluan, 180);
      var expNominal = Math.round(Number(exp.nominal) || 0);
      var tanggal = sanitizeText_(exp.tanggal, 20) || new Date().toISOString().slice(0, 10);
      var expCreatedAt = exp.createdAt || new Date().toISOString();

      if (keperluan.length < 2 || expNominal <= 0) {
        return jsonResponse_({ ok: false, error: 'Data pengeluaran tidak valid.' });
      }

      var notaUrl = body.notaBase64
        ? saveBase64ToDrive_(body.notaBase64, 'nota-' + expId, body.notaFilename)
        : String(exp.notaUrl || '');

      var expRow = findRowIndexById_(sheets.sKeluar, expId);
      var expValues = [
        expId,
        sanitizeSheetCell_(keperluan),
        expNominal,
        tanggal,
        notaUrl,
        expCreatedAt,
      ];
      if (expRow > 0) {
        sheets.sKeluar.getRange(expRow, 1, 1, 6).setValues([expValues]);
      } else {
        sheets.sKeluar.appendRow(expValues);
      }

      return jsonResponse_({
        ok: true,
        expense: {
          id: expId,
          keperluan: keperluan,
          nominal: expNominal,
          tanggal: tanggal,
          notaUrl: notaUrl || undefined,
          createdAt: expCreatedAt,
        },
      });
    }

    if (action === 'delete_expense') {
      var delExpIdx = findRowIndexById_(sheets.sKeluar, body.id);
      if (delExpIdx === -1) {
        return jsonResponse_({ ok: false, error: 'Data pengeluaran tidak ditemukan.' });
      }
      var notaLink = sheets.sKeluar.getRange(delExpIdx, 5).getValue();
      trashDriveFileByUrl_(notaLink);
      sheets.sKeluar.deleteRow(delExpIdx);
      return jsonResponse_({ ok: true });
    }

    if (action === 'update_settings') {
      var newSettings = body.settings || body;
      var newTarif = Math.round(Number(newSettings.tarifDasar) || 0);
      if (newTarif < 1000) {
        return jsonResponse_({ ok: false, error: 'Tarif kas minimal Rp 1.000.' });
      }
      var sRows = sheets.sSettings.getDataRange().getValues();
      var updated = false;
      for (var s = 1; s < sRows.length; s++) {
        if (String(sRows[s][0]) === 'tarifDasar') {
          sheets.sSettings.getRange(s + 1, 2).setValue(String(newTarif));
          updated = true;
          break;
        }
      }
      if (!updated) {
        sheets.sSettings.appendRow(['tarifDasar', String(newTarif)]);
      }
      return jsonResponse_({ ok: true, settings: readSettings_(sheets.sSettings) });
    }

    if (action === 'full_sync') {
      var syncSettings = body.settings || {};
      var syncUsers = body.users || [];
      var syncPayments = body.payments || [];
      var syncExpenses = body.expenses || [];
      var syncLearning = body.learningProgress || [];

      if (syncSettings.tarifDasar) {
        var rowsS = sheets.sSettings.getDataRange().getValues();
        for (var sk = 1; sk < rowsS.length; sk++) {
          if (String(rowsS[sk][0]) === 'tarifDasar') {
            sheets.sSettings.getRange(sk + 1, 2).setValue(String(syncSettings.tarifDasar));
          }
        }
      }

      if (sheets.sUsers.getLastRow() > 1) {
        sheets.sUsers.deleteRows(2, sheets.sUsers.getLastRow() - 1);
      }
      for (var ui2 = 0; ui2 < syncUsers.length; ui2++) {
        upsertUserRow_(sheets.sUsers, syncUsers[ui2]);
      }

      if (sheets.sMasuk.getLastRow() > 1) {
        sheets.sMasuk.deleteRows(2, sheets.sMasuk.getLastRow() - 1);
      }
      for (var pi = 0; pi < syncPayments.length; pi++) {
        var sp = syncPayments[pi];
        sheets.sMasuk.appendRow([
          sp.id,
          sanitizeSheetCell_(sp.nama),
          sanitizeSheetCell_(sp.nim),
          sp.nominal,
          sp.kelipatan || 1,
          sanitizeSheetCell_(sp.keterangan || ''),
          sp.status || 'pending',
          sp.buktiUrl || '',
          sanitizeSheetCell_(sp.sessionId || ''),
          sp.createdAt || '',
          sp.verifiedAt || '',
          sp.cancelledAt || '',
          sanitizeSheetCell_(sp.userEmail || ''),
        ]);
      }

      if (sheets.sKeluar.getLastRow() > 1) {
        sheets.sKeluar.deleteRows(2, sheets.sKeluar.getLastRow() - 1);
      }
      for (var ei = 0; ei < syncExpenses.length; ei++) {
        var se = syncExpenses[ei];
        sheets.sKeluar.appendRow([
          se.id,
          sanitizeSheetCell_(se.keperluan),
          se.nominal,
          se.tanggal,
          se.notaUrl || '',
          se.createdAt || '',
        ]);
      }

      if (sheets.sLearning.getLastRow() > 1) {
        sheets.sLearning.deleteRows(2, sheets.sLearning.getLastRow() - 1);
      }
      for (var lpi = 0; lpi < syncLearning.length; lpi++) {
        var sl = syncLearning[lpi];
        sheets.sLearning.appendRow([
          sl.id,
          sanitizeSheetCell_(sl.email),
          sanitizeSheetCell_(sl.googleName),
          sl.category,
          sl.score || 0,
          sl.accuracy || 0,
          sl.streak || 0,
          JSON.stringify(sl.badges || []),
          sl.tfTrainedSamples !== undefined ? sl.tfTrainedSamples : '',
          sl.tfFinalAccuracy !== undefined ? sl.tfFinalAccuracy : '',
          sl.createdAt || '',
        ]);
      }

      return jsonResponse_({ ok: true });
    }

    return jsonResponse_({ ok: false, error: 'Aksi POST tidak dikenal.' });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}
