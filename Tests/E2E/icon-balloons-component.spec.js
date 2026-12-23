import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {expect, test} from '@playwright/test';
import {actionBarHarness, element, screenshotDir, visibleElementToggleName} from './support/action-bar-harness.js';
import {balloonState, checkControl, expectBalloon, expectNoBalloonFor, isTopMostAtCentre} from './support/balloons.js';

/**
 * Text balloons of the icon-only controls (Frontend/icon-balloon.js) against
 * the real vendor content element, the real Core contextual edit trigger and
 * our real injection pass - no backend, no sign-in. The page puts content
 * elements in every place where a balloon could be cut off or hidden: the
 * top, bottom, left and right edge, a nested element, an element inside an
 * `overflow: hidden` + `transform` container (its own stacking context) and
 * one under a sticky site header.
 *
 * Screenshots go to VEE_BALLOON_SHOTS (default var/screenshots/balloons).
 */

const shots = process.env.VEE_BALLOON_SHOTS ?? join(screenshotDir, 'balloons');

const ce = (uid) => `ve-content-element[uid="${uid}"]`;
const button = (page, uid, name) => page.locator(`${ce(uid)} .action-bar .button[aria-label="${name}"]`).first();

const CSS = `
  body { padding: 0 !important; }
  ve-content-element { margin: 0 !important; display: block; }
  .ce { min-height: 120px; }
  .rail { display: flex; justify-content: space-between; gap: 24px; margin-top: 160px; }
  .rail > ve-content-element { width: 300px; }
  .clip { margin: 120px 160px; height: 220px; overflow: hidden; transform: translateZ(0); isolation: isolate; position: relative; z-index: 1;
    border: 2px dashed #c33; padding: 60px 40px 0; }
  .zone { margin-top: 160px; }
  .sticky { position: sticky; top: 0; z-index: 1000; height: 64px; background: #234; color: #fff; display: flex; align-items: center; padding: 0 24px; }
  .nest { margin: 140px 120px 0; }
  .nest .ce .ce { background: #eef; }
  .spacer { height: 900px; }
`;

const BODY = () => `
  ${element(11, 'text', 'Top element', '<p>The first element of the page, its action bar at the top edge.</p>')}
  <div class="rail">
    ${element(12, 'text', 'Left', '<p>At the left edge.</p>')}
    ${element(13, 'text', 'Right', '<p>At the right edge.</p>')}
  </div>
  <div class="clip">${element(14, 'text', 'Clipped', '<p>Inside overflow:hidden with transform and z-index.</p>')}</div>
  <div class="nest">${element(15, 'text', 'Container', element(16, 'text', 'Nested', '<p>A nested element.</p>'))}</div>
  <div class="zone">
    <header class="sticky">Sticky site header (z-index 1000)</header>
    <div style="height: 120px"></div>
    ${element(17, 'feature_cards', 'Feature Cards', '<p>Action bar with our buttons, under a sticky header.</p>')}
    <div class="spacer"></div>
  </div>
  ${element(18, 'text', 'Bottom element', '<p>The last element of the page.</p>')}
`;

/** Hover the element so the vendor shows its bar. */
async function showBar(page, uid) {
  const target = page.locator(ce(uid)).first();
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  await page.mouse.move(box.x + Math.min(40, box.width / 2), box.y + Math.min(60, box.height / 2));
  await page.waitForFunction((uid) => document.querySelector(`ve-content-element[uid="${uid}"]`).shadowRoot
    .querySelector('.action-bar').classList.contains('hovered'), uid);
}

