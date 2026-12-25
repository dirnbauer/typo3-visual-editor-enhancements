/**
 * The four rules of Resources/Public/Css/editable-overrides.css that take
 * CKEditor's content defaults out of the way of the site's rich-text styles
 * (Tests/E2E/rich-text-overrides-component.spec.js proves their effect in
 * Chromium against rte_ckeditor's real editor.css). Each test fails when its
 * rule is missing or changed.
 */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {describe, it} from 'node:test';

const css = readFileSync(new URL('../../Resources/Public/Css/editable-overrides.css', import.meta.url), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '');

/** @return {Record<string, string>|null} the declarations of the rule with exactly this selector */
function rule(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  const match = new RegExp(`(?:^|})\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(css);
  if (!match) {
    return null;
  }
  return Object.fromEntries(match[1].split(';').map((line) => line.trim()).filter(Boolean)
    .map((line) => [line.slice(0, line.indexOf(':')).trim(), line.slice(line.indexOf(':') + 1).trim()]));
}

describe('editable-overrides.css rich-text rules', () => {
  it('1. the inline editable inherits the page\'s type', () => {
    assert.deepEqual(rule('ve-editable-rich-text .ck.ck-content.ck-editor__editable.ck-editor__editable_inline'), {
      'color': 'inherit', 'font': 'inherit', 'letter-spacing': 'inherit', 'text-align': 'inherit', 'overflow-wrap': 'inherit', 'word-break': 'inherit',
    });
  });

  it('2. the first block sits flush with the editable\'s top, not 12px below', () => {
    assert.deepEqual(rule('ve-editable-rich-text .ck.ck-editor__editable_inline > :first-child'), {'margin-top': '0'});
  });

  it('3. the last block sits flush with the editable\'s bottom', () => {
    assert.deepEqual(rule('ve-editable-rich-text .ck.ck-editor__editable_inline > :last-child'), {'margin-bottom': '0'});
  });

  it('4. a list item\'s paragraph stays on the marker\'s line', () => {
    assert.deepEqual(rule('ve-editable-rich-text .ck-editor__editable li > .ck-list-bogus-paragraph'), {'display': 'inline'});
  });

  it('every .ck rule is scoped to ve-editable-rich-text, except the body-level panels', () => {
    const selectors = [...css.matchAll(/(?:^|})\s*([^{}@]+)\{/g)].map((match) => match[1].trim()).flatMap((list) => list.split(',').map((part) => part.trim()));
    const unscoped = selectors.filter((selector) => selector.includes('.ck') && !selector.startsWith('ve-editable-rich-text'));
    assert.deepEqual(unscoped, ['.ck.ck-balloon-panel', '.ck.ck-dropdown__panel']);
  });

  it('neutralizes isolation traps, disables iframe drag capture and suspends spotlight during drags', () => {
    assert.deepEqual(rule('ve-content-element'), {'isolation': 'auto !important'});
    assert.deepEqual(
      rule(':root:has(ve-content-element.ve-dragged) ve-content-area, :root.ve-library-dragging ve-content-area'),
      {'isolation': 'auto !important'},
    );
    assert.deepEqual(rule(':root.ve-library-dragging iframe'), {'pointer-events': 'none !important'});
    assert.deepEqual(
      rule(':root:has(ve-content-element.ve-dragged) #spotlightOverlay, :root.ve-library-dragging #spotlightOverlay'),
      {'opacity': '0 !important', 'pointer-events': 'none !important'},
    );
  });

  it('themes CKEditor body-level panels with --ve-t3-* tokens and adds contrasting halos on marked rows', () => {
    const panels = rule('.ck.ck-balloon-panel, .ck.ck-dropdown__panel');
    assert.ok(panels['--ck-color-toolbar-background']?.includes('--ve-t3-surface-raised'));
    assert.ok(panels['--ck-color-text']?.includes('--ve-t3-text'));
    assert.ok(rule('[data-ve-entry-active], [data-ve-item-highlight]')['box-shadow']?.includes('--ve-halo'));
    assert.ok(rule('[data-ve-item-current]')['box-shadow']?.includes('--ve-halo'));
  });
});
