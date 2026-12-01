// ================================================================
// KONTEKS DATA (kamar, status sewa, dsb)
// ================================================================
function getSettingsMap_() {
  var rows = readRows_('SETTINGS');
  var map = {};
  for (var i = 0; i < rows.length; i++) {
    var k = str_(rows[i].key);
    if (k) { map[k] = str_(rows[i].value); }
  }
  return map;
}

function getReminderDays_(settings) {
  var n = parseInt(settings.reminderHari, 10);
  if (isNaN(n) || n < 0 || n > 90) { return DEFAULT_REMINDER_DAYS; }
  return n;
}

function buildContext_() {
  var ctx = {};
  ctx.today = today_();
  ctx.settings = getSettingsMap_();
  ctx.reminder = getReminderDays_(ctx.settings);
  ctx.kos = readRows_('KOS');
  ctx.kamar = readRows_('KAMAR');
  ctx.penghuni = readRows_('PENGHUNI');
  ctx.pembayaran = readRows_('PEMBAYARAN');
  ctx.kosById = indexBy_(ctx.kos, 'id');
  ctx.kamarById = indexBy_(ctx.kamar, 'id');
  ctx.penghuniById = indexBy_(ctx.penghuni, 'id');
  ctx.activeByKamar = {};
  var i;
  for (i = 0; i < ctx.penghuni.length; i++) {
    var p = ctx.penghuni[i];
    if (p.status === 'AKTIF' && p.kamarId && !has_(ctx.activeByKamar, p.kamarId)) {
      ctx.activeByKamar[p.kamarId] = p;
    }
  }
  ctx.payByPenghuni = {};
  for (i = 0; i < ctx.pembayaran.length; i++) {
    var pay = ctx.pembayaran[i];
    if (pay.statusPembayaran === 'DIBATALKAN' || !pay.penghuniId) { continue; }
    if (!has_(ctx.payByPenghuni, pay.penghuniId)) { ctx.payByPenghuni[pay.penghuniId] = []; }
    ctx.payByPenghuni[pay.penghuniId].push(pay);
  }
  ctx.rooms = [];
  ctx.roomById = {};
  for (i = 0; i < ctx.kamar.length; i++) {
    var room = roomView_(ctx, ctx.kamar[i]);
    ctx.rooms.push(room);
    ctx.roomById[room.id] = room;
  }
  return ctx;
}

function cmpPay_(a, b) {
  var x = str_(a.tanggalPembayaran) + '|' + str_(a.createdAt);
  var y = str_(b.tanggalPembayaran) + '|' + str_(b.createdAt);
  return x < y ? -1 : (x > y ? 1 : 0);
}

function sewaInfo_(ctx, penghuni) {
  var pays = ctx.payByPenghuni[penghuni.id] || [];
  var info = {
    tanggalMulai: '', tanggalBerakhir: '', sisaHari: null,
    statusSewa: 'DIHUNI', statusMasaSewa: 'BELUM_ADA_SEWA',
    warnaMasaSewa: 'gray', labelMasaSewa: 'Belum ada masa sewa',
    pembayaranTerakhir: null, belumAdaPembayaran: pays.length === 0
  };
  var best = null, last = null;
  for (var i = 0; i < pays.length; i++) {
    var pay = pays[i];
    if (up_(pay.jenisTransaksi) === 'PELUNASAN_DP') { continue; }
    if (isYmd_(str_(pay.tanggalBerakhir)) && (!best || pay.tanggalBerakhir > best.tanggalBerakhir)) { best = pay; }
    if (!last || cmpPay_(pay, last) > 0) { last = pay; }
  }
  if (best) {
    info.tanggalMulai = str_(best.tanggalMulai);
    info.tanggalBerakhir = best.tanggalBerakhir;
    info.sisaHari = diffDays_(best.tanggalBerakhir, ctx.today);
    if (info.sisaHari < 0) {
      info.statusSewa = 'TERLAMBAT'; info.statusMasaSewa = 'TERLAMBAT';
      info.warnaMasaSewa = 'red'; info.labelMasaSewa = 'Lewat tenggat';
    } else if (info.sisaHari <= ctx.reminder) {
      info.statusSewa = 'SEGERA_JATUH_TEMPO'; info.statusMasaSewa = 'MENDEKATI';
      info.warnaMasaSewa = 'yellow';
      info.labelMasaSewa = info.sisaHari === 0 ? 'Berakhir hari ini' : 'Mendekati tenggat';
    } else {
      info.statusMasaSewa = 'AMAN'; info.warnaMasaSewa = 'green'; info.labelMasaSewa = 'Aman';
    }
  } else {
    // Penghuni aktif tanpa pembayaran belum boleh dianggap terlambat.
    // Status kamar tetap DIHUNI, sementara status khusus Masa Sewa adalah BELUM_ADA_SEWA.
    info.statusSewa = 'DIHUNI';
    info.statusMasaSewa = 'BELUM_ADA_SEWA'; info.warnaMasaSewa = 'gray';
  }
  if (last) {
    info.pembayaranTerakhir = { id: last.id, tanggalPembayaran: last.tanggalPembayaran,
      tanggalMulai: last.tanggalMulai, tanggalBerakhir: last.tanggalBerakhir,
      total: numOrBlank_(last.total), statusPembayaran: last.statusPembayaran };
  }
  return info;
}

function daftarMasaSewa_(ctx, kosId, statusFilter) {
  var rows = [];
  for (var i = 0; i < ctx.penghuni.length; i++) {
    var p = ctx.penghuni[i];
    if (p.status !== 'AKTIF' || (kosId && p.kosId !== kosId)) { continue; }
    var info = sewaInfo_(ctx, p);
    if (statusFilter && info.statusMasaSewa !== statusFilter) { continue; }
    var kamar = ctx.kamarById[p.kamarId], kos = ctx.kosById[p.kosId];
    rows.push({ penghuniId:p.id, nama:p.nama, nomorHp:p.nomorHp, kosId:p.kosId,
      namaKos:kos ? kos.namaKos : '', kamarId:p.kamarId, nomorKamar:kamar ? kamar.nomorKamar : '',
      tanggalMulai:info.tanggalMulai, tanggalBerakhir:info.tanggalBerakhir, sisaHari:info.sisaHari,
      statusMasaSewa:info.statusMasaSewa, warnaMasaSewa:info.warnaMasaSewa,
      labelMasaSewa:info.labelMasaSewa, pembayaranTerakhir:info.pembayaranTerakhir });
  }
  return rows;
}

function ringkasMasaSewa_(rows) {
  var keys = { AMAN:'aman', MENDEKATI:'mendekati', TERLAMBAT:'terlambat', BELUM_ADA_SEWA:'belumAdaSewa' };
  var counts = { aman:0, mendekati:0, terlambat:0, belumAdaSewa:0 };
  rows.forEach(function (row) { counts[keys[row.statusMasaSewa]]++; });
  return counts;
}

function getMasaSewa(token, filter) {
  return guard_(token, function () {
    var ctx = buildContext_(), f = filter || {};
    var rows = daftarMasaSewa_(ctx, str_(f.kosId), up_(f.statusMasaSewa || f.status));
    var priority = { TERLAMBAT: 1, MENDEKATI: 2, BELUM_ADA_SEWA: 3, AMAN: 4 };
    rows.sort(function(a,b){
      var pa = priority[a.statusMasaSewa] || 99, pb = priority[b.statusMasaSewa] || 99;
      if (pa !== pb) { return pa - pb; }
      if (a.sisaHari === null && b.sisaHari === null) { return naturalCmp_(a.nama, b.nama); }
      if (a.sisaHari === null) { return 1; }
      if (b.sisaHari === null) { return -1; }
      return Number(a.sisaHari) - Number(b.sisaHari);
    });
    return ok_('Berhasil', Object.assign({ reminderHari:ctx.reminder, total:rows.length, items:rows }, ringkasMasaSewa_(rows)));
  });
}

function getSystemStatus(token) {
  return guard_(token, function () {
    var ctx = buildContext_();
    return ok_('Berhasil', { appName:getAppName_(), today:ctx.today, reminderHari:ctx.reminder,
      totalKos:ctx.kos.length, totalKamar:ctx.kamar.length, totalPenghuniAktif:ctx.penghuni.filter(function(x){return x.status==='AKTIF';}).length,
      sheets:SHEET_ORDER });
  });
}

function roomView_(ctx, k) {
  var kos = ctx.kosById[k.kosId];
  var pen = ctx.activeByKamar[k.id];
  var v = pub_(k);
  v.nomorKamar = str_(k.nomorKamar);
  v.hargaHarian = numOrBlank_(k.hargaHarian);
  v.hargaMingguan = numOrBlank_(k.hargaMingguan);
  v.hargaBulanan = numOrBlank_(k.hargaBulanan);
  v.namaKos = kos ? kos.namaKos : '';
  v.statusTersimpan = k.status;
  v.penghuniId = '';
  v.namaPenghuni = '';
  v.nomorHpPenghuni = '';
  v.tanggalMasuk = '';
  v.tanggalBerakhir = '';
  v.sisaHari = null;
  v.pembayaranTerakhir = null;
  v.belumAdaPembayaran = false;
  if (pen) {
    var info = sewaInfo_(ctx, pen);
    v.status = info.statusSewa;
    v.penghuniId = pen.id;
    v.namaPenghuni = pen.nama;
    v.nomorHpPenghuni = str_(pen.nomorHp);
    v.tanggalMasuk = pen.tanggalMasuk;
    v.tanggalBerakhir = info.tanggalBerakhir;
    v.sisaHari = info.sisaHari;
    v.pembayaranTerakhir = info.pembayaranTerakhir;
    v.belumAdaPembayaran = info.belumAdaPembayaran;
  } else if (inList_(k.status, KAMAR_MANUAL)) {
    v.status = k.status;
  } else {
    v.status = 'KOSONG';
  }
  return v;
}

function refreshKamarStatus_(kamarId) {
  var ctx = buildContext_();
  var k = ctx.kamarById[kamarId];
  var room = ctx.roomById[kamarId];
  if (!k || !room) { return ''; }
  if (k.status !== room.status) {
    updateRow_('KAMAR', k._row, { status: room.status, updatedAt: now_() });
  }
  return room.status;
}

function refreshAllKamarStatus_() {
  var ctx = buildContext_();
  var changed = 0;
  for (var i = 0; i < ctx.kamar.length; i++) {
    var k = ctx.kamar[i];
    var room = ctx.roomById[k.id];
    if (room && k.status !== room.status) {
      updateRow_('KAMAR', k._row, { status: room.status, updatedAt: now_() });
      changed++;
    }
  }
  return changed;
}

function refreshStatusKamar(token) {
  return guardWrite_(token, function () {
    var n = refreshAllKamarStatus_();
    return ok_('Status kamar diperbarui.', { jumlahDiubah: n });
  });
}

function penghuniView_(ctx, p) {
  var v = pub_(p);
  var kamar = ctx.kamarById[p.kamarId];
  var kos = ctx.kosById[p.kosId];
  v.namaKos = kos ? kos.namaKos : '';
  v.nomorKamar = kamar ? str_(kamar.nomorKamar) : '';
  v.nomorHp = str_(p.nomorHp);
  v.nomorKontakDarurat = str_(p.nomorKontakDarurat);
  v.customHarga = numOrBlank_(p.customHarga);
  v.customSatuan = up_(p.customSatuan) || 'BULANAN';
  v.punyaCustom = Number(p.customHarga) > 0 && p.status === 'AKTIF';
  v.adaKtp = !!p.ktpFileId;
  v.tanggalBerakhir = '';
  v.sisaHari = null;
  v.statusSewa = '';
  v.pembayaranTerakhir = null;
  v.belumAdaPembayaran = false;
  if (p.status === 'AKTIF') {
    var info = sewaInfo_(ctx, p);
    v.tanggalBerakhir = info.tanggalBerakhir;
    v.sisaHari = info.sisaHari;
    v.statusSewa = info.statusSewa;
    v.statusMasaSewa = info.statusMasaSewa;
    v.warnaMasaSewa = info.warnaMasaSewa;
    v.labelMasaSewa = info.labelMasaSewa;
    v.pembayaranTerakhir = info.pembayaranTerakhir;
    v.belumAdaPembayaran = info.belumAdaPembayaran;
  }
  return v;
}

function normFilter_(f) {
  f = f || {};
  var o = {
    kosId: str_(f.kosId),
    kamarId: str_(f.kamarId),
    penghuniId: str_(f.penghuniId),
    kategori: str_(f.kategori),
    status: up_(f.status),
    q: str_(f.q).toLowerCase(),
    tanggalMulai: '',
    tanggalAkhir: ''
  };
  if (str_(f.tanggalMulai)) {
    o.tanggalMulai = validasiTanggalIndonesia_(f.tanggalMulai, 'Tanggal mulai', true);
  }
  if (str_(f.tanggalAkhir)) {
    o.tanggalAkhir = validasiTanggalIndonesia_(f.tanggalAkhir, 'Tanggal akhir', true);
  }
  if (o.tanggalMulai && o.tanggalAkhir && o.tanggalMulai > o.tanggalAkhir) {
    throw new Error('Tanggal mulai tidak boleh setelah tanggal akhir.');
  }
  return o;
}

// ================================================================
// KOS
// ================================================================
function kosView_(ctx, kos) {
  var v = pub_(kos);
  v.nomorKontak = str_(kos.nomorKontak);
  var total = 0, terisi = 0, kosong = 0, i;
  for (i = 0; i < ctx.rooms.length; i++) {
    var r = ctx.rooms[i];
    if (r.kosId !== kos.id) { continue; }
    total++;
    if (r.status === 'KOSONG') { kosong++; }
    if (r.status === 'DIHUNI' || r.status === 'SEGERA_JATUH_TEMPO' || r.status === 'TERLAMBAT') { terisi++; }
  }
  var aktif = 0;
  for (i = 0; i < ctx.penghuni.length; i++) {
    if (ctx.penghuni[i].kosId === kos.id && ctx.penghuni[i].status === 'AKTIF') { aktif++; }
  }
  v.jumlahKamar = total;
  v.kamarTerisi = terisi;
  v.kamarKosong = kosong;
  v.penghuniAktif = aktif;
  return v;
}

// Alias kompatibilitas untuk pemanggilan lama.
// Frontend tetap dianjurkan memakai action getKos melalui apiRequest.
function loadKos(token, filter) {
  return getKos(token, filter);
}

function kosHasil_(ctx,filter) {
  filter = filter || {};
  var st = up_(filter.status);
  var list = [];
  for (var i = 0; i < ctx.kos.length; i++) {
    if (st && ctx.kos[i].status !== st) { continue; }
    list.push(kosView_(ctx, ctx.kos[i]));
  }
  sortText_(list, 'namaKos', false);
  return ok_('Berhasil', list);
}

function getKos(token, filter) {
  return guard_(token, function () { return kosHasil_(buildContext_(),filter); });
}

function getKosById(token, id) {
  return guard_(token, function () {
    var ctx = buildContext_();
    var kos = findById_(ctx.kos, id);
    if (!kos) { throw new Error('Kos tidak ditemukan.'); }
    return ok_('Berhasil', kosView_(ctx, kos));
  });
}

function saveKos(token, data) {
  return guardWrite_(token, function () {
    data = data || {};
    var rows = readRows_('KOS');
    var existing = null;
    if (str_(data.id)) {
      existing = findById_(rows, data.id);
      if (!existing) { throw new Error('Kos tidak ditemukan.'); }
    }
    var nama = txt_(reqStr_(has_(data, 'namaKos') || !existing ? data.namaKos : existing.namaKos, 'Nama kos'), 'Nama kos', 100);
    for (var i = 0; i < rows.length; i++) {
      if (str_(rows[i].namaKos).toLowerCase() === nama.toLowerCase() && (!existing || rows[i].id !== existing.id)) {
        throw new Error('Nama kos sudah digunakan.');
      }
    }
    var status = up_(pick_(data, 'status', existing)) || 'AKTIF';
    if (!inList_(status, KOS_STATUS)) { throw new Error('Status kos harus AKTIF atau NONAKTIF.'); }
    var obj = {
      namaKos: nama,
      alamat: txt_(pick_(data, 'alamat', existing), 'Alamat', 500),
      nomorKontak: txt_(pick_(data, 'nomorKontak', existing), 'Nomor kontak', 30),
      catatan: txt_(pick_(data, 'catatan', existing), 'Catatan', 1000),
      status: status,
      updatedAt: now_()
    };
    if (existing) {
      updateRow_('KOS', existing._row, obj);
      logActivity_('UPDATE', 'KOS', existing.id, 'Ubah kos ' + nama);
      return ok_('Kos berhasil diperbarui.', { id: existing.id });
    }
    var id = newId_('KOS');
    obj.id = id;
    obj.createdAt = obj.updatedAt;
    appendRow_('KOS', obj);
    logActivity_('CREATE', 'KOS', id, 'Tambah kos ' + nama);
    return ok_('Kos berhasil ditambahkan.', { id: id });
  });
}

