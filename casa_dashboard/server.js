'use strict';
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { House, Refused } = require('./lib/homey'), { Agenda } = require('./lib/agenda'), { Garden } = require('./lib/garden'), { Scenes } = require('./lib/scenes'), { Health } = require('./lib/health'), { prices } = require('./lib/prices'), { DIR, loadHouse, loadPlan } = require('./lib/house');
const PUB = path.join(__dirname, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8' };
const same = (a, b) => { const h = x => crypto.createHash('sha256').update(String(x)).digest(); return crypto.timingSafeEqual(h(a), h(b)); };

const pairPage = msg => `<!doctype html><html lang="nl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Casa"><link rel="apple-touch-icon" href="/icon.png"><title>Casa koppelen</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#141826;color:#fff;font:18px -apple-system,system-ui,sans-serif}form{width:min(420px,86vw);display:grid;gap:16px}h1{font-size:28px;margin:0}p{margin:0;color:#c3c8d6}.e{color:#ff9c8f}input,button{font:inherit;padding:16px;border-radius:14px;border:1px solid #566;box-sizing:border-box;width:100%}input{background:#20263a;color:#fff}button{background:#1f8f8f;color:#fff;border:0;font-weight:600}</style>
<form method="post" action="/koppel"><h1>Dit toestel koppelen</h1><p>Typ de koppelsleutel die je in Home Assistant hebt gekozen.</p>${msg ? `<p class="e" role="alert">${msg}</p>` : ''}<input name="k" aria-label="Koppelsleutel" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="off" required autofocus><button>Koppelen</button></form></html>`;

function create({ house, pin, key }) {
  const session = crypto.createHmac('sha256', key).update('ipad').digest('hex'), clients = new Set();
  let fails = 0, until = 0, keyFails = 0, keyUntil = 0;
  const send = (res, code, body) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); };
  const cast = (ev, data) => { const m = `event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`; for (const c of clients) c.write(m); };
  house.on('change', () => cast('state', house.state()));
  house.on('bell', () => { house.camStamp = Date.now(); cast('bell', { t: Date.now() }); });
  const beat = setInterval(() => { for (const c of clients) c.write(': \n\n'); }, 20000); beat.unref();
  const page = (res, code, msg) => { res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(pairPage(msg)); };
  const paired = res => { res.writeHead(303, { Location: '/', 'Cache-Control': 'no-store', 'Set-Cookie': `casa=${session}; HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000` }); res.end(); };
  const text = req => new Promise((ok, no) => { let s = ''; req.on('data', d => { s += d; if (s.length > 2000) { no(new Refused('Te groot')); req.destroy(); } }); req.on('end', () => ok(s)); req.on('error', no); });
  const body = req => new Promise((ok, no) => { let s = ''; req.on('data', d => { s += d; if (s.length > 2000) { no(new Refused('Te groot')); req.destroy(); } }); req.on('end', () => { try { ok(JSON.parse(s)); } catch { no(new Refused('Ongeldige opdracht')); } }); req.on('error', no); });
  const tryKey = k => { if (Date.now() < keyUntil) return false; if (k && same(k, key)) { keyFails = 0; return true; } if (++keyFails >= 10) { keyFails = 0; keyUntil = Date.now() + 60000; } return false; };

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x'), p = url.pathname;
      res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('X-Frame-Options', 'DENY'); res.setHeader('Referrer-Policy', 'no-referrer');
      // Homey zelf meldt hier dat er wordt aangebeld (via een flow)
      if (p === '/hook/bel' && req.method === 'POST') { if (!tryKey(req.headers['x-key'])) return send(res, 401, {}); cast('bell', { t: Date.now() }); return send(res, 200, { ok: true }); }
      if (p === '/icon.png' && req.method === 'GET') { res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'max-age=86400' }); return fs.createReadStream(path.join(PUB, 'icon.png')).pipe(res); } // iOS haalt het icoon zonder koppeling op
      if (p === '/koppel') { const k = (req.method === 'POST' ? new URLSearchParams(await text(req)).get('k') : url.searchParams.get('k'))?.trim(); if (!k) return page(res, 401, ''); return tryKey(k) ? paired(res) : page(res, 401, Date.now() < keyUntil ? 'Te veel pogingen, wacht een minuut' : 'Die sleutel klopt niet. Let op hoofdletters.'); }
      const cookie = /(?:^|; )casa=([0-9a-f]+)/.exec(req.headers.cookie || '')?.[1];
      if (!cookie || !same(cookie, session)) return p === '/' && req.method === 'GET' ? page(res, 401, '') : send(res, 401, { error: 'Dit toestel is niet meer gekoppeld' });

      if (req.method === 'POST') {
        if (!/^application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, {});
        const c = await body(req);
        if (p === '/api/disarm') {
          if (Date.now() < until) return send(res, 429, { error: 'Te veel pogingen, wacht 5 minuten' });
          if (!same(c?.pin, pin)) { if (++fails >= 5) { fails = 0; until = Date.now() + 300000; } return send(res, 403, { error: 'Verkeerde code' }); }
          fails = 0; await house.disarm(); return send(res, 200, { ok: true });
        }
        if (p === '/api/command') { await house.command(c); return send(res, 200, { ok: true }); }
        return send(res, 404, {});
      }
      if (req.method !== 'GET') return send(res, 405, {});
      if (p === '/api/events') { res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' }); clients.add(res); req.on('close', () => clients.delete(res)); return res.write(`event: state\ndata: ${JSON.stringify(house.state())}\n\n`); }
      if (p === '/data.js') { res.writeHead(200, { 'Content-Type': TYPES['.js'], 'Cache-Control': 'no-store' }); return res.end('const HOME = ' + JSON.stringify(house.state()).replace(/</g, '\\u003c') + ';'); }
      if (p === '/garden.js') { res.writeHead(200, { 'Content-Type': TYPES['.js'], 'Cache-Control': 'no-store' }); return res.end('const GARDEN = ' + JSON.stringify(house.garden?.plan ?? null).replace(/</g, '\\u003c') + ';'); }
      if (p.startsWith('/cam/')) { const r = await house.camera(p.slice(5)).catch(() => null), t = r?.headers.get('content-type') || ''; if (!r?.ok || !/^image\/(jpeg|png|webp)/.test(t)) return send(res, 404, {}); res.writeHead(200, { 'Content-Type': t, 'Cache-Control': 'private, max-age=60' }); return res.end(Buffer.from(await r.arrayBuffer())); }
      const file = path.join(PUB, p === '/' ? 'index.html' : path.normalize(decodeURIComponent(p)));
      if (!file.startsWith(PUB + path.sep) || !TYPES[path.extname(file)] || !fs.existsSync(file)) return send(res, 404, {});
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)], 'Cache-Control': p.startsWith('/img/') ? 'max-age=86400' : 'no-cache' }); fs.createReadStream(file).pipe(res);
    } catch (e) { if (!(e instanceof Refused)) console.error(req.method, req.url.split('?')[0], e.message); if (!res.headersSent) send(res, e instanceof Refused ? 400 : 502, { error: e instanceof Refused ? e.message : 'Homey kon de opdracht niet uitvoeren' }); else res.end(); }
  });
}
module.exports = { create };

