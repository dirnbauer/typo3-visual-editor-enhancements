# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Visual Editor 1.13.2 drop-zone visibility enhancement
  (`Frontend/drop-zone-visibility.js`, `Shared/drop-zone-targeting.js`):
  adopts a non-destructive constructable stylesheet into VE 1.13+
  `<ve-drop-zone>` shadow roots so inactive drop lines (`3px`, contrasting halo,
  `opacity: 0.92`), active target lines (`5px` with crisp ring and shadow), and
  empty content-area boxes stay clearly legible on both light and dark sections
  and on tight 0px-gap layouts; clamps target `.label` pills below fixed/sticky
  site headers using `bar-occlusion.js` `topSafe`.
- Short action-bar label for Visual Editor 1.13.2's
  `frontend.hideContentElement` (`Hide` / `Verbergen`).
- Edge auto-scroll during enlarged-preview pointer drags in the Element Library.
- Keyboard accessibility on grid `.card` elements in the Element Library
  (`tabindex="0"`, Enter/Space preview), drawer Escape-to-close with focus
  restoration, initial `.search` focus, and mutual drawer coordination with the
  docked Entries inspector.

### Fixed

- **Element Library drag-and-drop on Visual Editor 1.13.2**
  (`components/ve-element-library.js`,
  `components/ve-element-library/drop-target.js`): dual-compatible feature
  detection supports both VE 1.13+ line drop zones (`isTarget`, `isDimmed`,
  `shift`, `placeLabel()`, `updatePlacement()`, coincident-line spreading,
  screen-inset clamping, nearest-target selection in the innermost content area,
  and full teardown on drop/dragend/dragleave/pointercancel) and VE <= 1.12 box
  drop zones (with `0x0` hidden-zone guards). Adds `:root.ve-library-dragging`
  during library drags so embedded `<iframe>`s pass pointer/drag events through.
  Guards `dropOnZone()` against `dataHandlerStore.invalidCount > 0` (blocks with
  a backend warning notification and focuses the invalid field), prompts before
  saving unrelated staged changes without mutating `dataHandlerStore` on cancel
  or failure, locks frame editing (`inert` + `aria-busy`) and coordinates an
  exclusive save lock with Visual Editor's backend Save button and autosave
  (`Backend/save-lock.js`) during the DataHandler request, and reloads only the
  originating edit frame so sibling language iframes stay untouched.
- **Drop-zone stacking-context clipping & Spotlight overlay conflicts**
  (`Resources/Public/Css/editable-overrides.css` and component styles):
  neutralizes `isolation: isolate` traps on `ve-content-element` (and on
  `ve-content-area` while dragging), suspends `#spotlightOverlay`
  (`z-index: 999999`) during native and library drags, and raises all
  enhancement chrome (`ve-element-library`, `ve-element-library-button`,
  `ve-field-chooser`, `ve-context-chip`, `ve-editable-link`, `ve-row-actions`,
  `ve-row-appender`) above `z-index: 999999`.
- **Action-bar `caption` mode on Visual Editor 1.13.2**
  (`Shared/action-bar-label-css.js`, `Frontend/action-bar-labels.js`):
  feature-detects VE 1.13's margin-based `--auto-no-overlap-padding` so caption
  bars no longer stretch twice or shift captions over icons on
  `.action-bar.inside`.
- **Floating overlays during drag** (`Frontend/drag-state.js`):
  `ve-context-chip`, `ve-editable-link`, `ve-row-actions`, `ve-row-appender`,
  and `ve-field-chooser` hide/collapse while dragging so they never obscure
  drop zones.
- **Visual cohesion & dark-mode parity**: `ve-row-actions` now inherits
  `--ve-button-*` and `--ve-accent` tokens; CKEditor body-level balloon and
  dropdown panels read `--ve-t3-*` theme tokens in `editable-overrides.css`;
  `[data-ve-item-highlight]` and `[data-ve-item-current]` gain a contrasting
  `--ve-halo` ring.
- **UX polish & performance**:
  - `ve-element-library`: `.headerRow` clears the FAB (`padding-inline-end:
    56px`); `.previewModal` closes only on backdrop clicks
    (`event.target === event.currentTarget`), allowing description text
    selection.
  - `Frontend/icon-balloon.js`: Escape calls `preventDefault()` and
    `stopPropagation()` when dismissing an active balloon so Escape closes one
    layer at a time.
  - `ve-field-chooser/row-menu.js`: tracks panel-body and window scroll/resize
    to stay anchored or close when scrolled out of view.
  - `ve-field-chooser.js`: checks `this.view === 'entries'` for stay-open
    behavior when navigating from Field settings to a collection.
  - `Shared/field-options-cache.js` & `Frontend/field-chooser-warmup.js`:
    settles superseded queued promises in `limitedFieldOptions()` with
    `AbortError` so callers never hang.
  - `Frontend/action-bar-placement.js`: skips invisible `:focus-within` bars
    (`opacity: 0`) and ignores DOM mutations inside `ve-editable-text`,
    `ve-editable-rich-text`, and `.ck-editor` while typing.
  - `Frontend/element-context-affordance.js` & `ve-context-chip.js`: separates
    pointer hover from keyboard focus and avoids overlapping
    `<ve-editable-text>`'s top-right `.buttons`.
  - `ve-editable-link.js` & `Shared/overflow-clipping.js`: clears
    `pointerActivated` on `focusout` and lifts overflow only on clipping
    fixed-position containing blocks (`transform`/`filter`/`contain`), keeping
    carousels from spilling slides.
  - `Frontend/visual-editor-patches.js`: respects sticky header clearance
    (`topSafe`) in CKEditor's floating toolbar `panelTop`.
  - `ve-row-actions.js` & `Frontend/row-layer.js`: caches clipping ancestor
    elements in `showFor()` instead of calling `getComputedStyle()` at 60 fps.

## [1.8.1] — 2026-12-23

### Changed

- Clarify German editing controls and use British English spelling in the colour picker. The action bar tests now cover both the switch and button controls.

## [1.8.0] — 2026-12-09

Text balloons on every icon-only button, action bars that a site's sticky
header can no longer cover, a field settings panel that opens at once, and
rich text that keeps the page's type while CKEditor edits it. Tested with TYPO3 14.3.12 and
friendsoftypo3/visual-editor 1.12.0.

### Behaviour changes

| Change | Before (1.7.x) | 1.8.0 | Restore |
|---|---|---|---|
| Action-bar labels default | `tx_visualeditor_actionLabels = caption` (the name in a reserved row below the icons) | `balloon`: the name in a text balloon above (or below) the pointed or focused icon; the bar keeps its icons and its size | User TSconfig `setup.override.tx_visualeditor_actionLabels = caption`. A user who saved the User settings since 1.6 has `caption` stored and keeps it until they choose `balloon` (or an override sets it) |
| `icons` | icons with native tooltips | read as `balloon` (the balloon replaces the native tooltip); no longer offered in User settings | none |
| Native `title` tooltips on icon-only buttons | the browser's delayed tooltip, also next to the caption | removed (emptied on the Visual Editor's own bar buttons in `balloon` mode), so two tooltips never show together; a refused button's reason moves to the balloon's second line and to `aria-description` | `caption`, `inline` and `stacked` keep the reason as `title` on refused bar buttons |
| Action bar under a site's fixed or sticky header | the Visual Editor pins the bar of an element whose top is scrolled away at the viewport's top, under the header: no button reachable (lab: every bar of a page whose elements are taller than the frame) | the bar moves below the header (and out of fixed bottom or side boxes) by a measured `translate`; nothing moves on a page without such boxes | none (the Visual Editor itself is unchanged) |
| Rich text while editing | CKEditor's Helvetica, `#000`, `text-align: left`, 12px edge margins, list text on its own line under an inside marker | the page's font, size, line height, colour, letter spacing, alignment and wrapping; first and last block flush; marker on its text's line | remove the four rules from `editable-overrides.css` in a sitepackage override (not recommended) |

