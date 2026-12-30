'use strict';
// Huismeldingen. Krijgt telkens de laatste standen en onthoudt wat al gezien is.
const MIN = 60000, p2 = n => String(n).padStart(2, '0'), day = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const nothing = s => typeof s !== 'string' || !s.trim() || /^(geen|none|niets|null|undefined|-|n\.?v\.?t\.?)\b/i.test(s.trim());
// de afvalkalender stuurt een hele zin: "Papier wordt Morgen opgehaald."
const wasteName = s => s.trim().replace(/\s+(wordt|worden)\s+(vandaag|morgen)\s+opgehaald\.?$/i, '');

class Notices {
  constructor(cfg) { this.cfg = cfg; this.run = {}; this.finished = {}; this.openSince = {}; this.downSince = {}; this.seen = new Map(); this.waste = {}; }
  dismiss(id, now = Date.now()) { this.seen.set(id, now); }
  // val(id, cap) geeft de laatste stand, batteries is [[naam, procent]]
  update({ val, batteries, wifi = [] }, now = Date.now()) {
    const out = [], c = this.cfg, clock = new Date(now), h = clock.getHours();
    for (const [k, a] of Object.entries(c.appliances)) { // klaar = minstens 2 min gedraaid en daarna lang genoeg stil
      const w = val(a.id, 'measure_power'), r = this.run[k] ||= {}; if (w == null) continue;
      if (w > 10) { r.quiet = null; r.since ??= now; if (now - r.since >= 2 * MIN) { r.busy = true; delete this.finished[k]; } }
      else if (r.busy) { r.quiet ??= now; if (now - r.quiet >= (a.quietMin || 5) * MIN) { this.finished[k] = now; this.run[k] = {}; } }
      else r.since = null;
      const f = this.finished[k]; if (f && now - f < 12 * 60 * MIN) out.push({ id: `${k}-${f}`, icon: a.icon, text: a.name + ' is klaar' });
    }
    for (const [k, d] of Object.entries(c.doors)) if (d.alert) { if (val(d.id, 'alarm_contact') === true) { this.openSince[k] ??= now; if (now - this.openSince[k] >= 2 * MIN) out.unshift({ id: k, icon: d.icon || 'dooropen', text: d.name + ' staat open', urgent: true }); } else delete this.openSince[k]; }
    for (const w of wifi) if (w.up) delete this.downSince[w.id]; else { const t = this.downSince[w.id] ??= now; if (now - t >= 5 * MIN) out.push({ id: `wifi-${w.id}-${t}`, icon: 'wifi', text: 'Wifi valt weg: ' + w.name }); }
    if (h >= 16 && !nothing(this.waste.tomorrow)) out.push({ id: 'afval-m-' + day(clock), icon: 'trash', text: 'Morgen buiten: ' + wasteName(this.waste.tomorrow) });
    if (h < 9 && !nothing(this.waste.today)) out.push({ id: 'afval-v-' + day(clock), icon: 'trash', text: 'Vandaag opgehaald: ' + wasteName(this.waste.today) });
    const low = batteries.filter(([, p]) => typeof p === 'number' && p <= 15).sort((a, b) => a[1] - b[1]);
    if (low.length) out.push({ id: 'bat-' + low.map(l => l[0]).sort().join('|'), icon: 'bolt', text: low.length === 1 ? `Batterij ${Math.round(low[0][1])}%: ${low[0][0]}` : `Batterij bijna leeg: ${low.map(l => l[0]).join(', ')}` });
    for (const [id, t] of this.seen) if (now - t > 7 * 24 * 60 * MIN) this.seen.delete(id);
    return out.filter(n => n.urgent || !this.seen.has(n.id));
  }
}
module.exports = { Notices, nothing };
