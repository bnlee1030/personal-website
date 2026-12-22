/* Swim: draws a fish bent into any swimming pose.
   The painted fish is laid on a fine mesh. Every mesh point belongs to a spot
   along the backbone (head 0 .. tail 1); for each frame the backbone is bent
   and each point turns with its part of it, so the body bends like a body
   instead of being sheared or tilted as a flat picture. The mesh is moved on
   the graphics card, so all the fish can be alive at once.

   This file only draws. How the fish move (speed, tail beats, turns) is
   decided in js/pond.js.

   makeSwimmer(img, holder, spine, box, { heading, straighten })
     img, holder  the picture, and the element the canvas is put in (same size)
     spine        backbone points, head to tail, painting px
     box          { x, y, w, h } of the picture, painting px
     heading      [x, y] direction the fish travels
     straighten   share of the painted curl that relaxes at full speed
   -> { draw(pose), attach(holder), length, lost } or null without WebGL.

   pose: phase    tail-beat phase, radians
         amp      size of the body wave (0 still .. 1 full swim)
         relax    0 the painted pose .. 1 stretched out along the heading
         bend     steady curve of the whole body, radians (+ = head clockwise)
         fin, finPhase   rowing of the front fins
         time     seconds, for the shimmer of the water
   All zero is exactly the painting. */
