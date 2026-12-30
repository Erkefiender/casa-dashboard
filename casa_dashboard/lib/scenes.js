'use strict';
// Sfeerknoppen: bewaart hoe lampen, gordijnen en muziek nu staan en zet dat later weer terug. Blijft staan na een update.
const fs = require('node:fs'), path = require('node:path');
const SCENES = [['film', 'Film', 'film'], ['eten', 'Eten', 'eat'], ['kinderen', 'Kinderen naar bed', 'bear']];
const IDS = new Set(SCENES.map(s => s[0])), LIGHT = ['dim', 'light_mode', 'light_hue', 'light_saturation', 'light_temperature'];
class Scenes {
  constructor(dir) { this.file = path.join(dir, 'sferen.json'); this.data = {};
    try { const d = JSON.parse(fs.readFileSync(this.file, 'utf8')); for (const id of IDS) if (d?.[id] && typeof d[id].lights === 'object' && typeof d[id].blinds === 'object' && Array.isArray(d[id].rooms)) this.data[id] = d[id]; }
    catch (e) { if (e.code !== 'ENOENT') { console.error('Sfeerknoppen zijn onleesbaar, ik bewaar een kopie:', e.message); try { fs.copyFileSync(this.file, this.file + '.kapot'); } catch { /* geen kopie mogelijk */ } } } }
  save(next) { const tmp = this.file + '.tmp'; fs.mkdirSync(path.dirname(this.file), { recursive: true }); fs.writeFileSync(tmp, JSON.stringify(next, null, 1)); fs.renameSync(tmp, this.file); this.data = next; }
  // Neemt de huidige stand over. val(id, cap) geeft de laatste waarde, ok(id) of het apparaat bereikbaar is.
  capture(cfg, { id, rooms, blinds, music }, { val, ok }) {
    const pick = set => Object.entries(cfg[set]).filter(([, d]) => rooms.includes(d.room) && ok(d.id)), s = { rooms, lights: {}, blinds: {}, music };
    for (const [k, l] of pick('lights')) { const on = !!val(l.id, 'onoff'), o = s.lights[k] = { on }; if (on) for (const c of LIGHT) { const v = val(l.id, c); if (v != null) o[c] = v; } }
    if (blinds) for (const [k, b] of pick('blinds')) { const v = val(b.id, 'windowcoverings_set'); if (v != null) s.blinds[k] = v; }
    if (music.id) s.volume = val(cfg.sonos, 'volume_set');
    this.save({ ...this.data, [id]: s });
  }
  clear(id) { const { [id]: _, ...rest } = this.data; this.save(rest); }
  list() { return SCENES.map(([id, name, icon]) => { const s = this.data[id]; return { id, name, icon, set: !!s, rooms: s?.rooms || [], lights: Object.keys(s?.lights || {}).length, on: Object.values(s?.lights || {}).filter(l => l.on).length, blinds: Object.keys(s?.blinds || {}).length, music: s?.music || { do: 'geen' } }; }); }
}
module.exports = { Scenes, IDS };
