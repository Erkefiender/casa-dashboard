'use strict';
// Nagebootste iCloud-agenda voor tests.
const http = require('node:http');
module.exports = files => http.createServer((q, r) => { let s = ''; q.on('data', d => s += d); q.on('end', () => {
  const out = x => { r.writeHead(207, { 'Content-Type': 'application/xml; charset=utf-8' }); r.end(`<?xml version="1.0"?><multistatus xmlns="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav" xmlns:A="http://apple.com/ns/ical/">${x}</multistatus>`); };
  const res = (href, prop) => `<response><href>${href}</href><propstat><prop>${prop}</prop><status>HTTP/1.1 200 OK</status></propstat></response>`;
  if (q.headers.authorization !== 'Basic ' + Buffer.from('ipad@example.com:abcd-efgh').toString('base64')) { r.writeHead(401); return r.end(); }
  if (!['PROPFIND', 'REPORT'].includes(q.method)) { if (q.method !== 'GET') files.writes = true; r.writeHead(404); return r.end(); }
  if (q.method === 'REPORT') { const cal = q.url.split('/')[3]; return out(Object.entries(files[cal] || {}).map(([n, d]) => res(`/1/calendars/${cal}/${n}.ics`, `<getetag>"1"</getetag><C:calendar-data><![CDATA[${d}]]></C:calendar-data>`)).join('')); }
  if (/calendar-home-set/.test(s)) return out(res('/1/principal/', '<C:calendar-home-set><href>/1/calendars/</href></C:calendar-home-set>'));
  if (/current-user-principal/.test(s)) return out(res('/', '<current-user-principal><href>/1/principal/</href></current-user-principal>'));
  const cal = (id, name, comp, color) => res(`/1/calendars/${id}/`, `<displayname>${name}</displayname><resourcetype><collection/><C:calendar/></resourcetype><A:calendar-color>${color}</A:calendar-color><C:supported-calendar-component-set><C:comp name="${comp}"/></C:supported-calendar-component-set>`);
  out(cal('gezin', 'Gezin', 'VEVENT', '#FF2968FF') + cal('werk', 'Werk', 'VEVENT', '#1BADF8FF') + cal('taken', 'Herinneringen', 'VTODO', '#CC73E1FF')); }); });
