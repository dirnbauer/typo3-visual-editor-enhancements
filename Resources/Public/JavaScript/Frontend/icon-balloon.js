import {placeBalloon} from '@webconsulting/visual-editor-enhancements/Shared/balloon-placement.js';

/**
 * Text balloons for the icon-only controls of the edit frame: the name of
 * the control in a small balloon above it (below when there is no room
 * above), shown at once on pointer hover or keyboard focus and, on touch,
 * after a long press.
 *
 * Opt-in by markup: a control carries `data-ve-balloon` (its value is the
 * text; empty means the control's aria-label) and optionally
 * `data-ve-balloon-detail` (a second line, e.g. why the action is refused).
 * One document-level listener per event finds the control through
 * `composedPath()`, so controls inside any open shadow root - the vendor's
 * content elements, our Lit components - need no listener of their own.
 *
 * Why it cannot be clipped: the balloon is ONE element, a child of <body>,
 * shown with the Popover API (`popover="manual"`). An open popover is in the
 * browser's top layer: above every z-index and stacking context of the page,
 * outside every `overflow: hidden` or `transform`ed ancestor (the vendor's
 * action bar has `backdrop-filter`, which would capture a fixed child), and
 * positioned against the frame's viewport. Its place is measured
 * (Shared/balloon-placement.js) from the control's border box, so it always
 * lies inside that viewport. Browsers without the Popover API get the same
 * element with `position: fixed` and the highest z-index on <html>.
 *
 * Accessibility: the balloon is `aria-hidden` - the control's accessible name
 * is unchanged and is not announced a second time. It never takes focus and
 * never receives the pointer (`pointer-events: none`), so it cannot block a
 * click. It goes away on pointer leave, blur, Escape, scroll, wheel, resize
 * and when the control is used.
 */

const LONG_PRESS_MS = 500;
const TOUCH_SLOP_PX = 10;
const TOUCH_HIDE_MS = 2500;

const STYLE = `
.balloon {
  --ve-balloon-bg: light-dark(#1f1f1f, #f4f4f5);
  --ve-balloon-fg: light-dark(#ffffff, #18181b);
  --ve-balloon-detail: light-dark(#d4d4d4, #3f3f46);
  --ve-balloon-ring: light-dark(rgb(255 255 255 / .38), rgb(0 0 0 / .5));
  position: relative;
  box-sizing: border-box;
  max-width: min(320px, calc(100vw - 8px));
  padding: 4px 8px;
  border-radius: 6px;
  background: var(--ve-balloon-bg);
  color: var(--ve-balloon-fg);
  box-shadow: 0 0 0 1px var(--ve-balloon-ring), 0 4px 14px rgb(0 0 0 / .28);
  font-family: var(--ve-t3-font-family, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif);
  font-size: 12px;
  font-weight: 500;
  font-style: normal;
  line-height: 16px;
  letter-spacing: .01em;
  text-align: center;
  text-transform: none;
  white-space: normal;
  overflow-wrap: anywhere;
  opacity: 1;
  transition: opacity .08s ease-out;
}
@supports not (color: light-dark(#000, #fff)) {
  .balloon {
    --ve-balloon-bg: #1f1f1f;
    --ve-balloon-fg: #ffffff;
    --ve-balloon-detail: #d4d4d4;
    --ve-balloon-ring: rgb(255 255 255 / .38);
  }
}
@starting-style { .balloon { opacity: 0; } }
.detail { display: block; color: var(--ve-balloon-detail); font-weight: 400; }
.detail:empty { display: none; }
.arrow {
  position: absolute;
  left: var(--ve-balloon-arrow, 50%);
  width: 0;
  height: 0;
  margin-left: -5px;
  border: 5px solid transparent;
}
:host([data-side="top"]) .arrow { top: 100%; border-top-color: var(--ve-balloon-bg); }
:host([data-side="bottom"]) .arrow { bottom: 100%; border-bottom-color: var(--ve-balloon-bg); }
@media (prefers-reduced-motion: reduce) { .balloon { transition: none; } }
@media (forced-colors: active) {
  .balloon { background: Canvas; color: CanvasText; border: 1px solid CanvasText; }
  .detail { color: CanvasText; }
  :host([data-side="top"]) .arrow { border-top-color: CanvasText; }
  :host([data-side="bottom"]) .arrow { border-bottom-color: CanvasText; }
}
`;

