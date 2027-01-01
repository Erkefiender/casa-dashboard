'use strict';
// Diagnose: kijkt alles in Homey na. Leest alleen, behalve de lampentest: die stuurt elke lamp de stand die ze al heeft.
// Flows worden nooit gestart en sloten, alarm, gordijnen, verwarming en auto's krijgen nooit een opdracht.
const DAY = 86400000, line = e => String(e?.message ?? e ?? '').split('\n')[0].slice(0, 160);
const limit = (p, ms) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error('geen antwoord')), ms); })]).finally(() => clearTimeout(t)); };
const scope = e => e?.statusCode === 401 || e?.statusCode === 403 || /scope/i.test(e?.message || '');
const METER = /^measure_(temperature|humidity|luminance|power|co2)/;
const ago = ms => { const d = Math.floor(ms / DAY); return d + (d === 1 ? ' dag' : ' dagen'); };

function checkDevice(d, { now, tv }) {
  const caps = Object.entries(d.capabilitiesObj || {}), v = k => d.capabilitiesObj?.[k]?.value, bad = [], warn = [];
  if (d.available === false) { const m = line(d.unavailableMessage || ''); return tv.has(d.id) ? { level: 'let', text: 'Niet bereikbaar. Normaal als de tv uit staat' } : { level: 'fout', text: 'Niet bereikbaar' + (m ? ': ' + m : '') }; }
  if (d.ready === false) bad.push('Nog niet klaar met opstarten');
  if (caps.some(([k, c]) => /^alarm_(online|connectivity|offline)/.test(k) && c.value === true)) bad.push('Meldt zelf dat het offline is');
  const bat = v('measure_battery'); if (typeof bat === 'number' ? bat <= 15 : v('alarm_battery') === true) warn.push('Batterij bijna leeg' + (typeof bat === 'number' ? ' (' + Math.round(bat) + '%)' : ''));
  if (d.warningMessage) warn.push(line(d.warningMessage));
  // Een deur die dicht blijft meldt dagen niets. Alleen meters horen regelmatig iets door te geven.
  const t = x => Date.parse(x) || 0, seen = t(d.lastSeenAt) || (caps.some(([k]) => METER.test(k)) ? Math.max(0, ...caps.map(([, c]) => t(c.lastUpdated))) : 0);
  if (seen && now - seen > 3 * DAY) warn.push('Al ' + ago(now - seen) + ' niets van gehoord');
  const read = caps.filter(([k, c]) => c.getable !== false && !/^button/.test(k)); if (read.length && read.every(([, c]) => c.value == null)) warn.push('Geeft geen waarden door');
  return bad.length ? { level: 'fout', text: [...bad, ...warn].join('. ') } : warn.length ? { level: 'let', text: warn.join('. ') } : { level: 'ok', text: '' };
}

function checkFlow(f, { devices, down, used }) {
  const ids = [...new Set([...JSON.stringify([f.trigger, f.conditions, f.actions, f.cards]).matchAll(/homey:device:([0-9a-f-]{36})/g)].map(m => m[1]))];
  const gone = ids.filter(i => !devices[i]), off = ids.filter(i => down.has(i)).map(i => devices[i].name);
  if (f.broken === true || gone.length) return { level: 'fout', text: gone.length ? 'Gebruikt een apparaat dat niet meer bestaat' : 'Een kaart in deze flow werkt niet meer' };
  if (f.enabled === false) return { level: used.has(f.id) ? 'fout' : 'let', text: 'Staat uitgeschakeld' };
  if (off.length) return { level: 'let', text: 'Hangt af van ' + off.join(', ') + ', en dat reageert niet' };
  return { level: 'ok', text: '' };
}

// Oordeel per wifipunt: het zwakste van de twee signalen telt.
function checkWifi(w) {
  if (!w.up) return { level: 'fout', text: 'Niet verbonden', signal: 'Weg' };
  const s = [['5 GHz', w.s5], ['2,4 GHz', w.s2]].filter(x => x[1]), text = s.map(([b, v]) => b + ' ' + v.toLowerCase()).join(', ');
  if (/hoofdpunt/.test(w.link || '')) return { level: 'ok', text: 'Hangt aan je modem', signal: 'Hoofdpunt' };
  if (s.some(x => x[1] === 'Zwak')) return { level: 'let', text: text + '. Zet dit punt dichter bij een ander punt of sluit het aan met een kabel', signal: s.every(x => x[1] === 'Zwak') ? 'Zwak' : 'Matig' };
  if (/kabel/.test(w.link || '')) return { level: 'ok', text: 'Verbonden met kabel', signal: 'Kabel' };
  return s.length ? { level: 'ok', text, signal: s.every(x => x[1] === 'Sterk') ? 'Sterk' : 'Goed' } : { level: 'let', text: 'Geeft geen signaal door', signal: 'Onbekend' };
}

