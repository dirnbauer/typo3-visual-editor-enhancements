/**
 * Pure drop-zone targeting, coincident-line spreading, label header-clamping,
 * edge-scroll velocity and visibility CSS helpers. Zero DOM/vendor imports so
 * every rule is Node-tested and works with both Visual Editor <= 1.12 and
 * Visual Editor 1.13+.
 */

/**
 * @typedef {{left: number, top: number, right: number, bottom: number, width: number, height: number}} Rect
 * @typedef {{y: number, left: number, right: number, depth: number}} HorizontalLine
 * @typedef {{group: number|null, top: number, left: number, right: number}} LineShift
 * @typedef {{element?: unknown, left: number, top: number, right: number, bottom: number, x: boolean, y: boolean}} ClippingBox
 */

export const LINE_SPREAD = Object.freeze({
  tolerance: 3,
  spacing: 10,
  insetPerDepth: 4,
});

/** @type {LineShift} */
export const NO_SHIFT = Object.freeze({group: null, top: 0, left: 0, right: 0});

export const SCREEN_MARGIN = 4;

const TOUCH_TOLERANCE = 1;

/**
 * @param {{left: number, right: number}} a
 * @param {{left: number, right: number}} b
 * @return {boolean}
 */
function overlapsHorizontally(a, b) {
  return Math.min(a.right, b.right) - Math.max(a.left, b.left) > TOUCH_TOLERANCE;
}

/**
 * @param {HorizontalLine} a
 * @param {HorizontalLine} b
 * @param {number} tolerance
 * @return {boolean}
 */
function isOnTopOf(a, b, tolerance) {
  if (Math.abs(a.y - b.y) > tolerance) {
    return false;
  }
  return overlapsHorizontally(a, b);
}

/**
 * Groups horizontal lines that lie on top of each other (transitively) so they
 * can be spread vertically in document order.
 * @param {HorizontalLine[]} lines
 * @param {number} tolerance
 * @return {number[][]}
 */
export function groupCoincidentLines(lines, tolerance = LINE_SPREAD.tolerance) {
  const parents = lines.map((_, index) => index);
  const findRoot = (index) => {
    while (parents[index] !== index) {
      index = parents[index];
    }
    return index;
  };
  for (let a = 0; a < lines.length; a++) {
    for (let b = a + 1; b < lines.length; b++) {
      if (isOnTopOf(lines[a], lines[b], tolerance)) {
        parents[findRoot(b)] = findRoot(a);
      }
    }
  }
  const groups = new Map();
  for (let index = 0; index < lines.length; index++) {
    const root = findRoot(index);
    if (!groups.has(root)) {
      groups.set(root, []);
    }
    groups.get(root).push(index);
  }
  return [...groups.values()];
}

/**
 * @param {HorizontalLine[]} lines
 * @return {number[]}
 */
export function assignCoincidentSlots(lines) {
  const slots = [];
  for (let index = 0; index < lines.length; index++) {
    let slot = 0;
    for (let earlier = 0; earlier < index; earlier++) {
      if (overlapsHorizontally(lines[earlier], lines[index])) {
        slot = Math.max(slot, slots[earlier] + 1);
      }
    }
    slots.push(slot);
  }
  return slots;
}

/**
 * Computes vertical/horizontal shifts for horizontal lines that sit on top of
 * each other in tight layouts.
 * @param {HorizontalLine[]} lines in document order
 * @param {{tolerance?: number, spacing?: number, insetPerDepth?: number}} [options]
 * @return {LineShift[]}
 */
export function spreadCoincidentLines(lines, options = LINE_SPREAD) {
  const tolerance = options.tolerance ?? LINE_SPREAD.tolerance;
  const spacing = options.spacing ?? LINE_SPREAD.spacing;
  const insetPerDepth = options.insetPerDepth ?? LINE_SPREAD.insetPerDepth;
  const shifts = lines.map(() => NO_SHIFT);
  for (const [group, indexes] of groupCoincidentLines(lines, tolerance).entries()) {
    if (indexes.length < 2) {
      continue;
    }
    const members = indexes.map((index) => lines[index]);
    const slots = assignCoincidentSlots(members);
    const middleSlot = Math.max(...slots) / 2;
    const ys = members.map((line) => line.y);
    const middle = (Math.min(...ys) + Math.max(...ys)) / 2;
    for (let position = 0; position < indexes.length; position++) {
      const index = indexes[position];
      const line = lines[index];
      const inset = Math.min((line.depth ?? 0) * insetPerDepth, Math.max(0, (line.right - line.left) / 4));
      const y = middle + (slots[position] - middleSlot) * spacing;
      shifts[index] = {group, top: y - line.y, left: inset, right: inset};
    }
  }
  return shifts;
}

/**
 * Computes left/right inset so a horizontal drop line ends inside the screen.
 * @param {{left: number, right: number}} line
 * @param {number} screenWidth
 * @param {number} [margin]
 * @return {{left: number, right: number}}
 */
