import assert from 'node:assert/strict';
import {describe, it} from 'node:test';

import {
  createClippingLift,
  isClippingOverflow,
  isFixedContainingBlock,
} from '../../Resources/Public/JavaScript/Shared/overflow-clipping.js';

function createMockStyle(initial = {}) {
  const map = new Map();
  for (const [prop, entry] of Object.entries(initial)) {
    if (typeof entry === 'string') {
      map.set(prop, {value: entry, priority: ''});
    } else if (entry) {
      map.set(prop, {value: entry.value ?? '', priority: entry.priority ?? ''});
    }
  }
  return {
    getPropertyValue(prop) {
      return map.get(prop)?.value ?? '';
    },
    getPropertyPriority(prop) {
      return map.get(prop)?.priority ?? '';
    },
    setProperty(prop, value, priority = '') {
      map.set(prop, {value: String(value), priority: String(priority ?? '')});
    },
    removeProperty(prop) {
      map.delete(prop);
    },
  };
}

describe('isFixedContainingBlock', () => {
  it('returns false for ordinary layout containers without fixed-containing properties', () => {
    assert.equal(isFixedContainingBlock({
      transform: 'none',
      filter: 'none',
      backdropFilter: 'none',
      perspective: 'none',
      contain: 'none',
      willChange: 'auto',
    }), false);
    assert.equal(isFixedContainingBlock({contain: 'style', willChange: 'opacity'}), false);
  });

  it('detects transform, filter, backdropFilter, perspective, contain and willChange', () => {
    assert.equal(isFixedContainingBlock({transform: 'translateX(-120px)'}), true);
    assert.equal(isFixedContainingBlock({filter: 'blur(2px)'}), true);
    assert.equal(isFixedContainingBlock({backdropFilter: 'blur(4px)'}), true);
    assert.equal(isFixedContainingBlock({perspective: '800px'}), true);
    assert.equal(isFixedContainingBlock({contain: 'layout'}), true);
    assert.equal(isFixedContainingBlock({contain: 'paint style'}), true);
    assert.equal(isFixedContainingBlock({contain: 'strict'}), true);
    assert.equal(isFixedContainingBlock({contain: 'content'}), true);
    assert.equal(isFixedContainingBlock({willChange: 'transform'}), true);
    assert.equal(isFixedContainingBlock({willChange: 'opacity, filter'}), true);
  });
});

describe('isClippingOverflow', () => {
  it('matches hidden or clip on any axis only', () => {
    assert.equal(isClippingOverflow({overflow: 'hidden'}), true);
    assert.equal(isClippingOverflow({overflowX: 'clip', overflowY: 'visible'}), true);
    assert.equal(isClippingOverflow({overflowY: 'hidden'}), true);
    assert.equal(isClippingOverflow({overflow: 'visible', overflowX: 'auto', overflowY: 'scroll'}), false);
  });
});

describe('createClippingLift', () => {
  it('preserves separate inline overflow-x/overflow-y values and !important priorities across lift/restore', () => {
    const prevDocument = globalThis.document;
    const prevGetComputedStyle = globalThis.getComputedStyle;
    try {
      const body = {parentElement: null, style: createMockStyle()};
      const outerCarousel = {
        parentElement: body,
        style: createMockStyle({'overflow-x': {value: 'hidden', priority: 'important'}}),
        computed: {transform: 'none', overflow: 'hidden', overflowX: 'hidden', overflowY: 'hidden'},
      };
      const transformedCard = {
        parentElement: outerCarousel,
        style: createMockStyle({
          'overflow-x': {value: 'hidden', priority: 'important'},
          'overflow-y': {value: 'auto', priority: ''},
        }),
        computed: {transform: 'translateZ(0)', overflow: 'hidden auto', overflowX: 'hidden', overflowY: 'auto'},
      };
      const target = {parentElement: transformedCard, style: createMockStyle()};

      globalThis.document = {body};
      globalThis.getComputedStyle = (node) => node.computed;

      const lift = createClippingLift(target);
      lift.lift();

      // Transformed containing block is lifted with !important on both axes; outer carousel is untouched.
      assert.equal(transformedCard.style.getPropertyValue('overflow-x'), 'visible');
      assert.equal(transformedCard.style.getPropertyPriority('overflow-x'), 'important');
      assert.equal(transformedCard.style.getPropertyValue('overflow-y'), 'visible');
      assert.equal(transformedCard.style.getPropertyPriority('overflow-y'), 'important');
      assert.equal(outerCarousel.style.getPropertyValue('overflow-x'), 'hidden');
      assert.equal(outerCarousel.style.getPropertyPriority('overflow-x'), 'important');

      // Calling lift() twice is idempotent and does not clobber saved originals.
      lift.lift();
      lift.restore();

      assert.equal(transformedCard.style.getPropertyValue('overflow-x'), 'hidden');
      assert.equal(transformedCard.style.getPropertyPriority('overflow-x'), 'important');
      assert.equal(transformedCard.style.getPropertyValue('overflow-y'), 'auto');
      assert.equal(transformedCard.style.getPropertyPriority('overflow-y'), '');
    } finally {
      globalThis.document = prevDocument;
      globalThis.getComputedStyle = prevGetComputedStyle;
    }
  });

  it('removes lifted inline overflow properties when the containing block had none inline originally', () => {
    const prevDocument = globalThis.document;
    const prevGetComputedStyle = globalThis.getComputedStyle;
    try {
      const body = {parentElement: null, style: createMockStyle()};
      const contained = {
        parentElement: body,
        style: createMockStyle(),
        computed: {contain: 'paint', overflow: 'clip', overflowX: 'clip', overflowY: 'clip'},
      };
      const target = {parentElement: contained, style: createMockStyle()};

      globalThis.document = {body};
      globalThis.getComputedStyle = (node) => node.computed;

      const lift = createClippingLift(target);
      lift.lift();
      assert.equal(contained.style.getPropertyValue('overflow-x'), 'visible');
      assert.equal(contained.style.getPropertyValue('overflow-y'), 'visible');

      lift.restore();
      assert.equal(contained.style.getPropertyValue('overflow-x'), '');
      assert.equal(contained.style.getPropertyPriority('overflow-x'), '');
      assert.equal(contained.style.getPropertyValue('overflow-y'), '');
      assert.equal(contained.style.getPropertyPriority('overflow-y'), '');
    } finally {
      globalThis.document = prevDocument;
      globalThis.getComputedStyle = prevGetComputedStyle;
    }
  });
});
