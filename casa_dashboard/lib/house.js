'use strict';
// Leest de beschrijving van het huis (huis.json) en de moestuinplanning. Die staan bewust buiten het programma.
const fs = require('node:fs'), path = require('node:path');
const DIR = process.env.HOUSE_DIR || path.join(__dirname, '..', 'huis'), UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const read = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { throw new Error(e.code === 'ENOENT' ? path.basename(f) + ' niet gevonden in ' + path.dirname(f) : path.basename(f) + ' is niet leesbaar: ' + e.message); } };
function loadHouse(dir = DIR) {
  const c = read(path.join(dir, 'huis.json')), bad = [];
  if (!Array.isArray(c.rooms) || !c.rooms.length) bad.push('rooms');
  for (const g of ['lights', 'blinds', 'doors', 'switches', 'appliances', 'cars']) { c[g] ??= {}; for (const [k, d] of Object.entries(c[g])) if (!UUID.test(d?.id) || !d.name) bad.push(`${g}.${k}`); }
  c.cams ??= []; for (const x of c.cams) if (!/^[a-z0-9-]+$/.test(x.id) || !UUID.test(x.device)) bad.push('cams.' + x.id);
  for (const k of ['heating', 'sonos', 'vacuum', 'wallbox', 'energy', 'smoke', 'alarm', 'doorbell']) if (!UUID.test(c[k])) bad.push(k);
  for (const k of ['flows.opstaan', 'flows.slapen', 'flows.bad', 'alarmFlows.uit', 'alarmFlows.avond', 'alarmFlows.weg']) { const [a, b] = k.split('.'); if (!UUID.test(c[a]?.[b])) bad.push(k); }
  if (bad.length) throw new Error('huis.json is niet volledig, controleer: ' + bad.join(', '));
  return c;
}
// Zonder planning blijft het tabblad Moestuin gewoon weg.
function loadPlan(dir = DIR) {
  const f = path.join(dir, 'moestuinplan.json'); if (!fs.existsSync(f)) return null;
  try { const p = read(f); if (!Number.isInteger(p.year) || !['months', 'beds', 'greenhouse', 'switches', 'extra', 'start', 'crops', 'tasks'].every(k => Array.isArray(p[k])) || p.months.length !== 12) throw new Error('moestuinplan.json is niet volledig'); return p; }
  catch (e) { console.error('Moestuin wordt overgeslagen:', e.message); return null; }
}
module.exports = { DIR, loadHouse, loadPlan };
