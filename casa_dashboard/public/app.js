{
// Live: de server vult HOME met echte Homey-waarden. GARDEN is de moestuinplanning, of null.
const LIVE = !!HOME.live;
const clean = v => typeof v === 'string' ? v.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`) : Array.isArray(v) ? v.map(clean) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x)])) : v;
const GP = GARDEN && clean(GARDEN), H = clean(HOME), $ = s => document.querySelector(s);
const ui = { room: null, pop: null, idle: false, toast: null, pin: null, night: null, flash: null, doneAt: 0 };
const now = () => new Date();
const ic = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[n] || ''}"/></svg>`;
const nl = (n, d = 1) => typeof n !== 'number' ? '–' : n.toLocaleString('nl-BE', { minimumFractionDigits: d, maximumFractionDigits: d });
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const isNight = () => ui.night ?? (now().getHours() < 8 || now().getHours() >= 17);
const inRoom = (set, r) => Object.entries(H[set]).filter(([, d]) => d.room === r);
const time = () => now().toLocaleTimeString('nl-BE', { hour: '2-digit', minute: '2-digit' });
const day = () => { const d = now().toLocaleDateString('nl-BE', { weekday: 'long', day: 'numeric', month: 'long' }); return d[0].toUpperCase() + d.slice(1); };
const watt = w => Math.abs(w) >= 1000 ? nl(w / 1000) + ' kW' : Math.round(w) + ' W';
const mmss = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
const COLORS = [['Warm wit', '#ffc04d'], ['Oranje', '#ff9a55'], ['Roze', '#ff7f9f'], ['Blauw', '#7fb4ff'], ['Groen', '#7fd6a0']];
const openDoors = () => Object.values(H.doors).filter(d => d.open);
const alarmText = { uit: 'Alarm uit', avond: 'Alarm avond', weg: 'Alarm weg', onbekend: 'Alarm onbekend' };
const pow = () => LIVE ? H.power : { start: 0, v: [] };

/* bouwstenen */
const sw = (key, on, label) => `<button class="sw" role="switch" aria-checked="${!!on}" aria-label="${label}" data-a="toggle" data-v="${key}"></button>`;
const slider = (key, v, label, text, icon, cls = '') => `<div class="sl ${cls} ${v < 45 ? 'low' : ''}" role="slider" tabindex="0" data-s="${key}" aria-label="${label}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${v}" style="--v:${v}%"><i></i><span>${icon ? ic(icon) : ''}<em style="font-style:normal">${text}</em></span></div>`;
const lightTile = ([id, l], cls = '') => `<div class="tile ${cls} ${l.on ? 'lit' : ''}" style="--c:${l.color || '#f6b843'}">
  <div class="row sp"><div class="row">${ic(l.icon || 'bulb')}<div><h3>${l.name}</h3><span class="mute">${l.gone ? 'Niet bereikbaar' : l.on ? (l.dim ? l.dim + '%' : 'Aan') : 'Uit'}</span></div></div>${sw('lights.' + id, l.on, l.name)}</div>
  ${l.color && l.on ? `<div class="cols">${COLORS.map(([n, c]) => `<button style="--k:${c}" aria-label="${n}" aria-pressed="${c === l.color}" data-a="color" data-v="${id},${c}"></button>`).join('')}</div>` : ''}
  ${l.dim != null ? slider('light.' + id, l.on ? l.dim : 0, 'Helderheid ' + l.name, l.on ? l.dim + '%' : 'Uit') : ''}</div>`;
const blindTile = ([id, b], cls = '') => `<div class="tile ${cls}"><div class="row sp"><div><h3>${b.name}</h3><span class="mute">${b.pos === 0 ? 'Dicht' : b.pos === 100 ? 'Open' : b.pos + '% open'}<br>${b.gone ? 'Niet bereikbaar' : `Batterij ${b.bat}%`}</span></div>
  <div class="row" style="flex:none"><button class="round" aria-label="${b.name} openen" data-a="blind" data-v="${id},100">${ic('up')}</button><button class="round" aria-label="${b.name} sluiten" data-a="blind" data-v="${id},0">${ic('down')}</button></div></div>
  <div class="win" style="--o:${b.pos}%"></div>${slider('blind.' + id, b.pos, 'Stand ' + b.name, b.pos + '%')}</div>`;
const doorTile = list => list.length ? `<div class="tile ${list.some(([, d]) => d.open) ? 'alert' : ''}"><h3>Deuren en ramen</h3><div class="list">${list.map(([, d]) => row(d.icon || (d.open ? 'dooropen' : 'door'), d.name, d.gone ? 'Onbekend' : d.open ? 'Open' : 'Dicht')).join('')}</div></div>` : '';
// lege plekken in het raster van 4 kolommen opvullen door de laatste tegels breder te maken
const fill = html => { const t = document.createElement('template'); t.innerHTML = html; const k = [...t.content.children], n = k.reduce((s, e) => s + (e.classList.contains('w2') ? 2 : 1) * (e.classList.contains('h2') ? 2 : 1), 0), r = (4 - n % 4) % 4;
  if (r === 1) k.at(-1).classList.add('w2'); if (r === 2) k.slice(-2).forEach(e => e.classList.add('w2')); if (r === 3) k.at(-1).classList.add('w2', 'h2'); return t.innerHTML; };
const switchTile = ([id, s]) => `<div class="tile ${s.on ? (s.icon === 'fan' ? 'mint' : 'lav') : ''}"><div class="row sp">${ic(s.icon)}${sw('switches.' + id, s.on, s.name)}</div><div><h3>${s.name}</h3><span class="mute">${s.gone ? 'Niet bereikbaar' : s.on ? 'Aan' : 'Uit'}${s.sub ? ', ' + s.sub : ''}</span></div></div>`;
const applTile = ([, a]) => `<div class="tile">${ic(a.icon)}<div><h3>${a.name}</h3><span class="mute">${a.text}, ${a.sub}</span></div></div>`;
const camTile = (c, cls = '') => { const im = isNight() && (c.img === 'voordeur' || c.img === 'tuin') ? c.img + '-nacht' : c.img;
  return `<div class="tile pic ${cls}"><img alt="${LIVE ? 'Laatste beeld' : 'Voorbeeldbeeld'} van camera ${c.name}" src="${c.src || `img/${im}.jpg`}" style="object-position:${c.pos || '50% 50%'};${c.zoom ? `transform:scale(${c.zoom});transform-origin:${c.pos}` : ''}"><span class="tag">${c.name}${c.bat ? ' · ' + c.bat + '%' : ''}</span></div>`; };
const song = () => { const s = H.sonos; return LIVE ? { t: s.title || (s.playing ? 'Aan het spelen' : 'Er speelt niets'), a: s.artist, len: s.len } : H.tracks[s.track]; };
const media = (cls = 'w2') => { const s = H.sonos, t = song();
  return `<div class="tile media ${cls}"><div class="art" role="img" aria-label="Albumhoes"></div><div class="m"><div><h3>${t.t}</h3><span class="mute">${t.a ? t.a + ', ' : ''}Sonos woonkamer</span></div>
  <div><div class="prog" style="--v:${t.len ? Math.min(100, s.pos / t.len * 100) : 0}%"><i></i></div>${t.len ? `<div class="row sp mute num" style="font-size:13px;margin-top:5px"><span>${mmss(s.pos)}</span><span>-${mmss(Math.max(0, t.len - s.pos))}</span></div>` : ''}</div>
  <div class="row ctr"><button class="round" aria-label="Vorige" data-a="track" data-v="-1">${ic('prev')}</button><button class="round main" aria-label="${s.playing ? 'Pauzeren' : 'Afspelen'}" data-a="play">${ic(s.playing ? 'pause' : 'play')}</button><button class="round" aria-label="Volgende" data-a="track" data-v="1">${ic('next')}</button></div>
  ${slider('vol', s.vol, 'Volume', s.vol + '%', 'vol')}</div></div>`; };

/* thermostaat: 15-25 graden over een boog van 180 (links) tot 360 */
const A0 = 165, A1 = 330, T0 = 15, T1 = 25;
const heatCol = () => H.heating.set > 20 ? '#ef7b45' : H.heating.set > 17.5 ? '#eda64a' : '#5ea3d8';
const dial = () => { const pt = (a, r) => { a = a * Math.PI / 180; return [200 + r * Math.cos(a), 200 + r * Math.sin(a)]; };
  const ang = A0 + (H.heating.set - T0) / (T1 - T0) * (A1 - A0); let s = '';
  for (let a = A0; a <= A1 + .1; a += 3.3) { const [x, y] = pt(a, 154), [X, Y] = pt(a, 180); s += `<path d="M${x} ${y}L${X} ${Y}" stroke="${a <= ang ? heatCol() : 'var(--mute)'}" stroke-opacity="${a <= ang ? 1 : .45}" stroke-width="3" stroke-linecap="round"/>`; }
  const [kx, ky] = pt(ang, 167);
  return `<svg class="dial" viewBox="0 0 400 400" data-dial role="slider" tabindex="0" aria-label="Gewenste temperatuur" aria-valuemin="${T0}" aria-valuemax="${T1}" aria-valuenow="${H.heating.set}"><circle cx="200" cy="200" r="167" fill="none" stroke="var(--track)" stroke-width="50"/><g>${s}</g><circle cx="${kx}" cy="${ky}" r="21" fill="#fff" stroke="${heatCol()}" stroke-width="6"/><text x="172" y="190" text-anchor="middle" font-size="58" font-weight="600" fill="var(--ink)">${nl(H.heating.set, 0)}°</text></svg>`; };
const heat = (cls = 'h2') => `<div class="tile heat ${cls}" style="--h:${heatCol()}"><div><h3>Verwarming</h3><span class="mute">${H.heating.burner ? 'Brander aan' : 'Brander uit'}</span><div class="big num" style="margin-top:12px">${nl(H.heating.now)}°</div><span class="mute">Nu gemeten</span></div>${dial()}
  <div class="pm"><button class="round" aria-label="Graad warmer" data-a="temp" data-v="1">${ic('plus')}</button><button class="round" aria-label="Graad kouder" data-a="temp" data-v="-1">${ic('minus')}</button></div></div>`;
const carMini = ([id, c]) => `<button class="tile" style="text-align:left" data-a="pop" data-v="autos"><div class="row sp">${ic('car')}<b class="num" style="font-size:22px">${c.bat ?? '–'}%</b></div><div style="width:100%"><h3>${c.name}</h3><span class="mute">${c.range} km</span><div class="batt" style="--v:${c.bat}%;margin-top:8px"><i></i></div></div></button>`;

/* schermen */
const roomLights = r => inRoom('lights', r).filter(([, l]) => l.on).length;
const roomTile = r => { const L = inRoom('lights', r.id), on = roomLights(r.id), B = inRoom('blinds', r.id), sub = [r.temp && nl(r.temp) + '°', L.length && (on ? on + (on > 1 ? ' lampen' : ' lamp') : 'Alles uit')].filter(Boolean).join(' · ');
  return `<section class="room ${L.length && !on ? 'off' : ''}" style="grid-column:span ${r.span}"><img alt="" src="img/${isNight() && r.night || r.img}.jpg"><button class="open" aria-label="${r.name} openen" data-a="room" data-v="${r.id}"></button>
  <div class="lab"><div class="name glass">${r.name}${sub ? `<span>${sub}</span>` : ''}</div><div class="btns glass">
  ${r.id === 'woonkamer' ? `<button class="rb ${H.sonos.playing ? 'blue' : ''}" aria-label="Muziek" aria-pressed="${H.sonos.playing}" data-a="play">${ic('music')}</button>` : ''}
  ${B.length ? `<button class="rb ${B.some(([, b]) => b.pos) ? 'blue' : ''}" aria-label="Gordijnen ${r.name}" data-a="roomblinds" data-v="${r.id}">${ic('blind')}</button>` : ''}
  ${L.length ? `<button class="rb ${on ? 'on' : ''}" aria-label="Lampen ${r.name}" aria-pressed="${!!on}" data-a="roomlights" data-v="${r.id}">${ic('bulb')}</button>` : ''}</div></div></section>`; };
const chip = (i, t, pop, warn) => `<button class="chip ${warn ? 'warn' : ''}" data-a="pop" data-v="${pop}">${ic(i)}<span class="ct">${t}</span></button>`;
const home = () => { const h = now().getHours(), o = openDoors();
  return `<div class="home"><aside class="side glass"><div class="row sp"><b>${day()}</b><button class="chip" data-a="night">${ic(isNight() ? 'sun' : 'nightw')}${isNight() ? 'Dag' : 'Nacht'}</button></div>
  <button class="clock" aria-label="Rustscherm tonen" data-a="idle">${time()}</button>
  <button class="row now" aria-label="Weer openen" data-a="pop" data-v="weer">${ic(H.weather.icon || 'cloud')}<b>${nl(H.heating.out)}°</b><span class="mute">${H.weather.now}</span></button>${H.weather.hours.length ? '<hr>' : ''}
  <div class="hours">${H.weather.hours.slice(0, 5).map(([i, t, w], k) => `<div><span class="mute num">${String(w ? new Date(w).getHours() : (h + k + 1) % 24).padStart(2, '0')}:00</span>${ic(i)}<b>${t}°</b></div>`).join('')}</div><hr>
  <div class="chips">${chip(H.alarm === 'uit' ? 'shieldoff' : 'shield', alarmText[H.alarm], 'veilig')}${o.length ? chip('dooropen', o.length === 1 ? o[0].name + ' open' : o.length + ' deuren open', 'veilig', 1) : chip('door', 'Alles dicht', 'veilig')}${chip('bolt', watt(H.energy.now), 'energie')}${chip('car', Object.values(H.cars).map(c => (c.bat ?? '–') + '%').join(' · '), 'autos')}</div>
  <div class="acts">${[['opstaan', 'rise', 'Opstaan'], ['slapen', 'bed', 'Slapen'], ['bad', 'shower', 'Badkamer'], ['weg', 'exit', 'Weg']].map(([v, i, t]) => `<button class="${ui.flash === v || v === 'bad' && H.switches.verwB?.on ? 'on' : ''}" data-a="flow" data-v="${v}">${ic(i)}${t}</button>`).join('')}</div>
  ${H.scenes?.length ? `<div class="scenes">${H.scenes.map(s => `<button class="${ui.flash === 's.' + s.id ? 'on' : ''}" data-a="scene" data-v="${s.id}">${ic(s.icon)}${s.id === 'kinderen' ? 'Bedtijd' : s.name}</button>`).join('')}<button aria-label="Sfeerknoppen instellen" data-a="pop" data-v="sfeer">${ic('pencil')}<span class="wide">Instellen</span></button></div>` : ''}
  ${H.agenda.length || H.agendaNote ? `<button class="agenda" aria-label="Agenda openen" data-a="pop" data-v="agenda">${H.agendaNote && !H.agenda.length ? `<span class="mute">${H.agendaNote}</span>` : soon().map(x => `<span class="ev"><b>${x.day}</b><span class="mute">${x.t}</span><span class="nm"><i style="background:${x.color}"></i>${x.title}</span></span>`).join('') || '<span class="mute">Geen afspraken vandaag en morgen</span>'}</button>` : ''}
  ${LIVE ? '' : `<p class="sample mute">Ontwerp, stuurt nog niets aan. Weer, agenda en foto's zijn voorbeelden.</p>`}</aside>
  <div class="main">${H.notices.length ? `<div class="notes" role="status">${H.notices.slice(0, 3).map(n => `<div class="note ${n.urgent ? 'urgent' : ''}">${ic(n.icon)}<b>${n.text}</b>${n.urgent ? '' : `<button aria-label="Melding sluiten" data-a="dismiss" data-v="${n.id}">${ic('close')}</button>`}</div>`).join('')}</div>` : ''}<div class="rooms">${H.rooms.map(roomTile).join('')}</div></div></div>`; };

const roomPic = (r, cls) => `<div class="tile pic ${cls}"><img alt="Sfeerbeeld ${r.name}" src="img/${isNight() && r.night || r.img}.jpg"></div>`;
const extra = r => { const C = H.cams.filter(c => c.room === r.id), cams = cls => C.map(c => camTile(c, cls)).join('');
  if (r.id === 'woonkamer') return heat('h2 w2') + media('w2 h2') + cams();
  if (r.id === 'garage') return Object.entries(H.cars).map(carMini).join('') + cams('w2');
  if (C.length) return cams('w2 h2');
  return roomPic(r, r.id === 'slaapkamer' ? 'w2' : 'w2 h2') + (r.id === 'tuin' ? `<div class="tile">${ic('cloud')}<div class="stat"><b>${nl(H.heating.out)}°</b><span class="mute">Buiten</span></div></div>` : '')
    + (r.tempNote ? `<div class="tile">${ic('heat')}<div class="stat"><b>${nl(r.temp)}°</b><span class="mute">${r.tempNote}</span></div></div>` : '') + (r.notes || []).map(n => `<div class="tile">${ic(n.icon)}<div><h3>${n.name}</h3><span class="mute">${n.text}</span></div></div>`).join(''); };
const room = id => { const r = H.rooms.find(x => x.id === id), on = roomLights(id), n = inRoom('lights', id).length;
  return `<div class="panel glass"><div class="bar"><button class="round" aria-label="Terug naar overzicht" data-a="home">${ic('back')}</button><h1>${r.name}</h1><div class="tabs" id="tabs">${H.rooms.map(x => `<button aria-current="${x.id === id}" data-a="room" data-v="${x.id}">${x.name}</button>`).join('')}</div>${n ? `<button class="pill ${on ? 'dark' : ''}" data-a="roomlights" data-v="${id}">${ic('bulb')}${on ? 'Alles uit' : 'Alles aan'}</button>` : ''}</div>
  <div class="tiles">${fill(`${extra(r)}${inRoom('blinds', id).map(b => blindTile(b, 'h2')).join('')}${inRoom('lights', id).map(l => lightTile(l)).join('')}${inRoom('switches', id).map(switchTile).join('')}${inRoom('appliances', id).map(applTile).join('')}${doorTile(inRoom('doors', id))}`)}</div></div>`; };

const head = (i, t, x = '') => `<div class="ph"><div>${ic(i)}<h1>${t}</h1>${x}</div><button class="round" aria-label="Sluiten" data-a="close">${ic('close')}</button></div>`;
const row = (i, n, v) => `<div>${ic(i)}<span>${n}</span><b class="num">${v}</b></div>`;
const peak = () => { const { start, v } = pow(); let m = 0; for (let i = 0; i + 2 < v.length; i++) if ((start / 60000 + i * 5) % 15 === 0) m = Math.max(m, (v[i] + v[i + 1] + v[i + 2]) / 3); return m; };
const clockAt = t => new Date(t).toLocaleTimeString('nl-BE', { hour: '2-digit', minute: '2-digit' });
const peakTitle = () => { const { start, v } = pow(); if (!v.length) return 'Nog geen metingen'; const i = v.indexOf(Math.max(...v)); return `De piek viel om ${clockAt(start + i * 300000)}`; };
const dayName = (date, long) => { const d = new Date(date + 'T12:00:00'), n = Math.round((d - new Date().setHours(12, 0, 0, 0)) / 864e5); return n === 0 ? 'Vandaag' : n === 1 ? 'Morgen' : (s => s[0].toUpperCase() + s.slice(1))(d.toLocaleDateString('nl-BE', long ? { weekday: 'long' } : { weekday: 'short' })); };
const soon = () => H.agenda.flatMap(d => d.items.filter(x => x.end > Date.now()).map(x => ({ ...x, day: dayName(d.date) }))).filter(x => x.day === 'Vandaag' || x.day === 'Morgen').slice(0, 3);
/* moestuin */
const gm3 = x => x === 'Maart' ? 'Mrt' : x.slice(0, 3);
const gDone = id => !!H.garden.done[id];
const gMonth = () => ui.gm || (now().getFullYear() === GP.year ? now().getMonth() + 1 : now().getFullYear() > GP.year ? 12 : 1);
const gBed = (nm, [n, crop, sub, dots]) => `<div class="bed"><div class="soil" aria-hidden="true">${dots.map(([c, , col, k]) => `<div class="plants" style="grid-template-columns:repeat(${c},minmax(0,1fr));--d:${col};--r:${k > 40 ? 0 : k > 12 ? 1 : 2}px;--s:${k > 40 ? 3 : k > 12 ? 6 : k > 4 ? 13 : 18}px">${'<i></i>'.repeat(k)}</div>`).join('')}</div><div class="bt"><span class="mute">${nm} ${n}</span><b>${crop}</b><span class="mute">${sub}</span></div></div>`;
const gTask = (id, when, text, own) => `<div class="task ${gDone(id) ? 'done' : ''}"><button role="checkbox" aria-checked="${gDone(id)}" data-a="gcheck" data-v="${id}"><span class="tick">${ic('check')}</span><span class="when">${when}</span><b>${text}</b></button>${own ? `<button class="del" aria-label="Taak verwijderen" data-a="gdel" data-v="${id}">${ic('trashcan')}</button>` : ''}</div>`;
const gBar = (n, t) => `<div class="batt" style="--v:${n / t * 100}%;height:10px;margin-top:6px"><i></i></div>`;
const garden = {
  indeling: () => `<div class="plot"><section class="box out"><h2>Buitenbedden <span class="mute">${GP.bedsNote || ''}</span></h2><div class="sides"><span class="sunny">${ic('sun')}${GP.left || 'Links'}</span><span class="mute">${GP.right || 'Rechts'}</span></div><div class="beds">${GP.beds.map((_, i) => GP.beds[i % 2 ? Math.ceil(GP.beds.length / 2) + (i - 1) / 2 : i / 2]).map(b => gBed('Bed', b)).join('')}</div></section>
    <div class="stack sc"><section class="box"><h2>Serre <span class="mute">${GP.greenhouseNote || ''}</span></h2><div class="beds gh">${GP.greenhouse.map(b => gBed('Serrebed', b)).join('')}</div></section>
    ${GP.extra.map(([t, s]) => `<section class="box"><h2>${t}</h2><span class="mute">${s}</span></section>`).join('')}
    <section class="box wissel"><h2>Teeltwissels</h2>${GP.switches.map(([b, x, y]) => `<div><b>${b}</b><span>${x}</span><span>daarna ${y}</span></div>`).join('')}</section></div></div>`,
  taken: () => { const m = gMonth(), T = GP.tasks, all = T.length + GP.start.length, n = T.filter(t => gDone(t[0])).length + GP.start.length, q = Math.ceil(m / 3), Q = T.filter(t => Math.ceil(t[1] / 3) === q), qn = Q.filter(t => gDone(t[0])).length, next = T.find(t => !gDone(t[0])), L = T.filter(t => t[1] === m), own = H.garden.own.filter(o => o.month === m);
    return `<div class="two"><div class="stack sc"><section class="box stat"><h2>Dit seizoen</h2><div class="big num" style="margin:6px 0 2px">${Math.round(n / all * 100)}%</div><span class="mute">${n} van ${all} taken klaar</span>${gBar(n, all)}<div class="row sp" style="margin-top:16px"><span>Kwartaal ${q}</span><b>${qn} / ${Q.length}</b></div>${gBar(qn, Q.length)}</section>
      ${next ? `<button class="box nxt" data-a="gm" data-v="${next[1]}"><span class="mute">Volgende taak</span><b>${next[3]}</b><span>${next[2]}</span></button>` : '<section class="box"><h2>Alles is klaar</h2></section>'}
      <section class="box"><h2>Startstatus <span class="mute">${GP.startDate || ''}</span></h2>${GP.start.map(s => `<div class="row" style="margin-top:10px"><span class="tick on">${ic('check')}</span>${s}</div>`).join('')}</section></div>
      <section class="box tasks"><div class="gmonths" role="group" aria-label="Maand">${GP.months.map((x, i) => { const t = T.filter(t => t[1] === i + 1), o = t.filter(t => !gDone(t[0])).length; return `<button aria-pressed="${i + 1 === m}" aria-label="${x}, ${o} open" data-a="gm" data-v="${i + 1}">${gm3(x)}<small>${o || ic('check')}</small></button>`; }).join('')}</div>
      <div class="row sp"><h1>${GP.months[m - 1]} ${GP.year}</h1><span class="mute">${L.filter(t => gDone(t[0])).length} / ${L.length} klaar</span></div>
      <div class="tl">${L.map(t => gTask(t[0], t[2], t[3])).join('')}${own.map(o => gTask(o.id, 'Eigen taak', o.text, 1)).join('')}
      <form class="add" id="gadd"><input id="gtext" maxlength="120" autocomplete="off" aria-label="Eigen taak voor ${GP.months[m - 1].toLowerCase()}" placeholder="Eigen taak of notitie toevoegen"><button class="pill dark">Toevoegen</button></form></div></section></div>`; },
  kalender: () => { const cur = now().getFullYear() === GP.year ? now().getMonth() + 1 : 0; return `<section class="box cal"><div class="cr ch"><b>Groente</b><b>Aantal</b><b>Afstand</b><div class="ms">${GP.months.map((x, i) => `<b class="${i + 1 === cur ? 'cur' : ''}">${gm3(x)}</b>`).join('')}</div></div>
    ${GP.crops.map(([n, a, d, z, p, o]) => `<div class="cr"><b>${n}</b><span>${a}</span><span>${d}</span><div class="ms">${GP.months.map((x, i) => { const k = [['z', z, 'zaaien'], ['p', p, 'planten'], ['o', o, 'oogsten']].filter(y => y[1].includes(i + 1)); return `<div class="mc" ${k.length ? `role="img" aria-label="${x}: ${k.map(y => y[2]).join(', ')}"` : ''}>${k.map(y => `<i class="${y[0]}"></i>`).join('')}</div>`; }).join('')}</div></div>`).join('')}
    <p class="mute">${GP.note || ''}</p></section>`; }
};
const pops = {
  moestuin: () => { const t = ui.gt || 'indeling'; return head('sprout', 'Moestuin ' + GP.year, (t === 'kalender' ? [['z', 'Zaaien'], ['p', 'Planten'], ['o', 'Oogsten']].map(([c, n]) => `<span class="key mute"><i class="${c}"></i>${n}</span>`).join('') : '') + [['indeling', 'Indeling'], ['taken', 'Taken'], ['kalender', 'Kalender']].map(([v, n]) => `<button class="pill" aria-pressed="${t === v}" data-a="gt" data-v="${v}">${n}</button>`).join('')) + garden[t](); },
  agenda: () => head('cal', 'Agenda', [...new Map(H.agenda.flatMap(d => d.items).map(x => [x.cal, x.color]))].slice(0, 5).map(([n, c]) => `<span class="key mute"><i style="background:${c}"></i>${n}</span>`).join('')) + `<div class="week">${H.agenda.filter(d => new Date(d.date + 'T23:59:59') > Date.now()).map((d, i) => `<section class="box ${i ? '' : 'today'}"><h2>${dayName(d.date, true)} <span class="mute">${new Date(d.date + 'T12:00:00').toLocaleDateString('nl-BE', { day: 'numeric', month: 'long' })}</span></h2>${d.items.map(x => `<div class="appt" style="--c:${x.color}"><span class="mute num">${x.t}${x.until ? ' – ' + x.until : ''}</span><b>${x.title}</b>${x.loc ? `<span class="mute">${x.loc}</span>` : ''}</div>`).join('') || '<p class="mute">Niets gepland</p>'}</section>`).join('')}</div>`,
  lampen: () => { const L = Object.entries(H.lights), on = L.filter(([, l]) => l.on);
    return head('bulb', on.length ? on.length + ' lampen aan' : 'Alle lampen uit', `<button class="pill dark" data-a="alloff">Alles uit</button>`) + `<div class="sc" style="flex:1"><div class="grid">${[...L].sort((a, b) => 0).map(l => lightTile([l[0], { ...l[1], name: l[1].name }]).replace('</h3>', `</h3><span class="mute">${H.rooms.find(r => r.id === l[1].room).name}, </span>`)).join('')}</div></div>`; },
  gordijnen: () => head('blind', 'Gordijnen', `<button class="pill" data-a="blinds" data-v="100">Alles open</button><button class="pill" data-a="blinds" data-v="0">Alles dicht</button>`) + `<div class="sc" style="flex:1"><div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(260px,1fr));height:100%;align-content:stretch">${Object.entries(H.blinds).map(b => blindTile(b)).join('')}</div></div>`,
  verwarming: () => { const h = H.heating; return head('heat', 'Verwarming', [['dag', 'Dag 19°', 19], ['nacht', 'Nacht 17°', 17], ['comfort', 'Comfort 21°', 21]].map(([v, t]) => `<button class="pill" aria-pressed="${({ 19: 'dag', 17: 'nacht', 21: 'comfort' })[h.set] === v}" data-a="prog" data-v="${v}">${t}</button>`).join('')) + `<div class="two" style="grid-template-columns:1.35fr 1fr">${heat('')}<div class="stack sc"><div class="box list"><h2>Ketel</h2>${row('fire', 'Brander', h.burner ? 'Aan, ' + nl(h.mod) + '%' : 'Uit')}${row('up', 'Aanvoer', nl(h.supply) + '°')}${row('shower', 'Warm water', nl(h.water) + '°')}${row('heat', 'Waterdruk', nl(h.pressure) + ' bar')}${row('cloud', 'Buiten', nl(h.out) + '°')}</div><div class="box list" style="flex:1"><h2>Gemeten in huis</h2>${(H.heating.measured || []).map(([n, t]) => row(n === 'Rookmelder' ? 'smoke' : 'home', n, nl(t) + '°')).join('')}</div></div></div>`; },
  energie: () => { const e = H.energy; return head('bolt', 'Energie') + `<div class="two"><div class="stack sc"><div class="box stat"><h2>Nu van het net</h2><div class="big num" style="margin:8px 0 14px">${watt(e.now)}</div>${e.phases.map((p, i) => `<div style="margin-top:10px"><div class="row sp"><span class="mute">Fase ${i + 1}</span><b style="font-size:15px">${p} W</b></div><div class="batt" style="--v:${clamp(p / Math.max(200, ...e.phases) * 100, 0, 100)}%;height:10px"><i style="background:var(--amber)"></i></div></div>`).join('')}</div>
    <div class="box list" style="flex:1"><h2>Toestellen nu</h2>${row('plug', 'Laadpaal', H.wallbox.connected ? watt(H.wallbox.power || 0) : 'Niet verbonden')}${Object.values(H.appliances).map(a => row(a.icon, a.name, a.sub)).join('')}${H.switches.verwB ? row('heat', 'Badkamer', H.switches.verwB.on ? 'Aan' : 'Uit') : ''}</div></div>
    <div class="stack"><div class="g4">${[['Afgenomen', nl(e.imp) + ' kWh'], ['Geïnjecteerd', nl(e.exp, 2) + ' kWh'], ['Gas', nl(e.gas) + ' m³'], ['Kwartierpiek', nl(peak() / 1000) + ' kW']].map(([a, b]) => `<div class="box stat"><span class="mute">${a}</span><b class="num">${b}</b></div>`).join('')}</div><div class="box chart"><h2>${peakTitle()}</h2><span class="mute">${LIVE ? 'Vermogen van het net in de afgelopen 24 uur' : 'Voorbeeld'}</span><svg id="chart" role="img" aria-label="Lijngrafiek van het netvermogen in de afgelopen 24 uur"></svg></div></div></div>`; },
  autos: () => head('car', "Auto's", `<span class="mute" style="padding-right:12px">Laadpaal: ${H.wallbox.connected ? 'verbonden' : 'niet verbonden'}</span>`) + `<div class="cars sc">${Object.entries(H.cars).map(([id, c]) => `<div class="tile car"><div class="row sp"><div><h3 style="font-size:20px">${c.name}</h3><span class="mute">${c.where}</span></div><div style="text-align:right"><b class="num" style="font-size:34px;font-weight:600">${c.bat}%</b><br><span class="mute">${c.range} km bereik</span></div></div>${auto(id)}
    <div><div class="batt" style="--v:${c.bat}%;--l:calc(${c.limit}% - 3px)"><i></i><u></u></div><p class="mute" style="margin-top:6px">Laadlimiet ${c.limit}%</p></div>
    <div class="row" style="flex-wrap:wrap"><button class="pill" aria-pressed="${c.climate}" data-a="car" data-v="${id},climate">${ic('fan')}${c.climate ? 'Klimaat aan, ' + nl(c.temp) + '°' : 'Voorverwarmen'}</button><button class="pill" data-a="car" data-v="${id},locked">${ic(c.locked ? 'lock' : 'unlock')}${c.locked ? 'Vergrendeld' : 'Open'}</button></div><span class="mute">${c.note ? c.note + '. ' : ''}Kilometerstand ${c.odo} km.</span></div>`).join('')}</div>`,
  veilig: () => head('cam', "Camera's en alarm", `<button class="pill" data-a="bell">${ic('bell')}Test deurbel</button>`) + `<div class="two"><div class="stack sc"><div class="box"><div class="row sp" style="margin-bottom:12px"><h2>${ui.pin != null ? 'Code om uit te schakelen' : alarmText[H.alarm]}</h2></div>${ui.pin != null ? `<div class="dots">${[0, 1, 2, 3].map(i => `<i class="${i < ui.pin.length ? 'f' : ''}"></i>`).join('')}</div><div class="keys">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button data-a="key" data-v="${n}">${n}</button>`).join('')}<button aria-label="Annuleren" data-a="key" data-v="x">${ic('close')}</button><button data-a="key" data-v="0">0</button><button aria-label="Wissen" data-a="key" data-v="d">${ic('erase')}</button></div><p class="mute" style="margin-top:10px">${LIVE ? 'Na 5 foute codes wacht je 5 minuten.' : 'In dit ontwerp werkt elke code van 4 cijfers.'}</p>` : `<div class="modes">${[['uit', 'shieldoff', 'Uit'], ['avond', 'moon', 'Avond'], ['weg', 'exit', 'Weg']].map(([v, i, t]) => `<button aria-pressed="${H.alarm === v}" data-a="alarm" data-v="${v}">${ic(i)}${t}</button>`).join('')}</div>`}</div>
    <div class="box list" style="flex:1"><h2>Deuren en ramen</h2>${Object.values(H.doors).map(d => row(d.icon || (d.open ? 'dooropen' : 'door'), d.name, d.gone ? 'Onbekend' : d.open ? '<span style="color:var(--red)">Open</span>' : 'Dicht')).join('')}</div></div><div class="cams sc">${H.cams.filter(c => !c.private).map(c => camTile(c)).join('')}</div></div>`,
  muziek: () => head('music', 'Muziek') + `<div class="music">${media('player')}<section class="box favs"><h2>Kies wat je wilt horen</h2>${H.favorites.length ? `<div class="covers">${H.favorites.map(f => `<button data-a="fav" data-v="${f.id}" aria-pressed="${ui.fav === f.id}"><span class="cover">${ic('music')}${f.image ? `<img alt="" loading="lazy" src="${f.image}">` : ''}</span><b>${f.name}</b></button>`).join('')}</div>` : '<p class="mute">Nog geen favorieten gevonden. Voeg een Spotify-lijst toe aan je favorieten in de Sonos-app.</p>'}</section></div>`,
  weer: () => { const w = H.weather, D = w.days || [], lo = Math.min(...D.map(d => d.min)), hi = Math.max(...D.map(d => d.max)), sp = Math.max(1, hi - lo);
    return head(w.icon || 'cloud', 'Weer', `<span class="mute" style="padding-right:12px">${nl(H.heating.out)}° buiten${w.now ? ', ' + w.now.toLowerCase() : ''}</span><button class="pill" data-a="winter" aria-pressed="${winter()}">${ic('snowy')}Winteranimatie</button>`) + (D.length ? `<div class="wx sc"><section class="box"><h2>Komende 24 uur</h2><div class="hrs">${w.hours.map(([i, t, at, r]) => `<div><span class="mute num">${String(new Date(at).getHours()).padStart(2, '0')}:00</span>${ic(i)}<b class="num">${t}°</b><span class="rn num">${r >= 10 ? r + '%' : ''}</span></div>`).join('')}</div></section>
    <section class="box days"><h2>Komende 7 dagen</h2>${D.map(d => `<div><b>${dayName(d.date, true)}</b>${ic(d.icon)}<span class="tx mute">${d.text}</span><span class="rn num">${d.rain >= 10 ? ic('drop') + d.rain + '%' : ''}</span><span class="num mute">${d.min}°</span><span class="rg"><i style="left:${(d.min - lo) / sp * 100}%;right:${(hi - d.max) / sp * 100}%"></i></span><b class="num">${d.max}°</b></div>`).join('')}<p class="mute" style="margin-top:12px;font-size:13px">Bron: Open-Meteo.com</p></section></div>` : '<div class="box"><p class="mute">De weersvoorspelling is nu niet beschikbaar. Ik probeer het straks opnieuw.</p></div>'); },
  sfeer: () => { const s = H.scenes.find(x => x.id === ui.sc) || H.scenes[0], e = edit(s), L = Object.values(H.lights).filter(l => e.rooms.includes(l.room)), B = Object.values(H.blinds).filter(b => e.rooms.includes(b.room)), on = L.filter(l => l.on).length;
    const sub = x => !x.set ? 'Nog niet ingesteld' : [x.on + ' van ' + x.lights + ' lampen aan', x.blinds && x.blinds + (x.blinds > 1 ? ' gordijnen' : ' gordijn'), x.music.do === 'speel' ? x.music.name : x.music.do === 'stop' ? 'muziek uit' : ''].filter(Boolean).join(', ');
    return head('film', 'Sfeerknoppen') + `<div class="two"><div class="stack sc">${H.scenes.map(x => `<button class="tile scn" aria-pressed="${x.id === s.id}" data-a="sc" data-v="${x.id}">${ic(x.icon)}<div><h3>${x.name}</h3><span class="mute">${sub(x)}</span></div></button>`).join('')}</div>
    <div class="box sc edit"><h2>${s.name} instellen</h2><p class="mute">Zet eerst de lampen, gordijnen en het volume zoals je het wilt. Kies hieronder wat bij deze sfeer hoort en tik op Bewaren.</p>
    <h3>Kamers</h3><div class="picks">${H.rooms.filter(r => inRoom('lights', r.id).length || inRoom('blinds', r.id).length).map(r => `<button class="pill" aria-pressed="${e.rooms.includes(r.id)}" data-a="scroom" data-v="${r.id}">${r.name}</button>`).join('')}</div>
    <h3>Gordijnen</h3><div class="picks">${[['1', 'Mee instellen'], ['', 'Niet aanraken']].map(([v, n]) => `<button class="pill" aria-pressed="${e.blinds === !!v}" data-a="scblind" data-v="${v}">${n}</button>`).join('')}</div>
    <h3>Muziek</h3><div class="picks">${[['geen', 'Niet aanraken'], ['stop', 'Stoppen'], ...H.favorites.map(f => [f.id, f.name])].map(([v, n]) => `<button class="pill" aria-pressed="${e.music === v}" data-a="scmusic" data-v="${v}">${n}</button>`).join('')}</div>
    <p class="now2"><b>Nu bewaren:</b> ${e.rooms.length ? `${on} van ${L.length} lampen aan${e.blinds && B.length ? ', ' + B.map(b => b.name + ' ' + (b.pos === 0 ? 'dicht' : b.pos === 100 ? 'open' : b.pos + '% open')).join(', ') : ''}` : 'kies eerst een kamer'}</p>
    <div class="picks"><button class="pill dark" data-a="scsave">${ic('check')}Bewaren</button>${s.set ? `<button class="pill" data-a="scene" data-v="${s.id}">${ic('play')}Uitproberen</button><button class="pill" data-a="scclear">${ic('trashcan')}Wissen</button>` : ''}</div></div></div>`; },
  wifi: () => { const W = H.wifi, off = W.filter(w => !w.up), sum = k => W.reduce((n, w) => n + (w[k] || 0), 0), sig = (s, b) => s ? row('wifi', b, s === 'Zwak' ? '<span class="warn">Zwak</span>' : s) : '';
    return head('wifi', 'Wifi', `<span class="mute" style="padding-right:12px">${off.length ? off.map(w => w.name).join(', ') + (off.length > 1 ? ' zijn' : ' is') + ' niet verbonden' : 'Alle ' + W.length + ' punten verbonden'}</span>`) + `<div class="two"><div class="stack sc"><div class="box stat"><h2>Toestellen</h2><div class="big num" style="margin:8px 0">${sum('clients')}</div><span class="mute">Nu op de wifi</span></div>
    <div class="box list"><h2>Verkeer nu</h2>${row('down', 'Downloaden', nl(sum('down')) + ' Mbit/s') + row('up', 'Uploaden', nl(sum('upload')) + ' Mbit/s')}<p class="mute" style="margin-top:10px">Wat jullie toestellen nu verbruiken, niet de maximale snelheid.</p></div></div>
    <div class="decos sc">${W.map(w => `<section class="box deco"><div class="row sp"><div><h2>${w.name}</h2><span class="mute">${[w.model, w.link].filter(Boolean).join(', ')}</span></div>${w.up ? `<b class="num cnt2">${w.clients ?? '–'}</b>` : '<b class="warn">Niet verbonden</b>'}</div>${w.up ? `<div class="list">${sig(w.s5, 'Signaal 5 GHz') + sig(w.s2, 'Signaal 2,4 GHz')}</div><div class="names">${w.names.map(n => `<span>${n}</span>`).join('') || '<span class="none mute">Geen toestellen verbonden</span>'}</div>` : ''}</section>`).join('')}</div></div>`; },
  robot: () => { const v = H.vac, busy = v.state === 'Bezig'; return head('vac', H.vac.name) + `<div class="two"><div class="stack sc"><div class="box stat"><h2>${busy ? 'Aan het schoonmaken' : v.state}</h2><div class="big num" style="margin:8px 0">${v.bat}%</div><span class="mute">Batterij</span><div class="row" style="margin-top:16px"><button class="pill dark" style="flex:1" data-a="vac" data-v="${busy ? 'stop' : 'start'}">${ic(busy ? 'pause' : 'play')}${busy ? 'Stoppen' : v.rooms.length ? 'Start ' + v.rooms.length + (v.rooms.length > 1 ? ' kamers' : ' kamer') : 'Start overal'}</button><button class="pill" data-a="vac" data-v="dock">${ic('dock')}Naar dock</button></div></div>
    <div class="box" style="flex:1"><h2>Onderdelen</h2>${v.parts.map(([n, p]) => `<div style="margin-top:14px"><div class="row sp"><span>${n}</span><b>${p}%</b></div><div class="batt" style="--v:${p}%;height:10px;margin-top:4px"><i></i></div></div>`).join('')}</div></div>
    ${LIVE ? `<div class="box list"><h2>Laatste beurt</h2>${row('home', 'Schoongemaakt', (v.area ?? '–') + ' m²')}${row('clock', 'Duur', (v.minutes ?? '–') + ' min')}${row('bell', 'Melding', v.error || 'Geen')}</div></div>` : `<div class="box stack"><div><h2>Kies kamers</h2><span class="mute">Voorbeeldindeling, de echte kaart komt uit de Dreame-app</span></div><div class="plan">${['Woonkamer', 'Keuken', 'Gang', 'Eetkamer', 'Toilet'].map(n => `<button aria-pressed="${v.rooms.includes(n)}" data-a="vacroom" data-v="${n}">${n}</button>`).join('')}</div></div></div>`}`; }
};
const auto = id => { const c = H.cars[id].shape === 'laag' ? ['#d9dde1', '#aeb6bd'] : ['#5d7f78', '#42605a'], n = isNight();
  const body = H.cars[id].shape === 'laag' ? 'M22 128C24 104 40 97 92 91C128 62 164 48 216 48C270 48 312 66 344 86C368 90 380 98 380 128C380 137 374 140 366 140H36C26 140 22 136 22 128Z' : 'M22 128C22 100 34 92 86 86L122 48C130 41 142 38 156 38H300C322 38 336 48 350 82C374 88 380 100 380 128C380 137 374 140 366 140H36C26 140 22 136 22 128Z';
  const glass = H.cars[id].shape === 'laag' ? 'M112 90C144 67 174 58 214 58C258 58 292 70 318 87Z' : 'M104 84L132 54C137 50 144 48 154 48H296C312 48 322 58 331 82Z';
  return `<svg class="auto" viewBox="0 0 400 170" role="img" aria-label="Tekening van de ${H.cars[id].name}"><ellipse cx="200" cy="158" rx="184" ry="8" fill="#000" opacity="${n ? .4 : .16}"/><path d="${body}" fill="${c[0]}"/><path d="M22 128C22 118 25 112 30 108H375C379 114 380 120 380 128C380 137 374 140 366 140H36C26 140 22 136 22 128Z" fill="${c[1]}"/><path d="${glass}" fill="#26313c"/><path d="M212 ${H.cars[id].shape === 'laag' ? 57 : 47}V108" stroke="${c[0]}" stroke-width="7"/><path d="M214 108V138M130 100V138" stroke="#0003" stroke-width="2" fill="none"/><path d="M27 106L58 99" stroke="#fff" stroke-width="5" stroke-linecap="round"/><path d="M378 104H350" stroke="#d8392f" stroke-width="5" stroke-linecap="round"/>${[92, 308].map(x => `<circle cx="${x}" cy="136" r="26" fill="#1d2228"/><circle cx="${x}" cy="136" r="16" fill="#9aa3ab"/><circle cx="${x}" cy="136" r="5" fill="#1d2228"/>`).join('')}</svg>`; };

function drawChart() { const s = $('#chart'), { start, v: P } = pow(); if (!s || P.length < 2) return; const w = s.clientWidth, h = s.clientHeight, L = 46, B = 26, T = 24;
  const top = Math.max(...P), step = top > 5000 ? 5000 : top > 2000 ? 2000 : 1000, mx = Math.ceil(top / step) * step, low = Math.min(...P), mn = Math.min(-mx / 10, low * 1.1);
  const x = i => L + i / (P.length - 1) * (w - L - 8), y = v => T + (mx - v) / (mx - mn) * (h - T - B), pts = P.map((v, i) => `${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('L'), pi = P.indexOf(top);
  let g = ''; for (let v = 0; v <= mx; v += step) g += `<path d="M${L} ${y(v)}H${w - 8}" stroke="var(--track)"/><text x="0" y="${y(v) + 5}">${v / 1000} kW</text>`;
  P.forEach((_, i) => { const d = new Date(start + i * 300000); if (d.getHours() % 4 === 0 && d.getMinutes() < 5 && x(i) > L + 14 && x(i) < w - 26) g += `<text x="${x(i)}" y="${h - 4}" text-anchor="middle">${String(d.getHours()).padStart(2, '0')}:00</text>`; });
  const right = x(pi) > w - 90;
  s.innerHTML = `${g}<path d="M${L} ${y(0)}L${pts}L${w - 8} ${y(0)}Z" fill="var(--amber)" opacity=".35"/><path d="M${pts}" fill="none" stroke="var(--amber)" stroke-width="2.5" stroke-linejoin="round"/><circle cx="${x(pi)}" cy="${y(top)}" r="5" fill="var(--ink)"/><text x="${x(pi) + (right ? -12 : 12)}" y="${y(top) + 5}" text-anchor="${right ? 'end' : 'start'}" style="fill:var(--ink);font-weight:650;font-size:15px">${nl(top / 1000)} kW</text>`; }