/** Host styles that page CSS must never change (inline !important wins over author rules). */
const HOST_STYLE = {
  'color-scheme': 'var(--ve-t3-color-scheme, light dark)',
  'position': 'fixed',
  'inset': 'auto',
  'margin': '0',
  'padding': '0',
  'border': '0',
  'background': 'transparent',
  'overflow': 'visible',
  'width': 'max-content',
  'height': 'auto',
  'max-width': 'calc(100vw - 8px)',
  'pointer-events': 'none',
  'user-select': 'none',
  'z-index': '2147483647',
  'transform': 'none',
  'filter': 'none',
  'opacity': '1',
  'visibility': 'visible',
  'contain': 'layout style',
};

const supportsPopover = () => typeof HTMLElement !== 'undefined' && Object.hasOwn(HTMLElement.prototype, 'popover');

/**
 * @param {Element} control
 * @return {string}
 */
export function balloonText(control) {
  const own = control.getAttribute('data-ve-balloon');
  return (own && own.trim() !== '' ? own : control.getAttribute('aria-label') ?? '').trim();
}

/**
 * A bar whose label mode shows text (caption, inline, stacked - and the
 * balloon mode on touch screens, where the label stylesheet switches to the
 * inline names) needs no balloon.
 * @param {Element} control
 */
function labelledByBar(control) {
  const bar = control.closest('[data-ve-labels]');
  if (bar === null) {
    return false;
  }
  return bar.getAttribute('data-ve-labels') !== 'balloon' || !!globalThis.matchMedia?.('(hover: none)').matches;
}

class IconBalloon {
  /** @param {Document} doc */
  constructor(doc) {
    this.doc = doc;
    this.host = null;
    this.text = null;
    this.detail = null;
    /** @type {Element|null} */
    this.control = null;
    /** @type {'pointer'|'focus'|'touch'|null} */
    this.source = null;
    /** @type {Element|null} a control whose balloon was dismissed (Escape, use) until the pointer or focus leaves it */
    this.dismissed = null;
    /** @type {'pointer'|'focus'|'touch'|null} how the dismissed balloon had been shown: a keyboard dismissal does not hold off the pointer */
    this.dismissedSource = null;
    this.frame = 0;
    this.lastRect = '';
    this.press = null;
    this.touchTimer = 0;
    /** @type {{control: Element, source: string, frames: number}|null} a control still fading in under the pointer */
    this.pending = null;
  }

