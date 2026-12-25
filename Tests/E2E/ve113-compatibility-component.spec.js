import {readFile, readdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {expect, test} from '@playwright/test';
import {actionBarHarness, collectionField, element} from './support/action-bar-harness.js';
import {expectBalloon, expectNoBalloonFor} from './support/balloons.js';

/**
 * Visual Editor 1.13.2 compatibility and UX regression component suite.
 * Runs in real Chromium against this extension's real modules and stylesheets
 * without a TYPO3 backend, deterministic whether the installed vendor package
 * is Visual Editor 1.12.x or 1.13.x.
 */

const root = new URL('../../', import.meta.url);
const resources = new URL('Resources/Public/JavaScript/', root);
const contrib = new URL('vendor/typo3/cms-core/Resources/Public/JavaScript/Contrib/', root);
const coreJs = new URL('vendor/typo3/cms-core/Resources/Public/JavaScript/', root);
const backendJs = new URL('vendor/typo3/cms-backend/Resources/Public/JavaScript/', root);
const vendor = new URL('vendor/friendsoftypo3/visual-editor/Resources/Public/JavaScript/', root);

async function ve113Fixture(page, {catalog = null, stickyHeader = true, withSpotlight = true, extraCss = '', stubReload = true, realMessaging = false, entryUrl = 'https://ve113.test/', slowResourcePromise = null, waitUntil = 'load'} = {}) {
  const imports = {
    'lit': '/contrib/lit/index.js',
    'lit/': '/contrib/lit/',
    'lit-element/': '/contrib/lit-element/',
    'lit-html': '/contrib/lit-html/lit-html.js',
    'lit-html/': '/contrib/lit-html/',
    '@lit/reactive-element': '/contrib/@lit/reactive-element/reactive-element.js',
    '@lit/reactive-element/': '/contrib/@lit/reactive-element/',
    '@typo3/core/': '/corejs/',
    '@typo3/backend/element/': '/backendjs/element/',
    '@typo3/backend/enum/': '/backendjs/enum/',
    '@typo3/backend/utility/': '/backendjs/utility/',
    '@typo3/backend/severity.js': '/backendjs/severity.js',
    '@typo3/backend/event/form-engine-link-browser-set-link-event.js': '/stub/link-browser-event.js',
    '@typo3/backend/modal.js': '/stub/modal.js',
    '@typo3/backend/notification.js': '/stub/notification.js',
    '@typo3/backend/storage/persistent.js': '/stub/persistent.js',
    '@typo3/backend/storage/module-state-storage.js': '/stub/module-state-storage.js',
    '~labels/backend.alt_doc': '/stub/labels.js',
    '@ckeditor/ckeditor5-ui': '/stub/ckeditor-ui.js',
    '@webconsulting/visual-editor-enhancements/': '/extension/',
  };
  for (const path of await readdir(vendor, {recursive: true})) {
    if (path.endsWith('.js')) {
      imports['@typo3/visual-editor/' + path.slice(0, -3)] = '/vendor/' + path;
    }
  }
  if (!realMessaging) {
    imports['@typo3/visual-editor/Shared/iframe-messaging'] = '/stub/messaging.js';
  }
  imports['@typo3/visual-editor/Backend/use-data-handler'] = '/stub/use-data-handler.js';
  for (const path of await readdir(resources, {recursive: true})) {
    if (path.endsWith('.js')) {
      imports['@webconsulting/visual-editor-enhancements/' + path] = '/extension/' + path + '?v=ve113';
    }
  }

  const defaultCatalog = catalog ?? {
    categories: ['Content', 'Media'],
    elements: [
      {
        cType: 'hero_teaser',
        title: 'Hero Teaser',
        group: 'Content',
        demoUid: 42,
        description: 'Full-width hero banner with headline and CTA.',
        keywords: ['hero', 'banner'],
        previewUrl: '/preview/hero',
        iconUrl: '',
      },
      {
        cType: 'text_block',
        title: 'Text Block',
        group: 'Content',
        demoUid: 0,
        description: 'Plain rich-text section.',
        keywords: ['text'],
        previewUrl: '/preview/text',
        iconUrl: '',
      },
    ],
  };

  const stubs = {
    '/stub/messaging.js': `
      window.__sent = [];
      export const onMessage = () => () => {};
      export const onMessageDebounced = () => () => {};
      export const stopListeningMessages = () => {};
      export const sendMessage = (command, detail) => { window.__sent.push({command, detail}); };
    `,
    '/stub/use-data-handler.js': `
      window.__dataHandlerCalls = [];
      window.__dataHandlerResult = true;
      window.__dataHandlerHook = null;
      export async function useDataHandler(data, cmd) {
        window.__dataHandlerCalls.push({data, cmd});
        if (typeof window.__dataHandlerHook === 'function') {
          return await window.__dataHandlerHook(data, cmd);
        }
        return window.__dataHandlerResult;
      }
    `,
    '/stub/modal.js': 'export const Positions = {sheet: "sheet"}; export const Sizes = {expand: "expand"}; export const Types = {iframe: "iframe"}; export default {advanced() {}, confirm() {}};',
    '/stub/notification.js': 'window.__notifications = []; export default {success(title, message) { window.__notifications.push({level: "success", title, message}); }, warning(title, message) { window.__notifications.push({level: "warning", title, message}); }, error(title, message) { window.__notifications.push({level: "error", title, message}); }};',
    '/stub/link-browser-event.js': 'export class FormEngineLinkBrowserSetLinkEvent extends Event { static eventName = "typo3:formengine:linkbrowser:set-link"; }',
    '/stub/persistent.js': 'export default {isset: () => false, get: () => null};',
    '/stub/module-state-storage.js': 'export const ModuleStateStorage = {update() {}};',
    '/stub/labels.js': 'export default {get: (key) => key};',
    '/stub/ckeditor-ui.js': 'export class BalloonPanelView {} export class ToolbarView {} export const normalizeToolbarConfig = (config) => ({items: [], ...(config || {})});',
  };

  await page.route('https://ve113.test/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.has('elementLibrary')) {
      await route.fulfill({json: defaultCatalog});
      return;
    }
    if (url.pathname === '/backend-shell-save') {
      await route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html>
        <html lang="en">
        <head>
          <meta charset="utf-8">
          <script type="importmap">${JSON.stringify({imports})}</script>
          <script>
            window.veInfo = {languageId: 0, allowedOrigins: ['https://ve113.test']};
            window.TYPO3 = {
              Backend: {consumerScope: {attach() {}, detach() {}}},
              lang: {
                save: 'Save',
                'save.change': 'Save 1 change',
                'save.changes': 'Save {0} changes',
                'save.fixInvalidField': 'Fix 1 invalid field',
                'save.fixInvalidFields': 'Fix {0} invalid fields',
                saving: 'Saving…',
                'save.succeeded.change': 'Saved 1 change',
                'save.succeeded.changes': 'Saved {0} changes',
              },
              settings: {ajaxUrls: {visual_editor_save: '/save'}},
            };
          </script>
          <style>
            body { margin: 0; display: grid; grid-template-rows: auto 1fr; height: 100vh; }
            .toolbar { display: flex; gap: 8px; padding: 8px; background: #eee; }
            .frames { display: grid; grid-template-columns: 1fr 1fr; height: 100%; }
            iframe { width: 100%; height: 100%; border: 0; }
          </style>
        </head>
        <body>
          <div class="toolbar">
            <ve-backend-save-button></ve-backend-save-button>
            <ve-auto-save-toggle workspace="0" isWorkspaceInstalled="0">Autosave</ve-auto-save-toggle>
          </div>
          <div class="frames">
            <iframe id="lang-en" class="visual-editor-iframe" data-language-id="0" src="https://ve113.test/frame?lang=en"></iframe>
            <iframe id="lang-de" class="visual-editor-iframe" data-language-id="1" src="https://ve113.test/frame?lang=de"></iframe>
          </div>
          <script type="module">
            import '@typo3/visual-editor/Backend/components/ve-backend-save-button';
            import '@typo3/visual-editor/Backend/components/ve-auto-save-toggle';
            import '@webconsulting/visual-editor-enhancements/Backend/index.js';
            window.__backendReady = true;
          </script>
        </body>
        </html>`,
      });
      return;
    }
    if (url.pathname === '/backend-shell') {
      await route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html>
        <html lang="en">
        <head><meta charset="utf-8"><script>window.TYPO3 = {Backend: {consumerScope: {attach() {}, detach() {}}}};</script><style>
          body { margin: 0; display: grid; grid-template-columns: 1fr 1fr; height: 100vh; }
          iframe { width: 100%; height: 100%; border: 0; }
        </style></head>
        <body>
          <iframe id="lang-en" src="https://ve113.test/frame?lang=en"></iframe>
          <iframe id="lang-de" src="https://ve113.test/frame?lang=de"></iframe>
        </body>
        </html>`,
      });
      return;
    }
    if (url.pathname === '/slow-resource.svg' && slowResourcePromise) {
      await slowResourcePromise;
      await route.fulfill({
        status: 200,
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"></svg>',
      });
      return;
    }
    if (url.pathname.startsWith('/preview/')) {
      await route.fulfill({contentType: 'text/html', body: '<!doctype html><html><body style="margin:0;padding:24px;height:200px;background:#eef"><h3>Preview</h3></body></html>'});
      return;
    }
    if (url.pathname === '/css/editable-overrides.css') {
      await route.fulfill({contentType: 'text/css', body: await readFile(fileURLToPath(new URL('Resources/Public/Css/editable-overrides.css', root)), 'utf8')});
      return;
    }
    if (stubs[url.pathname]) {
      await route.fulfill({contentType: 'text/javascript', body: stubs[url.pathname]});
      return;
    }
    for (const [prefix, base] of [['/extension/', resources], ['/contrib/', contrib], ['/corejs/', coreJs], ['/backendjs/', backendJs], ['/vendor/', vendor]]) {
      if (url.pathname.startsWith(prefix)) {
        await route.fulfill({contentType: 'text/javascript', body: await readFile(fileURLToPath(new URL(url.pathname.slice(prefix.length), base)), 'utf8')});
        return;
      }
    }
    await route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html>
      <html lang="en">
      <head>
        <meta charset="utf-8">
        <script type="importmap">${JSON.stringify({imports})}</script>
        <script>
          window.visualEditorEnhancements = {
            elementLibraryEnabled: true,
            elementLibraryColumns: 3,
            fieldChooserMode: 'tabs',
            fieldChooserTables: ['tt_content'],
            inlineRecordsEnabled: true,
            contextButtonsEnabled: true,
            editableLinksEnabled: true,
            actionLabelMode: 'caption',
            entriesLayout: 'inspector',
            collectionRows: 'rows',
            workspaceId: 0,
            colorScheme: 'light',
            contentAddedFeedback: {title: 'Content added', message: 'Added'},
          };
          window.veInfo = {
            token: 'test-token',
            allowNewContent: true,
            languageId: ${url.searchParams.get('lang') === 'de' ? 1 : 0},
            allowedOrigins: ['https://ve113.test'],
            editContentUrl: '/edit/__TABLE__/__UID__',
          };
          window.TYPO3 = {
            lang: {
              'frontend.editContentElement': 'Edit content element',
              'frontend.showContentElement': 'Show content element',
              'frontend.hideContentElement': 'Hide content element',
              'frontend.deleteContentElement': 'Delete content element',
              'frontend.addContentElementButton': 'Add content element',
              'frontend.actionBar.short.edit': 'Edit',
              'frontend.actionBar.short.show': 'Show',
              'frontend.actionBar.short.hide': 'Hide',
              'frontend.actionBar.short.delete': 'Delete',
              'frontend.actionBar.short.add': 'Add',
              'frontend.library.title': 'Add content',
              'frontend.library.search': 'Search elements …',
              'frontend.library.open': 'Add content from library',
              'frontend.library.close': 'Close',
              'frontend.library.closePreview': 'Close preview',
              'frontend.library.preview': 'Preview',
              'frontend.library.dragHint': 'Drag onto the page',
              'frontend.library.dropBlocked.title': 'Cannot add content',
              'frontend.library.dropBlocked.invalid': 'Fix invalid fields before adding a new element.',
              'frontend.library.dropBlocked.saving': 'A save is already in progress. Wait until it finishes, then drop the element again.',
              'frontend.library.confirmSaveAndAdd.title': 'Save changes and add content?',
              'frontend.library.confirmSaveAndAdd.message': 'Adding this element reloads the page.',
              'frontend.library.confirmSaveAndAdd.confirm': 'Save and add',
              'frontend.inlineRecords.cancel': 'Cancel',
            },
            settings: {ajaxUrls: {visual_editor_save: '/save'}},
          };
        </script>
        <link rel="stylesheet" href="/css/editable-overrides.css">
        <style>
          :root {
            --ve-accent: #5432fe;
            --ve-halo: #ffffff;
            --_ve-ring-light: rgba(255, 255, 255, 0.7);
            --ve-button-bg: #f7f7f8;
            --ve-button-color: #181718;
            --ve-button-hover-bg: #e5e4e7;
            --ve-button-border-color: #afadb8;
            --ve-button-radius: 3px;
          }
          body { margin: 0; font: 16px/1.5 system-ui, sans-serif; min-height: 2200px; }
          .site-header {
            position: fixed; top: 0; left: 0; right: 0; height: 70px; z-index: 70;
            background: #1b2230; color: #fff; display: flex; align-items: center; padding: 0 24px;
          }
          .site-main {
            position: relative;
            padding-top: ${stickyHeader ? '70px' : '0px'};
            isolation: isolate;
          }
          .section {
            position: relative;
            isolation: isolate;
            min-height: 180px;
            padding: 24px;
            background: #ffffff;
            border-bottom: 1px solid #d4d4d8;
          }
          .section--dark {
            background: #18181b;
            color: #f4f4f5;
          }
          .embedded-video {
            width: 300px; height: 80px; border: 1px solid #ccc;
          }
          #spotlightOverlay {
            position: fixed; inset: 0; z-index: 999999; opacity: 1; pointer-events: auto;
            background: rgba(0, 0, 0, 0.5);
          }
          ${extraCss}
        </style>
      </head>
      <body>
        ${stickyHeader ? '<header class="site-header">Fixed Site Header (70px)</header>' : ''}
        <ve-content-area class="site-main" target="1" colPos="0" columnName="Main">
          <ve-content-element class="section" id="tt_content:10" table="tt_content" uid="10" pid="1" colPos="0" CType="text" elementName="Hero Section" canModifyRecord>
            <h2>Hero Section</h2>
            <iframe class="embedded-video" srcdoc="<p>Embedded iframe</p>"></iframe>
          </ve-content-element>
          <ve-content-element class="section section--dark" id="tt_content:11" table="tt_content" uid="11" pid="1" colPos="0" CType="container" elementName="Two Columns" canModifyRecord>
            <ve-content-area class="inner-col" target="1" colPos="201" tx_container_parent="11" columnName="Left Column" style="display:block;min-height:80px;position:relative;">
            </ve-content-area>
          </ve-content-element>
          <ve-content-element class="section" id="tt_content:12" table="tt_content" uid="12" pid="1" colPos="0" CType="text" elementName="Footer Section" canModifyRecord>
            <h2>Footer Section</h2>
          </ve-content-element>
        </ve-content-area>
        ${withSpotlight ? '<svg id="spotlightOverlay" class="spotlight-overlay-svg spotlight-overlay-svg--active"></svg>' : ''}
        <script type="module">
          import {css, html, LitElement} from 'lit';
          import {dragInProgressStore} from '@typo3/visual-editor/Frontend/stores/drag-store';
          import {dataHandlerStore} from '@typo3/visual-editor/Frontend/stores/data-handler-store';
          ${realMessaging ? "import {initializeSaveHandling} from '@typo3/visual-editor/Frontend/initialize-save-handling';" : ''}
          import {installActionBarPlacement} from '@webconsulting/visual-editor-enhancements/Frontend/action-bar-placement.js';
          import {installDropZoneVisibility} from '@webconsulting/visual-editor-enhancements/Frontend/drop-zone-visibility.js';
          import {installActionBarLabels} from '@webconsulting/visual-editor-enhancements/Frontend/action-bar-labels.js';
          import {getElementLibrary} from '@webconsulting/visual-editor-enhancements/Frontend/components/ve-element-library.js';
          import {setFrameReloader} from '@webconsulting/visual-editor-enhancements/Frontend/components/ve-element-library/drop-target.js';
          import '@webconsulting/visual-editor-enhancements/Frontend/components/ve-element-library-button.js';

          window.__reloads = 0;
          if (${stubReload ? 'true' : 'false'}) {
            setFrameReloader(() => { window.__reloads++; });
          }

          const NO_SHIFT = Object.freeze({group: null, top: 0, left: 0, right: 0});

          // Faithful Visual Editor 1.13.2 line-based <ve-drop-zone> (no _dragOver / isDragHovering).
          class Ve113DropZone extends LitElement {
            static properties = {
              table: {type: String},
              target: {type: Number},
              colPos: {type: Number},
              columnName: {type: String},
              tx_container_parent: {type: Number},
              show: {type: Boolean, state: true},
              isTarget: {type: Boolean, state: true},
              isDimmed: {type: Boolean, state: true},
              placement: {type: Object, state: true},
              shift: {type: Object, state: true},
            };
            constructor() {
              super();
              this.table = 'tt_content';
              this.target = 0;
              this.colPos = 0;
              this.columnName = '';
              this.tx_container_parent = 0;
              this.show = false;
              this.isTarget = false;
              this.isDimmed = false;
              this.placement = null;
              this.shift = NO_SHIFT;
              this._onDrag = () => {
                this.show = this.shouldShow(dragInProgressStore.value);
                if (!this.show) {
                  this.isTarget = false;
                  this.isDimmed = false;
                }
                this.updatePlacement();
              };
            }
            // Mirrors upstream VE 1.13.2 VeDropZone.shouldShow(): never shows
            // an element's own trailing zone or the zone immediately before it.
            shouldShow(dragData) {
              if (!dragData || dragData.table !== this.table) {
                return false;
              }
              const host = this.getRootNode().host;
              if (!host) {
                return false;
              }
              if (host.localName === 've-content-area') {
                const first = [...host.children].find((child) => child.localName === 've-content-element');
                if (first && Number(first.uid) === Number(dragData.uid)) {
                  return false;
                }
                return true;
              }
              if (host.localName === 've-content-element') {
                if (Number(host.uid) === Number(dragData.uid)) {
                  return false;
                }
                const next = host.nextElementSibling;
                if (next?.localName === 've-content-element' && Number(next.uid) === Number(dragData.uid)) {
                  return false;
                }
                return true;
              }
              return true;
            }
            connectedCallback() {
              super.connectedCallback();
              dragInProgressStore.addEventListener('change', this._onDrag);
            }
            disconnectedCallback() {
              dragInProgressStore.removeEventListener('change', this._onDrag);
              super.disconnectedCallback();
            }
            get contentArea() {
              const host = this.getRootNode().host;
              return host.localName === 've-content-area' ? host : host.parentElement;
            }
            getLineRect() {
              return this.shadowRoot?.querySelector('.dropArea')?.getBoundingClientRect() ?? null;
            }
            getHorizontalLine() {
              if (!this.show || this.placement?.shape !== 'horizontal') { return null; }
              const host = this.getRootNode().host;
              const rect = host.getBoundingClientRect();
              const left = rect.left + host.clientLeft + this.placement.left;
              return {y: rect.top + host.clientTop + this.placement.top, left, right: left + this.placement.width};
            }
            updatePlacement() {
              if (!this.show) { return; }
              const host = this.getRootNode().host;
              const hostRect = host.getBoundingClientRect();
              if (host.localName === 've-content-area') {
                const first = [...host.children].find((child) => child.localName === 've-content-element');
                if (!first) {
                  this.placement = {shape: 'box', left: 0, top: 0, width: hostRect.width, height: Math.max(hostRect.height, 40)};
                } else {
                  const firstRect = first.getBoundingClientRect();
                  this.placement = {shape: 'horizontal', left: firstRect.left - hostRect.left, top: firstRect.top - hostRect.top, width: firstRect.width};
                }
              } else {
                this.placement = {shape: 'horizontal', left: 0, top: hostRect.height, width: hostRect.width};
              }
            }
            placeLabel() {
              const label = this.shadowRoot?.querySelector('.label');
              const line = this.getLineRect();
              if (!label || !line) { return; }
              const screen = {width: document.documentElement.clientWidth, height: document.documentElement.clientHeight};
              const x = Math.min(Math.max((Math.max(line.left, 0) + Math.min(line.right, screen.width)) / 2, 8 + label.offsetWidth / 2), screen.width - 8 - label.offsetWidth / 2);
              const y = Math.min(Math.max((Math.max(line.top, 0) + Math.min(line.bottom, screen.height)) / 2, 8 + label.offsetHeight / 2), screen.height - 8 - label.offsetHeight / 2);
              label.style.left = (x - line.left) + 'px';
              label.style.top = (y - line.top) + 'px';
            }
            updated(changed) {
              if (this.isTarget && (changed.has('isTarget') || changed.has('placement') || changed.has('shift'))) {
                this.placeLabel();
              }
            }
            render() {
              const p = this.placement;
              const shape = p?.shape ?? 'horizontal';
              const left = shape === 'horizontal' && p ? p.left + (this.shift?.left ?? 0) : p?.left ?? 0;
              const top = shape === 'horizontal' && p ? p.top + (this.shift?.top ?? 0) : p?.top ?? 0;
              const width = shape === 'horizontal' && p ? p.width - (this.shift?.left ?? 0) - (this.shift?.right ?? 0) : p?.width;
              const height = p?.height;
              const cls = ['dropArea', this.show ? 'visible' : '', this.isTarget ? 'isTarget' : '', this.isDimmed ? 'dimmed' : '', shape].filter(Boolean).join(' ');
              const style = [
                'left:' + left + 'px',
                'top:' + top + 'px',
                width !== undefined ? 'width:' + width + 'px' : '',
                height !== undefined ? 'height:' + height + 'px' : '',
              ].filter(Boolean).join(';');
              return html\`<div class="\${cls}" style="\${style}">\${this.isTarget ? html\`<span class="label">Insert in \${this.columnName || this.colPos}</span>\` : ''}</div>\`;
            }
            static styles = css\`
              :host { display: contents; }
              .dropArea {
                --_thickness: 2px;
                display: none;
                position: absolute;
                z-index: 10000;
                pointer-events: none;
                box-sizing: border-box;
                opacity: 0.8;
              }
              .dropArea.visible { display: block; }
              .dropArea.horizontal { height: var(--_thickness); translate: 0 -50%; background: var(--ve-accent); }
              .dropArea.box { min-height: 24px; border: 2px dashed var(--ve-accent); }
              .dropArea.dimmed { opacity: 0.35; }
              .dropArea.isTarget { --_thickness: 4px; z-index: 10001; opacity: 1; }
              .label {
                position: absolute; left: 50%; top: 50%; translate: -50% -50%;
                padding: 3px 10px; border-radius: 999px; white-space: nowrap;
                background: var(--ve-accent); color: var(--ve-halo); font-size: 13px; line-height: 1.2;
              }
            \`;
          }

          class Ve113ContentArea extends LitElement {
            static properties = {target: {type: Number}, colPos: {type: Number}, columnName: {type: String}, tx_container_parent: {type: Number}};
            render() {
              return html\`
                <ve-drop-zone table="tt_content" .target=\${this.target} .colPos=\${this.colPos} .columnName=\${this.columnName} .tx_container_parent=\${this.tx_container_parent || 0}></ve-drop-zone>
                <slot></slot>
              \`;
            }
            static styles = css\`:host { display: block; position: relative; }\`;
          }

          class Ve113ContentElement extends LitElement {
            static properties = {table: {type: String}, uid: {type: Number}, colPos: {type: Number}, elementName: {type: String}, tx_container_parent: {type: Number}};
            render() {
              return html\`
                <div class="action-bar hovered">
                  <button type="button" class="button" aria-label="Edit content element" title="Edit content element">E</button>
                  <button type="button" class="button" aria-label="Hide content element" title="Hide content element">H</button>
                </div>
                <slot></slot>
                <ve-drop-zone table="tt_content" .target=\${-this.uid} .colPos=\${this.colPos} .columnName=\${this.parentElement?.getAttribute('columnName') || ''} .tx_container_parent=\${this.tx_container_parent || 0}></ve-drop-zone>
              \`;
            }
            // Mirrors VE 1.13.2 margin-based --auto-no-overlap-padding on .action-bar and .action-bar.inside
            static styles = css\`
              :host { display: block; position: relative; }
              .action-bar {
                position: absolute; bottom: 100%; left: 0; display: flex; gap: 2px;
                padding: 3px 4px 4px;
                margin-bottom: var(--auto-no-overlap-padding, 0px);
                background: var(--ve-button-bg); color: var(--ve-button-color);
              }
              .action-bar.inside {
                top: 0; bottom: auto;
                margin: var(--auto-no-overlap-padding, 0px) 0 0;
              }
              .button { display: inline-flex; padding: 2px 6px; }
            \`;
          }

          customElements.define('ve-drop-zone', Ve113DropZone);
          customElements.define('ve-content-area', Ve113ContentArea);
          customElements.define('ve-content-element', Ve113ContentElement);

          ${realMessaging ? 'initializeSaveHandling();' : ''}
          installActionBarPlacement(document);
          installDropZoneVisibility(document);
          for (const el of document.querySelectorAll('ve-content-element')) {
            await el.updateComplete;
            installActionBarLabels(el);
          }

          const fab = document.createElement('ve-element-library-button');
          document.body.appendChild(fab);

          window.__ve113 = {dragInProgressStore, dataHandlerStore, getElementLibrary, installActionBarLabels};
          window.__ready = true;
        </script>
        ${slowResourcePromise && url.searchParams.get('lang') === 'en' ? '<img src="https://ve113.test/slow-resource.svg" alt="">' : ''}
      </body>
      </html>`,
    });
  });

  await page.goto(entryUrl, {waitUntil});
  if (entryUrl === 'https://ve113.test/') {
    await page.waitForFunction(() => window.__ready === true);
  }
}

