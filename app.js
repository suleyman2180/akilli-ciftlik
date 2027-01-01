/**
 * OVA Akıllı Çiftlik 3.0 Platformu - Ana Uygulama Kontrolcüsü
 */
(() => {
  const api = window.CinarAPI;
  const ui = window.CinarUI;
  const modules = window.CinarModules;

  let state = null;
  let currentPage = 'dashboard';
  let financeChart = null;
  let animalChart = null;
  let dashboardPeriod = localStorage.getItem('ovaDashboardPeriod') || '30d';
  let customFinanceRange = null;
  try { customFinanceRange = JSON.parse(localStorage.getItem('ovaFinanceCustomRange') || 'null'); } catch (_) {}
  try { window.CinarFinancePeriod.range(dashboardPeriod, customFinanceRange); } catch (_) { dashboardPeriod = '30d'; }
  let dashboardLayout = null;
  const layoutKey = () => 'ovaDashboardLayout:' + api.getUserId();

  const WIDGET_CATALOG = [
    { id: 'weather', label: 'Hava Durumu Özeti', group: 'left' },
    { id: 'animals_fields', label: 'Hayvan & Arazi Kartları', group: 'left' },
    { id: 'stock_strip', label: 'Stok Durumu Şeridi', group: 'left' },
    { id: 'barn_finance', label: 'Ahır & Net Finans Kartları', group: 'left' },
    { id: 'intensity', label: 'Doluluk Yoğunluğu', group: 'left' },
    { id: 'satellite_map', label: 'Uydu Haritası', group: 'right' },
    { id: 'gauge_ai', label: 'Kapasite & Mini AI', group: 'right' },
    { id: 'chart_finance', label: 'Gelir & Gider Grafiği', group: 'charts', spanable: true },
    { id: 'chart_animals', label: 'Hayvan Dağılım Grafiği', group: 'charts', spanable: true },
    { id: 'panel_stock', label: 'Stok Seviyeleri', group: 'charts', spanable: true },
    { id: 'panel_weather', label: 'Hava Tahmini Paneli', group: 'charts', spanable: true },
    { id: 'panel_activity', label: 'Son İşlemler', group: 'charts', spanable: true },
    { id: 'panel_tasks', label: 'Yaklaşan İşler', group: 'charts', spanable: true },
  ];

  const $ = (s) => document.querySelector(s);

  function moveNodeBefore(container, item, refNode) {
    if (!container || !item) return;
    if ('moveBefore' in Element.prototype && typeof container.moveBefore === 'function') {
      try {
        container.moveBefore(item, refNode || null);
        return;
      } catch (_) {}
    }
    if (refNode) refNode.before(item);
    else container.append(item);
  }

  function applyDashboardLayout(layout) {
    const cfg = layout || { hidden: [], span2: [], order: {} };
    const hiddenSet = new Set(Array.isArray(cfg.hidden) ? cfg.hidden : []);
    const spanSet = new Set(Array.isArray(cfg.span2) ? cfg.span2 : []);
    document.querySelectorAll('#dashboardPage [data-widget-id]').forEach(el => {
      const id = el.dataset.widgetId;
      el.classList.toggle('widget-hidden', hiddenSet.has(id));
      el.classList.toggle('widget-span-2', spanSet.has(id));
    });
    const groupContainers = {
      left: $('#bentoColLeft'),
      right: $('#bentoColRight'),
      charts: $('#dashboardChartsGrid'),
    };
    const orderMap = cfg.order && typeof cfg.order === 'object' ? cfg.order : {};
    Object.entries(groupContainers).forEach(([group, container]) => {
      const ids = Array.isArray(orderMap[group]) ? orderMap[group] : [];
      if (!container || !ids.length) return;
      ids.forEach(id => {
        const node = container.querySelector(`:scope > [data-widget-id="${CSS.escape(id)}"]`);
        if (node) moveNodeBefore(container, node, null);
      });
    });
  }

  async function init() {
    if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
    if (localStorage.getItem('cinarTheme') === 'dark') {
      document.body.classList.add('dark');
    }
    $('#today').textContent = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium' }).format(new Date());
    api.updateQueueBadge();
    bindStaticEvents();
    applyDashboardLayout(dashboardLayout);
    window.CinarIcons.refresh();

    if (localStorage.getItem('ovaLogoutPending')) {
      showAuthScreen();
      await finishLogout();
      return;
    }
    let sess;
    try {
      sess = await api.request('auth/session', { skipQueue: true });
    } catch (err) {
      if (err instanceof TypeError && api.resumeOffline()) {
        const cached = await api.cacheGet('bootstrap_' + api.getFarmId());
        if (cached && Number(cached.current_user?.id) === api.getUserId() && Number(cached.active_farm_id) === api.getFarmId()) {
          state = cached;
          applyUser(state.current_user);
          hideAuthScreen();
          api.updateQueueBadge();
          renderAll();
          ui.toast('Çevrimdışı modda kayıtlı veriler gösteriliyor.');
          return;
        }
      }
      showAuthScreen();
      return;
    }
    if (!sess.authenticated) {
      localStorage.removeItem('ovaSessionUser');
      showAuthScreen();
      return;
    }
    await enterSession(sess);
  }

  async function enterSession(sess) {
    api.startSession(sess.user, sess.csrf_token);
    if (!api.getFarmId()) {
      showAuthScreen('Hesabınıza işletme atanmamış. Sistem yöneticinize başvurun.');
      return;
    }
    applyUser(sess.user);
    const result = await api.syncQueue();
    if (result.synced) ui.toast(result.synced + ' bekleyen işlem gönderildi.');
    await loadBootstrap();
    if (sess.user.role === 'admin') migrateLegacyLocalStorageIfNeeded();
  }

  async function finishLogout() {
    if (!navigator.onLine || !localStorage.getItem('ovaLogoutPending')) return;
    try {
      await api.request('auth/logout', { method: 'POST', skipQueue: true });
      localStorage.removeItem('ovaLogoutPending');
    } catch (_) {
      ui.toast('Sunucudaki oturum, bağlantı sağlandığında kapatılacak.');
    }
  }

  function showAuthScreen(message = '') {
    ++loadVersion;
    ++weatherVersion;
    api.endSession();
    state = null;
    window.CinarParcel?.hydrateFromState(null);
    document.querySelectorAll('dialog[open]').forEach(d => d.close());
    ui.closeDrawer();
    for (const id of ['farmSelector','moduleContent','moduleCustomTop','drawerBody','globalSearchResults','formFields']) {
      document.getElementById(id)?.replaceChildren();
    }
    $('#loginForm').reset();
    $('#loginError').textContent = message;
    $('#loginError').classList.toggle('hidden', !message);
    $('#authScreen').classList.remove('hidden');
    $('#appShell').classList.add('hidden');
    navigate('dashboard');
  }

  function hideAuthScreen() {
    $('#authScreen').classList.add('hidden');
    $('#appShell').classList.remove('hidden');
  }

  function applyUser(user) {
    if (!user) return;
    $('#userDisplayName').textContent = user.full_name || user.username;
    $('#userRoleLabel').textContent = user.role === 'admin' ? 'Sistem Yöneticisi' : (user.role || 'Yönetici');
    $('#userAvatar').textContent = (user.full_name || user.username || 'O').charAt(0).toUpperCase();
    const prefs = user.preferences || {};
    dashboardLayout = null;
    try { dashboardLayout = JSON.parse(localStorage.getItem(layoutKey()) || 'null'); } catch (_) {}
    if (prefs.theme === 'dark' || prefs.theme === 'light') {
      document.body.classList.toggle('dark', prefs.theme === 'dark');
      localStorage.setItem('cinarTheme', prefs.theme);
    }
    if (prefs.dashboard_layout && typeof prefs.dashboard_layout === 'object') {
      dashboardLayout = prefs.dashboard_layout;
      localStorage.setItem(layoutKey(), JSON.stringify(dashboardLayout));
      applyDashboardLayout(dashboardLayout);
    }
    if (user.must_change_password) {
      ui.toast('Güvenlik uyarısı: Varsayılan parolayı Ayarlar bölümünden değiştirin.', 5000);
    }
  }

  function migrateLegacyLocalStorageIfNeeded() {
    const raw = localStorage.getItem('cinarFarmData');
    const alreadyMigrated = localStorage.getItem('cinarLegacyMigrated');
    const targetFarmId = api.getFarmId();
    const userId = api.getUserId();
    if (!raw || alreadyMigrated || !targetFarmId || !userId || !state) return;
    let legacy;
    try { legacy = JSON.parse(raw); } catch (_) { return; }
    if (!legacy || typeof legacy !== 'object' || Array.isArray(legacy)) return;
    const farm = state.farms?.find(f => Number(f.id) === targetFarmId);
    if (!farm) return;
    ui.confirmAction({
      title: 'Eski tarayıcı verilerini aktar',
      message: `Bu tarayıcıdaki eski kayıtlar <strong>${ui.esc(farm.name)}</strong> işletmesine aktarılacak. Bu kayıtların bu işletmeye ait olduğunu doğrulayın. Vazgeçerseniz eski veriler korunur.`,
      okLabel: 'Bu işletmeye aktar',
      onConfirm: async () => {
        if (api.getUserId() !== userId || api.getFarmId() !== targetFarmId ||
            localStorage.getItem('cinarFarmData') !== raw || localStorage.getItem('cinarLegacyMigrated')) {
          throw new Error('Oturum veya eski veri değişti; aktarımı yeniden inceleyin.');
        }
        await api.request('migrate-legacy', { method: 'POST', bodyObj: { legacy_data: legacy }, farmId: targetFarmId, skipQueue: true });
        localStorage.setItem('cinarLegacyMigrated', new Date().toISOString());
        ui.toast('Önceki tarayıcı kayıtlarınız seçilen işletmeye aktarıldı.');
        await loadBootstrap();
      }
    });
  }

  let loadVersion = 0;
  async function loadBootstrap(farmId = api.getFarmId()) {
    const userId = api.getUserId();
    if (!userId) return false;
    const version = ++loadVersion;
    let next;
    try {
      next = await api.request('bootstrap', { farmId });
      if (version !== loadVersion) return false;
      await api.cacheSet('bootstrap_' + farmId, next);
    } catch (err) {
      if (version !== loadVersion) return false;
      // Bir HTTP yetki hatası hiçbir zaman önbellek kullanımına izin vermez.
      if (err instanceof TypeError) {
        next = await api.cacheGet('bootstrap_' + farmId);
        if (next && state && !state.farms.some(f => Number(f.id) === Number(farmId))) next = null;
      }
      if (version !== loadVersion) return false;
      if (!next) {
        const message = err.message || 'Veriler yüklenemedi.';
        if (!state || [401, 403, 404].includes(err.status)) showAuthScreen(message);
        else { populateFarmSelector(); ui.toast(message); }
        return false;
      }
      ui.toast('Bağlantı yok. Kayıtlı veriler gösteriliyor.');
    }
    if (version !== loadVersion || userId !== api.getUserId()) return false;
    if (Number(next.current_user?.id) !== userId || Number(next.active_farm_id) !== Number(farmId)) {
      showAuthScreen('Oturum değişti. Yeniden giriş yapın.');
      return false;
    }
    state = next;
    api.setFarmId(farmId);
    hideAuthScreen();
    renderAll();
    return true;
  }
  window.reloadFarmData = () => loadBootstrap();

  function renderAll() {
    if (!state) return;
    if (modules.applyBrandSettings) modules.applyBrandSettings(state.settings);
    if (state.current_user?.preferences?.dashboard_layout && !dashboardLayout) {
      dashboardLayout = state.current_user.preferences.dashboard_layout;
    }
    applyDashboardLayout(dashboardLayout);
    if (window.CinarParcel?.hydrateFromState) {
      window.CinarParcel.hydrateFromState(state);
    }
    populateFarmSelector();
    renderDashboard();
    if (currentPage !== 'dashboard') {
      modules.render(currentPage, state, loadBootstrap);
    }
    window.CinarIcons.refresh();
  }

  function populateFarmSelector() {
    const sel = $('#farmSelector');
    const farms = state.farms || [];
    sel.innerHTML = farms.map(f => `<option value="${f.id}" ${Number(f.id) === Number(state.active_farm_id) ? 'selected' : ''}>${ui.esc(f.name)}</option>`).join('');
    const active = farms.find(f => Number(f.id) === Number(state.active_farm_id)) || farms[0];
    if (active) {
      $('#activeFarmCrumb').textContent = active.name;
      $('#moduleKicker').textContent = active.name.toUpperCase();
    }
  }

  function renderDashboard() {
    const animals = (state.animals || []).filter(a => (a.status || 'aktif') === 'aktif'); // satılan/ölen/arşivlenen hariç
    const barns = state.barns || [];
    const stock = state.stock_items || [];
    const tx = state.transactions || [];
    const tasks = state.tasks || [];
    const notifs = (state.notifications || []).filter(n => !Number(n.is_read));

    const total = animals.length;
    const capacity = barns.reduce((a, b) => a + Number(b.capacity || 0), 0);
    const occupied = barns.reduce((a, b) => a + Number(b.occupied || 0), 0);
    const cmp = window.CinarComponents;

    if (cmp) cmp.animateNumber($('#totalAnimals'), total);
    else $('#totalAnimals').textContent = String(total);
    $('#animalNavCount').textContent = String(total);
    const occRate = capacity ? Math.round((occupied / capacity) * 100) : 0;
    if (cmp) cmp.animateNumber($('#barnCapacity'), occRate, { suffix: '%' });
    else $('#barnCapacity').textContent = occRate + '%';
    $('#capacityBar').style.width = Math.min(100, capacity ? (occupied / capacity) * 100 : 0) + '%';
    $('#capacityText').textContent = `${occupied} / ${capacity} dolu`;
    $('#feedStock').textContent = stock.length + ' stok kalemi';
    window.FarmAgenda.render(state, loadBootstrap);

    const lowCount = stock.filter(s => Number(s.amount) <= Number(s.min_limit || 0)).length;
    $('#lowStockFoot').textContent = lowCount > 0 ? `${lowCount} ürün kritik seviyede` : (stock.length ? 'Stoklar yeterli' : 'Stok kaydı yok');

    const liveBadge = $('#liveSystemBadge');
    if (liveBadge) {
      liveBadge.className = `live-pill${lowCount > 0 ? ' warn' : ''}`;
      liveBadge.innerHTML = `<span class="live-pill-dot"></span>${lowCount > 0 ? `${lowCount} Kritik Uyarı` : (stock.length ? 'Stoklar yeterli' : 'Stok kaydı yok')}`;
    }

    // Bento yeni kartları gerçek verilerle doldur
    const activeFarm = (state.farms || []).find(f => Number(f.id) === Number(state.active_farm_id)) || state.farms?.[0];
    const fields = state.fields || [];
    const totalDekar = fields.reduce((a, b) => a + Number(b.area_dekar || 0), 0);
    const occPct = capacity ? Math.min(100, Math.round((occupied / capacity) * 100)) : 0;

    const greetEl = $('#bentoGreetTitle');
    if (greetEl) greetEl.textContent = `${activeFarm?.name || state.settings?.brand_name || 'OVA Akıllı Çiftlik'}`;

    const now = new Date();
    const trMonths = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
    if ($('#bwDay')) $('#bwDay').textContent = String(now.getDate());
    if ($('#bwMonthYear')) $('#bwMonthYear').textContent = `${trMonths[now.getMonth()]} ${now.getFullYear()}`;
    if ($('#bentoFieldCount')) $('#bentoFieldCount').textContent = String(fields.length);
    if ($('#bentoFieldArea')) $('#bentoFieldArea').textContent = `${totalDekar.toLocaleString('tr-TR')} da`;

    const stockOkPct = stock.length ? Math.round(((stock.length - lowCount) / stock.length) * 100) : 0;
    if ($('#bentoStockBar')) $('#bentoStockBar').style.width = `${stockOkPct}%`;
    if ($('#bentoStockBadge')) {
      $('#bentoStockBadge').textContent = lowCount > 0 ? `${lowCount} Kritik` : (stock.length ? 'Optimal' : 'Veri Yok');
      $('#bentoStockBadge').style.background = lowCount > 0 ? '#FFE8DC' : '#E6F4EC';
      $('#bentoStockBadge').style.color = lowCount > 0 ? '#C94B12' : '#173B29';
    }

    // Segmented intensity bar
    const ib = $('#bentoIntensityBars');
    if (ib) {
      const bars = 32;
      const activeBars = Math.round((occPct / 100) * bars);
      ib.innerHTML = Array.from({ length: bars }, (_, i) => {
        const hue = Math.round((i / (bars - 1)) * 125); // 0 red -> 125 green
        const cls = i < activeBars ? 'on' : '';
        return `<span class="${cls}" style="background:hsl(${hue}, 68%, 44%)"></span>`;
      }).join('');
    }
    if ($('#bentoIntensityLabel')) $('#bentoIntensityLabel').textContent = occPct >= 85 ? 'Yüksek Doluluk' : (occPct >= 40 ? 'Dengeli' : 'Rahat');

    // Harita glass overlay
    if ($('#bmoFarmName')) $('#bmoFarmName').textContent = activeFarm?.name || state.settings?.brand_name || 'OVA';
    if ($('#bmoAnimalCount')) $('#bmoAnimalCount').textContent = String(total);
    if ($('#bmoBarnCount')) $('#bmoBarnCount').textContent = String(barns.length);
    if ($('#bmoOccPct')) $('#bmoOccPct').textContent = `${occPct}%`;
    if ($('#bmoOccBar')) $('#bmoOccBar').style.width = `${occPct}%`;

    // Yarım daire kapasite göstergesi (Gauge)
    if ($('#bentoGaugeArc')) $('#bentoGaugeArc').setAttribute('stroke-dasharray', `${occPct} 100`);
    if ($('#bentoGaugePct')) $('#bentoGaugePct').textContent = `${occPct}%`;
    if ($('#bgMax')) $('#bgMax').textContent = String(capacity);
    if ($('#bgUsed')) $('#bgUsed').textContent = String(occupied);
    if ($('#bgFree')) $('#bgFree').textContent = String(Math.max(0, capacity - occupied));

    // Mini AI input bağlantısı
    const bAiForm = $('#bentoAiForm');
    if (bAiForm && !bAiForm.dataset.bound) {
      bAiForm.dataset.bound = '1';
      const aiBody = $('#bentoAiBody');
      const addBubble = (text, who) => {
        const d = document.createElement('div');
        d.className = who === 'user' ? 'bai-bubble-user' : 'bai-bubble-bot';
        d.textContent = text;
        aiBody.appendChild(d);
        aiBody.scrollTop = aiBody.scrollHeight;
        return d;
      };
      bAiForm.onsubmit = async (ev) => {
        ev.preventDefault();
        const inp = $('#bentoAiInput');
        const sendBtn = bAiForm.querySelector('button[type="submit"]');
        const txt = (inp?.value || '').trim();
        if (!txt || (sendBtn && sendBtn.disabled)) return;
        inp.value = '';
        if (sendBtn) sendBtn.disabled = true;
        aiBody.querySelectorAll('.bai-draft').forEach(n => n.remove());
        addBubble(txt, 'user'); // yazılan mesaj artık sohbette görünür
        const bubble = addBubble('Yanıt hazırlanıyor...', 'bot');
        bubble.classList.add('bai-typing');
        const task = /(taşı|transfer|görev|ekle|kaydet|gider|gelir|sat[ıi]ld|sattı|öldü|ölmüş|telef|vefat|oluştur)/i.test(txt) ? 'propose_action' : 'chat';
        try {
          const r = await api.request('ai/task', { method: 'POST', bodyObj: { task, prompt: txt, command: txt } });
          bubble.classList.remove('bai-typing');
          if (!r.ok) { bubble.textContent = r.error || 'AI bağlantısı yapılandırılmamış.'; return; }
          bubble.textContent = r.reply || 'Yanıt alındı.';
          if (Array.isArray(r.sources) && r.sources.length) {
            const sr = document.createElement('div');
            sr.className = 'ai-sources-row';
            sr.innerHTML = r.sources.map(s => `<span class="ai-source-chip">${ui.esc(s.module)}: ${ui.esc(s.label)}</span>`).join('');
            bubble.appendChild(sr);
          }
          if (r.draft_action) {
            const d = r.draft_action;
            const cc = d.capacity_check;
            const cap = cc ? `<small>Hedef ahır: ${cc.occupied}/${cc.capacity}${cc.will_exceed ? ' (UYARI: kapasite aşılacak!)' : ''}</small>` : '';
            const card = document.createElement('div');
            card.className = 'bai-draft';
            card.innerHTML = `<b>İşlem taslağı</b><span>${ui.esc(d.summary || d.action_type)}</span>${cap}
              <div class="bai-draft-actions"><button type="button" class="btn-primary" data-ok>Onayla</button><button type="button" class="btn-outline" data-no>Vazgeç</button></div>`;
            aiBody.appendChild(card);
            aiBody.scrollTop = aiBody.scrollHeight;
            card.querySelector('[data-no]').onclick = () => card.remove();
            card.querySelector('[data-ok]').onclick = async (e) => {
              e.target.disabled = true;
              try {
                const cr = await api.request('ai/confirm', { method: 'POST', bodyObj: { draft_action: d } });
                card.remove();
                addBubble(cr.message || 'İşlem uygulandı.', 'bot');
                if (window.reloadFarmData) window.reloadFarmData();
              } catch (err) {
                e.target.disabled = false;
                addBubble(err.message || 'İşlem uygulanamadı.', 'bot');
              }
            };
          }
        } catch (err) {
          bubble.classList.remove('bai-typing');
          bubble.textContent = err.message || 'Hata oluştu.';
        } finally {
          if (sendBtn) sendBtn.disabled = false;
        }
      };
    }

    const period = window.CinarFinancePeriod.range(dashboardPeriod, customFinanceRange);
    const periodDays = period?.days || null;
    const periodLabel = dashboardPeriod === 'custom' ? `${period.start} – ${period.end}` : `Son ${periodDays} gün`;
    document.querySelectorAll('#dashboardToolbar .dt-chip[data-period]').forEach(ch => {
      ch.classList.toggle('active', ch.dataset.period === dashboardPeriod);
      ch.setAttribute('aria-pressed', String(ch.dataset.period === dashboardPeriod));
    });
    const periodTx = period ? window.CinarFinancePeriod.filter(tx, period.start, period.end) : tx;
    const prevTx = period ? window.CinarFinancePeriod.filter(tx, period.previousStart, period.previousEnd) : [];
    const hasPrev = prevTx.length > 0;
    const pInc = prevTx.filter(x => x.tx_type === 'Gelir').reduce((a, b) => a + Number(b.amount || 0), 0);
    const pExp = prevTx.filter(x => x.tx_type === 'Gider').reduce((a, b) => a + Number(b.amount || 0), 0);
    const prevNet = pInc - pExp;
    const income = periodTx.filter(x => x.tx_type === 'Gelir').reduce((a, b) => a + Number(b.amount || 0), 0);
    const expense = periodTx.filter(x => x.tx_type === 'Gider').reduce((a, b) => a + Number(b.amount || 0), 0);
    const netVal = income - expense;
    if (cmp) cmp.animateNumber($('#netBalance'), netVal, { formatter: (n) => ui.money(n) });
    else $('#netBalance').textContent = ui.money(netVal);
    if ($('#netBalancePeriodSub')) {
      $('#netBalancePeriodSub').textContent = periodDays ? `${periodLabel} · Gelir − Gider` : 'Tüm dönemler · Gelir − Gider';
    }
    if ($('#dashboardPeriodComparison')) {
      const compEl = $('#dashboardPeriodComparison');
      if (!periodDays) {
        compEl.textContent = `Tüm kayıtlar (${periodTx.length} işlem)`;
      } else if (!hasPrev) {
        compEl.textContent = `${periodLabel}: ${periodTx.length} işlem (önceki dönem kaydı yok)`;
      } else {
        const diff = netVal - prevNet;
        const pctDiff = prevNet !== 0 ? Math.round((diff / Math.abs(prevNet)) * 100) : (diff > 0 ? 100 : (diff < 0 ? -100 : 0));
        const sign = diff >= 0 ? '+' : '';
        compEl.innerHTML = `Önceki ${periodDays} güne göre: <span class="delta-pill ${diff >= 0 ? 'up' : 'down'}">${sign}${ui.money(diff)} (${sign}${pctDiff}%)</span>`;
      }
    }
    $('#donutTotal').textContent = String(total);

    if (cmp) {
      const compSlot = $('#saasFinanceCompSlot');
      if (compSlot) {
        compSlot.innerHTML = cmp.renderComparisonCard({
          title: 'Gelir / Gider Dengesi',
          leftLabel: 'Toplam Gelir',
          leftValue: income,
          rightLabel: 'Toplam Gider',
          rightValue: expense,
          formatVal: (v) => ui.money(v),
        });
      }
      const hub = $('#saasAnalyticsHub');
      if (hub) {
        const eventDates = [
          ...tx.map(t => t.tx_date),
          ...tasks.map(t => t.due_date || t.created_at),
          ...(state.health_records || []).map(h => h.record_date || h.created_at),
          ...(state.animals || []).map(a => a.created_at),
        ].filter(Boolean);

        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const trackerBlocks = Array.from({ length: 30 }, (_, i) => {
          const dt = new Date(today);
          dt.setDate(today.getDate() - (29 - i));
          const iso = dt.toLocaleDateString('sv-SE');
          const dayTx = tx.filter(t => String(t.tx_date || '').slice(0, 10) === iso).length;
          const dayErr = tasks.filter(t => t.status !== 'Tamamlandı' && String(t.due_date || '').slice(0, 10) === iso).length;
          const dayHealth = (state.health_records || []).filter(h => String(h.record_date || '').slice(0, 10) === iso).length;
          const level = dayErr > 0 ? 'warn' : (dayHealth > 0 ? 'info' : (dayTx > 0 ? 'ok' : ''));
          const tip = `${iso}: ${dayTx} finans, ${dayHealth} sağlık, ${dayErr} bekleyen görev`;
          return { level, tip };
        });

        const bigCnt = animals.filter(a => a.type === 'Büyükbaş').length;
        const smallCnt = animals.filter(a => a.type === 'Küçükbaş').length;
        const poultryCnt = animals.filter(a => a.type === 'Kanatlı').length;

        const topStocks = [...stock]
          .sort((a, b) => Number(b.amount || 0) - Number(a.amount || 0))
          .slice(0, 5)
          .map(s => ({
            label: s.name,
            value: Number(s.amount || 0),
            tone: Number(s.amount) <= Number(s.min_limit || 0) ? 'warn' : '',
            unit: s.unit || 'kg',
          }));

        hub.innerHTML = `
          <article class="panel spotlight-card">
            <div class="panel-head">
              <div>
                <span class="section-kicker">SÜRÜ TAKİBİ</span>
                <h3>30 Günlük Çiftlik Nabzı &amp; Sürü Dağılımı</h3>
                <p>Gerçek finans, sağlık ve görev hareketlerinden üretilir</p>
              </div>
              ${cmp.renderLiveBadge(lowCount > 0 ? 'Dikkat' : 'Stabil', lowCount > 0)}
            </div>
            ${cmp.renderTrackerBar(trackerBlocks)}
            <div style="margin-top:16px">
              <small style="font-size:11px;font-weight:700;color:var(--muted)">Sürü Tür Kompozisyonu</small>
              ${cmp.renderCategoryBar([
                { label: 'Büyükbaş', value: bigCnt, color: '#265940' },
                { label: 'Küçükbaş', value: smallCnt, color: '#e85f1c' },
                { label: 'Kanatlı', value: poultryCnt, color: '#eab308' },
              ], occPct)}
            </div>
          </article>

          <article class="panel spotlight-card">
            <div class="panel-head">
              <div>
                <span class="section-kicker">KAYIT GEÇMİŞİ</span>
                <h3>12 Haftalık Aktivite &amp; En Yüksek Stoklar</h3>
                <p>Kayıt yoğunluğu ve depo sıralaması</p>
              </div>
              <button type="button" class="more-btn" data-go="stock">Tüm Stok</button>
            </div>
            ${cmp.renderActivityHeatmap(eventDates)}
            <div style="margin-top:14px">
              <small style="font-size:11px;font-weight:700;color:var(--muted)">En Yüksek Stok Kalemleri</small>
              ${cmp.renderBarList(topStocks, { formatVal: (v, item) => `${Number(v).toLocaleString('tr-TR')} ${item.unit}` })}
            </div>
          </article>`;
      }
    }

    $('#notifNavCount').textContent = String(notifs.length);
    $('#notifNavCount').classList.toggle('hidden', notifs.length === 0);
    $('#notifTopDot').classList.toggle('hidden', notifs.length === 0);

    $('#stockList').innerHTML = stock.length
      ? stock.slice(0, 5).map(s => window.CinarVisuals
          ? window.CinarVisuals.renderStockMiniRow(s)
          : `<div class="stock-row"><span class="stock-name">${ui.esc(s.name)}</span><span class="stock-amount">${Number(s.amount).toLocaleString('tr-TR')} ${ui.esc(s.unit || 'kg')}</span><div class="stock-track"><i style="width:${Math.min(100, Number(s.amount) / Math.max(1, Number(s.amount) + Number(s.min_limit || 0)) * 100)}%"></i></div></div>`
        ).join('')
      : '<div class="empty-state">Henüz stok kaydı yok.</div>';

    const activities = [
      ...animals.slice(0, 3).map(a => ({ title: `${a.name} (${a.tag_id})`, sub: `${a.type} · ${a.barn_name || 'Ahır atanmadı'}`, date: 'Hayvan', icon: 'paw-print' })),
      ...tx.slice(0, 4).map(t => ({ title: `${t.category} · ${ui.money(t.amount)}`, sub: t.tx_type, date: t.tx_date, icon: 'wallet' })),
    ].slice(0, 5);

    $('#activityList').innerHTML = activities.length
      ? activities.map(a => `<div class="activity-row"><span class="activity-icon"><i data-lucide="${a.icon}"></i></span><span><b>${ui.esc(a.title)}</b><small>${ui.esc(a.sub)}</small></span><time>${ui.esc(a.date)}</time></div>`).join('')
      : '<div class="empty-state">Henüz işlem bulunmuyor.</div>';

    const pendingTasks = tasks.filter(t => t.status !== 'Tamamlandı').slice(0, 5);
    $('#dashboardTasksList').innerHTML = pendingTasks.length
      ? pendingTasks.map(t => `<div class="activity-row"><span class="activity-icon"><i data-lucide="check-square"></i></span><span><b>${ui.esc(t.title)}</b><small>${ui.esc(t.priority || 'Normal')}</small></span><time>${ui.esc(t.due_date || '')}</time></div>`).join('')
      : '<div class="empty-state">Bekleyen görev bulunmuyor.</div>';

    if (cmp) {
      cmp.applyAnimatedList($('#activityList'));
      cmp.applyAnimatedList($('#dashboardTasksList'));
      cmp.initSpotlightCards(document);
      cmp.enhanceSidebarTooltips();
    }

    const visualBoard = $('#visualFarmBoard');
    if (visualBoard && window.CinarVisuals) {
      visualBoard.innerHTML = window.CinarVisuals.renderDashboardVisualShowcase(state);
      const milkBtn = $('#quickAddMilkBtn');
      if (milkBtn) {
        milkBtn.onclick = () => modules.openStockModal(state, loadBootstrap, {
          name: 'Günlük Süt Tankı',
          category: 'Süt / Ürün',
          unit: 'litre',
          amount: 120,
          min_limit: 40,
        });
      }
    }

    renderHeroSatelliteMap();
    drawCharts(animals, periodTx, period);
    loadWeather();
  }

  function drawCharts(animals, tx, period = null) {
    const monthAbbr = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
    const now = new Date();
    const prior = new Date(now.getFullYear(), now.getMonth()-11, 1);
    const start = period?.start || `${prior.getFullYear()}-${String(prior.getMonth()+1).padStart(2,'0')}-01`;
    const end = period?.end || window.CinarFinancePeriod.today();
    const buckets = window.CinarFinancePeriod.months(start,end).map(ym => {
      const [year, month] = ym.split('-');
      return {ym,label:`${monthAbbr[Number(month)-1]} ${year.slice(-2)}`};
    });
    const caption = $('#financeChartPeriodLabel');
    if (caption) caption.textContent = period ? `${period.start} – ${period.end} · aylık finansal hareketler` : 'Son 12 ay · aylık finansal hareketler';
    if (!window.Chart || !$('#financeChart')) return;
    const sums = buckets.map(b => ['Gelir', 'Gider'].map(type =>
      tx.filter(t => t.tx_type === type && String(t.tx_date || '').slice(0, 7) === b.ym)
        .reduce((a, t) => a + Number(t.amount || 0), 0)
    ));
    if (financeChart) financeChart.destroy();
    const isDark = document.body.classList.contains('dark');
    const gridColor = isDark ? 'rgba(255,255,255,0.07)' : 'rgba(23,59,41,0.07)';
    const tickColor = isDark ? '#9db2a5' : '#64746b';
    financeChart = new Chart($('#financeChart'), {
      type: 'line',
      data: {
        labels: buckets.map(b => b.label),
        datasets: [
          { label: 'Gelir', data: sums.map(x => x[0]), borderColor: '#265940', backgroundColor: 'rgba(38,89,64,0.14)', fill: true, tension: 0.4, borderWidth: 2.5, pointRadius: 3, pointHoverRadius: 5 },
          { label: 'Gider', data: sums.map(x => x[1]), borderColor: '#e85f1c', backgroundColor: 'rgba(232,95,28,0.10)', fill: true, tension: 0.4, borderWidth: 2.5, pointRadius: 3, pointHoverRadius: 5 }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: { backgroundColor: isDark ? '#102419' : '#173b29', padding: 10, cornerRadius: 10 }
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: tickColor } },
          y: { beginAtZero: true, grid: { color: gridColor }, ticks: { color: tickColor } }
        }
      }
    });

    const types = ['Büyükbaş', 'Küçükbaş', 'Kanatlı'];
    const vals = types.map(t => animals.filter(a => a.type === t).length);
    if (animalChart) animalChart.destroy();
    animalChart = new Chart($('#animalChart'), {
      type: 'doughnut',
      data: { labels: types, datasets: [{ data: vals.some(Boolean) ? vals : [1], backgroundColor: ['#265940', '#e85f1c', '#e7bd76'], borderWidth: 0 }] },
      options: { cutout: '76%', plugins: { legend: { display: false } }, maintainAspectRatio: false }
    });
    $('#animalLegend').innerHTML = types.map((t, i) => `<span class="legend-item"><i class="legend-dot" style="background:${['#265940', '#e85f1c', '#e7bd76'][i]}"></i>${t} ${vals[i]}</span>`).join('');


  }

  let heroSatelliteMap = null;
  function renderHeroSatelliteMap() {
    const el = $('#heroSatelliteMap');
    if (!el || !window.L) return;
    const activeFarm = (state.farms || []).find(f => Number(f.id) === Number(state.active_farm_id)) || state.farms?.[0];
    const lat = Number(activeFarm?.latitude || 40.1885);
    const lon = Number(activeFarm?.longitude || 28.9784);

    if (heroSatelliteMap) {
      heroSatelliteMap.remove();
      heroSatelliteMap = null;
    }
    heroSatelliteMap = L.map('heroSatelliteMap', {
      zoomControl: false,
      scrollWheelZoom: false,
      attributionControl: false
    }).setView([lat, lon], 16);

    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 19
    }).addTo(heroSatelliteMap);

    L.marker([lat, lon]).addTo(heroSatelliteMap)
      .bindPopup(`<b>${ui.esc(activeFarm?.name || state.settings?.brand_name || 'OVA')}</b><br>${ui.esc(activeFarm?.address || '')}`);

    (state.barns || []).forEach(b => {
      if (b.latitude && b.longitude) {
        L.circleMarker([Number(b.latitude), Number(b.longitude)], { radius: 6, color: '#e85f1c', fillColor: '#e85f1c', fillOpacity: 0.9 })
          .addTo(heroSatelliteMap).bindTooltip(ui.esc(b.name));
      }
    });

    (state.fields || []).forEach(f => {
      if (f.polygon_geojson) {
        try {
          const geo = typeof f.polygon_geojson === 'string' ? JSON.parse(f.polygon_geojson) : f.polygon_geojson;
          L.geoJSON(geo, { style: { color: '#e85f1c', weight: 2, fillOpacity: 0.25 } }).addTo(heroSatelliteMap);
        } catch (_) {}
      }
    });

    setTimeout(() => { if (heroSatelliteMap) heroSatelliteMap.invalidateSize(); }, 120);
  }

  let weatherVersion = 0;
  async function loadWeather() {
    const version = ++weatherVersion;
    for (const id of ['bwTemp','bwWind','bwHum','bmoTemp','bmoWind','bmoHum']) {
      const node = document.getElementById(id);
      if (node) node.textContent = '—';
    }
    $('#bwCondition').textContent = 'Hava durumu';
    const widget = $('#weatherWidget');
    const badge = $('#weatherQuickBadge');
    const activeFarm = (state.farms || []).find(f => Number(f.id) === Number(state.active_farm_id));
    if (activeFarm) $('#weatherLocLabel').textContent = `${activeFarm.name} (${activeFarm.city || 'Konum'})`;

    try {
      widget.textContent = badge.textContent = 'Hava durumu yükleniyor…';
      const w = await api.request('weather');
      if (version !== weatherVersion) return;
      if (!w.ok) {
        widget.innerHTML = `<div class="empty-state" style="padding:18px"><p>${ui.esc(w.error || 'Hava durumu alınamadı.')}</p></div>`;
        badge.textContent = w.error || 'Hava durumu kapalı';
        return;
      }
      badge.textContent = `Sıcaklık: ${w.current.temp}°C · Nem: %${w.current.humidity}`;
      if ($('#bwTemp')) $('#bwTemp').textContent = `${w.current.temp} °C`;
      if ($('#bwWind')) $('#bwWind').textContent = `${w.current.wind_speed} km/s`;
      if ($('#bwHum')) $('#bwHum').textContent = `${w.current.humidity} %`;
      if ($('#bmoTemp')) $('#bmoTemp').textContent = `${w.current.temp} °C`;
      if ($('#bmoWind')) $('#bmoWind').textContent = `${w.current.wind_speed} km/s`;
      if ($('#bmoHum')) $('#bmoHum').textContent = `${w.current.humidity} %`;
      if ($('#bwCondition')) $('#bwCondition').textContent = (w.alerts && w.alerts.length) ? 'Uyarı Var' : 'Canlı Hava Durumu';
      widget.innerHTML = `
        <div class="weather-current">
          <div><strong style="font-size:20px;color:var(--green)">${w.current.temp}°C</strong><br><small>Nem: %${w.current.humidity} · Rüzgar: ${w.current.wind_speed} km/s</small></div>
          <small>${ui.esc(w.provider)}</small>
        </div>
        <div class="weather-days">
          ${(w.daily || []).slice(0, 7).map(d => `<div class="weather-day"><b>${d.date.slice(5)}</b><br>${d.temp_min}° / ${d.temp_max}°<br><small>${d.precipitation} mm</small></div>`).join('')}
        </div>
        ${(w.alerts || []).map(a => `<div class="weather-alert">${ui.esc(a)}</div>`).join('')}
      `;
    } catch (_) {
      if (version !== weatherVersion) return;
      widget.innerHTML = '<div class="empty-state" style="padding:18px"><p>Çevrimdışı modda hava durumu verisi alınamaz.</p></div>';
      badge.textContent = 'Hava durumu çevrimdışı';
    }
  }

  function navigate(page) {
    if (!state && page !== 'dashboard') {
      ui.toast('Veriler yükleniyor, lütfen bekleyin...');
      return;
    }
    currentPage = page;
    document.querySelectorAll('.nav-link, .mobile-dock a').forEach(a => a.classList.toggle('active', a.dataset.page === page));
    $('#sidebar').classList.remove('open');
    if (page === 'dashboard') {
      $('#dashboardPage').classList.remove('hidden');
      $('#modulePage').classList.add('hidden');
      $('#pageCrumb').textContent = 'Genel Bakış';
      if (state) renderDashboard();
    } else {
      $('#dashboardPage').classList.add('hidden');
      $('#modulePage').classList.remove('hidden');
      modules.render(page, state, loadBootstrap);
    }
    window.CinarIcons.refresh();
  }

  function bindStaticEvents() {
    $('#loginForm').onsubmit = async (e) => {
      e.preventDefault();
      const errEl = $('#loginError');
      errEl.classList.add('hidden');
      const body = Object.fromEntries(new FormData(e.target).entries());
      try {
        const res = await api.request('auth/login', { method: 'POST', bodyObj: body, skipQueue: true });
        localStorage.removeItem('ovaLogoutPending');
        $('#loginPassword').value = '';
        await enterSession(res);
      } catch (err) {
        errEl.textContent = err.message || 'Giriş başarısız';
        errEl.classList.remove('hidden');
      }
    };

    $('#logoutBtn').onclick = async () => {
      localStorage.setItem('ovaLogoutPending', '1');
      showAuthScreen();
      await finishLogout();
    };

    window.addEventListener('cinar:unauthorized', () => showAuthScreen('Oturum değişti. Lütfen yeniden giriş yapın.'));
    window.addEventListener('online', async () => {
      api.updateQueueBadge();
      if (localStorage.getItem('ovaLogoutPending')) return finishLogout();
      const userId = api.getUserId();
      if (!userId) return;
      try {
        const sess = await api.request('auth/session');
        if (api.getUserId() !== userId) return;
        if (Number(sess.user?.id) !== userId) return showAuthScreen('Oturum sona erdi. Yeniden giriş yapın.');
        await enterSession(sess);
      } catch (err) { ui.toast(err.message); }
    });

    document.addEventListener('click', (e) => {
      const nav = e.target.closest('[data-page]');
      if (nav) { e.preventDefault(); navigate(nav.dataset.page); }
      const go = e.target.closest('[data-go]');
      if (go) { navigate(go.dataset.go); }
      if (!e.target.closest('.global-search-wrap')) {
        $('#globalSearchResults').classList.add('hidden');
      }
      if (!e.target.closest('.quick-add-wrap')) {
        const qm = $('#quickAddMenu');
        const qb = $('#quickAddBtn');
        if (qm) qm.classList.add('hidden');
        if (qb) qb.setAttribute('aria-expanded', 'false');
      }
    });

    const quickAddBtn = $('#quickAddBtn');
    const quickAddMenu = $('#quickAddMenu');
    if (quickAddBtn && quickAddMenu) {
      quickAddBtn.onclick = (e) => {
        e.stopPropagation();
        const isHidden = quickAddMenu.classList.toggle('hidden');
        quickAddBtn.setAttribute('aria-expanded', String(!isHidden));
      };
      quickAddMenu.querySelectorAll('[data-quick-action]').forEach(btn => {
        btn.onclick = () => {
          quickAddMenu.classList.add('hidden');
          quickAddBtn.setAttribute('aria-expanded', 'false');
          if (!state) return;
          const act = btn.dataset.quickAction;
          if (act === 'animal') modules.openAnimalModal(state, null, loadBootstrap);
          else if (act === 'milk') modules.openMilkRecordModal(state, loadBootstrap);
          else if (act === 'stock') modules.openStockModal(state, loadBootstrap);
          else if (act === 'finance') modules.openFinanceModal(state, loadBootstrap);
          else if (act === 'task') modules.openTaskModal(state, loadBootstrap);
          else if (act === 'health') modules.openHealthModal(state, loadBootstrap);
        };
      });
    }

    $('#farmSelector').onchange = async (e) => {
      await window._cinarSwitchFarm(Number(e.target.value));
    };

    $('#searchInput').oninput = (e) => {
      const q = e.target.value.toLocaleLowerCase('tr');
      document.querySelectorAll('#moduleContent tbody tr').forEach(tr => {
        tr.style.display = tr.textContent.toLocaleLowerCase('tr').includes(q) ? '' : 'none';
      });
    };

    $('#globalSearchInput').oninput = (e) => {
      const q = e.target.value.trim().toLocaleLowerCase('tr');
      const box = $('#globalSearchResults');
      if (!q || !state) { box.classList.add('hidden'); return; }
      const hits = [
        ...(state.animals || []).filter(a => `${a.name} ${a.tag_id} ${a.breed}`.toLocaleLowerCase('tr').includes(q)).map(a => ({ title: `${a.name} (${a.tag_id})`, sub: 'Hayvanlar', page: 'animals' })),
        ...(state.fields || []).filter(f => `${f.name} ${f.city||""} ${f.district||""} ${f.neighborhood||""} ${f.block_no||""}/${f.parcel_no||""}`.toLocaleLowerCase('tr').includes(q)).map(f => ({ title: f.name, sub: 'Arazi ve Harita', page: 'fields' })),
        ...(state.orders || []).filter(o => `${o.customer_name} ${o.item_summary}`.toLocaleLowerCase('tr').includes(q)).map(o => ({ title: `${o.customer_name} - ${o.item_summary}`, sub: 'Siparişler', page: 'orders' })),
        ...(state.tasks || []).filter(t => t.title.toLocaleLowerCase('tr').includes(q)).map(t => ({ title: t.title, sub: 'Görevler', page: 'employees' })),
      ].slice(0, 8);
      box.innerHTML = hits.length
        ? hits.map(h => `<div class="gs-item" data-go="${h.page}"><span>${ui.esc(h.title)}</span><small>${ui.esc(h.sub)}</small></div>`).join('')
        : '<div class="gs-item"><small>Sonuç bulunamadı</small></div>';
      box.classList.remove('hidden');
    };

    $('#themeToggle').onclick = () => {
      document.body.classList.toggle('dark');
      const theme = document.body.classList.contains('dark') ? 'dark' : 'light';
      localStorage.setItem('cinarTheme', theme);
      api.request('user/preferences', { method: 'POST', bodyObj: { theme }, skipQueue: true }).catch(() => {});
      if (state && currentPage === 'dashboard') renderDashboard();
    };

    document.querySelectorAll('#dashboardToolbar .dt-chip[data-period]').forEach(btn => {
      btn.onclick = () => {
        if (btn.dataset.period === 'custom') {
          const current = customFinanceRange || window.CinarFinancePeriod.range('30d');
          ui.openFormDialog({
            kicker:'FİNANS DÖNEMİ', title:'Özel tarih aralığı', submitLabel:'Uygula',
            fieldsHtml:`<div class="form-grid-2"><div class="field"><label for="financePeriodStart">Başlangıç</label><input id="financePeriodStart" name="start" type="date" required value="${ui.esc(current.start)}"></div><div class="field"><label for="financePeriodEnd">Bitiş</label><input id="financePeriodEnd" name="end" type="date" required value="${ui.esc(current.end)}"></div></div>`,
            onSubmit: async values => {
              const range = window.CinarFinancePeriod.range('custom', {start:values.get('start'),end:values.get('end')});
              customFinanceRange = {start:range.start,end:range.end};
              dashboardPeriod = 'custom';
              localStorage.setItem('ovaFinanceCustomRange', JSON.stringify(customFinanceRange));
              localStorage.setItem('ovaDashboardPeriod', dashboardPeriod);
              if (state && currentPage === 'dashboard') renderDashboard();
            }
          });
          return;
        }
        dashboardPeriod = btn.dataset.period || '30d';
        localStorage.setItem('ovaDashboardPeriod', dashboardPeriod);
        if (state && currentPage === 'dashboard') renderDashboard();
      };
    });

    const customizeBtn = $('#customizeDashboardBtn');
    if (customizeBtn) {
      customizeBtn.onclick = () => openDashboardCustomizeModal();
    }
    const openPalette = () => {
      if (window.CinarComponents) {
        window.CinarComponents.openCommandPalette({ state, navigate, modules, reload: loadBootstrap });
      }
    };
    ['#openCmdPaletteBtn', '#heroCmdBtn', '#mobileDockCmdBtn'].forEach(sel => {
      const btn = $(sel);
      if (btn) btn.onclick = openPalette;
    });
    const exportCsvBtn = $('#exportCsvBtn');
    if (exportCsvBtn) {
      exportCsvBtn.onclick = () => {
        if (window.CinarComponents) {
          window.CinarComponents.exportTableToCsv(`akilli-ciftlik-${currentPage}-${new Date().toISOString().slice(0, 10)}.csv`);
        }
      };
    }
    if (window.CinarComponents) {
      window.CinarComponents.initKeyboardShortcuts({
        onPalette: openPalette,
        onTheme: () => $('#themeToggle')?.click(),
        onDashboard: () => navigate('dashboard'),
      });
    }
    $('#menuToggle').onclick = () => $('#sidebar').classList.toggle('open');
    $('#sidebarCollapseBtn').onclick = () => $('#sidebar').classList.toggle('collapsed');
    $('#refreshWeatherBtn').onclick = loadWeather;

    $('#offlineQueueBtn').onclick = async () => {
      const sessionUser = api.getUserId();
      const list = await api.queueList();
      const legacy = await api.legacyQueueList().catch(() => []);
      if (!sessionUser || sessionUser !== api.getUserId() || !state) return;
      ui.openDrawer({
        kicker: 'ÇEVRİMDIŞI SENKRONİZASYON',
        title: `Bekleyen İşlemler (${list.length})`,
        bodyHtml: `
          <div style="margin-bottom:14px;display:flex;gap:8px">
            <button type="button" class="btn-primary" id="syncNowBtn">Tümünü Gönder</button>
          </div>
          ${list.length ? list.map(item => `
            <div class="kv-item" style="margin-bottom:10px">
              <strong>${ui.esc(item.label || item.route)} (${ui.esc(item.method)})</strong>
              <small>${ui.esc(state.farms.find(f => Number(f.id) === item.farm_id)?.name || "İşletme #" + item.farm_id)} · ${ui.esc(item.created_at)} · Durum: ${ui.esc(item.error || (item.status === 'recovery_waiting' ? 'Kurtarıldı: Tekil gönderim onayı bekliyor' : item.status))}</small>
              <div class="row-actions" style="margin-top:8px">
                <button type="button" class="btn-xs" onclick="window._cinarQueueSend(${item.id})">Gönder</button>
                <button type="button" class="btn-xs danger" onclick="window._cinarQueueDiscard(${item.id})">Vazgeç</button>
              </div>
            </div>`).join('') : '<p style="color:var(--muted)">Bekleyen çevrimdışı işlem yok.</p>'}
          ${legacy.length ? `<h4 style="margin-top:18px">Sahibi bilinmeyen eski işlemler (${legacy.length})</h4>
            <p>Bu kayıtlar otomatik gönderilmez. İşletme ve işlem anahtarı doğrulanamayan kayıtlar korunur.</p>
            ${legacy.map(item => `<div class="kv-item" style="margin-bottom:10px">
              <strong>${ui.esc(item.route)} · Kayıt #${ui.esc(item.id)}</strong>
              <small>İşletme #${ui.esc(item.farm_id ?? 'bilinmiyor')} · ${ui.esc(item.created_at)}</small>
              ${item.recoverable ? `<button type="button" class="btn-xs legacy-claim" data-id="${ui.esc(item.id)}" data-farm="${ui.esc(item.farm_id)}">İşletmeme Al</button>` : '<small>Güvenli kurtarma için manuel inceleme gerekli.</small>'}
            </div>`).join('')}` : ''}
        `,
        onMount: (drawer) => {
          drawer.querySelectorAll('.legacy-claim').forEach(button => {
            button.onclick = () => ui.confirmAction({
              title: 'Eski işlemi kurtar',
              message: `Kayıt #${ui.esc(button.dataset.id)}, işletme #${ui.esc(button.dataset.farm)} için hesabınıza alınacak. Yalnızca kendi işleminiz olduğunu biliyorsanız onaylayın. Henüz gönderilmeyecek.`,
              okLabel: 'Kurtar',
              onConfirm: async () => {
                await api.claimLegacyQueue(Number(button.dataset.id), Number(button.dataset.farm));
                ui.toast('İşlem kurtarıldı; tekil Gönder düğmesiyle onaylayabilirsiniz.');
                ui.closeDrawer();
              }
            });
          });
          drawer.querySelector('#syncNowBtn').onclick = async () => {
            const r = await api.syncQueue();
            ui.toast(`${r.synced} işlem gönderildi, ${r.failed} başarısız.`);
            loadBootstrap();
            ui.closeDrawer();
          };
        }
      });
    };
  }

  // Global aksiyon yardımcıları
  window._cinarDelete = (route, id) => {
    ui.confirmAction({
      title: route === 'milk-records' ? 'Süt kaydını iptal et' : 'Kaydı Sil',
      message: route === 'milk-records'
        ? 'Tank miktarı geri alınacak ve bağlı satış varsa düzeltme fişi oluşturulacak. Devam edilsin mi?'
        : 'Bu kaydı kalıcı olarak silmek istediğinize emin misiniz?',
      okLabel: route === 'milk-records' ? 'Kaydı iptal et' : 'Sil',
      onConfirm: async () => {
        const result = await api.request(`${route}/${id}`, { method: 'DELETE' });
        ui.toast(result.queued ? 'İşlem bağlantı sağlandığında gönderilecek.' : (route === 'milk-records' ? 'Süt kaydı iptal edildi.' : 'Kayıt silindi.'));
        loadBootstrap();
      }
    });
  };

  window._cinarArchiveAnimal = (id) => {
    ui.confirmAction({
      title: 'Hayvanı Arşivle',
      message: 'Hayvanın sağlık, hareket ve finans geçmişini korumak için kayıt arşivlenecektir. Onaylıyor musunuz?',
      okLabel: 'Arşivle',
      onConfirm: async () => {
        await api.request(`animals/${id}`, { method: 'DELETE' });
        ui.toast('Hayvan arşivlendi.');
        loadBootstrap();
      }
    });
  };

  window._cinarOpenAiSource = (source) => {
    const farmId = Number(source?.farm_id);
    if (!state || !api.getUserId() || farmId !== api.getFarmId() ||
        farmId !== Number(state.active_farm_id)) {
      ui.toast('Kaynak için ilgili işletmenin açık olması gerekir.'); return;
    }
    const pages = {
      farms:['farms', [['name','İşletme'],['city','İl'],['district','İlçe']]],
      animals:['animals', [['name','Hayvan'],['tag_id','Küpe'],['type','Tür'],['breed','Irk'],['barn_name','Ahır']]],
      barns:['barns', [['name','Ahır'],['capacity','Kapasite'],['occupied','Doluluk']]],
      fields:['fields', [['name','Arazi'],['field_type','Tür'],['area_dekar','Alan (da)']]],
      stock:['stock_items', [['name','Stok'],['amount','Miktar'],['unit','Birim'],['min_limit','Alt sınır']]],
      finance:['transactions', []], tasks:['tasks', []],
    };
    const schema = Object.hasOwn(pages,source.page) ? pages[source.page] : null;
    if (!schema) return;
    if (!source.record_id) { navigate(source.page); return; }
    const id = Number(source.record_id);
    const record = (state[schema[0]] || []).find(row => Number(row.id) === id &&
      (source.page === 'farms' ? Number(row.id) === farmId : Number(row.farm_id) === farmId));
    if (!record || !schema[1].length) { ui.toast('Kaynak kayıt artık mevcut değil.'); return; }
    ui.openDrawer({
      kicker:'AI BAĞLAM KAYDI', title:`${source.module} #${id}`,
      bodyHtml:`<p>Mevcut kayıt; AI yanıtı tarihindeki değerler değişmiş olabilir.</p>
        ${schema[1].map(([key,label])=>`<div class="kv-item"><small>${ui.esc(label)}</small><strong>${ui.esc(record[key] ?? '—')}</strong></div>`).join('')}
        <button type="button" id="aiSourcePageBtn" class="btn-outline">İlgili bölüme git</button>`,
      onMount: drawer => { drawer.querySelector('#aiSourcePageBtn').onclick=()=>{ui.closeDrawer();navigate(source.page);}; }
    });
  };

  window._cinarAnimalDetail = (id) => modules.openAnimalDetail(id);
  window._cinarFieldDetail = (id) => {
    const f = (state.fields || []).find(x => Number(x.id) === Number(id));
    if (f) modules.openFieldDetail(f, state);
  };
  window._cinarSwitchFarm = async (id) => {
    if (!state?.farms.some(f => Number(f.id) === Number(id))) return;
    const selector = $('#farmSelector');
    selector.value = String(state.active_farm_id);
    selector.disabled = true;
    try {
      if (await loadBootstrap(Number(id))) {
        ui.closeDrawer();
        $('#globalSearchResults').replaceChildren();
        ui.toast('İşletme değiştirildi.');
      }
    } finally { selector.disabled = false; }
  };
  window._cinarEditFarm = (id) => {
    const f = (state.farms || []).find(x => Number(x.id) === Number(id));
    if (f) modules.openFarmModal(f, loadBootstrap);
  };
  window._cinarEditField = (id) => {
    const f = (state.fields || []).find(x => Number(x.id) === Number(id));
    if (f) modules.openFieldModal(f, loadBootstrap);
  };
  window._cinarEditCrop = (id) => {
    const c = (state.crops || []).find(x => Number(x.id) === Number(id));
    if (c) modules.openCropModal(state, loadBootstrap, c);
  };
  window._cinarEditAnimal = (id) => {
    const a = (state.animals || []).find(x => Number(x.id) === Number(id));
    if (a) modules.openAnimalModal(state, a, loadBootstrap);
  };
  window._cinarEditBarn = (id) => {
    const b = (state.barns || []).find(x => Number(x.id) === Number(id));
    if (b) modules.openBarnModal(loadBootstrap, b);
  };
  window._cinarEditStock = (id) => {
    const s = (state.stock_items || []).find(x => Number(x.id) === Number(id));
    if (s) modules.openStockModal(state, loadBootstrap, s);
  };
  window._cinarQuickStockMove = (id, moveType) => {
    modules.openStockMovementModal(state, loadBootstrap, { stock_item_id: id, movement_type: moveType });
  };
  window._cinarEditEquipment = (id) => {
    const eq = (state.equipment || []).find(x => Number(x.id) === Number(id));
    if (eq) modules.openEquipmentModal(state, loadBootstrap, eq);
  };
  window._cinarEditTask = (id) => {
    const t = (state.tasks || []).find(x => Number(x.id) === Number(id));
    if (t) modules.openTaskModal(state, loadBootstrap, t);
  };
  window._cinarEditOrder = (id) => {
    const o = (state.orders || []).find(x => Number(x.id) === Number(id));
    if (o) modules.openOrderModal(state, loadBootstrap, o);
  };
  window._cinarPayDebt = (id) => {
    const d = (state.debts || []).find(x => Number(x.id) === Number(id));
    if (!d) return;
    const remaining = Math.max(0, Number(d.amount || 0) - Number(d.paid_amount || 0));
    ui.openFormDialog({
      kicker: 'CARİ İŞLEM',
      title: `${d.record_type === 'borc' ? 'Borç Ödemesi' : 'Alacak Tahsilatı'}: ${d.party_name}`,
      fieldsHtml: `<div class="form-grid-2">
        ${ui.renderField({ name: 'pay_amount', label: 'Ödenen / Tahsil Edilen Tutar (₺)', type: 'number', value: String(remaining), required: true })}
        ${ui.renderField({ name: 'payment_method', label: 'Ödeme Yöntemi', type: 'select', options: ['Havale / EFT', 'Nakit', 'Kredi Kartı'] })}
      </div>`,
      onSubmit: async (fd) => {
        await api.request(`debts/${id}/pay`, { method: 'POST', bodyObj: Object.fromEntries(fd.entries()) });
        ui.toast('Cari işlem kaydedildi ve finansa işlendi.');
        loadBootstrap();
      }
    });
  };
  window._cinarReadAllNotifs = async () => {
    await api.request('notifications/read-all', { method: 'POST' });
    ui.toast('Tüm bildirimler okundu işaretlendi.');
    loadBootstrap();
  };

  window._cinarTransferAnimal = (animalId) => {
    const barnOpts = (state.barns || []).map(b => ({ value: b.id, label: `${b.name} (${b.occupied}/${b.capacity})` }));
    ui.openFormDialog({
      kicker: 'TRANSFER', title: 'Hayvanı Başka Ahıra Taşı',
      fieldsHtml: `
        ${ui.renderField({ name: 'barn_id', label: 'Hedef Ahır / Barınak', type: 'select', options: barnOpts, required: true })}
        ${ui.renderField({ name: 'reason', label: 'Transfer Nedeni', value: 'Ahır düzenlemesi' })}
      `,
      onSubmit: async (fd) => {
        await api.request(`animals/${animalId}/transfer`, { method: 'POST', bodyObj: Object.fromEntries(fd.entries()) });
        ui.toast('Hayvan transfer edildi ve hareket kaydı işlendi.');
        loadBootstrap();
      }
    });
  };

  window._cinarAddCompartment = (barnId) => {
    ui.openFormDialog({
      kicker: 'BÖLME', title: 'Ahıra Bölme Ekle',
      fieldsHtml: `
        ${ui.renderField({ name: 'name', label: 'Bölme Adı', required: true, placeholder: 'Örn: Buzağı Bölmesi A' })}
        ${ui.renderField({ name: 'capacity', label: 'Bölme Kapasitesi', type: 'number', required: true })}
      `,
      onSubmit: async (fd) => {
        const body = Object.fromEntries(fd.entries());
        body.barn_id = barnId;
        await api.request('barn-compartments', { method: 'POST', bodyObj: body });
        ui.toast('Bölme eklendi.');
        loadBootstrap();
      }
    });
  };

  window._cinarCropOp = (cropId) => {
    ui.openFormDialog({
      kicker: 'ÜRETİM İŞLEMİ', title: 'Gübreleme / Sulama / Hasat Ekle',
      fieldsHtml: `<div class="form-grid-2">
        ${ui.renderField({ name: 'op_type', label: 'İşlem Türü', type: 'select', options: [{ value: 'gubreleme', label: 'Gübreleme' }, { value: 'sulama', label: 'Sulama' }, { value: 'ilaclama', label: 'İlaçlama' }, { value: 'hasat', label: 'Hasat' }] })}
        ${ui.renderField({ name: 'op_date', label: 'Tarih', type: 'date', value: new Date().toISOString().slice(0, 10), required: true })}
        ${ui.renderField({ name: 'material_name', label: 'Malzeme / Açıklama' })}
        ${ui.renderField({ name: 'cost', label: 'Maliyet (₺)', type: 'number', value: '0' })}
      </div>`,
      onSubmit: async (fd) => {
        const body = Object.fromEntries(fd.entries());
        body.crop_id = cropId;
        await api.request('crop-operations', { method: 'POST', bodyObj: body });
        ui.toast('Üretim işlemi kaydedildi.');
        loadBootstrap();
      }
    });
  };

  window._cinarEquipMaint = (eqId) => {
    ui.openFormDialog({
      kicker: 'BAKIM', title: 'Ekipman Bakım Kaydı',
      fieldsHtml: `<div class="form-grid-2">
        ${ui.renderField({ name: 'maintenance_date', label: 'Bakım Tarihi', type: 'date', value: new Date().toISOString().slice(0, 10), required: true })}
        ${ui.renderField({ name: 'cost', label: 'Maliyet (₺)', type: 'number', value: '0' })}
        ${ui.renderField({ name: 'next_date', label: 'Sonraki Bakım Tarihi', type: 'date' })}
        ${ui.renderField({ name: 'description', label: 'Yapılan İşlem', required: true })}
      </div>`,
      onSubmit: async (fd) => {
        const body = Object.fromEntries(fd.entries());
        body.equipment_id = eqId;
        await api.request('equipment-maintenance', { method: 'POST', bodyObj: body });
        ui.toast('Bakım kaydı eklendi.');
        loadBootstrap();
      }
    });
  };

  window._cinarCompleteTask = async (id) => {
    await api.request(`tasks/${id}`, { method: 'PUT', bodyObj: { status: 'Tamamlandı' } });
    ui.toast('Görev tamamlandı.');
    loadBootstrap();
  };

  window._cinarDeliverOrder = async (id) => {
    await api.request(`orders/${id}`, { method: 'PUT', bodyObj: { status: 'Teslim edildi' } });
    ui.toast('Sipariş teslim edildi ve finans kaydı senkronize edildi.');
    loadBootstrap();
  };

  window._cinarReadNotif = async (id) => {
    await api.request(`notifications/${id}/read`, { method: 'POST' });
    loadBootstrap();
  };

  window._cinarExportJson = async () => {
    const data = await api.request('backups/export');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `cinar-ciftlik-yedek-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };

  function openDashboardCustomizeModal() {
    const cur = dashboardLayout || { hidden: [], span2: [], order: {} };
    const hiddenSet = new Set(cur.hidden || []);
    const spanSet = new Set(cur.span2 || []);
    const orderByGroup = {
      left: [...(cur.order?.left || WIDGET_CATALOG.filter(w => w.group === 'left').map(w => w.id))],
      right: [...(cur.order?.right || WIDGET_CATALOG.filter(w => w.group === 'right').map(w => w.id))],
      charts: [...(cur.order?.charts || WIDGET_CATALOG.filter(w => w.group === 'charts').map(w => w.id))],
    };
    const byId = Object.fromEntries(WIDGET_CATALOG.map(w => [w.id, w]));
    const orderedWidgets = [
      ...orderByGroup.left,
      ...orderByGroup.right,
      ...orderByGroup.charts,
    ].map(id => byId[id]).filter(Boolean);
    WIDGET_CATALOG.forEach(w => {
      if (!orderedWidgets.some(x => x.id === w.id)) orderedWidgets.push(w);
    });

    const renderRowsHtml = () => orderedWidgets.map(w => `
      <div class="customize-row" data-cw-id="${w.id}" data-cw-group="${w.group}">
        <label>
          <input type="checkbox" name="cw_visible" value="${w.id}" ${hiddenSet.has(w.id) ? '' : 'checked'}>
          <span>${ui.esc(w.label)}</span>
        </label>
        <div class="customize-row-controls">
          ${w.spanable ? `<button type="button" class="btn-xs" data-cw-span="${w.id}" aria-pressed="${spanSet.has(w.id)}">${spanSet.has(w.id) ? 'Geniş (2x)' : 'Normal'}</button>` : ''}
          <button type="button" class="btn-xs" data-cw-up="${w.id}" aria-label="${ui.esc(w.label)} yukarı taşı">↑</button>
          <button type="button" class="btn-xs" data-cw-down="${w.id}" aria-label="${ui.esc(w.label)} aşağı taşı">↓</button>
        </div>
      </div>`).join('');

    ui.openFormDialog({
      kicker: 'PANO ÖZELLEŞTİRME',
      title: 'Dashboard Kartlarını Düzenle',
      submitLabel: 'Kaydet',
      fieldsHtml: `
        <p style="font-size:12px;color:var(--muted);margin:0 0 10px">Kartları gizleyip gösterebilir, aynı grup içindeki sıralamayı ↑/↓ ile değiştirebilir ve grafik kartlarını genişletebilirsiniz.</p>
        <div class="customize-list" id="customizeWidgetList">${renderRowsHtml()}</div>
        <div style="margin-top:10px;display:flex;justify-content:flex-end">
          <button type="button" class="btn-xs" id="resetDashboardLayoutBtn">Varsayılana Sıfırla</button>
        </div>`,
      onMount: (form) => {
        const listEl = form.querySelector('#customizeWidgetList');
        const moveInGroup = (id, dir) => {
          const row = listEl.querySelector(`.customize-row[data-cw-id="${id}"]`);
          if (!row) return;
          const group = row.dataset.cwGroup;
          const siblings = [...listEl.querySelectorAll(`.customize-row[data-cw-group="${group}"]`)];
          const idx = siblings.indexOf(row);
          const targetIdx = idx + dir;
          if (targetIdx < 0 || targetIdx >= siblings.length) return;
          const targetRow = siblings[targetIdx];
          if (dir < 0) moveNodeBefore(listEl, row, targetRow);
          else moveNodeBefore(listEl, row, targetRow.nextElementSibling);
          const focusBtn = row.querySelector(dir < 0 ? `[data-cw-up="${id}"]` : `[data-cw-down="${id}"]`);
          focusBtn?.focus({ preventScroll: true });
        };
        listEl.addEventListener('click', (e) => {
          const spanBtn = e.target.closest('[data-cw-span]');
          if (spanBtn) {
            const id = spanBtn.dataset.cwSpan;
            if (spanSet.has(id)) spanSet.delete(id); else spanSet.add(id);
            spanBtn.setAttribute('aria-pressed', String(spanSet.has(id)));
            spanBtn.textContent = spanSet.has(id) ? 'Geniş (2x)' : 'Normal';
            return;
          }
          const upBtn = e.target.closest('[data-cw-up]');
          if (upBtn) { moveInGroup(upBtn.dataset.cwUp, -1); return; }
          const downBtn = e.target.closest('[data-cw-down]');
          if (downBtn) { moveInGroup(downBtn.dataset.cwDown, 1); }
        });
        form.querySelector('#resetDashboardLayoutBtn').onclick = () => {
          dashboardLayout = { hidden: [], span2: [], order: {} };
          localStorage.removeItem(layoutKey());
          applyDashboardLayout(dashboardLayout);
          api.request('user/preferences', { method: 'POST', bodyObj: { dashboard_layout: dashboardLayout }, skipQueue: true }).catch(() => {});
          document.getElementById('appDialog').close();
          ui.toast('Dashboard düzeni varsayılana sıfırlandı.');
        };
      },
      onSubmit: async (_fd, form) => {
        const listEl = form.querySelector('#customizeWidgetList');
        const hidden = [];
        const order = { left: [], right: [], charts: [] };
        listEl.querySelectorAll('.customize-row').forEach(row => {
          const id = row.dataset.cwId;
          const group = row.dataset.cwGroup;
          const cb = row.querySelector('input[name="cw_visible"]');
          if (cb && !cb.checked) hidden.push(id);
          if (order[group]) order[group].push(id);
        });
        dashboardLayout = { hidden, span2: [...spanSet], order };
        localStorage.setItem(layoutKey(), JSON.stringify(dashboardLayout));
        applyDashboardLayout(dashboardLayout);
        await api.request('user/preferences', { method: 'POST', bodyObj: { dashboard_layout: dashboardLayout }, skipQueue: true }).catch(() => {});
        ui.toast('Dashboard düzeni kaydedildi.');
      }
    });
  }

  window._cinarQueueSend = async (id) => {
    const result = await api.syncQueue(null, id);
    if (!result.synced) {
      ui.toast('İşlem gönderilemedi. Bağlantıyı ve yetkilerinizi kontrol edin.');
      return;
    }
    ui.toast('İşlem gönderildi.');
    loadBootstrap();
    ui.closeDrawer();
  };

  window._cinarQueueDiscard = async (id) => {
    await api.queueDelete(id);
    ui.toast('Bekleyen işlem iptal edildi.');
    ui.closeDrawer();
  };

  document.addEventListener('DOMContentLoaded', init);
})();
