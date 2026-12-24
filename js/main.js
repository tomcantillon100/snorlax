// main.js
// The flute, the snoring and everything you can press.

const $ = (q, el = document) => el.querySelector(q);
const $$ = (q, el = document) => [...el.querySelectorAll(q)];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const AWAKE_FOR = 9;                                  // seconds before it drops off again

// One day's food: 400 of 460 squares.
$('.kilos').innerHTML = Array.from({ length: 460 }, (_, i) => `<i${i < 400 ? ' class="fed"' : ''}></i>`).join('');

// ---------------- Sound ----------------

let ctx = null, noise = null, snoring = false;
function sound() {
  const C = window.AudioContext || window.webkitAudioContext; if (!C) return null;
  ctx ||= new C(); ctx.resume();
  if (!noise) { noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  return ctx;
}

const NOTES = [523.25, 587.33, 659.25, 783.99, 880];
function toot(n) {
  const c = sound(); if (!c) return;
  const t = c.currentTime + 0.01, f = NOTES[n - 1], out = c.createGain(); out.gain.setValueAtTime(0, t); out.gain.linearRampToValueAtTime(0.34, t + 0.05); out.gain.setTargetAtTime(0.24, t + 0.06, 0.1); out.gain.setTargetAtTime(0, t + 0.42, 0.07); out.connect(c.destination);
  const wob = c.createOscillator(), depth = c.createGain(); wob.frequency.value = 5.2; depth.gain.setValueAtTime(0, t); depth.gain.linearRampToValueAtTime(f * 0.006, t + 0.35); wob.connect(depth); wob.start(t); wob.stop(t + 0.9);
  for (const [k, v] of [[1, 1], [2, 0.16], [3, 0.05]]) { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f * k; g.gain.value = v; depth.connect(o.frequency); o.connect(g).connect(out); o.start(t); o.stop(t + 0.9); }
  const air = c.createBufferSource(), band = c.createBiquadFilter(), ag = c.createGain(); air.buffer = noise; band.type = 'bandpass'; band.frequency.value = f * 2; band.Q.value = 1.4; ag.gain.value = 0.10; air.connect(band).connect(ag).connect(out); air.start(t); air.stop(t + 0.9);
}

function breath(inwards) {
  if (!snoring || !ctx || !document.body.classList.contains('asleep')) return;
  const c = ctx, t = c.currentTime, long = inwards ? 1.5 : 1.3, s = c.createBufferSource(), low = c.createBiquadFilter(), flap = c.createGain(), g = c.createGain();
  s.buffer = noise; low.type = 'lowpass'; low.Q.value = inwards ? 5 : 1; low.frequency.setValueAtTime(inwards ? 180 : 700, t); low.frequency.linearRampToValueAtTime(inwards ? 420 : 300, t + long);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(inwards ? 0.75 : 0.10, t + long * 0.45); g.gain.linearRampToValueAtTime(0, t + long);
  if (inwards) { const o = c.createOscillator(), d = c.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(21, t); o.frequency.linearRampToValueAtTime(29, t + long); d.gain.value = 0.55; flap.gain.value = 0.5; o.connect(d).connect(flap.gain); o.start(t); o.stop(t + long); }
  s.connect(low).connect(flap).connect(g).connect(c.destination); s.start(t, Math.random()); s.stop(t + long);
}

const snore = $('.snore');
snore.addEventListener('click', () => { snoring = !snoring && !!sound(); snore.setAttribute('aria-pressed', snoring); snore.textContent = snoring ? 'Snoring on' : 'Snoring off'; if (snoring) breath(true); });

// ---------------- The flute ----------------

const holes = $$('.flute button'), status = $('.status');
let step = 0, awake = false, bed = null, sleepTimer = 0;

for (const h of holes) h.addEventListener('click', () => {
  const n = +h.dataset.note; toot(n); h.classList.add('hit'); setTimeout(() => h.classList.remove('hit'), 130);
  if (awake) return;
  if (n === step + 1) {
    step = n; h.classList.add('on');
    if (step === 5) return wake();
    status.textContent = ['', 'It twitched. Keep going.', 'Two down, three to go.', 'Three. It stopped snoring for a second.', 'One more note.'][step];
  } else {
    step = n === 1 ? 1 : 0; holes.forEach((x, i) => x.classList.toggle('on', i < step));
    status.textContent = step ? 'Back to the first note. Keep going to the right.' : 'Wrong note. Start again from the left.';
  }
});

function wake() {
  awake = true; document.body.classList.remove('asleep'); status.textContent = 'It\'s awake! It won\'t last.'; bed?.wake(); draw();
  clearTimeout(sleepTimer); sleepTimer = setTimeout(doze, AWAKE_FOR * 1000);
}

function doze() {
  awake = false; step = 0; holes.forEach((h) => h.classList.remove('on')); document.body.classList.add('asleep');
  status.textContent = `Asleep again. It lasted ${AWAKE_FOR} seconds.`; bed?.doze(); draw();
}

// ---------------- The bed ----------------

let draw = () => {};
boot();

async function boot() {
  const canvas = $('#bed'), view = $('.view');
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));        // let the page appear first
  try { const { Bed } = await import('./snooze.js'); bed = new Bed(canvas, { calm }); } catch (err) { console.warn('3D is not available here, showing plain letters.', err); document.documentElement.classList.add('flat'); return; }
  let quality = 2, seen = true, last = 0, slow = 0, n = 0, phase = -1;
  const layout = () => { const w = view.clientWidth, h = view.clientHeight; bed.resize(w, h, Math.min(devicePixelRatio || 1, quality), { x: 0, y: 0, w, h }); };
  layout(); bed.update(0.5); bed.render(); document.documentElement.classList.add('live');
  if (awake) bed.wake();

  view.addEventListener('pointerdown', (e) => {
    const r = canvas.getBoundingClientRect(); bed.poke(...bed.spot(e.clientX - r.left, e.clientY - r.top)); draw();
    if (!awake && !step) status.textContent = 'Poking won\'t wake it. Try the flute.';
  });
  let wide = innerWidth; addEventListener('resize', () => { if (innerWidth === wide && view.clientHeight === bed.H) return; wide = innerWidth; layout(); draw(); });
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; last = 0; }).observe(view);

  if (calm) { draw = () => { for (let k = 0; k < 150; k++) bed.update(1 / 60); bed.render(); }; draw(); return; }
  requestAnimationFrame(function frame(t) {
    requestAnimationFrame(frame);
    if (!seen || document.hidden) { last = 0; return; }
    const dt = last ? Math.min(0.05, (t - last) / 1000) : 1 / 60; last = t;
    bed.update(dt); bed.render();
    const p = Math.floor((bed.time * 1.35) / Math.PI) % 2; if (p !== phase) { phase = p; breath(p === 0); }
    slow += dt; if (++n === 45) { if (slow / 45 > 0.025 && quality > 0.8) { quality = Math.max(0.8, quality - 0.4); layout(); } n = 0; slow = 0; }
  });
}
