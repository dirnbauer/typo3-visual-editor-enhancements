import {readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {expect, test} from '@playwright/test';
import {openEditFrame} from './support/backend.js';

/**
 * The field settings panel on a real page of a running installation, with the
 * options request (?veFieldOptions) and the panel's module requests delayed by
 * route interception: page load is not slowed (no panel module before the
 * frame's load event), and click -> panel painted / click -> fields shown are
 * measured in the frame, cold (clicked as soon as the bar shows) and warm
 * (clicked 500 ms after the pointer came to rest on the element).
 *
 * VEE_PANEL_PAGE    default 666 (a page with many small elements)
 * VEE_PANEL_RESULTS JSON file for the timings (optional)
 * VEE_BALLOON_SHOTS screenshot folder
 */

const pageId = Number(process.env.VEE_PANEL_PAGE ?? 666);
const resultsFile = process.env.VEE_PANEL_RESULTS ?? '';
const shots = process.env.VEE_BALLOON_SHOTS ?? join(process.cwd(), 'var/screenshots/balloons');
const scheme = process.env.VEE_BALLOON_SCHEME ?? '';

async function record(entry) {
  if (resultsFile === '') {
    return;
  }
  const previous = JSON.parse(await readFile(resultsFile, 'utf8').catch(() => '[]'));
  await writeFile(resultsFile, JSON.stringify([...previous, entry], null, 2));
}

/** Elements with a Settings button, looked up (uids change with every seed). */
function settingsUids(frame) {
  return frame.evaluate(() => [...document.querySelectorAll('ve-content-element[table="tt_content"]')]
    .filter((node) => node.shadowRoot?.querySelector('[data-ve-enhancement="field-chooser"]') && node.getBoundingClientRect().height > 40)
    .map((node) => node.getAttribute('uid')));
}

async function hoverElement(page, frame, uid) {
  await frame.evaluate((uid) => document.querySelector(`ve-content-element[table="tt_content"][uid="${uid}"]`).scrollIntoView({block: 'center', behavior: 'instant'}), uid);
  const frameBox = await (await frame.frameElement()).boundingBox();
  const point = await frame.evaluate((uid) => {
    const host = document.querySelector(`ve-content-element[table="tt_content"][uid="${uid}"]`);
    const rect = host.getBoundingClientRect();
    for (let y = Math.max(rect.top, 0) + 4; y < Math.min(rect.bottom, innerHeight) - 2; y += 12) {
      for (let x = Math.max(rect.left, 0) + 4; x < Math.min(rect.right, innerWidth) - 2; x += 24) {
        const hit = document.elementFromPoint(x, y);
        if (hit && host.contains(hit) && hit.closest('ve-content-element') === host) {
          return {x, y};
        }
      }
    }
    return {x: rect.left + 8, y: Math.max(rect.top, 0) + 8};
  }, uid);
  await page.mouse.move(frameBox.x + point.x, frameBox.y + point.y, {steps: 2});
  await frame.waitForFunction((uid) => document.querySelector(`ve-content-element[table="tt_content"][uid="${uid}"]`)
    .shadowRoot.querySelector('.action-bar')?.classList.contains('hovered'), uid, {timeout: 5000});
}

/** Click (in the frame, no pointer travel) and time panel paint and fields. */
async function clickAndTime(frame, uid, timeout = 30000) {
  await frame.evaluate((uid) => {
    window.__t = {};
    const button = document.querySelector(`ve-content-element[table="tt_content"][uid="${uid}"]`).shadowRoot.querySelector('[data-ve-enhancement="field-chooser"]');
    window.__t.click = performance.now();
    const tick = () => {
      const root = document.querySelector('ve-field-chooser')?.shadowRoot;
      if (root?.querySelector('.popover') && window.__t.first === undefined) { window.__t.first = performance.now(); }
      if (root?.querySelector('.loadingNote') && window.__t.slow === undefined) { window.__t.slow = performance.now(); }
      if (root?.querySelector('.field, .collection, .popover .status:not(.loadingNote)') && !root.querySelector('.skeleton') && window.__t.full === undefined) {
        window.__t.full = performance.now();
      }
      if (window.__t.full === undefined) { requestAnimationFrame(tick); }
    };
    requestAnimationFrame(tick);
    button.click();
  }, uid);
  await frame.waitForFunction(() => window.__t.full !== undefined, null, {timeout});
  return frame.evaluate(() => ({first: Math.round(window.__t.first - window.__t.click), full: Math.round(window.__t.full - window.__t.click),
    slow: window.__t.slow === undefined ? null : Math.round(window.__t.slow - window.__t.click)}));
}

async function closePanel(frame) {
  await frame.evaluate(() => document.querySelector('ve-field-chooser')?.close?.({restoreFocus: false}));
}

test('page load: no panel module before the frame is loaded', async ({page}) => {
  test.setTimeout(300000);
  // Request events with wall-clock times (the page's resource-timing buffer
  // of 250 entries is full long before the idle preload on a real page).
  const requests = [];
  page.on('request', (request) => {
    const url = request.url();
    if (/\/ve-field-chooser\.js/.test(url) || url.includes('veFieldOptions=1')) {
      requests.push({kind: url.includes('veFieldOptions') ? 'options' : 'panel module', at: Date.now()});
    }
  });
  const frame = await openEditFrame(page, pageId);
  await frame.waitForFunction(() => customElements.get('ve-field-chooser') !== undefined, null, {timeout: 20000});
  const load = await frame.evaluate(() => {
    const navigation = performance.getEntriesByType('navigation')[0];
    return {loadEnd: performance.timeOrigin + navigation.loadEventEnd, interactive: performance.timeOrigin + navigation.domInteractive};
  });
  const module = requests.find((request) => request.kind === 'panel module');
  const timing = {loadEventEnd: Math.round(load.loadEnd - load.interactive), moduleRequested: module ? Math.round(module.at - load.interactive) : null,
    optionsBeforeIntent: requests.filter((request) => request.kind === 'options').length};
  await record({case: 'page load (ms after domInteractive)', ...timing});
  expect(module, 'the panel module is preloaded').toBeDefined();
  expect(module.at, `the panel module is requested after the frame's load event (${JSON.stringify(timing)})`).toBeGreaterThanOrEqual(Math.floor(load.loadEnd) - 5);
  expect(timing.optionsBeforeIntent).toBe(0);
});

for (const delay of [0, 1000, 5000]) {
  test(`options answered after +${delay} ms: cold and warm clicks`, async ({page}) => {
    test.setTimeout(300000);
    await page.route('**/*veFieldOptions=1*', async (route) => {
      if (delay > 0) {
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
      await route.continue();
    });
    const frame = await openEditFrame(page, pageId);
    await frame.waitForFunction(() => customElements.get('ve-field-chooser') !== undefined, null, {timeout: 20000});
    const uids = await settingsUids(frame);
    expect(uids.length).toBeGreaterThan(3);
    // Cold: clicked as soon as the bar shows (no dwell).
    await hoverElement(page, frame, uids[1]);
    const cold = await clickAndTime(frame, uids[1]);
    if (delay === 5000) {
      await closePanel(frame);
      await hoverElement(page, frame, uids[3]);
      await frame.evaluate((uid) => document.querySelector(`ve-content-element[table="tt_content"][uid="${uid}"]`).shadowRoot.querySelector('[data-ve-enhancement="field-chooser"]').click(), uids[3]);
      await page.waitForTimeout(2300);
      await page.screenshot({path: join(shots, `lab-${pageId}-panel-slow-server${scheme ? `-${scheme}` : ''}.png`)});
    }
    await closePanel(frame);
    // Warm: the pointer rests on the element 500 ms before the click.
    await hoverElement(page, frame, uids[2]);
    await page.waitForTimeout(500);
    const warm = await clickAndTime(frame, uids[2]);
    await closePanel(frame);
    await record({case: 'options delay', delay, cold, warm});
    test.info().annotations.push({type: 'timings', description: JSON.stringify({delay, cold, warm})});
    expect(cold.first, 'the panel paints at once').toBeLessThan(300);
    if (delay >= 2000) {
      expect(cold.slow, 'says the server is slow').not.toBeNull();
    }
    if (delay === 0) {
      expect(warm.full, 'a click 500 ms after hovering: content in under 100 ms').toBeLessThan(100);
    }
  });
}

test('panel modules answered after +5 s, clicked right after load: the button is busy, then the panel opens and fills', async ({page}) => {
  test.setTimeout(300000);
  await page.route('**/ve-field-chooser*', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 5000));
    await route.continue();
  });
  const frame = await openEditFrame(page, pageId);
  const uids = await settingsUids(frame);
  await hoverElement(page, frame, uids[1]);
  const timing = await clickAndTime(frame, uids[1], 60000);
  await record({case: 'module delay', delay: 5000, ...timing});
  expect(timing.full).toBeGreaterThan(0);
});

