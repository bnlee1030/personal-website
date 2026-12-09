/* Bend-swim: for a fish painted mid-curl (the big carp on the right).
   Instead of pushing the body sideways, this bends it along its spine like a
   real fish: as it swims, the curl relaxes toward straight and the tail beats
   past the middle to the other side.

   The picture is drawn as a fine mesh laid over the sprite. Each mesh point
   belongs to a spot along the backbone (head 0 .. tail 1); every frame the
   backbone is re-bent, and each point turns with its part of the spine, so the
   body keeps its width instead of being sheared.

   Usage: const s = makeBendSwimmer(fishEl, spine, box, { straighten, beat });
          s.start(); s.set(freq, amp); s.stop();
   amp 0 = the painted pose; amp 1 = full swim (most straightened, full beat). */
(() => {
  const GRID = 6;      // mesh spacing over the sprite (painting px)
  const SAMPLES = 64;  // backbone resolution
  const PAD = 340;     // canvas room around the sprite for the straightened tail

  // resample the spine evenly by length; smooth tangent angles along it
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
    // tangent angle at each sample, unwrapped, then smoothed so it bends gradually
    let ang = P.map((_, k) => {
      const a = P[Math.max(0, k - 1)], b = P[Math.min(SAMPLES - 1, k + 1)];
      return Math.atan2(b[1] - a[1], b[0] - a[0]);
    });
    for (let k = 1; k < SAMPLES; k++) while (ang[k] - ang[k - 1] > Math.PI) ang[k] -= 2 * Math.PI;
    for (let k = 1; k < SAMPLES; k++) while (ang[k] - ang[k - 1] < -Math.PI) ang[k] += 2 * Math.PI;
    for (let pass = 0; pass < 4; pass++) ang = ang.map((_, k) => (ang[Math.max(0, k - 1)] + ang[k] * 2 + ang[Math.min(SAMPLES - 1, k + 1)]) / 4);
    return { P, ang, total };
  }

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
    attribute vec2 pos; attribute vec2 uv; uniform vec2 size; varying vec2 v;
    void main() { v = uv; gl_Position = vec4(pos / size * 2. - 1., 0., 1.); gl_Position.y *= -1.; }`;
  const FRAG = `
    precision mediump float; varying vec2 v; uniform sampler2D img;
    void main() { gl_FragColor = texture2D(img, v); }`;

  window.makeBendSwimmer = function (fishEl, spine, box, opts = {}) {
    const straighten = opts.straighten ?? 0.6; // share of the curl that relaxes at full swim
    const beat = opts.beat ?? 0.5;             // tail beat, radians at the tail tip
    const img = fishEl.querySelector("img");
    const holder = fishEl.querySelector(".fish__sway");
    const canvas = document.createElement("canvas");
    canvas.className = "swimmer";
    canvas.width = box.w + 2 * PAD; canvas.height = box.h + 2 * PAD;
    canvas.style.cssText = `left:${-PAD}px;top:${-PAD}px;width:${canvas.width}px;height:${canvas.height}px`;
    const gl = canvas.getContext("webgl", { premultipliedAlpha: true, alpha: true });
    if (!gl) return null;

    const S = resample(spine);
    // mesh over the sprite, in sprite coordinates
    const cols = Math.ceil(box.w / GRID) + 1, rows = Math.ceil(box.h / GRID) + 1;
    const N = cols * rows;
    const sArr = new Float32Array(N), qx = new Float32Array(N), qy = new Float32Array(N);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const k = j * cols + i, x = box.x + Math.min(i * GRID, box.w), y = box.y + Math.min(j * GRID, box.h);
      qx[k] = x; qy[k] = y;
      let best = Infinity, bs = 0;
      for (let m = 1; m < SAMPLES; m++) {
        const [ax, ay] = S.P[m - 1], [bx, by] = S.P[m];
        const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
        const d2 = (x - ax - dx * t) ** 2 + (y - ay - dy * t) ** 2;
        if (d2 < best) { best = d2; bs = (m - 1 + t) / (SAMPLES - 1); }
      }
      sArr[k] = bs;
    }
    // smooth "how far along the body" so the mesh never tears where two parts
    // of the curled spine are equally near (inside the curl)
    for (let pass = 0; pass < 3; pass++) blur(sArr, cols, rows, 5);
    // each point's offset from its backbone spot, and distance (for the fins)
    const at = (s) => { const f = s * (SAMPLES - 1), i = Math.min(SAMPLES - 2, Math.floor(f)), t = f - i; return [i, t]; };
    const ox = new Float32Array(N), oy = new Float32Array(N), far = new Float32Array(N);
    for (let k = 0; k < N; k++) {
      const [i, t] = at(sArr[k]);
      const px = S.P[i][0] + (S.P[i + 1][0] - S.P[i][0]) * t, py = S.P[i][1] + (S.P[i + 1][1] - S.P[i][1]) * t;
      ox[k] = qx[k] - px; oy[k] = qy[k] - py;
      far[k] = Math.min(1, Math.hypot(ox[k], oy[k]) / (S.total * 0.25));
    }
    const pos = new Float32Array(N * 2), uv = new Float32Array(N * 2);
    for (let k = 0; k < N; k++) { uv[k * 2] = (qx[k] - box.x) / box.w; uv[k * 2 + 1] = (qy[k] - box.y) / box.h; }
    const idx = new Uint16Array((cols - 1) * (rows - 1) * 6); let n = 0;
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
      const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1;
      idx.set([a, b, c, b, d, c], n); n += 6;
    }
    if (N > 65535) return null;

    let U = {}, posBuf;
    try {
      const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
      const prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog); gl.useProgram(prog);
      posBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf); gl.bufferData(gl.ARRAY_BUFFER, pos, gl.DYNAMIC_DRAW);
      const lp = gl.getAttribLocation(prog, "pos"); gl.enableVertexAttribArray(lp); gl.vertexAttribPointer(lp, 2, gl.FLOAT, false, 0, 0);
      const uvBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf); gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);
      const lu = gl.getAttribLocation(prog, "uv"); gl.enableVertexAttribArray(lu); gl.vertexAttribPointer(lu, 2, gl.FLOAT, false, 0, 0);
      const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
      U.size = gl.getUniformLocation(prog, "size");
      const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t);
      for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.uniform2f(U.size, canvas.width, canvas.height);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    } catch (e) { return null; }

    // re-bend the backbone and move every mesh point with its part of it
    const newP = Array.from({ length: SAMPLES }, () => [0, 0]), dphi = new Float32Array(SAMPLES);
    let phase = 0, finPhase = 0, freq = 1, amp = 0;
    function bend() {
      for (let m = 0; m < SAMPLES; m++) {
        const s = m / (SAMPLES - 1);
        const relax = -straighten * amp * (S.ang[m] - S.ang[0]);          // uncurl toward straight
        const wave = amp * beat * Math.pow(s, 1.5) * Math.sin(2 * Math.PI * 0.85 * s - phase); // tail beat
        dphi[m] = relax + wave;
      }
      newP[0][0] = S.P[0][0]; newP[0][1] = S.P[0][1];
      for (let m = 1; m < SAMPLES; m++) {
        const a = (dphi[m] + dphi[m - 1]) / 2, c = Math.cos(a), s = Math.sin(a);
        const dx = S.P[m][0] - S.P[m - 1][0], dy = S.P[m][1] - S.P[m - 1][1];
        newP[m][0] = newP[m - 1][0] + c * dx - s * dy; newP[m][1] = newP[m - 1][1] + s * dx + c * dy;
      }
      const fin = amp * S.total * 0.012 * Math.sin(finPhase);
      for (let k = 0; k < N; k++) {
        const [i, t] = at(sArr[k]);
        const a = dphi[i] + (dphi[i + 1] - dphi[i]) * t, c = Math.cos(a), s = Math.sin(a);
        const bx = newP[i][0] + (newP[i + 1][0] - newP[i][0]) * t, by = newP[i][1] + (newP[i + 1][1] - newP[i][1]) * t;
        let x = bx + c * ox[k] - s * oy[k], y = by + s * ox[k] + c * oy[k];
        // front fins (far from the spine, front half) row along the body
        const row = fin * Math.max(0, Math.min(1, (far[k] - 0.36) / 0.2)) * (1 - Math.max(0, Math.min(1, (sArr[k] - 0.42) / 0.24)));
        if (row) { const ti = Math.min(SAMPLES - 2, i); const tx = newP[ti + 1][0] - newP[ti][0], ty = newP[ti + 1][1] - newP[ti][1], tl = Math.hypot(tx, ty) || 1; x += tx / tl * row; y += ty / tl * row; }
        pos[k * 2] = x - box.x + PAD; pos[k * 2 + 1] = y - box.y + PAD;
      }
    }
    const draw = () => {
      bend();
      gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, pos);
      gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0);
    };
    let raf = 0, last = 0;
    const tick = (now) => {
      const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
      phase += dt * freq * 2 * Math.PI; finPhase += dt * freq * 0.8 * 2 * Math.PI;
      draw(); raf = requestAnimationFrame(tick);
    };
    return {
      set(f, a) { freq = f; amp = a; },
      prepare() { if (!canvas.isConnected) holder.appendChild(canvas); draw(); },
      start() {
        if (!canvas.isConnected) holder.appendChild(canvas);
        fishEl.classList.add("gl-swim"); draw();
        if (!raf) { last = 0; raf = requestAnimationFrame(tick); }
      },
      pause() { cancelAnimationFrame(raf); raf = 0; },
      stop() { cancelAnimationFrame(raf); raf = 0; fishEl.classList.remove("gl-swim"); phase = finPhase = 0; },
      // for previews/tests: draw one frame at a given state
      frame(p, a) { phase = p; amp = a; draw(); },
    };
  };
})();
