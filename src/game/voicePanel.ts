import { box, el, segment } from '../menu/parts';
import type { Mode, Voice } from '../net/voice';
import { saveOptions, type Options } from './options';

const HINTS: Record<Mode, string> = { off: 'You hear nobody and nobody hears you.', listen: 'You hear your friends. Your microphone is off.', talk: 'Your friends hear you. Headphones stop echoes.' };
export const MIC = '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/><path class="slash" d="M4 4l16 16"/>';

/** Voice chat, the same in the room and during play. `reach` offers who can be heard from how far, which only matters on a course. */
export function voicePanel(voice: Voice, options: Options, friends: readonly { seat: number; name: string }[], reach: boolean): HTMLElement {
  const root = box('voice'), hint = el('p', voice.trouble || HINTS[voice.mode], voice.trouble ? 'trouble' : '');
  const draw = () => { hint.textContent = voice.asking ? 'Allow the microphone when your browser asks.' : voice.trouble || HINTS[voice.mode]; hint.className = voice.trouble && !voice.asking ? 'trouble' : ''; mode.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(MODES[i][0] === voice.mode))); };
  const mode = segment<Mode>('Voice chat', MODES, voice.mode, (m) => { void voice.set(m).then(draw); draw(); }); root.append(mode, hint);
  if (reach) root.append(segment<Options['voices']>('Hear friends', [['near', 'When nearby'], ['all', 'Anywhere']], options.voices, (v) => { options.voices = v; saveOptions(options); }));
  for (const f of friends) if (voice.joined(f.seat)) root.append(segment(f.name, [['on', 'Heard'], ['off', 'Silenced']], voice.silenced.has(f.seat) ? 'off' : 'on', (v) => { if (v === 'off') voice.silenced.add(f.seat); else voice.silenced.delete(f.seat); if (!reach) voice.gather(); }));
  return root;
}
const MODES: [Mode, string][] = [['off', 'Off'], ['listen', 'Listen'], ['talk', 'Talk']];
