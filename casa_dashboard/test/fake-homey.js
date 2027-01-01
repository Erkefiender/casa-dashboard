'use strict';
// Nagebootste Homey voor tests: zelfde adressen als de lokale API, geen echte apparaten.
const http = require('node:http'), example = require('../voorbeeld/huis.json');
module.exports = (cfg = example) => {
  const cap = (value, setable = true) => ({ value, setable, getable: true, lastUpdated: new Date().toISOString() }), devices = {}, log = [];
  const add = (id, name, caps, extra) => { devices[id] = { id, name, available: true, zone: 'z', driverId: 'x', capabilities: Object.keys(caps), capabilitiesObj: Object.fromEntries(Object.entries(caps).map(([k, v]) => [k, cap(v)])), ...extra }; };
  for (const [k, l] of Object.entries(cfg.lights)) add(l.id, l.name, ['boom', 'lava', 'gevel'].includes(k) ? { onoff: k === 'boom' } : ['tvstrip', 'strip', 'spotsTuin'].includes(k) ? { onoff: k === 'strip', dim: .8, light_hue: .6, light_saturation: .5, light_mode: 'color', light_temperature: .5 } : { onoff: k === 'hang', dim: .75 });
  for (const b of Object.values(cfg.blinds)) add(b.id, b.name, { windowcoverings_set: 1, windowcoverings_state: 'down', measure_battery: 80 });
  for (const d of Object.values(cfg.doors)) add(d.id, d.name, { alarm_contact: false });
  for (const d of Object.values(cfg.switches)) add(d.id, d.name, { onoff: false });
  for (const d of Object.values(cfg.appliances)) add(d.id, d.name, { onoff: true, measure_power: 812.4 });
  for (const c of cfg.cams) add(c.device, c.name, { measure_battery: 60 }, { images: [{ id: 'main', imageObj: { id: 'img1', url: '/api/image/img1' } }] });
  add(Object.values(cfg.cars)[0].id, 'Auto 1', { measure_battery: 43, measure_vehicleRange: 227, target_polestarChargeLimit: 60, 'onoff.climate': false, locked: true, target_temperature: 24, measure_vehicleOdometer: 24036, measure_polestarAtHome: true });
  add(Object.values(cfg.cars)[1].id, 'Auto 2', { measure_battery: 94, measure_range: 434, charge_target_slow: '100', climate_control: false, locked: false, target_temperature: 21, measure_odo: 4088.9, location: 'Dorp' });
  add(cfg.heating, 'Verwarming', { measure_temperature: 19.1, target_temperature: 19, 'measure_temperature.outside': 10.7, 'measure_temperature.dhw': 41.7, 'measure_temperature.supply': 40.8, 'measure_pressure.supply': 1.5, burner_active: true, burner_modulation: 8.4 });
  add(cfg.sonos, 'Sonos', { speaker_playing: true, volume_set: .3, speaker_track: '<img src=x onerror=window.hacked=1>', speaker_artist: 'A & B', speaker_duration: 200, speaker_position: 20, speaker_next: null, speaker_prev: null });
  add(cfg.vacuum, 'Robot', { vacuumcleaner_state: 'docked', measure_battery: 74, dreame_main_brush_left: 93, dreame_error: 'None', dreame_cleaned_area: 12, dreame_cleaning_time: 20 });
  add(cfg.wallbox, 'Wallbox', { cable_connected: false, measure_power: 161 }); add(cfg.smoke, 'Rook', { alarm_smoke: false, measure_temperature: 20.3 }); add(cfg.alarm, 'Alarm', { homealarm_state: 'disarmed', alarm_burglar: false, alarm_fire: false });
  add(cfg.energy, 'Energie', { measure_power: 422, 'meter_power.imported_today': 10.7, 'meter_power.exported_today': .26, 'meter_gas.today': 5.9, 'measure_power.phase1': 184, 'measure_power.phase2': 151, 'measure_power.phase3': 86 });
  for (const r of cfg.rooms) if (r.temp && !devices[r.temp[0]]) add(r.temp[0], r.name, { measure_temperature: 19.5 });
  [['M4R - Garage', 'master', 4, {}], ['M4R - living_room', 'slave', 3, { signal_strength_2g: 'Strong', signal_strength_5g: 'Strong', backhaul_connection: 'WiFi 2.4 GHz + WiFi 5 GHz' }], ['M4R - office', 'slave', 0, { signal_strength_2g: 'Good', signal_strength_5g: 'Weak', backhaul_connection: 'WiFi 5 GHz' }], ['X50-Outdoor - garden', 'slave', 2, { signal_strength_2g: 'Good', signal_strength_5g: 'Good', backhaul_connection: 'Wired' }]]
    .forEach(([n, role, c, x], i) => add('00000000-0000-4000-8000-00000000dec' + i, n, { device_role: role, connected_clients: c, measure_down_kilo_bytes_per_second: i === 1 ? 6300 : 0, measure_up_kilo_bytes_per_second: 232, alarm_group_state: false, reboot: null, ...x }, { driverId: 'homey:app:net.tornbloms.deco:tplink_deco', settings: { clients: ['Tablet, Laptop, Printer, Laadpaal', 'Televisie, <b>Telefoon</b>, Luidspreker', '', 'Camera voor, Maairobot'][i] } }));
  const modes = Object.fromEntries(Object.entries(cfg.alarmFlows).map(([k, v]) => [v, { uit: 'disarmed', avond: 'partially_armed', weg: 'armed' }[k]]));
  const flows = Object.fromEntries([...Object.values(cfg.flows), ...Object.values(cfg.alarmFlows)].map(id => [id, { id, name: id, triggerable: true }]));
  const server = http.createServer((q, r) => { let s = ''; q.on('data', d => s += d); q.on('end', () => {
    const p = decodeURIComponent(q.url.split('?')[0]), json = (b, c = 200) => { r.writeHead(c, { 'Content-Type': 'application/json', 'X-Homey-ID': 'fake', 'X-Homey-Version': '13.7.0' }); r.end(JSON.stringify(b)); };
    if (p === '/api/manager/system/ping') return json('pong');
    if (p !== '/meteo' && q.headers.authorization !== 'Bearer tok') return json({ error: 'unauthorized' }, 401);
    if (p === '/api/manager/devices/device') return json(devices);
    let m = /^\/api\/manager\/devices\/device\/([^/]+)\/capability\/(.+)$/.exec(p);
    if (m && q.method === 'PUT') { const { value } = JSON.parse(s), d = devices[m[1]]; if (log.dead?.has(m[1])) return json({ error: 'Timeout' }, 500); if (!d?.capabilitiesObj[m[2]]) return json({ error: 'missing_capability' }, 404); d.capabilitiesObj[m[2]] = cap(value); log.push([d.name, m[2], value]); return json({}); }
    m = /^\/api\/manager\/flow\/flow\/([^/]+)\/trigger$/.exec(p); if (m) { log.push(['flow', m[1]]); if (modes[m[1]]) devices[cfg.alarm].capabilitiesObj.homealarm_state = cap(modes[m[1]]); return json({}); }
    if (/\/flowcardaction\/homey:device:[^/]+\/homey:device:[^/]+:cloud_play_sonos_favorite\/autocomplete$/.test(p)) return json([{ id: '3', name: 'Afro <b>House</b>', description: 'Spotify', image: 'https://example.invalid/a.jpg?a=1&b=2' }, { id: '7', name: 'Einaudi Radio', description: 'Spotify', image: 'javascript:alert(1)' }]);
    if (/:cloud_play_sonos_favorite\/run$/.test(p) && q.method === 'POST') { if (log.noScope) return json({ error: 'Missing Scopes' }, 403); log.push(['favoriet', JSON.parse(s).args.favorite]); return json({}); }
    if (p === '/api/manager/logic/variable/' + cfg.doorbell) return json({ id: cfg.doorbell, name: 'Casa deurbel', type: 'boolean', value: !!log.bell });
    if (p === '/api/manager/flowtoken/flowtoken') return json(Object.fromEntries(['today', 'tomorrow'].map(k => 'homey:app:com.trashchecker:trash_collection_token_' + k).map(id => [id, { id, type: 'string' }])));
    if (/^\/api\/manager\/flowtoken\/flowtoken\/.*\/value$/.test(p)) return json(/tomorrow/.test(p) ? 'Papier' : 'geen');
    if (p === '/api/manager/flow/flow') return json(flows);
    if (p === '/api/manager/flow/advancedflow') return json(log.advanced || {});
    if (p === '/api/manager/apps/app') return log.apps ? json(log.apps) : json({ error: 'Missing Scopes' }, 403);
    m = /^\/api\/manager\/devices\/device\/([^/]+)$/.exec(p); if (m && q.method === 'GET') return devices[m[1]] ? json(devices[m[1]]) : json({ error: 'not_found' }, 404);
    if (p.startsWith('/api/manager/insights/log/')) return json({ values: Array.from({ length: 288 }, (_, i) => ({ t: new Date(Math.floor(Date.now() / 300000) * 300000 - (287 - i) * 300000).toISOString(), v: 300 + (i === 100 ? 4000 : i % 40) })) });
    if (p === '/api/manager/geolocation/option/location') return json({ value: { latitude: 51.23456, longitude: 3.45678 } });
    if (p === '/meteo') { const t0 = Math.floor(Date.now() / 3600000) * 3600, u = new URL(q.url, 'http://x').searchParams, day = t0 - (t0 + 3600) % 86400; log.push(['meteo', u.get('latitude'), u.get('longitude')]);
      return json({ utc_offset_seconds: 3600, current: { weather_code: 3, is_day: 1 }, hourly: { time: [...Array(48).keys()].map(i => t0 + i * 3600), temperature_2m: [...Array(48).keys()].map(i => 9.4 - i % 9), weather_code: [...Array(48).keys()].map(i => [3, 61, 80, 2, 0][i % 5]), is_day: Array(48).fill(0), precipitation_probability: [...Array(48).keys()].map(i => i % 5 * 20) },
        daily: { time: [...Array(7).keys()].map(i => day + i * 86400), weather_code: [61, 3, 0, 71, 2, 95, 45], temperature_2m_max: [9.6, 8, 6, 2, 5, 9, 7], temperature_2m_min: [4, 3, -2, -4, 0, 3, 2], precipitation_sum: [3.2, 0, 0, 4, 0, 8, 0], precipitation_probability_max: [85, 10, 0, 70, 5, 90, 8] } }); }
    if (p === '/api/manager/weather/weather') return json({ state: 'Clouds', temperature: 9 });
    if (p === '/api/manager/weather/forecast/hourly') return json(Array.from({ length: 8 }, (_, i) => ({ time: new Date(Date.now() + (i + 1) * 3600000).toISOString(), temperature: 9 - i, state: 'Rain' })));
    if (p === '/api/image/img1') { r.writeHead(200, { 'Content-Type': 'image/jpeg' }); return r.end(require('node:fs').readFileSync(__dirname + '/../public/img/tuin.jpg')); }
    json({ error: 'not_found' }, 404); }); });
  return { server, devices, log };
};
