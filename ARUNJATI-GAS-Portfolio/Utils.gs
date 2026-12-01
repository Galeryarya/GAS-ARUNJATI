// ================================================================
// HELPER RESPON
// ================================================================
function ok_(message, data) {
  return { success: true, message: message || 'Berhasil', data: (data === undefined ? {} : data) };
}

function fail_(message) {
  return { success: false, message: message || 'Terjadi kesalahan', data: null };
}

function errMsg_(e) {
  if (e && e.message) { return String(e.message); }
  return 'Terjadi kesalahan: ' + String(e);
}

function clean_(res) {
  try {
    return JSON.parse(JSON.stringify(res));
  } catch (e) {
    return fail_('Gagal memproses respons.');
  }
}

// ================================================================
// HELPER UMUM
// ================================================================
function str_(v) {
  return (v === null || v === undefined) ? '' : String(v).trim();
}

function up_(v) {
  return str_(v).toUpperCase();
}

function has_(o, k) {
  return o !== null && o !== undefined && Object.prototype.hasOwnProperty.call(o, k);
}

function inList_(v, list) {
  return list.indexOf(v) >= 0;
}

function reqStr_(v, label) {
  var s = str_(v);
  if (!s) { throw new Error(label + ' wajib diisi.'); }
  return s;
}

function txt_(v, label, max) {
  var s = str_(v);
  if (s.length > max) { throw new Error(label + ' terlalu panjang (maksimal ' + max + ' karakter).'); }
  return s;
}

function parseNumber_(v) {
  if (typeof v === 'number') { return isFinite(v) ? v : NaN; }
  var s = str_(v).replace(/rp/ig, '').replace(/\s/g, '');
  if (!s) { return NaN; }
  if (/^-?\d+$/.test(s)) { return parseInt(s, 10); }
  if (s.indexOf(',') >= 0 && s.indexOf('.') >= 0) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (s.indexOf(',') >= 0) {
    s = s.replace(',', '.');
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, '');
  }
  if (!/^-?\d+(\.\d+)?$/.test(s)) { return NaN; }
  return parseFloat(s);
}

function optMoney_(v, label) {
  if (v === null || v === undefined || str_(v) === '') { return ''; }
  var n = parseNumber_(v);
  if (isNaN(n) || n < 0 || n > 1000000000000) { throw new Error(label + ' harus berupa angka tidak negatif.'); }
  return Math.round(n * 100) / 100;
}

function reqMoney_(v, label, mustPositive) {
  var n = parseNumber_(v);
  if (isNaN(n)) { throw new Error(label + ' harus berupa angka.'); }
  if (n < 0 || n > 1000000000000) { throw new Error(label + ' tidak valid.'); }
  if (mustPositive && n === 0) { throw new Error(label + ' harus lebih dari 0.'); }
  return Math.round(n * 100) / 100;
}

function numOrBlank_(v) {
  if (v === '' || v === null || v === undefined) { return ''; }
  var n = Number(v);
  return isNaN(n) ? '' : n;
}

function newId_(prefix) {
  return prefix + '-' + Utilities.getUuid().replace(/-/g, '').substring(0, 12).toUpperCase();
}

function formatTanggalTampil_(v) {
  var s = normDate_(v);
  if (!s || !isYmd_(s)) { return v || ''; }
  return s.substring(8, 10) + '-' + s.substring(5, 7) + '-' + s.substring(0, 4);
}
function normalisasiTanggalInput_(v) {
  if (v === null || v === undefined || String(v).trim() === '') { return ''; }
  var s = String(v).trim().replace(/\//g, '-');
  var m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(s);
  if (m) { return m[3] + '-' + m[2] + '-' + m[1]; }
  return s;
}
function validasiTanggalIndonesia_(v, label, wajib) {
  var s = normalisasiTanggalInput_(v);
  if (!s) { if (wajib) { throw new Error((label || 'Tanggal') + ' wajib diisi.'); } return ''; }
  if (!isYmd_(s)) { throw new Error((label || 'Tanggal') + ' tidak valid. Gunakan DD-MM-YYYY.'); }
  return s;
}
function formatTanggalTampil(v) { return formatTanggalTampil_(v); }
function normalisasiTanggalInput(v) { return normalisasiTanggalInput_(v); }
function validasiTanggalIndonesia(v) { return validasiTanggalIndonesia_(v, 'Tanggal', true); }
function pub_(row) {
  var o = {};
  var dateKeys = {tanggalMasuk:1,tanggalKeluar:1,tanggalPembayaran:1,tanggalMulai:1,tanggalBerakhir:1,tanggal:1,tanggalPindah:1,createdAt:1,updatedAt:1};
  for (var k in row) {
    if (Object.prototype.hasOwnProperty.call(row, k) && k.charAt(0) !== '_') {
      o[k] = dateKeys[k] ? formatTanggalTampil_(row[k]) : row[k];
    }
  }
  return o;
}

function indexBy_(rows, key) {
  var map = {};
  for (var i = 0; i < rows.length; i++) {
    var k = str_(rows[i][key]);
    if (k && !has_(map, k)) { map[k] = rows[i]; }
  }
  return map;
}

function findById_(rows, id) {
  var s = str_(id);
  if (!s) { return null; }
  for (var i = 0; i < rows.length; i++) {
    if (str_(rows[i].id) === s) { return rows[i]; }
  }
  return null;
}

function pick_(data, key, existing) {
  if (has_(data, key)) { return data[key]; }
  return existing ? existing[key] : '';
}

function naturalCmp_(a, b) {
  var x = str_(a), y = str_(b);
  var nx = parseFloat(x), ny = parseFloat(y);
  if (!isNaN(nx) && !isNaN(ny) && String(nx) === x && String(ny) === y) { return nx - ny; }
  x = x.toLowerCase(); y = y.toLowerCase();
  return x < y ? -1 : (x > y ? 1 : 0);
}

function sortText_(arr, key, desc) {
  arr.sort(function (a, b) {
    var c = naturalCmp_(a[key], b[key]);
    return desc ? -c : c;
  });
  return arr;
}

function round1_(x) {
  return Math.round(x * 10) / 10;
}

function matchQ_(q, values) {
  if (!q) { return true; }
  for (var i = 0; i < values.length; i++) {
    if (str_(values[i]).toLowerCase().indexOf(q) >= 0) { return true; }
  }
  return false;
}

// ================================================================
// HELPER TANGGAL (string yyyy-MM-dd, perhitungan berbasis UTC)
// ================================================================
function pad2_(n) {
  return (n < 10 ? '0' : '') + n;
}

function daysInMonth_(y, m) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function isYmd_(s) {
  if (typeof s !== 'string') { return false; }
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) { return false; }
  var y = parseInt(m[1], 10), mo = parseInt(m[2], 10), d = parseInt(m[3], 10);
  if (mo < 1 || mo > 12 || d < 1) { return false; }
  return d <= daysInMonth_(y, mo);
}

