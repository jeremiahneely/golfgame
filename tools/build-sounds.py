"""Builds public/assets/sounds.json and sounds.b64.txt.

Impacts and wind are modelled here: struck parts ring at the frequencies their size and
material give, turf and sand are thousands of tiny grains, and the club's whoosh follows its real speed.
The driver and iron strikes in tools/recordings are cut from the player's own swings, filmed at the range.
The splash, seat, latch and the cloth and paper behind the footsteps are recordings from Wyzowl's SFX Kit (CC0), from the npm package @fastmotion/sfx.
The birds are public domain recordings on Wikimedia Commons, saved in one folder as robin.mp3 (National Park Service,
"Yellowstone sound library - American Robin - 001.mp3") and blackbird.ogg (U.S. Fish and Wildlife Service,
"Red-winged Blackbird (Agelaius phoeniceus).ogg"). Only the mourning dove is modelled.

The cart's crash and skid layers are recordings in tools/recordings/crash, all CC0, from Freesound unless noted:
impact-plastic 385940 Pól; impact-metal-clank 151624, impact-heavy-crunch 332058 qubodup; thud-wood 536768, skid-pavement
536769 egomassive; thud-grass 711443 F3ather; glass-shatter 221528 unfa; skid-concrete 774264 loganzsound; skid-dirt 675277
craigsmith; grass-rustle-layer 767220 Wigglesworth; scrape-metal-concrete 488901 Rvgerxini; golf-clubs-rattle and golf-bag
244595 Aaron Port, uploaded as Cornwallis89. skid-grass-layered mixes 675277 and 767220. glass-03 to glass-06 and fall-1 to
fall-3 are from rubberduck's packs on OpenGameArt.
The ball collector's layers are CC0 recordings from Freesound in tools/recordings/collector, listed in its SOURCES.md.
The other golfers' voices are CC0 too, in tools/recordings/golfers with a SOURCES.md.

    python3 tools/build-sounds.py <unpacked @fastmotion/sfx package> <folder of birds>        needs numpy, scipy and ffmpeg
"""
import base64, json, subprocess, sys
from pathlib import Path
import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt

SR = 44100
R = np.random.default_rng(6)
OUT = Path(__file__).resolve().parent.parent / 'public/assets'
clips = {}


def t(sec): return np.arange(int(sec * SR)) / SR
def band(x, lo, hi, order=2):
    if lo and hi: return sosfilt(butter(order, [lo, hi], 'band', fs=SR, output='sos'), x)
    return sosfilt(butter(order, hi, 'low', fs=SR, output='sos') if hi else butter(order, lo, 'high', fs=SR, output='sos'), x)
def noise(sec): return R.standard_normal(int(sec * SR))
def add(a, b, at=0.0, k=1.0):
    i = int(at * SR); n = max(len(a), i + len(b)); out = np.zeros(n); out[:len(a)] = a; out[i:i + len(b)] += b * k; return out
def modes(sec, parts, hard=0.0004):
    """Struck object: (frequency, seconds to fall by 60 dB, level) for each way it rings."""
    x, s = t(sec), 0
    for f, d, a in parts: s = s + a * np.sin(2 * np.pi * f * x + R.uniform(0, 6.28)) * np.exp(-6.9 * x / d)
    return s * np.minimum(1, x / hard)
def grains(sec, count, lo, hi, env, size=0.0025):
    """Blades, sand and leaves: many tiny scrapes whose density follows `env` over 0 to 1."""
    out = np.zeros(int((sec + 0.05) * SR)); u = np.linspace(0, 1, 400); p = np.maximum(env(u), 0); p = p / p.sum()
    for at in R.choice(u, count, p=p) * sec:
        d = size * R.lognormal(0, 0.6); n = int(d * 6 * SR); f = np.exp(R.uniform(np.log(lo), np.log(hi)))
        g = np.sin(2 * np.pi * f * np.arange(n) / SR + R.uniform(0, 6.28)) * (0.4 + 0.6 * R.random(n)) * np.exp(-np.arange(n) / SR / d) * R.lognormal(0, 0.7)
        i = int(at * SR); out[i:i + n] += g[:len(out) - i]
    return out
