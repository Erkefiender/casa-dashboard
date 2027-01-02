'use strict';
// Vertaalt ruwe Homey-waarden naar het object dat de schermen tekenen.
const pct = v => v == null ? null : Math.round(v * 100);
const r1 = v => typeof v === 'number' ? Math.round(v * 10) / 10 : null;
// vult een tekst als "filter {measure_filter}%" in; leeg als een waarde ontbreekt
const fill = (t, v) => { if (typeof t !== 'string') return ''; let miss = false; const s = t.replace(/\{([\w.]+)\}/g, (_, k) => { const x = v(k); if (x == null || x === '' || x === false) miss = true; return x; }); return miss ? '' : s; };
const map = (o, f) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, f(v, k)]));

function hsToHex(h, s) {
  const f = n => { const k = (n + h * 6) % 6; return Math.round(255 * (1 - s * Math.max(0, Math.min(k, 4 - k, 1)))).toString(16).padStart(2, '0'); };
  return '#' + f(5) + f(3) + f(1);
}
function hexToHs(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255), mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
  let h = d === 0 ? 0 : mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: Math.round(h / 6 * 100) / 100, s: mx ? Math.round(d / mx * 100) / 100 : 0 };
}
const blindToPos = (raw, zeroIsOpen) => raw == null ? 0 : zeroIsOpen ? 100 - pct(raw) : pct(raw);
const posToBlind = (pos, zeroIsOpen) => (zeroIsOpen ? 100 - pos : pos) / 100;

const ALARM = { disarmed: 'uit', partially_armed: 'avond', armed: 'weg' };
const VAC = { cleaning: 'Bezig', spot_cleaning: 'Bezig', stopped: 'Gestopt', docked: 'In dock', charging: 'Laadt op' };

// val(id, cap) geeft de laatste waarde, has(id, cap) of het apparaat die functie kent, ok(id) of het bereikbaar is
function build(cfg, { val, has, ok, online, weather, power, camStamp, agenda = [], agendaNote = '', favorites = [], notices = [], wifi = [], scenes = [], prices = {}, garden = { done: {}, own: [] } }) {
  const at = id => cap => val(id, cap);
  const lights = map(cfg.lights, l => { const v = at(l.id); return { name: l.name, room: l.room, icon: l.icon, on: !!v('onoff'), dim: has(l.id, 'dim') ? pct(v('dim')) ?? 0 : null,
    color: has(l.id, 'light_hue') && has(l.id, 'light_saturation') ? (v('light_mode') === 'temperature' || v('light_hue') == null ? '#ffc86b' : hsToHex(v('light_hue'), v('light_saturation') ?? 1)) : null, gone: !ok(l.id) }; });
  const h = at(cfg.heating), s = at(cfg.sonos), e = at(cfg.energy), vc = at(cfg.vacuum), wb = at(cfg.wallbox);
  const alerts = [];
  if (val(cfg.smoke, 'alarm_smoke')) alerts.push('Rook gedetecteerd');
  if (val(cfg.alarm, 'alarm_burglar')) alerts.push('Inbraakalarm gaat af');
  if (val(cfg.alarm, 'alarm_fire')) alerts.push('Brandalarm gaat af');
  return {
    live: true, online, alerts,
    rooms: cfg.rooms.map(({ temp, ...r }) => ({ ...r, temp: temp ? r1(val(...temp)) : null })),
    lights,
    blinds: map(cfg.blinds, b => ({ name: b.name, room: b.room, pos: blindToPos(val(b.id, 'windowcoverings_set'), b.zeroIsOpen), bat: val(b.id, 'measure_battery'), gone: !ok(b.id) })),
    doors: map(cfg.doors, d => ({ name: d.name, room: d.room, icon: d.icon, open: !!val(d.id, 'alarm_contact'), gone: !ok(d.id) || val(d.id, 'alarm_contact') == null })),
    switches: map(cfg.switches, w => ({ name: w.name, room: w.room, icon: w.icon, on: !!val(w.id, 'onoff'), sub: fill(w.sub, at(w.id)), gone: !ok(w.id) })),
    appliances: map(cfg.appliances, a => { const w = val(a.id, 'measure_power'); return { name: a.name, room: a.room, icon: a.icon, text: w > 5 ? 'Bezig' : 'Stil', sub: w == null ? 'geen meting' : Math.round(w) + ' W' }; }),
    heating: { now: r1(h('measure_temperature')), set: h('target_temperature'), out: r1(h('measure_temperature.outside')), water: r1(h('measure_temperature.dhw')), supply: r1(h('measure_temperature.supply')), pressure: r1(h('measure_pressure.supply')), mod: r1(h('burner_modulation')), burner: !!h('burner_active'),
      measured: [...cfg.rooms.filter(r => r.temp && r.tempList !== false).map(r => [r.tempName || r.name, r1(val(...r.temp))]), ['Rookmelder', r1(val(cfg.smoke, 'measure_temperature'))]] },
    sonos: { playing: !!s('speaker_playing'), vol: pct(s('volume_set')) ?? 0, pos: s('speaker_position') || 0, len: s('speaker_duration') || 0, title: s('speaker_track') || '', artist: s('speaker_artist') || '' },
    alarm: ALARM[val(cfg.alarm, 'homealarm_state')] || 'onbekend',
    cars: map(cfg.cars, c => { const v = at(c.id); return { name: c.name, bat: v('measure_battery'), range: v(c.range), limit: Number(v(c.limit)) || 100, locked: v('locked') !== false, climate: !!v(c.climate), temp: v('target_temperature'), odo: v(c.odo) == null ? '' : Math.round(v(c.odo)).toLocaleString('nl-BE'), shape: c.shape, where: Array.isArray(c.where) ? c.where[v(c.where[0]) ? 1 : 2] : fill(c.where, v), note: fill(c.note, v) }; }),
    wallbox: { connected: !!wb('cable_connected'), power: wb('measure_power') },
    vac: { name: cfg.vacuumName || 'Robot', bat: vc('measure_battery'), state: VAC[vc('vacuumcleaner_state')] || 'Onbekend', rooms: [], error: vc('dreame_error') && vc('dreame_error') !== 'None' ? vc('dreame_error') : '', area: vc('dreame_cleaned_area'), minutes: vc('dreame_cleaning_time'),
      parts: [['Hoofdborstel', vc('dreame_main_brush_left')], ['Zijborstel', vc('dreame_side_brush_left')], ['Filter', vc('dreame_filter_left')]].filter(p => p[1] != null) },
    energy: { prices, now: e('measure_power') ?? 0, imp: e('meter_power.imported_today') ?? 0, exp: e('meter_power.exported_today') ?? 0, gas: e('meter_gas.today') ?? 0, phases: [1, 2, 3].map(i => Math.round(e('measure_power.phase' + i) ?? 0)) },
    cams: cfg.cams.map(c => ({ id: c.id, name: c.name, room: c.room, private: !!c.private, bat: val(c.device, 'measure_battery'), src: `/cam/${c.id}?t=${camStamp}` })),
    weather, power, agenda, agendaNote, favorites, notices, wifi, scenes, garden
  };
}

