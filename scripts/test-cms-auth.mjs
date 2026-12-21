// Run: node scripts/test-cms-auth.mjs
// Verifies that embedded CMS DOM state follows authentication, including when
// Pattr rewrites body.className while updating a reactive user binding.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

class ClassList {
    constructor() { this.values = new Set(); }
    add(...names) { names.forEach(name => this.values.add(name)); }
    remove(...names) { names.forEach(name => this.values.delete(name)); }
    toggle(name, force) {
        const enabled = force === undefined ? !this.contains(name) : force;
        if (enabled) this.add(name); else this.remove(name);
        return enabled;
    }
    contains(name) { return this.values.has(name); }
}

class Element {
    constructor(tag) {
        this.tag = tag;
        this.children = [];
        this.classList = new ClassList();
        this.style = {
            values: {},
            setProperty(name, value) { this.values[name] = value; },
        };
        this.attributes = {};
        this.textContent = '';
    }
    set className(value) {
        this.classList.values = new Set(value.split(/\s+/).filter(Boolean));
    }
    get className() { return [...this.classList.values].join(' '); }
    set innerHTML(value) { if (value === '') this.children = []; }
    appendChild(child) { this.children.push(child); return child; }
    addEventListener(name, handler) { (this.listeners ||= {})[name] = handler; }
    setAttribute(name, value) { this.attributes[name] = value; }
    getAttribute(name) { return this.attributes[name] ?? null; }
    querySelector(selector) {
        if (selector === '.plenti-admin-bar') {
            return this.children.find(child => child.classList.contains('plenti-admin-bar')) || null;
        }
        return null;
    }
}

function descendants(node, predicate, matches = []) {
    if (!node || typeof node !== 'object') return matches;
    if (predicate(node)) matches.push(node);
    (node.children || []).forEach(child => descendants(child, predicate, matches));
    return matches;
}

function textContent(node) {
    if (typeof node === 'string') return node;
    if (!node || typeof node !== 'object') return '';
    return node.text || (node.children || []).map(textContent).join('');
}