function ymdToTime_(s) {
  var p = s.split('-');
  return Date.UTC(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10));
}

function timeToYmd_(t) {
  var d = new Date(t);
  return d.getUTCFullYear() + '-' + pad2_(d.getUTCMonth() + 1) + '-' + pad2_(d.getUTCDate());
}

function addDays_(s, n) {
  return timeToYmd_(ymdToTime_(s) + n * 86400000);
}

function diffDays_(a, b) {
  return Math.round((ymdToTime_(a) - ymdToTime_(b)) / 86400000);
}

function addMonths_(s, n) {
  var p = s.split('-');
  var y = parseInt(p[0], 10), m = parseInt(p[1], 10), d = parseInt(p[2], 10);
  var total = y * 12 + (m - 1) + n;
  var ny = Math.floor(total / 12);
  var nm = (total % 12) + 1;
  var nd = Math.min(d, daysInMonth_(ny, nm));
  return ny + '-' + pad2_(nm) + '-' + pad2_(nd);
}

function monthEndOf_(s) {
  return addDays_(addMonths_(s.substring(0, 8) + '01', 1), -1);
}

function today_() {
  return Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd');
}

function now_() {
  return Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
}

function normDate_(v) {
  if (v === null || v === undefined || v === '') { return ''; }
  if (Object.prototype.toString.call(v) === '[object Date]') {
    if (isNaN(v.getTime())) { return ''; }
    return Utilities.formatDate(v, TIMEZONE, 'yyyy-MM-dd');
  }
  var s = String(v).trim();
  s = normalisasiTanggalInput_(s);
  if (isYmd_(s)) { return s; }
  var m = /^(\d{4}-\d{2}-\d{2})[T ]/.exec(s);
  if (m && isYmd_(m[1])) { return m[1]; }
  return s;
}

function reqDate_(v, label) {
  var s = normDate_(v);
  if (!s) { throw new Error(label + ' wajib diisi.'); }
  if (!isYmd_(s)) { throw new Error(label + ' harus berformat yyyy-MM-dd.'); }
  return s;
}

function optDate_(v, label) {
  var s = normDate_(v);
  if (!s) { return ''; }
  if (!isYmd_(s)) { throw new Error(label + ' harus berformat yyyy-MM-dd.'); }
  return s;
}

function inRange_(d, from, to) {
  if (!d) { return !from && !to; }
  if (from && d < from) { return false; }
  if (to && d > to) { return false; }
  return true;
}

function monthRange_(fromKey, toKey) {
  var res = [];
  var y = parseInt(fromKey.substring(0, 4), 10), m = parseInt(fromKey.substring(5, 7), 10);
  var ey = parseInt(toKey.substring(0, 4), 10), em = parseInt(toKey.substring(5, 7), 10);
  while ((y < ey || (y === ey && m <= em)) && res.length < 120) {
    res.push(y + '-' + pad2_(m));
    m++;
    if (m > 12) { m = 1; y++; }
  }
  if (res.length > 36) { res = res.slice(res.length - 36); }
  return res;
}

function monthLabel_(key) {
  return BULAN_SINGKAT[parseInt(key.substring(5, 7), 10) - 1] + ' ' + key.substring(0, 4);
}

