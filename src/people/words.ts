/** What the other golfers say, and how the game says it. */
const pick = <T>(list: readonly T[], turn: number): T => list[turn % list.length];
let told = (Math.random() * 60) | 0;
type Said = { title: string; body: string };
const say = (titles: readonly string[], bodies: readonly string[], name: string): Said => ({ title: pick(titles, told).replace('@', name), body: `${name}: “${pick(bodies, told++)}”` });

export const YES = (n: string): Said => say(['They wave you through', 'Play through'], ['Go ahead, we are in no hurry.', 'Off you go. We have lost a ball anyway.', 'Please do. Somebody here takes nine practice swings.', 'Be our guest. Try not to make it look easy.', 'Sure. We will watch. No pressure.'], n);
export const NO = (n: string): Said => say(['They say no'], ['We are waiting on the group in front as well.', 'You can wait like everybody else.', 'We were here first.', 'No. And stop standing so close to our cart.', 'After what you did? No.'], n);
export const AGAIN = (n: string): Said => say(['They heard you'], ['Asking twice does not make us faster.', 'We heard you the first time.'], n);
export const HIT = (n: string): Said => say(['You hit @', 'Direct hit on @', '@ is down'], ['OW! That was my good side!', 'Is it too much trouble to shout?', 'I am suing. I know a guy.', 'My wife said golf was safe!', 'Who does that? WHO DOES THAT?'], n);
export const BONK = (n: string): Said => say(['Off @’s shoe', 'You hit @'], ['Hey! That is my foot.', 'Lost something?', 'Watch it!'], n);
export const CLOSE = (n: string): Said => say(['That was close'], ['Hey! We are standing right here!', 'That parted my hair!', 'You are meant to shout first!', 'Do that again and it is coming back.'], n);
export const RAN = (n: string): Said => say(['You ran over @', '@ met your cart'], ['It has a brake! Use the brake!', 'Who gave you the keys?', 'My clubs! My knees! My clubs!', 'This is a golf course, not a derby!'], n);
export const FORE = (angry: boolean): Said => pick(angry ? [{ title: 'Fore!', body: 'They are sending one back. Move!' }, { title: 'Fore!', body: 'That one has your name on it. Move!' }] : [{ title: 'Fore!', body: 'The group behind is tired of waiting. Move!' }, { title: 'Fore!', body: 'Ball coming in from behind. Move!' }], told++);
export const STRUCK = (n: string): string => pick([`Hit by ${n}’s ball.`, `${n} got you. ${n} is not sorry.`, `${n}’s best shot of the day, and it found you.`], told++);
export const ROOF = (n: string): Said => ({ title: 'Off the roof', body: `${n}’s ball bounced off your cart.` });
export const CLEAR: Said = { title: 'All clear', body: 'The group ahead has moved on.' };

export const CLOUTED = (n: string): Said => say(['You hit @ with a club', '@ is down', 'That was not the ball'], ['What is WRONG with you?', 'That is not in the rules! ANY of the rules!', 'I am telling the marshal!', 'You swing better at people than at golf balls.', 'My sunglasses! My FACE!'], n);
/** What a player did to a friend. Friends can speak for themselves. */
const DONE: Record<'ball' | 'cart' | 'club' | 'roof', readonly (readonly [string, string])[]> = {
  ball: [['You hit @', 'Your ball stopped where @ was standing.'], ['Direct hit on @', 'Try shouting next time. Or do not.']], cart: [['You ran over @', 'They will want a word about that.'], ['@ met your cart', 'The cart won.']],
  club: [['You clubbed @', 'Good contact. Bad manners.'], ['@ is down', 'Your best swing of the day.'], ['You hit @ with a club', 'They will remember this on the next tee.']], roof: [['Off the roof', 'Your ball bounced off @’s cart.']],
};
export const FRIEND = (what: keyof typeof DONE, n: string): Said => { const [title, body] = pick(DONE[what], told++); return { title: title.replace('@', n), body: body.replace('@', n) }; };
const GONE: readonly (readonly [string, string])[] = [['@ is dead', 'Back shortly, two strokes worse off.'], ['@ did not make it', 'That costs them two strokes.'], ['Rest in peace, @', 'See you in a moment. Add two strokes.']];
export const DEAD = (n: string): Said => { const [title, body] = pick(GONE, told++); return { title: title.replace('@', n), body }; };
/** Who did it, for somebody getting up again. */
export const BLAME = (what: 'ball' | 'cart' | 'club', n: string): string => pick({ ball: [`${n}’s ball found you.`, `${n} hit you with a golf ball.`], cart: [`${n} ran you over.`, `${n} did not brake.`], club: [`${n} hit you with a club.`, `${n} took a swing at you, and did not miss.`] }[what], told++);
