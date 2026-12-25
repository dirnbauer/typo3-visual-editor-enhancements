import {dataHandlerStore} from '@typo3/visual-editor/Frontend/stores/data-handler-store';
import {useDataHandler} from '@typo3/visual-editor/Backend/use-data-handler';
import {onMessage, sendMessage} from '@typo3/visual-editor/Shared/iframe-messaging';
import {contentAddedFeedback} from '@webconsulting/visual-editor-enhancements/Shared/config.js';
import {translate} from '@webconsulting/visual-editor-enhancements/Shared/dom-utils.js';
import {confirmWithCoreModal} from '@webconsulting/visual-editor-enhancements/Shared/confirm-delete.js';
import {
  clipLineRect,
  findLegacyDropZone,
  findNearestDropTarget,
  isAwayFromTarget,
  keepLineOnScreen,
  NO_SHIFT,
  spreadCoincidentLines,
} from '@webconsulting/visual-editor-enhancements/Shared/drop-zone-targeting.js';
import {enhanceAllDropZones, isLineDropZone} from '@webconsulting/visual-editor-enhancements/Frontend/drop-zone-visibility.js';

/**
 * Dropping a library card onto one of the Visual Editor's own <ve-drop-zone>
 * targets. Dual-compatible across Visual Editor <= 1.12 (30px hover boxes with
 * `_dragOver` / `isDragHovering`) and Visual Editor 1.13+ (line drop zones
 * with `isTarget` / `isDimmed` / `shift` / `placeLabel` / `updatePlacement`).
 */

/**
 * The text/ve-drag payload read by <ve-drop-zone>. `uid: -1` never collides
 * with a drop zone's own uid; libraryMode "copy" copies the seeded demo record
 * when one exists (so the element drops in pre-filled, matching its preview),
 * else a new empty element of that type is created.
 * @param {{cType: string, demoUid: number}} item
 */
export function libraryDragData(item) {
  return {
    table: 'tt_content',
    uid: -1,
    CType: item.cType,
    libraryMode: item.demoUid > 0 ? 'copy' : 'new',
    demoUid: item.demoUid,
  };
}

/**
 * Collects all <ve-drop-zone> elements in visual document order across shadow
 * roots and slots (matching Visual Editor's coincident-line document order).
 * @param {Document|ShadowRoot|Element} root
 * @return {Element[]}
 */
export function allDropZones(root = document) {
  const dropZones = [];
  const seenZones = new Set();
  const visitedNodes = new WeakSet();

  const visit = (node) => {
    if (!node || visitedNodes.has(node)) {
      return;
    }
    visitedNodes.add(node);
    if (node instanceof Element) {
      if (node.localName === 've-drop-zone' && !seenZones.has(node)) {
        seenZones.add(node);
        dropZones.push(node);
      }
      if (node.localName === 'slot') {
        for (const assigned of node.assignedElements({flatten: true})) {
          visit(assigned);
        }
        return;
      }
      if (node.shadowRoot) {
        visit(node.shadowRoot);
      }
    }
    const children = node.children ?? [];
    for (const child of children) {
      visit(child);
    }
  };

  visit(root);
  return dropZones;
}

/**
 * The visible drop zone under a point for legacy (Visual Editor <= 1.12)
 * box-style drop zones, with a little leeway around its area; the smallest
 * matching non-zero zone wins so a nested zone beats its container and hidden
 * 0x0 drop zones never win.
 * @param {number} x
 * @param {number} y
 * @return {Element|null}
 */
export function findDropZone(x, y) {
  const entries = [];
  for (const dropZone of allDropZones(document)) {
    if (!dropZone.show) {
      continue;
    }
    const dropArea = dropZone.shadowRoot?.querySelector('.dropArea.visible');
    if (!dropArea) {
      continue;
    }
    entries.push({dropZone, rect: dropArea.getBoundingClientRect()});
  }
  return findLegacyDropZone(entries, x, y, 24);
}

/** @param {Element|null|undefined} area */
function getAreaDepth(area) {
  let depth = 0;
  for (let ancestor = area?.parentElement?.closest('ve-content-area'); ancestor; ancestor = ancestor.parentElement?.closest('ve-content-area')) {
    depth++;
  }
  return depth;
}