export function getInsetToScreen(line, screenWidth, margin = SCREEN_MARGIN) {
  const left = Math.max(margin - line.left, 0);
  const right = Math.max(line.right - (screenWidth - margin), 0);
  if (line.right - line.left - left - right <= 0) {
    return {left: 0, right: 0};
  }
  return {left, right};
}

/**
 * Combines a coincident-line shift with screen-edge inset clamping.
 * @param {{left: number, right: number}} line
 * @param {LineShift} shift
 * @param {number} screenWidth
 * @param {number} [margin]
 * @return {LineShift}
 */
export function keepLineOnScreen(line, shift, screenWidth, margin = SCREEN_MARGIN) {
  const shifted = {left: line.left + shift.left, right: line.right - shift.right};
  const inset = getInsetToScreen(shifted, screenWidth, margin);
  return {...shift, left: shift.left + inset.left, right: shift.right + inset.right};
}

/**
 * @param {Pick<Rect, 'left'|'top'|'right'|'bottom'>} rect
 * @param {number} x
 * @param {number} y
 * @return {number} 0 when the point is inside the rect
 */
export function distanceToRect(rect, x, y) {
  const dx = Math.max(rect.left - x, 0, x - rect.right);
  const dy = Math.max(rect.top - y, 0, y - rect.bottom);
  return Math.hypot(dx, dy);
}

/**
 * Clips a line rect to its cutting ancestors' padding boxes.
 * @param {Rect} line
 * @param {ClippingBox[]} ancestors
 * @return {Rect|null}
 */
export function clipLineRect(line, ancestors) {
  let {left, top, right, bottom} = line;
  for (const ancestor of ancestors) {
    if (ancestor.x) {
      left = Math.max(left, ancestor.left);
      right = Math.min(right, ancestor.right);
    }
    if (ancestor.y) {
      top = Math.max(top, ancestor.top);
      bottom = Math.min(bottom, ancestor.bottom);
    }
  }
  if (right <= left || bottom <= top) {
    return null;
  }
  return {left, top, right, bottom, width: right - left, height: bottom - top};
}

/**
 * @template T
 * @param {Array<{dropZone: T|null, line: Rect, area: unknown, areaRect: Rect, areaDepth: number, group?: number|string|null}>} candidates
 * @param {number} x
 * @param {number} y
 * @param {number} [spacing]
 * @return {T|null}
 */
export function findNearestDropTarget(candidates, x, y, spacing = LINE_SPREAD.spacing) {
  if (!candidates.length) {
    return null;
  }
  const bands = new Map();
  for (const candidate of candidates) {
    const group = candidate.group ?? null;
    if (group === null) {
      continue;
    }
    const middle = candidate.line.top + candidate.line.height / 2;
    const band = bands.get(group) ?? {left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity};
    band.left = Math.min(band.left, candidate.line.left);
    band.right = Math.max(band.right, candidate.line.right);
    band.top = Math.min(band.top, middle - spacing / 2);
    band.bottom = Math.max(band.bottom, middle + spacing / 2);
    bands.set(group, band);
  }
  const groupLines = [];
  for (const candidate of candidates) {
    const band = bands.get(candidate.group ?? null);
    if (band && distanceToRect(band, x, y) === 0) {
      groupLines.push(candidate);
    }
  }
  const nearestIn = (pool) => {
    let best = null;
    let bestDistance = Infinity;
    for (const candidate of pool) {
      const dist = distanceToRect(candidate.line, x, y);
      if (dist < bestDistance) {
        best = candidate;
        bestDistance = dist;
      }
    }
    return best?.dropZone ?? null;
  };
  if (groupLines.length > 0) {
    return nearestIn(groupLines);
  }
  let innermost = null;
  for (const candidate of candidates) {
    if (distanceToRect(candidate.areaRect, x, y) > 0) {
      continue;
    }
    if (innermost && candidate.areaDepth <= innermost.areaDepth) {
      continue;
    }
    innermost = candidate;
  }
  const pool = innermost ? candidates.filter((candidate) => candidate.area === innermost.area) : candidates;
  return nearestIn(pool);
}

/**
 * True when a spread drop line belongs to a different coincident group than
 * the active target and should be dimmed so it does not cross content text.
 * @param {LineShift|null|undefined} shift
 * @param {number|string|null} targetGroup
 * @return {boolean}
 */
export function isAwayFromTarget(shift, targetGroup) {
  const group = shift?.group ?? null;
  return group !== null && group !== targetGroup;
}

/**
 * Legacy (Visual Editor <= 1.12) box hit-test fallback. Guards out 0x0 hidden
 * drop zones so they can never win over visible zones; smallest matching box
 * wins so nested zones beat their containers.
 * @template T
 * @param {Array<{dropZone: T, rect: Rect}>} entries
 * @param {number} x
 * @param {number} y
 * @param {number} [leeway]
 * @return {T|null}
 */
