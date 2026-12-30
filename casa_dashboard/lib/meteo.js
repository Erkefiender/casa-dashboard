'use strict';
// Weersvoorspelling van Open-Meteo (gratis, zonder account). Krijgt alleen een afgeronde plaats, ongeveer 10 km nauwkeurig.
const URL_ = 'https://api.open-meteo.com/v1/forecast';
const TEXT = [[0, 'Helder'], [1, 'Vrijwel helder'], [2, 'Half bewolkt'], [3, 'Bewolkt'], [48, 'Mist'], [57, 'Motregen'], [67, 'Regen'], [77, 'Sneeuw'], [82, 'Buien'], [86, 'Sneeuwbuien'], [99, 'Onweer']];
const text = c => typeof c === 'number' ? TEXT.find(([n]) => c <= n)?.[1] || '' : '';
const icon = (c, day = 1) => c <= 1 ? (day ? 'sun' : 'nightw') : c === 2 ? 'cloud' : c <= 48 ? 'cloudy' : c >= 71 && c <= 77 || c === 85 || c === 86 ? 'snowy' : 'rain';
const round = n => typeof n === 'number' ? Math.round(n) : null;
function parse(j, now = Date.now()) {
  const h = j?.hourly, d = j?.daily; if (!Array.isArray(h?.time) || !Array.isArray(d?.time)) throw new Error('Weerbericht niet herkend');
  const p = n => String(n).padStart(2, '0'), date = t => { const x = new Date((t + (j.utc_offset_seconds || 0)) * 1000); return `${x.getUTCFullYear()}-${p(x.getUTCMonth() + 1)}-${p(x.getUTCDate())}`; };
  return { now: text(j.current?.weather_code), icon: j.current ? icon(j.current.weather_code, j.current.is_day) : 'cloud',
    hours: h.time.map((t, i) => [icon(h.weather_code[i], h.is_day?.[i]), round(h.temperature_2m[i]), t * 1000, h.precipitation_probability?.[i] ?? null]).filter(x => x[1] != null && x[2] > now).slice(0, 24),
    days: d.time.map((t, i) => ({ date: date(t), icon: icon(d.weather_code[i]), text: text(d.weather_code[i]), min: round(d.temperature_2m_min[i]), max: round(d.temperature_2m_max[i]), rain: d.precipitation_probability_max?.[i] ?? null, mm: d.precipitation_sum?.[i] ?? null })).filter(x => x.max != null) };
}
async function meteo(lat, lon, url = URL_) {
  const r = v => (Math.round(v * 10) / 10).toFixed(1), q = new URLSearchParams({ latitude: r(lat), longitude: r(lon), current: 'weather_code,is_day', hourly: 'temperature_2m,weather_code,is_day,precipitation_probability', daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max', timeformat: 'unixtime', timezone: 'auto', forecast_days: '7' });
  const a = await fetch(url + '?' + q, { signal: AbortSignal.timeout(15000) }); if (!a.ok) throw new Error('Weerdienst antwoordt met ' + a.status); return parse(await a.json());
}
// Homey geeft de plaats als object of verpakt in value
async function place(api) { const r = await api.geolocation.getOptionLocation({ $cache: false }), p = r?.value ?? r, lat = Number(p?.latitude ?? p?.lat), lon = Number(p?.longitude ?? p?.lng ?? p?.lon); if (!p || !Number.isFinite(lat) || !Number.isFinite(lon) || (!lat && !lon)) throw new Error('Homey kent de plaats van je huis niet'); return [lat, lon]; }
module.exports = { meteo, place, parse };