/* tekenen: alleen verschillen toepassen zodat overgangen en focus blijven */
function morph(a, b) {
  for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
  kids(a, b);
}
function kids(a, b) { const A = [...a.childNodes], B = [...b.childNodes];
  B.forEach((n, i) => { const o = A[i]; if (!o) a.append(n); else if (o.nodeType !== n.nodeType || o.nodeName !== n.nodeName) o.replaceWith(n); else if (n.nodeType === 3) { if (o.data !== n.data) o.data = n.data; } else if (n.id !== 'chart') morph(o, n); });
  A.slice(B.length).forEach(n => n.remove()); }
const put = (sel, html, fresh) => { const e = $(sel); if (fresh) { e.innerHTML = html; return; } const t = document.createElement('template'); t.innerHTML = html; if (e.namespaceURI) kids(e, t.content); };
const DOCK = () => [['', 'home', 'Thuis'], ['lampen', 'bulb', 'Lampen'], ['gordijnen', 'blind', 'Gordijnen'], ['verwarming', 'heat', 'Warmte'], ['muziek', 'music', 'Muziek'], ['energie', 'bolt', 'Energie'], ['autos', 'car', "Auto's"], ['veilig', 'cam', 'Veiligheid'], ['robot', 'vac', H.vac.name], ...(H.wifi?.length ? [['wifi', 'wifi', 'Wifi']] : []), ...(GP ? [['moestuin', 'sprout', 'Moestuin']] : [])];
const phone = () => innerWidth <= 600;
// Telefoon: vijf knoppen onderaan, de rest onder Meer
const MAIN = ['', 'lampen', 'muziek', 'veilig'];
const dock = () => phone() ? [...DOCK().filter(d => MAIN.includes(d[0])), ['meer', 'menu', 'Meer']] : DOCK();
const inMore = v => phone() && v && !MAIN.includes(v) && v !== 'weer' && v !== 'sfeer';
pops.meer = () => { const B = Object.values(H.blinds), open = B.filter(b => b.pos > 0).length, T = GP && GP.tasks.find(t => !gDone(t[0]));
  const sub = { gordijnen: open ? open + ' van ' + B.length + ' open' : 'Alles dicht', verwarming: nl(H.heating.now) + '°, ingesteld op ' + nl(H.heating.set, 0) + '°', energie: watt(H.energy.now) + ' van het net', autos: Object.values(H.cars).map(c => c.name + ' ' + (c.bat ?? '–') + '%').join(', '), robot: H.vac.state + ', ' + H.vac.bat + '%', wifi: H.wifi?.some(w => !w.up) ? 'Een punt is niet verbonden' : (H.wifi || []).reduce((n, w) => n + (w.clients || 0), 0) + ' toestellen verbonden', moestuin: T ? T[2] + ': ' + T[3] : 'Alles is klaar', agenda: soon()[0] ? soon()[0].day + ': ' + soon()[0].title : 'Niets vandaag en morgen' };
  return head('menu', 'Meer') + `<div class="menu">${[...DOCK().filter(d => !MAIN.includes(d[0])), ...(H.agenda.length || H.agendaNote ? [['agenda', 'cal', 'Agenda']] : [])].map(([v, i, t]) => `<button class="tile" data-a="pop" data-v="${v}">${ic(i)}<div><h3>${t}</h3><span class="mute">${sub[v]}</span></div></button>`).join('')}</div>`; };
