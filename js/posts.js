/* Blog writing: the list on the Blog page and a post's own page.
   Posts are written in posts/*.md; tools/build-pages.mjs turns them into
   js/posts-data.js (the list) and posts/<slug>.html (each post's text). */
(() => {
  const POSTS = window.POSTS || [];
  // helpers shared from js/pond.js (it loads after this file, so look them up when used)
  const nav = (path) => window.pondNav.href(path);
  const esc = (s) => window.pondNav.esc(s);
  const cache = new Map();
  const load = (slug) => {
    if (!cache.has(slug)) cache.set(slug, fetch(new URL(`posts/${slug}.html`, window.pondNav.site)).then((r) => (r.ok ? r.text() : Promise.reject(r.status))));
    return cache.get(slug);
  };

  function drawList() {
    const list = document.getElementById("posts-list");
    if (!list || list.dataset.drawn) return;
    list.dataset.drawn = "1";
    if (!POSTS.length) { list.outerHTML = '<p class="soon">Coming soon.</p>'; return; }
    list.innerHTML = POSTS.map((p) => `
      <li><a data-nav="blog/${esc(p.slug)}" href="${nav(`blog/${p.slug}`)}">
        <time datetime="${esc(p.date)}">${esc(p.dateLabel)}</time>
        <div><span>${esc(p.title)}</span>${p.summary ? `<p>${esc(p.summary)}</p>` : ""}</div>
      </a></li>`).join("");
    POSTS.slice(0, 3).forEach((p) => load(p.slug)); // have the newest ready before a click
  }

  function drawPost(slug) {
    const sec = document.querySelector('.section[data-route="post"]');
    if (!sec) return;
    const meta = POSTS.find((p) => p.slug === slug);
    sec.dataset.title = meta ? meta.title : "Not found";
    if (sec.dataset.slug === slug) return; // already on the page
    sec.dataset.slug = slug;
    const { fishImg } = window.pondNav;
    const notFound = `${fishImg}<h1>Not found</h1><p class="lede">There’s no post at this address. <a data-nav="blog" href="${nav("blog")}">See all writing</a></p>`;
    if (!meta) { sec.innerHTML = notFound; return; }
    sec.innerHTML = fishImg + `<h1>${esc(meta.title)}</h1>`;
    load(slug).then((html) => {
      if (sec.dataset.slug !== slug) return;
      sec.innerHTML = fishImg + html;
      // links inside the post that move within the site
      window.pondNav.wire(sec);
    }).catch(() => { if (sec.dataset.slug === slug) sec.innerHTML = notFound; });
  }

  document.addEventListener("section:show", (e) => {
    const { name, page, sub } = e.detail;
    if (page === "post") drawPost(sub);
    else if (name === "blog") drawList();
  });
})();
