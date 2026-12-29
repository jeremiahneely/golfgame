import { allowanceTotal, careerCash, dollars, eventAllowance, entryFeeTotal, performanceAllowance, MAX_UPGRADE, purchaseUpgrade, UPGRADE_CATALOG, upgradeCost, upgradeLevel, type UpgradeId } from '../tour/careerSpending';
import { CARDS } from '../course/catalogue';
import { PLAYERS, handicap, playerBy } from '../physics/player';
import type { Options } from '../game/options';
import { MODES, LEVELS, REGIONS, START_REGIONS, MUNI_WINS_REQUIRED, municipalWins, MAJORS, careerStats, currentEvent, eligibility, enterCareer, newCareer, nextCareerLevel, nextCareerSeason,
  simulateCareer, simulateCareerRound, skipCareer, standings, withdrawCareer, careerTournament } from '../tour/career';
import { loadCareer, saveCareer, type CareerMode, type StartRegion, type Career, type CareerResult } from '../tour/careerState';
import type { Tour } from '../tour/tournament';
import { box, buttons, el, segment } from './parts';
import { portrait, thumb } from './pictures';

const courseName = (id: string) => CARDS.find((c) => c.id === id)?.name ?? id;
const money = (n: number) => '$' + Math.round(n).toLocaleString('en-US');
const signed = (n: number | null) => n === null ? '–' : n === 0 ? 'E' : n > 0 ? '+' + n : String(n);
const status = (r: CareerResult) => ({ played: r.place === 1 ? 'Won' : 'Finished', simulated: r.place === 1 ? 'Won · Sim' : 'Simulated', cut: 'Missed cut', withdrawn: 'Withdrawn', skipped: 'Skipped' }[r.status]);
const metric = (name: string, value: string) => box('career-metric', el('strong', value), el('span', name));
const table = (head: string[], rows: string[][]) => {
  const t = el('table', '', 'career-table'), h = el('tr'); head.forEach((v) => h.append(el('th', v))); t.append(h);
  for (const row of rows) { const tr = el('tr'); row.forEach((v) => tr.append(el('td', v))); t.append(tr); }
  return t;
};
function selectRow<T extends string>(label: string, value: T, options: readonly (readonly [T, string])[], selected: (v: T) => void) {
  const field = el('label', '', 'career-field'), select = el('select'); field.append(el('span', label), select);
  options.forEach(([v, name]) => { const opt = el('option', name); opt.value = v; select.append(opt); }); select.value = value;
  select.setAttribute('aria-label', label); select.onchange = () => selected(select.value as T); return field;
}