def outdoors(x, wet=0.05, tail=0.5, dark=2600):
    """Open ground: a few faint returns from trees and banks, no room."""
    n = int(tail * SR); h = np.zeros(n)
    for _ in range(38): h[int(R.uniform(0.018, tail) * SR) - 1] += R.normal() * 0.6
    h += R.standard_normal(n) * 0.05; h *= np.exp(-np.arange(n) / SR / (tail * 0.28)); h = band(h, 180, dark)
    y = fftconvolve(x, h / np.sqrt((h ** 2).sum())); y[:len(x)] = y[:len(x)] * wet + x; y[len(x):] *= wet; return y
def fade(x, a=0.0, b=0.02):
    x = x.copy(); n, m = int(a * SR), int(b * SR)
    if n: x[:n] *= np.linspace(0, 1, n)
    if m: x[-m:] *= np.linspace(1, 0, m) ** 2
    return x
def keep(name, x, peak, rate=SR): clips.setdefault(name, []).append((fade(x / np.abs(x).max() * peak), rate))
def thud(sec, f0, f1, decay): x = t(sec); f = f1 + (f0 - f1) * np.exp(-x / 0.012); return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-x / decay) * np.minimum(1, x / 0.0015)


# --------------------------------------------------------------- club on ball
def click(ms, lo, hi): x = t(0.02); return band(R.standard_normal(len(x)) * np.exp(-x / (ms / 1000)), lo, hi)
def recording(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).astype(float)
def strike(name, low):
    """A filmed strike from the moment of contact, with the wind and hiss behind it turned down as the hit dies away."""
    x = band(recording(Path(__file__).resolve().parent / f'recordings/{name}.wav'), low, None, 4)
    hit = int(np.argmax(np.abs(x) > 0.25 * np.abs(x).max())); x = x[max(0, hit - 44):]
    late = np.maximum(0, np.arange(len(x)) / SR - 0.05)
    return fade((x * np.exp(-late / 0.045))[:int(0.3 * SR)] / np.abs(x).max(), 0.0004, 0.08)
def pitch(x, k): return np.interp(np.arange(int(len(x) / k)) * k, np.arange(len(x)), x)
def shade(x, tilt): return x + band(x, 2500, None) * tilt
real = {'driver': strike('driver', 140), 'iron': strike('iron', 120)}
for v, (k, tilt) in enumerate([(1.0, 0.0), (0.975, -0.15), (1.02, 0.1), (0.99, -0.08)]):
    j = lambda f: f * R.uniform(0.975, 1.025)
    ball = modes(0.05, [(j(1150), 0.018, 0.5), (j(2300), 0.012, 0.35)])
    turf = add(thud(0.16, 150, 72, 0.034), grains(0.13, 260, 900, 6500, lambda u: np.exp(-u * 5)), 0.004, 0.13)
    brush = add(thud(0.2, 130, 62, 0.045), grains(0.22, 560, 700, 6000, lambda u: np.exp(-u * 3.5)), 0.0, 0.17)
    low = lambda y: y / np.abs(y).max()
    # Phone microphones lose the thump underfoot, so a little of it goes back in under each recording.
    keep('driver', outdoors(add(shade(pitch(real['driver'], k), tilt), low(thud(0.09, 190, 110, 0.018)), 0, 0.16), 0.05), 0.98)
    keep('wood', outdoors(add(shade(pitch(real['driver'], k * 0.93), tilt - 0.25), low(turf), 0.001, 0.2), 0.05), 0.95)
    keep('iron', outdoors(add(shade(pitch(real['iron'], k), tilt), low(turf), 0.001, 0.22), 0.045), 0.95)
    keep('wedge', outdoors(add(shade(pitch(real['iron'], k * 0.9), tilt - 0.3), low(brush), 0.001, 0.34), 0.045), 0.85)
    putt = modes(0.09, [(j(1320), 0.03, 0.6), (j(2150), 0.028, 0.7), (j(3480), 0.018, 0.35), (j(5200), 0.01, 0.15)], 0.0003)
    keep('putt', add(putt, click(0.7, 1200, 7000), 0, 0.45), 0.7)
    blast = add(add(thud(0.3, 105, 48, 0.07), band(noise(0.12) * np.exp(-t(0.12) / 0.03), 200, 1800), 0, 0.55), grains(0.75, 2600, 1500, 11000, lambda u: np.exp(-u * 5) + 0.12 * np.exp(-((u - 0.6) / 0.15) ** 2), 0.0012), 0.003, 0.16)
    keep('blast', outdoors(blast), 0.9)

