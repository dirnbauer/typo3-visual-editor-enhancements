import {buildDropZoneVisibilityCss, clampDropZoneLabelTop} from '@webconsulting/visual-editor-enhancements/Shared/drop-zone-targeting.js';
import {getTopSafe} from '@webconsulting/visual-editor-enhancements/Frontend/action-bar-placement.js';
import {onDragStateChange} from '@webconsulting/visual-editor-enhancements/Frontend/drag-state.js';

/**
 * Enhances Visual Editor 1.13+ <ve-drop-zone> components without patching
 * vendor files:
 *  1. Adopts one shared constructable stylesheet into each VE 1.13+ drop zone's
 *     shadow root so drop lines stay clearly visible on tight 0px-gap sections
 *     with 1px borders on both light and dark backgrounds.
 *  2. Wraps VeDropZone.prototype.placeLabel (when present, i.e. VE 1.13+) so a
 *     target pill near the top of the viewport never hides behind a fixed or
 *     sticky site header (measured via action-bar-placement.js / bar-occlusion).
 *
 * Feature-detected: on Visual Editor <= 1.12 (where placeLabel/getLineRect do
 * not exist) both enhancements stay inactive.
 */

const LABEL_SCREEN_MARGIN = 8;

/** @type {CSSStyleSheet|null} */
let sharedSheet = null;

function visibilitySheet() {
  if (sharedSheet === null) {
    sharedSheet = new CSSStyleSheet();
    sharedSheet.replaceSync(buildDropZoneVisibilityCss());
  }
  return sharedSheet;
}

/**
 * True for a Visual Editor 1.13+ line-based <ve-drop-zone>.
 * @param {Element|null|undefined} dropZone
 * @return {boolean}
 */
export function isLineDropZone(dropZone) {
  return typeof dropZone?.getLineRect === 'function' && typeof dropZone?.placeLabel === 'function';
}

/**
 * Adopts the drop-zone visibility stylesheet into one VE 1.13+ <ve-drop-zone>.
 * Idempotent.
 * @param {Element} dropZone
 */
export function enhanceDropZone(dropZone) {
  if (!isLineDropZone(dropZone)) {
    return;
  }
  const root = dropZone.shadowRoot;
  if (!root) {
    return;
  }
  const sheet = visibilitySheet();
  if (!root.adoptedStyleSheets.includes(sheet)) {
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
  }
}

/**
 * Keeps a target drop-zone's `.label` pill below fixed/sticky site headers.
 * @param {Element} dropZone
 */
export function clampDropZoneLabel(dropZone) {
  if (!isLineDropZone(dropZone) || !dropZone.isTarget) {
    return;
  }
  const label = dropZone.shadowRoot?.querySelector('.label');
  const lineRect = dropZone.getLineRect?.();
  if (!label || !lineRect) {
    return;
  }
  const labelHeight = label.offsetHeight;
  const labelWidth = label.offsetWidth;
  if (labelHeight <= 0 || labelWidth <= 0) {
    return;
  }
  const currentLeft = parseFloat(label.style.left);
  const currentTop = parseFloat(label.style.top);
  if (Number.isNaN(currentTop)) {
    return;
  }
  const centerX = lineRect.left + (Number.isNaN(currentLeft) ? lineRect.width / 2 : currentLeft);
  const topSafe = getTopSafe(dropZone.ownerDocument, {
    left: centerX - labelWidth / 2,
    top: 0,
    right: centerX + labelWidth / 2,
    bottom: labelHeight + LABEL_SCREEN_MARGIN,
  });
  if (topSafe <= 0) {
    return;
  }
  const nextTop = clampDropZoneLabelTop(lineRect, labelHeight, currentTop, topSafe, LABEL_SCREEN_MARGIN);
  if (nextTop !== currentTop) {
    label.style.top = `${nextTop}px`;
  }
}

/**
 * Sweeps all <ve-content-area> and <ve-content-element> shadow roots and adopts
 * the visibility stylesheet into every VE 1.13+ <ve-drop-zone>.
 * @param {Document} doc
 */
export function enhanceAllDropZones(doc = document) {
  for (const host of doc.querySelectorAll('ve-content-area, ve-content-element')) {
    const zone = host.shadowRoot?.querySelector('ve-drop-zone');
    if (zone) {
      enhanceDropZone(zone);
    }
  }
  for (const zone of doc.querySelectorAll('ve-drop-zone')) {
    enhanceDropZone(zone);
  }
}

/** @type {WeakSet<Document>} */
const installed = new WeakSet();

/**
 * Installs drop-zone visibility styling and sticky-header label clamping.
 * Idempotent per document.
 * @param {Document} doc
 */
export function installDropZoneVisibility(doc = document) {
  if (installed.has(doc)) {
    return;
  }
  installed.add(doc);

  const wirePrototype = () => {
    const VeDropZone = customElements.get('ve-drop-zone');
    if (!VeDropZone) {
      return;
    }
    const originalPlaceLabel = VeDropZone.prototype.placeLabel;
    if (typeof originalPlaceLabel === 'function' && !originalPlaceLabel.visualEditorEnhancementsWrapped) {
      const wrappedPlaceLabel = function (...args) {
        const result = originalPlaceLabel.apply(this, args);
        clampDropZoneLabel(this);
        return result;
      };
      wrappedPlaceLabel.visualEditorEnhancementsWrapped = true;
      VeDropZone.prototype.placeLabel = wrappedPlaceLabel;
    }
    const originalUpdated = VeDropZone.prototype.updated;
    if (typeof originalUpdated === 'function' && !originalUpdated.visualEditorEnhancementsVisibilityWrapped) {
      const wrappedUpdated = function (changedProperties) {
        originalUpdated.call(this, changedProperties);
        enhanceDropZone(this);
      };
      wrappedUpdated.visualEditorEnhancementsVisibilityWrapped = true;
      VeDropZone.prototype.updated = wrappedUpdated;
    }
    enhanceAllDropZones(doc);
  };

  if (customElements.get('ve-drop-zone')) {
    wirePrototype();
  } else {
    customElements.whenDefined('ve-drop-zone').then(wirePrototype);
  }

  onDragStateChange((dragging) => {
    if (dragging) {
      enhanceAllDropZones(doc);
    }
  });
}
