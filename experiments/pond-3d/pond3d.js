/* Inside the pond: the home-page painting as a place you can look around in.

   - Every fish is a solid body wrapped in the painted fish (see
     build_textures.py), with the painted fins as thin sheets. A travelling
     wave bends it along its backbone, the same one js/swim.js uses.
   - Plants are clouds of single painted leaves that always face you, each
     hanging away from the middle of its clump, so they read as brushwork
     from any side.
   - Distance fades to paper instead of to blue. */
{
const T = window.POND_TEXTURES, V3 = THREE.Vector3;
const canvas = document.getElementById("view"), hint = document.getElementById("hint");
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const toward = (from, to, dt, tau) => to + (from - to) * Math.exp(-dt / tau);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const wander = (t) => (Math.sin(t) + Math.sin(t * 1.618 + 2) + Math.sin(t * .414 + 5)) / 3;
let seed = 7; // the same pond every time
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const between = (a, b) => a + (b - a) * rnd();

const FLOOR = -4.6, SURFACE = 5.2, RADIUS = 12, ROAM = 7;

/* ---------- shared paper and mist ---------- */
const GLSL = `
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) { return noise(p) * .5 + noise(p * 2.1 + 7.) * .27 + noise(p * 4.3 + 3.) * .15 + noise(p * 8.7) * .08; }
  // the wash of the paper in a given direction: light above, deeper below
  vec3 wash(float up) {
    vec3 mid = vec3(.848, .816, .762), high = vec3(.918, .895, .848), low = vec3(.655, .672, .655);
    return up > 0. ? mix(mid, high, smoothstep(0., .8, up)) : mix(mid, low, smoothstep(0., .95, -up));
  }
  vec3 mist(vec3 c, vec3 ray) {
    float d = length(ray);
    return mix(c, wash(ray.y / d), .9 * (1. - exp(-pow(d / 13.5, 1.7))));
  }`;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // paint colours go straight through
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, .05, 80);
camera.rotation.order = "YXZ";
const time = { value: 0 };

const texture = (src) => new Promise((ok, no) => {
  const im = new Image();
  im.onload = () => {
    const t = new THREE.Texture(im);
    t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    t.needsUpdate = true; ok(t);
  };
  im.onerror = no; im.src = src;
});