  install() {
    const doc = this.doc;
    const capture = {capture: true, passive: true};
    // pointermove as well: Chrome does not always fire pointerover when the
    // pointer enters a control inside a shadow root that just became
    // hit-testable (the vendor's action bar switches pointer-events on hover).
    doc.addEventListener('pointerover', (event) => this.#onPointerOver(event), capture);
    doc.addEventListener('pointermove', (event) => this.#onPointerOver(event), capture);
    doc.addEventListener('pointerout', (event) => {
      if (event.relatedTarget === null && this.source === 'pointer') {
        this.hide();
      }
    }, capture);
    doc.addEventListener('focusin', (event) => this.#onFocusIn(event), capture);
    doc.addEventListener('focusout', (event) => this.#onFocusOut(event), capture);
    const onEscape = (event) => {
      if (event.key === 'Escape' && this.control !== null) {
        event.preventDefault();
        event.stopPropagation();
        this.dismissed = this.control;
        this.dismissedSource = this.source;
        this.hide();
      }
    };
    doc.addEventListener('keydown', onEscape, {capture: true});
    this.#listenInParents(onEscape);
    doc.addEventListener('pointerdown', (event) => this.#onPointerDown(event), capture);
    doc.addEventListener('pointerup', () => this.#cancelPress(), capture);
    doc.addEventListener('pointercancel', () => this.#cancelPress(), capture);
    doc.addEventListener('pointermove', (event) => this.#onPointerMove(event), capture);
    doc.addEventListener('click', (event) => {
      const control = this.#controlFrom(event);
      if (control !== null && control === this.control) {
        this.dismissed = control;
        this.dismissedSource = 'pointer';
        this.hide();
      }
    }, capture);
    doc.addEventListener('contextmenu', (event) => {
      // A long press on a control shows the balloon, not the browser's menu.
      if (this.source === 'touch' && this.#controlFrom(event) === this.control) {
        event.preventDefault();
      }
    }, {capture: true});
    const hideOnMove = () => this.hide();
    doc.addEventListener('scroll', hideOnMove, capture);
    doc.addEventListener('wheel', hideOnMove, capture);
    doc.defaultView?.addEventListener('resize', hideOnMove, {passive: true});
    doc.defaultView?.addEventListener('blur', hideOnMove);
  }

  /**
   * The pointer can rest on a control in this frame while the keyboard focus
   * is still in the backend around it (module shell, module content): Escape
   * must dismiss the balloon from there too (WCAG 1.4.13). Same-origin
   * parents only; the listeners go with this document.
   * @param {(event: KeyboardEvent) => void} onEscape
   */
  #listenInParents(onEscape) {
    const parents = [];
    for (let view = this.doc.defaultView; view && view.parent !== view; view = view.parent) {
      try {
        view.parent.document.addEventListener('keydown', onEscape, true);
        parents.push(view.parent.document);
      } catch {
        break;
      }
    }
    this.doc.defaultView?.addEventListener('pagehide', () => {
      for (const parent of parents) {
        parent.removeEventListener('keydown', onEscape, true);
      }
    }, {once: true});
  }

  /**
   * @param {Event} event
   * @return {Element|null} the nearest balloon control on the event's composed path
   */
  #controlFrom(event) {
    for (const node of event.composedPath()) {
      if (!(node instanceof Element)) {
        continue;
      }
      if (node === this.host) {
        return null;
      }
      if (node.hasAttribute('data-ve-balloon')) {
        return labelledByBar(node) || balloonText(node) === '' ? null : node;
      }
    }
    return null;
  }

  #onPointerOver(event) {
    if (event.pointerType === 'touch') {
      return;
    }
    const control = this.#controlFrom(event);
    if (control !== null && control === this.control && this.source === 'pointer') {
      return;
    }
    if (control === null) {
      if (this.dismissed !== null && !event.composedPath().includes(this.dismissed)) {
        this.dismissed = null;
      }
      if (this.source !== 'focus') {
        this.hide();
      }
      return;
    }
    if (control === this.dismissed && this.dismissedSource !== 'focus') {
      return;
    }
    this.dismissed = null;
    this.show(control, 'pointer');
  }

  #onFocusIn(event) {
    const control = this.#controlFrom(event);
    if (control === null) {
      if (this.source === 'focus') {
        this.hide();
      }
      return;
    }
    this.dismissed = null;
    // Keyboard focus only: a click focuses the control too, and the click
    // itself ends the balloon.
    const focused = event.composedPath()[0];
    if (focused instanceof Element && focused.matches(':focus-visible')) {
      this.show(control, 'focus');
    }
  }

  #onFocusOut(event) {
    if (this.source !== 'focus') {
      return;
    }
    const next = event.relatedTarget;
    if (!(next instanceof Node) || !this.control?.contains(next)) {
      this.hide();
    }
  }

  #onPointerDown(event) {
    const control = this.#controlFrom(event);
    if (event.pointerType !== 'touch') {
      if (control !== null) {
        this.dismissed = control;
        this.dismissedSource = 'pointer';
      }
      this.hide();
      return;
    }
    this.#cancelPress();
    if (this.source === 'touch') {
      this.hide();
    }
    if (control === null) {
      return;
    }
    this.press = {control, x: event.clientX, y: event.clientY,
      timer: setTimeout(() => {
        this.press = null;
        this.show(control, 'touch');
        clearTimeout(this.touchTimer);
        this.touchTimer = setTimeout(() => this.source === 'touch' && this.hide(), TOUCH_HIDE_MS);
      }, LONG_PRESS_MS)};
  }

  #onPointerMove(event) {
    if (this.press !== null && Math.hypot(event.clientX - this.press.x, event.clientY - this.press.y) > TOUCH_SLOP_PX) {
      this.#cancelPress();
    }
  }

  #cancelPress() {
    if (this.press !== null) {
      clearTimeout(this.press.timer);
      this.press = null;
    }
  }

