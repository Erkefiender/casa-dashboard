'use strict';
// Leest afspraken uit iCloud (alleen lezen) en zet ze per dag klaar.
const ICAL = require('ical.js'), { createDAVClient } = require('tsdav');
const p2 = n => String(n).padStart(2, '0'), key = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`, hm = d => `${p2(d.getHours())}:${p2(d.getMinutes())}`;
const midnight = (d, add = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + add);

function occurrences(ics, from, to) {
  const root = new ICAL.Component(ICAL.parse(ics)), out = [];
  for (const z of root.getAllSubcomponents('vtimezone')) { const id = z.getFirstPropertyValue('tzid'); if (id && !ICAL.TimezoneService.has(id)) ICAL.TimezoneService.register(z); }
  const all = root.getAllSubcomponents('vevent').map(c => new ICAL.Event(c)), masters = all.filter(e => !e.isRecurrenceException()), loose = all.filter(e => e.isRecurrenceException());
  const add = (ev, s, e) => { if (String(ev.component.getFirstPropertyValue('status') || '').toUpperCase() === 'CANCELLED') return;
    const start = s.toJSDate(), end = e ? e.toJSDate() : start; if (start < to && (end > from || (+end === +start && start >= from))) out.push({ start, end, allDay: s.isDate, title: ev.summary || 'Zonder titel', loc: ev.location || '' }); };
  for (const m of masters) {
    if (!m.isRecurring()) { add(m, m.startDate, m.endDate); continue; }
    for (const x of loose) if (x.uid === m.uid) m.relateException(x);
    const it = m.iterator(); let t, n = 0;
    while ((t = it.next()) && n++ < 20000) { const d = m.getOccurrenceDetails(t); if (t.toJSDate() >= to) break; add(d.item, d.startDate, d.endDate); }
    // een afspraak die van later naar deze week is verplaatst, zit niet in de lus hierboven
    for (const x of loose) if (x.uid === m.uid && x.recurrenceId.toJSDate() >= to) add(x, x.startDate, x.endDate);
  }
  for (const x of loose) if (!masters.some(m => m.uid === x.uid)) add(x, x.startDate, x.endDate);
  return out;
}

function toDays(events, now = new Date(), count = 7) {
  return Array.from({ length: count }, (_, i) => { const a = midnight(now, i), b = midnight(now, i + 1);
    const items = events.filter(e => e.start < b && (e.end > a || (+e.end === +e.start && e.start >= a))).map(e => { const full = e.allDay || (e.start <= a && e.end >= b);
      return { t: full ? 'hele dag' : e.start < a ? 'tot ' + hm(e.end) : hm(e.start), until: full || e.start < a || +e.end === +e.start || e.end > b ? '' : hm(e.end), end: Math.min(+e.end === +e.start ? +e.end + 1800000 : +e.end, +b), title: e.title, loc: e.loc, cal: e.cal, color: e.color, sort: full ? 0 : Math.max(+e.start, +a) }; });
    return { date: key(a), items: items.sort((x, y) => x.sort - y.sort || x.title.localeCompare(y.title, 'nl')).map(({ sort, ...x }) => x) }; });
}

class Agenda {
  constructor({ user, password, hide = '', serverUrl = 'https://caldav.icloud.com' }) { Object.assign(this, { user, password, serverUrl, hide: hide.split(',').map(s => s.trim().toLowerCase()).filter(Boolean) }); }
  async calendars() {
    this.client ||= await createDAVClient({ serverUrl: this.serverUrl, credentials: { username: this.user, password: this.password }, authMethod: 'Basic', defaultAccountType: 'caldav' });
    const name = c => typeof c.displayName === 'string' ? c.displayName : 'Agenda';
    return (await this.client.fetchCalendars()).filter(c => !c.components || c.components.includes('VEVENT')).map(c => ({ dav: c, name: name(c), color: /^#[0-9a-f]{6}/i.test(c.calendarColor || '') ? c.calendarColor.slice(0, 7) : '#7fd6d0', hidden: this.hide.includes(name(c).toLowerCase()) }));
  }
  async load(now = new Date()) {
    try {
      const from = midnight(now), to = midnight(now, 7), events = [];
      for (const c of (await this.calendars()).filter(c => !c.hidden)) {
        const objs = await this.client.fetchCalendarObjects({ calendar: c.dav, timeRange: { start: from.toISOString(), end: to.toISOString() } });
        for (const o of objs) { if (!o.data) continue; try { for (const e of occurrences(o.data, from, to)) events.push({ ...e, cal: c.name, color: c.color }); } catch { /* een onleesbare afspraak houdt de rest niet tegen */ } }
      }
      return toDays(events, now);
    } catch (e) { this.client = null; throw e; }
  }
}
const explain = e => /invalid credentials|401|unauthor|cannot find principalUrl|cannot find homeUrl/i.test(e.message) ? 'iCloud weigert de aanmelding, kijk het adres en app-wachtwoord na' : e.message;
module.exports = { Agenda, occurrences, toDays, explain };
