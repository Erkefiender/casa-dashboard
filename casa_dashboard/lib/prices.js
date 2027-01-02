'use strict';
// Energieprijzen uit de instellingen, in euro en inclusief btw. Een leeg of onleesbaar vak toont gewoon geen bedrag.
const KEYS = { power: ['PRICE_POWER', 'stroom', 'kWh'], injection: ['PRICE_INJECTION', 'injectie', 'kWh'], gas: ['PRICE_GAS', 'gas', 'm³'], peak: ['PRICE_PEAK', 'kwartierpiek', 'kW per jaar'] };
const parse = s => { const t = String(s ?? '').replace(/[€\s]/g, '').replace(',', '.'); if (!/^\d+(\.\d+)?$/.test(t)) return null; const n = Number(t); return n <= 1000 ? n : null; };
const prices = (env = process.env) => Object.fromEntries(Object.entries(KEYS).map(([k, [e]]) => [k, parse(env[e])]));
// [goed, tekst] voor de controle in het log, of null als er niets is ingevuld
function describe(env = process.env) {
  const p = prices(env), bad = Object.values(KEYS).filter(([e]) => String(env[e] ?? '').trim() && parse(env[e]) === null).map(x => x[1]), good = Object.entries(KEYS).filter(([k]) => p[k] !== null).map(([k, [, n, u]]) => `${n} € ${String(p[k]).replace('.', ',')} per ${u}`);
  return bad.length ? [false, 'Prijzen: ik begrijp het getal niet bij ' + bad.join(', ')] : good.length ? [true, 'Prijzen: ' + good.join(', ')] : null;
}
module.exports = { prices, describe };
