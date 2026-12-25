/**
 * Temporarily lifts `overflow: hidden|clip` off an ancestor that actually
 * traps a `position: fixed` descendant.
 *
 * The link button uses `position: fixed`, so an ordinary `overflow: hidden`
 * ancestor (such as a carousel viewport) does NOT clip it — only a containing
 * block established by `transform`, `filter`, `backdrop-filter`, `perspective`,
 * `contain: paint|layout|strict|content`, or matching `will-change` turns
 * `position: fixed` into a local positioning context. Lifting overflow only on
 * a clipping containing block keeps carousels from spilling slides across the
 * page while still freeing link buttons inside transformed/contained cards.
 */

const CONTAIN_BLOCK_RE = /(?:^|\s)(?:paint|layout|strict|content)(?:\s|$)/;
const WILL_CHANGE_BLOCK_RE = /(?:^|[,\s])(?:transform|filter|perspective|backdrop-filter)(?:$|[,\s])/;

/**
 * True when `style` establishes a containing block for `position: fixed`
 * descendants.
 * @param {{transform?: string, filter?: string, backdropFilter?: string, perspective?: string, contain?: string, willChange?: string}} style
 * @return {boolean}
 */
export function isFixedContainingBlock(style) {
  if (!style) {
    return false;
  }
  if (style.transform && style.transform !== 'none') {
    return true;
  }
  if (style.filter && style.filter !== 'none') {
    return true;
  }
  if (style.backdropFilter && style.backdropFilter !== 'none') {
    return true;
  }
  if (style.perspective && style.perspective !== 'none') {
    return true;
  }
  if (style.contain && CONTAIN_BLOCK_RE.test(style.contain)) {
    return true;
  }
  if (style.willChange && WILL_CHANGE_BLOCK_RE.test(style.willChange)) {
    return true;
  }
  return false;
}

/**
 * True when `style` clips overflow on either axis.
 * @param {{overflow?: string, overflowX?: string, overflowY?: string}} style
 * @return {boolean}
 */
export function isClippingOverflow(style) {
  if (!style) {
    return false;
  }
  return [style.overflow, style.overflowX, style.overflowY].some((value) => value === 'hidden' || value === 'clip');
}

/**
 * @param {Element} element the element whose containing block may clip it
 * @return {{lift: () => void, restore: () => void}}
 */
export function createClippingLift(element) {
  /** @type {Array<[HTMLElement, string, string, string, string]>} ancestor + previous overflow-x/y values and priorities */
  const clipped = [];

  return {
    lift() {
      if (clipped.length > 0) {
        return;
      }
      for (let node = element.parentElement; node && node !== document.body; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (!isFixedContainingBlock(style)) {
          continue;
        }
        // Only the nearest containing block traps `position: fixed`; stop here
        // so outer carousel viewports are never opened up.
        if (isClippingOverflow(style)) {
          clipped.push([
            node,
            node.style.getPropertyValue('overflow-x'),
            node.style.getPropertyPriority('overflow-x'),
            node.style.getPropertyValue('overflow-y'),
            node.style.getPropertyPriority('overflow-y'),
          ]);
          node.style.setProperty('overflow-x', 'visible', 'important');
          node.style.setProperty('overflow-y', 'visible', 'important');
        }
        break;
      }
    },
    restore() {
      while (clipped.length) {
        const [node, prevX, prioX, prevY, prioY] = clipped.pop();
        if (prevX) {
          node.style.setProperty('overflow-x', prevX, prioX);
        } else {
          node.style.removeProperty('overflow-x');
        }
        if (prevY) {
          node.style.setProperty('overflow-y', prevY, prioY);
        } else {
          node.style.removeProperty('overflow-y');
        }
      }
    },
  };
}
