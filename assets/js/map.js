/**
 * Harita ve Arazi Sınır Çizimi / Düzenleme / Silme / Yükselti ve Sulama Katmanları (Leaflet + Leaflet.draw)
 */
window.CinarMap = (() => {
  let mapInstance = null;
  let editableLayers = null;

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

  function calcGeoJsonDekar(geo) {
    const g = geo?.type === 'Feature' ? geo.geometry : geo;
    const polys = g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? g.coordinates : [];
    let sqM = 0;
    polys.forEach(rings => {
      rings.forEach((ring, idx) => {
        const pts = ring.map(p => ({ lng: p[0], lat: p[1] }));
        sqM += (idx === 0 ? 1 : -1) * calcPolygonAreaSqMeters(pts);
      });
    });
    return Math.round((Math.max(0, sqM) / 1000) * 100) / 100;
  }

  function getTileLayer(provider) {
    if (provider === 'esri_satellite') {
      return L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        attribution: 'Esri World Imagery',
        maxZoom: 19,
      });
    }
    if (provider === 'opentopo') {
      return L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenTopoMap (CC-BY-SA)',
        maxZoom: 17,
      });
    }
    return L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    });
  }

  function renderFieldsMap(containerId, {
    farm, fields, barns, equipment = [], provider = 'osm',
    onFieldClick, onPolygonCreated, onPolygonEdited, onPolygonDeleted
  }) {
    const el = document.getElementById(containerId);
    if (!el) return;
    if (!window.L) {
      el.innerHTML = '<div class="empty-state"><b>Harita kütüphanesi yüklenemedi</b><p>Çevrimdışı modda harita altlığı gösterilemez; ancak arazi ve parsel kayıtlarınızı tablo üzerinden manuel yönetebilirsiniz.</p></div>';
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
    const topoLayer = getTileLayer('opentopo');
    (provider === 'esri_satellite' ? satLayer : provider === 'opentopo' ? topoLayer : osmLayer).addTo(mapInstance);

    const tarlaLayer = new L.LayerGroup().addTo(mapInstance);
    const meraLayer = new L.LayerGroup().addTo(mapInstance);
    const suLayer = new L.LayerGroup().addTo(mapInstance);
    const barnLayer = new L.LayerGroup().addTo(mapInstance);
    const equipLayer = new L.LayerGroup().addTo(mapInstance);

    editableLayers = new L.FeatureGroup();
    mapInstance.addLayer(editableLayers);

    L.control.layers(
      {
        'Standart Harita (OSM)': osmLayer,
        'Uydu Görünümü (Esri)': satLayer,
        'Yükselti / Topoğrafya': topoLayer,
      },
      {
        'Tarla / Bahçe': tarlaLayer,
        'Mera Alanları': meraLayer,
        'Su & Sulama Noktaları': suLayer,
        'Ahırlar': barnLayer,
        'Ekipman Konumları': equipLayer,
      }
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
        const imgHtml = b.photo_url ? `<br><img src="${window.CinarUI.esc(window.CinarAPI.fileUrl(b.photo_url, b.farm_id))}" style="width:140px;height:80px;object-fit:cover;border-radius:6px;margin-top:4px">` : '';
        L.circleMarker([Number(b.latitude), Number(b.longitude)], { radius: 8, color: '#e85f1c', fillColor: '#e85f1c', fillOpacity: 0.88 })
          .addTo(barnLayer)
          .bindPopup(`<b>${window.CinarUI.esc(b.name)}</b><br>${window.CinarUI.esc(b.address || '')}<br>Kapasite: ${b.occupied}/${b.capacity}${imgHtml}`);
      }
    });

    const fieldMapById = Object.fromEntries((fields || []).map(f => [Number(f.id), f]));
    // Ekipmanların atandığı tarla merkezinde işaretlenmesi
    (equipment || []).forEach(eq => {
      const f = fieldMapById[Number(eq.assigned_field_id || 0)];
      if (f?.latitude && f?.longitude) {
        L.circleMarker([Number(f.latitude) + 0.00018, Number(f.longitude) + 0.00018], {
          radius: 7, color: '#0f172a', fillColor: '#eab308', fillOpacity: 0.92, weight: 2
        }).addTo(equipLayer).bindPopup(`<b>Ekipman: ${window.CinarUI.esc(eq.name)}</b><br>Tarla: ${window.CinarUI.esc(f.name)}<br>Saat: ${eq.working_hours || 0} sa`);
      }
    });

    // Kayıtlı araziler ve poligonlar
    const bounds = [];
    (fields || []).forEach(f => {
      const color = f.field_type === 'mera' ? '#2e9e5b' : f.field_type === 'su_kaynagi' ? '#2563eb' : '#e85f1c';
      const targetGroup = f.field_type === 'mera' ? meraLayer : f.field_type === 'su_kaynagi' ? suLayer : tarlaLayer;
      const label = `${window.CinarUI.esc(f.name)}${f.parcel_no ? ' · ' + window.CinarUI.esc(f.block_no + '/' + f.parcel_no) : ''} (Ölçülen: ${f.area_dekar} da${f.deed_area_dekar ? ` / Tapu: ${f.deed_area_dekar} da` : ''})`;

      if (f.polygon_geojson) {
        try {
          const geo = typeof f.polygon_geojson === 'string' ? JSON.parse(f.polygon_geojson) : f.polygon_geojson;
          const layer = L.geoJSON(geo, { style: { color, weight: 2.5, fillOpacity: 0.25 } });
          layer.eachLayer(child => {
            child._ovaFieldId = f.id;
            child.bindTooltip(label);
            child.on('click', () => onFieldClick && onFieldClick(f));
            targetGroup.addLayer(child);
            editableLayers.addLayer(child);
          });
          bounds.push(layer.getBounds());
        } catch (_) {}
      } else if (f.latitude && f.longitude) {
        const m = L.circleMarker([Number(f.latitude), Number(f.longitude)], { radius: 9, color, fillOpacity: 0.72 }).addTo(targetGroup);
        m._ovaFieldId = f.id;
        m.bindTooltip(label);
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
        edit: { featureGroup: editableLayers, edit: true, remove: true }
      });
      mapInstance.addControl(drawControl);

      mapInstance.on(L.Draw.Event.CREATED, (e) => {
        const layer = e.layer;
        editableLayers.addLayer(layer);
        const geojson = layer.toGeoJSON();
        let dekar = 0;
        let center = mapInstance.getCenter();
        if (layer.getLatLngs) {
          dekar = calcGeoJsonDekar(geojson);
          center = layer.getBounds().getCenter();
        } else if (layer.getLatLng) {
          center = layer.getLatLng();
        }
        if (onPolygonCreated) onPolygonCreated({ geojson, dekar, lat: center.lat, lng: center.lng });
      });

      mapInstance.on(L.Draw.Event.EDITED, (e) => {
        e.layers.eachLayer(layer => {
          const fid = layer._ovaFieldId;
          if (!fid || !onPolygonEdited) return;
          const geojson = layer.toGeoJSON();
          const dekar = calcGeoJsonDekar(geojson);
          const center = layer.getBounds ? layer.getBounds().getCenter() : mapInstance.getCenter();
          onPolygonEdited({ fieldId: fid, geojson: geojson.geometry || geojson, dekar, lat: center.lat, lng: center.lng });
        });
      });

      mapInstance.on(L.Draw.Event.DELETED, (e) => {
        e.layers.eachLayer(layer => {
          const fid = layer._ovaFieldId;
          if (fid && onPolygonDeleted) onPolygonDeleted(fid);
        });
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
          properties: {
            id: f.id,
            name: f.name,
            type: f.field_type,
            il: f.city || '',
            ilce: f.district || '',
            mahalle: f.neighborhood || '',
            adaNo: f.block_no || '',
            parselNo: f.parcel_no || '',
            area_dekar: f.area_dekar,
            deed_area_dekar: f.deed_area_dekar ?? null,
            area_hectare: f.area_hectare,
            source: f.boundary_source || '',
            verified_status: f.boundary_verified || 'manuel',
            checked_at: f.boundary_checked_at || '',
          },
          geometry: geo.geometry || geo,
        };
      })
    };
    const blob = new Blob([JSON.stringify(fc, null, 2)], { type: 'application/geo+json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `ova-araziler-${new Date().toISOString().slice(0, 10)}.geojson`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  return { calcPolygonAreaSqMeters, calcGeoJsonDekar, renderFieldsMap, exportGeoJson };
})();