test('VE 1.13 drop zones: visibility stylesheet, isolation neutralization, sticky-header label clamping, and spotlight suspension', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 900});
  await ve113Fixture(page, {stickyHeader: true, withSpotlight: true});

  // At rest: ve-content-element neutralizes isolation: isolate, ve-content-area keeps its own isolation.
  const rest = await page.evaluate(() => {
    const area = document.querySelector('ve-content-area.site-main');
    const el = document.querySelector('ve-content-element[uid="10"]');
    const spotlight = document.getElementById('spotlightOverlay');
    return {
      elIsolation: getComputedStyle(el).isolation,
      areaIsolation: getComputedStyle(area).isolation,
      spotlightOpacity: getComputedStyle(spotlight).opacity,
      spotlightPE: getComputedStyle(spotlight).pointerEvents,
    };
  });
  expect(rest).toEqual({
    elIsolation: 'auto',
    areaIsolation: 'isolate',
    spotlightOpacity: '1',
    spotlightPE: 'auto',
  });

  // Start a native VE drag of element 12 (Footer Section) so topZone (before
  // uid 10) and afterFirstZone (after uid 10) are valid drop targets while the
  // zones immediately adjacent to uid 12 stay hidden (matching VE 1.13.2).
  const dragMetrics = await page.evaluate(async () => {
    const {dragInProgressStore} = window.__ve113;
    const area = document.querySelector('ve-content-area.site-main');
    const first = document.querySelector('ve-content-element[uid="10"]');
    const second = document.querySelector('ve-content-element[uid="11"]');
    const dragged = document.querySelector('ve-content-element[uid="12"]');
    dragged.classList.add('ve-dragged');
    dragInProgressStore.value = {table: 'tt_content', uid: 12, CType: 'text'};

    const topZone = area.shadowRoot.querySelector('ve-drop-zone');
    const afterFirstZone = first.shadowRoot.querySelector('ve-drop-zone');
    const afterSecondZone = second.shadowRoot.querySelector('ve-drop-zone');
    const afterDraggedZone = dragged.shadowRoot.querySelector('ve-drop-zone');
    await Promise.all([
      topZone.updateComplete,
      afterFirstZone.updateComplete,
      afterSecondZone.updateComplete,
      afterDraggedZone.updateComplete,
    ]);
    topZone.isTarget = true;
    await topZone.updateComplete;
    topZone.placeLabel();

    const inactiveArea = afterFirstZone.shadowRoot.querySelector('.dropArea');
    const targetArea = topZone.shadowRoot.querySelector('.dropArea');
    const labelRect = topZone.shadowRoot.querySelector('.label').getBoundingClientRect();
    const spotlight = document.getElementById('spotlightOverlay');
    return {
      topZoneShow: topZone.show,
      afterFirstShow: afterFirstZone.show,
      afterSecondShow: afterSecondZone.show,
      afterDraggedShow: afterDraggedZone.show,
      areaIsolation: getComputedStyle(area).isolation,
      spotlightOpacity: getComputedStyle(spotlight).opacity,
      spotlightPE: getComputedStyle(spotlight).pointerEvents,
      inactiveHeight: getComputedStyle(inactiveArea).height,
      inactiveOpacity: parseFloat(getComputedStyle(inactiveArea).opacity),
      inactiveShadow: getComputedStyle(inactiveArea).boxShadow,
      targetHeight: getComputedStyle(targetArea).height,
      labelTop: Math.round(labelRect.top),
    };
  });
  expect(dragMetrics.topZoneShow).toBe(true);
  expect(dragMetrics.afterFirstShow).toBe(true);
  expect(dragMetrics.afterSecondShow).toBe(false);
  expect(dragMetrics.afterDraggedShow).toBe(false);
  expect(dragMetrics.areaIsolation).toBe('auto');
  expect(dragMetrics.spotlightOpacity).toBe('0');
  expect(dragMetrics.spotlightPE).toBe('none');
  expect(dragMetrics.inactiveHeight).toBe('3px');
  expect(dragMetrics.inactiveOpacity).toBeCloseTo(0.92, 2);
  expect(dragMetrics.inactiveShadow).not.toBe('none');
  expect(dragMetrics.targetHeight).toBe('5px');
  // Sticky header is 70px tall + 8px screen margin = 78px minimum top.
  expect(dragMetrics.labelTop).toBeGreaterThanOrEqual(77);
});

