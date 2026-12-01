/*****************************************************************
 * ARUNJATI - Manajemen Kos
 * Backend Google Apps Script (Web App) - satu file Code.gs
 *
 * Catatan keamanan:
 * - Fungsi pembantu internal memakai akhiran "_" sehingga TIDAK
 *   dapat dipanggil dari browser lewat google.script.run.
 * - Semua fungsi data memvalidasi token sesi.
 *****************************************************************/

// ================================================================
// KONSTANTA
// ================================================================
var APP_DEFAULT_NAME = 'ARUNJATI';
// ID database ARUNJATI. Script Properties tetap diprioritaskan jika diisi.
var FALLBACK_SPREADSHEET_ID = '';
var TIMEZONE = 'Asia/Jakarta';
var SESSION_TTL = 21600;            // 6 jam (maksimum CacheService)
var MAX_FILE_BYTES = 3 * 1024 * 1024; // 3 MB
var HASH_ITERATIONS = 200;
var MAX_LOGIN_FAIL = 5;
var LOGIN_LOCK_SECONDS = 900;
var MAX_BACKUP_FILES = 10;
var DEFAULT_REMINDER_DAYS = 7;
var MSG_SESSION = 'Sesi berakhir. Silakan login kembali.';

var SHEET_ORDER = ['KOS', 'KAMAR', 'PENGHUNI', 'PEMBAYARAN', 'PEMASUKAN', 'PENGELUARAN', 'KATEGORI', 'SETTINGS', 'LOG_AKTIVITAS', 'RIWAYAT_PINDAH'];

var SHEET_DEFS = {
  KOS: ['id', 'namaKos', 'alamat', 'nomorKontak', 'catatan', 'status', 'createdAt', 'updatedAt'],
  KAMAR: ['id', 'kosId', 'nomorKamar', 'hargaHarian', 'hargaMingguan', 'hargaBulanan', 'status', 'catatan', 'createdAt', 'updatedAt'],
  PENGHUNI: ['id', 'kosId', 'kamarId', 'nama', 'nomorHp', 'alamat', 'namaKontakDarurat', 'nomorKontakDarurat', 'tanggalMasuk', 'tanggalKeluar', 'status', 'catatan', 'ktpFileId', 'ktpFileName', 'customHarga', 'customSatuan', 'createdAt', 'updatedAt'],
  PEMBAYARAN: ['id', 'kosId', 'kamarId', 'penghuniId', 'tanggalPembayaran', 'jenisPembayaran', 'satuanSewa', 'durasi', 'tanggalMulai', 'tanggalBerakhir', 'hargaDasar', 'diskon', 'total', 'nominalDibayar', 'sisaPembayaran', 'parentPembayaranId', 'jenisTransaksi', 'metodePembayaran', 'statusPembayaran', 'catatan', 'createdAt', 'updatedAt'],
  PEMASUKAN: ['id', 'kosId', 'pembayaranId', 'tanggal', 'kategori', 'keterangan', 'nominal', 'metodePembayaran', 'catatan', 'createdAt', 'updatedAt'],
  PENGELUARAN: ['id', 'kosId', 'tanggal', 'kategori', 'keterangan', 'nominal', 'metodePembayaran', 'catatan', 'buktiFileId', 'buktiFileName', 'createdAt', 'updatedAt'],
  KATEGORI: ['id', 'kosId', 'jenis', 'namaKategori', 'status', 'createdAt', 'updatedAt'],
  SETTINGS: ['key', 'value', 'updatedAt'],
  LOG_AKTIVITAS: ['id', 'action', 'module', 'recordId', 'description', 'createdAt'],
  RIWAYAT_PINDAH: ['id', 'penghuniId', 'namaPenghuni', 'kosLamaId', 'namaKosLama', 'kamarLamaId', 'nomorKamarLama', 'kosBaruId', 'namaKosBaru', 'kamarBaruId', 'nomorKamarBaru', 'tanggalPindah', 'tanggalBerakhir', 'alasan', 'catatan', 'createdAt']
};

