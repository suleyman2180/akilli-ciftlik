// Tarihleri cihazın yerel gününe göre tut. UTC dönüşümü gece yarısında günü kaydırabilir.
window.FarmAgenda = (() => {
  const key = d => [d.getFullYear(), d.getMonth()+1, d.getDate()].map(n=>String(n).padStart(2,'0')).join('-');
  const fmt = n => Number(n).toLocaleString('tr-TR');
  const esc = v => window.CinarUI.esc(String(v ?? ''));
  let farm, selected, offset = 0, lastDay;

  function download(items, today) {
    const rows = [['Ürün','Mevcut','Alt sınır','Sınıra kalan açık','Birim'],
      ...items.map(s=>[s.name, fmt(s.amount), fmt(s.min_limit || 0),
        fmt(Math.max(0, Number(s.min_limit || 0)-Number(s.amount))), s.unit || 'kg'])];
    const quote = v => {
      const str = String(v ?? '');
      return '"' + (/^\s*[=+@-]/.test(str) ? "'" : '') + str.replaceAll('"','""') + '"';
    };
    const csv = rows.map(row=>row.map(quote).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff', csv], {type:'text/csv;charset=utf-8'}));
    a.download = 'kritik-stok-'+today+'.csv';
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href), 2000);
  }

  function render(state, reload) {
    const root = document.getElementById('farmAgenda');
    const now = new Date(), today = key(now);
    if (state.active_farm_id !== farm || today !== lastDay) {
      farm = state.active_farm_id;
      lastDay = today;
      offset = 0;
      selected = today;
    }
    const tasks = state.tasks || [];
    const due = t => String(t.due_date || '').slice(0,10);
    const open = t => t.status !== 'Tamamlandı';
    const overdue = tasks.filter(t=>open(t) && due(t) && due(t)<today).sort((a,b)=>due(a).localeCompare(due(b)));
    const stock = state.stock_items || [];
    const low = stock.filter(s=>Number(s.amount)<=Number(s.min_limit || 0))
      .sort((a,b)=>Number(a.amount)/Math.max(.001,Number(a.min_limit))-Number(b.amount)/Math.max(.001,Number(b.min_limit)));
    const pct = stock.length ? Math.round(100*(stock.length-low.length)/stock.length) : 0;
    document.getElementById('heroSubText').textContent =
      now.toLocaleDateString('tr-TR',{dateStyle:'full'}) + '  ·  ' + tasks.filter(t=>open(t)&&due(t)===today).length + ' bekleyen görev';
    const dateAt = i => new Date(now.getFullYear(), now.getMonth(), now.getDate()+i, 12);
    const short = d => d.toLocaleDateString('tr-TR',{day:'numeric',month:'short'});
    function draw(focus) {
      const days = Array.from({length:7},(_,i)=>dateAt(offset+i));
      const items = selected==='late' ? overdue : tasks.filter(t=>due(t)===selected).sort((a,b)=>Number(open(b))-Number(open(a)));
      root.innerHTML = `
        <article class="fa-card">
          <div class="fa-head"><h2>İş planı</h2>
            <button data-act="new" class="fa-add">＋ Görev ekle</button></div>
          <div class="fa-head fa-range">
            <button data-act="prev" aria-label="Önceki hafta">‹</button>
            <b>${short(days[0])} – ${short(days[6])}</b>
            <button data-act="next" aria-label="Sonraki hafta">›</button>
            <button data-act="today">Bugün</button>
            <button data-act="late" aria-pressed="${selected==='late'}">Geciken · ${overdue.length}</button>
          </div>
          <div class="fa-days">${days.map(d=>{
            const n = tasks.filter(t=>open(t)&&due(t)===key(d)).length;
            return `<button data-act="${key(d)}" aria-pressed="${selected===key(d)}" aria-label="${d.toLocaleDateString('tr-TR',{dateStyle:'full'})}, ${n} bekleyen görev">
              ${d.toLocaleDateString('tr-TR',{weekday:'short'})}<strong>${d.getDate()}</strong><i class="${n?'busy':''}"></i></button>`;
          }).join('')}</div>
          <div class="fa-list" aria-live="polite">${items.map((t,i)=>`
            <button class="fa-row" data-edit="${i}"><span>${esc(t.title)}
            <small>${esc(due(t).split('-').reverse().join('.'))} · ${esc(t.priority || 'Normal')}</small></span>
            <b>${esc(t.status || 'Bekliyor')} ›</b></button>`).join('') ||
            `<p>${selected==='late'?'Gecikmiş görev yok.':'Bu gün için görev planlanmadı.'}</p>`}</div>
        </article>
        <article class="fa-card">
          <div class="fa-head"><h2>Stok kontrolü</h2><button data-go="stock">Depoyu aç ↗</button></div>
          <div class="fa-summary">
            <div class="fa-ring" style="--pct:${pct}%;--rest:${stock.length?'#ef9656':'var(--border)'}"><strong>${stock.length?'%'+pct:'—'}</strong></div>
            <div><b>${stock.length-low.length} / ${stock.length} ürün</b><small>Alt sınırın üzerinde</small></div>
          </div>
          <div class="fa-head"><b>Kritik stok · ${low.length}</b><button data-act="csv" ${low.length?'':'disabled'}>CSV indir ↓</button></div>
          <div class="fa-list">${low.map(s=>`<div class="fa-row"><span>${esc(s.name)}</span><b>${fmt(s.amount)} / ${fmt(s.min_limit||0)} ${esc(s.unit||'kg')}</b></div>`).join('') ||
            `<p>${stock.length?'Tüm ürünler alt sınırın üzerinde.':'Henüz stok kaydı yok.'}</p>`}</div>
        </article>`;
      if (focus) root.querySelector('[data-act="'+focus+'"]')?.focus({preventScroll:true});
      root.onclick = e => {
        const btn = e.target.closest('button');
        if (!btn) return;
        if (btn.dataset.edit !== undefined) return CinarModules.openTaskModal(state,reload,items[btn.dataset.edit]);
        const act = btn.dataset.act;
        if (!act) return;
        if (act==='csv') return download(low,today);
        if (act==='new') return CinarModules.openTaskModal(state,reload,null,selected==='late'?today:selected);
        if (act==='prev'||act==='next') {
          offset += act==='next'?7:-7;
          selected = key(dateAt(offset));
        } else if (act==='today') { offset=0; selected=today; }
        else selected=act;
        draw(act);
      };
    }
    draw();
  }
  return {render};
})();
