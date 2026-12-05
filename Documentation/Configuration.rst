:navigation-title: Configuration

..  include:: /Includes.rst.txt
..  _configuration:

=============
Configuration
=============

Three layers, in this order: the install-wide extension flags
(:ref:`installation-enable`), the per-user settings in the backend user setup
module, and page TSconfig. A feature is active only when all three allow it.

..  contents::
    :local:

..  _configuration-user:

Per-user settings
=================

On the *Visual editor* tab of :guilabel:`User settings`:

..  confval-menu::
    :display: table
    :type:
    :default:

    ..  confval:: tx_visualeditor_showLibrary
        :type: boolean
        :default: 1

        Show the element library button on the editing canvas.

    ..  confval:: tx_visualeditor_showContextButtons
        :type: boolean
        :default: 1

        Show the floating buttons on hover - the link buttons and the
        per-output field buttons together. Replaces the pre-0.3
        ``tx_visualeditor_showLinks``, whose stored value is still honored
        until the new toggle is saved once.

    ..  confval:: tx_visualeditor_fieldChooserMode
        :type: string
        :default: tabs

        ``tabs`` (backend-like tabs), ``sections`` (one scrolling list with
        group headings) or ``disabled``. Up to 0.2.x this was the checkbox
        ``tx_visualeditor_showFieldChooser``; an explicitly stored "off" is
        read as ``disabled`` until the select is saved once.

    ..  confval:: tx_visualeditor_panelColumns
        :type: int
        :default: 3

        ``1`` gives a compact list beside one large docked preview, higher
        values a preview grid.

    ..  confval:: tx_visualeditor_inlineRecords
        :type: boolean
        :default: 0

        Edit collection entries (repeatable rows such as feature cards) from
        the action bar and the entries panel. See :ref:`collections`.

    ..  confval:: tx_visualeditor_actionLabels
        :type: string
        :default: balloon

        How the buttons of an element's action bar show their names:
        ``balloon`` (the pointed or focused button's name in a text balloon
        above or below it, since 1.8.0), ``caption`` (the pointed, focused or
        clicked button's name in a reserved row below the icons), ``inline``
        (every name beside its icon) or ``stacked`` (every name under its
        icon). ``icons`` (1.6/1.7) and unknown values mean ``balloon``. See
        :ref:`usage-action-bar-labels`.

    ..  confval:: tx_visualeditor_entriesLayout
        :type: string
        :default: inspector

        Where the entries inspector opens: ``inspector`` (docked at the
        right edge), ``tray`` (at the bottom, full width, rows as a compact
        table - for language frames side by side) or ``anchored`` (under
        the element's action bar, scrolling with it). Unknown values mean
        ``inspector``. See :ref:`usage-entries-layout`.

    ..  confval:: tx_visualeditor_collectionRows
        :type: string
        :default: panel

        Whether entries can also be changed on the page (since 1.7.0):
        ``panel`` (only in the entries panel), ``appender`` (plus an add
        button after the last entry of each collection) or ``rows`` (plus
        a row toolbar on the pointed or focused entry). Works for templates
        that mark their entries with ``f:mark.item``; the entries panel stays
        the keyboard path. Unknown values mean ``panel``. See
        :ref:`usage-entries-on-page`.

..  _configuration-user-install-wide:

Setting a value for a whole group
---------------------------------

To give every member of an editor group a value, including editors who have
logged in before, use Core's User TSconfig ``setup.override``:

..  code-block:: typoscript
    :caption: User TSconfig of the editor group

    setup.override.tx_visualeditor_actionLabels = inline
    setup.override.tx_visualeditor_inlineRecords = 1
    setup.override.tx_visualeditor_entriesLayout = tray
    setup.override.tx_visualeditor_collectionRows = rows

Core merges ``setup.override.*`` into the user's stored settings on every
backend request, and this extension reads those stored settings. The value
wins over the user's own choice: :guilabel:`User settings` shows an
overridden field read-only. Every setting that is not overridden stays the
user's choice.

``setup.default.*`` does **not** do this. Core applies it only while a
user's stored settings are empty - a user who has never logged in, or who
reset their settings. For everyone else Core fills a missing setting with
its default from the field definition (``0``, ``caption``, ``inspector``,
``panel`` above), so a ``setup.default`` line added later never reaches them.
1.6.0 documented ``setup.default`` here; that recipe did not work for
existing users. The behaviour is pinned by
:file:`Tests/Functional/Service/UserSettingsOverrideTest.php`.

..  _configuration-collections:

Collection entries
==================

The page TSconfig of collection editing lives under
``tx_visualeditorenhancements.inlineRecords``; the full block and every
refusal reason are in :ref:`collections-configuration`. The keys whose
defaults changed or that are new in 1.7.0:

..  confval-menu::
    :name: configuration-collections-tsconfig
    :display: table
    :type:
    :default:

    ..  confval:: inlineRecords.firstVersion
        :name: inline-records-first-version
        :type: boolean
        :default: 1

        Allow an add, move or remove that creates the element's first
        workspace draft through Core's auto-versioning, under the narrowed
        live-row invariant (:ref:`collections-workspace`). Core renumbers the
        live entries' ``sorting`` (same order) and stamps their ``tstamp``.
        ``0`` restores the refusal of 1.6 (reason ``firstVersion``). The
        default changed from ``0`` to ``1`` in 1.7.0.

    ..  confval:: inlineRecords.duplicate
        :name: inline-records-duplicate
        :type: boolean
        :default: 1

        Offer *Duplicate* for leaf entries (:ref:`collections-duplicate`).
        ``0`` refuses it with ``controls``. New in 1.7.0.

    ..  confval:: inlineRecords.cascade.enabled
        :name: inline-records-cascade-enabled
        :type: boolean
        :default: 1

        Offer *Remove* for entries with nested entries or media when every
        record Core deletes with them passes the editor's checks
        (:ref:`collections-cascade`). ``0`` refuses every such entry
        (``cascade`` / ``disabled``), as 1.6 did. New in 1.7.0.

    ..  confval:: inlineRecords.cascade.maxDepth
        :name: inline-records-cascade-max-depth
        :type: integer
        :default: 3

        Nested levels below the entry a removal may reach; deeper structures
        are refused (``cascade`` / ``depth``). New in 1.7.0.

    ..  confval:: inlineRecords.cascade.maxRecords
        :name: inline-records-cascade-max-records
        :type: integer
        :default: 50

        Nested records and file references one removal may take along; more
        are refused (``cascade`` / ``records``). New in 1.7.0.

..  _configuration-field-chooser:

Field chooser
=============

..  code-block:: typoscript
    :caption: Page TSconfig

    tx_visualeditorenhancements.fieldChooser {
      # Master switch for this page tree (default: 1)
      enabled = 1

      tables {
        # tt_content is enabled by default with auto-detected fields
        tt_content {
          enabled = 1

          # "*" (default) auto-detects, or give an explicit comma list
          fields = *

          # Always subtracted, from auto-detected and explicit lists alike
          excludeFields = layout

          # Per record type (CType), wins over the table-level "fields"
          types {
            textmedia {
              fields = frame_class, space_before_class
            }
          }
        }

        # Every other table is off unless enabled here - except Content
        # Blocks tables, which are auto-enabled like tt_content
        tx_news_domain_model_news {
          enabled = 1
        }
      }
    }

..  _configuration-auto-detection:

What ``fields = *`` picks up
----------------------------

Included, from the record type's own schema:

*   static single-value selects (``renderType = selectSingle``, no
    ``foreign_table``, not ``multiple``, ``maxitems`` at most 1),
*   category fields (``type = category``),
*   link fields (``type = link``),
*   single checkboxes (``type = check`` with at most one item),
*   color fields (``type = color``) without opacity.

Excluded: the record-type field (for example ``CType``), ``colPos``,
``sorting`` and the table's ``sortby`` field, the language,
``transOrigPointerField`` and translation-source fields, the ``hidden`` and
``editlock`` fields, ``readOnly`` fields, and relation selects.

On top of that, the chooser offers what the backend edit form offers for the
same record, because it is built by the same FormEngine data providers:

*   a field the form hides is not offered: ``TCEFORM.<table>.<field>.disabled``,
    a failing ``displayCond``, a field missing from the record type's
    ``showitem``, a select or category field without any selectable item,
    ``readOnly`` (also via ``TCEFORM.<table>.<field>.config.readOnly``), and on
    translated records ``l10n_mode = exclude`` and
    ``l10n_display = defaultAsReadonly``;
*   labels and items are the form's: ``TCEFORM`` ``label``, ``keepItems``,
    ``addItems``, ``removeItems``, ``altLabels``, ``itemsProcFunc``,
    ``itemsProcessors``, ``authMode``, and the "invalid value" item for a
    stored value that is no longer among the items;
*   category fields show the backend category tree: default-language and
    all-languages categories only (never their translations), limited by
    ``treeConfig.startingPoints`` (TCA, ``TCEFORM`` or site settings), the
    field's ``foreign_table_where`` and the user's category mounts. The
    titles are shown in the language of the record being edited - its
    translation, else the site language's fallback chain, else the default
    title - and siblings are sorted by the title shown.

The Visual Editor's own per-field permission checks apply as well.

..  _configuration-content-blocks:

Content Blocks tables
---------------------

Collection child tables (``accordion_items``) and custom record types are
auto-enabled with the same defaults as ``tt_content``. Detection uses the
Content Blocks table registry when ``friendsoftypo3/content-blocks`` is
installed, and otherwise falls back to scanning the TCA for the collection
child convention (a ``foreign_table_parent_uid`` column). ``tt_content``,
``pages`` and the core system tables (``sys_*``, ``be_*``, ``fe_*``,
``tx_visualeditor*``) are never auto-enabled this way.

Explicit TSconfig always wins, so a single table can opt out again:

..  code-block:: typoscript

    tx_visualeditorenhancements.fieldChooser.tables.accordion_items.enabled = 0

..  _configuration-element-library:

Element library
===============

The panel itself has no TSconfig. Its column count comes from the per-user
:confval:`tx_visualeditor_panelColumns` setting, and everything it shows -
elements, keywords, preview URLs, the search ranking - comes from the catalog
provider (:ref:`developer-catalog`).

The "add from library" button on an element's action bar appears only when the
Visual Editor reports ``veInfo.allowNewContent`` for the current page and
language, so language and permission rules are the editor's, not this
extension's.

..  _configuration-wizard:

New content element wizard
==========================

Parameters can be added to the URL of the wizard the Visual Editor opens from
a content area's or element's "+" button, through the extension point upstream
added in 1.10.0:

..  code-block:: typoscript
    :caption: Page TSconfig

    tx_visualeditorenhancements.newContentWizard.parameters {
      defVals.tt_content.header_layout = 2
    }

The Visual Editor's own placeholders (``__COL_POS__``, ``__UID_PID__``,
``__TX_CONTAINER_PARENT__``) and its ``returnUrl`` are preserved unless a key
of the same name is set here. Without this TSconfig nothing changes.

..  _configuration-toolbar:

Module toolbar
==============

The Visual Editor has no setting for the controls in the toolbar of
:guilabel:`Web > Edit`: the autosave toggle appears whenever EXT:workspaces is
installed, the *single language / multi language* view switch whenever the
page has translations. Both can be taken out with the page TSconfig of the
edited page:

..  code-block:: typoscript
    :caption: Page TSconfig

    tx_visualeditorenhancements.toolbar {
      # The "single language / multi language" view switch (default: 1)
      viewModeSelector = 0

      # The autosave toggle (default: 1)
      autoSave = 0
    }

``viewModeSelector = 0`` removes the switch and keeps the module in its
single-language view - also for a user who had switched to the multi-language
view before, so nobody is left in a view they can no longer leave.

``autoSave = 0`` removes the toggle, and with it every automatic save: the
Visual Editor saves on its own only through that toggle, which defaults to on
inside a workspace. Changes are then written by the :guilabel:`Save` button
alone.

Both keys default to on, and a TSconfig condition keeps a control for some
users:

..  code-block:: typoscript

    tx_visualeditorenhancements.toolbar.autoSave = 0
    [backend.user.isAdmin]
      tx_visualeditorenhancements.toolbar.autoSave = 1
    [END]

..  _configuration-previews:

Previews
========

Element library previews are ordinary frontend requests rendered in an iframe.
Two properties matter and are the catalog provider's responsibility:

*   They must be cacheable, so a preview is rendered once and then served from
    the standard TYPO3 page cache. In an edit session two things otherwise
    force a re-render on every open: an open admin panel (which sets the
    frontend preview aspect) and a workspace context (which never reads the
    live page cache). A provider therefore disables the admin panel and pins
    the rendering to the live workspace for its preview requests.
*   They must be signed, so a preview URL cannot be pointed at an arbitrary
    record. A ``cHash`` over the preview parameters does that.

A normal :guilabel:`Flush caches` clears them, because they carry the usual
``pages_*`` / ``tt_content_*`` cache tags.

The panel additionally hides the admin panel inside the iframe with an
injected stylesheet, as a second line of defence for providers that do not
switch it off server-side.
