import {barShift} from '@webconsulting/visual-editor-enhancements/Shared/bar-occlusion.js';

/**
 * Keeps every shown action bar out from under what the site keeps on screen
 * - a fixed or sticky header, a bar stuck below it, a fixed footer bar or a
 * fixed side element - without patching the Visual Editor.
 *
 * The Visual Editor puts a bar on its element's top edge, or pins it at the
 * viewport's top (y = 0) when that edge is scrolled away. Both places can lie
 * under a sticky header (measured on the lab's Desiderio pages: every bar of
 * a page whose elements are taller than the frame). This module measures the
 * site's fixed and sticky boxes, asks Shared/bar-occlusion.js for the shift
 * and applies it with the CSS `translate` property on the bar, so the
 * vendor's own `top`/`bottom` stay untouched and a vendor update of them is
 * simply measured again.
 *
 * Found by measuring, never by a theme's class names: every element of the
 * page whose computed position is fixed or sticky (outside the editor's own
 * chrome), plus its absolutely or fixed positioned descendants (a mega menu
 * hanging below a header). Rects are read live on every placement, so a
 * header that shrinks, grows or hides on scroll is followed; the candidate
 * list is rebuilt when the page's DOM changes (throttled to 250 ms) and on resize.
 *
 * Placement runs in one animation frame after scroll (any scroller), resize,
 * a size change of a candidate (ResizeObserver) and a class or style change
 * of a bar (the vendor shows and moves it). Only shown bars are measured:
 * hovered, focused within, or of a hidden element (the vendor always shows
 * those). A bar that needs no shift has no translate at all, so on a site
 * without fixed or sticky boxes nothing differs from the Visual Editor.
 */

const IGNORED_ANCESTORS = 've-editable-text, ve-editable-rich-text, .ck-editor, [class^="ck"], [class*=" ck"], [data-ve-balloon-host]';
const CHROME = (element) => element.localName.startsWith('ve-')
  || element.closest(IGNORED_ANCESTORS) !== null;

/**
 * True when a MutationObserver target belongs to the editor's own chrome or
 * to an inline editable (typing in text / CKEditor must never trigger a 250ms
 * TreeWalker rescan).
 * @param {Node|null} target
 * @return {boolean}
 */
export function isIgnoredPlacementMutationTarget(target) {
  const element = target instanceof Element ? target : target?.parentElement ?? null;
  return element === null || CHROME(element);
}

class ActionBarPlacement {
  /** @param {Document} doc */
  constructor(doc) {
    this.doc = doc;
    this.frame = 0;
    this.scanTimer = 0;
    /** @type {Element[]} */
    this.candidates = [];
    /** @type {Set<Element>} bars that carry a shift now */
    this.shifted = new Set();
    /** @type {WeakSet<Element>} bars whose class/style changes are observed */
    this.observed = new WeakSet();
    this.resizeObserver = new ResizeObserver(() => this.schedule());
    this.barObserver = new MutationObserver(() => this.schedule());
  }