/** @param {Element} element */
function getDrawnParent(element) {
  if (element.assignedSlot) {
    return element.assignedSlot;
  }
  if (element.parentElement) {
    return element.parentElement;
  }
  return element.getRootNode()?.host ?? null;
}

/**
 * Ancestors that cut off a drop-zone line (e.g. a slider viewport).
 * @param {Element|null|undefined} host
 * @return {Array<{element: Element, x: boolean, y: boolean}>}
 */
function findCuttingAncestors(host) {
  const ancestors = [];
  if (!host) {
    return ancestors;
  }
  let position = getComputedStyle(host).position;
  for (let element = getDrawnParent(host); element; element = getDrawnParent(element)) {
    if (position === 'fixed' || element === document.body) {
      break;
    }
    const style = getComputedStyle(element);
    if (position === 'absolute' && style.position === 'static') {
      continue;
    }
    position = style.position;
    if (style.display === 'contents' || style.display === 'inline') {
      continue;
    }
    const x = style.overflowX !== 'visible';
    const y = style.overflowY !== 'visible';
    if (x || y) {
      ancestors.push({element, x, y});
    }
  }
  return ancestors;
}

/** @param {number} x @param {number} y */
function isInViewport(x, y) {
  return x > 0 && y > 0 && x < window.innerWidth && y < window.innerHeight;
}

/** @return {Window[]} */
function getAncestorWindows() {
  const ancestors = [];
  for (let frame = window; frame.parent !== frame; frame = frame.parent) {
    ancestors.push(frame.parent);
  }
  return ancestors;
}

/**
 * Coordinates drop-zone targeting for a single Element Library drag (HTML5 or
 * pointer drag). Automatically selects Visual Editor 1.13+ line targeting
 * (nearest in innermost content area, coincident-line spreading, screen-inset
 * clamping, dimming, sticky-header label clamping, full teardown) or Visual
 * Editor <= 1.12 box hit-testing.
 */
