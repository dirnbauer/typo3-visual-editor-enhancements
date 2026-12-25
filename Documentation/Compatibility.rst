:navigation-title: Compatibility

..  include:: /Includes.rst.txt
..  _compatibility:

=============
Compatibility
=============

This package sits close to the Visual Editor's own runtime, so every release
of it is audited against a concrete upstream version. 1.2.0, every
1.3 release and 1.4.0 are audited against **friendsoftypo3/visual-editor 1.10.3** (21 September 2026), the newest
published version at release time; the test suites run against it. 1.6.0,
1.6.1 and 1.7.0 are tested against **1.10.4**, the newest published version on 7
November 2026 (component specs and the lab's regular-runtime suite); the
selectors the action-bar labels rely on are audited in
:ref:`compatibility-action-bar-labels`. 1.8.0 is tested against **1.12.0**
with TYPO3 14.3.12 (5 December 2026: component specs and the balloon and
rich-text specs on the lab's pages). **Unreleased** changes are audited and
tested against **1.13.2** (25 December 2026: line-based drop zones,
Spotlight overlay, margin-based ``--auto-no-overlap-padding``, and
``frontend.hideContentElement``) while remaining dual-compatible with
1.10.2–1.12.x.

1.10.3 changes one file, :file:`Classes/Middleware/EditModeMiddleware.php`:
edit mode keeps the preview simulator's decision about hidden pages and
scheduled records instead of resetting it, so hidden pages - and content
sliding below them - render correctly in the editor. No JavaScript,
stylesheet or save path changed, so every verdict below still holds. The
constraint stays ``^1.10.2``; a project should require ``^1.10.3`` for the
fix itself.

..  _compatibility-audit:

Feature audit against 1.10.3
============================

..  list-table::
    :header-rows: 1
    :widths: 26 12 62

    *   -   Feature
        -   Verdict
        -   Reasoning

    *   -   RTE toolbar
        -   Keep
        -   At 1.10.3 :file:`ve-editable-rich-text.js` mounts a
            ClassicEditor (the InlineEditor import is commented out, "TODO
            fix issues with inline editor"), and :file:`editable.css`
            "simulates" the InlineEditor by pinning the classic toolbar to
            ``bottom: 100%`` - cut off at the top of the viewport and by any
            ``overflow: hidden`` ancestor. Since 1.3.2 the patch gives the
            ClassicEditor what CKEditor's InlineEditor has: the toolbar moves
            into a ``BalloonPanelView`` in the editor's body collection,
            shown while the editor has focus and pinned to the editable with
            the InlineEditor's positions (CKEditor 47.6
            ``InlineEditorUIView``/``InlineEditorUI``), as wide as the
            editable. Since 1.3.3 that toolbar is built the way the
            InlineEditor builds its own - a floating ``ToolbarView`` with
            grouping on, one row plus "Show more items" - because the
            ClassicEditor's toolbar cannot switch from TYPO3's wrapping mode
            once built; its overflow dropdown opens with ``panelPosition:
            'auto'``, CKEditor's default for every other dropdown. Since
            1.3.4 the row is fixed: bold, italic, link and bulleted list (the
            ones the preset configures), then one standard toolbar group
            (``{label, icon: 'threeVerticalDots', items}``) holding the rest
            - see :file:`Shared/floating-toolbar-items.js`. TYPO3 ships no ``@ckeditor/ckeditor5-editor-inline``,
            so the wiring is repeated with the classes from
            ``@ckeditor/ckeditor5-ui`` and ``-utils``. It is set up on the
            first focus of each field - by then the editor exists, whichever
            module loaded first - and only acts on a ClassicEditor, so an
            upstream switch to the InlineEditor turns it off. (1.3.0 and 1.3.1 placed the toolbar with code of their
            own; 1.3.2 removes it.)

    *   -   CKEditor style overrides
        -   Rewrite
        -   Rescoped under ``ve-editable-rich-text`` to follow PR #122's
            intent, so the rules no longer reach a CKEditor the Visual Editor
            did not mount. Balloon and dropdown panels stay unscoped on
            purpose - CKEditor appends those to ``<body>``.

    *   -   CKEditor stylesheet
        -   Add
        -   TYPO3 14.3.8 upgrades to CKEditor 48, whose bundles no longer
            inject CKEditor's styles; they ship in
            :file:`EXT:rte_ckeditor/Resources/Public/Css/editor.css`, which
            the backend form adds next to every rich-text field
            (``RichTextElement``). 1.10.3 mounts CKEditor in the edit frame
            without it, so every field showed its "Rich Text Editor" voice
            label and the toolbar balloon fell to the end of the page. Since
            1.3.5 the edit frame loads that file, ahead of this package's
            overrides and the Visual Editor's :file:`editable.css`. On older
            TYPO3 versions the file holds only TYPO3's few additions and
            is harmless.

    *   -   Drop-zone ``tx_container_parent``
        -   Dropped
        -   1.10.3 :file:`ve-drop-zone.js` still writes
            ``tx_container_parent`` for any integer value, including 0. Rather
            than keep patching upstream's drop zone for that, the library's own
            drop handler
            (:file:`components/ve-element-library/drop-target.js`) builds the
            payload itself and sets the field only for a real container column.
            Upstream's own drag and drop is left exactly as it is.

    *   -   ``/visual-editor/save`` override
        -   Keep
        -   1.10.3 ``DataHandlerService::validateData()`` still requires
            ``is_int($uid)``, so a ``NEW…`` placeholder is rejected - and a
            library drop is exactly that. A functional test covers the
            placeholder path, so the day upstream accepts it the override can
            be deleted with evidence.

    *   -   ``f:render.link`` ViewHelper
        -   Rewrite
        -   Up to 0.8.0 the class was autoloaded into
            ``TYPO3\CMS\VisualEditor\ViewHelpers\Render\`` through a second
            PSR-4 entry. It now lives in this extension's own namespace, which
            :file:`ext_localconf.php` appends to the ``f`` Fluid namespace.
            Fluid resolves namespace entries in reverse registration order, so
            ``f:render.link`` keeps working and a future upstream
            ``LinkViewHelper`` no longer collides silently.

    *   -   Plain-text editable workaround
        -   Delete
        -   There is none left to carry. Rendering a ``Textarea`` field as
            inline-editable plain text is a template pattern built on Core and
            Visual Editor ViewHelpers, and 1.10.2 (PR #130) additionally makes
            ``f:render.text`` render rich text in backend requests through
            ``f:sanitize.html`` plus ``f:transform.html``. Nothing in this
            package works around either.

    *   -   Element library FAB and action-bar buttons
        -   Keep
        -   Additive DOM only: the button is a custom element appended to
            ``<body>``, the action-bar entries are appended into the Visual
            Editor's shadow root and re-applied by one wrapped
            ``VeContentElement.updated``. The 1.10.0 extension point governs
            the *URL of the core wizard*; it cannot host a floating button, so
            it does not replace this.

    *   -   New content wizard URL
        -   Rewrite
        -   Adopted onto the 1.10.0 extension point
            (``ModifyNewContentElementWizardUrlParameterEvent``): page TSconfig
            under ``tx_visualeditorenhancements.newContentWizard.parameters``
            is merged into the wizard parameters, so no JavaScript ever has to
            rewrite ``veInfo.newContentUrl``. See
            :ref:`configuration-wizard`.

    *   -   ``?veFieldOptions=1`` endpoint
        -   Rewrite
        -   One explicit gate (``EditSessionGuard``): backend login, the
            Visual Editor request token in ``X-Request-Token``, and
            ``tables_modify`` on the requested table - 401 for the first, 403
            for the rest, and no database read before it passes. Previously an
            unknown table was reported before authentication ran, which made
            the endpoint a TCA probe.

    *   -   Preview iframes and cHash (1.9.1)
        -   Keep, verified
        -   PR #118 changed how the *backend module* builds the iframe URL for
            a translated page (``PageEditController``); this package does not
            build that URL. Library preview URLs are signed by the catalog
            provider with their own ``cHash``, which is unaffected.

    *   -   CKEditor and CSP (1.9.1)
        -   Keep, verified
        -   PR #117 forces ``useNonce = true`` in edit mode, because CKEditor
            does not work under hash-based policies. The inline configuration
            this extension emits already uses ``['useNonce' => true]``, so it
            is nonce-covered under the policy the Visual Editor installs.

    *   -   Page visibility in language headers (1.9.0)
        -   No impact
        -   Backend module chrome this package does not touch.

    *   -   Hidden pages in edit mode (1.10.3)
        -   No impact
        -   Changes which records the page renders in edit mode, not the
            scripts or the save path this package builds on. The element
            refresh re-fetches the page in edit mode and simply receives the
            same, now correct, rendering.

    *   -   Editor chrome theme
        -   New in 1.2.0
        -   The Visual Editor paints its own action bar in fixed colours and
            has no theming hook for extensions. This package's chrome takes
            the backend's resolved design tokens over its own message pair
            (``requestTheme``/``veTheme``, see :ref:`developer-theme`), so
            nothing upstream is patched for it.

    *   -   Toolbar switches
        -   New in 1.3.0
        -   1.10.3 ``PageEditController`` adds the autosave toggle whenever
            EXT:workspaces is installed and the view-mode menu whenever the
            page has translations, with no setting for either. Both end up in
            Core's button bar - the toggle as the ``GenericButton`` tagged
            ``ve-auto-save-toggle``, the menu as the ``DropDownButton`` Core
            builds from the doc-header menu registry - so Core's
            ``ModifyButtonBarEvent`` removes them without a patch. The
            single-language pin relies on the module reading ``viewMode``
            from its ``ModuleData`` (``1`` = single language since the view
            was introduced). Should upstream grow a setting of its own, this
            listener becomes redundant and can go.

..  _compatibility-action-bar-labels:

Action-bar labels and selectors (1.6)
=====================================

The labels (:ref:`usage-action-bar-labels`) patch nothing. Audited against
**friendsoftypo3/visual-editor 1.10.4**:

*   The bar is ``<ve-drag-handle class="action-bar">``, rendered in light DOM
    inside the ``ve-content-element`` shadow root; its buttons carry
    ``class="button"`` plus ``title`` and ``aria-label``. The label rules
    rely on exactly these two class names and on the vendor's
    ``--auto-no-overlap-padding`` variable, nothing else.
*   One constructable stylesheet is appended to each element's
    ``shadowRoot.adoptedStyleSheets`` - the API Lit itself uses for the
    vendor's ``static styles`` - so a Lit re-render never drops it. The
    sheet is shared by all elements of the page.
*   The labels are ``::after`` generated content of the existing buttons
    (``content: attr(aria-label)`` or ``attr(data-ve-label)``). That
    includes Core's ``typo3-backend-contextual-record-edit-trigger``, a
    shadow host whose own shadow root is a single ``<slot>``: the host's
    ``::after`` renders in Chromium (proven by a pixel comparison in
    :file:`Tests/E2E/action-bar-labels-component.spec.js`), so no node is
    added to that button.
*   Only attributes are written: ``data-ve-labels`` on the bar,
    ``data-ve-label``, ``data-ve-label-current`` on buttons,
    ``data-ve-labels-pinned`` on the bar. No vendor click handler is
    intercepted, and the labels have ``pointer-events: none``, so the whole
    bar stays the vendor's drag handle.
*   Since 1.8.0 every button of the bar also carries ``data-ve-balloon``
    (the text balloon, :ref:`usage-text-balloons`, shows in the ``balloon``
    mode only), and in that mode the buttons' ``title`` is set to an empty
    string on every pass - the vendor binds ``title`` to the same label as
    ``aria-label``, and Lit writes it again only when the label changes.
    The balloon itself is one body-level element of ours in the frame
    document's top layer; nothing is added to the bar.
*   1.8.0: the ``caption`` row is reserved as bottom padding of the bar
    (``!important`` over the vendor's inline ``padding-bottom``). Visual
    Editor 1.12 gave the bar an absolutely positioned ``::after`` of its own
    (the pointer bridge to the frame), which 1.6-1.7 used as the caption row.
*   Visual Editor 1.13.2: the vendor moved ``--auto-no-overlap-padding``
    from ``padding-bottom`` to ``margin-bottom`` (and ``margin-top`` on
    ``.action-bar.inside``) and introduced ``frontend.hideContentElement``
    for visible elements. :file:`Frontend/action-bar-labels.js` inspects the
    element's adopted vendor stylesheet and switches ``caption`` mode to fixed
    bottom padding (18 px) and caption offset (4 px) when margin-based
    no-overlap is detected, so bars never stretch twice and ``.inside`` bars
    never shift captions over icons. ``frontend.hideContentElement`` maps to
    the short label ``Hide`` / ``Verbergen``.
*   Visual Editor 1.13.2 drop zones and Spotlight: the vendor replaced 30 px
    hover boxes (``_dragOver`` / ``isDragHovering``) with 2 px line drop zones
    (``isTarget``, ``isDimmed``, ``shift``, ``placeLabel()``,
    ``updatePlacement()``) and keeps ``#spotlightOverlay`` at
    ``z-index: 999999``. The element library's drop controller
    (:file:`components/ve-element-library/drop-target.js` and pure
    :file:`Shared/drop-zone-targeting.js`) feature-detects VE 1.13+ line drop
    zones versus VE <= 1.12 hover boxes, runs coincident-line spreading and
    nearest-in-innermost-area targeting, clamps target pills below fixed/sticky
    site headers, suspends ``#spotlightOverlay`` during drags, neutralizes
    ``isolation: isolate`` traps on ``ve-content-element`` (and on
    ``ve-content-area`` during drags), injects a non-destructive visibility
    stylesheet into VE 1.13+ ``ve-drop-zone`` shadow roots
    (:file:`Frontend/drop-zone-visibility.js`), and places all enhancement
    chrome above ``z-index: 999999``.
*   1.8.0: a shown bar that a fixed or sticky box of the site would cover
    gets an inline ``translate`` (:ref:`usage-action-bar-placement`); the
    vendor's ``top``, ``bottom`` and ``--_ve-action-bar-top`` stay untouched.
*   Should a later Visual Editor render labels of its own (a ``.label``
    element in the bar, or ``veInfo.actionBarLabels``), only the label rules
    are skipped. The base rules are still adopted (one sheet of ours per
    shadow root): ``[hidden]`` buttons stay ``display: none`` and
    ``aria-disabled`` buttons stay dimmed, so a refused or absent *Entries*
    or *Add entry* never looks available (1.6.1; 1.6.0 adopted nothing).

..  _compatibility-not-here:

What lives elsewhere
====================

The element library's server side - the catalog at ``?elementLibrary=1``, the
ranked search at ``?elementLibrarySearch=``, the cached catalog metadata and
the cacheable preview rendering at ``?elPreview=`` - is **not** part of this
extension. It belongs to a catalog provider, because the element inventory,
the demo records and the preview page type are site-specific.
:ref:`developer-catalog` documents the contract a provider has to answer.

..  _compatibility-versions:

Version support
===============

..  list-table::
    :header-rows: 1

    *   -   This extension
        -   TYPO3
        -   PHP
        -   Visual Editor

    *   -   1.8.x (unreleased)
        -   14.3.7+ (tested: 14.3.12)
        -   8.4, 8.5
        -   1.10.2+ (tested: 1.12.0, 1.13.2)

    *   -   1.8.0 - 1.8.1
        -   14.3.7+ (tested: 14.3.12)
        -   8.4, 8.5
        -   1.10.2+ (tested: 1.12.0)

    *   -   1.5.x - 1.7.x
        -   14.3.7+
        -   8.4, 8.5
        -   1.10.2+ (audited: 1.10.4)

    *   -   1.2.x - 1.4.x
        -   14.3.7+
        -   8.4, 8.5
        -   1.10.2+ (audited: 1.10.3)

    *   -   1.0.x, 1.1.x
        -   14.3.7+
        -   8.4+
        -   1.10.2+

    *   -   0.6 - 0.8
        -   14.3+
        -   8.3+
        -   1.8+

Upgrading from 0.8 requires no configuration change. The only externally
visible move is the ``f:render.link`` ViewHelper's PHP namespace, which
templates never reference by class name.

Upgrading from 1.2 requires no configuration change: the two toolbar keys
(:ref:`configuration-toolbar`) default to on, so the toolbar looks as before
until a page TSconfig switches something off.

Upgrading from 1.1 requires no configuration change. The chrome now draws
its colours from the backend (see :ref:`developer-theme`); a site stylesheet
or script that set ``--ve-accent-color`` on the edit frame has no effect any
more, and the ``requestAccent``/``veAccent`` messages were replaced by
``requestTheme``/``veTheme``.

Upgrading from 1.0 requires no configuration change either. Site JavaScript
that read the legacy keys ``elementLibraryLinks`` or ``fieldChooserEnabled``
from ``window.visualEditorEnhancements`` has to read ``editableLinksEnabled``
and ``fieldChooserMode`` instead; both legacy aliases were removed in 1.1.0.
