'use strict';
// Onthoudt de afgevinkte moestuintaken en eigen taken, ook na een update of herstart.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
class Garden {
  constructor(dir, plan) { this.plan = plan; this.ids = new Set(plan.tasks.map(t => t[0])); this.file = path.join(dir, 'moestuin-vinkjes.json'); this.data = { done: {}, own: [] };
    try { const d = JSON.parse(fs.readFileSync(this.file, 'utf8')); if (d && typeof d.done === 'object' && Array.isArray(d.own)) this.data = { done: d.done, own: d.own }; }
    catch (e) { if (e.code !== 'ENOENT') { console.error('Moestuinlijst is onleesbaar, ik bewaar een kopie:', e.message); try { fs.copyFileSync(this.file, this.file + '.kapot'); } catch { /* geen kopie mogelijk */ } } } }
  save(next) { const tmp = this.file + '.tmp'; fs.mkdirSync(path.dirname(this.file), { recursive: true }); fs.writeFileSync(tmp, JSON.stringify(next, null, 1)); fs.renameSync(tmp, this.file); this.data = next; }
  // geeft false bij een ongeldige opdracht
  command(c) {
    const next = structuredClone(this.data);
    if (c.do === 'check') { if (typeof c.done !== 'boolean' || typeof c.id !== 'string' || !(this.ids.has(c.id) || next.own.some(o => o.id === c.id))) return false; if (c.done) next.done[c.id] = Date.now(); else delete next.done[c.id]; }
    else if (c.do === 'add') { const text = typeof c.text === 'string' ? c.text.trim() : ''; if (!Number.isInteger(c.month) || c.month < 1 || c.month > 12 || !text || text.length > 120 || next.own.length >= 200) return false; next.own.push({ id: 'e-' + crypto.randomUUID(), month: c.month, text }); }
    else if (c.do === 'remove') { const i = next.own.findIndex(o => o.id === c.id); if (i < 0) return false; next.own.splice(i, 1); delete next.done[c.id]; }
    else return false;
    this.save(next); return true;
  }
}
module.exports = { Garden };
