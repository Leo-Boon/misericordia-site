// The guard demo: plays prepared clips (clips/, cut by make_clips.py) as the visitor picks guards and attacks.
{
const $ = i => document.getElementById(i), stage = $('stage'), ret = $('reticle'), say = $('say');
// Clockwise from the top as he sees them, named as in the game: by the way a cut from there travels.
const RING = ['U', 'RD', 'R', 'RU', 'D', 'LU', 'L', 'LD'];
const guardOf = s => s.replace(/\d/, '');   // U1/U2, D1/D2: the same guard with the other foot in front
const FADE = 110, CAN_CUT_IN = 0.45;        // ms of dissolve between clips; s after which a guard change may be left for the next one
// Each guard's attacks under the game's own names: on the left button (cut), wheel up and wheel down.
const MOVES = {U: {up: 'Thrust', cut: 'Overhead'}, D: {up: 'Thrust', cut: 'Upward cut'}};
for (const g of ['RD', 'LD']) MOVES[g] = {up: 'High thrust', cut: 'Downward cut', down: 'Overhead'};
for (const g of ['R', 'L']) MOVES[g] = {up: 'High sweep', cut: 'Middle cut', down: 'Low sweep'};
for (const g of ['RU', 'LU']) MOVES[g] = {up: 'Thrust', cut: 'Upward cut', down: 'Downward cut'};
const KINDS = ['up', 'cut', 'down'];
// The same attacks as the game's attack hint words them.
const HINT = {'High thrust': 'High Thrust', 'Downward cut': 'Downward', 'Upward cut': 'Upward', 'High sweep': 'High', 'Middle cut': 'Middle', 'Low sweep': 'Low'};
const vids = [...stage.querySelectorAll('video')];
let table, front = 0, state = 'R', busy = null, queue = [], run = 0;
const urls = {};

const load = name => urls[name] ??= fetch(`clips/${name}.mp4`).then(r => { if (!r.ok) throw 0; return r.blob(); }).then(b => URL.createObjectURL(b)).catch(() => `clips/${name}.mp4`);

function changeTo(g) {
  const all = Object.entries(table.change).map(([k, name]) => [...k.split('>'), name]).filter(x => guardOf(x[1]) == g);
  return all.find(x => x[0] == state) || all.find(x => guardOf(x[0]) == guardOf(state));
}
function attackFrom(kind, s = state) {
  const t = table[kind], k = t[s] ? s : Object.keys(t).find(x => guardOf(x) == guardOf(s));
  return k && t[k];
}

async function play(name, to, kind) {
  const me = ++run, v = vids[1 - front], old = vids[front];
  const title = kind != 'change' && kind != 'idle' && MOVES[guardOf(state)][kind];
  busy = kind == 'idle' ? null : {kind, title, since: Infinity};
  state = to;
  draw();
  const src = await load(name);
  if (me != run) return;
  v.src = src; v.loop = kind == 'idle';
  v.style.transition = 'none'; v.style.opacity = 0; v.style.zIndex = me; // the new one always fades in over the old
  const over = () => { if (me == run) { busy = null; next(); if (!busy) idle(); } };
  v.onended = v.onerror = over;
  try { await v.play(); } catch { if (me == run) over(); return; }
  await new Promise(r => { v.requestVideoFrameCallback?.(r); setTimeout(r, 90); });
  if (me != run) return;
  busy && (busy.since = performance.now());
  v.style.transition = `opacity ${kind == 'idle' ? 2 * FADE : FADE}ms linear`; v.style.opacity = 1;
  front = 1 - front;
  setTimeout(() => { if (me == run) { old.pause(); next(); } }, CAN_CUT_IN * 1000);
}

const idle = () => play(table.idle[state], state, 'idle');

// What he does next: a guard, an attack, and the guard picked after it.
function next() {
  if (!table || busy && !(busy.kind == 'change' && performance.now() - busy.since >= CAN_CUT_IN * 1000 - 5)) return;
  while (queue.length) {
    const {g, kind} = queue.shift();
    if (g && g != guardOf(state)) { const [, to, name] = changeTo(g); play(name, to, 'change'); break; }
    const hit = kind && attackFrom(kind);
    if (hit) { play(hit[0], hit[1], kind); break; }
  }
  draw();
}
const picked = () => queue.findLast(x => x.g)?.g || guardOf(state);
function guard(g) {
  if (g == picked()) return;
  if (queue.at(-1)?.g) queue.pop();
  queue.push({g}); draw(); next();
}
function attack(kind) {
  if (!MOVES[picked()][kind]) kind = 'cut'; // from high and low the wheel back throws the cut, as in the game
  const q = queue.find(x => x.kind);
  if (q) q.kind = kind; else queue.push({kind});
  next();
}

function draw() {
  const g = picked();
  for (const k of KINDS) {
    const b = $(k), name = MOVES[g][k];
    b.hidden = !name;
    if (name) { b.firstElementChild.textContent = HINT[name] || name; b.setAttribute('aria-label', name); }
  }
}

// The game's guard input (GuardInputMapper.cpp): the mouse moves a stick inside a circle, the stick picks the side.
// Sides are counted clockwise from the top of the screen. He faces us, so his right is on our left.
const STICK = {radius: 120, dead: .2, hysteresis: 6};
const sideOf = g => (8 - RING.indexOf(g)) % 8, guardAt = side => RING[(8 - side) % 8];
let steering = false, stick = [0, 0];
function steer(dx, dy) {
  stick = [stick[0] + dx, stick[1] + dy];
  const far = Math.hypot(...stick);
  if (far > STICK.radius) stick = stick.map(v => v * STICK.radius / far);
  if (far < STICK.radius * STICK.dead) return;
  const angle = Math.atan2(stick[0], -stick[1]) * 180 / Math.PI;
  const off = ((angle - sideOf(picked()) * 45) % 360 + 540) % 360 - 180;
  if (Math.abs(off) > 22.5 + STICK.hysteresis) guard(guardAt((Math.round(angle / 45) + 8) % 8));
}
function steerStart() { steering = true; stick = [0, 0]; }

// The game's reticle (ReticleDisplay.h, DrawOctagonBands): its colours, widths, opacities and timings. Only its size on
// the picture is ours, bigger than in the game so it reads in a small picture.
const R = {ofHeight: .085, band: .15, color: '245,240,230', alpha: 235 / 255, shadow: .35, shadowWidth: 1.7, neighbour: .4, track: .12,
  reveal: .04, linger: .25, fade: .2, popWidth: 1.9, pop: .14, down: .4, dim: .08, dot: .08};
const ctx = ret.getContext('2d');
const now = {side: sideOf(guardOf(state)), sincePop: 9, sinceSteer: 9, reveal: 0, dim: 0};
const ramp = (v, to, dt, time) => v < to ? Math.min(to, v + dt / time) : Math.max(to, v - dt / time);

function bands(radius, width, opacity, color) {
  const half = width / 2, mitre = half / Math.cos(Math.PI / 8);
  const corner = (i, r) => { const a = (i - .5) * Math.PI / 4; return [Math.sin(a) * r, -Math.cos(a) * r]; };
  for (let s = 0; s < 8; s++) {
    if (!(opacity[s] > 0)) continue;
    const a = corner(s, radius), b = corner(s + 1, radius), len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len, ang = Math.atan2(uy, ux);
    ctx.beginPath();
    // Drawn sides next to each other meet in a corner; the end of a run is round.
    if (opacity[(s + 7) % 8] > 0) { ctx.moveTo(...corner(s, radius - mitre)); ctx.lineTo(...corner(s, radius + mitre)); }
    else ctx.arc(...a, half, ang + Math.PI / 2, ang + Math.PI * 1.5);
    if (opacity[(s + 1) % 8] > 0) { ctx.lineTo(...corner(s + 1, radius + mitre)); ctx.lineTo(...corner(s + 1, radius - mitre)); }
    else ctx.arc(...b, half, ang - Math.PI / 2, ang + Math.PI / 2);
    ctx.closePath();
    ctx.fillStyle = `rgba(${color},${opacity[s]})`;
    ctx.fill();
  }
}

let last = 0, inView = false;
function frame(t) {
  requestAnimationFrame(frame);
  if (!inView) return;
  const dt = Math.min((t - last) / 1000, .1), side = sideOf(picked()), attacking = !!(busy && busy.title);
  last = t;
  if (side != now.side) { now.side = side; now.sincePop = 0; } else now.sincePop += dt;
  now.sinceSteer = steering ? 0 : now.sinceSteer + dt;
  if (steering) now.reveal = ramp(now.reveal, 1, dt, R.reveal);
  else if (now.sinceSteer > R.linger) now.reveal = ramp(now.reveal, 0, dt, R.fade);
  now.dim = ramp(now.dim, attacking && !steering ? 1 : 0, dt, R.dim);

  const px = devicePixelRatio || 1, w = Math.round(stage.clientWidth * px), h = Math.round(stage.clientHeight * px);
  if (ret.width != w || ret.height != h) { ret.width = w; ret.height = h; }
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, w, h); ctx.translate(w / 2, h / 2);
  const bright = 1 + (R.down - 1) * now.dim, radius = h * R.ofHeight, width = radius * R.band;
  const sides = [...Array(8).keys()].map(s => { const d = Math.min((s - side + 8) % 8, (side - s + 8) % 8); return bright * (d == 0 ? 1 : d == 1 ? R.neighbour : R.track * now.reveal); });
  bands(radius, width * R.shadowWidth, sides.map(o => o * R.shadow), '0,0,0');
  bands(radius, width, sides.map(o => o * R.alpha), R.color);
  const pop = now.sincePop < R.pop ? (1 - now.sincePop / R.pop) ** 2 : 0;
  if (pop) bands(radius, width * (1 + (R.popWidth - 1) * pop), sides.map((_, s) => s == side ? R.alpha * pop * bright : 0), R.color);
  if (steering) {
    ctx.beginPath(); ctx.arc(stick[0] / STICK.radius * radius, stick[1] / STICK.radius * radius, radius * R.dot, 0, 7);
    ctx.fillStyle = `rgba(${R.color},${R.alpha * now.reveal})`; ctx.fill();
  }
}
requestAnimationFrame(frame);