export function createLibraryDropController({onClearPointer} = {}) {
  let active = false;
  let isModern = false;
  /** @type {Element[]} */
  let orderedDropZones = [];
  /** @type {Map<Element, Array<{element: Element, x: boolean, y: boolean}>>} */
  let cuttingAncestors = new Map();
  /** @type {Element|null} */
  let target = null;
  /** @type {ResizeObserver|null} */
  let resizeObserver = null;
  /** @type {AbortController|null} */
  let listenersAbort = null;
  let lastPointer = null;
  let scrollRaf = 0;

  const setTarget = (next) => {
    if (next === target) {
      return;
    }
    if (target) {
      if (isModern) {
        target.isTarget = false;
      } else {
        target.isDragHovering = false;
      }
    }
    target = next;
    if (isModern) {
      const targetGroup = target?.shift?.group ?? null;
      for (const dropZone of orderedDropZones) {
        dropZone.isDimmed = isAwayFromTarget(dropZone.shift, targetGroup);
      }
      if (target) {
        target.isTarget = true;
        const selected = target;
        selected.updateComplete?.then(() => {
          if (active && target === selected) {
            selected.placeLabel();
          }
        });
      }
    }
  };

  const clearPointerAndTarget = () => {
    lastPointer = null;
    setTarget(null);
    onClearPointer?.();
  };

  const spreadLines = () => {
    orderedDropZones = orderedDropZones.filter((dropZone) => dropZone.isConnected);
    const spreadZones = [];
    const lines = [];
    const screenWidth = document.documentElement.clientWidth || window.innerWidth;
    for (const dropZone of orderedDropZones) {
      if (!isLineDropZone(dropZone)) {
        continue;
      }
      const line = dropZone.getHorizontalLine?.();
      if (!line) {
        dropZone.shift = NO_SHIFT;
        continue;
      }
      spreadZones.push(dropZone);
      lines.push({...line, depth: getAreaDepth(dropZone.contentArea)});
    }
    const shifts = spreadCoincidentLines(lines);
    for (let index = 0; index < spreadZones.length; index++) {
      spreadZones[index].shift = keepLineOnScreen(lines[index], shifts[index], screenWidth);
    }
  };

  const collectCuttingAncestors = () => {
    cuttingAncestors = new Map();
    for (const dropZone of orderedDropZones) {
      cuttingAncestors.set(dropZone, findCuttingAncestors(dropZone.getRootNode()?.host));
    }
  };

  const refreshModernLayout = ({rescan = false} = {}) => {
    if (!active || !isModern) {
      return;
    }
    if (rescan) {
      orderedDropZones = allDropZones(document);
    } else {
      orderedDropZones = orderedDropZones.filter((dropZone) => dropZone.isConnected);
    }
    for (const dropZone of orderedDropZones) {
      dropZone.updatePlacement?.();
    }
    spreadLines();
    collectCuttingAncestors();
    const targetGroup = target?.shift?.group ?? null;
    for (const dropZone of orderedDropZones) {
      dropZone.isDimmed = isAwayFromTarget(dropZone.shift, targetGroup);
    }
    if (target) {
      target.placeLabel?.();
    }
  };

  const getModernCandidates = () => {
    const candidates = [];
    for (const dropZone of orderedDropZones) {
      if (!dropZone.show || !dropZone.isConnected || !isLineDropZone(dropZone)) {
        continue;
      }
      const line = dropZone.getLineRect();
      if (!line || (line.width === 0 && line.height === 0)) {
        continue;
      }
      const ancestorBoxes = (cuttingAncestors.get(dropZone) ?? [])
        .filter(({element}) => element.isConnected)
        .map(({element, x, y}) => {
          const rect = element.getBoundingClientRect();
          const left = rect.left + element.clientLeft;
          const top = rect.top + element.clientTop;
          return {left, top, right: left + element.clientWidth, bottom: top + element.clientHeight, x, y};
        });
      const visibleLine = clipLineRect(line, ancestorBoxes);
      if (!visibleLine) {
        continue;
      }
      const area = dropZone.contentArea;
      if (!area) {
        continue;
      }
      candidates.push({
        dropZone,
        line: visibleLine,
        area,
        areaRect: area.getBoundingClientRect(),
        areaDepth: getAreaDepth(area),
        group: dropZone.shift?.group ?? null,
      });
    }
    return candidates;
  };

  const start = () => {
    stop();
    active = true;
    document.documentElement.classList.add('ve-library-dragging');
    enhanceAllDropZones(document);
    orderedDropZones = allDropZones(document);
    isModern = orderedDropZones.some(isLineDropZone);
    listenersAbort = new AbortController();
    const {signal} = listenersAbort;

    const onDragLeave = (event) => {
      if (!event.relatedTarget && !isInViewport(event.clientX, event.clientY)) {
        clearPointerAndTarget();
      }
    };
    window.addEventListener('dragleave', onDragLeave, {capture: true, signal});
    for (const ancestor of getAncestorWindows()) {
      try {
        ancestor.addEventListener('dragover', clearPointerAndTarget, {capture: true, signal});
      } catch {
        // cross-origin parent
      }
    }

    if (isModern) {
      spreadLines();
      collectCuttingAncestors();
      for (const dropZone of orderedDropZones) {
        dropZone.isDimmed = isAwayFromTarget(dropZone.shift, null);
      }

      // VE 1.13 positions lines relative to their hosts, so they move with
      // scroll automatically. Coalesce scroll-triggered target updates into
      // one animation frame without re-scanning the DOM or recomputing styles.
      const onScroll = () => {
        if (!active || scrollRaf !== 0) {
          return;
        }
        scrollRaf = requestAnimationFrame(() => {
          scrollRaf = 0;
          if (!active) {
            return;
          }
          if (lastPointer) {
            update(lastPointer.x, lastPointer.y);
          } else if (target) {
            target.placeLabel?.();
          }
        });
      };
      const onResize = () => {
        if (!active) {
          return;
        }
        refreshModernLayout({rescan: true});
        if (lastPointer) {
          update(lastPointer.x, lastPointer.y);
        }
      };
      window.addEventListener('scroll', onScroll, {capture: true, passive: true, signal});
      window.addEventListener('resize', onResize, {passive: true, signal});
      if (typeof ResizeObserver === 'function') {
        resizeObserver = new ResizeObserver(() => refreshModernLayout());
        for (const dropZone of orderedDropZones) {
          const host = dropZone.getRootNode()?.host;
          if (host instanceof Element) {
            resizeObserver.observe(host);
          }
        }
      }
      Promise.all(orderedDropZones.map((zone) => zone.updateComplete ?? Promise.resolve())).then(() => {
        if (active) {
          refreshModernLayout();
          if (lastPointer) {
            update(lastPointer.x, lastPointer.y);
          }
        }
      });
    }
  };

  /**
   * @param {number} x
   * @param {number} y
   * @param {DragEvent|null} dragEvent
   * @return {Element|null}
   */
  const update = (x, y, dragEvent = null) => {
    if (!active) {
      return null;
    }
    const valid = Number.isFinite(x) && Number.isFinite(y) && isInViewport(x, y);
    if (!valid) {
      clearPointerAndTarget();
      if (dragEvent) {
        dragEvent.preventDefault();
        dragEvent.dataTransfer.dropEffect = 'none';
      }
      return null;
    }
    lastPointer = {x, y};
    if (isModern) {
      const next = findNearestDropTarget(getModernCandidates(), x, y);
      setTarget(next);
      if (target) {
        target.placeLabel();
      }
      if (dragEvent) {
        dragEvent.preventDefault();
        dragEvent.dataTransfer.dropEffect = target ? 'copy' : 'none';
      }
      return target;
    }

    const dropZone = findDropZone(x, y);
    if (target && target !== dropZone) {
      target.isDragHovering = false;
    }
    target = dropZone;
    if (dropZone) {
      if (dragEvent && typeof dropZone._dragOver === 'function') {
        dropZone._dragOver(dragEvent);
        dragEvent.dataTransfer.dropEffect = 'copy';
      } else {
        dropZone.isDragHovering = true;
        if (dragEvent) {
          dragEvent.preventDefault();
          dragEvent.dataTransfer.dropEffect = 'copy';
        }
      }
    } else if (dragEvent) {
      dragEvent.preventDefault();
      dragEvent.dataTransfer.dropEffect = 'none';
    }
    return target;
  };

  /**
   * Resolves a drop target solely from fresh hit-testing at valid viewport
   * coordinates — never falls back to a stale cached target.
   * @param {number} x
   * @param {number} y
   * @return {Element|null}
   */
  const resolveDropTarget = (x, y) => {
    if (!active || !Number.isFinite(x) || !Number.isFinite(y) || !isInViewport(x, y)) {
      return null;
    }
    if (isModern) {
      const fresh = findNearestDropTarget(getModernCandidates(), x, y);
      return fresh && fresh.isConnected && fresh.show ? fresh : null;
    }
    const fresh = findDropZone(x, y);
    return fresh && fresh.isConnected && fresh.show ? fresh : null;
  };

  const stop = () => {
    if (!active && orderedDropZones.length === 0 && !target && !listenersAbort && !resizeObserver && !scrollRaf) {
      return;
    }
    active = false;
    lastPointer = null;
    if (scrollRaf) {
      cancelAnimationFrame(scrollRaf);
      scrollRaf = 0;
    }
    document.documentElement.classList.remove('ve-library-dragging');
    listenersAbort?.abort();
    listenersAbort = null;
    resizeObserver?.disconnect();
    resizeObserver = null;
    const zones = new Set(orderedDropZones);
    if (target) {
      zones.add(target);
    }
    for (const dropZone of zones) {
      if (isLineDropZone(dropZone)) {
        dropZone.isTarget = false;
        dropZone.isDimmed = false;
        dropZone.shift = NO_SHIFT;
      } else if ('isDragHovering' in dropZone) {
        dropZone.isDragHovering = false;
      }
    }
    target = null;
    orderedDropZones = [];
    cuttingAncestors.clear();
  };

  return {
    start,
    update,
    resolveDropTarget,
    refreshLayout: refreshModernLayout,
    stop,
    get target() { return target; },
    get isModern() { return isModern; },
  };
}

