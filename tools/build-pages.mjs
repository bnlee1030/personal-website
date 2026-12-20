// Gives every section its own address, so search engines can find it:
// writes about/index.html, blog/index.html, music/index.html,
// professional/index.html (and trip/<slug>/index.html for each trip) as copies
// of index.html with that page's title, description and link preview, plus
// sitemap.xml and robots.txt. Blog posts (posts/*.md) become pages at
// blog/<slug>/, with the list in js/posts-data.js and each post's text in
// posts/<slug>.html.
//
// index.html is the one to edit. After changing it (or adding a trip or a
// post), run
// from the repo root:   node tools/build-pages.mjs
import fs from "fs";
import path from "path";
import vm from "vm";
import { fileURLToPath } from "url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const ORIGIN = "https://bnlee.com";
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

const PAGES = [
  { path: "about", title: "About me · Brendan Lee",
    description: "Brendan Lee grew up in New Jersey, studied at Stevens Institute of Technology, and lives in New York City. Classical pianist, skier and hiker." },
  { path: "blog", title: "Blog · Brendan Lee",
    description: "Places Brendan Lee has been, on an ink-wash map, and writing." },
  { path: "music", title: "Music · Brendan Lee",
    description: "Classical piano: what Brendan Lee is playing." },
  { path: "professional", title: "Professional · Brendan Lee",
    description: "Brendan Lee, Research & Product Development Senior Analyst at CME Group: experience, publications and résumé." },
];

// trips, from js/places-data.js
const sandbox = { window: {} };
vm.runInNewContext(read("js/places-data.js"), sandbox);
for (const t of sandbox.window.PLACES?.trips || []) {
  PAGES.push({ path: `trip/${t.slug}`, title: `${t.title} · Brendan Lee`, description: t.summary || t.title });
}

const esc = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/* ---------- blog posts ----------
   A post is posts/<slug>.md: a few "key: value" lines between --- lines
   (title, date as YYYY-MM or YYYY-MM-DD, summary, optional note), then the
   text. Text: blank lines between paragraphs, "## " for a heading, "- " for
   a list item, "> " for a quote, *italics*, **bold**, [link text](https://...). */
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const html = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const inline = (t) => html(t)
  .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" rel="noopener">$1</a>')
  .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
  .replace(/\*([^*]+)\*/g, "<em>$1</em>");
function markdown(src) {
  const out = [];
  let refs = false;
  for (const block of src.trim().split(/\n\s*\n/)) {
    const lines = block.split("\n");
    if (/^## /.test(block)) {
      const text = block.slice(3).trim();
      refs = /^(works cited|references|sources|bibliography)$/i.test(text);
      out.push(`<h2${refs ? ' class="refs-title"' : ""}>${inline(text)}</h2>`);
    } else if (lines.every((l) => /^- /.test(l))) {
      out.push(`<ul${refs ? ' class="refs"' : ""}>${lines.map((l) => `<li>${inline(l.slice(2))}</li>`).join("")}</ul>`);
    } else if (lines.every((l) => /^> ?/.test(l))) {
      out.push(`<blockquote><p>${inline(lines.map((l) => l.replace(/^> ?/, "")).join(" "))}</p></blockquote>`);
    } else out.push(`<p>${inline(lines.join(" "))}</p>`);
  }
  return out.join("\n");
}
const POSTS = [];
const postDir = path.join(ROOT, "posts");
if (fs.existsSync(postDir)) for (const file of fs.readdirSync(postDir).filter((f) => f.endsWith(".md"))) {
  const raw = fs.readFileSync(path.join(postDir, file), "utf8");
  const m = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) { console.warn(`skipped ${file}: no --- header`); continue; }
  const meta = Object.fromEntries(m[1].split("\n").map((l) => l.match(/^(\w+):\s*(.*)$/)).filter(Boolean).map((x) => [x[1], x[2].trim()]));
  const slug = file.replace(/\.md$/, "");
  const [y, mo, d] = (meta.date || "").split("-").map(Number);
  const dateLabel = [d, MONTHS[(mo || 1) - 1], y].filter(Boolean).join(" ").replace(/^(\d+) /, "$1 ");
  const words = m[2].split(/\s+/).length;
  const minutes = Math.max(1, Math.round(words / 230));
  const body = markdown(m[2]);
  const article = `<p class="eyebrow"><a data-nav="blog" href="/blog">Writing</a></p>
      <h1>${inline(meta.title)}</h1>
      <p class="post__meta"><time datetime="${esc(meta.date || "")}">${esc(dateLabel)}</time> · ${minutes} min read</p>
      <div class="post__body">
${body}
      </div>${meta.note ? `\n      <p class="post__note">${inline(meta.note)}</p>` : ""}`;
  fs.writeFileSync(path.join(postDir, `${slug}.html`), article + "\n");
  POSTS.push({ slug, title: meta.title, date: meta.date || "", dateLabel, summary: meta.summary || "", minutes, article });
}
POSTS.sort((a, b) => b.date.localeCompare(a.date));
fs.writeFileSync(path.join(ROOT, "js", "posts-data.js"),
  "/* Generated by tools/build-pages.mjs from posts/*.md. Don't edit; edit the posts and re-run it. */\n" +
  "window.POSTS = " + JSON.stringify(POSTS.map(({ article, ...p }) => p), null, 2) + ";\n");
