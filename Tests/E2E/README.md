# End-to-end tests

These specs drive a **running** TYPO3 installation with this extension, the
Visual Editor and a catalog provider (an extension answering
`?elementLibrary=1`, `?elementLibrarySearch=` and `?elPreview`) installed. They
are not part of `composer ci` and not run in GitHub Actions — there is no
TYPO3 instance there. The login-free **component** specs (`*-component.spec.js`,
project `components`) need no TYPO3 and run in the CI job `components`
(Chromium, after `composer install`, because the harness serves Lit, Core's
backend modules and the Visual Editor from `vendor/`):

```bash
node_modules/.bin/playwright test --config Tests/E2E --project=components
```

The regular-runtime suite against a real installation (disposable users,
workspace, restricted editor, MariaDB, axe) lives in the lab:
`Build/Scripts/ve-runtime.sh fixture|run|cleanup` with
`Tests/Integration/VisualEditor/runtime.spec.js`.

## Environment

| Variable               | Default                                       | Meaning |
|------------------------|-----------------------------------------------|---------|
| `VEE_BASE_URL`         | `https://webconsulting-typo3-lab.ddev.site`   | Origin of the installation, no trailing slash. |
| `VEE_BACKEND_USER`     | `admin`                                       | Backend user with access to the Visual Editor module. |
| `VEE_BACKEND_PASSWORD` | *(empty — must be set)*                       | That user's password. |
| `VEE_PAGE_ID`          | `666`                                         | A `doktype=1` page that renders content elements, at least one rich-text and one plain-text editable. |
| `VEE_RTE_PAGE_ID`      | `VEE_PAGE_ID`                                 | The page for the rich-text toolbar specs (tagged `@rte`). Best one with rich-text editables side by side, cards in a row; in the lab that is `505`. |
| `VEE_SEARCH_TERM`      | `hero`                                        | A term the catalog provider is expected to match. |
| `VEE_SEARCH_TYPO`      | `heor`                                        | A misspelling of it that should yield a suggestion or a did-you-mean. |

The balloon and rich-text specs (since 1.8.0) take their own variables:

| Variable | Default | Meaning |
|---|---|---|
| `VEE_BALLOON_PAGES` | `505,1253,666` | Pages for `icon-balloons.spec.js` (lab: start page, rich-text combinations, a content-type catalogue page). |
| `VEE_BALLOON_WIDTHS` | `1440,1024` | Widths of the module content frame. |
| `VEE_BALLOON_SCHEME` | *(empty)* | `light` or `dark`: suffix of the screenshots and the frame's colour scheme. |
| `VEE_BALLOON_SHOTS` | `var/screenshots/balloons` | Screenshot folder (also of the component spec). |
| `VEE_BALLOON_RESULTS` | *(empty)* | JSON file of every measured button (merged after each test). |
| `VEE_REACH_PAGES` | `505,1253,666,99` | Pages for the reachability test (every shown bar button top-most and clickable at several scroll positions; on 99, Camino, nothing may move). |
| `VEE_CHIP_PAGE`, `VEE_LINK_PAGE` | `99`, `505` | Where the context chip and the link button are checked. |
| `VEE_PANEL_PAGE`, `VEE_PANEL_RESULTS` | `666`, *(empty)* | Page and JSON file of `field-chooser-loading.spec.js` (panel timings under delayed options and module requests). |
| `VEE_RTE_PARITY_PAGES` | `1253,664,99` | Pages for `rich-text-overrides.spec.js` (lab: two Desiderio pages, one Camino page). |
| `VEE_RTE_PARITY_RESULTS` | *(empty)* | JSON file of the editor/page differences with and without the rules. |

## Run

From the package root:

```bash
VEE_BACKEND_PASSWORD='…' composer test:e2e
```

`composer test:e2e` installs Playwright into the package root's
`node_modules/` (`--no-save`, the version from `Tests/E2E/package.json`),
fetches Chromium and runs `playwright test --config Tests/E2E`. Run only the
toolbar specs with `node_modules/.bin/playwright test --config Tests/E2E
--grep @rte`.