(() => {
  const GRID = 6;      // mesh spacing (painting px)
  const SAMPLES = 32;  // backbone resolution
  const PAD = 340;     // canvas room around the picture for the moving tail
  const PIVOT = 0.3;   // the body turns about its centre of mass, not its nose

  // How far each part of the body moves sideways, as a share of body length:
  // the curve measured on carp-like swimmers. The head swings a little, the
  // part behind the gills hardly at all, the tail most.
  const side = (s) => 0.02 - 0.0825 * s + 0.1625 * s * s;
  const sideSlope = (s) => -0.0825 + 0.325 * s;
  const K = 2 * Math.PI / 1.0; // one full wave along the body
  const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  // resample the spine evenly by length, with smoothed tangent angles
  function resample(spine) {
    const segs = []; let total = 0;
    for (let i = 1; i < spine.length; i++) {
      const [ax, ay] = spine[i - 1], [bx, by] = spine[i];
      const l = Math.hypot(bx - ax, by - ay); segs.push({ ax, ay, bx, by, l, s0: total }); total += l;
    }
    const P = [];
    for (let k = 0; k < SAMPLES; k++) {
      const at = total * k / (SAMPLES - 1);
      const g = segs.find((g) => at <= g.s0 + g.l + 1e-6) || segs[segs.length - 1];
      const t = (at - g.s0) / g.l;
      P.push([g.ax + (g.bx - g.ax) * t, g.ay + (g.by - g.ay) * t]);
    }
    let ang = P.map((_, k) => {
      const a = P[Math.max(0, k - 1)], b = P[Math.min(SAMPLES - 1, k + 1)];
      return Math.atan2(b[1] - a[1], b[0] - a[0]);
    });
    for (let k = 1; k < SAMPLES; k++) ang[k] = ang[k - 1] + wrap(ang[k] - ang[k - 1]);
    for (let pass = 0; pass < 3; pass++) ang = ang.map((_, k) => (ang[Math.max(0, k - 1)] + ang[k] * 2 + ang[Math.min(SAMPLES - 1, k + 1)]) / 4);
    return { P, ang, total };
  }
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

  function blur(A, w, h, r) {
    const tmp = new Float32Array(A.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let acc = 0, n = 0;
      for (let i = Math.max(0, x - r); i <= Math.min(w - 1, x + r); i++) { acc += A[y * w + i]; n++; }
      tmp[y * w + x] = acc / n;
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let acc = 0, n = 0;
      for (let j = Math.max(0, y - r); j <= Math.min(h - 1, y + r); j++) { acc += tmp[j * w + x]; n++; }
      A[y * w + x] = acc / n;
    }
  }

  const VERT = `
    attribute vec4 pt;    // offset from the backbone (x, y), place along it, distance from it
    attribute vec2 uv;
    uniform vec3 spine[${SAMPLES}]; // x, y, how far this part has turned
    uniform vec2 size; uniform float fin;
    varying vec2 v;
    void main() {
      float f = pt.z * ${(SAMPLES - 1).toFixed(1)};
      int i = int(min(floor(f), ${(SAMPLES - 2).toFixed(1)}));
      vec3 a = spine[i], b = spine[i + 1], m = mix(a, b, f - float(i));
      float c = cos(m.z), s = sin(m.z);
      vec2 p = m.xy + vec2(c * pt.x - s * pt.y, s * pt.x + c * pt.y);
      // the front fins (far from the backbone, front half) row along the body
      p += normalize(b.xy - a.xy) * fin * max(0., (pt.w - .34) / .2) * (1. - smoothstep(.42, .66, pt.z));
      v = uv;
      gl_Position = vec4(p.x / size.x * 2. - 1., 1. - p.y / size.y * 2., 0., 1.);
    }`;
  const FRAG = `
    precision highp float;
    varying vec2 v; uniform sampler2D img; uniform vec2 imgSize; uniform float time, water;
    void main() {
      vec2 p = v * imgSize;
      // light bending through moving water: a pixel or two of drift
      vec2 d = vec2(sin(p.y * .034 + time * 1.1) + sin(p.x * .019 - time * .7), sin(p.x * .027 + time * .9)) * water;
      gl_FragColor = texture2D(img, (p + d) / imgSize);
    }`;

  window.makeSwimmer = function (img, holder, spine, box, opts = {}) {
    const straighten = opts.straighten ?? 0.5;
    const canvas = document.createElement("canvas");
    canvas.className = "swimmer";
    const W = canvas.width = box.w + 2 * PAD, H = canvas.height = box.h + 2 * PAD;
    // in %, so it also fits a picture shown at another size
    canvas.style.cssText = `left:${-PAD / box.w * 100}%;top:${-PAD / box.h * 100}%;width:${W / box.w * 100}%;height:${H / box.h * 100}%`;
    const gl = canvas.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: false });
    if (!gl) return null;

    const S = resample(spine), L = S.total;
    const cols = Math.ceil(box.w / GRID) + 1, rows = Math.ceil(box.h / GRID) + 1, N = cols * rows;
    if (N > 65535) return null;
    const along = new Float32Array(N), qx = new Float32Array(N), qy = new Float32Array(N);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const k = j * cols + i, x = box.x + Math.min(i * GRID, box.w), y = box.y + Math.min(j * GRID, box.h);
      qx[k] = x; qy[k] = y;
      let best = Infinity;
      for (let m = 1; m < SAMPLES; m++) {
        const [ax, ay] = S.P[m - 1], [bx, by] = S.P[m];
        const dx = bx - ax, dy = by - ay;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
        const d2 = (x - ax - dx * t) ** 2 + (y - ay - dy * t) ** 2;
        if (d2 < best) { best = d2; along[k] = (m - 1 + t) / (SAMPLES - 1); }
      }
    }
    // smoothed, so the mesh never tears where two parts of a curled spine are equally near
    for (let pass = 0; pass < 3; pass++) blur(along, cols, rows, 5);
    const pt = new Float32Array(N * 4), uv = new Float32Array(N * 2);
    for (let k = 0; k < N; k++) {
      const f = along[k] * (SAMPLES - 1), i = Math.min(SAMPLES - 2, Math.floor(f)), t = f - i;
      const ox = qx[k] - (S.P[i][0] + (S.P[i + 1][0] - S.P[i][0]) * t);
      const oy = qy[k] - (S.P[i][1] + (S.P[i + 1][1] - S.P[i][1]) * t);
      pt.set([ox, oy, along[k], Math.min(1, Math.hypot(ox, oy) / (L * 0.25))], k * 4);
      uv.set([(qx[k] - box.x) / box.w, (qy[k] - box.y) / box.h], k * 2);
    }
    const idx = new Uint16Array((cols - 1) * (rows - 1) * 6); let n = 0;
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
      const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1;
      idx.set([a, b, c, b, d, c], n); n += 6;
    }

    const U = {};
    try {
      const sh = (type, src) => {
        const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        return s;
      };
      const prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog); gl.useProgram(prog);
      const attr = (name, data, size) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        const l = gl.getAttribLocation(prog, name); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, 0, 0);
      };
      attr("pt", pt, 4); attr("uv", uv, 2);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
      for (const u of ["spine", "size", "fin", "imgSize", "time", "water"]) U[u] = gl.getUniformLocation(prog, u);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
      for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); // throws on file://
      gl.uniform2f(U.size, W, H); gl.uniform2f(U.imgSize, box.w, box.h);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0);
    } catch { return null; }

    // stretched out, the body points along the way it travels
    const [hx, hy] = opts.heading || [1, 0];
    const loose = S.ang.map((a) => a - straighten * (a - S.ang[0]));
    const aim = wrap(Math.atan2(-hy, -hx) - loose.reduce((a, b) => a + b) / SAMPLES);

    const turn = new Float32Array(SAMPLES), bones = new Float32Array(SAMPLES * 3);
    const root = Math.round(PIVOT * (SAMPLES - 1));
    function pose(q) {
      for (let m = 0; m < SAMPLES; m++) {
        const s = m / (SAMPLES - 1), w = K * s - q.phase;
        turn[m] = q.relax * (loose[m] - S.ang[m] + aim)
          + q.amp * (sideSlope(s) * Math.sin(w) + side(s) * K * Math.cos(w)) // the travelling wave
          + q.amp * 0.24 * smooth(0.82, 1, s) * Math.cos(w)                  // the soft tail fin trails behind
          + q.bend * (PIVOT - s);
      }
      // rebuild the backbone outward from the centre of mass, which itself
      // rocks slightly against the beat of the tail
      const rock = q.amp * L * side(PIVOT) * Math.sin(K * PIVOT - q.phase), a0 = S.ang[root];
      const put = (m, x, y) => { bones[m * 3] = x; bones[m * 3 + 1] = y; bones[m * 3 + 2] = turn[m]; };
      put(root, S.P[root][0] - box.x + PAD - Math.sin(a0) * rock, S.P[root][1] - box.y + PAD + Math.cos(a0) * rock);
      for (const dir of [1, -1]) for (let m = root + dir; m >= 0 && m < SAMPLES; m += dir) {
        const o = m - dir, a = (turn[m] + turn[o]) / 2, c = Math.cos(a), s = Math.sin(a);
        const dx = S.P[m][0] - S.P[o][0], dy = S.P[m][1] - S.P[o][1];
        put(m, bones[o * 3] + c * dx - s * dy, bones[o * 3 + 1] + s * dx + c * dy);
      }
    }

    const api = {
      length: L, lost: false, canvas,
      pivot: S.P[root], // painting px
      attach(el) { if (canvas.parentNode !== el) el.appendChild(canvas); },
      draw(q) {
        if (api.lost) return;
        pose(q);
        gl.uniform3fv(U.spine, bones);
        gl.uniform1f(U.fin, q.fin * L * 0.016 * Math.sin(q.finPhase));
        gl.uniform1f(U.time, q.time % 1000); gl.uniform1f(U.water, q.water);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0);
      },
    };
    // if the browser takes the graphics context away, fall back to the picture
    canvas.addEventListener("webglcontextlost", () => { api.lost = true; });
    api.attach(holder);
    return api;
  };
})();