  install() {
    const view = this.doc.defaultView;
    const capture = {capture: true, passive: true};
    this.doc.addEventListener('scroll', () => this.schedule(), capture);
    view?.addEventListener('resize', () => { this.rescan(); this.schedule(); }, {passive: true});
    new MutationObserver((records) => {
      // The editor's own chrome and inline editables change all the time while
      // typing; only the page's layout DOM matters. Throttled, not debounced:
      // a page that never stops changing (sliders, counters, a shrinking
      // header) must still be rescanned.
      if (this.scanTimer === 0 && records.some((record) => !isIgnoredPlacementMutationTarget(record.target))) {
        this.scanTimer = setTimeout(() => { this.scanTimer = 0; this.rescan(); this.schedule(); }, 250);
      }
    }).observe(this.doc.body, {childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'open']});
    this.rescan();
    this.schedule();
  }

  /** @param {Element} element a ve-content-element */
  track(element) {
    const bar = element.shadowRoot?.querySelector('.action-bar');
    if (bar && !this.observed.has(bar)) {
      this.observed.add(bar);
      this.barObserver.observe(bar, {attributes: true, attributeFilter: ['class', 'style']});
      this.schedule();
    }
  }

  /** The site's fixed and sticky boxes and the positioned boxes hanging from them. */
  rescan() {
    const found = [];
    const walker = this.doc.createTreeWalker(this.doc.body, NodeFilter.SHOW_ELEMENT, {
      acceptNode: (node) => (CHROME(node) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const position = getComputedStyle(node).position;
      if (position === 'fixed' || position === 'sticky') {
        found.push(node);
        for (const child of node.querySelectorAll('*')) {
          const childPosition = getComputedStyle(child).position;
          if (childPosition === 'absolute' || childPosition === 'fixed') {
            found.push(child);
          }
        }
      }
    }
    for (const old of this.candidates) {
      if (!found.includes(old)) {
        this.resizeObserver.unobserve(old);
      }
    }
    for (const node of found) {
      if (!this.candidates.includes(node)) {
        this.resizeObserver.observe(node);
      }
    }
    this.candidates = found;
  }

  schedule() {
    if (this.frame === 0) {
      this.frame = requestAnimationFrame(() => {
        this.frame = 0;
        this.place();
      });
    }
  }

  /**
   * @param {Element|null} [host] the bar's content element (optional)
   * @return {Array<{left: number, top: number, right: number, bottom: number}>}
   */
  occludersFor(host = null) {
    const boxes = [];
    for (const node of this.candidates) {
      if (!node.isConnected || (host !== null && (node.contains(host) || host.contains(node)))) {
        continue;
      }
      const style = getComputedStyle(node);
      // pointer-events: none still covers: a header whose outer sticky box lets
      // the pointer through while its inner bar takes it (Desiderio, scrolled).
      if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) {
        continue;
      }
      const rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        boxes.push({left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom});
      }
    }
    return boxes;
  }

  /**
   * Safe top offset (px) below any fixed/sticky site header overlapping `box`
   * horizontally (0 when no header covers that horizontal span).
   * @param {{left: number, top: number, right: number, bottom: number}} box
   * @param {Element|null} [excludeHost]
   * @return {number}
   */
  topSafeFor(box, excludeHost = null) {
    const root = this.doc.documentElement;
    const viewport = {
      width: root.clientWidth || this.doc.defaultView?.innerWidth || 0,
      height: root.clientHeight || this.doc.defaultView?.innerHeight || 0,
    };
    if (viewport.width <= 0 || viewport.height <= 0) {
      return 0;
    }
    const paddingTop = parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
    return barShift(box, this.occludersFor(excludeHost), viewport, paddingTop).topSafe;
  }

  place() {
    const root = this.doc.documentElement;
    const viewport = {width: root.clientWidth, height: root.clientHeight};
    const paddingTop = parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
    const active = new Set();
    const shownBoxes = [];
    for (const host of this.doc.querySelectorAll('ve-content-element')) {
      const bar = host.shadowRoot?.querySelector('.action-bar');
      if (!bar) {
        continue;
      }
      this.track(host);
      const barStyle = getComputedStyle(bar);
      const shown = bar.classList.contains('hovered')
        || bar.classList.contains('hidden')
        || (host.matches(':focus-within') && parseFloat(barStyle.opacity) > 0);
      if (!shown || bar.classList.contains('dragAndDropActive')) {
        continue;
      }
      active.add(bar);
      const rect = bar.getBoundingClientRect();
      const [tx = 0, ty = 0] = (barStyle.translate || 'none').split(' ').map((value) => parseFloat(value) || 0);
      const natural = {left: rect.left - tx, top: rect.top - ty, right: rect.right - tx, bottom: rect.bottom - ty};
      const {dx, dy} = barShift(natural, this.occludersFor(host), viewport, paddingTop);
      this.apply(bar, dx, dy);
      if (dx !== 0 || dy !== 0) {
        // Only a bar this module moved claims its new place from the editor's
        // own appenders; where the Visual Editor itself puts a bar, 1.7's
        // arrangement stays (an appender just outside an element's top edge).
        shownBoxes.push({left: natural.left + dx, top: natural.top + dy, right: natural.right + dx, bottom: natural.bottom + dy});
      }
    }
    for (const bar of [...this.shifted]) {
      if (!active.has(bar)) {
        this.apply(bar, 0, 0);
      }
    }
    this.clearOwnChrome(shownBoxes);
  }

  /**
   * The editor's own floating "Add entry" buttons (ve-row-appender, above the
   * page at z-index 100000) step aside where a bar moved here lies over them: the
   * bar must stay usable, and a pointer crossing such a button on its way to
   * the bar would leave the element and hide the bar.
   * @param {Array<{left: number, top: number, right: number, bottom: number}>} boxes
   */
  clearOwnChrome(boxes) {
    for (const layer of this.doc.querySelectorAll('ve-row-appender')) {
      // The appender places itself in its own scroll handler: follow its moves.
      if (layer.shadowRoot && !this.observed.has(layer)) {
        this.observed.add(layer);
        this.barObserver.observe(layer.shadowRoot, {subtree: true, childList: true, attributes: true, attributeFilter: ['style']});
      }
      for (const button of layer.shadowRoot?.querySelectorAll('.appender') ?? []) {
        const rect = button.getBoundingClientRect();
        const covered = rect.width > 0 && boxes.some((box) => box.left < rect.right && rect.left < box.right && box.top < rect.bottom && rect.top < box.bottom);
        if (covered !== button.hasAttribute('data-ve-under-bar')) {
          button.toggleAttribute('data-ve-under-bar', covered);
        }
      }
    }
  }

  apply(bar, dx, dy) {
    if (dx === 0 && dy === 0) {
      if (this.shifted.delete(bar)) {
        bar.style.removeProperty('translate');
        bar.removeAttribute('data-ve-bar-shifted');
      }
      return;
    }
    const value = `${dx}px ${dy}px`;
    if (bar.style.getPropertyValue('translate') !== value) {
      bar.style.setProperty('translate', value);
      bar.setAttribute('data-ve-bar-shifted', '');
    }
    this.shifted.add(bar);
  }
}

/** @type {WeakMap<Document, ActionBarPlacement>} */
const installed = new WeakMap();

/**
 * Idempotent: one placement per document.
 * @param {Document} doc
 * @return {ActionBarPlacement}
 */
export function installActionBarPlacement(doc = document) {
  let placement = installed.get(doc);
  if (placement === undefined) {
    placement = new ActionBarPlacement(doc);
    placement.install();
    installed.set(doc, placement);
    // For diagnosis in the browser's console and the specs.
    Object.defineProperty(doc.defaultView, 'veActionBarPlacement', {value: placement, configurable: true});
  }
  return placement;
}

/**
 * Returns the sticky/fixed header safe top offset (px) for a horizontal box in
 * `doc`, or 0 when placement is not installed or no header overlaps the box.
 * @param {Document} doc
 * @param {{left: number, top: number, right: number, bottom: number}} box
 * @param {Element|null} [excludeHost]
 * @return {number}
 */
export function getTopSafe(doc = document, box, excludeHost = null) {
  const placement = installed.get(doc);
  return placement ? placement.topSafeFor(box, excludeHost) : 0;
}