async function diagnose(api, cfg, { links = [], wifi = () => [], progress = () => {}, now = Date.now(), waitMs = 10000, slowMs = 4000, lampTest = true } = {}) {
  const items = [], add = (kind, name, r, id = name) => items.push({ key: kind + ':' + id, kind, name: String(name || 'Zonder naam').slice(0, 80), ...r });
  const t0 = Date.now(), devices = await limit(api.devices.getDevices({ $cache: false }), 30000), took = Date.now() - t0;
  add('Koppeling', 'Homey', took > slowMs ? { level: 'let', text: 'Antwoordt traag (' + Math.round(took / 1000) + ' s)' } : { level: 'ok', text: '' });
  const lamps = Object.values(cfg.lights).map(l => l.id), tv = new Set(Object.values(cfg.switches).filter(s => s.icon === 'tv').map(s => s.id)), res = new Map(), test = new Map();
  for (const d of Object.values(devices)) res.set(d.id, checkDevice(d, { now, tv }));

  const todo = !lampTest ? [] : lamps.filter(i => devices[i] && devices[i].available !== false && typeof devices[i].capabilitiesObj?.onoff?.value === 'boolean'), total = todo.length; let done = 0, tested = 0; progress(0, total);
  const worker = async () => { for (let id; (id = todo.shift());) {
    try { // vlak voor het sturen opnieuw lezen, zodat een lamp die net bediend werd niet terugspringt
      const d = await limit(api.devices.getDevice({ id, $cache: false }), waitMs), value = d.capabilitiesObj?.onoff?.value;
      if (typeof value === 'boolean') { const s2 = Date.now(); await limit(api.devices.setCapabilityValue({ deviceId: id, capabilityId: 'onoff', value }), waitMs); tested++; const ms = Date.now() - s2; if (ms > slowMs) test.set(id, { level: 'let', text: 'Reageert traag (' + Math.round(ms / 1000) + ' s)' }); }
    } catch (e) { test.set(id, { level: 'fout', text: 'Lampentest mislukt: ' + line(e) }); }
    progress(++done, total);
  } };
  await Promise.all([worker(), worker(), worker()]);
  for (const [id, r] of test) { const o = res.get(id); res.set(id, { level: r.level === 'fout' || o.level === 'fout' ? 'fout' : 'let', text: [r.text, o.text].filter(Boolean).join('. ') }); }
  const points = wifi(Object.values(devices)), isPoint = new Set(points.map(w => w.id));
  for (const w of points) add('Wifi', w.name, checkWifi(w), w.id);
  for (const d of Object.values(devices)) if (!isPoint.has(d.id)) add('Apparaat', d.name, res.get(d.id), d.id);
  const named = ['lights', 'blinds', 'doors', 'switches', 'appliances', 'cars'].flatMap(k => Object.values(cfg[k]));
  for (const x of named) if (!devices[x.id]) add('Apparaat', x.name, { level: 'fout', text: 'Staat op het dashboard, maar niet meer in Homey' }, x.id);

  const down = new Set([...res].filter(([i, r]) => r.level === 'fout' && devices[i]).map(([i]) => i)), used = new Set([...Object.values(cfg.flows), ...Object.values(cfg.alarmFlows)]);
  const get = async (kind, what, f) => { try { return Object.values(await limit(f(), 20000)); } catch (e) { add(kind, what, { level: 'let', text: scope(e) ? 'Niet nagekeken: de Homey-sleutel mag dit niet bekijken' : 'Niet nagekeken: ' + line(e) }); return null; } };
  const [plain, adv, apps] = await Promise.all([get('Flow', 'Gewone flows', () => api.flow.getFlows({ $cache: false })), get('Flow', 'Advanced flows', () => api.flow.getAdvancedFlows({ $cache: false })), get('App', 'Homey-apps', () => api.apps.getApps({ $cache: false }))]);
  for (const f of [...plain || [], ...adv || []]) add('Flow', f.name, checkFlow(f, { devices, down, used }), f.id);
  if (plain && adv) { const have = new Set([...plain, ...adv].map(f => f.id)); for (const [k, id] of [...Object.entries(cfg.flows), ...Object.entries(cfg.alarmFlows).map(([k, v]) => ['alarm ' + k, v])]) if (!have.has(id)) add('Flow', 'Knop ' + k, { level: 'fout', text: 'De flow achter deze knop bestaat niet meer' }); }
  for (const a of apps || []) add('App', a.name, a.crashed || a.state === 'crashed' ? { level: 'fout', text: 'Gecrasht. Herstart de app in Homey' } : a.enabled === false ? { level: 'let', text: 'Staat uitgeschakeld' } : { level: 'ok', text: '' }, a.id || a.name);
  for (const [name, ok, text] of links) add('Koppeling', name, { level: ok ? 'ok' : 'let', text: ok ? '' : text });

  const values = Object.values(devices).reduce((n, d) => n + Object.keys(d.capabilitiesObj || {}).length, 0), rank = { fout: 0, let: 1, ok: 2 };
  items.sort((a, b) => rank[a.level] - rank[b.level] || a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name, 'nl'));
  return { at: Date.now(), lampTest, values, tested, items };
}
module.exports = { diagnose, checkWifi, checkDevice, checkFlow };