function deleteKos(token, id) {
  return guardWrite_(token, function () {
    var rows = readRows_('KOS');
    var kos = findById_(rows, id);
    if (!kos) { throw new Error('Kos tidak ditemukan.'); }
    var tables = ['KAMAR', 'PENGHUNI', 'PEMBAYARAN', 'PEMASUKAN', 'PENGELUARAN'];
    var used = false;
    for (var t = 0; t < tables.length; t++) {
      var data = readRows_(tables[t]);
      for (var i = 0; i < data.length; i++) {
        if (data[i].kosId === kos.id) { used = true; break; }
      }
      if (used) { break; }
    }
    if (used) {
      updateRow_('KOS', kos._row, { status: 'NONAKTIF', updatedAt: now_() });
      logActivity_('DEACTIVATE', 'KOS', kos.id, 'Kos ' + kos.namaKos + ' dinonaktifkan karena masih memiliki data');
      return ok_('Kos masih memiliki data, sehingga status diubah menjadi NONAKTIF.', { deleted: false, status: 'NONAKTIF' });
    }
    // hapus kategori khusus kos ini
    var kats = readRows_('KATEGORI');
    for (var k = kats.length - 1; k >= 0; k--) {
      if (kats[k].kosId === kos.id) { deleteRow_('KATEGORI', kats[k]._row); }
    }
    var fresh = findById_(readRows_('KOS'), kos.id);
    deleteRow_('KOS', fresh._row);
    logActivity_('DELETE', 'KOS', kos.id, 'Hapus kos ' + kos.namaKos);
    return ok_('Kos berhasil dihapus.', { deleted: true });
  });
}

// ================================================================
// KAMAR
// ================================================================
function getKamar(token, filter) {
  return guard_(token, function () {
    var f = normFilter_(filter);
    var ctx = buildContext_();
    var list = [];
    for (var i = 0; i < ctx.rooms.length; i++) {
      var r = ctx.rooms[i];
      if (f.kosId && r.kosId !== f.kosId) { continue; }
      if (f.status && r.status !== f.status) { continue; }
      if (!matchQ_(f.q, [r.nomorKamar, r.namaPenghuni, r.namaKos])) { continue; }
      list.push(r);
    }
    list.sort(function (a, b) {
      var c = naturalCmp_(a.namaKos, b.namaKos);
      return c !== 0 ? c : naturalCmp_(a.nomorKamar, b.nomorKamar);
    });
    return ok_('Berhasil', list);
  });
}

function getKamarById(token, id) {
  return guard_(token, function () {
    var ctx = buildContext_();
    var room = ctx.roomById[str_(id)];
    if (!room) { throw new Error('Kamar tidak ditemukan.'); }
    return ok_('Berhasil', room);
  });
}

function saveKamar(token, data) {
  return guardWrite_(token, function () {
    data = data || {};
    var ctx = buildContext_();
    var existing = null;
    if (str_(data.id)) {
      existing = findById_(ctx.kamar, data.id);
      if (!existing) { throw new Error('Kamar tidak ditemukan.'); }
    }
    var kosId = existing ? existing.kosId : reqStr_(data.kosId, 'Kos');
    if (existing && str_(data.kosId) && str_(data.kosId) !== existing.kosId) {
      throw new Error('Kos kamar tidak dapat dipindahkan. Buat kamar baru pada kos tujuan.');
    }
    var kos = ctx.kosById[kosId];
    if (!kos) { throw new Error('Kos tidak ditemukan.'); }
    if (!existing && kos.status === 'NONAKTIF') { throw new Error('Kos nonaktif tidak dapat ditambah kamar.'); }
    var nomor = txt_(reqStr_(has_(data, 'nomorKamar') || !existing ? data.nomorKamar : existing.nomorKamar, 'Nomor kamar'), 'Nomor kamar', 30);
    for (var i = 0; i < ctx.kamar.length; i++) {
      var r = ctx.kamar[i];
      if (r.kosId === kosId && str_(r.nomorKamar).toLowerCase() === nomor.toLowerCase() && (!existing || r.id !== existing.id)) {
        throw new Error('Nomor kamar ' + nomor + ' sudah ada pada kos ini.');
      }
    }
    var reqStatus = has_(data, 'status') && str_(data.status) ? up_(data.status) : (existing ? existing.status : 'KOSONG');
    if (!inList_(reqStatus, KAMAR_STATUS)) { throw new Error('Status kamar tidak valid.'); }
    var activeP = existing ? ctx.activeByKamar[existing.id] : null;
    if (inList_(reqStatus, KAMAR_MANUAL) && activeP) {
      throw new Error('Kamar masih dihuni oleh ' + activeP.nama + '. Keluarkan penghuni terlebih dahulu.');
    }
    // Status hunian dihitung dari data penghuni dan pembayaran. Status manual
    // bisa dibersihkan kembali dengan memilih KOSONG pada form edit.
    var storedStatus;
    if (inList_(reqStatus, KAMAR_MANUAL)) {
      storedStatus = reqStatus;
    } else if (existing && inList_(existing.status, KAMAR_MANUAL) && reqStatus !== existing.status) {
      storedStatus = 'KOSONG';
    } else {
      storedStatus = existing ? existing.status : 'KOSONG';
    }
    var obj = {
      kosId: kosId,
      nomorKamar: nomor,
      hargaHarian: optMoney_(pick_(data, 'hargaHarian', existing), 'Harga harian'),
      hargaMingguan: optMoney_(pick_(data, 'hargaMingguan', existing), 'Harga mingguan'),
      hargaBulanan: optMoney_(pick_(data, 'hargaBulanan', existing), 'Harga bulanan'),
      status: storedStatus,
      catatan: txt_(pick_(data, 'catatan', existing), 'Catatan', 1000),
      customHarga: (has_(data, 'customHarga') ? optMoney_(data.customHarga, 'Harga Custom') : (existing ? numOrBlank_(existing.customHarga) : '')),
      customSatuan: (has_(data, 'customSatuan') ? (str_(data.customSatuan) ? up_(data.customSatuan) : '') : (existing ? str_(existing.customSatuan) : '')),
      updatedAt: now_()
    };
    if (obj.customHarga !== '' && Number(obj.customHarga) > 0) {
      if (!inList_(obj.customSatuan || 'BULANAN', SATUAN_SEWA)) throw new Error('Satuan tarif Custom tidak valid.');
      obj.customSatuan = obj.customSatuan || 'BULANAN';
    } else { obj.customHarga = ''; obj.customSatuan = ''; }
    var id;
    if (existing) {
      updateRow_('KAMAR', existing._row, obj);
      id = existing.id;
      logActivity_('UPDATE', 'KAMAR', id, 'Ubah kamar ' + nomor + ' (' + kos.namaKos + ')');
    } else {
      id = newId_('KMR');
      obj.id = id;
      obj.createdAt = obj.updatedAt;
      appendRow_('KAMAR', obj);
      logActivity_('CREATE', 'KAMAR', id, 'Tambah kamar ' + nomor + ' (' + kos.namaKos + ')');
    }
    var st = refreshKamarStatus_(id);
    return ok_(existing ? 'Kamar berhasil diperbarui.' : 'Kamar berhasil ditambahkan.', { id: id, status: st });
  });
}

function deleteKamar(token, id) {
  return guardWrite_(token, function () {
    var ctx = buildContext_();
    var kamar = findById_(ctx.kamar, id);
    if (!kamar) { throw new Error('Kamar tidak ditemukan.'); }
    if (ctx.activeByKamar[kamar.id]) {
      throw new Error('Kamar masih dihuni. Keluarkan penghuni terlebih dahulu.');
    }
    var hist = false, i;
    for (i = 0; i < ctx.penghuni.length; i++) { if (ctx.penghuni[i].kamarId === kamar.id) { hist = true; break; } }
    if (!hist) {
      for (i = 0; i < ctx.pembayaran.length; i++) { if (ctx.pembayaran[i].kamarId === kamar.id) { hist = true; break; } }
    }
    if (hist) {
      updateRow_('KAMAR', kamar._row, { status: 'TIDAK_TERSEDIA', updatedAt: now_() });
      logActivity_('DEACTIVATE', 'KAMAR', kamar.id, 'Kamar ' + kamar.nomorKamar + ' diubah TIDAK_TERSEDIA karena memiliki riwayat');
      return ok_('Kamar memiliki riwayat, sehingga status diubah menjadi TIDAK_TERSEDIA.', { deleted: false, status: 'TIDAK_TERSEDIA' });
    }
    deleteRow_('KAMAR', kamar._row);
    logActivity_('DELETE', 'KAMAR', kamar.id, 'Hapus kamar ' + kamar.nomorKamar);
    return ok_('Kamar berhasil dihapus.', { deleted: true });
  });
}

// ================================================================
// PENGHUNI
// ================================================================
function getPenghuni(token, filter) {
  return guard_(token, function () {
    var f = normFilter_(filter);
    var ctx = buildContext_();
    var list = [];
    for (var i = 0; i < ctx.penghuni.length; i++) {
      var p = ctx.penghuni[i];
      if (f.kosId && p.kosId !== f.kosId) { continue; }
      if (f.kamarId && p.kamarId !== f.kamarId) { continue; }
      if (f.penghuniId && p.id !== f.penghuniId) { continue; }
      if (f.status) { if (p.status !== f.status) { continue; } }
      else if (p.status === 'ARSIP') { continue; }
      var v = penghuniView_(ctx, p);
      if (!matchQ_(f.q, [v.nama, v.nomorHp, v.nomorKamar, v.namaKos])) { continue; }
      list.push(v);
    }
    sortText_(list, 'nama', false);
    return ok_('Berhasil', list);
  });
}

function getPenghuniById(token, id) {
  return guard_(token, function () {
    var ctx = buildContext_();
    var p = findById_(ctx.penghuni, id);
    if (!p) { throw new Error('Penghuni tidak ditemukan.'); }
    return ok_('Berhasil', penghuniView_(ctx, p));
  });
}

function validPhone_(v, label) {
  var s = txt_(v, label, 30);
  if (s && !/^[0-9+\-\s()]{6,30}$/.test(s)) { throw new Error(label + ' tidak valid.'); }
  return s;
}

function savePenghuni(token, data) {
  return guardWrite_(token, function () {
    data = data || {};
    var ctx = buildContext_();
    var existing = null;
    if (str_(data.id)) {
      existing = findById_(ctx.penghuni, data.id);
      if (!existing) { throw new Error('Penghuni tidak ditemukan.'); }
    }
    var nama = txt_(reqStr_(has_(data, 'nama') || !existing ? data.nama : existing.nama, 'Nama penghuni'), 'Nama penghuni', 100);
    var obj = {
      nama: nama,
      nomorHp: validPhone_(pick_(data, 'nomorHp', existing), 'Nomor HP'),
      alamat: txt_(pick_(data, 'alamat', existing), 'Alamat', 500),
      namaKontakDarurat: txt_(pick_(data, 'namaKontakDarurat', existing), 'Nama kontak darurat', 100),
      nomorKontakDarurat: validPhone_(pick_(data, 'nomorKontakDarurat', existing), 'Nomor kontak darurat'),
      catatan: txt_(pick_(data, 'catatan', existing), 'Catatan', 1000),
      customHarga: has_(data, 'customHarga') ? optMoney_(data.customHarga, 'Harga Custom') : (existing ? numOrBlank_(existing.customHarga) : ''),
      customSatuan: has_(data, 'customSatuan') ? up_(data.customSatuan) : (existing ? str_(existing.customSatuan) : ''),
      updatedAt: now_()
    };
    if (obj.customHarga !== '' && Number(obj.customHarga) > 0) {
      if (!inList_(obj.customSatuan || 'BULANAN', SATUAN_SEWA)) throw new Error('Satuan tarif Custom tidak valid.');
      obj.customSatuan = obj.customSatuan || 'BULANAN';
    } else {
      obj.customHarga = '';
      obj.customSatuan = '';
    }
    var id;
    if (existing) {
      if (str_(data.kamarId) && str_(data.kamarId) !== existing.kamarId) {
        throw new Error('Untuk memindahkan penghuni gunakan fungsi pindahKamar.');
      }
      if (str_(data.kosId) && str_(data.kosId) !== existing.kosId) {
        throw new Error('Untuk memindahkan penghuni gunakan fungsi pindahKamar.');
      }
      if (has_(data, 'tanggalMasuk') && str_(data.tanggalMasuk)) {
        obj.tanggalMasuk = reqDate_(data.tanggalMasuk, 'Tanggal masuk');
      }
      updateRow_('PENGHUNI', existing._row, obj);
      id = existing.id;
      logActivity_('UPDATE', 'PENGHUNI', id, 'Ubah penghuni ' + nama);
      return ok_('Penghuni berhasil diperbarui.', { id: id });
    }
    var kamar = ctx.kamarById[reqStr_(data.kamarId, 'Kamar')];
    if (!kamar) { throw new Error('Kamar tidak ditemukan.'); }
    if (str_(data.kosId) && str_(data.kosId) !== kamar.kosId) {
      throw new Error('Kamar tidak termasuk dalam kos yang dipilih.');
    }
    var kos = ctx.kosById[kamar.kosId];
    if (!kos) { throw new Error('Kos tidak ditemukan.'); }
    if (kos.status === 'NONAKTIF') { throw new Error('Kos nonaktif tidak dapat menerima penghuni baru.'); }
    if (inList_(kamar.status, KAMAR_MANUAL)) {
      throw new Error('Kamar berstatus ' + kamar.status + ' dan tidak dapat dihuni.');
    }
    var act = ctx.activeByKamar[kamar.id];
    if (act) { throw new Error('Kamar ' + kamar.nomorKamar + ' sudah memiliki penghuni aktif (' + act.nama + ').'); }
    obj.kosId = kamar.kosId;
    obj.kamarId = kamar.id;
    obj.tanggalMasuk = str_(data.tanggalMasuk) ? reqDate_(data.tanggalMasuk, 'Tanggal masuk') : ctx.today;
    obj.tanggalKeluar = '';
    obj.status = 'AKTIF';
    obj.ktpFileId = '';
    obj.ktpFileName = '';
    id = newId_('PNG');
    obj.id = id;
    obj.createdAt = obj.updatedAt;
    appendRow_('PENGHUNI', obj);
    var st = refreshKamarStatus_(kamar.id);
    logActivity_('CREATE', 'PENGHUNI', id, 'Tambah penghuni ' + nama + ' di kamar ' + kamar.nomorKamar + ' (' + kos.namaKos + ')');
    return ok_('Penghuni berhasil ditambahkan.', { id: id, statusKamar: st });
  });
}

function setPenghuniKeluar(token, id, tanggalKeluar, catatan) {
  return guardWrite_(token, function () {
    var rows = readRows_('PENGHUNI');
    var p = findById_(rows, id);
    if (!p) { throw new Error('Penghuni tidak ditemukan.'); }
    if (p.status !== 'AKTIF') { throw new Error('Penghuni sudah tidak aktif.'); }
    var tgl = str_(tanggalKeluar) ? reqDate_(tanggalKeluar, 'Tanggal keluar') : today_();
    if (p.tanggalMasuk && tgl < p.tanggalMasuk) { throw new Error('Tanggal keluar tidak boleh sebelum tanggal masuk.'); }
    var note = txt_(catatan, 'Catatan', 500);
    var newNote = p.catatan;
    if (note) { newNote = (p.catatan ? p.catatan + '\n' : '') + '[Keluar ' + tgl + '] ' + note; }
    updateRow_('PENGHUNI', p._row, { status: 'KELUAR', tanggalKeluar: tgl, catatan: newNote, updatedAt: now_() });
    var st = refreshKamarStatus_(p.kamarId);
    logActivity_('CHECKOUT', 'PENGHUNI', p.id, 'Penghuni ' + p.nama + ' keluar pada ' + tgl);
    return ok_('Penghuni ditandai keluar.', { id: p.id, statusKamar: st });
  });
}

