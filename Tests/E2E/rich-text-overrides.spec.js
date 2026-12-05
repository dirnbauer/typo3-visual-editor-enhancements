import {readFile, writeFile} from 'node:fs/promises';
import {expect, test} from '@playwright/test';
import {openEditFrame} from './support/backend.js';

/**
 * Rich text in the Visual Editor against the published page, on real pages
 * of a running installation, with this extension's four rich-text rules
 * (Resources/Public/Css/editable-overrides.css) and with them switched off in
 * place. Nothing is typed and nothing is saved.
 *
 * The largest rich text of the page is measured in the edit frame (CKEditor's
 * .ck-content) and on the published page (the same wrapper, found by its
 * classes and its first words), at the same viewport width. Elements are
 * paired in document order after unwrapping CKEditor's list paragraphs.
 *
 * VEE_RTE_PARITY_PAGES    comma list of page ids (default 1253,664,99: the lab's rich-text combinations
 *                         and a content-type catalogue page of the Desiderio site, and a Camino page)
 * VEE_RTE_PARITY_RESULTS  where the JSON of the measurements goes (optional)
 */

const pages = (process.env.VEE_RTE_PARITY_PAGES ?? '1253,664,99').split(',').map(Number).filter(Boolean);
const resultsFile = process.env.VEE_RTE_PARITY_RESULTS ?? '';

/** Appends one measurement; a worker restart after a failure must not lose the earlier ones. */
async function record(entry) {
  if (resultsFile === '') {
    return;
  }
  const previous = JSON.parse(await readFile(resultsFile, 'utf8').catch(() => '[]'));
  await writeFile(resultsFile, JSON.stringify([...previous.filter((item) => item.page !== entry.page), entry], null, 2));
}

/** The properties the four rules are about; others (quotes, code, tables) stay theme work. */
const PROPS = ['fontFamily', 'fontSize', 'lineHeight', 'color', 'letterSpacing', 'textAlign'];

/** Runs in a page: measures one rich-text root. */
function measureIn({root: rootSelector, wrapper, snippet, props}) {
  let root;
  if (rootSelector) {
    root = document.querySelector(rootSelector);
  } else {
    root = [...document.querySelectorAll(wrapper)].find((node) => node.textContent.replace(/\s+/g, ' ').trim().startsWith(snippet)) ?? null;
  }
  if (!root) {
    return null;
  }
  const skip = (element) => element.matches('br, .ck-widget__type-around, .ck-widget__selection-handle, .ck-fake-selection-container, [data-ck-unsafe-element]');
  const unwrap = (element) => element.classList.contains('ck-list-bogus-paragraph') || element.classList.contains('ck-table-bogus-paragraph');
  const elements = [];
  const walk = (parent) => {
    for (const child of parent.children) {
      if (skip(child)) continue;
      if (unwrap(child)) { walk(child); continue; }
      // Blocks only: CKEditor's editing view may nest inline elements in
      // another order than the saved HTML (<strong><em> for <em><strong>).
      if (getComputedStyle(child).display !== 'inline') {
        elements.push(child);
      }
      walk(child);
    }
  };
  walk(root);
  const tag = (element) => ({i: 'em', b: 'strong'})[element.tagName.toLowerCase()] ?? element.tagName.toLowerCase();
  const style = (element) => {
    const computed = getComputedStyle(element);
    return Object.fromEntries(props.map((prop) => [prop, computed[prop]]));
  };
  const blocks = [...root.children].filter((child) => !skip(child));
  const lines = (li) => {
    const height = li.getBoundingClientRect().height;
    const lineHeight = parseFloat(getComputedStyle(li).lineHeight) || parseFloat(getComputedStyle(li).fontSize) * 1.2;
    return Math.round(height / lineHeight);
  };
  return {
    root: style(root),
    elements: elements.map((element) => ({tag: tag(element), ...style(element)})),
    blocks: blocks.length,
    firstMarginTop: blocks[0] ? getComputedStyle(blocks[0]).marginTop : null,
    lastMarginBottom: blocks.at(-1) ? getComputedStyle(blocks.at(-1)).marginBottom : null,
    listLines: [...root.querySelectorAll('li')].slice(0, 12).map(lines),
  };
}