export function findLegacyDropZone(entries, x, y, leeway = 24) {
  let bestZone = null;
  let bestArea = Number.POSITIVE_INFINITY;
  for (const {dropZone, rect} of entries) {
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      continue;
    }
    if (x < rect.left - leeway || x > rect.right + leeway || y < rect.top - leeway || y > rect.bottom + leeway) {
      continue;
    }
    const area = rect.width * rect.height;
    if (area < bestArea) {
      bestArea = area;
      bestZone = dropZone;
    }
  }
  return bestZone;
}

/**
 * Keeps a VE 1.13+ drop-zone target `.label` pill below fixed/sticky site
 * headers (`topSafe` from Shared/bar-occlusion.js). `.label` uses
 * `translate: -50% -50%`, so `top` is the label's vertical center relative to
 * `lineRect.top`.
 * @param {{top: number}} lineRect
 * @param {number} labelHeight
 * @param {number} currentTopRelativeToLine
 * @param {number} topSafe
 * @param {number} [margin]
 * @return {number}
 */
export function clampDropZoneLabelTop(lineRect, labelHeight, currentTopRelativeToLine, topSafe, margin = 8) {
  if (!lineRect || labelHeight <= 0 || topSafe <= 0) {
    return currentTopRelativeToLine;
  }
  const minCenter = topSafe + margin + labelHeight / 2;
  const currentCenter = lineRect.top + currentTopRelativeToLine;
  if (currentCenter >= minCenter) {
    return currentTopRelativeToLine;
  }
  return minCenter - lineRect.top;
}

/**
 * Edge auto-scroll velocity (px/s) for pointer drags out of the enlarged
 * preview, matching Visual Editor's velocity-scroll.js 20 % quadratic ramp.
 * @param {number} clientX
 * @param {number} clientY
 * @param {number} viewportWidth
 * @param {number} viewportHeight
 * @return {{vx: number, vy: number}}
 */
export function velocityScrollSpeed(clientX, clientY, viewportWidth, viewportHeight) {
  if (viewportWidth <= 0 || viewportHeight <= 0) {
    return {vx: 0, vy: 0};
  }
  const vEdge = viewportHeight * 0.2;
  const hEdge = viewportWidth * 0.2;
  const maxV = viewportHeight * 2.5;
  const maxH = viewportWidth * 2.5;
  let vy = 0;
  let vx = 0;
  const distBottom = viewportHeight - clientY;
  const distTop = clientY;
  const distRight = viewportWidth - clientX;
  const distLeft = clientX;
  if (distBottom < vEdge) {
    const progress = Math.min(1, Math.max(0, 1 - distBottom / vEdge));
    vy = (progress ** 2) * maxV;
  } else if (distTop < vEdge) {
    const progress = Math.min(1, Math.max(0, 1 - distTop / vEdge));
    vy = -((progress ** 2) * maxV);
  }
  if (distRight < hEdge) {
    const progress = Math.min(1, Math.max(0, 1 - distRight / hEdge));
    vx = (progress ** 2) * maxH;
  } else if (distLeft < hEdge) {
    const progress = Math.min(1, Math.max(0, 1 - distLeft / hEdge));
    vx = -((progress ** 2) * maxH);
  }
  return {vx, vy};
}

/**
 * Constructable stylesheet text adopted into Visual Editor 1.13+ <ve-drop-zone>
 * shadow roots so inactive drop lines stay unmistakable on tight 0px-gap
 * sections with 1px borders and on both light and dark surfaces. Scoped to
 * VE 1.13+'s `.horizontal`/`.vertical`/`.box`/`.isTarget` classes so VE <= 1.12
 * bar-style drop zones are unaffected.
 * @return {string}
 */
export function buildDropZoneVisibilityCss() {
  return `.dropArea.horizontal,.dropArea.vertical{--_thickness:3px;opacity:.92;box-shadow:0 0 0 1px var(--_ve-ring-light,rgba(255,255,255,.85))}
.dropArea.horizontal.dimmed,.dropArea.vertical.dimmed{opacity:.45}
.dropArea.horizontal.isTarget,.dropArea.vertical.isTarget{--_thickness:5px;opacity:1;box-shadow:0 0 0 2px var(--_ve-ring-light,rgba(255,255,255,.9)),0 2px 10px rgba(0,0,0,.28)}
.dropArea.box{border-width:2px;border-style:dashed;opacity:.95;background:color-mix(in srgb,var(--ve-accent,#5432fe) 10%,transparent);box-shadow:inset 0 0 0 1px var(--_ve-ring-light,rgba(255,255,255,.85))}
.dropArea.box.isTarget{border-style:solid;opacity:1;background:color-mix(in srgb,var(--ve-accent,#5432fe) 18%,transparent);box-shadow:0 0 0 2px var(--_ve-ring-light,rgba(255,255,255,.9)),0 2px 10px rgba(0,0,0,.24)}
`;
}