test('VE 1.13 Element Library HTML5 drag & enlarged-preview pointer drag target drop zones, disable iframes, and clean up', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 900});
  await ve113Fixture(page, {stickyHeader: true, withSpotlight: true});

  // Spotlight is active (z-index 999999), yet FAB sits above it and opens the library.
  const fab = page.locator('ve-element-library-button .fab');
  await expect(fab).toBeVisible();
  expect(Number(await fab.evaluate((el) => getComputedStyle(el).zIndex))).toBeGreaterThan(999999);
  await fab.click();

  const library = page.locator('ve-element-library');
  await expect(library.locator('.panel')).toBeVisible();
  expect(Number(await library.locator('.panel').evaluate((el) => getComputedStyle(el).zIndex))).toBeGreaterThan(999999);

  // Opening the drawer focuses .search, and .headerRow clears the FAB with 56px inline-end padding.
  await expect(library.locator('.search')).toBeFocused();
  expect(await library.locator('.headerRow').evaluate((el) => getComputedStyle(el).paddingInlineEnd)).toBe('56px');

  // Wait for catalog cards to load.
  const firstCard = library.locator('.card[data-ctype="hero_teaser"]');
  await expect(firstCard).toBeVisible();
  await expect(firstCard).toHaveAttribute('tabindex', '0');

  // Test HTML5 drag over empty nested container column (colPos 201, box drop zone) and drop.
  const innerBox = await page.locator('ve-content-area.inner-col').boundingBox();
  const dragResult = await page.evaluate(async ({x, y}) => {
    const lib = document.querySelector('ve-element-library');
    const card = lib.shadowRoot.querySelector('.card[data-ctype="hero_teaser"]');
    const dt = new DataTransfer();
    card.dispatchEvent(new DragEvent('dragstart', {bubbles: true, composed: true, dataTransfer: dt}));
    // Wait for VE 1.13 drop zones to render visible lines/boxes.
    const zones = [
      document.querySelector('ve-content-area.site-main').shadowRoot.querySelector('ve-drop-zone'),
      document.querySelector('ve-content-area.inner-col').shadowRoot.querySelector('ve-drop-zone'),
      ...[...document.querySelectorAll('ve-content-element')].map((el) => el.shadowRoot.querySelector('ve-drop-zone')),
    ];
    await Promise.all(zones.map((z) => z.updateComplete));

    const duringDrag = {
      rootClass: document.documentElement.classList.contains('ve-library-dragging'),
      iframePE: getComputedStyle(document.querySelector('.embedded-video')).pointerEvents,
      spotlightOpacity: getComputedStyle(document.getElementById('spotlightOverlay')).opacity,
    };

    const overEvent = new DragEvent('dragover', {bubbles: true, cancelable: true, clientX: x, clientY: y});
    // Chromium locks synthetic DataTransfer.dropEffect outside OS drag sessions; spy on dataTransfer directly.
    const spyTransfer = {effectAllowed: 'copyMove', dropEffect: '', types: ['text/ve-drag']};
    Object.defineProperty(overEvent, 'dataTransfer', {value: spyTransfer});
    document.dispatchEvent(overEvent);
    const innerZone = document.querySelector('ve-content-area.inner-col').shadowRoot.querySelector('ve-drop-zone');
    const afterOver = {
      prevented: overEvent.defaultPrevented,
      dropEffect: spyTransfer.dropEffect,
      innerIsTarget: innerZone.isTarget,
    };

    // Drop on the inner container column.
    const dropEvent = new DragEvent('drop', {bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt});
    document.dispatchEvent(dropEvent);
    await new Promise((r) => setTimeout(r, 20));

    return {
      duringDrag,
      afterOver,
      afterDrop: {
        rootClass: document.documentElement.classList.contains('ve-library-dragging'),
        anyTargetLeft: zones.some((z) => z.isTarget),
        anyDimmedLeft: zones.some((z) => z.isDimmed),
        calls: window.__dataHandlerCalls,
        sent: window.__sent.map((m) => m.command),
        reloads: window.__reloads,
      },
    };
  }, {x: innerBox.x + innerBox.width / 2, y: innerBox.y + innerBox.height / 2});

  expect(dragResult.duringDrag).toEqual({rootClass: true, iframePE: 'none', spotlightOpacity: '0'});
  expect(dragResult.afterOver).toEqual({prevented: true, dropEffect: 'copy', innerIsTarget: true});
  expect(dragResult.afterDrop.rootClass).toBe(false);
  expect(dragResult.afterDrop.anyTargetLeft).toBe(false);
  expect(dragResult.afterDrop.anyDimmedLeft).toBe(false);
  expect(dragResult.afterDrop.calls).toHaveLength(1);
  expect(dragResult.afterDrop.calls[0].cmd[0].tt_content[42].copy.update).toEqual({colPos: 201, tx_container_parent: 11, hidden: 0});
  expect(dragResult.afterDrop.sent.at(-1)).toBe('contentElementAdded');
  expect(dragResult.afterDrop.sent).not.toContain('reloadFrames');
  expect(dragResult.afterDrop.reloads).toBe(1);

  // Grid card keyboard Enter opens modal preview; clicking .previewDesc stays open; backdrop click closes.
  await firstCard.focus();
  await page.keyboard.press('Enter');
  const modal = library.locator('.previewModal');
  await expect(modal).toBeVisible();
  expect(Number(await modal.evaluate((el) => getComputedStyle(el).zIndex))).toBeGreaterThan(999999);
  await library.locator('.previewDesc').click();
  await expect(modal).toBeVisible();

  // Pointer drag from enlarged preview: sets ve-library-dragging, auto-scrolls near bottom edge, cleans up on pointercancel.
  const scrollBefore = await page.evaluate(() => document.scrollingElement.scrollTop);
  await page.evaluate(async () => {
    const lib = document.querySelector('ve-element-library');
    const handle = lib.shadowRoot.querySelector('.previewDrag');
    handle.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, cancelable: true, button: 0, pointerId: 7, clientX: 500, clientY: 500}));
    document.dispatchEvent(new PointerEvent('pointermove', {bubbles: true, cancelable: true, pointerId: 7, clientX: 500, clientY: 895}));
  });
  await expect.poll(() => page.evaluate(() => document.scrollingElement.scrollTop)).toBeGreaterThan(scrollBefore);
  await page.evaluate(() => {
    document.dispatchEvent(new PointerEvent('pointercancel', {bubbles: true, cancelable: true, pointerId: 7}));
  });
  expect(await page.evaluate(() => document.documentElement.classList.contains('ve-library-dragging'))).toBe(false);

  // Backdrop click closes modal preview; Escape closes drawer and restores focus.
  await firstCard.focus();
  await page.keyboard.press('Enter');
  await expect(modal).toBeVisible();
  await modal.click({position: {x: 4, y: 4}});
  await expect(modal).toHaveCount(0);

  await page.keyboard.press('Escape');
  await expect(library.locator('.panel')).toHaveCount(0);
});