function pindahKamar(token, penghuniId, kamarId, data) {
  return guardWrite_(token, function () {
    data = data || {};
    var ctx = buildContext_();
    var p = findById_(ctx.penghuni, penghuniId);
    if (!p) { throw new Error('Penghuni tidak ditemukan.'); }
    if (p.status !== 'AKTIF') { throw new Error('Hanya penghuni berstatus AKTIF yang dapat dipindahkan.'); }
    var baru = ctx.kamarById[str_(kamarId)];
    if (!baru) { throw new Error('Kamar tujuan tidak ditemukan.'); }
    if (baru.id === p.kamarId) { throw new Error('Kamar lama dan kamar tujuan tidak boleh sama.'); }
    var kosBaru = ctx.kosById[baru.kosId];
    if (!kosBaru || kosBaru.status !== 'AKTIF') { throw new Error('Kos tujuan tidak aktif atau tidak ditemukan.'); }
    if (inList_(up_(baru.status), ['DIHUNI', 'PERBAIKAN', 'TIDAK_TERSEDIA'])) { throw new Error('Kamar tujuan berstatus ' + baru.status + ' dan tidak dapat dipilih.'); }
    var act = ctx.activeByKamar[baru.id];
    if (act) { throw new Error('Kamar tujuan sudah dihuni oleh ' + act.nama + '.'); }
    var sewa = sewaInfo_(ctx, p);
    var tanggalPindah = validasiTanggalIndonesia_(data.tanggalPindah || today_(), 'Tanggal pindah', true);
    if (p.tanggalMasuk && tanggalPindah < p.tanggalMasuk) { throw new Error('Tanggal pindah tidak boleh lebih awal dari tanggal masuk.'); }
    if (sewa.tanggalBerakhir && tanggalPindah > sewa.tanggalBerakhir) { throw new Error('Tanggal pindah tidak boleh melewati tanggal berakhir masa sewa.'); }
    var lama = ctx.kamarById[p.kamarId];
    var kosLama = lama ? ctx.kosById[lama.kosId] : null;
    var alasan = txt_(data.alasan || '', 'Alasan pindah', 300);
    var catatan = txt_(data.catatan || '', 'Catatan', 1000);
    var oldId = p.kamarId;
    updateRow_('PENGHUNI', p._row, { kosId: baru.kosId, kamarId: baru.id, updatedAt: now_() });
    refreshKamarStatus_(oldId);
    refreshKamarStatus_(baru.id);
    var historyId = newId_('MOV');
    appendRow_('RIWAYAT_PINDAH', {
      id: historyId, penghuniId: p.id, namaPenghuni: p.nama,
      kosLamaId: lama ? lama.kosId : p.kosId, namaKosLama: kosLama ? kosLama.namaKos : '',
      kamarLamaId: oldId, nomorKamarLama: lama ? lama.nomorKamar : '',
      kosBaruId: baru.kosId, namaKosBaru: kosBaru.namaKos, kamarBaruId: baru.id,
      nomorKamarBaru: baru.nomorKamar, tanggalPindah: tanggalPindah,
      tanggalBerakhir: sewa.tanggalBerakhir || '', alasan: alasan, catatan: catatan, createdAt: now_()
    });
    logActivity_('MOVE', 'PENGHUNI', p.id, 'Pindah ' + p.nama + ' dari ' + (lama ? lama.nomorKamar : '-') + ' ke ' + baru.nomorKamar + ' pada ' + tanggalPindah);
    return ok_('Penghuni berhasil dipindahkan.', { id: p.id, kamarId: baru.id, tanggalPindah: formatTanggalTampil_(tanggalPindah), tanggalBerakhir: formatTanggalTampil_(sewa.tanggalBerakhir), historyId: historyId });
  });
}

function getRiwayatPindah(token, filter) {
  return guard_(token, function () {
    filter = filter || {};
    var rows = readRows_('RIWAYAT_PINDAH'), out = [];
    var q = str_(filter.q).toLowerCase();
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (filter.penghuniId && r.penghuniId !== str_(filter.penghuniId)) { continue; }
      if (q && [r.namaPenghuni,r.namaKosLama,r.nomorKamarLama,r.namaKosBaru,r.nomorKamarBaru,r.alasan,r.catatan].join(' ').toLowerCase().indexOf(q) < 0) { continue; }
      out.push(pub_(r));
    }
    out.sort(function (a, b) {
      var x = str_(a.tanggalPindah) + '|' + str_(a.createdAt), y = str_(b.tanggalPindah) + '|' + str_(b.createdAt);
      return x < y ? 1 : (x > y ? -1 : 0);
    });
    return ok_('Berhasil', out);
  });
}

function deleteRiwayatPindah(token, id) {
  return guardWrite_(token, function () {
    var row = findById_(readRows_('RIWAYAT_PINDAH'), id);
    if (!row) { throw new Error('Riwayat pindah tidak ditemukan.'); }
    deleteRow_('RIWAYAT_PINDAH', row._row);
    logActivity_('DELETE', 'RIWAYAT_PINDAH', row.id, 'Hapus riwayat pindah ' + row.namaPenghuni);
    return ok_('Riwayat pindah berhasil dihapus.', { deleted: true, id: row.id });
  });
}

function hapusPenghuniSalahInput(token, id) {
  return guardWrite_(token, function () {
    var ctx = buildContext_(), p = findById_(ctx.penghuni, id);
    if (!p) { throw new Error('Penghuni tidak ditemukan.'); }
    var payments = readRows_('PEMBAYARAN');
    var paymentIds = [];
    for (var i = 0; i < payments.length; i++) if (payments[i].penghuniId === p.id) paymentIds.push(payments[i].id);
    var incomes = readRows_('PEMASUKAN');
    for (var ii = incomes.length - 1; ii >= 0; ii--) if (paymentIds.indexOf(incomes[ii].pembayaranId) >= 0) deleteRow_('PEMASUKAN', incomes[ii]._row);
    payments = readRows_('PEMBAYARAN');
    for (var pi = payments.length - 1; pi >= 0; pi--) if (payments[pi].penghuniId === p.id) deleteRow_('PEMBAYARAN', payments[pi]._row);
    var moves = readRows_('RIWAYAT_PINDAH');
    for (var mi = moves.length - 1; mi >= 0; mi--) if (moves[mi].penghuniId === p.id) deleteRow_('RIWAYAT_PINDAH', moves[mi]._row);
    if (p.ktpFileId) { trashFileSafe_(p.ktpFileId); }
    deleteRow_('PENGHUNI', p._row);
    refreshKamarStatus_(p.kamarId);
    logActivity_('DELETE_WRONG_INPUT', 'PENGHUNI', p.id, 'Hapus penghuni karena salah input: ' + p.nama);
    return ok_('Data penghuni dan riwayat terkait berhasil dihapus.', { deleted: true, id: p.id, pembayaranDihapus: paymentIds.length });
  });
}

function deletePenghuni(token, id) {
  return guardWrite_(token, function () {
    var rows = readRows_('PENGHUNI');
    var p = findById_(rows, id);
    if (!p) { throw new Error('Penghuni tidak ditemukan.'); }
    if (p.status === 'AKTIF') { throw new Error('Penghuni masih aktif. Tandai keluar terlebih dahulu sebelum diarsipkan.'); }
    if (p.status === 'ARSIP') { return ok_('Penghuni sudah diarsipkan.', { id: p.id }); }
    updateRow_('PENGHUNI', p._row, { status: 'ARSIP', updatedAt: now_() });
    logActivity_('ARCHIVE', 'PENGHUNI', p.id, 'Arsip penghuni ' + p.nama);
    return ok_('Penghuni berhasil diarsipkan. Riwayat tetap tersimpan.', { id: p.id });
  });
}

// ================================================================
// FILE DRIVE (KTP & BUKTI)
// ================================================================
function getFolder_() {
  var id = getProps_().getProperty('DRIVE_FOLDER_ID');
  if (!id) { throw new Error('DRIVE_FOLDER_ID belum diisi. Jalankan setupDatabase_() terlebih dahulu.'); }
  try {
    return DriveApp.getFolderById(id);
  } catch (e) {
    throw new Error('Folder Google Drive tidak dapat dibuka. Periksa DRIVE_FOLDER_ID.');
  }
}

function getBackupFolder_() {
  var parent = getFolder_();
  var it = parent.getFoldersByName('BACKUP');
  if (it.hasNext()) { return it.next(); }
  return parent.createFolder('BACKUP');
}

function safeName_(s) {
  var r = str_(s).replace(/[^A-Za-z0-9_\-]+/g, '_').replace(/^_+|_+$/g, '');
  return r ? r.substring(0, 40) : 'file';
}

function sigOk_(bytes, mime) {
  function b(i) { return bytes[i] & 0xFF; }
  if (bytes.length < 12) { return false; }
  if (mime === 'image/jpeg') { return b(0) === 0xFF && b(1) === 0xD8 && b(2) === 0xFF; }
  if (mime === 'image/png') { return b(0) === 0x89 && b(1) === 0x50 && b(2) === 0x4E && b(3) === 0x47; }
  if (mime === 'application/pdf') { return b(0) === 0x25 && b(1) === 0x50 && b(2) === 0x44 && b(3) === 0x46; }
  if (mime === 'image/webp') {
    return b(0) === 0x52 && b(1) === 0x49 && b(2) === 0x46 && b(3) === 0x46 &&
      b(8) === 0x57 && b(9) === 0x45 && b(10) === 0x42 && b(11) === 0x50;
  }
  return false;
}

function validasiFileUpload_(file) {
  if (!file || typeof file !== 'object') { throw new Error('Data file tidak valid.'); }
  var mime = str_(file.mimeType).toLowerCase();
  if (mime === 'image/jpg') { mime = 'image/jpeg'; }
  if (!inList_(mime, KTP_MIME)) { throw new Error('Tipe file harus JPG, PNG, WEBP, atau PDF.'); }
  var b64 = str_(file.base64);
  if (!b64) { throw new Error('Isi file (base64) wajib diisi.'); }
  b64 = b64.replace(/^data:[^;]+;base64,/, '').replace(/\s/g, '');
  if (Math.floor(b64.length * 3 / 4) > MAX_FILE_BYTES + 4) {
    throw new Error('Ukuran file terlalu besar. Maksimal ' + (MAX_FILE_BYTES / 1024 / 1024) + ' MB.');
  }
  var bytes;
  try {
    bytes = Utilities.base64Decode(b64);
  } catch (e) {
    throw new Error('Isi file tidak valid (base64).');
  }
  if (bytes.length > MAX_FILE_BYTES) {
    throw new Error('Ukuran file terlalu besar. Maksimal ' + (MAX_FILE_BYTES / 1024 / 1024) + ' MB.');
  }
  if (!sigOk_(bytes, mime)) { throw new Error('Isi file tidak sesuai dengan tipe file yang dipilih.'); }
  var extMap = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'application/pdf': '.pdf' };
  return { bytes:bytes, mime:mime, extension:extMap[mime] };
}

function buatFileDrive_(folder, data, name) {
  var blob = Utilities.newBlob(data.bytes, data.mime, name);
  var created = folder.createFile(blob);
  try { created.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE); } catch (e) { }
  return created;
}

function saveBlobToDrive_(file, prefix) {
  var data = validasiFileUpload_(file);
  var name = prefix + '_' + Utilities.formatDate(new Date(), TIMEZONE, 'yyyyMMdd_HHmmss') + data.extension;
  var created = buatFileDrive_(getFolder_(), data, name);
  return { id:created.getId(), name:name, mimeType:data.mime, size:data.bytes.length };
}

function trashFileSafe_(fileId) {
  try {
    if (fileId) { DriveApp.getFileById(fileId).setTrashed(true); }
  } catch (e) { }
}

function ownsFile_(fileId) {
  var id = str_(fileId);
  if (!id) { return false; }
  var i, rows = readRows_('PENGHUNI');
  for (i = 0; i < rows.length; i++) { if (rows[i].ktpFileId === id) { return true; } }
  rows = readRows_('PENGELUARAN');
  for (i = 0; i < rows.length; i++) { if (rows[i].buktiFileId === id) { return true; } }
  return false;
}

function uploadKtp(token, payload) {
  return guardWrite_(token, function () {
    payload = payload || {};
    var p = findById_(readRows_('PENGHUNI'), payload.penghuniId);
    if (!p) { throw new Error('Penghuni tidak ditemukan.'); }
    var data = validasiFileUpload_(payload);
    var digest = bytesToHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, data.bytes));
    var name = 'KTP_' + safeName_(p.id) + '_' + digest + data.extension;
    var folder = getFolder_();
    var files = folder.getFilesByName(name);
    var file = null;
    while (files.hasNext()) {
      var candidate = files.next();
      if (!candidate.isTrashed() && (!file || candidate.getId() === p.ktpFileId)) { file = candidate; }
    }
    if (!file) { file = buatFileDrive_(folder, data, name); }
    var fileId = file.getId();
    if (p.ktpFileId !== fileId) {
      updateRow_('PENGHUNI', p._row, { ktpFileId:fileId, ktpFileName:name, updatedAt:now_() });
      // Pastikan referensi baru sudah tersimpan sebelum membereskan file lama.
      SpreadsheetApp.flush();
      sheetDirty_ = false;
      try {
        if (p.ktpFileId && !ownsFile_(p.ktpFileId)) { trashFileSafe_(p.ktpFileId); }
      } catch (e) { }
      try { logActivity_('UPLOAD_KTP', 'PENGHUNI', p.id, 'Unggah KTP penghuni ' + p.nama); } catch (e) { }
    }
    return ok_('KTP berhasil diunggah.', { fileId:fileId, fileName:name, mimeType:data.mime, size:data.bytes.length });
  });
}

function getKtpPreview(token, fileId) {
  return guard_(token, function () {
    if (!ownsFile_(fileId)) { throw new Error('File tidak ditemukan.'); }
    var file;
    try {
      file = DriveApp.getFileById(str_(fileId));
    } catch (e) {
      throw new Error('File tidak dapat dibuka dari Google Drive.');
    }
    var blob = file.getBlob();
    var bytes = blob.getBytes();
    if (bytes.length > 8 * 1024 * 1024) { throw new Error('File terlalu besar untuk ditampilkan.'); }
    var mime = blob.getContentType();
    return ok_('Berhasil', {
      fileId: str_(fileId),
      fileName: file.getName(),
      mimeType: mime,
      isImage: mime.indexOf('image/') === 0,
      isPdf: mime === 'application/pdf',
      size: bytes.length,
      dataUrl: 'data:' + mime + ';base64,' + Utilities.base64Encode(bytes)
    });
  });
}

function deleteKtp(token, fileId) {
  return guardWrite_(token, function () {
    var id = reqStr_(fileId, 'File ID');
    var rows = readRows_('PENGHUNI');
    var p = null;
    for (var i = 0; i < rows.length; i++) { if (rows[i].ktpFileId === id) { p = rows[i]; break; } }
    if (!p) { throw new Error('KTP tidak ditemukan.'); }
    updateRow_('PENGHUNI', p._row, { ktpFileId: '', ktpFileName: '', updatedAt: now_() });
    trashFileSafe_(id);
    logActivity_('DELETE_KTP', 'PENGHUNI', p.id, 'Hapus KTP penghuni ' + p.nama);
    return ok_('KTP berhasil dihapus.', { penghuniId: p.id });
  });
}

// ================================================================
// PEMBAYARAN
// ================================================================
function pembayaranLinks_(ctx) {
  if (ctx.pembayaranLinks) { return ctx.pembayaranLinks; }
  var links = { income: Object.create(null), children: Object.create(null), byId: Object.create(null) };
  readRows_('PEMASUKAN').forEach(function (row) {
    var id = str_(row.pembayaranId);
    if (id) { (links.income[id] || (links.income[id] = [])).push(row); }
  });
  ctx.pembayaran.forEach(function (pay) {
    links.byId[pay.id] = pay;
    var id = str_(pay.parentPembayaranId);
    if (id && pay.jenisTransaksi === 'PELUNASAN_DP' && pay.statusPembayaran !== 'DIBATALKAN') {
      (links.children[id] || (links.children[id] = [])).push(pay);
    }
  });
  ctx.pembayaranLinks = links;
  return links;
}

function kasDicatat_(links, id) {
  return sumField_(links.income[id] || [], 'nominal');
}

function nominalKasPembayaran_(pay, fallback) {
  if (pay.statusPembayaran === 'LUNAS') { return Number(pay.total) || 0; }
  if (pay.statusPembayaran === 'DP') {
    return str_(pay.nominalDibayar) ? Number(pay.nominalDibayar) || 0 : fallback || 0;
  }
  return 0;
}

function payView_(ctx, pay) {
  var v = pub_(pay);
  var kos = ctx.kosById[pay.kosId];
  var kamar = ctx.kamarById[pay.kamarId];
  var penghuni = ctx.penghuniById[pay.penghuniId];
  var links = pembayaranLinks_(ctx);
  var children = links.children[pay.id] || [];
  var batal = pay.statusPembayaran === 'DIBATALKAN';
  var pelunasan = pay.jenisTransaksi === 'PELUNASAN_DP';
  var kas = kasDicatat_(links, pay.id);
  v.namaKos = kos ? kos.namaKos : '';
  v.nomorKamar = kamar ? str_(kamar.nomorKamar) : '';
  v.namaPenghuni = penghuni ? penghuni.nama : '';
  ['durasi', 'hargaDasar', 'diskon', 'total'].forEach(function (key) {
    v[key] = numOrBlank_(pay[key]);
  });
  v.parentPembayaranId = str_(pay.parentPembayaranId);
  v.jenisTransaksi = up_(pay.jenisTransaksi) || 'SEWA';
  v.nilaiTagihan = batal || pelunasan ? 0 : Number(pay.total) || 0;
  v.uangDiterima = batal ? 0 : kas;
  v.nominalDibayar = batal ? 0 : Math.round((kas + children.reduce(function (sum, child) {
    return sum + kasDicatat_(links, child.id);
  }, 0)) * 100) / 100;
  v.sisaPembayaran = batal ? 0 : Math.max(0, Math.round(((Number(pay.total) || 0) - v.nominalDibayar) * 100) / 100);
  v.dpLunas = pay.statusPembayaran === 'DP' && v.sisaPembayaran === 0;
  v.statusTampilan = batal ? 'DIBATALKAN' : pelunasan ? 'PELUNASAN_DP' :
    v.sisaPembayaran === 0 ? (v.dpLunas ? 'DP_LUNAS' : 'LUNAS') : pay.statusPembayaran;
  var expected = nominalKasPembayaran_(pay, kas);
  var dpTanpaNominal = pay.statusPembayaran === 'DP' && expected <= 0;
  var parent = links.byId[pay.parentPembayaranId];
  var pelunasanYatim = !batal && pelunasan && (!parent || parent.statusPembayaran === 'DIBATALKAN');
  v.pemasukanPerluDicek = kas !== expected || dpTanpaNominal || pelunasanYatim || (links.income[pay.id] || []).length > 1;
  if (!batal && v.pemasukanPerluDicek) { v.statusTampilan = 'PERIKSA_PEMASUKAN'; }
  v.bisaPulihkanPemasukan = v.pemasukanPerluDicek &&
    (batal || (!pelunasanYatim && kas === 0 && expected > 0 && /^PAY-WEB-/.test(pay.id)));
  v.bisaBayarTagihan = !batal && !pelunasan && !v.pemasukanPerluDicek && !children.length &&
    v.sisaPembayaran > 0 && inList_(pay.statusPembayaran, ['DP','BELUM_LUNAS']);
  return v;
}