/**
 * Confirms saving pending edits alongside adding a library element (adding
 * reloads the edit frame). Falls back to window.confirm when cross-origin or
 * detached.
 * @return {Promise<boolean>}
 */
async function confirmSaveAndAdd() {
  const title = translate('frontend.library.confirmSaveAndAdd.title', 'Save changes and add content?');
  const content = translate(
    'frontend.library.confirmSaveAndAdd.message',
    'Adding this element reloads the page. Your unsaved changes will be saved together with the new element.',
  );
  const confirmLabel = translate('frontend.library.confirmSaveAndAdd.confirm', 'Save and add');
  try {
    if (window.top === window || window.top.location.origin !== window.location.origin) {
      return window.confirm(content);
    }
    let Modal = window.top.TYPO3?.Modal;
    let Severity = window.top.TYPO3?.Severity;
    if (!Modal || !Severity) {
      [{default: Modal}, {default: Severity}] = await Promise.all([
        import('@typo3/backend/modal.js'), import('@typo3/backend/severity.js'),
      ]);
    }
    const safe = document.createElement('span');
    safe.textContent = content;
    return await confirmWithCoreModal(Modal, Severity.notice ?? Severity.info ?? Severity.warning, safe.innerHTML, {
      title,
      confirm: confirmLabel,
    });
  } catch {
    return window.confirm(content);
  }
}

