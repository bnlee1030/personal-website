/* Pond: fish that sway, ripple, and swim off to a section. No dependencies. */
(() => {
  const W = 1922, H = 1381;                    // painting size in px
  const FISH_BOX = { x0: 100, y0: 280, x1: 1680, y1: 1170 }; // area that must stay visible
  const SECTION_BG = {                         // which part of the pond each section shows
    about: "8% 62%", blog: "55% 52%", music: "96% 22%", professional: "45% 100%",
  };
  const SITE_TITLE = document.title.split(" · ").pop(); // "Brendan Lee", even on a section's own page

  /* ---------- addresses ----------
     On bnlee.com (and when testing locally) every section has a real address,
     e.g. bnlee.com/professional, so search engines can find each one. Anywhere
     else (like the private preview) addresses fall back to bnlee.com/#/professional.
     Old #/ links are quietly converted. */
  const SITE = new URL("../", document.currentScript.src); // the site's root
  const PATHS = /^https?:$/.test(location.protocol) &&
    /(^|\.)bnlee\.com$|^localhost$|^127\.0\.0\.1$/.test(location.hostname);
  const href = (path) => (PATHS ? new URL(path, SITE).pathname + location.search : `#/${path}`);
  const currentPath = () => PATHS
    ? location.pathname.slice(SITE.pathname.length).replace(/index\.html$/, "").replace(/\/$/, "")
    : location.hash.replace(/^#\/?/, "");
  let goingBack = false;
  function go(path, back = false) {
    if (!PATHS) { goingBack = back; location.hash = `#/${path}`; return; }
    if (currentPath() === path) return;
    history.pushState(null, "", href(path));
    route(true, back);
  }
  window.pondNav = { href, go, site: SITE };

  /* ---------- visitor counts ----------
     GoatCounter (goatcounter.com): free, no cookies, no tracking of individuals,
     so no cookie banner is needed. Put your GoatCounter code here (the "xyz" in
     xyz.goatcounter.com) to switch it on. Only counts on bnlee.com itself. */
  const GOATCOUNTER = "";
  const count = (() => {
    if (!GOATCOUNTER || !/(^|\.)bnlee\.com$/.test(location.hostname)) return () => {};
    window.goatcounter = { no_onload: true };
    const tag = document.createElement("script");
    tag.async = true; tag.src = "https://gc.zgo.at/count.js";
    tag.dataset.goatcounter = `https://${GOATCOUNTER}.goatcounter.com/count`;
    const waiting = [];
    tag.onload = () => waiting.splice(0).forEach((send) => send());
    document.head.appendChild(tag);
    return (vars) => {
      const send = () => window.goatcounter.count(vars);
      window.goatcounter.count ? send() : waiting.push(send);
    };
  })();
  if (PATHS && location.hash.startsWith("#/")) history.replaceState(null, "", href(location.hash.slice(2)));
  // links marked data-nav="<path>" become real links (or #/ links) and open in place
  const wireLinks = (root = document) => root.querySelectorAll("a[data-nav]").forEach((a) => { a.href = href(a.dataset.nav); });
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a[data-nav]");
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault(); go(a.dataset.nav, a.matches(".back, .eyebrow a"));
  });

  const body = document.body;
  const pond = document.getElementById("pond");
  const stage = document.getElementById("stage");
  const ripples = document.getElementById("ripples");
  const bgImg = stage.querySelector(".stage__bg");
  const signature = document.getElementById("signature");
  const shore = document.getElementById("shore");
  const shoreBg = shore.querySelector(".shore__bg");
  const fishEls = [...stage.querySelectorAll(".fish")];
  const menuLinks = [...document.querySelectorAll(".menu a")];
  const legendLinks = [...document.querySelectorAll(".legend a")];
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const fish = Object.fromEntries(fishEls.map((el) => {
    const cs = el.style;
    const [hx, hy] = el.dataset.heading.split(",").map(Number);
    const len = Math.hypot(hx, hy);
    return [el.dataset.fish, {
      el, name: el.dataset.fish,
      left: +cs.getPropertyValue("--x"), top: +cs.getPropertyValue("--y"),
      w: +cs.getPropertyValue("--w"), h: +cs.getPropertyValue("--h"),
      hx: hx / len, hy: hy / len,
      alpha: null,
    }];
  }));
  // hit-test order: top-most first (later in DOM = on top)
  const hitOrder = fishEls.map((el) => fish[el.dataset.fish]).reverse();

  /* ---------- evening: moonlit from 7pm to 6am, visitor's local time ----------
     Preview either look any time with ?mode=evening or ?mode=day. */
  function isEvening() {
    const forced = new URLSearchParams(location.search).get("mode");
    if (forced === "evening" || forced === "day") return forced === "evening";
    const h = new Date().getHours();
    return h >= 19 || h < 6;
  }
  const applyMode = () => body.classList.toggle("evening", isEvening());
  applyMode();
  setInterval(applyMode, 5 * 60 * 1000); // pick up dusk/dawn if the page stays open

  /* ---------- layout: fit the painting to the viewport ----------
     On tall, narrow screens (phones) the pond is turned a quarter turn, so the
     fish swim up the screen and the painting fills it instead of sitting in a
     thin band. Seen from above, a pond has no "up", so nothing looks wrong. */
  let scale = 0.5, tx = 0, ty = 0, rotated = false;
  function layout() {
    const vw = innerWidth, vh = innerHeight;
    rotated = vw / vh < 0.75;
    body.classList.toggle("rotated", rotated);
    const small = vw < 560;
    const top = small ? 60 : 72, bottom = small ? 56 : 80, side = small ? 8 : 40;
    // work in the frame as it appears on screen
    const RW = rotated ? H : W, RH = rotated ? W : H;
    const b = FISH_BOX;
    const box = rotated
      ? { x0: b.y0, x1: b.y1, y0: W - b.x1, y1: W - b.x0 }
      : b;
    const bw = box.x1 - box.x0, bh = box.y1 - box.y0;
    const cover = Math.max(vw / RW, vh / RH);
    const fit = Math.min((vw - side * 2) / bw, (vh - top - bottom) / bh);
    scale = Math.min(cover, fit);
    tx = vw / 2 - (box.x0 + box.x1) / 2 * scale;
    ty = (top + vh - bottom) / 2 - (box.y0 + box.y1) / 2 * scale;
    // when the painting is larger than the screen, never show past its edges
    if (RW * scale >= vw) tx = Math.min(0, Math.max(vw - RW * scale, tx));
    if (RH * scale >= vh) ty = Math.min(0, Math.max(vh - RH * scale, ty));
    stage.style.setProperty("--s", scale);
    stage.style.setProperty("--tx", tx + "px");
    stage.style.setProperty("--ty", (rotated ? ty + W * scale : ty) + "px");
    stage.style.setProperty("--rot", rotated ? "-90deg" : "0deg");
    // the signature would read sideways when turned: swap in a copy without it
    // and show the signature upright in the corner instead
    const bgSrc = new URL(rotated ? "assets/background-nosig.webp" : "assets/background.webp", SITE).href;
    if (bgImg.src !== bgSrc) bgImg.src = bgSrc;
    signature.style.width = Math.round(112 * scale) + "px";
    stage.classList.add("ready"); // css keeps the painting hidden until it is in place
  }
  addEventListener("resize", layout);
  layout();

  // direction of a fish's heading as seen on screen
  const screenHeading = (f) => (rotated ? { x: f.hy, y: -f.hx } : { x: f.hx, y: f.hy });

  /* ---------- pixel-accurate hit testing on the fish ---------- */
  const A = 4; // alpha map downsample
  function buildAlpha(f) {
    const img = f.el.querySelector("img");
    const make = () => {
      try {
        const c = document.createElement("canvas");
        c.width = Math.ceil(f.w / A); c.height = Math.ceil(f.h / A);
        const g = c.getContext("2d", { willReadFrequently: true });
        g.drawImage(img, 0, 0, c.width, c.height);
        f.alpha = { w: c.width, data: g.getImageData(0, 0, c.width, c.height).data };
      } catch { f.alpha = "box"; } // e.g. opened from file:// - fall back to the box
    };
    img.complete ? make() : img.addEventListener("load", make, { once: true });
  }
  Object.values(fish).forEach(buildAlpha);

  function toPainting(e) {
    const u = (e.clientX - tx) / scale, v = (e.clientY - ty) / scale;
    return rotated ? { x: W - v, y: u } : { x: u, y: v };
  }
  function fishAt(p) {
    for (const f of hitOrder) {
      const lx = p.x - f.left - f.x, ly = p.y - f.top - f.y; // f.x, f.y: where it has drifted to
      if (lx < 0 || ly < 0 || lx >= f.w || ly >= f.h) continue;
      if (!f.alpha || f.alpha === "box") return f;
      // look in a small neighbourhood so thin fins and tails are easy to hit
      const ax = Math.floor(lx / A), ay = Math.floor(ly / A), aw = f.alpha.w;
      const ah = f.alpha.data.length / 4 / aw;
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
        const x = ax + dx, y = ay + dy;
        if (x < 0 || y < 0 || x >= aw || y >= ah) continue;
        if (f.alpha.data[(y * aw + x) * 4 + 3] > 60) return f;
      }
    }
    return null;
  }

  /* ---------- highlight ---------- */
  let lit = null;
  function light(name) {
    if (lit === name) return;
    lit = name;
    fishEls.forEach((el) => el.classList.toggle("lit", el.dataset.fish === name));
    legendLinks.forEach((a) => a.classList.toggle("lit", a.dataset.for === name));
    stage.classList.toggle("has-lit", !!name);
  }

  let busy = false;
  pond.addEventListener("pointermove", (e) => {
    if (busy || e.pointerType === "touch") return;
    const p = toPainting(e);
    const f = fishAt(p);
    light(f ? f.name : null);
    if (finePointer) { cursor = p; setTargets(); }
    pond.style.cursor = f ? "pointer" : "";
  });
  pond.addEventListener("pointerleave", () => {
    if (busy) return;
    light(null);
    cursor = null; setTargets();
  });
  pond.addEventListener("click", (e) => {
    if (busy || e.target.closest(".legend") || e.target.closest("a[data-nav]")) return; // keyboard: handled as a link
    e.preventDefault();
    const p = toPainting(e);
    const f = fishAt(p);
    if (f) { count({ path: `fish-${f.name}`, title: `Clicked the ${f.name} fish`, event: true }); go(f.name); }
    else { ripple(p.x, p.y); startle(p); }
  });
  fishEls.forEach((el) => {
    el.addEventListener("focus", () => light(el.dataset.fish));
    el.addEventListener("blur", () => light(null));
  });
  legendLinks.forEach((a) => {
    a.addEventListener("pointerenter", () => light(a.dataset.for));
    a.addEventListener("pointerleave", () => light(null));
    a.addEventListener("focus", () => light(a.dataset.for));
    a.addEventListener("blur", () => light(null));
  });

  /* ---------- ripples ---------- */
  function ripple(x, y, size = 1) {
    if (reduceMotion) return;
    for (const cls of ["ripple", "ripple r2"]) {
      const r = document.createElement("span");
      r.className = cls;
      r.style.left = x + "px"; r.style.top = y + "px";
      r.style.scale = size;
      ripples.appendChild(r);
      r.addEventListener("animationend", () => r.remove());
    }
  }
  // now and then, a fish breaks the surface near its mouth, or a ring drifts by
  (function idle() {
    setTimeout(() => {
      if (body.dataset.view === "pond" && !busy && !document.hidden) {
        const all = Object.values(fish);
        const f = all[Math.floor(Math.random() * all.length)];
        const p = Math.random() < 0.6
          ? { x: f.head.x + f.x, y: f.head.y + f.y }
          : { x: 200 + Math.random() * 1500, y: 200 + Math.random() * 1000 };
        ripple(p.x + (Math.random() - .5) * 40, p.y + (Math.random() - .5) * 30, 0.6 + Math.random() * 0.5);
      }
      idle();
    }, 3800 + Math.random() * 3500);
  })();

  /* ---------- how the fish move ----------
     One small simulation runs every fish, resting or swimming, and js/swim.js
     draws the result. The rule that makes it read as swimming: the tail drives
     the fish. A fish covers about 0.7 of its length per tail beat, so the beat
     speeds up and slows down with how fast it is really going. */
  // each fish's backbone, head to tail (painting px)
  const SPINES = {
    about: [[1112,655],[1010,686],[880,714],[740,738],[600,752],[470,748],[360,722],[285,680],[225,612],[170,555],[110,505]],
    music: [[1158,428],[1240,438],[1340,470],[1440,520],[1525,585],[1580,665],[1600,755],[1590,840],[1565,915],[1545,975]],
    professional: [[1082,1075],[1010,1065],[920,1040],[830,1005],[760,962],[715,915],[690,872]],
    blog: [[848,362],[770,352],[680,346],[590,344],[510,340],[445,330]],
  };
  // straighten: how much of the painted curl relaxes at full speed
  // arc: how far the fish turns over its swim away (radians, + = clockwise)
  const STYLE = {
    about: { straighten: .6, arc: -.3 }, music: { straighten: .65, arc: .35 },
    professional: { straighten: .5, arc: -.4 }, blog: { straighten: .3, arc: .3 },
  };
  const STRIDE = .7;          // body lengths per tail beat
  const NOTICE_RADIUS = 520;  // painting px: how near the cursor must be
  const LEAN = 14;            // furthest a fish edges toward you, painting px
  const COIL = .2;            // seconds a startled fish coils before it kicks off
  const finePointer = matchMedia("(hover: hover) and (pointer: fine)").matches;
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
  const toward = (from, to, dt, tau) => to + (from - to) * Math.exp(-dt / tau);

  const newPose = () => ({ phase: Math.random() * 6.28, finPhase: Math.random() * 6.28, amp: 0, relax: 0, bend: 0, fin: 0, time: Math.random() * 100, water: 0 });
  const spineLength = (P) => P.slice(1).reduce((l, p, i) => l + Math.hypot(p[0] - P[i][0], p[1] - P[i][1]), 0);
  Object.values(fish).forEach((f) => Object.assign(f, {
    sway: f.el.querySelector(".fish__sway"), img: f.el.querySelector("img"),
    head: { x: SPINES[f.name][0][0], y: SPINES[f.name][0][1] },
    len: spineLength(SPINES[f.name]),
    sw: undefined, pose: newPose(), seed: Math.random() * 100,
    x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, look: 0, lookTo: 0, // small moves around its place
    stir: 0, nextStir: 2 + Math.random() * 8,                   // bursts of activity
    trip: null,                                                 // swimming away or home
  }));

  const makeFor = (f, img, holder) => window.makeSwimmer &&
    window.makeSwimmer(img, holder, SPINES[f.name], { x: f.left, y: f.top, w: f.w, h: f.h }, { heading: [f.hx, f.hy], straighten: STYLE[f.name].straighten }) || null;
  function bringToLife(f) {
    if (f.sw !== undefined || reduceMotion || !f.img.naturalWidth) return;
    f.sw = makeFor(f, f.img, f.sway);
    if (f.sw) { f.sw.draw({ ...f.pose, water: 0 }); f.el.classList.add("alive"); }
  }

  // smooth wandering value between -1 and 1
  const wander = (t) => (Math.sin(t) + Math.sin(t * 1.618 + 2) + Math.sin(t * .414 + 5)) / 3;

  function moveBody(q, dt, t, f, speed, stir, extraBend) {
    // resting carp still scull gently, more at some moments than others
    const restBeat = .34 * Math.pow(1000 / f.len, .35);
    const effort = clamp(speed / (1.4 * f.len));
    const rest = .2 + .08 * wander(t * .5 + f.seed);
    const amp = Math.max(rest + stir * .4, .25 + effort * .75 * (speed > 1 ? 1 : 0));
    q.amp = toward(q.amp, amp, dt, amp > q.amp ? .12 : .5);
    q.phase += dt * 6.2832 * (restBeat + stir * .9 + speed / (STRIDE * f.len));
    q.relax = toward(q.relax, Math.max(effort, .07 + .07 * wander(t * .3 + f.seed + 9)), dt, .28);
    q.bend = toward(q.bend, .1 * wander(t * .37 + f.seed + 4) + extraBend, dt, .09);
    // front fins row when it hovers and fold back against the body at speed
    q.fin = toward(q.fin, .75 * (1 - effort) + stir * .5, dt, .3);
    q.finPhase += dt * 6.2832 * (.5 + .25 * wander(t * .6 + f.seed) + stir);
    q.time += dt;
    q.water = toward(q.water, 1.1, dt, 1);
  }

  // where a fish is after travelling q px along a gentle arc (q < 0: before home)
  function onArc(f, q, curve) {
    const turn = curve * q, half = turn / 2;
    const reach = Math.abs(half) < 1e-4 ? q : q * Math.sin(half) / half;
    const c = Math.cos(half), s = Math.sin(half);
    return { x: reach * (f.hx * c - f.hy * s), y: reach * (f.hx * s + f.hy * c), turn };
  }

  function updateFish(f, dt, t) {
    let speed = 0, bend = 0, x, y, turn = 0, fade = 1;
    const trip = f.trip;
    if (trip) {
      trip.t += dt;
      const side = Math.sign(trip.curve), before = trip.q;
      if (trip.away) {
        // coil into a C, snap back the other way, then drive off
        const k = trip.t - COIL, top = 1000 + f.len;
        trip.q = k <= 0 ? -.015 * f.len * ease(trip.t / COIL) : -.015 * f.len + top * (k - .22 * (1 - Math.exp(-k / .22)));
        bend = side * (k <= 0 ? 1.15 * ease(trip.t / (COIL * .8)) : -.75 * Math.exp(-k / .1) + .3);
        fade = 1 - ease((trip.t - 1.15) / .5);
        if (trip.t > 1.7) { f.away = true; trip.done(); }
      } else {
        // arrive fast, then glide in and settle
        const u = clamp(trip.t / 2.4);
        trip.q = -1000 * Math.pow(1 - u, 3);
        bend = side * .3 * (1 - u);
        fade = ease(trip.t / .5);
        if (u === 1) { f.trip = null; f.el.classList.remove("swimming"); f.vx = f.vy = 0; }
      }
      speed = Math.max(0, (trip.q - before) / Math.max(dt, .001));
      ({ x, y, turn } = onArc(f, trip.q, trip.curve));
      // each stroke gives a small push, so it surges rather than slides
      const push = Math.sin(2 * f.pose.phase) * .006 * f.len * clamp(speed / f.len);
      x += f.x + f.hx * push; y += f.y + f.hy * push; // it sets off from wherever it had drifted to
    } else {
      // now and then it gives a lazy stroke or two and noses forward
      f.nextStir -= dt;
      if (f.nextStir < 0) {
        f.nextStir = 6 + Math.random() * 9;
        const k = 50 + Math.random() * 60;
        f.vx += f.hx * k; f.vy += f.hy * k; f.stir = Math.max(f.stir, .5 + Math.random() * .3);
      }
      // held loosely in place, as if by the water: a damped spring
      const tx = f.tx + 7 * wander(t * .23 + f.seed + 1), ty = f.ty + 5 * wander(t * .29 + f.seed + 7);
      f.vx += ((tx - f.x) * 9 - f.vx * 4.2) * dt; f.vy += ((ty - f.y) * 9 - f.vy * 4.2) * dt;
      f.x += f.vx * dt; f.y += f.vy * dt;
      x = f.x; y = f.y;
      speed = Math.max(0, f.vx * f.hx + f.vy * f.hy) * .8;
    }
    f.stir = toward(f.stir, 0, dt, .8);
    f.look = toward(f.look, f.lookTo, dt, .45);
    if (!trip) bend += f.look * .42; // it curves its body to look at you
    moveBody(f.pose, dt, t, f, speed, f.stir, bend);
    if (f.sw && f.sw.lost) { f.sw = null; f.el.classList.remove("alive"); }
    f.sway.style.translate = `${x.toFixed(2)}px ${y.toFixed(2)}px`;
    f.sway.style.rotate = `${(turn + f.look * .02).toFixed(4)}rad`;
    f.sway.style.opacity = fade === 1 ? "" : fade.toFixed(3);
    if (f.sw && !(guest && guest.f === f)) f.sw.draw(f.pose);
  }

  // The small fish at the top of a section page is the pond's own fish: its
  // drawing is moved onto the page and back, so opening a page builds nothing.
  let guest = null;
  function drawGuest() {
    const f = guest.f, holder = guest.sec.querySelector(".section__fish");
    if (!holder) return;
    const ok = !!f.sw && !f.sw.lost;
    holder.classList.toggle("alive", ok);
    if (!ok) return;
    f.sw.attach(holder); // every time: a page that is filled in late replaces its picture
    f.sw.draw(guest.pose);
  }
  function updateGuest(dt, t) {
    const f = guest.f;
    guest.t += dt;
    moveBody(guest.pose, dt, t, f, 1.6 * f.len * Math.pow(1 - clamp(guest.t / 1.7), 2), 0, 0);
    drawGuest();
  }
  function setGuest(next) {
    const old = guest && guest.f;
    guest = next;
    if (old && old.sw && (!next || next.f !== old)) { old.sw.attach(old.sway); old.sw.draw(old.pose); }
    if (next && !reduceMotion) { bringToLife(next.f); drawGuest(); }
  }

  let cursor = null, rafId = 0, lastFrame = 0, clock = 0;
  function frame(now) {
    const dt = Math.min(.05, (now - (lastFrame || now)) / 1000); lastFrame = now; clock += dt;
    const pondOn = !pond.classList.contains("away");
    for (const f of Object.values(fish)) if (pondOn || (f.trip && !f.away)) updateFish(f, dt, clock);
    if (guest) updateGuest(dt, clock);
    rafId = requestAnimationFrame(frame);
  }
  if (!reduceMotion) rafId = requestAnimationFrame(frame);

  /* a fish near the cursor curves toward it and edges a few pixels closer */
  function setTargets() {
    for (const f of Object.values(fish)) {
      f.tx = f.ty = f.lookTo = 0;
      if (!cursor) continue;
      const dx = cursor.x - f.head.x, dy = cursor.y - f.head.y, d = Math.hypot(dx, dy);
      if (d > NOTICE_RADIUS || d < 1) continue;
      const pull = Math.sin((1 - d / NOTICE_RADIUS) * Math.PI / 2); // strongest close by
      f.tx = dx / d * LEAN * pull; f.ty = dy / d * LEAN * pull;
      const ang = Math.atan2(f.hx * dy - f.hy * dx, f.hx * dx + f.hy * dy); // heading -> cursor
      f.lookTo = clamp(ang / (Math.PI / 2), -1, 1) * pull;
    }
  }
  /* a splash nearby: they dart off a little with a few quick beats, then settle */
  function startle(p, except) {
    for (const f of Object.values(fish)) {
      if (f === except) continue;
      const dx = f.head.x - p.x, dy = f.head.y - p.y, d = Math.hypot(dx, dy);
      if (d > 700 || d < 1) continue;
      const k = 1 - d / 700;
      f.vx += dx / d * k * 170 + f.hx * k * 90; f.vy += dy / d * k * 170 + f.hy * k * 90;
      f.stir = Math.max(f.stir, .3 + k);
      f.pose.bend += (f.hx * dy - f.hy * dx > 0 ? 1 : -1) * k * .5;
    }
  }

  function swimOff(f) {
    bringToLife(f);
    f.el.classList.add("swimming");
    f.away = false;
    ripple(f.x + f.head.x, f.y + f.head.y, 1.2);
    setTimeout(() => { // the kick itself stirs the water behind it, and the others feel it
      const tail = SPINES[f.name].at(-1);
      ripple(tail[0], tail[1], 1.7); startle({ x: tail[0], y: tail[1] }, f);
    }, COIL * 1000);
    return new Promise((done) => { f.trip = { away: true, t: 0, q: 0, curve: STYLE[f.name].arc / 1800, done }; });
  }
  function swimIn(f) {
    f.away = false;
    f.x = f.y = f.vx = f.vy = 0;
    if (reduceMotion) return;
    f.el.classList.add("swimming");
    Object.assign(f.pose, { amp: 1, relax: 1 });
    f.trip = { away: false, t: 0, q: -1000, curve: -STYLE[f.name].arc / 1800 };
  }

  /* ---------- views ---------- */
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  let current = null; // null = pond, else section name
  let parentOf = null; // for a page inside a section (a trip), that section
  const backLink = document.querySelector(".back");
  let leftBy = null;  // fish that swam off
  let turnNo = 0;     // a newer click replaces a page change still under way

  // index.html holds every section. A section's own page holds only that
  // section, so the first move to another one fetches the rest from there.
  const section = (page) => shore.querySelector(`.section[data-route="${page}"]`);
  const wireEmail = (root) => root.querySelectorAll("a.email").forEach((a) => { a.href = `mailto:${a.dataset.u}@${a.dataset.d}`; });
  let rest = null;
  const loadSections = () => (rest ||= fetch(new URL("index.html", SITE))
    .then((r) => (r.ok ? r.text() : Promise.reject(r.status)))
    .then((html) => {
      const doc = new DOMParser().parseFromString(html, "text/html");
      doc.querySelectorAll("#shore > .section").forEach((sec) => {
        if (section(sec.dataset.route)) return;
        for (const [sel, attr] of [["img[src]", "src"], ["a[href]:not([data-nav])", "href"]])
          sec.querySelectorAll(sel).forEach((el) => el.setAttribute(attr, new URL(el.getAttribute(attr), SITE).href));
        wireEmail(sec); wireLinks(sec);
        sec.hidden = true;
        shore.appendChild(document.importNode(sec, true));
      });
    })
    .catch((e) => { rest = null; throw e; }));

  // name: which fish/section; page: which article to show (defaults to the
  // section's own); sub: extra detail, e.g. the trip slug for a trip page;
  // top: how far down the page to start
  async function showSection(name, animate, page = name, sub = "", top = 0) {
    const f = fish[name], turn = ++turnNo, stale = () => turn !== turnNo;
    const ready = section(page) ? null : loadSections().then(() => true, () => false);
    busy = true;
    cursor = null; setTargets();
    if (animate && current === null && !reduceMotion && !body.classList.contains("leaving")) {
      body.classList.add("leaving");
      light(name);
      leftBy = f;
      await Promise.race([swimOff(f), wait(850)]); if (stale()) return;
      const sh = screenHeading(f);
      pond.style.transform = `translate(${-sh.x * 6}vw, ${-sh.y * 6}vh) scale(1.03)`;
      pond.classList.add("away");
      await wait(400); if (stale()) return;
    } else {
      pond.classList.add("away");
      if (current !== null) { shore.classList.remove("shown"); await wait(350); if (stale()) return; }
    }
    if (ready) {
      const ok = await ready; if (stale()) return;
      if (!ok) { location.reload(); return; } // offline or blocked: let the browser open the page itself
    }

    // let other scripts fill the page in before it appears (js/places.js)
    document.dispatchEvent(new CustomEvent("section:show", { detail: { name, page, sub } }));
    shore.querySelectorAll(".section").forEach((s) => (s.hidden = s.dataset.route !== page));
    const sec = section(page);
    backLink.dataset.nav = page === name ? "" : name;
    backLink.href = href(backLink.dataset.nav);
    menuLinks.forEach((a) => {
      if (a.dataset.nav !== name) a.removeAttribute("aria-current");
      else a.setAttribute("aria-current", page === name ? "page" : "true");
    });
    const dir = screenHeading(f);
    sec.style.setProperty("--in", f.hx > 0 ? -1 : 1);
    shoreBg.style.setProperty("--bgpos", SECTION_BG[name] || "50% 50%");
    shoreBg.style.setProperty("--bgx", dir.x * 80 + "px");
    shoreBg.style.setProperty("--bgy", dir.y * 80 + "px");
    const firstPage = shore.classList.contains("shown"); // already on screen when the site opened here
    shore.hidden = false;
    if (!firstPage) shore.scrollTop = top;
    // put the fish in place and let the page paint once, unseen, so the
    // fade and the swim both start on a free frame
    setGuest({ f, sec, t: firstPage ? 2 : 0, pose: { ...newPose(), amp: firstPage ? 0 : .8 } });
    if (!firstPage) {
      await new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(r)); setTimeout(r, 120); });
      if (stale()) return;
    }
    shore.classList.add("shown");
    body.dataset.view = "section";
    body.classList.remove("leaving");
    light(null);
    current = page === name ? name : `${page}/${sub}`;
    parentOf = page === name ? null : name;
    const label = sec.dataset.title || fish[name].el.getAttribute("aria-label");
    document.title = `${label} · ${SITE_TITLE}`;
    const h1 = sec.querySelector("h1");
    h1.tabIndex = -1; h1.focus({ preventScroll: true });
    busy = false;
  }

  async function showPond(animate) {
    if (current === null && !busy) return;
    const turn = ++turnNo, stale = () => turn !== turnNo;
    busy = true;
    shore.classList.remove("shown");
    await wait(animate && current !== null ? 450 : 0); if (stale()) return;
    shore.hidden = true;
    setGuest(null);
    pond.style.transform = "";
    pond.classList.remove("away");
    body.classList.remove("leaving");
    body.dataset.view = "pond";
    light(null);
    if (leftBy) swimIn(leftBy);
    leftBy = null;
    current = null;
    document.title = SITE_TITLE;
    wakeFish();
    await wait(animate ? 600 : 0); if (stale()) return;
    busy = false;
  }

  /* going back returns you to where you were on the page; following a link
     starts the new page at the top */
  const places = new Map(); // address -> how far down it was scrolled
  let shownPath = null;
  function route(animate, back = false) {
    const name = currentPath();
    if (shownPath !== null && !shore.hidden) places.set(shownPath, shore.scrollTop);
    shownPath = name;
    const top = back ? places.get(name) || 0 : 0;
    count({ path: "/" + name });
    const trip = name.match(/^trip\/([\w-]+)$/);
    const post = name.match(/^blog\/([\w-]+)$/);
    if (fish[name]) showSection(name, animate, name, "", top);
    else if (trip) showSection("blog", animate, "trip", trip[1], top);
    else if (post) showSection("blog", animate, "post", post[1], top);
    else showPond(animate);
  }
  addEventListener(PATHS ? "popstate" : "hashchange", () => { route(true, PATHS || goingBack); goingBack = false; });
  addEventListener("keydown", (e) => {
    if (e.key === "Escape" && current !== null) go(parentOf || "", true);
  });
  wireLinks();
  // email links are put together here, so the address isn't sitting in the
  // page source for spam bots to collect
  wireEmail(document);
  route(false);

  // Bring the fish to life one per idle moment once the page has loaded, so
  // clicking one never waits on setup.
  let waking = false;
  function wakeFish() {
    if (waking || document.readyState !== "complete") return;
    waking = true;
    const queue = Object.values(fish).filter((f) => f.sw === undefined);
    const next = () => {
      const f = queue.shift(); if (!f) { waking = false; return; }
      bringToLife(f);
      setTimeout(next, 60);
    };
    setTimeout(next, 200);
  }
  addEventListener("load", () => setTimeout(() => {
    wakeFish();
    // on a section's own page, have the others ready before a click
    if (!section("about") || !section("music")) loadSections().catch(() => {});
  }, 0));
})();
