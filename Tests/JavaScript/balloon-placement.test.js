/**
 * Where the text balloon of an icon-only control goes
 * (Shared/balloon-placement.js). The component spec
 * (Tests/E2E/icon-balloons-component.spec.js) and the lab spec prove the
 * same rules in Chromium against real controls.
 */
import assert from 'node:assert/strict';
import {describe, it} from 'node:test';

import {BALLOON_METRICS, boxesOverlap, placeBalloon} from '../../Resources/Public/JavaScript/Shared/balloon-placement.js';

const viewport = {width: 1024, height: 768};
const balloon = {width: 120, height: 24};
const box = (left, top, width = 28, height = 28) => ({left, top, right: left + width, bottom: top + height});
const balloonBox = (placement, size = balloon) => ({left: placement.left, top: placement.top,
  right: placement.left + size.width, bottom: placement.top + size.height});
const inside = (b, view = viewport) => b.left >= 0 && b.top >= 0 && b.right <= view.width && b.bottom <= view.height;

describe('placeBalloon', () => {
  it('goes above and centred by default, with the pointer on the control', () => {
    const anchor = box(500, 300);
    const placement = placeBalloon(anchor, balloon, viewport);
    assert.equal(placement.side, 'top');
    assert.equal(placement.top, 300 - BALLOON_METRICS.gap - 24);
    assert.equal(placement.left, 514 - 60);
    assert.equal(placement.arrowLeft, 60);
    assert.equal(placement.overlaps, false);
    assert.equal(boxesOverlap(balloonBox(placement), anchor), false);
  });

  it('goes below when the control is at the top edge', () => {
    for (const top of [0, 4, 20, 33]) {
      const anchor = box(500, top);
      const placement = placeBalloon(anchor, balloon, viewport);
      assert.equal(placement.side, 'bottom', `top ${top}`);
      assert.equal(placement.top, top + 28 + BALLOON_METRICS.gap);
      assert.ok(inside(balloonBox(placement)));
      assert.equal(boxesOverlap(balloonBox(placement), anchor), false);
    }
  });

  it('stays above at the bottom edge', () => {
    const anchor = box(500, 768 - 28);
    const placement = placeBalloon(anchor, balloon, viewport);
    assert.equal(placement.side, 'top');
    assert.ok(inside(balloonBox(placement)));
  });

  it('shifts sideways at the left and right edges, the pointer follows the control', () => {
    const left = placeBalloon(box(0, 300), balloon, viewport);
    assert.equal(left.left, BALLOON_METRICS.margin);
    assert.equal(left.arrowLeft, BALLOON_METRICS.radius + BALLOON_METRICS.arrow);
    const right = placeBalloon(box(1024 - 28, 300), balloon, viewport);
    assert.equal(right.left, 1024 - BALLOON_METRICS.margin - 120);
    assert.ok(right.arrowLeft > 60 && right.arrowLeft <= 120 - BALLOON_METRICS.radius - BALLOON_METRICS.arrow);
    for (const placement of [left, right]) {
      assert.ok(inside(balloonBox(placement)));
    }
  });

  it('measures a control partly outside the viewport by its visible part', () => {
    const anchor = box(-14, -10);
    const placement = placeBalloon(anchor, balloon, viewport);
    assert.equal(placement.side, 'bottom');
    assert.equal(placement.top, 18 + BALLOON_METRICS.gap);
    assert.ok(inside(balloonBox(placement)));
  });

  it('a balloon wider than the viewport starts at the margin (the stylesheet caps its width)', () => {
    const wide = {width: 400, height: 40};
    const small = {width: 300, height: 400};
    const placement = placeBalloon(box(100, 200), wide, small);
    assert.equal(placement.left, BALLOON_METRICS.margin);
  });

  it('takes the side with more room when it fits on neither, and says it overlaps', () => {
    const tall = {width: 120, height: 200};
    const short = {width: 1024, height: 300};
    const placement = placeBalloon(box(500, 120, 28, 28), tall, short);
    assert.equal(placement.side, 'bottom');
    assert.ok(inside(balloonBox(placement, tall), short));
    assert.equal(placement.overlaps, true);
  });

  it('never overlaps its control in any position of a normal viewport', () => {
    for (let x = -20; x <= 1024; x += 37) {
      for (let y = -20; y <= 768; y += 29) {
        const anchor = box(x, y);
        const placement = placeBalloon(anchor, balloon, viewport);
        const b = balloonBox(placement);
        assert.ok(inside(b), `inside at ${x},${y}`);
        if (anchor.bottom > 0 && anchor.top < 768) {
          assert.equal(boxesOverlap(b, anchor), false, `overlap at ${x},${y}`);
        }
      }
    }
  });
});

describe('boxesOverlap', () => {
  it('touching edges do not overlap', () => {
    assert.equal(boxesOverlap(box(0, 0, 10, 10), box(10, 0, 10, 10)), false);
    assert.equal(boxesOverlap(box(0, 0, 10, 10), box(9, 9, 10, 10)), true);
  });
});
