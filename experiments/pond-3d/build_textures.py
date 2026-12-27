"""Makes the textures for the 3D pond out of the painting's own cut-outs.

Each painted fish is uncurled along its backbone into a straight strip, then
split in two: the body (opaque, wrapped around a solid shape) and the fins
(see-through). Single painted leaves are cut out of the background.
Everything is written into textures.js as data URIs, along with each fish's
outline.

    pip install numpy scipy pillow
    python3 experiments/pond-3d/build_textures.py [preview.png]
"""
import base64, io, json, sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as nd
from scipy.interpolate import CubicSpline

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
W, H = 1024, 493              # strip size, px
EXT, HALF = .04, .26          # room past each end / either side, in body lengths
BOX = json.loads((ROOT / "assets/fish.json").read_text())["fish"]

# spine: backbone in painting px, head to tail (as in js/pond.js)
# top, bot: the body's outline in strip px, without the fins
# pairs: x-ranges of belly fins that come in left/right pairs
# tail: where the big fish's painted tail is grafted on, for fish painted with
#       theirs edge-on: (join x, join y, scale)
FISH = {
    "dark": dict(file="about", spine=[[1112,655],[1010,686],[880,714],[740,738],[600,752],[470,748],[360,722],[285,680],[225,612],[170,555],[110,505]],
        top=[[30,213],[36,203],[48,196],[80,183],[120,171],[200,170],[300,176],[360,184],[450,198],[550,214],[650,230],[720,240],[760,247]],
        bot=[[30,217],[36,232],[50,247],[80,271],[120,293],[180,325],[230,341],[300,346],[400,345],[500,340],[600,331],[680,318],[720,308],[760,301]],
        pairs=[[215,368],[432,572]], tail=(728, 273, 1.0)),
    "blue": dict(file="music", spine=[[1158,428],[1240,438],[1340,470],[1440,520],[1525,585],[1580,665],[1600,755],[1590,840],[1565,915],[1545,975]],
        top=[[46,244],[51,228],[62,221],[90,212],[150,193],[200,181],[260,171],[310,165],[400,164],[500,167],[600,172],[650,182],[700,197],[750,212],[790,226]],
        bot=[[46,250],[51,265],[62,281],[100,304],[150,328],[200,344],[300,356],[400,349],[480,328],[550,302],[600,284],[650,276],[700,272],[750,270],[790,272]],
        pairs=[[312,556]], tail=None),
    "gold": dict(file="work", spine=[[1082,1075],[1010,1065],[920,1040],[830,1005],[760,962],[715,915],[690,872]],
        top=[[56,251],[62,234],[76,220],[105,208],[140,182],[200,164],[270,161],[350,166],[410,173],[500,184],[600,196],[700,212],[800,226],[870,236]],
        bot=[[56,257],[62,276],[80,294],[110,310],[180,328],[260,346],[350,365],[450,374],[550,374],[650,366],[750,348],[800,331],[870,303]],
        pairs=[[375,492]], tail=(838, 268, .74)),
    "pale": dict(file="blog", spine=[[848,362],[770,352],[680,346],[590,344],[510,340],[445,330]],
        top=[[60,233],[66,219],[82,207],[130,190],[200,183],[300,183],[350,186],[450,194],[550,200],[620,204],[700,213],[800,218]],
        bot=[[60,239],[66,250],[82,261],[130,275],[200,290],[270,308],[330,314],[400,308],[500,301],[560,297],[640,286],[700,277],[750,269],[800,264]],
        pairs=[], tail=None),
}