### Added

- Text balloons (`Frontend/icon-balloon.js`, placement in
  `Shared/balloon-placement.js`): a control opts in with `data-ve-balloon`
  (empty = its `aria-label`) and optionally `data-ve-balloon-detail`. One
  `popover="manual"` element per edit frame in the top layer, so no
  `overflow: hidden`, transform, stacking context or sticky header of the
  site can clip or cover it; placed above, below when there is no room above,
  shifted to stay 4px inside the frame's viewport, never over its control.
  Shown at once on pointer hover and keyboard focus (`:focus-visible`), after
  a 500 ms long press on touch; gone on pointer leave, blur, Escape (also
  pressed in the backend documents around the frame), scroll, wheel, resize
  and use. `aria-hidden`, never focusable, `pointer-events: none`; its own
  surface (`#1f1f1f`/`#fff` light, `#f4f4f5`/`#18181b` dark, ≥ 15:1), ring
  and shadow; no fade with reduced motion; forced-colors aware.
- Balloons on: the action bar in `balloon` mode (the Visual Editor's Edit,
  Show/Hide, Delete, Add and our Library, Settings, Entries, Add entry), the
  library button, the library preview's Enlarge and Close, the context chip,
  the link button, the field settings' Back, Close, Edit link and Remove
  color, the entries panel's row buttons and More actions menu, and the
  on-page row toolbar in `balloon` mode.
- User setting value `balloon` (`ActionLabelMode::Balloon`), labels in
  English and German.

### Changed

- The field settings panel opens at once and stays usable under a slow
  server (owner: "the dropdown takes very long"; measured on a quiet lab
  before: 307 ms from the first click to content, 57 ms on the next element,
  far more with cold caches and a loaded machine).
  `Frontend/field-chooser-warmup.js` imports the panel's modules once the
  edit frame is idle after load (`requestIdleCallback`, 3 s fallback, never
  before `load`) and requests an element's field options while the pointer
  rests on it or focus is inside it for 250 ms (at most two requests in
  flight, a newer intent replaces a queued one; the context chip shares the
  dwell and the limit, so sweeping over the page requests nothing). The
  page-level collection index cannot replace the request: it names fields,
  the panel needs their values and items. The panel paints at once with a
  skeleton of rows; one live region says "Loading" once; after 2 s a note
  says the server is slow; after 10 s or on an error *Try again* starts a new
  request (`fetchFieldOptions(..., {fresh: true})`). The Settings button is
  `aria-busy` while its module is still on its way. Labels
  `frontend.fieldChooser.loadingSlow` and `.retry` (English, German).

### Fixed

