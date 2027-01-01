/** How long after the page has come back a loss of the graphics still counts as the phone's own doing, in milliseconds. */
const AFTER = 5000;
/** When the page last went out of sight or came back. */
let turned = -Infinity; globalThis.document?.addEventListener?.('visibilitychange', () => { turned = performance.now(); });
/** Whether the page is out of sight or only just back. A phone ends the graphics process then to save memory, which says nothing about what it can carry. */
export const away = (): boolean => !!globalThis.document?.hidden || performance.now() - turned < AFTER;
/** Whether the page has gone or come back since `then`, a time of `performance.now()`. */
export const awaySince = (then: number): boolean => turned > then;
/** Settles once the page is in sight. */
export const back = (): Promise<void> => new Promise((done) => {
  if (!document.hidden) { done(); return; }
  const look = (): void => { if (document.hidden) return; document.removeEventListener('visibilitychange', look); done(); }; document.addEventListener('visibilitychange', look);
});
