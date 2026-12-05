/**
 * Assertions for the text balloons of icon-only controls
 * (Frontend/icon-balloon.js), shared by the login-free component spec and the
 * spec against a real installation. Everything is measured in the frame the
 * control lives in: the balloon is a top-layer popover of that document.
 */
import {expect} from '@playwright/test';

/**
 * The balloon's state, measured against one control.
 * @param {import('@playwright/test').Locator} control
 */
export function balloonState(control) {
  return control.evaluate((node) => {
    const host = document.querySelector('ve-icon-balloon');
    const open = host !== null && (host.matches(':popover-open') || (!('popover' in host) && host.style.display === 'block'));
    if (!open) {
      return {shown: false};
    }
    const b = host.getBoundingClientRect();
    const c = node.getBoundingClientRect();
    const root = document.documentElement;
    const viewport = {width: root.clientWidth, height: root.clientHeight};
    // The balloon never takes the pointer, so elementFromPoint would look
    // through it: lend it the pointer for this one hit test.
    host.style.setProperty('pointer-events', 'auto', 'important');
    const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
    host.style.setProperty('pointer-events', 'none', 'important');
    const shadow = host.shadowRoot;
    const balloon = shadow.querySelector('.balloon');
    const style = getComputedStyle(balloon);
    return {
      shown: true,
      text: shadow.querySelector('.text').textContent,
      detail: shadow.querySelector('.detail').textContent,
      side: host.dataset.side,
      inside: b.left >= 0 && b.top >= 0 && b.right <= viewport.width + 0.5 && b.bottom <= viewport.height + 0.5,
      topmost: hit === host,
      overlapsControl: b.left < c.right && c.left < b.right && b.top < c.bottom && c.top < b.bottom,
      inTopLayer: host.matches(':popover-open'),
      ariaHidden: host.getAttribute('aria-hidden'),
      focusable: host.tabIndex >= 0 || shadow.activeElement !== null,
      title: node.getAttribute('title'),
      name: node.getAttribute('aria-label'),
      colors: {bg: style.backgroundColor, fg: style.color},
      balloon: {left: Math.round(b.left), top: Math.round(b.top), right: Math.round(b.right), bottom: Math.round(b.bottom)},
      control: {left: Math.round(c.left), top: Math.round(c.top), right: Math.round(c.right), bottom: Math.round(c.bottom)},
      viewport,
    };
  });
}

/**
 * Waits until the balloon shows `text` (or any balloon, when text is null).
 * @param {import('@playwright/test').Locator} control
 * @param {string|null} text
 */
export async function expectBalloon(control, text) {
  await expect.poll(async () => {
    const state = await balloonState(control);
    return state.shown && (text === null || state.text === text);
  }, {timeout: 5000, intervals: [50, 100, 200]}).toBe(true);
  return balloonState(control);
}

/**
 * Waits until no balloon names this control.
 * @param {import('@playwright/test').Locator} control
 * @param {string} text the control's balloon text
 */
export async function expectNoBalloonFor(control, text) {
  await expect.poll(async () => {
    const state = await balloonState(control);
    return !state.shown || state.text !== text;
  }, {timeout: 5000, intervals: [50, 100, 200]}).toBe(true);
}

/**
 * The geometric and layering promises of one shown balloon.
 * @param {object} state from balloonState()
 * @param {string} label for the assertion messages
 */
export function assertPlacement(state, label) {
  expect(state.shown, `${label}: shown`).toBe(true);
  expect(state.inside, `${label}: inside the frame's viewport ${JSON.stringify({b: state.balloon, v: state.viewport})}`).toBe(true);
  expect(state.topmost, `${label}: top-most at its centre`).toBe(true);
  expect(state.overlapsControl, `${label}: does not cover its control ${JSON.stringify({b: state.balloon, c: state.control})}`).toBe(false);
  expect(state.ariaHidden, `${label}: not announced`).toBe('true');
  expect(state.focusable, `${label}: never focusable`).toBe(false);
  expect(state.title === null || state.title === '', `${label}: no native title tooltip (${state.title})`).toBe(true);
}

/**
 * Hover: shown with the right text and placement; Escape hides it; pointer
 * leave hides it. Keyboard focus: shown; Escape hides it.
 * @param {import('@playwright/test').Page} page
 * @param {import('@playwright/test').Locator} control
 * @param {{text: string, label: string, away: {x: number, y: number}, hover?: () => Promise<void>, focus?: boolean, doc?: import('@playwright/test').Locator}} options
 *   away: a page point where the pointer leaves the control (page coordinates)
 *   doc: any element of the control's document (default: the control) - Escape may close the panel the control is in
 *   hover: brings the control on screen and puts the pointer on it (default: control.hover())
 * @return {Promise<object>} the state measured on hover
 */
export async function checkControl(page, control, {text, label, away, hover = () => control.hover(), focus = true, doc = control}) {
  await hover();
  const state = await expectBalloon(control, text);
  assertPlacement(state, `${label} (hover)`);

  await page.keyboard.press('Escape');
  await expectNoBalloonFor(doc, text);
  if (await control.count() === 0) {
    // Escape closed the panel the control lives in: nothing left to leave.
    return state;
  }

  await page.mouse.move(away.x, away.y);
  await hover();
  await expectBalloon(control, text);
  await page.mouse.move(away.x, away.y, {steps: 4});
  await expectNoBalloonFor(control, text);

  if (focus) {
    // A key press in the control's own document first: script focus is then
    // "keyboard" focus (:focus-visible). In the backend the key would land in
    // the module shell otherwise, so focus once, press, blur, focus again.
    // preventScroll: a focus must not scroll the case (top edge) out of its place.
    await control.evaluate((node) => node.focus({preventScroll: true}));
    await page.keyboard.press('Shift');
    await control.evaluate((node) => { node.blur(); node.focus({preventScroll: true}); });
    const focused = await expectBalloon(control, text);
    assertPlacement(focused, `${label} (focus)`);
    await page.keyboard.press('Escape');
    await expectNoBalloonFor(control, text);
    await control.evaluate((node) => node.blur());
  }
  return state;
}

/**
 * Whether the control is the top-most element at its own centre (through
 * open shadow roots): what a pointer there would hit.
 * @param {import('@playwright/test').Locator} control
 */
export function isTopMostAtCentre(control) {
  return control.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    let hit = document.elementFromPoint(x, y);
    while (hit?.shadowRoot) {
      const inner = hit.shadowRoot.elementFromPoint(x, y);
      if (!inner || inner === hit) {
        break;
      }
      hit = inner;
    }
    // The hit or one of its composed ancestors (across shadow roots) is the control.
    for (let current = hit; current; current = current.parentNode ?? current.host ?? null) {
      if (current === node) {
        return true;
      }
    }
    return false;
  });
}