// Mouse, as in the game: hold right to pick a side, left to cut, wheel for the other two attacks.
// (Mouse events, not pointer events: those don't report a left press while right is held.)
let noMenu = false, wheelOn = false, lastWheel = 0, at = null;
stage.addEventListener('mousedown', e => {
  if (e.button == 2) { steerStart(); at = [e.clientX, e.clientY]; noMenu = wheelOn = true; e.preventDefault(); }
  else if (e.button == 0 && !e.target.closest('button') && !touched()) { wheelOn = true; attack('cut'); }
});
addEventListener('mousemove', e => {
  if (!steering || !at) return;
  if (!(e.buttons & 2)) { steering = false; at = null; return; }
  steer(e.clientX - at[0], e.clientY - at[1]); at = [e.clientX, e.clientY];
});
addEventListener('mouseup', e => { if (e.button == 2 && at) { steering = false; at = null; setTimeout(() => { noMenu = false; }, 50); } });
addEventListener('blur', () => { steering = false; at = null; noMenu = false; });
addEventListener('contextmenu', e => { if (noMenu || stage.contains(e.target)) e.preventDefault(); });
// The wheel only attacks once he has been clicked, so scrolling past the picture still scrolls the page.
stage.addEventListener('mouseleave', () => { if (!steering) wheelOn = false; });
stage.addEventListener('wheel', e => {
  if (!wheelOn || !e.deltaY || e.ctrlKey) return;
  e.preventDefault();
  if (e.timeStamp - lastWheel > 200) attack(e.deltaY < 0 ? 'up' : 'down');
  lastWheel = e.timeStamp;
}, {passive: false});

