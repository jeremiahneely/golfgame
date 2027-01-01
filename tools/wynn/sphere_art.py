"""Draws the pictures that show on the Sphere beside the Wynn: our own drawings, no brands, nobody real.

    python3 tools/wynn/sphere_art.py [out.webp]

Each picture is a square seen straight on; skyline.py lays it over the side of the Sphere that faces the course. The corners
run round to the back, so they stay plain background.
"""
import math, random, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

S = 1024           # drawn at this size, saved at half
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).with_name('out') / 'sphere.webp')
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
font = lambda n: ImageFont.truetype(FONT, n)

def new(bg):
    im = Image.new('RGB', (S, S), bg); return im, ImageDraw.Draw(im)
def disc(d, x, y, r, fill, **k): d.ellipse([x - r, y - r, x + r, y + r], fill=fill, **k)
def words(d, text, y, size, fill='white'):
    while d.textlength(max(text.split('\n'), key=len), font=font(size)) > S * .72: size -= 4
    d.multiline_text((S / 2, y), text, font=font(size), fill=fill, anchor='mm', align='center', spacing=size * .2)

def eye():            # it watches the ball
    im, d = new((232, 228, 222))
    for k in range(26):
        a = k / 26 * math.tau; x, y = 512 + 470 * math.cos(a), 512 + 470 * math.sin(a)
        pts = [(x, y)]
        for i in range(1, 5):
            r = 470 - i * 38; b = a + math.sin(k * 7 + i * 2) * .07
            pts.append((512 + r * math.cos(b), 512 + r * math.sin(b)))
        d.line(pts, fill=(196, 70, 62), width=5)
    disc(d, 512, 512, 262, (24, 58, 70)); disc(d, 512, 512, 244, (38, 134, 142))
    for k in range(90):
        a = k / 90 * math.tau; r = 140 + 95 * ((k * 37) % 11) / 11
        d.line([(512 + 95 * math.cos(a), 512 + 95 * math.sin(a)), (512 + r * math.cos(a + .05), 512 + r * math.sin(a + .05))], fill=(122, 196, 160), width=7)
    disc(d, 512, 512, 116, (6, 8, 10)); disc(d, 572, 446, 44, 'white'); disc(d, 466, 570, 17, (200, 220, 230))
    return im

def face(mood):
    im, d = new((250, 196, 34))
    ink = (74, 44, 12)
    if mood == 'wince':               # your ball found the water
        for x, s in ((350, 1), (674, -1)): d.line([(x - 80 * s, 350), (x + 60 * s, 415), (x - 80 * s, 480)], fill=ink, width=42, joint='curve')
        pts = [(300 + i * 42, 690 + (26 if i % 2 else -26)) for i in range(11)]; d.line(pts, fill=ink, width=34, joint='curve')
        disc(d, 780, 330, 46, (90, 170, 240)); d.polygon([(780, 210), (738, 312), (822, 312)], fill=(90, 170, 240))
    elif mood == 'yawn':              # slow play
        for x in (350, 674): d.arc([x - 90, 330, x + 90, 450], 10, 170, fill=ink, width=34)
        d.ellipse([420, 560, 604, 830], fill=ink); d.ellipse([450, 720, 574, 825], fill=(226, 92, 90))
        for i, n in enumerate((70, 100, 132)): d.text((720 + i * 60, 300 - i * 85), 'z', font=font(n), fill=ink, anchor='mm')
    elif mood == 'cool':              # birdie
        for x in (350, 674): d.rounded_rectangle([x - 140, 340, x + 140, 490], 60, fill=(16, 18, 24)); d.line([(x - 100, 370), (x - 40, 370)], fill=(150, 160, 180), width=18)
        d.line([(480, 385), (544, 385)], fill=(16, 18, 24), width=30)
        d.arc([300, 380, 724, 760], 25, 155, fill=ink, width=40)
    else:                             # side eye: that was a practice swing, right?
        for x in (350, 674): disc(d, x, 420, 100, 'white'); disc(d, x + 55, 430, 45, ink); d.line([(x - 110, 370), (x + 110, 370)], fill=ink, width=40)
        d.line([(390, 700), (650, 670)], fill=ink, width=36)
    return im

def golfball():
    im, d = new((236, 238, 240))
    for j in range(-1, 16):
        for i in range(-1, 14):
            x, y = i * 84 + (42 if j % 2 else 0), j * 73
            disc(d, x + 5, y + 6, 33, (255, 255, 255)); disc(d, x, y, 33, (204, 209, 216)); disc(d, x + 4, y + 5, 27, (224, 228, 233))
    return im

