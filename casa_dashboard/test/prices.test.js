'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), { prices, describe } = require('../lib/prices');
test('komma, punt en euroteken mogen', () => assert.deepEqual(prices({ PRICE_POWER: '0,35', PRICE_GAS: ' € 1.2 ', PRICE_PEAK: '60', PRICE_INJECTION: '' }), { power: .35, injection: null, gas: 1.2, peak: 60 }));
test('onzin toont geen bedrag en staat in het log', () => { for (const x of ['abc', '-1', '1e9', '<b>', '5000', '1,2,3']) assert.equal(prices({ PRICE_GAS: x }).gas, null); assert.deepEqual(describe({ PRICE_GAS: 'abc' }), [false, 'Prijzen: ik begrijp het getal niet bij gas']); assert.equal(describe({}), null); assert.deepEqual(describe({ PRICE_POWER: '0,3' }), [true, 'Prijzen: stroom € 0,3 per kWh']); });
