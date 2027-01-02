'use strict';
// Leest alleen: controleert de verbinding en of alle apparaten en flows uit huis.json bestaan. Verandert niets in huis.
const HomeyAPI = require('homey-api/lib/HomeyAPI/HomeyAPI'), cfg = require('./lib/house').loadHouse(), S = require('./lib/state'), { powerLog } = require('./lib/homey');
(async () => {
  const api = await HomeyAPI.createLocalAPI({ address: process.env.HOMEY_ADDRESS, token: process.env.HOMEY_TOKEN });
  let bad = 0; const line = (ok, t) => { if (!ok) bad++; console.log((ok ? 'ok    ' : 'FOUT  ') + t); };
  const step = async (n, f) => { try { line(true, n + ': ' + await f()); } catch (e) { line(false, n + ': ' + (/Cannot GET/.test(e.message) ? 'wordt niet ondersteund door deze Homey' : e.message.split('\n')[0])); } };
  const devices = await api.devices.getDevices({ $cache: false }); line(true, Object.keys(devices).length + ' apparaten gevonden');
  for (const g of ['lights', 'blinds', 'doors', 'switches', 'appliances', 'cars']) for (const d of Object.values(cfg[g])) { const x = devices[d.id]; if (!x || x.available === false) line(false, `${g}: ${d.name} ${x ? 'is niet bereikbaar' : 'bestaat niet meer'}`); }
  for (const b of Object.values(cfg.blinds)) { const v = devices[b.id]?.capabilitiesObj?.windowcoverings_set?.value; console.log(`      gordijn ${b.name}: op het scherm ${S.blindToPos(v, b.zeroIsOpen)}% open, klopt dat?`); }
  await step('Flows', async () => { const f = await api.flow.getFlows(), m = [...Object.values(cfg.flows), ...Object.values(cfg.alarmFlows)].filter(i => !f[i]); if (m.length) throw new Error(m.length + ' flows ontbreken'); return 'alle knoppen gevonden'; });
  await step('Weer', async () => { const { meteo, place } = require('./lib/meteo'), w = await meteo(...await place(api)); return w.now + ', ' + w.days.length + ' dagen'; });
  await step('Energiegrafiek', async () => { const r = await powerLog(api, cfg.energy); return (r.values || r.entries).length + ' metingen'; });
  await step("Camera's", async () => { const n = cfg.cams.filter(c => devices[c.device]?.images?.length).length; if (n < cfg.cams.length) throw new Error(`${n} van ${cfg.cams.length} met beeld`); return n + ' met beeld'; });
  const decos = require('./lib/wifi').wifi(Object.values(devices), (i, c) => devices[i]?.capabilitiesObj?.[c]?.value ?? null);
  if (decos.length) line(decos.every(d => d.up), 'Wifi: ' + decos.map(d => d.name + (d.up ? '' : ' (niet verbonden)')).join(', ')); else console.log('      Wifi: geen Deco-toestellen in Homey');
  await step('Deurbel', async () => { await api.logic.getVariable({ id: cfg.doorbell, $cache: false }); return 'wordt gevolgd'; });
  await step('Afvalkalender', async () => { const t = Object.values(await api.flowtoken.getFlowTokens({ $cache: false })).find(x => String(x.id).endsWith('trash_collection_token_tomorrow')); if (!t) throw new Error('niet gevonden'); const r = await api.flowtoken.getFlowTokenValue({ id: t.id, $cache: false }); return 'morgen: ' + JSON.stringify(r?.value ?? r); });
  await step('Sonos-favorieten', async () => { const r = await api.flow.getFlowCardAutocomplete({ $cache: false, type: 'flowcardaction', id: `homey:device:${cfg.sonos}:cloud_play_sonos_favorite`, name: 'favorite', query: '', args: {} }); return (Array.isArray(r) ? r : r.results).length + ' gevonden'; });
  if (process.env.ICLOUD_USER && process.env.ICLOUD_PASSWORD) { const { Agenda, explain } = require('./lib/agenda'), a = new Agenda({ user: process.env.ICLOUD_USER, password: process.env.ICLOUD_PASSWORD, hide: process.env.AGENDA_HIDE });
    await step('Agenda', async () => { try { const c = await a.calendars(), d = await a.load(); return c.map(x => x.name + (x.hidden ? ' (verborgen)' : '')).join(', ') + '; ' + d.reduce((n, x) => n + x.items.length, 0) + ' afspraken in 7 dagen'; } catch (e) { throw new Error(explain(e)); } }); }
  else console.log('      Agenda: nog niet ingevuld');
  const pr = require('./lib/prices').describe(); if (pr) line(...pr); else console.log('      Prijzen: nog niet ingevuld');
  console.log(bad ? `\n${bad} aandachtspunten.` : '\nAlles in orde.'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error('Geen verbinding met Homey:', e.message); process.exit(1); });