test('no request storm on the real page: crossing twenty elements quickly requests nothing extra', async ({page}) => {
  test.setTimeout(300000);
  const requests = [];
  page.on('request', (request) => { if (request.url().includes('veFieldOptions=1')) { requests.push(request.url()); } });
  const frame = await openEditFrame(page, pageId);
  const frameBox = await (await frame.frameElement()).boundingBox();
  // Sweep down the middle of the frame across the page, fast (about 7 px/ms),
  // scrolling between sweeps with the pointer parked outside the frame.
  const outside = {x: frameBox.x - 40, y: frameBox.y + 20};
  let crossed = 0;
  for (let step = 0; step < 12 && crossed < 20; step++) {
    const visible = await frame.evaluate(() => [...document.querySelectorAll('ve-content-element[table="tt_content"]')]
      .filter((node) => node.parentElement?.closest('ve-content-element') === null)
      .filter((node) => { const r = node.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; }).length);
    for (let y = 30; y < frameBox.height - 20; y += 110) {
      await page.mouse.move(frameBox.x + frameBox.width / 2, frameBox.y + y);
      await page.waitForTimeout(15);
    }
    crossed += visible;
    await page.mouse.move(outside.x, outside.y);
    await frame.evaluate(() => scrollBy({top: innerHeight * 0.9, behavior: 'instant'}));
    await page.waitForTimeout(50);
  }
  await page.waitForTimeout(600);
  await record({case: 'request storm', elementsCrossed: crossed, optionsRequests: requests.length});
  expect(crossed).toBeGreaterThanOrEqual(20);
  expect(requests.length, `${requests.length} requests while crossing ${crossed} elements`).toBe(0);
});