test('dropOnZone blocks with notice when invalidCount > 0 and preserves store if unsaved-changes confirmation is cancelled', async ({page}) => {
  await ve113Fixture(page, {withSpotlight: false});
  const result = await page.evaluate(async () => {
    const {dataHandlerStore} = window.__ve113;
    const {dropOnZone, libraryDragData} = await import('@webconsulting/visual-editor-enhancements/Frontend/components/ve-element-library/drop-target.js');
    const zone = document.querySelector('ve-content-area.site-main').shadowRoot.querySelector('ve-drop-zone');
    const data = libraryDragData({cType: 'hero_teaser', demoUid: 42});

    // 1. Invalid changed field blocks drop without calling useDataHandler.
    dataHandlerStore.setInitialData('tt_content', 10, 'header', 'Initial');
    dataHandlerStore.setData('tt_content', 10, 'header', '');
    dataHandlerStore.setInvalid('tt_content', 10, 'header', true);
    const blocked = await dropOnZone(zone, data);
    const blockedMessages = [...window.__sent];
    const blockedCalls = window.__dataHandlerCalls.length;

    // 2. Valid unsaved change asks confirmation; cancelling leaves cmdArray & calls untouched.
    dataHandlerStore.setInvalid('tt_content', 10, 'header', false);
    dataHandlerStore.setData('tt_content', 10, 'header', 'Edited');
    let confirmCalls = 0;
    window.confirm = () => { confirmCalls++; return false; };
    const cancelled = await dropOnZone(zone, data);
    return {
      blocked,
      blockedMessages,
      blockedCalls,
      cancelled,
      confirmCalls,
      callsAfterCancel: window.__dataHandlerCalls.length,
      cmdLengthAfterCancel: dataHandlerStore.cmdArray.length,
    };
  });
  expect(result.blocked).toBe(false);
  expect(result.blockedCalls).toBe(0);
  expect(result.blockedMessages.at(-1)?.command).toBe('libraryDropBlocked');
  expect(result.cancelled).toBe(false);
  expect(result.confirmCalls).toBe(1);
  expect(result.callsAfterCancel).toBe(0);
  expect(result.cmdLengthAfterCancel).toBe(0);
});

test('VE 1.13 caption mode avoids double --auto-no-overlap-padding and maps frontend.hideContentElement short label', async ({page}) => {
  await ve113Fixture(page, {withSpotlight: false});
  const metrics = await page.evaluate(() => {
    const el = document.querySelector('ve-content-element[uid="10"]');
    const bar = el.shadowRoot.querySelector('.action-bar');
    bar.style.setProperty('--auto-no-overlap-padding', '40px');
    const hideBtn = bar.querySelector('button[aria-label="Hide content element"]');
    hideBtn.setAttribute('data-ve-label-current', '');
    const normalPaddingBottom = getComputedStyle(bar).paddingBottom;
    const normalAfterBottom = getComputedStyle(hideBtn, '::after').bottom;
    bar.classList.add('inside');
    const insidePaddingBottom = getComputedStyle(bar).paddingBottom;
    const insideAfterBottom = getComputedStyle(hideBtn, '::after').bottom;
    return {
      shortLabel: hideBtn.getAttribute('data-ve-label'),
      normalPaddingBottom,
      normalAfterBottom,
      insidePaddingBottom,
      insideAfterBottom,
    };
  });
  expect(metrics).toEqual({
    shortLabel: 'Hide',
    normalPaddingBottom: '18px',
    normalAfterBottom: '4px',
    insidePaddingBottom: '18px',
    insideAfterBottom: '4px',
  });
});

test('floating overlays hide during drag, drawers coordinate, balloon Escape closes one layer, row menu tracks scroll, and Settings->Collection stays open', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 900});
  const choice = {name: 'layout', label: 'Layout', type: 'select', value: 'a', tab: 'General', tabId: 1, items: [{value: 'a', label: 'A'}]};
  await actionBarHarness(page, {
    mode: 'balloon',
    collectionRows: 'rows',
    markers: true,
    contextButtons: true,
    payload: () => [choice, collectionField()],
  });

  // 1. Open Field Settings, click Collection shortcut -> enters Entries view, and page pointerdown does NOT close it.
  await page.locator('ve-content-element[uid="1"]').hover({position: {x: 40, y: 40}});
  await page.locator('ve-content-element[uid="1"] .action-bar [data-ve-enhancement="field-chooser"]').click();
  const popover = page.locator('ve-field-chooser .popover');
  await expect(popover).toBeVisible();
  expect(Number(await popover.evaluate((el) => getComputedStyle(el).zIndex))).toBeGreaterThan(999999);

  // IconBalloon Escape layer handling: hover Close button (shows balloon), first Escape closes ONLY balloon, second closes popover.
  const closeBtn = page.locator('ve-field-chooser .closeButton[aria-label="Close"]');
  await closeBtn.hover();
  await expectBalloon(closeBtn, 'Close');
  await page.keyboard.press('Escape');
  await expectNoBalloonFor(closeBtn, 'Close');
  await expect(popover).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(popover).toHaveCount(0);

  // Re-open Settings -> Collection shortcut -> verify stay-open on page click.
  await page.locator('ve-content-element[uid="1"]').hover({position: {x: 40, y: 40}});
  await page.locator('ve-content-element[uid="1"] .action-bar [data-ve-enhancement="field-chooser"]').click();
  await page.locator('ve-field-chooser .collectionShortcut').click();
  await expect(page.locator('ve-field-chooser .entryItem').first()).toBeVisible();
  await page.locator('ve-content-element[uid="5"]').click();
  await expect(popover).toBeVisible();

  // Row menu closes when its trigger scrolls out of the body viewport.
  await page.evaluate(() => {
    const body = document.querySelector('ve-field-chooser').shadowRoot.querySelector('.body');
    body.style.maxHeight = '100px';
    const spacer = document.createElement('div');
    spacer.style.cssText = 'flex:none;height:600px;';
    body.appendChild(spacer);
  });
  const menuTrigger = page.locator('ve-field-chooser ve-row-menu .trigger').first();
  await menuTrigger.click();
  await expect(page.locator('ve-field-chooser ve-row-menu [role="menu"]').first()).toBeVisible();
  await page.evaluate(() => {
    const body = document.querySelector('ve-field-chooser').shadowRoot.querySelector('.body');
    body.scrollTop = 400;
    body.dispatchEvent(new Event('scroll', {bubbles: false}));
  });
  await expect(page.locator('ve-field-chooser ve-row-menu [role="menu"]').first()).not.toBeVisible();

  // 2. All floating overlays hide/collapse during drag, and z-indexes exceed Spotlight (999999).
  const overlayDrag = await page.evaluate(async () => {
    const {dragInProgressStore} = await import('@typo3/visual-editor/Frontend/stores/drag-store');
    const {getContextChip} = await import('@webconsulting/visual-editor-enhancements/Frontend/components/ve-context-chip.js');
    const {getRowActions} = await import('@webconsulting/visual-editor-enhancements/Frontend/components/ve-row-actions.js');
    const {getRowAppender} = await import('@webconsulting/visual-editor-enhancements/Frontend/components/ve-row-appender.js');

    const chip = getContextChip();
    const rowActions = getRowActions();
    const rowAppender = getRowAppender();
    const editable = document.querySelector('ve-editable-text');
    const item = document.querySelector('[data-ve-item]');
    const ce = document.querySelector('ve-content-element[uid="1"]');
    const chooser = document.querySelector('ve-field-chooser');

    chip.showFor(editable, () => {});
    rowActions.showFor(item, {items: [{control: 'up', label: 'Move up', icon: '', run: () => {}}], label: 'Entry 1'});
    rowAppender.showFor(ce, [{key: 'cards-bottom', side: 'bottom', label: 'Add', reason: '', rect: () => item.getBoundingClientRect(), run: () => {}}]);
    await Promise.all([chip.updateComplete, rowActions.updateComplete, rowAppender.updateComplete]);

    const zIndexes = {
      chip: Number(getComputedStyle(chip).zIndex),
      rowActions: Number(getComputedStyle(rowActions).zIndex),
      rowAppender: Number(getComputedStyle(rowAppender).zIndex),
      chooser: Number(getComputedStyle(chooser.shadowRoot.querySelector('.popover')).zIndex),
    };

    dragInProgressStore.value = {table: 'tt_content', uid: 1, CType: 'feature_cards'};
    await Promise.all([chip.updateComplete, rowActions.updateComplete, rowAppender.updateComplete, chooser.updateComplete]);
    const duringDrag = {
      chipVisible: chip.visible,
      rowActionsVisible: rowActions.visible,
      rowAppenderVisible: rowAppender.visible,
      chooserDragging: chooser.shadowRoot.querySelector('.popover').classList.contains('isDragging'),
    };
    dragInProgressStore.value = false;
    await chooser.updateComplete;
    return {zIndexes, duringDrag, chooserRestored: !chooser.shadowRoot.querySelector('.popover').classList.contains('isDragging')};
  });

  expect(overlayDrag.zIndexes.chip).toBeGreaterThan(999999);
  expect(overlayDrag.zIndexes.rowActions).toBeGreaterThan(999999);
  expect(overlayDrag.zIndexes.rowAppender).toBeGreaterThan(999999);
  expect(overlayDrag.zIndexes.chooser).toBeGreaterThan(999999);
  expect(overlayDrag.duringDrag).toEqual({
    chipVisible: false,
    rowActionsVisible: false,
    rowAppenderVisible: false,
    chooserDragging: true,
  });
  expect(overlayDrag.chooserRestored).toBe(true);
});

test('ve-editable-link clears pointerActivated on focusout, hides on drag, and does not open plain carousel overflow:hidden', async ({page}) => {
  await actionBarHarness(page, {
    mode: 'balloon',
    body: () => element(1, 'text', 'Carousel', `
      <div id="carousel" style="overflow:hidden;width:300px;height:120px;position:relative;">
        <a id="cta" href="#dest" data-slot="button" style="display:inline-block;padding:12px;">Click CTA</a>
        <ve-editable-link table="tt_content" uid="1" field="link" value="#dest" linkbrowserurl="/link"></ve-editable-link>
      </div>
      <button id="outside" type="button">Outside</button>
    `),
  });

  const result = await page.evaluate(async () => {
    window.visualEditorEnhancements.editableLinksEnabled = true;
    const {dragInProgressStore} = await import('@typo3/visual-editor/Frontend/stores/drag-store');
    const link = document.querySelector('ve-editable-link');
    const cta = document.querySelector('#cta');
    const outside = document.querySelector('#outside');
    const carousel = document.querySelector('#carousel');
    link.requestUpdate();
    await link.updateComplete;

    // Clicking CTA activates the link button without opening carousel's overflow: hidden.
    cta.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true}));
    cta.focus();
    cta.dispatchEvent(new MouseEvent('click', {bubbles: true, cancelable: true}));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const activeWhileFocused = link.active;
    const carouselOverflow = getComputedStyle(carousel).overflow;
    const linkZIndex = Number(getComputedStyle(link.shadowRoot.querySelector('.linkButton')).zIndex);

    // Moving focus away clears pointerActivated and hides the link button.
    outside.focus();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const activeAfterFocusOut = link.active;

    // Drag hides active link button.
    cta.focus();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const activeBeforeDrag = link.active;
    dragInProgressStore.value = {table: 'tt_content', uid: 1, CType: 'text'};
    await link.updateComplete;
    const activeDuringDrag = link.active;
    dragInProgressStore.value = false;

    return {activeWhileFocused, carouselOverflow, linkZIndex, activeAfterFocusOut, activeBeforeDrag, activeDuringDrag};
  });

  expect(result).toEqual({
    activeWhileFocused: true,
    carouselOverflow: 'hidden',
    linkZIndex: 1000102,
    activeAfterFocusOut: false,
    activeBeforeDrag: true,
    activeDuringDrag: false,
  });
});

