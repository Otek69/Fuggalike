"""Procedural pixel-art generator for Ledger & Crown.
Draws every scene at low resolution with a fixed palette, then upscales with nearest-neighbour.
Run:  python3 tools/genart.py   -> writes public/art/px/*.png
"""
import math, os, random
from PIL import Image, ImageDraw

OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'art', 'px')
os.makedirs(OUT, exist_ok=True)
SCALE = 4

P = dict(
    ink=(34, 24, 16), sky1=(120, 168, 214), sky2=(190, 214, 230), cloud=(236, 240, 244),
    cob1=(120, 116, 108), cob2=(98, 94, 88), cob3=(142, 138, 128), mortar=(78, 74, 70),
    plaster=(232, 218, 186), plaster2=(214, 196, 160), beam=(74, 46, 28), beam2=(96, 62, 36),
    roof=(168, 64, 44), roof2=(134, 46, 34), roofhi=(196, 92, 62), slate=(84, 92, 104), slate2=(64, 70, 82),
    win=(52, 70, 92), winlit=(238, 200, 110), door=(92, 56, 30),
    canvas=(222, 198, 150), canvas2=(196, 168, 118), stripe=(150, 52, 40), stripe2=(52, 88, 120),
    wood=(128, 84, 46), wood2=(104, 66, 36), wood3=(154, 104, 60), floor1=(118, 78, 44), floor2=(98, 62, 34),
    green=(74, 118, 56), green2=(52, 88, 42), green3=(104, 148, 70), stone=(170, 160, 140), stone2=(140, 130, 112),
    gold=(214, 170, 64), red=(160, 40, 36), blue=(46, 76, 130), white=(240, 236, 224), skin=(226, 180, 140), skin2=(196, 146, 108),
    parch=(226, 204, 154), parch2=(206, 180, 128), parch3=(184, 154, 104), sea=(96, 138, 168), sea2=(82, 120, 152),
)
CLOTHES = [P['red'], P['blue'], (60, 110, 60), (110, 70, 120), (150, 110, 50), (70, 70, 70), (180, 120, 60), (40, 60, 90)]

def new(w, h, c=(0, 0, 0)):
    im = Image.new('RGB', (w, h), c); return im, ImageDraw.Draw(im)

def save(im, name):
    im.resize((im.width * SCALE, im.height * SCALE), Image.NEAREST).save(os.path.join(OUT, name), optimize=True)

def dither_grad(d, x0, y0, x1, y1, c1, c2, rng=None):
    h = y1 - y0
    for y in range(y0, y1):
        t = (y - y0) / max(1, h - 1)
        for x in range(x0, x1):
            tt = t + (((x + y) % 2) * 0.5 - 0.25) / max(4, h / 6)
            d.point((x, y), c1 if tt < 0.5 else c2) if abs(t - 0.5) < 0.08 else d.point((x, y), tuple(int(a + (b - a) * t) for a, b in zip(c1, c2)))

def shade(c, f): return tuple(max(0, min(255, int(v * f))) for v in c)

def person(d, x, y, rng, color=None, h=12, facing=1, hat=None):
    """Feet at (x, y). ~5px wide, h px tall."""
    col = color or rng.choice(CLOTHES)
    hatc = hat if hat is not None else rng.choice([P['ink'], P['beam'], (60, 40, 70), None, P['red']])
    d.rectangle((x - 2, y - h + 4, x + 2, y - 2), fill=col)            # body
    d.rectangle((x - 2, y - 3, x + 2, y - 3), fill=shade(col, .7))      # belt/hem
    d.line((x - 1, y - 2, x - 1, y), fill=P['ink']); d.line((x + 1, y - 2, x + 1, y), fill=P['ink'])  # legs
    d.rectangle((x - 1, y - h + 1, x + 1, y - h + 3), fill=P['skin'])  # head
    d.point((x + facing, y - h + 2), fill=P['ink'])
    if hatc: d.rectangle((x - 2, y - h, x + 2, y - h), fill=hatc); d.rectangle((x - 1, y - h - 1, x + 1, y - h), fill=hatc)
    d.line((x + 3 * facing, y - h + 5, x + 3 * facing, y - h + 8), fill=shade(col, .8))  # arm

