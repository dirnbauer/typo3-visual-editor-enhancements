import {readFile} from 'node:fs/promises';
import {expect, test} from '@playwright/test';

/**
 * The four rich-text rules of Resources/Public/Css/editable-overrides.css
 * against rte_ckeditor's real editor.css (which the Visual Editor loads in
 * edit mode), in Chromium, without a TYPO3 backend. The same rich text is
 * rendered as on the published page and as CKEditor's inline editable
 * (ve-editable-rich-text > … > .ck-content, list items wrapped in
 * .ck-list-bogus-paragraph), under three kinds of theme:
 *  - layered (Tailwind 4 / Desiderio style: every rule in @layer),
 *  - unlayered with edge rules (Camino: :first-child / :last-child zero margins),
 *  - user-agent margins only.
 * Without the rules every theme shows CKEditor's Helvetica, #000,
 * text-align: left and 12px edge margins; that case is asserted too, so the
 * spec fails when a rule goes missing.
 */

const root = new URL('../../', import.meta.url);
const editorCss = () => readFile(new URL('vendor/typo3/cms-rte-ckeditor/Resources/Public/Css/editor.css', root), 'utf8');
const overridesCss = () => readFile(new URL('Resources/Public/Css/editable-overrides.css', root), 'utf8');

const THEMES = {
  layered: `@layer theme { .rt { font: 18px/1.7 Georgia, serif; color: #333; letter-spacing: .01em; text-align: justify }
    .rt p, .rt ul, .rt h3 { margin: 0 } .rt > * + *, .rt .ck-content > * + * { margin-top: 1em } .rt ul { list-style-position: inside; padding: 0 } }`,
  camino: `.rt { font: 17px/1.6 system-ui; color: #1d1d1f; letter-spacing: .005em }
    p, ul { margin: var(--mt, 1rem) 0 var(--mb, 1rem) } p:first-child, ul:first-child { --mt: 0 } p:last-child, ul:last-child { --mb: 0 }
    ul { list-style-position: inside; padding: 0 }`,
  plain: `.rt { font: 15px/1.6 Arial; color: #222 } .rt p:first-child { margin-top: 0 } .rt p:last-child { margin-bottom: 0 }`,
};

const BLOCKS = (bogus) => {
  const item = (text) => (bogus ? `<li><span class="ck-list-bogus-paragraph">${text}</span></li>` : `<li>${text}</li>`);
  return `<p>First paragraph of the rich text.</p><h3>A heading</h3><ul>${item('One')}${item('Two')}</ul><p>Last paragraph.</p>`;
};

async function render(page, theme, withRules) {
  await page.setContent(`<!doctype html><html><head><style>${await editorCss()}</style><style>${THEMES[theme]}</style>
    ${withRules ? `<style>${await overridesCss()}</style>` : ''}</head><body style="margin:0;padding:24px;width:640px">
    <div class="rt" id="page">${BLOCKS(false)}</div>
    <div class="rt" id="editor"><ve-editable-rich-text><div class="ck ck-editor"><div class="ck ck-editor__main">
      <div class="ck-blurred ck ck-content ck-editor__editable ck-rounded-corners ck-editor__editable_inline" dir="ltr" contenteditable="true">${BLOCKS(true)}</div>
    </div></div></ve-editable-rich-text></div></body></html>`);
  return page.evaluate(() => {
    const measure = (rootNode) => {
      const first = rootNode.firstElementChild;
      const last = rootNode.lastElementChild;
      const style = getComputedStyle(first);
      const li = rootNode.querySelector('li');
      return {font: style.fontFamily, size: style.fontSize, lineHeight: style.lineHeight, color: style.color, letterSpacing: style.letterSpacing,
        align: style.textAlign, firstMarginTop: style.marginTop, lastMarginBottom: getComputedStyle(last).marginBottom,
        listLines: Math.round(li.getBoundingClientRect().height / parseFloat(getComputedStyle(li).lineHeight))};
    };
    return {page: measure(document.getElementById('page')), editor: measure(document.querySelector('.ck-content'))};
  });
}

for (const theme of Object.keys(THEMES)) {
  test(`${theme} theme: with the four rules the editable looks as on the page`, async ({page}) => {
    const measured = await render(page, theme, true);
    expect(measured.editor).toEqual(measured.page);
  });

  test(`${theme} theme: without them CKEditor's defaults show (the spec would notice a missing rule)`, async ({page}) => {
    const {page: onPage, editor} = await render(page, theme, false);
    expect(editor.font).not.toBe(onPage.font);
    expect(editor.align).toBe('left');
    expect(editor.firstMarginTop).toBe('12px');
    expect(editor.lastMarginBottom).toBe('12px');
  });
}

test('each rule on its own is needed', async ({page}) => {
  const full = await overridesCss();
  const rules = [
    ['root', /ve-editable-rich-text \.ck\.ck-content\.ck-editor__editable\.ck-editor__editable_inline \{[^}]*\}/, (m) => m.editor.font === m.page.font && m.editor.align === m.page.align],
    ['first', /ve-editable-rich-text \.ck\.ck-editor__editable_inline > :first-child \{[^}]*\}/, (m) => m.editor.firstMarginTop === m.page.firstMarginTop],
    ['last', /ve-editable-rich-text \.ck\.ck-editor__editable_inline > :last-child \{[^}]*\}/, (m) => m.editor.lastMarginBottom === m.page.lastMarginBottom],
    ['list', /ve-editable-rich-text \.ck-editor__editable li > \.ck-list-bogus-paragraph \{[^}]*\}/, (m) => m.editor.listLines === m.page.listLines],
  ];
  for (const [name, pattern, holds] of rules) {
    expect(pattern.test(full), `${name} rule present`).toBe(true);
    const without = full.replace(pattern, '');
    const measured = await (async () => {
      const css = await editorCss();
      await page.setContent(`<style>${css}</style><style>${THEMES.layered}</style><style>${without}</style>
        <div class="rt" id="page">${BLOCKS(false)}</div><div class="rt"><ve-editable-rich-text><div class="ck ck-editor"><div class="ck ck-editor__main">
        <div class="ck ck-content ck-editor__editable ck-editor__editable_inline" dir="ltr">${BLOCKS(true)}</div></div></div></ve-editable-rich-text></div>`);
      return page.evaluate(() => {
        const measure = (rootNode) => {
          const style = getComputedStyle(rootNode.firstElementChild);
          const li = rootNode.querySelector('li');
          return {font: style.fontFamily, align: style.textAlign, firstMarginTop: style.marginTop, lastMarginBottom: getComputedStyle(rootNode.lastElementChild).marginBottom,
            listLines: Math.round(li.getBoundingClientRect().height / parseFloat(getComputedStyle(li).lineHeight))};
        };
        return {page: measure(document.getElementById('page')), editor: measure(document.querySelector('.ck-content'))};
      });
    })();
    expect(holds(measured), `without the ${name} rule the editor differs from the page`).toBe(false);
  }
});