let dropInFlight = false;

const BACKEND_LOCK_HANDSHAKE_MS = 1500;

let reloadFrameImpl = () => window.location.reload();

/**
 * Overrides the single-frame reload call (used by component tests where
 * `window.location.reload` is non-configurable). Pass `null` to restore.
 * @param {(() => void)|null} fn
 */
export function setFrameReloader(fn) {
  reloadFrameImpl = typeof fn === 'function' ? fn : () => window.location.reload();
}

function blurDeepActiveElement() {
  let active = document.activeElement;
  while (active?.shadowRoot?.activeElement) {
    active = active.shadowRoot.activeElement;
  }
  active?.blur?.();
}

/**
 * Prevents editing inside the current edit frame while a save+insert request is
 * in flight so no concurrent change can race against `dataHandlerStore.markSaved()`.
 * @return {() => void} idempotent unlock callback
 */
function lockFrameEditing() {
  const root = document.documentElement;
  const previousInert = root.inert;
  const previousAriaBusy = root.getAttribute('aria-busy');
  blurDeepActiveElement();
  root.inert = true;
  root.setAttribute('aria-busy', 'true');
  let unlocked = false;
  return () => {
    if (unlocked) {
      return;
    }
    unlocked = true;
    root.inert = previousInert;
    if (previousAriaBusy === null) {
      root.removeAttribute('aria-busy');
    } else {
      root.setAttribute('aria-busy', previousAriaBusy);
    }
  };
}

function isSameOriginParentSaving() {
  try {
    if (window.parent && window.parent !== window) {
      return !!window.parent.document.querySelector('ve-backend-save-button')?.saving;
    }
  } catch {
    // Cross-origin parent: rely on the postMessage lock handshake.
  }
  return false;
}

function blockForInvalidFields() {
  document.querySelector('ve-editable-text[invalid][changed]')?.focusEditable?.();
  sendMessage('libraryDropBlocked', {
    title: translate('frontend.library.dropBlocked.title', 'Cannot add content'),
    message: translate('frontend.library.dropBlocked.invalid', 'Fix invalid fields before adding a new element.'),
  }, 'parent');
}

function blockForActiveSave() {
  sendMessage('libraryDropBlocked', {
    title: translate('frontend.library.dropBlocked.title', 'Cannot add content'),
    message: translate(
      'frontend.library.dropBlocked.saving',
      'A save is already in progress. Wait until it finishes, then drop the element again.',
    ),
  }, 'parent');
}

/**
 * Acquires exclusive save ownership from `Backend/save-lock.js` in the parent
 * Visual Editor window so the backend Save button and autosave cannot submit
 * overlapping DataHandler commands or broadcast `saveEnded` mid-drop.
 * @return {Promise<{granted: boolean, release: (saved?: boolean) => void}>}
 */