# The club cutting the air. Loudness grows with roughly the cube of its speed and pitch rises with it.
x = t(0.95); hit = 0.27
speed = np.where(x < hit, (np.clip(x, 0, hit) / hit) ** 1.7, np.exp(-(x - hit) / 0.13)) * np.minimum(1, x / 0.03)
w = np.zeros(len(x)); raw = noise(0.95)
for lo, hi, a, b in [(140, 330, 0.0, 0.5), (300, 650, 0.25, 0.9), (600, 1250, 0.5, 1.4), (1200, 2600, 0.72, 1.6)]:
    w += band(raw, lo, hi) * np.clip((speed - a) / max(0.01, 1 - a), 0, 1) ** 1.4 * b
clips['whoosh'] = [(fade(w * speed ** 1.2 / np.abs(w * speed ** 1.2).max() * 0.55, 0.01, 0.2), 22050)]

# ------------------------------------------------------------- ball on ground
for v in range(4):
    j = R.uniform(0.93, 1.07)
    keep('green', add(thud(0.14, 165 * j, 92 * j, 0.026), grains(0.05, 60, 700, 3500, lambda u: np.exp(-u * 5)), 0, 0.10), 0.8, 22050)
    keep('turf', add(thud(0.15, 140 * j, 74 * j, 0.03), grains(0.12, 230, 900, 6500, lambda u: np.exp(-u * 4)), 0, 0.13), 0.8, 32000)
    keep('sand', add(thud(0.12, 110 * j, 60 * j, 0.024), grains(0.22, 900, 1500, 9500, lambda u: np.exp(-u * 5), 0.001), 0, 0.17), 0.7, 32000)
    leaves = grains(0.5, 520, 1600, 9500, lambda u: np.exp(-u * 5) * (0.5 + np.abs(np.sin(u * 23 + v))), 0.0022)
    keep('leaves', add(leaves, modes(0.08, [(520 * j, 0.03, 1), (1150 * j, 0.025, 0.6)]), 0.01, 0.25), 0.6, 32000)
keep('trunk', outdoors(add(modes(0.2, [(340, 0.07, 0.9), (610, 0.055, 1), (980, 0.04, 0.7), (1720, 0.025, 0.5), (2900, 0.015, 0.3)]), click(1, 700, 6000), 0, 0.8), 0.1), 0.95)
keep('pin', add(modes(0.7, [(620, 0.24, 0.5), (1480, 0.34, 0.6), (2650, 0.28, 0.5), (4320, 0.16, 0.35), (6400, 0.08, 0.2)]), click(0.8, 1500, 9000), 0, 0.7), 0.7)
cup, at, gap = np.zeros(10), 0.0, 0.105
for n in range(9):
    knock = add(modes(0.12, [(R.uniform(470, 540), 0.06, 0.9), (R.uniform(1150, 1290), 0.045, 0.8), (2380 * R.uniform(0.97, 1.03), 0.03, 0.4), (3900, 0.015, 0.2)]), click(0.6, 900, 6000), 0, 0.3)
    cup = add(cup, knock, at, 0.72 ** n * R.uniform(0.75, 1.1)); at += gap * R.uniform(0.8, 1.15); gap *= 0.76
keep('cup', cup, 0.8)

# ------------------------------------------------------------------ footsteps
# Built the way film sound is: real cloth pressed and dragged stands in for a shoe on grass. The heel presses,
# the sole rolls through, and longer grass or sand adds its own light brush on top. Nothing here is a tone.
foley = {n: recording(Path(sys.argv[1]) / f'sounds/foley/foley-{n}.flac') for n in ('fabric-touch', 'fabric-slide', 'paper-slide')}
foley = {n: x / np.abs(x).max() for n, x in foley.items()}
def drag(name, start, sec, k):
    """A piece from the middle of a dragging sound, played at speed `k`, swelling and dying away."""
    x = pitch(foley[name], k); i = int(start * len(x)); x = x[i:i + int(sec * SR)]; u = np.linspace(0, 1, len(x)); return x * np.sin(np.pi * u ** 0.7) ** 1.5
