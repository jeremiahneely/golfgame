/** iOS Safari can still smart-zoom to a tapped element despite touch-action.
 *  Cancel only the second, stationary, nearby touch's browser default.
 *  Pointer-driven game controls already receive their pointer events; replay
 *  the compatibility click on regular controls so fast taps still work.
 */
const TAP_MS = 360, TAP_DISTANCE = 32, MOVE_DISTANCE = 12;
type Tap = { id: number; x: number; y: number; time: number };

export function installNoTapZoom(doc: Document): void {
  let start: Tap | null = null, previous: Tap | null = null;
  const clear = () => { start = previous = null; };
  const spot = (touch: Touch, time: number): Tap => ({ id: touch.identifier, x: touch.clientX, y: touch.clientY, time });
  const gap = (a: Tap, b: Tap): number => Math.hypot(a.x - b.x, a.y - b.y);

  doc.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) { clear(); return; }
    start = spot(e.touches[0], e.timeStamp);
  }, { capture: true, passive: true });

  doc.addEventListener('touchmove', (e) => {
    if (!start || e.touches.length !== 1 || gap(start, spot(e.touches[0], e.timeStamp)) > MOVE_DISTANCE) clear();
  }, { capture: true, passive: true });
  doc.addEventListener('touchcancel', clear, { capture: true, passive: true });

  doc.addEventListener('touchend', (e) => {
    if (!start || e.touches.length || e.changedTouches.length !== 1) { clear(); return; }
    const end = spot(e.changedTouches[0], e.timeStamp), began = start;
    start = null;
    if (end.id !== began.id || end.time - began.time > TAP_MS || gap(began, end) > MOVE_DISTANCE) { clear(); return; }
    const rapid = previous && end.time - previous.time <= TAP_MS && gap(previous, end) <= TAP_DISTANCE;
    previous = end;
    if (!rapid || !e.cancelable || e.defaultPrevented) return;
    e.preventDefault();

    // The second touch has already delivered pointerdown/up to the swing pad,
    // joystick, canvas and aim buttons. Only the cancelled native click needs
    // replacing, on an ordinary interactive element (not a drag-only control).
    const target = e.target instanceof Element ? e.target : null;
    const control = target?.closest('button:not(:disabled), a[href], label, input:not([type=range]):not(:disabled), select:not(:disabled), textarea:not(:disabled), [role=button], [role=option]');
    if (!control?.isConnected || control instanceof HTMLInputElement && ['text', 'number', 'email', 'search', 'tel', 'url', 'password'].includes(control.type) || control instanceof HTMLTextAreaElement || control instanceof HTMLSelectElement) return;
    target!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, view: doc.defaultView, clientX: end.x, clientY: end.y, detail: 1 }));
  }, { capture: true, passive: false });
}