async function acquireBackendSaveLock() {
  if (!window.parent || window.parent === window) {
    return {granted: true, release() {}};
  }
  if (isSameOriginParentSaving()) {
    return {granted: false, release() {}};
  }

  const requestId = crypto.randomUUID();
  return await new Promise((resolve) => {
    let settled = false;
    let released = false;

    const release = (saved = false) => {
      if (released) {
        return;
      }
      released = true;
      window.removeEventListener('pagehide', onPageHide);
      sendMessage('libraryDropUnlock', {requestId, saved: !!saved}, 'parent');
    };

    const onPageHide = () => release(false);

    const finish = (granted) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      unsubscribe();
      if (granted) {
        window.addEventListener('pagehide', onPageHide, {once: true});
        resolve({granted: true, release});
      } else {
        resolve({granted: false, release() {}});
      }
    };

    const unsubscribe = onMessage('libraryDropLockResult', (detail) => {
      if (detail?.requestId !== requestId) {
        return;
      }
      finish(!!detail.granted);
    });

    const timer = setTimeout(() => {
      // Fail closed when embedded in a parent frame and no explicit backend
      // grant arrives: never proceed without backend lock acknowledgement.
      // Send unlock in case a slow parent processed the lock request late.
      if (settled) {
        return;
      }
      settled = true;
      unsubscribe();
      release(false);
      resolve({granted: false, release() {}});
    }, BACKEND_LOCK_HANDSHAKE_MS);

    sendMessage('libraryDropLock', {
      requestId,
      frameLoaded: document.readyState === 'complete',
    }, 'parent');
  });
}

/**
 * Creates the element at the drop zone: a copy of the demo record, or a new
 * record of the cType. Guards against duplicate concurrent drops, invalid
 * fields (blocks with notice), active backend saves/autosaves (coordinates an
 * exclusive save lock with `Backend/save-lock.js`), unrelated unsaved changes
 * (asks before saving them together with the new element), and locks frame
 * editing while the DataHandler request runs so `markSaved()` is exact and only
 * the originating edit frame reloads (leaving sibling language iframes untouched).
 * @param {Element} dropZone
 * @param {ReturnType<typeof libraryDragData>} data
 * @return {Promise<boolean>}
 */
export async function dropOnZone(dropZone, data) {
  if (dropInFlight) {
    return false;
  }
  dropInFlight = true;
  try {
    if ((dataHandlerStore.invalidCount ?? 0) > 0) {
      blockForInvalidFields();
      return false;
    }

    if (isSameOriginParentSaving()) {
      blockForActiveSave();
      return false;
    }

    if ((dataHandlerStore.changesCount ?? 0) > 0) {
      const confirmed = await confirmSaveAndAdd();
      if (!confirmed) {
        return false;
      }
    }

    const unlock = lockFrameEditing();
    let releaseBackendLock = () => {};
    let savedOk = false;
    try {
      const lock = await acquireBackendSaveLock();
      if (!lock.granted) {
        unlock();
        blockForActiveSave();
        return false;
      }
      releaseBackendLock = lock.release;

      if ((dataHandlerStore.invalidCount ?? 0) > 0) {
        unlock();
        blockForInvalidFields();
        return false;
      }

      const containerParent = Number.isInteger(dropZone.tx_container_parent) && dropZone.tx_container_parent > 0
        ? {tx_container_parent: dropZone.tx_container_parent}
        : {};
      const actionData = {
        action: 'paste',
        target: dropZone.target,
        update: {colPos: dropZone.colPos, ...containerParent},
      };

      const payload = dataHandlerStore.data;
      const cmdArray = dataHandlerStore.cmdArray;

      if (data.libraryMode === 'copy' && data.demoUid > 0) {
        cmdArray.push({
          tt_content: {
            [data.demoUid]: {
              copy: {
                ...actionData,
                update: {...actionData.update, hidden: 0},
              },
            },
          },
        });
      } else {
        payload.tt_content = payload.tt_content || {};
        payload.tt_content['NEW' + crypto.randomUUID().replaceAll('-', '')] = {
          pid: dropZone.target,
          CType: data.CType,
          colPos: dropZone.colPos,
          sys_language_uid: window.veInfo.languageId,
          hidden: 0,
          ...containerParent,
        };
      }

      const saved = await useDataHandler(payload, cmdArray);
      if (!saved) {
        return false;
      }

      savedOk = true;
      dataHandlerStore.markSaved();
      releaseBackendLock(true);
      sendMessage('contentElementAdded', contentAddedFeedback(), 'parent');
      // Reload only the originating edit frame so sibling language iframes and
      // any unsaved edits inside them stay untouched.
      reloadFrameImpl();
      return true;
    } finally {
      releaseBackendLock(savedOk);
      unlock();
    }
  } finally {
    dropInFlight = false;
  }
}
