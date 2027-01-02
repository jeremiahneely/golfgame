#!/usr/bin/env python3
"""Works out what weather each place really gets, hour by hour, and where its wind comes from, as src/course/climate.json.

Reads hourly records of the nearest weather station from NOAA's Integrated Surface Database (public domain, on Amazon's open data
service). Only hours when people would be playing count: daylight, in the months the course is drawn in. Snow and frost are the exception:
a course offers them if they come there in any month, but their share is still that of the playing months, so the forecast seldom brings them.

For each place: how much warmer and windier each hour is than the day as a whole, and for each kind of weather its share of the hours in each
part of the day, the winds before and after noon, and the usual run of wind and temperature.

  python3 tools/climate.py [cache folder]
"""
import collections, csv, datetime as dt, json, multiprocessing, os, re, sys, urllib.error, urllib.request

YEARS = range(2018, 2024)
# id: station (a second one is asked about the sky where the first has nobody or nothing to see it), hours ahead of UTC, months, hours of the day by the sun
DAY = (6, 19); ALL = range(1, 13)
PLACES = {
    'albuquerque': ('72365023050', -7, range(3, 12), DAY),
    # The three courses played while the Balloon Fiesta is on, and the one played at sunrise from its field.
    'fiesta': ('72365023050', -7, (10,), DAY),
    'launch': ('72365023050', -7, (10,), (6, 9)),
    'santa-fe': ('72365623049', -7, range(4, 11), DAY),
    'scottsdale': ('72278903192', -7, ALL, DAY),
    'las-vegas': ('72386023169', -8, ALL, DAY),
    'tulsa': ('72356453908', -6, range(4, 11), DAY),
    'tulsa-night': ('72356453908', -6, range(4, 11), (20, 23)),
    'las-vegas-night': ('72386023169', -8, ALL, (18, 22)),
    'wichita': ('72450003928', -6, range(4, 11), DAY),
    'hutchinson': ('72450613986', -6, range(4, 11), DAY),
    'san-antonio': ('72253012921', -6, ALL, DAY),
    'hammond': ('72533704807 72534014819', -6, range(4, 12), DAY),
    'carroll': ('72546804910', -6, range(5, 11), DAY),
    'cincinnati': ('72429793812', -5, range(4, 11), DAY),
    'augusta': ('72218003820', -5, (3, 4, 5), DAY),
    'pinehurst': ('72314303720', -5, range(3, 12), DAY),
    'ponte-vedra': ('72206603853', -5, ALL, DAY),
    'southampton': ('74486514719', -5, range(5, 11), DAY),
    'pittsburgh': ('72520514762', -5, range(4, 12), DAY),
    'farmingdale': ('74486454787', -5, range(4, 12), DAY),
    'mamaroneck': ('72503794745', -5, range(4, 12), DAY),
    'monterey': ('72491523259', -8, ALL, DAY),
    'bandon': ('72691724284', -8, ALL, DAY),
    'st-andrews': ('03171099999 03163499999', 0, range(4, 11), DAY),
    'portrush': ('03908499999', 0, range(4, 11), DAY),
    'newcastle': ('03924099999 03917099999', 0, range(4, 11), DAY),
    'sunningdale': ('03772099999', 0, range(4, 11), DAY),
    'lofoten': ('01141099999 01161099999', 1, range(5, 10), DAY),
    'heimaey': ('04146099999 04048099999', -1, range(5, 10), DAY),
    'crans-montana': ('06724099999 06720099999', 1, range(6, 11), DAY),
    'izu': ('47668099999 47735099999', 9, ALL, DAY),
    # An island that does not exist, with the weather of Santa Maria, the nearest of the Azores in latitude.
    'mid-atlantic': ('08515099999', -1, ALL, DAY),
    'hawkes-bay': ('93373099999 93292099999', 12, (10, 11, 12, 1, 2, 3, 4), DAY),
}
# How often a kind has to come up, among all the hours it could be played in, before a course offers it: a day or two a season.
LEAST = 0.002
# Courses that are only ever seen in one season, and the balloons' own two weeks.
SEASONAL = ('fiesta', 'launch', 'augusta'); FORTNIGHT = ('fiesta', 'launch')
# Kinds that count wherever they turn up in the year.
WINTRY = ('snow', 'frost')
# The parts of the day that a round can start in, by the hour each begins.
PARTS = (5, 8, 11, 14, 17)
MPH = 2.23694
# New Zealand's stations do not report the sky. Napier gets about 2,200 hours of sun a year, half of its daylight (NIWA), so its dry hours are shared out that way.
UNSEEN = {'hawkes-bay': [0] * 45 + [5] * 30 + [8] * 25}

