// Where a desktop menu panel goes (W1-2, D464). The panel is centred under its
// button and kept `gap` px inside the window; the pointer arrow keeps pointing
// at the button. `anchor` is the x of the button's middle (the panel's left
// edge with no margin), `width` the panel's width, `room` the window's width.
// Returns the margin-left to give the panel and the arrow's sideways shift.
export function menuPlacement(anchor: number, width: number, room: number, gap: number): { margin: number; arrow: number } {
  const wanted = anchor - width / 2
  const left   = Math.max(gap, Math.min(wanted, room - gap - width))
  return { margin: left - anchor, arrow: anchor - (left + width / 2) }
}
