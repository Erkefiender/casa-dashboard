'use strict';
// Geheugen van de diagnose: wat normaal is, welke storingen al bekend zijn en hoe vaak toestellen wegvielen. Blijft staan na een update.
const fs = require('node:fs'), path = require('node:path');
const MIN = 60000, KEEP = 30 * 24 * 60 * MIN, AT = 10; // elke dag vanaf 10 uur
const p2 = n => String(n).padStart(2, '0'), day = t => { const d = new Date(t); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
// Getallen tellen niet mee: "al 4 dagen" en "al 5 dagen" is dezelfde melding. Een andere oorzaak is wel een nieuwe.
const sig = x => x.level + '|' + x.text.replace(/\d+/g, '#');
const obj = v => v && typeof v === 'object' && !Array.isArray(v);

class Health {
  constructor(dir = null, now = Date.now()) {
    this.file = dir && path.join(dir, 'diagnose.json'); this.data = { since: now, day: '', normal: {}, known: null, alerts: [], drops: {}, last: null }; this.up = new Map(); this.wait = now + 5 * MIN; this.savedAt = 0;
    if (this.file) try { const d = JSON.parse(fs.readFileSync(this.file, 'utf8')); if (!obj(d) || !obj(d.normal) || !obj(d.drops) || !Array.isArray(d.alerts) || !(d.known === null || Array.isArray(d.known)) || !(d.last === null || Array.isArray(d.last?.items))) throw new Error('onverwachte inhoud'); Object.assign(this.data, d); }
    catch (e) { if (e.code !== 'ENOENT') { console.error('Diagnosegeheugen is onleesbaar, ik bewaar een kopie:', e.message); try { fs.copyFileSync(this.file, this.file + '.kapot'); } catch { /* geen kopie mogelijk */ } } }
  }
  save(now = Date.now()) {
    this.dirty = false; this.savedAt = now; if (!this.file) return;
    try { const tmp = this.file + '.tmp'; fs.mkdirSync(path.dirname(this.file), { recursive: true }); fs.writeFileSync(tmp, JSON.stringify(this.data)); fs.renameSync(tmp, this.file); }
    catch (e) { if (!this.warned) { this.warned = true; console.error('Diagnosegeheugen niet bewaard:', e.message); } }
  }
  isNormal(x) { return x.level !== 'ok' && Object.hasOwn(this.data.normal, x.key) && this.data.normal[x.key] === sig(x); }
  // geeft false als deze melding niet in het laatste resultaat staat
  mark(key, on) { const x = this.data.last?.items.find(i => i.key === key && i.level !== 'ok'); if (!x) return false; if (on) { this.data.normal[key] = sig(x); this.data.alerts = this.data.alerts.filter(a => a.key !== key); } else delete this.data.normal[key]; this.save(); return true; }

  // Krijgt bij elke ronde alle apparaten. Een toestel telt als weggevallen als het eerst werkte en minstens 1 minuut weg is.
  track(devices, skip, now = Date.now()) {
    const fell = [];
    for (const d of devices) {
      const s = this.up.get(d.id), on = d.available !== false;
      if (on) { this.up.set(d.id, { on: true }); if (s && !s.on) this.data.alerts = this.data.alerts.filter(a => !(a.key === 'Apparaat:' + d.id && a.offline)); }
      else if (s?.on) this.up.set(d.id, { on: false, t: now });
      else if (s?.t && now - s.t >= MIN) { if (!skip.has(d.id)) fell.push([d, s.t]); s.t = null; }
    }
    if (fell.length > 3 && fell.length > devices.length / 2) return; // Homey zelf herstartte
    for (const [d, t] of fell) { const o = Object.hasOwn(this.data.drops, d.id) ? this.data.drops[d.id] : this.data.drops[d.id] = { name: '', times: [] }; o.name = String(d.name).slice(0, 80); o.times = [...o.times.filter(x => now - x < KEEP), t].slice(-500); this.dirty = true; }
  }
  history(now = Date.now()) {
    const list = Object.values(this.data.drops).map(o => { const t = o.times.filter(x => now - x < KEEP); return { name: o.name, n: t.length, last: t.at(-1) }; }).filter(o => o.n).sort((a, b) => b.n - a.n || b.last - a.last);
    return { since: Math.max(this.data.since, now - KEEP), list: list.slice(0, 8) };
  }

  due(now = Date.now()) { return now >= this.wait && new Date(now).getHours() >= AT && this.data.day !== day(now); }
  postpone(min, now = Date.now()) { this.wait = now + min * MIN; }
  // Verwerkt een resultaat. Bij de dagelijkse controle kijken we na 10 minuten opnieuw voor we iets nieuws melden.
  done(diag, { auto }, now = Date.now()) {
    const d = this.data, bad = diag.items.filter(x => x.level === 'fout' && x.kind !== 'Wifi' && !this.isNormal(x)), keys = bad.map(x => x.key); // wifi heeft een eigen melding
    d.last = diag;
    if (auto) {
      const fresh = d.known ? bad.filter(x => !d.known.includes(x.key)) : [];
      if (fresh.length && !this.again) { this.again = true; this.postpone(10, now); this.save(now); return; }
      this.again = false; d.day = day(now);
      d.alerts = [...d.alerts.filter(a => keys.includes(a.key)), ...fresh.map(x => ({ key: x.key, name: x.name, kind: x.kind, offline: /^Niet bereikbaar/.test(x.text), at: now }))];
    } else { this.again = false; d.alerts = []; } // wie zelf kijkt, heeft het gezien
    d.known = keys; this.save(now);
  }
  notice() {
    const a = this.data.alerts; if (!a.length) return null;
    return { id: 'diag-' + Math.max(...a.map(x => x.at)), icon: 'pulse', text: a.length === 1 ? 'Nieuwe storing: ' + a[0].name : a.length + ' nieuwe storingen, kijk bij Diagnose' };
  }
  dismiss(id) { if (this.notice()?.id !== id) return false; this.data.alerts = []; this.save(); return true; }
  flush(now = Date.now()) { if (this.dirty && now - this.savedAt >= 10 * MIN) this.save(now); }
  view(diag, now = Date.now()) { return { ...(diag || {}), ...(diag?.items ? { items: diag.items.map(x => this.isNormal(x) ? { ...x, normal: true } : x) } : {}), history: this.history(now) }; }
}
module.exports = { Health };