def rows(station, year, cache):
    path = os.path.join(cache, f'{station}-{year}.csv')
    if not os.path.exists(path):
        try: urllib.request.urlretrieve(f'https://noaa-global-hourly-pds.s3.amazonaws.com/{year}/{station}.csv', path)
        except urllib.error.HTTPError: open(path, 'w').close()
    with open(path, newline='') as f: yield from csv.DictReader(f)

def number(field, missing, scale=10):
    v, q = field.split(',')[:2]
    return None if v.lstrip('+-') == missing or q in '237' else int(v) / scale

def eighths(r):
    """How much of the sky is covered, in eighths."""
    best = None
    for k in ('GF1', 'GA1', 'GA2', 'GA3', 'GA4'):
        v = (r.get(k) or '').split(',')[0]
        if v.isdigit() and int(v) <= 9: best = max(best or 0, min(8, int(v)))
    for k in ('GD1', 'GD2', 'GD3'):
        v = (r.get(k) or '').split(',')[0]
        if v.isdigit() and int(v) <= 4: best = max(best or 0, (0, 1, 4, 6, 8)[int(v)])
    if best is None and r['CIG'][:5] != '99999': best = 0 if int(r['CIG'][:5]) >= 22000 else 7
    return best

def falling(r):
    """Millimetres of rain an hour, and whether the observer or the machine called it rain, drizzle, thunder or dust."""
    mm = 0.0
    for k in ('AA1', 'AA2', 'AA3'):
        p = (r.get(k) or '').split(',')
        if len(p) > 3 and p[0].isdigit() and 0 < int(p[0]) <= 1 and p[1] != '9999' and p[3] not in '237': mm = max(mm, int(p[1]) / 10)
    codes = [int(v) for k in ('MW1', 'MW2', 'MW3', 'AW1', 'AW2', 'AW3') if (v := (r.get(k) or '').split(',')[0]).isdigit()]
    manual = [int(v) for k in ('MW1', 'MW2', 'MW3') if (v := (r.get(k) or '').split(',')[0]).isdigit()]
    said = r.get('REM') or ''; metar = said.split('RMK')[0] if 'MET' in said or 'METAR' in said else ''
    wet = any(50 <= c < 70 or 80 <= c < 85 for c in codes) or bool(re.search(r'\s[-+]?(?:VC)?(?:TS|SH)?(?:RA|DZ)', metar))
    # Where nobody measures it by the hour, the words tell a steady rain from a light one.
    if wet and not mm and (any(c in (62, 63, 64, 65, 81, 82, 84) for c in codes) or re.search(r'\s\+?(?:SH)?RA', metar)): mm = 1.0
    thunder = any(c in (17, 29) or 90 <= c for c in codes) or 'TS' in metar
    snow = any(70 <= c < 80 or c in (85, 86, 87, 88) for c in codes) or bool(re.search(r'\s[-+]?SN', metar))
    dust = bool(re.search(r'\s(?:BL|VCBL)?(?:DU|SA)\s|\s\+?[DS]S\s', metar)) or any(6 <= c <= 9 or 30 <= c <= 35 for c in manual)
    return mm, wet, thunder, snow, dust

def kind(hour, mph, f, cover, metres, mm, wet, thunder, snow, dust):
    """One of the kinds of src/course/weather.ts, or None when nobody would be out."""
    if thunder or mph > 42: return None
    # Machines in the mountains measure what falls without saying what it is.
    if snow or ((wet or mm >= 0.2) and f <= 33): return 'snow'
    if wet or mm >= 0.2:
        if mm > 7: return None
        return 'storm' if mph >= 22 else 'rain' if mm >= 0.7 else 'drizzle'
    if metres is not None and metres < 5000: return 'dust' if dust else 'storm' if mph >= 22 else 'fog'
    if dust and mph >= 15: return 'dust'
    if f <= 36 and hour <= 10 and mph < 10 and (cover or 0) < 7: return 'frost'
    if mph >= 18: return 'windy'
    if f >= 95: return 'hot'
    if f <= 43: return 'cold'
    if cover is None: return None
    return 'overcast' if cover >= 7 else 'cloudy' if cover >= 3 else 'sunny'

def quantiles(v, at):
    v = sorted(v); return [round(v[min(len(v) - 1, int(len(v) * q))]) for q in at]

def look(r):
    v = r['VIS'].split(',')[0]; return eighths(r), None if v == '999999' else int(v)