// A finger: drag to pick a side, tap to cut.
let finger = null, lastTouch = -9999;
const touched = () => performance.now() - lastTouch < 800; // the mouse press a browser makes up after a tap
stage.addEventListener('pointerdown', e => {
  if (e.pointerType == 'mouse' || finger || e.target.closest('button')) return;
  stage.setPointerCapture(e.pointerId);
  finger = {id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0}; steerStart();
});
stage.addEventListener('pointermove', e => {
  if (finger?.id != e.pointerId) return;
  const dx = e.clientX - finger.x, dy = e.clientY - finger.y;
  finger.x = e.clientX; finger.y = e.clientY; finger.moved += Math.hypot(dx, dy);
  steer(dx * 1.6, dy * 1.6); // a thumb travels less than a mouse
});
const lift = e => {
  if (finger?.id != e.pointerId) return;
  if (e.type == 'pointerup' && finger.moved < 10) attack('cut');
  finger = null; steering = false; lastTouch = performance.now();
};
stage.addEventListener('pointerup', lift); stage.addEventListener('pointercancel', lift);

// Keyboard: the arrows go round the ring, Enter or space cuts.
stage.addEventListener('keydown', e => {
  if (e.target != stage) return;
  const step = {ArrowRight: 1, ArrowDown: 1, ArrowLeft: 7, ArrowUp: 7}[e.key];
  if (step) { e.preventDefault(); now.sinceSteer = 0; now.reveal = 1; guard(guardAt((sideOf(picked()) + step) % 8)); }
  if ((e.key == 'Enter' || e.key == ' ') && !e.repeat) { e.preventDefault(); attack('cut'); }
});
for (const k of KINDS) $(k).addEventListener('click', () => attack(k));

let started = false;
async function open() {
  if (started) return;
  started = true;
  try { table = await (await fetch('clips/clips.json')).json(); }
  catch { say.textContent = 'The clips did not load. Try reloading the page.'; started = false; return; }
  draw(); next(); if (!busy) idle();
  const rest = [...new Set([...Object.values(table.change), ...Object.values(table.idle), ...KINDS.flatMap(k => Object.values(table[k]).map(x => x[0]))])];
  // the ones he can go to from here first
  rest.sort((a, b) => /_R(_|$)/.test(b) - /_R(_|$)/.test(a));
  const bar = stage.querySelector('progress'); bar.max = rest.length;
  await Promise.all([0, 1, 2, 3, 4, 5].map(async () => { while (rest.length) { await load(rest.shift()); bar.value++; } }));
  bar.remove();
}
draw();
// The clips are fetched once he is about to be seen, not for visitors who never scroll down.
new IntersectionObserver(es => { inView = es.at(-1).isIntersecting; if (inView) open(); }, {rootMargin: '300px'}).observe(stage);
}
