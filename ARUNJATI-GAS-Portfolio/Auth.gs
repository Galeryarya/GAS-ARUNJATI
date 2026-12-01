// SECURITY KEY & SESI
// ================================================================
function bytesToHex_(bytes) {
  var s = '';
  for (var i = 0; i < bytes.length; i++) {
    var b = bytes[i];
    if (b < 0) { b += 256; }
    s += (b < 16 ? '0' : '') + b.toString(16);
  }
  return s;
}

function hashKey_(key, salt) {
  var h = salt + ':' + key;
  for (var i = 0; i < HASH_ITERATIONS; i++) {
    h = bytesToHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + salt, Utilities.Charset.UTF_8));
  }
  return h;
}

function verifyKey_(key, stored) {
  var idx = stored.indexOf(':');
  if (idx < 0) { return false; }
  var salt = stored.substring(0, idx);
  var hash = stored.substring(idx + 1);
  var calc = hashKey_(key, salt);
  if (calc.length !== hash.length) { return false; }
  var diff = 0;
  for (var i = 0; i < calc.length; i++) { diff |= (calc.charCodeAt(i) ^ hash.charCodeAt(i)); }
  return diff === 0;
}

function initializeSecurityKey_(key) {
  try {
    if (typeof key !== 'string' || key.length < 6 || key.length > 100) {
      return fail_('Security Key harus 6 sampai 100 karakter.');
    }
    return withLock_(function () {
      var props = getProps_();
      if (props.getProperty('SECURITY_KEY_HASH')) {
        return fail_('Security Key sudah diinisialisasi. Gunakan changeSecurityKey untuk menggantinya.');
      }
      var salt = Utilities.getUuid().replace(/-/g, '');
      props.setProperty('SECURITY_KEY_HASH', salt + ':' + hashKey_(key, salt));
      props.setProperty('SESSION_VERSION', String(new Date().getTime()));
      try { logActivity_('INIT_KEY', 'AUTH', '', 'Security Key diinisialisasi'); } catch (e2) { }
      return ok_('Security Key berhasil disimpan.', {});
    });
  } catch (e) {
    return fail_(errMsg_(e));
  }
}

function loginWithSecurityKey(key) {
  try {
    var props = getProps_();
    var stored = props.getProperty('SECURITY_KEY_HASH');
    if (!stored) { return fail_('Security Key belum diinisialisasi. Jalankan initializeSecurityKey terlebih dahulu.'); }
    var cache = CacheService.getScriptCache();
    var failCount = parseInt(cache.get('LOGIN_FAIL') || '0', 10);
    if (failCount >= MAX_LOGIN_FAIL) { return fail_('Terlalu banyak percobaan gagal. Coba lagi dalam 15 menit.'); }
    if (typeof key !== 'string' || !key) { return fail_('Security Key wajib diisi.'); }
    if (!verifyKey_(key, stored)) {
      cache.put('LOGIN_FAIL', String(failCount + 1), LOGIN_LOCK_SECONDS);
      return fail_('Security Key salah.');
    }
    cache.remove('LOGIN_FAIL');
    var token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    var ver = props.getProperty('SESSION_VERSION') || '1';
    cache.put('SESSION_' + token, ver, SESSION_TTL);
    safeLog_('LOGIN', 'AUTH', '', 'Login berhasil');
    return ok_('Login berhasil.', { token: token, expiresInSeconds: SESSION_TTL, appName: getAppName_() });
  } catch (e) {
    return fail_(errMsg_(e));
  }
}

function checkToken_(token) {
  if (typeof token !== 'string' || token.length < 40) { return false; }
  var cache = CacheService.getScriptCache();
  var v = cache.get('SESSION_' + token);
  if (!v) { return false; }
  var ver = getProps_().getProperty('SESSION_VERSION') || '1';
  if (v !== ver) { cache.remove('SESSION_' + token); return false; }
  cache.put('SESSION_' + token, v, SESSION_TTL);
  return true;
}

function validateSession(token) {
  try {
    if (!checkToken_(token)) { return fail_(MSG_SESSION); }
    return ok_('Sesi valid.', { valid: true, appName: getAppName_() });
  } catch (e) {
    return fail_(errMsg_(e));
  }
}

function logout(token) {
  try {
    if (typeof token === 'string' && token) {
      CacheService.getScriptCache().remove('SESSION_' + token);
    }
    return ok_('Logout berhasil.', {});
  } catch (e) {
    return fail_(errMsg_(e));
  }
}

function changeSecurityKey(token, oldKey, newKey) {
  return guard_(token, function () {
    if (typeof oldKey !== 'string' || !oldKey) { throw new Error('Security Key lama wajib diisi.'); }
    if (typeof newKey !== 'string' || newKey.length < 6 || newKey.length > 100) {
      throw new Error('Security Key baru harus 6 sampai 100 karakter.');
    }
    if (oldKey === newKey) { throw new Error('Security Key baru harus berbeda dari yang lama.'); }
    return withLock_(function () {
      var props = getProps_();
      var stored = props.getProperty('SECURITY_KEY_HASH');
      if (!stored) { throw new Error('Security Key belum diinisialisasi.'); }
      var cache = CacheService.getScriptCache();
      var failCount = parseInt(cache.get('LOGIN_FAIL') || '0', 10);
      if (failCount >= MAX_LOGIN_FAIL) { throw new Error('Terlalu banyak percobaan gagal. Coba lagi dalam 15 menit.'); }
      if (!verifyKey_(oldKey, stored)) {
        cache.put('LOGIN_FAIL', String(failCount + 1), LOGIN_LOCK_SECONDS);
        throw new Error('Security Key lama salah.');
      }
      cache.remove('LOGIN_FAIL');
      var salt = Utilities.getUuid().replace(/-/g, '');
      props.setProperty('SECURITY_KEY_HASH', salt + ':' + hashKey_(newKey, salt));
      var ver = String(new Date().getTime());
      props.setProperty('SESSION_VERSION', ver);
      cache.put('SESSION_' + token, ver, SESSION_TTL); // sesi saat ini tetap aktif, sesi lain dicabut
      logActivity_('CHANGE_KEY', 'AUTH', '', 'Security Key diganti');
      return ok_('Security Key berhasil diganti. Sesi lain telah dikeluarkan.', {});
    });
  });
}