def house(d, x, y, w, h, rng, roof=None, timber=True, lit=False):
    """Bottom-left at (x, y)."""
    roof = roof or rng.choice([(P['roof'], P['roof2'], P['roofhi'])] * 3 + [(P['slate'], P['slate2'], (110, 120, 132))])
    top = y - h
    wall = rng.choice([P['plaster'], P['plaster2'], (220, 206, 176), (200, 184, 150)])
    d.rectangle((x, top, x + w - 1, y), fill=wall)
    # stone ground floor
    d.rectangle((x, y - 9, x + w - 1, y), fill=P['stone2'])
    for yy in range(y - 9, y, 3):
        off = (yy // 3) % 2 * 3
        for xx in range(x + off, x + w, 6): d.point((xx, yy), fill=P['mortar'])
    if timber:
        for yy in range(top, y - 9, 10): d.line((x, yy, x + w - 1, yy), fill=P['beam'])
        for xx in range(x, x + w, 8):
            d.line((xx, top, xx, y - 9), fill=P['beam'])
        for yy in range(top, y - 10, 10):
            for xx in range(x, x + w - 8, 16):
                d.line((xx, yy, xx + 8, min(yy + 10, y - 9)), fill=P['beam2'])
    # windows
    for yy in range(top + 3, y - 13, 10):
        for xx in range(x + 3, x + w - 5, 8):
            c = P['winlit'] if lit and rng.random() < .35 else P['win']
            d.rectangle((xx, yy, xx + 3, yy + 4), fill=c)
            d.point((xx + 1, yy + 2), fill=P['beam']); d.point((xx + 2, yy + 2), fill=P['beam'])
    d.rectangle((x, top, x + w - 1, y), outline=P['ink'])
    # door
    dx = x + w // 2 - 2
    d.rectangle((dx, y - 7, dx + 4, y), fill=P['door'], outline=P['ink'])
    # gabled roof
    rh = max(10, w // 2 + rng.randint(-2, 4))
    pts = [(x - 2, top), (x + w // 2, top - rh), (x + w + 1, top)]
    d.polygon(pts, fill=roof[0], outline=P['ink'])
    for i in range(2, rh, 3):
        t = i / rh
        lx = int(x - 2 + (w // 2 + 2) * (1 - t)); rx = int(x + w + 1 - (w // 2 + 1) * (1 - t))
        yy = top - rh + i
        lx = int(x + w // 2 - (w // 2 + 2) * t); rx = int(x + w // 2 + (w // 2 + 1) * t)
        d.line((lx + 1, yy, rx - 1, yy), fill=roof[1] if i % 2 else roof[0])
    d.line((x + w // 2, top - rh + 1, x - 1, top - 1), fill=roof[2])
    if rng.random() < .5:  # dormer
        cx = x + w // 2 - 2; cy = top - rh // 2
        d.rectangle((cx, cy, cx + 4, cy + 4), fill=wall, outline=P['ink']); d.rectangle((cx + 1, cy + 1, cx + 3, cy + 3), fill=P['win'])
    if rng.random() < .4:  # chimney
        cx = x + w // 2 + w // 4
        d.rectangle((cx, top - rh // 2 - 6, cx + 2, top - rh // 3), fill=P['stone2'], outline=P['ink'])
    return top - rh

def stall(d, x, y, rng, w=22):
    s1 = rng.choice([P['stripe'], P['stripe2'], (70, 110, 60), P['canvas2']])
    d.rectangle((x, y - 7, x + w, y), fill=P['wood2'], outline=P['ink'])            # counter
    d.line((x + 1, y - 7, x + 1, y - 17), fill=P['ink']); d.line((x + w - 1, y - 7, x + w - 1, y - 17), fill=P['ink'])
    d.polygon([(x - 3, y - 15), (x + w + 3, y - 15), (x + w, y - 21), (x, y - 21)], fill=P['canvas'], outline=P['ink'])
    for xx in range(x - 1, x + w + 2, 4): d.line((xx, y - 15, xx + 1, y - 20), fill=s1); d.line((xx + 1, y - 15, xx + 2, y - 20), fill=s1)
    for xx in range(x - 2, x + w + 3, 4): d.point((xx, y - 14), fill=s1)
    goods = [P['gold'], P['red'], P['green3'], P['white'], (200, 120, 50), (120, 80, 140)]
    for xx in range(x + 2, x + w - 2, 3):
        c = rng.choice(goods); d.rectangle((xx, y - 9, xx + 1, y - 8), fill=c)

def barrel(d, x, y):
    d.rectangle((x, y - 6, x + 4, y), fill=P['wood'], outline=P['ink']); d.line((x, y - 4, x + 4, y - 4), fill=P['ink']); d.line((x, y - 2, x + 4, y - 2), fill=P['ink'])

def crate(d, x, y, s=5):
    d.rectangle((x, y - s, x + s, y), fill=P['wood3'], outline=P['ink']); d.line((x, y - s, x + s, y), fill=P['wood2'])

def cart(d, x, y, covered=True):
    d.rectangle((x, y - 8, x + 26, y - 4), fill=P['wood'], outline=P['ink'])
    if covered:
        d.chord((x - 1, y - 22, x + 27, y - 2), 180, 360, fill=P['canvas'], outline=P['ink'])
        for xx in range(x + 4, x + 26, 6): d.line((xx, y - 19, xx, y - 9), fill=P['canvas2'])
    for cx in (x + 5, x + 21):
        d.ellipse((cx - 4, y - 6, cx + 4, y + 2), fill=P['wood2'], outline=P['ink']); d.point((cx, y - 2), fill=P['ink'])
    d.line((x + 26, y - 6, x + 36, y - 6), fill=P['ink'])

def horse(d, x, y):
    c = (120, 80, 50)
    d.rectangle((x, y - 9, x + 12, y - 5), fill=c, outline=P['ink'])
    d.rectangle((x + 11, y - 14, x + 14, y - 8), fill=c, outline=P['ink'])
    for lx in (x + 1, x + 4, x + 9, x + 11): d.line((lx, y - 5, lx, y), fill=P['ink'])
    d.line((x, y - 8, x - 2, y - 3), fill=P['ink'])

def tree(d, x, y, rng, r=9):
    d.rectangle((x - 1, y - r, x + 1, y), fill=P['beam'])
    for i in range(14):
        a = rng.random() * math.tau; rr = rng.random() * r * .8
        cx, cy = x + math.cos(a) * rr, y - r - 3 + math.sin(a) * rr * .8
        d.ellipse((cx - 4, cy - 4, cx + 4, cy + 4), fill=rng.choice([P['green'], P['green2'], P['green3']]))

def well(d, x, y):
    d.rectangle((x - 6, y - 6, x + 6, y), fill=P['stone'], outline=P['ink'])
    for xx in range(x - 5, x + 6, 3): d.point((xx, y - 3), fill=P['stone2'])
    d.line((x - 5, y - 6, x - 5, y - 16), fill=P['beam']); d.line((x + 5, y - 6, x + 5, y - 16), fill=P['beam'])
    d.polygon([(x - 8, y - 15), (x, y - 21), (x + 8, y - 15)], fill=P['roof'], outline=P['ink'])

def cobbles(d, x0, y0, x1, y1, rng):
    d.rectangle((x0, y0, x1, y1), fill=P['cob1'])
    for y in range(y0, y1 + 1, 3):
        off = rng.randint(0, 3)
        for x in range(x0 + off, x1 + 1, 4 + (y - y0) // 30):
            d.point((x, y), fill=P['mortar']); d.point((x + 1, y), fill=P['cob3'] if rng.random() < .5 else P['cob2'])

def sky(d, w, h, rng, x0=0):
    for y in range(h):
        t = y / max(1, h - 1)
        c = tuple(int(a + (b - a) * t) for a, b in zip(P['sky1'], P['sky2']))
        d.line((x0, y, x0 + w, y), fill=c)
    for _ in range(4):
        cx, cy = rng.randint(x0, x0 + w), rng.randint(4, max(5, h // 2))
        for i in range(6):
            d.ellipse((cx + i * 5 - 6, cy - 3 + (i % 2) * 2, cx + i * 5 + 6, cy + 4), fill=P['cloud'])

# ---------------- Scenes ----------------
def market_square():
    rng = random.Random(11); W, H = 320, 180
    im, d = new(W, H); sky(d, W, 95, rng)
    # distant towers
    d.rectangle((150, 8, 166, 70), fill=P['stone'], outline=P['ink']); d.polygon([(147, 8), (158, -14), (169, 8)], fill=P['green2'], outline=P['ink'])
    d.ellipse((153, 22, 163, 32), fill=P['gold'], outline=P['ink']); d.line((158, 27, 158, 24), fill=P['ink']); d.line((158, 27, 161, 27), fill=P['ink'])
    for yy in range(38, 66, 9): d.rectangle((156, yy, 160, yy + 5), fill=P['win'])
    # back row of houses
    x = -6
    while x < W:
        w = rng.randint(26, 38)
        if not (138 < x + w // 2 < 178): house(d, x, 92, w, rng.randint(36, 52), rng, lit=True)
        x += w + rng.randint(-2, 1)
    d.rectangle((140, 66, 176, 92), fill=P['stone'], outline=P['ink']); d.rectangle((152, 76, 164, 92), fill=P['door'], outline=P['ink'])
    cobbles(d, 0, 93, W, H, rng)
    # side houses in front (left/right) for depth
    house(d, -10, 150, 44, 64, rng, roof=(P['roof'], P['roof2'], P['roofhi']))
    house(d, 288, 150, 44, 64, rng)
    well(d, 160, 128)
    pos = [(40, 112), (80, 106), (118, 116), (198, 108), (236, 114), (60, 140), (206, 142), (100, 158)]
    for (sx, sy) in pos: stall(d, sx, sy, rng, w=rng.randint(18, 26))
    for _ in range(10): barrel(d, rng.randint(36, 280), rng.randint(110, 175))
    for _ in range(8): crate(d, rng.randint(36, 280), rng.randint(110, 175))
    cart(d, 238, 168); horse(d, 276, 168)
    tree(d, 300, 112, rng, 10)
    people = [(rng.randint(30, 290), rng.randint(100, 178)) for _ in range(34)]
    for (px, py) in sorted(people, key=lambda p: p[1]):
        person(d, px, py, rng, h=10 + (py - 95) // 22, facing=rng.choice([-1, 1]))
    save(im, 'market.png')

def interior(name, seed, kind):
    rng = random.Random(seed); W, H = 320, 180
    im, d = new(W, H, P['wood2'])
    # one-point perspective room: back wall rect
    bx0, by0, bx1, by1 = 80, 24, 240, 96
    wallc = P['plaster2'] if kind == 'office' else (150, 60, 50)
    d.rectangle((bx0, by0, bx1, by1), fill=wallc)
    # ceiling
    d.polygon([(0, 0), (W, 0), (bx1, by0), (bx0, by0)], fill=P['wood2'])
    for i in range(0, W + 1, 24): d.line((i, 0, bx0 + (bx1 - bx0) * i / W, by0), fill=P['beam'])
    d.line((bx0, by0, bx1, by0), fill=P['beam'])
    # side walls
    d.polygon([(0, 0), (bx0, by0), (bx0, by1), (0, H)], fill=shade(wallc, .82))
    d.polygon([(W, 0), (bx1, by0), (bx1, by1), (W, H)], fill=shade(wallc, .72))
    # wainscot on back wall
    d.rectangle((bx0, by1 - 18, bx1, by1), fill=P['wood'])
    for xx in range(bx0, bx1, 10): d.line((xx, by1 - 18, xx, by1), fill=P['wood2'])
    # floor
    d.polygon([(0, H), (bx0, by1), (bx1, by1), (W, H)], fill=P['floor1'])
    for i in range(-10, 21):
        fx = bx0 + (bx1 - bx0) * (i / 10)
        d.line((fx, by1, W / 2 + (fx - W / 2) * 2.6, H), fill=P['floor2'])
    for yy in (110, 128, 152): d.line((0, yy, W, yy), fill=shade(P['floor2'], .9))
    # left window with light
    d.polygon([(20, 40), (54, 50), (54, 92), (20, 96)], fill=P['sky2'], outline=P['ink'])
    d.line((37, 45, 37, 94), fill=P['beam']); d.line((20, 68, 54, 71), fill=P['beam'])
    if kind == 'office':
        # back wall shelves with ledgers
        for sx in (92, 196):
            d.rectangle((sx, 34, sx + 32, 90), fill=P['wood'], outline=P['ink'])
            for yy in range(38, 88, 11):
                d.line((sx, yy + 9, sx + 32, yy + 9), fill=P['ink'])
                x = sx + 2
                while x < sx + 30:
                    bw = rng.randint(2, 3); c = rng.choice([P['red'], P['blue'], (60, 100, 60), P['gold'], (90, 60, 40), P['parch']])
                    d.rectangle((x, yy + rng.randint(1, 3), x + bw - 1, yy + 8), fill=c); x += bw + 1
        # door center
        d.rectangle((146, 46, 174, 96), fill=P['door'], outline=P['ink']); d.rectangle((150, 50, 170, 70), outline=P['beam'])
        d.rectangle((130, 34, 140, 44), fill=P['parch'], outline=P['ink']); d.rectangle((180, 34, 190, 44), fill=P['parch'], outline=P['ink'])
        # desks with clerks
        for (dx, dy, w) in ((52, 120, 60), (196, 116, 60), (110, 160, 70), (40, 168, 44), (232, 166, 56)):
            person(d, dx + w // 2, dy - 2, rng, h=15 + (dy - 100) // 12, facing=-1)
            d.polygon([(dx, dy - 8), (dx + w, dy - 8), (dx + w + 4, dy - 2), (dx - 4, dy - 2)], fill=P['wood3'], outline=P['ink'])
            d.rectangle((dx - 4, dy - 2, dx + w + 4, dy + 6), fill=P['wood'], outline=P['ink'])
            for k in range(3):
                px = dx + 6 + k * (w // 3)
                d.rectangle((px, dy - 7, px + 7, dy - 4), fill=P['white'], outline=P['ink'])
            d.ellipse((dx + w - 8, dy - 9, dx + w - 4, dy - 5), fill=P['gold'])
        for _ in range(4): crate(d, rng.randint(250, 300), rng.randint(110, 140), 7)
        for i in range(3): barrel(d, 8 + i * 7, 176)
        person(d, 150, 140, rng, color=(60, 110, 60), h=26)
    else:  # council hall
        for i, c in enumerate([P['red'], P['blue'], P['gold'], (60, 100, 60), P['red']]):
            bx = 92 + i * 32
            d.polygon([(bx, 30), (bx + 16, 30), (bx + 16, 64), (bx + 8, 70), (bx, 64)], fill=c, outline=P['ink'])
            d.rectangle((bx + 5, 40, bx + 11, 52), fill=P['gold'] if c != P['gold'] else P['red'])
        d.rectangle((150, 72, 170, 96), fill=P['red'], outline=P['ink'])  # chair
        d.rectangle((146, 66, 174, 72), fill=P['gold'], outline=P['ink'])
        # long table
        d.polygon([(100, 104), (220, 104), (270, 150), (50, 150)], fill=P['wood3'], outline=P['ink'])
        d.rectangle((50, 150, 270, 158), fill=P['wood'], outline=P['ink'])
        for k in range(5):
            person(d, 88 - k * 8 + 8, 112 + k * 9, rng, h=16 + k, facing=1)
            person(d, 232 + k * 8 - 8, 112 + k * 9, rng, h=16 + k, facing=-1)
            d.rectangle((110 + k * 22, 120 + (k % 2) * 8, 118 + k * 22, 124 + (k % 2) * 8), fill=P['white'], outline=P['ink'])
        person(d, 160, 104, rng, color=P['red'], h=18, hat=P['gold'])
        # chandelier
        d.line((160, 0, 160, 14), fill=P['ink']); d.ellipse((140, 12, 180, 20), outline=P['ink'])
        for cx in range(142, 180, 8): d.point((cx, 10), fill=P['winlit']); d.point((cx, 11), fill=P['gold'])
    save(im, name)

def parchment_map():
    rng = random.Random(5); W, H = 320, 240
    im, d = new(W, H, P['parch'])
    for _ in range(5000):
        x, y = rng.randrange(W), rng.randrange(H); d.point((x, y), fill=rng.choice([P['parch2'], P['parch'], (232, 212, 166)]))
    LON0, LON1, LAT0, LAT1 = -6, 20, 36, 56
    proj = lambda lo, la: ((lo - LON0) / (LON1 - LON0) * W, (LAT1 - la) / (LAT1 - LAT0) * H)
    def jag(pts):
        out = []
        for (a, b) in zip(pts, pts[1:] + pts[:1]):
            out.append(a)
            for t in (.33, .66):
                out.append((a[0] + (b[0] - a[0]) * t + rng.uniform(-1.5, 1.5), a[1] + (b[1] - a[1]) * t + rng.uniform(-1.5, 1.5)))
        return out
    seas = [
        [(-6,56),(8,56),(8.5,55),(8.6,53.6),(7,53.4),(5,53.3),(4.2,52.2),(3.5,51.4),(2,51),(1.5,50.2),(-1,49.6),(-1.5,48.7),(-4.6,48.5),(-4.4,47.6),(-2,47),(-1.2,46),(-1.4,44.5),(-1.8,43.4),(-6,43.5)],
        [(10.4,56),(10.8,54.4),(12,54.2),(14,54),(16,54.5),(18.5,54.6),(20,54.8),(20,56)],
        [(-6,36),(-5,36.2),(-2,36.7),(0,38.7),(-0.3,39.5),(0.9,40.8),(2.2,41.4),(3.2,42),(3.1,42.9),(4,43.5),(5.3,43.3),(7,43.6),(8.7,44.4),(9.8,44.1),(10.3,43.5),(11,42.4),(12.5,41.5),(14,40.8),(15.6,40),(16,38.2),(16.5,39.5),(17,40.4),(18.5,40.2),(16,41.6),(14,42.5),(12.4,44.2),(12.3,45.4),(13.5,45.7),(14.5,45.3),(15.5,44),(17.5,43),(19.5,42),(20,40),(20,36)],
    ]
    lands = [
        [(-6,50),(-5,50),(1.4,51.2),(1.7,52.7),(0.3,53.5),(-0.5,54.6),(-1.6,55.6),(-2,56),(-6,56)],
        [(8.6,41.4),(9.4,41.4),(9.5,43),(8.6,42.4)], [(8.2,39),(9.6,39.1),(9.8,41),(8.3,40.9)],
        [(12.4,38.1),(15.6,38.2),(15.1,36.7),(12.5,37.6)],
        [(12,56),(12.8,55.4),(14.2,55.4),(14.5,56)],
    ]
    for s in seas:
        pts = jag([proj(*p) for p in s]); d.polygon(pts, fill=P['sea'])
        d.line(pts + pts[:1], fill=P['sea2'], width=1)
    for l in lands:
        pts = jag([proj(*p) for p in l]); d.polygon(pts, fill=P['parch'], outline=P['parch3'])
    # wave marks
    for _ in range(90):
        x, y = rng.randrange(W), rng.randrange(H)
        if im.getpixel((x, y)) == P['sea'] and im.getpixel((min(W - 1, x + 4), y)) == P['sea']:
            d.line((x, y, x + 1, y - 1), fill=P['sea2']); d.line((x + 2, y - 1, x + 3, y), fill=P['sea2'])
    # Alps and other ranges
    for lo, la, n in ((6.5, 46, 6), (8, 46.6, 7), (10, 46.8, 6), (12, 47, 6), (14, 46.8, 4), (2.5, 45.5, 3), (11, 44, 3), (13.5, 42.5, 3), (-0.5, 42.7, 5)):
        for i in range(n):
            x, y = proj(lo + rng.uniform(-1, 1), la + rng.uniform(-0.4, 0.4))
            d.polygon([(x - 4, y + 3), (x, y - 4), (x + 4, y + 3)], fill=P['parch2'], outline=P['beam2'])
            d.line((x, y - 4, x + 1, y - 2), fill=P['white'])
    # forests
    for _ in range(70):
        lo, la = rng.uniform(5, 19), rng.uniform(48.5, 53)
        x, y = proj(lo, la)
        if im.getpixel((int(x), int(y))) in (P['parch'], P['parch2'], (232, 212, 166)):
            d.ellipse((x - 2, y - 2, x + 2, y + 2), fill=P['green3'], outline=P['green2'])
    # rivers
    rivers = [[(8.5,47.6),(7.6,48.6),(8.4,49.9),(7.6,50.4),(6.9,51),(6.2,51.8),(5,52)],
              [(8.2,48),(10,48.4),(12,49),(13.5,48.6),(15.5,48.3),(17,48.1),(19,47.8),(20,47.4)],
              [(6,47),(4.8,45.8),(4.8,44.5),(4.6,43.6)], [(7,45),(9,45.1),(11,45),(12.3,45.0)],
              [(10.5,48.4),(10.9,47.6)], [(10.6,53.9),(10.7,52.5),(11.7,51.8)]]
    for r in rivers: d.line([proj(*p) for p in r], fill=P['sea2'], width=1)
    # border
    d.rectangle((0, 0, W - 1, H - 1), outline=P['beam'], width=2); d.rectangle((3, 3, W - 4, H - 4), outline=P['parch3'])
    # compass rose
    cx, cy = 290, 210
    d.ellipse((cx - 14, cy - 14, cx + 14, cy + 14), outline=P['beam'])
    d.polygon([(cx, cy - 16), (cx + 3, cy), (cx, cy + 16), (cx - 3, cy)], fill=P['red'], outline=P['ink'])
    d.polygon([(cx - 16, cy), (cx, cy - 3), (cx + 16, cy), (cx, cy + 3)], fill=P['beam2'], outline=P['ink'])
    # ships
    for lo, la in ((3, 54.5), (-4, 46.5), (16.5, 43.5), (5, 38)):
        x, y = proj(lo, la)
        d.chord((x - 6, y - 3, x + 6, y + 3), 0, 180, fill=P['beam'], outline=P['ink'])
        d.line((x, y, x, y - 10), fill=P['ink']); d.polygon([(x + 1, y - 9), (x + 6, y - 6), (x + 1, y - 2)], fill=P['white'], outline=P['ink'])
        d.polygon([(x - 1, y - 9), (x - 5, y - 5), (x - 1, y - 3)], fill=P['white'], outline=P['ink'])
    save(im, 'map.png')

def textures():
    rng = random.Random(9)
    im, d = new(64, 64, P['wood2'])
    for y in range(64):
        base = P['wood2'] if (y // 8) % 2 else shade(P['wood2'], 1.08)
        for x in range(64):
            n = math.sin(x * .25 + y * .05 + math.sin(y * 1.7) * 2) * .06 + rng.uniform(-.03, .03)
            d.point((x, y), fill=shade(base, 1 + n))
        if y % 8 == 0: d.line((0, y, 63, y), fill=shade(P['wood2'], .6))
    im.resize((128, 128), Image.NEAREST).save(os.path.join(OUT, 'wood.png'))
    im, d = new(64, 64, (42, 30, 20))
    for y in range(64):
        for x in range(64):
            d.point((x, y), fill=shade((42, 30, 20), 1 + rng.uniform(-.06, .06) + math.sin(x * .3 + y * .02) * .04))
    im.resize((128, 128), Image.NEAREST).save(os.path.join(OUT, 'panel.png'))

def building_cards():
    """Small 80x50 scenes for each estate type."""
    for kind in ('farm', 'sheepfold', 'vineyard', 'saltworks', 'mine', 'weavery', 'smithy'):
        rng = random.Random(hash(kind) & 0xffff); W, H = 80, 50
        im, d = new(W, H); sky(d, W, 30, rng)
        d.rectangle((0, 34, W, H), fill=P['green'])
        for _ in range(60): d.point((rng.randrange(W), rng.randrange(34, H)), fill=rng.choice([P['green2'], P['green3']]))
        if kind == 'farm':
            house(d, 6, 42, 22, 12, rng, timber=True)
            d.rectangle((34, 26, 48, 42), fill=P['wood'], outline=P['ink']); d.polygon([(32, 26), (41, 18), (50, 26)], fill=P['roof2'], outline=P['ink'])
            for x in range(52, 78, 3):
                for y in range(34, 48, 4): d.line((x, y, x, y + 3), fill=P['gold']); d.point((x, y - 1), fill=(240, 210, 110))
        elif kind == 'sheepfold':
            d.line((4, 38, 76, 38), fill=P['beam']); d.line((4, 44, 76, 44), fill=P['beam'])
            for x in range(4, 78, 10): d.line((x, 36, x, 46), fill=P['beam'])
            for (x, y) in ((14, 42), (30, 46), (46, 41), (62, 47), (22, 49)):
                d.ellipse((x - 5, y - 5, x + 4, y), fill=P['white'], outline=P['ink']); d.rectangle((x + 3, y - 5, x + 5, y - 2), fill=P['ink'])
            person(d, 70, 40, rng, color=P['beam2'], h=10)
        elif kind == 'vineyard':
            d.polygon([(0, 40), (40, 22), (80, 30), (80, 50), (0, 50)], fill=(138, 150, 76), outline=P['green2'])
            for row in range(4):
                for x in range(4 + row * 3, 78, 7):
                    y = 30 + row * 5 + (x // 20)
                    d.line((x, y, x, y + 4), fill=P['beam']); d.ellipse((x - 2, y - 2, x + 2, y + 1), fill=P['green2'])
                    d.point((x + 1, y + 1), fill=(90, 40, 80))
        elif kind == 'saltworks':
            d.rectangle((8, 20, 30, 42), fill=P['stone2'], outline=P['ink']); d.polygon([(6, 20), (19, 10), (32, 20)], fill=P['beam2'], outline=P['ink'])
            d.rectangle((24, 4, 27, 14), fill=P['ink'])
            for i in range(3): d.ellipse((26 + i * 2, 2 - i * 3, 30 + i * 3, 5 - i * 3), fill=(200, 200, 200))
            for x in (40, 58): d.polygon([(x, 44), (x + 8, 32), (x + 16, 44)], fill=P['white'], outline=P['ink'])
        elif kind == 'mine':
            d.polygon([(0, 46), (24, 10), (44, 28), (60, 14), (80, 40), (80, 50), (0, 50)], fill=P['stone2'], outline=P['ink'])
            d.chord((26, 28, 46, 54), 180, 360, fill=P['ink']); d.line((25, 41, 47, 41), fill=P['wood'], width=2)
            d.line((27, 41, 27, 50), fill=P['wood'], width=2); d.line((45, 41, 45, 50), fill=P['wood'], width=2)
            d.rectangle((54, 40, 68, 46), fill=P['wood'], outline=P['ink']); d.rectangle((56, 37, 66, 40), fill=(90, 90, 96))
            person(d, 50, 48, rng, color=(70, 70, 70), h=10)
        elif kind == 'weavery':
            house(d, 6, 44, 46, 18, rng, roof=(P['slate'], P['slate2'], (110, 120, 132)))
            d.rectangle((58, 22, 74, 44), fill=P['wood'], outline=P['ink'])
            for y in range(24, 42, 4): d.line((59, y, 73, y), fill=rng.choice([P['red'], P['blue'], P['gold']]), width=2)
        elif kind == 'smithy':
            house(d, 6, 44, 34, 16, rng, roof=(P['beam2'], P['beam'], P['wood3']))
            d.rectangle((14, 34, 24, 44), fill=(230, 110, 40)); d.rectangle((16, 38, 22, 44), fill=P['gold'])
            d.rectangle((50, 38, 62, 40), fill=(80, 80, 86), outline=P['ink']); d.rectangle((54, 40, 58, 46), fill=(60, 60, 66))
            person(d, 66, 46, rng, color=(90, 60, 40), h=11, facing=-1)
            for i in range(3): d.point((48 + i * 2, 34 - i), fill=P['winlit'])
        save(im, f'bld-{kind}.png')

market_square(); interior('office.png', 3, 'office'); interior('hall.png', 4, 'hall'); parchment_map(); textures(); building_cards()
print('art written to', os.path.abspath(OUT))