function getPembayaran(token, filter) {
  return guard_(token, function () {
    var f = normFilter_(filter);
    var jenis = up_(filter && filter.jenisPembayaran);
    var ctx = buildContext_();
    var list = [];
    for (var i = 0; i < ctx.pembayaran.length; i++) {
      var pay = ctx.pembayaran[i];
      if (f.kosId && pay.kosId !== f.kosId) { continue; }
      if (f.kamarId && pay.kamarId !== f.kamarId) { continue; }
      if (f.penghuniId && pay.penghuniId !== f.penghuniId) { continue; }
      if (f.status && pay.statusPembayaran !== f.status) { continue; }
      if (jenis && pay.jenisPembayaran !== jenis) { continue; }
      if ((f.tanggalMulai || f.tanggalAkhir) && !inRange_(pay.tanggalPembayaran, f.tanggalMulai, f.tanggalAkhir)) { continue; }
      var v = payView_(ctx, pay);
      if (!matchQ_(f.q, [v.namaPenghuni, v.nomorKamar, v.namaKos, v.catatan])) { continue; }
      list.push(v);
    }
    list.sort(function (a, b) {
      var x = normDate_(a.tanggalPembayaran) + '|' + str_(a.createdAt);
      var y = normDate_(b.tanggalPembayaran) + '|' + str_(b.createdAt);
      return x < y ? 1 : (x > y ? -1 : 0);
    });
    return ok_('Berhasil', list);
  });
}

// Piutang yang masih terbuka, termasuk penghuni yang sudah keluar.
// Saldo yang belum dapat direkonsiliasi ditampilkan terpisah agar tidak
// otomatis ditagih ulang ketika pencatatan pemasukan belum selesai.
function dataPiutang_(ctx, kosId, penghuniId) {
  var links = pembayaranLinks_(ctx);
  var items = [], total = 0, sisaDP = 0, belumLunas = 0, perluDicek = 0;
  ctx.pembayaran.forEach(function (pay) {
    if (kosId && pay.kosId !== kosId) { return; }
    if (penghuniId && pay.penghuniId !== penghuniId) { return; }
    if (pay.statusPembayaran === 'DIBATALKAN' || pay.jenisTransaksi === 'PELUNASAN_DP') { return; }
    var children = links.children[pay.id] || [];
    if (pay.statusPembayaran === 'LUNAS' && !children.length &&
        (links.income[pay.id] || []).length <= 1 && kasDicatat_(links,pay.id) === (Number(pay.total)||0)) { return; }
    var v = payView_(ctx, pay);
    var bermasalah = v.pemasukanPerluDicek || children.some(function (child) {
      return payView_(ctx, child).pemasukanPerluDicek;
    });
    if (!(v.sisaPembayaran > 0) && !bermasalah) { return; }
    var siapTagih = v.bisaBayarTagihan && !bermasalah;
    if (!siapTagih) {
      perluDicek++;
    } else {
      total += v.sisaPembayaran;
      if (pay.statusPembayaran === 'DP') sisaDP += v.sisaPembayaran;
      else belumLunas += v.sisaPembayaran;
    }
    var tenant = ctx.penghuniById[pay.penghuniId];
    var end = str_(pay.tanggalBerakhir);
    items.push(Object.assign({}, v, {
      nomorHp:tenant ? str_(tenant.nomorHp) : '',
      statusPenghuni:tenant ? str_(tenant.status) : '',
      sisaHari:isYmd_(end) ? diffDays_(end, ctx.today) : null,
      siapTagih:siapTagih, perluDicek:!siapTagih
    }));
  });
  items.sort(function (a,b) {
    var ax = a.sisaHari === null ? 999999 : a.sisaHari;
    var bx = b.sisaHari === null ? 999999 : b.sisaHari;
    return ax-bx || naturalCmp_(a.namaPenghuni, b.namaPenghuni);
  });
  return {items:items, total:Math.round(total*100)/100, sisaDP:Math.round(sisaDP*100)/100,
    belumLunas:Math.round(belumLunas*100)/100, perluDicek:perluDicek,
    jumlahTagihan:items.length-perluDicek};
}

function getPiutang(token, filter) {
  return guard_(token, function () {
    return ok_('Berhasil', dataPiutang_(buildContext_(), str_(filter && filter.kosId)));
  });
}

function getReminderInfo(token, id) {
  return guard_(token, function () {
    var ctx=buildContext_(), tenant=ctx.penghuniById[reqStr_(id,'Penghuni')];
    if (!tenant) throw new Error('Penghuni tidak ditemukan.');
    var view=penghuniView_(ctx,tenant);
    return ok_('Berhasil',{id:tenant.id,nama:view.nama,nomorHp:view.nomorHp,namaKos:view.namaKos,
      nomorKamar:view.nomorKamar,status:view.status,tanggalBerakhir:view.tanggalBerakhir,
      tagihan:dataPiutang_(ctx,'',tenant.id)});
  });
}

function getSearchIndex(token) {
  return guard_(token, function () {
    var ctx = buildContext_();
    var items = [];
    ctx.kos.forEach(function(kos) {
      items.push({jenis:'kos',id:kos.id,kosId:kos.id,nama:kos.namaKos,
        detail: str_(kos.alamat),status:kos.status});
    });
    ctx.rooms.forEach(function(room) {
      items.push({jenis:'kamar',id:room.id,kosId:room.kosId,nama:'Kamar '+room.nomorKamar,
        nomorKamar:room.nomorKamar,namaKos:room.namaKos,namaPenghuni:room.namaPenghuni,status:room.status,
        penghuniId:room.penghuniId});
    });
    ctx.penghuni.forEach(function(p) {
      var kamar = ctx.kamarById[p.kamarId], kos = ctx.kosById[p.kosId];
      items.push({jenis:'penghuni',id:p.id,kosId:p.kosId,nama:p.nama,status:p.status,
        namaKos:kos ? kos.namaKos : '',nomorKamar:kamar ? str_(kamar.nomorKamar) : ''});
    });
    return ok_('Berhasil', items);
  });
}

function getPembayaranPenghuni(token, penghuniId) {
  return guard_(token, function () {
    var id = reqStr_(penghuniId,'Penghuni');
    return getPembayaran(token,{penghuniId:id});
  });
}

// Satu eksekusi Apps Script. readRows_ memakai cache per-eksekusi, sehingga
// tabel yang dipakai Dashboard dan master kos tidak dibaca dua kali.
function getBootstrap(token, filter) {
  return guard_(token, function () {
    var ctx = buildContext_();
    var options = getOptions(token);
    var kos = kosHasil_(ctx, {});
    var dashboard = dashboardHasil_(ctx, filter || {});
    if (!options.success) return options;
    if (!kos.success) return kos;
    if (!dashboard.success) return dashboard;
    return ok_('Berhasil',{options:options.data,kos:kos.data,dashboard:dashboard.data});
  });
}

function getPembayaranById(token, id) {
  return guard_(token, function () {
    var ctx = buildContext_();
    var pay = findById_(ctx.pembayaran, id);
    if (!pay) { throw new Error('Pembayaran tidak ditemukan.'); }
    return ok_('Berhasil', payView_(ctx, pay));
  });
}

function mulaiPeriodeSewa_(ctx, penghuni, tanggalMulai, tanggalPembayaran) {
  var info = sewaInfo_(ctx, penghuni);
  if (isYmd_(info.tanggalBerakhir)) {
    return addDays_(info.tanggalBerakhir, 1);
  }
  return str_(tanggalMulai) ? reqDate_(tanggalMulai, 'Tanggal mulai') : tanggalPembayaran;
}

function calcStandar_(ctx, penghuni, kamar, data, tglBayar) {
  var satuan = up_(data.satuanSewa);
  if (!inList_(satuan, SATUAN_SEWA)) { throw new Error('Satuan sewa harus HARIAN, MINGGUAN, atau BULANAN.'); }
  var harga = kamar[HARGA_FIELD[satuan]];
  if (harga === '' || harga === null || harga === undefined || !(Number(harga) > 0)) {
    throw new Error('Harga ' + satuan.toLowerCase() + ' belum diisi untuk kamar ini.');
  }
  harga = Number(harga);
  var durasi = parseNumber_(data.durasi);
  var maxDur = { HARIAN: 3650, MINGGUAN: 520, BULANAN: 120 };
  if (isNaN(durasi) || durasi < 1 || Math.floor(durasi) !== durasi || durasi > maxDur[satuan]) {
    throw new Error('Durasi harus bilangan bulat 1 sampai ' + maxDur[satuan] + '.');
  }
  var diskon = optMoney_(data.diskon, 'Diskon');
  if (diskon === '') { diskon = 0; }
  var start = mulaiPeriodeSewa_(ctx, penghuni, data.tanggalMulai, tglBayar);
  var end;
  if (satuan === 'HARIAN') { end = addDays_(start, durasi - 1); }
  else if (satuan === 'MINGGUAN') { end = addDays_(start, durasi * 7 - 1); }
  else { end = addDays_(addMonths_(start, durasi), -1); }
  var gross = Math.round(harga * durasi * 100) / 100;
  if (diskon > gross) { throw new Error('Diskon tidak boleh melebihi harga sewa.'); }
  return {
    satuanSewa: satuan,
    durasi: durasi,
    tanggalMulai: start,
    tanggalBerakhir: end,
    hargaDasar: harga,
    diskon: diskon,
    total: Math.round((gross - diskon) * 100) / 100
  };
}

function calcCustom_(ctx, penghuni, kamar, data, tglBayar) {
  if (!penghuni || penghuni.status !== 'AKTIF') throw new Error('Tarif Custom hanya berlaku untuk penghuni aktif.');
  var harga = Number(penghuni.customHarga);
  if (!(harga > 0)) throw new Error('Penghuni ini belum memiliki tarif Custom. Atur tarif Custom pada data penghuni terlebih dahulu.');
  var satuan = up_(penghuni.customSatuan) || 'BULANAN';
  if (!inList_(satuan, SATUAN_SEWA)) { throw new Error('Satuan tarif Custom penghuni tidak valid.'); }
  if (str_(data.satuanSewa) && up_(data.satuanSewa) !== satuan) {
    throw new Error('Tarif Custom penghuni menggunakan satuan ' + satuan + '.');
  }
  var durasi = parseNumber_(data.durasi);
  var maxDur = { HARIAN: 3650, MINGGUAN: 520, BULANAN: 120 };
  if (isNaN(durasi) || durasi < 1 || Math.floor(durasi) !== durasi || durasi > maxDur[satuan]) throw new Error('Durasi harus bilangan bulat 1 sampai ' + maxDur[satuan] + '.');
  var start = mulaiPeriodeSewa_(ctx, penghuni, data.tanggalMulai, tglBayar);
  var end = satuan === 'HARIAN' ? addDays_(start, durasi - 1)
    : (satuan === 'MINGGUAN' ? addDays_(start, durasi * 7 - 1) : addDays_(addMonths_(start, durasi), -1));
  var diskon = optMoney_(data.diskon, 'Diskon');
  if (diskon === '') diskon = 0;
  var gross = Math.round(harga * durasi * 100) / 100;
  if (diskon > gross) throw new Error('Diskon tidak boleh melebihi harga Custom.');
  return { satuanSewa:satuan, durasi:durasi, tanggalMulai:start, tanggalBerakhir:end, hargaDasar:harga, diskon:diskon, total:Math.round((gross-diskon)*100)/100 };
}

function calcTentatif_(data) {
  var start = reqDate_(data.tanggalMulai, 'Tanggal mulai');
  var end = reqDate_(data.tanggalBerakhir, 'Tanggal berakhir');
  if (end < start) { throw new Error('Tanggal berakhir tidak boleh sebelum tanggal mulai.'); }
  var total = reqMoney_(data.total, 'Total pembayaran', false);
  var satuan = up_(data.satuanSewa);
  var durasi;
  if (str_(data.durasi)) {
    durasi = parseNumber_(data.durasi);
    if (isNaN(durasi) || durasi <= 0 || durasi > 100000) { throw new Error('Durasi tidak valid.'); }
    if (!satuan) { satuan = 'HARIAN'; }
    if (!inList_(satuan, SATUAN_SEWA)) { throw new Error('Satuan sewa harus HARIAN, MINGGUAN, atau BULANAN.'); }
  } else {
    durasi = diffDays_(end, start) + 1;
    satuan = 'HARIAN';
  }
  return { satuanSewa: satuan, durasi: durasi, tanggalMulai: start, tanggalBerakhir: end, hargaDasar: 0, diskon: 0, total: total };
}

function syncPemasukan_(pay, kos, kamar, penghuni, nominalDibayar) {
  var rows = readRows_('PEMASUKAN');
  var linked = [];
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].pembayaranId === pay.id) { linked.push(rows[i]); }
  }
  var existing = linked.length ? linked[0] : null;
  var nominal = 0;
  if (pay.statusPembayaran === 'LUNAS') {
    nominal = Number(pay.total);
  } else if (pay.statusPembayaran === 'DP') {
    if (nominalDibayar !== null && nominalDibayar !== undefined) { nominal = nominalDibayar; }
    else { nominal = nominalKasPembayaran_(pay, existing ? Number(existing.nominal) : 0); }
    if (nominal > Number(pay.total)) { throw new Error('Nominal DP tidak boleh melebihi total.'); }
  }
  if (!(nominal > 0)) {
    for (var z = linked.length - 1; z >= 0; z--) { deleteRow_('PEMASUKAN', linked[z]._row); }
    return '';
  }
  var obj = {
    kosId: pay.kosId,
    pembayaranId: pay.id,
    tanggal: pay.tanggalPembayaran,
    kategori: 'SEWA',
    keterangan: pay.jenisTransaksi === 'PELUNASAN_DP' ? ('Pelunasan tagihan kamar ' + str_(kamar.nomorKamar) + ' a.n. ' + penghuni.nama) : ((pay.jenisTransaksi === 'PERPANJANGAN' ? 'Perpanjangan sewa kamar ' : 'Sewa kamar ') + str_(kamar.nomorKamar) + ' a.n. ' + penghuni.nama + ' (' + pay.tanggalMulai + ' s/d ' + pay.tanggalBerakhir + ')'),
    nominal: nominal,
    metodePembayaran: pay.metodePembayaran,
    catatan: 'Otomatis dari pembayaran ' + pay.id,
    updatedAt: now_()
  };
  if (existing) {
    updateRow_('PEMASUKAN', existing._row, obj);
    for (var d = linked.length - 1; d >= 1; d--) { deleteRow_('PEMASUKAN', linked[d]._row); }
    return existing.id;
  }
  var id = newId_('INC');
  obj.id = id;
  obj.createdAt = obj.updatedAt;
  appendRow_('PEMASUKAN', obj);
  return id;
}

function catatLogPembayaran_(action, id, description) {
  try { logActivity_(action, 'PEMBAYARAN', id, description); } catch (e) { }
}

function idPermintaanPembayaran_(data) {
  var requestId = str_(data.requestId).toUpperCase();
  if (!requestId) { return ''; }
  if (!/^[A-F0-9]{32}$/.test(requestId)) { throw new Error('ID permintaan pembayaran tidak valid.'); }
  return 'PAY-WEB-' + requestId;
}

function syncBarisPembayaran_(ctx, pay) {
  var penghuni = ctx.penghuniById[pay.penghuniId];
  var kamar = ctx.kamarById[pay.kamarId];
  var kos = ctx.kosById[pay.kosId];
  if (pay.statusPembayaran !== 'DIBATALKAN' && (!penghuni || !kamar || !kos)) {
    throw new Error('Data terkait pembayaran tidak lengkap.');
  }
  return syncPemasukan_(pay, kos, kamar, penghuni, null);
}