test('action-bar-placement ignores invisible focus-within bars and ignores mutations inside editables', async ({page}) => {
  await actionBarHarness(page, {
    mode: 'balloon',
    css: '.sticky { position: fixed; top: 0; left: 0; right: 0; height: 64px; z-index: 1000; }',
    body: () => `<header class="sticky">Header</header>
      ${element(1, 'text', 'Text', '<ve-editable-text table="tt_content" uid="1" field="header"><span contenteditable="plaintext-only">Hello</span></ve-editable-text>')}`,
  });

  const result = await page.evaluate(async () => {
    const {isIgnoredPlacementMutationTarget} = await import('@webconsulting/visual-editor-enhancements/Frontend/action-bar-placement.js');
    const ce = document.querySelector('ve-content-element[uid="1"]');
    const editable = ce.querySelector('ve-editable-text');
    const span = editable.querySelector('span');
    const ck = document.createElement('div');
    ck.className = 'ck-editor';
    const ckParagraph = document.createElement('p');
    ck.appendChild(ckParagraph);
    ce.appendChild(ck);

    // Focus the editable without hovering (bar remains opacity: 0).
    span.focus();
    window.veActionBarPlacement.place();
    const bar = ce.shadowRoot.querySelector('.action-bar');
    return {
      barShiftedWhenInvisible: bar.hasAttribute('data-ve-bar-shifted'),
      editableIgnored: isIgnoredPlacementMutationTarget(span),
      ckIgnored: isIgnoredPlacementMutationTarget(ckParagraph),
      headerIgnored: isIgnoredPlacementMutationTarget(document.querySelector('.sticky')),
    };
  });

  expect(result).toEqual({
    barShiftedWhenInvisible: false,
    editableIgnored: true,
    ckIgnored: true,
    headerIgnored: false,
  });
});

test('drawer coordination, context chip focus+buttons avoidance, row-actions VE button tokens, and CKEditor dark-scheme tokens', async ({page}) => {
  await page.setViewportSize({width: 1024, height: 900});
  await actionBarHarness(page, {
    mode: 'balloon',
    collectionRows: 'rows',
    markers: true,
    contextButtons: true,
    payload: () => [
      {name: 'header_layout', label: 'Header layout', type: 'select', value: '1', group: 'Header', tab: 'General', tabId: 1, items: [{value: '1', label: 'H1'}]},
      collectionField(),
    ],
  });

  const result = await page.evaluate(async () => {
    window.visualEditorEnhancements.elementLibraryEnabled = true;
    const {getElementLibrary} = await import('@webconsulting/visual-editor-enhancements/Frontend/components/ve-element-library.js');
    const {openFieldChooser} = await import('@webconsulting/visual-editor-enhancements/Frontend/components/ve-field-chooser.js');
    const {getContextChip} = await import('@webconsulting/visual-editor-enhancements/Frontend/components/ve-context-chip.js');
    const {getRowActions} = await import('@webconsulting/visual-editor-enhancements/Frontend/components/ve-row-actions.js');

    // 1. Drawer coordination: opening docked Entries closes Library; opening Library closes docked Entries.
    const library = getElementLibrary();
    library.items = [];
    library.loading = true; // skip network load
    library.openPanel();
    await library.updateComplete;
    const libOpenBefore = library.open;

    openFieldChooser({table: 'tt_content', uid: 1, anchorRect: new DOMRect(10, 10, 20, 20), view: 'entries'});
    const chooser = document.querySelector('ve-field-chooser');
    await chooser.updateComplete;
    const afterEntriesOpen = {libraryOpen: library.open, chooserOpen: chooser.open, chooserDocked: chooser.docked};

    library.openPanel();
    await library.updateComplete;
    const afterLibraryOpen = {libraryOpen: library.open, chooserOpen: chooser.open};
    library.closePanel();

    // 2. Context chip steps left of <ve-editable-text> .buttons when neither side outside fits.
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:0;top:120px;width:1024px;height:40px;';
    const shadow = host.attachShadow({mode: 'open'});
    const buttons = document.createElement('div');
    buttons.className = 'buttons';
    buttons.style.cssText = 'position:absolute;right:4px;top:0;bottom:0;width:56px;';
    shadow.appendChild(buttons);
    document.body.appendChild(host);

    const chip = getContextChip();
    chip.showFor(host, () => {});
    await chip.updateComplete;
    const chipRect = chip.getBoundingClientRect();
    const buttonsRect = buttons.getBoundingClientRect();
    const chipClearsButtons = chipRect.right <= buttonsRect.left;
    chip.hideNow();
    host.remove();

    // 3. ve-row-actions inherits --ve-button-* and --ve-accent tokens.
    document.documentElement.style.setProperty('--ve-button-bg', 'rgb(240, 242, 245)');
    document.documentElement.style.setProperty('--ve-button-color', 'rgb(17, 24, 39)');
    const rowActions = getRowActions();
    const item = document.querySelector('[data-ve-item]');
    rowActions.showFor(item, {items: [{control: 'up', label: 'Move up', icon: '', run: () => {}}], label: 'Entry 1'});
    await rowActions.updateComplete;
    const barStyle = getComputedStyle(rowActions.shadowRoot.querySelector('.bar'));
    const rowActionsTokens = {bg: barStyle.backgroundColor, color: barStyle.color};
    rowActions.hideNow();

    // 4. CKEditor dark-scheme tokens read --ve-t3-* variables.
    document.documentElement.style.setProperty('--ve-t3-color-scheme', 'dark');
    document.documentElement.style.setProperty('--ve-t3-surface-raised', 'rgb(30, 32, 36)');
    document.documentElement.style.setProperty('--ve-t3-text', 'rgb(238, 240, 244)');
    const ckBalloon = document.createElement('div');
    ckBalloon.className = 'ck ck-balloon-panel';
    document.body.appendChild(ckBalloon);
    const ckStyle = getComputedStyle(ckBalloon);
    const ckTokens = {
      toolbarBg: ckStyle.getPropertyValue('--ck-color-toolbar-background').trim(),
      text: ckStyle.getPropertyValue('--ck-color-text').trim(),
    };
    ckBalloon.remove();

    return {libOpenBefore, afterEntriesOpen, afterLibraryOpen, chipClearsButtons, rowActionsTokens, ckTokens};
  });

  expect(result).toEqual({
    libOpenBefore: true,
    afterEntriesOpen: {libraryOpen: false, chooserOpen: true, chooserDocked: true},
    afterLibraryOpen: {libraryOpen: true, chooserOpen: false},
    chipClearsButtons: true,
    rowActionsTokens: {bg: 'rgb(240, 242, 245)', color: 'rgb(17, 24, 39)'},
    ckTokens: {toolbarBg: 'rgb(30, 32, 36)', text: 'rgb(238, 240, 244)'},
  });
});

test('CKEditor floating toolbar respects sticky header topSafe and context chip stays visible on pointerleave while focused', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 900});
  await actionBarHarness(page, {
    mode: 'balloon',
    contextButtons: true,
    css: '.sticky { position: fixed; top: 0; left: 0; right: 0; height: 70px; z-index: 1000; }',
    body: () => `<header class="sticky">Sticky Header</header>
      ${element(1, 'text', 'Article', '<ve-editable-text table="tt_content" uid="1" field="header"><span contenteditable="plaintext-only" tabindex="0">Heading</span></ve-editable-text><ve-editable-rich-text><div id="rte-edit" style="height:500px;">Rich text</div></ve-editable-rich-text>')}`,
    payload: () => ({
      // actionBarHarness wraps payload() in {fields}, so pass an array with field matching relatedFields?
      // Wait: actionBarHarness expects payload() to return an array of fields!
    }) && [
      {name: 'header_layout', label: 'Header layout', type: 'select', value: '1', group: 'Header', tab: 'General', tabId: 1, items: [{value: '1', label: 'H1'}]},
    ],
  });

  // 1. Verify getTopSafe returns 70 for the sticky header and visual-editor-patches pins below it.
  const topSafeCheck = await page.evaluate(async () => {
    const {getTopSafe} = await import('@webconsulting/visual-editor-enhancements/Frontend/action-bar-placement.js');
    const rte = document.querySelector('ve-editable-rich-text');
    const editableEl = document.getElementById('rte-edit');
    let pinnedTop = null;
    // Provide a mock ClassicEditor shape so visual-editor-patches.js installs its BalloonPanelView on focusin.
    const listeners = [];
    rte.editor = {
      config: {get: () => ['bold', 'italic', 'link', 'bulletedList']},
      locale: {t: (s) => s, uiLanguageDirection: 'ltr'},
      ui: {
        viewportOffset: {visualTop: 0},
        componentFactory: {},
        focusTracker: {isFocused: true},
        getEditableElement: () => editableEl,
        addToolbar() {},
        view: {
          toolbar: {},
          stickyPanel: {},
          body: {add(panel) {
            panel.extendTemplate = () => {};
            panel.content = {add() {}};
            panel.isVisible = true;
            panel.bind = () => ({to() {}});
            panel.listenTo = (_src, _evt, fn) => listeners.push(fn);
            panel.pin = ({positions}) => {
              // Simulate a long editable scrolled past top under the 70px sticky header.
              const pos = positions[0]({left: 48, right: 648, top: 10, bottom: 510, width: 600, height: 500}, {width: 200, height: 40});
              pinnedTop = pos.top;
            };
          }},
        },
      },
    };
    // Patch BalloonPanelView / ToolbarView stubs? Already stubbed; ensure ToolbarView.fillFromConfig exists.
    const ck = await import('@ckeditor/ckeditor5-ui');
    ck.ToolbarView.prototype.fillFromConfig = () => {};
    ck.BalloonPanelView.prototype.extendTemplate = () => {};
    ck.BalloonPanelView.prototype.content = {add() {}};
    ck.BalloonPanelView.prototype.bind = () => ({to() {}});
    ck.BalloonPanelView.prototype.listenTo = () => {};
    ck.BalloonPanelView.prototype.isVisible = true;
    ck.BalloonPanelView.prototype.pin = ({positions}) => {
      const pos = positions[0]({left: 48, right: 648, top: 10, bottom: 510, width: 600, height: 500}, {width: 200, height: 40});
      pinnedTop = pos.top;
    };
    rte.dispatchEvent(new FocusEvent('focusin', {bubbles: true}));
    const safe = getTopSafe(document, {left: 48, top: 0, right: 648, bottom: 48}, rte);
    return {safe, pinnedTop};
  });
  expect(topSafeCheck).toEqual({safe: 70, pinnedTop: 70});

  // 2. Context chip stays visible when pointer leaves while the editable still holds focus.
  const chipFocusCheck = await page.evaluate(async () => {
    const {getContextChip} = await import('@webconsulting/visual-editor-enhancements/Frontend/components/ve-context-chip.js');
    const editable = document.querySelector('ve-editable-text');
    const span = editable.querySelector('span');
    span.focus();
    const chip = getContextChip();
    chip.showFor(editable, () => {});
    await chip.updateComplete;
    editable.dispatchEvent(new PointerEvent('pointerleave', {bubbles: true}));
    chip.shadowRoot.querySelector('.chip').dispatchEvent(new PointerEvent('pointerleave', {bubbles: true}));
    await new Promise((r) => setTimeout(r, 220));
    const stillVisibleWhileFocused = chip.visible;
    span.blur();
    editable.dispatchEvent(new FocusEvent('focusout', {bubbles: true, relatedTarget: document.body}));
    chip.scheduleHide();
    await new Promise((r) => setTimeout(r, 220));
    return {stillVisibleWhileFocused, hiddenAfterBlur: !chip.visible};
  });
  expect(chipFocusCheck).toEqual({stillVisibleWhileFocused: true, hiddenAfterBlur: true});
});

