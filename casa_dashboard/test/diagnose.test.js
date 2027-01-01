'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), cfg = require('../voorbeeld/huis.json'), { checkDevice } = require('../lib/diagnose');
const { House } = require('../lib/homey'), fake = require('./fake-homey')();
const now = Date.now(), none = { now, tv: new Set() }, dev = (caps, x) => ({ id: 'a', name: 'A', available: true, capabilitiesObj: Object.fromEntries(Object.entries(caps).map(([k, value]) => [k, { value, lastUpdated: new Date(now - 6 * 864e5).toISOString() }])), ...x });
test('een stille deur is in orde, een stille thermometer niet', () => { assert.equal(checkDevice(dev({ alarm_contact: false }), none).level, 'ok'); assert.match(checkDevice(dev({ measure_temperature: 19 }), none).text, /6 dagen/); });
test('batterij, offline en tv', () => { assert.equal(checkDevice(dev({ alarm_contact: false, measure_battery: 9 }), none).level, 'let'); assert.equal(checkDevice(dev({ 'alarm_online.light': true }), none).level, 'fout'); const off = dev({ onoff: false }, { available: false }); assert.equal(checkDevice(off, none).level, 'fout'); assert.equal(checkDevice(off, { now, tv: new Set(['a']) }).level, 'let'); });
test('diagnose vindt storingen en verandert niets', async () => {
  const url = await new Promise(r => fake.server.listen(0, '127.0.0.1', () => r('http://127.0.0.1:' + fake.server.address().port))), h = new House(cfg, { address: url, token: 'tok', meteoUrl: url + '/meteo' });
  const L = Object.values(cfg.lights), dead = L[0].id, gone = L[1].id, before = () => JSON.stringify(Object.values(fake.devices).map(d => Object.entries(d.capabilitiesObj).map(([k, c]) => [k, c.value])));
  fake.log.dead = new Set([dead]); fake.devices[gone].available = false;
  fake.log.advanced = { f1: { id: 'f1', name: 'Kapot', enabled: true, broken: true, cards: {} }, f2: { id: 'f2', name: 'Hangt af', enabled: true, cards: { x: { id: `homey:device:${gone}:on` } } }, f3: { id: 'f3', name: 'Verwijderd', enabled: true, cards: { x: { id: 'homey:device:99999999-9999-4999-8999-999999999999:on' } } }, f4: { id: 'f4', name: 'Uit', enabled: false, cards: {} } };
  await h.start(); await new Promise(r => setTimeout(r, 300)); const was = before(); fake.log.length = 0;
  await h.command({ type: 'diagnose' }); await assert.rejects(h.command({ type: 'diagnose' }), /loopt al/);
  while (h.diag.busy) await new Promise(r => setTimeout(r, 30));
  const d = h.state().diag, get = n => d.items.find(x => x.name === n);
  assert.equal(before(), was); assert.ok(fake.log.length > 0 && fake.log.every(l => l[1] === 'onoff')); assert.equal(d.tested, L.length - 2); assert.equal(fake.log.length, L.length - 2);
  assert.equal(d.items[0].level, 'fout'); assert.ok(d.items.some(x => x.level === 'fout' && /Lampentest mislukt/.test(x.text))); assert.equal(get('Kapot').level, 'fout'); assert.equal(get('Hangt af').level, 'let'); assert.equal(get('Verwijderd').level, 'fout'); assert.equal(get('Uit').level, 'let'); assert.match(get('Homey-apps').text, /sleutel mag dit niet/);
  fake.log.apps = { a: { id: 'a', name: 'Govee', crashed: true, enabled: true }, b: { id: 'b', name: 'Hue', enabled: true, state: 'running' } }; await h.runDiagnose(); assert.equal(h.diag.items.find(x => x.name === 'Govee').level, 'fout'); assert.equal(h.diag.items.find(x => x.name === 'Hue').level, 'ok');
  h.stop(); fake.server.closeAllConnections(); fake.server.close(); });