// De vorm van Homey's weerbericht is niet gedocumenteerd, dus lezen we ruim en tonen we niets als we het niet herkennen.
const ICON = s => { s = String(s || '').toLowerCase(); return /thunder|rain|drizzle|shower|snow|sleet|hail/.test(s) ? 'rain' : /night|moon/.test(s) ? 'nightw' : /part|few|scatter/.test(s) ? 'cloud' : /cloud|overcast|fog|mist/.test(s) ? 'cloudy' : /sun|clear/.test(s) ? 'sun' : 'cloud'; };
const NOW = { rain: 'Neerslag', nightw: 'Heldere nacht', cloud: 'Licht bewolkt', cloudy: 'Bewolkt', sun: 'Zonnig' };
function weather(cur, hourly) {
  const list = Array.isArray(hourly) ? hourly : Array.isArray(hourly?.hourly) ? hourly.hourly : Array.isArray(hourly?.forecast) ? hourly.forecast : Object.values(hourly || {}).find(Array.isArray) || [];
  const t = x => { const v = x?.temperature ?? x?.temp ?? x?.temperature_2m; return typeof v === 'number' ? v : typeof v?.value === 'number' ? v.value : null; };
  const when = x => { const v = x?.time ?? x?.date ?? x?.timestamp ?? x?.dt ?? x?.datetime; const d = new Date(typeof v === 'number' && v < 1e12 ? v * 1000 : v); return isNaN(d) ? null : d.getTime(); };
  const st = x => x?.state ?? x?.condition ?? x?.icon ?? x?.summary;
  return { now: st(cur) ? NOW[ICON(st(cur))] : '', icon: st(cur) ? ICON(st(cur)) : 'cloud', days: [], hours: list.map(x => [ICON(st(x)), t(x), when(x)]).filter(x => x[1] != null && x[2] > Date.now()).slice(0, 5).map(([i, n, w]) => [i, Math.round(n), w]) };
}
module.exports = { build, weather, hsToHex, hexToHs, blindToPos, posToBlind };
