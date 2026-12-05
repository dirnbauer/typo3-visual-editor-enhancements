/**
 * Where an action bar must go so that nothing the site keeps on screen covers
 * it (Frontend/action-bar-placement.js). Pure, node-tested.
 *
 * The Visual Editor places a content element's action bar on the element's
 * top edge, or - when that edge is above the viewport - pinned at y = 0. A
 * site header that is `position: fixed` or `sticky` lies over that spot. The
 * runtime measures the site's fixed and sticky boxes ("occluders") and this
 * function returns the shift (dx, dy) that takes the bar out from under them:
 *  - top: below every occluder chained down from the viewport's top edge
 *    (a header, then a bar stuck right below it, ...) that overlaps the bar
 *    horizontally; `scroll-padding-top` counts as well while such an
 *    occluder exists;
 *  - bottom: above every occluder chained up from the bottom edge;
 *    the top wins when both cannot be met (a bar must be reachable at all);
 *  - sides: out of an occluder elsewhere (a fixed side panel, a chat button)
 *    by the shorter horizontal move that stays inside the viewport.
 * The bar stays a child of its element, so moving it never ends the hover.
 */

/**
 * @typedef {{left: number, top: number, right: number, bottom: number}} Box
 * @typedef {{width: number, height: number}} Size
 */

const EDGE = 1.5;

const overlapsX = (a, b) => a.left < b.right && b.left < a.right;
const overlapsY = (a, b) => a.top < b.bottom && b.top < a.bottom;

/**
 * An occluder covering most of the viewport (a modal backdrop, a cookie
 * wall) is not a header: no placement could avoid it.
 * @param {Box} box
 * @param {Size} viewport
 */
export function isPlausibleOccluder(box, viewport) {
  const width = Math.min(box.right, viewport.width) - Math.max(box.left, 0);
  const height = Math.min(box.bottom, viewport.height) - Math.max(box.top, 0);
  if (width <= 0 || height <= 0) {
    return false;
  }
  return height < viewport.height * 0.75 || width < viewport.width * 0.5;
}

/**
 * @param {Box} bar the bar's box without our shift
 * @param {Box[]} occluders the site's fixed and sticky boxes, as rendered now
 * @param {Size} viewport
 * @param {number} scrollPaddingTop the root's scroll-padding-top in px (0 when unset)
 * @return {{dx: number, dy: number, topSafe: number, bottomSafe: number}}
 */
export function barShift(bar, occluders, viewport, scrollPaddingTop = 0) {
  const boxes = occluders.filter((box) => isPlausibleOccluder(box, viewport));
  const height = bar.bottom - bar.top;
  const width = bar.right - bar.left;

  // Chain down from the top edge.
  let topSafe = 0;
  const top = new Set();
  for (let changed = true; changed;) {
    changed = false;
    for (const box of boxes) {
      if (!top.has(box) && box.top <= topSafe + EDGE && box.bottom > topSafe && overlapsX(box, bar)) {
        top.add(box);
        topSafe = Math.max(topSafe, box.bottom);
        changed = true;
      }
    }
  }
  if (top.size > 0 && scrollPaddingTop > topSafe) {
    topSafe = scrollPaddingTop;
  }

  // Chain up from the bottom edge.
  let bottomSafe = viewport.height;
  const bottom = new Set();
  for (let changed = true; changed;) {
    changed = false;
    for (const box of boxes) {
      if (!top.has(box) && !bottom.has(box) && box.bottom >= bottomSafe - EDGE && box.top < bottomSafe && overlapsX(box, bar)) {
        bottom.add(box);
        bottomSafe = Math.min(bottomSafe, box.top);
        changed = true;
      }
    }
  }

  let y = bar.top;
  if (y < topSafe) {
    y = topSafe;
  }
  if (y + height > bottomSafe) {
    y = Math.max(topSafe, bottomSafe - height);
  }

  // Sides: what else still covers the bar at its new height.
  let x = bar.left;
  for (let pass = 0; pass < 3; pass++) {
    const moved = {left: x, right: x + width, top: y, bottom: y + height};
    const hit = boxes.find((box) => !top.has(box) && !bottom.has(box) && overlapsX(box, moved) && overlapsY(box, moved));
    if (!hit) {
      break;
    }
    const toRight = hit.right;
    const toLeft = hit.left - width;
    const rightFits = toRight + width <= viewport.width;
    const leftFits = toLeft >= 0;
    if (rightFits && (!leftFits || toRight - x <= x - toLeft)) {
      x = toRight;
    } else if (leftFits) {
      x = toLeft;
    } else {
      break;
    }
  }

  return {dx: Math.round(x - bar.left), dy: Math.round(y - bar.top), topSafe, bottomSafe};
}
