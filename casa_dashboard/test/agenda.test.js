'use strict';
process.env.TZ = 'Europe/Brussels';
const test = require('node:test'), assert = require('node:assert/strict'), { Agenda, explain } = require('../lib/agenda');
const TZ = `BEGIN:VTIMEZONE\r\nTZID:Europe/Brussels\r\nBEGIN:DAYLIGHT\r\nTZOFFSETFROM:+0100\r\nTZOFFSETTO:+0200\r\nTZNAME:CEST\r\nDTSTART:19810329T020000\r\nRRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU\r\nEND:DAYLIGHT\r\nBEGIN:STANDARD\r\nTZOFFSETFROM:+0200\r\nTZOFFSETTO:+0100\r\nTZNAME:CET\r\nDTSTART:19961027T030000\r\nRRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU\r\nEND:STANDARD\r\nEND:VTIMEZONE\r\n`;
const ics = (...ev) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${TZ}${ev.map((e, i) => `BEGIN:VEVENT\r\nUID:u\r\n${e.join('\r\n')}\r\nEND:VEVENT\r\n`).join('')}END:VCALENDAR\r\n`;
const B = ';TZID=Europe/Brussels:', now = new Date(2026, 11, 30, 9, 0);
const files = { gezin: {
  a: ics([`DTSTART${B}20261230T193000`, `DTEND${B}20261230T220000`, 'SUMMARY:Eten <b>oma</b>', 'LOCATION:Gent']),
  b: ics(['DTSTART:20261231T130000Z', 'DTEND:20261231T140000Z', 'SUMMARY:UTC']),
  c: ics(['DTSTART;VALUE=DATE:20261231', 'DTEND;VALUE=DATE:20270102', 'SUMMARY:Weg']),
  d: ics([`DTSTART${B}20260902T140000`, `DTEND${B}20260902T150000`, 'RRULE:FREQ=WEEKLY', `EXDATE${B}20261223T140000`, 'SUMMARY:Zwemles'], [`RECURRENCE-ID${B}20261230T140000`, `DTSTART${B}20261230T160000`, `DTEND${B}20261230T170000`, 'SUMMARY:Zwemles later']),
  e: ics([`DTSTART${B}20261230T220000`, `DTEND${B}20261231T010000`, 'SUMMARY:Nacht']),
  f: ics([`DTSTART${B}20261230T100000`, `DTEND${B}20261230T110000`, 'STATUS:CANCELLED', 'SUMMARY:Afgelast']), g: 'kapot' },
  werk: { x: ics(['DTSTART:20261230T080000Z', 'DTEND:20261230T090000Z', 'SUMMARY:Vergadering']) } };
const srv = require('./fake-icloud')(files); let url;
test.before(() => new Promise(r => srv.listen(0, '127.0.0.1', () => { url = 'http://127.0.0.1:' + srv.address().port; r(); })));
test.after(() => { srv.closeAllConnections(); srv.close(); });
test('leest, herhaalt, verplaatst en sorteert', async () => {
  const d = await new Agenda({ user: 'ipad@example.com', password: 'abcd-efgh', hide: 'werk', serverUrl: url }).load(now), s = i => d[i].items.map(x => x.t + ' ' + x.title);
  assert.equal(d.length, 7); assert.equal(d[0].date, '2026-12-30');
  assert.deepEqual(s(0), ['16:00 Zwemles later', '19:30 Eten <b>oma</b>', '22:00 Nacht']);
  assert.deepEqual(s(1), ['hele dag Weg', 'tot 01:00 Nacht', '14:00 UTC']); assert.deepEqual(s(2), ['hele dag Weg']); assert.deepEqual(s(3), []);
  assert.equal(d[0].items[1].color, '#FF2968'); assert.equal(d[0].items[1].loc, 'Gent'); assert.ok(!files.writes);
});
test('toont alle agenda\'s zonder filter', async () => { const d = await new Agenda({ user: 'ipad@example.com', password: 'abcd-efgh', serverUrl: url }).load(now); assert.ok(d[0].items.some(x => x.title === 'Vergadering' && x.t === '09:00')); });
test('fout wachtwoord geeft duidelijke melding', async () => { await assert.rejects(new Agenda({ user: 'ipad@example.com', password: 'fout', serverUrl: url }).load(now), e => { assert.match(explain(e), /weigert/, e.message); return true; }); });
