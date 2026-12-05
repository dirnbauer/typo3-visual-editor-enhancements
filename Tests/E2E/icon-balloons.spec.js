import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {expect, test} from '@playwright/test';
import {openEditFrame} from './support/backend.js';
import {checkControl, expectBalloon} from './support/balloons.js';

/**
 * Text balloons of every icon-only control (Frontend/icon-balloon.js) on real
 * pages of a running installation, in the Visual Editor's edit frame.
 *
 * For each page and module width the spec picks the content elements where a
 * balloon could be cut off or hidden - the first element at the top of the
 * page, the last one at the bottom, the one whose bar is furthest left and
 * furthest right, a nested element, one inside an ancestor that clips
 * (overflow other than visible), the smallest one, one in the middle of the
 * page after scrolling - and checks every button of their action bars, plus
 * the floating library button, the library's preview buttons, the field
 * settings panel's close button and the context chip, where the page offers
 * them. Nothing is saved: Escape, pointer moves and the close buttons only.
 *
 * VEE_BALLOON_PAGES   comma list of page ids (default 505,1253,666 - the lab's
 *                     start page, /content-types/rte-combinations and
 *                     /content-types/data-dashboards with 33 small elements)
 * VEE_BALLOON_WIDTHS  module widths in px (default 1440,1024)
 * VEE_BALLOON_SHOTS   screenshot folder (default var/screenshots/balloons)
 * VEE_BALLOON_RESULTS where the JSON of every measured case goes (optional)
 */

const pages = (process.env.VEE_BALLOON_PAGES ?? '505,1253,666').split(',').map(Number).filter(Boolean);
const widths = (process.env.VEE_BALLOON_WIDTHS ?? '1440,1024').split(',').map(Number).filter(Boolean);
const shots = process.env.VEE_BALLOON_SHOTS ?? join(process.cwd(), 'var/screenshots/balloons');
const resultsFile = process.env.VEE_BALLOON_RESULTS ?? '';
const scheme = process.env.VEE_BALLOON_SCHEME ?? '';

/** @type {object[]} */
let results = [];

/** Merged into the file after every test: a worker restart after a failure must not lose earlier results. */
test.afterEach(async () => {
  if (resultsFile !== '' && results.length > 0) {
    const previous = JSON.parse(await readFile(resultsFile, 'utf8').catch(() => '[]'));
    await writeFile(resultsFile, JSON.stringify([...previous, ...results], null, 2));
    results = [];
  }
});

/** Sizes the browser so the module content frame (right of the menu and the page tree) is `width` px wide. */
async function setModuleWidth(page, width) {
  let viewport = width + 600;
  for (let i = 0; i < 3; i++) {
    await page.setViewportSize({width: viewport, height: 1000});
    await page.waitForTimeout(400);
    const frameWidth = await page.evaluate(() => {
      const frame = document.querySelector('#typo3-contentIframe, iframe[name="list_frame"]');
      return frame ? frame.getBoundingClientRect().width : window.innerWidth;
    });
    if (Math.abs(frameWidth - width) <= 2) {
      return frameWidth;
    }
    viewport += Math.round(width - frameWidth);
  }
  return page.evaluate(() => document.querySelector('#typo3-contentIframe, iframe[name="list_frame"]')?.getBoundingClientRect().width ?? window.innerWidth);
}

/**
 * The content elements of the placement cases, picked in the frame.
 * @return {Promise<Array<{case: string, uid: number}>>}
 */
function pickCases(frame) {
  return frame.evaluate(() => {
    const all = [...document.querySelectorAll('ve-content-element[table="tt_content"]')]
      .filter((node) => node.shadowRoot?.querySelector('.action-bar') && node.getBoundingClientRect().height > 0);
    const doc = (node) => {
      const rect = node.getBoundingClientRect();
      return {left: rect.left, right: rect.right, top: rect.top + scrollY, area: rect.width * rect.height};
    };
    const clipped = (node) => {
      for (let parent = node.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
        const style = getComputedStyle(parent);
        if (style.overflowX !== 'visible' || style.overflowY !== 'visible') {
          return true;
        }
      }
      return false;
    };
    const pick = [];
    const add = (name, node) => node && pick.push({case: name, uid: Number(node.getAttribute('uid'))});
    const byTop = [...all].sort((a, b) => doc(a).top - doc(b).top);
    add('top', byTop[0]);
    add('bottom', byTop.at(-1));
    add('left', [...all].sort((a, b) => doc(a).left - doc(b).left)[0]);
    add('right', [...all].sort((a, b) => doc(b).right - doc(a).right)[0]);
    add('nested', all.find((node) => node.parentElement?.closest('ve-content-element')));
    add('clipped', all.find(clipped));
    add('small', [...all].filter((node) => doc(node).area > 400).sort((a, b) => doc(a).area - doc(b).area)[0]);
    add('scrolled', byTop[Math.floor(byTop.length / 2)]);
    // The tallest element scrolled 5px past the frame's top: the vendor pins its bar inside, at the very top.
    add('top-edge', [...all].sort((a, b) => b.getBoundingClientRect().height - a.getBoundingClientRect().height)[0]);
    return pick;
  });
}

