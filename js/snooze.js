// snooze.js
// Seven letter-shaped pillows asleep on a bed, seen from above.
// The pillow shapes are worked out here once, then a small shader draws the bed.

import { PILLOWS } from './pillows.js';

const N = 128, PAD = 0.16, CW = 168, CH = 170;               // each letter gets a 168 x 170 picture, 128 of it is the letter
const GAP = 0.055;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

// Distance from every dot to the nearest "on" dot.
function distances(on, w, h) {
  const INF = 1e9, f = new Float32Array(w * h).map((_, i) => (on[i] ? 0 : INF)), v = new Int16Array(Math.max(w, h)), z = new Float32Array(Math.max(w, h) + 1), a = new Float32Array(Math.max(w, h));
  const line = (start, step, n) => {
    for (let i = 0; i < n; i++) a[i] = f[start + i * step];
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < n; q++) {
      let s; do { const p = v[k]; s = (a[q] + q * q - a[p] - p * p) / (2 * q - 2 * p); } while (s <= z[k] && --k > -1);
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; f[start + q * step] = (q - v[k]) ** 2 + a[v[k]]; }
  };
  for (let x = 0; x < w; x++) line(x, w, h);
  for (let y = 0; y < h; y++) line(y * w, 1, w);
  return f.map(Math.sqrt);
}

// Turn an outline into two maps: how far inside the edge each dot is, and how puffed up it is.
function pillow(path, width) {
  const c = document.createElement('canvas'); c.width = CW; c.height = CH; const g = c.getContext('2d', { willReadFrequently: true });
  g.setTransform(N / 1000, 0, 0, N / 1000, PAD * N, PAD * N); g.fill(new Path2D(path));
  const px = g.getImageData(0, 0, CW, CH).data, n = CW * CH, on = new Uint8Array(n);
  for (let i = 0; i < n; i++) on[i] = px[i * 4 + 3] > 127 ? 1 : 0;
  // Round the corners: shrink the shape, then grow it back.
  const r = 0.05 * N, deep = distances(on.map((v) => 1 - v), CW, CH), core = distances(deep.map((v) => (v > r ? 1 : 0)), CW, CH);
  const inside = core.map((v) => (v < r ? 1 : 0)), dIn = distances(inside.map((v) => 1 - v), CW, CH), dOut = distances(inside, CW, CH);
  let sd = new Float32Array(n); for (let i = 0; i < n; i++) sd[i] = (inside[i] ? dIn[i] - 0.5 : 0.5 - dOut[i]) / N;
  sd = blur(sd, 2);
  // Blow it up like a balloon: every dot settles a little higher than the average of its neighbours.
  const u = new Float32Array(n);
  for (let k = 0; k < 150; k++) for (let y = 1; y < CH - 1; y++) for (let x = 1 + ((y + k) & 1); x < CW - 1; x += 2) { const i = y * CW + x; if (sd[i] > 0) u[i] += 1.93 * ((u[i - 1] + u[i + 1] + u[i - CW] + u[i + CW] + 1) / 4 - u[i]); }
  return { sd, puff: blur(u.map((v) => Math.sqrt(Math.max(0, v))), 1), width };
}

function blur(a, times) {
  let b = a; for (let t = 0; t < times; t++) { const o = new Float32Array(b); for (let y = 1; y < CH - 1; y++) for (let x = 1; x < CW - 1; x++) { const i = y * CW + x; o[i] = (b[i] * 4 + (b[i - 1] + b[i + 1] + b[i - CW] + b[i + CW]) * 2 + b[i - CW - 1] + b[i - CW + 1] + b[i + CW - 1] + b[i + CW + 1]) / 16; } b = o; }
  return b;
}

const half = (() => { const f = new Float32Array(1), i = new Int32Array(f.buffer); return (v) => { f[0] = v; const x = i[0], s = (x >> 16) & 0x8000, e = ((x >> 23) & 255) - 112, m = (x >> 13) & 0x3ff; return e <= 0 ? s : s | (e << 10) | m; }; })();

