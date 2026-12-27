/**
 * Parsel Sorgulama, Kalıcı İşletme Bazlı GeoJSON Arşivi ve WGS84 Alan Hesaplama
 * - Kastamonu İl Özel İdaresi açık katman sorgusu korunur.
 * - İzmir/Aliağa ve diğer iller için kalıcı sunucu + IndexedDB parsel arşivi kullanılır; sahte poligon üretilmez.
 * - Tapu alanı (deed_area_dekar) ile ölçülen alan (area_dekar) ayrı izlenir.
 */
window.CinarParcel = (() => {
  function parse(data) {
    if (data?.type === 'FeatureCollection') {
      if (data.features?.length !== 1) throw Error('Tek bir parsel içeren dosya seçin.');
      data = data.features[0];
    }
    const g = data?.type === 'Feature' ? data.geometry : data;
    const polygons = g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? g.coordinates : null;
    const invalid = () => { throw Error('Geçerli bir WGS84 Polygon veya MultiPolygon seçin.'); };
    if (!Array.isArray(polygons) || !polygons.length) invalid();
    let west = 180, east = -180, north = -90, south = 90, area = 0;
    for (const rings of polygons) {
      if (!Array.isArray(rings) || !rings.length) invalid();
      let part = 0;
      rings.forEach((ring, i) => {
        if (!Array.isArray(ring) || ring.length < 4) invalid();
        const points = ring.map(p => {
          if (!Array.isArray(p) || !p.every(Number.isFinite) || p.length < 2 ||
              Math.abs(p[0]) > 180 || Math.abs(p[1]) > 90) invalid();
          const [lng, lat] = p;
          west = Math.min(west, lng); east = Math.max(east, lng);
          north = Math.max(north, lat); south = Math.min(south, lat);
          return { lng, lat };
        });
        const end = points[points.length - 1];
        if (end.lng !== points[0].lng || end.lat !== points[0].lat) invalid();
        part += (i ? -1 : 1) * window.CinarMap.calcPolygonAreaSqMeters(points);
      });
      if (!(part > 0)) invalid();
      area += part;
    }
    return {
      polygon_geojson: JSON.stringify({ type: g.type, coordinates: g.coordinates }),
      latitude: ((north + south) / 2).toFixed(7),
      longitude: ((west + east) / 2).toFixed(7),
      area_dekar: (area / 1000).toFixed(2),
    };
  }

  const service = 'https://e-imar.kastamonuozelidare.gov.tr/arcgis/rest/services/IDARE_PUBLIC/TKGM_PUBLIC/FeatureServer';
  const keys = ['city', 'district', 'neighborhood', 'block_no', 'parcel_no'];
  const normalize = v => String(v ?? '').trim().toLocaleLowerCase('tr').replace(/ı/g, 'i')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+(mahallesi|mah\.?|koyu|koy)$/i, '').replace(/\s+/g, ' ');
  const number = v => String(v ?? '').trim().replace(/^0+(?=\d)/, '');
  const identity = values => JSON.stringify(values.map((v, i) => i < 3 ? normalize(v) : number(v)));

  // İşletmeye özel kalıcı arşiv belleği (sunucudan/IndexedDB'den hydrate edilir)
  const local = new Map();
  const lists = new Map();
  let currentState = null;

  function hydrateFromState(state) {
    currentState = state;
    local.clear();
    (state?.parcel_archives || []).forEach(pa => {
      const k = identity([pa.city, pa.district, pa.neighborhood, pa.block_no, pa.parcel_no]);
      local.set(k, {
        id: pa.id,
        city: pa.city,
        district: pa.district,
        neighborhood: pa.neighborhood,
        block_no: pa.block_no,
        parcel_no: pa.parcel_no,
        polygon_geojson: typeof pa.polygon_geojson === 'string' ? pa.polygon_geojson : JSON.stringify(pa.polygon_geojson),
        latitude: pa.latitude ? String(pa.latitude) : '',
        longitude: pa.longitude ? String(pa.longitude) : '',
        area_dekar: pa.area_dekar ? String(pa.area_dekar) : '0',
        deed_area_dekar: pa.deed_area_dekar ?? '',
        source: pa.source || 'Kalıcı İşletme Arşivi',
        verified_status: pa.verified_status || 'arsiv',
        checked_at: pa.checked_at || pa.created_at || '',
      });
    });
  }

  function extractArchivePayload(fc) {
    const records = new Map();
    const payloads = [];
    for (const feature of (fc.features || [])) {
      const p = feature.properties || {};
      const attrs = Object.fromEntries(Object.entries(p).map(([k, v]) => [normalize(k).replace(/[ _]/g, ''), v]));
      const city = attrs.il || attrs.city || attrs.iladi;
      const district = attrs.ilce || attrs.district || attrs.ilceadi;
      const neighborhood = attrs.mahalle || attrs.neighborhood || attrs.mahalleadi || attrs.koy;
      const blockNo = attrs.adano ?? attrs.ada ?? attrs.blockno;
      const parcelNo = attrs.parselno ?? attrs.parcelno ?? attrs.parsel;
      const ids = [city, district, neighborhood, blockNo, parcelNo];
      if (Number(parcelNo) === 0 || ids.slice(0, 3).some(v => !normalize(v)) || ids.slice(3).some(v => !/^\d{1,12}$/.test(String(v ?? '')))) {
        throw Error('Her kayıtta il, ilçe, mahalle, adaNo ve parselNo bulunmalı.');
      }
      const key = identity(ids);
      if (records.has(key)) throw Error('Aynı parsel birden çok kez geçiyor. Dosyayı kontrol edin.');
      const parsed = parse(feature);
      const deedVal = attrs.tapualani ?? attrs.deedareadekar ?? '';
      const entry = {
        ...parsed,
        city: String(city).trim(),
        district: String(district).trim(),
        neighborhood: String(neighborhood).trim(),
        block_no: number(blockNo),
        parcel_no: number(parcelNo),
        deed_area_dekar: deedVal !== '' && Number.isFinite(Number(deedVal)) ? Number(deedVal) : null,
        source: String(attrs.kaynak || attrs.source || 'Kullanıcı GeoJSON Arşivi').slice(0, 120),
        verified_status: 'arsiv',
        checked_at: new Date().toISOString().slice(0, 19).replace('T', ' '),
      };
      records.set(key, entry);
      payloads.push(entry);
    }
    if (!records.size) throw Error('Dosyada parsel yok.');
    return payloads;
  }

  async function updateArchive(items, clear = false) {
    if (!currentState) return;
    if (clear) local.clear();
    for (const item of items) local.set(identity(keys.map(k => item[k])), item);
    currentState.parcel_archives = Array.from(local.values());
    await window.CinarAPI.cacheSet('bootstrap_' + currentState.active_farm_id, currentState);
  }

  async function persistArchiveItems(payloads) {
    const state = currentState;
    const result = await window.CinarAPI.request('parcel-archives', {
      method: 'POST',
      bodyObj: { items: payloads },
      label: `${payloads.length} GeoJSON parsel arşivi`,
    });
    if (state === currentState) await updateArchive(result.items || payloads);
    return result;
  }

  async function query(layer, params, signal) {
    const url = service + '/' + layer + '/query?' + new URLSearchParams(params);
    if (layer && lists.has(url)) return lists.get(url);
    let res;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        res = await fetch(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
        if (res.status < 500 || attempt) break;
      } catch (err) {
        if (signal.aborted || attempt) throw err;
      }
      await new Promise(resolve => setTimeout(resolve, 600));
    }
    if (!res.ok) throw Error('Parsel servisi yanıt vermedi.');
    const data = await res.json();
    if (!Array.isArray(data.features) || data.exceededTransferLimit) throw Error('Sonuç eksik veya belirsiz. Sınır yüklenmedi.');
    if (layer) lists.set(url, data.features);
    return data.features;
  }

  async function lookup(values, signal) {
    const key = identity(values);
    if (local.has(key)) {
      const hit = local.get(key);
      return {
        data: hit,
        source: hit.source || 'Kalıcı İşletme Arşivi',
        verified_status: hit.verified_status || 'arsiv',
        checked_at: hit.checked_at || new Date().toISOString().slice(0, 19).replace('T', ' '),
      };
    }
    const [city, district, neighborhood, block, parcel] = JSON.parse(key);
    if (city !== 'kastamonu') {
      throw Error(
        'Bu il için kamuya açık izinli canlı kadastro API\'si bulunmuyor (TKGM dış API\'si izinsiz sorguya kapalıdır). ' +
        'Sahte poligon üretilmez; TKGM Parsel Sorgu\'dan indirdiğiniz GeoJSON dosyasını arşive yükleyebilir veya haritada manuel çizebilirsiniz.'
      );
    }
    if (!/^\d{1,12}$/.test(block) || !/^\d{1,12}$/.test(parcel)) throw Error('Numaraları kontrol edin.');
    const pick = (rows, match, attr) => {
      const matches = rows.map(f => f.attributes).filter(match);
      if (matches.length !== 1 || !Number.isSafeInteger(matches[0][attr])) throw Error('Tek bir eşleşme bulunamadı. İlçe ve mahalleyi kontrol edin.');
      return matches[0][attr];
    };
    const list = (layer, outFields, where, resultRecordCount) => query(layer, { where, outFields, f: 'json', returnGeometry: false, resultRecordCount }, signal);
    const districts = await list(2, 'ad,mahalleref', 'durum=3', 100);
    const ref = pick(districts, x => normalize(x.ad) === district, 'mahalleref');
    const places = await list(1, 'tapukimlik,tapumahall,kadastroma', 'ilceref=' + ref + ' AND durum=3', 1000);
    const id = pick(places, x => [x.tapumahall, x.kadastroma].some(n => normalize(n) === neighborhood), 'tapukimlik');
    const fs = await query(0, {
      where: "tapumahall=" + id + " AND adano='" + block + "' AND parselno='" + parcel + "' AND durum=3",
      outFields: 'adano,parselno,tapumahall',
      returnGeometry: true,
      outSR: 4326,
      f: 'geojson',
      resultRecordCount: 2,
    }, signal);
    const p = fs[0]?.properties;
    if (fs.length !== 1 || p?.tapumahall !== id || number(p.adano) !== block || number(p.parselno) !== parcel) {
      throw Error('Tek bir eşleşme bulunamadı. Ada ve parseli kontrol edin.');
    }
    const checkedAt = new Date().toISOString().slice(0, 19).replace('T', ' ');
    return {
      data: parse(fs[0]),
      source: 'Kastamonu İl Özel İdaresi (TKGM_PUBLIC)',
      verified_status: 'dogrulandi',
      checked_at: checkedAt,
    };
  }

  async function geocodeLocation(city, district, neighborhood, signal) {
    const q = [neighborhood, district, city, 'Türkiye'].filter(Boolean).join(', ');
    if (!q) return null;
    const url = 'https://nominatim.openstreetmap.org/search?' + new URLSearchParams({ q, format: 'json', limit: '1' });
    const res = await fetch(url, { signal, headers: { 'Accept': 'application/json' } });
    if (!res.ok) return null;
    const arr = await res.json();
    if (!Array.isArray(arr) || !arr.length) return null;
    return { lat: Number(arr[0].lat), lon: Number(arr[0].lon), label: arr[0].display_name };
  }

  function mount(form, dialog) {
    const field = k => form.elements.namedItem(k);
    const box = form.querySelector('#parcelMode'), group = form.querySelector('#parcelGroup');
    const hint = form.querySelector('#parcelHint'), preview = form.querySelector('#parcelPreview');
    const file = form.querySelector('#parcelBoundary'), submit = document.getElementById('submitModalBtn');
    const getIds = () => keys.map(k => field(k).value.trim());
    const geom = ['latitude', 'longitude', 'area_dekar', 'polygon_geojson'];
    const snapshot = () => Object.fromEntries(geom.map(k => [k, field(k).value]));
    const apply = data => geom.forEach(k => { if (data[k] !== undefined) field(k).value = data[k]; });
    let before = null, version = 0, timer, controller, map;
    const initial = identity(getIds());
    const original = snapshot();
    const scope = new AbortController();
    const listen = (node, type, fn) => node && node.addEventListener(type, fn, { signal: scope.signal });
    const clearMap = () => { map?.remove(); map = null; if (preview) preview.hidden = true; };

    function setVerificationMeta(source, status, checkedAt) {
      if (field('boundary_source')) field('boundary_source').value = source || '';
      if (field('boundary_verified')) field('boundary_verified').value = status || 'manuel';
      if (field('boundary_checked_at')) field('boundary_checked_at').value = checkedAt || '';
    }

    function show(data, source, verifiedStatus = 'dogrulandi', checkedAt = '') {
      if (!before) before = snapshot();
      apply(data);
      setVerificationMeta(source, verifiedStatus, checkedAt || new Date().toISOString().slice(0, 19).replace('T', ' '));
      if (data.deed_area_dekar && field('deed_area_dekar') && !field('deed_area_dekar').value) {
        field('deed_area_dekar').value = data.deed_area_dekar;
      }
      clearMap();
      hint.textContent = `${source} · Ölçülen: ${data.area_dekar} da. Kaydetmeden önce sınırı ve tapu alanını kontrol edin.`;
      if (!window.L) { hint.textContent += ' Harita kitaplığı yüklenemedi.'; return; }
      preview.hidden = false;
      map = L.map(preview, { scrollWheelZoom: false });
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
      const layer = L.geoJSON(JSON.parse(data.polygon_geojson), { style: { color: '#055d3b', weight: 3, fillColor: '#31cf7a', fillOpacity: .38 } }).addTo(map);
      map.fitBounds(layer.getBounds(), { padding: [16, 16], maxZoom: 19 });
    }

    function stop() {
      version++; clearTimeout(timer); controller?.abort(); if (submit) submit.disabled = false;
    }

    function sync(force = false) {
      stop();
      if (before) { apply(before); before = null; }
      clearMap();
      group.hidden = !box.checked;
      field('name').required = !box.checked;
      field('name').placeholder = box.checked ? 'Mahalle ve ada/parselden oluşturulur' : '';
      for (const k of keys) {
        const el = field(k);
        el.required = box.checked;
        if (k === 'block_no' || k === 'parcel_no') {
          el.disabled = !box.checked;
          el.inputMode = 'numeric'; el.maxLength = 12;
          el.pattern = k === 'block_no' ? '[0-9]{1,12}' : '0*[1-9][0-9]*';
        }
        el.setCustomValidity(box.checked && el.value && !el.value.trim() ? 'Bu alan boş bırakılamaz.' : '');
      }
      if (!box.checked) return;
      const ids = getIds(), key = identity(ids);
      if (original.polygon_geojson && box.dataset.edit === '1') {
        if (key !== initial) {
          if (field('polygon_geojson').value === original.polygon_geojson) apply({ latitude: '', longitude: '', area_dekar: '', polygon_geojson: '' });
        } else if (!force) apply(original);
      }
      if (!keys.every(k => field(k).validity.valid)) {
        hint.textContent = 'İl, ilçe, mahalle, ada ve parsel bilgilerini tamamlayın.';
        return;
      }
      if (!force && field('polygon_geojson').value) {
        hint.textContent = 'Mevcut sınır korunuyor. Yeni sınır için “Sınırı bul” seçin.'; return;
      }
      const request = version;
      hint.textContent = 'Parsel aranıyor…';
      timer = setTimeout(async () => {
        controller = new AbortController();
        const current = controller;
        const timeout = setTimeout(() => current.abort(), 32000);
        try {
          const found = await lookup(ids, current.signal);
          if (request === version && form.contains(box)) {
            show(found.data, found.source, found.verified_status, found.checked_at);
          }
        } catch (err) {
          if (request === version) console.warn('Parsel sorgusu', err.message);
          if (request === version) {
            hint.textContent = err.name === 'AbortError'
              ? 'Sorgu zaman aşımına uğradı.'
              : err instanceof TypeError
                ? 'Çevrimdışı veya servise ulaşılamadı. Kalıcı GeoJSON yükleyebilir ya da koordinatı elle girebilirsiniz.'
                : err.message;
          }
        } finally { clearTimeout(timeout); }
      }, force ? 0 : 650);
    }

    listen(form, 'input', e => {
      if (keys.includes(e.target.name) || e.target === box) sync();
      else if (geom.includes(e.target.name)) stop();
    });
    listen(form.querySelector('#findBoundary'), 'click', () => sync(true));
    listen(form.querySelector('#centerLocationBtn'), 'click', async () => {
      const [c, d, n] = getIds();
      if (!c) { hint.textContent = 'Konuma odaklanmak için en azından İl girin.'; return; }
      hint.textContent = 'Bölge koordinatı aranıyor (yalnızca harita merkezi, parsel poligonu uydurulmaz)...';
      try {
        const geo = await geocodeLocation(c, d, n, scope.signal);
        if (!geo) { hint.textContent = 'Bölge koordinatı bulunamadı.'; return; }
        field('latitude').value = geo.lat.toFixed(7);
        field('longitude').value = geo.lon.toFixed(7);
        setVerificationMeta('OpenStreetMap Nominatim (Bölge Merkezi)', 'manuel', new Date().toISOString().slice(0, 19).replace('T', ' '));
        hint.textContent = `Bölge merkezi ayarlandı: ${geo.label}. Gerçek parsel sınırı için GeoJSON yükleyin veya haritada çizin.`;
      } catch (_) {
        hint.textContent = 'Çevrimdışı modda konum araması yapılamaz; koordinatları elle girebilirsiniz.';
      }
    });
    listen(form.querySelector('#clearArchive'), 'click', async () => {
      if (!window.confirm('Bu işletmenin tüm parsel arşivi silinsin mi?')) return;
      try {
        await window.CinarAPI.request('parcel-archives', { method: 'DELETE', skipQueue: true });
        if (scope.signal.aborted) return;
        await updateArchive([], true);
        form.querySelector('#parcelCount').textContent = '0 parsel kayıtlı';
        sync();
        hint.textContent = 'İşletme parsel arşivi temizlendi.';
        if (window._cinarReload) window._cinarReload();
      } catch (err) { hint.textContent = err.message; }
    });
    listen(file, 'change', async () => {
      const files = Array.from(file.files);
      if (!files.length) return;
      stop(); const request = version;
      if (submit) submit.disabled = true;
      try {
        if (files.reduce((sum, x) => sum + x.size, 0) > 10000000) throw Error('Toplam dosya boyutu en fazla 10 MB olabilir.');
        const docs = await Promise.all(files.map(async x => JSON.parse(await x.text())));
        if (request !== version) return;
        const features = docs.flatMap(x => x.type === 'FeatureCollection' ? x.features : [x]);
        if (features.length === 1 && !form.querySelector('#asArchive').checked && getIds().every(Boolean)) {
          const parsed = parse(features[0]);
          const [c, d, n, bNo, pNo] = getIds();
          const result = await persistArchiveItems([{
            ...parsed,
            city: c,
            district: d,
            neighborhood: n,
            block_no: number(bNo),
            parcel_no: number(pNo),
            source: 'Kullanıcı GeoJSON Yüklemesi',
            verified_status: 'arsiv',
            checked_at: new Date().toISOString().slice(0, 19).replace('T', ' '),
          }]);
          if (scope.signal.aborted) return;
          form.querySelector('#parcelCount').textContent = local.size + ' parsel kayıtlı';
          show(parsed, result.queued ? 'Gönderim bekleyen GeoJSON' : 'Kalıcı GeoJSON Arşivi', 'arsiv');
        } else {
          const payloads = extractArchivePayload({ features });
          const result = await persistArchiveItems(payloads);
          if (scope.signal.aborted) return;
          form.querySelector('#parcelCount').textContent = local.size + ' parsel kayıtlı';
          hint.textContent = result.queued ? 'Parseller bağlantı sağlandığında gönderilecek.' : `${payloads.length} parsel kaydedildi.`;
          sync(true);
        }
      } catch (err) {
        hint.textContent = err instanceof SyntaxError ? 'GeoJSON okunamadı.' : err.message;
      } finally {
        file.value = '';
        if (request === version && submit) submit.disabled = false;
      }
    });
    listen(dialog, 'close', () => { stop(); clearMap(); scope.abort(); });
    form.querySelector('#parcelCount').textContent = local.size + ' parsel kayıtlı';
    sync();
  }

  function prepare(body, form) {
    if (!form.querySelector('#parcelMode').checked) {
      body.block_no = body.parcel_no = '';
    } else if (!body.name.trim()) {
      body.name = body.neighborhood.trim() + ' · ' + body.block_no + '/' + body.parcel_no;
    }
    if (!body.polygon_geojson) body.polygon_geojson = null;
  }

  return { mount, prepare, parse, lookup, extractArchivePayload, hydrateFromState, persistArchiveItems };
})();