/** Brings the element where the case wants it, then puts the pointer on the button. */
const CASES = [
  {name: 'top', uid: 11, place: async (page) => page.evaluate(() => scrollTo(0, 0))},
  {name: 'left', uid: 12},
  {name: 'right', uid: 13},
  {name: 'clipped', uid: 14},
  {name: 'nested', uid: 16},
  {name: 'sticky-header', uid: 17, place: async (page) => page.evaluate(() => {
    // The element's bar sits right under the sticky header: no room above in the visible page.
    const target = document.querySelector('ve-content-element[uid="17"]');
    scrollBy(0, target.getBoundingClientRect().top - 64 - 40);
  })},
  {name: 'bottom', uid: 18, place: async (page) => page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))},
];

async function harness(page, options = {}) {
  await actionBarHarness(page, {mode: 'balloon', body: BODY, css: CSS, collectionTypes: {tt_content: {feature_cards: ['cards']}}, ...options});
}

for (const width of [1440, 1024]) {
  test(`every placement case at ${width} px: shown, inside, top-most, not over its control, right text, gone after Escape and leave`, async ({page}) => {
    await page.setViewportSize({width, height: 900});
    await harness(page);
    const results = [];
    for (const item of CASES) {
      const names = ['Edit content element', 'Add content element'];
      for (const name of names) {
        const control = button(page, item.uid, name);
        const hover = async () => {
          if (item.place) {
            await item.place(page);
          }
          await showBar(page, item.uid);
          await control.hover();
        };
        const state = await checkControl(page, control, {text: name, label: `${item.name} ${name} @${width}`, away: {x: width / 2, y: 5}, hover});
        results.push({case: item.name, name, side: state.side, balloon: state.balloon, control: state.control});
      }
    }
    // The edges do what they should: below at the top edge, shifted sideways at the left and right.
    const of = (name) => results.filter((result) => result.case === name);
    expect(of('top').every((result) => result.side === 'bottom')).toBe(true);
    expect(of('bottom').every((result) => result.side === 'top')).toBe(true);
    expect(of('left')[0].balloon.left).toBeGreaterThanOrEqual(4);
    expect(of('right').every((result) => result.balloon.right <= width - 4)).toBe(true);
    test.info().annotations.push({type: 'placements', description: JSON.stringify(results)});
  });
}

test('every action-bar button - the vendor\'s and ours - gets its balloon with the accessible name, the native titles are emptied', async ({page}) => {
  await page.setViewportSize({width: 1440, height: 900});
  await harness(page);
  await showBar(page, 17);
  const names = await page.locator(`${ce(17)} .action-bar .button:not([hidden])`).evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-label')));
  // Our buttons follow the vendor's Edit (Frontend/element-field-actions.js insertAfterEdit).
  expect(names).toEqual(['Edit content element', 'Settings', 'Entries', 'Add entry', await visibleElementToggleName(), 'Delete content element', 'Add content element']);
  for (const name of names) {
    await showBar(page, 17);
    const control = button(page, 17, name);
    await control.hover();
    const state = await expectBalloon(control, name);
    expect(state.title, name).toBe('');
    expect(state.side, name).toBe('top');
  }
});

test('German labels: the balloon names the control in the backend language', async ({page}) => {
  await page.setViewportSize({width: 1440, height: 900});
  await harness(page, {lang: 'de'});
  await showBar(page, 17);
  const names = await page.locator(`${ce(17)} .action-bar .button:not([hidden])`).evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-label')));
  expect(names).toContain('Einstellungen');
  for (const name of names) {
    await showBar(page, 17);
    await button(page, 17, name).hover();
    await expectBalloon(button(page, 17, name), name);
  }
});