  #ensureHost() {
    if (this.host?.isConnected) {
      return this.host;
    }
    const host = this.doc.createElement('ve-icon-balloon');
    host.setAttribute('aria-hidden', 'true');
    host.setAttribute('data-ve-balloon-host', '');
    for (const [property, value] of Object.entries(HOST_STYLE)) {
      host.style.setProperty(property, value, 'important');
    }
    if (supportsPopover()) {
      host.popover = 'manual';
    } else {
      host.style.setProperty('display', 'none', 'important');
    }
    const root = host.attachShadow({mode: 'open'});
    root.innerHTML = `<style>${STYLE}</style><div class="balloon" part="balloon"><span class="text"></span><span class="detail"></span><span class="arrow"></span></div>`;
    this.text = root.querySelector('.text');
    this.detail = root.querySelector('.detail');
    (supportsPopover() ? this.doc.body : this.doc.documentElement).appendChild(host);
    this.host = host;
    return host;
  }

  /**
   * @param {Element} control
   * @param {'pointer'|'focus'|'touch'} source
   */
  show(control, source) {
    const text = balloonText(control);
    if (text === '') {
      this.hide();
      return;
    }
    if (!this.#visible(control)) {
      this.hide();
      // A control that fades in on hover (the library's zoom button, a bar
      // the vendor just revealed) is still at opacity 0 when the pointer
      // arrives: try again for a few frames instead of waiting for a move.
      this.pending = {control, source, frames: 0};
      this.frame = requestAnimationFrame(() => this.#retry());
      return;
    }
    this.pending = null;
    const host = this.#ensureHost();
    this.control = control;
    this.source = source;
    this.text.textContent = text;
    this.detail.textContent = (control.getAttribute('data-ve-balloon-detail') ?? '').trim();
    host.setAttribute('data-ve-balloon-for', text);
    if (supportsPopover()) {
      if (host.matches(':popover-open')) {
        // Re-open: the newest top-layer entry is painted on top - also above
        // a panel or menu opened after the balloon was first shown.
        host.hidePopover();
      }
      host.showPopover();
    } else {
      host.style.setProperty('display', 'block', 'important');
    }
    this.lastRect = '';
    this.#place();
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.#follow());
  }

  #retry() {
    const pending = this.pending;
    if (pending === null) {
      return;
    }
    if (this.#visible(pending.control)) {
      this.pending = null;
      this.show(pending.control, pending.source);
      return;
    }
    if (++pending.frames > 30) {
      this.pending = null;
      return;
    }
    this.frame = requestAnimationFrame(() => this.#retry());
  }

  hide() {
    cancelAnimationFrame(this.frame);
    this.pending = null;
    clearTimeout(this.touchTimer);
    this.control = null;
    this.source = null;
    const host = this.host;
    if (host === null) {
      return;
    }
    host.removeAttribute('data-ve-balloon-for');
    if (supportsPopover()) {
      if (host.matches(':popover-open')) {
        host.hidePopover();
      }
    } else {
      host.style.setProperty('display', 'none', 'important');
    }
  }

  /** @param {Element} control */
  #visible(control) {
    if (!control.isConnected || control.getAttribute('aria-hidden') === 'true') {
      return false;
    }
    if (typeof control.checkVisibility === 'function'
      && !control.checkVisibility({opacityProperty: true, visibilityProperty: true})) {
      return false;
    }
    const rect = control.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  #place() {
    const control = this.control;
    const host = this.host;
    if (control === null || host === null) {
      return;
    }
    const rect = control.getBoundingClientRect();
    const key = `${rect.left},${rect.top},${rect.width},${rect.height}`;
    if (key === this.lastRect) {
      return;
    }
    this.lastRect = key;
    const root = this.doc.documentElement;
    const viewport = {width: root.clientWidth || this.doc.defaultView.innerWidth, height: root.clientHeight || this.doc.defaultView.innerHeight};
    host.style.setProperty('left', '0px', 'important');
    host.style.setProperty('top', '0px', 'important');
    const size = host.getBoundingClientRect();
    const placement = placeBalloon(rect, {width: size.width, height: size.height}, viewport);
    host.setAttribute('data-side', placement.side);
    host.style.setProperty('left', `${placement.left}px`, 'important');
    host.style.setProperty('top', `${placement.top}px`, 'important');
    host.style.setProperty('--ve-balloon-arrow', `${placement.arrowLeft}px`);
  }

  /** While shown: follow a moving control, go away with a vanished one. */
  #follow() {
    if (this.control === null) {
      return;
    }
    if (!this.#visible(this.control)) {
      this.hide();
      return;
    }
    this.#place();
    this.frame = requestAnimationFrame(() => this.#follow());
  }
}

/** @type {WeakMap<Document, IconBalloon>} */
const installed = new WeakMap();

/**
 * Idempotent: one balloon per document.
 * @param {Document} doc
 * @return {IconBalloon}
 */
export function installIconBalloons(doc = document) {
  let balloon = installed.get(doc);
  if (balloon === undefined) {
    balloon = new IconBalloon(doc);
    balloon.install();
    installed.set(doc, balloon);
  }
  return balloon;
}
