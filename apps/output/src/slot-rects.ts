// Where each clickable piece of the drawn graphic is, as fractions of the frame (0 to 1), so a
// page that embeds the static output can lay buttons over the pieces at any size. The templates mark
// their pieces with `data-xp-slot` (see packages/templates/src/slots.ts); the page itself never
// takes clicks, the embedding page draws the buttons.

export interface SlotRect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

const clamp = (n: number) => Math.min(1, Math.max(0, n));

export function measureSlots(
  root: ParentNode,
  frame: { width: number; height: number },
): SlotRect[] {
  const out: SlotRect[] = [];
  if (frame.width <= 0 || frame.height <= 0) return out;
  for (const el of root.querySelectorAll<HTMLElement>('[data-xp-slot]')) {
    const id = el.dataset['xpSlot'];
    if (!id || el.closest('[hidden]')) continue;
    const box = el.getBoundingClientRect();
    // A piece with nothing in it (an empty headline) has no size and so nothing to click.
    if (box.width < 1 || box.height < 1) continue;
    const x = clamp(box.left / frame.width);
    const y = clamp(box.top / frame.height);
    out.push({
      id,
      x,
      y,
      w: clamp((box.left + box.width) / frame.width) - x,
      h: clamp((box.top + box.height) / frame.height) - y,
    });
  }
  return out;
}
