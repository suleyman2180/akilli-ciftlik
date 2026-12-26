/**
 * Tüm 18 Çiftlik Modülü + Rehber + Hayvan 9 Sekmeli Detay + AI Onay Akışı
 */
window.CinarModules = (() => {
  const { esc, money, toast, openFormDialog, confirmAction, openDrawer, renderField, renderTable, initTabs } = window.CinarUI;
  const api = window.CinarAPI;

  const meta = {
    farms: { title: 'İşletmeler', desc: 'Çiftlik ve işletme yerleşkelerini, adres ve iletişim bilgilerini yönetin.', addLabel: 'Yeni İşletme' },
    fields: { title: 'Arazi ve Harita', desc: 'Tarla, mera, bahçe ve su kaynaklarını harita üzerinde çizin ve yönetin.', addLabel: 'Yeni Arazi' },
    crops: { title: 'Bitkisel Üretim', desc: 'Ekim sezonları, gübreleme, sulama, hasat ve verim kayıtlarını takip edin.', addLabel: 'Yeni Ekim Kaydı' },
    animals: { title: 'Hayvanlar', desc: 'Hayvan kimlik, soy ağacı, fotoğraf, konum ve tüm yaşam döngüsü kayıtları.', addLabel: 'Yeni Hayvan' },
    health: { title: 'Sağlık ve Veteriner', desc: 'Aşı takvimi, hastalık, tedavi, veteriner ziyaretleri ve gebelik takibi.', addLabel: 'Yeni Sağlık Kaydı' },
    barns: { title: 'Ahırlar ve Barınaklar', desc: 'Ahır kapasiteleri, bölmeler, doluluk oranları ve hayvan transferleri.', addLabel: 'Yeni Ahır' },
    stock: { title: 'Yem ve Stok', desc: 'Yem stokları, depo giriş/çıkış hareketleri ve kritik seviye uyarıları.', addLabel: 'Yeni Stok Kalemi' },
    finance: { title: 'Finans ve Muhasebe', desc: 'Gelir/gider hareketleri, borç/alacak takibi ve kâr-zarar analizi.', addLabel: 'Yeni Finans Kaydı' },
    equipment: { title: 'Araç ve Ekipman', desc: 'Traktör, tarım makineleri, araçlar ve bakım geçmişi.', addLabel: 'Yeni Ekipman' },
    employees: { title: 'Çalışanlar ve Görevler', desc: 'Personel listesi ve tarla/hayvan/ekipman bağlantılı günlük iş takibi.', addLabel: 'Yeni Görev' },
    contacts: { title: 'Müşteriler ve Tedarikçiler', desc: 'Müşteri ve tedarikçi rehberi ile cari iletişim bilgileri.', addLabel: 'Yeni Kişi / Firma' },
    orders: { title: 'Satış ve Siparişler', desc: 'Hayvan, süt ve hasat satış siparişleri ile otomatik finans entegrasyonu.', addLabel: 'Yeni Sipariş' },
    calendar: { title: 'Takvim', desc: 'Görevler, aşı tarihleri, hasat planları ve işletme etkinlikleri.', addLabel: 'Yeni Etkinlik' },
    ai: { title: 'AI Asistanı', desc: 'İşletme verilerinize dayalı sohbet, sesli komut, fotoğraf analizi ve onaylı işlem taslakları.', addLabel: null },
    reports: { title: 'Raporlar', desc: 'Gerçek kayıtlarla beslenen finans, hayvancılık ve tarımsal üretim analizleri.', addLabel: null },
    notifications: { title: 'Bildirimler', desc: 'Düşük stok, yaklaşan aşı ve hava durumu uyarıları.', addLabel: null },
    settings: { title: 'Ayarlar', desc: 'API anahtarları, harita/hava durumu sağlayıcıları ve yedekleme yönetimi.', addLabel: null },
    guide: { title: 'Rehber', desc: 'Akıllı Çiftlik Yönetim Platformu kullanım ve kurulum rehberi.', addLabel: null },
  };

  function compressImage(file, max = 900, quality = 0.78) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = () => {
        const img = new Image();
        img.onerror = reject;
        img.onload = () => {
          const scale = Math.min(1, max / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function statusBadge(s) {
    const low = String(s || '').toLowerCase();
    if (['aktif', 'tamamlandı', 'tamamlandi', 'teslim edildi', 'onaylandı', 'hasat_edildi'].includes(low)) {
      return `<span class="badge badge-green">${esc(s)}</span>`;
    }
    if (['bekliyor', 'hazırlanıyor', 'bakimda', 'gebe', 'takipte', 'devam ediyor'].includes(low)) {
      return `<span class="badge badge-orange">${esc(s)}</span>`;
    }
    if (['iptal edildi', 'arizali', 'borc'].includes(low)) {
      return `<span class="badge badge-red">${esc(s)}</span>`;
    }
    return `<span class="badge badge-gray">${esc(s || '—')}</span>`;
  }

  function applyBrandSettings(s) {
    const name = (s?.brand_name || 'Güven Kasap').trim();
    const sub = (s?.brand_subtitle || 'Akıllı Çiftlik Platformu').trim();
    const logo = (s?.brand_logo || '').trim();
    document.title = `${name} | ${sub}`;
    ['authBrandName', 'sidebarBrandName'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.textContent = name.toUpperCase();
    });
    ['authBrandSub', 'sidebarBrandSub'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.textContent = sub.toUpperCase();
    });
    ['authBrandMark', 'sidebarBrandMark'].forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      if (logo) {
        el.innerHTML = '';
        const img = document.createElement('img');
        img.src = logo;
        img.alt = name;
        img.style.cssText = 'width:100%;height:100%;object-fit:contain;border-radius:8px;background:#fff;padding:2px';
        img.onerror = () => { el.textContent = name.charAt(0).toUpperCase(); };
        el.appendChild(img);
      } else {
        el.textContent = name.charAt(0).toUpperCase();
      }
    });
  }

  function render(page, state, reload) {
    window._cinarReload = reload;
    applyBrandSettings(state.settings);
    const m = meta[page] || meta.animals;
    const summaryEl = document.getElementById('moduleSummaryStrip');
    const customTop = document.getElementById('moduleCustomTop');
    const tablePanel = document.getElementById('moduleTablePanel');
    const filterBar = document.getElementById('moduleFilterBar');
    const headActions = document.getElementById('moduleHeadActions');
    const addBtn = document.getElementById('addRecord');

    document.getElementById('moduleTitle').textContent = m.title;
    document.getElementById('moduleDesc').textContent = m.desc;
    document.getElementById('pageCrumb').textContent = m.title;
    summaryEl.classList.add('hidden'); summaryEl.innerHTML = '';
    customTop.classList.add('hidden'); customTop.innerHTML = '';
    tablePanel.classList.remove('hidden');
    filterBar.innerHTML = '';
    document.getElementById('searchInput').value = '';

    // Varsayılan başlık aksiyonlarını sıfırla
    headActions.querySelectorAll('.extra-head-btn').forEach(b => b.remove());
    if (m.addLabel) {
      addBtn.style.display = 'inline-flex';
      addBtn.innerHTML = `<i data-lucide="plus"></i> ${esc(m.addLabel)}`;
    } else {
      addBtn.style.display = 'none';
    }

    const activeFarm = (state.farms || []).find(f => Number(f.id) === Number(state.active_farm_id)) || state.farms?.[0];

    // 1. İŞLETMELER
    if (page === 'farms') {
      const rows = state.farms || [];
      const docs = state.farm_documents || [];
      const photos = state.farm_photos || [];
      if (activeFarm) {
        customTop.classList.remove('hidden');
        customTop.innerHTML = `
          <div class="panel">
            <div class="panel-head" style="align-items:center;gap:14px">
              ${activeFarm.logo_url ? `<img src="${esc(activeFarm.logo_url)}" alt="${esc(activeFarm.name)}" style="height:56px;max-width:160px;object-fit:contain;border-radius:8px;background:#fff;padding:4px;border:1px solid var(--border)">` : ''}
              <div style="flex:1">
                <span class="section-kicker">AKTİF İŞLETME (VERİ İZOLASYONU AKTİF)</span>
                <h3>${esc(activeFarm.name)}</h3>
                <p>${esc(activeFarm.address || '')} · ${esc(activeFarm.phone || '')} · ${esc(activeFarm.email || '')}</p>
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap">
                <button type="button" class="btn-outline" id="addFarmDocBtn">+ Tapu / Belge</button>
                <button type="button" class="btn-outline" id="addFarmPhotoBtn">+ Galeri Fotoğrafı</button>
              </div>
            </div>
            <div class="grid-2" style="margin-top:14px">
              <div>
                <h4 style="margin:0 0 8px">Belgeler (${docs.length})</h4>
                ${docs.length ? docs.map(d => `<div class="kv-item" style="margin-bottom:6px;display:flex;justify-content:space-between;align-items:center"><div><strong>${esc(d.title)}</strong> <small>(${esc(d.doc_type)})</small></div><a href="${esc(d.file_path)}" target="_blank" class="text-link">Aç</a></div>`).join('') : '<small style="color:var(--muted)">Henüz tapu veya ruhsat belgesi eklenmedi.</small>'}
              </div>
              <div>
                <h4 style="margin:0 0 8px">İşletme Fotoğraf Galerisi (${photos.length})</h4>
                <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:8px">
                  ${photos.length ? photos.map(p => `<figure style="margin:0;border:1px solid var(--border);border-radius:8px;overflow:hidden"><img src="${esc(p.file_path)}" alt="${esc(p.caption || '')}" style="width:100%;height:78px;object-fit:cover;display:block"><figcaption style="font-size:11px;padding:4px 6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(p.caption || '')}</figcaption></figure>`).join('') : '<small style="color:var(--muted)">Galeri boş.</small>'}
                </div>
              </div>
            </div>
          </div>`;
        setTimeout(() => {
          const docBtn = document.getElementById('addFarmDocBtn');
          if (docBtn) docBtn.onclick = () => openFarmDocModal(activeFarm.id, reload);
          const phoBtn = document.getElementById('addFarmPhotoBtn');
          if (phoBtn) phoBtn.onclick = () => openFarmPhotoModal(activeFarm.id, reload);
        }, 0);
      }

      document.getElementById('recordCount').textContent = `${rows.length} işletme`;
      document.getElementById('moduleContent').innerHTML = renderTable({
        caption: 'İşletmeler listesi',
        columns: [
          { label: 'İşletme Adı', render: r => `<div style="display:flex;align-items:center;gap:8px">${r.logo_url ? `<img src="${esc(r.logo_url)}" alt="" style="height:26px;width:26px;object-fit:contain;border-radius:4px;background:#fff">` : ''}<strong>${esc(r.name)}</strong>${Number(r.id) === Number(state.active_farm_id) ? ' <span class="badge badge-green">Aktif</span>' : ''}</div>` },
          { label: 'İl / İlçe', render: r => esc([r.city, r.district].filter(Boolean).join(' / ') || '—') },
          { label: 'Telefon', key: 'phone' },
          { label: 'Konum (GPS)', render: r => r.latitude ? `${r.latitude}, ${r.longitude}` : '—' },
          { label: 'İşlem', render: r => `<div class="row-actions">
            <button type="button" class="btn-xs" onclick="window._cinarSwitchFarm(${r.id})">Seç</button>
            <button type="button" class="btn-xs" onclick="window._cinarEditFarm(${r.id})">Düzenle</button>
          </div>` }
        ],
        rows
      });
      addBtn.onclick = () => openFarmModal(null, reload);
    }

    // 2. ARAZİ VE HARİTA
    else if (page === 'fields') {
      const rows = state.fields || [];
      const totalDekar = rows.reduce((a, b) => a + Number(b.area_dekar || 0), 0);
      summaryEl.classList.remove('hidden');
      summaryEl.innerHTML = `
        <article class="stat-card"><div class="stat-top"><span>Toplam Arazi</span></div><strong>${rows.length}</strong></article>
        <article class="stat-card"><div class="stat-top"><span>Toplam Dekar</span></div><strong>${totalDekar.toLocaleString('tr-TR')} da</strong></article>
        <article class="stat-card"><div class="stat-top"><span>Toplam Hektar</span></div><strong>${(totalDekar / 10).toFixed(2)} ha</strong></article>
        <article class="stat-card"><div class="stat-top"><span>Harita Sağlayıcı</span></div><strong>${esc(state.settings?.map_provider || 'osm')}</strong></article>
      `;

      const expBtn = document.createElement('button');
      expBtn.type = 'button';
      expBtn.className = 'btn-outline extra-head-btn';
      const parcelBtn = document.createElement('button');
      parcelBtn.type = 'button';
      parcelBtn.className = 'btn-outline extra-head-btn';
      parcelBtn.textContent = 'Ada / Parsel ile ekle';
      parcelBtn.onclick = () => openFieldModal({parcelMode:true},reload);
      headActions.prepend(parcelBtn);
      expBtn.textContent = 'GeoJSON Dışa Aktar';
      expBtn.onclick = () => window.CinarMap.exportGeoJson(rows);
      headActions.prepend(expBtn);

      customTop.classList.remove('hidden');
      customTop.innerHTML = `
        <div class="panel">
          <div class="map-toolbar">
            <div><span class="section-kicker">İNTERAKTİF HARİTA</span><h3>Arazi Sınırları ve Konumlar</h3></div>
            <small style="color:var(--muted)">Sol üstteki çizim araçlarıyla çokgen çizerek otomatik dekar hesabı yapabilirsiniz.</small>
          </div>
          <div id="fieldsMap" class="map-container"></div>
        </div>`;

      setTimeout(() => {
        window.CinarMap.renderFieldsMap('fieldsMap', {
          farm: activeFarm,
          fields: rows,
          barns: state.barns || [],
          provider: state.settings?.map_provider || 'osm',
          onFieldClick: (f) => openFieldDetail(f, state),
          onPolygonCreated: ({ geojson, dekar, lat, lng }) => {
            openFieldModal({ area_dekar: dekar, area_hectare: (dekar / 10).toFixed(4), latitude: lat.toFixed(6), longitude: lng.toFixed(6), polygon_geojson: JSON.stringify(geojson) }, reload);
          }
        });
      }, 50);

      document.getElementById('recordCount').textContent = `${rows.length} arazi`;
      document.getElementById('moduleContent').innerHTML = renderTable({
        caption: 'Araziler listesi',
        columns: [
          { label: 'Arazi Adı', render: r => `<strong>${esc(r.name)}</strong>` },
          { label: 'Tür', render: r => statusBadge(r.field_type) },
          { label: 'İl / İlçe', render: r => esc([r.city, r.district].filter(Boolean).join(' / ') || '—') },
          { label: 'Ada / Parsel', render: r => r.parcel_no ? esc(r.neighborhood+' · '+r.block_no+'/'+r.parcel_no) : '—' },
          { label: 'Büyüklük', render: r => `${Number(r.area_dekar || 0)} da (${Number(r.area_hectare || 0)} ha)` },
          { label: 'Toprak', key: 'soil_type' },
          { label: 'İşlem', render: r => `<div class="row-actions">
            <button type="button" class="btn-xs" onclick="window._cinarFieldDetail(${r.id})">Detay</button>
            <button type="button" class="btn-xs" onclick="window._cinarEditField(${r.id})">Düzenle</button>
            <button type="button" class="btn-xs danger" onclick="window._cinarDelete('fields',${r.id})">Sil</button>
          </div>` }
        ],
        rows
      });
      addBtn.onclick = () => openFieldModal(null, reload);
    }

    // 3. BİTKİSEL ÜRETİM
    else if (page === 'crops') {
      const rows = state.crops || [];
      const fieldMap = Object.fromEntries((state.fields || []).map(f => [Number(f.id), f.name]));
      const bySeason = {};
      rows.forEach(c => {
        const s = c.season || 'Belirsiz';
        if (!bySeason[s]) bySeason[s] = { cost: 0, rev: 0, harvest: 0, count: 0 };
        bySeason[s].cost += Number(c.production_cost || 0);
        bySeason[s].rev += Number(c.sales_revenue || 0);
        bySeason[s].harvest += Number(c.harvest_amount || 0);
        bySeason[s].count++;
      });
      const seasonsHtml = Object.entries(bySeason).map(([s, v]) => `<div class="kv-item"><strong>Sezon ${esc(s)} (${v.count} ekim)</strong><small>Maliyet: ${money(v.cost)} · Gelir: ${money(v.rev)} · Hasat: ${v.harvest.toLocaleString('tr-TR')} kg</small></div>`).join('');
      customTop.classList.remove('hidden');
      customTop.innerHTML = `<div class="panel"><div class="panel-head"><div><span class="section-kicker">SEZON KARŞILAŞTIRMASI</span><h3>Sezonlara Göre Üretim Özeti</h3></div></div><div class="kv-grid" style="margin-top:10px">${seasonsHtml || '<small style="color:var(--muted)">Henüz ekim kaydı yok.</small>'}</div></div>`;

      document.getElementById('recordCount').textContent = `${rows.length} ekim kaydı`;
      document.getElementById('moduleContent').innerHTML = renderTable({
        caption: 'Bitkisel üretim kayıtları',
        columns: [
          { label: 'Ürün / Çeşit', render: r => `<strong>${esc(r.crop_name)}</strong><br><small>${esc(r.seed_type || '')}</small>` },
          { label: 'Arazi', render: r => esc(fieldMap[Number(r.field_id)] || '—') },
          { label: 'Sezon', key: 'season' },
          { label: 'Ekim / Tahmini Hasat', render: r => `${esc(r.sowing_date || '—')} → ${esc(r.expected_harvest_date || '—')}` },
          { label: 'Maliyet / Gelir', render: r => `${money(r.production_cost)} / ${money(r.sales_revenue)}` },
          { label: 'Durum', render: r => statusBadge(r.status) },
          { label: 'İşlem', render: r => `<div class="row-actions">
            <button type="button" class="btn-xs" onclick="window._cinarCropOp(${r.id})">+ İşlem</button>
            <button type="button" class="btn-xs" onclick="window._cinarCropSale(${r.id})">Satış</button>
            <button type="button" class="btn-xs" onclick="window._cinarEditCrop(${r.id})">Düzenle</button>
            <button type="button" class="btn-xs danger" onclick="window._cinarDelete('crops',${r.id})">Sil</button>
          </div>` }
        ],
        rows
      });
      addBtn.onclick = () => openCropModal(state, reload);
    }

    // 4. HAYVANLAR
    else if (page === 'animals') {
      const rows = (state.animals || []).filter(a => (a.status || 'aktif') === 'aktif');
      let viewMode = window._cinarAnimalView || 'cards';
      filterBar.innerHTML = `
        <select id="animalTypeFilter" aria-label="Tür filtrele">
          <option value="">Tüm Türler</option>
          <option value="Büyükbaş">Büyükbaş</option>
          <option value="Küçükbaş">Küçükbaş</option>
          <option value="Kanatlı">Kanatlı</option>
        </select>
        <button type="button" class="btn-outline" id="toggleAnimalViewBtn">${viewMode === 'cards' ? 'Tablo Görünümü' : 'Kart Görünümü'}</button>`;

      const csvAnimalBtn = document.createElement('button');
      csvAnimalBtn.type = 'button';
      csvAnimalBtn.className = 'btn-outline extra-head-btn';
      csvAnimalBtn.textContent = 'CSV / Excel İndir';
      csvAnimalBtn.onclick = () => window.CinarVisuals.exportCsv(
        `hayvanlar-${new Date().toISOString().slice(0, 10)}.csv`,
        ['Küpe No', 'Ad', 'Tür', 'Irk', 'Cinsiyet', 'Yaş', 'Ahır', 'Bölme'],
        rows.map(r => [r.tag_id, r.name || '', r.type, r.breed || '', r.sex, r.age || '', r.barn_name || '', r.compartment_name || ''])
      );
      headActions.prepend(csvAnimalBtn);

      const renderAnimalsView = () => {
        const val = document.getElementById('animalTypeFilter')?.value || '';
        const q = (document.getElementById('searchInput')?.value || '').toLocaleLowerCase('tr');
        const filtered = rows.filter(r =>
          (!val || r.type === val) &&
          (!q || `${r.name} ${r.tag_id} ${r.breed} ${r.barn_name}`.toLocaleLowerCase('tr').includes(q))
        );
        document.getElementById('recordCount').textContent = `${filtered.length} aktif hayvan`;
        const box = document.getElementById('moduleContent');
        if (viewMode === 'cards') {
          if (!filtered.length) {
            box.innerHTML = '<div class="empty-state"><div class="empty-icon"><i data-lucide="inbox"></i></div><b>Kayıtlı hayvan yok</b><p>Yeni hayvan ekleyerek başlayabilirsiniz.</p></div>';
          } else {
            box.innerHTML = `<div class="animal-cards-grid">${filtered.map(r => `
              <article class="animal-visual-card">
                <div class="avc-media">
                  ${r.photo ? `<img src="${esc(r.photo)}" alt="${esc(r.name)}">` : window.CinarVisuals.renderAnimalPortraitSvg(r.type, r.sex)}
                </div>
                <div class="avc-head">
                  <strong>${esc(r.name || 'İsimsiz hayvan')}</strong>
                  <span class="badge badge-orange">${esc(r.tag_id || r.id)}</span>
                </div>
                <div class="avc-meta">
                  <span>${esc(r.type)} · ${esc(r.breed || 'Irk belirtilmedi')}</span>
                  <span>${esc(r.sex)} · ${esc(r.age || 'Yaş yok')}</span>
                  <span>Ahır: <b>${esc([r.barn_name, r.compartment_name].filter(Boolean).join(' / ') || 'Atanmadı')}</b></span>
                </div>
                <div class="row-actions">
                  <button type="button" class="btn-xs" onclick="window._cinarAnimalDetail(${r.id})">Detay</button>
                  <button type="button" class="btn-xs" onclick="window._cinarEditAnimal(${r.id})">Düzenle</button>
                  <button type="button" class="btn-xs" onclick="window._cinarTransferAnimal(${r.id})">Transfer</button>
                  <button type="button" class="btn-xs danger" onclick="window._cinarArchiveAnimal(${r.id})">Arşivle</button>
                </div>
              </article>`).join('')}</div>`;
          }
        } else {
          box.innerHTML = renderTable({
            caption: 'Hayvanlar listesi',
            columns: [
              { label: 'Küpe / ID', render: r => `<strong>${esc(r.tag_id || r.id)}</strong>` },
              { label: 'Adı', render: r => `${r.photo ? `<img class="table-animal-photo" src="${esc(r.photo)}" alt="">` : ''}<strong>${esc(r.name || 'İsimsiz hayvan')}</strong>` },
              { label: 'Tür / Irk', render: r => `${esc(r.type)} · ${esc(r.breed || '—')}` },
              { label: 'Cinsiyet / Yaş', render: r => `${esc(r.sex)} · ${esc(r.age || '—')}` },
              { label: 'Ahır / Bölme', render: r => esc([r.barn_name, r.compartment_name].filter(Boolean).join(' / ') || '—') },
              { label: 'İşlem', render: r => `<div class="row-actions">
                <button type="button" class="btn-xs" onclick="window._cinarAnimalDetail(${r.id})">Detay</button>
                <button type="button" class="btn-xs" onclick="window._cinarEditAnimal(${r.id})">Düzenle</button>
                <button type="button" class="btn-xs" onclick="window._cinarTransferAnimal(${r.id})">Transfer</button>
                <button type="button" class="btn-xs danger" onclick="window._cinarArchiveAnimal(${r.id})">Arşivle</button>
              </div>` }
            ],
            rows: filtered
          });
        }
        window.CinarIcons.refresh();
      };

      renderAnimalsView();
      document.getElementById('animalTypeFilter').onchange = renderAnimalsView;
      document.getElementById('searchInput').oninput = renderAnimalsView;
      document.getElementById('toggleAnimalViewBtn').onclick = () => {
        viewMode = viewMode === 'cards' ? 'table' : 'cards';
        window._cinarAnimalView = viewMode;
        document.getElementById('toggleAnimalViewBtn').textContent = viewMode === 'cards' ? 'Tablo Görünümü' : 'Kart Görünümü';
        renderAnimalsView();
      };
      addBtn.onclick = () => openAnimalModal(state, null, reload);
    }

    // 5. SAĞLIK VE VETERİNER
    else if (page === 'health') {
      const rows = state.health_records || [];
      const animalMap = Object.fromEntries((state.animals || []).map(a => [Number(a.id), `${a.name} (${a.tag_id})`]));
      const breedBtn = document.createElement('button');
      breedBtn.type = 'button';
      breedBtn.className = 'btn-outline extra-head-btn';
      breedBtn.textContent = '+ Gebelik / Doğum';
      breedBtn.onclick = () => openBreedingModal(state, reload);
      headActions.prepend(breedBtn);

      document.getElementById('recordCount').textContent = `${rows.length} sağlık kaydı`;
      document.getElementById('moduleContent').innerHTML = renderTable({
        caption: 'Sağlık ve veteriner kayıtları',
        columns: [
          { label: 'Hayvan', render: r => `<strong>${esc(animalMap[Number(r.animal_id)] || r.animal_id)}</strong>` },
          { label: 'Tür', render: r => statusBadge(r.record_type) },
          { label: 'Başlık / İşlem', key: 'title' },
          { label: 'Tarih / Sonraki Kontrol', render: r => `${esc(r.record_date)} ${r.next_check_date ? `→ <b>${esc(r.next_check_date)}</b>` : ''}` },
          { label: 'Veteriner / İlaç', render: r => esc([r.veterinarian, r.medication].filter(Boolean).join(' · ') || '—') },
          { label: 'Maliyet', render: r => money(r.cost) },
          { label: 'İşlem', render: r => `<button type="button" class="btn-xs danger" onclick="window._cinarDelete('health',${r.id})">Sil</button>` }
        ],
        rows
      });
      addBtn.onclick = () => openHealthModal(state, reload);
    }

    // 6. AHIRLAR VE BARINAKLAR
    else if (page === 'barns') {
      const rows = state.barns || [];
      const comps = state.compartments || [];
      const animals = state.animals || [];
      const stock = state.stock_items || [];
      document.getElementById('recordCount').textContent = `${rows.length} ahır / barınak`;
      document.getElementById('moduleContent').innerHTML = rows.length
        ? `<div class="visual-barn-grid">${rows.map(b => window.CinarVisuals.renderBarnSceneCard(b, animals, stock, comps)).join('')}</div>`
        : '<div class="empty-state"><div class="empty-icon"><i data-lucide="warehouse"></i></div><b>Henüz ahır eklenmemiş</b><p>Yeni ahır veya ağıl ekleyerek hayvan ve saman durumunu görsel olarak izleyin.</p></div>';
      addBtn.onclick = () => openBarnModal(reload);
    }

    // 7. YEM VE STOK
    else if (page === 'stock') {
      const rows = state.stock_items || [];
      const movements = state.stock_movements || [];
      const recipes = state.feed_recipes || [];
      const stockMap = Object.fromEntries(rows.map(s => [Number(s.id), s]));
      const activeAnimals = (state.animals || []).filter(a => (a.status || 'aktif') === 'aktif').length;
      const totalDailyFeedCost = rows.reduce((a, b) => a + (Number(b.daily_consumption || 0) * Number(b.unit_cost || 0)), 0);
      const costPerAnimal = activeAnimals > 0 ? totalDailyFeedCost / activeAnimals : 0;
      summaryEl.classList.remove('hidden');
      summaryEl.innerHTML = `
        <article class="stat-card"><div class="stat-top"><span>Stok Kalemi</span></div><strong>${rows.length}</strong></article>
        <article class="stat-card"><div class="stat-top"><span>Kritik Stok</span></div><strong style="color:#c94b12">${rows.filter(r => Number(r.amount) <= Number(r.min_limit || 0)).length}</strong></article>
        <article class="stat-card"><div class="stat-top"><span>Günlük Yem Maliyeti</span></div><strong>${money(totalDailyFeedCost)}</strong></article>
        <article class="stat-card"><div class="stat-top"><span>Hayvan Başına / Gün</span></div><strong>${money(costPerAnimal)}</strong></article>
      `;

      const milkBtn = document.createElement('button');
      milkBtn.type = 'button';
      milkBtn.className = 'btn-outline extra-head-btn';
      milkBtn.textContent = '+ Süt / Sıvı Kabı';
      milkBtn.onclick = () => openStockModal(state, reload, { name: 'Günlük Süt Tankı', category: 'Süt / Ürün', unit: 'litre', amount: 120, min_limit: 40 });
      headActions.prepend(milkBtn);

      const movBtn = document.createElement('button');
      movBtn.type = 'button';
      movBtn.className = 'btn-outline extra-head-btn';
      movBtn.textContent = 'Stok Giriş / Çıkış';
      movBtn.onclick = () => openStockMovementModal(state, reload);
      headActions.prepend(movBtn);

      const recBtn = document.createElement('button');
      recBtn.type = 'button';
      recBtn.className = 'btn-outline extra-head-btn';
      recBtn.textContent = '+ Yem Reçetesi';
      recBtn.onclick = () => openRecipeModal(state, reload);
      headActions.prepend(recBtn);

      customTop.classList.remove('hidden');
      customTop.innerHTML = `<div class="panel"><div class="panel-head"><div><span class="section-kicker">YEM REÇETELERİ</span><h3>Tanımlı Reçeteler (${recipes.length})</h3><p>Uygulandığında stoktan otomatik düşülür (negatif stok engellenir).</p></div></div>
        <div class="kv-grid" style="margin-top:10px">${recipes.length ? recipes.map(rc => {
          const ings = typeof rc.ingredients === 'string' ? (JSON.parse(rc.ingredients || '[]') || []) : (rc.ingredients || []);
          const ingSummary = ings.map(ig => `${stockMap[Number(ig.stock_item_id)]?.name || '#' + ig.stock_item_id}: ${ig.quantity}`).join(' · ');
          return `<div class="kv-item" style="display:flex;justify-content:space-between;align-items:center;gap:8px"><div><strong>${esc(rc.name)}</strong><br><small>${esc(rc.target_group || 'Genel')}${ingSummary ? ' · ' + esc(ingSummary) : ''}</small></div><div class="row-actions"><button type="button" class="btn-xs" onclick="window._cinarApplyRecipe(${rc.id})">Uygula</button><button type="button" class="btn-xs danger" onclick="window._cinarDelete('feed-recipes',${rc.id})">Sil</button></div></div>`;
        }).join('') : '<small style="color:var(--muted)">Henüz yem reçetesi tanımlanmamış.</small>'}</div></div>`;

      let stockTab = window._cinarStockTab || 'visual';
      filterBar.innerHTML = `
        <button type="button" class="btn-outline" id="stockTabToggle">${stockTab === 'visual' ? `Hareket Geçmişi (${movements.length})` : 'Görsel Kaplar ve Balyalar'}</button>`;

      const renderStockView = () => {
        const box = document.getElementById('moduleContent');
        if (stockTab === 'visual') {
          document.getElementById('recordCount').textContent = `${rows.length} stok / kap`;
          box.innerHTML = rows.length
            ? `<div class="visual-stock-grid">${rows.map(s => window.CinarVisuals.renderStockVisualCard(s)).join('')}</div>`
            : '<div class="empty-state"><div class="empty-icon"><i data-lucide="package"></i></div><b>Henüz stok kaydı yok</b><p>Saman balyası, yem silosu veya süt kabı ekleyebilirsiniz.</p></div>';
        } else {
          document.getElementById('recordCount').textContent = `${movements.length} hareket`;
          box.innerHTML = renderTable({
            caption: 'Stok hareket geçmişi',
            columns: [
              { label: 'Tarih', key: 'movement_date' },
              { label: 'Ürün', render: r => `<strong>${esc(stockMap[Number(r.stock_item_id)]?.name || '#' + r.stock_item_id)}</strong>` },
              { label: 'Tür', render: r => r.movement_type === 'giris' ? '<span class="badge badge-green">Giriş</span>' : '<span class="badge badge-orange">Çıkış</span>' },
              { label: 'Miktar', render: r => `<b>${Number(r.quantity).toLocaleString('tr-TR')} ${esc(stockMap[Number(r.stock_item_id)]?.unit || '')}</b>` },
              { label: 'Açıklama', key: 'notes' },
            ],
            rows: movements
          });
        }
        window.CinarIcons.refresh();
      };
      renderStockView();
      document.getElementById('stockTabToggle').onclick = () => {
        stockTab = stockTab === 'visual' ? 'history' : 'visual';
        window._cinarStockTab = stockTab;
        document.getElementById('stockTabToggle').textContent = stockTab === 'visual' ? `Hareket Geçmişi (${movements.length})` : 'Görsel Kaplar ve Balyalar';
        renderStockView();
      };
      addBtn.onclick = () => openStockModal(state, reload);
    }

    // 8. FİNANS VE MUHASEBE
    else if (page === 'finance') {
      const rows = state.transactions || [];
      const budgets = state.budgets || {};
      const inc = rows.filter(x => x.tx_type === 'Gelir').reduce((a, b) => a + Number(b.amount || 0), 0);
      const exp = rows.filter(x => x.tx_type === 'Gider').reduce((a, b) => a + Number(b.amount || 0), 0);
      summaryEl.classList.remove('hidden');
      summaryEl.innerHTML = `
        <article class="stat-card"><div class="stat-top"><span>Toplam Gelir</span></div><strong style="color:#1b6b3a">${money(inc)}</strong></article>
        <article class="stat-card"><div class="stat-top"><span>Toplam Gider</span></div><strong style="color:#c94b12">${money(exp)}</strong></article>
        <article class="stat-card"><div class="stat-top"><span>Net Kâr / Zarar</span></div><strong>${money(inc - exp)}</strong></article>
        <article class="stat-card"><div class="stat-top"><span>Kayıtlı İşlem</span></div><strong>${rows.length}</strong></article>
      `;

      const salBtn = document.createElement('button');
      salBtn.type = 'button';
      salBtn.className = 'btn-outline extra-head-btn';
      salBtn.textContent = 'Aylık Maaş Gideri';
      salBtn.onclick = async () => {
        const res = await api.request('finance/generate-salaries', { method: 'POST', bodyObj: { month: new Date().toISOString().slice(0, 7) } });
        toast(`${res.created} personel için maaş gideri oluşturuldu.`);
        reload();
      };
      headActions.prepend(salBtn);

      const budBtn = document.createElement('button');
      budBtn.type = 'button';
      budBtn.className = 'btn-outline extra-head-btn';
      budBtn.textContent = '+ Bütçe Hedefi';
      budBtn.onclick = () => openBudgetModal(reload);
      headActions.prepend(budBtn);

      const debtBtn = document.createElement('button');
      debtBtn.type = 'button';
      debtBtn.className = 'btn-outline extra-head-btn';
      debtBtn.textContent = '+ Borç / Alacak';
      debtBtn.onclick = () => openDebtModal(reload);
      headActions.prepend(debtBtn);

      const csvBtn = document.createElement('button');
      csvBtn.type = 'button';
      csvBtn.className = 'btn-outline extra-head-btn';
      csvBtn.textContent = 'CSV / Excel İndir';
      csvBtn.onclick = () => window.CinarVisuals.exportCsv(
        `finans-${new Date().toISOString().slice(0, 10)}.csv`,
        ['Tarih', 'Tür', 'Kategori', 'Tutar', 'Ödeme Yöntemi', 'Açıklama'],
        rows.map(r => [r.tx_date, r.tx_type, r.category, r.amount, r.payment_method || 'Nakit', r.description || ''])
      );
      headActions.prepend(csvBtn);

      const debts = state.debts || [];
      const todayIso = new Date().toISOString().slice(0, 10);
      const budgetEntries = Object.entries(budgets);
      if (budgetEntries.length || debts.length) {
        customTop.classList.remove('hidden');
        const budgetSection = budgetEntries.length ? `
          <div class="panel" style="margin-bottom:14px">
            <div class="panel-head"><div><span class="section-kicker">İŞLETME BÜTÇESİ</span><h3>Aylık Gider Limitleri</h3></div></div>
            <div class="kv-grid" style="margin-top:10px">${budgetEntries.map(([cat, lim]) => {
              const spent = rows.filter(t => t.tx_type === 'Gider' && t.category === cat).reduce((a, b) => a + Number(b.amount || 0), 0);
              return `<div class="kv-item"><strong>${esc(cat)}</strong><small>${money(spent)} / ${money(lim)} ${spent > lim ? '<span class="badge badge-red">Aşıldı</span>' : '<span class="badge badge-green">Kontrol Altında</span>'}</small></div>`;
            }).join('')}</div>
          </div>` : '';
        const debtSection = debts.length ? `
          <div class="panel">
            <div class="panel-head"><div><span class="section-kicker">CARİ TAKİP</span><h3>Borç ve Alacaklar (${debts.length})</h3><p>Tahsilat veya ödeme işlendiğinde otomatik finans kaydı oluşur.</p></div></div>
            <div class="debt-cards-grid">${debts.map(d => {
              const tot = Math.max(0.01, Number(d.amount || 0));
              const paid = Math.min(tot, Number(d.paid_amount || 0));
              const rem = Math.max(0, tot - paid);
              const pct = Math.min(100, Math.round((paid / tot) * 100));
              const isOverdue = d.status !== 'kapandi' && d.due_date && d.due_date < todayIso;
              return `
                <div class="debt-card ${isOverdue ? 'is-overdue' : ''}">
                  <div class="debt-head">
                    <strong>${esc(d.party_name)}</strong>
                    <span class="badge ${d.record_type === 'alacak' ? 'badge-green' : 'badge-red'}">${d.record_type === 'alacak' ? 'Alacak' : 'Borç'}</span>
                  </div>
                  <div style="font-size:12px">Toplam: <b>${money(tot)}</b> · Kalan: <b>${money(rem)}</b></div>
                  <div class="vsc-track"><i style="width:${pct}%;background:${d.record_type === 'alacak' ? '#265940' : '#e85f1c'}"></i></div>
                  <small style="color:${isOverdue ? '#dc2626' : 'var(--muted)'}">${d.due_date ? 'Vade: ' + esc(d.due_date) + (isOverdue ? ' (Gecikmiş)' : '') : 'Vadesiz'} · ${esc(d.status)}</small>
                  <div class="row-actions">
                    ${rem > 0 ? `<button type="button" class="btn-xs" onclick="window._cinarPayDebt(${d.id})">${d.record_type === 'alacak' ? 'Tahsil Et' : 'Öde'}</button>` : '<span class="badge badge-green">Kapandı</span>'}
                    <button type="button" class="btn-xs danger" onclick="window._cinarDelete('debts',${d.id})">Sil</button>
                  </div>
                </div>`;
            }).join('')}</div>
          </div>` : '';
        customTop.innerHTML = budgetSection + debtSection;
      }

      document.getElementById('recordCount').textContent = `${rows.length} finansal işlem`;
      document.getElementById('moduleContent').innerHTML = renderTable({
        caption: 'Finansal işlemler',
        columns: [
          { label: 'Tür', render: r => r.tx_type === 'Gelir' ? '<span class="badge badge-green">Gelir</span>' : '<span class="badge badge-orange">Gider</span>' },
          { label: 'Kategori', render: r => `<strong>${esc(r.category)}</strong>` },
          { label: 'Tutar', render: r => `<strong>${money(r.amount)}</strong>` },
          { label: 'Tarih', key: 'tx_date' },
          { label: 'Ödeme / Açıklama', render: r => `${esc(r.payment_method || 'Nakit')} · ${esc(r.description || '—')}${r.document_path ? ` <a href="${esc(r.document_path)}" target="_blank" class="text-link">[Fiş]</a>` : ''}` },
          { label: 'İşlem', render: r => `<button type="button" class="btn-xs danger" onclick="window._cinarDelete('finance',${r.id})">Sil</button>` }
        ],
        rows
      });
      addBtn.onclick = () => openFinanceModal(state, reload);
    }

    // 9. ARAÇ VE EKİPMAN
    else if (page === 'equipment') {
      const rows = state.equipment || [];
      const maint = state.equipment_maintenance || [];
      const eqMap = Object.fromEntries(rows.map(e => [Number(e.id), e.name]));
      const fieldMap = Object.fromEntries((state.fields || []).map(f => [Number(f.id), f.name]));
      const totalMaint = maint.reduce((a, b) => a + Number(b.cost || 0), 0);
      summaryEl.classList.remove('hidden');
      summaryEl.innerHTML = `
        <article class="stat-card"><div class="stat-top"><span>Toplam Ekipman</span></div><strong>${rows.length}</strong></article>
        <article class="stat-card"><div class="stat-top"><span>Bakım Kaydı</span></div><strong>${maint.length}</strong></article>
        <article class="stat-card"><div class="stat-top"><span>Toplam Bakım Maliyeti</span></div><strong>${money(totalMaint)}</strong></article>
      `;

      let eqTab = window._cinarEqTab || 'list';
      filterBar.innerHTML = `<button type="button" class="btn-outline" id="eqTabToggle">${eqTab === 'list' ? `Bakım Geçmişi (${maint.length})` : 'Ekipman Listesi'}</button>`;
      const renderEqView = () => {
        const box = document.getElementById('moduleContent');
        if (eqTab === 'list') {
          document.getElementById('recordCount').textContent = `${rows.length} ekipman`;
          box.innerHTML = renderTable({
            caption: 'Araç ve ekipmanlar',
            columns: [
              { label: 'Ekipman Adı', render: r => `<div style="display:flex;align-items:center;gap:8px">${r.photo_url ? `<img src="${esc(r.photo_url)}" alt="" style="width:36px;height:36px;object-fit:cover;border-radius:6px">` : ''}<div><strong>${esc(r.name)}</strong><br><small>${esc(r.brand_model || '')}</small></div></div>` },
              { label: 'Tarla / Konum', render: r => esc(fieldMap[Number(r.assigned_field_id)] || 'Genel') },
              { label: 'Alış Fiyatı', render: r => r.purchase_price ? `${money(r.purchase_price)}<br><small>${esc(r.purchase_date || '')}</small>` : '—' },
              { label: 'Sonraki Bakım', render: r => esc(r.next_maintenance_date || '—') },
              { label: 'Durum', render: r => statusBadge(r.status) },
              { label: 'İşlem', render: r => `<div class="row-actions">
                <button type="button" class="btn-xs" onclick="window._cinarEquipMaint(${r.id})">+ Bakım</button>
                <button type="button" class="btn-xs" onclick="window._cinarEditEquipment(${r.id})">Düzenle</button>
                <button type="button" class="btn-xs danger" onclick="window._cinarDelete('equipment',${r.id})">Sil</button>
              </div>` }
            ],
            rows
          });
        } else {
          document.getElementById('recordCount').textContent = `${maint.length} bakım kaydı`;
          box.innerHTML = renderTable({
            caption: 'Bakım geçmişi',
            columns: [
              { label: 'Tarih', key: 'maintenance_date' },
              { label: 'Ekipman', render: r => `<strong>${esc(eqMap[Number(r.equipment_id)] || '#' + r.equipment_id)}</strong>` },
              { label: 'Yapılan İşlem', key: 'description' },
              { label: 'Maliyet', render: r => money(r.cost) },
              { label: 'Sonraki Bakım', render: r => esc(r.next_date || '—') },
            ],
            rows: maint
          });
        }
        window.CinarIcons.refresh();
      };
      renderEqView();
      document.getElementById('eqTabToggle').onclick = () => {
        eqTab = eqTab === 'list' ? 'history' : 'list';
        window._cinarEqTab = eqTab;
        document.getElementById('eqTabToggle').textContent = eqTab === 'list' ? `Bakım Geçmişi (${maint.length})` : 'Ekipman Listesi';
        renderEqView();
      };
      addBtn.onclick = () => openEquipmentModal(state, reload);
    }

    // 10. ÇALIŞANLAR VE GÖREVLER
    else if (page === 'employees') {
      const tasks = state.tasks || [];
      const emps = state.employees || [];
      const empMap = Object.fromEntries(emps.map(e => [Number(e.id), e.full_name]));
      const empBtn = document.createElement('button');
      empBtn.type = 'button';
      empBtn.className = 'btn-outline extra-head-btn';
      empBtn.textContent = '+ Çalışan Ekle';
      empBtn.onclick = () => openEmployeeModal(reload);
      headActions.prepend(empBtn);

      customTop.classList.remove('hidden');
      customTop.innerHTML = `<div class="panel"><div class="panel-head"><div><span class="section-kicker">PERSONEL</span><h3>Kayıtlı Çalışanlar (${emps.length})</h3></div></div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:10px">${emps.length ? emps.map(e => `<div class="kv-item"><strong>${esc(e.full_name)}</strong><small>${esc(e.role_title || 'Personel')} · ${esc(e.phone || '')}</small></div>`).join('') : '<small style="color:var(--muted)">Henüz çalışan kaydı yok.</small>'}</div></div>`;

      document.getElementById('recordCount').textContent = `${tasks.length} görev`;
      document.getElementById('moduleContent').innerHTML = renderTable({
        caption: 'Görev listesi',
        columns: [
          { label: 'Görev', render: r => `<strong>${esc(r.title)}</strong><br><small>${esc(r.description || '')}</small>` },
          { label: 'Sorumlu / Bağlantı', render: r => `${esc(empMap[Number(r.employee_id)] || 'Atanmadı')}${r.related_type ? `<br><small>${esc(r.related_type)} #${esc(r.related_id || '')}</small>` : ''}` },
          { label: 'Tarih', key: 'due_date' },
          { label: 'Öncelik', key: 'priority' },
          { label: 'Durum', render: r => statusBadge(r.status) },
          { label: 'İşlem', render: r => `<div class="row-actions">
            ${r.status !== 'Tamamlandı' ? `<button type="button" class="btn-xs" onclick="window._cinarCompleteTask(${r.id})">Tamamla</button>` : ''}
            <button type="button" class="btn-xs" onclick="window._cinarEditTask(${r.id})">Düzenle</button>
            <button type="button" class="btn-xs danger" onclick="window._cinarDelete('tasks',${r.id})">Sil</button>
          </div>` }
        ],
        rows: tasks
      });
      addBtn.onclick = () => openTaskModal(state, reload);
    }

    // 11. MÜŞTERİLER VE TEDARİKÇİLER
    else if (page === 'contacts') {
      const rows = state.contacts || [];
      document.getElementById('recordCount').textContent = `${rows.length} kayıt`;
      document.getElementById('moduleContent').innerHTML = renderTable({
        caption: 'Müşteriler ve tedarikçiler',
        columns: [
          { label: 'Ad / Firma', render: r => `<strong>${esc(r.name)}</strong>` },
          { label: 'Tür', render: r => statusBadge(r.contact_type) },
          { label: 'Telefon', key: 'phone' },
          { label: 'E-posta', key: 'email' },
          { label: 'Adres', key: 'address' },
          { label: 'İşlem', render: r => `<button type="button" class="btn-xs danger" onclick="window._cinarDelete('contacts',${r.id})">Sil</button>` }
        ],
        rows
      });
      addBtn.onclick = () => openContactModal(reload);
    }

    // 12. SATIŞ VE SİPARİŞLER
    else if (page === 'orders') {
      const rows = state.orders || [];
      const activeOrders = rows.filter(o => o.status !== 'İptal edildi');
      const byCust = {};
      activeOrders.forEach(o => { byCust[o.customer_name || 'Diğer'] = (byCust[o.customer_name || 'Diğer'] || 0) + Number(o.amount || 0); });
      const topCusts = Object.entries(byCust).sort((a, b) => b[1] - a[1]).slice(0, 4);
      customTop.classList.remove('hidden');
      customTop.innerHTML = `<div class="panel"><div class="panel-head"><div><span class="section-kicker">SATIŞ RAPORU</span><h3>Müşteri Bazlı Satış Özeti</h3></div></div>
        <div class="kv-grid" style="margin-top:10px">${topCusts.length ? topCusts.map(([c, amt]) => `<div class="kv-item"><strong>${esc(c)}</strong><small>${money(amt)}</small></div>`).join('') : '<small style="color:var(--muted)">Henüz satış kaydı yok.</small>'}</div></div>`;

      document.getElementById('recordCount').textContent = `${rows.length} sipariş`;
      document.getElementById('moduleContent').innerHTML = renderTable({
        caption: 'Satış ve siparişler',
        columns: [
          { label: 'Müşteri', render: r => `<strong>${esc(r.customer_name)}</strong>` },
          { label: 'Ürün / Hayvan', key: 'item_summary' },
          { label: 'Tutar', render: r => `<strong>${money(r.amount)}</strong>` },
          { label: 'Durum', render: r => statusBadge(r.status) },
          { label: 'Tarih', key: 'order_date' },
          { label: 'İşlem', render: r => `<div class="row-actions">
            ${r.status !== 'Teslim edildi' ? `<button type="button" class="btn-xs" onclick="window._cinarDeliverOrder(${r.id})">Teslim Et</button>` : ''}
            <button type="button" class="btn-xs" onclick="window._cinarEditOrder(${r.id})">Düzenle</button>
            <button type="button" class="btn-xs danger" onclick="window._cinarDelete('orders',${r.id})">Sil</button>
          </div>` }
        ],
        rows
      });
      addBtn.onclick = () => openOrderModal(state, reload);
    }

    // 13. TAKVİM
    else if (page === 'calendar') {
      const events = [
        ...(state.calendar_events || []).map(e => ({ id: e.id, title: e.title, date: e.event_date, type: e.event_type, status: e.status })),
        ...(state.tasks || []).map(t => ({ title: `Görev: ${t.title}`, date: t.due_date, type: 'görev', status: t.status })),
        ...(state.health_records || []).filter(h => h.next_check_date).map(h => ({ title: `Kontrol: ${h.title}`, date: h.next_check_date, type: 'sağlık', status: 'Planlı' })),
        ...(state.crops || []).filter(c => c.expected_harvest_date).map(c => ({ title: `Tahmini Hasat: ${c.crop_name}`, date: c.expected_harvest_date, type: 'hasat', status: c.status })),
      ].sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));

      const now = new Date();
      let calYear = window._cinarCalYear ?? now.getFullYear();
      let calMonth = window._cinarCalMonth ?? now.getMonth();
      let calMode = window._cinarCalMode || 'grid';
      filterBar.innerHTML = `<button type="button" class="btn-outline" id="calModeToggle">${calMode === 'grid' ? 'Liste Görünümü' : 'Aylık Takvim'}</button>`;

      const renderCalendarView = () => {
        document.getElementById('recordCount').textContent = `${events.length} etkinlik`;
        const box = document.getElementById('moduleContent');
        if (calMode === 'list') {
          box.innerHTML = renderTable({
            caption: 'Çiftlik takvimi',
            columns: [
              { label: 'Tarih', render: r => `<strong>${esc(r.date || '—')}</strong>` },
              { label: 'Etkinlik', key: 'title' },
              { label: 'Tür', render: r => statusBadge(r.type) },
              { label: 'Durum', render: r => statusBadge(r.status) },
            ],
            rows: events
          });
          return;
        }
        box.innerHTML = window.CinarVisuals.renderCalendarGrid(events, calYear, calMonth);
        box.querySelector('#calPrevBtn').onclick = () => {
          calMonth--;
          if (calMonth < 0) { calMonth = 11; calYear--; }
          window._cinarCalYear = calYear; window._cinarCalMonth = calMonth;
          renderCalendarView();
        };
        box.querySelector('#calNextBtn').onclick = () => {
          calMonth++;
          if (calMonth > 11) { calMonth = 0; calYear++; }
          window._cinarCalYear = calYear; window._cinarCalMonth = calMonth;
          renderCalendarView();
        };
        box.querySelectorAll('[data-cal-date]').forEach(cell => {
          cell.onclick = () => {
            const iso = cell.dataset.calDate;
            const dayEvs = events.filter(e => String(e.date || '').slice(0, 10) === iso);
            openDrawer({
              kicker: 'GÜN DETAYI',
              title: iso,
              bodyHtml: `
                <button type="button" class="btn-primary" id="calAddForDayBtn" style="margin-bottom:14px">+ Bu Güne Etkinlik Ekle</button>
                ${dayEvs.length ? dayEvs.map(ev => `<div class="kv-item" style="margin-bottom:8px"><strong>${esc(ev.title)}</strong><small>${esc(ev.type)} · ${esc(ev.status)}</small></div>`).join('') : '<p style="color:var(--muted)">Bu güne planlı etkinlik yok.</p>'}
              `,
              onMount: (drawer) => {
                drawer.querySelector('#calAddForDayBtn').onclick = () => {
                  window.CinarUI.closeDrawer();
                  openCalendarModal(reload, iso);
                };
              }
            });
          };
        });
      };
      renderCalendarView();
      document.getElementById('calModeToggle').onclick = () => {
        calMode = calMode === 'grid' ? 'list' : 'grid';
        window._cinarCalMode = calMode;
        document.getElementById('calModeToggle').textContent = calMode === 'grid' ? 'Liste Görünümü' : 'Aylık Takvim';
        renderCalendarView();
      };
      addBtn.onclick = () => openCalendarModal(reload);
    }

    // 14. AI ASİSTANI
    else if (page === 'ai') {
      tablePanel.classList.add('hidden');
      customTop.classList.remove('hidden');
      const aiCfg = state.settings?.ai || {};
      customTop.innerHTML = `
        <div class="ai-layout">
          <div class="panel">
            <div class="panel-head">
              <div><span class="section-kicker">YAPAY ZEKA SOHBET &amp; KOMUT</span><h3>${esc(state.settings?.brand_name || 'Güven Kasap')} AI Asistanı</h3><p>${aiCfg.has_api_key ? `Bağlı Model: ${esc(aiCfg.model)}` : 'API anahtarı ayarlanmamış — Ayarlar bölümünden ekleyebilirsiniz.'}</p></div>
              <button type="button" class="btn-outline" id="voiceCmdBtn"><i data-lucide="mic"></i> Sesli Komut</button>
            </div>
            <div id="aiChatBox" class="ai-chat-box">
              <div class="ai-msg bot">Merhaba! Çiftlik verilerinize göre soru sorabilir veya "Kara isimli ineği Ağıl 1'e taşı" gibi işlem taslakları oluşturabilirsiniz. Tüm işlemler onayınız olmadan uygulanmaz.</div>
            </div>
            <div id="aiDraftArea"></div>
            <form id="aiChatForm" class="ai-input-row">
              <input id="aiPromptInput" type="text" placeholder="Örn: Yem stoklarımız kaç gün yeter? veya Bir hayvanı taşı..." required>
              <button type="submit" class="btn-primary">Gönder</button>
            </form>
          </div>
          <div class="panel">
            <div class="panel-head"><div><span class="section-kicker">HIZLI ANALİZLER</span><h3>Akıllı Araçlar</h3><p>Tek tıkla işletme analizi</p></div></div>
            <div style="display:grid;gap:8px;margin-top:12px">
              <button type="button" class="btn-outline" onclick="window._cinarQuickAI('analyze_finance','Son finansal işlemlerimizi ve kâr-zarar durumunu yorumla.')">Finansal Verileri Yorumla</button>
              <button type="button" class="btn-outline" onclick="window._cinarQuickAI('predict_stock','Mevcut yem stoklarımızın tahmini bitiş süresini analiz et.')">Stok Bitiş Tahmini</button>
              <button type="button" class="btn-outline" onclick="window._cinarQuickAI('suggest_tasks','Çiftliğimizin mevcut durumuna göre öncelikli görev önerileri sun.')">Görev &amp; Hatırlatma Öner</button>
              <button type="button" class="btn-outline" onclick="window._cinarQuickAI('analyze_field','Kayıtlı arazilerimiz ve bitkisel üretim verimi hakkında analiz yap.')">Tarla Verim Analizi</button>
            </div>
            <div class="field" style="margin-top:16px">
              <label>Fotoğraftan Hayvan / Ekipman / Ürün Tanıma</label>
              <input id="aiPhotoFile" type="file" accept="image/*">
            </div>
            <div style="margin-top:16px">
              <h4 style="margin:0 0 8px">AI İşlem Geçmişi</h4>
              <div id="aiLogsBox" style="max-height:220px;overflow:auto;display:grid;gap:6px;font-size:12px"><small style="color:var(--muted)">Yükleniyor...</small></div>
            </div>
          </div>
        </div>`;
      bindAiPageEvents(reload);
      api.request('ai/logs').then(res => {
        const box = document.getElementById('aiLogsBox');
        if (!box) return;
        const logs = res.items || [];
        box.innerHTML = logs.length
          ? logs.slice(0, 20).map(l => `<div class="kv-item"><strong>${esc(l.task_type)}</strong> · <small>${esc(l.status)}</small><br><small>${esc(String(l.prompt_summary || '').slice(0, 80))}</small></div>`).join('')
          : '<small style="color:var(--muted)">Henüz AI işlem geçmişi yok.</small>';
      }).catch(() => {});
    }

    // 15. RAPORLAR
    else if (page === 'reports') {
      tablePanel.classList.add('hidden');
      const allTx = state.transactions || [];
      const totalDekar = (state.fields || []).reduce((a, b) => a + Number(b.area_dekar || 0), 0);

      summaryEl.classList.remove('hidden');
      summaryEl.innerHTML = `
        <article class="stat-card"><div class="stat-top"><span>Toplam Hayvan</span></div><strong>${(state.animals || []).length}</strong></article>
        <article class="stat-card"><div class="stat-top"><span>Toplam Arazi</span></div><strong>${totalDekar.toLocaleString('tr-TR')} da</strong></article>
        <article class="stat-card"><div class="stat-top"><span>Toplam Gelir</span></div><strong id="repIncomeVal">—</strong></article>
        <article class="stat-card"><div class="stat-top"><span>Net Durum</span></div><strong id="repNetVal">—</strong></article>
      `;

      customTop.classList.remove('hidden');
      customTop.innerHTML = `
        <div class="panel" style="margin-bottom:16px">
          <div class="panel-head" style="flex-wrap:wrap;gap:10px">
            <div><span class="section-kicker">FİLTRE &amp; DIŞA AKTARIM</span><h3>Rapor ve Grafikler (${esc(activeFarm?.name || '')})</h3><p>Tüm grafikler gerçek işletme kayıtlarınızdan hesaplanır.</p></div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
              <input type="date" id="repStartDate" aria-label="Başlangıç tarihi" style="padding:7px 10px;border:1px solid var(--border);border-radius:8px">
              <input type="date" id="repEndDate" aria-label="Bitiş tarihi" style="padding:7px 10px;border:1px solid var(--border);border-radius:8px">
              <button type="button" class="btn-outline" id="repApplyBtn">Filtrele</button>
              <button type="button" class="btn-outline" id="repCsvBtn">CSV / Excel</button>
              <button type="button" class="btn-outline" onclick="window.print()">Yazdır / PDF</button>
              <button type="button" class="btn-primary" onclick="window._cinarExportJson()">Tam JSON Rapor İndir</button>
            </div>
          </div>
        </div>
        <div class="grid-2" style="margin-bottom:16px">
          <div class="panel"><h3>Türlere Göre Hayvan Dağılımı</h3><div style="position:relative;height:240px;margin-top:10px"><canvas id="repSpeciesChart"></canvas></div></div>
          <div class="panel"><h3>Gelir / Gider Özeti</h3><div style="position:relative;height:240px;margin-top:10px"><canvas id="repFinanceChart"></canvas></div></div>
        </div>
        <div class="grid-2">
          <div class="panel"><h3>Tarla Bazlı Verim (kg)</h3><div style="position:relative;height:240px;margin-top:10px"><canvas id="repYieldChart"></canvas></div></div>
          <div class="panel"><h3>Yem Stok ve Tüketim</h3><div style="position:relative;height:240px;margin-top:10px"><canvas id="repStockChart"></canvas></div></div>
        </div>`;

      const renderReportCharts = () => {
        const sDate = document.getElementById('repStartDate')?.value || '';
        const eDate = document.getElementById('repEndDate')?.value || '';
        const tx = allTx.filter(t => (!sDate || String(t.tx_date) >= sDate) && (!eDate || String(t.tx_date) <= eDate));
        const inc = tx.filter(x => x.tx_type === 'Gelir').reduce((a, b) => a + Number(b.amount || 0), 0);
        const exp = tx.filter(x => x.tx_type === 'Gider').reduce((a, b) => a + Number(b.amount || 0), 0);
        const incEl = document.getElementById('repIncomeVal');
        const netEl = document.getElementById('repNetVal');
        if (incEl) incEl.textContent = money(inc);
        if (netEl) netEl.textContent = money(inc - exp);

        if (!window.Chart) return;
        window._repCharts = window._repCharts || {};
        ['species', 'finance', 'yield', 'stock'].forEach(k => { if (window._repCharts[k]) { window._repCharts[k].destroy(); } });

        const spCounts = {};
        (state.animals || []).forEach(a => { const tp = a.type || 'Diğer'; spCounts[tp] = (spCounts[tp] || 0) + 1; });
        const spEl = document.getElementById('repSpeciesChart');
        if (spEl) {
          window._repCharts.species = new Chart(spEl, {
            type: 'doughnut',
            data: { labels: Object.keys(spCounts), datasets: [{ data: Object.values(spCounts), backgroundColor: ['#173B29', '#E85F1C', '#265940', '#8898A6'] }] },
            options: { responsive: true, maintainAspectRatio: false }
          });
        }

        const finEl = document.getElementById('repFinanceChart');
        if (finEl) {
          window._repCharts.finance = new Chart(finEl, {
            type: 'bar',
            data: { labels: ['Gelir', 'Gider', 'Net'], datasets: [{ label: '₺', data: [inc, exp, inc - exp], backgroundColor: ['#265940', '#E85F1C', '#173B29'] }] },
            options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } }
          });
        }

        const fieldMap = Object.fromEntries((state.fields || []).map(f => [Number(f.id), f.name]));
        const yieldMap = {};
        (state.crops || []).forEach(c => { const fn = fieldMap[Number(c.field_id)] || c.crop_name; yieldMap[fn] = (yieldMap[fn] || 0) + Number(c.harvest_amount || 0); });
        const yEl = document.getElementById('repYieldChart');
        if (yEl) {
          window._repCharts.yield = new Chart(yEl, {
            type: 'bar',
            data: { labels: Object.keys(yieldMap).length ? Object.keys(yieldMap) : ['Veri yok'], datasets: [{ label: 'Hasat (kg)', data: Object.values(yieldMap).length ? Object.values(yieldMap) : [0], backgroundColor: '#265940' }] },
            options: { responsive: true, maintainAspectRatio: false }
          });
        }

        const stItems = state.stock_items || [];
        const stEl = document.getElementById('repStockChart');
        if (stEl) {
          window._repCharts.stock = new Chart(stEl, {
            type: 'bar',
            data: { labels: stItems.map(s => s.name), datasets: [{ label: 'Mevcut Stok', data: stItems.map(s => Number(s.amount || 0)), backgroundColor: '#173B29' }, { label: 'Günlük Tüketim', data: stItems.map(s => Number(s.daily_consumption || 0)), backgroundColor: '#E85F1C' }] },
            options: { responsive: true, maintainAspectRatio: false }
          });
        }
      };
      setTimeout(() => {
        renderReportCharts();
        const applyBtn = document.getElementById('repApplyBtn');
        if (applyBtn) applyBtn.onclick = renderReportCharts;
        const repCsvBtn = document.getElementById('repCsvBtn');
        if (repCsvBtn) {
          repCsvBtn.onclick = () => window.CinarVisuals.exportCsv(
            `rapor-finans-${new Date().toISOString().slice(0, 10)}.csv`,
            ['Tarih', 'Tür', 'Kategori', 'Tutar', 'Ödeme Yöntemi', 'Açıklama'],
            allTx.map(r => [r.tx_date, r.tx_type, r.category, r.amount, r.payment_method || 'Nakit', r.description || ''])
          );
        }
      }, 40);
    }

    // 16. BİLDİRİMLER
    else if (page === 'notifications') {
      const rows = state.notifications || [];
      if (rows.some(n => !Number(n.is_read))) {
        const readAllBtn = document.createElement('button');
        readAllBtn.type = 'button';
        readAllBtn.className = 'btn-outline extra-head-btn';
        readAllBtn.textContent = 'Tümünü Okundu İşaretle';
        readAllBtn.onclick = () => window._cinarReadAllNotifs();
        headActions.prepend(readAllBtn);
      }
      document.getElementById('recordCount').textContent = `${rows.length} bildirim`;
      document.getElementById('moduleContent').innerHTML = renderTable({
        caption: 'Bildirimler',
        columns: [
          { label: 'Seviye', render: r => statusBadge(r.level) },
          { label: 'Başlık', render: r => `<strong>${esc(r.title)}</strong>` },
          { label: 'Mesaj', key: 'message' },
          { label: 'Durum', render: r => Number(r.is_read) ? '<span class="badge badge-gray">Okundu</span>' : '<span class="badge badge-orange">Yeni</span>' },
          { label: 'İşlem', render: r => !Number(r.is_read) ? `<button type="button" class="btn-xs" onclick="window._cinarReadNotif(${r.id})">Okundu İşaretle</button>` : '—' }
        ],
        rows
      });
    }

    // 17. AYARLAR
    else if (page === 'settings') {
      tablePanel.classList.add('hidden');
      customTop.classList.remove('hidden');
      const s = state.settings || {};
      const ai = s.ai || {};
      customTop.innerHTML = `
        <div class="grid-2">
          <div class="panel">
            <div class="panel-head"><div><span class="section-kicker">MARKA, YAPAY ZEKA &amp; SERVİS AYARLARI</span><h3>Platform Adı, Logo ve API Yapılandırması</h3><p>Platform adı, alt başlık ve logo buradan değiştirilebilir. API anahtarınız yalnızca sunucuda saklanır.</p></div></div>
            <form id="settingsForm" style="margin-top:14px">
              ${renderField({ name: 'brand_name', label: 'Platform / İşletme Adı', value: s.brand_name || 'Güven Kasap', required: true })}
              ${renderField({ name: 'brand_subtitle', label: 'Alt Başlık', value: s.brand_subtitle || 'Akıllı Çiftlik Platformu' })}
              ${renderField({ name: 'brand_logo', label: 'Logo Dosya Yolu / URL', value: s.brand_logo || '', placeholder: 'uploads/images/logo.png' })}
              <hr style="border:0;border-top:1px solid var(--border);margin:14px 0">
              ${renderField({ name: 'ai_provider', label: 'AI Sağlayıcısı', type: 'select', value: ai.provider || 'openai', options: [{ value: 'openai', label: 'OpenAI Uyumlu' }, { value: 'gemini', label: 'Google Gemini (OpenAI Uyumlu)' }, { value: 'custom', label: 'Özel Endpoint' }] })}
              ${renderField({ name: 'ai_api_url', label: 'AI API URL', value: ai.api_url || '', placeholder: 'https://api.openai.com/v1/chat/completions' })}
              ${renderField({ name: 'ai_model', label: 'AI Model Adı', value: ai.model || 'gpt-4o-mini' })}
              ${renderField({ name: 'ai_api_key', label: `AI API Key (${ai.has_api_key ? 'Kayıtlı — değiştirmek için yeni anahtar girin' : 'Henüz ayarlanmadı'})`, type: 'password', value: '', placeholder: 'sk-...' })}
              ${renderField({ name: 'weather_provider', label: 'Hava Durumu Sağlayıcısı', type: 'select', value: s.weather_provider || 'open-meteo', options: [{ value: 'open-meteo', label: 'Open-Meteo (Ücretsiz / Anahtarsız)' }, { value: 'openweathermap', label: 'OpenWeatherMap' }] })}
              ${renderField({ name: 'weather_api_key', label: 'OpenWeatherMap API Key (Opsiyonel)', type: 'password', value: '', placeholder: 'Anahtar...' })}
              ${renderField({ name: 'map_provider', label: 'Varsayılan Harita Görünümü', type: 'select', value: s.map_provider || 'osm', options: [{ value: 'osm', label: 'Standart Harita (OpenStreetMap)' }, { value: 'esri_satellite', label: 'Uydu Görünümü (Esri World Imagery)' }] })}
              <button type="submit" class="btn-primary">Ayarları Kaydet</button>
            </form>
          </div>
          <div class="panel">
            <div class="panel-head"><div><span class="section-kicker">VERİ GÜVENLİĞİ</span><h3>Yedekleme ve Geri Yükleme</h3><p>Sunucu yedeği oluşturun, indirin veya geri yükleyin.</p></div></div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin:14px 0">
              <button type="button" class="btn-primary" id="createBackupBtn">Sunucu Yedeği Oluştur</button>
              <button type="button" class="btn-outline" onclick="window._cinarExportJson()">JSON Yedek İndir</button>
            </div>
            <div class="field">
              <label>JSON Yedekten Geri Yükle</label>
              <input id="restoreFileInput" type="file" accept="application/json">
            </div>
            <div id="backupListBox" style="margin-top:12px;font-size:12px"></div>
            <hr style="border:0;border-top:1px solid var(--border);margin:16px 0">
            <div class="panel-head"><div><span class="section-kicker">HESAP GÜVENLİĞİ</span><h3>Parola Değiştir</h3></div></div>
            <form id="changePasswordForm" style="margin-top:10px">
              ${renderField({ name: 'current_password', label: 'Mevcut Parola', type: 'password', required: true })}
              ${renderField({ name: 'new_password', label: 'Yeni Parola (en az 6 karakter)', type: 'password', required: true })}
              <button type="submit" class="btn-outline">Parolayı Güncelle</button>
            </form>
          </div>
        </div>
        <div class="grid-2" style="margin-top:16px">
          <div class="panel">
            <div class="panel-head"><div><span class="section-kicker">YETKİLENDİRME</span><h3>Kullanıcı Yönetimi</h3><p>Admin, yönetici, çalışan ve izleyici rolleri.</p></div>
              <button type="button" class="btn-outline" id="addUserBtn">+ Kullanıcı</button>
            </div>
            <div id="usersListBox" style="margin-top:10px;display:grid;gap:6px;font-size:12px"><small style="color:var(--muted)">Yükleniyor...</small></div>
          </div>
          <div class="panel">
            <div class="panel-head"><div><span class="section-kicker">GÜVENLİK KAYDI</span><h3>İşlem Geçmişi (Audit Log)</h3><p>Son yapılan sistem ve veri değişiklikleri.</p></div></div>
            <div id="auditLogsBox" style="margin-top:10px;max-height:260px;overflow:auto;display:grid;gap:6px;font-size:12px"><small style="color:var(--muted)">Yükleniyor...</small></div>
          </div>
        </div>`;

      document.getElementById('settingsForm').onsubmit = async (e) => {
        e.preventDefault();
        const body = Object.fromEntries(new FormData(e.target).entries());
        await api.request('settings', { method: 'POST', bodyObj: body });
        toast('Ayarlar sunucuya güvenli şekilde kaydedildi.');
        reload();
      };
      document.getElementById('createBackupBtn').onclick = async () => {
        const res = await api.request('backups/create', { method: 'POST' });
        toast(`Yedek oluşturuldu: ${res.backup?.filename}`);
        loadBackups();
      };
      document.getElementById('restoreFileInput').onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        let payload;
        try {
          const text = await file.text();
          payload = JSON.parse(text);
        } catch (_) {
          toast('Geçersiz JSON yedek dosyası.');
          return;
        }
        confirmAction({
          title: 'Yedekten Geri Yükle',
          message: 'Mevcut veriler seçilen yedek dosyası ile değiştirilecek. Onaylıyor musunuz?',
          onConfirm: async () => {
            await api.request('backups/restore', { method: 'POST', bodyObj: payload });
            toast('Yedek başarıyla geri yüklendi.');
            reload();
          }
        });
      };
      const chgPwForm = document.getElementById('changePasswordForm');
      if (chgPwForm) {
        chgPwForm.onsubmit = async (e) => {
          e.preventDefault();
          const body = Object.fromEntries(new FormData(e.target).entries());
          try {
            await api.request('auth/change-password', { method: 'POST', bodyObj: body, skipQueue: true });
            e.target.reset();
            toast('Parolanız başarıyla güncellendi.');
          } catch (err) {
            toast(err.message || 'Parola güncellenemedi.');
          }
        };
      }
      const addUserBtn = document.getElementById('addUserBtn');
      if (addUserBtn) addUserBtn.onclick = () => openUserModal(loadUsers);
      loadBackups();
      loadUsers();
      loadAuditLogs();
    }

    // 18. REHBER
    else if (page === 'guide') {
      tablePanel.classList.add('hidden');
      customTop.classList.remove('hidden');
      customTop.innerHTML = `
        <div class="panel guide-list">
          <h3>${esc(state.settings?.brand_name || 'Güven Kasap')} Akıllı Çiftlik Platformu Rehberi</h3>
          <p><b>1. Çoklu İşletme:</b> Sol üstteki işletme seçiciden farklı çiftlikler arasında geçiş yapabilirsiniz. Her işletmenin verileri izoledir.</p>
          <p><b>2. Arazi ve Harita:</b> Arazi &amp; Harita bölümünde uydu veya standart görünümde tarla sınırı çizebilir, otomatik dekar/hektar hesabı ve GeoJSON dışa aktarımı yapabilirsiniz.</p>
          <p><b>3. Hayvan Yönetimi:</b> Hayvan fotoğrafı yükleyebilir, AI ile isim önerebilir, 9 sekmeli detay panelinden soy ağacı ve sağlık geçmişini takip edebilirsiniz.</p>
          <p><b>4. Çevrimdışı Kullanım:</b> İnternet kesildiğinde işlemleriniz IndexedDB kuyruğunda güvenle saklanır ve bağlantı gelince senkronize edilir.</p>
          <p><b>5. AI ve Hava Durumu:</b> Ayarlar bölümünden kendi AI API anahtarınızı güvenle sunucuya kaydedebilirsiniz.</p>
        </div>`;
    }

    window.CinarIcons.refresh();
  }

  async function loadBackups() {
    const box = document.getElementById('backupListBox');
    if (!box) return;
    try {
      const res = await api.request('backups');
      box.innerHTML = (res.items || []).length
        ? res.items.map(b => `<div class="kv-item" style="margin-bottom:6px"><strong>${esc(b.filename)}</strong><small>${b.created_at} · ${(b.size / 1024).toFixed(1)} KB</small></div>`).join('')
        : '<small style="color:var(--muted)">Henüz sunucu yedeği oluşturulmamış.</small>';
    } catch (_) {}
  }

  // --- MODALLER VE DETAYLAR ---
  function openFarmModal(existing, reload) {
    openFormDialog({
      kicker: 'İŞLETME',
      title: existing ? 'İşletmeyi Düzenle' : 'Yeni İşletme Ekle',
      fieldsHtml: `<div class="form-grid-2">
        ${renderField({ name: 'name', label: 'İşletme Adı', value: existing?.name || '', required: true })}
        ${renderField({ name: 'phone', label: 'Telefon', value: existing?.phone || '' })}
        ${renderField({ name: 'city', label: 'İl', value: existing?.city || '' })}
        ${renderField({ name: 'district', label: 'İlçe', value: existing?.district || '' })}
        ${renderField({ name: 'neighborhood', label: 'Mahalle / Köy', value: existing?.neighborhood || '' })}
        ${renderField({ name: 'email', label: 'E-posta', type: 'email', value: existing?.email || '' })}
        ${renderField({ name: 'latitude', label: 'Enlem (Latitude)', type: 'number', value: existing?.latitude || '' })}
        ${renderField({ name: 'longitude', label: 'Boylam (Longitude)', type: 'number', value: existing?.longitude || '' })}
        ${renderField({ name: 'address', label: 'Açık Adres', type: 'textarea', value: existing?.address || '', full: true })}
      </div>`,
      onSubmit: async (fd) => {
        const body = Object.fromEntries(fd.entries());
        if (existing) await api.request(`farms/${existing.id}`, { method: 'PUT', bodyObj: body });
        else await api.request('farms', { method: 'POST', bodyObj: body });
        toast('İşletme kaydedildi.');
        reload();
      }
    });
  }

  function openFieldModal(prefill, reload) {
    const isEdit = Boolean(prefill?.id);
    const polyVal = prefill?.polygon_geojson
      ? (typeof prefill.polygon_geojson === 'string' ? prefill.polygon_geojson : JSON.stringify(prefill.polygon_geojson))
      : '';
    openFormDialog({
      kicker: 'ARAZİ',
      onMount: window.CinarParcel.mount,
      title: isEdit ? 'Araziyi Düzenle' : 'Yeni Arazi Kaydı',
      fieldsHtml: `<div class="form-grid-2">
        ${renderField({ name: 'name', label: 'Arazi Adı', value: prefill?.name || '', required: true })}
        ${renderField({ name: 'field_type', label: 'Arazi Türü', type: 'select', value: prefill?.field_type || 'tarla', options: [{ value: 'tarla', label: 'Tarla' }, { value: 'mera', label: 'Mera' }, { value: 'bahce', label: 'Bahçe' }, { value: 'arsa', label: 'Arsa' }, { value: 'su_kaynagi', label: 'Su Kaynağı' }] })}
        ${renderField({ name: 'area_dekar', label: 'Alan (Dekar)', type: 'number', value: prefill?.area_dekar ?? '', required: true })}
        ${renderField({ name: 'soil_type', label: 'Toprak Türü', value: prefill?.soil_type || '', placeholder: 'Örn: Tınlı, Killi' })}
        ${renderField({ name: 'city', label: 'İl', value: prefill?.city || '' })}
        ${renderField({ name: 'district', label: 'İlçe', value: prefill?.district || '' })}
        ${renderField({name:'neighborhood',label:'Mahalle / Köy',value:prefill?.neighborhood || '',full:true})}
        <section style="grid-column:1/-1;border:1px solid var(--border);border-radius:14px;padding:14px;background:var(--surface-2)">
          <label style="display:flex;gap:9px;align-items:center;font-weight:700;cursor:pointer">
            <input id="parcelMode" data-edit="${isEdit && prefill?.parcel_no ? 1 : 0}" type="checkbox" style="width:18px;height:18px;accent-color:#176349" ${prefill?.parcelMode || prefill?.parcel_no ? 'checked':''}>
            Ada / parsel ile kaydet
          </label>
          <div id="parcelGroup" hidden>
            <div class="form-grid-2" style="margin-top:14px">
              ${renderField({name:'block_no',label:'Ada no',value:prefill?.block_no ?? '',placeholder:'Örn. 125'})}
              ${renderField({name:'parcel_no',label:'Parsel no',value:prefill?.parcel_no ?? '',placeholder:'Örn. 8'})}
            </div>
            <p style="font-size:13px;line-height:1.5">Kastamonu için İl Özel İdaresinden otomatik sorgu yapılır. Diğer illerde yüklediğiniz arşiv taranır. Adasız parseller için 0 girin.</p>
            <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
              <button type="button" class="btn-primary" id="findBoundary">Sınırı bul</button>
              <a href="https://parselsorgu.tkgm.gov.tr/" target="_blank" rel="noopener noreferrer" class="text-link">TKGM Parsel Sorgu ↗</a>
            </div>
            <p id="parcelHint" role="status" style="font-size:13px;line-height:1.5;margin:12px 0"></p>
            <div id="parcelPreview" aria-label="Parsel sınırı önizlemesi" hidden style="height:235px;isolation:isolate;border-radius:12px;margin-bottom:10px"></div>
            <details>
              <summary style="cursor:pointer;font-weight:700">GeoJSON yükle · <span id="parcelCount"></span></summary>
              <p>Birden çok parsel otomatik olarak arşive eklenir. Arşiv yalnızca bu sekmede tutulur ve yenilendiğinde silinir.</p>
              <label><input type="checkbox" id="asArchive" style="width:16px;height:16px"> Tek dosyayı da arşive ekle</label>
              <div class="field" style="margin:10px 0">
                <label for="parcelBoundary">GeoJSON dosyaları (en çok 10 MB)</label>
                <input type="file" multiple id="parcelBoundary" accept=".geojson,.json" style="max-width:100%">
              </div>
              <small>Arşiv için her kayıtta il, ilçe, mahalle, adaNo ve parselNo olmalı. Tek sınır dosyası mevcut çizim ve alanı değiştirir.</small>
              <button type="button" class="btn-outline" id="clearArchive">Arşivi temizle</button>
            </details>
            ${api.demoFields ? '<p>Demo kaydı yalnızca bu sayfa yenilenene kadar tutulur.</p>' : ''}
          </div>
        </section>
        ${renderField({ name: 'latitude', label: 'Enlem', type: 'number', value: prefill?.latitude ?? '' })}
        ${renderField({ name: 'longitude', label: 'Boylam', type: 'number', value: prefill?.longitude ?? '' })}
        <input type="hidden" name="polygon_geojson" value="${esc(polyVal)}">
        ${renderField({ name: 'notes', label: 'Notlar', type: 'textarea', value: prefill?.notes || '', full: true })}
      </div>`,
      onSubmit: async (fd, form) => {
        const body = Object.fromEntries(fd.entries());
        window.CinarParcel.prepare(body,form);
        if (isEdit) await api.request(`fields/${prefill.id}`, { method: 'PUT', bodyObj: body });
        else await api.request('fields', { method: 'POST', bodyObj: body });
        toast(api.demoFields ? 'Arazi geçici olarak eklendi. Yenileyince silinir.' : 'Arazi kaydedildi.');
        reload();
      }
    });
  }

  async function openFieldDetail(f, state) {
    let det = null;
    try { det = await api.request(`fields/${f.id}/detail`); } catch (_) {}
    const crops = det?.crops || (state.crops || []).filter(c => Number(c.field_id) === Number(f.id));
    const sum = det?.summary || { total_income: 0, total_cost: 0, net: 0, total_harvest: 0, yield_per_dekar: 0 };
    const photos = typeof f.photos === 'string' ? (JSON.parse(f.photos || '[]') || []) : (f.photos || []);
    const assignedAnimals = det?.animals || [];
    const assignedEq = det?.equipment || [];

    openDrawer({
      kicker: 'ARAZİ DETAYI & VERİM RAPORU',
      title: f.name,
      bodyHtml: `
        <div class="kv-grid" style="margin-bottom:14px">
          <div class="kv-item"><small>Konum</small><strong>${esc([f.city,f.district,f.neighborhood].filter(Boolean).join(' / ')||'—')}</strong></div>
          <div class="kv-item"><small>Ada / Parsel</small><strong>${f.parcel_no ? esc(f.block_no+'/'+f.parcel_no) : '—'}</strong></div>
          <div class="kv-item"><small>Tür</small><strong>${esc(f.field_type)}</strong></div>
          <div class="kv-item"><small>Büyüklük</small><strong>${f.area_dekar} da (${f.area_hectare} ha)</strong></div>
          <div class="kv-item"><small>Gelir / Gider</small><strong>${money(sum.total_income)} / ${money(sum.total_cost)}</strong></div>
          <div class="kv-item"><small>Verim (kg/da)</small><strong>${sum.yield_per_dekar} kg/da</strong></div>
        </div>
        ${f.latitude && f.longitude ? `<div style="margin-bottom:14px"><button type="button" class="btn-outline" id="fieldWeatherBtn">Tarla Hava Durumu &amp; Don Uyarısı</button><div id="fieldWeatherOut" style="margin-top:8px;font-size:12px"></div></div>` : ''}
        <h4>Üretim Kayıtları (${crops.length})</h4>
        ${crops.length ? crops.map(c => `<div class="kv-item" style="margin-bottom:6px"><strong>${esc(c.crop_name)} (${esc(c.season)})</strong><small>Ekim: ${esc(c.sowing_date || '—')} · Maliyet: ${money(c.production_cost)} · Gelir: ${money(c.sales_revenue)}</small></div>`).join('') : '<p style="color:var(--muted);font-size:12px">Henüz ekim kaydı yok.</p>'}
        <h4 style="margin-top:14px">Arazideki Hayvanlar (${assignedAnimals.length}) &amp; Ekipmanlar (${assignedEq.length})</h4>
        <div style="font-size:12px;margin-bottom:10px">${assignedAnimals.map(a => `<span class="badge badge-green">${esc(a.name)}</span>`).join(' ')} ${assignedEq.map(e => `<span class="badge badge-orange">${esc(e.name)}</span>`).join(' ')}</div>
        <h4 style="margin-top:14px">Fotoğraflar (${photos.length})</h4>
        <div style="display:flex;gap:8px;flex-wrap:wrap">${photos.map(p => `<img src="${esc(p)}" alt="" style="width:96px;height:70px;object-fit:cover;border-radius:6px">`).join('') || '<small style="color:var(--muted)">Fotoğraf yok.</small>'}</div>
      `,
      onMount: (drawer) => {
        const wBtn = drawer.querySelector('#fieldWeatherBtn');
        if (wBtn) {
          wBtn.onclick = async () => {
            const out = drawer.querySelector('#fieldWeatherOut');
            out.textContent = 'Hava durumu alınıyor...';
            try {
              const w = await api.request(`weather?lat=${encodeURIComponent(f.latitude)}&lon=${encodeURIComponent(f.longitude)}`);
              if (!w.ok) { out.textContent = w.error || 'Hava durumu alınamadı.'; return; }
              const alertHtml = (w.alerts || []).length ? `<div style="color:#c94b12;font-weight:600;margin-top:6px">Uyarı: ${w.alerts.map(esc).join(' | ')}</div>` : '<div style="color:#1b6b3a;margin-top:4px">Don veya aşırı hava uyarısı yok.</div>';
              out.innerHTML = `<div class="kv-item"><strong>${w.current?.temp ?? '—'}°C</strong> · Nem: %${w.current?.humidity ?? '—'} · Rüzgar: ${w.current?.wind_speed ?? '—'} km/s${alertHtml}</div>`;
            } catch (err) {
              out.textContent = err.message || 'Hava durumu alınamadı.';
            }
          };
        }
      }
    });
  }

  function openAnimalModal(state, existing, reload) {
    let selectedPhoto = existing?.photo || '';
    let aiThumb = ''; // AI'ya giden küçük önizleme (hız için 512px)
    const barnOpts = [{ value: '', label: 'Seçiniz' }, ...(state.barns || []).map(b => ({ value: b.id, label: `${b.name} (${b.occupied}/${b.capacity})` }))];
    openFormDialog({
      kicker: 'HAYVAN KAYDI',
      title: existing ? 'Hayvanı Düzenle' : 'Yeni Hayvan Ekle',
      fieldsHtml: `<div class="form-grid-2">
        ${renderField({ name: 'tag_id', label: 'Küpe / Kimlik No', value: existing?.tag_id || '', required: true })}
        ${renderField({ name: 'name', label: 'Hayvan Adı (İsteğe bağlı)', value: existing?.name || '' })}
        ${renderField({ name: 'type', label: 'Tür', type: 'select', value: existing?.type || 'Büyükbaş', options: ['Büyükbaş', 'Küçükbaş', 'Kanatlı'], required: true })}
        ${renderField({ name: 'breed', label: 'Irk', value: existing?.breed || '' })}
        ${renderField({ name: 'sex', label: 'Cinsiyet', type: 'select', value: existing?.sex || 'Dişi', options: ['Dişi', 'Erkek'] })}
        ${renderField({ name: 'age', label: 'Yaş', value: existing?.age || '' })}
        ${renderField({ name: 'birth_date', label: 'Doğum Tarihi', type: 'date', value: existing?.birth_date || '' })}
        ${renderField({ name: 'barn_id', label: 'Ahır / Ağıl', type: 'select', value: existing?.barn_id || '', options: barnOpts })}
        ${renderField({ name: 'mother_tag_id', label: 'Anne Küpe No', value: existing?.mother_tag_id || '' })}
        ${renderField({ name: 'father_tag_id', label: 'Baba Küpe No', value: existing?.father_tag_id || '' })}
        ${renderField({ name: 'purchase_date', label: 'Satın Alma Tarihi', type: 'date', value: existing?.purchase_date || '' })}
        ${renderField({ name: 'purchase_price', label: 'Satın Alma Fiyatı (₺)', type: 'number', value: existing?.purchase_price || '' })}
      </div>
      <div class="field"><label>Hayvan Fotoğrafı</label><input id="animalPhoto" type="file" accept="image/*"><div id="photoPreview" class="photo-preview ${selectedPhoto ? '' : 'hidden'}">${selectedPhoto ? `<img src="${esc(selectedPhoto)}" alt="">` : ''}</div></div>
      <div class="ai-name-row"><button type="button" class="btn-ai" id="suggestAnimalName">AI ile isim öner</button><small>Fotoğraf ve hayvan bilgilerini kullanarak sunucu AI servisi üzerinden isim önerir.</small></div>`,
      onMount: (form) => {
        const photoInput = form.querySelector('#animalPhoto');
        photoInput.onchange = async (e) => {
          const f = e.target.files[0];
          if (!f) return;
          selectedPhoto = await compressImage(f);
          aiThumb = await compressImage(f, 512, 0.7);
          const prev = form.querySelector('#photoPreview');
          prev.innerHTML = `<img src="${selectedPhoto}" alt="Önizleme">`;
          prev.classList.remove('hidden');
        };
        form.querySelector('#suggestAnimalName').onclick = async () => {
          const btn = form.querySelector('#suggestAnimalName');
          const all = Object.fromEntries(new FormData(form).entries());
          const fd = { type: all.type, breed: all.breed, sex: all.sex, age: all.age, birth_date: all.birth_date };
          const img = aiThumb || (selectedPhoto.startsWith('data:image/') ? selectedPhoto : null);
          btn.disabled = true; btn.textContent = 'İsim öneriliyor...';
          try {
            const res = await api.request('ai/task', {
              method: 'POST',
              bodyObj: { task: 'suggest_animal_name', image_data: img, animal_info: fd }
            });
            if (!res || !res.ok) { toast((res && res.error) || 'İsim önerilemedi.'); return; }
            if (!res.name) { toast('AI bir isim üretemedi, tekrar deneyin.'); return; }
            form.elements.namedItem('name').value = res.name;
            toast(res.fallback ? `Önerilen isim: ${res.name} (AI yanıt vermedi, yerel öneri)` : `Önerilen isim: ${res.name}`);
          } catch (err) { toast(err.message || 'İsim önerilemedi.'); }
          finally { btn.disabled = false; btn.textContent = 'AI ile isim öner'; }
        };
      },
      onSubmit: async (fd) => {
        const body = Object.fromEntries(fd.entries());
        body.photo = selectedPhoto;
        if (existing) await api.request(`animals/${existing.id}`, { method: 'PUT', bodyObj: body });
        else await api.request('animals', { method: 'POST', bodyObj: body });
        toast('Hayvan kaydı kaydedildi.');
        reload();
      }
    });
  }

  async function openAnimalDetail(animalId) {
    const d = await api.request(`animals/${animalId}/detail`);
    const a = d.animal;
    openDrawer({
      kicker: `KÜPE: ${a.tag_id}`,
      title: a.name || 'İsimsiz hayvan',
      bodyHtml: `
        <div class="tablist" focusgroup="tablist nomemory" aria-label="Hayvan detay sekmeleri">
          <button type="button" role="tab" id="tab-gen" aria-selected="true" focusgroupstart>Genel</button>
          <button type="button" role="tab" id="tab-pho" aria-selected="false">Fotoğraflar</button>
          <button type="button" role="tab" id="tab-hea" aria-selected="false">Sağlık</button>
          <button type="button" role="tab" id="tab-bre" aria-selected="false">Üreme</button>
          <button type="button" role="tab" id="tab-ped" aria-selected="false">Soy Ağacı</button>
          <button type="button" role="tab" id="tab-mov" aria-selected="false">Hareketler</button>
          <button type="button" role="tab" id="tab-fin" aria-selected="false">Finans</button>
          <button type="button" role="tab" id="tab-doc" aria-selected="false">Belgeler</button>
          <button type="button" role="tab" id="tab-ai" aria-selected="false">AI Analizi</button>
        </div>
        <div role="tabpanel" aria-labelledby="tab-gen" tabindex="0">
          <div style="margin-bottom:10px;display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn-outline" id="printAnimalCardBtn">Küpe / Kimlik Kartı Yazdır</button>
          </div>
          <div class="kv-grid">
            <div class="kv-item"><small>Tür / Irk</small><strong>${esc(a.type)} · ${esc(a.breed || '—')}</strong></div>
            <div class="kv-item"><small>Cinsiyet / Yaş</small><strong>${esc(a.sex)} · ${esc(a.age || '—')}</strong></div>
            <div class="kv-item"><small>Ahır / Bölme</small><strong>${esc([a.barn_name, a.compartment_name].filter(Boolean).join(' / ') || '—')}</strong></div>
            <div class="kv-item"><small>Doğum Tarihi</small><strong>${esc(a.birth_date || '—')}</strong></div>
          </div>
        </div>
        <div role="tabpanel" aria-labelledby="tab-pho" hidden="until-found">
          ${a.photo ? `<img src="${esc(a.photo)}" alt="${esc(a.name)}" style="max-width:100%;border-radius:12px">` : '<p style="color:var(--muted)">Kayıtlı fotoğraf yok.</p>'}
        </div>
        <div role="tabpanel" aria-labelledby="tab-hea" hidden="until-found">
          ${(d.health_records || []).length ? d.health_records.map(h => `<div class="kv-item" style="margin-bottom:8px"><strong>${esc(h.title)} (${esc(h.record_type)})</strong><small>${esc(h.record_date)} · ${esc(h.veterinarian || '')}</small></div>`).join('') : '<p style="color:var(--muted)">Sağlık kaydı yok.</p>'}
        </div>
        <div role="tabpanel" aria-labelledby="tab-bre" hidden="until-found">
          ${(d.breeding_records || []).length ? d.breeding_records.map(b => `<div class="kv-item" style="margin-bottom:8px"><strong>${esc(b.status)}</strong><small>Çiftleşme: ${esc(b.mating_date || '—')} · Tahmini Doğum: ${esc(b.expected_birth_date || '—')}</small></div>`).join('') : '<p style="color:var(--muted)">Üreme kaydı yok.</p>'}
        </div>
        <div role="tabpanel" aria-labelledby="tab-ped" hidden="until-found">
          <div style="display:flex;flex-direction:column;align-items:center;gap:10px;padding:10px 0">
            <div style="display:flex;gap:14px;justify-content:center;flex-wrap:wrap">
              <div class="kv-item" style="min-width:130px;text-align:center;border-left:3px solid #265940"><small>Anne (Ana)</small><strong>${esc(a.mother_tag_id || 'Bilinmiyor')}</strong></div>
              <div class="kv-item" style="min-width:130px;text-align:center;border-left:3px solid #173B29"><small>Baba</small><strong>${esc(a.father_tag_id || 'Bilinmiyor')}</strong></div>
            </div>
            <div style="width:2px;height:18px;background:var(--border)"></div>
            <div class="kv-item" style="min-width:180px;text-align:center;border:2px solid #E85F1C;background:var(--surface)"><small>${esc(a.tag_id)}</small><strong>${esc(a.name || 'İsimsiz')}</strong><br><small>${esc(a.type)} · ${esc(a.sex)}</small></div>
          </div>
        </div>
        <div role="tabpanel" aria-labelledby="tab-mov" hidden="until-found">
          ${(d.movements || []).length ? d.movements.map(m => `<div class="kv-item" style="margin-bottom:8px"><strong>${esc(m.from_location)} → ${esc(m.to_location)}</strong><small>${esc(m.moved_at)} · ${esc(m.reason || '')}</small></div>`).join('') : '<p style="color:var(--muted)">Hareket kaydı yok.</p>'}
        </div>
        <div role="tabpanel" aria-labelledby="tab-fin" hidden="until-found">
          <div class="kv-grid" style="margin-bottom:10px">
            <div class="kv-item"><small>Alış Fiyatı</small><strong>${a.purchase_price ? money(a.purchase_price) : '—'}</strong></div>
            <div class="kv-item"><small>Satış Fiyatı</small><strong>${a.sale_price ? money(a.sale_price) : '—'}</strong></div>
          </div>
          ${a.status !== 'satildi' ? `<button type="button" class="btn-primary" id="sellAnimalBtn" style="margin-bottom:10px">Hayvan Satışı Kaydet (Finansa Aktar)</button>` : ''}
          ${(d.finance || []).length ? d.finance.map(tx => `<div class="kv-item" style="margin-bottom:6px"><strong>${esc(tx.tx_type)} · ${money(tx.amount)}</strong><small>${esc(tx.tx_date)} · ${esc(tx.description || '')}</small></div>`).join('') : '<p style="color:var(--muted);font-size:12px">İlişkili finans hareketi yok.</p>'}
        </div>
        <div role="tabpanel" aria-labelledby="tab-doc" hidden="until-found">
          <p style="color:var(--muted);font-size:12px">Hayvana ait pasaport ve veteriner belgeleri bu alanda saklanır.</p>
        </div>
        <div role="tabpanel" aria-labelledby="tab-ai" hidden="until-found">
          <button type="button" class="btn-primary" id="aiSummarizeAnimalBtn">Hayvan Geçmişini AI ile Özetle</button>
          <div id="aiAnimalSummaryOut" style="margin-top:12px;font-size:12px;line-height:1.6"></div>
        </div>
      `,
      onMount: (drawer) => {
        initTabs(drawer);
        const printBtn = drawer.querySelector('#printAnimalCardBtn');
        if (printBtn) printBtn.onclick = () => window.CinarVisuals.printAnimalIdCard(a, d);
        const sellBtn = drawer.querySelector('#sellAnimalBtn');
        if (sellBtn) {
          sellBtn.onclick = () => openFormDialog({
            kicker: 'HAYVAN SATIŞI', title: `${a.name || a.tag_id} Satış Kaydı`,
            fieldsHtml: `<div class="form-grid-2">
              ${renderField({ name: 'sale_price', label: 'Satış Fiyatı (₺)', type: 'number', required: true })}
              ${renderField({ name: 'sale_date', label: 'Satış Tarihi', type: 'date', value: new Date().toISOString().slice(0, 10), required: true })}
              ${renderField({ name: 'buyer', label: 'Alıcı Adı / Firma' })}
              ${renderField({ name: 'payment_method', label: 'Ödeme Yöntemi', type: 'select', options: ['Havale / EFT', 'Nakit', 'Kredi Kartı', 'Vadeli'] })}
            </div>`,
            onSubmit: async (fd) => {
              await api.request(`animals/${a.id}/sale`, { method: 'POST', bodyObj: Object.fromEntries(fd.entries()) });
              toast('Hayvan satışı kaydedildi ve Gelir olarak finansa aktarıldı.');
              if (window._cinarReload) window._cinarReload();
            }
          });
        }
        drawer.querySelector('#aiSummarizeAnimalBtn').onclick = async () => {
          const out = drawer.querySelector('#aiAnimalSummaryOut');
          out.textContent = 'AI özeti hazırlanıyor...';
          const res = await api.request('ai/task', {
            method: 'POST',
            bodyObj: { task: 'summarize_animal', prompt: `Hayvan: ${JSON.stringify(a)}, Sağlık: ${JSON.stringify(d.health_records)}` }
          });
          out.textContent = res.ok ? res.reply : res.error;
        };
      }
    });
  }

  function openCropModal(state, reload, existing = null) {
    const fieldOpts = (state.fields || []).map(f => ({ value: f.id, label: f.name }));
    openFormDialog({
      kicker: 'BİTKİSEL ÜRETİM', title: existing ? 'Ekim Kaydını Düzenle' : 'Yeni Ekim Kaydı',
      fieldsHtml: `<div class="form-grid-2">
        ${renderField({ name: 'field_id', label: 'Arazi', type: 'select', value: existing?.field_id || '', options: fieldOpts, required: true })}
        ${renderField({ name: 'season', label: 'Sezon', value: existing?.season || String(new Date().getFullYear()), required: true })}
        ${renderField({ name: 'crop_name', label: 'Ürün Adı', value: existing?.crop_name || '', required: true, placeholder: 'Buğday, Mısır, Yonca...' })}
        ${renderField({ name: 'seed_type', label: 'Tohum Çeşidi', value: existing?.seed_type || '' })}
        ${renderField({ name: 'sowing_date', label: 'Ekim Tarihi', type: 'date', value: existing?.sowing_date || '' })}
        ${renderField({ name: 'expected_harvest_date', label: 'Tahmini Hasat Tarihi', type: 'date', value: existing?.expected_harvest_date || '' })}
        ${renderField({ name: 'production_cost', label: 'Maliyet (₺)', type: 'number', value: existing?.production_cost ?? '0' })}
        ${renderField({ name: 'status', label: 'Durum', type: 'select', value: existing?.status || 'ekildi', options: ['planlandi', 'ekildi', 'gelisiyor', 'hasat_edildi'] })}
      </div>`,
      onSubmit: async (fd) => {
        const body = Object.fromEntries(fd.entries());
        if (existing) await api.request(`crops/${existing.id}`, { method: 'PUT', bodyObj: body });
        else await api.request('crops', { method: 'POST', bodyObj: body });
        toast('Ekim kaydı kaydedildi.'); reload();
      }
    });
  }

  function openHealthModal(state, reload) {
    const animalOpts = (state.animals || []).map(a => ({ value: a.id, label: `${a.name} (${a.tag_id})` }));
    openFormDialog({
      kicker: 'SAĞLIK', title: 'Yeni Sağlık / Veteriner Kaydı',
      fieldsHtml: `<div class="form-grid-2">
        ${renderField({ name: 'animal_id', label: 'Hayvan', type: 'select', options: animalOpts, required: true })}
        ${renderField({ name: 'record_type', label: 'İşlem Türü', type: 'select', options: [{ value: 'asi', label: 'Aşı' }, { value: 'hastalik', label: 'Hastalık' }, { value: 'veteriner', label: 'Veteriner Ziyareti' }, { value: 'tedavi', label: 'Tedavi' }, { value: 'ilac', label: 'İlaç' }, { value: 'kontrol', label: 'Kontrol' }] })}
        ${renderField({ name: 'title', label: 'İşlem Başlığı', required: true })}
        ${renderField({ name: 'record_date', label: 'Tarih', type: 'date', value: new Date().toISOString().slice(0, 10), required: true })}
        ${renderField({ name: 'next_check_date', label: 'Sonraki Kontrol / Aşı Tarihi', type: 'date' })}
        ${renderField({ name: 'veterinarian', label: 'Veteriner Hekim' })}
        ${renderField({ name: 'medication', label: 'İlaç / Aşı Adı' })}
        ${renderField({ name: 'cost', label: 'Maliyet (₺)', type: 'number', value: '0' })}
      </div>`,
      onSubmit: async (fd) => {
        await api.request('health', { method: 'POST', bodyObj: Object.fromEntries(fd.entries()) });
        toast('Sağlık kaydı eklendi.'); reload();
      }
    });
  }

  function openBreedingModal(state, reload) {
    const femaleOpts = (state.animals || []).filter(a => a.sex === 'Dişi').map(a => ({ value: a.id, label: `${a.name} (${a.tag_id})` }));
    openFormDialog({
      kicker: 'ÜREME', title: 'Gebelik / Doğum Kaydı',
      fieldsHtml: `<div class="form-grid-2">
        ${renderField({ name: 'mother_animal_id', label: 'Anne Hayvan', type: 'select', options: femaleOpts, required: true })}
        ${renderField({ name: 'father_tag_id', label: 'Baba Küpe No' })}
        ${renderField({ name: 'mating_date', label: 'Tohumlama / Çiftleşme Tarihi', type: 'date' })}
        ${renderField({ name: 'expected_birth_date', label: 'Tahmini Doğum Tarihi', type: 'date' })}
        ${renderField({ name: 'status', label: 'Durum', type: 'select', options: ['gebe', 'dogum_yapti', 'takipte', 'basarisiz'] })}
        ${renderField({ name: 'offspring_count', label: 'Yavru Sayısı', type: 'number', value: '0' })}
      </div>`,
      onSubmit: async (fd) => {
        await api.request('breeding', { method: 'POST', bodyObj: Object.fromEntries(fd.entries()) });
        toast('Üreme kaydı eklendi.'); reload();
      }
    });
  }

  function openBarnModal(reload, existing = null) {
    openFormDialog({
      kicker: 'AHIR', title: existing ? 'Ahırı Düzenle' : 'Yeni Ahır / Barınak',
      fieldsHtml: `<div class="form-grid-2">
        ${renderField({ name: 'name', label: 'Ahır / Ağıl Adı', value: existing?.name || '', required: true })}
        ${renderField({ name: 'barn_type', label: 'Tür', type: 'select', value: existing?.barn_type || 'Ahır', options: ['Ahır', 'Ağıl', 'Kümes', 'Besi Barınağı'] })}
        ${renderField({ name: 'capacity', label: 'Toplam Kapasite', type: 'number', value: existing?.capacity ?? '', required: true })}
        ${existing ? '' : renderField({ name: 'occupied', label: 'Başlangıç Hayvan Sayısı', type: 'number', value: '0' })}
        ${renderField({ name: 'address', label: 'Adres / Bölüm', value: existing?.address || '' })}
        ${renderField({ name: 'photo_url', label: 'Fotoğraf URL (Opsiyonel)', value: existing?.photo_url || '' })}
        ${renderField({ name: 'latitude', label: 'Enlem', type: 'number', value: existing?.latitude ?? '' })}
        ${renderField({ name: 'longitude', label: 'Boylam', type: 'number', value: existing?.longitude ?? '' })}
      </div>`,
      onSubmit: async (fd) => {
        const body = Object.fromEntries(fd.entries());
        if (existing) await api.request(`barns/${existing.id}`, { method: 'PUT', bodyObj: body });
        else await api.request('barns', { method: 'POST', bodyObj: body });
        toast('Ahır kaydedildi.'); reload();
      }
    });
  }

  function openStockModal(state, reload, existingOrPrefill = null) {
    const isEdit = Boolean(existingOrPrefill?.id);
    const p = existingOrPrefill || {};
    openFormDialog({
      kicker: 'STOK & KAP', title: isEdit ? 'Stok Kalemini Düzenle' : 'Yeni Yem / Süt Kabı / Stok',
      fieldsHtml: `<div class="form-grid-2">
        ${renderField({ name: 'name', label: 'Ürün Adı', value: p.name || '', required: true, placeholder: 'Saman, Arpa, Günlük Süt...' })}
        ${renderField({ name: 'category', label: 'Kategori', type: 'select', value: p.category || 'Yem', options: ['Yem', 'Kaba Yem', 'Süt / Ürün', 'İlaç', 'Tohum', 'Gübre', 'Yakıt', 'Su'] })}
        ${renderField({ name: 'amount', label: 'Miktar', type: 'number', value: p.amount ?? '', required: true })}
        ${renderField({ name: 'unit', label: 'Birim', type: 'select', value: p.unit || 'kg', options: ['kg', 'ton', 'litre', 'adet', 'çuval', 'balya'] })}
        ${renderField({ name: 'min_limit', label: 'Kritik Uyarı Seviyesi', type: 'number', value: p.min_limit ?? '100' })}
        ${renderField({ name: 'daily_consumption', label: 'Günlük Tüketim', type: 'number', value: p.daily_consumption ?? '0' })}
        ${renderField({ name: 'unit_cost', label: 'Birim Maliyet (₺)', type: 'number', value: p.unit_cost ?? '0' })}
        ${renderField({ name: 'expiry_date', label: 'Son Kullanma Tarihi', type: 'date', value: p.expiry_date || '' })}
      </div>`,
      onSubmit: async (fd) => {
        const body = Object.fromEntries(fd.entries());
        if (isEdit) await api.request(`stock/${p.id}`, { method: 'PUT', bodyObj: body });
        else await api.request('stock', { method: 'POST', bodyObj: body });
        toast('Stok kalemi kaydedildi.'); reload();
      }
    });
  }

  function openStockMovementModal(state, reload, prefill = null) {
    const opts = (state.stock_items || []).map(s => ({ value: s.id, label: `${s.name} (Mevcut: ${s.amount} ${s.unit})` }));
    openFormDialog({
      kicker: 'STOK HAREKETİ', title: 'Stok Giriş / Çıkış',
      fieldsHtml: `<div class="form-grid-2">
        ${renderField({ name: 'stock_item_id', label: 'Stok Ürünü', type: 'select', value: prefill?.stock_item_id || '', options: opts, required: true })}
        ${renderField({ name: 'movement_type', label: 'Hareket Türü', type: 'select', value: prefill?.movement_type || 'cikis', options: [{ value: 'cikis', label: 'Tüketim / Çıkış' }, { value: 'giris', label: 'Alım / Giriş' }] })}
        ${renderField({ name: 'quantity', label: 'Miktar', type: 'number', required: true })}
        ${renderField({ name: 'movement_date', label: 'Tarih', type: 'date', value: new Date().toISOString().slice(0, 10) })}
        ${renderField({ name: 'notes', label: 'Açıklama', full: true })}
      </div>`,
      onSubmit: async (fd) => {
        await api.request('stock-movements', { method: 'POST', bodyObj: Object.fromEntries(fd.entries()) });
        toast('Stok hareketi işlendi.'); reload();
      }
    });
  }

  function openFinanceModal(state, reload) {
    openFormDialog({
      kicker: 'FİNANS', title: 'Yeni Gelir / Gider Kaydı',
      fieldsHtml: `<div class="form-grid-2">
        ${renderField({ name: 'tx_type', label: 'İşlem Türü', type: 'select', options: ['Gider', 'Gelir'], required: true })}
        ${renderField({ name: 'category', label: 'Kategori', type: 'select', options: ['Hayvan Satışı', 'Süt / Ürün Satışı', 'Hasat Satışı', 'Yem Gideri', 'Veteriner / İlaç', 'Tarla Gideri', 'Elektrik', 'Su', 'Yakıt', 'Personel Maaşları', 'Bakım / Onarım', 'Genel'], required: true })}
        ${renderField({ name: 'amount', label: 'Tutar (₺)', type: 'number', required: true })}
        ${renderField({ name: 'tx_date', label: 'Tarih', type: 'date', value: new Date().toISOString().slice(0, 10), required: true })}
        ${renderField({ name: 'payment_method', label: 'Ödeme Yöntemi', type: 'select', options: ['Nakit', 'Havale / EFT', 'Kredi Kartı', 'Vadeli'] })}
        ${renderField({ name: 'description', label: 'Açıklama' })}
        <div class="field" style="grid-column:1/-1"><label>Fatura / Fiş Fotoğrafı (Opsiyonel)</label><input id="finDocFile" type="file" accept="image/*,application/pdf"></div>
      </div>`,
      onSubmit: async (fd) => {
        const body = Object.fromEntries(fd.entries());
        const fileInput = document.getElementById('finDocFile');
        if (fileInput && fileInput.files && fileInput.files[0]) {
          const form = new FormData();
          form.append('file', fileInput.files[0]);
          form.append('kind', fileInput.files[0].type === 'application/pdf' ? 'doc' : 'image');
          const up = await api.request('upload', { method: 'POST', body: form });
          const uploadedPath = up?.file?.path || up?.file?.url || '';
          if (!uploadedPath) throw new Error('Dosya yükleme yanıtı geçersiz.');
          body.document_path = uploadedPath;
        }
        await api.request('finance', { method: 'POST', bodyObj: body });
        toast('Finans kaydı eklendi.'); reload();
      }
    });
  }

  function openDebtModal(reload) {
    openFormDialog({
      kicker: 'CARİ', title: 'Yeni Borç / Alacak Kaydı',
      fieldsHtml: `<div class="form-grid-2">
        ${renderField({ name: 'record_type', label: 'Tür', type: 'select', options: [{ value: 'alacak', label: 'Alacak' }, { value: 'borc', label: 'Borç' }] })}
        ${renderField({ name: 'party_name', label: 'Kişi / Firma', required: true })}
        ${renderField({ name: 'amount', label: 'Tutar (₺)', type: 'number', required: true })}
        ${renderField({ name: 'due_date', label: 'Vade Tarihi', type: 'date' })}
      </div>`,
      onSubmit: async (fd) => {
        await api.request('debts', { method: 'POST', bodyObj: Object.fromEntries(fd.entries()) });
        toast('Cari kayıt eklendi.'); reload();
      }
    });
  }

  function openEquipmentModal(state, reload, existing = null) {
    const fieldOpts = [{ value: '', label: 'Genel' }, ...(state.fields || []).map(f => ({ value: f.id, label: f.name }))];
    openFormDialog({
      kicker: 'EKİPMAN', title: existing ? 'Ekipmanı Düzenle' : 'Yeni Araç / Makine',
      fieldsHtml: `<div class="form-grid-2">
        ${renderField({ name: 'name', label: 'Ekipman Adı', value: existing?.name || '', required: true })}
        ${renderField({ name: 'category', label: 'Kategori', type: 'select', value: existing?.category || 'tarim_makinesi', options: [{ value: 'traktor', label: 'Traktör' }, { value: 'tarim_makinesi', label: 'Tarım Makinesi' }, { value: 'arac', label: 'Araç' }, { value: 'diger', label: 'Diğer' }] })}
        ${renderField({ name: 'brand_model', label: 'Marka / Model', value: existing?.brand_model || '' })}
        ${renderField({ name: 'plate_or_serial', label: 'Plaka / Seri No', value: existing?.plate_or_serial || '' })}
        ${renderField({ name: 'purchase_date', label: 'Alış Tarihi', type: 'date', value: existing?.purchase_date || '' })}
        ${renderField({ name: 'purchase_price', label: 'Alış Fiyatı (₺)', type: 'number', value: existing?.purchase_price ?? '' })}
        ${renderField({ name: 'assigned_field_id', label: 'Kullanıldığı Tarla', type: 'select', value: existing?.assigned_field_id || '', options: fieldOpts })}
        ${renderField({ name: 'next_maintenance_date', label: 'Sonraki Bakım Tarihi', type: 'date', value: existing?.next_maintenance_date || '' })}
        ${renderField({ name: 'status', label: 'Durum', type: 'select', value: existing?.status || 'aktif', options: ['aktif', 'bakimda', 'arizali', 'satildi'] })}
        ${renderField({ name: 'photo_url', label: 'Fotoğraf URL (Opsiyonel)', value: existing?.photo_url || '' })}
      </div>`,
      onSubmit: async (fd) => {
        const body = Object.fromEntries(fd.entries());
        if (existing) await api.request(`equipment/${existing.id}`, { method: 'PUT', bodyObj: body });
        else await api.request('equipment', { method: 'POST', bodyObj: body });
        toast('Ekipman kaydedildi.'); reload();
      }
    });
  }

  function openEmployeeModal(reload) {
    openFormDialog({
      kicker: 'PERSONEL', title: 'Yeni Çalışan Ekle',
      fieldsHtml: `<div class="form-grid-2">
        ${renderField({ name: 'full_name', label: 'Ad Soyad', required: true })}
        ${renderField({ name: 'role_title', label: 'Görev / Unvan' })}
        ${renderField({ name: 'phone', label: 'Telefon' })}
        ${renderField({ name: 'salary', label: 'Maaş (₺)', type: 'number' })}
      </div>`,
      onSubmit: async (fd) => {
        await api.request('employees', { method: 'POST', bodyObj: Object.fromEntries(fd.entries()) });
        toast('Çalışan eklendi.'); reload();
      }
    });
  }

  function openTaskModal(state, reload, existing = null, initialDate = null) {
    const empOpts = [{ value: '', label: 'Atanmadı' }, ...(state.employees || []).map(e => ({ value: e.id, label: e.full_name }))];
    openFormDialog({
      kicker: 'GÖREV', title: existing ? 'Görevi Düzenle' : 'Yeni Görev / Hatırlatma',
      fieldsHtml: `<div class="form-grid-2">
        ${renderField({ name: 'title', label: 'Görev Başlığı', value: existing?.title || '', required: true })}
        ${renderField({ name: 'due_date', label: 'Tarih', type: 'date', value: existing?.due_date || initialDate || new Date().toISOString().slice(0, 10), required: true })}
        ${renderField({ name: 'employee_id', label: 'Sorumlu Çalışan', type: 'select', value: existing?.employee_id || '', options: empOpts })}
        ${renderField({ name: 'priority', label: 'Öncelik', type: 'select', value: existing?.priority || 'Normal', options: ['Normal', 'Yüksek', 'Düşük'] })}
        ${renderField({ name: 'related_type', label: 'Bağlı Modül', type: 'select', value: existing?.related_type || '', options: [{ value: '', label: 'Genel' }, { value: 'field', label: 'Arazi' }, { value: 'animal', label: 'Hayvan' }, { value: 'equipment', label: 'Ekipman' }] })}
        ${renderField({ name: 'related_id', label: 'İlgili Kayıt No', type: 'number', value: existing?.related_id ?? '' })}
        ${renderField({ name: 'status', label: 'Durum', type: 'select', value: existing?.status || 'Bekliyor', options: ['Bekliyor', 'Devam ediyor', 'Tamamlandı'] })}
        ${renderField({ name: 'description', label: 'Açıklama', type: 'textarea', value: existing?.description || '', full: true })}
      </div>`,
      onSubmit: async (fd) => {
        const body = Object.fromEntries(fd.entries());
        if (existing) await api.request(`tasks/${existing.id}`, { method: 'PUT', bodyObj: body });
        else await api.request('tasks', { method: 'POST', bodyObj: body });
        toast('Görev kaydedildi.'); reload();
      }
    });
  }

  function openContactModal(reload) {
    openFormDialog({
      kicker: 'REHBER', title: 'Yeni Müşteri / Tedarikçi',
      fieldsHtml: `<div class="form-grid-2">
        ${renderField({ name: 'name', label: 'Ad / Firma Adı', required: true })}
        ${renderField({ name: 'contact_type', label: 'Tür', type: 'select', options: [{ value: 'musteri', label: 'Müşteri' }, { value: 'tedarikci', label: 'Tedarikçi' }, { value: 'her_ikisi', label: 'Her İkisi' }] })}
        ${renderField({ name: 'phone', label: 'Telefon' })}
        ${renderField({ name: 'email', label: 'E-posta', type: 'email' })}
        ${renderField({ name: 'address', label: 'Adres', type: 'textarea', full: true })}
      </div>`,
      onSubmit: async (fd) => {
        await api.request('contacts', { method: 'POST', bodyObj: Object.fromEntries(fd.entries()) });
        toast('Kişi/firma eklendi.'); reload();
      }
    });
  }

  function openOrderModal(state, reload, existing = null) {
    const stockOpts = [{ value: '', label: 'Stoktan düşme' }, ...(state.stock_items || []).map(s => ({ value: s.id, label: `${s.name} (${s.amount} ${s.unit})` }))];
    openFormDialog({
      kicker: 'SİPARİŞ', title: existing ? 'Siparişi Düzenle' : 'Yeni Satış Siparişi',
      fieldsHtml: `<div class="form-grid-2">
        ${renderField({ name: 'customer_name', label: 'Müşteri Adı', value: existing?.customer_name || '', required: true })}
        ${renderField({ name: 'order_type', label: 'Satış Türü', type: 'select', value: existing?.order_type || 'hayvan_satisi', options: [{ value: 'hayvan_satisi', label: 'Hayvan Satışı' }, { value: 'sut_urun', label: 'Süt ve Ürün' }, { value: 'hasat_satisi', label: 'Hasat Satışı' }, { value: 'diger', label: 'Diğer' }] })}
        ${renderField({ name: 'item_summary', label: 'Ürün / Hayvan Özeti', value: existing?.item_summary || '', required: true })}
        ${renderField({ name: 'amount', label: 'Toplam Tutar (₺)', type: 'number', value: existing?.amount ?? '', required: true })}
        ${existing ? '' : renderField({ name: 'stock_item_id', label: 'Stok Kalemi (Opsiyonel)', type: 'select', options: stockOpts })}
        ${existing ? '' : renderField({ name: 'quantity', label: 'Düşülecek Miktar', type: 'number' })}
        ${renderField({ name: 'status', label: 'Durum', type: 'select', value: existing?.status || 'Taslak', options: ['Taslak', 'Onaylandı', 'Hazırlanıyor', 'Teslim edildi', 'İptal edildi'] })}
        ${renderField({ name: 'order_date', label: 'Sipariş Tarihi', type: 'date', value: existing?.order_date || new Date().toISOString().slice(0, 10) })}
      </div>`,
      onSubmit: async (fd) => {
        const body = Object.fromEntries(fd.entries());
        if (existing) await api.request(`orders/${existing.id}`, { method: 'PUT', bodyObj: body });
        else await api.request('orders', { method: 'POST', bodyObj: body });
        toast('Sipariş kaydedildi.'); reload();
      }
    });
  }

  function openFarmDocModal(farmId, reload) {
    openFormDialog({
      kicker: 'İŞLETME BELGESİ', title: 'Tapu / Ruhsat / Belge Ekle',
      fieldsHtml: `<div class="form-grid-2">
        ${renderField({ name: 'title', label: 'Belge Başlığı', required: true })}
        ${renderField({ name: 'doc_type', label: 'Tür', type: 'select', options: ['Tapu', 'İşletme Ruhsatı', 'Sağlık Sertifikası', 'Diğer'] })}
        <div class="field" style="grid-column:1/-1"><label>Dosya (PDF veya Görsel)</label><input id="farmDocFile" type="file" accept="image/*,application/pdf" required></div>
      </div>`,
      onSubmit: async (fd) => {
        const body = Object.fromEntries(fd.entries());
        const f = document.getElementById('farmDocFile')?.files?.[0];
        if (!f) return;
        const form = new FormData();
        form.append('file', f);
        form.append('kind', f.type === 'application/pdf' ? 'doc' : 'image');
        const up = await api.request('upload', { method: 'POST', body: form });
        body.file_path = up?.file?.path || up?.file?.url || '';
        if (!body.file_path) throw new Error('Belge yüklenemedi.');
        await api.request(`farms/${farmId}/documents`, { method: 'POST', bodyObj: body });
        toast('Belge eklendi.'); reload();
      }
    });
  }

  function openFarmPhotoModal(farmId, reload) {
    openFormDialog({
      kicker: 'GALERİ', title: 'İşletme Fotoğrafı Ekle',
      fieldsHtml: `
        ${renderField({ name: 'caption', label: 'Açıklama' })}
        <div class="field"><label>Fotoğraf</label><input id="farmGalFile" type="file" accept="image/*" required></div>`,
      onSubmit: async (fd) => {
        const body = Object.fromEntries(fd.entries());
        const f = document.getElementById('farmGalFile')?.files?.[0];
        if (!f) return;
        const form = new FormData();
        form.append('file', f);
        form.append('kind', 'image');
        const up = await api.request('upload', { method: 'POST', body: form });
        body.file_path = up?.file?.path || up?.file?.url || '';
        if (!body.file_path) throw new Error('Fotoğraf yüklenemedi.');
        await api.request(`farms/${farmId}/photos`, { method: 'POST', bodyObj: body });
        toast('Fotoğraf galeriye eklendi.'); reload();
      }
    });
  }

  function openRecipeModal(state, reload) {
    const items = state.stock_items || [];
    const optionsHtml = items.map(s => `<option value="${s.id}">${esc(s.name)} (${esc(s.unit)})</option>`).join('');
    openFormDialog({
      kicker: 'YEM REÇETESİ', title: 'Çoklu Bileşenli Yem Reçetesi',
      fieldsHtml: `
        <div class="form-grid-2">
          ${renderField({ name: 'name', label: 'Reçete Adı', required: true })}
          ${renderField({ name: 'target_group', label: 'Hedef Grup', placeholder: 'Besi, Süt İneği, Kuzu...' })}
        </div>
        <div style="margin:8px 0">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
            <label style="font-size:11px;font-weight:700">Yem Bileşenleri (Hayvan Başına Günlük)</label>
            <button type="button" class="btn-xs" id="addRecipeRowBtn">+ Bileşen Ekle</button>
          </div>
          <div id="recipeRowsBox">
            <div class="recipe-ing-row">
              <select name="ing_stock_id" required>${optionsHtml}</select>
              <input type="number" step="any" min="0.01" name="ing_qty" placeholder="Miktar" required>
              <button type="button" class="btn-xs danger" data-remove-ing>×</button>
            </div>
          </div>
          <div id="recipeCostPreview" class="recipe-cost-preview">Tahmini Günlük Maliyet (1 Hayvan): <b>₺0,00</b></div>
        </div>`,
      onMount: (form) => {
        const costMap = Object.fromEntries(items.map(s => [Number(s.id), Number(s.unit_cost || 0)]));
        const updateCost = () => {
          let total = 0;
          form.querySelectorAll('.recipe-ing-row').forEach(row => {
            const sid = Number(row.querySelector('[name="ing_stock_id"]')?.value || 0);
            const qty = Number(row.querySelector('[name="ing_qty"]')?.value || 0);
            total += (costMap[sid] || 0) * Math.max(0, qty);
          });
          const out = form.querySelector('#recipeCostPreview');
          if (out) out.innerHTML = `Tahmini Günlük Maliyet (1 Hayvan): <b>${money(total)}</b>`;
        };
        const bindRow = (row) => {
          row.querySelector('[name="ing_stock_id"]').onchange = updateCost;
          row.querySelector('[name="ing_qty"]').oninput = updateCost;
          const rm = row.querySelector('[data-remove-ing]');
          if (rm) rm.onclick = () => { row.remove(); updateCost(); };
        };
        form.querySelectorAll('.recipe-ing-row').forEach(bindRow);
        form.querySelector('#addRecipeRowBtn').onclick = () => {
          const row = document.createElement('div');
          row.className = 'recipe-ing-row';
          row.innerHTML = `<select name="ing_stock_id" required>${optionsHtml}</select><input type="number" step="any" min="0.01" name="ing_qty" placeholder="Miktar" required><button type="button" class="btn-xs danger" data-remove-ing>×</button>`;
          form.querySelector('#recipeRowsBox').appendChild(row);
          bindRow(row);
          updateCost();
        };
      },
      onSubmit: async (fd, form) => {
        const ingredients = [];
        form.querySelectorAll('.recipe-ing-row').forEach(row => {
          const sid = Number(row.querySelector('[name="ing_stock_id"]')?.value || 0);
          const qty = Number(row.querySelector('[name="ing_qty"]')?.value || 0);
          if (sid > 0 && qty > 0) ingredients.push({ stock_item_id: sid, quantity: qty });
        });
        if (!ingredients.length) throw new Error('En az bir yem bileşeni ekleyin.');
        await api.request('feed-recipes', {
          method: 'POST',
          bodyObj: { name: fd.get('name'), target_group: fd.get('target_group'), ingredients }
        });
        toast('Yem reçetesi kaydedildi.'); reload();
      }
    });
  }

  function openBudgetModal(reload) {
    openFormDialog({
      kicker: 'BÜTÇE', title: 'Aylık Bütçe Limiti Belirle',
      fieldsHtml: `<div class="form-grid-2">
        ${renderField({ name: 'category', label: 'Kategori', type: 'select', options: ['Yem Gideri', 'Veteriner / İlaç', 'Elektrik', 'Su', 'Yakıt', 'Personel Maaşları', 'Tarla Gideri', 'Bakım / Onarım'], required: true })}
        ${renderField({ name: 'monthly_limit', label: 'Aylık Limit (₺)', type: 'number', required: true })}
      </div>`,
      onSubmit: async (fd) => {
        await api.request('finance/budgets', { method: 'POST', bodyObj: Object.fromEntries(fd.entries()) });
        toast('Bütçe limiti kaydedildi.'); reload();
      }
    });
  }

  function openUserModal(cb) {
    openFormDialog({
      kicker: 'KULLANICI', title: 'Yeni Kullanıcı Ekle',
      fieldsHtml: `<div class="form-grid-2">
        ${renderField({ name: 'username', label: 'Kullanıcı Adı', required: true })}
        ${renderField({ name: 'full_name', label: 'Ad Soyad', required: true })}
        ${renderField({ name: 'role', label: 'Rol', type: 'select', options: [{ value: 'admin', label: 'Admin (Tam Yetki)' }, { value: 'manager', label: 'Yönetici' }, { value: 'worker', label: 'Personel' }, { value: 'viewer', label: 'İzleyici (Salt Okunur)' }] })}
        ${renderField({ name: 'password', label: 'Şifre (min 6 krk)', type: 'password', required: true })}
      </div>`,
      onSubmit: async (fd) => {
        await api.request('users', { method: 'POST', bodyObj: Object.fromEntries(fd.entries()) });
        toast('Kullanıcı oluşturuldu.'); if (cb) cb();
      }
    });
  }

  async function loadUsers() {
    const box = document.getElementById('usersListBox');
    if (!box) return;
    try {
      const res = await api.request('users');
      const roles = ['admin', 'manager', 'worker', 'viewer'];
      box.innerHTML = (res.items || []).map(u => `
        <div class="kv-item" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
          <div>
            <strong>${esc(u.full_name)}</strong> (${esc(u.username)})
            <br><small>${Number(u.active) ? 'Aktif' : 'Pasif'}</small>
          </div>
          <div class="row-actions">
            <select class="user-role-sel" data-uid="${u.id}" aria-label="Rol seç" style="padding:4px 6px;border:1px solid var(--border);border-radius:6px;font-size:11px">
              ${roles.map(r => `<option value="${r}" ${u.role === r ? 'selected' : ''}>${r}</option>`).join('')}
            </select>
            <button type="button" class="btn-xs user-toggle-btn" data-uid="${u.id}" data-active="${Number(u.active)}">${Number(u.active) ? 'Pasifleştir' : 'Aktifleştir'}</button>
            <button type="button" class="btn-xs danger user-del-btn" data-uid="${u.id}">Sil</button>
          </div>
        </div>`).join('') || '<small style="color:var(--muted)">Kullanıcı yok.</small>';

      box.querySelectorAll('.user-role-sel').forEach(sel => {
        sel.onchange = async () => {
          await api.request(`users/${sel.dataset.uid}`, { method: 'PUT', bodyObj: { role: sel.value } });
          toast('Kullanıcı rolü güncellendi.');
        };
      });
      box.querySelectorAll('.user-toggle-btn').forEach(btn => {
        btn.onclick = async () => {
          const next = btn.dataset.active === '1' ? 0 : 1;
          await api.request(`users/${btn.dataset.uid}`, { method: 'PUT', bodyObj: { active: next } });
          toast('Kullanıcı durumu güncellendi.');
          loadUsers();
        };
      });
      box.querySelectorAll('.user-del-btn').forEach(btn => {
        btn.onclick = () => confirmAction({
          title: 'Kullanıcıyı Sil',
          message: 'Bu kullanıcı hesabını silmek istediğinize emin misiniz?',
          okLabel: 'Sil',
          onConfirm: async () => {
            await api.request(`users/${btn.dataset.uid}`, { method: 'DELETE' });
            toast('Kullanıcı silindi.');
            loadUsers();
          }
        });
      });
    } catch (err) {
      box.innerHTML = '<small style="color:var(--muted)">Kullanıcı listesi yalnızca Admin rolüne açıktır.</small>';
    }
  }

  async function loadAuditLogs() {
    const box = document.getElementById('auditLogsBox');
    if (!box) return;
    try {
      const res = await api.request('audit-logs');
      box.innerHTML = (res.items || []).slice(0, 30).map(l => `<div class="kv-item"><strong>${esc(l.action)}</strong> · ${esc(l.entity)} ${l.entity_id ? '#' + esc(l.entity_id) : ''}<br><small>${esc(l.created_at || '')} · Kullanıcı #${esc(l.user_id || '-')}</small></div>`).join('') || '<small style="color:var(--muted)">Henüz işlem kaydı yok.</small>';
    } catch (_) {
      box.innerHTML = '<small style="color:var(--muted)">İşlem geçmişi yalnızca yöneticilere açıktır.</small>';
    }
  }

  window._cinarCropSale = (cropId) => openFormDialog({
    kicker: 'HASAT SATIŞI', title: 'Ürün Satış Kaydı',
    fieldsHtml: `<div class="form-grid-2">
      ${renderField({ name: 'amount', label: 'Satış Tutarı (₺)', type: 'number', required: true })}
      ${renderField({ name: 'harvest_amount', label: 'Hasat Miktarı (kg)', type: 'number' })}
      ${renderField({ name: 'sale_date', label: 'Satış Tarihi', type: 'date', value: new Date().toISOString().slice(0, 10) })}
      ${renderField({ name: 'buyer', label: 'Alıcı' })}
    </div>`,
    onSubmit: async (fd) => {
      await api.request(`crops/${cropId}/sale`, { method: 'POST', bodyObj: Object.fromEntries(fd.entries()) });
      toast('Ürün satışı kaydedildi ve finansa aktarıldı.');
      if (window._cinarReload) window._cinarReload();
    }
  });

  window._cinarApplyRecipe = (recipeId) => openFormDialog({
    kicker: 'YEM TÜKETİMİ', title: 'Reçeteyi Uygula (Stoktan Düş)',
    fieldsHtml: `<div class="form-grid-2">
      ${renderField({ name: 'head_count', label: 'Hayvan Sayısı', type: 'number', value: '1', required: true })}
      ${renderField({ name: 'days', label: 'Gün Sayısı', type: 'number', value: '1', required: true })}
    </div>`,
    onSubmit: async (fd) => {
      const r = await api.request(`feed-recipes/${recipeId}/apply`, { method: 'POST', bodyObj: Object.fromEntries(fd.entries()) });
      toast(`Reçete uygulandı (${r.deducted_count} stok kalemi düşüldü).`);
      if (window._cinarReload) window._cinarReload();
    }
  });

  function openCalendarModal(reload, defaultDate = '') {
    openFormDialog({
      kicker: 'TAKVİM', title: 'Yeni Takvim Etkinliği',
      fieldsHtml: `<div class="form-grid-2">
        ${renderField({ name: 'title', label: 'Etkinlik Başlığı', required: true })}
        ${renderField({ name: 'event_date', label: 'Tarih', type: 'date', value: defaultDate || new Date().toISOString().slice(0, 10), required: true })}
        ${renderField({ name: 'event_type', label: 'Tür', type: 'select', options: ['genel', 'asi', 'hasat', 'bakim', 'toplanti'] })}
        ${renderField({ name: 'notes', label: 'Notlar' })}
      </div>`,
      onSubmit: async (fd) => {
        await api.request('calendar', { method: 'POST', bodyObj: Object.fromEntries(fd.entries()) });
        toast('Etkinlik takvime eklendi.'); reload();
      }
    });
  }

  function bindAiPageEvents(reload) {
    const chatBox = document.getElementById('aiChatBox');
    const draftArea = document.getElementById('aiDraftArea');
    const form = document.getElementById('aiChatForm');
    const input = document.getElementById('aiPromptInput');

    const appendMsg = (text, who) => {
      const div = document.createElement('div');
      div.className = `ai-msg ${who}`;
      div.textContent = text;
      chatBox.appendChild(div);
      chatBox.scrollTop = chatBox.scrollHeight;
    };

    // Tek noktadan AI çağrısı: "düşünüyor..." göstergesi + hata yakalama (hatalar sohbette görünür)
    const askAi = async (bodyObj) => {
      const typing = document.createElement('div');
      typing.className = 'ai-msg bot ai-typing';
      typing.textContent = 'AI düşünüyor...';
      chatBox.appendChild(typing);
      chatBox.scrollTop = chatBox.scrollHeight;
      try {
        const res = await api.request('ai/task', { method: 'POST', bodyObj });
        typing.remove();
        handleAiResponse(res);
      } catch (err) {
        typing.remove();
        appendMsg(err.message || 'AI yanıt veremedi.', 'bot');
      }
    };

    const handleAiResponse = (res) => {
      if (!res.ok) {
        appendMsg(res.error || 'AI yanıt veremedi.', 'bot');
        return;
      }
      appendMsg(res.reply || 'Yanıt alındı.', 'bot');
      if (res.draft_action) {
        const d = res.draft_action;
        const cap = d.capacity_check ? `<br><small>Hedef Ahır Kapasite: ${d.capacity_check.occupied}/${d.capacity_check.capacity} ${d.capacity_check.will_exceed ? '(UYARI: Kapasite aşılacak!)' : ''}</small>` : '';
        draftArea.innerHTML = `
          <div class="ai-draft-card">
            <b>İşlem Taslağı (Onay Bekliyor):</b> ${esc(d.summary || d.action_type)} ${cap}
            <div style="margin-top:8px;display:flex;gap:8px">
              <button type="button" class="btn-primary" id="confirmAiDraftBtn">Onayla ve Uygula</button>
              <button type="button" class="btn-outline" id="rejectAiDraftBtn">Vazgeç</button>
            </div>
          </div>`;
        document.getElementById('confirmAiDraftBtn').onclick = async (e) => {
          e.target.disabled = true;
          try {
            const r = await api.request('ai/confirm', { method: 'POST', bodyObj: { draft_action: d } });
            draftArea.innerHTML = '';
            toast(r.message || 'İşlem uygulandı.');
            reload();
          } catch (err) {
            e.target.disabled = false;
            toast(err.message || 'İşlem uygulanamadı.');
          }
        };
        document.getElementById('rejectAiDraftBtn').onclick = () => { draftArea.innerHTML = ''; };
      }
    };

    form.onsubmit = async (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      input.value = '';
      appendMsg(text, 'user');
      const task = /(taşı|transfer|görev|ekle|kaydet|gider|gelir|sat[ıi]ld|sattı|öldü|ölmüş|telef|vefat)/i.test(text) ? 'propose_action' : 'chat';
      await askAi({ task, prompt: text, command: text });
    };

    const voiceBtn = document.getElementById('voiceCmdBtn');
    if (voiceBtn) {
      voiceBtn.onclick = () => {
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SR) { toast('Tarayıcınız sesli komut tanımayı desteklemiyor.'); return; }
        const rec = new SR();
        rec.lang = 'tr-TR';
        rec.start();
        toast('Dinleniyor... Komutunuzu söyleyin.');
        rec.onresult = async (ev) => {
          const transcript = ev.results[0][0].transcript;
          appendMsg(`[Sesli Komut]: ${transcript}`, 'user');
          await askAi({ task: 'parse_voice_command', command: transcript });
        };
      };
    }

    const photoInput = document.getElementById('aiPhotoFile');
    if (photoInput) {
      photoInput.onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const dataUrl = await compressImage(file, 640, 0.72);
        appendMsg('Fotoğraf analizi istendi...', 'user');
        await askAi({ task: 'analyze_photo', image_data: dataUrl });
      };
    }

    window._cinarQuickAI = async (task, prompt) => {
      appendMsg(prompt, 'user');
      await askAi({ task, prompt });
    };
  }

  return {
    render,
    meta,
    openAnimalDetail,
    openFieldDetail,
    openFarmModal,
    openFieldModal,
    openCropModal,
    openAnimalModal,
    openHealthModal,
    openBarnModal,
    openStockModal,
    openStockMovementModal,
    openFinanceModal,
    openEquipmentModal,
    openTaskModal,
    openOrderModal,
  };
})();