function prosesSewaBaru_(ctx, data, perpanjangan, preview) {
  var jenisTransaksi = perpanjangan ? 'PERPANJANGAN' : 'SEWA';
  var requestId = idPermintaanPembayaran_(data);
  var existing = !preview && requestId ? findById_(ctx.pembayaran, requestId) : null;
  if (existing) {
    if (existing.penghuniId !== str_(data.penghuniId) || existing.jenisTransaksi !== jenisTransaksi ||
        existing.statusPembayaran === 'DIBATALKAN') { throw new Error('ID permintaan sudah dipakai.'); }
    return hasilSewaBaru_(ctx, existing, perpanjangan);
  }
  var penghuni = ctx.penghuniById[str_(data.penghuniId)];
  if (!penghuni || penghuni.status !== 'AKTIF') { throw new Error('Penghuni aktif tidak ditemukan.'); }
  if (ctx.pembayaran.some(function (pay) {
    return pay.penghuniId === penghuni.id && /^PAY-WEB-/.test(pay.id) && payView_(ctx, pay).bisaPulihkanPemasukan;
  })) {
    throw new Error('Ada pencatatan pemasukan yang tertunda. Pilih Ulangi Pencatatan di menu Pembayaran.');
  }
  var kamar = ctx.kamarById[penghuni.kamarId];
  if (!kamar || (str_(data.kamarId) && str_(data.kamarId) !== kamar.id)) {
    throw new Error('Kamar penghuni tidak ditemukan atau sudah berubah.');
  }
  if (!ctx.kosById[kamar.kosId] || (str_(data.kosId) && str_(data.kosId) !== kamar.kosId)) {
    throw new Error('Kos penghuni tidak ditemukan atau sudah berubah.');
  }
  var jenis = up_(data.jenisPembayaran) || 'STANDAR';
  var calcData = data;
  if (perpanjangan) {
    var lastPay = (ctx.payByPenghuni[penghuni.id] || []).reduce(function (last, pay) {
      return pay.jenisTransaksi !== 'PELUNASAN_DP' && isYmd_(str_(pay.tanggalBerakhir)) &&
        (!last || pay.tanggalBerakhir > last.tanggalBerakhir) ? pay : last;
    }, null);
    jenis = Number(penghuni.customHarga) > 0 ? 'CUSTOM' : 'STANDAR';
    calcData = {
      satuanSewa: str_(data.satuanSewa) || (jenis === 'CUSTOM' ? '' : (lastPay && lastPay.satuanSewa) || 'BULANAN'),
      durasi: str_(data.durasi) || (lastPay && Number(lastPay.durasi) > 0 ? lastPay.durasi : 1),
      diskon: data.diskon
    };
  }
  if (jenis === 'TENTATIF') { jenis = 'CUSTOM'; }
  if (!inList_(jenis, ['STANDAR','CUSTOM'])) { throw new Error('Jenis pembayaran harus STANDAR atau CUSTOM.'); }
  var tgl = !perpanjangan && str_(data.tanggalPembayaran) ? reqDate_(data.tanggalPembayaran, 'Tanggal pembayaran') : ctx.today;
  var calc = jenis === 'CUSTOM' ? calcCustom_(ctx, penghuni, kamar, calcData, tgl) : calcStandar_(ctx, penghuni, kamar, calcData, tgl);
  var metode = up_(data.metodePembayaran) || 'TUNAI';
  if (!inList_(metode, METODE_PEMBAYARAN)) { throw new Error('Metode pembayaran tidak valid.'); }
  var status = perpanjangan ? 'LUNAS' : up_(data.statusPembayaran) || 'LUNAS';
  if (!inList_(status, ['LUNAS','DP','BELUM_LUNAS'])) {
    throw new Error('Status pembayaran harus LUNAS, DP, atau BELUM_LUNAS.');
  }
  var dibayar = status === 'LUNAS' ? calc.total : 0;
  if (status === 'DP') {
    dibayar = reqMoney_(data.nominalDibayar, 'Nominal DP', true);
    if (dibayar >= calc.total) { throw new Error('Nominal DP harus kurang dari total. Pilih LUNAS jika dibayar penuh.'); }
  }
  var row = Object.assign({}, calc, {
    kosId:kamar.kosId, kamarId:kamar.id, penghuniId:penghuni.id, tanggalPembayaran:tgl,
    jenisPembayaran:jenis, nominalDibayar:dibayar, sisaPembayaran:Math.round((calc.total - dibayar) * 100) / 100,
    parentPembayaranId:'', jenisTransaksi:jenisTransaksi, metodePembayaran:metode,
    statusPembayaran:status, catatan:txt_(data.catatan, 'Catatan', 1000)
  });
  ensureNoPaymentOverlap_(ctx.pembayaran, row, '');
  var kutipan = JSON.stringify(row);
  if (preview) {
    return ok_('Periksa rincian sebelum menyimpan.', Object.assign(pub_(row), { kutipan:kutipan }));
  }
  if (data.kutipan && data.kutipan !== kutipan) {
    throw new Error('Rincian pembayaran berubah. Periksa kembali pratinjau sebelum menyimpan.');
  }
  row.id = requestId || newId_('PAY');
  row.updatedAt = row.createdAt = now_();
  appendRow_('PEMBAYARAN', row);
  catatLogPembayaran_('CREATE', row.id, 'Catat ' + jenisTransaksi + ' ' + row.id);
  return hasilSewaBaru_(ctx, row, perpanjangan);
}

function hasilSewaBaru_(ctx, row, perpanjangan) {
  var pemasukanId = syncBarisPembayaran_(ctx, row);
  var statusKamar = refreshKamarStatus_(row.kamarId);
  return ok_(perpanjangan ? 'Masa sewa berhasil diperpanjang.' : 'Pembayaran berhasil disimpan.', {
    id:row.id, jenisPembayaran:row.jenisPembayaran, satuanSewa:row.satuanSewa, durasi:row.durasi,
    tanggalMulai:row.tanggalMulai, tanggalBerakhir:row.tanggalBerakhir, hargaDasar:row.hargaDasar,
    diskon:row.diskon, total:row.total, pemasukanId:pemasukanId, statusKamar:statusKamar
  });
}

function previewPembayaran(token, data) {
  return guard_(token, function () {
    return prosesSewaBaru_(buildContext_(), data || {}, data && data.perpanjangan === true, true);
  });
}

function savePembayaran(token, data) {
  return guardWrite_(token, function () {
    data = data || {};
    if (str_(data.id)) { return updatePembayaran_(data); }
    return prosesSewaBaru_(buildContext_(), data, false, false);
  });
}

function updatePembayaran_(data) {
  var ctx = buildContext_();
  var pay = findById_(ctx.pembayaran, data.id);
  if (!pay) { throw new Error('Pembayaran tidak ditemukan.'); }
  if (pay.statusPembayaran === 'DIBATALKAN') { throw new Error('Pembayaran yang dibatalkan tidak dapat diubah.'); }
  if (pay.jenisTransaksi === 'PELUNASAN_DP' || (pembayaranLinks_(ctx).children[pay.id] || []).length) {
    throw new Error('Pembayaran dengan pelunasan aktif harus diselesaikan dari transaksi pelunasan terkait.');
  }
  var status = up_(data.statusPembayaran) || pay.statusPembayaran;
  if (!inList_(status, ['LUNAS','DP','BELUM_LUNAS'])) {
    throw new Error('Status pembayaran harus LUNAS, DP, atau BELUM_LUNAS.');
  }
  var metode = up_(data.metodePembayaran) || pay.metodePembayaran;
  if (!inList_(metode, METODE_PEMBAYARAN)) { throw new Error('Metode pembayaran tidak valid.'); }
  var total = Number(pay.total) || 0;
  var dibayar = status === 'LUNAS' ? total : 0;
  if (status === 'DP') {
    dibayar = str_(data.nominalDibayar) ? reqMoney_(data.nominalDibayar, 'Nominal DP', true) :
      nominalKasPembayaran_(pay, kasDicatat_(pembayaranLinks_(ctx), pay.id));
    if (!(dibayar > 0 && dibayar < total)) { throw new Error('Nominal DP harus lebih dari nol dan kurang dari total.'); }
  }
  var changes = {
    tanggalPembayaran: str_(data.tanggalPembayaran) ? reqDate_(data.tanggalPembayaran, 'Tanggal pembayaran') : pay.tanggalPembayaran,
    metodePembayaran: metode, statusPembayaran: status, nominalDibayar: dibayar,
    sisaPembayaran: Math.round((total - dibayar) * 100) / 100,
    catatan: has_(data, 'catatan') ? txt_(data.catatan, 'Catatan', 1000) : pay.catatan, updatedAt:now_()
  };
  var merged = Object.assign({}, pay, changes);
  updateRow_('PEMBAYARAN', pay._row, changes);
  var pemasukanId = syncBarisPembayaran_(ctx, merged);
  catatLogPembayaran_('UPDATE', pay.id, 'Ubah pembayaran ' + pay.id + ' (status ' + status + ')');
  return ok_('Pembayaran berhasil diperbarui.', { id: pay.id, pemasukanId: pemasukanId });
}

function bayarTagihan(token, id, data) {
  return guardWrite_(token, function () {
    data = data || {};
    var ctx = buildContext_();
    var original = findById_(ctx.pembayaran, id);
    if (!original || !inList_(original.statusPembayaran, ['DP','BELUM_LUNAS']) || original.jenisTransaksi === 'PELUNASAN_DP') {
      throw new Error('Tagihan aktif belum lunas tidak ditemukan.');
    }
    var requestId = idPermintaanPembayaran_(data);
    var links = pembayaranLinks_(ctx);
    var children = links.children[original.id] || [];
    var child = requestId ? links.byId[requestId] : null;
    if (child) {
      if (child.parentPembayaranId !== original.id || child.statusPembayaran !== 'LUNAS' || child.jenisTransaksi !== 'PELUNASAN_DP') {
        throw new Error('ID permintaan sudah dipakai.');
      }
    } else {
      if (children.length) { throw new Error('Tagihan sudah memiliki pelunasan. Periksa daftar Pembayaran.'); }
      var view = payView_(ctx, original);
      if (!view.bisaBayarTagihan) { throw new Error('Tagihan atau pemasukan awal perlu diperiksa sebelum dilunasi.'); }
      var remaining = view.sisaPembayaran;
      if (str_(data.sisaDikonfirmasi) && Number(data.sisaDikonfirmasi) !== remaining) {
        throw new Error('Sisa tagihan berubah. Muat ulang dan periksa nominalnya.');
      }
      var tgl = str_(data.tanggalPembayaran) ? reqDate_(data.tanggalPembayaran, 'Tanggal pelunasan') : ctx.today;
      var metode = up_(data.metodePembayaran) || up_(original.metodePembayaran) || 'TUNAI';
      if (!inList_(metode, METODE_PEMBAYARAN)) { throw new Error('Metode pembayaran tidak valid.'); }
      var ts = now_();
      child = {
        id:requestId || newId_('PAY'), kosId:original.kosId, kamarId:original.kamarId, penghuniId:original.penghuniId,
        tanggalPembayaran:tgl, jenisPembayaran:original.jenisPembayaran, satuanSewa:original.satuanSewa,
        durasi:0, tanggalMulai:'', tanggalBerakhir:'', hargaDasar:0, diskon:0, total:remaining,
        nominalDibayar:remaining, sisaPembayaran:0, parentPembayaranId:original.id, jenisTransaksi:'PELUNASAN_DP',
        metodePembayaran:metode, statusPembayaran:'LUNAS', catatan:txt_(data.catatan, 'Catatan', 500),
        createdAt:ts, updatedAt:ts
      };
      appendRow_('PEMBAYARAN', child);
      catatLogPembayaran_('CREATE', child.id, 'Catat pelunasan tagihan ' + original.id);
    }
    var pemasukanId = syncBarisPembayaran_(ctx, child);
    return ok_('Tagihan berhasil dilunasi.', {
      id:child.id, parentPembayaranId:original.id, nominalPelunasan:Number(child.total), pemasukanId:pemasukanId
    });
  });
}

function lunasiDpPembayaran(token, id, data) {
  return bayarTagihan(token, id, data);
}

function pulihkanPemasukanPembayaran(token, id) {
  return guardWrite_(token, function () {
    var ctx = buildContext_();
    var pay = findById_(ctx.pembayaran, id);
    if (!pay) { throw new Error('Pembayaran tidak ditemukan.'); }
    var view = payView_(ctx, pay);
    if (!view.bisaPulihkanPemasukan && view.pemasukanPerluDicek) {
      throw new Error('Periksa nominal transaksi ini melalui laporan audit pembayaran.');
    }
    if (view.bisaPulihkanPemasukan) {
      syncBarisPembayaran_(ctx, pay);
      catatLogPembayaran_('SYNC', pay.id, 'Pulihkan pemasukan transaksi ' + pay.id);
    }
    refreshKamarStatus_(pay.kamarId);
    return ok_('Pemasukan sudah disinkronkan.', { id:pay.id });
  });
}

function deletePembayaran(token, id) {
  return guardWrite_(token, function () {
    var ctx = buildContext_(), pay = findById_(ctx.pembayaran, id);
    if (!pay) { throw new Error('Pembayaran tidak ditemukan.'); }
    if (up_(pay.statusPembayaran) === 'DIBATALKAN') { throw new Error('Pembayaran sudah dibatalkan.'); }
    var children = ctx.pembayaran.filter(function (x) { return str_(x.parentPembayaranId) === str_(pay.id) && up_(x.statusPembayaran) !== 'DIBATALKAN'; });
    if (children.length) { throw new Error('Hapus pelunasan DP terlebih dahulu sebelum menghapus pembayaran DP utama.'); }
    var inc = readRows_('PEMASUKAN');
    for (var i = inc.length - 1; i >= 0; i--) if (inc[i].pembayaranId === pay.id) deleteRow_('PEMASUKAN', inc[i]._row);
    deleteRow_('PEMBAYARAN', pay._row);
    refreshKamarStatus_(pay.kamarId);
    logActivity_('DELETE', 'PEMBAYARAN', pay.id, 'Hapus pembayaran ' + pay.id);
    return ok_('Pembayaran berhasil dihapus.', { deleted: true, id: pay.id });
  });
}

function perpanjangMasaSewa(token, data) {
  return guardWrite_(token, function () {
    return prosesSewaBaru_(buildContext_(), data || {}, true, false);
  });
}

function voidPembayaran(token, id, alasan) {
  return guardWrite_(token, function () {
    var ctx = buildContext_();
    var pay = findById_(ctx.pembayaran, id);
    if (!pay) { throw new Error('Pembayaran tidak ditemukan.'); }
    if ((pembayaranLinks_(ctx).children[pay.id] || []).length) {
      throw new Error('Void pelunasan terlebih dahulu sebelum membatalkan tagihan awal.');
    }
    var reason = txt_(alasan, 'Alasan', 500);
    if (!reason) { throw new Error('Alasan pembatalan wajib diisi.'); }
    if (pay.statusPembayaran !== 'DIBATALKAN') {
      var note = (pay.catatan ? pay.catatan + '\n' : '') + '[DIBATALKAN ' + ctx.today + '] ' + reason;
      updateRow_('PEMBAYARAN', pay._row, { statusPembayaran:'DIBATALKAN', catatan:note, updatedAt:now_() });
      pay.statusPembayaran = 'DIBATALKAN';
      catatLogPembayaran_('VOID', pay.id, 'Batalkan pembayaran ' + pay.id + ': ' + reason);
    }
    syncBarisPembayaran_(ctx, pay);
    var st = refreshKamarStatus_(pay.kamarId);
    return ok_('Pembayaran dibatalkan dan masa sewa dihitung ulang.', { id:pay.id, statusKamar:st });
  });
}

// ================================================================
// KATEGORI
// ================================================================
function katView_(ctx, r, kosById) {
  var v = pub_(r);
  v.namaKos = r.kosId && kosById[r.kosId] ? kosById[r.kosId].namaKos : '';
  v.cakupan = r.kosId ? 'KOS' : 'SEMUA';
  return v;
}

function getKategori(token, jenis, kosId) {
  return guard_(token, function () {
    var j = up_(jenis);
    if (j && !inList_(j, JENIS_KATEGORI)) { throw new Error('Jenis kategori harus PEMASUKAN atau PENGELUARAN.'); }
    var kid = str_(kosId);
    var rows = readRows_('KATEGORI');
    var kosById = indexBy_(readRows_('KOS'), 'id');
    var list = [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (j && r.jenis !== j) { continue; }
      if (kid && r.kosId && r.kosId !== kid) { continue; }
      list.push(katView_(null, r, kosById));
    }
    list.sort(function (a, b) {
      var x = a.jenis + '|' + a.namaKategori, y = b.jenis + '|' + b.namaKategori;
      return x < y ? -1 : (x > y ? 1 : 0);
    });
    return ok_('Berhasil', list);
  });
}

function kategoriDipakai_(kat) {
  var tbl = kat.jenis === 'PEMASUKAN' ? 'PEMASUKAN' : 'PENGELUARAN';
  var rows = readRows_(tbl);
  var name = up_(kat.namaKategori);
  for (var i = 0; i < rows.length; i++) {
    if (up_(rows[i].kategori) === name && (!kat.kosId || rows[i].kosId === kat.kosId)) { return true; }
  }
  return false;
}

