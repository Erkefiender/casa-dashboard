'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), { wifi, label } = require('../lib/wifi'), cfg = require('../voorbeeld/huis.json'), { Notices } = require('../lib/notices');
const { House } = require('../lib/homey'), fake = require('./fake-homey')();
test('namen worden leesbaar', () => { assert.deepEqual(label('M4R - living_room'), { name: 'Woonkamer', model: 'M4R' }); assert.deepEqual(label('X50-Outdoor - garden'), { name: 'Tuin', model: 'X50-Outdoor' }); assert.deepEqual(label('Kamer boven'), { name: 'Kamer boven', model: '' }); });
test('Deco-punten worden vanzelf herkend en gevolgd', async () => {
  const url = await new Promise(r => fake.server.listen(0, '127.0.0.1', () => r('http://127.0.0.1:' + fake.server.address().port))), h = new House(cfg, { address: url, token: 'tok' });
  await h.start(); const w = h.state().wifi;
  assert.deepEqual(w.map(x => x.name), ['Garage', 'Kantoor', 'Tuin', 'Woonkamer']); assert.equal(w[0].link, 'hoofdpunt'); assert.equal(w[1].s5, 'Zwak'); assert.deepEqual(w[1].names, []); assert.equal(w[2].link, 'met kabel'); assert.equal(w[3].down, 50.4); assert.equal(w[3].names.length, 3);
  const d = fake.devices['00000000-0000-4000-8000-00000000dec2']; d.available = false; await h.refresh(); const k = h.state().wifi[1]; assert.equal(k.up, false); assert.equal(k.clients, null);
  await assert.rejects(h.command({ type: 'wifi', id: k.id, reboot: true })); h.stop(); fake.server.closeAllConnections(); fake.server.close(); });
test('melding pas na 5 minuten en weer weg na herstel', () => { const n = new Notices(cfg), t = +new Date(2026, 11, 30, 12), at = (m, up) => n.update({ val: () => null, batteries: [], wifi: [{ id: 'a', name: 'Tuin', up }] }, t + m * 60000).map(x => x.text);
  assert.deepEqual(at(0, false), []); assert.deepEqual(at(5, false), ['Wifi valt weg: Tuin']); assert.deepEqual(at(6, true), []); assert.deepEqual(at(7, false), []); });
