// OVA Günlük Ajanda — görevler, yaklaşan aşılar, ekipman bakımları ve kritik stok bir arada
window.FarmAgenda = (() => {
  const key = d => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
  const fmt = n => Number(n).toLocaleString('tr-TR');
  const esc = v => window.CinarUI.esc(String(v ?? ''));
  let farm, selected, offset = 0, lastDay;

  function download(items, today) {
    const rows = [
      ['Ürün', 'Mevcut', 'Alt sınır', 'Sınıra kalan açık', 'Birim'],
      ...items.map(s => [
        s.name,
        fmt(s.amount),
        fmt(s.min_limit || 0),
        fmt(Math.max(0, Number(s.min_limit || 0) - Number(s.amount))),
        s.unit || 'kg',
      ]),
    ];
    const quote = v => {
      const str = String(v ?? '');
      return '"' + (/^\s*[=+@-]/.test(str) ? "'" : '') + str.replaceAll('"', '""') + '"';
    };
    const csv = rows.map(row => row.map(quote).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'kritik-stok-' + today + '.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  function render(state, reload) {
    const root = document.getElementById('farmAgenda');
    if (!root) return;
    const now = new Date(), today = key(now);
    if (state.active_farm_id !== farm || today !== lastDay) {
      farm = state.active_farm_id;
      lastDay = today;
      offset = 0;
      selected = today;
    }

    const tasks = state.tasks || [];
    const due = t => String(t.due_date || '').slice(0, 10);
    const open = t => t.status !== 'Tamamlandı';
    const overdue = tasks.filter(t => open(t) && due(t) && due(t) < today).sort((a, b) => due(a).localeCompare(due(b)));

    // Yaklaşan aşı / kontrol ve ekipman bakımlarını da ajandada görünür kıl (tekrarsız)
    const animalMap = Object.fromEntries((state.animals || []).map(a => [Number(a.id), `${a.name} (${a.tag_id})`]));
    const agendaAlerts = [
      ...(state.health_records || [])
        .filter(h => h.next_check_date && h.status !== 'iptal')
        .map(h => ({
          kind: 'health',
          date: String(h.next_check_date).slice(0, 10),
          title: `Aşı/Kontrol: ${h.title} (${animalMap[Number(h.animal_id)] || '#' + h.animal_id})`,
          page: 'health',
        })),
      ...(state.equipment || [])
        .filter(eq => eq.next_maintenance_date && eq.status !== 'satildi')
        .map(eq => ({
          kind: 'equipment',
          date: String(eq.next_maintenance_date).slice(0, 10),
          title: `Bakım: ${eq.name}`,
          page: 'equipment',
        })),
    ];

    const stock = state.stock_items || [];
    const low = stock.filter(s => Number(s.amount) <= Number(s.min_limit || 0))
      .sort((a, b) => Number(a.amount) / Math.max(.001, Number(a.min_limit)) - Number(b.amount) / Math.max(.001, Number(b.min_limit)));
    const pct = stock.length ? Math.round(100 * (stock.length - low.length) / stock.length) : 0;

    const heroSub = document.getElementById('heroSubText');
    if (heroSub) {
      const todayTaskCnt = tasks.filter(t => open(t) && due(t) === today).length;
      const todayAlertCnt = agendaAlerts.filter(a => a.date === today).length;
      heroSub.textContent = now.toLocaleDateString('tr-TR', { dateStyle: 'full' }) +
        `  ·  ${todayTaskCnt} bekleyen görev` +
        (overdue.length ? `  ·  ${overdue.length} geciken` : '') +
        (todayAlertCnt ? `  ·  ${todayAlertCnt} aşı/bakım` : '');
    }

    const dateAt = i => new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, 12);
    const short = d => d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });

    function draw(focus) {
      const days = Array.from({ length: 7 }, (_, i) => dateAt(offset + i));
      const dayTasks = selected === 'late'
        ? overdue
        : tasks.filter(t => due(t) === selected).sort((a, b) => Number(open(b)) - Number(open(a)));
      const dayExtras = selected === 'late'
        ? agendaAlerts.filter(a => a.date < today)
        : agendaAlerts.filter(a => a.date === selected);

      root.innerHTML = `
        <article class="fa-card">
          <div class="fa-head"><h2>İş planı ve günlük ajanda</h2>
            <button type="button" data-act="new" class="fa-add">＋ Görev ekle</button></div>
          <div class="fa-head fa-range">
            <button type="button" data-act="prev" aria-label="Önceki hafta">‹</button>
            <b>${short(days[0])} – ${short(days[6])}</b>
            <button type="button" data-act="next" aria-label="Sonraki hafta">›</button>
            <button type="button" data-act="today">Bugün</button>
            <button type="button" data-act="late" aria-pressed="${selected === 'late'}">Geciken · ${overdue.length}</button>
          </div>
          <div class="fa-days">${days.map(d => {
            const iso = key(d);
            const n = tasks.filter(t => open(t) && due(t) === iso).length + agendaAlerts.filter(a => a.date === iso).length;
            return `<button type="button" data-act="${iso}" aria-pressed="${selected === iso}" aria-label="${d.toLocaleDateString('tr-TR', { dateStyle: 'full' })}, ${n} bekleyen iş">
              ${d.toLocaleDateString('tr-TR', { weekday: 'short' })}<strong>${d.getDate()}</strong><i class="${n ? 'busy' : ''}"></i></button>`;
          }).join('')}</div>
          <div class="fa-list" aria-live="polite">
            ${dayTasks.map((t, i) => `
              <button type="button" class="fa-row" data-edit="${i}">
                <span>${esc(t.title)}
                  <small>${esc(due(t).split('-').reverse().join('.'))} · ${esc(t.priority || 'Normal')}${t.duration_minutes ? ` · ${t.duration_minutes} dk` : ''}</small>
                </span>
                <b>${esc(t.status || 'Bekliyor')} ›</b>
              </button>`).join('')}
            ${dayExtras.map(ex => `
              <button type="button" class="fa-row" data-go="${esc(ex.page)}">
                <span>${esc(ex.title)}
                  <small>${esc(ex.date.split('-').reverse().join('.'))} · ${ex.kind === 'health' ? 'Sağlık Hatırlatma' : 'Ekipman Bakım'}</small>
                </span>
                <b>Aç ›</b>
              </button>`).join('')}
            ${(!dayTasks.length && !dayExtras.length) ? `<p>${selected === 'late' ? 'Gecikmiş görev yok.' : 'Bu gün için görev veya bakım planlanmadı.'}</p>` : ''}
          </div>
        </article>
        <article class="fa-card">
          <div class="fa-head"><h2>Stok kontrolü</h2><button type="button" data-go="stock">Depoyu aç ↗</button></div>
          <div class="fa-summary">
            <div class="fa-ring" style="--pct:${pct}%;--rest:${stock.length ? '#ef9656' : 'var(--border)'}"><strong>${stock.length ? '%' + pct : '—'}</strong></div>
            <div><b>${stock.length - low.length} / ${stock.length} ürün</b><small>Alt sınırın üzerinde</small></div>
          </div>
          <div class="fa-head"><b>Kritik stok · ${low.length}</b><button type="button" data-act="csv" ${low.length ? '' : 'disabled'}>CSV indir ↓</button></div>
          <div class="fa-list">${low.map(s => `<div class="fa-row"><span>${esc(s.name)}</span><b>${fmt(s.amount)} / ${fmt(s.min_limit || 0)} ${esc(s.unit || 'kg')}</b></div>`).join('') ||
            `<p>${stock.length ? 'Tüm ürünler alt sınırın üzerinde.' : 'Henüz stok kaydı yok.'}</p>`}</div>
        </article>`;

      if (focus) root.querySelector('[data-act="' + focus + '"]')?.focus({ preventScroll: true });
      root.onclick = e => {
        const btn = e.target.closest('button');
        if (!btn) return;
        if (btn.dataset.edit !== undefined) return CinarModules.openTaskModal(state, reload, dayTasks[btn.dataset.edit]);
        const act = btn.dataset.act;
        if (!act) return;
        if (act === 'csv') return download(low, today);
        if (act === 'new') return CinarModules.openTaskModal(state, reload, null, selected === 'late' ? today : selected);
        if (act === 'prev' || act === 'next') {
          offset += act === 'next' ? 7 : -7;
          selected = key(dateAt(offset));
        } else if (act === 'today') { offset = 0; selected = today; }
        else selected = act;
        draw(act);
      };
    }
    draw();
  }
  return { render };
})();