async function scenario(reactiveBody, trayOpen = false) {
    const body = new Element('body');
    body.className = 'site-class';
    let container = new Element('div');
    const storage = new Map([
        ['plenti_cms_local_logout', '1'],
        ['plenti_tray_width', '410'],
    ]);
    if (trayOpen) {
        storage.set('plenti_cms_open_tray', '1');
        storage.set('plenti_tray_layout', 'overlay');
        storage.set('plenti_tray_theme', 'dark');
    }
    const localStorage = {
        getItem: key => storage.get(key) || null,
        setItem: (key, value) => storage.set(key, String(value)),
        removeItem: key => storage.delete(key),
    };
    const data = { user: { loggedIn: false }, content: { fields: { title: 'Original' } } };
    const window = {
        Pattr: { data: {} },
        location: { pathname: '/' },
        history: {
            replaceState(_state, _title, url) {
                this.lastURL = url;
                window.location.href = url;
                window.location.pathname = url.split('#')[0] || '/';
                window.location.hash = url.includes('#') ? '#' + url.split('#')[1] : '';
            },
        },
        dispatchEvent() {},
        innerHeight: 900,
    };
    Object.defineProperty(window.Pattr, 'data', {
        get: () => data,
        set: value => Object.assign(data, value),
    });
    // Model the two relevant Pattr effects: conditional CMS containers and a
    // body p-class binding that replaces classes managed by other scripts.
    const originalUserDescriptor = Object.getOwnPropertyDescriptor(data, 'user');
    Object.defineProperty(data, 'user', {
        configurable: true,
        get: originalUserDescriptor.get || (() => originalUserDescriptor.value),
        set: user => {
            if (originalUserDescriptor.set) originalUserDescriptor.set(user);
            else originalUserDescriptor.value = user;
            if (reactiveBody) {
                container = null;
                body.className = 'site-class';
                // Pattr can render conditional content after the data setter.
                setTimeout(() => {
                    container = user.loggedIn ? new Element('div') : null;
                }, 0);
            }
        },
    });
    const document = {
        readyState: 'complete',
        body,
        listeners: {},
        addEventListener(name, handler) { this.listeners[name] = handler; },
        removeEventListener(name) { delete this.listeners[name]; },
        createElement: tag => new Element(tag),
        createTextNode: text => ({ text }),
        querySelector: selector => selector === '[plenti-cms]' ? container : null,
        querySelectorAll: () => [],
    };
    let saveRequests = 0;
    let resolveSave;
    let rejectSave;
    const context = {
        window, document, localStorage,
        sessionStorage: localStorage,
        CustomEvent: class {},
        fetch: async url => {
            if (url === '/admin/data.json') {
                return { json: async () => ({ env: { local: true, cms: { provider: 'local' } }, content: [] }) };
            }
            if (url === '/postlocal') {
                saveRequests++;
                return new Promise((resolve, reject) => {
                    resolveSave = resolve;
                    rejectSave = reject;
                });
            }
            assert.equal(url, '/core/allContent.json');
            return { ok: true, json: async () => [] };
        },
        console, URL, setTimeout, clearTimeout,
    };
    let source = await readFile(new URL('../defaults/core/cms/cms.js', import.meta.url), 'utf8');
    source = source.replace(/\}\)\(\);\s*$/, '  window.cmsTest = { bindPreviewFocus, componentDefaults, componentInput, componentPreviewTarget, computePath, createItemStub, currentPageItem, focusPreview, isSingleType, liveUpdate, matchesContentSearch, orderedFields, renderTraySettings, restoreDraft, saveTray, setTrayOpen, setTrayMode, startingContent, state, syncBodyClasses };\n})();');
    vm.runInNewContext(source, context);
    await new Promise(resolve => setImmediate(resolve));

    assert.equal(body.classList.contains('plenti-admin-active'), false, 'logged out at boot');
    window.user.login();
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(body.classList.contains('plenti-admin-active'), true, 'logged in');
    assert.ok(container.querySelector('.plenti-admin-bar'), 'admin bar mounted');
    assert.equal(window.cmsTest.state.trayOpen, trayOpen, 'tray state restored after navigation');
    assert.equal(body.classList.contains('plenti-tray-open'), trayOpen, 'restored tray body class');
    const tray = descendants(container, node => node.classList?.contains('plenti-admin-tray'))[0];
    assert.equal(body.classList.contains('plenti-tray-overlay'), trayOpen, 'saved overlay layout restored');
    assert.equal(body.classList.contains('plenti-tray-dark'), trayOpen, 'saved dark theme restored');
    const settings = new Element('div');
    window.cmsTest.renderTraySettings(settings);
    const settingsPanel = descendants(settings, node => node.classList?.contains('plenti-tray-settings-panel'))[0];
    assert.ok(settingsPanel, 'gear view renders preferences in the tray');
    const layoutSelect = descendants(settings, node => node.attributes?.['data-preference'] === 'layout')[0];
    const themeSelect = descendants(settings, node => node.attributes?.['data-preference'] === 'theme')[0];
    const previewSelect = descendants(settings, node => node.attributes?.['data-preference'] === 'preview')[0];
    assert.equal(layoutSelect.value, trayOpen ? 'overlay' : 'push', 'layout preference shown');
    assert.equal(themeSelect.value, trayOpen ? 'dark' : 'light', 'theme preference shown');
    assert.equal(previewSelect.value, 'autofocus', 'preview defaults to autofocus');
    layoutSelect.value = 'push';
    layoutSelect.listeners.change({ target: layoutSelect });
    themeSelect.value = 'light';
    themeSelect.listeners.change({ target: themeSelect });
    assert.equal(storage.get('plenti_tray_layout'), 'push', 'layout saved immediately');
    assert.equal(storage.get('plenti_tray_theme'), 'light', 'theme saved immediately');
    previewSelect.value = 'highlight';
    previewSelect.listeners.change({ target: previewSelect });
    assert.equal(storage.get('plenti_tray_preview'), 'highlight', 'preview saved immediately');
    assert.equal(body.classList.contains('plenti-tray-overlay'), false, 'push aside applies immediately');
    assert.equal(body.classList.contains('plenti-tray-dark'), false, 'light theme applies immediately');
    layoutSelect.value = 'overlay';
    layoutSelect.listeners.change({ target: layoutSelect });
    themeSelect.value = 'dark';
    themeSelect.listeners.change({ target: themeSelect });
    assert.ok(body.classList.contains('plenti-tray-overlay'), 'overlay applies immediately');
    assert.ok(body.classList.contains('plenti-tray-dark'), 'dark theme applies immediately');
    layoutSelect.value = 'push';
    layoutSelect.listeners.change({ target: layoutSelect });
    themeSelect.value = 'light';
    themeSelect.listeners.change({ target: themeSelect });
    const resizeHandle = descendants(tray, node => node.classList?.contains('plenti-tray-resize'))[0];
    assert.equal(tray.style.width, '410px', 'saved tray width restored');
    assert.equal(body.style.values['--plenti-tray-width'], '410px', 'site offset follows saved tray width');
    tray.getBoundingClientRect = () => ({ right: 410 });
    resizeHandle.listeners.mousedown({ clientX: 410, preventDefault() {} });
    assert.ok(body.classList.contains('plenti-tray-resizing'));
    document.listeners.mousemove({ clientX: 460 });
    assert.equal(tray.style.width, '460px', 'drag resizes the tray');
    assert.equal(body.style.values['--plenti-tray-width'], '460px', 'drag resizes the site offset');
    document.listeners.mouseup();
    assert.equal(storage.get('plenti_tray_width'), '460', 'resized width saved');
    assert.equal(body.classList.contains('plenti-tray-resizing'), false);
    window.user.logout();
    assert.equal(body.classList.contains('plenti-admin-active'), false, 'logged out');
    window.user.login();
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(body.classList.contains('plenti-admin-active'), true, 'logged in again');

    window.cmsTest.setTrayOpen(true);
    assert.equal(storage.get('plenti_cms_open_tray'), '1', 'open state saved for navigation');
    assert.ok(body.classList.contains('plenti-tray-open'));
    assert.ok(body.classList.contains('plenti-tray-form'));
    window.cmsTest.state.trayInfoMode = true;
    window.cmsTest.syncBodyClasses();
    assert.ok(body.classList.contains('plenti-tray-info'));
    assert.equal(body.classList.contains('plenti-tray-form'), false);
    window.cmsTest.state.trayInfoMode = false;
    window.cmsTest.state.traySettingsMode = true;
    window.cmsTest.syncBodyClasses();
    assert.ok(body.classList.contains('plenti-tray-settings'));
    assert.equal(body.classList.contains('plenti-tray-form'), false);
    window.cmsTest.state.traySettingsMode = false;
    window.cmsTest.state.trayJsonMode = true;
    window.cmsTest.syncBodyClasses();
    assert.ok(body.classList.contains('plenti-tray-code'));
    assert.equal(body.classList.contains('plenti-tray-info'), false);

    // Model Pattr replacing body classes when a JSON edit reassigns content.
    body.className = 'site-class';
    window.cmsTest.liveUpdate('title', 'Edited');
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.ok(body.classList.contains('plenti-admin-active'), 'live update preserves admin state');
    assert.ok(body.classList.contains('plenti-tray-open'), 'live update preserves tray state');
    assert.ok(body.classList.contains('plenti-tray-code'), 'live update preserves JSON view state');
    assert.ok(body.classList.contains('site-class'), 'live update preserves site classes');

    const previewTarget = new Element('section');
    previewTarget.scrollCalls = [];
    previewTarget.scrollIntoView = options => previewTarget.scrollCalls.push(options);
    previewTarget.bounds = { top: 0, bottom: 1200 };
    previewTarget.getBoundingClientRect = () => previewTarget.bounds;
    previewTarget.setAttribute('p-for-key', 's1:1');
    previewTarget.setAttribute('p-comp-node', './components/hero.pico');
    window.cmsTest.state.trayFields = { sections: [
        { name: 'quote', fields: { quote: 'First' } },
        { name: 'hero', fields: { headline: 'Second' } },
    ] };
    const componentLoop = new Element('template');
    componentLoop.setAttribute('p-for', 'section of components');
    const componentAnchor = new Element('template');
    componentAnchor.setAttribute('p-comp', '`./components/${section.name}.pico`');
    componentLoop.setAttribute('p-for-scope-id', 's1');
    document.body.appendChild(componentLoop);
    componentAnchor.setAttribute('p-for-key', 's1:1');
    componentAnchor.nextElementSibling = previewTarget;
    document.querySelectorAll = selector => {
        if (selector === 'template[p-comp]') return [componentAnchor];
        if (selector === 'template[p-for]') return [componentLoop];
        return [];
    };
    assert.equal(window.cmsTest.componentPreviewTarget('sections.1.fields.headline'), previewTarget, 'repeatable component path resolves to its own section');
    window.cmsTest.focusPreview('sections.1.fields.headline');
    assert.equal(previewTarget.scrollCalls.length, 1, 'autofocus and highlight scroll the edited section');
    assert.ok(previewTarget.classList.contains('plenti-preview-highlight'), 'highlight preference outlines the edited section');
    const previewField = new Element('div');
    window.cmsTest.bindPreviewFocus(previewField, 'sections.1.fields.headline');
    previewField.listeners.focusin();
    assert.equal(previewTarget.scrollCalls.length, 1, 'focusing an already-visible component preserves manual scrolling');
    previewField.listeners.click();
    assert.equal(previewTarget.scrollCalls.length, 1, 'clicking a focused tall component does not recenter it');
    delete componentAnchor.attributes['p-for-key'];
    window.cmsTest.state.previewFocusKey = null;
    window.cmsTest.focusPreview('sections.1.fields.headline');
    assert.equal(previewTarget.scrollCalls.length, 2, 'preview targeting survives Pattr removing anchor keys after a live edit');
    previewSelect.value = 'manual';
    previewSelect.listeners.change({ target: previewSelect });
    window.cmsTest.focusPreview('sections.1.fields.headline');
    assert.equal(previewTarget.scrollCalls.length, 2, 'manual scroll leaves the preview position unchanged');
    previewSelect.value = 'autofocus';
    previewSelect.listeners.change({ target: previewSelect });
    previewTarget.bounds = { top: -1300, bottom: -100 };
    window.cmsTest.focusPreview('sections.1.fields.headline');
    assert.equal(previewTarget.scrollCalls.length, 3, 'editing a component scrolled completely out of view restores its position');
    document.querySelectorAll = () => [];

    window.cmsTest.state.data.env.routes = { _index: '/:filename', about: '/:filename', pages: '/:filename' };
    assert.equal(window.cmsTest.computePath('about', 'about', {}), '/about', 'filename route uses the extensionless basename');
    assert.equal(window.cmsTest.computePath('_index', '_index', {}), '/', 'root index filename resolves to the homepage');
    assert.equal(window.cmsTest.computePath('pages', 'pages/_index', {}), '/', 'nested index filename resolves to an empty segment');
    window.cmsTest.state.data.env.routes = {};

    const article = { type: 'articles', path: '/news/launch/', filepath: 'articles/launch.json', fields: { title: 'Product Launch' } };
    assert.equal(window.cmsTest.matchesContentSearch(article, ''), true, 'empty search matches all content');
    assert.equal(window.cmsTest.matchesContentSearch(article, 'PRODUCT news'), true, 'search is case-insensitive and matches multiple terms');
    assert.equal(window.cmsTest.matchesContentSearch(article, 'articles/launch.json'), true, 'search matches filenames');
    assert.equal(window.cmsTest.matchesContentSearch(article, 'missing'), false, 'search rejects non-matches');
    assert.equal(window.cmsTest.isSingleType({ filepath: '_index.json' }), true, 'root index is a single type');
    assert.equal(window.cmsTest.isSingleType({ filepath: 'about.json' }), true, 'top-level content is a single type');
    assert.equal(window.cmsTest.isSingleType({ filepath: 'pages/_index.json' }), false, 'collection index retains add action');
    assert.equal(window.cmsTest.isSingleType(article), false, 'collection content retains add action');

    const sourceFields = {
        title: 'Component page',
        sections: [
            { name: 'hero', fields: { eyebrow: 'News', headline: 'Welcome', subheadline: 'Details', settings: { theme: 'dark', alignment: 'left' } } },
        ],
    };
    const ordered = window.cmsTest.orderedFields({
        fieldOrder: ['title', 'sections'],
        fields: { sections: [{ fields: { alignment: 'sorted map placeholder' }, name: 'hero' }], title: 'Component page' },
        sourceFields,
    });
    assert.equal(JSON.stringify(ordered), JSON.stringify(sourceFields), 'source fields retain component and nested object key order');
    const edited = JSON.parse(JSON.stringify(ordered));
    edited.sections[0].fields.headline = 'Updated';
    assert.equal(JSON.stringify(window.cmsTest.orderedFields({}, edited)), JSON.stringify(edited), 'edits retain nested component key order when saved');

    const componentSchema = {
        components: { type: 'component', options: { allowed: ['hero', 'cta'] } },
    };
    window.cmsTest.state.data.components = {
        hero: { name: 'hero', fields: { headline: 'Default heading' } },
        cta: { name: 'cta', fields: { label: 'Learn more' } },
    };
    window.cmsTest.state.data.componentSchemas = {
        hero: { headline: { type: 'textarea', options: { label: 'Hero heading' } } },
    };
    const componentValue = [{ name: 'hero', fields: { headline: 'Welcome' } }];
    let editedComponents;
    const componentEditor = window.cmsTest.componentInput(componentValue, value => { editedComponents = value; }, componentSchema, 'components');
    assert.equal(descendants(componentEditor, node => node.classList?.contains('plenti-component')).length, 1);
    const selectedHero = descendants(componentEditor, node => node.tag === 'option' && node.value === 'hero')[0];
    assert.ok(selectedHero, 'allowed component is available');
    assert.equal(selectedHero.attributes.selected, 'selected', 'name selects the wrapped component schema');
    const labels = descendants(componentEditor, node => node.tag === 'label').map(textContent);
    assert.ok(labels.includes('Hero heading'), 'component _fieldtypes.json labels are applied');
    const headline = descendants(componentEditor, node => node.tag === 'textarea')[0];
    assert.ok(headline, 'component _fieldtypes.json input type is applied');
    headline.value = 'Updated heading';
    headline.listeners.input({ target: headline });
    assert.equal(editedComponents[0].fields.headline, 'Updated heading');
    assert.equal(JSON.stringify(window.cmsTest.componentDefaults('hero', false)), JSON.stringify({ name: 'hero', fields: { headline: 'Default heading' } }), 'new components retain name/fields defaults');
    console.log('PASS component arrays use allowed names and per-component field schemas');

    window.cmsTest.state.data.content = [article];
    window.cmsTest.state.data.defaults = { articles: { title: 'Default title', summary: 'Summary', published: false }, empty: {} };
    assert.equal(window.cmsTest.startingContent('articles').source, 'defaults', 'defaults take precedence over existing content');
    assert.equal(window.cmsTest.startingContent('articles').fields.title, 'Default title');
    assert.equal(window.cmsTest.startingContent('articles').fieldOrder.join(','), 'title,summary,published', 'defaults retain their original field order');
    assert.equal(window.cmsTest.startingContent('empty').source, 'defaults', 'empty defaults are still valid');
    delete window.cmsTest.state.data.defaults.articles;
    assert.equal(window.cmsTest.startingContent('articles').source, 'existing', 'existing content is an available fallback');
    assert.equal(window.cmsTest.startingContent('articles').fields.title, 'Product Launch');
    assert.equal(window.cmsTest.startingContent('missing'), null, 'missing type has no starting content');

    window.cmsTest.createItemStub('articles', 'copy', { title: 'Draft title' });
    assert.equal(window.location.href, '/news/launch/#add/articles/copy', 'draft loads a same-type template host');
    const storedDraft = JSON.parse(storage.get('plenti_cms_draft'));
    assert.equal(storedDraft.path, '/copy', 'draft retains its computed final path');
    window.location.href = '/#add/articles/copy';
    window.location.pathname = '/';
    window.location.hash = '#add/articles/copy';
    window.cmsTest.restoreDraft();
    assert.equal(window.location.href, '/news/launch/#add/articles/copy', 'homepage draft reload retrieves its type template host');
    window.location.pathname = '/news/launch/';
    window.cmsTest.state.data.content = [article];
    window.cmsTest.state.trayItem = null;
    window.cmsTest.restoreDraft();
    assert.equal(window.cmsTest.currentPageItem().fields.title, 'Draft title', 'draft replaces host content for template rendering');
    assert.equal(data.content.fields.title, 'Draft title', 'restored draft updates the live Pattr binding');
    assert.equal(window.location.href, '/#add/articles/copy', 'visible URL identifies a homepage draft, not the host page');
    delete window.location.hash;
    storage.delete('plenti_cms_draft');
    window.cmsTest.state.data.content = [];
    window.cmsTest.state.trayItem = null;

    window.cmsTest.setTrayOpen(false);
    assert.equal(storage.has('plenti_cms_open_tray'), false, 'closed state saved for navigation');
    for (const name of ['plenti-tray-open', 'plenti-tray-form', 'plenti-tray-info', 'plenti-tray-code', 'plenti-tray-settings']) {
        assert.equal(body.classList.contains(name), false, name + ' removed when tray closes');
    }

    if (!reactiveBody && !trayOpen) {
        const saveStatus = new Element('span');
        const saveButton = new Element('button');
        window.cmsTest.state.trayItem = {
            type: 'pages', path: '/about', filepath: 'pages/about.json',
            fields: { title: 'About' },
        };
        window.cmsTest.state.trayFields = { title: 'Updated about' };
        const saving = window.cmsTest.saveTray(saveStatus, saveButton);
        assert.equal(saveButton.disabled, true, 'save button is disabled while saving');
        assert.equal(saveButton.textContent, 'Save', 'save button keeps a stable label while saving');
        assert.equal(saveButton.attributes['aria-busy'], 'true', 'save progress is exposed to assistive technology');
        assert.equal(await window.cmsTest.saveTray(saveStatus, saveButton), false, 'a second save is ignored while one is pending');
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(saveRequests, 1, 'repeated clicks create only one request');
        resolveSave({ ok: true });
        assert.equal(await saving, true, 'successful save resolves');
        assert.equal(saveButton.textContent, 'Saved', 'save button confirms success');
        assert.equal(saveButton.disabled, true, 'success state cannot immediately trigger another save');
        assert.ok(saveButton.classList.contains('plenti-save-success'));
        assert.equal(saveButton.attributes['aria-busy'], 'false');
        await new Promise(resolve => setTimeout(resolve, 2050));
        assert.equal(saveButton.textContent, 'Save', 'success feedback resets to the normal action');
        assert.equal(saveButton.disabled, false, 'save button becomes available after success feedback');

        const failedSave = window.cmsTest.saveTray(saveStatus, saveButton);
        await new Promise(resolve => setImmediate(resolve));
        rejectSave(new Error('network unavailable'));
        assert.equal(await failedSave, false, 'failed save resolves without an unhandled rejection');
        assert.equal(saveButton.disabled, false, 'failed save can be retried');
        assert.equal(saveButton.textContent, 'Save', 'failed save restores the action label');
        assert.equal(saveStatus.textContent, 'Error: network unavailable', 'failure remains visible in the status');
        console.log('PASS save button progress, duplicate protection, success, and retry states');
    }
}

await scenario(true);
console.log('PASS auth state survives reactive body class updates');
await scenario(false);
console.log('PASS auth state with a static body and persistent CMS container');
await scenario(true, true);
console.log('PASS open tray is restored after navigation');
console.log('PASS tray view classes and JSON live updates preserve body state');
