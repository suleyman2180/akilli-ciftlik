/**
 * API İstemcisi ve IndexedDB Çevrimdışı Kuyruk Yöneticisi
 */
window.CinarAPI = (() => {
  const DB_NAME = 'CinarOfflineDB';
  const DB_VER = 1;
  let idb = null;
  let csrfToken = '';
  let activeFarmId = Number(localStorage.getItem('cinarActiveFarmId') || 1);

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
    try {
      const db = await openIDB();
      const tx = db.transaction('cache', 'readwrite');
      tx.objectStore('cache').put({ key, value, updated_at: Date.now() });
    } catch (_) {}
  }

  async function cacheGet(key) {
    try {
      const db = await openIDB();
      return new Promise((resolve) => {
        const tx = db.transaction('cache', 'readonly');
        const req = tx.objectStore('cache').get(key);
        req.onsuccess = () => resolve(req.result ? req.result.value : null);
        req.onerror = () => resolve(null);
      });
    } catch (_) { return null; }
  }

  async function queueAdd(item) {
    const db = await openIDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('queue', 'readwrite');
      const req = tx.objectStore('queue').add({
        ...item,
        farm_id: activeFarmId,
        created_at: new Date().toISOString(),
        status: 'pending',
        error: null,
      });
      req.onsuccess = () => { updateQueueBadge(); resolve(req.result); };
      req.onerror = () => reject(req.error);
    });
  }

  async function queueList() {
    const db = await openIDB();
    return new Promise((resolve) => {
      const tx = db.transaction('queue', 'readonly');
      const req = tx.objectStore('queue').getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => resolve([]);
    });
  }

  async function queueUpdate(id, patch) {
    const db = await openIDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('queue', 'readwrite');
      const store = tx.objectStore('queue');
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        if (!getReq.result) return resolve();
        store.put({ ...getReq.result, ...patch });
        tx.oncomplete = () => { updateQueueBadge(); resolve(); };
      };
      getReq.onerror = () => reject(getReq.error);
    });
  }

  async function queueDelete(id) {
    const db = await openIDB();
    return new Promise((resolve) => {
      const tx = db.transaction('queue', 'readwrite');
      tx.objectStore('queue').delete(id);
      tx.oncomplete = () => { updateQueueBadge(); resolve(); };
    });
  }

  async function updateQueueBadge() {
    const list = await queueList();
    const badge = document.getElementById('queueCountBadge');
    const dot = document.getElementById('networkDot');
    const txt = document.getElementById('networkStatusText');
    if (dot) dot.classList.toggle('offline', !navigator.onLine);
    if (txt) txt.textContent = navigator.onLine ? 'Çevrimiçi' : 'Çevrimdışı';
    if (badge) {
      badge.textContent = String(list.length);
      badge.classList.toggle('hidden', list.length === 0);
    }
  }

  async function request(route, options = {}) {
    const method = (options.method || 'GET').toUpperCase();
    const headers = { ...(options.headers || {}) };
    if (!(options.body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
    }
    if (csrfToken) headers['X-CSRF-Token'] = csrfToken;
    headers['X-Farm-Id'] = String(activeFarmId);

    const url = `api/index.php?route=${encodeURIComponent(route)}&farm_id=${activeFarmId}` +
      (options.query ? `&${options.query}` : '');

    // AI istekleri çevrimdışı kuyruğa ALINMAZ (anlık yanıt beklenir; kuyruğa alınırsa 'isim: undefined' gibi sonuçlar doğar).
    const isAi = route.startsWith('ai/');
    const noQueue = options.skipQueue || isAi;

    if (!navigator.onLine && method !== 'GET' && !noQueue) {
      await queueAdd({ route, method, body: options.bodyObj || null, label: options.label || route });
      return { ok: true, queued: true, offline: true };
    }
    if (!navigator.onLine && isAi) {
      throw new Error('Çevrimdışıyken AI kullanılamaz.');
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
        body: options.body || (options.bodyObj ? JSON.stringify(options.bodyObj) : undefined),
      });
      const data = await res.json().catch(() => ({ ok: false, error: 'Sunucu yanıtı okunamadı' }));
      if (!res.ok) {
        if (res.status === 401 && route !== 'auth/login' && route !== 'auth/session') {
          window.dispatchEvent(new CustomEvent('cinar:unauthorized'));
        }
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      return data;
    } catch (err) {
      if (err.name === 'AbortError') {
        throw new Error(isAi ? 'AI yanıtı zaman aşımına uğradı. Lütfen tekrar deneyin.' : 'Sunucu yanıt vermedi (zaman aşımı).');
      }
      if (method !== 'GET' && !noQueue && (!navigator.onLine || err.name === 'TypeError')) {
        await queueAdd({ route, method, body: options.bodyObj || null, label: options.label || route });
        return { ok: true, queued: true, offline: true };
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  async function syncQueue() {
    if (!navigator.onLine) return { synced: 0, failed: 0 };
    const items = await queueList();
    let synced = 0, failed = 0;
    for (const item of items) {
      try {
        await request(item.route, { method: item.method, bodyObj: item.body, skipQueue: true });
        await queueDelete(item.id);
        synced++;
      } catch (e) {
        await queueUpdate(item.id, { status: 'conflict_or_error', error: e.message });
        failed++;
      }
    }
    updateQueueBadge();
    return { synced, failed };
  }

  window.addEventListener('online', () => {
    updateQueueBadge();
    syncQueue().then(r => {
      if (r.synced > 0 && window.CinarUI) {
        window.CinarUI.toast(`${r.synced} bekleyen çevrimdışı işlem senkronize edildi.`);
        if (window.reloadFarmData) window.reloadFarmData();
      }
    });
  });
  window.addEventListener('offline', updateQueueBadge);

  return {
    setCsrf(t) { csrfToken = t || ''; },
    getCsrf() { return csrfToken; },
    setFarmId(id) { activeFarmId = Number(id) || 1; localStorage.setItem('cinarActiveFarmId', String(activeFarmId)); },
    getFarmId() { return activeFarmId; },
    request,
    cacheSet,
    cacheGet,
    queueList,
    queueUpdate,
    queueDelete,
    syncQueue,
    updateQueueBadge,
  };
})();
