// ================================================================
// WEB APP ENTRY
// ================================================================
function doGet(e) {
  return HtmlService.createTemplateFromFile("Index").evaluate()
    .setTitle("ARUNJATI - Manajemen Kos")
    .addMetaTag('viewport', 'width=device-width, initial-scale=1.0, viewport-fit=cover');
}

// ================================================================
// API UTAMA
// ================================================================
function apiRequest(request) {
  try {
    if (!request || typeof request !== 'object') { return fail_('Request tidak valid.'); }
    var action = str_(request.action);
    var token = request.token;
    var p = request.payload;
    if (!p || typeof p !== 'object') { p = {}; }
    if (!action) { return fail_('Action wajib diisi.'); }

    var routes = {
      getAppInfo: function () {
        var props = getProps_();
        return ok_('Berhasil', {
          appName: getAppName_(),
          siapDigunakan: !!(props.getProperty('SPREADSHEET_ID') || FALLBACK_SPREADSHEET_ID),
          securityKeyDiinisialisasi: !!props.getProperty('SECURITY_KEY_HASH')
        });
      },
      // Inisialisasi Security Key pertama kali sebaiknya dilakukan dari editor
      // melalui jalankanInisialisasiKey_(), bukan endpoint publik. Endpoint ini
      // sengaja menolak request browser agar key awal tidak dapat di-set oleh
      // pengunjung web app.
      initializeSecurityKey: function () {
        return fail_('Inisialisasi Security Key harus dijalankan dari Apps Script Editor melalui fungsi jalankanInisialisasiKey_().');
      },
      loginWithSecurityKey: function () { return loginWithSecurityKey(p.key); },
      validateSession: function () { return validateSession(token); },
      logout: function () { return logout(token); },
      changeSecurityKey: function () { return changeSecurityKey(token, p.oldKey, p.newKey); },

      getDashboard: function () { return getDashboard(token, p); },
      getBootstrap: function () { return getBootstrap(token, p); },
      getSearchIndex: function () { return getSearchIndex(token); },
      getReminderInfo: function () { return getReminderInfo(token, p.id); },
      getPiutang: function () { return getPiutang(token, p); },
      getPembayaranPenghuni: function () { return getPembayaranPenghuni(token, p.penghuniId); },
      getMasaSewa: function () { return getMasaSewa(token, p); },
      getSystemStatus: function () { return getSystemStatus(token); },

      getKos: function () { return getKos(token, p); },
      loadKos: function () { return loadKos(token, p); },
      getKosById: function () { return getKosById(token, p.id); },
      createKos: function () { delete p.id; return saveKos(token, p); },
      saveKos: function () { return saveKos(token, p); },
      deleteKos: function () { return deleteKos(token, p.id); },

      getKamar: function () { return getKamar(token, p); },
      getKamarById: function () { return getKamarById(token, p.id); },
      saveKamar: function () { return saveKamar(token, p); },
      deleteKamar: function () { return deleteKamar(token, p.id); },
      refreshStatusKamar: function () { return refreshStatusKamar(token); },

      getPenghuni: function () { return getPenghuni(token, p); },
      getPenghuniById: function () { return getPenghuniById(token, p.id); },
      savePenghuni: function () { return savePenghuni(token, p); },
      deletePenghuni: function () { return deletePenghuni(token, p.id); },
      hapusPenghuniSalahInput: function () { return hapusPenghuniSalahInput(token, p.id); },
      setPenghuniKeluar: function () { return setPenghuniKeluar(token, p.id, p.tanggalKeluar, p.catatan); },
      pindahKamar: function () { return pindahKamar(token, p.penghuniId, p.kamarId, p); },
      getRiwayatPindah: function () { return getRiwayatPindah(token, p); },
      deleteRiwayatPindah: function () { return deleteRiwayatPindah(token, p.id); },

      uploadKtp: function () { return uploadKtp(token, p); },
      getKtpPreview: function () { return getKtpPreview(token, p.fileId); },
      deleteKtp: function () { return deleteKtp(token, p.fileId); },

      getPembayaran: function () { return getPembayaran(token, p); },
      getPembayaranById: function () { return getPembayaranById(token, p.id); },
      savePembayaran: function () { return savePembayaran(token, p); },
      previewPembayaran: function () { return previewPembayaran(token, p); },
      bayarTagihan: function () { return bayarTagihan(token, p.id, p); },
      pulihkanPemasukanPembayaran: function () { return pulihkanPemasukanPembayaran(token, p.id); },
      voidPembayaran: function () { return voidPembayaran(token, p.id, p.alasan); },
      lunasiDpPembayaran: function () { return lunasiDpPembayaran(token, p.id, p); },
      deletePembayaran: function () { return deletePembayaran(token, p.id); },
      perpanjangMasaSewa: function () { return perpanjangMasaSewa(token, p); },

      getPemasukan: function () { return getPemasukan(token, p); },
      savePemasukan: function () { return savePemasukan(token, p); },
      deletePemasukan: function () { return deletePemasukan(token, p.id); },

      getPengeluaran: function () { return getPengeluaran(token, p); },
      savePengeluaran: function () { return savePengeluaran(token, p); },
      deletePengeluaran: function () { return deletePengeluaran(token, p.id); },

      getKategori: function () { return getKategori(token, p.jenis, p.kosId); },
      saveKategori: function () { return saveKategori(token, p); },
      deleteKategori: function () { return deleteKategori(token, p.id); },

      getLaporan: function () { return getLaporan(token, p.jenisLaporan, p.filter || {}); },
      generatePdfReport: function () { return generatePdfReport(token, p.jenisLaporan, p.filter || {}); },
      exportCsv: function () { return exportCsv(token, p.jenisLaporan, p.filter || {}); },

      getSettings: function () { return getSettings(token); },
      saveSettings: function () { return saveSettings(token, p); },
      getOptions: function () { return getOptions(token); },
      getLogAktivitas: function () { return getLogAktivitas(token, p); },
      backupDatabase: function () { return backupDatabase(token); }
    };

    if (!Object.prototype.hasOwnProperty.call(routes, action)) {
      return fail_('Action tidak dikenal: ' + action);
    }
    return clean_(routes[action]());
  } catch (e) {
    return fail_(errMsg_(e));
  }
}

function include_(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}