// ================================================================
// MIGRASI DATA KOSMAN LAMA
// ================================================================
// Kosman lama memakai kolom seperti kamar_id, penghuni_id, dan
// harga_sewa. ARUNJATI memakai skema relasional yang lebih lengkap.
// Migrasi ini bersifat satu kali, idempoten, dan tidak menghapus kolom
// lama sehingga data asli tetap dapat diperiksa di Spreadsheet.
function mapLegacyStatus_(value, type) {
  var s = up_(value);
  if (type === 'room') {
    if (s === 'TERISI' || s === 'DIHUNI') { return 'DIHUNI'; }
    if (s === 'PERBAIKAN') { return 'PERBAIKAN'; }
    if (s === 'TIDAK_TERSEDIA' || s === 'NONAKTIF') { return 'TIDAK_TERSEDIA'; }
    return 'KOSONG';
  }
  if (type === 'resident') {
    return (s === 'AKTIF') ? 'AKTIF' : 'KELUAR';
  }
  if (type === 'payment') {
    return (s === 'LUNAS') ? 'LUNAS' : 'BELUM_LUNAS';
  }
  return s;
}

function legacyDateOrBlank_(value) {
  try { return optDate_(value); } catch (e) { return ''; }
}

function legacyMoneyOrBlank_(value) {
  if (value === '' || value === null || value === undefined) { return ''; }
  try { return optMoney_(value, 'Nominal'); } catch (e) { return ''; }
}

function hasLegacyKosmanSchema_() {
  // Jangan membuat data 'Kosman Lama' pada database ARUNJATI baru.
  // Migrasi hanya boleh berjalan jika benar-benar ada header/struktur legacy.
  var legacyHeaders = {
    KAMAR: ['kamar_id', 'nomor_kamar', 'harga_sewa'],
    PENGHUNI: ['penghuni_id', 'kamar_id', 'no_hp', 'tanggal_masuk'],
    PEMBAYARAN: ['pembayaran_id', 'penghuni_id', 'kamar_id', 'tanggal_bayar', 'total_nominal'],
    PENGELUARAN: ['pengeluaran_id']
  };
  var names = Object.keys(legacyHeaders);
  for (var i = 0; i < names.length; i++) {
    var sh = getSpreadsheet_().getSheetByName(names[i]);
    if (!sh) { continue; }
    var headers = getHeaders_(sh);
    for (var j = 0; j < legacyHeaders[names[i]].length; j++) {
      if (headers.indexOf(legacyHeaders[names[i]][j]) >= 0) { return true; }
    }
  }
  return false;
}

