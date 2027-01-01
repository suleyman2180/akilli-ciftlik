/**
 * API İstemcisi ve Güçlendirilmiş IndexedDB Çevrimdışı Kuyruk Yöneticisi
 * - Benzersiz işlem kimliği (idempotency_key)
 * - İşletme bazlı kesin izolasyon (her kuyruk öğesi kendi farm_id'sine gönderilir)
 * - Çakışma / hata yönetimi ve tekrar gönderim
 */
window.CinarAPI = (() => {
  const DB_NAME = 'CinarOfflineDB';
  const DB_VER = 2;
  let idb = null;
  let csrfToken = '';
  const ownerKey = 'ovaSessionUser';
  let owner = 0;
  let activeFarmId = 0;
  let access = null;

  function setFarmId(id) {
    activeFarmId = Number(id) || 0;
    if (owner && activeFarmId) localStorage.setItem('ovaFarm:' + owner, String(activeFarmId));
  }

  function startSession(user, token) {
    owner = Number(user.id);
    csrfToken = token || '';
    const ids = user.farm_ids || [];
    access = { role: user.role, ids };
    const previous = Number(localStorage.getItem('ovaFarm:' + owner));
    setFarmId(ids.includes(previous) ? previous : ids[0]);
    sessionStorage.setItem(ownerKey, String(owner));
    localStorage.setItem(ownerKey, String(owner));
    updateQueueBadge();
  }

  function resumeOffline() {
    const saved = sessionStorage.getItem(ownerKey);
    if (!saved || saved !== localStorage.getItem(ownerKey)) return false;
    owner = Number(saved);
    activeFarmId = Number(localStorage.getItem('ovaFarm:' + owner));
    return owner > 0 && activeFarmId > 0;
  }

  function endSession() {
    if (localStorage.getItem(ownerKey) === String(owner)) localStorage.removeItem(ownerKey);
    sessionStorage.removeItem(ownerKey);
    owner = activeFarmId = 0;
    access = null;
    csrfToken = '';
    updateQueueBadge();
  }

  window.addEventListener('storage', event => {
    if (event.key === ownerKey && owner && event.newValue !== String(owner)) {
      window.dispatchEvent(new CustomEvent('cinar:unauthorized'));
    }
  });

  function generateTxId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return 'ova-' + window.crypto.randomUUID();
    }
    return 'ova-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  function openIDB() {
    if (idb) return Promise.resolve(idb);
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains('cache')) db.createObjectStore('cache', { keyPath: 'key' });
        if (!db.objectStoreNames.contains('queue')) db.createObjectStore('queue', { keyPath: 'id', autoIncrement: true });
      };
      req.onsuccess = () => { idb = req.result; resolve(idb); };
      req.onerror = () => reject(req.error);
    });
  }

  async function cacheSet(key, value) {
    if (!owner) return;
    key = owner + ':' + key;
    try {
      const db = await openIDB();
      const tx = db.transaction('cache', 'readwrite');
      tx.objectStore('cache').put({ key, value, updated_at: Date.now() });
      await new Promise((resolve, reject) => {
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
      });
    } catch (_) {}
  }

  async function cacheGet(key) {
    if (!owner) return null;
    key = owner + ':' + key;
    try {
      const db = await openIDB();
      return new Promise((resolve) => {
        const tx = db.transaction('cache', 'readonly');
        const req = tx.objectStore('cache').get(key);
        req.onsuccess = () => {
          const data = req.result?.value;
          if (!data || !owner || Number(data.current_user?.id) !== owner) return resolve(null);
          if (access && (data.current_user.role !== access.role || !access.ids.includes(Number(data.active_farm_id))
              || data.farms.some(f => !access.ids.includes(Number(f.id))))) return resolve(null);
          resolve(data);
        };
        req.onerror = () => resolve(null);
      });
    } catch (_) { return null; }
  }

  async function queueAdd(item) {
    const db = await openIDB();
    const txId = item.body.idempotency_key;
    return new Promise((resolve, reject) => {
      const tx = db.transaction('queue', 'readwrite');
      const req = tx.objectStore('queue').add({
        ...item,
        client_tx_id: txId,
        created_at: new Date().toISOString(),
        retries: 0,
        status: 'pending',
        error: null,
      });
      tx.oncomplete = () => { updateQueueBadge(); resolve(req.result); };
      tx.onabort = () => reject(tx.error);
      req.onerror = () => reject(req.error);
    });
  }

  async function queueList(filterFarmId = null) {
    try {
      const db = await openIDB();
      return await new Promise((resolve) => {
        const tx = db.transaction('queue', 'readonly');
        const req = tx.objectStore('queue').getAll();
        req.onsuccess = () => {
          // Eski, sahibi belirtilmemiş kayıtları başka bir hesaba devretme.
          const all = (req.result || []).filter(x => owner && x.user_id === owner && Number.isSafeInteger(x.farm_id) && x.farm_id > 0);
          resolve(filterFarmId ? all.filter(x => Number(x.farm_id) === Number(filterFarmId)) : all);
        };
        req.onerror = () => resolve([]);
      });
    } catch (_) { return []; }
  }

  const recoverableRoutes = new Set(['warehouses', 'stock', 'stock-movements', 'milk-records', 'tasks']);

  function isOwnerless(item) {
    return item && (item.user_id == null || item.user_id === 0);
  }

  // Ownerless rows have no trustworthy account identity. Only a currently
  // authenticated administrator may inspect minimal metadata and claim a row.
  async function recoverySession() {
    const userId = owner;
    if (!userId || !navigator.onLine || access?.role !== 'admin') return null;
    try {
      const session = await request('auth/session', { skipQueue: true });
      if (!session.authenticated || Number(session.user?.id) !== userId ||
          owner !== userId || localStorage.getItem(ownerKey) !== String(userId) ||
          session.user?.role !== 'admin') return null;
      return { userId, farms: (session.user.farm_ids || []).map(Number) };
    } catch (_) { return null; }
  }

  function canRecover(item, session) {
    const farmId = Number(item.farm_id);
    const key = item.body?.idempotency_key;
    return isOwnerless(item) && Number.isSafeInteger(farmId) && farmId > 0 &&
      session.farms.includes(farmId) && item.method === 'POST' &&
      recoverableRoutes.has(item.route) && typeof key === 'string' &&
      key.trim() === key && key.length > 0 && key.length <= 120 &&
      (!item.client_tx_id || item.client_tx_id === key);
  }

  async function legacyQueueList() {
    const session = await recoverySession();
    if (!session) return [];
    const db = await openIDB();
    return new Promise((resolve, reject) => {
      const req = db.transaction('queue', 'readonly').objectStore('queue').getAll();
      req.onsuccess = () => {
        if (owner !== session.userId || localStorage.getItem(ownerKey) !== String(owner)) return resolve([]);
        resolve((req.result || []).filter(isOwnerless).map(item => ({
          id: item.id, farm_id: Number(item.farm_id) || null,
          route: recoverableRoutes.has(item.route) ? item.route : 'desteklenmeyen',
          created_at: item.created_at || '', recoverable: canRecover(item, session),
        })));
      };
      req.onerror = () => reject(req.error);
    });
  }

  async function claimLegacyQueue(id, expectedFarmId) {
    const session = await recoverySession();
    if (!session) throw new Error('Kurtarma için çevrimiçi yönetici oturumu gerekir.');
    const db = await openIDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('queue', 'readwrite');
      const store = tx.objectStore('queue');
      const req = store.get(id);
      let claimed = false;
      req.onsuccess = () => {
        const item = req.result;
        if (owner !== session.userId || localStorage.getItem(ownerKey) !== String(owner) ||
            !item || !canRecover(item, session) || Number(item.farm_id) !== Number(expectedFarmId)) return;
        store.put({ ...item, user_id: session.userId, farm_id: Number(item.farm_id),
          status: 'recovery_waiting', error: null });
        claimed = true;
      };
      tx.oncomplete = () => {
        if (!claimed) return reject(new Error('Kayıt değişmiş, yetkisiz veya güvenle kurtarılamıyor.'));
        updateQueueBadge();
        resolve();
      };
      tx.onabort = () => reject(tx.error);
    });
  }

  async function changeQueuedItem(id, patch) {
    const db = await openIDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('queue', 'readwrite');
      const store = tx.objectStore('queue');
      const req = store.get(id);
      req.onsuccess = () => {
        if (!owner || req.result?.user_id !== owner) return;
        if (patch) store.put({ ...req.result, ...patch });
        else store.delete(id);
      };
      tx.oncomplete = () => { updateQueueBadge(); resolve(); };
      tx.onabort = () => reject(tx.error);
    });
  }

  async function updateQueueBadge() {
    const list = await queueList();
    const badge = document.getElementById('queueCountBadge');
    const dot = document.getElementById('networkDot');
    const txt = document.getElementById('networkStatusText');
    const offlineBanner = document.getElementById('offlineStatusBanner');
    if (dot) dot.classList.toggle('offline', !navigator.onLine);
    if (txt) txt.textContent = navigator.onLine ? 'Çevrimiçi' : 'Çevrimdışı';
    if (offlineBanner) offlineBanner.classList.toggle('hidden', navigator.onLine);
    if (badge) {
      badge.textContent = String(list.length);
      badge.classList.toggle('hidden', list.length === 0);
    }
  }

  async function request(route, options = {}) {
    const method = (options.method || 'GET').toUpperCase();
    const targetFarmId = Number(options.farmId ?? activeFarmId);
    const userId = owner;
    const headers = { ...(options.headers || {}) };
    if (!(options.body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
    }
    if (userId && !route.startsWith('auth/')) headers['X-User-Id'] = String(userId);
    if (csrfToken) headers['X-CSRF-Token'] = csrfToken;
    if (targetFarmId > 0) headers['X-Farm-Id'] = String(targetFarmId);

    const url = `api/index.php?route=${encodeURIComponent(route)}` +
      (targetFarmId > 0 ? `&farm_id=${targetFarmId}` : '') +
      (options.query ? `&${options.query}` : '');

    // AI ve dosya yükleme / auth istekleri çevrimdışı kuyruğa alınmaz
    const isAi = route.startsWith('ai/');
    const isAuth = route.startsWith('auth/');
    const isForm = options.body instanceof FormData;
    const sensitive = /^(settings|users|backups|iot|user)(\/|$)/.test(route);
    const noQueue = options.skipQueue || isAi || isAuth || isForm || sensitive;

    let bodyObj = options.bodyObj || null;
    if (method !== 'GET' && !noQueue) {
      bodyObj = { ...bodyObj, idempotency_key: bodyObj?.idempotency_key || generateTxId() };
    }
    async function enqueue() {
      if (!userId || userId !== owner || !Number.isSafeInteger(targetFarmId) || targetFarmId < 1) {
        throw new Error('Bekleyen işlem için oturum ve işletme gereklidir.');
      }
      await queueAdd({ route, method, body: bodyObj, user_id: userId, farm_id: targetFarmId, label: options.label || route });
      return { ok: true, queued: true, offline: true };
    }
    if (!navigator.onLine) {
      if (method !== 'GET' && !noQueue) return enqueue();
      throw new TypeError('Bu işlem için internet bağlantısı gerekiyor.');
    }

    const controller = new AbortController();
    const timeoutMs = options.timeout || (isAi ? 90000 : 30000);
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(url, {
        method,
        headers,
        credentials: 'same-origin',
        signal: controller.signal,
        body: options.body || (bodyObj ? JSON.stringify(bodyObj) : undefined),
      });
      const data = await res.json().catch(() => ({ ok: false, error: 'Sunucu yanıtı okunamadı' }));
      if (!res.ok || data.ok === false) {
        if (res.status === 401 && !isAuth && owner === userId) {
          window.dispatchEvent(new CustomEvent('cinar:unauthorized'));
        }
        const err = new Error(data.error || `HTTP ${res.status}`);
        err.status = res.status;
        throw err;
      }
      return data;
    } catch (err) {
      if (err.name === 'AbortError') {
        throw new Error(isAi ? 'AI yanıtı zaman aşımına uğradı. Lütfen tekrar deneyin.' : 'Sunucu yanıt vermedi (zaman aşımı).');
      }
      if (method !== 'GET' && !noQueue && err.name === 'TypeError') return enqueue();
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  let syncing = null;
  function syncQueue(onlyFarmId = null, onlyId = null) {
    if (syncing) return syncing;
    const userId = owner;
    const run = () => sendQueued(userId, onlyFarmId, onlyId);
    const work = navigator.locks ? navigator.locks.request('ova-sync-' + userId, run) : run();
    syncing = work.finally(() => { syncing = null; });
    return syncing;
  }

  async function sendQueued(userId, onlyFarmId, onlyId) {
    if (!navigator.onLine || !userId || userId !== owner) return { synced: 0, failed: 0 };
    const items = await queueList(onlyFarmId);
    let synced = 0, failed = 0;
    for (const item of items) {
      if (owner !== userId || item.user_id !== owner) break;
      if (onlyId !== null && item.id !== onlyId) continue;
      if (item.status === 'recovery_waiting' && onlyId === null) continue;
      try {
        await request(item.route, {
          method: item.method,
          bodyObj: item.body,
          farmId: item.farm_id,
          skipQueue: true,
        });
        await changeQueuedItem(item.id);
        synced++;
      } catch (e) {
        const isConflict = e.status === 409 || e.status === 403 || e.status === 404 || e.status === 400;
        await changeQueuedItem(item.id, {
          status: item.status === 'recovery_waiting' ? 'recovery_waiting' : (isConflict ? 'conflict' : 'retry_pending'),
          retries: Number(item.retries || 0) + 1,
          error: e.message,
        });
        failed++;
      }
    }
    updateQueueBadge();
    return { synced, failed };
  }

  window.addEventListener('offline', updateQueueBadge);

  return {
    startSession, endSession, resumeOffline, setFarmId,
    getUserId() { return owner; },
    getFarmId() { return activeFarmId; },
    request,
    fileUrl(path, farmId = activeFarmId) {
      if (typeof path !== 'string' || !path.startsWith('uploads/')) return path;
      return 'api/index.php?route=' + encodeURIComponent('files/' + path.slice(8)) +
        '&farm_id=' + encodeURIComponent(farmId);
    },
    cacheSet,
    cacheGet,
    queueList,
    legacyQueueList, claimLegacyQueue,
    queueDelete: id => changeQueuedItem(id),
    syncQueue,
    updateQueueBadge,
  };
})();
