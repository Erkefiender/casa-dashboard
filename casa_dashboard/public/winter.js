'use strict';
// Winteranimatie: sneeuw, een kindje dat een sneeuwman maakt en een sneeuwruimer. Eén verhaaltje duurt LOOP seconden.
// Alles volgt uit de tijd, dus er hoeft niets onthouden te worden. Figuren staan in eenheden van 1/100 van hun schaal, met de grond op y = 0.
const WINTER = (() => {
  const LOOP = 110, PLOW = 68, PLOW_T = 16, TAU = Math.PI * 2;
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), cv = document.getElementById('winter'), c = cv.getContext('2d');
  const part = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a))), mix = (a, b, k) => a + (b - a) * k, soft = k => k * k * (3 - 2 * k);
  const FLAKES = Array.from({ length: 150 }, () => ({ x: Math.random(), y: Math.random(), z: Math.random(), p: Math.random() * TAU }));
  let mode = '', W = 0, H = 0, D = 1, U = 1, X = 0, raf = 0, prev = 0, figures = true;

  const oval = (x, y, rx, ry, f, a = 0) => { c.fillStyle = f; c.beginPath(); c.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), a, 0, TAU); c.fill(); };
  const box = (x, y, w, h, r, f) => { c.fillStyle = f; c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.fill(); };
  const line = (p, w, s) => { c.strokeStyle = s; c.lineWidth = w; c.lineCap = c.lineJoin = 'round'; c.beginPath(); p.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.stroke(); };
  const poly = (p, f) => { c.fillStyle = f; c.beginPath(); p.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); c.fill(); };
  const at = (x, y, f, sx = 1, sy = 1) => { c.save(); c.translate(x, y); c.scale(sx, sy); f(); c.restore(); };

  function ball(x, y, r, roll = 0) {
    const g = c.createRadialGradient(x - r * .35, y - r * .4, r * .1, x, y, r); g.addColorStop(0, '#fff'); g.addColorStop(.6, '#eef4fb'); g.addColorStop(1, '#b9cbe0');
    oval(x, y, r, r, g); if (roll) for (const a of [0, 2.1, 4.2]) oval(x + Math.cos(roll + a) * r * .55, y + Math.sin(roll + a) * r * .55, r * .13, r * .09, 'rgba(140,165,195,.5)', roll + a);
  }
  // arms: duwen, juichen, zwaaien of los
  function kid(x, y, dir, t, walking, arms) { at(x, y, () => {
    const s = walking ? Math.sin(t * 9) : 0, bob = walking ? Math.abs(Math.cos(t * 9)) * 1.5 : 0;
    for (const k of [-1, 1]) { const f = s * k * 7; line([[k * 2, -18], [f + k * 2, -3]], 7, k < 0 ? '#26365c' : '#2f4473'); oval(f + k * 2 + 2, -2, 5.5, 3.4, '#5b3a26'); }
    c.translate(0, -bob);
    const hand = a => { line([[0, -31], a], 6, '#c33229'); oval(a[0], a[1], 3.6, 3.6, '#f2b134'); };
    const up = Math.sin(t * 11) * 3, A = { duwen: [[14, -27], [15, -22]], juichen: [[-13, -48 + up], [13, -48 - up]], zwaaien: [[-9, -20], [12 + up, -49]], los: [[-7 - s * 5, -20], [7 + s * 5, -20]] }[arms];
    hand(A[0]);
    poly([[-8, -35], [8, -35], [11, -15], [-11, -15]], '#e0453a'); box(-11, -18, 22, 4, 2, '#fff'); oval(0, -35, 8, 4, '#e0453a');
    hand(A[1]);
    oval(1, -45, 9.5, 9.5, '#f6cfae'); oval(5, -45.5, 1.2, 1.6, '#2a2320'); oval(3, -41.5, 2.2, 1.5, '#ef9d8d'); line([[6, -41.2], [8, -42]], 1, '#9c4a3c');
    line([[-7, -37], [7, -37]], 5, '#f2b134'); line([[-6, -36], [-13, -31 + s * 2]], 4, '#f2b134');
    c.fillStyle = '#2f7fe0'; c.beginPath(); c.arc(0, -47, 10.5, Math.PI, 0); c.fill(); box(-11.5, -50, 23, 5, 2.5, '#fff'); oval(0, -59, 4, 4, '#fff');
  }, dir * .88, .88); }
  function dress(t) { // wat de sneeuwman krijgt, stuk voor stuk
    const pop = (a, x, y, f) => { const k = part(t, a, a + .35); if (k) { const s = k < 1 ? k * 1.25 : 1; at(x, y, f, s, s); } };
    pop(39.5, 0, -47, () => { const w = t > 68 && t < 86 || t > 44 && t < 53 ? Math.sin(t * 8) * 5 : 0; line([[-12, 0], [-25, -10]], 2, '#6b4a2f'); line([[-21, -7], [-25, -3]], 1.5, '#6b4a2f'); line([[12, 0], [25, -12 + w]], 2, '#6b4a2f'); line([[21, -8 + w * .7], [27, -5 + w]], 1.5, '#6b4a2f'); });
    pop(40.3, 0, -70, () => { oval(-3.5, 0, 1.4, 1.7, '#1d2430'); oval(3.5, 0, 1.4, 1.7, '#1d2430'); for (let i = -2; i < 3; i++) oval(i * 2, 6.3 - Math.abs(i) * .7, .8, .8, '#1d2430'); for (const y of [19, 26]) oval(0, y, 1.5, 1.5, '#1d2430'); });
    pop(41.1, 0, -68, () => poly([[0, -1.8], [-13, 1], [0, 2]], '#f08a2c'));
    pop(41.9, 0, -58, () => { line([[-9, 0], [0, 1.5], [9, 0]], 5, '#d8392f'); line([[6, 1], [8, 13]], 5, '#d8392f'); line([[6, 11], [10, 11]], 1.5, '#fff'); });
    pop(42.8, 0, -76, () => { box(-12, -2, 24, 3.5, 1.7, '#3b4662'); box(-8, -17, 16, 16, 2, '#3b4662'); box(-8, -6, 16, 4, 0, '#d8392f'); });
  }
  function story(t) {
    const w = W / U, x0 = X / U, K = 34; // K: plek van het kindje naast de sneeuwman
    // ballen: [start, einde, van, straal begin, straal einde, hoogte op de sneeuwman]
    const B = [[6, 20, -30, 5, 20, -19], [24, 30, w + 25, 5, 14, -48], [33, 39, w + 25, 4, 10.5, -69]], melt = soft(part(t, 100, 108));
    if (t < 108) at(x0, 0, () => { for (const [a, b, from, r0, r1, top] of B) { if (t < a) continue;
      const k = part(t, a, b - (top < -20 ? 1 : 0)), lift = top < -20 ? soft(part(t, b - 1, b)) : 0, r = mix(r0, r1, k), x = mix(from - x0, top < -20 && lift < 1 ? mix(r1 + 9, 0, lift) : 0, k); ball(x, mix(-r + 1, top, lift), r, k < 1 ? x / r || .01 : 0); }
      dress(t); }, 1 + melt * .5, 1 - melt);
    if (t >= 6 && t < 20) { const k = part(t, 6, 20), r = mix(5, 20, k); kid(mix(-30, x0, k) - r - 11, 0, 1, t, true, 'duwen'); }
    else if (t >= 20 && t < 24) kid(mix(x0 - 31, w + 40, part(t, 20.3, 24)), 0, 1, t, t > 20.3, 'los');
    for (const [a, b, r0, r1] of [[24, 30, 5, 14], [33, 39, 4, 10.5]]) if (t >= a && t < b) { const k = part(t, a, b - 1), r = mix(r0, r1, k); kid(mix(w + 25, x0 + r1 + 9, k) + mix(r + 12, 12, part(t, b - 1, b)), 0, -1, t, k < 1, k < 1 ? 'duwen' : 'juichen'); }
    if (t >= 30 && t < 33) kid(mix(x0 + K, w + 30, part(t, 30.3, 33)), 0, 1, t, t > 30.3, 'los');
    if (t >= 39 && t < 44) kid(x0 + K, 0, -1, t, false, 'duwen');
    if (t >= 44 && t < 49) kid(x0 + K, -Math.abs(Math.sin(t * 5)) * 13, -1, t, false, 'juichen');
    if (t >= 49 && t < 50.5) kid(x0 + K, 0, -1, t, false, 'zwaaien');
    if (t >= 50.5 && t < 53) kid(mix(x0 + K, w + 30, part(t, 50.5, 53)), 0, 1, t, true, 'los');
  }
  const LEN = 130, blade = t => mix(0, W / U + LEN + 30, (t - PLOW) / PLOW_T); // voorkant van de ruimer
  function plow(t) { if (t < PLOW || t > PLOW + PLOW_T) return; at(blade(t), 0, () => {
    const j = Math.sin(t * 24) * .5, blink = Math.sin(t * 9) > 0;
    for (let i = 0; i < 9; i++) { const k = (t * 1.6 + i / 9) % 1; oval(-4 + k * 22 + i % 3 * 2, -12 - Math.sin(k * Math.PI) * (16 + i % 4 * 5), 2.6 * (1 - k * .5), 2.6 * (1 - k * .5), 'rgba(255,255,255,.9)'); }
    at(0, j, () => {
      line([[-28, -14], [-8, -11]], 4, '#39424f');
      box(-118, -42, 62, 26, 4, '#e8862a'); poly([[-114, -42], [-60, -42], [-68, -51], [-104, -50]], '#a98e68'); box(-118, -30, 62, 4, 0, '#fff');
      box(-54, -60, 30, 44, 6, '#f29a35'); box(-48, -55, 21, 17, 3, '#bfe0f2'); oval(-37, -44, 5, 5, '#f6cfae'); oval(-37, -48, 5.5, 3, '#35507f'); box(-30, -32, 12, 16, 3, '#f29a35'); oval(-19.5, -26, 2, 3, '#fff3c4');
      { const g = c.createLinearGradient(-18, 0, 34, 0); g.addColorStop(0, 'rgba(255,240,180,.45)'); g.addColorStop(1, 'rgba(255,240,180,0)'); poly([[-18, -28], [34, -38], [34, -10], [-18, -22]], g); }
      box(-44, -65, 9, 5, 2, blink ? '#ffd24a' : '#b9761c'); if (blink) { const g = c.createRadialGradient(-39.5, -63, 1, -39.5, -63, 14); g.addColorStop(0, 'rgba(255,215,90,.7)'); g.addColorStop(1, 'rgba(255,205,70,0)'); oval(-39.5, -63, 14, 14, g); }
      box(-120, -18, 100, 5, 2, '#39424f'); });
    for (const x of [-102, -80, -36]) { oval(x, -9, 9, 9, '#20262f'); oval(x, -9, 4, 4, '#aeb7c2'); const a = blade(t) / 9; line([[x - Math.cos(a) * 3.5, -9 - Math.sin(a) * 3.5], [x + Math.cos(a) * 3.5, -9 + Math.sin(a) * 3.5]], 1.4, '#5b6571'); }
    c.fillStyle = '#d8392f'; c.beginPath(); c.moveTo(-6, -24); c.quadraticCurveTo(-13, -10, 1, 0); c.lineTo(-8, 0); c.quadraticCurveTo(-19, -12, -10, -25); c.fill();
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(-8, 0); c.quadraticCurveTo(-8, -20, 3, -19); c.quadraticCurveTo(18, -15, 30, 0); c.fill();
  }); }
  function ground(t, night) { // de laag groeit sinds de ruimer hier voorbijkwam
    const g = c.createLinearGradient(0, H - 16 * U, 0, H); g.addColorStop(0, night ? '#dfe8f5' : '#fff'); g.addColorStop(1, night ? '#a3b4cf' : '#d3e1f0');
    c.fillStyle = g; c.beginPath(); c.moveTo(0, H);
    for (let x = 0; x <= W + 4; x += 4) { const u = x / U, when = PLOW + PLOW_T * (u + 4) / (W / U + LEN + 30), age = figures ? (t - when + LOOP) % LOOP : 60; c.lineTo(x, H - U * (4 + 9 * (1 - Math.exp(-age / 30)) * (.8 + .2 * Math.sin(u / 23) + .12 * Math.sin(u / 9)))); }
    c.lineTo(W + 4, H); c.fill();
  }
  function snow(s) { const n = mode === 'rust' ? 150 : Math.min(70, Math.round(W / 14)); c.fillStyle = '#fff';
    for (const f of FLAKES.slice(0, n)) { const y = (f.y + s * (.035 + f.z * .05)) % 1 * (H + 20) - 10, x = ((f.x * W + Math.sin(s * .6 + f.p) * 22 + s * 5) % (W + 20) + W + 20) % (W + 20) - 10; c.globalAlpha = .4 + f.z * .5; c.beginPath(); c.arc(x, y, 1.2 + f.z * 2.3, 0, TAU); c.fill(); }
    c.globalAlpha = 1; }

  function size() {
    W = innerWidth; H = innerHeight; D = Math.min(2, devicePixelRatio || 1); cv.width = Math.round(W * D); cv.height = Math.round(H * D);
    const rust = mode === 'rust', d = document.getElementById('dock').getBoundingClientRect(), gap = W - d.right;
    U = rust ? Math.min(2, H * .0024, W * .0022) : .88; X = rust ? W * .84 : d.right + gap * .32;
    figures = rust || gap >= 100; // naast een menubalk over de volle breedte is geen plaats
  }
  function frame(ms) {
    raf = requestAnimationFrame(frame); if (ms - prev < 31) return; prev = ms; // 30 beelden per seconde is genoeg
    const s = ms / 1000, t = s % LOOP;
    c.setTransform(D, 0, 0, D, 0, 0); c.clearRect(0, 0, W, H); snow(s);
    if (figures) { c.save(); c.translate(0, H - 3 * U); c.scale(U, U); plow(t); story(t); c.restore(); }
    ground(t, document.body.classList.contains('n'));
  }
  // m: 'thuis', 'rust' (rustscherm) of '' (uit)
  function show(m) { if (calm.matches) m = ''; if (m === mode) return; mode = m; cv.className = m; cancelAnimationFrame(raf); raf = 0; if (m) { size(); raf = requestAnimationFrame(frame); } }
  const fit = () => { if (mode) size(); };
  addEventListener('resize', fit); new ResizeObserver(fit).observe(document.getElementById('dock')); // de menubalk kan breder worden, bv. met Wifi
  return { show };
})();