function migrateLegacyKosmanData_() {
  var props = getProps_();
  if (props.getProperty('KOSMAN_MIGRATION_V1') === 'DONE') {
    return { skipped: true, reason: 'already_migrated' };
  }
  if (!hasLegacyKosmanSchema_()) {
    props.setProperty('KOSMAN_MIGRATION_V1', 'SKIPPED_NO_LEGACY');
    return { skipped: true, reason: 'no_legacy_schema' };
  }

  var kosRows = readRows_('KOS');
  var kosId;
  if (kosRows.length) {
    kosId = kosRows[0].id || newId_('KOS');
  } else {
    kosId = 'KOS-LEGACY';
    var ts = now_();
    appendRow_('KOS', {
      id: kosId,
      namaKos: 'Kosman Lama',
      alamat: '',
      nomorKontak: '',
      catatan: 'Kos dibuat otomatis saat migrasi data Kosman.',
      status: 'AKTIF',
      createdAt: ts,
      updatedAt: ts
    });
  }

  var kamarRows = readRows_('KAMAR');
  var kamarMap = {};
  var kamarAdded = 0;
  for (var i = 0; i < kamarRows.length; i++) {
    var oldRoomId = str_(kamarRows[i].kamar_id);
    if (!oldRoomId || str_(kamarRows[i].id)) { continue; }
    var newRoomId = newId_('KMR');
    kamarMap[oldRoomId] = newRoomId;
    appendRow_('KAMAR', {
      id: newRoomId,
      kosId: kosId,
      nomorKamar: str_(kamarRows[i].nomor_kamar) || oldRoomId,
      hargaHarian: '',
      hargaMingguan: '',
      hargaBulanan: legacyMoneyOrBlank_(kamarRows[i].harga_sewa),
      status: mapLegacyStatus_(kamarRows[i].status, 'room'),
      catatan: str_(kamarRows[i].catatan),
      createdAt: now_(),
      updatedAt: now_()
    });
    kamarAdded++;
  }

  var penghuniRows = readRows_('PENGHUNI');
  var penghuniMap = {};
  var penghuniAdded = 0;
  for (var j = 0; j < penghuniRows.length; j++) {
    var oldResidentId = str_(penghuniRows[j].penghuni_id);
    if (!oldResidentId || str_(penghuniRows[j].id)) { continue; }
    var roomId = kamarMap[str_(penghuniRows[j].kamar_id)] || str_(penghuniRows[j].kamar_id);
    var residentId = newId_('PNG');
    penghuniMap[oldResidentId] = residentId;
    appendRow_('PENGHUNI', {
      id: residentId,
      kosId: kosId,
      kamarId: roomId,
      nama: txt_(penghuniRows[j].nama, 'Nama penghuni', 100),
      nomorHp: str_(penghuniRows[j].no_hp),
      alamat: '',
      namaKontakDarurat: '',
      nomorKontakDarurat: '',
      tanggalMasuk: legacyDateOrBlank_(penghuniRows[j].tanggal_masuk),
      tanggalKeluar: '',
      status: mapLegacyStatus_(penghuniRows[j].status, 'resident'),
      catatan: '',
      ktpFileId: '',
      ktpFileName: '',
      createdAt: now_(),
      updatedAt: now_()
    });
    penghuniAdded++;
  }

  var payRows = readRows_('PEMBAYARAN');
  var payAdded = 0;
  for (var p = 0; p < payRows.length; p++) {
    var oldPayId = str_(payRows[p].pembayaran_id);
    if (!oldPayId || str_(payRows[p].id)) { continue; }
    var tenantId = penghuniMap[str_(payRows[p].penghuni_id)] || str_(payRows[p].penghuni_id);
    var mappedRoom = kamarMap[str_(payRows[p].kamar_id)] || str_(payRows[p].kamar_id);
    var start = legacyDateOrBlank_(payRows[p].tanggal_mulai);
    var end = legacyDateOrBlank_(payRows[p].tanggal_akhir);
    var duration = parseNumber_(payRows[p].durasi_bulan);
    var monthly = legacyMoneyOrBlank_(payRows[p].harga_per_bulan);
    var total = legacyMoneyOrBlank_(payRows[p].total_nominal);
    if (total === '' || total === null) { total = legacyMoneyOrBlank_(payRows[p].nominal); }
    appendRow_('PEMBAYARAN', {
      id: newId_('PAY'),
      kosId: kosId,
      kamarId: mappedRoom,
      penghuniId: tenantId,
      tanggalPembayaran: legacyDateOrBlank_(payRows[p].tanggal_bayar),
      jenisPembayaran: 'STANDAR',
      satuanSewa: 'BULANAN',
      durasi: (!isNaN(duration) && duration > 0) ? duration : 1,
      tanggalMulai: start,
      tanggalBerakhir: end,
      hargaDasar: monthly || total || 0,
      diskon: 0,
      total: total || 0,
      metodePembayaran: up_(payRows[p].metode) || 'LAINNYA',
      statusPembayaran: mapLegacyStatus_(payRows[p].status, 'payment'),
      catatan: 'Migrasi dari pembayaran Kosman ' + oldPayId,
      createdAt: now_(),
      updatedAt: now_()
    });
    payAdded++;
  }

  var expenseRows = readRows_('PENGELUARAN');
  var expenseAdded = 0;
  for (var e = 0; e < expenseRows.length; e++) {
    var oldExpenseId = str_(expenseRows[e].pengeluaran_id);
    if (!oldExpenseId || str_(expenseRows[e].id)) { continue; }
    appendRow_('PENGELUARAN', {
      id: newId_('EXP'),
      kosId: kosId,
      tanggal: legacyDateOrBlank_(expenseRows[e].tanggal),
      kategori: up_(expenseRows[e].kategori) || 'LAINNYA',
      keterangan: str_(expenseRows[e].keterangan),
      nominal: legacyMoneyOrBlank_(expenseRows[e].nominal) || 0,
      metodePembayaran: 'TUNAI',
      catatan: str_(expenseRows[e].catatan),
      buktiFileId: '',
      buktiFileName: '',
      createdAt: now_(),
      updatedAt: now_()
    });
    expenseAdded++;
  }

  props.setProperty('KOSMAN_MIGRATION_V1', 'DONE');
  return { kosId: kosId, kamarAdded: kamarAdded, penghuniAdded: penghuniAdded, pembayaranAdded: payAdded, pengeluaranAdded: expenseAdded };
}

