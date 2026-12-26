// Tek bir WGS84 parselini içe aktarır. Dosyadaki özel nitelikler haritaya taşınmaz.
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
    let west=180,east=-180,north=-90,south=90,area=0;
    for (const rings of polygons) {
      if (!Array.isArray(rings) || !rings.length) invalid();
      let part = 0;
      rings.forEach((ring,i) => {
        if (!Array.isArray(ring) || ring.length < 4) invalid();
        const points = ring.map(p => {
          if (!Array.isArray(p) || !p.every(Number.isFinite) || p.length < 2 ||
              Math.abs(p[0]) > 180 || Math.abs(p[1]) > 90) invalid();
          const [lng,lat]=p;
          west=Math.min(west,lng); east=Math.max(east,lng);
          north=Math.max(north,lat); south=Math.min(south,lat);
          return {lng,lat};
        });
        const end = points[points.length-1];
        if (end.lng !== points[0].lng || end.lat !== points[0].lat) invalid();
        part += (i ? -1 : 1) * window.CinarMap.calcPolygonAreaSqMeters(points);
      });
      if (!(part>0)) invalid();
      area+=part;
    }
    return {polygon_geojson:JSON.stringify({type:g.type,coordinates:g.coordinates}),
      latitude:((north+south)/2).toFixed(7),longitude:((west+east)/2).toFixed(7),
      area_dekar:(area/1000).toFixed(2)};
  }

  function mount(form) {
    const field = k => form.elements.namedItem(k);
    const box = form.querySelector('#parcelMode'), group = form.querySelector('#parcelGroup');
    const hint = form.querySelector('#parcelHint');
    const optionalName = () => {
      const auto = box.checked && !field('name').value.trim();
      field('name').required = !box.checked;
      field('name').placeholder = auto ? 'Mahalle ve ada/parselden oluşturulur' : '';
    };
    function sync() {
      group.hidden = !box.checked;
      for (const k of ['city','district','neighborhood','block_no','parcel_no']) {
        const input=field(k);
        input.required=box.checked;
        if (k==='block_no'||k==='parcel_no') {
          input.disabled=!box.checked;
          input.pattern=k==='block_no'?'[0-9]{1,12}':'0*[1-9][0-9]*';
          input.maxLength=12;
          input.inputMode='numeric';
        }
        input.setCustomValidity(box.checked && input.value && !input.value.trim() ? 'Bu alan boş bırakılamaz.' : '');
      }
      optionalName();
    }
    form.addEventListener('input',sync);
    box.onchange=sync;
    sync();
    const file=form.querySelector('#parcelBoundary');
    file.onchange=async()=>{
      const src=file.files[0];
      if (!src) return;
      const submit=document.getElementById('submitModalBtn');
      submit.disabled=true;
      try {
        if (src.size>512000) throw Error('Dosya en fazla 500 KB olabilir.');
        const values=parse(JSON.parse(await src.text()));
        if (!form.contains(file)) return;
        for(const [k,v] of Object.entries(values)) field(k).value=v;
        hint.textContent='Sınır yüklendi. Yaklaşık '+values.area_dekar+' da. Kaydetmeden önce alanı kontrol edin.';
      } catch(err) {
        file.value='';
        hint.textContent=err instanceof SyntaxError ? 'GeoJSON dosyası okunamadı.' : err.message;
      } finally { if(form.contains(file)) submit.disabled=false; }
    };
  }
  function prepare(body,form) {
    if (!form.querySelector('#parcelMode').checked) {
      body.block_no=body.parcel_no='';
    } else if (!body.name.trim()) {
      body.name=body.neighborhood.trim()+' · '+body.block_no+'/'+body.parcel_no;
    }
    if (!body.polygon_geojson) body.polygon_geojson=null;
  }
  return {mount,prepare,parse};
})();