function saveKategori(token, data) {
  return guardWrite_(token, function () {
    data = data || {};
    var rows = readRows_('KATEGORI');
    var existing = null;
    if (str_(data.id)) {
      existing = findById_(rows, data.id);
      if (!existing) { throw new Error('Kategori tidak ditemukan.'); }
    }
    var jenis = existing ? existing.jenis : up_(data.jenis);
    if (!inList_(jenis, JENIS_KATEGORI)) { throw new Error('Jenis kategori harus PEMASUKAN atau PENGELUARAN.'); }
    var kosId = existing ? existing.kosId : str_(data.kosId);
    if (existing && has_(data, 'jenis') && str_(data.jenis) && up_(data.jenis) !== existing.jenis) {
      throw new Error('Jenis kategori tidak dapat diubah.');
    }
    if (existing && has_(data, 'kosId') && str_(data.kosId) !== existing.kosId) {
      throw new Error('Cakupan kos kategori tidak dapat diubah.');
    }
    if (kosId && !findById_(readRows_('KOS'), kosId)) { throw new Error('Kos tidak ditemukan.'); }
    var nama = txt_(reqStr_(has_(data, 'namaKategori') || !existing ? data.namaKategori : existing.namaKategori, 'Nama kategori'), 'Nama kategori', 50).toUpperCase().replace(/\s+/g, '_');
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (r.jenis === jenis && r.kosId === kosId && up_(r.namaKategori) === nama && (!existing || r.id !== existing.id)) {
        throw new Error('Kategori sudah ada.');
      }
    }
    var status = up_(pick_(data, 'status', existing)) || 'AKTIF';
    if (!inList_(status, KOS_STATUS)) { throw new Error('Status kategori harus AKTIF atau NONAKTIF.'); }
    if (existing) {
      if (existing.namaKategori !== nama && kategoriDipakai_(existing)) {
        throw new Error('Kategori sudah dipakai transaksi sehingga tidak dapat diganti nama. Nonaktifkan lalu buat kategori baru.');
      }
      updateRow_('KATEGORI', existing._row, { namaKategori: nama, status: status, updatedAt: now_() });
      logActivity_('UPDATE', 'KATEGORI', existing.id, 'Ubah kategori ' + nama);
      return ok_('Kategori berhasil diperbarui.', { id: existing.id });
    }
    var id = newId_('KAT');
    var ts = now_();
    appendRow_('KATEGORI', { id: id, kosId: kosId, jenis: jenis, namaKategori: nama, status: status, createdAt: ts, updatedAt: ts });
    logActivity_('CREATE', 'KATEGORI', id, 'Tambah kategori ' + jenis + ' ' + nama);
    return ok_('Kategori berhasil ditambahkan.', { id: id });
  });
}

function deleteKategori(token, id) {
  return guardWrite_(token, function () {
    var rows = readRows_('KATEGORI');
    var kat = findById_(rows, id);
    if (!kat) { throw new Error('Kategori tidak ditemukan.'); }
    if (kategoriDipakai_(kat)) {
      updateRow_('KATEGORI', kat._row, { status: 'NONAKTIF', updatedAt: now_() });
      logActivity_('DEACTIVATE', 'KATEGORI', kat.id, 'Kategori ' + kat.namaKategori + ' dinonaktifkan karena dipakai transaksi');
      return ok_('Kategori sudah dipakai transaksi, sehingga status diubah menjadi NONAKTIF.', { deleted: false, status: 'NONAKTIF' });
    }
    deleteRow_('KATEGORI', kat._row);
    logActivity_('DELETE', 'KATEGORI', kat.id, 'Hapus kategori ' + kat.namaKategori);
    return ok_('Kategori berhasil dihapus.', { deleted: true });
  });
}

function kategoriBoleh_(kategoriRows, jenis, kosId, kategori) {
  var k = up_(kategori);
  var anyOfJenis = false;
  for (var i = 0; i < kategoriRows.length; i++) {
    var r = kategoriRows[i];
    if (r.jenis !== jenis) { continue; }
    anyOfJenis = true;
    if (r.status === 'AKTIF' && up_(r.namaKategori) === k && (!r.kosId || r.kosId === kosId)) { return true; }
  }
  return !anyOfJenis;
}

// ================================================================
// PEMASUKAN
// ================================================================
function moneyList_(rows, ctx, f, tanggalKey) {
  var items = [];
  var total = 0;
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    if (f.kosId && r.kosId !== f.kosId) { continue; }
    if (f.kategori && up_(r.kategori) !== up_(f.kategori)) { continue; }
    if ((f.tanggalMulai || f.tanggalAkhir) && !inRange_(r[tanggalKey], f.tanggalMulai, f.tanggalAkhir)) { continue; }
    var v = pub_(r);
    var kos = ctx.kosById[r.kosId];
    v.namaKos = kos ? kos.namaKos : '';
    v.nominal = numOrBlank_(r.nominal);
    if (!matchQ_(f.q, [v.keterangan, v.kategori, v.namaKos, v.catatan])) { continue; }
    items.push(v);
    total += Number(r.nominal) || 0;
  }
  items.sort(function (a, b) {
    var x = str_(a[tanggalKey]) + '|' + str_(a.createdAt);
    var y = str_(b[tanggalKey]) + '|' + str_(b.createdAt);
    return x < y ? 1 : (x > y ? -1 : 0);
  });
  return { items: items, total: Math.round(total * 100) / 100 };
}

function getPemasukan(token, filter) {
  return guard_(token, function () {
    var f = normFilter_(filter);
    var ctx = { kosById: indexBy_(readRows_('KOS'), 'id') };
    var res = moneyList_(readRows_('PEMASUKAN'), ctx, f, 'tanggal');
    for (var i = 0; i < res.items.length; i++) { res.items[i].otomatis = !!res.items[i].pembayaranId; }
    return ok_('Berhasil', res);
  });
}

function savePemasukan(token, data) {
  return guardWrite_(token, function () {
    data = data || {};
    var rows = readRows_('PEMASUKAN');
    var existing = null;
    if (str_(data.id)) {
      existing = findById_(rows, data.id);
      if (!existing) { throw new Error('Pemasukan tidak ditemukan.'); }
      if (existing.pembayaranId) { throw new Error('Pemasukan otomatis dari pembayaran tidak dapat diubah. Ubah atau batalkan pembayarannya.'); }
    }
    var kosId = reqStr_(pick_(data, 'kosId', existing), 'Kos');
    if (!findById_(readRows_('KOS'), kosId)) { throw new Error('Kos tidak ditemukan.'); }
    var tanggal = reqDate_(pick_(data, 'tanggal', existing), 'Tanggal');
    var kategori = up_(reqStr_(pick_(data, 'kategori', existing), 'Kategori'));
    if (kategori === 'LAINNYA' && str_(data.kategoriTambahan)) { kategori = txt_(str_(data.kategoriTambahan).toUpperCase().replace(/\s+/g, '_'), 'Kategori tambahan', 50); }
    if (kategori === 'SEWA' && !data.kategoriTambahan) { throw new Error('Kategori SEWA hanya dibuat otomatis dari pembayaran penghuni.'); }
    var kategoriRows = readRows_('KATEGORI');
    if (!inList_(kategori, KATEGORI_PEMASUKAN_MANUAL) && !str_(data.kategoriTambahan) && !kategoriBoleh_(kategoriRows, 'PEMASUKAN', kosId, kategori)) {
      throw new Error('Kategori pemasukan tidak valid.');
    }
    var nominal = reqMoney_(pick_(data, 'nominal', existing), 'Nominal', true);
    var metode = up_(pick_(data, 'metodePembayaran', existing)) || 'TUNAI';
    if (!inList_(metode, METODE_PEMBAYARAN)) { throw new Error('Metode pembayaran tidak valid.'); }
    var obj = {
      kosId: kosId,
      tanggal: tanggal,
      kategori: kategori,
      keterangan: txt_(pick_(data, 'keterangan', existing), 'Keterangan', 500),
      nominal: nominal,
      metodePembayaran: metode,
      catatan: txt_(pick_(data, 'catatan', existing), 'Catatan', 1000),
      updatedAt: now_()
    };
    if (existing) {
      updateRow_('PEMASUKAN', existing._row, obj);
      logActivity_('UPDATE', 'PEMASUKAN', existing.id, 'Ubah pemasukan ' + kategori + ' ' + nominal);
      return ok_('Pemasukan berhasil diperbarui.', { id: existing.id });
    }
    var id = newId_('INC');
    obj.id = id;
    obj.pembayaranId = '';
    obj.createdAt = obj.updatedAt;
    appendRow_('PEMASUKAN', obj);
    logActivity_('CREATE', 'PEMASUKAN', id, 'Tambah pemasukan ' + kategori + ' ' + nominal);
    return ok_('Pemasukan berhasil ditambahkan.', { id: id });
  });
}

function deletePemasukan(token, id) {
  return guardWrite_(token, function () {
    var row = findById_(readRows_('PEMASUKAN'), id);
    if (!row) { throw new Error('Pemasukan tidak ditemukan.'); }
    if (row.pembayaranId) { throw new Error('Pemasukan otomatis tidak dapat dihapus. Batalkan pembayarannya (voidPembayaran).'); }
    deleteRow_('PEMASUKAN', row._row);
    logActivity_('DELETE', 'PEMASUKAN', row.id, 'Hapus pemasukan ' + row.kategori + ' ' + row.nominal);
    return ok_('Pemasukan berhasil dihapus.', { deleted: true });
  });
}

// ================================================================
// PENGELUARAN
// ================================================================
function getPengeluaran(token, filter) {
  return guard_(token, function () {
    var f = normFilter_(filter);
    var ctx = { kosById: indexBy_(readRows_('KOS'), 'id') };
    var res = moneyList_(readRows_('PENGELUARAN'), ctx, f, 'tanggal');
    for (var i = 0; i < res.items.length; i++) { res.items[i].adaBukti = !!res.items[i].buktiFileId; }
    return ok_('Berhasil', res);
  });
}

function savePengeluaran(token, data) {
  return guardWrite_(token, function () {
    data = data || {};
    var rows = readRows_('PENGELUARAN');
    var existing = null;
    if (str_(data.id)) {
      existing = findById_(rows, data.id);
      if (!existing) { throw new Error('Pengeluaran tidak ditemukan.'); }
    }
    var kosId = reqStr_(pick_(data, 'kosId', existing), 'Kos');
    if (!findById_(readRows_('KOS'), kosId)) { throw new Error('Kos tidak ditemukan.'); }
    var tanggal = reqDate_(pick_(data, 'tanggal', existing), 'Tanggal');
    var kategori = up_(reqStr_(pick_(data, 'kategori', existing), 'Kategori'));
    if (kategori === 'LAINNYA' && str_(data.kategoriTambahan)) { kategori = txt_(str_(data.kategoriTambahan).toUpperCase().replace(/\s+/g, '_'), 'Kategori tambahan', 50); }
    if (!str_(data.kategoriTambahan) && !kategoriBoleh_(readRows_('KATEGORI'), 'PENGELUARAN', kosId, kategori)) {
      throw new Error('Kategori pengeluaran tidak valid atau tidak aktif.');
    }
    var nominal = reqMoney_(pick_(data, 'nominal', existing), 'Nominal', true);
    var metode = up_(pick_(data, 'metodePembayaran', existing)) || 'TUNAI';
    if (!inList_(metode, METODE_PEMBAYARAN)) { throw new Error('Metode pembayaran tidak valid.'); }
    var obj = {
      kosId: kosId,
      tanggal: tanggal,
      kategori: kategori,
      keterangan: txt_(pick_(data, 'keterangan', existing), 'Keterangan', 500),
      nominal: nominal,
      metodePembayaran: metode,
      catatan: txt_(pick_(data, 'catatan', existing), 'Catatan', 1000),
      updatedAt: now_()
    };
    var oldFile = existing ? existing.buktiFileId : '';
    if (data.bukti && typeof data.bukti === 'object' && str_(data.bukti.base64)) {
      var saved = saveBlobToDrive_(data.bukti, 'BUKTI_' + safeName_(kategori));
      obj.buktiFileId = saved.id;
      obj.buktiFileName = saved.name;
    } else if (existing && (data.hapusBukti === true || data.hapusBukti === 'true')) {
      obj.buktiFileId = '';
      obj.buktiFileName = '';
    }
    var id;
    if (existing) {
      updateRow_('PENGELUARAN', existing._row, obj);
      id = existing.id;
      if (has_(obj, 'buktiFileId') && oldFile && oldFile !== obj.buktiFileId) { trashFileSafe_(oldFile); }
      logActivity_('UPDATE', 'PENGELUARAN', id, 'Ubah pengeluaran ' + kategori + ' ' + nominal);
      return ok_('Pengeluaran berhasil diperbarui.', { id: id });
    }
    id = newId_('EXP');
    obj.id = id;
    if (!has_(obj, 'buktiFileId')) { obj.buktiFileId = ''; obj.buktiFileName = ''; }
    obj.createdAt = obj.updatedAt;
    appendRow_('PENGELUARAN', obj);
    logActivity_('CREATE', 'PENGELUARAN', id, 'Tambah pengeluaran ' + kategori + ' ' + nominal);
    return ok_('Pengeluaran berhasil ditambahkan.', { id: id });
  });
}

function deletePengeluaran(token, id) {
  return guardWrite_(token, function () {
    var row = findById_(readRows_('PENGELUARAN'), id);
    if (!row) { throw new Error('Pengeluaran tidak ditemukan.'); }
    deleteRow_('PENGELUARAN', row._row);
    if (row.buktiFileId) { trashFileSafe_(row.buktiFileId); }
    logActivity_('DELETE', 'PENGELUARAN', row.id, 'Hapus pengeluaran ' + row.kategori + ' ' + row.nominal);
    return ok_('Pengeluaran berhasil dihapus.', { deleted: true });
  });
}

// ================================================================
// DASHBOARD
// ================================================================
function sumByKos_(rows, from, to) {
  var map = {};
  var total = 0;
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    if (!inRange_(r.tanggal, from, to)) { continue; }
    var n = Number(r.nominal) || 0;
    map[r.kosId] = (map[r.kosId] || 0) + n;
    total += n;
  }
  return { map: map, total: total };
}

function monthlyChart_(rows, scope, keys, from, to) {
  var sums = {};
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    if (!has_(scope, r.kosId)) { continue; }
    if (!r.tanggal || !inRange_(r.tanggal, from, to)) { continue; }
    var key = r.tanggal.substring(0, 7);
    sums[key] = (sums[key] || 0) + (Number(r.nominal) || 0);
  }
  var out = [];
  for (var k = 0; k < keys.length; k++) {
    out.push({ bulan: keys[k], label: monthLabel_(keys[k]), total: Math.round((sums[keys[k]] || 0) * 100) / 100 });
  }
  return out;
}