function ensureNoPaymentOverlap_(rows, candidate, excludeId) {
  var start = str_(candidate.tanggalMulai);
  var end = str_(candidate.tanggalBerakhir);
  if (!isYmd_(start) || !isYmd_(end)) { return; }
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    if (str_(r.id) === str_(excludeId) || str_(r.penghuniId) !== str_(candidate.penghuniId)) { continue; }
    if (up_(r.statusPembayaran) === 'DIBATALKAN' || up_(r.jenisTransaksi) === 'PELUNASAN_DP') { continue; }
    var oldStart = str_(r.tanggalMulai);
    var oldEnd = str_(r.tanggalBerakhir);
    if (!isYmd_(oldStart) || !isYmd_(oldEnd)) { continue; }
    if (start <= oldEnd && end >= oldStart) {
      throw new Error('Masa sewa bertabrakan dengan pembayaran lain pada periode ' + oldStart + ' sampai ' + oldEnd + '.');
    }
  }
}

function cekKesiapanArunjati_() {
  try {
    var ss = getSpreadsheet_();
    var hasil = [];
    for (var i = 0; i < SHEET_ORDER.length; i++) {
      var sh = ss.getSheetByName(SHEET_ORDER[i]);
      hasil.push({ sheet: SHEET_ORDER[i], ada: !!sh, headers: sh ? getHeaders_(sh) : [] });
    }
    return ok_('Pemeriksaan database selesai.', { spreadsheetId: ss.getId(), spreadsheetUrl: ss.getUrl(), sheets: hasil });
  } catch (e) {
    return fail_(errMsg_(e));
  }
}

function migrasiKosmanKeArunjati_() {
  try {
    return withLock_(function () {
      ssCache_ = null;
      resetDataCache_();
      return ok_('Migrasi data Kosman selesai.', migrateLegacyKosmanData_());
    });
  } catch (e) {
    return fail_(errMsg_(e));
  }
}

// Kolom angka. Kolom lain diformat sebagai teks agar aman (nol di depan, rumus, dsb).
var NUMERIC_COLS = ['hargaHarian', 'hargaMingguan', 'hargaBulanan', 'customHarga', 'durasi', 'hargaDasar', 'diskon', 'total', 'nominal'];