/* ---------- the paper all around ---------- */
const RINGS = 8;
const rings = { value: Array.from({ length: RINGS }, () => new THREE.Vector4(0, 0, -99, 1)) }; // x, z, born, strength
const paper = new THREE.Mesh(new THREE.SphereGeometry(40, 48, 32), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, uniforms: { time },
  vertexShader: `varying vec3 dir; void main() { dir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
  fragmentShader: `varying vec3 dir; uniform float time; ${GLSL}
    void main() {
      vec3 d = normalize(dir); float az = atan(d.z, d.x), el = asin(d.y);
      // long horizontal strokes of a wide wet brush; the join is hidden by mirroring
      float a = abs(az) * 1.1, flat_ = cos(el);
      float strokes = fbm(vec2(a * 1.3 + 3., el * 9. + .25 * sin(a * 2.)));
      float fine = fbm(vec2(a * 3.5, el * 46.));
      vec3 c = wash(d.y);
      c = mix(c, c * vec3(.89, .925, .90), smoothstep(.45, .72, strokes) * .65 * flat_);
      c = mix(c, c * 1.055, smoothstep(.5, .75, fbm(vec2(a * 1.7 + 20., el * 12. + 9.))) * flat_);
      c *= 1. + (fine - .5) * .05 * flat_;
      gl_FragColor = vec4(c, 1.);
    }`,
}));
paper.renderOrder = -10; scene.add(paper);

/* ---------- the surface overhead, seen from below ---------- */
const surface = new THREE.Mesh(new THREE.CircleGeometry(30, 48).rotateX(Math.PI / 2), new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { time, rings },
  vertexShader: `varying vec3 w; void main() { w = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`,
  fragmentShader: `varying vec3 w; uniform float time; uniform vec4 rings[${RINGS}]; ${GLSL}
    void main() {
      vec2 p = w.xz; float t = time * .12;
      // slow light: pale lanes between soft shadows
      vec2 q = p * .42 + vec2(fbm(p * .3 + t), fbm(p * .3 - t + 9.)) * 2.4;
      float lane = 1. - abs(noise(q) * 2. - 1.);
      float light = smoothstep(.5, 1., lane);
      float shade = smoothstep(.55, .1, lane) * .10;
      float ink = 0.;
      for (int i = 0; i < ${RINGS}; i++) {
        float age = time - rings[i].z; if (age < 0. || age > 7.) continue;
        float r = length(p - rings[i].xy) + (noise(p * 1.7) - .5) * .16;
        for (int k = 0; k < 3; k++) {
          float R = age * .85 - float(k) * .55; if (R <= 0.) continue;
          ink += smoothstep(.07, .0, abs(r - R)) * exp(-age * .5) * (1. - float(k) * .28) * rings[i].w * (.5 + noise(p * 5.));
        }
      }
      float fade = 1. - smoothstep(4., 17., length(w - cameraPosition));
      vec3 c = mix(vec3(.985, .972, .94), vec3(.30, .36, .40), clamp((shade * 2. + ink) / (shade * 2. + ink + light + .001), 0., 1.));
      gl_FragColor = vec4(c, clamp(light * .32 + shade + ink * .55, 0., 1.) * fade);
    }`,
}));
surface.position.y = SURFACE; surface.renderOrder = -8; scene.add(surface);

/* ---------- the bed: a wash that holds the fishes' shadows ---------- */
const FISH_MAX = 16;
const shadows = { value: Array.from({ length: FISH_MAX }, () => new THREE.Vector4()) };   // x, z, cos, sin
const shadowSize = { value: Array.from({ length: FISH_MAX }, () => new THREE.Vector2()) }; // length, darkness
const bed = new THREE.Mesh(new THREE.CircleGeometry(30, 48).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { shadows, shadowSize },
  vertexShader: `varying vec3 w; void main() { w = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`,
  fragmentShader: `varying vec3 w; uniform vec4 shadows[${FISH_MAX}]; uniform vec2 shadowSize[${FISH_MAX}]; ${GLSL}
    void main() {
      vec2 p = w.xz;
      float pool = fbm(vec2(p.x * .22, p.y * .5) + 4.), grain = fbm(p * vec2(1.4, 3.6));
      float a = smoothstep(.42, .75, pool) * .20 + smoothstep(.5, .8, grain) * .10;
      float s = 0.;
      vec2 soft = p + (vec2(noise(p * 2.), noise(p * 2. + 9.)) - .5) * .35;
      for (int i = 0; i < ${FISH_MAX}; i++) {
        vec2 d = soft - shadows[i].xy; float L = shadowSize[i].x; if (L <= 0.) continue;
        d = vec2(d.x * shadows[i].z + d.y * shadows[i].w, -d.x * shadows[i].w + d.y * shadows[i].z);
        s = max(s, shadowSize[i].y * smoothstep(1., .1, length(d / vec2(L * .56, L * .19))));
      }
      a = max(a, s * .5) + s * .08;
      float fade = 1. - smoothstep(5., 19., length(w - cameraPosition));
      gl_FragColor = vec4(.27, .32, .35, a * fade);
    }`,
}));
bed.position.y = FLOOR; bed.renderOrder = -9; scene.add(bed);

/* ---------- fish ---------- */
const N = 26, TEXW = 1024, TEXH = 493, HEAD = 1024 * .04 / 1.08, SPAN = TEXW / 1.08; // strip px: nose, body length
const along = (x) => (x - HEAD) / SPAN;
const table = (pts, x) => {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) {
    // eased between points, so the outline is a curve and not a polygon
    const p = pts[i - 1], q = pts[i], a = pts[i - 2] || p, b = pts[i + 1] || q, h = q[0] - p[0], t = (x - p[0]) / h;
    const m = (l, r) => (r[1] - l[1]) / Math.max(1, r[0] - l[0]), m0 = m(a, q) * h, m1 = m(p, b) * h;
    return p[1] + t * m0 + t * t * (3 * (q[1] - p[1]) - 2 * m0 - m1) + t * t * t * (2 * (p[1] - q[1]) + m0 + m1);
  }
  return pts.at(-1)[1];
};

// The painted fish are tilted toward the viewer, which puts their eyes low on
// the cheek. On a solid body that is underneath, so the paint of the head is
// slid up until the eye sits just above the middle of the side.
const EYES = { dark: [113, 257], blue: [165, 285], gold: [245, 283], pale: [168, 258] }, EYE_AT = .14; // strip px
function liftFace(F, eye) {
  const [ex, ey] = eye, x0 = F.top[0][0], t = table(F.top, ex), b = table(F.bot, ex);
  const shift = Math.max(-.48, ((t + b) / 2 - ey) / ((b - t) / 2) - EYE_AT);
  return (x, w) => w + shift * (1 - w * w) * smooth(x0, ex - 25, x) * (1 - smooth(ex + 40, ex + 230, x));
}

function bodyGeometry(F, width, eye) {
  const lift = liftFace(F, eye);
  const x0 = F.top[0][0], x1 = F.top.at(-1)[0], COLS = 72, RING = 28, pos = [], nor = [], uv = [], idx = [];
  const y0 = (table(F.top, x1) + table(F.bot, x1)) / 2;
  for (let i = 0; i <= COLS; i++) {
    const u = i / COLS, x = x0 + (x1 - x0) * Math.pow(u, 1.5); // finer toward the nose
    const s = along(x), t = table(F.top, x), b = table(F.bot, x), mid = (t + b) / 2, hh = i ? Math.max(.6, (b - t) / 2) : .01; // closed at the lips
    // round in front of the shoulder, a flat blade by the tail
    const hw = hh * width * (1 - .72 * smooth(.3, .82, s)) * (1 + .22 * (1 - smooth(0, .2, s)));
    for (let k = 0; k <= RING; k++) {
      const a = k / RING * 2 * Math.PI, side = Math.sin(a), up = Math.cos(a);
      const py = up * hh, pz = Math.sign(side) * Math.pow(Math.abs(side), .88) * hw;
      pos.push(s, (y0 - mid + py) / SPAN, pz / SPAN);
      nor.push(0, 0, 0);
      // half projected flat, half wrapped: scales carry on over the back
      const arc = 1 - 2 * Math.abs(wrap(a)) / Math.PI;
      uv.push(x / TEXW, (mid - lift(x, .55 * up + .45 * arc) * hh * .97) / TEXH);
      if (i < COLS && k < RING) { const p = i * (RING + 1) + k, q = p + RING + 1; idx.push(p, p + 1, q, p + 1, q + 1, q); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("fin", new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3));
  g.setIndex(idx); g.computeVertexNormals();
  // the ring's first and last points are the same place: share their normal
  const n = g.attributes.normal;
  for (let i = 0; i <= COLS; i++) {
    const p = i * (RING + 1), q = p + RING, v = new V3(n.getX(p) + n.getX(q), n.getY(p) + n.getY(q), n.getZ(p) + n.getZ(q)).normalize();
    n.setXYZ(p, v.x, v.y, v.z); n.setXYZ(q, v.x, v.y, v.z);
  }
  g.userData = { y0, half: (x) => { const s = along(x); return (table(F.bot, x) - table(F.top, x)) / 2 * width * (1 - .72 * smooth(.3, .82, s)) / SPAN; } };
  return g;
}

function finGeometry(F, body) {
  const pos = [], uv = [], fin = [], idx = [], { y0, half } = body.userData;
  const sheet = (xa, xb, cols, rows, vert) => {
    const base = pos.length / 3;
    for (let i = 0; i <= cols; i++) for (let j = 0; j <= rows; j++) {
      const x = xa + (xb - xa) * i / cols, v = vert(x, j / rows);
      pos.push(along(x), (y0 - v.at) / SPAN, v.z || 0); uv.push(x / TEXW, v.y / TEXH); fin.push(v.d || 0, v.side || 0, 0);
      if (i < cols && j < rows) { const p = base + i * (rows + 1) + j, q = p + rows + 1; idx.push(p, q, p + 1, p + 1, q, q + 1); }
    }
  };
  const end = F.top.at(-1)[0];
  // back fin, tail and tail-side fins stand in the middle plane
  const flat = (from, to) => (x, t) => { const y = from(x) + (to(x) - from(x)) * t; return { at: y, y }; };
  sheet(180, end - 64, 40, 3, flat((x) => table(F.top, x) - 34, (x) => table(F.top, x) + 12));
  const lastPair = F.pairs.length ? F.pairs.at(-1)[1] : 420;
  sheet(lastPair, end - 64, 16, 4, flat((x) => table(F.bot, x) - 3, (x) => table(F.bot, x) + 72));
  sheet(end - 64, TEXW, 22, 10, flat(() => 110, () => 440));
  // belly fins: painted once, worn on both sides, hinged where they meet the body
  for (const [a, b] of F.pairs) for (const side of [-1, 1])
    sheet(a, b, 10, 6, (x, t) => {
      const y = table(F.bot, x) - 8, d = t * 125;
      return { at: y - 10, y: y + d, z: side * half(x) * .62, d: d / SPAN, side };
    });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("fin", new THREE.Float32BufferAttribute(fin, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3));
  g.setIndex(idx); return g;
}

const FISH_VERT = `
  uniform vec3 spine[${N}]; uniform float len, flap; attribute vec3 fin;
  varying vec2 vUv; varying vec3 n, ray; varying float s_;
  void main() {
    float f = clamp(position.x, 0., 1.) * ${(N - 1).toFixed(1)}; int i = int(min(floor(f), ${(N - 2).toFixed(1)}));
    vec3 a = spine[i], b = spine[i + 1], m = mix(a, b, f - float(i)); // forward, sideways, angle
    vec3 p = position;
    float open = .75 + flap * .35; // how far a belly fin is held out from the body
    p.y -= fin.x * cos(open); p.z += fin.y * fin.x * sin(open);
    float c = cos(m.z), s = sin(m.z);
    vec3 q = vec3(m.x - s * p.z, p.y, m.y + c * p.z);
    vec3 k = vec3(-normal.x, normal.y, normal.z);
    n = mat3(modelMatrix) * vec3(c * k.x - s * k.z, k.y, s * k.x + c * k.z);
    vec4 w = modelMatrix * vec4(q * len, 1.);
    ray = w.xyz - cameraPosition; vUv = uv; s_ = position.x;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const FISH_FRAG = (fins) => `
  uniform sampler2D map; uniform float time, seed, soft, uEnd; varying vec2 vUv; varying vec3 n, ray; varying float s_; ${GLSL}
  void main() {
    // the picture itself trembles a little, as if seen through water
    vec2 d = vec2(sin(vUv.y * 17. + time * 1.1 + seed) + sin(vUv.x * 19. - time * .7), sin(vUv.x * 27. + time * .9 + seed)) * .0009;
    vec4 c = texture2D(map, vUv + d);
    ${fins ? `if (c.a < .02) discard; float a = c.a * .94;` : `
    float a = 1.;
    vec3 N = normalize(n), E = -normalize(ray); float rim = 1. - max(0., dot(N, E));
    float grain = fbm(vUv * vec2(70., 34.));
    float back = smoothstep(-.15, .9, N.y), belly = smoothstep(.05, -.7, N.y), solid = 1. - smoothstep(.62, .80, s_);
    if (s_ > uEnd - .05 && grain * .8 + .1 < (s_ - uEnd + .05) / .05) discard;    // body brushes out into the tail
    c.rgb *= mix(1., .82, back * .7 * solid);                                     // light sinks into a dark back
    c.rgb = mix(c.rgb, max(c.rgb, vec3(.80, .785, .75)), belly * smoothstep(.35, .7, c.g) * .6 * solid); // a pale belly
    c.rgb = mix(c.rgb, c.rgb * vec3(.40, .44, .49), smoothstep(.66, 1., rim) * (.25 + grain * .7) * (1. - soft) * (1. - belly * .72) * solid); // an ink edge`}
    gl_FragColor = vec4(mist(c.rgb, ray), a);
  }`;

const side = (s) => .02 - .0825 * s + .1625 * s * s, sideSlope = (s) => -.0825 + .325 * s, K = 2 * Math.PI, PIVOT = 8;

const KINDS = { // size in the pond, girth, how brisk
  dark: { len: 4.3, width: .74, pace: 1, soft: 0 }, blue: { len: 3.7, width: .72, pace: 1.1, soft: 0 },
  gold: { len: 2.1, width: .70, pace: 1.25, soft: .35 }, pale: { len: 1.9, width: .74, pace: 1.3, soft: .8 },
};
const fishes = [];

function addFish(kind, model, x, y, z, yaw, scale = 1) {
  const K_ = KINDS[kind], len = K_.len * scale;
  const u = { spine: { value: Array.from({ length: N }, () => new V3()) }, len: { value: len }, flap: { value: 0 }, time, seed: { value: rnd() * 9 }, soft: { value: K_.soft }, uEnd: { value: model.end } };
  const group = new THREE.Group(); group.rotation.order = "YZX";
  const body = new THREE.Mesh(model.body, new THREE.ShaderMaterial({ uniforms: { ...u, map: { value: model.bodyMap } }, vertexShader: FISH_VERT, fragmentShader: FISH_FRAG(false), side: THREE.DoubleSide }));
  const fins = new THREE.Mesh(model.fins, new THREE.ShaderMaterial({ uniforms: { ...u, map: { value: model.finMap } }, vertexShader: FISH_VERT, fragmentShader: FISH_FRAG(true), side: THREE.DoubleSide, transparent: true, depthWrite: false }));
  body.frustumCulled = fins.frustumCulled = false;
  group.add(body, fins); scene.add(group);
  fishes.push({ group, u, len, pace: K_.pace, p: new V3(x, y, z), yaw, pitch: 0, roll: 0, speed: .5, turn: 0, phase: rnd() * 6, amp: .3, bend: 0, seed: rnd() * 100, dash: 0, effort: 0, home: between(3.6, 8.5), level: y, spin: rnd() < .5 ? -1 : 1 });
}

function bendFish(f) {
  const sp = f.u.spine.value, ds = 1 / (N - 1), ang = [];
  for (let m = 0; m < N; m++) {
    const s = m * ds, w = K * s - f.phase;
    ang[m] = f.amp * (sideSlope(s) * Math.sin(w) + side(s) * K * Math.cos(w)) + f.amp * .22 * smooth(.8, 1, s) * Math.cos(w) + f.bend * (PIVOT * ds - s);
  }
  sp[PIVOT].set(0, f.amp * side(PIVOT * ds) * Math.sin(K * PIVOT * ds - f.phase), 0);
  // forward is +x; the body trails back from the pivot
  for (const dir of [1, -1]) for (let m = PIVOT + dir; m >= 0 && m < N; m += dir) {
    const o = m - dir, a = (ang[m] + ang[o]) / 2;
    sp[m].set(sp[o].x - dir * ds * Math.cos(a), sp[o].y + dir * ds * Math.sin(a), 0);
  }
  for (let m = 0; m < N; m++) sp[m].z = -ang[m];
}

const lure = { p: new V3(), until: -1 }, want = new V3(), off = new V3();
function swim(f, dt, t) {
  const fx = Math.cos(f.yaw), fz = -Math.sin(f.yaw), r = Math.hypot(f.p.x, f.p.z) || .01;
  // mostly it follows its own idle course around the pond
  const w = wander(t * .11 + f.seed) * 1.9;
  want.set(Math.cos(f.yaw + w), 0, -Math.sin(f.yaw + w));
  // lazily circling the middle, at its own distance
  want.x += (-f.p.z / r) * .5 * f.spin + (f.p.x / r) * (f.home - r) * .22;
  want.z += (f.p.x / r) * .5 * f.spin + (f.p.z / r) * (f.home - r) * .22;
  let wantY = f.level + wander(t * .07 + f.seed * 2) * 1.5;
  let curious = 0;
  if (t < lure.until && !f.dash) {
    off.copy(lure.p).sub(f.p); const d = off.length();
    if (d < 11) { curious = 1; const near = smooth(.4 * f.len, 1.3 * f.len, d); want.multiplyScalar(.35).addScaledVector(off.setY(0).normalize(), 2.2 * near); wantY = lure.p.y; }
  }
  if (r > RADIUS) { want.x -= f.p.x / r * (r - RADIUS); want.z -= f.p.z / r * (r - RADIUS); }
  // give you, and each other, room
  const keep = (q, room, push, lift) => { off.copy(f.p).sub(q); off.y *= 1.6; const d = off.length(); if (d < room && d > .001) { const k = push * (1 - d / room) / d; want.x += off.x * k; want.z += off.z * k; wantY += (off.y || .1) * k * lift; } };
  keep(camera.position, 1.5 + f.len * .62, 5, .5);
  for (const g of fishes) if (g !== f) keep(g.p, (g.len + f.len) * .62, 3.2, 2.5);

  const err = wrap(Math.atan2(-want.z, want.x) - f.yaw);
  const quick = f.dash > 0 ? 2.6 : 1;
  f.turn = toward(f.turn, clamp(err * .5, -.5, .5) * quick * f.pace * (.2 + .8 * smooth(3, 14, t)), dt, .45);
  f.yaw += f.turn * dt;
  const climb = clamp((clamp(wantY, FLOOR + .9 + f.len * .1, SURFACE - 1.1) - f.p.y) * .4, -.5, .5);
  f.pitch = toward(f.pitch, climb, dt, .9);
  f.roll = toward(f.roll, -f.turn * .28, dt, .5);
  // strokes come in bursts with glides between
  f.dash = Math.max(0, f.dash - dt);
  const burst = smooth(.1, .7, wander(t * .55 + f.seed * 3));
  const goal = (f.dash > 0 ? 3.4 : .34 + burst * .75 + Math.abs(f.turn) * .3 + curious * .35) * f.pace;
  f.effort = toward(f.effort, clamp(goal / 1.9), dt, .35);
  f.speed = toward(f.speed, goal, dt, goal > f.speed ? .5 : 1.4);
  f.amp = toward(f.amp, .34 + f.effort * .72, dt, .3);
  f.phase += dt * K * (.22 + f.speed / (.75 * f.len));
  f.bend = toward(f.bend, f.turn * 1.15, dt, .25);
  const cp = Math.cos(f.pitch);
  f.p.x += fx * cp * f.speed * dt; f.p.z += fz * cp * f.speed * dt; f.p.y += Math.sin(f.pitch) * f.speed * dt;
}
function place(f, i, t) {
  bendFish(f);
  f.group.position.copy(f.p); f.group.rotation.set(f.roll, f.yaw, f.pitch);
  f.u.flap.value = Math.sin(t * (1.6 + f.effort * 2) + f.seed) * (1 - f.effort * .6) - f.effort * .9;
  shadows.value[i].set(f.p.x, f.p.z, Math.cos(f.yaw), -Math.sin(f.yaw));
  shadowSize.value[i].set(f.len, 1.05 - (f.p.y - FLOOR) * .105);
}

/* ---------- plants ---------- */
const clumps = [];
function addClump(map, x, y, z, size, count, dark, tint) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const leaves = [];
  for (let i = 0; i < count; i++) {
    const a = between(0, 6.283), e = between(-1, 1), q = Math.sqrt(1 - e * e);
    // most leaves lie toward the outside of a flattened ball; the dark ones sit deep in it
    const deep = i / count, rad = size * (deep > .7 ? Math.pow(rnd(), .5) * .8 : .42 + .62 * Math.pow(rnd(), .7));
    leaves.push({ o: [Math.cos(a) * q * rad * 1.15, e * rad * .8, Math.sin(a) * q * rad * 1.15], tone: deep > .7 ? between(.42, 1) * dark : between(.08, .45), pic: Math.floor(rnd() * 8), size: between(.12, .24) * (.75 + size * .3) * (deep > .7 ? 1.1 : .9), roll: between(-.55, .55) });
  }
  leaves.sort((p, q) => p.tone - q.tone); // painted pale first, dark last, as on paper
  const put = (name, n, get) => g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(leaves.flatMap(get)), n));
  put("off", 3, (l) => l.o); put("look", 4, (l) => [l.tone, l.pic, l.size, l.roll]);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { map: { value: map }, time, tint: { value: new THREE.Color(...tint) }, seed: { value: rnd() * 50 } },
    vertexShader: `attribute vec3 off; attribute vec4 look; uniform float time, seed; varying vec2 vUv; varying float tone; varying vec3 ray;
      void main() {
        vec3 o = off + vec3(sin(time * .5 + seed + off.y * 2.), sin(time * .37 + seed + off.x * 2.) * .5, cos(time * .43 + seed + off.x)) * .05 * (1. + length(off));
        vec4 mid = modelViewMatrix * vec4(o, 1.), core = modelViewMatrix * vec4(0., .35, 0., 1.);
        // tips point away from the middle of the clump, wherever you look from
        vec2 out_ = mid.xy - core.xy + vec2(0., -.18);
        float a = atan(out_.x, -out_.y) * .8 + look.w + sin(time * .6 + off.x * 4. + seed) * .07;
        vec2 p = mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy * look.z;
        mid.xy += p; ray = mat3(transpose(viewMatrix)) * mid.xyz;
        vUv = (vec2(mod(look.y, 4.), floor(look.y / 4.)) + vec2(position.x, -position.y) * .49 + .5) / vec2(4., 2.); tone = look.x;
        gl_Position = projectionMatrix * mid;
      }`,
    fragmentShader: `uniform sampler2D map; uniform vec3 tint; varying vec2 vUv; varying float tone; varying vec3 ray; ${GLSL}
      void main() {
        vec4 t = texture2D(map, vUv); if (t.a < .02) discard;
        vec3 ink = mix(mix(tint, vec3(.52, .50, .52), .35), vec3(.115, .125, .19), smoothstep(.25, .85, tone));
        ink += (t.r - .2) * mix(.45, .55, tone) + (.5 - vUv.y * 2. + floor(vUv.y * 2.)) * -.10;             // the wet edge within one stroke
        float d = length(ray), near = smoothstep(.35, 1.3, d); // leaves right against your eyes melt away
        gl_FragColor = vec4(mist(ink, ray), t.a * mix(.30, .95, smoothstep(.05, .7, tone)) * near);
      }`,
  }));
  m.position.set(x, y, z); m.frustumCulled = false; scene.add(m); clumps.push(m);
}

/* ---------- drops: rings where you touch the water ---------- */
const dropGeo = new THREE.PlaneGeometry(2, 2), drops = [];
for (let i = 0; i < 4; i++) {
  const m = new THREE.Mesh(dropGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { age: { value: 9 } },
    vertexShader: `varying vec2 v; uniform float age; void main() { v = position.xy; vec4 c = modelViewMatrix * vec4(0., 0., 0., 1.); c.xy += position.xy * (.25 + age * .7); gl_Position = projectionMatrix * c; }`,
    fragmentShader: `varying vec2 v; uniform float age; ${GLSL}
      void main() {
        float r = length(v) + (noise(v * 3. + 5.) - .5) * .08, a = exp(-age * 1.1);
        float k = smoothstep(.05, 0., abs(r - .86)) * .7 + smoothstep(.04, 0., abs(r - .58)) * .4 + smoothstep(.45, 0., r) * exp(-age * 2.) * .6;
        gl_FragColor = vec4(.17, .21, .27, k * a * (.6 + noise(v * 9.) * .5));
      }`,
  }));
  m.renderOrder = 20; m.visible = false; scene.add(m); drops.push(m);
}
let nextDrop = 0, nextRing = 0;
const drop = (p) => { const m = drops[nextDrop++ % drops.length]; m.position.copy(p); m.material.uniforms.age.value = 0; m.visible = true; };
const ring = (x, z, k = 1) => rings.value[nextRing++ % RINGS].set(x, z, time.value, k);

/* ---------- looking and drifting ---------- */
const look = { yaw: 0, pitch: 0, vy: 0, vp: 0 }, view = { yaw: 0, pitch: 0 }, pos = new V3(0, 0, 0), vel = new V3(), keys = new Set(), touch = new Map();
let lastInput = -99, moved = 0, pinch = 0, usedLook = false;
const used = () => { lastInput = clock; if (!usedLook) { usedLook = true; setTimeout(() => hint.classList.add("gone"), 1800); } };
const push = (ahead, right = 0, up = 0) => {
  const cp = Math.cos(view.pitch), s = Math.sin(view.yaw), c = Math.cos(view.yaw);
  vel.x += -s * cp * ahead + c * right; vel.y += Math.sin(view.pitch) * ahead + up; vel.z += -c * cp * ahead - s * right;
};
canvas.addEventListener("pointerdown", (e) => {
  canvas.setPointerCapture(e.pointerId); touch.set(e.pointerId, [e.clientX, e.clientY]);
  if (touch.size === 1) moved = 0; else moved = 99;
  pinch = 0; canvas.classList.add("held");
});
canvas.addEventListener("pointermove", (e) => {
  const at = touch.get(e.pointerId); if (!at) return;
  const dx = e.clientX - at[0], dy = e.clientY - at[1]; at[0] = e.clientX; at[1] = e.clientY;
  if (touch.size === 1) {
    moved += Math.abs(dx) + Math.abs(dy); if (moved < 6) return;
    const k = camera.fov * Math.PI / 180 / innerHeight * 1.15;
    look.yaw += dx * k; look.pitch = clamp(look.pitch + dy * k, -1.5, 1.5); used();
  } else {
    const [a, b] = [...touch.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (pinch) push((d - pinch) * .02); pinch = d; used();
  }
});
const release = (e) => {
  const tapped = e.type === "pointerup" && touch.size === 1 && moved < 6;
  touch.delete(e.pointerId); pinch = 0; if (!touch.size) canvas.classList.remove("held");
  if (tapped) tap(e.clientX, e.clientY);
};
canvas.addEventListener("pointerup", release); canvas.addEventListener("pointercancel", release);
canvas.addEventListener("wheel", (e) => { e.preventDefault(); push(clamp(-e.deltaY * (e.deltaMode ? 20 : 1), -120, 120) * .008); used(); }, { passive: false });
addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.tagName === "BUTTON" && (e.key === " " || e.key === "Enter")) return;
  const k = e.key.toLowerCase(); if (/^(arrow(up|down|left|right)|[wasdqe])$/.test(k)) { keys.add(k); e.preventDefault(); used(); }
});
addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase())); addEventListener("blur", () => keys.clear());

const caster = new THREE.Raycaster(), spot = new V3();
function tap(x, y) {
  used();
  caster.setFromCamera(new THREE.Vector2(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2), camera);
  let hit = null, best = 99;
  for (const f of fishes) for (const s of [.22, .05, -.12, -.3, -.5]) { // beads along the body
    spot.set(s * f.len, 0, 0).applyEuler(f.group.rotation).add(f.p);
    const d = spot.distanceTo(camera.position), miss = caster.ray.distanceToPoint(spot);
    if (miss < Math.max(f.len * .13, d * .03) && d < best) { best = d; hit = f; }
  }
  if (hit) {
    hit.dash = .9; hit.speed = Math.max(hit.speed, 1.8 * hit.pace); hit.turn += (rnd() < .5 ? -1 : 1) * 1.1;
    drop(hit.p); ring(hit.p.x, hit.p.z, .8);
  } else {
    lure.p.copy(caster.ray.direction).multiplyScalar(4.6).add(camera.position); lure.p.y = clamp(lure.p.y, FLOOR + 1, SURFACE - 1);
    lure.until = clock + 9; drop(lure.p); ring(lure.p.x, lure.p.z);
  }
  if (still) frame(0);
}

/* ---------- running ---------- */
let still = false, clock = 0, last = 0, ringAt = 2, quality = Math.min(devicePixelRatio || 1, 2), slow = 0;
function size() {
  renderer.setPixelRatio(quality); renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight; camera.fov = camera.aspect < 1 ? 74 : 60; camera.updateProjectionMatrix();
}
const eye = new V3();
function frame(dt) {
  clock += dt; const t = still ? time.value : (time.value += dt);
  const turn = 1.3 * dt, go = 5 * dt;
  if (keys.has("arrowleft")) look.yaw += turn; if (keys.has("arrowright")) look.yaw -= turn;
  if (keys.has("arrowup")) look.pitch = Math.min(1.5, look.pitch + turn); if (keys.has("arrowdown")) look.pitch = Math.max(-1.5, look.pitch - turn);
  if (keys.has("w")) push(go); if (keys.has("s")) push(-go); if (keys.has("a")) push(0, -go); if (keys.has("d")) push(0, go);
  if (keys.has("e")) push(0, 0, go); if (keys.has("q")) push(0, 0, -go);
  // left alone, the view turns very slowly by itself
  if (!still && !reduced) look.yaw -= dt * .028 * smooth(6, 14, clock - Math.max(lastInput, 0));
  view.yaw = toward(view.yaw, look.yaw, dt, .11); view.pitch = toward(view.pitch, look.pitch, dt, .11);
  pos.addScaledVector(vel, dt); vel.multiplyScalar(Math.exp(-dt / .6));
  const r = Math.hypot(pos.x, pos.z); if (r > ROAM) { pos.x *= ROAM / r; pos.z *= ROAM / r; }
  pos.y = clamp(pos.y, FLOOR + 1.1, SURFACE - 1.2);
  eye.copy(pos); if (!reduced) { eye.y += Math.sin(t * .42) * .09; eye.x += Math.sin(t * .29) * .06; }
  camera.position.copy(eye); camera.rotation.set(view.pitch, view.yaw, reduced ? 0 : Math.sin(t * .23) * .008); camera.updateMatrixWorld();
  paper.position.copy(eye);
  if (!still) {
    for (const f of fishes) swim(f, dt, t);
    if (t > ringAt) { ring(between(-7, 7), between(-7, 7), .7); ringAt = t + between(2.5, 5); }
  }
  fishes.forEach((f, i) => place(f, i, t));
  for (const m of drops) if (m.visible) { const a = m.material.uniforms.age; a.value += dt; if (a.value > 4) m.visible = false; }
  renderer.render(scene, camera);
}
function loop(now) {
  requestAnimationFrame(loop);
  const raw = (now - last) / 1000; last = now; if (raw <= 0) return;
  frame(Math.min(raw, .05));
  // too slow for this device: draw fewer pixels rather than fewer frames
  if (raw < .5) slow = raw > .028 ? slow + 1 : Math.max(0, slow - 1);
  if (slow > 45 && quality > .8) { quality = Math.max(.8, quality * .8); slow = 0; size(); }
}

const stillBtn = document.getElementById("still"), fullBtn = document.getElementById("full");
const setStill = (on) => { still = on; stillBtn.textContent = on ? "Let the fish swim" : "Still the water"; };
stillBtn.onclick = () => setStill(!still);
if (!document.documentElement.requestFullscreen) fullBtn.hidden = true;
fullBtn.onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => { fullBtn.hidden = true; });
document.addEventListener("fullscreenchange", () => { fullBtn.textContent = document.fullscreenElement ? "Leave full screen" : "Full screen"; });

(async () => {
  const models = {};
  await Promise.all(Object.entries(T.fish).map(async ([name, F]) => {
    const [bodyMap, finMap] = await Promise.all([texture(F.body), texture(F.fins)]);
    const body = bodyGeometry(F, KINDS[name].width, EYES[name]); models[name] = { body, end: along(F.top.at(-1)[0]), fins: finGeometry(F, body), bodyMap, finMap };
  }));
  const [leaf, sign] = await Promise.all([texture(T.leaves), texture(T.signature)]);

  // you arrive facing the painting: its four carp, about where they hang on paper
  addFish("dark", models.dark, -2.1, -.35, -5.4, -.05);
  addFish("blue", models.blue, 2.9, .75, -5.7, Math.PI - .35);
  addFish("gold", models.gold, .1, -1.55, -5.2, -.2);
  addFish("pale", models.pale, -1.5, 1.9, -7.4, .05);
  // and the rest of the pond, behind and around you
  addFish("blue", models.blue, -6.2, -1.2, 2.4, 1.2, .9);
  addFish("dark", models.dark, 5.6, 1.4, 4.2, 2.3, .85);
  addFish("gold", models.gold, 6.4, -1.8, -.6, 1.7, 1.1);
  addFish("gold", models.gold, -1.6, 1.6, 6.0, -.3, .85);
  addFish("pale", models.pale, 1.8, -2.4, 6.8, 2.8, 1.1);
  addFish("pale", models.pale, 7.8, 2.4, -4.4, 2.0, .9);
  addFish("pale", models.pale, -7.6, 2.2, -2.2, -1.2, 1);
  addFish("dark", models.dark, -4.5, 2.0, 7.4, .6, .6);

  const teal = [.52, .62, .64], mauve = [.60, .56, .59], sage = [.58, .62, .57];
  [ // the painting's clumps first, then more all round
    [-.6, 1.3, -8.6, 1.35, 120, 1, mauve], [3.4, 2.9, -8.8, 1.3, 95, .8, sage], [-5.4, -.9, -7.4, 1.3, 95, .8, mauve],
    [-1.8, -3.2, -6.0, 1.35, 115, .95, mauve], [3.0, -3.0, -6.6, 1.35, 115, 1, teal], [5.6, -2.7, -6.0, 1.3, 115, 1, mauve], [6.8, .9, -7.0, 1.1, 75, .8, sage],
    [8.8, -2.6, -.4, 1.5, 115, 1, teal], [7.8, 1.9, 2.2, 1.2, 90, .8, mauve], [4.6, -3.2, 4.4, 1.5, 120, .95, mauve], [6.4, .4, 7.6, 1.4, 95, .9, sage],
    [.8, -2.7, 7.6, 1.4, 110, 1, teal], [-1.0, 2.6, 8.8, 1.4, 95, .9, mauve], [-5.4, -3.0, 5.0, 1.55, 120, 1, sage], [-7.6, .8, 5.4, 1.3, 90, .85, mauve],
    [-9.0, -2.0, .6, 1.5, 115, 1, mauve], [-8.4, 2.4, -2.6, 1.2, 85, .8, teal], [1.6, -4.1, .8, 1.1, 75, .9, sage], [-3.0, 4.3, -1.8, 1.0, 65, .8, sage], [3.2, 4.4, 2.6, 1.1, 70, .85, mauve],
  ].forEach((c) => addClump(leaf, ...c));

  // the painter's signature and seal, low on the left as you come in
  const seal = new THREE.Mesh(new THREE.PlaneGeometry(1.12 * 1.15, 2.22 * 1.15), new THREE.MeshBasicMaterial({ map: sign, transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: .9 }));
  sign.flipY = true; sign.needsUpdate = true;
  seal.position.set(-7.6, -2.6, -9.6); seal.lookAt(0, -1, 0); scene.add(seal);

  size(); addEventListener("resize", () => { size(); if (still) frame(0); });
  if (camera.aspect < 1) pos.z = 3.6; // a tall screen stands further back, to see all four
  for (let i = 0; i < 20; i++) frame(1 / 60);
  if (reduced) setStill(true);
  canvas.classList.add("on");
  hint.textContent = matchMedia("(pointer: coarse)").matches
    ? "Drag to look around, pinch to drift. Tap a fish, or tap the water to call them over."
    : "Drag to look around, scroll to drift. Click a fish, or click the water to call them over.";
  setTimeout(() => hint.classList.add("gone"), 14000);
  window.pond = { fishes, look, view, pos, frame, camera, drop, lure }; // for tinkering from the console
  last = performance.now(); requestAnimationFrame(loop);
})().catch((e) => { console.error(e); hint.textContent = "This pond needs 3D graphics (WebGL), and this browser couldn't start them."; });
}