function differences(page, editor) {
  const out = [];
  for (const prop of PROPS) {
    if (page.root[prop] !== editor.root[prop]) {
      out.push(`root ${prop}: ${page.root[prop]} | ${editor.root[prop]}`);
    }
  }
  const count = Math.min(page.elements.length, editor.elements.length);
  for (let i = 0; i < count; i++) {
    if (page.elements[i].tag !== editor.elements[i].tag) {
      out.push(`element ${i}: ${page.elements[i].tag} | ${editor.elements[i].tag} (pairing stops)`);
      break;
    }
    for (const prop of PROPS) {
      if (page.elements[i][prop] !== editor.elements[i][prop]) {
        out.push(`${page.elements[i].tag}#${i} ${prop}: ${page.elements[i][prop]} | ${editor.elements[i][prop]}`);
      }
    }
  }
  if (page.firstMarginTop !== editor.firstMarginTop) {
    out.push(`first block margin-top: ${page.firstMarginTop} | ${editor.firstMarginTop}`);
  }
  if (page.lastMarginBottom !== editor.lastMarginBottom) {
    out.push(`last block margin-bottom: ${page.lastMarginBottom} | ${editor.lastMarginBottom}`);
  }
  page.listLines.forEach((lines, i) => {
    if (editor.listLines[i] !== undefined && editor.listLines[i] !== lines) {
      out.push(`li#${i} lines: ${lines} | ${editor.listLines[i]}`);
    }
  });
  return out;
}

for (const pageId of pages) {
  test(`page ${pageId}: rich text in the editor matches the page at least as well with the four rules as without`, async ({page, browser}) => {
    test.setTimeout(600000);
    await page.setViewportSize({width: 1900, height: 1100});
    const frame = await openEditFrame(page, pageId);

    // The largest rich text with a mounted editor (mounted at load; else after a focus).
    const target = await frame.evaluate(() => {
      const fields = [...document.querySelectorAll('ve-editable-rich-text')].filter((node) => node.textContent.trim().length > 40);
      const field = fields.sort((a, b) => b.textContent.length - a.textContent.length)[0];
      if (!field) {
        return null;
      }
      field.setAttribute('data-rte-parity', '');
      const wrapper = field.parentElement;
      return {
        mounted: field.querySelector('.ck-content') !== null,
        wrapper: wrapper.classList.length ? [...wrapper.classList].map((name) => `.${CSS.escape(name)}`).join('') : wrapper.localName,
        snippet: field.textContent.replace(/\s+/g, ' ').trim().slice(0, 30),
        frameWidth: document.documentElement.clientWidth,
      };
    });
    test.skip(target === null, `page ${pageId} has no rich text`);
    if (!target.mounted) {
      await frame.locator('[data-rte-parity]').click({position: {x: 5, y: 5}});
      await frame.waitForSelector('[data-rte-parity] .ck-content');
    }
    const editorRoot = '[data-rte-parity] .ck-content';
    const withRules = await frame.evaluate(measureIn, {root: editorRoot, props: PROPS});
    const removed = await frame.evaluate(() => {
      const sheet = [...document.styleSheets].find((candidate) => candidate.href?.includes('editable-overrides'));
      if (!sheet) {
        return -1;
      }
      let count = 0;
      for (let i = sheet.cssRules.length - 1; i >= 0; i--) {
        const rule = sheet.cssRules[i];
        if (rule.selectorText?.startsWith('ve-editable-rich-text') && rule.selectorText.includes('ck-editor__editable')) {
          sheet.deleteRule(i);
          count++;
        }
      }
      return count;
    });
    expect(removed, 'the four rules are loaded in the edit frame').toBe(4);
    const withoutRules = await frame.evaluate(measureIn, {root: editorRoot, props: PROPS});

    // The published page at the frame's width (clamp() type depends on it).
    const publishedUrl = frame.url().replace(/[?&]editMode=1.*$/, '').replace(/\?.*$/, '');
    const context = await browser.newContext({ignoreHTTPSErrors: true, viewport: {width: target.frameWidth, height: 1100}});
    const published = await context.newPage();
    await published.goto(publishedUrl, {waitUntil: 'load'});
    const onPage = await published.evaluate(measureIn, {wrapper: target.wrapper, snippet: target.snippet, props: PROPS});
    await context.close();
    expect(onPage, `the rich text "${target.snippet}" (${target.wrapper}) on ${publishedUrl}`).not.toBeNull();

    const after = differences(onPage, withRules);
    const before = differences(onPage, withoutRules);
    await record({page: pageId, url: publishedUrl, wrapper: target.wrapper, snippet: target.snippet, frameWidth: target.frameWidth,
      elements: onPage.elements.length, withoutRules: before, withRules: after});
    test.info().annotations.push({type: 'differences', description: `without the rules ${before.length}, with them ${after.length}`});
    expect(after.length, `with the rules: ${after.join('; ')}`).toBeLessThanOrEqual(before.length);
    expect(after.filter((line) => line.startsWith('root ')), 'the editable takes the page\'s type').toEqual([]);
  });
}
