import {onMessage, sendMessage} from '@typo3/visual-editor/Shared/iframe-messaging';

/**
 * Coordinates Element Library drop saves with Visual Editor's backend Save
 * button (`<ve-backend-save-button>`) and autosave (`<ve-auto-save-toggle>`).
 *
 * While an edit frame holds the library drop lock:
 * - `<ve-backend-save-button>` has `saving = true` (disabling clicks, keyboard
 *   activation, and pre-bound `doSave` listeners),
 * - programmatic `doSave()` calls (autosave debounce or `Ctrl+S` from another
 *   language frame) are deferred instead of submitting duplicate DataHandler
 *   commands or broadcasting `saveEnded` mid-drop,
 * - any incoming drop lock request while a backend save or another drop is
 *   already active is denied cleanly so drops never race an active save or a
 *   failed-save reload.
 */
let initialized = false;

export function initializeLibrarySaveLock() {
  if (initialized) {
    return;
  }
  initialized = true;
  /** @type {{requestId: string, languageId: number}|null} */
  let libraryLock = null;
  /** @type {{notify: boolean}|null} */
  let deferredSaveOptions = null;
  /** @type {HTMLIFrameElement|null} */
  let lockIframe = null;
  /** @type {(() => void)|null} */
  let lockIframeLoadHandler = null;

  const getSaveButton = () => document.querySelector('ve-backend-save-button');
  const isAutoSaveActive = () => document.querySelector('ve-auto-save-toggle')?.active === true;
  const getIframeDocument = (iframe) => {
    try {
      return iframe?.contentDocument ?? null;
    } catch {
      return null;
    }
  };

  const recordDeferredSave = (options) => {
    const notify = options?.notify ?? true;
    deferredSaveOptions = {
      notify: (deferredSaveOptions?.notify ?? false) || notify,
    };
  };

  const patchSaveButton = () => {
    const proto = customElements.get('ve-backend-save-button')?.prototype;
    if (!proto || proto.__veeSaveLockPatched) {
      return;
    }
    proto.__veeSaveLockPatched = true;
    const originalDoSave = proto.doSave;
    proto.doSave = async function (options = null) {
      if (libraryLock !== null) {
        recordDeferredSave(options);
        return;
      }
      return originalDoSave.call(this, options);
    };
  };

  patchSaveButton();
  customElements.whenDefined('ve-backend-save-button').then(patchSaveButton);

  const releaseLock = ({saved = false} = {}) => {
    const pendingSave = saved ? deferredSaveOptions : null;
    if (lockIframe && lockIframeLoadHandler) {
      lockIframe.removeEventListener('load', lockIframeLoadHandler);
    }
    lockIframe = null;
    lockIframeLoadHandler = null;
    libraryLock = null;
    deferredSaveOptions = null;
    const saveButton = getSaveButton();
    if (saveButton) {
      saveButton.saving = false;
    }
    if (saved && saveButton && saveButton.count > 0 && saveButton.invalidCount === 0) {
      // Run any deferred manual/autosave, OR re-trigger autosave if active: a
      // sibling frame edit within VE's 300 ms debounce window can have its
      // shared debounce timer overwritten by this frame's `count: 0` sync.
      const saveOptions = pendingSave ?? (isAutoSaveActive() ? {notify: false} : null);
      if (saveOptions) {
        saveButton.doSave(saveOptions);
      }
    }
  };

  // Capture `doSave` messages (e.g. Ctrl+S from a sibling language frame) while
  // a library drop holds the lock; VeBackendSaveButton's pre-bound listener
  // already returns early because `saveButton.saving === true`.
  onMessage('doSave', (options) => {
    if (libraryLock !== null) {
      recordDeferredSave(options);
    }
  });

  onMessage('libraryDropLock', (detail, fromLanguageId) => {
    const requestId = detail?.requestId;
    if (!requestId) {
      return;
    }
    patchSaveButton();
    const saveButton = getSaveButton();
    if (libraryLock !== null || saveButton?.saving === true) {
      sendMessage('libraryDropLockResult', {requestId, granted: false, reason: 'saving'}, 'iframe');
      return;
    }
    libraryLock = {requestId, languageId: fromLanguageId};
    deferredSaveOptions = null;
    if (saveButton) {
      saveButton.saving = true;
    }
    // Self-heal only AFTER the lock-holding iframe finishes loading a *new*
    // document (confirming the old page is gone). Do NOT release on
    // `iframeLoadingStarted` (`beforeunload`, which can be cancelled) or on the
    // current document's own initial `load` event when a slow resource finishes.
    const iframe = document.querySelector(`iframe.visual-editor-iframe[data-language-id="${CSS.escape(String(fromLanguageId))}"]`);
    if (iframe instanceof HTMLIFrameElement) {
      const lockedDocument = getIframeDocument(iframe);
      let initialLoadPending = detail?.frameLoaded === false;
      lockIframe = iframe;
      lockIframeLoadHandler = () => {
        if (!libraryLock || libraryLock.requestId !== requestId) {
          return;
        }
        if (initialLoadPending) {
          initialLoadPending = false;
          return;
        }
        const currentDocument = getIframeDocument(iframe);
        if (lockedDocument !== null && currentDocument === lockedDocument) {
          return;
        }
        releaseLock({saved: false});
      };
      iframe.addEventListener('load', lockIframeLoadHandler);
    }
    sendMessage('libraryDropLockResult', {requestId, granted: true}, 'iframe');
  });

  onMessage('libraryDropUnlock', (detail) => {
    if (!libraryLock || detail?.requestId !== libraryLock.requestId) {
      return;
    }
    releaseLock({saved: !!detail.saved});
  });

  // `pageChanged` is emitted by Visual Editor only after a new document loads
  // in an edit iframe, confirming any prior un-released lock from that frame is dead.
  onMessage('pageChanged', (_detail, fromLanguageId) => {
    if (libraryLock && libraryLock.languageId === fromLanguageId) {
      releaseLock({saved: false});
    }
  });
}