// Winteranimatie: vanzelf van december tot en met februari en als het sneeuwt. Een andere keuze geldt alleen voor dit toestel.
const winterAuto = () => [11, 0, 1].includes(now().getMonth()) || H.weather.icon === 'snowy';
const winterPick = v => { try { if (v === undefined) return localStorage.getItem('winter'); if (v) localStorage.setItem('winter', v); else localStorage.removeItem('winter'); } catch {} return null; };
const winter = () => { const p = winterPick(); return p ? p === 'aan' : winterAuto(); };
let last = {};
function render() {
  if (phone()) ui.idle = false;
  document.body.classList.toggle('n', isNight());
  put('#app', ui.room ? room(ui.room) : home(), last.room !== ui.room);
  put('#dock', dock().map(([v, i, t]) => `<button aria-current="${((ui.pop || '') === v || v === 'meer' && !!inMore(ui.pop)) && !(v === '' && ui.room)}" data-a="${v ? 'pop' : 'home'}" data-v="${v}">${ic(i)}${t}</button>`).join(''));
  put('#pop', ui.pop ? `<div class="sheet" role="dialog" aria-label="${ui.pop}">${pops[ui.pop]()}</div>` : '', last.pop !== ui.pop);
  const alarmBar = LIVE && H.alerts.length ? `<div class="row" style="padding:10px;color:var(--red);font-size:20px">${ic('smoke')}<b>${H.alerts.join('. ')}</b></div>` : LIVE && !H.online ? `<div class="row" style="padding:6px 10px">${ic('close')}<b>Geen verbinding met Homey, ik blijf proberen</b></div>` : '';
  const count = ui.count ? `<div class="row sp" role="alert" style="padding:8px 8px 8px 14px"><div class="row"><span class="cnt num">${ui.count}</span><b>Alarm gaat aan</b></div><button class="pill dark" style="min-height:60px;padding:0 28px" data-a="cancel">Annuleren</button></div>` : '';
  put('#toast', count + (alarmBar || (count ? '' : ui.toast) || ''));
  put('#idle', ui.idle ? `<div class="t">${time()}</div><p>${day()}</p><p>${nl(H.heating.out)}° buiten, ${alarmText[H.alarm].toLowerCase()}</p>${H.notices.slice(0, 3).map(n => `<p class="in ${n.urgent ? 'urgent' : ''}">${ic(n.icon)}${n.text}</p>`).join('')}` : '');
  if (last.room !== ui.room && ui.room) { const t = $('#tabs'), c = t.querySelector('[aria-current=true]'); t.scrollLeft = c.offsetLeft - t.offsetLeft - t.clientWidth / 2 + c.clientWidth / 2; }
  if (phone() && (last.room !== ui.room || last.pop !== ui.pop)) { $('#pop').scrollTop = 0; if (last.room !== ui.room) $('#app').scrollTop = 0; }
  last = { room: ui.room, pop: ui.pop }; drawChart(); WINTER.show(!winter() ? '' : ui.idle ? 'rust' : ui.room || ui.pop ? '' : 'thuis');
}
let tt; const toast = (html, ms = 3000) => { ui.toast = html; clearTimeout(tt); tt = setTimeout(() => { ui.toast = null; render(); }, ms); };
const say = (i, t) => toast(`<div class="row" style="padding:6px 10px">${ic(i)}<b>${t}</b></div>`);