- An action bar never sits under the site's own header:
  `Frontend/action-bar-placement.js` measures the page's `position: fixed`
  and `sticky` boxes (and absolutely positioned boxes hanging from them, a
  mega menu) and shifts every shown bar out from under them - below a header
  chained down from the top edge (`scroll-padding-top` counts while one is
  there), above a fixed bottom bar, sideways out of a fixed side box; the top
  wins when nothing is free. Re-measured on scroll, resize, size changes of
  those boxes and changes of the bar (rescans throttled to 250 ms, so a page
  that never stops changing is still rescanned; `pointer-events: none` boxes
  count). Pure rule in `Shared/bar-occlusion.js`. One of the editor's own
  "Add entry" appenders under a bar moved here steps aside while that bar is
  shown (it covered the bar's buttons and a pointer crossing it hid the bar).
  Measured on the lab after the reseed: every shown bar button reachable at
  0/25/50/75/100 % and in the middle of every tall element on three Desiderio
  pages (none before on page 1253), nothing moved on Camino.
- Caption label mode with Visual Editor 1.12: the row is reserved as bottom
  padding; the bar's `::after` is the vendor's pointer bridge now (the row had
  vanished and captions overlapped the icons; on touch the bridge was removed).
- The anchored entries panel, the context chip and the link button re-anchor
  once more two frames after a scroll (`ViewportTracker`): the Visual Editor
  pins the bar in its own scroll handler, so the anchored panel lagged.
- Rich text in the Visual Editor takes the page's type: four rules in
  `Resources/Public/Css/editable-overrides.css`, scoped to
  `ve-editable-rich-text`, take CKEditor's content defaults out of the way
  (from the lab's rich-text parity work). The edge margins are `0`, not
  `revert-layer`: in an unlayered theme `revert-layer` also discards the
  theme's own `:first-child`/`:last-child` rules (measured on Camino: 18px in
  the editor against 0 on the page). Measured on the lab: Camino 7
  differences to the published page before, 0 after; Desiderio pages
  unchanged (they carry their own equivalents, now redundant but harmless).

### Tests

- Node: `balloon-placement.test.js` (every edge, a control partly off
  screen, too little room on both sides, a 37×29 grid of positions never
  overlapping), `editable-overrides-css.test.js` (each rule; fails when one
  is missing), updated label-mode and config tests.
- Component (Chromium, no backend): `icon-balloons-component.spec.js` - the
  top, bottom, left and right edge, a nested element, an element inside
  `overflow: hidden` + `transform` + `isolation`, one under a sticky header,
  at 1024 and 1440 px: shown, inside the viewport, top-most at its centre
  (`elementFromPoint`), not over its control, right text, gone after Escape
  and pointer leave, keyboard focus; German; scroll and use; one at a time;
  the field settings' close button above its panel; the refusal line; label
  modes; contrast in light and dark; reduced motion; touch long press;
  screenshots. `rich-text-overrides-component.spec.js` with rte_ckeditor's
  real `editor.css`: layered, Camino-like and plain themes, and each rule on
  its own.
- Node: `bar-occlusion.test.js` (header, chained bars, hidden header, partial
  width, scroll-padding-top, bottom bar, top wins, side boxes, modal backdrop,
  a grid of header heights and bar positions never intersecting).
- Component: a bar pinned under a sticky header moves below it and back when
  the header hides (1440 and 1024 px); no bar moves on a page without fixed or
  sticky boxes.
- Lab specs (enhancements project): `icon-balloons.spec.js` (every action-bar
  button of the placement cases picked on real pages - a button covered by the
  site fails -, every shown bar button top-most at its centre and passing a
  trial click without scrolling at 0/25/50/75/100% and in the middle of every
  element taller than the frame, nothing shifted on a page without such boxes,
  the library button, preview zoom, field settings close, the context chip and
  the link button) and `rich-text-overrides.spec.js` (editor against the
  published page, rules on and off).
- Panel loading: component spec `field-chooser-loading-component.spec.js`
  (modules after `load`; options delayed 0, 1, 5 s: panel painted in about
  28 ms, fields after the delay, the slow note at 2 s, a click 500 ms after
  hovering shows the fields in about 30 ms; modules delayed 5 s: the button
  is busy; Try again after 10 s and after an error; twenty elements crossed:
  0 requests, resting on one: 1), lab spec `field-chooser-loading.spec.js`
  (the same on page 666 through route interception).
- Specs adapted to Visual Editor 1.12: the anchored panel is checked against
  its pinned trigger; `invalidCount` counts only invalid fields with a staged
  change, so an invalid unchanged field no longer blocks entry actions.
- The component harness maps Core 14.3.12's `@typo3/backend/utility/` and
  `@typo3/backend/severity.js`; without them no component spec booted.

## [1.7.0] — 2026-11-08

Entries on the page, Duplicate, Undo removal, a bounded delete cascade and
first workspace drafts by default. Collection editing itself stays off by
default (`tx_visualeditor_inlineRecords = 0`); the on-page layer is a per-user
opt-in (default `panel`). Each behaviour change below names the key that
restores 1.6.x.

### Behaviour changes

| Change | Before (1.6.x) | 1.7.0 | Restore |
|---|---|---|---|
| First workspace draft of a collection (owner decision D1, 2026-11-08) | page TSconfig `inlineRecords.firstVersion` defaulted to `0`: add, move and remove on an element without a draft in the current workspace were refused (`firstVersion`), as was the eye of a live entry with nested members | defaults to `1`: Core's stock auto-versioning creates the first draft under the narrowed live-row invariant (live content byte-identical; only the sorting of the affected live members is renumbered in the same order and their `tstamp` stamped; anything else rolls back with 409 `workspaceLiveChange`) | `tx_visualeditorenhancements.inlineRecords.firstVersion = 0` |
| Removing an entry with nested entries or media | refused (`cascade`), backend form | offered when the bounded preflight proves every record Core deletes with it (nested members, their translations, file references; per record `tables_modify`, edit access with language, page content-edit, same connection; within `cascade.maxDepth = 3` and `cascade.maxRecords = 50`); otherwise `cascade` with `cascadeReason` `depth`, `records`, `rights` or `disabled` | `tx_visualeditorenhancements.inlineRecords.cascade.enabled = 0` |
| Duplicate an entry | not offered (backend form) | *Duplicate* in the row menu and the on-page toolbar for leaf entries (`canDuplicate`/`duplicateReason`) | `tx_visualeditorenhancements.inlineRecords.duplicate = 0` |
| Entries on the page | entries panel only | User settings > Visual editor > *Entries on the page* (`tx_visualeditor_collectionRows`) offers `appender` and `rows`; the default stays `panel`, so nothing changes until a user opts in | default `panel`; install-wide `setup.override.tx_visualeditor_collectionRows = panel` |
| Payload key `levelLinksPosition` | not published | `top`, `bottom` or `both` when the field (or its record type's `columnsOverrides`) sets TCA `appearance.levelLinksPosition`, otherwise `bottom` - the appender sits after the last entry unless the field sets `levelLinksPosition` (FormEngine's default `top` would make each add two writes: create + move); `none` when the field hides its new-record link | set `appearance.levelLinksPosition` on the field |

The live `tstamp` and `sorting` writes of a first draft are real writes:
caches, the reference index or integrations watching child tables (a Solr
index queue, webhooks) may react to them, exactly as they react to the same
bookkeeping of a FormEngine save of the element. Set `firstVersion = 0` where
that is not acceptable.

### Added

- Server intent `duplicate {childUid}`: Core's copy of a leaf entry directly
  after itself, in its own language only (translations follow by *Sync
  translations*), registered in the parent's list like *Add*; hidden in live
  under `createHidden`. Refused `copyUnsupported` for entries with nested
  entries or media and below connected translations; `max`, `controls`
  (`enabledControls.new`, `showNewRecordLink`, page TSconfig
  `inlineRecords.duplicate = 0`) and the add reasons. Response `created {uid,
  table, hidden, hiddenField}`, `duplicated {uid}`.
- Server intent `restore {childUid}` for a listed delete placeholder (its live
  uid): Core's discard of the placeholder the server finds in the current
  workspace and of those the delete cascade left on the entry's translations;
  a leaf entry below a drafted element is drafted again (Core `version`) and
  put back at its place in the element's draft list, so the collection stays
  editable. A placeholder is listed after the entry that precedes it in live
  order. Version uids are never accepted. Refused
  `restoreLive` outside a workspace, `stale`, `rights`, `max`. Discarding drops
  the entry's earlier draft changes (Core).
- `InlineCascadePreflight` and the payload keys `cascade.children`,
  `cascade.files`, `cascade.truncated`, `cascadeReason`, `canDuplicate`,
  `duplicateReason` and, on delete placeholders, `canRestore`, `restoreReason`;
  the delete response adds `children` and `files`.
- Page TSconfig `inlineRecords.duplicate`, `inlineRecords.cascade.enabled`,
  `.maxDepth`, `.maxRecords`.
- Reasons `copyUnsupported`, `restoreLive`, `cascadeDepth`, `cascadeRecords`,
  `cascadeRights`, `cascadeDisabled` in English and German.
- `collectionIntent(field, 'duplicate' | 'restore', {childUid})` in
  `Shared/inline-record-actions.js`.

### Added (UI)

- Entries on the page: User settings > Visual editor > *Entries on the page*
  (`tx_visualeditor_collectionRows` = `panel` | `appender` | `rows`, default
  `panel`, edit-frame key `collectionRows`). For templates with `f:mark.item`
  markers, `rows` shows the row toolbar `ve-row-actions` (a body-level
  singleton) on the pointed or focused entry - move up/down, the staged eye,
  add after, remove, duplicate, item settings - with the inspector's intents,
  reasons and confirmations and the action-bar label modes; `appender` (and
  `rows`) adds a dashed *Add <entry>* button after the last entry of each
  collection, following `levelLinksPosition` (read from the payload; missing
  means after the last entry), refused with its reason at the maximum.
  Nothing is inserted into the template or the Visual Editor's wrapper, Tab is
  never intercepted, Escape returns the focus to the entry; the toolbar
  follows sliders and other transformed containers and steps aside off-screen.
  Unmarked templates get nothing; the entries panel stays the keyboard path.
- Inspector: *Duplicate* in the row menu (when the payload has
  `canDuplicate`; refused items stay focusable with `duplicateReason`), *Undo
  removal* on workspace delete placeholders (`canRestore`/`restoreReason`),
  focus on the copy or the restored entry afterwards.
- Remove confirmation counts nested entries and image references besides
  translations ("Also removes 2 nested entries, 1 image reference. The files
  stay in the file list."; "Also marks … for deletion" in a workspace; a
  truncated count says so). A refused removal names its bound
  (`cascadeReason` `depth`, `records`, `rights`, `disabled`).
- `Shared/row-actions.js`: the per-entry reasons, move targets, add-button
  plan and placements shared by the inspector and the on-page layer (pure,
  node-tested); `collectionMessage()` and `deleteRefusal()` in
  `Shared/inline-record-actions.js`.
- Labels for all of it in English and German.

### Fixed (integration)

- The on-page add button never straddles the content element's edge: it sits
  in the gap between the entries and the element's edge when the gap holds
  it, otherwise just outside that edge (still no DOM insertion).
- Nor does it cover the element's other content beyond the entries: a table
  body below its header cells, a caption below the rows, a tab panel below the
  tab buttons (lab runtime QA: a click on the first data row of a data table
  hit *Add column* and created a record). The gap up to that content counts;
  too small, and the button goes outside the element.
- Undo removal puts the entry back where it was (see restore above).

### Tests (UI)

- `CollectionRowsModeTest`, `FrontendConfigurationTest` (`collectionRows`),
  node `row-actions.test.js` and `config.test.js`, component spec
  `collection-rows-component.spec.js` (toolbar on hover and focus, Escape,
  add after, duplicate, move, counted remove, staged eye and Reset, appender
  per `levelLinksPosition` and at the maximum, unmarked templates, panel mode,
  mirror highlight, transformed containers, nested collections, label modes,
  axe WCAG 2.2 AA light and dark, screenshots 1280/390 px) and three new
  field-chooser cases. The CI components job installs axe-core.

### Tests (integration)

- Functional: `levelLinksPosition` publication (unset, explicit, unknown,
  `showNewRecordLink = false`, `columnsOverrides`); duplicate of an entry
  created in the current workspace (a new draft of its own after its source,
  live rows byte-identical) on SQLite and MariaDB.
- Component specs answer duplicate with the server's real response (`uid`,
  `created`, `duplicated`, `workspace`); the inspector spec checks the focus
  lands on the copy; the appender spec checks it never crosses the element's
  edge; node cases for the placement.

## [1.6.1] — 2026-11-07

Fixes from the adversarial review of 1.6.0 (23 confirmed findings). Collection
actions now follow Core's translation and workspace semantics where 1.6.0
assumed them, the entries inspector keeps its trigger, line breaks and
deferred entries, and the documentation says what Core actually does.
Collection editing stays off by default (`tx_visualeditor_inlineRecords = 0`)
and `firstVersion` stays `0`; flipping it still waits for the owner's
decision.

### Behaviour changes