for v in range(8):
    k, roll = R.uniform(0.62, 0.8), R.uniform(0.075, 0.11)
    press = fade(band(pitch(foley['fabric-touch'], k), 70, 2600), 0.004, 0.06)
    sole = band(drag('fabric-slide', R.uniform(0.15, 0.4), R.uniform(0.13, 0.18), R.uniform(0.7, 0.95)), 180, 3800)
    step = add(press, sole, roll, R.uniform(0.7, 1.0))
    grass = lambda sec, lo, hi: band(drag('paper-slide', R.uniform(0.1, 0.4), sec, R.uniform(0.75, 1.1)), lo, hi)
    keep('step-turf', add(step, grass(0.15, 1500, 5200), 0.03, 0.16), 0.5, 32000)
    keep('step-rough', add(add(step, grass(0.22, 1100, 6000), 0.0, 0.5), grass(0.16, 1300, 6500), 0.15, 0.36), 0.5, 32000)
    keep('step-sand', add(add(step * 0.8, grains(0.26, 1100, 900, 5200, lambda u: np.sin(np.pi * u ** 0.6) ** 2, 0.0008), 0.01, 0.05), sole, roll * 1.3, 0.6), 0.5, 32000)

# ---------------------------------------------------------------------- birds
def voice(notes, breath=0.0, over=(1.0, 0.12, 0.03)):
    """Whistled notes: (start, length, [(place, frequency)...], level, flutter in Hz, flutter depth)."""
    end = max(s + l for s, l, *_ in notes) + 0.05; out = np.zeros(int(end * SR))
    for s, l, path, a, *f in notes:
        x = t(l); u = x / l; freq = np.interp(u, [p for p, _ in path], [q for _, q in path])
        k = np.ones(5) / 5; freq = np.convolve(np.pad(freq, 2, 'edge'), k, 'valid')
        if f: freq = freq * (1 + f[1] * np.sin(2 * np.pi * f[0] * x))
        ph = 2 * np.pi * np.cumsum(freq) / SR; env = np.sin(np.pi * np.clip(u, 0, 1)) ** 0.55 * (1 + 0.12 * band(R.standard_normal(len(x)), 0, 40))
        if f and f[1] > 0.05: env = env * (0.55 + 0.45 * np.sin(2 * np.pi * f[0] * x + 1))
        y = sum(o * np.sin(ph * (h + 1)) for h, o in enumerate(over)) * env
        if breath: y = y + band(R.standard_normal(len(x)), freq.mean() * 0.8, freq.mean() * 1.3) * env * breath
        i = int(s * SR); out[i:i + len(y)] += y * a
    return out
far = lambda x, dark, wet: band(outdoors(x, wet, 1.1, dark), 200, dark)
dove = lambda k: voice([(0, 0.42, [(0, 430 * k), (0.4, 455 * k), (0.62, 620 * k), (1, 470 * k)], 0.8), (0.62, 0.52, [(0, 480 * k), (0.2, 505 * k), (1, 470 * k)], 1), (1.42, 0.42, [(0, 465 * k), (1, 455 * k)], 0.8), (2.15, 0.45, [(0, 460 * k), (1, 445 * k)], 0.65)], 0.05, (1, 0.05, 0.02))
for k in (1.0, 0.95): keep('dove', far(dove(k), 1800, 0.35), 0.5, 11025)

# ------------------------------------------------------ long loops, compressed
def loop(sec, make):
    """Folds the tail over the start so the loop has no seam."""
    x = make(sec + 2); n, m = int(sec * SR), 2 * SR; k = np.linspace(0, 1, m) if x.ndim == 1 else np.linspace(0, 1, m)[None]
    y = x[..., :n].copy(); y[..., :m] = y[..., :m] * np.sqrt(k) + x[..., n:n + m] * np.sqrt(1 - k); return y
def drift(sec, lo, hi, period):
    n = int(sec / period) + 4; return np.interp(np.arange(int(sec * SR)) / SR, np.arange(n) * period, R.uniform(lo, hi, n))
def trees(sec):
    out = []
    shared = drift(sec, 0.35, 1, 2.6)
    for side in (0, 1):
        gust = 0.7 * shared + 0.3 * drift(sec, 0.2, 1, 1.4); low = band(noise(sec), 60, 260) * 0.55 * gust
        hiss = sum(band(noise(sec), a, b) * g * drift(sec, 0.45, 1, 0.33) for a, b, g in [(500, 1100, 0.45), (1100, 2400, 0.5), (2400, 5000, 0.42), (5000, 9000, 0.22)])
        out.append(low + hiss * gust ** 1.7)
    return np.array(out)
