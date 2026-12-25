import assert from 'node:assert/strict';
import {describe, it} from 'node:test';

import {
  buildDropZoneVisibilityCss,
  clampDropZoneLabelTop,
  clipLineRect,
  findLegacyDropZone,
  findNearestDropTarget,
  getInsetToScreen,
  isAwayFromTarget,
  keepLineOnScreen,
  LINE_SPREAD,
  NO_SHIFT,
  spreadCoincidentLines,
  velocityScrollSpeed,
} from '../../Resources/Public/JavaScript/Shared/drop-zone-targeting.js';

describe('spreadCoincidentLines', () => {
  it('leaves a single line or side-by-side lines unshifted', () => {
    assert.deepEqual(spreadCoincidentLines([]), []);
    assert.deepEqual(spreadCoincidentLines([{y: 100, left: 0, right: 400, depth: 0}]), [NO_SHIFT]);
    assert.deepEqual(
      spreadCoincidentLines([
        {y: 100, left: 0, right: 200, depth: 1},
        {y: 100, left: 200, right: 400, depth: 1},
      ]),
      [NO_SHIFT, NO_SHIFT],
    );
  });

  it('spreads overlapping horizontal lines vertically in document order with depth insets', () => {
    const lines = [
      {y: 200, left: 0, right: 300, depth: 1},
      {y: 200, left: 300, right: 600, depth: 1},
      {y: 201, left: 0, right: 600, depth: 0},
    ];
    const shifts = spreadCoincidentLines(lines);
    // All three join one group transitively via line 2; lines 0 & 1 share slot 0, line 2 gets slot 1.
    assert.equal(shifts[0].group, shifts[1].group);
    assert.equal(shifts[1].group, shifts[2].group);
    assert.notEqual(shifts[0].group, null);
    assert.ok(shifts[0].top < shifts[2].top, 'earlier slot sits above later slot');
    assert.equal(shifts[0].top, shifts[1].top, 'side-by-side columns share one vertical slot');
    assert.equal(shifts[0].left, LINE_SPREAD.insetPerDepth);
    assert.equal(shifts[2].left, 0);
  });

  it('caps depth inset at a quarter of the line length for narrow columns', () => {
    const shifts = spreadCoincidentLines([
      {y: 50, left: 10, right: 30, depth: 10},
      {y: 50, left: 10, right: 30, depth: 0},
    ]);
    assert.equal(shifts[0].left, 5);
    assert.equal(shifts[0].right, 5);
  });
});

describe('getInsetToScreen & keepLineOnScreen', () => {
  it('insets full-width lines away from screen edges', () => {
    assert.deepEqual(getInsetToScreen({left: 0, right: 1200}, 1200, 4), {left: 4, right: 4});
    assert.deepEqual(getInsetToScreen({left: 20, right: 1180}, 1200, 4), {left: 0, right: 0});
    assert.deepEqual(getInsetToScreen({left: 10, right: 14}, 1200, 20), {left: 0, right: 0});
    const kept = keepLineOnScreen({left: 0, right: 1000}, {group: 0, top: -5, left: 0, right: 0}, 1000, 4);
    assert.deepEqual(kept, {group: 0, top: -5, left: 4, right: 4});
  });
});

describe('clipLineRect', () => {
  it('clips a line to its cutting ancestors and returns null when hidden', () => {
    const line = {left: 0, top: 100, right: 500, bottom: 103, width: 500, height: 3};
    assert.deepEqual(clipLineRect(line, [{left: 50, top: 0, right: 300, bottom: 400, x: true, y: false}]), {
      left: 50, top: 100, right: 300, bottom: 103, width: 250, height: 3,
    });
    assert.equal(clipLineRect(line, [{left: 600, top: 0, right: 900, bottom: 400, x: true, y: true}]), null);
  });
});