function dashboardHasil_(ctx,filter) {
  var f = normFilter_(filter);
  var today = ctx.today;
  var monthStart = today.substring(0, 8) + '01';
  var hasRange = !!(f.tanggalMulai || f.tanggalAkhir);
  var from = f.tanggalMulai || (f.tanggalAkhir ? f.tanggalAkhir.substring(0, 8) + '01' : monthStart);
  var to = f.tanggalAkhir || (f.tanggalMulai ? monthEndOf_(f.tanggalMulai) : monthEndOf_(today));
  if (from > to) { throw new Error('Rentang tanggal tidak valid.'); }

  var scope = {};
  var scopeKos = [];
  var i;
  if (f.kosId) {
    var one = ctx.kosById[f.kosId];
    if (!one) { throw new Error('Kos tidak ditemukan.'); }
    scope[one.id] = true;
    scopeKos.push(one);
  } else {
    for (i = 0; i < ctx.kos.length; i++) {
      if (ctx.kos[i].status !== 'NONAKTIF') { scope[ctx.kos[i].id] = true; scopeKos.push(ctx.kos[i]); }
    }
  }
  var rooms = [];
  for (i = 0; i < ctx.rooms.length; i++) { if (has_(scope, ctx.rooms[i].kosId)) { rooms.push(ctx.rooms[i]); } }

  var terisi = 0, kosong = 0, perbaikan = 0, tidakTersedia = 0, segera = 0;
  for (i = 0; i < rooms.length; i++) {
    var r = rooms[i];
    if (r.status === 'KOSONG') { kosong++; }
    else if (r.status === 'PERBAIKAN') { perbaikan++; }
    else if (r.status === 'TIDAK_TERSEDIA') { tidakTersedia++; }
    else {
      terisi++;
      if (r.status === 'SEGERA_JATUH_TEMPO') { segera++; }
    }
  }
  var masaRows = daftarMasaSewa_(ctx, f.kosId, '');
  var masaCounts = ringkasMasaSewa_(masaRows);
  function daftarPerhatian(status, statusKamar) {
    return masaRows.filter(function (row) { return row.statusMasaSewa === status; }).sort(function (a, b) {
      return a.sisaHari - b.sisaHari;
    }).map(function (row) {
      return { kamarId:row.kamarId, kosId:row.kosId, namaKos:row.namaKos, nomorKamar:row.nomorKamar,
        penghuniId:row.penghuniId, namaPenghuni:row.nama, nomorHp:row.nomorHp,
        tanggalBerakhir:formatTanggalTampil_(row.tanggalBerakhir), sisaHari:row.sisaHari, status:statusKamar };
    });
  }

  var incRows = readRows_('PEMASUKAN');
  var expRows = readRows_('PENGELUARAN');
  var scopedInc = [], scopedExp = [];
  for (i = 0; i < incRows.length; i++) { if (has_(scope, incRows[i].kosId)) { scopedInc.push(incRows[i]); } }
  for (i = 0; i < expRows.length; i++) { if (has_(scope, expRows[i].kosId)) { scopedExp.push(expRows[i]); } }
  var inc = sumByKos_(scopedInc, from, to);
  var exp = sumByKos_(scopedExp, from, to);
  var piutang = dataPiutang_(ctx, f.kosId);
  var potensiKosong = rooms.reduce(function (total, room) {
    return total + (room.status === 'KOSONG' ? Math.max(0,Number(room.hargaBulanan)||0) : 0);
  },0);
  var bulanLalu = addMonths_(monthStart,-1);
  var masukBulanIni = sumByKos_(scopedInc,monthStart,monthEndOf_(today)).total;
  var masukBulanLalu = sumByKos_(scopedInc,bulanLalu,monthEndOf_(bulanLalu)).total;

  var chartFrom, chartTo;
  if (hasRange) { chartFrom = from; chartTo = to; }
  else { chartTo = to; chartFrom = addMonths_(monthStart, -11); }
  var keys = monthRange_(chartFrom.substring(0, 7), chartTo.substring(0, 7));
  var cFrom = keys[0] + '-01';
  var cTo = monthEndOf_(keys[keys.length - 1] + '-01');

  var ringkasan = [];
  for (i = 0; i < scopeKos.length; i++) {
    var kos = scopeKos[i];
    var tot = 0, ter = 0, kos0 = 0;
    for (var j = 0; j < rooms.length; j++) {
      if (rooms[j].kosId !== kos.id) { continue; }
      tot++;
      if (rooms[j].status === 'KOSONG') { kos0++; }
      if (rooms[j].status === 'DIHUNI' || rooms[j].status === 'SEGERA_JATUH_TEMPO' || rooms[j].status === 'TERLAMBAT') { ter++; }
    }
    var pi = inc.map[kos.id] || 0, po = exp.map[kos.id] || 0;
    ringkasan.push({
      kosId: kos.id,
      namaKos: kos.namaKos,
      status: kos.status,
      totalKamar: tot,
      kamarTerisi: ter,
      kamarKosong: kos0,
      persentaseHunian: tot > 0 ? round1_(ter / tot * 100) : 0,
      totalPemasukan: Math.round(pi * 100) / 100,
      totalPengeluaran: Math.round(po * 100) / 100,
      pendapatanBersih: Math.round((pi - po) * 100) / 100
    });
  }
  sortText_(ringkasan, 'namaKos', false);

  return ok_('Berhasil', {
    periode: { tanggalMulai: formatTanggalTampil_(from), tanggalAkhir: formatTanggalTampil_(to) },
    totalKos: scopeKos.length,
    totalKamar: rooms.length,
    kamarTerisi: terisi,
    kamarKosong: kosong,
    kamarPerbaikan: perbaikan,
    kamarTidakTersedia: tidakTersedia,
    penghuniAktif: masaRows.length,
    kamarSegeraJatuhTempo: segera,
    penghuniTerlambat: masaCounts.terlambat,
    totalPemasukan: Math.round(inc.total * 100) / 100,
    totalPengeluaran: Math.round(exp.total * 100) / 100,
    pendapatanBersih: Math.round((inc.total - exp.total) * 100) / 100,
    persentaseHunian: rooms.length > 0 ? round1_(terisi / rooms.length * 100) : 0,
    daftarJatuhTempo: daftarPerhatian('MENDEKATI', 'SEGERA_JATUH_TEMPO'),
    daftarTerlambat: daftarPerhatian('TERLAMBAT', 'TERLAMBAT'),
    grafikPemasukan: monthlyChart_(scopedInc, scope, keys, cFrom, cTo),
    grafikPengeluaran: monthlyChart_(scopedExp, scope, keys, cFrom, cTo),
    distribusiKamar: { terisi: terisi, kosong: kosong, perbaikan: perbaikan, tidakTersedia: tidakTersedia },
    distribusiMasaSewa: masaCounts,
    piutang: {total:piutang.total,sisaDP:piutang.sisaDP,belumLunas:piutang.belumLunas,
      perluDicek:piutang.perluDicek,jumlahTagihan:piutang.jumlahTagihan},
    potensiKosongBulanan:potensiKosong,pemasukanBulanIni:masukBulanIni,pemasukanBulanLalu:masukBulanLalu,
    ringkasanPerKos: ringkasan
  });
}

function getDashboard(token, filter) {
  return guard_(token, function () { return dashboardHasil_(buildContext_(),filter); });
}

// ================================================================
// LAPORAN
// ================================================================
function col_(key, label, type) {
  return { key: key, label: label, type: type || 'text' };
}

function kosLabel_(ctx, kosId) {
  if (!kosId) { return 'Semua Kos'; }
  var k = ctx.kosById[kosId];
  if (!k) { throw new Error('Kos tidak ditemukan.'); }
  return k.namaKos;
}

function sumField_(rows, key) {
  var t = 0;
  for (var i = 0; i < rows.length; i++) { t += Number(rows[i][key]) || 0; }
  return Math.round(t * 100) / 100;
}

function auditPembayaran_(ctx, f) {
  var links = pembayaranLinks_(ctx);
  function matches(kosId, tanggal) {
    return (!f.kosId || f.kosId === kosId) && inRange_(tanggal, f.tanggalMulai, f.tanggalAkhir);
  }
  var rows = [];
  ctx.pembayaran.forEach(function (pay) {
    if (!matches(pay.kosId, pay.tanggalPembayaran)) { return; }
    var actual = kasDicatat_(links, pay.id);
    var expected = nominalKasPembayaran_(pay, actual);
    var parent = links.byId[pay.parentPembayaranId];
    var findings = [];
    if (pay.statusPembayaran === 'BELUM_LUNAS' &&
        (Number(pay.nominalDibayar) !== 0 || !str_(pay.sisaPembayaran) || Number(pay.sisaPembayaran) !== Number(pay.total))) {
      findings.push('Angka lama pada tagihan belum lunas keliru');
    }
    if (actual !== expected || (links.income[pay.id] || []).length > 1) { findings.push('Pemasukan tidak sesuai atau ganda'); }
    if (pay.statusPembayaran === 'DP' && expected <= 0) { findings.push('Nominal DP belum diketahui'); }
    if (pay.jenisTransaksi === 'PELUNASAN_DP' && pay.statusPembayaran !== 'DIBATALKAN' &&
        (!parent || parent.statusPembayaran === 'DIBATALKAN')) { findings.push('Pelunasan aktif tanpa tagihan aktif'); }
    if (!findings.length) { return; }
    var view = payView_(ctx, pay);
    rows.push({ id:pay.id, tanggalPembayaran:pay.tanggalPembayaran, namaKos:view.namaKos, namaPenghuni:view.namaPenghuni,
      expected:expected, actual:actual, temuan:findings.join(' • ') });
  });
  Object.keys(links.income).forEach(function (id) {
    if (links.byId[id]) { return; }
    links.income[id].forEach(function (row) {
      if (!matches(row.kosId, row.tanggal)) { return; }
      var kos = ctx.kosById[row.kosId];
      rows.push({ id:id, tanggalPembayaran:row.tanggal, namaKos:kos ? kos.namaKos : '', namaPenghuni:'',
        expected:0, actual:Number(row.nominal) || 0, temuan:'Pemasukan tanpa transaksi pembayaran (' + row.id + ')' });
    });
  });
  return rows;
}

function buildReport_(jenis, filter) {
  jenis = str_(jenis).toLowerCase();
  if (!inList_(jenis, JENIS_LAPORAN)) {
    throw new Error('Jenis laporan tidak dikenal. Pilihan: ' + JENIS_LAPORAN.join(', '));
  }
  var f = normFilter_(filter);
  var ctx = buildContext_();
  var rep = {
    jenisLaporan: jenis,
    judul: LAPORAN_JUDUL[jenis],
    periode: { tanggalMulai: f.tanggalMulai, tanggalAkhir: f.tanggalAkhir },
    periodeLabel: (f.tanggalMulai || f.tanggalAkhir) ? ((f.tanggalMulai || '...') + ' s/d ' + (f.tanggalAkhir || '...')) : 'Semua periode',
    namaKos: kosLabel_(ctx, f.kosId),
    tanggalCetak: ctx.today,
    columns: [],
    rows: [],
    summary: [],
    totalNominal: null
  };
  var rows = [], i, r;
  var hasRange = !!(f.tanggalMulai || f.tanggalAkhir);

  if (jenis === 'kos') {
    rep.columns = [
      col_('namaKos', 'Nama Kos'), col_('alamat', 'Alamat'), col_('nomorKontak', 'Nomor Kontak'), col_('status', 'Status')
    ];
    for (i = 0; i < ctx.kos.length; i++) {
      var kk = ctx.kos[i];
      if (f.kosId && kk.id !== f.kosId) { continue; }
      if (f.status && up_(kk.status) !== f.status) { continue; }
      rows.push({ id:kk.id, namaKos:kk.namaKos, alamat:kk.alamat, nomorKontak:kk.nomorKontak, status:kk.status });
    }
    sortText_(rows, 'namaKos', false);
    rep.summary.push({ label: 'Total kos', value: rows.length, type: 'number' });
  } else if (jenis === 'masa_sewa') {
    rep.columns = [
      col_('nama', 'Nama Penghuni'), col_('namaKos', 'Kos'), col_('nomorKamar', 'Kamar'), col_('nomorHp', 'No. HP'),
      col_('tanggalMulai', 'Mulai'), col_('tanggalBerakhir', 'Berakhir'), col_('sisaHari', 'Sisa Hari', 'number'),
      col_('statusMasaSewa', 'Status Masa Sewa'), col_('tanggalPembayaranTerakhir', 'Pembayaran Terakhir')
    ];
    var cAman = 0, cMendekati = 0, cTerlambat = 0, cBelum = 0;
    for (i = 0; i < ctx.penghuni.length; i++) {
      var penSewa = ctx.penghuni[i];
      if (penSewa.status !== 'AKTIF') { continue; }
      if (f.kosId && penSewa.kosId !== f.kosId) { continue; }
      var si = sewaInfo_(ctx, penSewa);
      if (f.status && si.statusMasaSewa !== f.status) { continue; }
      var km = ctx.kamarById[penSewa.kamarId];
      var ko = ctx.kosById[penSewa.kosId];
      rows.push({
        id: penSewa.id, nama: penSewa.nama, namaKos: ko ? ko.namaKos : '', nomorKamar: km ? km.nomorKamar : '',
        nomorHp: penSewa.nomorHp, tanggalMulai: si.tanggalMulai, tanggalBerakhir: si.tanggalBerakhir,
        sisaHari: si.sisaHari, statusMasaSewa: si.statusMasaSewa,
        tanggalPembayaranTerakhir: si.pembayaranTerakhir ? si.pembayaranTerakhir.tanggalPembayaran : ''
      });
      if (si.statusMasaSewa === 'AMAN') { cAman++; }
      else if (si.statusMasaSewa === 'MENDEKATI') { cMendekati++; }
      else if (si.statusMasaSewa === 'TERLAMBAT') { cTerlambat++; }
      else if (si.statusMasaSewa === 'BELUM_ADA_SEWA') { cBelum++; }
    }
    var priMasa = { TERLAMBAT:1, MENDEKATI:2, BELUM_ADA_SEWA:3, AMAN:4 };
    rows.sort(function(a,b){
      var pa = priMasa[a.statusMasaSewa] || 99, pb = priMasa[b.statusMasaSewa] || 99;
      if (pa !== pb) { return pa - pb; }
      if (a.sisaHari === null && b.sisaHari === null) { return naturalCmp_(a.nama, b.nama); }
      if (a.sisaHari === null) { return 1; }
      if (b.sisaHari === null) { return -1; }
      return Number(a.sisaHari) - Number(b.sisaHari);
    });
    rep.summary.push({ label: 'Aman', value: cAman, type: 'number' });
    rep.summary.push({ label: 'Mendekati tenggat', value: cMendekati, type: 'number' });
    rep.summary.push({ label: 'Terlambat', value: cTerlambat, type: 'number' });
    rep.summary.push({ label: 'Belum ada sewa', value: cBelum, type: 'number' });
  } else if (jenis === 'kamar' || jenis === 'kamar_kosong') {
    rep.columns = [
      col_('namaKos', 'Kos'), col_('nomorKamar', 'Kamar'),
      col_('hargaHarian', 'Harga Harian', 'money'), col_('hargaMingguan', 'Harga Mingguan', 'money'), col_('hargaBulanan', 'Harga Bulanan', 'money'),
      col_('status', 'Status')
    ];
    if (jenis === 'kamar') {
      rep.columns.push(col_('namaPenghuni', 'Penghuni'), col_('tanggalBerakhir', 'Sewa Berakhir'), col_('sisaHari', 'Sisa Hari', 'number'));
    } else {
      rep.columns.push(col_('catatan', 'Catatan'));
    }
    var terisi = 0, kosong = 0;
    for (i = 0; i < ctx.rooms.length; i++) {
      r = ctx.rooms[i];
      if (f.kosId && r.kosId !== f.kosId) { continue; }
      if (f.kamarId && r.id !== f.kamarId) { continue; }
      if (jenis === 'kamar_kosong' && r.status !== 'KOSONG') { continue; }
      if (jenis === 'kamar' && f.status && r.status !== f.status) { continue; }
      rows.push(r);
      if (r.status === 'KOSONG') { kosong++; }
      if (r.status === 'DIHUNI' || r.status === 'SEGERA_JATUH_TEMPO' || r.status === 'TERLAMBAT') { terisi++; }
    }
    rows.sort(function (a, b) { var c = naturalCmp_(a.namaKos, b.namaKos); return c !== 0 ? c : naturalCmp_(a.nomorKamar, b.nomorKamar); });
    rep.summary.push({ label: 'Total kamar', value: rows.length, type: 'number' });
    rep.summary.push({ label: 'Terisi', value: terisi, type: 'number' });
    rep.summary.push({ label: 'Kosong', value: kosong, type: 'number' });
  } else if (jenis === 'penghuni') {
    rep.columns = [
      col_('nama', 'Nama'), col_('namaKos', 'Kos'), col_('nomorKamar', 'Kamar'), col_('nomorHp', 'No. HP'),
      col_('tanggalMasuk', 'Masuk'), col_('tanggalKeluar', 'Keluar'), col_('status', 'Status'),
      col_('tanggalBerakhir', 'Sewa Berakhir'), col_('sisaHari', 'Sisa Hari', 'number')
    ];
    var aktif = 0;
    for (i = 0; i < ctx.penghuni.length; i++) {
      var p = ctx.penghuni[i];
      if (f.kosId && p.kosId !== f.kosId) { continue; }
      if (f.kamarId && p.kamarId !== f.kamarId) { continue; }
      if (f.penghuniId && p.id !== f.penghuniId) { continue; }
      if (f.status) { if (p.status !== f.status) { continue; } } else if (p.status === 'ARSIP') { continue; }
      if (hasRange && !inRange_(p.tanggalMasuk, f.tanggalMulai, f.tanggalAkhir)) { continue; }
      rows.push(penghuniView_(ctx, p));
      if (p.status === 'AKTIF') { aktif++; }
    }
    sortText_(rows, 'nama', false);
    rep.summary.push({ label: 'Total penghuni', value: rows.length, type: 'number' });
    rep.summary.push({ label: 'Penghuni aktif', value: aktif, type: 'number' });
  } else if (jenis === 'pembayaran') {
    rep.columns = [
      col_('tanggalPembayaran', 'Tanggal'), col_('namaKos', 'Kos'), col_('nomorKamar', 'Kamar'), col_('namaPenghuni', 'Penghuni'),
      col_('jenisPembayaran', 'Jenis'), col_('satuanSewa', 'Satuan'), col_('durasi', 'Durasi', 'number'),
      col_('tanggalMulai', 'Mulai'), col_('tanggalBerakhir', 'Berakhir'), col_('nilaiTagihan', 'Nilai Tagihan', 'money'),
      col_('uangDiterima', 'Uang Masuk per Transaksi', 'money'), col_('sisaPembayaran', 'Sisa Saat Ini', 'money'),
      col_('statusTampilan', 'Status'), col_('metodePembayaran', 'Metode')
    ];
    for (i = 0; i < ctx.pembayaran.length; i++) {
      var pay = ctx.pembayaran[i];
      if (f.kosId && pay.kosId !== f.kosId) { continue; }
      if (f.kamarId && pay.kamarId !== f.kamarId) { continue; }
      if (f.penghuniId && pay.penghuniId !== f.penghuniId) { continue; }
      if (f.status && pay.statusPembayaran !== f.status) { continue; }
      if (hasRange && !inRange_(pay.tanggalPembayaran, f.tanggalMulai, f.tanggalAkhir)) { continue; }
      rows.push(payView_(ctx, pay));
    }
    rows.sort(function (a, b) { return normDate_(b.tanggalPembayaran).localeCompare(normDate_(a.tanggalPembayaran)); });
    var valid = [];
    for (i = 0; i < rows.length; i++) { if (rows[i].statusPembayaran !== 'DIBATALKAN') { valid.push(rows[i]); } }
    rep.totalNominal = sumField_(valid, 'uangDiterima');
    rep.summary.push({ label: 'Jumlah transaksi (tidak dibatalkan)', value: valid.length, type: 'number' });
    rep.summary.push({ label: 'Total nilai tagihan', value: sumField_(valid, 'nilaiTagihan'), type: 'money' });
    rep.summary.push({ label: 'Uang masuk dari pembayaran', value: rep.totalNominal, type: 'money' });
  } else if (jenis === 'audit_pembayaran') {
    rep.columns = [
      col_('id', 'ID Pembayaran'), col_('tanggalPembayaran', 'Tanggal'), col_('namaKos', 'Kos'),
      col_('namaPenghuni', 'Penghuni'), col_('expected', 'Kas Sesuai Transaksi', 'money'),
      col_('actual', 'Kas Tercatat', 'money'), col_('temuan', 'Temuan')
    ];
    rows = auditPembayaran_(ctx, f);
    rep.summary.push({ label: 'Baris yang perlu diperiksa', value: rows.length, type: 'number' });
  } else if (jenis === 'pemasukan' || jenis === 'pengeluaran') {
    rep.columns = [
      col_('tanggal', 'Tanggal'), col_('namaKos', 'Kos'), col_('kategori', 'Kategori'), col_('keterangan', 'Keterangan'),
      col_('metodePembayaran', 'Metode'), col_('nominal', 'Nominal', 'money')
    ];
    var src = readRows_(jenis === 'pemasukan' ? 'PEMASUKAN' : 'PENGELUARAN');
    var res = moneyList_(src, ctx, f, 'tanggal');
    rows = res.items;
    rep.totalNominal = res.total;
    rep.summary.push({ label: 'Jumlah transaksi', value: rows.length, type: 'number' });
    rep.summary.push({ label: 'Total ' + jenis, value: res.total, type: 'money' });
  } else if (jenis === 'pendapatan_bersih') {
    rep.columns = [
      col_('namaKos', 'Kos'), col_('pemasukan', 'Pemasukan', 'money'), col_('pengeluaran', 'Pengeluaran', 'money'), col_('pendapatanBersih', 'Pendapatan Bersih', 'money')
    ];
    var inc = sumByKos_(readRows_('PEMASUKAN'), f.tanggalMulai, f.tanggalAkhir);
    var exp = sumByKos_(readRows_('PENGELUARAN'), f.tanggalMulai, f.tanggalAkhir);
    var totIn = 0, totOut = 0;
    for (i = 0; i < ctx.kos.length; i++) {
      var kos = ctx.kos[i];
      if (f.kosId && kos.id !== f.kosId) { continue; }
      var a = inc.map[kos.id] || 0, b = exp.map[kos.id] || 0;
      totIn += a; totOut += b;
      rows.push({ namaKos: kos.namaKos, pemasukan: Math.round(a * 100) / 100, pengeluaran: Math.round(b * 100) / 100, pendapatanBersih: Math.round((a - b) * 100) / 100 });
    }
    sortText_(rows, 'namaKos', false);
    rep.totalNominal = Math.round((totIn - totOut) * 100) / 100;
    rep.summary.push({ label: 'Total pemasukan', value: Math.round(totIn * 100) / 100, type: 'money' });
    rep.summary.push({ label: 'Total pengeluaran', value: Math.round(totOut * 100) / 100, type: 'money' });
    rep.summary.push({ label: 'Pendapatan bersih', value: rep.totalNominal, type: 'money' });
  } else {
    // jatuh_tempo dan laporan penghuni terlambat
    var target = jenis === 'jatuh_tempo' ? 'SEGERA_JATUH_TEMPO' : 'TERLAMBAT';
    rep.columns = [
      col_('namaKos', 'Kos'), col_('nomorKamar', 'Kamar'), col_('namaPenghuni', 'Penghuni'), col_('nomorHp', 'No. HP'),
      col_('tanggalBerakhir', 'Sewa Berakhir')
    ];
    if (jenis === 'jatuh_tempo') { rep.columns.push(col_('sisaHari', 'Sisa Hari', 'number')); }
    else { rep.columns.push(col_('hariTerlambat', 'Hari Terlambat', 'number'), col_('keterangan', 'Keterangan')); }
    for (i = 0; i < ctx.rooms.length; i++) {
      r = ctx.rooms[i];
      if (r.status !== target) { continue; }
      if (f.kosId && r.kosId !== f.kosId) { continue; }
      if (f.kamarId && r.id !== f.kamarId) { continue; }
      if (f.penghuniId && r.penghuniId !== f.penghuniId) { continue; }
      if (hasRange && r.tanggalBerakhir && !inRange_(r.tanggalBerakhir, f.tanggalMulai, f.tanggalAkhir)) { continue; }
      var row = { namaKos: r.namaKos, nomorKamar: r.nomorKamar, namaPenghuni: r.namaPenghuni, nomorHp: r.nomorHpPenghuni, tanggalBerakhir: r.tanggalBerakhir, sisaHari: r.sisaHari };
      if (jenis === 'penghuni_menunggak' || jenis === 'penghuni_terlambat') {
        if (r.sisaHari !== null) { row.hariTerlambat = Math.abs(r.sisaHari); row.keterangan = 'Masa sewa habis'; }
        else { row.hariTerlambat = r.tanggalMasuk ? diffDays_(ctx.today, r.tanggalMasuk) : ''; row.keterangan = 'Belum ada pembayaran'; }
      }
      rows.push(row);
    }
    rows.sort(function (a, b) {
      if (jenis === 'jatuh_tempo') { return (a.sisaHari === null ? 0 : a.sisaHari) - (b.sisaHari === null ? 0 : b.sisaHari); }
      return (Number(b.hariTerlambat) || 0) - (Number(a.hariTerlambat) || 0);
    });
    rep.summary.push({ label: jenis === 'jatuh_tempo' ? 'Kamar segera jatuh tempo' : 'Penghuni terlambat', value: rows.length, type: 'number' });
  }
  rep.rows = rows;
  for (i = 0; i < rep.rows.length; i++) { rep.rows[i] = pub_(rep.rows[i]); }
  rep.jumlahBaris = rep.rows.length;
  return rep;
}

