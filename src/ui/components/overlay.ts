const overlays: { id: symbol; dismiss: () => void }[] = [];
export function registerOverlay(dismiss: () => void) {
  const id = Symbol();
  overlays.push({ id, dismiss });
  return () => {
    const index = overlays.findIndex((entry) => entry.id === id);
    if (index >= 0) overlays.splice(index, 1);
  };
}
/** The topmost overlay consumes navigation, even if dismissal is temporarily blocked. */
export function dismissTopOverlay(): boolean {
  const overlay = overlays.at(-1);
  if (!overlay) return false;
  overlay.dismiss();
  return true;
}
