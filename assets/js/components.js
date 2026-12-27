/**
 * Akıllı Çiftlik — Yeniden Kullanılabilir SaaS UI Bileşen Kütüphanesi
 * 21st.dev, Magic UI, Aceternity UI & React Bits desenlerinin sıfır bağımlılıklı Vanilla JS uyarlaması.
 */
window.CinarComponents = (() => {
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  const prefersReducedMotion = () =>
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* 1. Card Spotlight (Aceternity UI) */
  function initSpotlightCards(root = document) {
    const cards = root.querySelectorAll('.spotlight-card');
    cards.forEach(card => {
      if (card.dataset.spotlightBound) return;
      card.dataset.spotlightBound = '1';
      let raf = null;
      card.addEventListener('pointermove', (e) => {
        if (raf) return;
        raf = requestAnimationFrame(() => {
          const r = card.getBoundingClientRect();
          card.style.setProperty('--mx', `${e.clientX - r.left}px`);
          card.style.setProperty('--my', `${e.clientY - r.top}px`);
          raf = null;
        });
      }, { passive: true });
    });
  }

  /* 2. Animated Blur Number / Ticker (21st.dev & React Bits) */
  function animateNumber(el, target, opts = {}) {
    if (!el) return;
    const {
      duration = 650,
      decimals = 0,
      prefix = '',
      suffix = '',
      formatter = null,
    } = opts;
    const end = Number(target) || 0;
    const format = (n) => {
      if (formatter) return formatter(n);
      const num = decimals > 0
        ? n.toLocaleString('tr-TR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
        : Math.round(n).toLocaleString('tr-TR');
      return `${prefix}${num}${suffix}`;
    };

    if (prefersReducedMotion()) {
      el.textContent = format(end);
      return;
    }

    const start = Number(el.dataset.lastNum || 0);
    el.dataset.lastNum = String(end);
    if (start === end && el.textContent.trim()) {
      el.textContent = format(end);
      return;
    }
    el.classList.add('num-ticker', 'is-updating');
    const t0 = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = format(start + (end - start) * eased);
      if (p < 1) {
        requestAnimationFrame(step);
      } else {
        el.textContent = format(end);
        el.classList.remove('is-updating');
      }
    };
    requestAnimationFrame(step);
  }

  /* 3. Animated Circular Progress Bar (Magic UI) */
  function renderCircularProgress({ value = 0, max = 100, size = 64, stroke = 6, color = '#2e7d54', label = null, sublabel = '' }) {
    const pct = Math.max(0, Math.min(100, max ? Math.round((value / max) * 100) : 0));
    const r = (size - stroke) / 2;
    const c = 2 * Math.PI * r;
    const offset = c * (1 - pct / 100);
    const display = label !== null ? label : `${pct}%`;
    return `
      <div class="circ-progress" style="width:${size}px;height:${size}px" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100">
        <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
          <circle class="circ-track" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}"></circle>
          <circle class="circ-fill" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}"
            stroke="${color}" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"></circle>
        </svg>
        <div class="circ-center">
          <b>${esc(display)}</b>
          ${sublabel ? `<small>${esc(sublabel)}</small>` : ''}
        </div>
      </div>`;
  }

  /* 4. Crisp Inline SVG Sparkline */
  function renderSparkline(values = [], opts = {}) {
    const { color = '#2e7d54', width = 120, height = 30 } = opts;
    const pts = (Array.isArray(values) && values.length >= 2) ? values.map(Number) : [2, 3, 2, 4, 3, 5];
    const min = Math.min(...pts);
    const max = Math.max(...pts);
    const span = max - min || 1;
    const pad = 3;
    const stepX = (width - pad * 2) / (pts.length - 1);
    const coords = pts.map((v, i) => {
      const x = pad + i * stepX;
      const y = height - pad - ((v - min) / span) * (height - pad * 2);
      return [Number(x.toFixed(1)), Number(y.toFixed(1))];
    });
    const lineD = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c[0]},${c[1]}`).join(' ');
    const last = coords[coords.length - 1];
    const first = coords[0];
    const areaD = `${lineD} L${last[0]},${height} L${first[0]},${height} Z`;
    return `
      <svg class="kpi-sparkline" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true">
        <path class="spark-area" d="${areaD}" fill="${color}"></path>
        <path class="spark-line" d="${lineD}" stroke="${color}"></path>
        <circle cx="${last[0]}" cy="${last[1]}" r="2.6" fill="${color}"></circle>
      </svg>`;
  }

  /* 5. Delta Trend Pill */
  function renderDeltaPill(delta, suffix = '') {
    const n = Number(delta) || 0;
    const cls = n > 0 ? 'up' : (n < 0 ? 'down' : 'flat');
    const arrow = n > 0 ? '↑' : (n < 0 ? '↓' : '•');
    return `<span class="delta-pill ${cls}">${arrow} ${Math.abs(n).toLocaleString('tr-TR')}${esc(suffix)}</span>`;
  }

  /* 6. Live Status Pill */
  function renderLiveBadge(text, warn = false) {
    return `<span class="live-pill${warn ? ' warn' : ''}"><span class="live-pill-dot"></span>${esc(text)}</span>`;
  }

  /* 7. Animated List Stagger Helper */
  function applyAnimatedList(container) {
    if (!container || prefersReducedMotion()) return;
    [...container.children].forEach((el, i) => {
      el.classList.add('anim-list-item');
      el.style.animationDelay = `${Math.min(i * 55, 360)}ms`;
    });
  }

  /* 8. Rich Toast Notification Stack */
  function showRichToast(message, type = 'success', duration = 2900) {
    let stack = document.getElementById('toastStack');
    if (!stack) {
      stack = document.createElement('div');
      stack.id = 'toastStack';
      stack.className = 'toast-stack';
      stack.setAttribute('aria-live', 'polite');
      document.body.appendChild(stack);
    }
    const item = document.createElement('div');
    const cls = /hata|başarısız|ulaşılamadı|kapalı/i.test(message) ? 'error'
      : (/uyarı|kritik|dikkat|çevrimdışı/i.test(message) ? 'warn' : type);
    item.className = `toast-item ${cls}`;
    item.innerHTML = `<span class="ti-dot"></span><span>${esc(message)}</span><i class="ti-bar" style="animation-duration:${duration}ms"></i>`;
    stack.appendChild(item);
    while (stack.children.length > 4) stack.removeChild(stack.firstChild);
    setTimeout(() => {
      item.style.opacity = '0';
      item.style.transform = 'translateY(8px)';
      item.style.transition = 'opacity .22s ease, transform .22s ease';
      setTimeout(() => item.remove(), 240);
    }, duration);
  }

  /* 9. File Upload Dropzone (21st.dev Inspired) */
  function renderFileUploadZone({ id = 'fileDropzone', name = 'file', accept = 'image/*,.pdf,.json', label = 'Dosyayı sürükleyin veya seçin', hint = 'PNG, JPG, PDF desteklenir' }) {
    return `
      <label class="upload-dropzone" id="${esc(id)}" for="${esc(id)}_input">
        <i data-lucide="upload-cloud"></i>
        <strong>${esc(label)}</strong>
        <small>${esc(hint)}</small>
        <input id="${esc(id)}_input" name="${esc(name)}" type="file" accept="${esc(accept)}" class="sr-only">
      </label>`;
  }

  /* 10. Comparison Card Bar */
  function renderComparisonCard({ title, leftLabel, leftValue, rightLabel, rightValue, formatVal }) {
    const a = Math.max(0, Number(leftValue) || 0);
    const b = Math.max(0, Number(rightValue) || 0);
    const sum = a + b || 1;
    const fmt = formatVal || ((v) => v.toLocaleString('tr-TR'));
    return `
      <div class="bento-card spotlight-card" style="padding:14px 16px">
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px">
          <strong>${esc(title)}</strong>
          <small style="color:var(--muted)">${esc(leftLabel)} vs ${esc(rightLabel)}</small>
        </div>
        <div class="comp-bar-wrap">
          <div class="comp-bar-a" style="width:${(a / sum * 100).toFixed(1)}%"></div>
          <div class="comp-bar-b" style="width:${(b / sum * 100).toFixed(1)}%"></div>
        </div>
        <div style="display:flex;justify-content:space-between;margin-top:8px;font-size:11.5px;color:var(--muted)">
          <span><b style="color:var(--green2)">${esc(fmt(a))}</b> ${esc(leftLabel)}</span>
          <span>${esc(rightLabel)} <b style="color:var(--orange)">${esc(fmt(b))}</b></span>
        </div>
      </div>`;
  }

  /* 11. Shimmer Skeleton Placeholder */
  function renderSkeleton(lines = 3) {
    return Array.from({ length: lines }, (_, i) =>
      `<div class="skeleton-line" style="width:${i === lines - 1 ? 65 : 100}%"></div>`
    ).join('');
  }

  /* 12. One-click CSV Export for any visible table */
  function exportTableToCsv(filename = 'rapor.csv', container = document.getElementById('moduleContent')) {
    const table = container ? container.querySelector('table') : null;
    if (!table) {
      showRichToast('Dışa aktarılacak tablo bulunamadı.', 'warn');
      return;
    }
    const rows = [...table.querySelectorAll('tr')].filter(tr => tr.style.display !== 'none');
    const csv = rows.map(tr =>
      [...tr.querySelectorAll('th, td')].map(cell => {
        const text = (cell.textContent || '').replace(/\s+/g, ' ').trim();
        return `"${text.replace(/"/g, '""')}"`;
      }).join(';')
    ).join('\r\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    showRichToast('Tablo CSV olarak indirildi.');
  }

  /* 13. Collapsed Sidebar Accessible Tooltips */
  function enhanceSidebarTooltips() {
    document.querySelectorAll('.sidebar .nav-link').forEach(link => {
      const label = link.querySelector('.nav-label');
      if (label && !link.getAttribute('title')) {
        link.setAttribute('title', label.textContent.trim());
      }
    });
  }

  /* 14. Command Palette (Cmd+K / Ctrl+K) */
  let cmdIndex = 0;
  let cmdItems = [];
  function openCommandPalette({ state, navigate, modules, reload }) {
    const dialog = document.getElementById('commandPaletteDialog');
    if (!dialog) return;
    const input = document.getElementById('cmdPaletteInput');
    const list = document.getElementById('cmdPaletteList');

    const navPages = [
      { id: 'dashboard', label: 'Genel Bakış', sub: 'Ana kontrol paneli', icon: 'layout-dashboard', group: 'Sayfalar' },
      { id: 'animals', label: 'Hayvanlar', sub: 'Sürü kayıtları ve detaylar', icon: 'paw-print', group: 'Sayfalar' },
      { id: 'health', label: 'Sağlık ve Veteriner', sub: 'Aşı, muayene ve tedavi', icon: 'heart-pulse', group: 'Sayfalar' },
      { id: 'barns', label: 'Ahırlar ve Barınaklar', sub: 'Kapasite ve bölmeler', icon: 'warehouse', group: 'Sayfalar' },
      { id: 'fields', label: 'Arazi ve Harita', sub: 'Uydu parsel yönetimi', icon: 'map', group: 'Sayfalar' },
      { id: 'crops', label: 'Bitkisel Üretim', sub: 'Ekim, sulama, hasat', icon: 'sprout', group: 'Sayfalar' },
      { id: 'stock', label: 'Yem ve Stok', sub: 'Envanter ve kritik seviyeler', icon: 'package', group: 'Sayfalar' },
      { id: 'finance', label: 'Finans ve Muhasebe', sub: 'Gelir, gider, cari hesap', icon: 'wallet', group: 'Sayfalar' },
      { id: 'equipment', label: 'Araç ve Ekipman', sub: 'Traktör ve bakım takibi', icon: 'tractor', group: 'Sayfalar' },
      { id: 'employees', label: 'Çalışanlar ve Görevler', sub: 'Ekip ve iş planlama', icon: 'users', group: 'Sayfalar' },
      { id: 'orders', label: 'Satış ve Siparişler', sub: 'Teslimat ve müşteri siparişleri', icon: 'shopping-bag', group: 'Sayfalar' },
      { id: 'calendar', label: 'Takvim', sub: 'Planlanan etkinlikler', icon: 'calendar-days', group: 'Sayfalar' },
      { id: 'iot', label: 'IoT Sensörler', sub: 'Cihaz telemetri ve eşik uyarıları', icon: 'cpu', group: 'Sayfalar' },
      { id: 'ai', label: 'AI Asistanı', sub: 'Akıllı çiftlik danışmanı', icon: 'sparkles', group: 'Sayfalar' },
      { id: 'reports', label: 'Raporlar', sub: 'Analiz ve dışa aktarım', icon: 'bar-chart-3', group: 'Sayfalar' },
      { id: 'settings', label: 'Ayarlar', sub: 'Sistem ve API yapılandırması', icon: 'settings', group: 'Sayfalar' },
    ];

    const quickActions = [
      { label: 'Yeni Hayvan Ekle', sub: 'Hızlı kayıt formu', icon: 'plus-circle', group: 'Hızlı İşlemler', run: () => state && modules.openAnimalModal(state, null, reload) },
      { label: 'Yeni Gelir / Gider', sub: 'Finans hareketi ekle', icon: 'wallet', group: 'Hızlı İşlemler', run: () => state && modules.openFinanceModal(state, reload) },
      { label: 'Yeni Yem / Stok Kaydı', sub: 'Depo envanteri ekle', icon: 'package-plus', group: 'Hızlı İşlemler', run: () => state && modules.openStockModal(state, reload) },
      { label: 'Yeni Görev Oluştur', sub: 'Ekip görevi ata', icon: 'check-square', group: 'Hızlı İşlemler', run: () => state && modules.openTaskModal(state, reload) },
      { label: 'Tema Değiştir (Açık / Koyu)', sub: 'Görünüm tercihi', icon: 'sun-moon', group: 'Hızlı İşlemler', run: () => document.getElementById('themeToggle')?.click() },
      { label: 'Verileri JSON Yedekle', sub: 'Anlık dışa aktarım', icon: 'download', group: 'Hızlı İşlemler', run: () => window._cinarExportJson && window._cinarExportJson() },
    ];

    const buildItems = (query) => {
      const q = query.trim().toLocaleLowerCase('tr');
      const all = [
        ...quickActions,
        ...navPages.map(p => ({ ...p, run: () => navigate(p.id) })),
      ];
      if (state && q.length >= 1) {
        (state.animals || []).forEach(a => {
          all.push({ label: `${a.name} (${a.tag_id})`, sub: `${a.type || 'Hayvan'} · ${a.barn_name || 'Ahır atanmadı'}`, icon: 'paw-print', group: 'Kayıtlar', run: () => { navigate('animals'); modules.openAnimalDetail(a.id); } });
        });
        (state.fields || []).forEach(f => {
          all.push({ label: f.name, sub: `${f.area_dekar || 0} dekar · ${f.city || 'Arazi'}`, icon: 'map-pin', group: 'Kayıtlar', run: () => navigate('fields') });
        });
        (state.stock_items || []).forEach(s => {
          all.push({ label: s.name, sub: `${s.amount} ${s.unit || 'kg'} · Stok`, icon: 'package', group: 'Kayıtlar', run: () => navigate('stock') });
        });
        (state.tasks || []).forEach(t => {
          all.push({ label: t.title, sub: `${t.status || 'Açık'} · Görev`, icon: 'check-square', group: 'Kayıtlar', run: () => navigate('employees') });
        });
      }
      return q ? all.filter(it => `${it.label} ${it.sub} ${it.group}`.toLocaleLowerCase('tr').includes(q)).slice(0, 18) : all.slice(0, 12);
    };

    const renderList = (q = '') => {
      cmdItems = buildItems(q);
      cmdIndex = 0;
      if (!cmdItems.length) {
        list.innerHTML = `<div style="padding:28px;text-align:center;color:var(--muted);font-size:13px">"${esc(q)}" için sonuç bulunamadı.</div>`;
        return;
      }
      let lastGroup = '';
      list.innerHTML = cmdItems.map((it, i) => {
        const hdr = it.group !== lastGroup ? `<div class="cmd-group-title">${esc(it.group)}</div>` : '';
        lastGroup = it.group;
        return `${hdr}<button type="button" class="cmd-item${i === 0 ? ' is-selected' : ''}" data-cmd-idx="${i}">
          <span class="cmd-item-icon"><i data-lucide="${esc(it.icon)}"></i></span>
          <span class="cmd-item-body"><b>${esc(it.label)}</b><small>${esc(it.sub)}</small></span>
          <span class="cmd-item-tag">${esc(it.group)}</span>
        </button>`;
      }).join('');
      if (window.CinarIcons) window.CinarIcons.refresh(list);
      list.querySelectorAll('[data-cmd-idx]').forEach(btn => {
        btn.onclick = () => {
          const item = cmdItems[Number(btn.dataset.cmdIdx)];
          dialog.close();
          if (item && item.run) item.run();
        };
      });
    };

    const highlight = (idx) => {
      const nodes = list.querySelectorAll('.cmd-item');
      if (!nodes.length) return;
      cmdIndex = (idx + nodes.length) % nodes.length;
      nodes.forEach((n, i) => n.classList.toggle('is-selected', i === cmdIndex));
      nodes[cmdIndex].scrollIntoView({ block: 'nearest' });
    };

    input.value = '';
    renderList('');
    dialog.showModal();
    setTimeout(() => input.focus(), 20);

    input.oninput = () => renderList(input.value);
    input.onkeydown = (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); highlight(cmdIndex + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); highlight(cmdIndex - 1); }
      else if (e.key === 'Enter') {
        e.preventDefault();
        const item = cmdItems[cmdIndex];
        dialog.close();
        if (item && item.run) item.run();
      }
    };
    const escBtn = document.getElementById('cmdCloseEsc');
    if (escBtn) escBtn.onclick = () => dialog.close();
    dialog.onclick = (e) => { if (e.target === dialog) dialog.close(); };
  }

  /* 15. Global Keyboard Shortcuts */
  function initKeyboardShortcuts({ onPalette, onTheme, onDashboard }) {
    document.addEventListener('keydown', (e) => {
      const key = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && key === 'k') {
        e.preventDefault();
        onPalette && onPalette();
      } else if (e.altKey && key === 't') {
        e.preventDefault();
        onTheme && onTheme();
      } else if (e.altKey && key === 'd') {
        e.preventDefault();
        onDashboard && onDashboard();
      }
    });
  }

  /* 16. Tremor Tracker (30-day status timeline) */
  function renderTrackerBar(blocks = [], startLabel = '30 gün önce', endLabel = 'Bugün') {
    const items = blocks.length ? blocks : Array.from({ length: 30 }, () => ({ level: 'empty', tip: 'Kayıt yok' }));
    return `
      <div class="tremor-tracker" role="list" aria-label="30 günlük aktivite izleyici">
        ${items.map(b => `<span class="tracker-block ${esc(b.level || '')}" title="${esc(b.tip || '')}" role="listitem"></span>`).join('')}
      </div>
      <div class="tracker-legend"><span>${esc(startLabel)}</span><span>${esc(endLabel)}</span></div>`;
  }

  /* 17. Tremor CategoryBar (multi-segment proportional bar + optional target marker) */
  function renderCategoryBar(segments = [], markerPct = null) {
    const total = segments.reduce((a, s) => a + Math.max(0, Number(s.value || 0)), 0) || 1;
    const bars = segments.map(s => {
      const pct = Math.max(0, Number(s.value || 0)) / total * 100;
      return `<div class="cat-bar-seg" style="width:${pct.toFixed(1)}%;background:${esc(s.color || '#2e7d54')}" title="${esc(s.label)}: ${Number(s.value || 0).toLocaleString('tr-TR')}"></div>`;
    }).join('');
    const marker = markerPct !== null
      ? `<span class="cat-bar-marker" style="left:${Math.max(2, Math.min(98, markerPct))}%" title="Hedef / Doluluk: %${Math.round(markerPct)}"></span>`
      : '';
    const legend = segments.map(s =>
      `<span><i style="background:${esc(s.color || '#2e7d54')}"></i>${esc(s.label)} <b>${Number(s.value || 0).toLocaleString('tr-TR')}</b></span>`
    ).join('');
    return `<div class="cat-bar-track">${bars}${marker}</div><div class="cat-bar-legend">${legend}</div>`;
  }

  /* 18. Tremor BarList (ranked horizontal fill rows) */
  function renderBarList(items = [], { formatVal, tone = '' } = {}) {
    if (!items.length) return `<p style="font-size:12px;color:var(--muted);margin:10px 0 0">Veri bulunmuyor.</p>`;
    const maxVal = Math.max(...items.map(it => Math.abs(Number(it.value || 0))), 1);
    const fmt = formatVal || ((v) => Number(v || 0).toLocaleString('tr-TR'));
    return `
      <div class="bar-list">
        ${items.slice(0, 5).map(it => {
          const pct = Math.max(6, Math.round((Math.abs(Number(it.value || 0)) / maxVal) * 100));
          return `
            <div class="bar-list-row">
              <div class="bar-list-fill ${esc(it.tone || tone)}" style="width:${pct}%"></div>
              <span>${esc(it.label)}</span>
              <b>${esc(fmt(it.value, it))}</b>
            </div>`;
        }).join('')}
      </div>`;
  }

  /* 19. 21st.dev Activity Heatmap Grid (12 weeks / 84 days) */
  function renderActivityHeatmap(dates = []) {
    const counts = {};
    dates.forEach(d => {
      const k = String(d || '').slice(0, 10);
      if (k) counts[k] = (counts[k] || 0) + 1;
    });
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const cells = [];
    let totalEvents = 0;
    for (let i = 83; i >= 0; i--) {
      const dt = new Date(today);
      dt.setDate(today.getDate() - i);
      const iso = dt.toISOString().slice(0, 10);
      const c = counts[iso] || 0;
      totalEvents += c;
      const lvl = c >= 4 ? 'l4' : c === 3 ? 'l3' : c === 2 ? 'l2' : c === 1 ? 'l1' : '';
      cells.push(`<span class="hm-cell ${lvl}" title="${iso}: ${c} işlem"></span>`);
    }
    return `
      <div class="heatmap-scroll"><div class="heatmap-grid" aria-label="Son 12 hafta işlem yoğunluğu">${cells.join('')}</div></div>
      <div class="hm-footer">
        <span>Son 12 haftada <b>${totalEvents}</b> kayıt hareketi</span>
        <span class="hm-scale">Az <i></i><i class="l1"></i><i class="l2"></i><i class="l3"></i><i class="l4"></i> Çok</span>
      </div>`;
  }

  /* 20. Magic UI Live Ticker Strip */
  function renderLiveTicker(chips = []) {
    if (!chips.length) return '';
    const html = chips.map(c =>
      `<span class="ticker-chip ${esc(c.tone || '')}"><span class="t-dot"></span><span>${esc(c.label)}:</span> <b>${esc(c.value)}</b></span>`
    ).join('');
    return `
      <div class="live-ticker-wrap" aria-label="Canlı çiftlik özeti">
        <span class="live-ticker-label"><span class="live-pill-dot" style="width:6px;height:6px;border-radius:50%;background:#22c55e;display:inline-block"></span>Canlı Akış</span>
        <div class="live-ticker-viewport">
          <div class="live-ticker-track">${html}${html}</div>
        </div>
      </div>`;
  }

  return {
    initSpotlightCards,
    animateNumber,
    renderCircularProgress,
    renderSparkline,
    renderDeltaPill,
    renderLiveBadge,
    applyAnimatedList,
    showRichToast,
    renderFileUploadZone,
    renderComparisonCard,
    renderSkeleton,
    exportTableToCsv,
    enhanceSidebarTooltips,
    openCommandPalette,
    initKeyboardShortcuts,
    renderTrackerBar,
    renderCategoryBar,
    renderBarList,
    renderActivityHeatmap,
    renderLiveTicker,
  };
})();