def tyres(sec): return band(noise(sec), 70, 420) * drift(sec, 0.7, 1, 0.12) + band(noise(sec), 900, 3800) * 0.35 * drift(sec, 0.4, 1, 0.07)
loops = {'wind': (loop(22, trees), 96), 'tyres': (loop(6, tyres), 64)}


kit = Path(sys.argv[1]) / 'sounds'
splash = recording(next(kit.rglob('props-splash.flac')))
keep('splash', outdoors(add(splash, band(noise(0.5) * np.exp(-t(0.5) / 0.1), 150, 900), 0.0, 0.25 * np.abs(splash).max()), 0.08), 0.85, 32000)
def songs(path, low, spans):
    """Cuts songs out of a field recording, without the rumble below the bird."""
    x = band(recording(path), low, None, 4)
    for a, b in spans: keep('bird', fade(x[int(a * SR):int(b * SR)], 0.25, 0.5), 0.5)
birds = Path(sys.argv[2])
songs(birds / 'robin.mp3', 1600, [(0.4, 4.1), (7.5, 14.3), (17.8, 24.0), (26.1, 34.8)])
songs(birds / 'blackbird.ogg', 900, [(4.0, 6.1)])
keep('seat', recording(next(kit.rglob('foley-fabric-slide.flac'))), 0.5, 32000)
keep('latch', recording(next(kit.rglob('mechanical-latch-light.flac'))), 0.45)

# ------------------------------------------------------------- crashing the cart
# Layers rather than one crash, so the game can mix them by how hard the cart hit and what it met.
wreck = {f.stem: recording(f) for f in sorted((Path(__file__).resolve().parent / 'recordings/crash').iterdir())}
def onset(x, first=0.12):
    """The recording from just before its first real sound."""
    return x[max(0, int(np.argmax(np.abs(x) > first * np.abs(x).max())) - 60):]
keep('shell', fade(outdoors(onset(wreck['impact-plastic'], 0.4)), 0, 0.15), 0.95, 32000)
keep('clank', fade(onset(wreck['impact-metal-clank']), 0, 0.1), 0.9, 32000)
keep('smash', fade(onset(wreck['impact-heavy-crunch']), 0, 0.3), 0.9, 32000)
keep('thump', fade(onset(wreck['thud-wood']), 0, 0.06), 0.95, 32000)
keep('thud', fade(onset(wreck['thud-grass']), 0, 0.1), 0.95, 32000)
keep('chirp', fade(onset(wreck['skid-concrete']), 0.005, 0.15), 0.8, 32000)
# Clubs knocking in the bag, at the moments when the wind on the microphone dropped.
# The loudest knocks are rounded off so the rattle around them is heard too.
bag = band(wreck['golf-bag'], 380, None, 4)
for x in [bag[int(at * SR):] for at in (0.9, 10.7, 13.4, 15.2, 19.2, 22.7)] + [band(wreck['golf-clubs-rattle'], 380, None, 4)]:
    x = onset(x[:int(1.2 * SR)], 0.2)[:int(0.95 * SR)]; keep('clubs', fade(np.tanh(6 * x / np.abs(x).max()), 0, 0.3), 0.8)
for name, kind in (('glass', 'glass'), ('fall', 'metal')):
    for stem, x in wreck.items():
        if stem.startswith(name): keep(kind, fade(onset(x), 0, 0.08), 0.8)
def steady(name, a, b, k=0.2):
    """The steady middle of a slide, evened out and folded into a loop, with a little extra of it at each end so the seam survives MP3."""
    x = band(wreck[name][int(a * SR):int(b * SR)], 60, None); level = np.sqrt(band(x ** 2, 0, 4).clip(1e-9)); x = x / (level + 0.3 * level.max())
    m = int(k * SR); n = len(x) - m; y = x[:n].copy(); u = np.linspace(0, 1, m); y[:m] = y[:m] * np.sqrt(u) + x[n:] * np.sqrt(1 - u)
    return y
slides = {'skid-road': steady('skid-pavement', 0.3, 1.2), 'skid-dirt': steady('skid-dirt', 2.3, 4.2), 'skid-grass': steady('skid-grass-layered', 0.7, 2.6), 'rustle': steady('grass-rustle-layer', 0.6, 2.65), 'scrape': steady('scrape-metal-concrete', 0.12, 0.95)}