var KAMAR_STATUS = ['KOSONG', 'DIHUNI', 'SEGERA_JATUH_TEMPO', 'TERLAMBAT', 'PERBAIKAN', 'TIDAK_TERSEDIA'];
var KAMAR_MANUAL = ['PERBAIKAN', 'TIDAK_TERSEDIA'];
var KOS_STATUS = ['AKTIF', 'NONAKTIF'];
var PENGHUNI_STATUS = ['AKTIF', 'KELUAR', 'ARSIP'];
var JENIS_PEMBAYARAN = ['STANDAR', 'CUSTOM', 'TENTATIF']; // TENTATIF dipertahankan untuk membaca transaksi lama.
var SATUAN_SEWA = ['HARIAN', 'MINGGUAN', 'BULANAN'];
var STATUS_PEMBAYARAN = ['LUNAS', 'DP', 'BELUM_LUNAS', 'DIBATALKAN'];
var METODE_PEMBAYARAN = ['TUNAI', 'TRANSFER', 'QRIS', 'EWALLET', 'LAINNYA'];
var JENIS_KATEGORI = ['PEMASUKAN', 'PENGELUARAN'];
var KATEGORI_PEMASUKAN_MANUAL = ['DEPOSIT', 'DENDA', 'LISTRIK', 'AIR', 'BIAYA_TAMBAHAN', 'LAINNYA'];
var KATEGORI_PENGELUARAN_DEFAULT = ['LISTRIK', 'AIR', 'INTERNET', 'PERAWATAN', 'KEBERSIHAN', 'GAJI', 'PAJAK', 'LAINNYA'];
var HARGA_FIELD = { HARIAN: 'hargaHarian', MINGGUAN: 'hargaMingguan', BULANAN: 'hargaBulanan' };
var SETTINGS_ALLOWED = ['appName', 'namaPemilik', 'nomorKontak', 'alamatUsaha', 'reminderHari', 'footerLaporan'];
var KTP_MIME = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
var JENIS_LAPORAN = ['kos', 'kamar', 'penghuni', 'pembayaran', 'audit_pembayaran', 'masa_sewa', 'pemasukan', 'pengeluaran', 'kamar_kosong', 'jatuh_tempo', 'penghuni_terlambat', 'penghuni_menunggak', 'pendapatan_bersih'];
var LAPORAN_JUDUL = {
  kos: 'Laporan Kos',
  kamar: 'Laporan Kamar',
  penghuni: 'Laporan Penghuni',
  pembayaran: 'Laporan Pembayaran',
  audit_pembayaran: 'Audit Pembayaran dan Pemasukan',
  masa_sewa: 'Laporan Masa Sewa',
  pemasukan: 'Laporan Pemasukan',
  pengeluaran: 'Laporan Pengeluaran',
  pendapatan_bersih: 'Laporan Pendapatan Bersih',
  kamar_kosong: 'Laporan Kamar Kosong',
  jatuh_tempo: 'Laporan Jatuh Tempo',
  penghuni_terlambat: 'Laporan Penghuni Terlambat',
  penghuni_menunggak: 'Laporan Penghuni Menunggak'
};
var BULAN_SINGKAT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

var ssCache_ = null;
// Hanya selama satu eksekusi. Tidak memakai cache lintas permintaan
// agar data yang diubah langsung di Spreadsheet tetap terbaca berikutnya.
var sheetCache_ = {};
var headerCache_ = {};
var rowsCache_ = {};
var sheetDirty_ = false;

function resetDataCache_() {
  sheetCache_ = {};
  headerCache_ = {};
  rowsCache_ = {};
}

function cloneRows_(rows) {
  return rows.map(function (row) {
    var copy = {};
    Object.keys(row).forEach(function (key) { copy[key] = row[key]; });
    return copy;
  });
}

function rowFormats_(headers) {
  return headers.map(function (header) {
    return NUMERIC_COLS.indexOf(header) >= 0 ? '0.##' : '@';
  });
}

// ================================================================
// KONFIGURASI, LOCK, GUARD
// ================================================================
function getProps_() {
  return PropertiesService.getScriptProperties();
}

function getAppName_() {
  return getProps_().getProperty('APP_NAME') || APP_DEFAULT_NAME;
}

function normalizeSpreadsheetId_(value) {
  var raw = str_(value);
  if (!raw) { throw new Error('ID Spreadsheet belum diisi.'); }
  var match = raw.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (match) { raw = match[1]; }
  raw = raw.split('?')[0].split('#')[0].split('/')[0].trim();
  if (!/^[a-zA-Z0-9_-]{20,}$/.test(raw)) {
    throw new Error('Format Spreadsheet ID tidak valid. Tempel ID atau URL Spreadsheet yang benar.');
  }
  return raw;
}

function getSpreadsheet_() {
  if (ssCache_) { return ssCache_; }
  var configured = getProps_().getProperty('SPREADSHEET_ID');
  var id = normalizeSpreadsheetId_(configured || FALLBACK_SPREADSHEET_ID);
  try {
    ssCache_ = SpreadsheetApp.openById(id);
    // Simpan ID murni agar konfigurasi berikutnya konsisten.
    if (configured !== id) { getProps_().setProperty('SPREADSHEET_ID', id); }
  } catch (e) {
    throw new Error('Spreadsheet tidak dapat dibuka. Pastikan akun Apps Script memiliki akses Editor ke Spreadsheet tersebut. (' + e.message + ')');
  }
  return ssCache_;
}

