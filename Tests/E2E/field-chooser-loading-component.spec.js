import {expect, test} from '@playwright/test';
import {actionBarHarness, collectionField, element} from './support/action-bar-harness.js';

/**
 * The field settings panel opens at once and stays usable under a slow server
 * (Frontend/field-chooser-warmup.js, the panel's loading state). The options
 * request and the panel's module requests are delayed by route interception;
 * timings are measured in the page from the click (capture phase) to the
 * panel's first paint (header + skeleton) and to its fields.
 */

const choice = (name) => ({name, label: name, type: 'select', value: 'a', tab: 'General', tabId: 1, items: [{value: 'a', label: 'A'}, {value: 'b', label: 'B'}]});
const fields = () => [choice('Layout'), choice('Frame'), collectionField()];
const settings = (page, uid = 1) => page.locator(`ve-content-element[uid="${uid}"] .action-bar [data-ve-enhancement="field-chooser"]`);

async function showBar(page, uid = 1) {
  const box = await page.locator(`ve-content-element[uid="${uid}"]`).boundingBox();
  await page.mouse.move(box.x + 30, box.y + 30);
  await page.waitForFunction((uid) => document.querySelector(`ve-content-element[uid="${uid}"]`).shadowRoot.querySelector('.action-bar').classList.contains('hovered'), uid);
}

/** Clicks and measures click -> panel painted (first) and click -> fields shown (full), in ms. */
async function clickAndTime(page, locator, timeout = 20000) {
  await page.evaluate(() => {
    window.__t = {};
    window.addEventListener('click', () => {
      window.__t.click = performance.now();
      const tick = () => {
        const root = document.querySelector('ve-field-chooser')?.shadowRoot;
        if (root?.querySelector('.popover') && window.__t.first === undefined) { window.__t.first = performance.now(); }
        if (root?.querySelector('.field') && window.__t.full === undefined) { window.__t.full = performance.now(); }
        if (root?.querySelector('.loadingNote') && window.__t.slow === undefined) { window.__t.slow = performance.now(); }
        if (window.__t.full === undefined) { requestAnimationFrame(tick); }
      };
      requestAnimationFrame(tick);
    }, {capture: true, once: true});
  });
  await locator.click();
  await page.waitForFunction(() => window.__t.full !== undefined, null, {timeout});
  return page.evaluate(() => ({first: Math.round(window.__t.first - window.__t.click), full: Math.round(window.__t.full - window.__t.click),
    slow: window.__t.slow === undefined ? null : Math.round(window.__t.slow - window.__t.click)}));
}

test('the panel modules load after the page, when it is idle - never before load', async ({page}) => {
  const {state} = await actionBarHarness(page, {mode: 'balloon', payload: () => fields()});
  await expect.poll(() => state.requests.filter((request) => request.kind === 'chooser-module').length, {timeout: 10000}).toBeGreaterThan(0);
  const loadEnd = await page.evaluate(() => performance.timeOrigin + performance.getEntriesByType('navigation')[0].loadEventEnd);
  const first = Math.min(...state.requests.filter((request) => request.kind === 'chooser-module').map((request) => request.at));
  expect(first, 'the first panel module is requested after the load event').toBeGreaterThanOrEqual(Math.floor(loadEnd) - 5);
  expect(state.requests.filter((request) => request.kind === 'options'), 'no options request without an intent').toEqual([]);
});

const rows = [];
for (const delay of [0, 1000, 5000]) {
  test(`options answered after ${delay} ms: cold click and a click 500 ms after hovering`, async ({page}) => {
    test.setTimeout(120000);
    const {state} = await actionBarHarness(page, {mode: 'balloon', optionsDelay: delay, payload: () => fields()});
    await expect.poll(() => state.requests.some((request) => request.kind === 'chooser-module'), {timeout: 10000}).toBe(true);
    await page.waitForTimeout(300);

    // Cold: no dwell before the click.
    await showBar(page);
    const cold = await clickAndTime(page, settings(page));
    await page.keyboard.press('Escape');

    // Warm: another element, hovered 500 ms before the click.
    await page.evaluate(() => { document.querySelector('ve-field-chooser')?.close?.(); });
    const warmPage = page;
    await warmPage.mouse.move(5, 5);
    await showBar(warmPage, 5);
    await warmPage.waitForTimeout(500 + delay);
    const warm = await clickAndTime(warmPage, settings(warmPage, 5));
    rows.push({delay, cold, warm});
    test.info().annotations.push({type: 'timings', description: JSON.stringify({delay, cold, warm})});

    expect(cold.first, 'the panel paints at once, whatever the server does').toBeLessThan(300);
    expect(cold.full).toBeGreaterThanOrEqual(delay - 50);
    if (delay >= 2000) {
      expect(cold.slow, 'it says the server is slow after 2 s').not.toBeNull();
      expect(cold.slow).toBeGreaterThanOrEqual(1950);
    }
    expect(warm.full, 'prefetched while hovering: fields almost at once').toBeLessThan(100);
  });
}

test('a module answered after 5 s: the Settings button is busy until the panel opens, then it fills in', async ({page}) => {
  test.setTimeout(120000);
  await actionBarHarness(page, {mode: 'balloon', moduleDelay: 5000, payload: () => fields()});
  await showBar(page);
  const button = settings(page);
  await button.click();
  await expect(button).toHaveAttribute('aria-busy', 'true');
  await page.waitForFunction(() => document.querySelector('ve-field-chooser')?.shadowRoot?.querySelector('.field'), null, {timeout: 20000});
  await expect(button).not.toHaveAttribute('aria-busy', /.*/);
});