test('preview pointer drag requires movement threshold, Escape cancels active drag cleanly, and disconnect only clears owned drag state', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 900});
  await ve113Fixture(page, {stickyHeader: true, withSpotlight: false});

  // Open library and open modal preview for hero_teaser.
  await page.locator('ve-element-library-button .fab').click();
  const library = page.locator('ve-element-library');
  const firstCard = library.locator('.card[data-ctype="hero_teaser"]');
  await expect(firstCard).toBeVisible();
  await firstCard.focus();
  await page.keyboard.press('Enter');
  await expect(library.locator('.previewModal')).toBeVisible();

  const innerBox = await page.locator('ve-content-area.inner-col').boundingBox();

  // 1. Plain click AND sub-threshold (< 6px) move on .previewDrag do NOT start drag or insert.
  const clickResult = await page.evaluate(async ({x, y}) => {
    const {dragInProgressStore} = window.__ve113;
    const lib = document.querySelector('ve-element-library');
    const handle = lib.shadowRoot.querySelector('.previewDrag');

    // Exact click (0px travel) over a valid drop-zone coordinate.
    handle.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, cancelable: true, button: 0, pointerId: 11, clientX: x, clientY: y}));
    const dragAfterDown = !!dragInProgressStore.value;
    document.dispatchEvent(new PointerEvent('pointerup', {bubbles: true, cancelable: true, pointerId: 11, clientX: x, clientY: y}));
    await new Promise((r) => setTimeout(r, 15));

    // Sub-threshold 4px move (below 6px threshold).
    handle.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, cancelable: true, button: 0, pointerId: 12, clientX: x, clientY: y}));
    document.dispatchEvent(new PointerEvent('pointermove', {bubbles: true, cancelable: true, pointerId: 12, clientX: x + 3, clientY: y + 3}));
    const dragAfterSmallMove = !!dragInProgressStore.value;
    const rootClassAfterSmallMove = document.documentElement.classList.contains('ve-library-dragging');
    document.dispatchEvent(new PointerEvent('pointerup', {bubbles: true, cancelable: true, pointerId: 12, clientX: x + 3, clientY: y + 3}));
    await new Promise((r) => setTimeout(r, 15));

    return {
      dragAfterDown,
      dragAfterSmallMove,
      rootClassAfterSmallMove,
      calls: window.__dataHandlerCalls.length,
      modalStillOpen: !!lib.shadowRoot.querySelector('.previewModal'),
    };
  }, {x: innerBox.x + innerBox.width / 2, y: innerBox.y + innerBox.height / 2});

  expect(clickResult).toEqual({
    dragAfterDown: false,
    dragAfterSmallMove: false,
    rootClassAfterSmallMove: false,
    calls: 0,
    modalStillOpen: true,
  });

  // 2. Escape cancels an active preview pointer drag, clears dragInProgressStore,
  //    keeps the library drawer open (consumes Escape), and subsequent pointerup does NOT insert.
  const escapeResult = await page.evaluate(async ({x, y}) => {
    const {dragInProgressStore} = window.__ve113;
    const lib = document.querySelector('ve-element-library');
    const handle = lib.shadowRoot.querySelector('.previewDrag');

    handle.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, cancelable: true, button: 0, pointerId: 13, clientX: 500, clientY: 500}));
    document.dispatchEvent(new PointerEvent('pointermove', {bubbles: true, cancelable: true, pointerId: 13, clientX: x, clientY: y}));
    const activeBeforeEscape = {
      storeActive: !!dragInProgressStore.value,
      rootClass: document.documentElement.classList.contains('ve-library-dragging'),
    };

    const esc = new KeyboardEvent('keydown', {key: 'Escape', bubbles: true, cancelable: true});
    window.dispatchEvent(esc);
    const afterEscape = {
      defaultPrevented: esc.defaultPrevented,
      storeActive: !!dragInProgressStore.value,
      rootClass: document.documentElement.classList.contains('ve-library-dragging'),
      drawerStillOpen: lib.open,
    };

    // Releasing the pointer afterwards must not trigger a drop.
    document.dispatchEvent(new PointerEvent('pointerup', {bubbles: true, cancelable: true, pointerId: 13, clientX: x, clientY: y}));
    await new Promise((r) => setTimeout(r, 15));
    return {activeBeforeEscape, afterEscape, calls: window.__dataHandlerCalls.length};
  }, {x: innerBox.x + innerBox.width / 2, y: innerBox.y + innerBox.height / 2});

  expect(escapeResult).toEqual({
    activeBeforeEscape: {storeActive: true, rootClass: true},
    afterEscape: {defaultPrevented: true, storeActive: false, rootClass: false, drawerStillOpen: true},
    calls: 0,
  });

  // 3. disconnectedCallback() clears drag state when library owns the drag,
  //    and leaves dragInProgressStore intact when a native VE drag owns it.
  const disconnectResult = await page.evaluate(async () => {
    const {dragInProgressStore} = window.__ve113;
    const lib = document.querySelector('ve-element-library');
    const card = lib.shadowRoot.querySelector('.card[data-ctype="hero_teaser"]');
    const dt = new DataTransfer();
    card.dispatchEvent(new DragEvent('dragstart', {bubbles: true, composed: true, dataTransfer: dt}));
    const ownedBeforeRemove = !!dragInProgressStore.value;
    lib.remove();
    const ownedAfterRemove = !!dragInProgressStore.value;
    const rootClassAfterRemove = document.documentElement.classList.contains('ve-library-dragging');

    // Re-attach and start a foreign/native VE drag; removing library must NOT clear it.
    document.body.appendChild(lib);
    const nativeDrag = {table: 'tt_content', uid: 12, CType: 'text'};
    dragInProgressStore.value = nativeDrag;
    lib.remove();
    const foreignAfterRemove = dragInProgressStore.value;
    dragInProgressStore.value = false;
    return {ownedBeforeRemove, ownedAfterRemove, rootClassAfterRemove, foreignPreserved: foreignAfterRemove === nativeDrag};
  });

  expect(disconnectResult).toEqual({
    ownedBeforeRemove: true,
    ownedAfterRemove: false,
    rootClassAfterRemove: false,
    foreignPreserved: true,
  });
});

test('stale drop targets are cleared on viewport dragleave, never resurrected by scroll, and invalid drop coordinates never insert', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 900});
  await ve113Fixture(page, {stickyHeader: true, withSpotlight: false});

  await page.locator('ve-element-library-button .fab').click();
  await expect(page.locator('ve-element-library .card[data-ctype="hero_teaser"]')).toBeVisible();

  const innerBox = await page.locator('ve-content-area.inner-col').boundingBox();
  const result = await page.evaluate(async ({x, y}) => {
    const lib = document.querySelector('ve-element-library');
    const card = lib.shadowRoot.querySelector('.card[data-ctype="hero_teaser"]');
    const innerZone = document.querySelector('ve-content-area.inner-col').shadowRoot.querySelector('ve-drop-zone');
    const dt = new DataTransfer();
    card.dispatchEvent(new DragEvent('dragstart', {bubbles: true, composed: true, dataTransfer: dt}));
    await innerZone.updateComplete;

    // Hover over valid inner-col box zone -> becomes target.
    const overEvent = new DragEvent('dragover', {bubbles: true, cancelable: true, clientX: x, clientY: y});
    Object.defineProperty(overEvent, 'dataTransfer', {value: {effectAllowed: 'copyMove', dropEffect: ''}});
    document.dispatchEvent(overEvent);
    const targetWhileInside = innerZone.isTarget;

    // Leave viewport -> target and lastPointer are both cleared.
    window.dispatchEvent(new DragEvent('dragleave', {bubbles: false, clientX: 0, clientY: 0, relatedTarget: null}));
    const targetAfterLeave = innerZone.isTarget;

    // Scroll after leaving -> rAF scroll handler must NOT resurrect the stale target.
    window.scrollBy(0, 40);
    window.dispatchEvent(new Event('scroll'));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const targetAfterScroll = innerZone.isTarget;

    // Drop with out-of-viewport coordinates (0, 0) -> must NOT insert.
    document.dispatchEvent(new DragEvent('drop', {bubbles: true, cancelable: true, clientX: 0, clientY: 0, dataTransfer: dt}));
    await new Promise((r) => setTimeout(r, 15));
    return {
      targetWhileInside,
      targetAfterLeave,
      targetAfterScroll,
      callsAfterInvalidDrop: window.__dataHandlerCalls.length,
    };
  }, {x: innerBox.x + innerBox.width / 2, y: innerBox.y + innerBox.height / 2});

  expect(result).toEqual({
    targetWhileInside: true,
    targetAfterLeave: false,
    targetAfterScroll: false,
    callsAfterInvalidDrop: 0,
  });
});

test('dropOnZone locks frame editing while saving, rejects duplicate drops, unlocks on failure, and reloads single frame on success', async ({page}) => {
  await ve113Fixture(page, {withSpotlight: false});

  const result = await page.evaluate(async () => {
    const {dataHandlerStore} = window.__ve113;
    const {dropOnZone, libraryDragData} = await import('@webconsulting/visual-editor-enhancements/Frontend/components/ve-element-library/drop-target.js');
    const zone = document.querySelector('ve-content-area.site-main').shadowRoot.querySelector('ve-drop-zone');
    const data = libraryDragData({cType: 'hero_teaser', demoUid: 42});

    // Focus an editable input to prove lockFrameEditing() blurs it and makes the document inert.
    const editable = document.createElement('input');
    editable.id = 'inline-field';
    editable.value = 'Edit 1';
    document.body.appendChild(editable);
    editable.focus();

    dataHandlerStore.setInitialData('tt_content', 10, 'header', 'Original');
    dataHandlerStore.setData('tt_content', 10, 'header', 'Edit 1');
    window.confirm = () => true;

    let releaseSave;
    window.__dataHandlerHook = () => new Promise((resolve) => {
      releaseSave = resolve;
    });

    // 1. Start first drop -> pauses inside useDataHandler with document inert + aria-busy.
    const failedDropPromise = dropOnZone(zone, data);
    await new Promise((r) => setTimeout(r, 10));

    // Attempt to refocus while inert (browser blocks focus inside an inert root).
    editable.focus();
    const whileInFlight = {
      inert: document.documentElement.inert,
      ariaBusy: document.documentElement.getAttribute('aria-busy'),
      editableFocused: document.activeElement === editable,
    };

    // Duplicate concurrent drop while first is in flight is rejected immediately.
    const duplicateResult = await dropOnZone(zone, data);

    // Fail the first save -> must unlock inert/aria-busy and keep unsaved changes intact.
    releaseSave(false);
    const failedResult = await failedDropPromise;
    const afterFailure = {
      failedResult,
      duplicateResult,
      inert: document.documentElement.inert,
      ariaBusy: document.documentElement.getAttribute('aria-busy'),
      changesCount: dataHandlerStore.changesCount,
      calls: window.__dataHandlerCalls.length,
      reloads: window.__reloads,
    };

    // 2. Retry and succeed -> markSaved() clears changes, sends contentElementAdded (not reloadFrames), reloads single frame.
    window.__dataHandlerHook = null;
    window.__sent = [];
    const successResult = await dropOnZone(zone, data);
    return {
      whileInFlight,
      afterFailure,
      afterSuccess: {
        successResult,
        inert: document.documentElement.inert,
        ariaBusy: document.documentElement.getAttribute('aria-busy'),
        changesCount: dataHandlerStore.changesCount,
        calls: window.__dataHandlerCalls.length,
        sentCommands: window.__sent.map((m) => m.command),
        reloads: window.__reloads,
      },
    };
  });

  expect(result.whileInFlight).toEqual({
    inert: true,
    ariaBusy: 'true',
    editableFocused: false,
  });
  expect(result.afterFailure).toEqual({
    failedResult: false,
    duplicateResult: false,
    inert: false,
    ariaBusy: null,
    changesCount: 1,
    calls: 1,
    reloads: 0,
  });
  expect(result.afterSuccess).toEqual({
    successResult: true,
    inert: false,
    ariaBusy: null,
    changesCount: 0,
    calls: 2,
    sentCommands: ['contentElementAdded'],
    reloads: 1,
  });
});

