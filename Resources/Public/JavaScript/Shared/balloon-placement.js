/**
 * Where a text balloon goes (Frontend/icon-balloon.js). Pure, so every edge
 * case is node-tested: the runtime measures the control and the balloon and
 * only applies the numbers computed here.
 *
 * Rules:
 *  - above the control by default, below when the balloon does not fit
 *    above inside the viewport; when it fits on neither side it takes the
 *    side with more room and is clamped into the viewport (`overlaps` then
 *    says it may cover the control - only in a viewport lower than the
 *    control plus the balloon);
 *  - centred on the control, shifted sideways to stay `margin` px inside
 *    the viewport; the pointer follows the control's centre and never runs
 *    off the balloon's rounded corners;
 *  - a control partly outside the viewport is measured by its visible part.
 */

/** Sizes in px; the stylesheet and the specs quote these. */
export const BALLOON_METRICS = Object.freeze({
  gap: 6,
  margin: 4,
  arrow: 5,
  radius: 6,
});

/**
 * @typedef {{top: number, left: number, right: number, bottom: number}} Box
 * @typedef {{width: number, height: number}} Size
 * @typedef {{side: 'top'|'bottom', top: number, left: number, arrowLeft: number, overlaps: boolean}} Placement
 */

const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max));

/**
 * @param {Box} anchor the control's border box in viewport coordinates
 * @param {Size} balloon the balloon's rendered size
 * @param {Size} viewport the frame's layout viewport (without scrollbars)
 * @param {Partial<typeof BALLOON_METRICS>} metrics
 * @return {Placement}
 */
export function placeBalloon(anchor, balloon, viewport, metrics = {}) {
  const {gap, margin, arrow, radius} = {...BALLOON_METRICS, ...metrics};
  const visible = {
    top: clamp(anchor.top, 0, viewport.height),
    bottom: clamp(anchor.bottom, 0, viewport.height),
    left: clamp(anchor.left, 0, viewport.width),
    right: clamp(anchor.right, 0, viewport.width),
  };
  const needed = balloon.height + gap;
  const roomAbove = visible.top - margin;
  const roomBelow = viewport.height - margin - visible.bottom;
  let side;
  if (needed <= roomAbove) {
    side = 'top';
  } else if (needed <= roomBelow) {
    side = 'bottom';
  } else {
    side = roomAbove >= roomBelow ? 'top' : 'bottom';
  }
  const ideal = side === 'top' ? visible.top - gap - balloon.height : visible.bottom + gap;
  const top = clamp(ideal, margin, viewport.height - margin - balloon.height);
  const overlaps = side === 'top' ? top + balloon.height > visible.top : top < visible.bottom;

  const centre = (visible.left + visible.right) / 2;
  const left = clamp(centre - balloon.width / 2, margin, viewport.width - margin - balloon.width);
  const inset = radius + arrow;
  const arrowLeft = clamp(centre - left, inset, balloon.width - inset);
  return {side, top: Math.round(top), left: Math.round(left), arrowLeft: Math.round(arrowLeft), overlaps};
}

/**
 * Whether two boxes share area (touching edges do not count).
 * @param {Box} a
 * @param {Box} b
 */
export function boxesOverlap(a, b) {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}
