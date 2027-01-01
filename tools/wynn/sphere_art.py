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

def face(mood):
    im, d = new((250, 196, 34))
    ink = (74, 44, 12)
    if mood == 'shock':               # your ball found the water
        for x in (350, 674): disc(d, x, 390, 110, 'white'); disc(d, x, 400, 34, ink); d.arc([x - 130, 190, x + 130, 330], 220, 320, fill=ink, width=34)
        d.ellipse([400, 590, 624, 860], fill=ink)
    elif mood == 'love':              # stiff one: close to the pin
        for x in (340, 684):
            red = (214, 40, 60); disc(d, x - 52, 370, 66, red); disc(d, x + 52, 370, 66, red); d.polygon([(x - 112, 398), (x + 112, 398), (x, 520)], fill=red)
        d.chord([300, 450, 724, 820], 10, 170, fill=ink)
        d.chord([420, 690, 604, 810], 0, 180, fill=(226, 92, 90))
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
    im, d = new((217, 221, 224))
    for j in range(-1, 16):
        for i in range(-1, 14):
            x, y = i * 84 + (42 if j % 2 else 0), j * 73
            disc(d, x + 5, y + 6, 33, (240, 243, 245)); disc(d, x, y, 33, (154, 163, 170)); disc(d, x + 4, y + 5, 27, (196, 202, 208))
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

def slots():          # three golf balls: a birdie
    im, d = new((92, 14, 46))
    for k in range(20):
        a = k / 20 * math.tau; disc(d, 512 + 390 * math.cos(a), 512 + 390 * math.sin(a), 20, (255, 220, 90))
    for i in range(3):
        x = 300 + i * 212; d.rounded_rectangle([x - 95, 330, x + 95, 600], 24, fill=(244, 240, 228))
        disc(d, x, 465, 70, (255, 255, 255), outline=(120, 128, 140), width=6)
        for dx, dy in ((-30, -20), (8, -34), (36, -6), (-14, 14), (22, 30), (-38, 30)): disc(d, x + dx, 465 + dy, 9, (198, 204, 212))
    words(d, 'JACKPOT', 700, 96, (255, 220, 90))
    return im

def ace():            # a hole in one
    im, d = new((14, 92, 56))
    d.rounded_rectangle([300, 190, 724, 780], 40, fill=(248, 246, 238))
    for x, y in ((375, 290), (649, 680)): d.text((x, y), 'A', font=font(120), fill=(190, 24, 36), anchor='mm')
    d.line([(505, 340), (505, 640)], fill=(60, 60, 66), width=18); d.polygon([(514, 340), (640, 390), (514, 445)], fill=(190, 24, 36))
    d.ellipse([420, 615, 590, 665], fill=(40, 40, 44))
    words(d, 'ACE!', 870, 120)
    return im

def dice():
    im, d = new((16, 104, 62))
    for x, y in ((360, 400), (660, 460)):
        d.rounded_rectangle([x - 130, y - 130, x + 130, y + 130], 40, fill=(246, 244, 236)); disc(d, x, y, 36, (24, 24, 28))
    words(d, 'FEELING LUCKY?', 760, 90)
    return im

def vegas():
    im, d = new((22, 10, 46))
    d.rounded_rectangle([190, 230, 834, 800], 60, outline=(255, 70, 170), width=18)
    d.rounded_rectangle([222, 262, 802, 768], 40, outline=(60, 220, 240), width=8)
    words(d, 'WHAT HAPPENS\nHERE GOES ON\nTHE SCORECARD', 515, 50, (255, 236, 150))
    return im

def judges():
    im, d = new((34, 58, 110))
    for x, score, skin in ((290, '2.0', (224, 176, 130)), (512, '3.5', (150, 104, 74)), (734, '1.0', (240, 200, 168))):
        disc(d, x, 640, 62, skin); d.rounded_rectangle([x - 88, 700, x + 88, 900], 40, fill=(30, 30, 40))
        d.line([(x + 50, 700), (x + 60, 500)], fill=skin, width=30)
        d.rounded_rectangle([x - 88, 330, x + 100, 510], 20, fill=(248, 248, 244)); d.text((x + 6, 420), score, font=font(96), fill=(20, 20, 24), anchor='mm')
    words(d, 'THE JUDGES', 220, 88)
    return im

def beer_cart():
    im, d = new((238, 150, 36))
    ink = (40, 26, 14)
    d.rectangle([300, 300, 700, 340], fill=ink)
    for x in (330, 670): d.line([(x, 320), (x, 520)], fill=ink, width=20)
    d.rounded_rectangle([270, 500, 760, 620], 40, fill=(248, 244, 232)); d.rectangle([300, 420, 450, 505], fill=(60, 120, 200))
    for x in (360, 670): disc(d, x, 630, 66, ink); disc(d, x, 630, 26, (210, 210, 214))
    words(d, 'DRINKS CART.\nACT NATURAL.', 820, 76, ink)
    return im

