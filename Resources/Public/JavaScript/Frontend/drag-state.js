/**
 * Shared subscription to the Visual Editor's dragInProgressStore so floating
 * overlays hide/collapse cleanly while dragging and never obscure drop zones.
 * Uses a cached dynamic import so isolated component fixtures that do not map
 * the drag store keep booting without error.
 */

/** @type {Promise<{value: unknown, addEventListener: Function, removeEventListener: Function}|null>|null} */
let storePromise = null;
/** @type {{value: unknown, addEventListener: Function, removeEventListener: Function}|null} */
let cachedStore = null;

function loadStore() {
  if (cachedStore !== null) {
    return Promise.resolve(cachedStore);
  }
  storePromise ??= import('@typo3/visual-editor/Frontend/stores/drag-store')
    .then((module) => {
      cachedStore = module.dragInProgressStore ?? null;
      return cachedStore;
    })
    .catch(() => null);
  return storePromise;
}

/**
 * Synchronous check once the drag store has been resolved.
 * @return {boolean}
 */
export function isDraggingNow() {
  return !!cachedStore?.value;
}

/**
 * Calls `callback(dragging)` whenever the Visual Editor drag state changes, and
 * immediately with `true` if a drag is already active when subscribed.
 * @param {(dragging: boolean) => void} callback
 * @return {() => void} unsubscribe
 */
export function onDragStateChange(callback) {
  let active = true;
  let store = null;
  const onChange = () => {
    if (active) {
      callback(!!store?.value);
    }
  };
  loadStore().then((resolved) => {
    if (!active || !resolved) {
      return;
    }
    store = resolved;
    store.addEventListener('change', onChange);
    if (store.value) {
      callback(true);
    }
  });
  return () => {
    active = false;
    store?.removeEventListener('change', onChange);
  };
}