test('one balloon at a time; it goes on scroll and on use, and never blocks the click', async ({page}) => {
  await page.setViewportSize({width: 1440, height: 900});
  await harness(page);
  await showBar(page, 17);
  await button(page, 17, 'Edit content element').hover();
  await expectBalloon(button(page, 17, 'Edit content element'), 'Edit content element');
  await button(page, 17, 'Delete content element').hover();
  await expectBalloon(button(page, 17, 'Delete content element'), 'Delete content element');
  expect(await page.locator('ve-icon-balloon').count()).toBe(1);

  await page.mouse.wheel(0, 40);
  await expectNoBalloonFor(button(page, 17, 'Delete content element'), 'Delete content element');

  await showBar(page, 17);
  const settings = button(page, 17, 'Settings');
  await settings.hover();
  await expectBalloon(settings, 'Settings');
  await settings.click();
  // The click reached the button: the field settings opened.
  await page.waitForFunction(() => document.querySelector('ve-field-chooser')?.shadowRoot?.querySelector('.popover') !== null);
  await expectNoBalloonFor(settings, 'Settings');
  // The pointer stays on the used button: no balloon comes back until it leaves.
  await page.waitForTimeout(300);
  expect((await balloonState(settings)).shown).toBe(false);
});

test('the field chooser\'s icon buttons get balloons above its panel, also as the newest top-layer entry', async ({page}) => {
  await page.setViewportSize({width: 1024, height: 900});
  await harness(page);
  await showBar(page, 17);
  await button(page, 17, 'Settings').click();
  const close = page.locator('ve-field-chooser .closeButton[aria-label]').last();
  await expect(close).toBeVisible();
  const name = await close.getAttribute('aria-label');
  await close.hover();
  const state = await expectBalloon(close, name);
  expect(state.inside && state.topmost && !state.overlapsControl).toBe(true);
  expect(state.title).toBe('');
});

test('a refused action shows its reason as the second line and keeps it as accessible description', async ({page}) => {
  await page.setViewportSize({width: 1440, height: 900});
  await harness(page, {field: {canCreate: false, createReason: 'max', uids: [2, 3, 4, 5, 6, 7]}});
  await showBar(page, 17);
  const add = button(page, 17, 'Add entry');
  await add.click();
  await expect(add).toHaveAttribute('aria-disabled', 'true');
  await page.mouse.move(700, 5);
  await showBar(page, 17);
  await add.hover();
  const state = await expectBalloon(add, 'Add entry');
  expect(state.detail).not.toBe('');
  expect(await add.getAttribute('aria-description')).toBe(state.detail);
  expect(state.title).toBe('');
});

test('label modes that show text in the bar get no balloon there; icons (1.7) means balloon', async ({page}) => {
  await page.setViewportSize({width: 1440, height: 900});
  for (const mode of ['caption', 'inline', 'stacked']) {
    await harness(page, {mode});
    await showBar(page, 17);
    const control = button(page, 17, 'Delete content element');
    await control.hover();
    await page.waitForTimeout(250);
    expect((await balloonState(control)).shown, mode).toBe(false);
    await page.unrouteAll({behavior: 'wait'});
  }
  await harness(page, {mode: 'icons'});
  await showBar(page, 17);
  await button(page, 17, 'Delete content element').hover();
  await expectBalloon(button(page, 17, 'Delete content element'), 'Delete content element');
});

