/**
 * Shared promise-level cache for the ?veFieldOptions=1 endpoint. Both the
 * field chooser popover and the per-output context affordance need the same
 * payload - the affordance on every hover (to resolve the hovered output's
 * form group), the popover when it opens - so the parsed response is cached
 * per record and fetched at most once. The PROMISE is cached, not the value:
 * concurrent callers (hover while the popover is loading) share one in-flight
 * request. Failed loads are evicted so a later call retries instead of
 * replaying the cached rejection forever. Dependency-free on purpose - it is
 * imported from lazily loaded component modules and from the affordance.
 */

/** @type {Map<string, Promise<object>>} */
const cache = new Map();

/**
 * Fetches and parses one record's field options. Rejects on transport errors,
 * non-OK responses and payloads carrying an "error" key.
 * @param {string} table
 * @param {number} uid
 * @return {Promise<object>}
 */
async function requestFieldOptions(table, uid, context = []) {
  const response = await fetch(
    window.location.pathname
      + '?veFieldOptions=1&editMode=1&table=' + encodeURIComponent(table) + '&uid=' + uid + (context.length ? '&context=' + encodeURIComponent(JSON.stringify(context)) : ''),
    {headers: {'X-Request-Token': window.veInfo?.token ?? ''}},
  );
  const data = await response.json();
  if (!response.ok || data.error) {
    throw new Error(data.error || ('HTTP ' + response.status));
  }
  return data;
}

/**
 * Resolves the parsed ?veFieldOptions=1 payload for one record, from the
 * cache when it was already requested. The payload carries table, uid,
 * recordType, the ordered fields[] list (with group and tab per field) and
 * the fieldGroups map (every showitem field name to its group label).
 * @param {string} table
 * @param {number} uid
 * @return {Promise<object>}
 */
const keyOf = (table, uid, context) => table + ':' + uid + ':' + JSON.stringify(context) + ':' + (window.veInfo?.languageId ?? 0) + ':' + (window.visualEditorEnhancements?.workspaceId ?? 0);

/**
 * Whether a request for this record is cached or in flight.
 * @param {string} table
 * @param {number} uid
 */
export function hasFieldOptions(table, uid, context = []) {
  return cache.has(keyOf(table, uid, context));
}

/**
 * @param {string} table
 * @param {number} uid
 * @param {Array} context
 * @param {{fresh?: boolean}} options fresh: start a new request even while one
 *   is in flight (the panel's "Try again" after a slow or lost answer)
 */
export function fetchFieldOptions(table, uid, context = [], {fresh = false} = {}) {
  const key = keyOf(table, uid, context);
  let promise = fresh ? undefined : cache.get(key);
  if (promise === undefined) {
    promise = requestFieldOptions(table, uid, context);
    cache.set(key, promise);
    promise.catch(() => {
      // Evict only our own entry: the cache may have been cleared (and the
      // key refilled by a newer request) before this rejection settled.
      if (cache.get(key) === promise) {
        cache.delete(key);
      }
    });
  }
  return promise;
}

/**
 * Drops every cached payload so the next fetchFieldOptions() call hits the
 * server again - called after saves, when the cached values (and the staging
 * baselines seeded from them) would be stale.
 */
export function clearFieldOptionsCache() {
  cache.clear();
}

/**
 * Concurrency limiter for dwell-based prefetch intents: at most `maxInFlight`
 * tasks run at once, and a newer queued intent replaces any older queued one
 * while settling (rejecting with AbortError) the discarded promise so awaiting
 * callers never hang forever.
 * @param {number} maxInFlight
 */
export function createIntentLimiter(maxInFlight) {
  let inFlight = 0;
  /** @type {Array<{run: () => void, cancel: () => void}>} */
  const queue = [];

  return {
    /**
     * @template T
     * @param {() => Promise<T>} task
     * @return {Promise<T>}
     */
    enqueue(task) {
      return new Promise((resolve, reject) => {
        const run = () => {
          inFlight++;
          Promise.resolve().then(task).then(resolve, reject).finally(() => {
            inFlight--;
            queue.shift()?.run();
          });
        };
        const cancel = () => {
          reject(new DOMException('Superseded by newer field-options intent', 'AbortError'));
        };
        if (inFlight < maxInFlight) {
          run();
        } else {
          while (queue.length > 0) {
            queue.shift().cancel();
          }
          queue.push({run, cancel});
        }
      });
    },
    state() {
      return {inFlight, queued: queue.length};
    },
  };
}