describe('findNearestDropTarget', () => {
  const outer = {name: 'outer'};
  const inner = {name: 'inner'};
  const outerRect = {left: 0, top: 0, right: 1000, bottom: 800, width: 1000, height: 800};
  const innerRect = {left: 100, top: 100, right: 500, bottom: 400, width: 400, height: 300};

  it('prefers candidates inside the innermost content area under the pointer', () => {
    const candidates = [
      {dropZone: 'outer-top', line: {left: 0, top: 95, right: 1000, bottom: 98, width: 1000, height: 3}, area: outer, areaRect: outerRect, areaDepth: 0},
      {dropZone: 'inner-bottom', line: {left: 100, top: 380, right: 500, bottom: 383, width: 400, height: 3}, area: inner, areaRect: innerRect, areaDepth: 1},
    ];
    // Even though outer-top (y=95) is closer to y=110 than inner-bottom (y=380), pointer is inside inner!
    assert.equal(findNearestDropTarget(candidates, 250, 110), 'inner-bottom');
    // Outside inner, outer wins.
    assert.equal(findNearestDropTarget(candidates, 750, 110), 'outer-top');
  });

  it('selects the nearest line inside a spread coincident group band even across areas', () => {
    const candidates = [
      {dropZone: 'inner-end', line: {left: 104, top: 395, right: 496, bottom: 398, width: 392, height: 3}, area: inner, areaRect: innerRect, areaDepth: 1, group: 0},
      {dropZone: 'outer-after', line: {left: 0, top: 405, right: 1000, bottom: 408, width: 1000, height: 3}, area: outer, areaRect: outerRect, areaDepth: 0, group: 0},
    ];
    // Pointer at y=406 is inside group 0's band and closest to outer-after.
    assert.equal(findNearestDropTarget(candidates, 250, 406), 'outer-after');
    assert.equal(findNearestDropTarget(candidates, 250, 396), 'inner-end');
  });

  it('handles empty candidate lists', () => {
    assert.equal(findNearestDropTarget([], 100, 100), null);
  });
});

describe('isAwayFromTarget', () => {
  it('dims only spread lines belonging to another group', () => {
    assert.equal(isAwayFromTarget(NO_SHIFT, null), false);
    assert.equal(isAwayFromTarget({group: 1, top: 5, left: 0, right: 0}, 1), false);
    assert.equal(isAwayFromTarget({group: 1, top: 5, left: 0, right: 0}, 2), true);
    assert.equal(isAwayFromTarget({group: 1, top: 5, left: 0, right: 0}, null), true);
  });
});

describe('findLegacyDropZone', () => {
  it('ignores 0x0 hidden drop zones and selects the smallest visible zone', () => {
    const entries = [
      {dropZone: 'hidden-zero', rect: {left: 100, top: 100, right: 100, bottom: 100, width: 0, height: 0}},
      {dropZone: 'outer-box', rect: {left: 0, top: 0, right: 800, bottom: 200, width: 800, height: 200}},
      {dropZone: 'inner-box', rect: {left: 80, top: 80, right: 280, bottom: 110, width: 200, height: 30}},
    ];
    assert.equal(findLegacyDropZone(entries, 100, 100), 'inner-box');
    assert.equal(findLegacyDropZone([entries[0]], 100, 100), null);
    assert.equal(findLegacyDropZone([entries[2]], 500, 500), null);
  });
});

describe('clampDropZoneLabelTop', () => {
  it('keeps the target label pill below fixed/sticky headers', () => {
    // Line at top=20, label height=26, initial center at top=13 relative to line (viewport y=33 -> top edge at 20).
    // With a 70px sticky header and 8px margin, min center is 70 + 8 + 13 = 91 -> relative top = 71.
    assert.equal(clampDropZoneLabelTop({top: 20}, 26, 13, 70, 8), 71);
    // Without a header, stays unchanged.
    assert.equal(clampDropZoneLabelTop({top: 20}, 26, 13, 0, 8), 13);
    // Already below the header, stays unchanged.
    assert.equal(clampDropZoneLabelTop({top: 200}, 26, 1, 70, 8), 1);
  });
});

describe('velocityScrollSpeed', () => {
  it('returns 0 in the middle and ramps quadratically near viewport edges', () => {
    assert.deepEqual(velocityScrollSpeed(500, 450, 1000, 900), {vx: 0, vy: 0});
    const nearTop = velocityScrollSpeed(500, 20, 1000, 900);
    assert.equal(nearTop.vx, 0);
    assert.ok(nearTop.vy < 0);
    const atTop = velocityScrollSpeed(500, 0, 1000, 900);
    assert.ok(atTop.vy < nearTop.vy);
    const nearBottom = velocityScrollSpeed(500, 890, 1000, 900);
    assert.ok(nearBottom.vy > 0);
  });
});

describe('buildDropZoneVisibilityCss', () => {
  it('boosts VE 1.13 line and box drop zones without affecting legacy boxes', () => {
    const css = buildDropZoneVisibilityCss();
    assert.ok(css.includes('.dropArea.horizontal,.dropArea.vertical{--_thickness:3px;opacity:.92;'));
    assert.ok(css.includes('.dropArea.horizontal.isTarget,.dropArea.vertical.isTarget{--_thickness:5px;opacity:1;'));
    assert.ok(css.includes('.dropArea.box{'));
    assert.doesNotMatch(css, /\.dropArea\{/, 'must stay scoped to VE 1.13 shape classes');
  });
});