/** Scrolls the case into its place: top and bottom of the page, else the element into the middle. */
async function place(frame, item) {
  await frame.evaluate(({name, uid}) => {
    const node = document.querySelector(`ve-content-element[table="tt_content"][uid="${uid}"]`);
    // Instant: a site's scroll-behavior: smooth would still be moving when the pointer arrives.
    if (name === 'top') {
      scrollTo({top: 0, behavior: 'instant'});
    } else if (name === 'bottom') {
      scrollTo({top: document.documentElement.scrollHeight, behavior: 'instant'});
    } else if (name === 'top-edge') {
      scrollBy({top: node.getBoundingClientRect().top + 5, behavior: 'instant'});
    } else {
      node.scrollIntoView({block: 'center', behavior: 'instant'});
    }
  }, item);
  await frame.waitForTimeout(150);
}

/**
 * Moves the mouse onto a locator's box without scrolling (Playwright's hover()
 * scrolls its target into view, which would undo the top-edge placement).
 * @param {import('@playwright/test').Page} page
 * @param {import('@playwright/test').Locator} locator
 * @param {{x: number, y: number}|null} at offset inside the box, default the centre
 */
/**
 * Like Playwright's own stability check: the box must not move between three
 * reads 80 ms apart (the Visual Editor places its bar after the hover).
 */
async function stableBox(page, locator) {
  let box = await locator.boundingBox();
  let stable = 0;
  for (let i = 0; i < 30 && stable < 2; i++) {
    await page.waitForTimeout(80);
    const again = await locator.boundingBox();
    const same = box !== null && again !== null && ['x', 'y', 'width', 'height'].every((key) => Math.abs(box[key] - again[key]) < 0.5);
    stable = same ? stable + 1 : 0;
    box = again;
  }
  return box;
}

async function pointAt(page, locator, at = null) {
  const box = await stableBox(page, locator);
  if (box === null) {
    await locator.hover({force: true});
    return;
  }
  await page.mouse.move(box.x + (at?.x ?? box.width / 2), box.y + (at?.y ?? box.height / 2), {steps: 2});
}

/**
 * Puts the pointer on the element so the vendor shows its bar: on a point the
 * element itself owns (elementFromPoint), not a nested element's and not a
 * sticky site header lying over it, and without scrolling.
 */
async function showBar(frame, uid) {
  const point = await frame.evaluate((uid) => {
    const host = document.querySelector(`ve-content-element[table="tt_content"][uid="${uid}"]`);
    const rect = host.getBoundingClientRect();
    const height = document.documentElement.clientHeight;
    const width = document.documentElement.clientWidth;
    const top = Math.max(rect.top, 0);
    const bottom = Math.min(rect.bottom, height);
    for (let y = top + 3; y < bottom - 1; y += 12) {
      for (let x = Math.max(rect.left, 0) + 3; x < Math.min(rect.right, width) - 1; x += 24) {
        const hit = document.elementFromPoint(x, y);
        // The element itself or its own content, not a nested content element.
        if (hit && host.contains(hit) && hit.closest('ve-content-element') === host) {
          return {x, y};
        }
      }
    }
    return null;
  }, uid);
  const page = frame.page();
  if (point === null) {
    await frame.locator(`ve-content-element[table="tt_content"][uid="${uid}"]`).first().hover({position: {x: 3, y: 3}, force: true});
  } else {
    const frameBox = await (await frame.frameElement()).boundingBox();
    await page.mouse.move(frameBox.x + point.x, frameBox.y + point.y, {steps: 2});
  }
  await frame.waitForFunction((uid) => document.querySelector(`ve-content-element[table="tt_content"][uid="${uid}"]`)
    .shadowRoot.querySelector('.action-bar')?.classList.contains('hovered'), uid, {timeout: 5000}).catch(() => {});
}

