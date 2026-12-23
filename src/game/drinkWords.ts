/** What the people on the drinks carts say, and what happens when somebody hits one. */
const pick = <T>(l: readonly T[]): T => l[(Math.random() * l.length) | 0];
type Said = { title: string; body: string };

export const greeting = (n: string): string => `${n}: “${pick(['Hungry? Thirsty? Both?', 'You look like you need a snack.', 'Cold drinks, hot food. Mostly.', 'How is the round going? Never mind.', 'What can I get you?'])}”`;
export const onTheWay = (n: string): Said => ({ title: `${n} is on the way`, body: pick(['The drinks cart will find you.', 'Carry on. The drinks cart will come to you.']) });
export const HERE: Said = { title: 'The drinks cart is here', body: 'Walk over to order.' };
export const NOBODY: Said = { title: 'The drinks cart cannot get here', body: 'Move on a little and call again.' };
export const BUSY = (n: string): Said => ({ title: 'Nobody is taking orders', body: `${n} has other plans for you just now.` });
export const RILED = (n: string, person: boolean): Said => ({ title: person ? `You hit ${n}` : `You hit ${n}’s cart`, body: `${n}: “${pick(['Oh, you are going to regret that.', 'Right. RIGHT. Stay exactly where you are.', 'Do you think I do not have a cart? I have a CART.', 'That was your last mistake today.'])}”` });
export const SERENE = (n: string, person: boolean): Said => ({ title: person ? `You hit ${n}` : `You hit ${n}’s cart`, body: pick([`${n} does nothing about it.`, `${n} goes on counting the change.`, `${n} has not noticed, or is too polite to say.`, `${n} looks at the sky for a while.`]) });
export const CHARGE = (n: string): Said => ({ title: `${n} is coming for you`, body: pick(['She has got back in the cart. Move!', 'She is not bringing drinks. Move!', 'She has found the pedal. Move!']) });
export const GOT = (n: string): string => pick([`${n} ran you over. You did start it.`, `${n} did not brake. You know why.`, `${n} and the drinks cart. It was personal.`]);
export const SPILT = (n: string): Said => ({ title: `${n} let it go`, body: pick(['Somebody else will come round next time.', 'This time.']) });