function setSpreadsheetId_(value) {
  try {
    var id = normalizeSpreadsheetId_(value || FALLBACK_SPREADSHEET_ID);
    getProps_().setProperty('SPREADSHEET_ID', id);
    ssCache_ = null;
    resetDataCache_();
    var ss = SpreadsheetApp.openById(id);
    return ok_('SPREADSHEET_ID berhasil disimpan dan koneksi berhasil.', {
      id: id,
      nama: ss.getName(),
      url: ss.getUrl()
    });
  } catch (e) {
    return fail_(errMsg_(e));
  }
}

function testSpreadsheetConnection_() {
  try {
    ssCache_ = null;
    resetDataCache_();
    var ss = getSpreadsheet_();
    return ok_('Koneksi Spreadsheet berhasil.', {
      id: ss.getId(),
      nama: ss.getName(),
      url: ss.getUrl()
    });
  } catch (e) {
    return fail_(errMsg_(e));
  }
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);
  } catch (e) {
    throw new Error('Sistem sedang sibuk. Silakan coba lagi beberapa saat.');
  }
  // Hapus pembacaan sebelum lock: transaksi harus melihat data terbaru.
  resetDataCache_();
  try {
    return fn();
  } finally {
    try {
      if (sheetDirty_) { SpreadsheetApp.flush(); sheetDirty_ = false; }
    } finally {
      lock.releaseLock();
    }
  }
}

function guard_(token, fn) {
  try {
    if (!checkToken_(token)) { return fail_(MSG_SESSION); }
    return fn();
  } catch (e) {
    return fail_(errMsg_(e));
  }
}

function guardWrite_(token, fn) {
  return guard_(token, function () {
    return withLock_(fn);
  });
}

// ================================================================
// AKSES SHEET (berdasarkan header, bukan posisi kolom)
// ================================================================
function getSheet_(name) {
  if (has_(sheetCache_, name)) { return sheetCache_[name]; }
  var ss = getSpreadsheet_();
  var sh = ss.getSheetByName(name);
  if (!sh) {
    if (!SHEET_DEFS[name]) { throw new Error('Nama sheet tidak dikenal: ' + name); }
    sh = ss.insertSheet(name);
  }
  // Periksa header sekali per sheet dalam eksekusi; format hanya jika
  // skema berubah. CRUD tidak memformat ulang seluruh kolom.
  if (SHEET_DEFS[name]) { ensureHeaders_(sh, SHEET_DEFS[name], false); }
  sheetCache_[name] = sh;
  return sh;
}

function getHeaders_(sh) {
  var name = sh.getName();
  if (has_(headerCache_, name)) { return headerCache_[name].slice(); }
  var lc = sh.getLastColumn();
  var raw = lc > 0 ? sh.getRange(1, 1, 1, lc).getValues()[0] : [];
  var headers = raw.map(function (value) { return str_(value); });
  headerCache_[name] = headers;
  return headers.slice();
}

function cell_(v) {
  if (v === null || v === undefined) { return ''; }
  if (Object.prototype.toString.call(v) === '[object Date]') { return normDate_(v); }
  if (typeof v === 'string') { return v.trim(); }
  return v;
}

function readRows_(name) {
  if (has_(rowsCache_, name)) { return cloneRows_(rowsCache_[name]); }
  var sh = getSheet_(name);
  var headers = getHeaders_(sh);
  var lr = sh.getLastRow();
  var rows = [];
  if (lr >= 2 && headers.length > 0) {
    var values = sh.getRange(2, 1, lr - 1, headers.length).getValues();
    for (var i = 0; i < values.length; i++) {
      var obj = { _row: i + 2 };
      var hasData = false;
      for (var j = 0; j < headers.length; j++) {
        if (!headers[j]) { continue; }
        var value = cell_(values[i][j]);
        if (value !== '') { hasData = true; }
        obj[headers[j]] = value;
      }
      if (hasData) { rows.push(obj); }
    }
  }
  rowsCache_[name] = rows;
  // Salinan mencegah filter/sort/perubahan objek mengotori cache sumber.
  return cloneRows_(rows);
}