const VERT = '#version 300 es\nin vec2 p; void main(){ gl_Position = vec4(p,0.,1.); }';
const FRAG = `#version 300 es
precision highp float;
uniform vec2 mid; uniform float scale, awake, time; uniform sampler2D atlas;
uniform vec4 A[7];      // x, y, angle, puff
uniform vec4 B[7];      // stretch x, stretch y, width, lift
uniform vec4 poke[6];   // x, y, depth, size
out vec4 o;

float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }

// Letter i at the point p: x = how far inside its edge, y = how puffed up. Further out it just gets more negative.
vec2 letter(int i, vec2 p, out vec2 q){
  vec2 d = p-A[i].xy; float c = cos(A[i].z), s = sin(A[i].z);
  q = vec2(c*d.x+s*d.y, c*d.y-s*d.x)/B[i].xy;
  vec2 w = vec2(B[i].z*.5, .5)+${(PAD - 0.012).toFixed(3)}, k = clamp(q,-w,w); float out_ = length(q-k);
  if(out_>.36) return vec2(-.6, 0.);
  vec2 uv = (vec2(k.x+B[i].z*.5, .5-k.y)+${PAD.toFixed(3)})*${N}./vec2(${CW}.,${CH}.);
  vec2 a = texture(atlas, vec2((float(i)+uv.x)/7., uv.y)).rg;
  return vec2(a.x-out_, a.y*A[i].w);
}

// Only how puffed up it is, for shadows.
float bulk(int i, vec2 p){
  vec2 d = p-A[i].xy; float c = cos(A[i].z), s = sin(A[i].z);
  vec2 q = vec2(c*d.x+s*d.y, c*d.y-s*d.x)/B[i].xy;
  if(abs(q.x)>B[i].z*.5||abs(q.y)>.5) return -9.;
  vec2 uv = (vec2(q.x+B[i].z*.5, .5-q.y)+${PAD.toFixed(3)})*${N}./vec2(${CW}.,${CH}.);
  vec2 a = texture(atlas, vec2((float(i)+uv.x)/7., uv.y)).rg;
  return a.x>0. ? .30*a.y*A[i].w+B[i].w*.4 : -9.;
}

float dents(vec2 p){ float h = 0.; for(int i=0;i<6;i++){ vec2 d = p-poke[i].xy; h += poke[i].z*exp(-dot(d,d)/(poke[i].w*poke[i].w)); } return h; }

// Quilted bed cover: puffy diamonds with stitches between them.
float quilt(vec2 p){
  vec2 r = vec2(p.x+p.y, p.y-p.x)*.7071/.52; vec2 f = abs(fract(r)-.5)*2.;
  float puff = (1.-pow(f.x,5.))*(1.-pow(f.y,5.));
  float creases = noise(p*7.+noise(p*3.)*2.)-.5, seam = max(f.x,f.y);
  return .055*sqrt(max(puff,0.))+.012*creases*(.4+seam*seam);
}

float ground(vec2 p, float near){ return quilt(p)*smoothstep(.0,.30,near)-.05*exp(-max(near,0.)*9.); }

// Height of everything at p. Also says which letter is there.
float height(vec2 p, out int id, out float sd, out vec2 lq){
  id = -1; sd = -9.; float puff = 0.; vec2 q;
  for(int i=0;i<7;i++){ vec2 a = letter(i,p,q); if(a.x>sd){ sd = a.x; puff = a.y; id = i; lq = q; } }
  float dn = dents(p);
  if(sd>0.) return .30*puff*(1.-.8*min(dn,1.))+B[id].w*.4;
  return ground(p,-sd)-.05*dn;
}

void main(){
  vec2 p = (gl_FragCoord.xy-mid)/scale; int id, j; float sd, s2; vec2 lq, l2; float e = 1.6/scale;
  float h = height(p,id,sd,lq);
  float hx = height(p+vec2(e,0.),j,s2,l2), hy = height(p+vec2(0.,e),j,s2,l2);
  vec3 n = normalize(vec3(h-hx, h-hy, e));
  vec3 moon = normalize(vec3(-.62,.55,.60)), sun = normalize(vec3(.55,.60,.72)), l = normalize(mix(moon,sun,awake));
  float wrap = clamp((dot(n,l)+.32)/1.32,0.,1.), soft = pow(1.-n.z,2.);
  vec3 light = mix(vec3(.52,.59,.98), vec3(.86,.80,.69), awake), fill = mix(vec3(.10,.095,.22), vec3(.34,.315,.35), awake);
  vec3 col; float shade = 1.;

  // Shadows: is anything taller between here and the light?
  float lift = sd>0. ? 0. : B[id].w;
  for(int k=1;k<=5;k++){ float t = .055*float(k), top = -9.; for(int i=0;i<7;i++) top = max(top, bulk(i,p+l.xy*t)); shade -= .19*smoothstep(0.,.07, top-h-l.z*t*.72); }
  shade = max(shade,.12);

  if(sd>0.){
    // Mattress ticking: thin blue stripes on white cotton, bending over the curve.
    float x = lq.x+n.x*.045+.5, u = fract(x/.148);
    float px = 1./(scale*.148);
    float a = smoothstep(px,-px,abs(u-.20)-.022)+smoothstep(px,-px,abs(u-.33)-.022)+smoothstep(px,-px,abs(u-.74)-.075);
    col = mix(vec3(.965,.955,.93), vec3(.20,.33,.60), clamp(a,0.,1.)*.92);
    col *= .965+.05*noise(lq*vec2(260.,90.))+.03*noise(lq*18.);
    // piping round the edge
    float cord = smoothstep(.030,.024,sd); col = mix(col, vec3(.84,.30,.40), cord);
    col *= mix(1., .72+.5*smoothstep(.0,.014,sd)*smoothstep(.034,.014,sd), cord);
    col = col*(fill+light*wrap*shade)+light*soft*.10;
  } else {
    col = vec3(.93,.50,.57)*(.95+.08*noise(p*42.));
    vec2 r = vec2(p.x+p.y,p.y-p.x)*.7071/.52, f = abs(fract(r)-.5)*2.; float m = max(f.x,f.y), along = f.x>f.y ? r.y : r.x;
    float stitch = smoothstep(.972,.984,m)*step(.42,fract(along*17.));
    col = mix(col, vec3(1.,.80,.84), stitch*.75);
    float ao = 1.-.52*exp(-max(-sd,0.)*11.)*(1.-.6*clamp(lift*3.,0.,1.));
    col = col*(fill*ao+light*wrap*shade*ao);
  }
  o = vec4(pow(clamp(col,0.,1.), vec3(.94)), 1.);
}`;

