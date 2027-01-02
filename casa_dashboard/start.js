'use strict';
// Start binnen Home Assistant: leest het ingevulde formulier, controleert de verbinding (alleen lezen) en start dan de server.
const fs = require('node:fs'), { spawn, spawnSync } = require('node:child_process');
const file = process.env.OPTIONS_FILE || '/data/options.json', env = { ...process.env };
if (fs.existsSync(file)) { const o = JSON.parse(fs.readFileSync(file, 'utf8')); Object.assign(env, { HOMEY_ADDRESS: String(o.homey_address || '').replace(/\/+$/, ''), HOMEY_TOKEN: String(o.homey_token || '').trim(), ALARM_PIN: String(o.alarm_pin ?? ''), ACCESS_KEY: String(o.access_key || ''), ICLOUD_USER: String(o.icloud_user || '').trim(), ICLOUD_PASSWORD: String(o.icloud_password || '').trim(), AGENDA_HIDE: String(o.agenda_hide || ''), PRICE_POWER: String(o.price_power ?? ''), PRICE_INJECTION: String(o.price_injection ?? ''), PRICE_GAS: String(o.price_gas ?? ''), PRICE_PEAK: String(o.price_peak ?? ''), PORT: '8787' }); }
(async () => {
// Wacht rustig tot de huisgegevens op hun plek staan; herstarten is dan niet nodig.
const { DIR, loadHouse } = require('./lib/house'); let told = '';
for (;;) { try { loadHouse(); break; } catch (e) { if (e.message !== told) { told = e.message; console.log('Wacht op je huisgegevens: ' + e.message + '\nZet huis.json via Samba in de map share/' + DIR.split('/').pop() + '. Ik kijk elke 10 seconden opnieuw.'); } await new Promise(r => setTimeout(r, 10000)); } }
if (env.HOMEY_TOKEN) { console.log('--- Controle (leest alleen) ---'); spawnSync(process.execPath, ['check.js'], { cwd: __dirname, env, stdio: 'inherit', timeout: 60000 }); console.log('--- Start ---'); }
const p = spawn(process.execPath, ['server.js'], { cwd: __dirname, env, stdio: 'inherit' });
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => p.kill(s));
p.on('exit', c => process.exit(c ?? 0));
})();