for (const pageId of pages) {
  for (const width of widths) {
    test(`page ${pageId} at ${width} px module width: every action-bar button of every placement case`, async ({page}) => {
      test.setTimeout(900000);
      await page.goto('/typo3/');
      const measuredWidth = await setModuleWidth(page, width);
      const frame = await openEditFrame(page, pageId);
      if (scheme !== '') {
        await frame.evaluate((scheme) => document.documentElement.style.setProperty('--ve-t3-color-scheme', scheme), scheme);
      }
      const frameElement = await frame.frameElement();
      const offset = await frameElement.boundingBox();
      const away = {x: offset.x + offset.width - 3, y: offset.y + offset.height - 3};
      const cases = await pickCases(frame);
      expect(cases.length, 'content elements with an action bar').toBeGreaterThan(0);
      await mkdir(shots, {recursive: true});

      for (const item of cases) {
        await place(frame, item);
        await showBar(frame, item.uid);
        const names = await frame.locator(`ve-content-element[table="tt_content"][uid="${item.uid}"]`).first()
          .evaluate((node) => [...node.shadowRoot.querySelector('.action-bar').querySelectorAll('.button')]
            .filter((button) => !button.hidden && button.getBoundingClientRect().width > 0).map((button) => button.getAttribute('aria-label')));
        for (const name of names) {
          const control = frame.locator(`ve-content-element[table="tt_content"][uid="${item.uid}"] .action-bar .button[aria-label="${name}"]`).first();
          const hover = async () => {
            await place(frame, item);
            await showBar(frame, item.uid);
            await pointAt(page, control);
          };
          const label = `page ${pageId} @${width} ${item.case} uid ${item.uid} "${name}"`;
          // A button that something outside its own element covers (a sticky site header over
          // the Visual Editor's pinned bar) cannot be pointed at by anyone: recorded, not a balloon failure.
          await place(frame, item);
          await showBar(frame, item.uid);
          await stableBox(page, control);
          const cover = await control.evaluate((node) => {
            const rect = node.getBoundingClientRect();
            const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
            const host = node.getRootNode().host;
            return hit === null || hit === host || host?.contains(hit) ? null : `${hit.localName}.${[...hit.classList].join('.')}`;
          });
          if (cover !== null) {
            results.push({page: pageId, width, frameWidth: measuredWidth, case: item.case, uid: item.uid, control: name, ok: null, coveredBy: cover});
            continue;
          }
          let state;
          try {
            state = await checkControl(page, control, {text: name, label, away, hover, doc: frame.locator('html')});
            results.push({page: pageId, width, frameWidth: measuredWidth, case: item.case, uid: item.uid, control: name, ok: true, side: state.side, balloon: state.balloon, viewport: state.viewport});
          } catch (error) {
            const diagnosis = await control.evaluate((node) => {
              const rect = node.getBoundingClientRect();
              const x = rect.left + rect.width / 2;
              const y = rect.top + rect.height / 2;
              let hit = document.elementFromPoint(x, y);
              let path = hit ? [hit.localName + '.' + [...hit.classList].join('.')] : [];
              while (hit?.shadowRoot) {
                const inner = hit.shadowRoot.elementFromPoint(x, y);
                if (!inner || inner === hit) { break; }
                hit = inner;
                path.push(hit.localName + '.' + [...hit.classList].join('.'));
              }
              const bar = node.closest('.action-bar');
              return {rect: [rect.left, rect.top, rect.width, rect.height].map(Math.round), hitPath: path, barClass: bar?.className,
                barOpacity: bar ? getComputedStyle(bar).opacity : null, scrollY: Math.round(scrollY)};
            }).catch((e) => ({error: String(e)}));
            results.push({page: pageId, width, frameWidth: measuredWidth, case: item.case, uid: item.uid, control: name, ok: false, error: String(error.message).split('\n')[0], diagnosis});
            throw error;
          }
        }
        // One screenshot per case: the last reachable button, pointer on it; a
        // bar covered by the site entirely gets its screenshot as evidence.
        const reachable = results.filter((result) => result.case === item.case && result.uid === item.uid && result.ok === true).map((result) => result.control);
        const suffix = scheme ? `-${scheme}` : '';
        if (reachable.length > 0) {
          const last = frame.locator(`ve-content-element[table="tt_content"][uid="${item.uid}"] .action-bar .button[aria-label="${reachable.at(-1)}"]`).first();
          await place(frame, item);
          await showBar(frame, item.uid);
          await pointAt(page, last);
          await expectBalloon(last, reachable.at(-1));
          await page.screenshot({path: join(shots, `lab-${pageId}-${width}-${item.case}${suffix}.png`)});
          await page.mouse.move(away.x, away.y);
        } else if (names.length > 0) {
          await place(frame, item);
          await showBar(frame, item.uid);
          await page.screenshot({path: join(shots, `lab-${pageId}-${width}-${item.case}-bar-covered-by-site${suffix}.png`)});
          await page.mouse.move(away.x, away.y);
        }
      }
    });

    test(`page ${pageId} at ${width} px module width: floating library button, library preview, field settings and context chip`, async ({page}) => {
      test.setTimeout(600000);
      await page.goto('/typo3/');
      await setModuleWidth(page, width);
      const frame = await openEditFrame(page, pageId);
      const frameElement = await frame.frameElement();
      const offset = await frameElement.boundingBox();
      const away = {x: offset.x + offset.width - 3, y: offset.y + offset.height - 3};
      const checked = [];

      // The floating library button (top right of the frame).
      const fab = frame.locator('ve-element-library-button .fab');
      if (await fab.count() > 0) {
        const name = await fab.getAttribute('aria-label');
        const state = await checkControl(page, fab, {text: name, label: `FAB page ${pageId} @${width}`, away, doc: frame.locator('html')});
        checked.push({control: 'library button', name, side: state.side});
        await fab.hover();
        await expectBalloon(fab, name);
        await page.screenshot({path: join(shots, `lab-${pageId}-${width}-library-button${scheme ? `-${scheme}` : ''}.png`)});
        // The library panel: the zoom (loupe) button of the first preview.
        await fab.click();
        const loupe = frame.locator('ve-element-library .previewLoupe').first();
        if (await loupe.waitFor({state: 'visible', timeout: 30000}).then(() => true).catch(() => false)) {
          await loupe.scrollIntoViewIfNeeded();
          const loupeName = await loupe.getAttribute('aria-label');
          const loupeState = await checkControl(page, loupe, {text: loupeName, label: `loupe page ${pageId} @${width}`, away, focus: false, doc: frame.locator('html')});
          checked.push({control: 'preview zoom', name: loupeName, side: loupeState.side});
          await page.screenshot({path: join(shots, `lab-${pageId}-${width}-library-loupe${scheme ? `-${scheme}` : ''}.png`)});
        }
        await page.keyboard.press('Escape');
        if (await frame.locator('ve-element-library-button .fab.open').count() > 0) {
          await fab.click();
        }
      }

      // The field settings panel: its close button.
      const withSettings = await frame.evaluate(() => [...document.querySelectorAll('ve-content-element[table="tt_content"]')]
        .find((node) => node.shadowRoot?.querySelector('[data-ve-enhancement="field-chooser"]') && node.getBoundingClientRect().height > 0)?.getAttribute('uid') ?? null);
      if (withSettings !== null) {
        await frame.evaluate((uid) => document.querySelector(`ve-content-element[table="tt_content"][uid="${uid}"]`).scrollIntoView({block: 'center'}), withSettings);
        await showBar(frame, withSettings);
        await frame.locator(`ve-content-element[table="tt_content"][uid="${withSettings}"] .action-bar [data-ve-enhancement="field-chooser"]`).first().click();
        const close = frame.locator('ve-field-chooser .closeButton[aria-label]').last();
        await close.waitFor({state: 'visible', timeout: 30000});
        const name = await close.getAttribute('aria-label');
        await close.hover();
        await expectBalloon(close, name);
        await page.screenshot({path: join(shots, `lab-${pageId}-${width}-field-settings-close${scheme ? `-${scheme}` : ''}.png`)});
        // Escape closes the panel and its balloon.
        const state = await checkControl(page, close, {text: name, label: `field settings close page ${pageId} @${width}`, away, focus: false, doc: frame.locator('html')});
        checked.push({control: 'field settings close', name, side: state.side});
        if (await close.count() > 0) {
          await close.click();
        }
      }

      // The context chip on an editable output: only outputs with related settings fields show it.
      const editables = frame.locator('ve-content-element [contenteditable]');
      const chip = frame.locator('ve-context-chip .chip');
      let shown = false;
      for (let i = 0; i < Math.min(await editables.count(), 15) && !shown; i++) {
        const editable = editables.nth(i);
        await editable.scrollIntoViewIfNeeded();
        await editable.hover({force: true});
        shown = await frame.waitForFunction(() => document.querySelector('ve-context-chip')?.hasAttribute('visible'), undefined, {timeout: 1500})
          .then(() => true).catch(() => false);
      }
      {
        if (shown) {
          const name = await chip.getAttribute('aria-label');
          await chip.hover();
          const state = await expectBalloon(chip, name);
          expect(state.inside && state.topmost && !state.overlapsControl, `chip ${JSON.stringify(state)}`).toBe(true);
          checked.push({control: 'context chip', name, side: state.side});
          await page.screenshot({path: join(shots, `lab-${pageId}-${width}-context-chip${scheme ? `-${scheme}` : ''}.png`)});
        }
      }
      results.push({page: pageId, width, case: 'other controls', checked});
      expect(checked.length, 'at least the floating library button or the field settings were checked').toBeGreaterThan(0);
    });
  }
}
