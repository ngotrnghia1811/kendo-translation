// Unit VW157 (Q-A 3:41.5): the popup owns the listener and its order.
export function escapeKeyHandler(onClose: () => void) {
  return (e: KeyboardEvent) => e.key === "Escape" && onClose();
}