| Change | Before (1.6.0) | 1.6.1 |
|---|---|---|
| New refusal reason `synchronized` (409): add, move and remove on a connected translation whose collection column has `behaviour.allowLanguageSynchronization` and whose `l10n_state` for it is unset, `parent` or `source` | the list write was accepted; Core dropped it (create left an orphan child, move was a no-op reported as success) | refused up front; `l10n_state` `custom` makes the list the translation's own |
| `firstVersion` also covers the staged eye (visibility) on a live entry that has its own live nested inline/file members | saved; Core versioned the nested members and renumbered their live `sorting`/`tstamp` unguarded | under `firstVersion = 0`: payload `hideReason firstVersion`, staged save 409 `firstVersion`; under `1` Core versions the entry with its nested members. Titles stay available (an ordinary text save, as the page editable's); leaf entries unchanged |
| `maxItems` of a column without `maxitems` (Core's 99999) | `99999`, header "3 / 99999" | `0` = unlimited, header "3"; same rule for create's `max` and the sync preflight's `max` |
| Install-wide user-setting recipe | documented `setup.default.tx_visualeditor_*` | `setup.override.tx_visualeditor_*` (wins over the user's choice; the field shows read-only in User settings). `setup.default.*` only seeds users who have never logged in or reset their settings |
| Empty collection index in the edit-frame configuration | `[]` (read as "no index": hover discovery requests came back) | `{}`, also when the feature is off; a missing key still means an older server |
| Delete cascade proof | full compile of every translation while building the payload | runs at click time, under the lock, for the removed entry only; a Remove the payload offered can now be answered 409 `translations` when a translation fails a check only the full compile catches (owner chain, page) |
| Reason `stage` | documented as planned | not emitted: Core 14.3 lets every workspace member edit at any stage (DataHandler checks only `workspaceCheckStageForCurrent(0)` and resets the version to stage 0) |

### Fixed

- Server: the workspace live-row snapshot and the `firstVersion` decision use
  Core's `DataMapProcessor` dependency set: connected translations reached via
  `l10n_parent` or `l10n_source`, transitively, also when acting on a
  translation that is itself a source (#2).
- Server: the first-draft check only considers translations of tables Core
  synchronizes (an `l10n_mode = exclude` or `allowLanguageSynchronization`
  column, the mirror of `DataMapProcessor::isApplicable()`). Collections whose
  child table Core does not synchronize - all Content Blocks child tables - are
  no longer refused or announced `firstVersion` because of an undrafted
  translation; translations stay strict snapshot roots (#6).
- Server: the sync preflight answers `translation` for a translated parent
  whose list Core synchronizes; the field chooser no longer offers such fields
  on translations; a translated entry's own synchronized eye or title column
  answers `translation` (#1).
- Server: `mayWrite()` honours `displayCond = HIDE_FOR_NON_ADMINS` for
  non-admins (`hideReason`/`labelReason` `rights`, `createReason` `hidden`),
  which DataHandler drops silently (#12).
- Server: sync and cascading removals - and every action on a column with
  `allowLanguageSynchronization` - also take the nonblocking lock
  `vee-inline:<table>:<translated live uid>:<field>` of each translated parent
  they write (sorted, released in `finally`), the key a parity action on that
  translation takes; the two now exclude each other (409 `busy`). Still
  outside the locks: Core stamps the translated element row (`tstamp`,
  `l18n_diffsource`) on default-language writes.
- Server: `labelMultiline` (field level) is published for a TCA `type=text`
  label column; `labelValue` is seeded like the vendor editable (`<br>` becomes
  a line break), so the inspector's baseline is byte-identical (#4, #17).
- Inspector: multi-line titles are edited in a one-row auto-growing textarea
  (Enter commits, Shift+Enter inserts a line break, Escape restores); a
  single-line label holding a line break gets the textarea too, so no break is
  dropped (#4). Opening the inspector no longer overwrites a page editable's
  baseline (#17).
- Inspector: an entry added while the element had staged text reaches the page
  after Save, also when everything that Save wrote was inline-covered text; Add
  entry during a running save or with invalid fields is deferred the same way
  (#3).
- Inspector: in every layout the Entries button stays `aria-expanded="true"`
  and Escape returns the focus to it after add, move and remove (#9). Add entry
  in the bar passes the Entries button as the panel's trigger, so the anchored
  panel scrolls with the element (#7, #10).
- Entries opens the panel with "Could not load entries. Open the backend
  form." when the capability request fails (expired session, 403/404/5xx)
  instead of ignoring the click (#8).
- Caption mode follows the keyboard focus after Tab inside the bar (#13).
- When a Visual Editor version renders its own labels, the base rules
  (`[hidden]`, `aria-disabled`) are still adopted and only the label rules are
  skipped (#15).
- The first-draft hint in the context line only shows where first drafts are
  allowed (#16).
- Alt+↑/↓ and Delete act on the row's controls only, no longer inside the
  title field.

### Changed

- Performance: `InlineOwnership` relations are built once per TCA, and the
  full compile of each translation for a cascade delete moved from the payload
  to the Remove execution. On a 10-entry, 3-language fixture: compiles per
  payload 36 → 16, move 73 → 31, delete 70 → 32 (SQLite median 90.6 → 65.1 ms,
  125.2 → 69.5 ms, 119.0 → 68.6 ms).

### Documentation

- `guides.xml` declares `interlink-shortcode`; the manual renders with
  `--fail-on-log` and 0 warnings; `Index.rst` shows the release (#19).
- Installation and README list all five install-wide flags, including
  `inlineRecordsEnabled`; a unit test keeps the flag blocks in step with
  `FeatureFlags` (#20).
- Compatibility support table and README requirements name 1.5.x-1.6.x,
  audited against Visual Editor 1.10.4 (#21).
- The 1.6.0 CI sentence now says the `components` job runs on pushes to main,
  tags and every pull request (#22).
- Known problems: Add, Move and Remove are all refused up front under
  `firstVersion = 0` (a forged intent gets 409); new entries for the
  load-error panel, Core's renumbering of live nested members on text edits in
  a workspace, and Core's 422 "Language was not allowed" when a
  default-language action writes a translation in a language the editor lacks
  (known, pre-existing) (#23).
- Collections: the `synchronized` rule next to `l10n_mode = exclude`, the
  translations Core synchronizes (via `l10n_parent` or `l10n_source`), the
  staged eye and title in workspaces, `labelMultiline`, `maxItems 0`,
  `collectionTypes {}`, the lock scope and a list of every refusal reason.

### Tests

- Functional: `InlineLanguageSynchronizationTest`,
  `InlineWorkspaceDependentsTest`, `InlineStagedChildWriteTest`,
  `InlineLockScopeTest`, `InlinePayloadPerformanceTest` (compile counter) and
  `UserSettingsOverrideTest` (`setup.override` reaches existing users,
  `setup.default` does not); payload cases for `maxItems`, `labelMultiline`
  and `HIDE_FOR_NON_ADMINS`, a characterization that an element in review
  stays editable for members (no `stage`), and a field-options case for
  synchronized fields on translations.
- Unit: `FeatureFlagsDocumentedTest`; `FrontendConfigurationTest` for the
  empty index. Node: title key handling, the collection limit, `{}` in
  `config.js`. Component specs for the post-Save render, aria-expanded and
  Escape after Add after in all three layouts, the anchored Add entry, the
  multi-line label, the load error, caption focus and the vendor-label base
  rules; they fail against 1.6.0.

## [1.6.0] — 2026-11-07

Repeatable entries (collections) become a first-class part of the editor: an
**Add entry** button in every action bar, an **Entries inspector** with row
actions, staged titles and visibility, translations and workspaces in the
same panel, and very small labels on every action-bar button. Everything
runs through Core: FormEngine's inline order, `inlineLocalizeSynchronize`,
the delete cascade and the workspace auto-versioning; no vendor file is
patched.

### Behaviour changes and how to restore 1.5

| Change | Default in 1.6.0 | Restore 1.5 |
|---|---|---|
| Connected translations manage their own entries (FormEngine parity) | `translatedParents = parity` | page TSconfig `tx_visualeditorenhancements.inlineRecords.translatedParents = default-only` |
| Removing a default-language entry also removes its translations, after a counted confirmation | `deleteTranslations = confirm` | `…inlineRecords.deleteTranslations = refuse` |
| *Sync translations* is offered on default-language elements | `syncTranslations = 1`, `syncDefaultMode = localize` | `…inlineRecords.syncTranslations = 0` |
| Action-bar buttons show a very small label on hover, focus or click; our own buttons drop their `title` | user setting `tx_visualeditor_actionLabels = caption` | User TSconfig `setup.override.tx_visualeditor_actionLabels = icons` (corrected in 1.6.1: `setup.default` only seeds users who have never logged in) |
| The workspace live-row check also covers connected translations and nested relations | always | none (stricter by design); allow first drafts with `firstVersion = 1` |
| The entries panel stays open while the editor works on the page | always | none; Escape, × or the trigger close it |

**First workspace drafts stay off:** `firstVersion` ships as `0`. Structural
actions on an element that has no draft in the current workspace are refused
with the reason `firstVersion` (the inspector says so before the action).
`firstVersion = 1` lets Core create the first draft under the narrowed
live-row invariant; it was verified on MariaDB (functional suite and the lab's
regular-runtime scenario: only the members' `sorting`, renumbered in the same
order, and their `tstamp` change in live). Flipping the default to `1` waits
for the owner's written decision and is planned for 1.6.1.

### Entries inspector

- Rebuild the entries panel as the **Entries inspector**: every row shows
  its actions (move up/down, visibility switch, add after, remove, a
  `role=menu` overflow menu with item settings, the contextual form and the
  backend form), quiet at rest and full on row hover or focus. Titles are
  edited in the row and staged through the Visual Editor's store like the
  editor's own texts (Escape restores, Enter leaves); visibility is a
  staged `role=switch`, saved with the page. Rows carry state badges, a
  context line names live or the workspace draft and the language, and
  refused actions stay focusable with `aria-disabled` and their reason.
  Alt+Arrow moves an entry, Delete removes it after the counted Core modal.
- Add the user setting *Entries panel* (`tx_visualeditor_entriesLayout`):
  `inspector` (default, docked right), `tray` (bottom, full width, rows as a
  compact table for side-by-side language frames) or `anchored` (under the
  element's action bar, scrolls with it). Same rows and actions everywhere,
  light and dark, down to 390 px.
- Translations and workspaces in the inspector: the context line names the
  translation mode (default language and its translations, connected, free)
  and the workspace; **Sync translations ▾** localizes missing entries per
  language and offers the destructive synchronize behind its own counted
  confirmation; rows offer *Localize to <language>*, carry *Only in this
  language* / *Not translated here* badges, and the remove confirmation
  counts the translations Core removes with an entry. A first workspace
  draft is announced before and confirmed after the action.
- The inspector stays open while the editor works on the page; it closes on
  Escape, its close button or its trigger.
- Staged changes no longer block entry actions everywhere: only the row
  with staged text waits before Remove, the element refresh is skipped only
  when the element's own records have staged data, and **Save now** runs the
  editor's own save (`doSave`). Active saves, invalid fields and uncertain
  writes still block every structural action.
- Hidden entries are dimmed and outlined on the page (`data-ve-entry-hidden`)
  and follow the staged visibility at once.

### Action bar

- Give every action-bar button - the Visual Editor's own and ours - a very
  small text label that appears only on hover, keyboard focus or click. One
  shared constructable stylesheet is adopted into each element's shadow root;
  the labels are generated content of the existing buttons, so the vendor
  template is not patched. The visible text is the accessible name or a word
  contained in it ("Edit", "Delete"; German "Bearbeiten", "Löschen").
- Add the user setting *Action bar labels*
  (`tx_visualeditor_actionLabels`): `caption` (default; a reserved 14 px row,
  11 px text, the bar never changes size), `inline`, `stacked` (10 px) or
  `icons` (the previous look). Touch screens show the inline labels.
- Add an **Add entry** button to the action bar: one click adds an entry at
  the end of the element's collection, refreshes the element, opens the
  entries panel and puts the cursor into the new entry on the page; with
  several collections it opens the panel at the first collection's add
  button. Entries and Add entry render from the first paint when the server
  sends the collection index (`collectionTypes`) instead of after a hover
  request; rights are still decided on click, after which a refused button
  stays focusable with `aria-disabled` and its reason.
- Shorten our own button names to "Library", "Settings", "Entries" and
  "Add entry" (the long sentences remain tooltips in `icons` mode); the
  Entries button uses Core's `actions-list-alternative` icon and loses its
  permanent text. Only the two panel openers keep `aria-haspopup`.

### Templates

- Add the `f:mark.item` ViewHelper: templates mark the root element of a
  collection entry (`{card -> f:mark.item(collection: 'cards')}`, or
  `format: 'array'` for a component's `attributes`). In edit mode it writes
  `data-ve-item`, `data-ve-item-live`, `data-ve-collection` and
  `data-ve-item-hidden`; outside edit mode it renders nothing. Hidden marked
  entries are dimmed and outlined from the first render; the new
  `Frontend/collection-rows.js` groups markers per collection and parent
  (nested collections, entries rendered by several loops), joins them to the
  entries panel by uid, then live uid, and provides the mirror-highlight
  hooks for the panel.

### Server

- Publish a capability payload for collection entries: resolved
  `enabledControls`, child title, label/visibility/type fields, per-entry state
  (live, new, modified, deleted), live uid, `canHide` and `canEditLabel` with
  reasons, translation mode and badges (`translationOnly`, `untranslated`),
  workspace `{id, title, firstVersion}` and the fields that need the backend
  form. Delete placeholders are listed read-only instead of being skipped.
- In a workspace, collections whose entries have no drafts yet are listed (so
  visibility and title edits work); structural actions still refuse.
- Add `collectionTypes` and `workspaceTitle` to the edit-frame configuration
  (`CollectionFieldIndex`), memoize record compiles within one read pass and
  split collection writes into per-action operations.
- Add the `move` intent (`childUid`, `afterUid` or `null`): the parent's inline
  list in the new order, renumbered by Core like a FormEngine sort. Members are
  checked against the compiled list (409 `stale`), an unchanged order is a
  no-op, and `canSort`/`sortReason` (`unsorted`, `controls`) plus per-entry
  `canMoveUp`/`canMoveDown` are published. Intents are validated with a
  per-action key table; `collectionIntent(field, action, options)` builds
  only the documented keys.
- **Behaviour change:** connected translated parents follow FormEngine
  (`translatedParents = parity`): translation-only entries, and removal, hiding
  and reordering of translated entries. Restore 1.5 with
  `translatedParents = default-only`.
- **Behaviour change:** removing a default-language entry cascades to its
  translations (Core `deleteL10nOverlayRecords`, placeholders in a workspace)
  when every active translation compiles for the editor and passes the delete
  access check; the payload carries `cascade {translations, languages}` for the
  confirmation. Restore 1.5 with `deleteTranslations = refuse`.
- Add the `sync` intent (`language`, `mode` localize|synchronize, `ids` for
  single entries): Core `inlineLocalizeSynchronize`, with a per-language
  preflight (`translationLanguages` with missing/orphaned counts, rights,
  language access, `maxitems`), refused in workspaces (`syncWorkspace`).
  TSconfig `syncTranslations`, `syncDefaultMode`.
- Add TSconfig `firstVersion` (default `0`): with `1`, the first structural
  action in a workspace creates the element's first draft through Core's
  stock auto-versioning, under a narrowed live-row invariant verified in the
  transaction (only the members' sorting, renumbered in the same order, and
  their `tstamp` may change for records versioned for the first time). With
  `0`, such actions are refused up front with the reason `firstVersion`.
  These live `tstamp` writes are real; caches or integrations watching child
  tables may react to them.
- **Behaviour change (stricter):** the workspace live-row check now covers
  connected translations and nested relations up to three levels. Core's
  DataMapProcessor creates a translated parent's first draft when the
  default-language element changes, and its versioning bookkeeping stamps the
  live translated entries; 1.5 did not detect this. Such actions now report
  `firstVersion` (refused under `firstVersion = 0`) instead of writing live
  timestamps.
- Pin the 2026-11-05 review findings 1–4 for the new intents and staged
  writes: client-sent `inlineLocalizeSynchronize`/`copy`/`discard` and other
  child commands, nested paste updates, NEW owned children, inline-to-
  `tt_content` relations, `overrideChildTca`, unknown intent keys and nested
  ancestors without root rights stay refused without any write.

### Tests and CI

- New CI job `components`: the login-free Playwright component specs
  (Chromium) run on pushes to main, tags and every pull request.
- The lab's regular-runtime suite (`Build/Scripts/ve-runtime.sh`, 16
  scenarios against real Core, FormEngine and MariaDB with disposable admin,
  editor and restricted `ve_editor` users and a disposable workspace) passes,
  axe (WCAG 2.0/2.1/2.2 A/AA) clean on the action bar, the inspector (light and
  dark), the restricted bar and the Core confirmation.

## [1.5.1] — 2026-11-06

- Fix field settings breaking after opening collection entries. Both toolbar
  actions now use Core's versioned import-map URLs, sharing one component and
  one field-options cache.
- Replace the bare plus with a labelled Entries action beside field settings.
  Show it only on elements with collections and open a compact panel at the
  right of the preview.
- Make entry titles open TYPO3's contextual editing form. Add hidden badges,
  one add button and a compact per-entry menu for settings, insertion and
  removal. Keep collection shortcuts in field settings.
- Keep nested navigation in place, restore trigger focus, fix pointer toggling
  and show accurate save hints. Add regression coverage with versioned imports
  and real toolbar interactions.

## [1.5.0] — 2026-11-05

- Validate nested paste updates before mutation, authorize stored collection
  ancestors for reads/writes and keep normal content-element placement compatible.
- Refuse inline child overrides through a backend fallback; ignore inactive
  translations when determining safe leaf deletion. Retain strict workspace
  live-byte preservation using stock Core relation handling.
- Complete German operational labels and real Core modal delegation; restore
  focus after cancellation and allow recovery from definitive stale refusals.

- Resolve field choices from the actual workspace record, full FormEngine
  dependencies and resolved type, with stable tab identities and unavailable
  stored selections.
- Add independent opt-in collection controls, server-owned create/delete
  intents, ownership/revision/limit guards, locking, rollback and generic-save
  bypass protection. Live creations stay hidden until explicitly enabled.
- Confirm collection removal with the Core modal and block structural actions
  while editor changes or an uncertain request are pending.
- Add functional fixtures and browser component coverage. Initial automatic
  workspace versioning remains unsupported because Core 14.3.10 changes live
  child metadata; use existing drafts.

## [1.4.4] — 2026-10-25

### Fixed

- **Group names in the element library show as written.** The category
  filter title-cased every word (`text-transform: capitalize`), so
  "Büro und Notizen" read "Büro Und Notizen" and "iOS-Apps" read
  "IOS-Apps". The panel now shows each group exactly as the catalog
  provider sends it; Desiderio 4.25.1 sends its groups by their registered
  titles instead of their keys.
- A remembered category filter that the catalog does not offer - a group of
  another site, or one a provider has renamed - is dropped when the panel
  loads. Before, it emptied the list and left no chip to unselect.

## 1.4.3 — 2026-10-23

- Update the E2E browser test runner to Playwright 1.64.1.

## [1.4.2] — 2026-10-11

### Fixed

- Keep button links on the editing page when selected, including translated
  labels without an editable text field and keyboard activation.

- Initialize frontend editing after the page configuration has been parsed.
  Cached asynchronous module entrypoints could start before `window.veInfo`
  existed, leaving button labels and other inline fields unresponsive.
- Preserve the stored typolink value when opening the link picker for a
  transformed TYPO3 record, including the destination, target, class and title.

## [1.4.1] — 2026-10-10

### Fixed

- **Category titles in the language being edited.** On a translated record
  the field chooser listed the default-language titles. It now shows each
  category's translation in the record's language, falls back along the
  site language's fallback chain and then to the default title, and sorts
  siblings by the title shown - the tree is sorted by title. Values stay the
  default-language uids, as in the backend form. Titles are resolved with
  `PageRepository::getLanguageOverlay()` ("mixed" overlay), as the frontend
  resolves them.

## [1.4.0] — 2026-10-10

### Fixed

- **The field chooser offers what the backend form offers - nothing more.**
  Its payload was assembled by hand and ignored most of what shapes the
  backend edit form. It is now built by the FormEngine data providers
  themselves (`FormDataCompiler` with `TcaDatabaseRecord`), so:
  - the **category tree** is the backend's tree (`TcaSelectTreeAjaxFieldData`,
    as `FormSelectTreeAjaxController` loads it): default-language and
    all-languages categories only. Before, every `sys_category` row of every
    language was listed - each category once per translation. It also honours
    `treeConfig.startingPoints` from TCA, `TCEFORM` and site settings, and the
    user's category mounts;
  - fields the form hides are no longer offered: `TCEFORM.<table>.<field>.disabled`
    (the lab disables `tt_content.categories`, `layout`, `space_*` and more
    on every site - the chooser showed them all), failing `displayCond`,
    `config.readOnly` from TSconfig, select/category fields without any
    selectable item, and on translated records `l10n_mode = exclude` and
    `l10n_display = defaultAsReadonly`;
  - labels and items are the form's: `TCEFORM` `label` overrides, `authMode`,
    and the "invalid value" item for a stored value that is no longer among
    the items (the select showed the first item instead).
- The endpoint answers 403 when the backend form would refuse the record (for
  example no content-edit permission on its page) and 404 for a record
  deleted in the current workspace.

### Changed

- Category tree nodes the tree configuration makes unselectable
  (`nonSelectableLevels`) are shown as structure, without a checkbox.

## [1.3.5] — 2026-10-10

### Fixed

- **Rich-text fields work again on TYPO3 14.3.8.** 14.3.8 upgrades to
  CKEditor 48, which no longer injects its styles from JavaScript; they ship
  in `EXT:rte_ckeditor/Resources/Public/Css/editor.css`, and only the
  backend form loaded that file. In the edit frame every rich-text field
  showed "Rich Text Editor" above its text and the toolbar fell, unstyled,
  to the end of the page. The edit frame now loads the file, before this
  package's overrides and the Visual Editor's `editable.css`. A field looks
  exactly as it did on 14.3.7; only CKEditor 48's redrawn toolbar icons
  differ. A new `@rte` end-to-end test checks both symptoms.

## [1.3.4] — 2026-09-26

### Changed

- **The rich-text toolbar always shows the same four buttons.** Bold,
  italic, link and bulleted list are always in the row, whatever the
  field's width; every other button of the RTE preset is behind "Show more
  items" (⋮), in configuration order. A button the preset does not configure
  is left out, never added. The group is CKEditor's standard nested toolbar
  group (`{label, icon: 'threeVerticalDots', items}`), so its menu opens on
  the side that fits like every CKEditor dropdown. The row is about 190px
  wide, so it fits even narrow cards; the width cap and the grouped-dropdown
  override of 1.3.3 are gone. The item list lives in
  `Shared/floating-toolbar-items.js`, covered by Node tests.

## [1.3.3] — 2026-09-26

### Changed

- **The rich-text toolbar is one row.** The buttons that do not fit the
  field's width go into CKEditor's "Show more items" (⋮) menu instead of
  wrapping into further rows - CKEditor's default, and how its InlineEditor
  behaves. The floating toolbar is built the way the InlineEditor builds its
  own (a floating `ToolbarView` with grouping on, filled from the editor's
  toolbar configuration and registered with `addToolbar()` for focus and
  Alt+F10): the ClassicEditor's toolbar, which TYPO3 configures to wrap,
  cannot switch to grouping once built. The backend's form editor keeps its
  wrapping toolbar.
- The "Show more items" menu opens on the side that fits the viewport
  (`panelPosition: 'auto'`, CKEditor's default for every other dropdown);
  ToolbarView pins it to open leftwards, which ran off-screen for a field at
  the left edge.

## [1.3.2] — 2026-09-26

### Changed

- **The rich-text toolbar is CKEditor's InlineEditor toolbar.** The Visual
  Editor mounts a ClassicEditor and only simulates an inline toolbar with
  CSS. 1.3.2 gives the ClassicEditor the real thing, built from CKEditor's
  own classes the way CKEditor 47.6's InlineEditor does it: the toolbar
  moves into a `BalloonPanelView` in the editor's body collection, is shown
  while the editor has focus and is pinned to the editable - above it when
  there is room, at the top of the viewport while a long text is scrolled
  past its top, below it otherwise - and is as wide as the editable, 8px
  away from its focus outline. CKEditor follows scrolling and resizing, and
  living in `<body>` the panel is never clipped by an `overflow: hidden`
  ancestor.
- The toolbar is set up when a rich-text field first gets focus, no longer
  by wrapping the component's `firstUpdated`. This module and the Visual
  Editor's load in no fixed order; in about one page load in five theirs
  came first and no field on the page got the patch. Fields that never get
  the balloon keep the Visual Editor's own toolbar.
- The placement code of 1.3.0 and 1.3.1 is gone: `Shared/toolbar-placement.js`
  and its test, the lifted `overflow: hidden` for rich-text fields, the
  toolbar classes and custom properties in `editable-overrides.css`. Its
  content-sized toolbar was what ran past the right edge of a row's last
  card and collapsed to a few pixels on a long text scrolled past its top.
  Checked with the real CKEditor 47.6, with TYPO3's wrapping toolbar and
  with CKEditor's grouping one.
- `composer test:e2e` runs the Playwright suite with its own config, the
  only way the `setup` project signs in. The specs fail at once with a
  clear message when there is no backend session or no password, instead of
  timing out on the login form. The toolbar specs run on their own page
  (`VEE_RTE_PAGE_ID`), check every edge of the viewport, the right-hand
  card of a row and a long text, and require every button to be clickable.

## [1.3.1] — 2026-09-25

### Fixed

- **The rich-text toolbar stays inside the viewport.** The Visual Editor
  pins the CKEditor toolbar above the editable, anchored to its left edge;
  in the right-hand card of a row it ran past the right edge of the edit
  frame, so the last groups of buttons could not be reached, and a toolbar
  flipped below an editable near the bottom vanished below the fold. The
  toolbar now goes above the editable when there is room, below it when
  there is not, and over its first lines when the editable fills the
  viewport; it is shifted sideways so it ends inside the viewport, wraps
  before it can outgrow it, and keeps a 10px gap to the editable's box. It
  is placed again on scroll and resize, and when its own size changes. The
  geometry is `Shared/toolbar-placement.js`, covered by Node tests.

## [1.3.0] — 2026-09-25

### Added

- **Toolbar switches.** Page TSconfig takes two controls out of the
  *Web > Edit* toolbar the Visual Editor has no setting for:
  `tx_visualeditorenhancements.toolbar.viewModeSelector = 0` removes the
  single/multi-language view switch and keeps the module in its
  single-language view (also for a user who had switched to the
  multi-language view before), `tx_visualeditorenhancements.toolbar.autoSave
  = 0` removes the autosave toggle, and with it every automatic save. Both
  default to on. Done through Core's `ModifyButtonBarEvent`
  (`PageEditToolbarListener`) and a small backend middleware
  (`PageEditViewModeMiddleware`), nothing upstream patched.

### Changed

- The "is this the Visual Editor module" check moved from the backend
  assets middleware into `Service\PageEditModuleRequest`, shared by the
  listener and both backend middlewares.

## [1.2.1] — 2026-09-25

### Fixed

- The element library's "+" button no longer moves when the panel opens.
  It slid 6px down and 2px left while turning into the "x"; now only the
  icon moves. It grows a little under the pointer, turns with a spring
  that overshoots and settles, and the button dips in place while
  pressed. With reduced motion the icon still turns, without the rest.

## [1.2.0] — 2026-09-23

Audited against `friendsoftypo3/visual-editor` **1.10.3** (21 September 2026).
1.10.3 only changes how edit mode treats hidden pages; no script, stylesheet
or save path this package builds on changed, and the self-detecting rich-text
toolbar patch is still needed. The constraint stays `^1.10.2`.

### Added

- **Theme bridge.** The backend frame resolves 19 of its design tokens -
  surfaces, text, borders, primary, danger, shadows, radius, font, theme and
  colour scheme included - and hands the computed values to the edit frame
  (`requestTheme` → `veTheme`, `Shared/theme-bridge.js`); it sends them again
  when the backend's theme or colour scheme changes while the editor is open.
  `Shared/theme.js` turns them into the `--ve-*` tokens every component styles
  against, with CSS system colours as the fallback. The frontend
  configuration carries the backend user's colour scheme
  (`window.visualEditorEnhancements.colorScheme`) for the first paint.
- JavaScript tests for the bridge (token resolution, scheme detection, the
  allow-list applied in the edit frame) and the colour scheme setting.

### Changed

- **The editor chrome looks like the TYPO3 backend.** Element library, field
  chooser, library button, context chip, link button and both drag images use
  the backend's surfaces, radius, font, shadows and form controls, the field
  chooser's tabs are drawn like nav-tabs, and the primary colour is reserved
  for the active filter, the selection and the floating buttons. There is no
  hard-coded colour left. Dark mode follows the backend (it followed the
  site's `.dark` class, and only in Chromium); the field chooser had no dark
  mode at all.
- Accessibility: the library panel is a labelled dialog with a labelled search
  field, toggle-button category filters (`aria-pressed`), a live result count
  and status/alert states; the enlarged preview is a modal dialog that takes
  and returns focus; the field chooser takes focus when it opens and returns
  it to its trigger on Escape or close, and announces pending changes; the
  library button reports `aria-expanded`. Focus rings use the primary text
  colour, which keeps its contrast on the dark surfaces.
- PHP 8.4 idioms: typed class constants, `new Foo()->bar()`, a readonly
  anonymous class, `#[\Override]` everywhere it applies (PHPStan enforces it),
  and a `FieldChooserMode` enum for the `tabs`/`sections`/`disabled` setting.
- Development: PHPUnit ^13.3 (configs use `recordTestRunHistory`),
  typo3/coding-standards ^0.9 (applied), testing-framework ^9.7, PHPStan ^2.2,
  Playwright ^1.63. CI runs unit and functional tests on PHP 8.4 **and** 8.5
  (8.5 was informational), adds `composer audit`, and uses
  actions/checkout and setup-node v7 and ramsey/composer-install v4.
  `.gitattributes` keeps development files out of the Composer archive.

### Removed

- The `requestAccent`/`veAccent` messages and the `--ve-accent-color`
  property; the theme bridge replaces them.
- Nine unused labels of the removed demo-content switch and the old layout
  options.

## [1.1.0] — 2026-09-19

Behaviour-preserving restructuring, re-verified against
`friendsoftypo3/visual-editor` **1.10.2** — still the newest release on
Packagist, and the version the constraint already names. Nothing upstream
changed between 1.0.0 and this release, so no further patch could be dropped;
the one remaining runtime patch (rich-text toolbar placement) was re-audited
and still has no upstream equivalent.

### Added

- **JavaScript unit tests** (`Tests/JavaScript/`, `composer test:js`): 29 cases
  on the Lit-free modules — the search client and its fallback rules, the
  category/term filter, the `?veFieldOptions` promise cache and the reader of
  `window.visualEditorEnhancements`. They run on the Node test runner with no
  dependencies and no browser, and are a CI job of their own.
- **Playwright end-to-end suite** (`Tests/E2E/`) driving a running TYPO3
  through the whole editor surface: the library FAB, the server-ranked search
  with suggestions and did-you-mean, the cached previews, the field chooser
  with `select` *and* `category` fields, the rich-text toolbar at the top of
  the viewport, and the plain-text editables. Not part of CI; the four
  environment variables it needs are documented in `Tests/E2E/README.md`.

### Changed

- **One place decides whether a feature is on.** `Service\FeatureFlags` reads
  the install-wide flags and `Service\FrontendConfiguration` combines them with
  the backend user's settings and the page TSconfig into the object the edit
  frame receives. `EditModeEnhancementsMiddleware` shrank from 215 to 88 lines
  and is now only an asset loader.
- **The two oversized components were decomposed.**
  `ve-element-library.js` 2045 → 941 lines (constants, filter, search,
  drag-ghost, drop-target, preview-frame, preview-loader and styles now live in
  `ve-element-library/`) and `ve-field-chooser.js` 1237 → 758 lines
  (`ve-field-chooser/`). The extracted modules import no Lit, which is what
  makes them unit-testable.
- **The import map is one prefix entry instead of a directory scan on every
  request** (`Configuration/JavaScriptModules.php`, 21 → 12 lines). Module
  specifiers must therefore carry their `.js` suffix; every specifier in this
  extension does.
- `Configuration/TCA/Overrides/be_users.php`: four near-identical
  `addUserSetting()` blocks became one data-driven loop (84 → 59 lines).
- `FieldChooserConfigurationService::scopePageId()` replaces the "a page is its
  own TSconfig scope" branch that was duplicated in the middleware and the
  service.
- `FieldOptionsService::buildFieldOptions()` takes the already resolved record
  row and no longer returns `null`: the endpoint resolves and refuses, the
  service only builds. `FieldOptionsMiddleware` collapsed three separate
  "Record not found" exits into one.
- Backend-user labels come from `LanguageServiceFactory::createFromUserPreferences()`,
  so the extension no longer depends on the Visual Editor's
  `LocalizationService`.

### Removed

- The legacy aliases `elementLibraryLinks` and `fieldChooserEnabled` from
  `window.visualEditorEnhancements`; `editableLinksEnabled` and
  `fieldChooserMode` are the contract. Site JavaScript reading the old keys
  must be updated.
- The 0.2.x `be_users.uc` migration fallbacks (`tx_visualeditor_showLinks`,
  `tx_visualeditor_showFieldChooser`). The current settings have shipped since
  0.3.0.
- The four `??=` flag defaults in `ext_localconf.php`; `FeatureFlags` defaults
  each flag to on where it is read.

## [1.0.0] — 2026-09-13

First stable release. Audited feature by feature against
`friendsoftypo3/visual-editor` **1.10.2**; the full table with the reasoning
per feature is in [`Documentation/Compatibility.rst`](Documentation/Compatibility.rst).

### Changed

- **Requirements**: TYPO3 14.3.7+, PHP 8.4+, `friendsoftypo3/visual-editor`
  1.10.2+. The 1.10.x line is the first that carries the extension point for
  new-content wizard URLs, the scoped editable-text styles, and the
  backend-safe `f:render.text` rich-text pipeline.
- **`f:render.link` no longer squats the Visual Editor's PHP namespace.** Up to
  0.8.0 the ViewHelper was autoloaded into
  `TYPO3\CMS\VisualEditor\ViewHelpers\Render\` through a second PSR-4 entry. It
  now lives in this extension's own namespace, appended to the `f` Fluid
  namespace in `ext_localconf.php`. Templates keep calling `f:render.link`
  unchanged; a future upstream `LinkViewHelper` no longer collides silently.
- **New-content wizard URLs go through the official 1.10.0 extension point.**
  Page TSconfig under `tx_visualeditorenhancements.newContentWizard.parameters`
  is merged into the wizard parameters via
  `ModifyNewContentElementWizardUrlParameterEvent`, so nothing has to rewrite
  `veInfo.newContentUrl` in JavaScript.
- **CKEditor overrides are scoped to `<ve-editable-rich-text>`**, following
  upstream's own 1.10.0 rescoping, so they no longer reach a CKEditor instance
  the Visual Editor did not mount. Balloon and dropdown panels stay unscoped
  because CKEditor appends those to `<body>`.
- JavaScript deduplicated: the overflow-clipping lift used by both the RTE
  toolbar patch and the link button is one shared module, and the viewport-box
  calculation three components repeated is one helper.

### Security

- **`?veFieldOptions=1` has one explicit gate.** `EditSessionGuard` checks, in
  this order, a backend login, the Visual Editor request token in
  `X-Request-Token` (scope `visual_editor`/`save`), and `tables_modify` on the
  requested table — 401 for the first, 403 for the rest, and no database read
  before it passes. Previously an unknown table was reported *before*
  authentication ran, which made the endpoint usable to probe the TCA.

### Added

- Documentation set under `Documentation/` (introduction, installation,
  configuration, usage, compatibility, developer reference, known problems),
  including the element library catalog contract a provider extension has to
  answer.
- Quality baseline: PHPStan level 8 without a baseline, `typo3/coding-standards`
  via php-cs-fixer, unit and functional test suites on
  `typo3/testing-framework`, and one CI workflow (lint, CGL, PHPStan, unit on
  PHP 8.4 and 8.5, functional against MariaDB 10.11).
- Test coverage for the endpoint guard, the `?veFieldOptions=1` endpoint
  end to end (anonymous 401, missing/foreign/wrong-scope token 403, editor
  without write access 403, authorized 200), the `/visual-editor/save`
  override including the `NEW…` placeholder, the wizard parameter listener and
  the DataHandler payload validation.

### Removed

- `ext_emconf.php` — TYPO3 14.3 deprecates it for Composer packages, and this
  extension is distributed through Composer and Git only.
- Eleven PHPStan level-8 findings fixed rather than suppressed, among them a
  genuinely nullable `getTranslationSourceField()` and four `list<>` return
  types that were not lists.

### Fixed

- `is_array()` checks on `BackendUserAuthentication::$uc`, which has been a
  typed array since TYPO3 v13.

## 0.x

The 0.x line grew the three features from a first field chooser into what
1.0.0 stabilises.

- **0.2.0** — first public release: the field chooser popover for select and
  category fields, with a `?veFieldOptions=1` endpoint and page TSconfig.
  0.2.1–0.2.3 added an ICU-pluralised truncation note, a collapsible category
  tree delivering the full tree, and grouping of chooser fields under the
  backend form's own headings.
- **0.3.0** — tabs mode for the popover, generic context editing, and the
  hover chip.
- **0.4.0** — per-output scoped field buttons replaced the element chip; 0.4.1
  suppressed a second button inside link-edited buttons and raised the CKEditor
  toolbar's stacking layer.
- **0.5.0** — partial element refresh after a save: only the affected elements
  are re-fetched and swapped, instead of reloading the edit frame.
- **0.6.0** — dropped the code upstreamed in Visual Editor 1.8.0 and shared the
  remaining JS utilities. **0.7.1** restored the bundled Visual Editor fixes
  that move had removed too eagerly (the `NEW…`-capable save endpoint and the
  drop-zone/RTE patches).
- **0.7.0** — Content Blocks tables auto-enabled for the field chooser.
- **0.8.0** — the per-output button scopes to the hovered field's own
  attributes (its labeled palette, or its `<stem>_<suffix>` companions).
- After 0.8.0 — element library fixes: section spacing and scrolling, preview
  loading after filter changes, and a legible enlarged preview.

[1.0.0]: https://github.com/dirnbauer/typo3-visual-editor-enhancements/releases/tag/v1.0.0