Playwright has to load **this directory's config**: it defines the `setup`
project that signs in. Started without it - `npx playwright test` in the
package root - every spec meets the login form; the specs now say so at once
instead of timing out.

## What is covered

- the configuration `EditModeEnhancementsMiddleware` inlines into the edit frame
- the element library FAB opening and closing the panel, with keyword chips on
  the cards
- the panel's category filter showing group names exactly as authored, with
  no title-casing (`element-library-styles-component.spec.js`, needs no
  backend)
- the server-ranked search (`?elementLibrarySearch=`), including suggestions
  and did-you-mean for a misspelled term
- lazily loaded previews over the cached `?elPreview` route
- the field chooser: injected button, `?veFieldOptions` answering with `select`
  fields (category fields only where the backend form shows them, checked for
  the tree's shape), popover rendering controls
- the rich-text toolbar - CKEditor's InlineEditor balloon panel, one row of
  at most four buttons plus "Show more items" - staying inside the viewport
  with every button clickable: at the top edge, at the bottom edge (stays above), for the
  right-hand editable of a row, and for a long text scrolled past its top
  (pinned to the top of the viewport); its "Show more items" menu opens
  inside the viewport too
- plain-text editables being rendered as editable outputs
- the text balloons of every icon-only button (`icon-balloons.spec.js`): for the
  elements at the top, bottom, left and right, the smallest, a scrolled and a
  pinned one, every action-bar button is hovered and focused and its balloon
  measured (inside the frame's viewport, top-most at its centre, not over its
  button, right text, gone after Escape and pointer leave); plus the library
  button, the preview's zoom button, the field settings' close button and the
  context chip. A button that something outside its element covers (a sticky
  site header over a pinned bar) is recorded, not failed. The login-free
  `icon-balloons-component.spec.js` covers nested, clipped and sticky-header
  cases, touch, contrast and reduced motion
- rich text in the editor against the published page with the four rules of
  `editable-overrides.css` on and switched off (`rich-text-overrides.spec.js`;
  login-free with rte_ckeditor's real `editor.css`:
  `rich-text-overrides-component.spec.js`)

## Notes

- The suite signs in **once**, in the `setup` project (`auth.setup.js`), and
  stores the session under `support/.auth/`; the specs reuse it. A TYPO3
  bootstrap per test would dominate the runtime otherwise.
- The frontend lives in a **doubly nested iframe** (module shell → module
  content → frontend `?editMode=1`); `support/backend.js` resolves that frame.
- Most enhancement markup lives in shadow roots, so the specs reach into them
  with `frame.evaluate` instead of CSS selectors.
- The backend login form moves the password into a hidden field from its own
  JavaScript; `login()` waits for that script and retries, because submitting
  too early posts an empty password.
- The library panel renders either a thumbnail grid (`.card`, one preview
  iframe each) or a compact list (`.lrow`, one shared docked preview),
  depending on the user's `tx_visualeditor_panelColumns`. The specs cover both
  and hover the first entry so a preview loads in either mode.

Collection component coverage runs without backend credentials or editorial
records:

```sh
node_modules/.bin/playwright test --config Tests/E2E --project=components
```

`field-chooser-component.spec.js` uses real Lit and the vendor data store;
backend transport and the Core modal adapter are isolated. It covers duplicate
tab labels, refresh selection, sections, nested Back, stale responses,
pending/invalid/saving states, cancellation, HTTP failure and visibility state.
It does not replace the joint showcase-page journey with real Core modals,
admin/restricted editors and translated workspace records.

`action-bar-labels-component.spec.js` (also login-free) renders the real
Visual Editor `ve-content-element`, the real Core contextual edit trigger and
this extension's real injection pass (`Frontend/index.js`,
`support/action-bar-harness.js`). It covers the four label modes, the shared
adopted stylesheet, label-in-name in English and German, the caption row
never resizing the bar, hover/focus/click reveal, `(hover: none)`, reduced
motion, the trigger host's `::after` (pixel proof) and the Add entry button
(first-render visibility from `collectionTypes`, the hover fallback without
it, create → refresh → focus, `aria-disabled` with reason). It writes a
screenshot set to `var/screenshots/` (git-ignored).