test('multi-iframe backend shell: ancestor dragover stops edge auto-scroll & clears target, and drop reloads only the originating language frame', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 900});
  await ve113Fixture(page, {stickyHeader: true, withSpotlight: false, stubReload: false, realMessaging: true, entryUrl: 'https://ve113.test/backend-shell-save'});

  await page.waitForFunction(() => window.__backendReady === true);
  const enFrame = page.frame({url: /\/frame\?lang=en/});
  const deFrame = page.frame({url: /\/frame\?lang=de/});
  expect(enFrame).not.toBeNull();
  expect(deFrame).not.toBeNull();
  await enFrame.waitForFunction(() => window.__ready === true);
  await deFrame.waitForFunction(() => window.__ready === true);

  // Mark sibling frame (#lang-de) and stage an unsaved change inside it.
  await deFrame.evaluate(() => {
    window.__siblingAlive = 'untouched';
    window.__ve113.dataHandlerStore.setInitialData('tt_content', 10, 'header', 'DE original');
    window.__ve113.dataHandlerStore.setData('tt_content', 10, 'header', 'DE unsaved edit');
  });

  // Open Element Library in #lang-en and start an HTML5 drag near the bottom edge so auto-scroll engages.
  await enFrame.locator('ve-element-library-button .fab').click();
  await expect(enFrame.locator('ve-element-library .card[data-ctype="hero_teaser"]')).toBeVisible();

  const beforeAncestorOver = await enFrame.evaluate(async () => {
    const lib = document.querySelector('ve-element-library');
    const card = lib.shadowRoot.querySelector('.card[data-ctype="hero_teaser"]');
    const zones = [
      document.querySelector('ve-content-area.site-main').shadowRoot.querySelector('ve-drop-zone'),
      document.querySelector('ve-content-area.inner-col').shadowRoot.querySelector('ve-drop-zone'),
      ...[...document.querySelectorAll('ve-content-element')].map((el) => el.shadowRoot.querySelector('ve-drop-zone')),
    ];
    const dt = new DataTransfer();
    card.dispatchEvent(new DragEvent('dragstart', {bubbles: true, composed: true, dataTransfer: dt}));
    await Promise.all(zones.map((z) => z.updateComplete));

    // Drag near bottom edge of the iframe -> starts edge auto-scroll and sets a drop target.
    const over = new DragEvent('dragover', {bubbles: true, cancelable: true, clientX: 200, clientY: window.innerHeight - 5});
    Object.defineProperty(over, 'dataTransfer', {value: {effectAllowed: 'copyMove', dropEffect: ''}});
    document.dispatchEvent(over);
    return {
      hasPointer: lib.dragScrollPointer !== null,
      hasTarget: lib.dropController.target !== null,
    };
  });
  expect(beforeAncestorOver).toEqual({hasPointer: true, hasTarget: true});

  // Let auto-scroll advance at least once before moving over parent backend chrome.
  await expect.poll(() => enFrame.evaluate(() => document.scrollingElement.scrollTop)).toBeGreaterThan(0);

  // Move pointer onto parent backend chrome (ancestor window dragover without iframe dragleave).
  await page.evaluate(() => {
    window.dispatchEvent(new DragEvent('dragover', {bubbles: true, cancelable: true, clientX: 10, clientY: 10}));
  });

  const afterAncestorOver = await enFrame.evaluate(async () => {
    const lib = document.querySelector('ve-element-library');
    const scrollAtClear = document.scrollingElement.scrollTop;
    await new Promise((r) => setTimeout(r, 80));
    const scrollLater = document.scrollingElement.scrollTop;
    lib.cancelActiveDrag();
    return {
      hasPointer: lib.dragScrollPointer !== null,
      hasTarget: lib.dropController.target !== null,
      scrolledAfterClear: scrollLater > scrollAtClear,
    };
  });
  expect(afterAncestorOver).toEqual({
    hasPointer: false,
    hasTarget: false,
    scrolledAfterClear: false,
  });

  // Now complete a real dropOnZone() in #lang-en with real window.location.reload() (stubReload: false).
  // Verify #lang-en actually reloads (its per-load marker resets) while #lang-de is NEVER reloaded.
  await enFrame.evaluate(() => {
    window.__enBeforeReload = true;
    window.__ve113.dataHandlerStore.setInitialData('tt_content', 10, 'header', 'EN original');
    window.__ve113.dataHandlerStore.setData('tt_content', 10, 'header', 'EN edited');
    window.confirm = () => true;
  });

  await Promise.all([
    enFrame.waitForNavigation({waitUntil: 'load'}),
    enFrame.evaluate(() => {
      import('@webconsulting/visual-editor-enhancements/Frontend/components/ve-element-library/drop-target.js').then(({dropOnZone, libraryDragData}) => {
        const zone = document.querySelector('ve-content-area.site-main').shadowRoot.querySelector('ve-drop-zone');
        void dropOnZone(zone, libraryDragData({cType: 'hero_teaser', demoUid: 42}));
      });
    }),
  ]);
  await enFrame.waitForFunction(() => window.__ready === true);

  const enReloaded = await enFrame.evaluate(() => window.__enBeforeReload === undefined);
  const deState = await deFrame.evaluate(() => ({
    siblingAlive: window.__siblingAlive,
    unsavedHeader: window.__ve113.dataHandlerStore.data?.tt_content?.[10]?.header,
    changesCount: window.__ve113.dataHandlerStore.changesCount,
  }));

  expect(enReloaded).toBe(true);
  expect(deState).toEqual({
    siblingAlive: 'untouched',
    unsavedHeader: 'DE unsaved edit',
    changesCount: 1,
  });
});