function appendRow_(name, obj) {
  var sh = getSheet_(name);
  var headers = getHeaders_(sh);
  var row = headers.map(function (header) {
    var value = header && has_(obj, header) ? obj[header] : '';
    return value === null || value === undefined ? '' : value;
  });
  var target = Math.max(sh.getLastRow(), 1) + 1;
  var maxRows = sh.getMaxRows();
  if (target > maxRows) { sh.insertRowsAfter(maxRows, 100); }
  var range = sh.getRange(target, 1, 1, row.length);
  // Format hanya baris yang ditulis, termasuk baris tambahan baru.
  range.setNumberFormats([rowFormats_(headers)]);
  range.setValues([row]);
  sheetDirty_ = true;
  delete rowsCache_[name];
}

function updateRow_(name, rowNum, obj) {
  var sh = getSheet_(name);
  var headers = getHeaders_(sh);
  var range = sh.getRange(rowNum, 1, 1, headers.length);
  var vals = range.getValues()[0];
  for (var j = 0; j < headers.length; j++) {
    var h = headers[j];
    if (h && h.charAt(0) !== '_' && has_(obj, h)) {
      var value = obj[h];
      vals[j] = value === null || value === undefined ? '' : value;
    }
  }
  range.setNumberFormats([rowFormats_(headers)]);
  range.setValues([vals]);
  sheetDirty_ = true;
  delete rowsCache_[name];
}

function deleteRow_(name, rowNum) {
  getSheet_(name).deleteRow(rowNum);
  sheetDirty_ = true;
  // Nomor baris bergeser setelah penghapusan: baca kembali tabel ini.
  delete rowsCache_[name];
}

function logActivity_(action, module, recordId, description) {
  try {
    appendRow_('LOG_AKTIVITAS', {
      id: newId_('LOG'),
      action: action,
      module: module,
      recordId: recordId || '',
      description: description || '',
      createdAt: now_()
    });
  } catch (e) { }
}

function safeLog_(action, module, recordId, description) {
  try {
    withLock_(function () { logActivity_(action, module, recordId, description); return true; });
  } catch (e) { }
}

// ================================================================
// SETUP DATABASE
// ================================================================
function ensureHeaders_(sh, headers, forceFormat) {
  var name = sh.getName();
  var existing = getHeaders_(sh);
  var allBlank = existing.every(function (header) { return !header; });
  var changed = false;
  var finalHeaders;
  if (allBlank) {
    finalHeaders = headers.slice();
    if (sh.getMaxColumns() < headers.length) {
      sh.insertColumnsAfter(sh.getMaxColumns(), headers.length - sh.getMaxColumns());
    }
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    changed = true;
  } else {
    var missing = headers.filter(function (header) { return existing.indexOf(header) < 0; });
    finalHeaders = existing.concat(missing);
    if (missing.length > 0) {
      if (sh.getMaxColumns() < finalHeaders.length) {
        sh.insertColumnsAfter(sh.getMaxColumns(), finalHeaders.length - sh.getMaxColumns());
      }
      sh.getRange(1, existing.length + 1, 1, missing.length).setValues([missing]);
      changed = true;
    }
  }
  headerCache_[name] = finalHeaders.slice();
  if (changed) { delete rowsCache_[name]; sheetDirty_ = true; }
  if (!changed && !forceFormat) { return; }
  sh.getRange(1, 1, 1, finalHeaders.length).setFontWeight('bold').setBackground('#e8eef7');
  sh.setFrozenRows(1);
  // Format seluruh kolom hanya pada setupDatabase_() atau perubahan skema.
  var textRanges = [];
  var maxRows = sh.getMaxRows();
  for (var c = 0; c < finalHeaders.length; c++) {
    if (finalHeaders[c] && NUMERIC_COLS.indexOf(finalHeaders[c]) < 0) {
      textRanges.push(sh.getRange(1, c + 1, maxRows, 1).getA1Notation());
    }
  }
  if (textRanges.length) { sh.getRangeList(textRanges).setNumberFormat('@'); }
  sheetDirty_ = true;
}