test('contrast: balloon text on its own surface meets WCAG AA in light and dark', async ({page}) => {
  const luminance = ([r, g, b]) => {
    const channel = (value) => { const c = value / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  };
  const rgb = (color) => color.match(/[\d.]+/g).slice(0, 3).map(Number);
  const ratio = (a, b) => { const [l1, l2] = [luminance(rgb(a)), luminance(rgb(b))].sort((x, y) => y - x); return (l1 + 0.05) / (l2 + 0.05); };
  for (const scheme of ['light', 'dark']) {
    await page.setViewportSize({width: 1440, height: 900});
    await harness(page, {scheme});
    // The theme bridge would send the backend scheme; the harness sets it like the bridge does.
    await page.evaluate((scheme) => document.documentElement.style.setProperty('--ve-t3-color-scheme', scheme), scheme);
    await showBar(page, 17);
    const control = button(page, 17, 'Settings');
    await control.hover();
    const state = await expectBalloon(control, 'Settings');
    const contrast = ratio(state.colors.fg, state.colors.bg);
    expect(contrast, `${scheme}: ${state.colors.fg} on ${state.colors.bg}`).toBeGreaterThanOrEqual(4.5);
    test.info().annotations.push({type: `contrast-${scheme}`, description: `${state.colors.fg} on ${state.colors.bg} = ${contrast.toFixed(2)}:1`});
    await page.unrouteAll({behavior: 'wait'});
  }
});

test('reduced motion: the balloon appears without a transition', async ({browser}) => {
  const context = await browser.newContext({reducedMotion: 'reduce', viewport: {width: 1440, height: 900}, ignoreHTTPSErrors: true});
  const page = await context.newPage();
  await harness(page);
  await showBar(page, 17);
  await button(page, 17, 'Settings').hover();
  await expectBalloon(button(page, 17, 'Settings'), 'Settings');
  const transition = await page.evaluate(() => getComputedStyle(document.querySelector('ve-icon-balloon').shadowRoot.querySelector('.balloon')).transitionDuration);
  expect(transition).toBe('0s');
  await context.close();
});

test('touch: the bar shows inline names instead; a long press on another icon-only control shows its balloon', async ({browser}) => {
  const context = await browser.newContext({hasTouch: true, isMobile: true, viewport: {width: 1024, height: 900}, ignoreHTTPSErrors: true});
  const page = await context.newPage();
  await harness(page);
  expect(await page.evaluate(() => matchMedia('(hover: none)').matches)).toBe(true);
  await page.locator(ce(17)).scrollIntoViewIfNeeded();
  await page.evaluate(() => document.querySelector('ve-content-element[uid="17"]').shadowRoot.querySelector('.action-bar').classList.add('hovered'));
  const settings = button(page, 17, 'Settings');
  const after = await settings.evaluate((node) => getComputedStyle(node, '::after').content);
  expect(after).toBe('"Settings"');
  await settings.tap();
  const close = page.locator('ve-field-chooser .closeButton[aria-label]').last();
  await expect(close).toBeVisible();
  const box = await close.boundingBox();
  const cdp = await context.newCDPSession(page);
  const point = {x: box.x + box.width / 2, y: box.y + box.height / 2};
  await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [point]});
  await page.waitForTimeout(700);
  const name = await close.getAttribute('aria-label');
  const state = await expectBalloon(close, name);
  expect(state.inside && state.topmost && !state.overlapsControl).toBe(true);
  await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
  await context.close();
});

for (const scheme of ['light', 'dark']) {
  test(`screenshots of every placement case, ${scheme}`, async ({page}) => {
    await mkdir(shots, {recursive: true});
    await page.setViewportSize({width: 1024, height: 900});
    await harness(page, {scheme});
    await page.evaluate((scheme) => document.documentElement.style.setProperty('--ve-t3-color-scheme', scheme), scheme);
    for (const item of CASES) {
      if (item.place) {
        await item.place(page);
      }
      await showBar(page, item.uid);
      const control = button(page, item.uid, 'Add content element');
      await control.hover();
      const state = await expectBalloon(control, 'Add content element');
      const clip = {x: Math.max(0, Math.min(state.balloon.left, state.control.left) - 80), y: Math.max(0, Math.min(state.balloon.top, state.control.top) - 60)};
      clip.width = Math.min(1024 - clip.x, 480);
      clip.height = Math.min(900 - clip.y, 220);
      await page.screenshot({path: join(shots, `component-${item.name}-${scheme}.png`), clip});
      await page.mouse.move(512, 5);
    }
  });
}