def snowman():        # an eight on the card
    im, d = new((20, 44, 96))
    rng = random.Random(8)
    for k in range(70): disc(d, rng.randrange(S), rng.randrange(S), 5 + k % 4, (225, 235, 255))
    disc(d, 512, 590, 170, (248, 250, 252)); disc(d, 512, 350, 112, (248, 250, 252))
    for x in (474, 550): disc(d, x, 325, 16, (20, 20, 24))
    d.polygon([(512, 350), (512, 390), (640, 380)], fill=(238, 128, 30))
    for y in (530, 600, 670): disc(d, 512, y, 20, (20, 20, 24))
    d.rectangle([430, 170, 594, 250], fill=(20, 20, 24)); d.rectangle([390, 245, 634, 270], fill=(20, 20, 24))
    words(d, 'NICE EIGHT', 850, 110)
    return im

def gopher():
    im, d = new((70, 130, 62))
    d.rectangle([0, 0, S, 430], fill=(110, 180, 232))
    for i in range(0, S, 128): d.polygon([(i, 430), (i + 64, 430), (i - 190, S), (i - 320, S)], fill=(82, 146, 70))
    d.ellipse([290, 640, 734, 790], fill=(52, 34, 20))
    brown, belly = (150, 100, 56), (224, 190, 140)
    for x in (400, 624): disc(d, x, 290, 55, brown); disc(d, x, 290, 28, belly)
    d.rounded_rectangle([362, 260, 662, 715], 150, fill=brown); d.ellipse([400, 430, 624, 590], fill=belly)
    for x in (445, 579): disc(d, x, 380, 34, 'white'); disc(d, x + 6, 384, 20, (16, 12, 8))
    disc(d, 512, 455, 30, (60, 30, 20)); d.rectangle([478, 505, 510, 565], fill='white'); d.rectangle([515, 505, 547, 565], fill='white')
    disc(d, 690, 600, 52, (240, 242, 244)); disc(d, 650, 640, 40, brown)
    words(d, 'LOST SOMETHING?', 860, 84)
    return im

def eight_ball():
    im, d = new((10, 10, 14))
    disc(d, 512, 512, 330, (30, 30, 38)); d.polygon([(512, 240), (790, 700), (234, 700)], fill=(36, 52, 170))
    words(d, 'OUTLOOK:\nSLICE', 555, 78)
    return im

def fore():
    im, d = new((196, 30, 36))
    for k in range(0, 24, 2):
        a, b = k / 24 * math.tau, (k + 1) / 24 * math.tau
        d.polygon([(512, 512), (512 + 900 * math.cos(a), 512 + 900 * math.sin(a)), (512 + 900 * math.cos(b), 512 + 900 * math.sin(b))], fill=(226, 52, 44))
    words(d, 'FORE!', 512, 300)
    return im

def loading():
    im, d = new((12, 16, 30))
    for k in range(12):
        a = k / 12 * math.tau; v = 40 + k * 18
        disc(d, 512 + 150 * math.cos(a), 380 + 150 * math.sin(a), 30, (v, v, min(255, v + 40)))
    words(d, 'CALCULATING YOUR\nHANDICAP...\nSTILL.', 730, 72)
    return im

def windows():
    im, d = new((240, 200, 20))
    words(d, 'PLEASE DO NOT\nHIT THE\nBIG ROUND THING', 512, 96, (20, 20, 20))
    return im

FRAMES = [('eye', eye), ('wince', lambda: face('wince')), ('cool', lambda: face('cool')), ('yawn', lambda: face('yawn')),
          ('side-eye', lambda: face('side')), ('golf-ball', golfball), ('snowman', snowman), ('gopher', gopher),
          ('eight-ball', eight_ball), ('fore', fore), ('loading', loading), ('please', windows)]

if __name__ == '__main__':
    OUT.parent.mkdir(parents=True, exist_ok=True)
    sheet = Image.new('RGB', (2048, 1536))
    for i, (_, draw) in enumerate(FRAMES): sheet.paste(draw().resize((512, 512), Image.Resampling.LANCZOS), ((i % 4) * 512, (i // 4) * 512))
    sheet.save(OUT, quality=86, method=6); print(OUT, OUT.stat().st_size // 1024, 'KB')