console.log(`${POSTS.length} post(s) -> js/posts-data.js`);
for (const p of POSTS) PAGES.push({ path: `blog/${p.slug}`, title: `${p.title} · Brendan Lee`, description: p.summary, post: p });
// The Blog page's lists, written into its built page so they read without
// scripts (js/places.js and js/posts.js redraw them the same way).
const PLACES = sandbox.window.PLACES || { visited: [], trips: [], REGION_ORDER: [] };
const tripFor = (id) => (PLACES.trips || []).find((t) => (t.countries || []).includes(id));
function placesList() {
  const groups = new Map();
  for (const v of PLACES.visited) (groups.get(v.region) || groups.set(v.region, []).get(v.region)).push(v);
  const rank = (r) => { const i = PLACES.REGION_ORDER.indexOf(r); return i < 0 ? 99 : i; };
  return [...groups.keys()].sort((a, b) => rank(a) - rank(b)).map((r) => {
    const names = groups.get(r).sort((a, b) => a.name.localeCompare(b.name)).map((v) => {
      const t = tripFor(v.id);
      return t ? `<a data-nav="trip/${esc(t.slug)}" href="/trip/${esc(t.slug)}/">${html(v.name)}</a>` : html(v.name);
    });
    return `<dt>${html(r)}</dt><dd>${names.join(", ")}</dd>`;
  }).join("");
}
const postsList = () => POSTS.map((p) => `
      <li><a data-nav="blog/${esc(p.slug)}" href="/blog/${esc(p.slug)}/">
        <time datetime="${esc(p.date)}">${html(p.dateLabel)}</time>
        <div><span>${html(p.title)}</span>${p.summary ? `<p>${html(p.summary)}</p>` : ""}</div>
      </a></li>`).join("");

// A section's own page opens on that section, already shown, so its text is
// there for readers without scripts, link previews and crawlers. js/pond.js
// takes over from there. (Trip pages are drawn by js/places.js and still need it.)
function openSection(html, route) {
  const swap = (from, to) => { if (!html.includes(from)) throw new Error(`build-pages: "${from}" not found in index.html`); html = html.replace(from, to); };
  swap('<body data-view="pond">', '<body data-view="section">');
  swap('<main class="pond" id="pond"', '<main class="pond away" id="pond"');
  swap('<div class="shore" id="shore" hidden>', '<div class="shore shown" id="shore">');
  html = html.replace(new RegExp(`(<article class="[^"]*" data-route="${route}"[^>]*?) hidden>`), "$1>");
  return html;
}

const index = read("index.html");
const generated = new Set();

for (const page of PAGES) {
  const url = `${ORIGIN}/${page.path}/`;
  const up = "../".repeat(page.path.split("/").length);
  let html = index
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(page.title)}</title>`)
    .replace(/(<meta name="description" content=")[^"]*/, `$1${esc(page.description)}`)
    .replace(/(<link rel="canonical" href=")[^"]*/, `$1${url}`)
    .replace(/(<meta property="og:url" content=")[^"]*/, `$1${url}`)
    .replace(/(<meta property="og:title" content=")[^"]*/, `$1${esc(page.title)}`)
    .replace(/(<meta property="og:description" content=")[^"]*/, `$1${esc(page.description)}`)
    // relative links and images point one (or two) folders up
    .replace(/\b(href|src)="(?!https?:|\/|#|data:|mailto:)([^"]+)"/g, `$1="${up}$2"`)
    .replace("<!doctype html>", "<!doctype html>\n<!-- Generated from index.html by tools/build-pages.mjs. Edit index.html, then run: node tools/build-pages.mjs -->");
  if (page.post) {
    html = html
      .replace('<meta property="og:type" content="website">', '<meta property="og:type" content="article">')
      .replace(/<article class="section section--post" data-route="post" hidden><\/article>/,
        `<article class="section section--post" data-route="post" data-slug="${page.post.slug}" hidden>
      <div class="section__fish"><img src="${up}assets/fish-blog.webp" alt=""></div>
      ${page.post.article}
    </article>`);
  }
  if (page.post) html = openSection(html, "post");
  else if (!page.path.startsWith("trip/")) html = openSection(html, page.path);
  if (page.path === "blog") {
    html = html
      .replace('<b id="places-count"></b>', `<b id="places-count">${PLACES.visited.length}</b>`)
      .replace('<dl class="places-list" id="places-list"></dl>', `<dl class="places-list" id="places-list">${placesList()}</dl>`);
    if (POSTS.length) html = html.replace('<ol class="posts" id="posts-list"></ol>', `<ol class="posts" id="posts-list">${postsList()}\n      </ol>`);
  }
  const out = path.join(ROOT, page.path, "index.html");
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html);
  generated.add(page.path);
  console.log(`wrote ${page.path}/index.html`);
}

// pages for posts that no longer exist
const blogDir = path.join(ROOT, "blog");
for (const slug of fs.readdirSync(blogDir)) {
  const full = path.join(blogDir, slug);
  if (fs.statSync(full).isDirectory() && !generated.has(`blog/${slug}`)) { fs.rmSync(full, { recursive: true }); console.log(`removed blog/${slug}`); }
}
for (const f of fs.existsSync(postDir) ? fs.readdirSync(postDir) : []) {
  if (f.endsWith(".html") && !POSTS.some((p) => `${p.slug}.html` === f)) fs.rmSync(path.join(postDir, f));
}

// trip pages for trips that no longer exist
const tripDir = path.join(ROOT, "trip");
if (fs.existsSync(tripDir)) for (const slug of fs.readdirSync(tripDir)) {
  if (!generated.has(`trip/${slug}`)) { fs.rmSync(path.join(tripDir, slug), { recursive: true }); console.log(`removed trip/${slug}`); }
}

const urls = ["", ...PAGES.map((p) => `${p.path}/`)];
fs.writeFileSync(path.join(ROOT, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
  urls.map((u) => `  <url><loc>${ORIGIN}/${u}</loc></url>`).join("\n") + `\n</urlset>\n`);
fs.writeFileSync(path.join(ROOT, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${ORIGIN}/sitemap.xml\n`);
console.log("wrote sitemap.xml, robots.txt");