export class Bed {
  constructor(canvas, { calm = false } = {}) {
    const g = this.g = canvas.getContext('webgl2', { antialias: false, powerPreference: 'high-performance' }); if (!g) throw new Error('No WebGL 2');
    this.canvas = canvas; this.calm = calm; this.time = 0; this.awake = 0; this.awakeTo = 0; this.pokes = Array.from({ length: 6 }, () => ({ x: 9, y: 9, d: 0, v: 0, to: 0 })); this.pk = 0;
    const shader = (type, src) => { const s = g.createShader(type); g.shaderSource(s, src); g.compileShader(s); if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(s)); return s; };
    const p = this.p = g.createProgram(); g.attachShader(p, shader(g.VERTEX_SHADER, VERT)); g.attachShader(p, shader(g.FRAGMENT_SHADER, FRAG)); g.linkProgram(p); if (!g.getProgramParameter(p, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(p)); g.useProgram(p);
    this.u = {}; for (const n of ['mid', 'scale', 'awake', 'time', 'atlas', 'A', 'B', 'poke']) this.u[n] = g.getUniformLocation(p, n);
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW); const at = g.getAttribLocation(p, 'p'); g.enableVertexAttribArray(at); g.vertexAttribPointer(at, 2, g.FLOAT, false, 0, 0);