test('library drop save coordinates with backend Save button & autosave (blocks active save, defers concurrent save/autosave, unlocks cleanly)', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 900});
  await ve113Fixture(page, {
    stickyHeader: true,
    withSpotlight: false,
    stubReload: true,
    realMessaging: true,
    entryUrl: 'https://ve113.test/backend-shell-save',
  });

  await page.waitForFunction(() => window.__backendReady === true);
  const enFrame = page.frame({url: /\/frame\?lang=en/});
  const deFrame = page.frame({url: /\/frame\?lang=de/});
  await enFrame.waitForFunction(() => window.__ready === true);
  await deFrame.waitForFunction(() => window.__ready === true);

  // 1. Backend Save ALREADY in progress -> library drop is denied cleanly with warning,
  //    never submitting a duplicate DataHandler call.
  await enFrame.evaluate(() => {
    window.__ve113.dataHandlerStore.setInitialData('tt_content', 10, 'header', 'EN original');
    window.__ve113.dataHandlerStore.setData('tt_content', 10, 'header', 'EN edit 1');
    window.confirm = () => true;
  });
  await expect.poll(() => page.evaluate(() => document.querySelector('ve-backend-save-button').count)).toBe(1);

  // Start backend Save and pause inside backend useDataHandler.
  await page.evaluate(() => {
    window.__dataHandlerHook = () => new Promise((resolve) => { window.__releaseBackendSave = resolve; });
    document.querySelector('ve-backend-save-button').doSave();
  });
  await expect.poll(() => page.evaluate(() => document.querySelector('ve-backend-save-button').saving)).toBe(true);

  // Attempt library drop while backend Save is active (also verify postMessage handshake rejects it).
  const blockedWhileBackendSaving = await enFrame.evaluate(async () => {
    const {dropOnZone, libraryDragData} = await import('@webconsulting/visual-editor-enhancements/Frontend/components/ve-element-library/drop-target.js');
    const {onMessage, sendMessage} = await import('@typo3/visual-editor/Shared/iframe-messaging');
    const zone = document.querySelector('ve-content-area.site-main').shadowRoot.querySelector('ve-drop-zone');

    // Cross-origin postMessage handshake check while saveButton.saving === true:
    const handshakePromise = new Promise((resolve) => {
      const off = onMessage('libraryDropLockResult', (detail) => {
        if (detail?.requestId === 'probe-1') {
          off();
          resolve(detail);
        }
      });
      sendMessage('libraryDropLock', {requestId: 'probe-1'}, 'parent');
    });
    const handshake = await handshakePromise;
    const dropped = await dropOnZone(zone, libraryDragData({cType: 'hero_teaser', demoUid: 42}));
    return {handshake, dropped, frameCalls: window.__dataHandlerCalls.length};
  });
  expect(blockedWhileBackendSaving).toEqual({
    handshake: {requestId: 'probe-1', granted: false, reason: 'saving'},
    dropped: false,
    frameCalls: 0,
  });
  await expect.poll(() => page.evaluate(() => window.__notifications.some((n) => n.level === 'warning'))).toBe(true);

  // Finish the active backend save cleanly.
  await page.evaluate(() => {
    window.__releaseBackendSave(true);
    window.__dataHandlerHook = null;
  });
  await expect.poll(() => page.evaluate(() => document.querySelector('ve-backend-save-button').saving)).toBe(false);
  await expect.poll(() => enFrame.evaluate(() => window.__ve113.dataHandlerStore.changesCount)).toBe(0);

  // 2. Library drop starts FIRST -> locks backend Save button & defers concurrent Save click / autosave / sibling drop;
  //    on drop failure, unlocks cleanly without running deferred autosave and keeps unsaved edits intact.
  await enFrame.evaluate(() => {
    window.__ve113.dataHandlerStore.setInitialData('tt_content', 10, 'header', 'EN original');
    window.__ve113.dataHandlerStore.setData('tt_content', 10, 'header', 'EN edit 2');
    window.__dataHandlerCalls = [];
    window.__reloads = 0;
    window.__dataHandlerHook = () => new Promise((resolve) => { window.__releaseDrop = resolve; });
  });
  await deFrame.evaluate(() => {
    window.__siblingAlive = 'untouched';
    window.__ve113.dataHandlerStore.setInitialData('tt_content', 20, 'header', 'DE original');
    window.__ve113.dataHandlerStore.setData('tt_content', 20, 'header', 'DE edit 2');
    window.confirm = () => true;
  });
  await expect.poll(() => page.evaluate(() => document.querySelector('ve-backend-save-button').count)).toBe(2);

  await page.evaluate(() => {
    window.__dataHandlerCalls = [];
    window.__notifications = [];
  });

  // Start EN drop (pauses inside EN useDataHandler after acquiring backend save lock).
  await enFrame.evaluate(() => {
    import('@webconsulting/visual-editor-enhancements/Frontend/components/ve-element-library/drop-target.js').then(({dropOnZone, libraryDragData}) => {
      const zone = document.querySelector('ve-content-area.site-main').shadowRoot.querySelector('ve-drop-zone');
      window.__dropPromise = dropOnZone(zone, libraryDragData({cType: 'hero_teaser', demoUid: 42}));
    });
  });
  await expect.poll(() => enFrame.evaluate(() => window.__dataHandlerCalls.length)).toBe(1);

  // While EN drop holds the backend lock: Save button is saving/disabled, autosave + Save click are deferred,
  // and DE library drop is denied.
  const midDropBackend = await page.evaluate(() => {
    const saveBtn = document.querySelector('ve-backend-save-button');
    const autoSave = document.querySelector('ve-auto-save-toggle');
    saveBtn.click();
    autoSave.triggerDoSave();
    return {
      saving: saveBtn.saving,
      disabled: saveBtn.hasAttribute('disabled'),
      ariaBusy: saveBtn.getAttribute('aria-busy'),
      backendCalls: window.__dataHandlerCalls.length,
    };
  });
  expect(midDropBackend).toEqual({saving: true, disabled: true, ariaBusy: 'true', backendCalls: 0});

  const deDropBlocked = await deFrame.evaluate(async () => {
    const {dropOnZone, libraryDragData} = await import('@webconsulting/visual-editor-enhancements/Frontend/components/ve-element-library/drop-target.js');
    const zone = document.querySelector('ve-content-area.site-main').shadowRoot.querySelector('ve-drop-zone');
    return await dropOnZone(zone, libraryDragData({cType: 'hero_teaser', demoUid: 42}));
  });
  expect(deDropBlocked).toBe(false);

  // Fail EN drop -> backend unlocks without running deferred autosave, EN keeps its unsaved edit.
  const failOutcome = await enFrame.evaluate(async () => {
    window.__releaseDrop(false);
    const ok = await window.__dropPromise;
    return {ok, changesCount: window.__ve113.dataHandlerStore.changesCount, reloads: window.__reloads};
  });
  expect(failOutcome).toEqual({ok: false, changesCount: 1, reloads: 0});
  await expect.poll(() => page.evaluate(() => document.querySelector('ve-backend-save-button').saving)).toBe(false);
  expect(await page.evaluate(() => window.__dataHandlerCalls.length)).toBe(0);

  // 3. Retry EN drop and succeed while autosave fires mid-drop:
  //    EN saves its own edit + copy 42, syncs count=0, unlocks, reloads ONLY EN;
  //    deferred autosave then runs in backend with ONLY DE's edit (zero double-submission of EN!).
  await enFrame.evaluate(() => {
    window.__dataHandlerCalls = [];
    window.__dataHandlerHook = () => new Promise((resolve) => { window.__releaseDrop2 = resolve; });
    import('@webconsulting/visual-editor-enhancements/Frontend/components/ve-element-library/drop-target.js').then(({dropOnZone, libraryDragData}) => {
      const zone = document.querySelector('ve-content-area.site-main').shadowRoot.querySelector('ve-drop-zone');
      window.__dropPromise2 = dropOnZone(zone, libraryDragData({cType: 'hero_teaser', demoUid: 42}));
    });
  });
  await expect.poll(() => enFrame.evaluate(() => window.__dataHandlerCalls.length)).toBe(1);

  // Trigger autosave while EN drop is in flight.
  await page.evaluate(() => {
    document.querySelector('ve-auto-save-toggle').triggerDoSave();
  });
  expect(await page.evaluate(() => window.__dataHandlerCalls.length)).toBe(0);

  // Complete EN drop.
  const successOutcome = await enFrame.evaluate(async () => {
    window.__releaseDrop2(true);
    const ok = await window.__dropPromise2;
    return {
      ok,
      enChangesCount: window.__ve113.dataHandlerStore.changesCount,
      enReloads: window.__reloads,
      enSavedData: window.__dataHandlerCalls[0]?.data,
      enSavedCmdCount: window.__dataHandlerCalls[0]?.cmd?.length,
    };
  });
  expect(successOutcome).toEqual({
    ok: true,
    enChangesCount: 0,
    enReloads: 1,
    enSavedData: {tt_content: {10: {header: 'EN edit 2'}}},
    enSavedCmdCount: 1,
  });

  // Deferred autosave runs for DE's edit ONLY (never re-submitting EN's record 10 or copy cmd).
  await expect.poll(() => page.evaluate(() => window.__dataHandlerCalls.length)).toBe(1);
  const backendDeferredCall = await page.evaluate(() => ({
    calls: window.__dataHandlerCalls,
    saving: document.querySelector('ve-backend-save-button').saving,
  }));
  expect(backendDeferredCall.calls[0]).toEqual({
    data: {tt_content: {20: {header: 'DE edit 2'}}},
    cmd: [],
  });
  await expect.poll(() => page.evaluate(() => document.querySelector('ve-backend-save-button').saving)).toBe(false);
  expect(await deFrame.evaluate(() => ({alive: window.__siblingAlive, reloads: window.__reloads}))).toEqual({
    alive: 'untouched',
    reloads: 0,
  });

  // 4. Single-frame drop with NO sibling edits + autosave firing mid-drop:
  //    deferred autosave must NOT trigger a redundant backend DataHandler call after EN syncs count=0.
  await page.evaluate(() => { window.__dataHandlerCalls = []; });
  await enFrame.evaluate(() => {
    window.__ve113.dataHandlerStore.setInitialData('tt_content', 10, 'header', 'EN original');
    window.__ve113.dataHandlerStore.setData('tt_content', 10, 'header', 'EN edit 3');
    window.__dataHandlerCalls = [];
    window.__dataHandlerHook = () => new Promise((resolve) => { window.__releaseDrop3 = resolve; });
  });
  await expect.poll(() => page.evaluate(() => document.querySelector('ve-backend-save-button').count)).toBe(1);

  await enFrame.evaluate(() => {
    import('@webconsulting/visual-editor-enhancements/Frontend/components/ve-element-library/drop-target.js').then(({dropOnZone, libraryDragData}) => {
      const zone = document.querySelector('ve-content-area.site-main').shadowRoot.querySelector('ve-drop-zone');
      window.__dropPromise3 = dropOnZone(zone, libraryDragData({cType: 'hero_teaser', demoUid: 42}));
    });
  });
  await expect.poll(() => enFrame.evaluate(() => window.__dataHandlerCalls.length)).toBe(1);
  await page.evaluate(() => { document.querySelector('ve-auto-save-toggle').triggerDoSave(); });

  const soloOutcome = await enFrame.evaluate(async () => {
    window.__releaseDrop3(true);
    return await window.__dropPromise3;
  });
  expect(soloOutcome).toBe(true);
  await expect.poll(() => page.evaluate(() => document.querySelector('ve-backend-save-button').saving)).toBe(false);
  await page.waitForTimeout(50);
  expect(await page.evaluate(() => window.__dataHandlerCalls.length)).toBe(0);

  // 5. `iframeLoadingStarted` (emitted on cancellable `beforeunload`) MUST NOT release an active lock;
  //    AND when autosave is active (`ve-auto-save-toggle.active === true`), a sibling edit arriving
  //    inside VE's 300 ms debounce window (without manually calling triggerDoSave) still autosaves
  //    on unlock even after EN's `count: 0` update resets VE's shared debounce timer.
  await page.evaluate(() => {
    window.__dataHandlerCalls = [];
    document.querySelector('ve-auto-save-toggle').active = true;
  });
  await enFrame.evaluate(() => {
    window.__ve113.dataHandlerStore.setInitialData('tt_content', 10, 'header', 'EN original');
    window.__ve113.dataHandlerStore.setData('tt_content', 10, 'header', 'EN edit 4');
    window.__dataHandlerCalls = [];
    window.__dataHandlerHook = () => new Promise((resolve) => { window.__releaseDrop4 = resolve; });
  });
  await expect.poll(() => page.evaluate(() => document.querySelector('ve-backend-save-button').count)).toBe(1);

  // Start EN drop and wait until EN has acquired the backend save lock.
  await enFrame.evaluate(() => {
    import('@webconsulting/visual-editor-enhancements/Frontend/components/ve-element-library/drop-target.js').then(({dropOnZone, libraryDragData}) => {
      const zone = document.querySelector('ve-content-area.site-main').shadowRoot.querySelector('ve-drop-zone');
      window.__dropPromise4 = dropOnZone(zone, libraryDragData({cType: 'hero_teaser', demoUid: 42}));
    });
  });
  await expect.poll(() => enFrame.evaluate(() => window.__dataHandlerCalls.length)).toBe(1);

  // Simulate a cancelled `beforeunload` firing `iframeLoadingStarted` from EN while EN drop is still in flight,
  // AND simulate a delayed initial `load` event firing on the SAME iframe document mid-drop:
  // neither may release the active backend save lock.
  await enFrame.evaluate(async () => {
    const {sendMessage} = await import('@typo3/visual-editor/Shared/iframe-messaging');
    sendMessage('iframeLoadingStarted', null, 'parent');
  });
  await page.evaluate(() => {
    document.querySelector('iframe.visual-editor-iframe[data-language-id="0"]').dispatchEvent(new Event('load'));
  });
  await page.waitForTimeout(40);
  expect(await page.evaluate(() => document.querySelector('ve-backend-save-button').saving)).toBe(true);

  // Sibling DE edit arrives right before EN finishes (< 300 ms, so VE's shared debounce has NOT fired!).
  await deFrame.evaluate(() => {
    window.__ve113.dataHandlerStore.setInitialData('tt_content', 20, 'header', 'DE original');
    window.__ve113.dataHandlerStore.setData('tt_content', 20, 'header', 'DE late debounce edit');
  });
  await expect.poll(() => page.evaluate(() => document.querySelector('ve-backend-save-button').count)).toBe(2);

  // Complete EN drop immediately (still well inside VE's 300 ms debounce; EN's `count: 0` overwrites it).
  const lateDebounceOk = await enFrame.evaluate(async () => {
    window.__releaseDrop4(true);
    return await window.__dropPromise4;
  });
  expect(lateDebounceOk).toBe(true);

  // On unlock, save-lock sees autosave active + DE's remaining valid edit and triggers autosave cleanly.
  await expect.poll(() => page.evaluate(() => window.__dataHandlerCalls.length)).toBe(1);
  expect(await page.evaluate(() => window.__dataHandlerCalls[0])).toEqual({
    data: {tt_content: {20: {header: 'DE late debounce edit'}}},
    cmd: [],
  });
  await expect.poll(() => page.evaluate(() => document.querySelector('ve-backend-save-button').saving)).toBe(false);
});

test('embedded frame without backend save-lock acknowledgement fails closed on handshake timeout', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 900});
  // `/backend-shell` mounts iframes WITHOUT `Backend/index.js`, so no `libraryDropLockResult` ever arrives.
  await ve113Fixture(page, {stickyHeader: true, withSpotlight: false, stubReload: true, realMessaging: true, entryUrl: 'https://ve113.test/backend-shell'});

  const enFrame = page.frame({url: /\/frame\?lang=en/});
  expect(enFrame).not.toBeNull();
  await enFrame.waitForFunction(() => window.__ready === true);

  const result = await enFrame.evaluate(async () => {
    const {dataHandlerStore} = window.__ve113;
    const {dropOnZone, libraryDragData} = await import('@webconsulting/visual-editor-enhancements/Frontend/components/ve-element-library/drop-target.js');
    const zone = document.querySelector('ve-content-area.site-main').shadowRoot.querySelector('ve-drop-zone');

    dataHandlerStore.setInitialData('tt_content', 10, 'header', 'Original');
    dataHandlerStore.setData('tt_content', 10, 'header', 'Unsaved');
    window.confirm = () => true;

    const dropped = await dropOnZone(zone, libraryDragData({cType: 'hero_teaser', demoUid: 42}));
    return {
      dropped,
      calls: window.__dataHandlerCalls.length,
      reloads: window.__reloads,
      changesCount: dataHandlerStore.changesCount,
      inert: document.documentElement.inert,
    };
  });

  expect(result).toEqual({
    dropped: false,
    calls: 0,
    reloads: 0,
    changesCount: 1,
    inert: false,
  });
});

test('delayed initial iframe resource load does not release an in-flight library save lock', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 900});
  let releaseSlowImage;
  const slowImagePending = new Promise((resolve) => { releaseSlowImage = resolve; });

  await ve113Fixture(page, {
    stickyHeader: true,
    withSpotlight: false,
    stubReload: true,
    realMessaging: true,
    entryUrl: 'https://ve113.test/backend-shell-save',
    slowResourcePromise: slowImagePending,
    waitUntil: 'domcontentloaded',
  });
  await page.waitForFunction(() => window.__backendReady === true);

  const enFrame = page.frame({url: /\/frame\?lang=en/});
  expect(enFrame).not.toBeNull();
  await enFrame.waitForFunction(() => window.__ready === true);
  // Confirm the initial document load has NOT completed yet.
  expect(await enFrame.evaluate(() => document.readyState)).not.toBe('complete');

  await enFrame.evaluate(() => {
    window.confirm = () => true;
    window.__ve113.dataHandlerStore.setInitialData('tt_content', 10, 'header', 'Orig');
    window.__ve113.dataHandlerStore.setData('tt_content', 10, 'header', 'Slow load edit');
    window.__dataHandlerCalls = [];
    window.__dataHandlerHook = () => new Promise((resolve) => { window.__releaseSlowDrop = resolve; });
    import('@webconsulting/visual-editor-enhancements/Frontend/components/ve-element-library/drop-target.js').then(({dropOnZone, libraryDragData}) => {
      const zone = document.querySelector('ve-content-area.site-main').shadowRoot.querySelector('ve-drop-zone');
      window.__slowDropPromise = dropOnZone(zone, libraryDragData({cType: 'hero_teaser', demoUid: 42}));
    });
  });
  await expect.poll(() => enFrame.evaluate(() => window.__dataHandlerCalls.length)).toBe(1);
  expect(await page.evaluate(() => document.querySelector('ve-backend-save-button').saving)).toBe(true);

  // Now complete the slow image so the iframe's REAL native `load` event fires while drop is in flight!
  releaseSlowImage();
  await expect.poll(() => enFrame.evaluate(() => document.readyState)).toBe('complete');
  await page.waitForTimeout(50);

  // Backend save lock MUST still be held!
  expect(await page.evaluate(() => document.querySelector('ve-backend-save-button').saving)).toBe(true);

  // Finishing the drop releases cleanly.
  const ok = await enFrame.evaluate(async () => {
    window.__releaseSlowDrop(true);
    return await window.__slowDropPromise;
  });
  expect(ok).toBe(true);
  await expect.poll(() => page.evaluate(() => document.querySelector('ve-backend-save-button').saving)).toBe(false);
});