def patience():
    im, d = new((14, 16, 20))
    d.rounded_rectangle([250, 330, 730, 570], 40, outline=(240, 240, 244), width=24); d.rounded_rectangle([745, 405, 795, 495], 12, fill=(240, 240, 244))
    d.rectangle([285, 365, 330, 535], fill=(230, 50, 44))
    words(d, 'PATIENCE: 3%', 730, 90, (255, 110, 96))
    return im

def mulligan():
    im, d = new((6, 20, 10))
    green = (90, 240, 130)
    words(d, 'MULLIGAN?', 400, 120, green)
    d.text((512, 610), 'Y / N _', font=font(110), fill=green, anchor='mm')
    for y in range(0, S, 12): d.line([(0, y), (S, y)], fill=(4, 14, 7), width=3)
    return im

def download():
    im, d = new((226, 230, 236))
    ink = (28, 34, 48)
    words(d, 'DOWNLOADING\nA NEW SWING', 370, 80, ink)
    d.rounded_rectangle([230, 540, 794, 630], 45, outline=ink, width=12); d.rounded_rectangle([246, 556, 292, 614], 22, fill=(44, 120, 224))
    words(d, '1%', 730, 80, ink)
    return im

def wanted():
    im, d = new((214, 182, 128))
    ink = (66, 40, 20)
    d.rectangle([200, 180, 824, 850], outline=ink, width=14)
    words(d, 'MISSING', 280, 120, ink)
    disc(d, 512, 500, 130, (248, 246, 238), outline=ink, width=10)
    for dx, dy in ((-55, -45), (5, -70), (60, -30), (-25, 5), (35, 35), (-65, 45), (0, 75)): disc(d, 512 + dx, 500 + dy, 15, (196, 192, 182))
    words(d, 'ONE BALL.\nLAST SEEN\nGOING RIGHT.', 730, 52, ink)
    return im

def news():
    im, d = new((20, 36, 84))
    d.rectangle([0, 270, S, 430], fill=(200, 28, 36)); words(d, 'BREAKING NEWS', 350, 90)
    words(d, 'LOCAL GOLFER\nFINDS ONLY TREE\nFOR MILES', 630, 66)
    return im

def duck():           # the pond has it now
    im, d = new((150, 206, 240))
    d.rectangle([0, 560, S, S], fill=(34, 104, 150))
    for x, y in ((180, 640), (700, 610), (820, 700), (240, 720)): d.arc([x, y, x + 130, y + 40], 200, 340, fill=(190, 226, 240), width=10)
    yellow = (250, 208, 50)
    d.ellipse([340, 430, 700, 630], fill=yellow); d.polygon([(660, 470), (760, 420), (690, 550)], fill=yellow); disc(d, 400, 380, 105, yellow)
    d.polygon([(310, 380), (220, 415), (315, 440)], fill=(238, 128, 30)); disc(d, 375, 350, 20, (20, 20, 24))
    disc(d, 240, 418, 34, (248, 248, 244))
    words(d, 'FINDERS KEEPERS', 820, 84)
    return im

def recalculating():
    im, d = new((36, 112, 74))
    d.polygon([(220, 420), (440, 250), (440, 355), (800, 355), (800, 485), (440, 485), (440, 590)], fill='white')
    words(d, 'FAIRWAY IS\nTHAT WAY', 750, 88)
    return im

def witnesses():
    im, d = new((12, 12, 18))
    for j in range(3):
        for i in range(8):
            x, y = 232 + i * 80 + (40 if j % 2 else 0), 240 + j * 85
            disc(d, x - 13, y, 11, 'white'); disc(d, x + 13, y, 11, 'white'); disc(d, x - 10, y + 2, 5, (10, 10, 12)); disc(d, x + 16, y + 2, 5, (10, 10, 12))
    words(d, 'DON\'T WORRY.\nONLY 20,000\nPEOPLE SAW THAT.', 660, 70)
    return im

# The first eight are the ones Jeremiah kept on 2027-01-01.
FRAMES = [('golf-ball', golfball), ('cool', lambda: face('cool')), ('yawn', lambda: face('yawn')), ('side-eye', lambda: face('side')),
          ('gopher', gopher), ('eight-ball', eight_ball), ('fore', fore), ('loading', loading),
          ('shock', lambda: face('shock')), ('love', lambda: face('love')), ('jackpot', slots), ('ace', ace), ('dice', dice), ('vegas', vegas),
          ('judges', judges), ('drinks-cart', beer_cart), ('patience', patience), ('mulligan', mulligan), ('download', download),
          ('missing', wanted), ('news', news), ('duck', duck), ('fairway', recalculating), ('witnesses', witnesses)]
COLUMNS, ROWS = 4, math.ceil(len(FRAMES) / 4)

if __name__ == '__main__':
    OUT.parent.mkdir(parents=True, exist_ok=True)
    sheet = Image.new('RGB', (512 * COLUMNS, 512 * ROWS))
    for i, (_, draw) in enumerate(FRAMES): sheet.paste(draw().resize((512, 512), Image.Resampling.LANCZOS), ((i % 4) * 512, (i // 4) * 512))
    sheet.save(OUT, quality=86, method=6); print(OUT, OUT.stat().st_size // 1024, 'KB')