def strip(name, spine):
    """The fish uncurled: every column is a slice across its backbone."""
    b = BOX[name]
    im = np.asarray(Image.open(ROOT / f"assets/fish-{name}.webp").convert("RGBA")).astype(float)
    P = np.array(spine, float)
    at = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]
    L, f = at[-1], CubicSpline(at, P)
    q = np.linspace(-EXT * L, (1 + EXT) * L, W)
    qc = np.clip(q, 0, L)
    T = f(qc, 1); T /= np.hypot(*T.T)[:, None]
    C = f(qc) + T * (q - qc)[:, None]
    N = np.c_[-T[:, 1], T[:, 0]]
    if N[W // 2, 1] < 0: N = -N
    h = np.linspace(-HALF * L, HALF * L, H)[:, None]
    X, Y = C[:, 0] + N[:, 0] * h - b["x"], C[:, 1] + N[:, 1] * h - b["y"]
    im[..., :3] *= im[..., 3:] / 255
    o = np.stack([nd.map_coordinates(im[..., k], [Y, X], order=1) for k in range(4)], -1)
    o[..., :3] = np.where(o[..., 3:] > 1, o[..., :3] * 255 / np.maximum(o[..., 3:], 1), 0)
    return o.clip(0, 255)


def spread(rgb, good):
    """Carry the colours of the good pixels outward over the rest."""
    i = nd.distance_transform_edt(~good, return_distances=False, return_indices=True)
    out = rgb[i[0], i[1]]
    soft = np.stack([nd.gaussian_filter(out[..., k], 4) for k in range(3)], -1)
    return np.where(good[..., None], out, soft)


lum = lambda a: a[..., :3] @ [.3, .59, .11]
step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
yy, xx = np.mgrid[0:H, 0:W]


def uri(arr, **kw):
    f = io.BytesIO(); Image.fromarray(arr.clip(0, 255).astype("uint8")).save(f, "WEBP", quality=90, method=6, **kw)
    return "data:image/webp;base64," + base64.b64encode(f.getvalue()).decode()


strips = {k: strip(v["file"], v["spine"]) for k, v in FISH.items()}
donor = strips["blue"].copy()
out, preview = {"fish": {}, "leaves": []}, []
for name, F in FISH.items():
    s = strips[name].copy()
    top = np.interp(np.arange(W), *np.array(F["top"]).T); bot = np.interp(np.arange(W), *np.array(F["bot"]).T)
    x0, x1 = F["top"][0][0], F["top"][-1][0]
    inside = (yy > top + 3) & (yy < bot - 3) & (xx > x0 + 3) & (xx < x1) & (s[..., 3] > 245)
    body = spread(s[..., :3], inside)

    if F["tail"]:
        jx, jy, k = F["tail"]
        sx, sy = (xx - jx) / k + 742, (yy - jy) / k + 240
        g = np.stack([nd.map_coordinates(donor[..., c], [sy, sx], order=1) for c in range(4)], -1)
        if name == "gold":  # the same brushwork in the small fish's brown ink
            t = step(30, 225, lum(g))[..., None]
            g[..., :3] = np.array([70, 56, 50]) * (1 - t) + np.array([226, 212, 196]) * t
        # its own tail goes; blended by coverage, so clear pixels add no colour
        own = 1 - step(jx - 6, jx + 26, xx + 0.)
        if name == "gold": own = own * ~((yy > 335) & (xx > 795))  # a stray scrap of fin
        a = own[..., None]
        wa, wb = s[..., 3:] * a, g[..., 3:] * (1 - a)
        s = np.concatenate([(s[..., :3] * wa + g[..., :3] * wb) / np.maximum(wa + wb, 1), wa + wb], -1)

    # fins: bare paper between the rays lets the water through
    dark = {"dark": (12, 70), "blue": (12, 70), "gold": (4, 42), "pale": (-12, 26)}[name]
    ink = step(*dark, 209 - lum(s))
    ink = np.maximum(ink, .92 * nd.gaussian_filter(ink, 3)) * s[..., 3] / 255
    rgb = spread(s[..., :3], ink > .25)
    fins = np.dstack([rgb, 255 * ink * step(0, 14, np.minimum(np.minimum(xx, W - 1 - xx), np.minimum(yy, H - 1 - yy)) + 0.)])
    out["fish"][name] = dict(body=uri(body), fins=uri(fins, exact=True), top=F["top"], bot=F["bot"], pairs=F["pairs"])
    for a in (body, fins):
        p = Image.new("RGB", (W, H), (200, 120, 110)); im = Image.fromarray(a.clip(0, 255).astype("uint8"))
        p.paste(im, (0, 0), im if im.mode == "RGBA" else None); preview.append(p)

# --- single leaves, straight from the painting
bg = np.asarray(Image.open(ROOT / "assets/background-nosig.webp").convert("RGB")).astype(float)
L = lum(bg)
lab, n = nd.label(nd.binary_opening(L < 105, iterations=1))
found = []
for i, sl in enumerate(nd.find_objects(lab), 1):
    m = lab[sl] == i; h, w = m.shape
    if 420 < m.sum() < 2600 and max(h, w) < 95 and min(h, w) > 22:
        found.append((i, sl, m.sum()))
S = 128; tiles = []
for i, sl, area in found:
    cy, cx = (sl[0].start + sl[0].stop) / 2, (sl[1].start + sl[1].stop) / 2
    r = max(sl[0].stop - sl[0].start, sl[1].stop - sl[1].start) / 2 + 6
    g = np.linspace(-r, r, S); Y, X = np.meshgrid(cy + g, cx + g, indexing="ij")
    m = nd.gaussian_filter((lab == i).astype(float)[max(0, int(cy - r - 9)):int(cy + r + 9), max(0, int(cx - r - 9)):int(cx + r + 9)], .8)
    oy, ox = max(0, int(cy - r - 9)), max(0, int(cx - r - 9))
    a = step(.25, .7, nd.map_coordinates(m, [Y - oy, X - ox], order=1))
    tone = nd.map_coordinates(L, [Y, X], order=1)
    tone = np.where(a > .3, tone, 0); tiles.append((i, a, tone, (cx, cy)))
if __name__ == "__main__":
    KEEP = json.loads((HERE / "leaves.json").read_text()) if (HERE / "leaves.json").exists() else None
    if KEEP:
        sheet = np.zeros((S * 2, S * 4, 4))
        for j, (k, turn) in enumerate(KEEP):
            i, a, tone, _ = tiles[k]
            # tone variation within the brush stroke is kept as light and dark
            v = np.where(a > .3, tone, tone[a > .3].mean()); v = (v - v[a > .3].min()) * 1.6
            t = np.dstack([v, v, v, a * 255])
            t = np.stack([nd.rotate(t[..., c], turn, reshape=False, order=1) for c in range(4)], -1)
            y, x = divmod(j, 4); sheet[y * S:(y + 1) * S, x * S:(x + 1) * S] = t
        out["leaves"] = uri(sheet, exact=True)
        p = Image.new("RGB", (S * 4, S * 2), (218, 209, 195)); im = Image.fromarray(sheet.clip(0, 255).astype("uint8")); p.paste(im, (0, 0), im); preview.append(p)
    f = io.BytesIO(); Image.open(ROOT / "assets/signature.webp").save(f, "WEBP", quality=90)
    out["signature"] = "data:image/webp;base64," + base64.b64encode(f.getvalue()).decode()
    (HERE / "textures.js").write_text("// made by build_textures.py from the painting; don't edit\nwindow.POND_TEXTURES = " + json.dumps(out) + ";\n")
    if len(sys.argv) > 1:
        c = Image.new("RGB", (2 * W, 5 * H), (218, 209, 195))
        for j, p in enumerate(preview): c.paste(p, (j % 2 * W, j // 2 * H))
        c.save(sys.argv[1])
        c = Image.new("RGB", (S * 10, S * 8), (218, 209, 195))
        from PIL import ImageDraw
        for j, (i, a, t, _) in enumerate(tiles[:80]):
            im = Image.fromarray(np.dstack([t, t, t, a * 255]).astype("uint8")); at = (j % 10 * S, j // 10 * S)
            c.paste(im, at, im); ImageDraw.Draw(c).text(at, str(j), fill=(200, 0, 0))
        c.save(sys.argv[1].replace(".png", "-leaves.png"))
