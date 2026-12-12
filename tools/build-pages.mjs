// Gives every section its own address, so search engines can find it:
// writes about/index.html, blog/index.html, music/index.html,
// professional/index.html (and trip/<slug>/index.html for each trip) as copies
// of index.html with that page's title, description and link preview, plus
// sitemap.xml and robots.txt.
//
// index.html is the one to edit. After changing it (or adding a trip), run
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
  const out = path.join(ROOT, page.path, "index.html");
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html);
  generated.add(page.path);
  console.log(`wrote ${page.path}/index.html`);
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
