/** What the people who drive the ball collectors have to say to whoever is hitting at them. */
const pick = <T>(list: readonly T[], turn: number): T => list[turn % list.length];
let told = (Math.random() * 60) | 0;

/** One list for each stage of a bad mood. Within a stage no line comes round again until the rest have. */
const MOODS: readonly (readonly string[])[] = [
  ['“Hey. Person in here.”', '“You have got the whole range. The whole range.”', '“Very funny.”', '“That is what the cage is for, I suppose.”', '“Good strike. Wrong target.”'],
  ['“Again? Really?”', '“I can see you, you know.”', '“I know which bay you are in!”', '“The flags are the thing you aim at!”', '“I get paid by the hour. This hour is not worth it.”'],
  ['“Right. That is it. I am getting out.”', '“Do you want to come and do this job?”', '“I had a degree! I had plans!”', '“I am telling the pro shop. I am telling your mother.”', '“Hit it at the flag! The FLAG! It is the thing that is not me!”', '“One more. Go on. One more and see what happens.”'],
];
const BLOWN = [
  '“My eyebrows! I had just got them how I like them!”', '“That cart was three weeks old!”', '“It is electric! How did it even do that?”', '“I am fine! Thank you for asking! Nobody asked!”', '“Four hundred balls! You are picking up every one!”',
  '“They told me the cage was rated for this!”', '“I quit! I quit, and I am taking the hat!”',
];
const BANG = ['Direct hit', 'Collector destroyed', 'Kaboom', 'That was a cart'], CLANG = ['Clang', 'Off the cage', 'Bonk'];

/** How cross a driver is after this many hits, from 0. */
export const mood = (hits: number): 0 | 1 | 2 => (hits <= 1 ? 0 : hits <= 3 ? 1 : 2);
export const grumble = (hits: number): { title: string; body: string } => ({ title: pick(CLANG, told), body: pick(MOODS[mood(hits)], told++) });
export const uproar = (): { title: string; body: string } => ({ title: pick(BANG, told), body: pick(BLOWN, told++) });