def measure(name, cache):
    stations, ahead, months, (first, last) = PLACES[name]; station, *other = stations.split(); found = collections.defaultdict(list); hours = lost = mornings = 0; wintry = collections.defaultdict(list); each = collections.defaultdict(list); year_round = 0; seen = set()
    for year in YEARS:
        sky = {}
        for s in other:
            for r in rows(s, year, cache):
                seen_from = look(r)
                if seen_from[0] is not None: sky[r['DATE'][:13]] = (*seen_from, falling(r))
        for r in rows(station, year, cache):
            t = dt.datetime.fromisoformat(r['DATE']) + dt.timedelta(hours=ahead); hour = (t + dt.timedelta(minutes=30)).replace(minute=0, second=0)
            if (t.month not in months and name in SEASONAL) or (name in FORTNIGHT and t.day > 15) or not first <= hour.hour <= last or r['REPORT_TYPE'].strip() in ('SOD', 'SOM') or hour in seen: continue
            w = r['WND'].split(','); f = number(r['TMP'], '9999')
            if w[3] == '9999' or w[4] in '237' or f is None: continue
            seen.add(hour); year_round += 1; mornings += hour.hour <= 10; mph = int(w[3]) / 10 * MPH; f = f * 1.8 + 32; bearing = int(w[0]) % 360 if w[0] != '999' else None
            cover, metres = look(r); there = sky.get(r['DATE'][:13], (None, None, None)); fell = falling(r)
            if there[2] and not (fell[0] or fell[1]): fell = there[2]
            if name in UNSEEN and cover is None and there[0] is None: cover = UNSEEN[name][year_round * 7919 % 100]
            k = kind(hour.hour, mph, f, there[0] if cover is None else cover, there[1] if metres is None else metres, *fell)
            if k in WINTRY: wintry[k].append((bearing, mph, f, hour.hour))
            if t.month not in months: continue
            hours += 1; each[hour.hour].append((mph, f))
            if k is None: lost += 1; continue
            found[k].append((bearing, mph, f, hour.hour))
    mean = lambda v: sum(v) / len(v)
    day_mph, day_f = mean([m for h in each for m, _ in each[h]]), mean([mean([f for _, f in each[h]]) for h in each])
    warmer = {h: mean([f for _, f in v]) - day_f for h, v in each.items()}; windier = {h: mean([m for m, _ in v]) / day_mph for h, v in each.items()}
    total = sum(map(len, found.values())); part = lambda h: sum(h >= p for p in PARTS) - 1; whole = collections.Counter(part(h) for v in found.values() for *_, h in v)
    shares = {k: [collections.Counter(part(h) for *_, h in v)[i] / whole[i] if whole[i] else 0 for i in range(len(PARTS))] for k, v in found.items()}; often = {k: len(v) / total for k, v in found.items()}
    kinds = {k: v for k, v in found.items() if k not in WINTRY and often[k] >= LEAST}
    for k, v in wintry.items():
        if name not in SEASONAL and len(v) / (mornings if k == 'frost' else year_round) >= LEAST: kinds[k] = v
    def rose(v):
        out = [0.0] * 16
        for b, mph, *_ in v:
            # A breeze too light to feel says little about where the wind comes from.
            if b is not None and mph >= 3: out[round(b / 22.5) % 16] += mph
        top = max(out); return ''.join(str(round(9 * x / top)) for x in out) if top else ''
    out = {}
    for k, v in sorted(kinds.items(), key=lambda kv: -often.get(kv[0], 0)):
        am, pm = [x for x in v if x[3] < 12], [x for x in v if x[3] >= 12]; few = len(am) < 12 or len(pm) < 12; am, pm = (v, v) if few else (am, pm)
        out[k] = {'share': [round(x, 4) for x in shares.get(k, [0] * len(PARTS))], 'am': rose(am) or rose(v), **({} if few else {'pm': rose(pm)}),
            'mph': quantiles([m for _, m, *_ in v], (0.1, 0.5, 0.9)), 'f': quantiles([f - warmer.get(h, 0) for *_, f, h in v], (0.1, 0.9))}
    print(f'{name:14} {hours:6} hours, {lost} unplayable or unclear:', ' '.join(f'{k} {often.get(k, 0):.1%}' for k in out), '| left out:', ' '.join(f'{k} {len(v)}' for k, v in found.items() if k not in out), flush=True)
    span = range(DAY[0], DAY[1] + 1)
    return {'warmer': [round(warmer.get(h, 0)) for h in span], 'windier': [round(windier.get(h, 1), 2) for h in span], 'kinds': out}

if __name__ == '__main__':
    cache = sys.argv[1] if len(sys.argv) > 1 else '/tmp/golf-climate'; os.makedirs(cache, exist_ok=True)
    with multiprocessing.Pool() as pool: data = dict(zip(PLACES, pool.starmap(measure, [(name, cache) for name in PLACES])))
    here = os.path.join(os.path.dirname(__file__), '..', 'src', 'course', 'climate.json')
    def place(d): return f'{{ "warmer": {json.dumps(d["warmer"])}, "windier": {json.dumps(d["windier"])}, "kinds": {{\n' + ',\n'.join(f'    {json.dumps(k)}: {json.dumps(v)}' for k, v in d['kinds'].items()) + '\n  } }'
    with open(here, 'w') as f: f.write('{\n' + ',\n'.join(f'  {json.dumps(k)}: {place(d)}' for k, d in data.items()) + '\n}\n')
