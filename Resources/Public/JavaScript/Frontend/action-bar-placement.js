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

const CHROME = (element) => element.localName.startsWith('ve-')
  || element.closest('[class^="ck"], [class*=" ck"], [data-ve-balloon-host]') !== null;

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
      // The editor's own chrome changes all the time; only the page's DOM matters.
      // Throttled, not debounced: a page that never stops changing (sliders,
      // counters, a shrinking header) must still be rescanned.
      if (this.scanTimer === 0 && records.some((record) => record.target instanceof Element && !CHROME(record.target))) {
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
   * @param {Element} host the bar's content element
   * @return {Array<{left: number, top: number, right: number, bottom: number}>}
   */
  occludersFor(host) {
    const boxes = [];
    for (const node of this.candidates) {
      if (!node.isConnected || node.contains(host) || host.contains(node)) {
        continue;
      }
      const style = getComputedStyle(node);
      if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0 || style.pointerEvents === 'none') {
        continue;
      }
      const rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        boxes.push({left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom});
      }
    }
    return boxes;
  }

  place() {
    const root = this.doc.documentElement;
    const viewport = {width: root.clientWidth, height: root.clientHeight};
    const paddingTop = parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
    const active = new Set();
    for (const host of this.doc.querySelectorAll('ve-content-element')) {
      const bar = host.shadowRoot?.querySelector('.action-bar');
      if (!bar) {
        continue;
      }
      this.track(host);
      const shown = bar.classList.contains('hovered') || bar.classList.contains('hidden') || host.matches(':focus-within');
      if (!shown || bar.classList.contains('dragAndDropActive')) {
        continue;
      }
      active.add(bar);
      const rect = bar.getBoundingClientRect();
      const [tx = 0, ty = 0] = (getComputedStyle(bar).translate || 'none').split(' ').map((value) => parseFloat(value) || 0);
      const natural = {left: rect.left - tx, top: rect.top - ty, right: rect.right - tx, bottom: rect.bottom - ty};
      const {dx, dy} = barShift(natural, this.occludersFor(host), viewport, paddingTop);
      this.apply(bar, dx, dy);
    }
    for (const bar of [...this.shifted]) {
      if (!active.has(bar)) {
        this.apply(bar, 0, 0);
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
  }
  return placement;
}