function getLaporan(token, jenisLaporan, filter) {
  return guard_(token, function () {
    return ok_('Berhasil', buildReport_(jenisLaporan, filter));
  });
}

function formatRp_(n) {
  var x = Number(n);
  if (isNaN(x)) { return '-'; }
  var neg = x < 0;
  var s = String(Math.round(Math.abs(x)));
  s = s.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (neg ? '-' : '') + 'Rp ' + s;
}

function esc_(v) {
  return String(v === null || v === undefined ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function fmtCell_(c, v) {
  if (v === null || v === undefined || v === '') { return '-'; }
  if (c.type === 'money') { return esc_(formatRp_(v)); }
  return esc_(v);
}

function buildReportHtml_(rep, settings) {
  var h = [];
  h.push('<html><head><meta charset="utf-8"><style>');
  h.push('body{font-family:Arial,Helvetica,sans-serif;font-size:10px;color:#111;}');
  h.push('h1{font-size:18px;margin:0;} h2{font-size:14px;margin:4px 0 8px 0;}');
  h.push('.meta td{padding:1px 8px 1px 0;font-size:10px;} ');
  h.push('table.data{border-collapse:collapse;width:100%;margin-top:8px;} table.data th,table.data td{border:1px solid #999;padding:3px 4px;vertical-align:top;}');
  h.push('table.data th{background:#e8eef7;text-align:left;} .num{text-align:right;} .sum{margin-top:8px;} .sum td{padding:1px 10px 1px 0;font-size:11px;}');
  h.push('.foot{margin-top:14px;font-size:9px;color:#555;}');
  h.push('</style></head><body>');
  h.push('<h1>' + esc_(getAppName_()) + '</h1>');
  h.push('<h2>' + esc_(rep.judul) + '</h2>');
  h.push('<table class="meta"><tr><td>Periode</td><td>: ' + esc_(rep.periodeLabel) + '</td></tr>');
  h.push('<tr><td>Kos</td><td>: ' + esc_(rep.namaKos) + '</td></tr>');
  h.push('<tr><td>Tanggal cetak</td><td>: ' + esc_(rep.tanggalCetak) + '</td></tr></table>');
  h.push('<table class="sum"><tr><td colspan="2"><b>Ringkasan</b></td></tr>');
  for (var s = 0; s < rep.summary.length; s++) {
    var it = rep.summary[s];
    var val = it.type === 'money' ? formatRp_(it.value) : String(it.value);
    h.push('<tr><td>' + esc_(it.label) + '</td><td>: <b>' + esc_(val) + '</b></td></tr>');
  }
  h.push('</table>');
  h.push('<table class="data"><thead><tr><th>No</th>');
  var i, j;
  for (j = 0; j < rep.columns.length; j++) { h.push('<th>' + esc_(rep.columns[j].label) + '</th>'); }
  h.push('</tr></thead><tbody>');
  if (rep.rows.length === 0) {
    h.push('<tr><td colspan="' + (rep.columns.length + 1) + '" style="text-align:center">Tidak ada data</td></tr>');
  }
  for (i = 0; i < rep.rows.length; i++) {
    h.push('<tr><td class="num">' + (i + 1) + '</td>');
    for (j = 0; j < rep.columns.length; j++) {
      var c = rep.columns[j];
      var cls = (c.type === 'money' || c.type === 'number') ? ' class="num"' : '';
      h.push('<td' + cls + '>' + fmtCell_(c, rep.rows[i][c.key]) + '</td>');
    }
    h.push('</tr>');
  }
  h.push('</tbody></table>');
  if (rep.totalNominal !== null && rep.totalNominal !== undefined) {
    h.push('<p style="text-align:right;font-size:12px;margin-top:8px;"><b>Total: ' + esc_(formatRp_(rep.totalNominal)) + '</b></p>');
  }
  if (settings && settings.footerLaporan) { h.push('<div class="foot">' + esc_(settings.footerLaporan) + '</div>'); }
  h.push('</body></html>');
  return h.join('');
}

function generatePdfReport(token, jenisLaporan, filter) {
  return guard_(token, function () {
    var rep = buildReport_(jenisLaporan, filter);
    var settings = getSettingsMap_();
    var html = buildReportHtml_(rep, settings);
    var fileName = 'ARUNJATI_' + rep.jenisLaporan + '_' + Utilities.formatDate(new Date(), TIMEZONE, 'yyyyMMdd_HHmmss') + '.pdf';
    var pdf = Utilities.newBlob(html, 'text/html', 'laporan.html').getAs('application/pdf').setName(fileName);
    var bytes = pdf.getBytes();
    return ok_('PDF berhasil dibuat.', {
      fileName: fileName,
      mimeType: 'application/pdf',
      size: bytes.length,
      base64: Utilities.base64Encode(bytes)
    });
  });
}

function csvCell_(v) {
  if (v === null || v === undefined) { return ''; }
  var s = String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) { s = "'" + s; }
  if (/[",\r\n]/.test(s)) { s = '"' + s.replace(/"/g, '""') + '"'; }
  return s;
}

function exportCsv(token, jenisLaporan, filter) {
  return guard_(token, function () {
    var rep = buildReport_(jenisLaporan, filter);
    var lines = [];
    var head = [];
    var j, i;
    for (j = 0; j < rep.columns.length; j++) { head.push(csvCell_(rep.columns[j].label)); }
    lines.push(head.join(','));
    for (i = 0; i < rep.rows.length; i++) {
      var line = [];
      for (j = 0; j < rep.columns.length; j++) { line.push(csvCell_(rep.rows[i][rep.columns[j].key])); }
      lines.push(line.join(','));
    }
    var fileName = 'ARUNJATI_' + rep.jenisLaporan + '_' + Utilities.formatDate(new Date(), TIMEZONE, 'yyyyMMdd_HHmmss') + '.csv';
    return ok_('CSV berhasil dibuat.', {
      fileName: fileName,
      mimeType: 'text/csv',
      jumlahBaris: rep.rows.length,
      csv: '\uFEFF' + lines.join('\r\n')
    });
  });
}

// ================================================================
// PENGATURAN, LOG, BACKUP, OPSI
// ================================================================
function getSettings(token) {
  return guard_(token, function () {
    var map = getSettingsMap_();
    var out = {
      appName: map.appName || getAppName_(),
      namaPemilik: map.namaPemilik || '',
      nomorKontak: map.nomorKontak || '',
      alamatUsaha: map.alamatUsaha || '',
      reminderHari: getReminderDays_(map),
      footerLaporan: map.footerLaporan || ''
    };
    return ok_('Berhasil', out);
  });
}

function saveSettings(token, data) {
  return guardWrite_(token, function () {
    data = data || {};
    var rows = readRows_('SETTINGS');
    var changed = [];
    for (var i = 0; i < SETTINGS_ALLOWED.length; i++) {
      var key = SETTINGS_ALLOWED[i];
      if (!has_(data, key)) { continue; }
      var val;
      if (key === 'reminderHari') {
        var n = parseNumber_(data[key]);
        if (isNaN(n) || Math.floor(n) !== n || n < 0 || n > 90) { throw new Error('Reminder hari harus bilangan bulat 0 sampai 90.'); }
        val = String(n);
      } else if (key === 'appName') {
        val = txt_(reqStr_(data[key], 'Nama aplikasi'), 'Nama aplikasi', 50);
      } else if (key === 'alamatUsaha' || key === 'footerLaporan') {
        val = txt_(data[key], key, 500);
      } else {
        val = txt_(data[key], key, 100);
      }
      var found = null;
      for (var r = 0; r < rows.length; r++) { if (rows[r].key === key) { found = rows[r]; break; } }
      if (found) { updateRow_('SETTINGS', found._row, { value: val, updatedAt: now_() }); }
      else { appendRow_('SETTINGS', { key: key, value: val, updatedAt: now_() }); }
      if (key === 'appName') { getProps_().setProperty('APP_NAME', val); }
      changed.push(key);
    }
    logActivity_('UPDATE', 'SETTINGS', '', 'Ubah pengaturan: ' + changed.join(', '));
    return ok_('Pengaturan berhasil disimpan.', { diubah: changed });
  });
}

function getOptions(token) {
  return guard_(token, function () {
    return ok_('Berhasil', {
      statusKamar: KAMAR_STATUS,
      statusKamarManual: KAMAR_MANUAL,
      statusKos: KOS_STATUS,
      statusPenghuni: PENGHUNI_STATUS,
      jenisPembayaran: JENIS_PEMBAYARAN,
      satuanSewa: SATUAN_SEWA,
      statusPembayaran: STATUS_PEMBAYARAN,
      metodePembayaran: METODE_PEMBAYARAN,
      jenisKategori: JENIS_KATEGORI,
      kategoriPemasukanManual: KATEGORI_PEMASUKAN_MANUAL,
      jenisLaporan: JENIS_LAPORAN,
      maxUploadBytes: MAX_FILE_BYTES,
      tipeFileUpload: KTP_MIME
    });
  });
}

function getLogAktivitas(token, filter) {
  return guard_(token, function () {
    filter = filter || {};
    var limit = parseInt(filter.limit, 10);
    if (isNaN(limit) || limit < 1) { limit = 100; }
    if (limit > 500) { limit = 500; }
    var mod = up_(filter.module);
    var rows = readRows_('LOG_AKTIVITAS');
    var list = [];
    for (var i = 0; i < rows.length; i++) {
      if (mod && up_(rows[i].module) !== mod) { continue; }
      list.push(pub_(rows[i]));
    }
    list.sort(function (a, b) {
      var x = str_(a.createdAt), y = str_(b.createdAt);
      return x < y ? 1 : (x > y ? -1 : 0);
    });
    if (list.length > limit) { list = list.slice(0, limit); }
    return ok_('Berhasil', list);
  });
}

function backupDatabase(token) {
  return guardWrite_(token, function () {
    getSpreadsheet_();
    var ssId = getProps_().getProperty('SPREADSHEET_ID');
    var folder = getBackupFolder_();
    var name = 'ARUNJATI_BACKUP_' + Utilities.formatDate(new Date(), TIMEZONE, 'yyyyMMdd_HHmmss');
    var copy = DriveApp.getFileById(ssId).makeCopy(name, folder);
    var it = folder.getFiles();
    var files = [];
    while (it.hasNext()) {
      var f = it.next();
      if (f.getName().indexOf('ARUNJATI_BACKUP_') === 0) { files.push({ id: f.getId(), name: f.getName() }); }
    }
    files.sort(function (a, b) { return a.name < b.name ? 1 : (a.name > b.name ? -1 : 0); });
    var removed = 0;
    for (var i = MAX_BACKUP_FILES; i < files.length; i++) {
      trashFileSafe_(files[i].id);
      removed++;
    }
    logActivity_('BACKUP', 'SYSTEM', copy.getId(), 'Backup database ' + name);
    return ok_('Backup berhasil dibuat.', { fileId: copy.getId(), fileName: name, url: copy.getUrl(), backupLamaDihapus: removed });
  });
}