/* opdrachten naar Homey. Het scherm reageert meteen; daarna volgt de echte stand van de server. */
let hold = 0, waiting = null, holdT;
const apply = st => { const was = new Set(H.notices.map(n => n.id)); Object.assign(H, clean(st)); if (st.alerts.length || st.notices.some(n => n.urgent && !was.has(n.id))) ui.idle = false; render(); };
const incoming = st => { waiting = st; clearTimeout(holdT); const wait = drag ? 500 : hold - Date.now(); if (wait > 0 && !st.alerts.length) holdT = setTimeout(() => waiting && incoming(waiting), wait); else { waiting = null; apply(st); } };
async function post(url, body) { try { const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Dat lukte niet'); return true; }
  catch (e) { hold = 0; if (waiting) incoming(waiting); say('close', e instanceof TypeError ? 'Geen verbinding met het dashboard' : clean(e.message)); render(); return false; } }
const send = c => { if (!LIVE) return Promise.resolve(true); hold = Date.now() + 3000; return post('/api/command', c); };
const commit = k => { const [t, id] = k.split('.'); if (t === 'vol') send({ type: 'sonos', vol: H.sonos.vol }); if (t === 'blind') send({ type: 'blind', id, pos: H.blinds[id].pos }); if (t === 'light') { const l = H.lights[id]; send({ type: 'light', id, dim: l.on ? l.dim : 0 }); } if (t === 'heat') send({ type: 'heat', set: H.heating.set }); };

/* acties */
const setLights = (list, on) => list.forEach(([, l]) => { l.on = on; });
const setTemp = t => { const h = H.heating; h.set = clamp(Math.round(t), T0, T1); if (!LIVE) h.burner = h.set >= h.now - .5; h.prog = { 19: 'dag', 17: 'nacht', 21: 'comfort' }[h.set] || ''; };
const arm = v => send({ type: 'alarm', mode: v }).then(ok => { hold = 0; if (ok) { say('shield', alarmText[v] + ' wordt ingeschakeld'); render(); } });
// Weg: 10 seconden bedenktijd voor het alarm aangaat
let cT; const stopCount = () => { clearInterval(cT); ui.count = null; };
const leave = () => { if (ui.count) return; const o = openDoors(); if (o.length) { say('dooropen', o[0].name + ' staat nog open'); return; } ui.pin = null; ui.count = 10; cT = setInterval(() => { if (--ui.count <= 0) { stopCount(); if (LIVE) arm('weg'); else { H.alarm = 'weg'; say('shield', 'Alarm weg ingeschakeld'); } } render(); }, 1000); };
const gSend = c => { if (LIVE) send({ type: 'garden', ...c }).then(ok => { if (ok) hold = 0; }); };
// keuze per sfeer tot er bewaard wordt
const edits = {}, edit = s => edits[s.id] ||= { rooms: s.set ? [...s.rooms] : { film: ['woonkamer'], eten: ['woonkamer', 'keuken'] }[s.id]?.filter(r => H.rooms.some(x => x.id === r)) || [], blinds: s.set ? s.blinds > 0 : true, music: s.music.do === 'speel' ? s.music.id : s.music.do };
const curSc = () => H.scenes.find(x => x.id === ui.sc) || H.scenes[0];
const act = {
  sc(v) { ui.sc = v; }, scroom(r) { const e = edit(curSc()), i = e.rooms.indexOf(r); i < 0 ? e.rooms.push(r) : e.rooms.splice(i, 1); }, scblind(v) { edit(curSc()).blinds = !!v; }, scmusic(v) { edit(curSc()).music = v; },
  scsave() { const s = curSc(), e = edit(s); if (!e.rooms.length) { say('close', 'Kies minstens één kamer'); return; } if (LIVE) send({ type: 'scene', do: 'save', id: s.id, ...e }).then(ok => { hold = 0; if (ok) { delete edits[s.id]; say('check', s.name + ' is bewaard'); render(); } }); },
  scclear() { const s = curSc(); if (LIVE) send({ type: 'scene', do: 'clear', id: s.id }).then(ok => { hold = 0; if (ok) { delete edits[s.id]; say('check', s.name + ' is gewist'); render(); } }); },
  scene(id) { const s = H.scenes.find(x => x.id === id); if (!s.set) { ui.sc = id; ui.pop = 'sfeer'; return; } ui.flash = 's.' + id; setTimeout(() => { ui.flash = null; render(); }, 1200); if (LIVE) send({ type: 'scene', do: 'run', id }).then(ok => { hold = 0; if (ok) { say(s.icon, s.name + ' staat aan'); render(); } }); },
  gt(v) { ui.gt = v; }, gm(v) { ui.gm = +v; ui.gt = 'taken'; },
  gcheck(id) { const done = !gDone(id); if (done) H.garden.done[id] = Date.now(); else delete H.garden.done[id]; gSend({ do: 'check', id, done }); },
  gdel(id) { H.garden.own = H.garden.own.filter(o => o.id !== id); gSend({ do: 'remove', id }); },
  cancel() { stopCount(); say('shieldoff', 'Alarm blijft uit'); }, dismiss(id) { H.notices = H.notices.filter(n => n.id !== id); send({ type: 'dismiss', id }); },
  home() { ui.pop = null; ui.room = null; ui.pin = null; }, room(v) { ui.room = v; ui.pop = null; }, pop(v) { ui.pop = v; ui.pin = null; }, close() { ui.pop = inMore(ui.pop) && ui.pop !== 'meer' ? 'meer' : null; ui.pin = null; },
  winter() { const on = !winter(); winterPick(on === winterAuto() ? '' : on ? 'aan' : 'uit'); say('snowy', on ? 'Winteranimatie staat aan' : 'Winteranimatie staat uit'); },
  night() { ui.night = !isNight(); }, idle() { ui.idle = true; },
  toggle(v) { const [s, id] = v.split('.'), d = H[s][id]; d.on = !d.on; if (d.on && d.dim === 0) d.dim = 50; send({ type: s === 'lights' ? 'light' : 'switch', id, on: d.on }); },
  color(v) { const [id, c] = v.split(','); H.lights[id].color = c; send({ type: 'light', id, color: c }); },
  roomlights(r) { const on = !roomLights(r); setLights(inRoom('lights', r), on); send({ type: 'lights', room: r, on }); }, alloff() { setLights(Object.entries(H.lights), false); send({ type: 'lights', on: false }); },
  blind(v) { const [id, p] = v.split(','); H.blinds[id].pos = +p; commit('blind.' + id); }, blinds(v) { Object.values(H.blinds).forEach(b => b.pos = +v); send({ type: 'blinds', pos: +v }); },
  roomblinds(r) { const B = inRoom('blinds', r), o = B.some(([, b]) => b.pos); B.forEach(([, b]) => b.pos = o ? 0 : 100); send({ type: 'blinds', room: r, pos: o ? 0 : 100 }); },
  temp(v) { setTemp(H.heating.set + +v); commit('heat'); }, prog(v) { setTemp({ dag: 19, nacht: 17, comfort: 21 }[v]); commit('heat'); },
  fav(id) { const f = H.favorites.find(x => x.id === id); ui.fav = id; if (!LIVE) { H.sonos.playing = true; return; } send({ type: 'favorite', id }).then(ok => { hold = 0; if (ok) say('music', f.name + ' wordt gestart'); else ui.fav = null; render(); }); },
  play() { H.sonos.playing = !H.sonos.playing; send({ type: 'sonos', playing: H.sonos.playing }); }, track(v) { const s = H.sonos; if (LIVE) { send({ type: 'sonos', skip: +v }); return; } s.track = (s.track + +v + H.tracks.length) % H.tracks.length; s.pos = 0; },
  car(v) { const [id, k] = v.split(','), c = H.cars[id]; if (LIVE && k === 'locked' && c.locked) { say('lock', 'Openen kan alleen met je telefoon'); return; } c[k] = !c[k]; send(k === 'locked' ? { type: 'car', id, lock: true } : { type: 'car', id, climate: c.climate }); },
  vacroom(n) { const r = H.vac.rooms, i = r.indexOf(n); i < 0 ? r.push(n) : r.splice(i, 1); },
  vac(v) { H.vac.state = { start: 'Bezig', stop: 'Gestopt', dock: 'Onderweg naar dock' }[v]; send({ type: 'vac', do: v }); },
  alarm(v) { if (v === H.alarm) return; if (v === 'weg') { leave(); return; } if (ui.count) stopCount(); if (v === 'uit') ui.pin = ''; else if (LIVE) arm(v); else { H.alarm = v; say('shield', alarmText[v] + ' ingeschakeld'); } },
  key(v) { if (v === 'x') ui.pin = null; else if (v === 'd') ui.pin = ui.pin.slice(0, -1); else { ui.pin += v; if (ui.pin.length === 4 && LIVE) { const pin = ui.pin; ui.pin = null; post('/api/disarm', { pin }).then(ok => { if (ok) { say('shieldoff', 'Alarm wordt uitgeschakeld'); render(); } }); } else if (ui.pin.length === 4) { H.alarm = 'uit'; ui.pin = null; say('shieldoff', 'Alarm uitgeschakeld'); } } },
  bell() { ui.idle = false; wake(); toast(`<img alt="Beeld van de voordeur" src="${LIVE ? '/cam/bel?t=' + Date.now() : `img/voordeur${isNight() ? '-nacht' : ''}.jpg`}"><div class="row sp" style="padding:0 6px"><div class="row">${ic('bell')}<b>Er wordt aangebeld</b></div><button class="pill dark" data-a="hush">Sluiten</button></div>`, 12000); }, hush() { ui.toast = null; },
  flow(v) { const L = H.lights, S = H.switches; if (v === 'weg') { if (H.alarm === 'weg') say('shield', 'Alarm weg staat al aan'); else leave(); return; } if (LIVE) { ui.flash = v; setTimeout(() => { ui.flash = null; render(); }, 900); send({ type: 'flow', id: v }).then(ok => { hold = 0; if (ok) { say('home', { opstaan: 'Opstaan gestart', slapen: 'Slapen gestart', bad: 'Badkamer gewisseld' }[v]); render(); } }); return; }
    if (v === 'opstaan') { H.blinds.slaap.pos = 100; L.rek.on = true; S.verwB.on = true; say('rise', 'Opstaan: gordijnen open, badkamer warm'); }
    if (v === 'slapen') { L.kaarsS.on = L.ledbed.on = S.tvS.on = false; say('bed', 'Slaapkamer staat uit'); }
    if (v === 'bad') { const on = !S.verwB.on; S.verwB.on = L.rek.on = on; if (on) L.rek.dim = 100; say('shower', on ? 'Badkamer aan' : 'Badkamer uit'); }
    if (v === 'weg') { const o = openDoors(); if (o.length) say('dooropen', o[0].name + ' staat nog open'); else { H.alarm = 'weg'; say('exit', 'Alarm weg ingeschakeld'); } }
    ui.flash = v; setTimeout(() => { ui.flash = null; render(); }, 900); }
};
const slide = (k, v) => { v = clamp(Math.round(v), 0, 100); const [t, id] = k.split('.'); if (t === 'vol') H.sonos.vol = v; if (t === 'blind') H.blinds[id].pos = v; if (t === 'light') { const l = H.lights[id]; l.on = v > 0; if (v) l.dim = v; } };
addEventListener('click', e => { if (ui.idle) return; const b = e.target.closest('[data-a]'); if (!b) return; act[b.dataset.a](b.dataset.v); render(); });

/* slepen */
let drag = null, idleT;
const wake = () => { clearTimeout(idleT); if (phone()) return; idleT = setTimeout(() => { ui.idle = true; ui.pop = null; ui.room = null; ui.pin = null; render(); }, 180000); };
const sld = (el, e) => { const r = el.getBoundingClientRect(); slide(el.dataset.s, (e.clientX - r.left) / r.width * 100); };
const dl = (el, e) => { const r = el.getBoundingClientRect(), k = r.width / 400; let a = Math.atan2(e.clientY - r.top - 200 * k, e.clientX - r.left - 200 * k) * 180 / Math.PI; if (a < 90) a += 360; if (a > 360) a -= 0; setTemp(T0 + (clamp(a, A0, A1) - A0) / (A1 - A0) * (T1 - T0)); };
addEventListener('pointerdown', e => { wake(); if (ui.idle) { return; } const s = e.target.closest('[data-s]'), d = e.target.closest('[data-dial]');
  if (s) { drag = { el: s, x: e.clientX, f: sld }; } else if (d) { drag = { el: d, f: dl }; dl(d, e); render(); } });
addEventListener('pointermove', e => { if (!drag) return; if (drag.x != null && !drag.on && Math.abs(e.clientX - drag.x) < 5) return; drag.on = true; drag.f(drag.el, e); render(); });
addEventListener('pointerup', e => { if (ui.idle) { setTimeout(() => { ui.idle = false; render(); }, 30); return; } if (drag) { drag.f(drag.el, e); const k = drag.el.dataset.s || 'heat'; drag = null; commit(k); render(); } });
addEventListener('pointercancel', () => { drag = null; });
addEventListener('keydown', e => { wake(); if (ui.idle) { ui.idle = false; render(); e.preventDefault(); return; } if (e.key === 'Escape') { act.close(); render(); return; }
  const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key], s = e.target.closest?.('[role=slider]'); if (!d || !s) return; e.preventDefault(); if (s.dataset.s) { slide(s.dataset.s, +s.getAttribute('aria-valuenow') + d * 5); commit(s.dataset.s); } else { setTemp(H.heating.set + d); commit('heat'); } render(); });
addEventListener('submit', e => { if (e.target.id !== 'gadd') return; e.preventDefault(); const i = $('#gtext'), text = i.value.trim(), month = gMonth(); if (!text) return; const put = () => { i.value = ''; i.blur(); render(); };
  if (LIVE) send({ type: 'garden', do: 'add', month, text }).then(ok => { if (ok) { hold = 0; put(); } }); else { H.garden.own.push({ id: 'e-' + Date.now(), month, text: clean(text) }); put(); } });
addEventListener('resize', render);
setInterval(() => { if (drag) return; const s = H.sonos; if (s.playing) { s.pos++; if (!LIVE && s.pos >= H.tracks[s.track].len) act.track(1); } if (s.playing || now().getSeconds() === 0) render(); }, 1000);
wake(); render();
document.addEventListener('error', e => { if (e.target.closest?.('.cover')) e.target.style.opacity = 0; }, true);
if (LIVE) { const es = new EventSource('/api/events'); es.addEventListener('state', e => incoming(JSON.parse(e.data))); es.addEventListener('bell', () => { act.bell(); render(); }); es.onerror = () => { if (H.online) { H.online = false; render(); } if (es.readyState === 2) setTimeout(() => location.reload(), 15000); }; }
}
