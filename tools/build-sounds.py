"""Builds public/assets/sounds.json and sounds.b64.txt.

Impacts, footsteps, wind and birds are modelled here: struck parts ring at the frequencies their size and
material give, turf and sand are thousands of tiny grains, and the club's whoosh follows its real speed.
The splash and the seat are recordings from Wyzowl's SFX Kit (CC0), from the npm package @fastmotion/sfx.

    python3 tools/build-sounds.py <unpacked @fastmotion/sfx package>        needs numpy, scipy and ffmpeg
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
for v in range(4):
    j = lambda f: f * R.uniform(0.975, 1.025)
    ball = modes(0.05, [(j(1150), 0.018, 0.5), (j(2300), 0.012, 0.35)])
    turf = add(thud(0.16, 150, 72, 0.034), grains(0.13, 260, 900, 6500, lambda u: np.exp(-u * 5)), 0.004, 0.13)
    iron = modes(0.16, [(j(2750), 0.05, 0.5), (j(3900), 0.045, 0.75), (j(5350), 0.035, 0.6), (j(7100), 0.026, 0.4), (j(9300), 0.018, 0.25)], 0.00015)
    keep('iron', outdoors(add(add(add(iron, click(0.9, 1500, 11000), 0, 1.5), ball, 0, 1.0), turf, 0.0015, 0.95)), 0.92)
    soft = modes(0.1, [(j(2100), 0.035, 0.45), (j(3300), 0.03, 0.5), (j(4700), 0.02, 0.3)], 0.0002)
    brush = add(thud(0.2, 130, 62, 0.045), grains(0.22, 560, 700, 6000, lambda u: np.exp(-u * 3.5)), 0.0, 0.17)
    keep('wedge', outdoors(add(add(add(soft, click(1.1, 1000, 8000), 0, 0.9), ball, 0, 0.8), brush, 0.001, 1.1)), 0.8)
    wood = modes(0.32, [(j(2950), 0.13, 0.35), (j(3650), 0.17, 0.9), (j(4480), 0.12, 0.7), (j(5900), 0.08, 0.4), (j(7600), 0.05, 0.25), (j(980), 0.05, 0.4)], 0.00012)
    keep('driver', outdoors(add(add(add(wood, click(0.8, 1800, 12000), 0, 2.2), ball, 0, 1.4), thud(0.09, 190, 110, 0.018), 0, 0.7), 0.075), 0.98)
    fair = modes(0.2, [(j(2300), 0.07, 0.5), (j(3150), 0.08, 0.75), (j(4300), 0.06, 0.5), (j(6100), 0.035, 0.3)], 0.00015)
    keep('wood', outdoors(add(add(add(fair, click(0.9, 1500, 10000), 0, 1.7), ball, 0, 1.2), turf, 0.001, 0.6), 0.06), 0.95)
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
heel_toe = lambda u: np.exp(-((u - 0.12) / 0.07) ** 2) + 0.75 * np.exp(-((u - 0.62) / 0.13) ** 2) + 0.12
for v in range(6):
    n = R.uniform(0.9, 1.1)
    keep('step-turf', add(grains(0.24 * n, 170, 900, 5200, heel_toe, 0.0028), thud(0.09, 95, 58, 0.02), 0.012, 1.5), 0.5, 22050)
    keep('step-rough', add(grains(0.3 * n, 460, 1300, 8800, heel_toe, 0.003), thud(0.09, 90, 55, 0.02), 0.014, 1.3), 0.6, 32000)
    keep('step-sand', add(grains(0.32 * n, 1500, 1400, 8500, lambda u: heel_toe(u) + 0.25, 0.0009), thud(0.1, 80, 50, 0.022), 0.015, 1.4), 0.55, 32000)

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
def finch():
    notes, at = [], 0.0
    for n in range(int(R.integers(13, 20))):
        f = R.uniform(2300, 4300); l = R.uniform(0.05, 0.12); notes.append((at, l, [(0, f), (0.5, f * R.uniform(0.8, 1.3)), (1, f * R.uniform(0.75, 1.15))], R.uniform(0.5, 1))); at += l + R.uniform(0.012, 0.05)
    return voice(notes + [(at, 0.3, [(0, 2500), (1, 3900)], 0.7, 95, 0.09)], 0, (1, 0.2, 0.05))
def robin():
    notes, at = [], 0.0
    for p in range(5):
        for n in range(3):
            f = R.uniform(1950, 2900); l = R.uniform(0.09, 0.15); notes.append((at, l, [(0, f), (0.45, f * R.uniform(1.05, 1.3)), (1, f * R.uniform(0.8, 1))], R.uniform(0.7, 1))); at += l + 0.02
        at += R.uniform(0.28, 0.42)
    return voice(notes, 0, (1, 0.07, 0.02))
meadowlark = lambda k: voice([(0, 0.24, [(0, 2050 * k), (1, 1980 * k)], 0.8), (0.3, 0.2, [(0, 2650 * k), (1, 2560 * k)], 0.9), (0.56, 0.16, [(0, 1900 * k), (1, 2150 * k)], 0.8), (0.75, 0.09, [(0, 3100 * k), (1, 2300 * k)], 1), (0.85, 0.1, [(0, 2100 * k), (1, 3000 * k)], 1), (0.96, 0.1, [(0, 2900 * k), (1, 1900 * k)], 1), (1.08, 0.24, [(0, 2350 * k), (1, 1750 * k)], 0.9, 42, 0.05)], 0, (1, 0.16, 0.05))
blackbird = lambda: voice([(0, 0.08, [(0, 1700), (1, 2000)], 0.7), (0.12, 0.11, [(0, 2900), (1, 2700)], 0.7), (0.26, 0.85, [(0, 3300), (0.2, 3700), (1, 3450)], 1, 62, 0.13)], 0, (1, 0.35, 0.15))
sparrow = lambda: voice([(0.04 + n * 0.36 + R.uniform(-0.03, 0.03), 0.09, [(0, 3300), (0.4, 4300), (1, 2900)], R.uniform(0.6, 1)) for n in range(5)], 0, (1, 0.4, 0.2))
for k in (1.0, 0.95): keep('dove', far(dove(k), 1800, 0.35), 0.5, 11025)
for f in (finch, finch, robin, robin, blackbird, sparrow): keep('bird', far(f(), 7500, 0.3), 0.5, 22050)
for k in (1.0, 1.08): keep('bird', far(meadowlark(k), 6500, 0.35), 0.5, 22050)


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


def recording(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).astype(float)
kit = Path(sys.argv[1]) / 'sounds'
splash = recording(next(kit.rglob('props-splash.flac')))
keep('splash', outdoors(add(splash, band(noise(0.5) * np.exp(-t(0.5) / 0.1), 150, 900), 0.0, 0.25 * np.abs(splash).max()), 0.08), 0.85, 32000)
keep('seat', recording(next(kit.rglob('foley-fabric-slide.flac'))), 0.5, 32000)
keep('latch', recording(next(kit.rglob('mechanical-latch-light.flac'))), 0.45)

def mp3(x, kbps):
    ch = 1 if x.ndim == 1 else 2
    out = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', str(ch), '-i', '-', '-c:a', 'libmp3lame', '-b:a', f'{kbps}k', '-f', 'mp3', '-'], input=(x if ch == 1 else x.T).astype(np.float32).tobytes(), capture_output=True, check=True).stdout
    return out + b'\0' * (len(out) % 2)
# Short sounds are plain samples so they start on time; long ones are MP3. A rate of 0 marks MP3.
blob, index = b'', {'clips': {}, 'loops': {}}
for name, takes in clips.items():
    index['clips'][name] = []
    for x, rate in takes:
        if name in ('bird', 'dove'):
            pack = mp3(x, 48); index['clips'][name].append([len(blob), len(pack), 0]); blob += pack; continue
        if rate != SR:
            x = band(x, 0, rate * 0.46, 6); x = np.interp(np.arange(int(len(x) * rate / SR)) * SR / rate, np.arange(len(x)), x)
        pcm = np.int16(np.clip(x, -1, 1) * 32000).tobytes(); index['clips'][name].append([len(blob), len(pcm) // 2, rate]); blob += pcm
for name, (x, kbps) in loops.items():
    pack = mp3(x / np.abs(x).max() * 0.8, kbps); index['loops'][name] = [len(blob), len(pack), x.shape[-1] / SR]; blob += pack
(OUT / 'sounds.json').write_text(json.dumps(index, separators=(',', ':')))
(OUT / 'sounds.b64.txt').write_text(base64.b64encode(blob).decode())
print({k: len(v) for k, v in clips.items()}, len(blob))
if len(sys.argv) > 2:
    import wave
    for name, takes in clips.items():
        with wave.open(f'{sys.argv[2]}/{name}.wav', 'wb') as f: f.setnchannels(1); f.setsampwidth(2); f.setframerate(SR); f.writeframes(np.int16(np.concatenate([np.pad(x, (0, SR // 4)) for x, _ in takes]) * 32000).tobytes())
