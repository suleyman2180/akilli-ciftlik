// Calendar-day arithmetic is independent of DST and browser timezone shifts.
window.CinarFinancePeriod = (() => {
  const DAY = 86400000;
  const DAY_LIMIT = 3660;
  function parseDay(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) throw new Error('Geçerli bir tarih seçin.');
    const ms = Date.parse(value + 'T00:00:00Z');
    if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0,10) !== value) throw new Error('Geçerli bir tarih seçin.');
    return ms / DAY;
  }
  const format = day => new Date(day * DAY).toISOString().slice(0,10);
  function today() {
    const d = new Date();
    return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
  }
  function range(period, custom, todayStr = today()) {
    if (period === 'all') return null;
    const preset = {'7d':7,'30d':30,'90d':90}[period];
    const end = period === 'custom' ? parseDay(custom?.end) : parseDay(todayStr);
    const start = period === 'custom' ? parseDay(custom?.start) : end - ((preset || 30)-1);
    const days = end - start + 1;
    if (days < 1 || days > DAY_LIMIT) throw new Error('Başlangıç bitişten sonra olamaz; en fazla 10 yıllık dönem seçin.');
    return {start:format(start),end:format(end),days,previousStart:format(start-days),previousEnd:format(start-1)};
  }
  const filter = (rows,start,end) => rows.filter(row => {
    const date = String(row.tx_date || '').slice(0,10);
    return /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= start && date <= end;
  });
  function months(start,end) {
    const a = new Date(parseDay(start)*DAY), b=new Date(parseDay(end)*DAY);
    const values = [];
    for (let n=a.getUTCFullYear()*12+a.getUTCMonth(), last=b.getUTCFullYear()*12+b.getUTCMonth(); n<=last; n++) {
      values.push(String(Math.floor(n/12)).padStart(4,'0')+'-'+String(n%12+1).padStart(2,'0'));
    }
    return values;
  }
  return {range,filter,months,today};
})();
