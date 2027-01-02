'use strict';
// Verbinding met Homey: waarden ophalen, wijzigingen volgen en opdrachten uitvoeren.
const { EventEmitter } = require('node:events');
const HomeyAPI = require('homey-api/lib/HomeyAPI/HomeyAPI');
const S = require('./state'), { explain } = require('./agenda'), { Notices } = require('./notices'), { wifi, isDeco } = require('./wifi'), { IDS } = require('./scenes'), { meteo, place } = require('./meteo'), { diagnose } = require('./diagnose'), { Health } = require('./health');

class Refused extends Error {}
const need = (ok, msg = 'Ongeldige opdracht') => { if (!ok) throw new Refused(msg); };
const own = (o, k) => typeof k === 'string' && Object.hasOwn(o, k) ? o[k] : null;
const num = (v, a, b) => { need(typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b); return v; };

const powerLog = (api, dev) => { const uri = 'homey:device:' + dev, get = id => api.insights.getLogEntries({ uri, id, resolution: 'last24Hours' }); return get(uri + ':energy_power').catch(() => get('energy_power')); };

const favCard = dev => `homey:device:${dev}:cloud_play_sonos_favorite`;
class House extends EventEmitter {
  constructor(cfg, { address, token, pollMs = 30000, retryMs = 10000, bellMs = 2000, agenda = null, garden = null, scenes = null, health = new Health(), prices = {}, meteoUrl }) {
    super(); Object.assign(this, { cfg, address, token, pollMs, retryMs, bellMs, garden, scenes, health, prices, meteoUrl }); this.diag = health.data.last;
    this.tvs = new Set(Object.values(cfg.switches).filter(s => s.icon === 'tv').map(s => s.id)); // een tv die uit staat is niet weggevallen
    this.notices = new Notices(cfg);
    this.agenda = agenda; this.days = []; this.favs = []; this.agendaNote = agenda ? 'Agenda wordt geladen' : '';
    this.devices = new Map(); this.values = new Map(); this.watched = new Map();
    this.online = false; this.weather = { now: '', icon: 'cloud', hours: [], days: [] }; this.power = { start: 0, v: [] }; this.camStamp = Date.now(); this.timers = [];
    this.ids = new Set(JSON.stringify(cfg).match(/[0-9a-f]{8}-[0-9a-f-]{27}/g));
    for (const f of [...Object.values(cfg.flows), ...Object.values(cfg.alarmFlows)]) this.ids.delete(f);
    this.ids.delete(cfg.doorbell);
    // batterijen van sensoren, camera's en gordijnen; auto's en de robot laden zelf
    const skip = new Set([cfg.vacuum, cfg.sonos, ...Object.values(cfg.cars).map(c => c.id)]), names = new Map([...Object.values(cfg.doors), ...Object.values(cfg.blinds)].map(x => [x.id, x.name]));
    for (const c of cfg.cams) names.set(c.device, 'camera ' + (c.room ? cfg.rooms.find(r => r.id === c.room).name : c.name));
    this.batteries = () => [...this.ids].filter(i => !skip.has(i)).map(i => [names.get(i) || this.devices.get(i)?.name || '', this.val(i, 'measure_battery')]);
  }
  val(id, cap) { return this.values.get(id)?.[cap] ?? null; }
  wifi() { return wifi([...this.devices.values()], (i, c) => this.val(i, c)); }
  state() { const decos = this.wifi(); return { diag: this.health.view(this.diag), ...S.build(this.cfg, { val: (i, c) => this.val(i, c), has: (i, c) => !!this.devices.get(i)?.capabilitiesObj?.[c], ok: i => this.devices.has(i) && this.devices.get(i).available !== false, online: this.online, prices: this.prices, weather: this.weather, power: this.power, camStamp: this.camStamp, agenda: this.days, agendaNote: this.agendaNote, garden: this.garden?.data, scenes: this.scenes?.list() || [], notices: this.online ? this.withDiag(this.notices.update({ val: (i, c) => this.val(i, c), batteries: this.batteries(), wifi: decos })) : [], wifi: decos, favorites: this.favs.map(({ id, name, image }) => ({ id: String(id), name, image: /^https:\/\//.test(image || '') ? image : '' })) }) }; }
  // Loopt op de achtergrond; de schermen volgen de voortgang via de gewone updates.
  withDiag(l) { const n = this.health.notice(); return n ? [...l.filter(x => x.urgent), n, ...l.filter(x => !x.urgent)] : l; }
  // De dagelijkse controle (auto) laat het scherm met rust en slaat de lampentest over.
  async runDiagnose(auto = false) {
    if (this.diagBusy) return; this.diagBusy = true;
    const old = this.diag; if (!auto) { this.diag = { busy: true, done: 0, total: 0 }; this.changed(); }
    const links = [['Directe updates', !!this.direct, 'Standen komen om de 10 seconden binnen in plaats van meteen'], ['Weer', !!this.meteoAt && Date.now() - this.meteoAt < 3600000, 'Geen recente voorspelling'], ['Sonos-favorieten', this.favs.length > 0, 'Geen favorieten opgehaald'], ['Afvalkalender', 'today' in this.notices.waste, 'Niet opgehaald'], ['Deurbel', this.bellOn !== undefined, 'Wordt niet gevolgd'], ...(this.agenda ? [['Agenda', !this.agendaNote, this.agendaNote]] : [])];
    try { const r = await diagnose(this.api, this.cfg, { lampTest: !auto, links, wifi: l => wifi(l, (i, c) => l.find(d => d.id === i)?.capabilitiesObj?.[c]?.value ?? null), progress: (done, total) => { if (!auto) { this.diag = { busy: true, done, total }; this.changed(); } } }); this.diag = r; this.health.done(r, { auto }); }
    catch (e) { console.error('Diagnose:', e.message.split('\n')[0]); if (auto) this.health.postpone(30); else this.diag = { ...(old?.items ? old : {}), busy: false, error: 'De diagnose is niet gelukt. Homey gaf geen antwoord.' }; }
    this.diagBusy = false; this.changed();
  }
  daily() { this.health.flush(); if (this.online && !this.diagBusy && this.health.due()) return this.runDiagnose(true); }
  changed() { if (this.pending) return; this.pending = setTimeout(() => { this.pending = null; this.emit('change'); }, 120); }

  async start() {
    await this.poll(); this.watchBell();
    this.slow(); this.loadAgenda();
    if (this.agenda) this.timers.push(setInterval(() => this.loadAgenda(), 300000));
    this.timers.push(setInterval(() => this.daily(), 60000), setInterval(() => this.slow(), 300000), setInterval(() => { this.camStamp = Date.now(); this.changed(); }, 60000));
  }
  stop() { this.stopped = true; clearTimeout(this.next); clearTimeout(this.bellT); clearTimeout(this.pending); this.timers.forEach(clearInterval); this.api?.destroy?.(); }
  async poll() {
    try {
      this.api ||= await HomeyAPI.createLocalAPI({ address: this.address, token: this.token });
      await this.refresh();
      if (!this.online) { this.online = true; console.log('Verbonden met Homey'); }
    } catch (e) { if (this.online || !this.warned) console.error('Homey niet bereikbaar:', e.message); this.warned = true; this.online = false; }
    this.changed();
    if (!this.stopped) this.next = setTimeout(() => this.poll(), this.online && this.direct ? this.pollMs : this.retryMs);
  }
  async refresh() {
    const all = await this.api.devices.getDevices({ $cache: false });
    for (const d of Object.values(all)) if (isDeco(d)) this.ids.add(d.id);
    this.health.track(Object.values(all), this.tvs);
    for (const id of this.ids) {
      const d = all[id]; if (!d) { this.devices.delete(id); continue; }
      this.devices.set(id, d);
      this.values.set(id, Object.fromEntries(Object.entries(d.capabilitiesObj || {}).map(([k, c]) => [k, c.value])));
      if (!this.watched.has(id)) { // meteen bericht bij elke wijziging; de poll is het vangnet
        this.watched.set(id, d);
        const onCap = ({ capabilityId, value }) => { const v = this.values.get(id); if (v) { v[capabilityId] = value; this.changed(); } };
        d.on('capability', onCap);
        d.connect().then(() => { this.direct = true; }, e => { d.off('capability', onCap); this.watched.delete(id); if (!this.told) { this.told = true; console.warn('Geen directe updates (' + e.message + '), ik haal de standen elke 10 seconden op'); } });
      }
    }
  }
  // Spotify-lijsten die in de Sonos-app als favoriet staan
  async loadFavorites() { const r = await this.api.flow.getFlowCardAutocomplete({ $cache: false, type: 'flowcardaction', id: favCard(this.cfg.sonos), name: 'favorite', query: '', args: {} }), l = Array.isArray(r) ? r : r?.results; if (Array.isArray(l)) this.favs = l.filter(f => f && f.id != null && typeof f.name === 'string'); }
  async watchBell() {
    if (this.stopped) return;
    if (this.online) try { const v = await this.api.logic.getVariable({ id: this.cfg.doorbell, $cache: false }), on = v.value === true; if (on && this.bellOn === false) this.emit('bell'); this.bellOn = on; }
      catch (e) { if (!this.bellWarned) { this.bellWarned = true; console.warn('Deurbel wordt niet gevolgd:', e.message.split('\n')[0]); } }
    if (!this.stopped) this.bellT = setTimeout(() => this.watchBell(), this.bellWarned && this.bellOn === undefined ? 60000 : this.bellMs);
  }
  async loadWaste() {
    const all = Object.values(await this.api.flowtoken.getFlowTokens({ $cache: false })), get = async k => { const t = all.find(x => String(x.id).endsWith('trash_collection_token_' + k)); if (!t) return null; const r = await this.api.flowtoken.getFlowTokenValue({ id: t.id, $cache: false }); return r && typeof r === 'object' ? r.value ?? null : r; };
    this.notices.waste = { today: await get('today'), tomorrow: await get('tomorrow') };
  }
  async loadAgenda() {
    if (!this.agenda || this.agendaBusy) return; this.agendaBusy = true;
    try { this.days = await this.agenda.load(); this.agendaNote = ''; this.agendaWarned = false; }
    catch (e) { if (!this.agendaWarned) console.error('Agenda:', explain(e)); this.agendaWarned = true; this.agendaNote = 'Agenda is niet bereikbaar'; }
    this.agendaBusy = false; this.changed();
  }
  // Lukt het even niet, dan blijft de vorige voorspelling staan.
  async loadMeteo() {
    if (this.meteoBusy || Date.now() - (this.meteoAt || 0) < 14 * 60000) return; this.meteoBusy = true;
    try { this.where ||= await place(this.api); this.weather = await meteo(...this.where, this.meteoUrl); this.meteoAt = Date.now(); this.meteoWarned = false; this.changed(); }
    catch (e) { if (!this.meteoWarned) { this.meteoWarned = true; console.warn('Weer niet opgehaald:', e.message.split('\n')[0]); } const h = this.weather.hours.filter(x => x[2] > Date.now()); this.weather = { ...this.weather, hours: h }; }
    this.meteoBusy = false;
  }
  async slow() {
    if (!this.online) return;
    const id = this.cfg.energy;
    const [w, h, p] = await Promise.allSettled([this.api.weather.getWeather(), this.api.weather.getWeatherHourly(), powerLog(this.api, id)]);
    if ((w.value || h.value) && !this.meteoAt) this.weather = S.weather(w.value, h.value);
    this.loadMeteo();
    const rows = p.value?.values || p.value?.entries;
    await this.loadFavorites().catch(e => { if (!this.favWarned) { this.favWarned = true; console.warn('Sonos-favorieten niet opgehaald:', e.message.split('\n')[0]); } });
    await this.loadWaste().catch(e => { if (!this.wasteWarned) { this.wasteWarned = true; console.warn('Afvalkalender niet opgehaald:', e.message.split('\n')[0]); } });
    if (rows?.length) this.power = { start: Date.parse(rows[0].t), v: rows.map(x => Math.round(x.v ?? 0)) };
    this.changed();
  }
  set(id, cap, value) { return this.api.devices.setCapabilityValue({ deviceId: id, capabilityId: cap, value }).then(() => { const v = this.values.get(id); if (v) v[cap] = value; }); }
  flow(id) { return this.api.flow.triggerFlow({ id }); }

  async light(id, c) {
    const has = k => !!this.devices.get(id)?.capabilitiesObj?.[k];
    if (c.color !== undefined) { need(/^#[0-9a-f]{6}$/i.test(c.color) && has('light_hue')); const { h, s } = S.hexToHs(c.color); if (has('light_mode')) await this.set(id, 'light_mode', 'color'); await this.set(id, 'light_hue', h); await this.set(id, 'light_saturation', s); return; }
    if (c.dim !== undefined) { num(c.dim, 0, 100); need(has('dim')); if (c.dim === 0) return this.set(id, 'onoff', false); if (!this.val(id, 'onoff')) await this.set(id, 'onoff', true); return this.set(id, 'dim', c.dim / 100); }
    need(typeof c.on === 'boolean'); return this.set(id, 'onoff', c.on);
  }
  async favorite(id) {
    const { cfg } = this, f = this.favs.find(x => String(x.id) === id); need(f, 'Deze favoriet bestaat niet meer');
    try {await this.api.flow.runFlowCardAction({ id: favCard(cfg.sonos), args: { favorite: f } }); } catch (e) { need(e.statusCode !== 401 && e.statusCode !== 403 && !/scope/i.test(e.message), 'De Homey-sleutel mist het recht "Flows" (volledig)'); throw e; }
  }
  async scene(c) {
    const { cfg, scenes } = this; need(scenes && typeof c.id === 'string' && IDS.has(c.id)); const ok = i => this.devices.has(i) && this.devices.get(i).available !== false;
    if (c.do === 'clear') return scenes.clear(c.id);
    if (c.do === 'save') {
      need(Array.isArray(c.rooms) && c.rooms.length > 0 && c.rooms.length <= 30 && c.rooms.every(r => cfg.rooms.some(x => x.id === r)), 'Kies minstens één kamer'); need(typeof c.blinds === 'boolean' && typeof c.music === 'string');
      const f = this.favs.find(x => String(x.id) === c.music); need(f || c.music === 'geen' || c.music === 'stop', 'Deze favoriet bestaat niet meer');
      return scenes.capture(cfg, { id: c.id, rooms: [...new Set(c.rooms)], blinds: c.blinds, music: f ? { do: 'speel', id: c.music, name: f.name } : { do: c.music } }, { val: (i, k) => this.val(i, k), ok });
    }
    need(c.do === 'run'); const s = scenes.data[c.id]; need(s, 'Stel deze sfeer eerst in');
    // per lamp na elkaar, lampen samen; wat intussen verwijderd of onbereikbaar is slaan we over
    const jobs = Object.entries(s.lights).map(([k, l]) => { const d = own(cfg.lights, k); if (!d || !ok(d.id)) return null; return (async () => {
      if (!l.on) return this.val(d.id, 'onoff') ? this.set(d.id, 'onoff', false) : null; if (!this.val(d.id, 'onoff')) await this.set(d.id, 'onoff', true);
      if (l.light_mode) await this.set(d.id, 'light_mode', l.light_mode);
      if (l.light_mode === 'temperature') { if (l.light_temperature != null) await this.set(d.id, 'light_temperature', l.light_temperature); } else for (const x of ['light_hue', 'light_saturation']) if (l[x] != null) await this.set(d.id, x, l[x]);
      if (l.dim != null) await this.set(d.id, 'dim', l.dim); })(); });
    jobs.push(...Object.entries(s.blinds).map(([k, v]) => { const b = own(cfg.blinds, k); return b && ok(b.id) ? this.set(b.id, 'windowcoverings_set', v) : null; }));
    if (s.music.do === 'stop') jobs.push(this.set(cfg.sonos, 'speaker_playing', false));
    if (s.music.do === 'speel') jobs.push((async () => { if (s.volume != null) await this.set(cfg.sonos, 'volume_set', s.volume); await this.favorite(s.music.id); })());
    const r = await Promise.allSettled(jobs.filter(Boolean)), bad = r.filter(x => x.status === 'rejected'); if (bad.length) { console.error('Sfeer ' + c.id + ':', bad.map(b => b.reason.message.split('\n')[0]).join('; ')); need(false, bad.length + ' van ' + r.length + ' toestellen reageerde niet'); }
  }
  // Alleen deze opdrachten bestaan; al de rest wordt geweigerd.
  async command(c) {
    need(c && typeof c === 'object');
    if (c.type === 'garden') { need(this.garden?.command(c)); this.changed(); return; } // werkt ook zonder Homey
    need(this.online, 'Geen verbinding met Homey');
    const { cfg } = this, many = async jobs => { const r = await Promise.allSettled(jobs); const bad = r.filter(x => x.status === 'rejected').length; if (bad) throw new Error(bad + ' van ' + r.length + ' apparaten reageerde niet'); };
    const lights = f => Object.values(cfg.lights).filter(f), blinds = f => Object.values(cfg.blinds).filter(f);
    // Altijd via de stand: deze gordijnen melden omhoog/omlaag en gesloten omgekeerd.
    const moveBlind = (b, pos) => this.set(b.id, 'windowcoverings_set', S.posToBlind(pos, b.zeroIsOpen));
    switch (c.type) {
      case 'light': { const l = own(cfg.lights, c.id); need(l); await this.light(l.id, c); break; }
      case 'lights': { need(typeof c.on === 'boolean' && (c.on === false || c.room)); await many(lights(l => (!c.room || l.room === c.room) && !!this.val(l.id, 'onoff') !== c.on && this.devices.get(l.id)?.available !== false).map(l => this.set(l.id, 'onoff', c.on))); break; }
      case 'blind': { const b = own(cfg.blinds, c.id); need(b); num(c.pos, 0, 100); await moveBlind(b, c.pos); break; }
      case 'blinds': { need(c.pos === 0 || c.pos === 100); await many(blinds(b => !c.room || b.room === c.room).map(b => moveBlind(b, c.pos))); break; }
      case 'switch': { const w = own(cfg.switches, c.id); need(w && typeof c.on === 'boolean'); await this.set(w.id, 'onoff', c.on); break; }
      case 'heat': { num(c.set, 15, 25); need(Number.isInteger(c.set)); await this.set(cfg.heating, 'target_temperature', c.set); break; }
      case 'sonos': { if (c.vol !== undefined) await this.set(cfg.sonos, 'volume_set', num(c.vol, 0, 100) / 100); else if (c.skip === 1 || c.skip === -1) await this.set(cfg.sonos, c.skip === 1 ? 'speaker_next' : 'speaker_prev', true); else { need(typeof c.playing === 'boolean'); await this.set(cfg.sonos, 'speaker_playing', c.playing); } break; }
      case 'dismiss': { need(typeof c.id === 'string' && c.id.length < 500); if (this.health.dismiss(c.id)) { this.changed(); return; } need(this.notices.update({ val: (i, k) => this.val(i, k), batteries: this.batteries() }).some(n => n.id === c.id && !n.urgent)); this.notices.dismiss(c.id); this.changed(); return; }
      case 'diagnose': { if (c.do === 'normal') { need(typeof c.key === 'string' && typeof c.on === 'boolean' && this.health.mark(c.key, c.on), 'Deze melding is er niet meer'); this.changed(); return; } need(c.do === undefined); need(!this.diagBusy, 'De diagnose loopt al'); this.runDiagnose(); return; }
      case 'scene': { await this.scene(c); break; }
      case 'favorite': { need(typeof c.id === 'string'); await this.favorite(c.id); break; }
      case 'car': { const k = own(cfg.cars, c.id); need(k); if (c.lock === true) await this.set(k.id, 'locked', true); else { need(typeof c.climate === 'boolean'); await this.set(k.id, k.climate, c.climate); } break; }
      case 'vac': { const v = { start: 'cleaning', stop: 'stopped', dock: 'docked' }, s = own(v, c.do); need(s); await this.set(cfg.vacuum, 'vacuumcleaner_state', s); break; }
      case 'flow': { const f = own(cfg.flows, c.id); need(f); await this.flow(f); break; }
      case 'alarm': { need(c.mode === 'weg' || c.mode === 'avond'); if (c.mode === 'weg') { const o = Object.values(cfg.doors).find(d => this.val(d.id, 'alarm_contact')); need(!o, o?.name + ' staat nog open'); } await this.flow(cfg.alarmFlows[c.mode]); break; }
      default: need(false);
    }
    this.changed(); setTimeout(() => this.online && !this.stopped && this.refresh().then(() => this.changed(), () => {}), 2500).unref();
  }
  disarm() { need(this.online, 'Geen verbinding met Homey'); return this.flow(this.cfg.alarmFlows.uit); }
  async camera(key) {
    const c = this.cfg.cams.find(x => x.id === key); if (!c || !this.online) return null;
    const img = this.devices.get(c.device)?.images?.find(i => i.id === 'main') || this.devices.get(c.device)?.images?.[0], o = img?.imageObj, path = o?.url || (o?.id && `/api/image/${o.id}`);
    if (!path?.startsWith('/')) return null;
    return fetch(this.address + path, { headers: { Authorization: 'Bearer ' + this.token }, signal: AbortSignal.timeout(20000) });
  }
}
module.exports = { House, Refused, powerLog };
