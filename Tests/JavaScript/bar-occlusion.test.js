/**
 * Where an action bar goes so that the site's fixed and sticky boxes do not
 * cover it (Shared/bar-occlusion.js). The lab spec proves it on real pages.
 */
import assert from 'node:assert/strict';
import {describe, it} from 'node:test';

import {barShift, isPlausibleOccluder} from '../../Resources/Public/JavaScript/Shared/bar-occlusion.js';

const viewport = {width: 1024, height: 768};
const box = (left, top, width, height) => ({left, top, right: left + width, bottom: top + height});
const bar = (left, top) => box(left, top, 300, 30);
const intersects = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const moved = (b, {dx, dy}) => ({left: b.left + dx, right: b.right + dx, top: b.top + dy, bottom: b.bottom + dy});

describe('barShift', () => {
  it('leaves a bar alone when nothing covers it (a site without fixed or sticky boxes)', () => {
    assert.deepEqual(barShift(bar(40, 0), [], viewport), {dx: 0, dy: 0, topSafe: 0, bottomSafe: 768});
    assert.equal(barShift(bar(40, 200), [box(0, 0, 1024, 80)], viewport).dy, 0);
  });

  it('puts a bar pinned at the top below a sticky header', () => {
    const shift = barShift(bar(40, 0), [box(0, 0, 1024, 80)], viewport);
    assert.equal(shift.dy, 80);
    assert.equal(shift.dx, 0);
  });

  it('follows a chain: header, then a bar stuck right below it', () => {
    const shift = barShift(bar(40, 10), [box(0, 0, 1024, 64), box(0, 64, 1024, 40)], viewport);
    assert.equal(shift.dy, 104 - 10);
  });

  it('a header that hid on scroll (moved above the viewport) frees the space', () => {
    assert.equal(barShift(bar(40, 0), [box(0, -80, 1024, 80)], viewport).dy, 0);
  });

  it('only counts what overlaps the bar horizontally', () => {
    assert.equal(barShift(bar(40, 0), [box(700, 0, 200, 60)], viewport).dy, 0);
    assert.equal(barShift(bar(40, 0), [box(300, 0, 200, 60)], viewport).dy, 60);
  });

  it('honours scroll-padding-top while a header is there, not without one', () => {
    assert.equal(barShift(bar(40, 0), [box(0, 0, 1024, 64)], viewport, 90).dy, 90);
    assert.equal(barShift(bar(40, 0), [], viewport, 90).dy, 0);
  });

  it('moves a bar up out of a fixed bottom bar', () => {
    const shift = barShift(bar(40, 740), [box(0, 700, 1024, 68)], viewport);
    assert.equal(shift.dy, 700 - 30 - 740);
  });

  it('when top and bottom cannot both be met, the top wins (the bar stays reachable below the header)', () => {
    const shift = barShift(bar(40, 0), [box(0, 0, 1024, 400), box(0, 410, 1024, 358)], viewport);
    assert.equal(shift.dy, 400);
  });

  it('moves a bar sideways out of a fixed side element', () => {
    const left = barShift(bar(10, 300), [box(0, 200, 120, 300)], viewport);
    assert.equal(left.dx, 110);
    const right = barShift(bar(700, 300), [box(964, 250, 60, 120)], viewport);
    assert.equal(right.dx, 964 - 300 - 700);
  });

  it('ignores a box covering most of the viewport (a modal backdrop)', () => {
    assert.equal(isPlausibleOccluder(box(0, 0, 1024, 768), viewport), false);
    assert.equal(barShift(bar(40, 0), [box(0, 0, 1024, 768)], viewport).dy, 0);
  });

  it('the shifted bar never intersects a header, in any position along the top', () => {
    for (let height = 20; height <= 300; height += 37) {
      for (let top = -40; top < 400; top += 23) {
        const occluders = [box(0, 0, 1024, height)];
        const b = bar(40, top);
        const shift = barShift(b, occluders, viewport);
        assert.equal(intersects(moved(b, shift), occluders[0]), false, `header ${height}, bar at ${top}`);
        assert.ok(shift.dy >= 0);
      }
    }
  });
});