export class CareerMenu {
  private tab: 'calendar' | 'rankings' | 'history' | 'development' = 'calendar';
  private setup = false;
  private mode: CareerMode = 'majors';
  private name = '';
  private player: string;
  private region: StartRegion | '' = '';
  private rounds: 1 | 2 | 4 = 1;
  private error = '';
  constructor(private readonly options: Options, private readonly launch: (t: Tour) => void, private readonly redraw: () => void) { this.player = playerBy(options.player).id; }
  private done(ok: boolean) { this.error = ok ? '' : 'Career could not be saved on this device. Check browser storage and try again.'; this.redraw(); }
  render(): Node[] {
    const c = loadCareer(); return !c || this.setup ? this.create(c) : this.dashboard(c);
  }
  private create(previous: Career | null): Node[] {
    const forms = [
      ['full', 'Full Career', 'Choose New Mexico or the Great Plains. Win local muni tournaments, then qualify for the pro circuit.'],
      ['tour', 'Tour Career', 'Start on tour. Twelve tournaments each year, including all four majors.'],
      ['majors', 'Majors Career', 'Four championships each season. Chase the career Grand Slam.'],
    ] as const;
    const cards = box('career-modes', ...forms.map(([id, label, detail]) => {
      const b = el('button', '', 'career-mode'); b.setAttribute('aria-pressed', String(this.mode === id));
      b.append(el('span', id === 'majors' ? '4 majors' : id === 'tour' ? '12 events' : '32 weeks', 'career-number'), el('strong', label), el('small', detail));
      b.onclick = () => { this.mode = id; this.redraw(); }; return b;
    }));
    const name = el('input'); name.type = 'text'; name.maxLength = 32; name.placeholder = this.options.name || playerBy(this.player).name; name.value = this.name;
    name.setAttribute('aria-label', 'Career golfer name'); name.oninput = () => this.name = name.value;
    const form = box('career-panel career-form', el('h2', 'Create your career'), cards, box('career-form-grid',
      box('career-field', el('span', 'Name'), name), selectRow('Golfer', this.player, PLAYERS.map((p) => [p.id, `${p.name} · ${handicap(p.hcp)}`] as const), (v) => { this.player = v; }),
      ...(this.mode === 'full' ? [selectRow<StartRegion | ''>('Starting region', this.region, [['', 'Choose your starting region'], ...Object.entries(START_REGIONS) as [StartRegion, string][]], (v) => { this.region = v; this.redraw(); })] : []),
      segment('Rounds per event', [['1', 'One'], ['2', 'Two'], ['4', 'Full']] as const, String(this.rounds), (v) => { this.rounds = Number(v) as 1 | 2 | 4; })),
      ...(this.mode === 'full' ? [el('p', 'Win at two different municipal golf facilities to unlock qualifying school. Finish in its top 10 to earn a spot on the developmental tour. Wins carry over between seasons.')] : []),
      el('p', 'All events start level. Rivals have their own skills, with no automatic matching to your handicap. You can simulate or skip an event rather than play it.'),
      ...(this.error ? [el('p', this.error, 'bad')] : []),
      buttons([{ label: 'Begin career', go: true, act: () => {
        if (this.mode === 'full' && !this.region) return;
        if (previous && !window.confirm('Replace your current career and all its results?')) return;
        const career = newCareer({ mode: this.mode, region: this.region || 'southwest', rounds: this.rounds, player: this.player, name: this.name || this.options.name }, (Math.random() * 2 ** 32) >>> 0);
        const ok = saveCareer(career); if (ok) { this.setup = false; this.tab = 'calendar'; } this.done(ok);
      } }, ...(previous ? [{ label: 'Keep current career', act: () => { this.setup = false; this.redraw(); } }] : [])]));
    if (this.mode === 'full' && !this.region) form.querySelector<HTMLButtonElement>('button.go')!.disabled = true;
    return [form];
  }
  private dashboard(c: Career): Node[] {
    const e = currentEvent(c), s = careerStats(c), rank = standings(c).find((r) => r.id === -1)!, world = standings(c, true).find((r) => r.id === -1)!;
    const identity = box('career-identity', portrait(c.player, true), box('career-id-copy', el('p', MODES[c.mode], 'career-kicker'), el('h2', c.name), el('p', `${LEVELS[c.level]}${c.mode === 'full' ? ' · ' + REGIONS[c.region] : ''} · Season ${c.season} · ${handicap(playerBy(c.player).hcp)} handicap`)));
    const last = c.history.at(-1), reward = last ? performanceAllowance(last) : 0;
    const top = box('career-panel career-overview', identity, box('career-metrics', metric('Season rank', rank.points ? '#' + rank.rank : '–'), metric('Career wins', String(s.wins)), metric('Discretionary budget', dollars(s.cashCents)), metric('World rank', world.points ? '#' + world.rank : '–')), ...(last && last.status !== 'skipped' ? [el('p', `Last event: +${dollars(reward)} discretionary reward${last.entryFeeCents ? ` · ${dollars(last.entryFeeCents)} entry fee` : ''}`)] : []), ...(s.cashCents < 0 ? [el('p', 'Your budget is in debt. Finish events to earn funds; entry is still allowed.', 'career-lock')] : []));
    const ladder = c.mode === 'full' && c.level === 'amateur' && c.region !== 'international';
    const wins = municipalWins(c);
    const progress = ladder ? box('career-panel career-section', el('h2', 'Local municipal circuit'),
      el('p', wins >= MUNI_WINS_REQUIRED ? 'Qualifying school unlocked. Finish in the top 10 to earn your developmental tour card.' :
        `${wins}/${MUNI_WINS_REQUIRED} municipal facilities won. Win at ${MUNI_WINS_REQUIRED} different municipal facilities to unlock qualifying school.`),
      el('p', 'Local wins carry forward between seasons. Ranking points alone do not earn a tour card.', 'small')) : null;
    let hero: HTMLElement;
    if (e) {
      const reason = c.active ? null : eligibility(c, e), t = c.active ?? careerTournament(c, e), fee = t.career?.entryFeeCents ?? 0;
      const action = () => { const entry = enterCareer(c); if (entry) this.launch(entry); else this.done(false); };
      const choices = c.active ? [
        { label: 'Resume tournament', go: true, act: action },
        ...(!c.active.extra ? [{ label: 'Simulate remaining round', act: () => this.done(simulateCareerRound(c)) }] : []),
        { label: 'Withdraw', act: () => { if (window.confirm('Withdraw from this tournament? It cannot be replayed this season.')) this.done(withdrawCareer(c)); } },
      ] : [
        ...(!reason ? [{ label: 'Enter tournament', go: true, act: action }, { label: 'Simulate event', act: () => this.done(simulateCareer(c)) }] : []),
        { label: 'Skip event', act: () => this.done(skipCareer(c)) },
      ];
      const copy = box('career-next-copy', el('p', `Week ${e.week} of 32 · Event ${c.cursor + 1} of ${c.schedule.length}`, 'career-kicker'), el('h2', e.name),
        el('p', `${courseName(e.course)} · ${t.career!.event.rounds} ${t.career!.event.rounds === 1 ? 'round' : 'rounds'} · ${t.career!.event.field + 1} golfers`),
        ...(t.career?.event.setup === 'open' ? [el('p', 'Open championship setup · heavy rough · greens running 13.2–15.5', 'career-lock')] : []),
        ...(e.purse ? [el('p', `${money(e.purse)} purse`)] : []),
        el('p', fee ? `${c.active ? 'Entry fee paid' : 'Entry fee'}: ${dollars(fee)} from discretionary funds` : 'Free entry'),
        ...(!c.active && fee > s.cashCents && fee > 0 ? [el('p', 'Entering or simulating will put your budget in debt.', 'career-lock')] : []),
        ...(c.active ? [el('p', c.active.extra ? 'In a playoff' : `Round ${t.day + 1}, ${t.round?.scores.length ?? 0} holes completed`)] : []),
        ...(reason ? [el('p', reason, 'career-lock')] : []), buttons(choices));
      hero = box('career-panel career-next', thumb(e.course), copy);
    } else {
      const next = nextCareerLevel(c);
      hero = box('career-panel career-next-copy', el('p', 'Season complete', 'career-kicker'), el('h2', next !== c.level ? `Promoted: ${LEVELS[next]}` : 'Your next season awaits'),
        el('p', `Season rank ${rank.points ? '#' + rank.rank : 'unranked'} · ${rank.points.toLocaleString()} points. ${next !== c.level ? 'You earned your tour card.' : 'Your record, earnings and rivals carry forward.'}`),
        buttons([{ label: `Start season ${c.season + 1}`, go: true, act: () => { this.tab = 'calendar'; this.done(nextCareerSeason(c)); } }]));
    }
    const tabs = segment('Career', [['calendar', 'Calendar'], ['rankings', 'Rankings'], ['development', 'Upgrades'], ['history', 'Career record']] as const, this.tab, (v) => { this.tab = v; this.redraw(); }); tabs.classList.add('tabs', 'career-tabs');
    const list = this.tab === 'calendar' ? this.calendar(c) : this.tab === 'rankings' ? this.ranking(c) : this.tab === 'development' ? this.development(c) : this.history(c);
    return [top, ...(progress ? [progress] : []), hero, ...(this.error ? [el('p', this.error, 'bad')] : []), tabs, list, box('career-bottom', el('p', 'Career progress is saved on this device.'), buttons([{ label: 'New career', act: () => { this.setup = true; this.region = ''; this.redraw(); } }]))];
  }
  private calendar(c: Career): HTMLElement {
    return box('career-panel career-calendar', ...c.schedule.map((e, i) => {
      const result = c.history.find((r) => r.event.id === e.id);
      const cls = i === c.cursor ? ' current' : i < c.cursor ? ' past' : '';
      return box('career-event' + cls, box('career-week', el('b', String(e.week).padStart(2, '0')), el('span', 'WEEK')),
        box('career-event-name', el('strong', e.name), el('small', courseName(e.course))), el('span', result ? (result.place === null || result.status === 'cut' ? status(result) : `${status(result)} · #${result.place}`) : i === c.cursor ? 'UP NEXT' : e.major ? 'MAJOR' : e.qualifying ? (eligibility(c,e) ? 'LOCKED' : 'QUALIFYING') : '', 'career-event-status'));
    }));
  }
  private ranking(c: Career): HTMLElement {
    const list = (world: boolean) => {
      const rows = standings(c, world), top = rows.slice(0, 15), me = rows.find((r) => r.id === -1)!;
      if (!top.includes(me)) top.push(me);
      return table(['Rank', 'Golfer', 'Points'], top.map((r) => [r.points ? String(r.rank) : '–', r.name + (r.id === -1 ? ' (You)' : ''), r.points.toLocaleString()]));
    };
    return box('career-panel career-ranking', box('career-section', el('h2', 'Season standings'), list(false)), box('career-section', el('h2', 'World ranking'), el('p', 'Current and previous season, weighted by tour level.'), list(true)));
  }
  private development(c: Career): HTMLElement {
    const balance = careerCash(c), cards = (kind: 'Equipment' | 'Lessons') => (Object.keys(UPGRADE_CATALOG) as UpgradeId[]).filter(id => UPGRADE_CATALOG[id].kind === kind).map(id => {
      const q = UPGRADE_CATALOG[id], level = upgradeLevel(c.upgrades, id), cost = upgradeCost(id, level);
      const control = el('button', level === MAX_UPGRADE ? 'Fully upgraded' : `Upgrade · ${dollars(cost)}`);
      control.disabled = !!c.active || level === MAX_UPGRADE || balance < cost;
      control.onclick = () => { const latest = loadCareer(); if (latest?.id === c.id && purchaseUpgrade(latest, id)) this.done(saveCareer(latest)); else this.done(false); };
      return box('career-panel career-section', el('h3', q.name), el('p', `Level ${level} of ${MAX_UPGRADE} · ${q.detail}`), control);
    });
    return box('career-panel career-section', el('h2', 'Player development'), el('p', `${dollars(balance)} available · ${dollars(eventAllowance(c.level))} base per completed event. Unused funds roll over.`),
      el('p', `Win ${dollars(eventAllowance(c.level) * 3)} · Top 3 ${dollars(eventAllowance(c.level) * 2)} · Top 10 ${dollars(eventAllowance(c.level) * 1.5)} · Top 20 ${dollars(eventAllowance(c.level) * 1.25)}. Rewards do not stack. Missed cuts, skips and withdrawals earn nothing.`),
      el('p', 'Use the same discretionary budget for food, drinks, club fittings and lessons. Upgrades permanently improve your career golfer and simulated scores; they never alter other game modes.'),
      ...(c.active ? [el('p', 'Upgrade between tournaments.', 'career-lock')] : []),
      el('h2', 'Equipment fittings'), ...cards('Equipment'), el('h2', 'Lessons'), ...cards('Lessons'));
  }
  private history(c: Career): HTMLElement {
    const s = careerStats(c);
    return box('career-panel career-section', el('h2', s.grandSlam ? 'Career Grand Slam completed' : 'Career Grand Slam'),
      box('career-majors', ...s.majors.map((m) => metric(MAJORS[m.major], String(m.count)))),
      box('career-metrics', metric('Starts', String(s.starts)), metric('Top tens', String(s.topTens)), metric('Missed cuts', String(s.cuts)), metric('Travel costs', money(s.expenses)), metric('Discretionary rewards', dollars(allowanceTotal(c))), metric('Entry fees', dollars(entryFeeTotal(c))), metric('Discretionary food & drink', dollars(s.refreshmentCents)), metric('Upgrades & lessons', dollars(s.upgradeCents)), metric('Sponsor bonuses', money(s.sponsorship)), metric('Career earnings', money(s.earnings)), metric('Net career earnings', money(s.net))),
      el('p', 'Sponsorship bonuses begin after three professional top-ten results. The discretionary budget is separate from earnings, sponsor bonuses and travel costs. Every played round includes a $12 essentials allowance; other purchases and development use your discretionary funds. All amounts are fictional game money.'), el('h2', 'All results'), ...(c.history.length ? [table(['Season · Event', 'Result', 'To par', 'Earnings', 'Discretionary reward', 'Entry fee', 'Food & drink'], [...c.history].reverse().map((r) => [`${r.season} · ${r.event.name}`, r.place !== null && r.status !== 'cut' ? '#' + r.place + ' · ' + status(r) : status(r), signed(r.total), money(r.earnings), dollars(performanceAllowance(r)), dollars(r.entryFeeCents ?? 0), dollars(r.refreshmentCents ?? 0)]))] : [el('p', 'Your tournament results will appear here.')]));
  }
}
