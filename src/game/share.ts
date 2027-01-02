import { el } from '../menu/parts';

/** A Share button, and the box its text shows up in when the browser will not copy. `label` says what the text is. */
export function shareButton(text: () => string, label: string): { button: HTMLButtonElement; shown: HTMLTextAreaElement } {
  const button = el('button', 'Share'), shown = el('textarea'); shown.hidden = true; shown.readOnly = true; shown.setAttribute('aria-label', label);
  button.onclick = async () => {
    const said = text();
    // Phones have a sheet for sending things. A computer gets the text to paste.
    if (navigator.share && matchMedia('(pointer: coarse)').matches) try { await navigator.share({ text: said }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(said); button.textContent = 'Copied'; }
    catch { shown.value = said; shown.hidden = false; shown.style.height = `${shown.scrollHeight + 4}px`; shown.select(); }
  };
  return { button, shown };
}