test('Escape on a keyboard balloon does not hold off a later hover of the same button; Escape after a hover does', async ({page}) => {
  await page.setViewportSize({width: 1440, height: 900});
  await harness(page);
  await showBar(page, 17);
  const settings = button(page, 17, 'Settings');
  await settings.focus();
  await page.keyboard.press('Shift');
  await settings.evaluate((node) => node.blur());
  await settings.focus();
  await expectBalloon(settings, 'Settings');
  await page.keyboard.press('Escape');
  await expectNoBalloonFor(settings, 'Settings');
  await settings.hover();
  await expectBalloon(settings, 'Settings');
  await page.keyboard.press('Escape');
  await expectNoBalloonFor(settings, 'Settings');
  await settings.hover({position: {x: 3, y: 3}});
  await page.waitForTimeout(250);
  expect((await balloonState(settings)).shown, 'a pointer dismissal holds until the pointer leaves').toBe(false);
});

for (const width of [1440, 1024]) {
  test(`${width} px: a bar pinned at the top goes below a sticky header that would cover it, and back when the header hides`, async ({page}) => {
    await page.setViewportSize({width, height: 900});
    await harness(page, {css: `${CSS} .sticky { z-index: 2147483000; } ve-content-element[uid="17"] { min-height: 1600px; }`});
    // Scroll the tall element's top 400px past the viewport: the Visual Editor pins its bar at y = 0, under the header.
    await page.evaluate(() => {
      const target = document.querySelector('ve-content-element[uid="17"]');
      scrollBy({top: target.getBoundingClientRect().top + 400, behavior: 'instant'});
    });
    const host = page.locator(ce(17));
    const box = await host.boundingBox();
    await page.mouse.move(box.x + 30, 400);
    await page.waitForFunction(() => document.querySelector('ve-content-element[uid="17"]').shadowRoot.querySelector('.action-bar').classList.contains('hovered'));
    const names = await page.locator(`${ce(17)} .action-bar .button:not([hidden])`).evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-label')));
    await expect.poll(() => page.evaluate(() => document.querySelector('ve-content-element[uid="17"]').shadowRoot.querySelector('.action-bar').getBoundingClientRect().top)).toBeGreaterThanOrEqual(64);
    for (const name of names) {
      expect(await isTopMostAtCentre(button(page, 17, name)), `${name} reachable`).toBe(true);
    }
    // Stable: the shifted bar does not move from frame to frame.
    const tops = await page.evaluate(async () => {
      const bar = document.querySelector('ve-content-element[uid="17"]').shadowRoot.querySelector('.action-bar');
      const list = [];
      for (let i = 0; i < 20; i++) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
        list.push(Math.round(bar.getBoundingClientRect().top * 10) / 10);
      }
      return list;
    });
    expect(new Set(tops).size, `bar tops over 20 frames: ${tops.join(', ')}`).toBe(1);
    const control = button(page, 17, names.at(-1));
    await control.hover();
    const state = await expectBalloon(control, names.at(-1));
    expect(state.inside && state.topmost && !state.overlapsControl).toBe(true);
    await page.screenshot({path: join(shots, `component-pinned-under-sticky-header-${width}.png`), clip: {x: 0, y: 0, width: Math.min(width, 700), height: 260}});

    // The header hides (as a hide-on-scroll header does): the bar goes back to the top.
    await page.evaluate(() => { document.querySelector('.sticky').style.transform = 'translateY(-100%)'; });
    await expect.poll(() => page.evaluate(() => Math.round(document.querySelector('ve-content-element[uid="17"]').shadowRoot.querySelector('.action-bar').getBoundingClientRect().top))).toBeLessThan(10);
  });
}

test('a site without fixed or sticky boxes: no bar is ever shifted', async ({page}) => {
  await page.setViewportSize({width: 1024, height: 900});
  await harness(page, {css: `${CSS} .sticky { position: static; }`});
  for (const item of CASES) {
    if (item.place) {
      await item.place(page);
    }
    await showBar(page, item.uid);
    await page.waitForTimeout(100);
    expect(await page.evaluate((uid) => document.querySelector(`ve-content-element[uid="${uid}"]`).shadowRoot.querySelector('.action-bar').style.translate, item.uid), item.name).toBe('');
  }
});