function setupDatabase_() {
  try {
    return withLock_(function () {
      var props = getProps_();
      ssCache_ = null;
      resetDataCache_();
      var ss = getSpreadsheet_();
      var created = [];
      for (var i = 0; i < SHEET_ORDER.length; i++) {
        var name = SHEET_ORDER[i];
        var sh = ss.getSheetByName(name);
        if (!sh) { sh = ss.insertSheet(name); created.push(name); }
        ensureHeaders_(sh, SHEET_DEFS[name], true);
      }

      // Jika spreadsheet sebelumnya dipakai oleh KOSMAN, pindahkan data
      // lama ke kolom ARUNJATI setelah seluruh header modern tersedia.
      var migrasi = migrateLegacyKosmanData_();

      if (!props.getProperty('APP_NAME')) { props.setProperty('APP_NAME', APP_DEFAULT_NAME); }
      if (!props.getProperty('SESSION_VERSION')) { props.setProperty('SESSION_VERSION', '1'); }

      var folderId = props.getProperty('DRIVE_FOLDER_ID');
      var folderOk = false;
      if (folderId) {
        try { DriveApp.getFolderById(folderId); folderOk = true; } catch (e1) { folderOk = false; }
      }
      if (!folderOk) {
        folderId = DriveApp.createFolder('ARUNJATI_DATA').getId();
        props.setProperty('DRIVE_FOLDER_ID', folderId);
      }

      // pengaturan awal (hanya yang belum ada)
      var settings = readRows_('SETTINGS');
      var have = indexBy_(settings, 'key');
      var defaults = [
        ['appName', getAppName_()],
        ['reminderHari', String(DEFAULT_REMINDER_DAYS)],
        ['namaPemilik', ''],
        ['nomorKontak', ''],
        ['alamatUsaha', ''],
        ['footerLaporan', '']
      ];
      for (var d = 0; d < defaults.length; d++) {
        if (!has_(have, defaults[d][0])) {
          appendRow_('SETTINGS', { key: defaults[d][0], value: defaults[d][1], updatedAt: now_() });
        }
      }

      // kategori awal (hanya jika sheet KATEGORI masih kosong)
      var kat = readRows_('KATEGORI');
      if (kat.length === 0) {
        var ts = now_();
        appendRow_('KATEGORI', { id: newId_('KAT'), kosId: '', jenis: 'PEMASUKAN', namaKategori: 'SEWA', status: 'AKTIF', createdAt: ts, updatedAt: ts });
        var k;
        for (k = 0; k < KATEGORI_PEMASUKAN_MANUAL.length; k++) {
          appendRow_('KATEGORI', { id: newId_('KAT'), kosId: '', jenis: 'PEMASUKAN', namaKategori: KATEGORI_PEMASUKAN_MANUAL[k], status: 'AKTIF', createdAt: ts, updatedAt: ts });
        }
        for (k = 0; k < KATEGORI_PENGELUARAN_DEFAULT.length; k++) {
          appendRow_('KATEGORI', { id: newId_('KAT'), kosId: '', jenis: 'PENGELUARAN', namaKategori: KATEGORI_PENGELUARAN_DEFAULT[k], status: 'AKTIF', createdAt: ts, updatedAt: ts });
        }
      }

      logActivity_('SETUP', 'SYSTEM', '', 'Setup database dijalankan');
      var result = {
        sheetBaru: created,
        driveFolderId: folderId,
        spreadsheetUrl: ss.getUrl(),
        migrasiKosman: migrasi,
        securityKeyDiinisialisasi: !!props.getProperty('SECURITY_KEY_HASH')
      };
      Logger.log('Setup database selesai: ' + JSON.stringify(result));
      return ok_('Setup database selesai.', result);
    });
  } catch (e) {
    Logger.log('Setup database gagal: ' + errMsg_(e));
    return fail_(errMsg_(e));
  }
}

// Jalankan dari editor setelah mengatur INITIAL_SECURITY_KEY di Script Properties.
function jalankanInisialisasiKey_() {
  var KEY_AWAL = getProps_().getProperty('INITIAL_SECURITY_KEY') || '';
  if (KEY_AWAL.length < 16) {
    var msg = 'Atur INITIAL_SECURITY_KEY di Script Properties (minimal 16 karakter).';
    Logger.log(msg);
    return fail_(msg);
  }
  var res = initializeSecurityKey_(KEY_AWAL);
  if (res.success) { getProps_().deleteProperty('INITIAL_SECURITY_KEY'); }
  Logger.log(res.message);
  return res;
}

// ================================================================
