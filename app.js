/**
 * Çınar Akıllı Çiftlik Platformu - Ana Uygulama Kontrolcüsü
 */
(() => {
  const api = window.CinarAPI;
  const ui = window.CinarUI;
  const modules = window.CinarModules;

  let state = null;
  let currentPage = 'dashboard';
  let financeChart = null;
  let animalChart = null;

  const $ = (s) => document.querySelector(s);

  async function init() {
    if (localStorage.getItem('cinarTheme') === 'dark') {
      document.body.classList.add('dark');
    }
    $('#today').textContent = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium' }).format(new Date());
    api.updateQueueBadge();
    bindStaticEvents();
    window.CinarIcons.refresh();

    try {
      const sess = await api.request('auth/session', { skipQueue: true });
      api.setCsrf(sess.csrf_token || '');
      if (!sess.authenticated) {
        showAuthScreen();
        return;
      }
      applyUser(sess.user);
      await migrateLegacyLocalStorageIfNeeded();
      await loadBootstrap();
    } catch (err) {
      // Çevrimdışı ise IndexedDB önbelleğinden yükle
      const cached = await api.cacheGet('bootstrap_' + api.getFarmId());
      if (cached) {
        state = cached;
        ui.toast('Çevrimdışı mod: Önbellek verileri gösteriliyor.');
        renderAll();
      } else {
        showAuthScreen();
      }
    }
  }

  function showAuthScreen() {
    $('#authScreen').classList.remove('hidden');
    $('#appShell').classList.add('hidden');
  }

  function hideAuthScreen() {
    $('#authScreen').classList.add('hidden');
    $('#appShell').classList.remove('hidden');
  }

  function applyUser(user) {
    if (!user) return;
    hideAuthScreen();
    $('#userDisplayName').textContent = user.full_name || user.username;
    $('#userRoleLabel').textContent = user.role === 'admin' ? 'Sistem Yöneticisi' : (user.role || 'Yönetici');
    $('#userAvatar').textContent = (user.full_name || user.username || 'Ç').charAt(0).toUpperCase();
  }

  async function migrateLegacyLocalStorageIfNeeded() {
    const raw = localStorage.getItem('cinarFarmData');
    const alreadyMigrated = localStorage.getItem('cinarLegacyMigrated');
    if (!raw || alreadyMigrated) return;
    try {
      const legacy = JSON.parse(raw);
      if (legacy && typeof legacy === 'object') {
        await api.request('migrate-legacy', { method: 'POST', bodyObj: { legacy_data: legacy }, skipQueue: true });
        localStorage.setItem('cinarLegacyMigrated', new Date().toISOString());
        ui.toast('Önceki tarayıcı kayıtlarınız güvenle yeni sisteme aktarıldı.');
      }
    } catch (_) {}
  }

  async function loadBootstrap() {
    try {
      state = await api.request('bootstrap');
      api.setFarmId(state.active_farm_id);
      await api.cacheSet('bootstrap_' + state.active_farm_id, state);
    } catch (err) {
      const cached = await api.cacheGet('bootstrap_' + api.getFarmId());
      if (cached) {
        state = cached;
        ui.toast('Sunucuya ulaşılamadı, çevrimdışı önbellek yüklendi.');
      } else {
        ui.toast(err.message || 'Veriler yüklenemedi');
        return;
      }
    }
    renderAll();
  }
  window.reloadFarmData = loadBootstrap;

  function renderAll() {
    if (!state) return;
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

    $('#totalAnimals').textContent = String(total);
    $('#animalNavCount').textContent = String(total);
    $('#barnCapacity').textContent = (capacity ? Math.round((occupied / capacity) * 100) : 0) + '%';
    $('#capacityBar').style.width = Math.min(100, capacity ? (occupied / capacity) * 100 : 0) + '%';
    $('#capacityText').textContent = `${occupied} / ${capacity} dolu`;
    $('#feedStock').innerHTML = stock.reduce((a, b) => a + Number(b.amount || 0), 0).toLocaleString('tr-TR') + ' <small>kg</small>';

    const lowCount = stock.filter(s => Number(s.amount) <= Number(s.min_limit || 0)).length;
    $('#lowStockFoot').textContent = lowCount > 0 ? `${lowCount} ürün kritik seviyede` : 'Stoklar yeterli';

    // Bento yeni kartları gerçek verilerle doldur
    const activeFarm = (state.farms || []).find(f => Number(f.id) === Number(state.active_farm_id)) || state.farms?.[0];
    const fields = state.fields || [];
    const totalDekar = fields.reduce((a, b) => a + Number(b.area_dekar || 0), 0);
    const occPct = capacity ? Math.min(100, Math.round((occupied / capacity) * 100)) : 0;

    const greetEl = $('#bentoGreetTitle');
    if (greetEl) greetEl.textContent = `Merhaba, ${activeFarm?.name || state.settings?.brand_name || 'Güven Kasap'}!`;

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
    if ($('#bmoFarmName')) $('#bmoFarmName').textContent = activeFarm?.name || 'Güven Kasap';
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

    const income = tx.filter(x => x.tx_type === 'Gelir').reduce((a, b) => a + Number(b.amount || 0), 0);
    const expense = tx.filter(x => x.tx_type === 'Gider').reduce((a, b) => a + Number(b.amount || 0), 0);
    $('#netBalance').textContent = ui.money(income - expense);
    $('#donutTotal').textContent = String(total);

    $('#notifNavCount').textContent = String(notifs.length);
    $('#notifNavCount').classList.toggle('hidden', notifs.length === 0);
    $('#notifTopDot').classList.toggle('hidden', notifs.length === 0);

    $('#stockList').innerHTML = stock.length
      ? stock.slice(0, 5).map(s => `<div class="stock-row"><span class="stock-name">${ui.esc(s.name)}</span><span class="stock-amount">${Number(s.amount).toLocaleString('tr-TR')} ${ui.esc(s.unit || 'kg')}</span><div class="stock-track"><i style="width:${Math.min(100, Number(s.amount) / Math.max(1, Number(s.amount) + Number(s.min_limit || 0)) * 100)}%"></i></div></div>`).join('')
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

    drawCharts(animals, tx);
    loadWeather();
  }

  function drawCharts(animals, tx) {
    if (!window.Chart) return;
    const months = ['Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
    const sums = months.map((_, i) => {
      const m = String(i + 7).padStart(2, '0');
      return ['Gelir', 'Gider'].map(type => tx.filter(t => t.tx_type === type && String(t.tx_date || '').slice(5, 7) === m).reduce((a, t) => a + Number(t.amount || 0), 0));
    });
    if (financeChart) financeChart.destroy();
    financeChart = new Chart($('#financeChart'), {
      type: 'line',
      data: {
        labels: months,
        datasets: [
          { label: 'Gelir', data: sums.map(x => x[0]), borderColor: '#265940', backgroundColor: '#26594018', fill: true, tension: 0.38, borderWidth: 2, pointRadius: 3 },
          { label: 'Gider', data: sums.map(x => x[1]), borderColor: '#e85f1c', backgroundColor: '#e85f1c10', fill: true, tension: 0.38, borderWidth: 2, pointRadius: 3 }
        ]
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { grid: { display: false } }, y: { beginAtZero: true } } }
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

    renderHeroSatelliteMap();
  }

  let heroSatelliteMap = null;
  function renderHeroSatelliteMap() {
    const el = $('#heroSatelliteMap');
    if (!el || !window.L) return;
    const activeFarm = (state.farms || []).find(f => Number(f.id) === Number(state.active_farm_id)) || state.farms?.[0];
    const lat = Number(activeFarm?.latitude || 38.8022212);
    const lon = Number(activeFarm?.longitude || 26.9716884);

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
      .bindPopup(`<b>${ui.esc(activeFarm?.name || 'Güven Kasap')}</b><br>${ui.esc(activeFarm?.address || '')}`);

    (state.barns || []).forEach(b => {
      if (b.latitude && b.longitude) {
        L.circleMarker([Number(b.latitude), Number(b.longitude)], { radius: 6, color: '#e85f1c', fillColor: '#e85f1c', fillOpacity: 0.9 })
          .addTo(heroSatelliteMap).bindTooltip(b.name);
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

  async function loadWeather() {
    const widget = $('#weatherWidget');
    const badge = $('#weatherQuickBadge');
    const activeFarm = (state.farms || []).find(f => Number(f.id) === Number(state.active_farm_id));
    if (activeFarm) $('#weatherLocLabel').textContent = `${activeFarm.name} (${activeFarm.city || 'Konum'})`;

    try {
      const w = await api.request('weather');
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
          ${(w.daily || []).slice(0, 5).map(d => `<div class="weather-day"><b>${d.date.slice(5)}</b><br>${d.temp_min}° / ${d.temp_max}°<br><small>${d.precipitation} mm</small></div>`).join('')}
        </div>
        ${(w.alerts || []).map(a => `<div class="weather-alert">${ui.esc(a)}</div>`).join('')}
      `;
    } catch (_) {
      widget.innerHTML = '<div class="empty-state" style="padding:18px"><p>Çevrimdışı modda hava durumu verisi alınamaz.</p></div>';
      badge.textContent = 'Hava durumu çevrimdışı';
    }
  }

  function navigate(page) {
    currentPage = page;
    document.querySelectorAll('.nav-link').forEach(a => a.classList.toggle('active', a.dataset.page === page));
    $('#sidebar').classList.remove('open');
    if (page === 'dashboard') {
      $('#dashboardPage').classList.remove('hidden');
      $('#modulePage').classList.add('hidden');
      $('#pageCrumb').textContent = 'Genel Bakış';
      renderDashboard();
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
        api.setCsrf(res.csrf_token || '');
        applyUser(res.user);
        await migrateLegacyLocalStorageIfNeeded();
        await loadBootstrap();
      } catch (err) {
        errEl.textContent = err.message || 'Giriş başarısız';
        errEl.classList.remove('hidden');
      }
    };

    $('#logoutBtn').onclick = async () => {
      await api.request('auth/logout', { method: 'POST', skipQueue: true }).catch(() => {});
      showAuthScreen();
    };

    document.addEventListener('click', (e) => {
      const nav = e.target.closest('[data-page]');
      if (nav) { e.preventDefault(); navigate(nav.dataset.page); }
      const go = e.target.closest('[data-go]');
      if (go) { navigate(go.dataset.go); }
      if (!e.target.closest('.global-search-wrap')) {
        $('#globalSearchResults').classList.add('hidden');
      }
    });

    $('#farmSelector').onchange = async (e) => {
      api.setFarmId(e.target.value);
      await loadBootstrap();
      ui.toast('İşletme değiştirildi.');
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
        ...(state.fields || []).filter(f => `${f.name} ${f.city}`.toLocaleLowerCase('tr').includes(q)).map(f => ({ title: f.name, sub: 'Arazi ve Harita', page: 'fields' })),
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
      localStorage.setItem('cinarTheme', document.body.classList.contains('dark') ? 'dark' : 'light');
    };
    $('#menuToggle').onclick = () => $('#sidebar').classList.toggle('open');
    $('#sidebarCollapseBtn').onclick = () => $('#sidebar').classList.toggle('collapsed');
    $('#refreshWeatherBtn').onclick = loadWeather;

    $('#offlineQueueBtn').onclick = async () => {
      const list = await api.queueList();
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
              <small>${ui.esc(item.created_at)} · Durum: ${ui.esc(item.error || item.status)}</small>
              <div class="row-actions" style="margin-top:8px">
                <button type="button" class="btn-xs" onclick="window._cinarQueueSend(${item.id})">Gönder</button>
                <button type="button" class="btn-xs danger" onclick="window._cinarQueueDiscard(${item.id})">Vazgeç</button>
              </div>
            </div>`).join('') : '<p style="color:var(--muted)">Bekleyen çevrimdışı işlem yok.</p>'}
        `,
        onMount: (drawer) => {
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
      title: 'Kaydı Sil',
      message: 'Bu kaydı kalıcı olarak silmek istediğinize emin misiniz?',
      okLabel: 'Sil',
      onConfirm: async () => {
        await api.request(`${route}/${id}`, { method: 'DELETE' });
        ui.toast('Kayıt silindi.');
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

  window._cinarAnimalDetail = (id) => modules.openAnimalDetail(id);
  window._cinarFieldDetail = (id) => {
    const f = (state.fields || []).find(x => Number(x.id) === Number(id));
    if (f) modules.openFieldDetail(f, state);
  };
  window._cinarSwitchFarm = async (id) => {
    api.setFarmId(id);
    await loadBootstrap();
    ui.toast('İşletme değiştirildi.');
  };
  window._cinarEditFarm = (id) => {
    const f = (state.farms || []).find(x => Number(x.id) === Number(id));
    if (f) modules.openFarmModal(f, loadBootstrap);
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

  window._cinarQueueSend = async (id) => {
    const list = await api.queueList();
    const item = list.find(x => x.id === id);
    if (!item) return;
    try {
      await api.request(item.route, { method: item.method, bodyObj: item.body, skipQueue: true });
      await api.queueDelete(id);
      ui.toast('İşlem gönderildi.');
      loadBootstrap();
      ui.closeDrawer();
    } catch (err) {
      ui.toast(err.message);
    }
  };

  window._cinarQueueDiscard = async (id) => {
    await api.queueDelete(id);
    ui.toast('Bekleyen işlem iptal edildi.');
    ui.closeDrawer();
  };

  document.addEventListener('DOMContentLoaded', init);
})();
