/** Sleepless Dale, a rare visitor to the Wichita public courses. The joke is on him: whatever he blames on anybody is plainly his own doing. */
export type Cue = 'idle' | 'arrive' | 'aim' | 'shot' | 'cart' | 'ball' | 'club' | 'leave';

/** The courses he haunts. */
export const HAUNTS: ReadonlySet<string> = new Set(['arthur-b-sim', 'auburn-hills', 'macdonald', 'tex-consolver']);
/** How often a round has him in it. Never more than once. */
const CHANCE = 0.85;

/** Which hole of a round of `holes` he turns up on, counting from 0, and how many he stays for. Null for a round without him. */
export function visit(holes: number, random: () => number = Math.random): { from: number; holes: number } | null {
  if (random() >= CHANCE) return null;
  // Never on the first tee, where there is a round to settle into.
  const from = holes < 3 ? holes - 1 : 1 + Math.floor(random() * (holes - 2));
  return { from, holes: random() < 0.5 ? 1 : 2 };
}

const LINES: Record<Cue, readonly string[]> = {
  idle: [
    'A Guatemalan stole my shoe! Wait. It’s on my hand. WHO PUT IT ON MY HAND?!',
    'I never met a Guatemalan in my LIFE! That’s how I know I’m being AVOIDED!',
    'Guatemalans moved my tent! Okay, I moved it! But I was THINKING about Guatemala!',
    'I chased a Guatemalan two miles! It was a mirror on a truck! I LOOKED TERRIBLE!',
    'That goose is Guatemalan! It’s a CANADA goose? Then who have I been yelling at?!',
    'I wrote Guatemala an angry letter! Mailed it in a ball washer! NO REPLY!',
    'A Guatemalan ate my sandwich! There’s mustard on my chin! HE FRAMED ME!',
    'My lawyer’s Guatemalan! No he ain’t! I ain’t got a lawyer! That’s a RAKE!',
    'There’s a JOBS CRISIS in America! I had one and I napped in the ball washer!',
    'Immigrants took my job! My boss says I quit! By FAX! From the ROOF!',
    'I’ve applied for ONE job since spring! It was GOOSE! They went with a goose!',
    'They gave my job to a guy from TOPEKA! He shows up! ON TIME! SICKENING!',
    'I got fired from a lemonade stand! It was MINE! I had to let me go!',
    'The economy’s collapsing! No, that’s my lawn chair! I’M collapsing!',
    'My résumé’s flawless! It’s a napkin! It says “NO” on it! I wrote that!',
    'Who took my job?! Nobody?! It’s still OPEN?! They’re BEGGING?! Well, I’m BUSY!',
    'I lost my job to a Guatemalan! Never met him! Never had the job! STILL HURTS!',
    'That ball washer’s an ILLEGAL IMMIGRANT! Ask where it was born! It just GURGLES!',
    'I asked the sprinkler for its papers. It said tch-tch-tch! That’s a CONFESSION!',
    'I been awake since Tuesday! Which Tuesday? THAT’S WHAT THEY WANT YOU TO ASK!',
    'I called the hotline! They said “Sir, this is a golf course.” THEY’RE IN ON IT!',
    'You know who’s undocumented? ME! Lost my wallet in the pond! IT’S A SETUP!',
    'The flagstick’s got a NUMBER on it! What country is SEVEN?!',
    'The moon comes over the horizon EVERY NIGHT with no paperwork!',
    'I built a wall! Out of range buckets! A lady moved it to get to her car!',
    'That sand ain’t from here! Kansas ain’t got a beach! WHO LET THE SAND IN?!',
  ],
  arrive: [
    'HEY! GOLF MAN! You Guatemalan?! Am I?! I LOST TRACK AROUND THURSDAY!',
    'GOLF MAN! There’s a JOBS CRISIS! I had a job here! I was asleep in it!',
    'FREEZE! Pie-tin border patrol! State your name and your HANDICAP!',
    'You a citizen of this fairway?! ANSWER QUICK! No, SLOWER!',
  ],
  aim: [
    'Don’t mind me! I’ll whisper! I’M WHISPERING!',
    'Bend your knees! Not for golf! So the sprinklers can’t see you!',
    'Hold still! There’s a suspicious tee under your ball! It’s going UNDERGROUND!',
    'Aim left! The hole moved! I saw it packing!',
  ],
  shot: [
    'IT’S CROSSING THE CREEK! NO PAPERS! SOMEBODY STOP THAT BALL!',
    'Did it clear customs?! DID IT CLEAR CUSTOMS?!',
    'Nice swing! WHO TRAINED YOU?!',
    'I’d have hit it better, but my hands are vibrating in a different time zone!',
  ],
  cart: [
    'THAT CART AIN’T GOT PLATES! GET BACK HERE!',
    'Go on, run! It tops out somewhere! I been awake since TUESDAY!',
    'I’ll cut you off at the pass! WHERE’S THE PASS?!',
    'Take me with you! I mean, YOU’RE UNDER ARREST! But take me with you!',
  ],
  ball: [
    'OW! It’s crossing MY border! My PERSONAL border!',
    'That ball was sent by the ball washer! I KNEW IT! It’s CLEAN!',
    'EVIDENCE! I’m keeping this! It smells like a goose!',
  ],
  club: [
    'You dented my badge! That was a GOOD pie tin!',
    'Assaulting an officer! An officer of ME!',
    'Ha! You just knocked loose a whole NEW theory!',
  ],
  leave: [
    'I gotta go! That porta-potty won’t give me a straight answer!',
    'You’re clean, golf man. Too clean. I’ll be watching. From that bush.',
    'Turns out I’m on the wrong course! I’m supposed to be guarding a car wash!',
    'Shift’s over! Nobody pays me! Nobody ASKED me!',
  ],
};

/** Each set is gone through in a shuffled order before any line comes round again. */
const left = new Map<Cue, string[]>();
export function line(cue: Cue, random: () => number = Math.random): string {
  let bag = left.get(cue); if (!bag?.length) left.set(cue, (bag = [...LINES[cue]]));
  return bag.splice(Math.floor(random() * bag.length), 1)[0];
}
export const SAYS = (name: string, cue: Cue): { title: string; body: string } => ({ title: name, body: `“${line(cue)}”` });
