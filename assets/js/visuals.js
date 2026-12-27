/**
 * Çınar Akıllı Çiftlik - Görsel Çiftlik Varlıkları, SVG Kaplar, Ahır Sahneleri ve Takvim Izgarası
 */
window.CinarVisuals = (() => {
  const esc = (v) => window.CinarUI.esc(v);
  const money = (v) => window.CinarUI.money(v);

  function classifyStockKind(item) {
    const txt = `${item.name || ''} ${item.category || ''}`.toLocaleLowerCase('tr');
    const unit = String(item.unit || '').toLocaleLowerCase('tr');
    if (/(saman|balya|yonca|kaba yem|slaj|silaj|ot|sap|korunga)/.test(txt)) return 'hay';
    if (/(süt|sut|krema|peynir)/.test(txt)) return 'milk';
    if (/(yakıt|yakit|mazot|benzin|su|ilaç|ilac|sıvı|sivi)/.test(txt) || unit === 'litre') return 'liquid';
    return 'grain';
  }

  function calcFillPct(amount, minLimit) {
    const amt = Math.max(0, Number(amount || 0));
    const min = Math.max(0, Number(minLimit || 0));
    const refMax = min > 0 ? min * 3 : Math.max(amt, 1000);
    return Math.min(100, Math.max(amt > 0 ? 8 : 0, Math.round((amt / Math.max(1, refMax)) * 100)));
  }

  function renderStockSvg(item, compact = false) {
    const kind = classifyStockKind(item);
    const amt = Number(item.amount || 0);
    const min = Number(item.min_limit || 0);
    const isLow = amt <= min;
    const pct = calcFillPct(amt, min);
    const h = compact ? 64 : 88;
    const w = compact ? 64 : 88;
    const uid = String(item.id || Math.random().toString(36).slice(2, 7)).replace(/[^a-zA-Z0-9_-]/g, '');

    if (kind === 'hay') {
      // Premium katmanlı altın saman balyası yığını (kritik seviyede kırmızı uyarı)
      const cTop = isLow ? '#f87171' : '#f3c669';
      const cMid = isLow ? '#dc2626' : '#d69e2e';
      const cDark = isLow ? '#991b1b' : '#975a16';
      const activeBales = amt <= 0 ? 0 : Math.max(1, Math.min(6, Math.ceil((pct / 100) * 6)));
      const positions = [
        [10, 56], [48, 56],
        [19, 36], [56, 36],
        [29, 17], [60, 17],
      ];
      const bales = positions.map(([x, y], idx) => {
        const on = idx < activeBales;
        if (!on) {
          return `<rect x="${x}" y="${y}" width="32" height="17" rx="4" fill="rgba(148,163,184,0.10)" stroke="rgba(148,163,184,0.28)" stroke-width="1.2" stroke-dasharray="3 2"/>`;
        }
        return `
          <g>
            <rect x="${x}" y="${y}" width="32" height="17" rx="4" fill="url(#hayG-${uid})" stroke="${cDark}" stroke-width="1.1"/>
            <rect x="${x + 2}" y="${y + 1.5}" width="28" height="4" rx="2" fill="${cTop}" opacity="0.72"/>
            <line x1="${x + 9}" y1="${y}" x2="${x + 9}" y2="${y + 17}" stroke="${cDark}" stroke-width="1.6" opacity="0.75"/>
            <line x1="${x + 23}" y1="${y}" x2="${x + 23}" y2="${y + 17}" stroke="${cDark}" stroke-width="1.6" opacity="0.75"/>
          </g>`;
      }).join('');
      return `
        <svg viewBox="0 0 102 86" width="${w}" height="${h}" class="visual-svg" aria-hidden="true">
          <defs>
            <linearGradient id="hayG-${uid}" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="${cTop}"/>
              <stop offset="100%" stop-color="${cMid}"/>
            </linearGradient>
          </defs>
          <ellipse cx="51" cy="76" rx="42" ry="5" fill="${isLow ? 'rgba(220,38,38,0.22)' : 'rgba(15,23,42,0.18)'}"/>
          <rect x="6" y="72" width="90" height="4" rx="2" fill="${isLow ? '#ef4444' : '#8b6f47'}" opacity="0.55"/>
          ${bales}
          ${isLow ? '<circle cx="88" cy="14" r="9.5" fill="#dc2626" stroke="#fff" stroke-width="1.5"/><text x="88" y="18" text-anchor="middle" fill="#fff" font-size="11" font-weight="800">!</text>' : ''}
        </svg>`;
    }

    if (kind === 'milk') {
      // Paslanmaz çelik süt soğutma tankı
      const fillH = Math.round((pct / 100) * 44);
      const fillY = 72 - fillH;
      const liquidColor = isLow ? '#fca5a5' : '#fdfbf4';
      return `
        <svg viewBox="0 0 100 86" width="${w}" height="${h}" class="visual-svg" aria-hidden="true">
          <defs>
            <linearGradient id="steel-${uid}" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stop-color="#94a3b8"/>
              <stop offset="35%" stop-color="#e2e8f0"/>
              <stop offset="75%" stop-color="#cbd5e1"/>
              <stop offset="100%" stop-color="#64748b"/>
            </linearGradient>
            <clipPath id="milkClip-${uid}">
              <rect x="26" y="25" width="48" height="48" rx="9"/>
            </clipPath>
          </defs>
          <ellipse cx="50" cy="77" rx="28" ry="4" fill="rgba(15,23,42,0.20)"/>
          <rect x="36" y="8" width="28" height="7" rx="3" fill="#475569"/>
          <path d="M35 15 L65 15 L73 25 L27 25 Z" fill="url(#steel-${uid})"/>
          <rect x="26" y="25" width="48" height="48" rx="9" fill="rgba(148,163,184,0.18)" stroke="url(#steel-${uid})" stroke-width="2.6"/>
          <g clip-path="url(#milkClip-${uid})">
            <rect x="24" y="${fillY}" width="52" height="${fillH + 10}" fill="${liquidColor}"/>
            <path d="M24 ${fillY} Q37 ${fillY - 3} 50 ${fillY} T76 ${fillY}" fill="none" stroke="#ffffff" stroke-width="2" opacity="0.8"/>
          </g>
          <rect x="31" y="30" width="6" height="36" rx="3" fill="rgba(255,255,255,0.45)"/>
          <rect x="35" y="42" width="30" height="16" rx="8" fill="rgba(15,23,42,0.72)"/>
          <text x="50" y="53.5" text-anchor="middle" fill="#ffffff" font-size="9.5" font-weight="800">${pct}%</text>
          ${isLow ? '<circle cx="82" cy="16" r="9" fill="#dc2626" stroke="#fff" stroke-width="1.5"/><text x="82" y="20" text-anchor="middle" fill="#fff" font-size="11" font-weight="800">!</text>' : ''}
        </svg>`;
    }

    if (kind === 'liquid') {
      // Modern sıvı / yakıt / su tankı
      const txt = `${item.name || ''} ${item.category || ''}`.toLocaleLowerCase('tr');
      const isFuel = /(yakıt|yakit|mazot|benzin)/.test(txt);
      const c1 = isLow ? '#f87171' : (isFuel ? '#fbbf24' : '#38bdf8');
      const c2 = isLow ? '#dc2626' : (isFuel ? '#d97706' : '#0284c7');
      const fillH = Math.round((pct / 100) * 46);
      const fillY = 73 - fillH;
      return `
        <svg viewBox="0 0 100 86" width="${w}" height="${h}" class="visual-svg" aria-hidden="true">
          <defs>
            <linearGradient id="liqG-${uid}" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="${c1}"/>
              <stop offset="100%" stop-color="${c2}"/>
            </linearGradient>
            <clipPath id="liqClip-${uid}">
              <rect x="24" y="22" width="52" height="52" rx="10"/>
            </clipPath>
          </defs>
          <ellipse cx="50" cy="78" rx="28" ry="4" fill="rgba(15,23,42,0.20)"/>
          <rect x="38" y="9" width="24" height="9" rx="3" fill="#475569"/>
          <rect x="24" y="22" width="52" height="52" rx="10" fill="rgba(148,163,184,0.12)" stroke="#64748b" stroke-width="1.8"/>
          <g clip-path="url(#liqClip-${uid})">
            <rect x="22" y="${fillY}" width="56" height="${fillH + 8}" fill="url(#liqG-${uid})" opacity="0.92"/>
            <path d="M22 ${fillY} Q36 ${fillY - 2.5} 50 ${fillY} T78 ${fillY}" fill="none" stroke="rgba(255,255,255,0.55)" stroke-width="1.6"/>
          </g>
          <rect x="29" y="28" width="5" height="38" rx="2.5" fill="rgba(255,255,255,0.28)"/>
          <rect x="35" y="42" width="30" height="16" rx="8" fill="rgba(15,23,42,0.72)"/>
          <text x="50" y="53.5" text-anchor="middle" fill="#ffffff" font-size="9.5" font-weight="800">${pct}%</text>
          ${isLow ? '<circle cx="82" cy="16" r="9" fill="#dc2626" stroke="#fff" stroke-width="1.5"/><text x="82" y="20" text-anchor="middle" fill="#fff" font-size="11" font-weight="800">!</text>' : ''}
        </svg>`;
    }

    // Modern Tahıl / Yem Silosu
    const cTop = isLow ? '#f87171' : '#4ad07f';
    const cBot = isLow ? '#dc2626' : '#1f7a4c';
    const roof = isLow ? '#991b1b' : '#1b4332';
    const fillH = Math.round((pct / 100) * 42);
    const fillY = 70 - fillH;
    return `
      <svg viewBox="0 0 100 86" width="${w}" height="${h}" class="visual-svg" aria-hidden="true">
        <defs>
          <linearGradient id="siloG-${uid}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${cTop}"/>
            <stop offset="100%" stop-color="${cBot}"/>
          </linearGradient>
          <clipPath id="siloClip-${uid}">
            <rect x="27" y="26" width="46" height="44" rx="5"/>
          </clipPath>
        </defs>
        <ellipse cx="50" cy="80" rx="28" ry="3.5" fill="rgba(15,23,42,0.20)"/>
        <path d="M31 70 L39 80 M69 70 L61 80" stroke="#64748b" stroke-width="3" stroke-linecap="round"/>
        <path d="M23 27 Q50 5 77 27 Z" fill="${roof}"/>
        <path d="M27 25 Q50 8 73 25" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="1.5"/>
        <rect x="27" y="26" width="46" height="44" rx="5" fill="rgba(148,163,184,0.12)" stroke="#64748b" stroke-width="1.6"/>
        <g clip-path="url(#siloClip-${uid})">
          <rect x="25" y="${fillY}" width="50" height="${fillH + 8}" fill="url(#siloG-${uid})"/>
          <line x1="25" y1="${fillY}" x2="75" y2="${fillY}" stroke="rgba(255,255,255,0.5)" stroke-width="1.5"/>
        </g>
        <rect x="31" y="30" width="5" height="36" rx="2.5" fill="rgba(255,255,255,0.22)"/>
        <rect x="34" y="42" width="32" height="16" rx="8" fill="rgba(15,23,42,0.74)"/>
        <text x="50" y="53.5" text-anchor="middle" fill="#ffffff" font-size="9.5" font-weight="800">${pct}%</text>
        ${isLow ? '<circle cx="82" cy="15" r="9" fill="#dc2626" stroke="#fff" stroke-width="1.5"/><text x="82" y="19" text-anchor="middle" fill="#fff" font-size="11" font-weight="800">!</text>' : ''}
      </svg>`;
  }

  function renderAnimalPortraitSvg(type = 'Büyükbaş', sex = 'Dişi') {
    const t = String(type).toLocaleLowerCase('tr');
    if (t.includes('küçük') || t.includes('koyun') || t.includes('keçi')) {
      return `
        <svg viewBox="0 0 96 76" width="76" height="60" aria-hidden="true">
          <circle cx="48" cy="38" r="32" fill="rgba(46,125,84,0.10)"/>
          <!-- Yumuşak yün gövde / kafa tacı -->
          <circle cx="34" cy="27" r="10" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="1.2"/>
          <circle cx="48" cy="22" r="12" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.2"/>
          <circle cx="62" cy="27" r="10" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="1.2"/>
          <circle cx="29" cy="40" r="10" fill="#e2e8f0"/>
          <circle cx="67" cy="40" r="10" fill="#e2e8f0"/>
          <!-- Kulaklar -->
          <ellipse cx="26" cy="38" rx="9" ry="4.2" fill="#334155" transform="rotate(-18 26 38)"/>
          <ellipse cx="70" cy="38" rx="9" ry="4.2" fill="#334155" transform="rotate(18 70 38)"/>
          <!-- Yüz -->
          <path d="M35 30 Q48 25 61 30 L57 54 Q48 61 39 54 Z" fill="#334155"/>
          <circle cx="42" cy="39" r="2.2" fill="#f8fafc"/>
          <circle cx="54" cy="39" r="2.2" fill="#f8fafc"/>
          <circle cx="42.5" cy="39" r="1" fill="#0f172a"/>
          <circle cx="54.5" cy="39" r="1" fill="#0f172a"/>
          <path d="M44 50 Q48 53 52 50" fill="none" stroke="#cbd5e1" stroke-width="1.6" stroke-linecap="round"/>
          <!-- Küpe -->
          <rect x="68" y="40" width="6" height="8" rx="1.5" fill="${sex === 'Erkek' ? '#3b82f6' : '#e85f1c'}"/>
        </svg>`;
    }
    if (t.includes('kanatlı') || t.includes('tavuk')) {
      return `
        <svg viewBox="0 0 96 76" width="76" height="60" aria-hidden="true">
          <circle cx="48" cy="38" r="32" fill="rgba(217,119,6,0.12)"/>
          <path d="M40 16 Q44 9 49 14 Q53 8 57 15 Q61 11 61 20 L40 20 Z" fill="#dc2626"/>
          <ellipse cx="46" cy="44" rx="20" ry="15" fill="#fef3c7" stroke="#d97706" stroke-width="1.5"/>
          <circle cx="53" cy="28" r="12" fill="#fffbeb" stroke="#d97706" stroke-width="1.5"/>
          <polygon points="64,26 75,30 64,34" fill="#ea580c"/>
          <path d="M62 34 Q65 40 60 40 Q58 37 60 34" fill="#dc2626"/>
          <circle cx="56" cy="26" r="2.2" fill="#1e293b"/>
          <circle cx="56.8" cy="25.3" r="0.7" fill="#fff"/>
          <path d="M35 42 Q44 49 52 41" fill="none" stroke="#d97706" stroke-width="1.8" stroke-linecap="round"/>
          <path d="M41 59 L41 66 M37 66 L44 66 M51 59 L51 66 M48 66 L55 66" stroke="#d97706" stroke-width="2.4" stroke-linecap="round"/>
        </svg>`;
    }
    // Büyükbaş (Modern Holstein / Simental İnek Portresi)
    const tagFill = sex === 'Erkek' ? '#2563eb' : '#e85f1c';
    return `
      <svg viewBox="0 0 96 76" width="76" height="60" aria-hidden="true">
        <circle cx="48" cy="38" r="32" fill="rgba(23,59,41,0.10)"/>
        <!-- Boynuzlar -->
        <path d="M30 22 Q22 10 34 15" fill="none" stroke="#e2d9c5" stroke-width="3.6" stroke-linecap="round"/>
        <path d="M66 22 Q74 10 62 15" fill="none" stroke="#e2d9c5" stroke-width="3.6" stroke-linecap="round"/>
        <!-- Kulaklar -->
        <ellipse cx="22" cy="29" rx="10" ry="5" fill="#2c3e35" transform="rotate(-18 22 29)"/>
        <ellipse cx="74" cy="29" rx="10" ry="5" fill="#2c3e35" transform="rotate(18 74 29)"/>
        <ellipse cx="23" cy="29.5" rx="6" ry="2.4" fill="#d8a7a7" transform="rotate(-18 23 29.5)"/>
        <!-- Kulak Küpesi -->
        <rect x="74" y="31" width="7" height="10" rx="2" fill="${tagFill}" stroke="#fff" stroke-width="0.9"/>
        <!-- Baş -->
        <path d="M30 22 Q48 14 66 22 L63 50 Q48 56 33 50 Z" fill="#f8fafc" stroke="#334155" stroke-width="1.8"/>
        <!-- Benek -->
        <path d="M31 23 Q44 21 43 34 Q36 39 32 32 Z" fill="#1e293b"/>
        <!-- Gözler -->
        <circle cx="38" cy="36" r="2.6" fill="#0f172a"/>
        <circle cx="58" cy="36" r="2.6" fill="#0f172a"/>
        <circle cx="38.8" cy="35.1" r="0.9" fill="#ffffff"/>
        <circle cx="58.8" cy="35.1" r="0.9" fill="#ffffff"/>
        <!-- Burun -->
        <rect x="33" y="45" width="30" height="17" rx="8.5" fill="#f5c6cb" stroke="#be6a7a" stroke-width="1.3"/>
        <ellipse cx="42" cy="53" rx="2.4" ry="3" fill="#8b3a4d"/>
        <ellipse cx="54" cy="53" rx="2.4" ry="3" fill="#8b3a4d"/>
      </svg>`;
  }

  function renderBarnAnimalGlyph(type, cx, cy, tag) {
    const t = String(type || '').toLocaleLowerCase('tr');
    const shortTag = String(tag || '').replace(/^TR-?/i, '').slice(-4) || '•';
    if (t.includes('küçük') || t.includes('koyun') || t.includes('keçi')) {
      return `
        <g class="barn-animal-g">
          <ellipse cx="${cx}" cy="${cy + 1}" rx="11" ry="7.5" fill="#f1f5f9" stroke="#64748b" stroke-width="1.1"/>
          <circle cx="${cx - 6}" cy="${cy - 1}" r="4.5" fill="#f8fafc"/>
          <circle cx="${cx + 2}" cy="${cy - 3}" r="5" fill="#ffffff"/>
          <ellipse cx="${cx + 10}" cy="${cy - 1}" rx="4.2" ry="3.2" fill="#334155"/>
          <line x1="${cx - 5}" y1="${cy + 7}" x2="${cx - 5}" y2="${cy + 13}" stroke="#334155" stroke-width="1.8" stroke-linecap="round"/>
          <line x1="${cx + 4}" y1="${cy + 7}" x2="${cx + 4}" y2="${cy + 13}" stroke="#334155" stroke-width="1.8" stroke-linecap="round"/>
          <rect x="${cx - 12}" y="${cy + 15}" width="24" height="10" rx="4" fill="rgba(15,23,42,0.58)"/>
          <text x="${cx}" y="${cy + 22.5}" text-anchor="middle" fill="#e2e8f0" font-size="6.8" font-weight="700">${esc(shortTag)}</text>
        </g>`;
    }
    if (t.includes('kanatlı') || t.includes('tavuk')) {
      return `
        <g class="barn-animal-g">
          <ellipse cx="${cx}" cy="${cy + 2}" rx="8.5" ry="6.5" fill="#fef3c7" stroke="#d97706" stroke-width="1.1"/>
          <circle cx="${cx + 6}" cy="${cy - 3}" r="4" fill="#fffbeb" stroke="#d97706" stroke-width="1"/>
          <polygon points="${cx + 9.5},${cy - 4} ${cx + 14},${cy - 2.5} ${cx + 9.5},${cy - 1}" fill="#ea580c"/>
          <rect x="${cx - 12}" y="${cy + 15}" width="24" height="10" rx="4" fill="rgba(15,23,42,0.58)"/>
          <text x="${cx}" y="${cy + 22.5}" text-anchor="middle" fill="#e2e8f0" font-size="6.8" font-weight="700">${esc(shortTag)}</text>
        </g>`;
    }
    // Büyükbaş (İnek / Boğa silueti)
    return `
      <g class="barn-animal-g">
        <rect x="${cx - 12}" y="${cy - 5}" width="22" height="13" rx="5.5" fill="#f8fafc" stroke="#334155" stroke-width="1.1"/>
        <path d="M${cx - 6} ${cy - 4} Q${cx + 1} ${cy - 4} ${cx} ${cy + 4} Q${cx - 7} ${cy + 5} ${cx - 8} ${cy - 1} Z" fill="#1e293b"/>
        <rect x="${cx + 7}" y="${cy - 8}" width="8" height="8" rx="3" fill="#f8fafc" stroke="#334155" stroke-width="1.1"/>
        <rect x="${cx + 12}" y="${cy - 5}" width="4" height="4" rx="1.5" fill="#f5c6cb"/>
        <line x1="${cx - 8}" y1="${cy + 8}" x2="${cx - 8}" y2="${cy + 13}" stroke="#334155" stroke-width="2" stroke-linecap="round"/>
        <line x1="${cx + 5}" y1="${cy + 8}" x2="${cx + 5}" y2="${cy + 13}" stroke="#334155" stroke-width="2" stroke-linecap="round"/>
        <rect x="${cx - 12}" y="${cy + 15}" width="24" height="10" rx="4" fill="rgba(15,23,42,0.58)"/>
        <text x="${cx}" y="${cy + 22.5}" text-anchor="middle" fill="#e2e8f0" font-size="6.8" font-weight="700">${esc(shortTag)}</text>
      </g>`;
  }

  function renderBarnSceneCard(barn, animals, stockItems, compartments, options = {}) {
    const barnAnimals = (animals || []).filter(a =>
      (a.status || 'aktif') === 'aktif' &&
      (Number(a.barn_id || 0) === Number(barn.id) || (a.barn_name && a.barn_name === barn.name))
    );
    const cap = Math.max(0, Number(barn.capacity || 0));
    const occ = Number(barn.occupied ?? barnAnimals.length);
    const pct = cap > 0 ? Math.min(100, Math.round((occ / cap) * 100)) : 0;
    const overCap = cap > 0 && occ > cap;

    const hayItems = (stockItems || []).filter(s => classifyStockKind(s) === 'hay');
    const hayTotal = hayItems.reduce((a, b) => a + Number(b.amount || 0), 0);
    const hayMin = hayItems.reduce((a, b) => a + Number(b.min_limit || 0), 0);
    const hayCritical = hayItems.length === 0 || hayTotal <= hayMin;

    const milkItems = (stockItems || []).filter(s => classifyStockKind(s) === 'milk');
    const milkTotal = milkItems.reduce((a, b) => a + Number(b.amount || 0), 0);

    const uid = String(barn.id || Math.random().toString(36).slice(2, 6));
    const roofTop = overCap ? '#dc2626' : '#d96b38';
    const roofBot = overCap ? '#991b1b' : '#a84419';

    // Ahır içindeki hayvan siluetleri (en fazla 8 adet düzenli yerleşim)
    const shownAnimals = barnAnimals.slice(0, 8);
    const animalGlyphs = shownAnimals.map((a, idx) => {
      const col = idx % 4;
      const row = Math.floor(idx / 4);
      const cx = 148 + col * 38;
      const cy = shownAnimals.length > 4 ? (92 + row * 34) : 106;
      return renderBarnAnimalGlyph(a.type, cx, cy, a.tag_id);
    }).join('');

    // Saman balyaları (sol bölme)
    const hayC1 = hayCritical ? '#f87171' : '#f3c669';
    const hayC2 = hayCritical ? '#dc2626' : '#d69e2e';
    const hayLine = hayCritical ? '#7f1d1d' : '#975a16';
    const baleCount = hayTotal <= 0 ? 0 : (hayCritical ? 2 : (hayTotal > 1500 ? 4 : 3));
    const baleCoords = [[36, 114], [69, 114], [44, 96], [76, 96]];
    const haySvg = baleCoords.slice(0, baleCount).map(([bx, by]) => `
      <g>
        <rect x="${bx}" y="${by}" width="29" height="16" rx="3" fill="${hayC2}" stroke="${hayLine}" stroke-width="1"/>
        <rect x="${bx + 1.5}" y="${by + 1.5}" width="26" height="4" rx="1.5" fill="${hayC1}" opacity="0.78"/>
        <line x1="${bx + 9}" y1="${by}" x2="${bx + 9}" y2="${by + 16}" stroke="${hayLine}" stroke-width="1.2"/>
        <line x1="${bx + 20}" y1="${by}" x2="${bx + 20}" y2="${by + 16}" stroke="${hayLine}" stroke-width="1.2"/>
      </g>
    `).join('');

    const milkBadgeSvg = milkItems.length > 0 ? `
      <g>
        <rect x="288" y="92" width="24" height="38" rx="5" fill="#cbd5e1" stroke="#475569" stroke-width="1.2"/>
        <rect x="290" y="104" width="20" height="24" rx="3" fill="#fdfbf4"/>
        <rect x="293" y="86" width="14" height="6" rx="2" fill="#64748b"/>
        <text x="300" y="120" text-anchor="middle" fill="#173b29" font-size="6.8" font-weight="800">${milkTotal}L</text>
      </g>` : '';

    const barnComps = (compartments || []).filter(c => Number(c.barn_id) === Number(barn.id));
    const compact = Boolean(options.compact);

    return `
      <article class="visual-barn-card ${hayCritical ? 'is-hay-alert' : ''} ${overCap ? 'is-over-cap' : ''}">
        <div class="vbc-top">
          <div>
            <strong>${esc(barn.name)}</strong>
            <small>${esc(barn.barn_type || 'Ahır')}${barn.address ? ' · ' + esc(barn.address) : ''}</small>
          </div>
          <span class="badge ${overCap ? 'badge-red' : 'badge-green'}">${occ} / ${cap} (%${pct})</span>
        </div>

        <div class="vbc-scene">
          <svg viewBox="0 0 340 156" class="vbc-svg" role="img" aria-label="${esc(barn.name)} ahır görseli">
            <defs>
              <linearGradient id="roofG-${uid}" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="${roofTop}"/>
                <stop offset="100%" stop-color="${roofBot}"/>
              </linearGradient>
              <linearGradient id="wallG-${uid}" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#304138"/>
                <stop offset="100%" stop-color="#223029"/>
              </linearGradient>
            </defs>
            <!-- Çatı -->
            <polygon points="10,62 170,12 330,62 320,66 170,19 20,66" fill="#7c2d12" opacity="0.55"/>
            <polygon points="18,62 170,16 322,62 322,67 18,67" fill="url(#roofG-${uid})"/>
            <!-- Çatı Penceresi -->
            <rect x="155" y="29" width="30" height="19" rx="3" fill="#fef3c7" stroke="#9a3412" stroke-width="1.6"/>
            <line x1="170" y1="29" x2="170" y2="48" stroke="#9a3412" stroke-width="1.3"/>
            <line x1="155" y1="38.5" x2="185" y2="38.5" stroke="#9a3412" stroke-width="1.3"/>
            <!-- Ahır İç Kesit -->
            <rect x="24" y="66" width="292" height="74" rx="2" fill="url(#wallG-${uid})" stroke="rgba(255,255,255,0.16)" stroke-width="1.2"/>
            <rect x="24" y="135" width="292" height="7" rx="1" fill="#6b5340"/>
            <!-- Sol Bölme: Saman Alanı -->
            <rect x="30" y="72" width="84" height="62" rx="6" fill="${hayCritical ? 'rgba(220,38,38,0.16)' : 'rgba(243,198,105,0.11)'}" stroke="${hayCritical ? 'rgba(248,113,113,0.75)' : 'rgba(243,198,105,0.55)'}" stroke-width="1.1" stroke-dasharray="3 2"/>
            <text x="72" y="84" text-anchor="middle" fill="${hayCritical ? '#fca5a5' : '#fde68a'}" font-size="7.5" font-weight="800">
              ${hayItems.length ? `${hayTotal.toLocaleString('tr-TR')} kg` : 'SAMAN YOK'}
            </text>
            ${haySvg}
            <!-- Orta Alan: Hayvanlar -->
            ${barnAnimals.length > 0 ? animalGlyphs : '<text x="206" y="106" text-anchor="middle" fill="#94a3b8" font-size="10">Aktif hayvan yok</text>'}
            ${barnAnimals.length > 8 ? `<text x="282" y="131" fill="#86efac" font-size="8" font-weight="800">+${barnAnimals.length - 8}</text>` : ''}
            ${milkBadgeSvg}
          </svg>
        </div>

        <div class="vbc-meta">
          <div class="vbc-hay-pill ${hayCritical ? 'danger' : 'ok'}">
            <span>${hayCritical ? 'Kritik Saman' : 'Saman Yeterli'}</span>
            <b>${hayItems.length ? `${hayTotal.toLocaleString('tr-TR')} kg` : '0 kg'}</b>
          </div>
          <div class="vbc-cap-bar"><i style="width:${pct}%;background:${overCap ? '#dc2626' : '#2e9e5b'}"></i></div>
        </div>
        <div class="vbc-comps" style="margin-top:6px">
          <span class="badge ${barn.hygiene_status === 'Acil Temizlik' ? 'badge-red' : 'badge-gray'}">Hijyen: ${esc(barn.hygiene_status || 'Temiz')}</span>
          <span class="badge ${barn.ventilation_status === 'Bakım Gerekli' ? 'badge-orange' : 'badge-gray'}">Havalandırma: ${esc(barn.ventilation_status || 'Normal')}</span>
          ${barn.next_cleaning_date ? `<span class="badge badge-gray">Sonraki Temizlik: ${esc(barn.next_cleaning_date)}</span>` : ''}
        </div>

        ${!compact ? `
          <div class="vbc-comps">
            ${barnComps.length ? barnComps.map(c => `<span class="badge badge-gray">${esc(c.name)} (${c.capacity})</span>`).join('') : '<small style="color:var(--muted)">Bölme tanımlı değil</small>'}
          </div>
          <div class="row-actions" style="margin-top:10px">
            <button type="button" class="btn-xs" onclick="window._cinarAddCompartment(${barn.id})">+ Bölme</button>
            <button type="button" class="btn-xs" onclick="window._cinarEditBarn(${barn.id})">Düzenle</button>
            <button type="button" class="btn-xs danger" onclick="window._cinarDelete('barns',${barn.id})">Sil</button>
          </div>
        ` : ''}
      </article>`;
  }

  function getExpiryBadge(expiryDate) {
    if (!expiryDate) return '';
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const exp = new Date(String(expiryDate).slice(0, 10) + 'T00:00:00');
    if (Number.isNaN(exp.getTime())) return `<span class="badge badge-gray">SKT: ${esc(expiryDate)}</span>`;
    const diffDays = Math.ceil((exp - today) / 86400000);
    if (diffDays < 0) return `<span class="badge badge-red">SKT Geçti (${esc(expiryDate)})</span>`;
    if (diffDays <= 14) return `<span class="badge badge-red">SKT Yakın: ${diffDays}g</span>`;
    if (diffDays <= 30) return `<span class="badge badge-orange">SKT: ${diffDays} gün</span>`;
    return `<span class="badge badge-gray">SKT: ${esc(expiryDate)}</span>`;
  }

  function renderStockVisualCard(item, compact = false) {
    const kind = classifyStockKind(item);
    const amt = Number(item.amount || 0);
    const min = Number(item.min_limit || 0);
    const isLow = amt <= min;
    const pct = calcFillPct(amt, min);
    const daily = Number(item.daily_consumption || 0);
    const daysLeft = daily > 0 ? Math.floor(amt / daily) : null;
    const estEndDate = daysLeft !== null
      ? new Date(Date.now() + daysLeft * 86400000).toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' })
      : null;
    const kindLabels = { hay: 'Balya / Kaba Yem', milk: 'Süt Kabı / Tank', liquid: 'Sıvı / Tank', grain: 'Yem Silosu' };

    return `
      <article class="visual-stock-card ${isLow ? 'is-low' : ''}">
        <div class="vsc-svg-wrap">${renderStockSvg(item, compact)}</div>
        <div class="vsc-info">
          <div class="vsc-head">
            <div>
              <strong>${esc(item.name)}</strong>
              <small>${esc(item.category || kindLabels[kind])}${item.lot_no ? ` · Lot: ${esc(item.lot_no)}` : ''}</small>
            </div>
            <span class="badge ${isLow ? 'badge-red' : 'badge-green'}">${isLow ? 'Kritik' : 'Yeterli'}</span>
          </div>
          <div class="vsc-amount">
            <b>${amt.toLocaleString('tr-TR')}</b> <span>${esc(item.unit || 'kg')}</span>
            <small>Alt limit: ${min.toLocaleString('tr-TR')} ${esc(item.unit || 'kg')}</small>
          </div>
          <div class="vsc-track"><i style="width:${pct}%;background:${isLow ? '#dc2626' : '#265940'}"></i></div>
          <div class="vsc-badges">
            ${daysLeft !== null ? `<span class="badge ${daysLeft <= 5 ? 'badge-red' : 'badge-orange'}">~${daysLeft} gün (${esc(estEndDate)})</span>` : ''}
            ${getExpiryBadge(item.expiry_date)}
            ${Number(item.unit_cost || 0) > 0 ? `<span class="badge badge-gray">${money(item.unit_cost)}/${esc(item.unit || 'kg')}</span>` : ''}
          </div>
          ${!compact ? `
            <div class="row-actions" style="margin-top:8px">
              <button type="button" class="btn-xs" onclick="window._cinarQuickStockMove(${item.id}, 'giris')">+ Giriş</button>
              <button type="button" class="btn-xs" onclick="window._cinarQuickStockMove(${item.id}, 'cikis')">- Çıkış</button>
              <button type="button" class="btn-xs" onclick="window._cinarEditStock(${item.id})">Düzenle</button>
              <button type="button" class="btn-xs danger" onclick="window._cinarDelete('stock',${item.id})">Sil</button>
            </div>
          ` : ''}
        </div>
      </article>`;
  }

  function renderDashboardVisualShowcase(state) {
    const barns = state.barns || [];
    const animals = state.animals || [];
    const stock = state.stock_items || [];
    const comps = state.compartments || [];

    const barnsHtml = barns.length
      ? barns.map(b => renderBarnSceneCard(b, animals, stock, comps, { compact: true })).join('')
      : '<div class="empty-state" style="padding:24px"><p>Henüz ahır/ağıl kaydı yok.</p></div>';

    const stockHtml = stock.length
      ? stock.map(s => renderStockVisualCard(s, true)).join('')
      : '<div class="empty-state" style="padding:24px"><p>Henüz stok veya süt kabı kaydı yok.</p></div>';

    return `
      <div class="visual-showcase-grid">
        <article class="panel">
          <div class="panel-head">
            <div>
              <span class="section-kicker">CANLI AHIR VE SAMAN GÖRÜNÜMÜ</span>
              <h3>Ahırlar, Hayvanlar ve İçindeki Saman Durumu</h3>
              <p>Saman kritik seviyedeyse ahır içinde kırmızı renkte uyarır</p>
            </div>
            <button type="button" class="more-btn" data-go="barns">Ahırlara git</button>
          </div>
          <div class="visual-barn-grid" style="margin-top:14px">${barnsHtml}</div>
        </article>

        <article class="panel">
          <div class="panel-head">
            <div>
              <span class="section-kicker">GÖRSEL STOK KAPLARI &amp; BALYALAR</span>
              <h3>Yem Siloları, Saman Balyaları ve Süt/Sıvı Kapları</h3>
              <p>Ürün türüne göre kap, balya veya silo doluluğu</p>
            </div>
            <div style="display:flex;gap:6px">
              <button type="button" class="more-btn" id="quickAddMilkBtn">+ Süt Kabı</button>
              <button type="button" class="more-btn" data-go="stock">Stok</button>
            </div>
          </div>
          <div class="visual-stock-grid" style="margin-top:14px">${stockHtml}</div>
        </article>
      </div>`;
  }

  function renderCalendarGrid(events, year, month) {
    const trMonths = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
    const weekDays = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
    const firstDay = new Date(year, month, 1);
    const startOffset = (firstDay.getDay() + 6) % 7; // Pazartesi başlangıç
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const todayIso = new Date().toISOString().slice(0, 10);

    const byDate = {};
    (events || []).forEach(ev => {
      const key = String(ev.date || '').slice(0, 10);
      if (!key) return;
      if (!byDate[key]) byDate[key] = [];
      byDate[key].push(ev);
    });

    const cells = [];
    for (let i = 0; i < startOffset; i++) {
      cells.push('<div class="cal-cell cal-empty"></div>');
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const dayEvents = byDate[iso] || [];
      const isToday = iso === todayIso;
      const pills = dayEvents.slice(0, 3).map(ev => {
        const cls = ev.type === 'sağlık' || ev.type === 'asi' ? 'cal-ev-health'
          : (ev.type === 'hasat' ? 'cal-ev-harvest'
          : (ev.type === 'görev' ? 'cal-ev-task' : 'cal-ev-general'));
        return `<div class="cal-ev-pill ${cls}" title="${esc(ev.title)}">${esc(ev.title)}</div>`;
      }).join('');
      const more = dayEvents.length > 3 ? `<div class="cal-ev-more">+${dayEvents.length - 3} daha</div>` : '';
      cells.push(`
        <button type="button" class="cal-cell ${isToday ? 'is-today' : ''}" data-cal-date="${iso}">
          <span class="cal-day-num">${d}</span>
          <div class="cal-ev-list">${pills}${more}</div>
        </button>`);
    }

    return `
      <div class="cal-wrap">
        <div class="cal-toolbar">
          <button type="button" class="btn-outline" id="calPrevBtn">&larr; Önceki Ay</button>
          <h3>${trMonths[month]} ${year}</h3>
          <button type="button" class="btn-outline" id="calNextBtn">Sonraki Ay &rarr;</button>
        </div>
        <div class="cal-weekdays">${weekDays.map(w => `<div>${w}</div>`).join('')}</div>
        <div class="cal-grid">${cells.join('')}</div>
      </div>`;
  }

  function exportCsv(filename, headers, rows) {
    const clean = (val) => {
      const s = String(val ?? '').replace(/"/g, '""');
      return `"${s}"`;
    };
    const lines = [
      headers.map(clean).join(';'),
      ...rows.map(r => r.map(clean).join(';')),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
  }

  function printAnimalIdCard(animal, detail) {
    const win = window.open('', '_blank', 'width=560,height=440');
    if (!win) {
      window.CinarUI.toast('Açılır pencere engellendi; tarayıcı izni verin.');
      return;
    }
    const html = `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>Küpe Kartı - ${esc(animal.tag_id)}</title>
      <style>
        body{font-family:system-ui,sans-serif;padding:24px;color:#173b29}
        .card{border:2px solid #173b29;border-radius:14px;padding:20px;max-width:480px;margin:auto}
        .head{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #d7dce0;padding-bottom:12px;margin-bottom:12px}
        .tag{background:#e85f1c;color:#fff;padding:6px 12px;border-radius:8px;font-weight:800;font-size:16px}
        .grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;font-size:13px}
        .kv{background:#f4f6f5;padding:8px 10px;border-radius:8px}
        .kv small{display:block;color:#64748b;font-size:11px}
        @media print{button{display:none}}
      </style></head><body>
      <div class="card">
        <div class="head">
          <div><small>HAYVAN KİMLİK KARTI</small><h2 style="margin:2px 0">${esc(animal.name || 'İsimsiz')}</h2></div>
          <span class="tag">${esc(animal.tag_id)}</span>
        </div>
        <div class="grid">
          <div class="kv"><small>Tür / Irk</small><b>${esc(animal.type)} · ${esc(animal.breed || '—')}</b></div>
          <div class="kv"><small>Cinsiyet / Yaş</small><b>${esc(animal.sex)} · ${esc(animal.age || '—')}</b></div>
          <div class="kv"><small>Ahır / Bölme</small><b>${esc([animal.barn_name, animal.compartment_name].filter(Boolean).join(' / ') || '—')}</b></div>
          <div class="kv"><small>Doğum Tarihi</small><b>${esc(animal.birth_date || '—')}</b></div>
          <div class="kv"><small>Anne Küpe</small><b>${esc(animal.mother_tag_id || '—')}</b></div>
          <div class="kv"><small>Baba Küpe</small><b>${esc(animal.father_tag_id || '—')}</b></div>
        </div>
        <p style="font-size:12px;color:#526370;margin-top:14px">Sağlık Kaydı: ${(detail?.health_records || []).length} · Hareket: ${(detail?.movements || []).length}</p>
        <button onclick="window.print()" style="margin-top:10px;padding:8px 14px;background:#173b29;color:#fff;border:0;border-radius:8px;cursor:pointer">Yazdır / PDF</button>
      </div></body></html>`;
    win.document.write(html);
    win.document.close();
  }

  function renderStockMiniRow(item) {
    const amt = Number(item.amount || 0);
    const min = Number(item.min_limit || 0);
    const isLow = amt <= min;
    const pct = calcFillPct(amt, min);
    const daily = Number(item.daily_consumption || 0);
    const daysLeft = daily > 0 ? Math.floor(amt / daily) : null;
    const estEndDate = daysLeft !== null
      ? new Date(Date.now() + daysLeft * 86400000).toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' })
      : null;
    return `
      <div class="stock-row stock-row-visual ${isLow ? 'is-low' : ''}">
        <div class="stock-mini-svg">${renderStockSvg(item, true)}</div>
        <div class="stock-mini-body">
          <div class="stock-mini-top">
            <span class="stock-name">${esc(item.name)}</span>
            <span class="stock-amount">${amt.toLocaleString('tr-TR')} ${esc(item.unit || 'kg')}</span>
          </div>
          <div class="stock-track"><i style="width:${pct}%;background:${isLow ? '#dc2626' : '#265940'}"></i></div>
          <div class="stock-mini-meta">
            ${isLow ? '<span class="badge badge-red">Kritik</span>' : '<span class="badge badge-green">Yeterli</span>'}
            ${daysLeft !== null ? `<span class="badge ${daysLeft <= 5 ? 'badge-red' : 'badge-orange'}">~${daysLeft}g (${esc(estEndDate)})</span>` : ''}
            ${getExpiryBadge(item.expiry_date)}
          </div>
        </div>
      </div>`;
  }

  return {
    classifyStockKind,
    renderStockSvg,
    renderStockMiniRow,
    getExpiryBadge,
    renderAnimalPortraitSvg,
    renderBarnSceneCard,
    renderStockVisualCard,
    renderDashboardVisualShowcase,
    renderCalendarGrid,
    exportCsv,
    printAnimalIdCard,
  };
})();
