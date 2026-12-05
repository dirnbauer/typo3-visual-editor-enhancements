import {fieldChooserTables, isFieldChooserEnabled} from '@webconsulting/visual-editor-enhancements/Shared/config.js';
import {fetchFieldOptions, hasFieldOptions} from '@webconsulting/visual-editor-enhancements/Shared/field-options-cache.js';

/**
 * Makes the field settings panel open at once (owner, 2026-12-05: "the
 * dropdown takes very long"). Measured on a quiet lab: 307 ms from the first
 * click to content - ten lazily imported script modules, then the
 * ?veFieldOptions request (a full frontend request, ~160 ms) - and far more
 * on a loaded server with cold caches. Two things move off the click:
 *
 *  1. The panel's module graph is imported once the edit frame is idle after
 *     load (requestIdleCallback, 3 s fallback; never before `load`, so the
 *     page becomes interactive without an extra request), and at the latest
 *     when the pointer rests on an element.
 *  2. The field options of an element are requested when the pointer rests on
 *     it or the keyboard focus enters it for DWELL_MS: sweeping across the
 *     page requests nothing. At most MAX_IN_FLIGHT requests run at once; a
 *     newer intent replaces a queued older one. The shared promise cache
 *     (Shared/field-options-cache.js) hands the answer to the panel and to the
 *     context chip, which shares this limiter.
 *
 * The page-level collection index (config `collectionTypes`) only names
 * collection fields; the panel needs the values and items of every field,
 * so it cannot replace the request.
 */

export const DWELL_MS = 250;
export const MAX_IN_FLIGHT = 2;

let modulePromise = null;
let inFlight = 0;
/** @type {Array<() => void>} */
const queue = [];
/** @type {WeakSet<Element>} */
const wired = new WeakSet();

/** Imports the panel's module graph once. */
export function preloadFieldChooserModules() {
  modulePromise ??= import('@webconsulting/visual-editor-enhancements/Frontend/components/ve-field-chooser.js').catch(() => {
    modulePromise = null;
  });
  return modulePromise;
}

/** After `load` and when the frame is idle: no request competes with the page itself. */
export function preloadWhenIdle(win = window) {
  if (!isFieldChooserEnabled()) {
    return;
  }
  const idle = () => (typeof win.requestIdleCallback === 'function'
    ? win.requestIdleCallback(() => preloadFieldChooserModules(), {timeout: 3000})
    : win.setTimeout(() => preloadFieldChooserModules(), 1500));
  if (win.document.readyState === 'complete') {
    idle();
  } else {
    win.addEventListener('load', idle, {once: true});
  }
}

/**
 * fetchFieldOptions through the shared limiter: a cached record resolves at
 * once, otherwise the request waits for one of the MAX_IN_FLIGHT slots.
 * @param {string} table
 * @param {number} uid
 * @return {Promise<object>}
 */
export function limitedFieldOptions(table, uid) {
  if (hasFieldOptions(table, uid)) {
    return fetchFieldOptions(table, uid);
  }
  return new Promise((resolve, reject) => {
    const run = () => {
      inFlight++;
      fetchFieldOptions(table, uid).then(resolve, reject).finally(() => {
        inFlight--;
        queue.shift()?.();
      });
    };
    if (inFlight < MAX_IN_FLIGHT) {
      run();
    } else {
      // A newer intent replaces an older queued one: only the latest
      // hovered element is worth fetching when the pointer moved on.
      queue.length = 0;
      queue.push(run);
    }
  });
}

/** Introspection for the specs. */
export function limiterState() {
  return {inFlight, queued: queue.length};
}

/**
 * Dwell-based prefetch for one content element; idempotent.
 * @param {Element} element a ve-content-element
 */
export function prefetchOnIntent(element) {
  if (wired.has(element) || !isFieldChooserEnabled()
    || !fieldChooserTables().includes(element.getAttribute('table')) || !element.hasAttribute('canModifyRecord')) {
    return;
  }
  wired.add(element);
  let timer = 0;
  const start = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      preloadFieldChooserModules();
      limitedFieldOptions(element.getAttribute('table'), Number(element.getAttribute('uid'))).catch(() => {});
    }, DWELL_MS);
  };
  const stop = (event) => {
    if (event.type === 'focusout' && event.relatedTarget instanceof Node && element.contains(event.relatedTarget)) {
      return;
    }
    clearTimeout(timer);
  };
  element.addEventListener('pointerenter', start);
  element.addEventListener('focusin', start);
  element.addEventListener('pointerleave', stop);
  element.addEventListener('focusout', stop);
}
