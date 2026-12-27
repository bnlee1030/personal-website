# Personal website: the pond

The home page is an ink painting of four carp. Each fish is a link to one section of the site:

| Fish | Section |
| --- | --- |
| Big dark carp (left) | About me |
| Pale fish (top) | Blog |
| Curling carp (right) | Music |
| Small golden carp (bottom) | Professional |

The fish swim gently in place, and now and then a ripple spreads across the water. Hover over a fish (or a name in the menu at the bottom) and the fish lifts, its name appears, and the others fade back. On phones the pond is turned a quarter turn so it fills the screen (the signature is shown upright in the corner), and you just tap a fish. Click a fish and it swims off; the pond drifts away and the section opens on a different part of the pond. "Back to the pond" (or Esc) brings the fish swimming home.

It is a plain static site with no build step: `index.html`, `css/style.css`, `js/pond.js` and `assets/`.

## Page addresses

Every section has its own address: `bnlee.com/about`, `/blog`, `/music`, `/professional` (and `/trip/<slug>` for trips), so search engines can find each one. `index.html` is the only page to edit; the copies at `about/index.html` and so on are generated from it, each with its own title, description and link preview, along with `sitemap.xml` and `robots.txt`:

```sh
node tools/build-pages.mjs
```

Each of those pages holds only its own section, already showing, so it can be read before any script has loaded; `js/pond.js` fetches the other sections from `index.html` when someone moves on.

**Run this after any change to `index.html` or to the trips in `js/places-data.js`.** Old `#/about`-style links still work and are converted. Away from bnlee.com (the private preview, for example) the site falls back to `#/` addresses on its own. `404.html` is the page GitHub shows for an address that doesn't exist.

## Visitor counts

The site is ready for [GoatCounter](https://www.goatcounter.com), which is free, uses no cookies, and doesn't track individuals, so no cookie banner is needed. It counts page views (including moving between sections) and which fish are clicked. To turn it on, sign up, then put your GoatCounter code (the `xyz` in `xyz.goatcounter.com`) in `GOATCOUNTER` near the top of `js/pond.js`. It only counts visits on bnlee.com.

## Run it locally

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

(Opening `index.html` straight from disk works too, but then clicks use each fish's rectangle instead of its exact outline. Run the server from the repo root so `/about` and the other addresses work.)

## Edit the content

All text is in `index.html`:

- **Name and stamp**: the `.mark` header near the top, plus `<title>`. The red seal and favicon come from your name stamp (`tools/extract_stamp.py` cuts it out of `tools/source-stamp.jpg`).
- **Sections**: each one is an `<article class="section" data-route="...">` block. Replace the placeholder text, links, posts, tracks, jobs and publications.
- **Résumé**: put a `resume.pdf` next to `index.html`; the Professional page already links to it.
- **Which fish goes where**: change a fish's `href` and `aria-label` in the pond, plus its `data-route` section.

Labels sit at `--lx/--ly` on each fish (as a % of the fish's image, the point is the label's bottom centre). Each fish's swimming direction is `data-heading`.

## Regenerating the fish

`tools/extract_fish.py` cuts the fish out of the photo of the painting (`tools/source-painting.jpg`), evens out the lighting, and paints the paper back in where the fish were. The fish shapes come from hand-drawn red outlines over a screenshot of the home page (`tools/fish-outlines.jpg`).

```sh
pip install opencv-python-headless numpy
python3 tools/extract_fish.py tools/source-painting.jpg assets
```

If a fish changes size, copy the new numbers from `assets/fish.json` into that fish's `style` in `index.html`.

## How the fish move

`js/swim.js` draws each fish on a fine mesh with WebGL and bends it along its backbone. `js/pond.js` ("how the fish move") decides what to do with it, resting or swimming:

- The body wave follows the shape measured on carp-like swimmers: the head swings a little, the part behind the gills hardly moves, the tail moves most.
- The tail drives the fish. It covers about 0.7 of its length per beat (`STRIDE`), so the beat always matches the real speed.
- Resting fish scull gently, row their front fins, drift, and now and then give a lazy stroke or two.
- A clicked fish coils, kicks and accelerates away along a slight arc; coming home it glides in and curls back into its painted pose.

Each fish's backbone is a list of points in `SPINES`; `STYLE` says how far it straightens and turns. Without WebGL the picture sways gently instead, and visitors who ask their device for reduced motion get a still painting.

## Writing a blog post

Each post is a text file in `posts/`, named after its address: `posts/chopin-polonaise-fantaisie.md` appears at `bnlee.com/blog/chopin-polonaise-fantaisie`. It starts with a short header:

```
---
title: The post's title
date: 2026-05            (or 2026-05-14)
summary: One or two sentences for the Blog page list and link previews.
note: Optional line shown in small italics at the end.
---
```

Then the text: a blank line between paragraphs, `## ` at the start of a line for a heading, `- ` for list items, `> ` for a quotation, `*italics*`, `**bold**`, `[link text](https://...)`. A heading called "Works cited" (or "References") makes the list under it smaller, like a bibliography.

Then run `node tools/build-pages.mjs`. It makes the post's page, adds it to the Writing list on the Blog page (newest first, with an estimated reading time) and to the sitemap.

## Places (Blog page)

Below the writing, the Blog page has an ink-wash world map of the countries visited.

- **Add a country:** add a line to `visited` in `js/places-data.js` (its ISO number, name and region). The map, the count and the list all update from that one line. Tiny places (Hong Kong, Aruba) automatically get an ink dot so they're visible.
- **Add a trip page:** add an entry to `trips` in the same file (there's a commented example). Its countries become clickable on the map and in the list, and the trip gets a page at `#/trip/<slug>`. Put photos in `assets/trips/<slug>/`.
- **Country shapes:** `assets/world.json`, built from Natural Earth data by `tools/map/build-map.mjs` (`npm install --prefix tools/map && node tools/map/build-map.mjs`). Only needed if the map's look or projection changes.

## Publishing

The site is served by GitHub Pages at https://bnlee.com (the `CNAME` file holds the domain). DNS is at Namecheap:

| Type | Host | Value |
| --- | --- | --- |
| A | @ | 185.199.108.153 |
| A | @ | 185.199.109.153 |
| A | @ | 185.199.110.153 |
| A | @ | 185.199.111.153 |
| CNAME | www | bnlee1030.github.io. |

`assets/og.jpg` is the preview image shown when the link is shared.

## Inside the pond (experiment, not on the site)

`experiments/pond-3d/` is the painting as a 3D place you can look around in: open its `index.html` through the local server. Nothing on the site links to it and it isn't in the sitemap, but once it is on the `main` branch anyone with the address could open it. `pond3d.js` is the scene; `build_textures.py` uncurls the painted fish and cuts out the leaves (from `assets/`) into `textures.js`; `three.min.js` is three.js r160.