if (require.main === module) {
  const { HOMEY_ADDRESS, HOMEY_TOKEN, ALARM_PIN, ACCESS_KEY, ICLOUD_USER, ICLOUD_PASSWORD, AGENDA_HIDE, PORT = 8787 } = process.env, bad = [];
  if (!/^https?:\/\/[^/]+$/.test(HOMEY_ADDRESS || '')) bad.push('HOMEY_ADDRESS (bv. http://192.168.1.50)');
  if (!HOMEY_TOKEN) bad.push('HOMEY_TOKEN');
  if (!/^\d{4}$/.test(ALARM_PIN || '')) bad.push('ALARM_PIN (4 cijfers)');
  if (!/^[A-Za-z0-9]{16,}$/.test(ACCESS_KEY || '')) bad.push('ACCESS_KEY (minstens 16 letters of cijfers)');
  if (bad.length) { console.error('Vul deze instellingen in .env in:\n- ' + bad.join('\n- ')); process.exit(1); }
  let cfg; try { cfg = loadHouse(); } catch (e) { console.error(e.message); process.exit(1); }
  const plan = loadPlan(), house = new House(cfg, { address: HOMEY_ADDRESS, token: HOMEY_TOKEN, garden: plan && new Garden(DIR, plan), scenes: new Scenes(DIR), health: new Health(DIR), prices: prices(), agenda: ICLOUD_USER && ICLOUD_PASSWORD ? new Agenda({ user: ICLOUD_USER, password: ICLOUD_PASSWORD, hide: AGENDA_HIDE }) : null });
  create({ house, pin: ALARM_PIN, key: ACCESS_KEY }).listen(PORT, () => console.log('Dashboard draait op poort ' + PORT));
  house.start();
}