test('slow answer: skeleton at once, one announcement, "slow" after 2 s, "Try again" after 10 s starts a new request', async ({page}) => {
  test.setTimeout(120000);
  const {state} = await actionBarHarness(page, {mode: 'balloon', optionsDelay: 14000, payload: () => fields()});
  await expect.poll(() => state.requests.some((request) => request.kind === 'chooser-module'), {timeout: 10000}).toBe(true);
  await showBar(page);
  // Timeline in the page, from the click: skeleton, live region text, slow note, retry button.
  await page.evaluate(() => {
    window.__s = {statusTexts: new Set()};
    window.addEventListener('click', () => {
      const t0 = performance.now();
      const tick = () => {
        const root = document.querySelector('ve-field-chooser')?.shadowRoot;
        const at = Math.round(performance.now() - t0);
        if (root?.querySelector('.skeleton') && window.__s.skeleton === undefined) { window.__s.skeleton = at; }
        // Live regions that say something (the panel's notice region stays, empty, in the DOM).
        const speaking = [...(root?.querySelectorAll('.popover [role="status"]') ?? [])].filter((node) => node.textContent.trim() !== '');
        speaking.forEach((node) => window.__s.statusTexts.add(node.textContent.trim()));
        window.__s.maxStatus = Math.max(window.__s.maxStatus ?? 0, speaking.length);
        if (root?.querySelector('.loadingNote') && window.__s.slow === undefined) { window.__s.slow = at; }
        if (root?.querySelector('.retryButton') && window.__s.retry === undefined) { window.__s.retry = at; }
        if (window.__s.retry === undefined) { requestAnimationFrame(tick); }
      };
      requestAnimationFrame(tick);
    }, {capture: true, once: true});
  });
  await settings(page).evaluate((button) => button.click());
  await page.waitForFunction(() => window.__s.retry !== undefined, null, {timeout: 15000});
  const timeline = await page.evaluate(() => ({skeleton: window.__s.skeleton, slow: window.__s.slow, retry: window.__s.retry,
    statusTexts: [...window.__s.statusTexts], maxStatus: window.__s.maxStatus}));
  test.info().annotations.push({type: 'timeline', description: JSON.stringify(timeline)});
  expect(timeline.skeleton).toBeLessThan(300);
  expect(timeline.slow).toBeGreaterThanOrEqual(1950);
  expect(timeline.slow).toBeLessThan(2600);
  expect(timeline.retry).toBeGreaterThanOrEqual(9950);
  expect(timeline.maxStatus, 'one live region speaks').toBe(1);
  expect(timeline.statusTexts, 'it keeps one text: announced once').toHaveLength(1);
  const panel = page.locator('ve-field-chooser .popover');
  const before = state.requests.filter((request) => request.kind === 'options').length;
  await panel.locator('.retryButton').click();
  await expect.poll(() => state.requests.filter((request) => request.kind === 'options').length).toBe(before + 1);
  await expect(panel.locator('.field').first()).toBeVisible({timeout: 20000});
});

test('an error offers "Try again"', async ({page}) => {
  let fail = true;
  await actionBarHarness(page, {mode: 'balloon', payload: () => (fail ? [] : fields())});
  await page.route('https://component.test/**veFieldOptions**', (route) => (fail ? route.fulfill({status: 500, json: {error: 'boom'}}) : route.fallback()));
  await showBar(page);
  await settings(page).click();
  const panel = page.locator('ve-field-chooser .popover');
  await expect(panel.locator('[role="alert"]')).toBeVisible();
  fail = false;
  await panel.locator('.retryButton').click();
  await expect(panel.locator('.field').first()).toBeVisible();
});

test('no request storm: the pointer crossing twenty elements requests nothing, resting on one requests it once', async ({page}) => {
  // Tall enough that all twenty elements are on screen (a move outside the viewport is no move).
  await page.setViewportSize({width: 1280, height: 3000});
  const body = () => Array.from({length: 20}, (_, i) => element(100 + i, 'text', `Element ${i + 1}`, `<p>Text ${i + 1}</p>`)).join('');
  const {state} = await actionBarHarness(page, {mode: 'balloon', contextButtons: true, body, payload: () => fields(),
    css: 've-content-element { display: block; margin: 0 0 4px !important; } .ce { min-height: 0; padding: 8px; }'});
  const boxes = [];
  for (let i = 0; i < 20; i++) {
    boxes.push(await page.locator(`ve-content-element[uid="${100 + i}"]`).boundingBox());
  }
  for (const box of boxes) {
    await page.mouse.move(box.x + 60, box.y + box.height / 2, {steps: 2});
    await page.waitForTimeout(40);
  }
  await page.mouse.move(5, 2);
  await page.waitForTimeout(600);
  const crossing = state.requests.filter((request) => request.kind === 'options').length;
  expect(crossing, 'crossing twenty elements in about a second').toBe(0);
  await page.mouse.move(boxes[7].x + 60, boxes[7].y + boxes[7].height / 2);
  await page.waitForTimeout(700);
  const resting = state.requests.filter((request) => request.kind === 'options');
  expect(resting.length).toBe(1);
  expect(resting[0].url).toContain('uid=107');
  test.info().annotations.push({type: 'requests', description: `crossing ${crossing}, resting ${resting.length}`});
});

test.afterAll(() => {
  if (rows.length) {
    console.log('FIELD-CHOOSER-TIMINGS', JSON.stringify(rows));
  }
});