    const made = PILLOWS.map(([, w, path]) => pillow(path, w)), top = Math.max(...made.map((m) => m.puff.reduce((a, b) => Math.max(a, b), 0)));
    const data = new Uint16Array(CW * 7 * CH * 2);
    made.forEach((m, i) => { for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) { const s = y * CW + x, d = (y * CW * 7 + i * CW + x) * 2; data[d] = half(m.sd[s]); data[d + 1] = half(m.puff[s] / top); } });
    g.bindTexture(g.TEXTURE_2D, g.createTexture()); g.pixelStorei(g.UNPACK_ALIGNMENT, 1); g.texImage2D(g.TEXTURE_2D, 0, g.RG16F, CW * 7, CH, 0, g.RG, g.HALF_FLOAT, data);
    for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v);
    g.uniform1i(this.u.atlas, 0);

    // How each pillow slumps when it's asleep: angle, sideways, down.
    const slump = [[-0.17, -0.02, -0.03], [0.12, 0.01, 0.05], [-0.38, 0.0, -0.05], [0.16, 0.02, 0.03], [-0.13, -0.02, -0.04], [0.09, 0.0, 0.03], [0.26, 0.02, -0.04]];
    this.letters = made.map((m, i) => ({ w: m.width, slump: slump[i], a: slump[i][0], x: slump[i][1], y: slump[i][2], lift: 0, va: 0, vx: 0, vy: 0, vl: 0, hx: 0, hy: 0, hopAt: 0 }));
  }

  resize(w, h, dpr, rect) {
    this.W = w; this.H = h; this.dpr = dpr; this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr); this.g.viewport(0, 0, this.canvas.width, this.canvas.height);
    const rows = rect.w > rect.h * 1.5 ? [[0, 1, 2, 3, 4, 5, 6]] : [[0, 1, 2, 3], [4, 5, 6]], L = this.letters, tall = rows.length + (rows.length - 1) * GAP * 1.6;
    let widest = 0;
    rows.forEach((row, r) => { const wide = row.reduce((a, i) => a + L[i].w, 0) + (row.length - 1) * GAP; widest = Math.max(widest, wide); let x = -wide / 2; for (const i of row) { L[i].hx = x + L[i].w / 2; L[i].hy = tall / 2 - 0.5 - r * (1 + GAP * 1.6); x += L[i].w + GAP; } });
    this.scale = Math.min(rect.w / (widest * 1.12), rect.h / (tall * 1.2)); this.mx = rect.x + rect.w / 2; this.my = rect.y + rect.h / 2;
  }

  /** Turn a place on the canvas (CSS pixels) into a place on the bed. */
  spot(x, y) { return [(x - this.mx) / this.scale, (this.my - y) / this.scale]; }

  /** Press a finger into the bed. */
  poke(x, y) {
    const k = this.pokes[this.pk++ % 6]; Object.assign(k, { x, y, d: 0, v: 0, to: 0.95, until: this.time + 0.16 });
    let best = null, near = 0.75; for (const L of this.letters) { const d = Math.hypot(L.hx - x, L.hy - y); if (d < near) { near = d; best = L; } }
    if (best) { best.va += (x - best.hx) * -2.4 + (y > best.hy ? 0.3 : -0.3); best.vl += 0.35; }
  }

  wake() { this.awakeTo = 1; this.letters.forEach((L, i) => { L.hopAt = this.time + 0.05 + i * 0.075; }); }
  doze() { this.awakeTo = 0; }

  update(dt) {
    const T = this.time += dt, up = this.awakeTo;
    this.awake += (up - this.awake) * (1 - Math.exp(-dt * (up ? 3.2 : 0.9)));
    this.letters.forEach((L, i) => {
      if (L.hopAt && T >= L.hopAt) { L.hopAt = 0; L.vl = 2.5; L.va += (i % 2 ? 1 : -1) * 1.6; }
      const on = up && !L.hopAt, wig = on ? Math.sin(T * 3.1 + i * 1.1) * 0.05 : 0, k = on ? 90 : 9, c = on ? 9 : 4.6;
      const go = on ? [wig, 0, 0] : L.slump;
      L.va += ((go[0] - L.a) * k - L.va * c) * dt; L.a += L.va * dt; L.vx += ((go[1] - L.x) * k - L.vx * c) * dt; L.x += L.vx * dt; L.vy += ((go[2] - L.y) * k - L.vy * c) * dt; L.y += L.vy * dt;
      L.vl -= 9 * dt; L.lift += L.vl * dt; if (L.lift < 0) { L.lift = 0; L.vl = L.vl < -0.7 ? -L.vl * 0.42 : 0; if (on && !L.vl && Math.random() < dt * 0.55) L.vl = 1.5; }
      // Slow breaths while asleep, passing along the word like a wave.
      const b = 0.5 - 0.5 * Math.cos(T * 1.35 - i * 0.38), z = 1 - this.awake; L.puff = 0.94 + 0.10 * this.awake + z * (b * 0.36 - 0.16); L.grow = 1 + z * (b - 0.5) * 0.045 + L.lift * 0.16;
    });
    for (const k of this.pokes) { if (k.to && T > k.until) k.to = 0; const s = k.to ? 900 : 46, c = k.to ? 60 : 8.5; k.v += ((k.to - k.d) * s - k.v * c) * dt; k.d += k.v * dt; }
  }

  render() {
    const g = this.g, u = this.u, A = [], B = [], P = [];
    for (const L of this.letters) { A.push(L.hx + L.x, L.hy + L.y + L.lift * 0.10, L.a, L.puff); B.push(L.grow, L.grow, L.w, L.lift); }
    for (const k of this.pokes) P.push(k.x, k.y, k.d, 0.17);
    g.uniform2f(u.mid, this.mx * this.dpr, (this.H - this.my) * this.dpr); g.uniform1f(u.scale, this.scale * this.dpr); g.uniform1f(u.awake, this.awake); g.uniform1f(u.time, this.time);
    g.uniform4fv(u.A, A); g.uniform4fv(u.B, B); g.uniform4fv(u.poke, P); g.drawArrays(g.TRIANGLES, 0, 3);
  }
}
