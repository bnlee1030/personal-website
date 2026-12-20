/* Places: the ink-wash world map and trip pages on the Blog section.
   Data lives in js/places-data.js; country shapes in assets/world.json
   (built by tools/map/build-map.mjs). */
(() => {
  const SITE = new URL("../", document.currentScript.src); // the site's root
  const nav = (path) => (window.pondNav ? window.pondNav.href(path) : `#/${path}`);
  const go = (path) => (window.pondNav ? window.pondNav.go(path) : (location.hash = `#/${path}`));
  const P = window.PLACES || { visited: [], trips: [], REGION_ORDER: [] };
  const visited = new Map(P.visited.map((v) => [v.id, v]));
  const tripFor = (id) => P.trips.find((t) => (t.countries || []).includes(id));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const SMALL = 6; // a visited place narrower than this (map px) also gets an ink dot

  let world = null;
  const loadWorld = () => (world ||= fetch(new URL("assets/world.json", SITE))
    .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
    .catch((err) => { world = null; throw err; })); // a later visit tries again

  /* ---------- the map ---------- */
  async function drawMap() {
    const box = document.getElementById("map");
    if (!box || box.dataset.drawn) return;
    box.dataset.drawn = "1";
    let m;
    try { m = await loadWorld(); }
    catch {
      delete box.dataset.drawn;
      box.innerHTML = `<p class="map__failed">The map didn’t load. The list below has every place.</p>`;
      return;
    }
    let land = "", ink = "", lines = "", dots = "";
    for (const c of m.countries) {
      const v = visited.get(c.id);
      const attrs = `d="${c.d}" data-id="${esc(c.id)}" data-name="${esc(v ? v.name : c.name)}"`;
      if (!v) { land += `<path d="${c.d}"/>`; continue; } // not visited: no name, no hover
      const trip = tripFor(c.id);
      ink += `<path ${attrs}${trip ? ' class="has-trip"' : ""}/>`;
      lines += `<path d="${c.d}"/>`;
      if (c.size < SMALL) {
        const [x, y] = c.c;
        dots += `<g class="dot${trip ? " has-trip" : ""}" data-id="${esc(c.id)}" data-name="${esc(v.name)}">` +
                `<circle class="dot__hit" cx="${x}" cy="${y}" r="9"/><circle class="dot__ring" cx="${x}" cy="${y}" r="5"/>` +
                `<circle class="dot__ink" cx="${x}" cy="${y}" r="2.6"/></g>`;
      }
    }
    box.innerHTML = `
      <svg viewBox="0 0 ${m.W} ${m.H}" aria-hidden="true">
        <defs>
          <filter id="map-brush" x="-2%" y="-2%" width="104%" height="104%">
            <feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="4" result="n"/>
            <feDisplacementMap in="SourceGraphic" in2="n" scale="1.6"/>
          </filter>
          <filter id="map-wash" x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency=".08 .12" numOctaves="3" seed="9" result="n"/>
            <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -.3 1.08" result="a"/>
            <feComposite in="SourceGraphic" in2="a" operator="in"/>
          </filter>
        </defs>
        <path class="map__sphere" d="${m.outline}"/>
        <g class="map__land" filter="url(#map-brush)">${land}</g>
        <g class="map__ink" filter="url(#map-wash)">${ink}</g>
        <g class="map__lines">${lines}</g>
        <g class="map__dots">${dots}</g>
      </svg>
      <a class="map__tip" hidden></a>`;
    wireMap(box);
  }

  function wireMap(box) {
    const svg = box.querySelector("svg"), tip = box.querySelector(".map__tip");
    let shownId = null, lastPointer = "mouse";
    svg.addEventListener("pointerdown", (e) => (lastPointer = e.pointerType));
    const show = (el, e) => {
      const id = el.dataset.id, trip = tripFor(id);
      const r = box.getBoundingClientRect();
      tip.hidden = false;
      tip.innerHTML = esc(el.dataset.name) + (trip ? ` <span>· ${esc(trip.title)} →</span>` : "");
      if (trip) { tip.dataset.nav = `trip/${trip.slug}`; tip.href = nav(tip.dataset.nav); }
      else { delete tip.dataset.nav; tip.removeAttribute("href"); }
      tip.classList.toggle("is-visited", visited.has(id));
      tip.style.left = `${e.clientX - r.left}px`;
      tip.style.top = `${e.clientY - r.top}px`;
      shownId = id;
      svg.querySelectorAll(".is-hot").forEach((n) => n.classList.remove("is-hot"));
      svg.querySelectorAll(`[data-id="${CSS.escape(id)}"]`).forEach((n) => n.classList.add("is-hot"));
    };
    const hide = () => {
      tip.hidden = true; shownId = null;
      svg.querySelectorAll(".is-hot").forEach((n) => n.classList.remove("is-hot"));
    };
    svg.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch") return;
      const el = e.target.closest("[data-name]");
      el ? show(el, e) : hide();
    });
    svg.addEventListener("pointerleave", (e) => e.pointerType !== "touch" && hide());
    svg.addEventListener("click", (e) => {
      const el = e.target.closest("[data-name]");
      if (!el) return hide();
      const trip = tripFor(el.dataset.id);
      // mouse: a click on a country with a trip opens it; touch: first tap shows
      // the name (with a link to the trip, if any), a second tap opens it
      if (trip && (lastPointer === "mouse" || shownId === el.dataset.id)) go(`trip/${trip.slug}`);
      else show(el, e);
    });
  }

  /* ---------- count + list ---------- */
  function drawList() {
    const count = document.getElementById("places-count");
    const list = document.getElementById("places-list");
    if (!count || !list || list.dataset.drawn) return;
    list.dataset.drawn = "1";
    count.textContent = P.visited.length;
    const groups = new Map();
    for (const v of P.visited) (groups.get(v.region) || groups.set(v.region, []).get(v.region)).push(v);
    const order = [...groups.keys()].sort((a, b) => {
      const ia = P.REGION_ORDER.indexOf(a), ib = P.REGION_ORDER.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
    list.innerHTML = order.map((r) => {
      const names = groups.get(r).sort((a, b) => a.name.localeCompare(b.name)).map((v) => {
        const t = tripFor(v.id);
        return t ? `<a data-nav="trip/${esc(t.slug)}" href="${nav(`trip/${t.slug}`)}">${esc(v.name)}</a>` : esc(v.name);
      });
      return `<dt>${esc(r)}</dt><dd>${names.join(", ")}</dd>`;
    }).join("");
  }

  /* ---------- a trip page ---------- */
  function drawTrip(slug) {
    const sec = document.querySelector('.section[data-route="trip"]');
    if (!sec) return;
    const t = P.trips.find((x) => x.slug === slug);
    if (!t) {
      sec.dataset.title = "Not found";
      sec.innerHTML = `<div class="section__fish"><img src="${new URL("assets/fish-blog.webp", SITE)}" alt=""></div>
        <h1>Not found</h1><p class="lede">There’s no trip at this address. <a data-nav="blog" href="${nav("blog")}">See all places</a></p>`;
      return;
    }
    sec.dataset.title = t.title;
    const where = (t.countries || []).map((id) => visited.get(id)?.name).filter(Boolean).join(", ");
    sec.innerHTML = `
      <div class="section__fish"><img src="${new URL("assets/fish-blog.webp", SITE)}" alt=""></div>
      <p class="eyebrow"><a data-nav="blog" href="${nav("blog")}">Places</a></p>
      <h1>${esc(t.title)}</h1>
      <p class="trip__meta">${[t.date, where].filter(Boolean).map(esc).join(" · ")}</p>
      ${t.summary ? `<p class="lede">${esc(t.summary)}</p>` : ""}
      ${(t.body || []).map((p) => `<p>${esc(p)}</p>`).join("")}
      ${(t.photos || []).map((ph) => `<figure class="trip__photo"><img src="${esc(new URL(ph.src, SITE))}" alt="${esc(ph.caption || "")}" loading="lazy">${ph.caption ? `<figcaption>${esc(ph.caption)}</figcaption>` : ""}</figure>`).join("")}`;
  }

  document.addEventListener("section:show", (e) => {
    const { name, page, sub } = e.detail;
    if (page === "trip") drawTrip(sub);
    else if (name === "blog") { drawList(); drawMap(); }
  });
})();
