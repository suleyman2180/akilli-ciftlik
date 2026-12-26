/**
 * Harita ve Arazi Sınır Çizimi (Leaflet + Leaflet.draw)
 */
window.CinarMap = (() => {
  let mapInstance = null;
  let drawnItems = null;

  function calcPolygonAreaSqMeters(latlngs) {
    if (!latlngs || latlngs.length < 3) return 0;
    if (window.L && window.L.GeometryUtil && window.L.GeometryUtil.geodesicArea) {
      return window.L.GeometryUtil.geodesicArea(latlngs);
    }
    const R = 6378137;
    let area = 0;
    for (let i = 0; i < latlngs.length; i++) {
      const p1 = latlngs[i];
      const p2 = latlngs[(i + 1) % latlngs.length];
      area += ((p2.lng - p1.lng) * Math.PI / 180) *
        (2 + Math.sin(p1.lat * Math.PI / 180) + Math.sin(p2.lat * Math.PI / 180));
    }
    return Math.abs(area * R * R / 2);
  }

  function getTileLayer(provider) {
    if (provider === 'esri_satellite') {
      return L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        attribution: 'Esri World Imagery'
      });
    }
    return L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap'
    });
  }

  function renderFieldsMap(containerId, { farm, fields, barns, provider = 'osm', onFieldClick, onPolygonCreated }) {
    const el = document.getElementById(containerId);
    if (!el) return;
    if (!window.L) {
      el.innerHTML = '<div class="empty-state"><b>Harita kütüphanesi yüklenemedi</b><p>Çevrimdışı modda veya CDN erişimi yokken harita gösterilemez.</p></div>';
      return;
    }
    if (mapInstance) {
      mapInstance.remove();
      mapInstance = null;
    }

    const lat = Number(farm?.latitude || 40.1885);
    const lon = Number(farm?.longitude || 28.9784);
    mapInstance = L.map(containerId).setView([lat, lon], 14);

    const osmLayer = getTileLayer('osm');
    const satLayer = getTileLayer('esri_satellite');
    (provider === 'esri_satellite' ? satLayer : osmLayer).addTo(mapInstance);

    const tarlaLayer = new L.LayerGroup().addTo(mapInstance);
    const meraLayer = new L.LayerGroup().addTo(mapInstance);
    const suLayer = new L.LayerGroup().addTo(mapInstance);
    const barnLayer = new L.LayerGroup().addTo(mapInstance);

    drawnItems = new L.FeatureGroup();
    mapInstance.addLayer(drawnItems);

    L.control.layers(
      { 'Standart Harita': osmLayer, 'Uydu Görünümü': satLayer },
      { 'Tarla / Bahçe': tarlaLayer, 'Mera Alanları': meraLayer, 'Su Kaynakları': suLayer, 'Ahırlar': barnLayer }
    ).addTo(mapInstance);

    // İşletme merkezi
    if (farm?.latitude && farm?.longitude) {
      L.marker([Number(farm.latitude), Number(farm.longitude)])
        .addTo(mapInstance)
        .bindPopup(`<b>${window.CinarUI.esc(farm.name)}</b><br>${window.CinarUI.esc(farm.address || 'Ana İşletme')}`);
    }

    // Ahır konumları
    (barns || []).forEach(b => {
      if (b.latitude && b.longitude) {
        const imgHtml = b.photo_url ? `<br><img src="${window.CinarUI.esc(b.photo_url)}" style="width:140px;height:80px;object-fit:cover;border-radius:6px;margin-top:4px">` : '';
        L.circleMarker([Number(b.latitude), Number(b.longitude)], { radius: 9, color: '#e85f1c', fillColor: '#e85f1c', fillOpacity: 0.85 })
          .addTo(barnLayer)
          .bindPopup(`<b>${window.CinarUI.esc(b.name)}</b><br>${window.CinarUI.esc(b.address || '')}<br>Kapasite: ${b.occupied}/${b.capacity}${imgHtml}`);
      }
    });

    // Kayıtlı araziler ve poligonlar
    const bounds = [];
    (fields || []).forEach(f => {
      const color = f.field_type === 'mera' ? '#2e9e5b' : f.field_type === 'su_kaynagi' ? '#2563eb' : '#e85f1c';
      const targetGroup = f.field_type === 'mera' ? meraLayer : f.field_type === 'su_kaynagi' ? suLayer : tarlaLayer;
      if (f.polygon_geojson) {
        try {
          const geo = typeof f.polygon_geojson === 'string' ? JSON.parse(f.polygon_geojson) : f.polygon_geojson;
          const layer = L.geoJSON(geo, { style: { color, weight: 2, fillOpacity: 0.25 } }).addTo(targetGroup);
          layer.bindTooltip(`${window.CinarUI.esc(f.name)}${f.parcel_no ? " · "+window.CinarUI.esc(f.block_no+"/"+f.parcel_no) : ""} (${f.area_dekar} da)`);
          layer.on('click', () => onFieldClick && onFieldClick(f));
          bounds.push(layer.getBounds());
        } catch (_) {}
      } else if (f.latitude && f.longitude) {
        const m = L.circleMarker([Number(f.latitude), Number(f.longitude)], { radius: 9, color, fillOpacity: 0.7 }).addTo(targetGroup);
        m.bindTooltip(`${window.CinarUI.esc(f.name)}${f.parcel_no ? " · "+window.CinarUI.esc(f.block_no+"/"+f.parcel_no) : ""} (${f.area_dekar} da)`);
        m.on('click', () => onFieldClick && onFieldClick(f));
        bounds.push(L.latLngBounds([[Number(f.latitude), Number(f.longitude)]]));
      }
    });

    if (bounds.length) {
      const full = bounds[0];
      bounds.slice(1).forEach(b => full.extend(b));
      mapInstance.fitBounds(full, { padding: [30, 30], maxZoom: 16 });
    }

    if (L.Control && L.Control.Draw) {
      const drawControl = new L.Control.Draw({
        draw: { polygon: true, polyline: false, rectangle: true, circle: false, circlemarker: false, marker: true },
        edit: { featureGroup: drawnItems, edit: false, remove: false }
      });
      mapInstance.addControl(drawControl);

      mapInstance.on(L.Draw.Event.CREATED, (e) => {
        const layer = e.layer;
        drawnItems.addLayer(layer);
        const geojson = layer.toGeoJSON();
        let dekar = 0;
        let center = mapInstance.getCenter();
        if (layer.getLatLngs) {
          const pts = layer.getLatLngs()[0] || [];
          const m2 = calcPolygonAreaSqMeters(pts);
          dekar = Math.round((m2 / 1000) * 100) / 100;
          center = layer.getBounds().getCenter();
        } else if (layer.getLatLng) {
          center = layer.getLatLng();
        }
        if (onPolygonCreated) onPolygonCreated({ geojson, dekar, lat: center.lat, lng: center.lng });
      });
    }
  }

  function exportGeoJson(fields) {
    const fc = {
      type: 'FeatureCollection',
      features: (fields || []).filter(f => f.polygon_geojson).map(f => {
        const geo = typeof f.polygon_geojson === 'string' ? JSON.parse(f.polygon_geojson) : f.polygon_geojson;
        return {
          type: 'Feature',
          properties: { id: f.id, name: f.name, type: f.field_type, city:f.city, district:f.district, neighborhood:f.neighborhood, block_no:f.block_no, parcel_no:f.parcel_no, area_dekar: f.area_dekar, area_hectare: f.area_hectare },
          geometry: geo.geometry || geo,
        };
      })
    };
    const blob = new Blob([JSON.stringify(fc, null, 2)], { type: 'application/geo+json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `araziler-${new Date().toISOString().slice(0, 10)}.geojson`;
    a.click();
  }

  return { calcPolygonAreaSqMeters, renderFieldsMap, exportGeoJson };
})();