# ------------------------------------------------------ the range's ball collectors
gather = {f.stem: recording(f) for f in sorted((Path(__file__).resolve().parent / 'recordings/collector').iterdir()) if f.suffix != '.md'}
def tight(x, floor=0.03):
    """Without the silence before and after."""
    loud = np.flatnonzero(np.abs(x) > floor * np.abs(x).max()); return x[max(0, loud[0] - 200):loud[-1] + SR // 20]
for n in (1, 2, 3): keep('cage', fade(onset(gather[f'cage-hit-0{n}'], 0.2)[:int(0.9 * SR)], 0, 0.25), 0.95, 32000)
keep('boom', fade(onset(gather['explosion']), 0, 0.4), 0.98)
# A few sharp cracks stand far above the rest of these two, so those are rounded off.
round_off = lambda x, k: np.tanh(k * x / np.abs(x).max())
keep('rubble', fade(round_off(tight(gather['debris'], 0.01), 6), 0.01, 0.3), 0.85)
keep('fire', fade(round_off(gather['fire'], 7), 0.4, 1.2), 0.7)
keep('horn', fade(tight(gather['horn']), 0.002, 0.03), 0.8, 32000)
# Voices are evened out, so that a mutter is heard as well as a shout.
for name, takes in (('hey', ('hey', 'ay')), ('rant', ('come-on', 'ugh', 'pfft'))):
    for n in takes: x = band(tight(gather[f'shout-{n}']), 90, None); keep(name, fade(round_off(x, 2), 0.004, 0.05), 0.85, 32000)

# ------------------------------------------------------------------ other golfers
voices = {f.stem: recording(f) for f in sorted((Path(__file__).resolve().parent / 'recordings/golfers').iterdir()) if f.suffix != '.md'}
for name, takes in (('ow', ('ow-01', 'ow-02', 'ow-03')), ('ow-woman', ('ow-04',)), ('thanks', ('thanks-01',)), ('thanks-woman', ('thanks-02',))):
    for n in takes: x = band(tight(voices[n]), 90, None); keep(name, fade(round_off(x, 2), 0.004, 0.05), 0.85, 32000)

def mp3(x, kbps):
    ch = 1 if x.ndim == 1 else 2
    out = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', str(ch), '-i', '-', '-c:a', 'libmp3lame', '-b:a', f'{kbps}k', '-f', 'mp3', '-'], input=(x if ch == 1 else x.T).astype(np.float32).tobytes(), capture_output=True, check=True).stdout
    return out + b'\0' * (len(out) % 2)
# Short sounds are plain samples so they start on time; long ones are MP3. A rate of 0 marks MP3.
blob, index = b'', {'clips': {}, 'loops': {}}
for name, takes in clips.items():
    index['clips'][name] = []
    for x, rate in takes:
        if name in ('bird', 'dove', 'clubs', 'glass', 'metal', 'boom', 'rubble', 'fire'):
            pack = mp3(x, 48 if name in ('bird', 'dove') else 80); index['clips'][name].append([len(blob), len(pack), 0]); blob += pack; continue
        if rate != SR:
            x = band(x, 0, rate * 0.46, 6); x = np.interp(np.arange(int(len(x) * rate / SR)) * SR / rate, np.arange(len(x)), x)
        pcm = np.int16(np.clip(x, -1, 1) * 32000).tobytes(); index['clips'][name].append([len(blob), len(pcm) // 2, rate]); blob += pcm
for name, (x, kbps) in loops.items():
    pack = mp3(x / np.abs(x).max() * 0.8, kbps); index['loops'][name] = [len(blob), len(pack), x.shape[-1] / SR]; blob += pack
for name, x in slides.items():
    x = x / np.abs(x).max() * 0.8; pack = mp3(np.concatenate([x[-SR // 5:], x, x[:SR // 5]]), 80); index['loops'][name] = [len(blob), len(pack), len(x) / SR]; blob += pack
(OUT / 'sounds.json').write_text(json.dumps(index, separators=(',', ':')))
(OUT / 'sounds.b64.txt').write_text(base64.b64encode(blob).decode())
print({k: len(v) for k, v in clips.items()}, len(blob))
if len(sys.argv) > 3:
    import wave
    for name, takes in clips.items():
        with wave.open(f'{sys.argv[3]}/{name}.wav', 'wb') as f: f.setnchannels(1); f.setsampwidth(2); f.setframerate(SR); f.writeframes(np.int16(np.concatenate([np.pad(x, (0, SR // 4)) for x, _ in takes]) * 32000).tobytes())
