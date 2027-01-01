/**
 * OVA Akıllı Çiftlik 3.0 - Başsız Tarayıcı (Google Chrome CDP) Uçtan Uca E2E Testi
 * Harici npm bağımlılığı olmadan Node 22 WebSocket + Chrome DevTools Protocol kullanır.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'ova-e2e-'));
const storageDir = path.join(tmpBase, 'storage');
const uploadDir = path.join(tmpBase, 'uploads');
const backupDir = path.join(storageDir, 'backups');
const chromeProfileDir = path.join(tmpBase, 'chrome-profile');
fs.mkdirSync(storageDir, { recursive: true });
fs.mkdirSync(uploadDir, { recursive: true });
fs.mkdirSync(backupDir, { recursive: true });
fs.mkdirSync(chromeProfileDir, { recursive: true });

const port = 18500 + Math.floor(Math.random() * 400);
const debugPort = 19100 + Math.floor(Math.random() * 400);
const adminPass = 'OvaE2eAdmin2026!';
const baseUrl = `http://127.0.0.1:${port}`;

const phpProc = spawn('php', ['-S', `127.0.0.1:${port}`, '-t', rootDir, path.join(rootDir, 'router.php')], {
  cwd: rootDir,
  env: {
    ...process.env,
    DB_DRIVER: 'json',
    WEATHER_PROVIDER: 'openweathermap',
    WEATHER_API_KEY: ' ',
    STORAGE_DIR: storageDir,
    UPLOAD_DIR: uploadDir,
    BACKUP_DIR: backupDir,
    INITIAL_ADMIN_PASSWORD: adminPass,
    APP_SECRET: 'e2e-secret-' + randomBytes(6).toString('hex'),
  },
  stdio: ['ignore', 'ignore', 'ignore'],
});

const chromeBin = [process.env.CHROME_BIN, '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(p => p && fs.existsSync(p));
if (!chromeBin) {
  console.error('Google Chrome / Chromium bulunamadı.');
  phpProc.kill();
  process.exit(1);
}

const chromeProc = spawn(chromeBin, [
  '--headless=new',
  '--no-sandbox',
  '--disable-gpu',
  '--disable-dev-shm-usage',
  `--remote-debugging-port=${debugPort}`,
  `--user-data-dir=${chromeProfileDir}`,
  'about:blank',
], { stdio: ['ignore', 'ignore', 'ignore'] });

function cleanup() {
  try { chromeProc.kill(); } catch {}
  try { phpProc.kill(); } catch {}
  try { fs.rmSync(tmpBase, { recursive: true, force: true }); } catch {}
}
process.on('exit', cleanup);
process.on('SIGINT', () => { cleanup(); process.exit(1); });

async function waitForHttp(url, retries = 100) {
  for (let i = 0; i < retries; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return r;
    } catch {}
    await new Promise(r => setTimeout(r, 150));
  }
  throw new Error(`Endpoint hazır değil: ${url}`);
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.events = [];
  }
  async connect() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method) {
        this.events.push(msg);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const res = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'Eval exception');
    }
    return res.result?.value;
  }
  close() {
    try { this.ws.close(); } catch {}
  }
}

let passed = 0;
let failed = 0;
function check(cond, label) {
  if (cond) {
    passed++;
    console.log(`  [OK] ${label}`);
  } else {
    failed++;
    console.error(`  [FAIL] ${label}`);
  }
}

try {
  await waitForHttp(`${baseUrl}/api/index.php?route=health`);
  const targetsRes = await waitForHttp(`http://127.0.0.1:${debugPort}/json/list`);
  const targets = await targetsRes.json();
  const pageTarget = targets.find(t => t.type === 'page') || targets[0];
  if (!pageTarget?.webSocketDebuggerUrl) throw new Error('Chrome CDP hedefi bulunamadı.');

  const cdp = new CDPClient(pageTarget.webSocketDebuggerUrl);
  await cdp.connect();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');

  const pageErrors = [];
  cdp.ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.method === 'Runtime.exceptionThrown') {
      const ed = m.params?.exceptionDetails;
      const msg = ed?.exception?.description || ed?.text || 'Runtime exception';
      pageErrors.push(msg);
      console.error('  [BROWSER ERR]', msg);
    }
  });

  await cdp.send('Network.enable');
  await cdp.send('Network.setBlockedURLs', {urls: ['https://*']});
  await cdp.send('Page.navigate', { url: baseUrl + '/' });
  await new Promise(r => setTimeout(r, 1200));

  const title = await cdp.eval('document.title');
  check(title.includes('OVA'), `Page title loads OVA branding ("${title}")`);

  const authVisible = await cdp.eval('!document.getElementById("authScreen").classList.contains("hidden")');
  check(authVisible === true, 'Auth screen is visible before login');

  await cdp.eval(`(() => {
    document.getElementById('loginUsername').value = 'admin';
    document.getElementById('loginPassword').value = ${JSON.stringify(adminPass)};
    document.getElementById('loginForm').dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
  })()`);

  // Oturum açılıp bootstrap verileri yüklenene kadar bekle
  let loggedIn = false;
  for (let i = 0; i < 40; i++) {
    loggedIn = await cdp.eval('!document.getElementById("appShell").classList.contains("hidden") && document.querySelectorAll("#farmSelector option").length > 0');
    if (loggedIn) break;
    await new Promise(r => setTimeout(r, 200));
  }
  check(loggedIn === true, 'Login succeeds and dashboard renders');

  // Service worker kontrolü
  const swActive = await cdp.eval(`navigator.serviceWorker ? navigator.serviceWorker.getRegistration().then(r => Boolean(r)) : false`);
  check(swActive === true, 'Service Worker registered');

  // Dönem filtresi testi
  await cdp.eval(`document.querySelector('#dashboardToolbar .dt-chip[data-period="7d"]').click()`);
  await new Promise(r => setTimeout(r, 150));
  const periodSub7 = await cdp.eval(`document.getElementById('netBalancePeriodSub').textContent`);
  check(periodSub7.includes('7 gün'), `Dashboard 7d period filter updates subtitle ("${periodSub7}")`);

  await cdp.eval(`document.querySelector('#dashboardToolbar .dt-chip[data-period="90d"]').click()`);
  await new Promise(r => setTimeout(r, 150));
  const periodSub90 = await cdp.eval(`document.getElementById('netBalancePeriodSub').textContent`);
  check(periodSub90.includes('90 gün'), `Dashboard 90d period filter updates subtitle ("${periodSub90}")`);

  // A historical custom range must keep exact inclusive dates after reload.
  await cdp.eval(`Promise.all([
    CinarAPI.request('finance',{method:'POST',bodyObj:{tx_type:'Gelir',category:'Period Test',amount:120,tx_date:'2024-02-28'}}),
    CinarAPI.request('finance',{method:'POST',bodyObj:{tx_type:'Gider',category:'Period Test',amount:20,tx_date:'2024-03-01'}}),
    CinarAPI.request('finance',{method:'POST',bodyObj:{tx_type:'Gelir',category:'Period Test',amount:999,tx_date:'2024-03-02'}})
  ])`);
  await cdp.eval('window.reloadFarmData()');
  await cdp.eval('document.querySelector("[data-period=custom]").click()');
  await cdp.eval(`document.querySelector('#financePeriodStart').value='2024-02-28';
    document.querySelector('#financePeriodEnd').value='2024-03-01'; document.querySelector('#recordForm').requestSubmit()`);
  await new Promise(r=>setTimeout(r,850));
  check(await cdp.eval('document.querySelector("#netBalancePeriodSub").textContent.includes("2024-02-28") && document.querySelector("#financeChartPeriodLabel").textContent.includes("2024-03-01")'), 'Custom range updates finance card and chart range');
  check(await cdp.eval('document.querySelector("#netBalance").textContent.includes("100") && !document.querySelector("#netBalance").textContent.includes("999")'), 'Custom range includes boundaries and excludes later income');
  await cdp.eval('document.querySelector("[data-period=custom]").click(); document.querySelector("#cancelModal").click()');
  check(await cdp.eval('localStorage.getItem("ovaDashboardPeriod")==="custom"'),'Cancelling custom dialog preserves chosen period');
  await cdp.eval(`document.querySelector('[data-period="90d"]').click()`);
  // Dashboard özelleştirme modalı & kalıcılık
  await cdp.eval(`document.getElementById('customizeDashboardBtn').click()`);
  await new Promise(r => setTimeout(r, 150));
  const modalOpen = await cdp.eval(`document.getElementById('appDialog').open === true && Boolean(document.getElementById('customizeWidgetList'))`);
  check(modalOpen === true, 'Dashboard customization dialog opens');

  await cdp.eval(`(() => {
    const cb = document.querySelector('#customizeWidgetList input[value="intensity"]');
    if (cb) cb.checked = false;
    document.getElementById('recordForm').dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
  })()`);
  await new Promise(r => setTimeout(r, 400));
  const hiddenApplied = await cdp.eval(`document.querySelector('[data-widget-id="intensity"]').classList.contains('widget-hidden')`);
  check(hiddenApplied === true, 'Widget hidden immediately after saving customization');

  // Sayfayı yenile ve tercih kalıcılığını doğrula
  await cdp.eval('window.beforeReload = true');
  await cdp.send('Page.reload', {});
  let reloadedReady = false;
  for (let i = 0; i < 40; i++) {
    reloadedReady = await cdp.eval('!window.beforeReload && document.querySelector("#appShell:not(.hidden) #farmSelector option") !== null').catch(() => false);
    if (reloadedReady) break;
    await new Promise(r => setTimeout(r, 200));
  }
  check(reloadedReady === true, 'Page reload restores authenticated session');
  const persistedHidden = await cdp.eval(`document.querySelector('[data-widget-id="intensity"]')?.classList.contains('widget-hidden')`);
  check(persistedHidden === true, 'Dashboard customization persists across page reload');

  // Modül gezintisi kontrolü
  for (const mod of ['fields', 'crops', 'animals', 'stock', 'finance', 'equipment', 'iot', 'ai', 'settings']) {
    await cdp.eval(`document.querySelector('.nav-link[data-page="${mod}"]').click()`);
    await new Promise(r => setTimeout(r, 350));
    const modHidden = await cdp.eval(`document.getElementById('modulePage').classList.contains('hidden')`);
    const modTitle = await cdp.eval(`document.getElementById('moduleTitle')?.textContent`);
    check(modHidden === false, `Navigated to module "${mod}" without crash (title="${modTitle}")`);
  }

  // İkinci işletme, hesap değişimi ve çevrimdışı işlemler aynı profilde sınanır.
  const waitUntil = async expression => {
    for (let i = 0; i < 100; i++) {
      if (await cdp.eval(expression).catch(() => false)) return true;
      await new Promise(r => setTimeout(r, 150));
    }
    return false;
  };
  const login = async (name, password) => {
    await cdp.eval(`(() => {
      document.querySelector('#loginUsername').value = ${JSON.stringify(name)};
      document.querySelector('#loginPassword').value = ${JSON.stringify(password)};
      document.querySelector('#loginForm').requestSubmit();
    })()`);
    return waitUntil('!document.querySelector("#appShell").classList.contains("hidden") && !!document.querySelector("#farmSelector option")');
  };
  const logout = async () => {
    await cdp.eval('document.querySelector("#logoutBtn").click()');
    return waitUntil('!document.querySelector("#authScreen").classList.contains("hidden")');
  };
  const secondId = await cdp.eval(`CinarAPI.request('farms', {method:'POST', bodyObj:{name:'Ege'}}).then(r => r.item.id)`);
  await cdp.eval(`CinarAPI.request('users', {method:'POST', bodyObj:{username:'ege', full_name:'Ege Personeli', role:'worker', password:'Test-Ege-812', allowed_farm_ids:[${secondId}]}})`);
  const privateFile = await cdp.eval(`(async () => {
    const form = new FormData();
    form.append('kind', 'doc');
    form.append('file', new Blob(['Synthetic private document'], {type:'text/plain'}), 'receipt.txt');
    const {file} = await CinarAPI.request('upload', {method:'POST', body:form, farmId:${secondId}});
    await CinarAPI.request('farms/${secondId}/documents', {method:'POST', bodyObj:{title:'Browser receipt', file_path:file.path}, farmId:${secondId}});
    return file.path;
  })()`);
  check(privateFile.startsWith('uploads/farm-' + secondId + '/'), 'Upload uses the selected farm namespace');
  const privateChecks = await cdp.eval(`(async () => {
    const direct = await fetch(${JSON.stringify(privateFile)});
    const url = CinarAPI.fileUrl(${JSON.stringify(privateFile)}, ${secondId});
    const own = await fetch(url);
    const other = await fetch(CinarAPI.fileUrl(${JSON.stringify(privateFile)}, 1));
    return [direct.status, own.status, await own.text(), other.status, own.headers.get('cache-control'),
      !!(await caches.match(url))];
  })()`);
  check(privateChecks[0] === 403 && privateChecks[1] === 200 && privateChecks[2] === 'Synthetic private document', 'Private download is authenticated, direct URL blocked');
  check(privateChecks[3] === 403 && privateChecks[4].includes('no-store') && !privateChecks[5], 'Private downloads stay outside the service worker cache and other farms');
  await cdp.eval('window.reloadFarmData()');
  check(await waitUntil('!!document.querySelector(".user-farms-btn")'), 'Admin can manage farm permissions');
  await cdp.send('Network.enable');
  const network = offline => cdp.send('Network.emulateNetworkConditions', {offline, latency:0, downloadThroughput:-1, uploadThroughput:-1});
  await cdp.eval('document.querySelector("[data-quick-action=milk]").click()');
  check(await cdp.eval('!!document.querySelector("#recordForm [name=sold_liters]")'), 'Quick milk action opens production form');
  await cdp.eval('document.getElementById("appDialog").close()');
  await cdp.eval(`CinarParcel.persistArchiveItems([{
    city:'İzmir', district:'Aliağa', neighborhood:'Güzelhisar', block_no:'101', parcel_no:'5',
    area_dekar:14.2, deed_area_dekar:14.5,
    polygon_geojson: JSON.stringify({type:'Polygon', coordinates:[[[27,38],[27.001,38],[27.001,38.001],[27,38]]]})
  }])`);
  const lookup = `CinarParcel.lookup(['İzmir','Aliağa','Güzelhisar','101','5']).then(r=>Number(r.data.deed_area_dekar)===14.5,()=>false)`;
  check(await cdp.eval(lookup), 'Parcel can be found immediately after saving');
  await cdp.eval('navigator.serviceWorker.ready.then(() => true)');
  await network(true);
  await waitUntil('!navigator.onLine');
  await cdp.eval('window.beforeReload = true');
  await cdp.send('Page.reload', {});
  check(await waitUntil('!window.beforeReload && !!document.querySelector("#appShell:not(.hidden) #farmSelector option")'), 'Offline reload restores the same tab and user');
  check(await cdp.eval(lookup), 'Offline refresh retains parcel archive and deed area');

  const queued = await cdp.eval(`CinarAPI.request('tasks',{method:'POST',bodyObj:{title:'Çevrimdışı bakım'}})`);
  const pending = await cdp.eval('CinarAPI.queueList()');
  check(queued.queued && pending.length === 1 && pending[0].farm_id === 1 && !!pending[0].body.idempotency_key, 'Offline write keeps original farm and operation key');
  const secretBlocked = await cdp.eval(`CinarAPI.request('settings',{method:'POST',bodyObj:{ai_api_key:'test'}}).then(()=>false,()=>true)`);
  check(secretBlocked && (await cdp.eval('CinarAPI.queueList()')).length === 1, 'Secrets never enter offline queue');
  await cdp.eval(`window._cinarSwitchFarm(${secondId})`);
  check(await cdp.eval('CinarAPI.getFarmId() === 1 && document.querySelector("#farmSelector").value === "1"'), 'Uncached offline farm cannot replace current selection');
  await network(false);
  check(await waitUntil('CinarAPI.queueList().then(rows => rows.length === 0)'), 'Reconnection drains queue');
  await cdp.eval(`window._cinarSwitchFarm(${secondId})`);
  check(!(await cdp.eval(lookup)), 'Switching farms removes other parcel data');
  const taskCounts = await cdp.eval(`Promise.all([1,${secondId}].map(farmId=>CinarAPI.request('bootstrap',{farmId}).then(r=>r.tasks.filter(t=>t.title==='Çevrimdışı bakım').length)))`);
  check(taskCounts[0] === 1 && taskCounts[1] === 0, 'Only original farm receives offline task');
  await network(true);
  await waitUntil('!navigator.onLine');
  await cdp.eval(`CinarAPI.request('tasks',{method:'POST',bodyObj:{title:'Admin işlemi'}})`);
  await cdp.eval('window._cinarSwitchFarm(1)');
  check(await logout(), 'Offline logout locks the app');
  check((await cdp.eval('CinarAPI.queueList()')).length === 0, 'Logged-out tab cannot read the queue');
  await network(false);
  await waitUntil('navigator.onLine');
  check(await login('ege','Test-Ege-812'), 'Worker signs in after previous account selected another farm');
  check(await cdp.eval(`document.querySelectorAll('#farmSelector option').length===1 && CinarAPI.getFarmId()===${secondId}`), 'Worker only sees the assigned farm');
  check(await cdp.eval(`!document.querySelector('[data-widget-id="intensity"]').classList.contains('widget-hidden')`), 'Dashboard preferences stay with the original user');
  check((await cdp.eval('CinarAPI.queueList()')).length === 0 && !(await cdp.eval("CinarAPI.cacheGet('bootstrap_1')")), 'Worker cannot read admin cache or queue');
  await cdp.eval('document.querySelector(".nav-link[data-page=settings]").click()');
  check(await cdp.eval('!!document.querySelector("#changePasswordForm") && !document.querySelector("#settingsForm, #backupControls, #usersListBox")'), 'Worker sees personal settings only');
  await logout();
  check(await login('admin',adminPass), 'Admin can sign in again');
  await cdp.eval('CinarAPI.syncQueue()');
  const adminTaskCounts = await cdp.eval(`Promise.all([1,${secondId}].map(farmId=>CinarAPI.request('bootstrap',{farmId}).then(r=>r.tasks.filter(t=>t.title==='Admin işlemi').length)))`);
  check(adminTaskCounts[0] === 0 && adminTaskCounts[1] === 1, 'Admin queue survives logout and syncs to its own farm after a switch');

  // Legacy recovery is a separate administrator-confirmed action. A known
  // key represents a write that might already have reached the server.
  await cdp.eval(`CinarAPI.request('tasks',{method:'POST',farmId:${secondId},bodyObj:{title:'Eski kurtarma testi',idempotency_key:'legacy-safe-1'}})`);
  const legacyIds = await cdp.eval(`new Promise((resolve,reject)=>{
    const req=indexedDB.open('CinarOfflineDB',2);
    req.onsuccess=()=>{
      const db=req.result, tx=db.transaction('queue','readwrite'), store=tx.objectStore('queue');
      const good=store.add({method:'POST',route:'tasks',farm_id:${secondId},body:{title:'Eski kurtarma testi',idempotency_key:'legacy-safe-1'},created_at:'2027-01-01'});
      const unsafe=store.add({method:'POST',route:'tasks',farm_id:${secondId},body:{title:'Anahtarsız kayıt'}});
      tx.oncomplete=()=>{db.close();resolve([good.result,unsafe.result])};
      tx.onerror=reject;
    };req.onerror=reject;
  })`);
  const legacyPending = await cdp.eval('CinarAPI.legacyQueueList()');
  check(legacyPending.length===2 && legacyPending.some(r=>r.id===legacyIds[0]&&r.recoverable) && legacyPending.some(r=>r.id===legacyIds[1]&&!r.recoverable) && legacyPending.every(r=>!r.body), 'Legacy queue separates recoverable metadata and unkeyed records');
  await cdp.eval('document.querySelector("#offlineQueueBtn").click()');
  check(await waitUntil('!!document.querySelector(".legacy-claim")'), 'Legacy recovery UI exposes explicit claim');
  await cdp.eval('document.querySelector(".legacy-claim").click(); document.querySelector("#confirmCancelBtn").click()');
  check(await cdp.eval('CinarAPI.legacyQueueList().then(rows=>rows.length===2)'),'Cancelling recovery preserves both old entries');
  await cdp.eval('document.querySelector(".legacy-claim").click(); document.querySelector("#confirmOkBtn").click()');
  check(await waitUntil('CinarAPI.queueList().then(rows=>rows.some(r=>r.status==="recovery_waiting"))'), 'Confirmed recovery adopts the old key without sending');
  await cdp.eval('CinarAPI.syncQueue()');
  check(await cdp.eval('CinarAPI.queueList().then(rows=>rows.some(r=>r.status==="recovery_waiting"))'), 'Recovered rows are not auto-sent by bulk sync');
  const recovered = await cdp.eval(`CinarAPI.syncQueue(null,${legacyIds[0]})`);
  check(recovered.synced===1 && (await cdp.eval(`CinarAPI.request('bootstrap',{farmId:${secondId}}).then(r=>r.tasks.filter(t=>t.title==='Eski kurtarma testi').length)`))===1, 'Explicit recovery replay preserves the key and creates no duplicate');
  check((await cdp.eval('CinarAPI.legacyQueueList()')).some(r=>r.id===legacyIds[1]&&!r.recoverable), 'Unkeyed legacy entry is preserved for manual review');

  // LocalStorage migration must not choose the active farm silently.
  await cdp.eval(`localStorage.setItem('cinarFarmData',JSON.stringify({reminders:[{title:'Browser Legacy Import',date:'2027-01-05'}]}));localStorage.removeItem('cinarLegacyMigrated')`);
  await logout();
  check(await login('admin',adminPass), 'Admin logs in with old localStorage package');
  check(await waitUntil('document.querySelector("#confirmDialog").open && document.querySelector("#confirmTitle").textContent.includes("Eski tarayıcı")'), 'Legacy import asks for selected farm confirmation');
  const importFarm = await cdp.eval('CinarAPI.getFarmId()');
  check(await cdp.eval(`CinarAPI.request('bootstrap',{farmId:${importFarm}}).then(r=>!r.tasks.some(t=>t.title==='Browser Legacy Import'))`), 'Legacy import does not write before confirmation');
  await cdp.eval('document.querySelector("#confirmCancelBtn").click()');
  check(await cdp.eval('!!localStorage.getItem("cinarFarmData") && !localStorage.getItem("cinarLegacyMigrated")'), 'Declined legacy import keeps source package');
  await logout();
  check(await login('admin',adminPass), 'Admin can retry cancelled legacy import');
  check(await waitUntil('document.querySelector("#confirmDialog").open'), 'Legacy import asks again after cancellation');
  await cdp.eval('document.querySelector("#confirmOkBtn").click()');
  check(await waitUntil('!!localStorage.getItem("cinarLegacyMigrated")'), 'Confirmed legacy import marks success only after server writes');
  check(await cdp.eval(`CinarAPI.request('bootstrap',{farmId:${importFarm}}).then(r=>r.tasks.filter(t=>t.title==='Browser Legacy Import').length===1)`), 'Only confirmed farm receives one imported reminder');

  // The browser renderer is exercised with a local synthetic AI response;
  // API tests independently validate source descriptors from actual fixture rows.
  const sourceFarm = await cdp.eval('CinarAPI.getFarmId()');
  const sourceId = await cdp.eval(`CinarAPI.request('stock',{method:'POST',bodyObj:{name:'AI Source Stock',amount:12,unit:'kg'}}).then(r=>r.item.id)`);
  await cdp.eval('window.reloadFarmData()');
  await cdp.eval(`document.querySelector('.nav-link[data-page="ai"]').click();
    window.originalSourceFetch=window.fetch.bind(window);
    window.fetch=(url,opts)=>String(url).includes('ai%2Ftask')?
      Promise.resolve(new Response(JSON.stringify({ok:true,reply:'Synthetic answer',sources:[{module:'Stok',page:'stock',label:'AI Source Stock',farm_id:${sourceFarm},record_id:${sourceId}}]}),{headers:{'Content-Type':'application/json'}})):
      window.originalSourceFetch(url,opts);
    document.querySelector('#aiPromptInput').value='Stok özeti';
    document.querySelector('#aiChatForm').requestSubmit()`);
  check(await waitUntil('!!document.querySelector("button.ai-source-chip")'),'AI context source is a clickable record descriptor');
  await cdp.eval('document.querySelector("button.ai-source-chip").click()');
  check(await cdp.eval('!document.querySelector("#detailDrawer").classList.contains("hidden") && document.querySelector("#drawerBody").textContent.includes("AI Source Stock")'), 'AI source opens exact current-farm record in read-only drawer');
  await cdp.eval(`document.querySelector('#closeDrawerBtn').click();
    window._cinarOpenAiSource({page:'stock',module:'Stok',farm_id:${sourceFarm===1?secondId:1},record_id:${sourceId}});
    window.fetch=window.originalSourceFetch;`);
  check(await cdp.eval('document.querySelector("#detailDrawer").classList.contains("hidden")'), 'Other-farm AI source cannot open a record');

  // Simulate exactly one lost acknowledgement *after* the real local API
  // commits a deduction. The retry must use the original body, farm and key.
  const lostStock = await cdp.eval(`CinarAPI.request('stock',{method:'POST',bodyObj:{name:'Lost ack stock',amount:500,unit:'kg'},farmId:${sourceFarm}}).then(r=>r.item.id)`);
  const lost = await cdp.eval(`(async()=>{
    const original = window.fetch.bind(window), requests=[];
    let drop = true;
    window.fetch=async(url,opts)=>{
      if(String(url).includes('stock-movements')&&opts?.method==='POST'){
        requests.push({url:String(url),body:opts.body});
        const res=await original(url,opts);
        if(drop){drop=false; if(!res.ok) throw new Error('Expected committed deduction'); await res.text(); throw new TypeError('Synthetic lost acknowledgement');}
        return res;
      }
      return original(url,opts);
    };
    try {
      const outcome=await CinarAPI.request('stock-movements',{method:'POST',farmId:${sourceFarm},bodyObj:{stock_item_id:${lostStock},movement_type:'cikis',quantity:50}});
      const before=await CinarAPI.request('stock',{farmId:${sourceFarm}});
      const rows=await CinarAPI.queueList();
      const entry=rows.find(r=>r.route==='stock-movements'&&r.body.stock_item_id===${lostStock});
      if(!entry) throw new Error('Expected recoverable lost acknowledgement');
      await CinarAPI.syncQueue(null,entry.id);
      const after=await CinarAPI.request('stock',{farmId:${sourceFarm}});
      return {queued:outcome.queued, before:Number(before.items.find(r=>r.id==${lostStock}).amount),
        after:Number(after.items.find(r=>r.id==${lostStock}).amount), deductionCount:after.movements.filter(r=>r.stock_item_id==${lostStock}&&r.movement_type==='cikis').length,
        same:requests.length===2&&requests[0].url===requests[1].url&&requests[0].body===requests[1].body&&!!JSON.parse(requests[0].body).idempotency_key};
    } finally {window.fetch=original;}
  })()`);
  check(lost.queued && lost.before===450 && lost.after===450, 'Lost acknowledgement after committed deduction replays without a second debit');
  check(lost.same && lost.deductionCount===1, 'Lost acknowledgement replay reuses identical farm, body and operation key');

  await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  const tap = async selector => {
    const point = await cdp.eval(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});el.scrollIntoView({block:'center'});const r=el.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await new Promise(r=>setTimeout(r,150));
  };
  await tap('.mobile-dock a[data-page="dashboard"]');
  await tap('#customizeDashboardBtn');
  check(await cdp.eval('document.querySelector("#appDialog").open'), 'Mobile touch opens dashboard customization');
  const mobileOrder = await cdp.eval('[...document.querySelectorAll(".customize-row[data-cw-group=charts]")].map(r=>r.dataset.cwId)');
  await tap('[data-cw-down="chart_finance"]');
  const movedOrder = await cdp.eval('[...document.querySelectorAll(".customize-row[data-cw-group=charts]")].map(r=>r.dataset.cwId)');
  check(mobileOrder.join()!==movedOrder.join(),'Mobile touch changes card order');
  const beforeSpan = await cdp.eval('document.querySelector("[data-cw-span=chart_finance]").getAttribute("aria-pressed")');
  await tap('[data-cw-span="chart_finance"]');
  check(await cdp.eval(`document.querySelector("[data-cw-span=chart_finance]").getAttribute("aria-pressed")!==${JSON.stringify(beforeSpan)}`),'Mobile touch toggles card width');
  await tap('#submitModalBtn');
  check(await waitUntil('!document.querySelector("#appDialog").open'), 'Mobile dashboard settings save');
  check(await cdp.eval(`[...document.querySelectorAll('[data-widget-id]')].filter(el=>${JSON.stringify(movedOrder)}.includes(el.dataset.widgetId)).map(el=>el.dataset.widgetId).join()===${JSON.stringify(movedOrder.join())}`),'Mobile dashboard reflects saved chart order');
  await cdp.send('Emulation.clearDeviceMetricsOverride');
  await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:false});

  check(pageErrors.length === 0, `Zero uncaught browser runtime errors (found: ${pageErrors.length})`);
  cdp.close();
} finally {
  cleanup();
}

console.log(`\nE2E Özet: ${passed} başarılı, ${failed} başarısız.`);
process.exit(failed > 0 ? 1 : 0);
