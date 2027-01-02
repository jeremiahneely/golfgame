import { houseOf, type Bar } from '../course/bars';
import { walkingOnly } from '../course/walking';
import { arrows, box, el } from '../menu/parts';
import { BLACKOUT, COOLER, ITEMS, brimming, consume, felt, fresh, hunger, jitters, luck, refused, solid, stage, stuffed, strength, sway, type Condition, type Item, type ItemKind } from '../physics/refreshment';

const ICON: Record<ItemKind, string> = {
  can: '<path d="M8 4h8l1.5 2.5v11L16 20H8l-1.5-2.5v-11zM6.5 9h11M6.5 15h11"/>', pint: '<path d="M6.5 4h11L16 20H8zM7 8.5h10"/>', glass: '<path d="M6 5h12l-1.5 14h-9zM6.5 9h11M14 9l3-6"/>', dram: '<path d="M6.5 9h11L16.5 19h-9zM7 13.5h10"/>',
  cup: '<path d="M7 7h10l-1.5 13h-7zM6 4.5h12V7H6zM7.5 11.5h9"/>', bottle: '<path d="M10 3h4v4l2 3v10H8V10l2-3zM8 13h8M8 17h8"/>', wrap: '<path d="M4 11c0-4 3.5-6 8-6s8 2 8 6zM4 14h16M5 17h14c0 1.5-1 2.5-2.5 2.5h-9C6 19.5 5 18.5 5 17z"/>', bag: '<path d="M7 4h10l1 3-1 13H7L6 7zM6 7h12M9.5 11.5h5"/>',
};
const icon = (k: ItemKind): HTMLElement => { const i = el('i'); i.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`; return i; };
const verb = (i: Item): string => (i.kind === 'wrap' || i.kind === 'bag' || i.id === 'soup' ? 'Eat' : 'Drink');
const pick = <T>(l: readonly T[]): T => l[(Math.random() * l.length) | 0];

/** What the drinks cart is doing, as far as a hungry golfer cares. Null when it could be sent for. */
export type Coming = 'coming' | 'here' | 'cross' | null;
/** What the game does about eating and drinking. */
export interface FareEvents {
  /** Something about the golfer has changed. */
  changed(): void;
  /** They have just had this. */
  had(i: Item, said: { title: string; body: string }): void;
  sold(i: Item, to: 'hand' | 'cart'): void; closed(): void;
  /** Career-only prices and budget; ordinary rounds retain their original tab. */
  budget?(): string | null;
  quote?(i: Item, price: number, currency: string): { text: string; affordable: boolean } | null;
  purchased?(i: Item, price: number, currency: string): void;
  /** They want the drinks cart to come. */
  call(): void;
}

/**
 * How the golfer is fed and watered, and the panels that change it: the menu at a bar and the cooler on the cart.
 * It knows nothing of the rest of the game. `state` is plain data, so it can be saved with a round or sent to a friend.
 */
export class Fare {
  state: Condition = fresh();
  /** What the golfer weighs, which the game keeps up to date. */
  weight?: number;
  readonly root = box('fare panel'); readonly button = el('button', '', 'icon cooler');
  private bar: Bar | null = null; private open: 'bar' | 'cooler' | null = null; private cart = true; private near = false;
  /** No carts on this course: the caddie carries everything, and no drinks cart comes. */
  private readonly walking: boolean; private van: Coming = null;
  constructor(private readonly course: string, private readonly on: FareEvents) {
    this.walking = walkingOnly(course); this.root.hidden = this.button.hidden = true; this.root.setAttribute('role', 'region'); this.button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h16v11H4zM3 6h18v3H3zM8 6V3.5h8V6M10 13h4"/></svg><b></b>'; this.button.onclick = () => this.toggle();
    this.root.addEventListener('keydown', (e) => { if (e.code.startsWith('Arrow') && arrows(this.root, e)) e.stopPropagation(); if (e.code === 'Enter' || e.code === 'Space') e.stopPropagation(); });
  }
  /** 0 when steady, 1 when plastered. */
  get tipsy(): number { return sway(this.state); }
  get showing(): 'bar' | 'cooler' | null { return this.open; }
  /** For a new round, or one taken up again. The caller works out what follows from it. */
  set(c: Condition): void { this.state = c; this.close(); }

  /** Whether there is any getting at food just now, whether the cooler is in reach, whether there is a cart to put things in at all, and what the drinks cart is doing. */
  reach(show: boolean, near: boolean, cart: boolean, van: Coming): void {
    const n = this.state.cooler.length, count = this.button.querySelector('b')!; if (count.hidden !== !n) count.hidden = !n; if (this.button.hidden === show) this.button.hidden = !show; if (count.textContent !== String(n || '')) { count.textContent = String(n || ''); this.button.setAttribute('aria-label', `Food and drink, ${n} in the cooler`); this.button.title = 'Food and drink (B)'; }
    if (!show && this.open === 'cooler') this.close(); if (cart !== this.cart || near !== this.near || van !== this.van) { this.cart = cart; this.near = near; this.van = van; if (this.open) this.draw(); }
  }
  order(b: Bar): void { this.bar = b; this.open = 'bar'; this.draw(true); }
  toggle(): void { if (this.open === 'cooler') this.close(); else if (!this.button.hidden) { this.open = 'cooler'; this.draw(true); } }
  close(): void { if (!this.open) return; this.open = null; this.root.hidden = true; if (this.root.contains(document.activeElement)) (document.activeElement as HTMLElement).blur(); this.root.replaceChildren(); this.on.closed(); }
  /** The cart is wrecked or at the bottom of a pond, and so is lunch. Returns how much went with it. */
  lose(): number { const n = this.state.cooler.length; if (n) { this.state = { ...this.state, cooler: [] }; this.close(); this.on.changed(); } return n; }

  private get money(): string { return houseOf(this.course)!.currency; }
  price(v: number): string { return `${this.money}${v % 1 ? v.toFixed(2) : v.toLocaleString('en-US')}`; }
  /** Puts something other than food and drink on the tab. */
  charge(v: number): void { this.state = { ...this.state, tab: this.state.tab + v }; this.on.changed(); if (this.open) this.draw(); }
  private buy(i: Item, price: number, to: 'hand' | 'cart'): void {
    if ((to === 'cart' ? !this.cart || this.state.cooler.length >= COOLER : !!refused(this.state, i)) || this.on.quote?.(i, price, this.money)?.affordable === false) return;
    this.state = { ...this.state, tab: this.state.tab + price }; this.on.sold(i, to); if (to === 'cart') { this.state = { ...this.state, cooler: [...this.state.cooler, i.id] }; this.on.changed(); } else this.have(i); this.on.purchased?.(i, price, this.money); this.draw();
  }
  private take(i: Item): void { const at = this.state.cooler.indexOf(i.id); if (at < 0 || refused(this.state, i)) return; this.state = { ...this.state, cooler: this.state.cooler.filter((_, k) => k !== at) }; this.have(i); this.draw(); }
  private have(i: Item): void { const was = this.state; this.state = consume(was, i, this.weight); this.on.changed(); this.on.had(i, effect(was, this.state, i)); }

  private draw(first = false): void {
    const c = this.state, bar = this.open === 'bar', b = this.bar, focus = document.activeElement instanceof HTMLElement && this.root.contains(document.activeElement) ? document.activeElement.dataset.k : undefined, scroll = this.root.querySelector('.list')?.scrollTop ?? 0;
    const head = box('head', box('', el('h2', bar ? b!.name : 'Food and drink'), el('p', bar ? `Tab ${this.price(c.tab)}. ${this.walking ? 'Bag' : 'Cart'} ${this.cart ? `${c.cooler.length} of ${COOLER}` : 'gone'}.` : !this.cart ? 'Your cooler went with the cart.' : !c.cooler.length ? (this.walking ? 'The bag your caddie carries is empty.' : 'The cooler on your cart is empty.') : this.near ? `${this.walking ? 'In the bag' : 'Cooler'} ${c.cooler.length} of ${COOLER}.` : this.walking ? 'Your caddie has these. Wait for them to catch up.' : 'Your cooler is on the cart. Go back to it to get at this.'))), shut = el('button', bar ? 'Done' : 'Close'); shut.onclick = () => this.close(); shut.dataset.k = 'shut'; head.append(shut); const budget = this.on.budget?.(); if (budget) head.firstElementChild!.append(el('p', budget));
    const meter = (name: string, v: number, text: string, bad = false) => { const m = box(`meter${bad ? ' low' : ''}`, el('span', name), el('b', text)), t = box('gauge'), f = el('i'); f.style.width = `${Math.round(v * 100)}%`; t.append(f); m.append(t); return m; };
    const food = 1 - hunger(c), off = strength(c), l = luck(c), s = stage(c);
    const how = box('how', meter('Luck', l / 0.8, s >= 4 ? 'Spent' : l > 0.6 ? 'High' : l > 0.25 ? 'Up' : s >= 3 ? 'Fading' : l > 0 ? 'A little' : 'Usual', s >= 3), meter('Strength', (off - 0.6) / 0.4, `${Math.round(off * 100)}%`, off < 0.93), meter('Stomach', Math.max(0.03, food * Math.max(0.35, 1 - c.empty / 14)), stuffed(c) > 0.5 ? 'Bloated' : stuffed(c) ? 'Sluggish' : brimming(c) ? 'Full of drink' : food < 0.34 ? 'Starving' : food < 0.7 ? 'Hungry' : c.empty > 5 ? 'Peckish' : 'Fine', food < 0.7 || stuffed(c) > 0 || brimming(c)), meter('Balance', 1 - sway(c), ['Steady', 'Steady', 'Loose', 'Going', 'Gone'][s], s >= 2), meter('Caffeine', Math.min(1, c.caffeine / 3.5), jitters(c) > 0.5 ? 'Shaking' : jitters(c) ? 'Jittery' : c.caffeine >= 0.6 ? 'Alert' : c.caffeine > 0 ? 'A little' : 'None', jitters(c) > 0));
    const list = box('list'), row = (i: Item, right: string, ...go: HTMLButtonElement[]) => { list.append(box('item', icon(i.kind), box('what', el('b', i.name), el('small', refused(c, i) || i.note)), el('span', right, 'num'), box('go2', ...go))); }, act = (k: string, label: string, name: string, f: () => void, can = true, main = false) => { const x = el('button', label, main ? 'go' : ''); x.disabled = !can; x.dataset.k = k; x.setAttribute('aria-label', `${label}: ${name}`); x.onclick = f; return x; };
    if (bar) for (const [title, eats] of [['Food', true], ['Drinks', false]] as const) {
      const all = Object.entries(b!.menu).map(([id, price]) => [ITEMS.get(id)!, price] as const).filter(([i]) => solid(i) === eats); if (all.length) list.append(el('h3', title));
      for (const [i, price] of all) { const quote = this.on.quote?.(i, price, this.money), affordable = quote?.affordable !== false; row(i, quote?.text ?? this.price(price), act(`${i.id}-now`, verb(i), i.name, () => this.buy(i, price, 'hand'), affordable && !refused(c, i), true), act(`${i.id}-cart`, this.walking ? 'To bag' : 'To cart', i.name, () => this.buy(i, price, 'cart'), affordable && this.cart && c.cooler.length < COOLER)); }
    } else for (const id of [...new Set(c.cooler)]) { const i = ITEMS.get(id)!, n = c.cooler.filter((x) => x === id).length; row(i, n > 1 ? `×${n}` : '', act(id, verb(i), i.name, () => this.take(i), this.near && !refused(c, i), true)); }
    if (!bar && !this.walking) { const said = { coming: ['On its way', 'It will find you.'], here: ['It is right here', 'Order from it.'], cross: ['Not taking orders', 'You know why.'], off: ['Drinks cart', 'Brings food and cold drinks to you, wherever you are.'] }[this.van ?? 'off'], x = act('call', 'Call it over', 'Drinks cart', () => this.on.call(), !this.van, true); list.prepend(box('item', icon('cup'), box('what', el('b', said[0]), el('small', said[1])), el('span', '', 'num'), box('go2', x))); }
    this.root.replaceChildren(head, how, list); this.root.hidden = false; list.scrollTop = scroll; this.root.setAttribute('aria-label', bar ? 'Menu' : 'Cooler');
    const at = (k?: string) => (k ? this.root.querySelector<HTMLButtonElement>(`[data-k="${k}"]`) : null), next = first ? this.root.querySelector<HTMLButtonElement>('.go') : at(focus); if (next && !next.disabled) next.focus({ preventScroll: true }); else if (first || focus) at('shut')?.focus({ preventScroll: true });
  }
}

/** What having something did, in words. */
function effect(was: Condition, now: Condition, i: Item): { title: string; body: string } {
  const a = stage(was), b = stage(now), fed = hunger(was) - hunger(now);
  if (i.alcohol && now.drink >= BLACKOUT - 1.3) return { title: now.due ? i.name : 'Slow down', body: now.due ? 'The sky is going round.' : 'Much more of this and you will be out cold.' };
  if (i.caffeine) {
    if (jitters(now) > jitters(was)) return { title: i.name, body: jitters(was) ? 'Your hands are shaking worse.' : 'Your hands have started to shake.' };
    if (felt(was) > felt(now)) return { title: i.name, body: 'You feel sharper. You are not, much.' };
  }
  if (i.alcohol) {
    if (b > a) return [{ title: '', body: '' }, { title: 'Birdie juice', body: 'You feel lucky, and a touch weaker.' }, { title: 'Tipsy', body: 'Still lucky. The cart does as it is told a little late.' }, { title: 'Drunk', body: 'The luck is running out. So is your balance.' }, { title: 'Plastered', body: 'You are no use to anybody now.' }][b];
    return { title: i.name, body: b === 1 ? 'More luck, a little less strength.' : pick(b === 4 ? ['Nobody is impressed.', 'The ground is getting closer.', 'You told the bin your life story.'] : ['That one was not needed.', 'It tasted like a good idea.', 'Your swing just got longer. And looser.']) };
  }
  if (brimming(now) && !brimming(was)) return { title: i.name, body: 'That is all you can hold for now.' };
  if (stuffed(now) > stuffed(was)) return { title: i.name, body: stuffed(was) ? 'You can hardly bend over.' : 'That was too much. You feel heavy.' };
  if (fed > 0.05) return { title: i.name, body: hunger(now) ? 'Better. You could eat more.' : 'Your strength is back, and your hands are steady.' };
  if (i.food) return { title: i.name, body: `That will keep you going for ${i.food > 9 ? 'the rest of the round' : `about ${Math.round(i.food)} holes`}.` };
  if (i.caffeine) return { title: i.name, body: 'You perk up.' };
  return { title: i.name, body: 'Refreshing.' };
}
/** For somebody who has just fallen over all by themselves. */
export const stumbled = (): { title: string; body: string } => pick([{ title: 'Timber', body: 'Nobody pushed you.' }, { title: 'Down you go', body: 'The ground has always been there.' }, { title: 'Man down', body: 'Tripped over the grass.' }, { title: 'Oops', body: 'You meant to do that.' }]);
export const whiffed = (): { title: string; body: string } => pick([{ title: 'Air shot', body: 'You hit nothing at all. It counts.' }, { title: 'Swing and a miss', body: 'The ball has not moved. It counts.' }, { title: 'Missed it', body: 'There were two balls. You chose the wrong one.' }]);
