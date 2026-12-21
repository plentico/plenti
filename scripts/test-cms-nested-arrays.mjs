// Run: node scripts/test-cms-nested-arrays.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

class Element {
    constructor(tag) {
        this.tag = tag;
        this.children = [];
        this.className = '';
        this.style = {};
        this.attributes = {};
        this.textContent = '';
    }
    appendChild(child) { this.children.push(child); if (child && typeof child === 'object') child.parentNode = this; return child; }
    replaceChild(child, existing) {
        const index = this.children.indexOf(existing);
        this.children[index] = child;
        child.parentNode = this;
        existing.parentNode = null;
        return existing;
    }
    insertBefore(child, reference) {
        this.children = this.children.filter(existing => existing !== child);
        const index = reference ? this.children.indexOf(reference) : -1;
        this.children.splice(index < 0 ? this.children.length : index, 0, child);
        child.parentNode = this;
        return child;
    }
    get nextSibling() { return this.parentNode?.children[this.parentNode.children.indexOf(this) + 1] || null; }
    addEventListener(name, handler) { (this.listeners ||= {})[name] = handler; }
    setAttribute(name, value) { this.attributes[name] = value; }
    getAttribute(name) { return this.attributes[name]; }
    querySelectorAll(selector) {
        const className = selector.split(' ').pop().slice(1).split('[')[0];
        const matches = descendants(this, node => node.className?.split(/\s+/).includes(className));
        return selector.startsWith(':scope >') ? matches.filter(node => node.parentNode === this) : matches;
    }
    querySelector(selector) {
        if (selector.includes('[title=')) {
            const title = selector.match(/title="([^"]+)"/)[1];
            return descendants(this, node => node.attributes?.title === title)[0];
        }
        return this.querySelectorAll(selector)[0];
    }
    getBoundingClientRect() { return { top: this.top || 0 }; }
    set innerHTML(value) { if (value === '') this.children = []; }
}
const text = node => node.text ? node.text : [node.textContent, ...node.children.map(text)].join('');
const descendants = (node, predicate, found = []) => {
    if (predicate(node)) found.push(node);
    (node.children || []).forEach(child => { if (child) descendants(child, predicate, found); });
    return found;
};
const byClass = (node, name) => descendants(node, child => child.className?.split(/\s+/).includes(name));

const document = {
    readyState: 'loading',
    body: new Element('body'),
    documentElement: new Element('html'),
    addEventListener() {},
    createElement: tag => new Element(tag),
    createTextNode: value => ({ text: value }),
};
const window = { pageYOffset: 0, scrollTo() {} };
let source = await readFile(new URL('../defaults/core/cms/cms.js', import.meta.url), 'utf8');
source = source.replace(/\}\)\(\);\s*$/, '  window.arrayTest = { renderArrayField, componentInput, remapArrayOpenState, state };\n})();');
vm.runInNewContext(source, { window, document, setTimeout });

const rows = [[
    { image: { alt: '', height: '768', url: '/image.jpg', width: '1024' }, title: 'Brain & Body', url: '/brain-body' },
    { image: { alt: 'Alt', height: '2400', url: '/image-2.jpg', width: '3600' }, title: 'Public Health', url: '/public-health' },
    { image: null, title: 'Notes', url: '/notes' },
]];
const tray = new Element('div');
const root = window.arrayTest.renderArrayField(tray, null, 'consequence_rows', 'consequence_rows', rows, () => {}, {});

assert.equal(byClass(root, 'plenti-array').length, 1, 'outer row group has no redundant nested Items wrapper');
assert.equal(byClass(root, 'plenti-array-item').length, 4, 'one row plus three reorderable cards');
assert.equal(byClass(root, 'plenti-array-items').every(group => group.style.display !== 'none'), true, 'outer cards exclusively control nested content visibility');
assert.equal(byClass(root, 'plenti-array-remove').length, 4, 'nested cards have remove controls');
assert.equal(byClass(root, 'plenti-field-nested').length, 0, 'object values do not use the legacy nested fieldset by default');
assert.equal(byClass(root, 'plenti-group').length, 2, 'object values render collapsible groups by default');
const labels = byClass(root, 'plenti-group-header').map(field => text(field));
assert.ok(labels.every(label => label.includes('image')), 'default object groups retain their field labels');
const scalarLabels = descendants(root, node => node.tag === 'label').map(text);
for (const name of ['alt', 'height', 'url', 'width', 'title']) {
    assert.ok(scalarLabels.includes(name), name + ' field is rendered');
}
assert.equal(byClass(root, 'plenti-field').filter(field => text(field.children[0]) === 'image' && !field.className.includes('plenti-field-nested')).length, 1, 'null image remains editable');
console.log('PASS nested arrays render complete reorderable/removable component groups');
console.log('PASS nested objects render recursively, including null values');

const reorderRows = [{ title: 'First' }, { title: 'Second' }, { title: 'Third' }];
const beforeReorder = reorderRows.map(item => ({ item }));
window.arrayTest.state.trayItemOpen = { 'rows': true, 'rows.0': true, 'rows.1': false, 'other.0': true };
window.arrayTest.state.trayArrayOpen = { 'rows': true, 'rows.0.cards': true, 'rows.2.cards': true };
reorderRows.unshift(reorderRows.splice(1, 1)[0]);
window.arrayTest.remapArrayOpenState('rows', beforeReorder, reorderRows);
assert.equal(JSON.stringify(window.arrayTest.state.trayItemOpen), JSON.stringify({ 'rows': true, 'rows.1': true, 'rows.0': false, 'other.0': true }), 'item expansion follows reordered items and preserves parent state');
assert.equal(JSON.stringify(window.arrayTest.state.trayArrayOpen), JSON.stringify({ 'rows': true, 'rows.1.cards': true, 'rows.2.cards': true }), 'nested array expansion follows reordered items');
console.log('PASS recursive array reorders preserve parent, item, and nested group expansion');

const fieldsParent = new Element('div');
fieldsParent.appendChild(root);
const fieldsBody = byClass(root, 'plenti-array-items')[1];
fieldsBody.style.display = '';
const nestedCards = fieldsBody.children.filter(child => child.className?.split(/\s+/).includes('plenti-array-item'));
nestedCards.forEach((card, index) => { card.top = index * 100; });
byClass(nestedCards[1], 'plenti-array-move').find(button => button.attributes.title === 'Move up').listeners.click();
assert.equal(root.parentNode, fieldsParent, 'reorder does not replace the parent fields component');
assert.equal(fieldsBody.style.display !== 'none', true, 'reorder preserves parent array expansion');
assert.deepEqual(Array.from(rows[0], item => item.title), ['Public Health', 'Brain & Body', 'Notes'], 'arrow reorder updates recursive array data');
assert.deepEqual(fieldsBody.children.filter(child => child.className?.split(/\s+/).includes('plenti-array-item')).map(card => byClass(card, 'plenti-array-item-label')[0].textContent), ['Public Health', 'Brain & Body', 'Notes'], 'in-place reorder updates labels');
assert.equal(byClass(fieldsBody.children[0], 'plenti-array-move').find(button => button.attributes.title === 'Move up').disabled, true, 'first moved item disables move up');
assert.equal(byClass(fieldsBody.children[2], 'plenti-array-move').find(button => button.attributes.title === 'Move down').disabled, true, 'last item disables move down');
console.log('PASS recursive arrow reorder keeps the parent fields component and expansion intact');

let currentCards = fieldsBody.children.filter(child => child.className?.split(/\s+/).includes('plenti-array-item'));
byClass(currentCards[2], 'plenti-array-move').find(button => button.attributes.title === 'Move up').listeners.click();
currentCards = fieldsBody.children.filter(child => child.className?.split(/\s+/).includes('plenti-array-item'));
byClass(currentCards[2], 'plenti-array-move').find(button => button.attributes.title === 'Move up').listeners.click();
assert.deepEqual(Array.from(rows[0], item => item.title), ['Public Health', 'Brain & Body', 'Notes'], 'repeated moves use each card’s current index, not its original index');
assert.equal(byClass(root, 'plenti-array-items')[0].children.at(-1).className, 'plenti-array-add', 'repeated reordering always leaves the add button last');
console.log('PASS repeated recursive reorders use live indexes and preserve add-row position');

const liveEditRows = [{ title: 'First' }, { title: 'Second' }];
const liveEditCommits = [];
const liveEditRoot = window.arrayTest.renderArrayField(tray, null, 'live_rows', 'live_rows', liveEditRows, path => liveEditCommits.push(path), {});
byClass(byClass(liveEditRoot, 'plenti-array-item')[0], 'plenti-array-move').find(button => button.attributes.title === 'Move down').listeners.click();
assert.deepEqual(liveEditRows.map(item => item.title), ['Second', 'First'], 'the edited item moves to its new array index');
assert.equal(liveEditCommits.at(-1), 'live_rows.1', 'reorder commit focuses the item destination after the live render');
const movedTitle = descendants(byClass(liveEditRoot, 'plenti-array-item')[1], node => node.tag === 'input' && node.value === 'First')[0];
movedTitle.value = 'First edited';
movedTitle.listeners.input({ target: movedTitle });
assert.equal(liveEditCommits.at(-1), 'live_rows.1.title', 'editing after reorder commits and focuses the live item path');
assert.equal(liveEditRows[1].title, 'First edited', 'the existing input updates the moved item');
const dragCards = byClass(liveEditRoot, 'plenti-array-item');
const dragHeader = byClass(dragCards[1], 'plenti-array-item-header')[0];
dragCards[1].classList = { add() {}, remove() {} };
dragHeader.listeners.dragstart({ dataTransfer: { setData() {} } });
dragCards[0].listeners.dragover({ dataTransfer: {}, clientY: 0, preventDefault() {} });
assert.equal(liveEditCommits.at(-1), false, 'dragover updates the preview without triggering intermediate focus');
console.log('PASS preview focus and subsequent edits follow reordered array items');

const nestedRoot = window.arrayTest.renderArrayField(tray, null, 'nested_rows', 'nested_rows', [[rows[0][0]]], () => {}, {
    image: { type: 'nested' },
});
assert.equal(byClass(nestedRoot, 'plenti-field-nested').length, 1, 'nested override preserves the indented object fieldset');
assert.equal(byClass(nestedRoot, 'plenti-nested-body').length, 1, 'nested override preserves its indented body styling');
assert.equal(byClass(nestedRoot, 'plenti-group').length, 0, 'nested override does not render a collapsible group');
console.log('PASS nested field type preserves the non-collapsible object presentation');

window.arrayTest.state.data = { env: { media: 'media' }, components: { hero: { name: 'hero', fields: { headline: 'Default heading' } } } };
const addedComponents = [];
const addRoot = window.arrayTest.renderArrayField(tray, null, 'added_components', 'added_components', addedComponents, () => {}, {
    added_components: { type: 'component', options: { allowed: ['hero'] } },
});
const addParent = new Element('div');
addParent.appendChild(addRoot);
byClass(addRoot, 'plenti-array-add')[0].listeners.click();
assert.equal(addedComponents.length, 1, 'add button inserts a component');
assert.equal(addParent.children[0] !== addRoot, true, 'add refreshes the affected array group');
assert.equal(addParent.children[0].className, 'plenti-array', 'replacement remains attached to the original parent');
console.log('PASS add refreshes only its array group without replacing the parent component');

window.arrayTest.state.data = {
    env: { media: 'media' },
    components: {
        hero: { name: 'hero', fields: { headline: 'Default heading', cards: [{ title: 'Default card', text: 'Default text' }] } },
        cta: { name: 'cta', fields: { label: 'Learn more' } },
    },
    componentSchemas: {
        hero: {
            name: { type: 'text', options: { disabled: true } },
            headline: { type: 'textarea', options: { label: 'Hero heading' } },
            'props.variant': { type: 'select', options: { choices: ['light', 'surface'] } },
            'settings.layout': { type: 'select', options: { choices: ['basic', 'gallery', 'media'] } },
        },
    },
    componentPreviews: { hero: '<h1>Hero</h1>', cta: '<button>CTA</button>' },
};
const components = [{ name: 'hero', fields: { headline: 'Welcome', variant: 'light', settings: { layout: 'basic', enabled: true }, cards: [{ title: 'Card one', text: 'First text' }, { title: 'Card two', text: 'Second text' }] } }];
const componentRoot = window.arrayTest.renderArrayField(tray, null, 'components', 'components', components, () => {}, {
    components: { type: 'component', options: { allowed: ['hero', 'cta'] } },
});
assert.ok(descendants(componentRoot, node => node.tag === 'label').map(text).includes('Hero heading'), 'array items use their component field schema');
assert.equal(descendants(componentRoot, node => node.tag === 'textarea').length, 1, 'array items use their component input types');
assert.equal(byClass(componentRoot, 'plenti-array').length, 2, 'arrays nested under component fields use structured-array editors');
assert.equal(byClass(componentRoot, 'plenti-array-item').length, 3, 'component and both nested cards render as item cards');
assert.equal(descendants(componentRoot, node => node.tag === 'input' && String(node.value).includes('[object Object]')).length, 0, 'nested object arrays never render as comma-joined text');
assert.ok(byClass(componentRoot, 'plenti-group').length >= 1, 'objects inside components are collapsible groups by default');
assert.ok(byClass(componentRoot, 'plenti-group-header').map(text).some(label => label.includes('settings')), 'component object groups retain their labels');
assert.equal(descendants(componentRoot, node => node.tag === 'input' && node.value === 'hero')[0].attributes.disabled, 'disabled', 'component identity fields honor disabled schema options');
const variantSelect = descendants(componentRoot, node => node.tag === 'select' && node.children.some(child => child.value === 'surface'))[0];
const layoutSelect = descendants(componentRoot, node => node.tag === 'select' && node.children.some(child => child.value === 'gallery'))[0];
assert.ok(variantSelect, 'fields.variant renders a select with its configured choices');
assert.equal(variantSelect.children.find(child => child.attributes.selected).value, 'light');
assert.ok(layoutSelect, 'fields.layout renders a select with its configured choices');
assert.equal(layoutSelect.children.find(child => child.attributes.selected).value, 'basic');
componentRoot.children[1].children.find(child => child.className?.split(/\s+/).includes('plenti-array-add')).listeners.click();
const pickerText = text(document.body);
assert.ok(byClass(document.body, 'plenti-component-choice').length === 2, 'allowed components populate the plus-button picker');
const preview = byClass(document.body, 'plenti-component-preview')[0];
preview.clientWidth = 240;
preview.clientHeight = 180;
const previewFrame = preview.children[0];
previewFrame.listeners.load();
assert.equal(previewFrame.style.width, '1200px', 'preview uses a desktop-width viewport');
assert.equal(previewFrame.style.height, '900px', 'preview height compensates for its scale');
assert.equal(previewFrame.style.transform, 'scale(0.2)', 'desktop preview scales to the available card width');
assert.equal(pickerText.includes('Use existing component as starting point'), false, 'allowed components do not show the missing-schema fallback');
assert.equal(pickerText.includes('Missing _fieldtypes.json entry'), false, 'allowed components do not show a schema warning');
const search = byClass(document.body, 'plenti-component-search')[0];
assert.equal(search.attributes['aria-label'], 'Search components', 'component picker has an accessible search input');
search.value = 'CTA';
search.listeners.input();
assert.equal(byClass(document.body, 'plenti-component-choice').filter(choice => choice.style.display !== 'none').length, 1, 'component search filters choices case-insensitively');
search.value = 'missing';
search.listeners.input();
assert.equal(byClass(document.body, 'plenti-component-empty')[0].style.display, 'block', 'component search shows an empty state');
console.log('PASS component array plus button uses allowed components and their field schemas');
console.log('PASS component picker searches choices and reports empty results');

const explicitComponents = window.arrayTest.componentInput(components, () => {}, {
    components: { type: 'component', options: { allowed: ['hero', 'cta'] } },
}, 'components');
assert.equal(byClass(explicitComponents, 'plenti-array-item').length, 1, 'explicit component arrays use the standard item card');
assert.equal(byClass(explicitComponents, 'plenti-array-remove').length, 1, 'explicit component arrays use the standard remove control');
assert.equal(byClass(explicitComponents, 'plenti-component-array-add').length, 1, 'the add row does not reuse the square plus-button class');
assert.equal(byClass(explicitComponents, 'plenti-array-add').length, 0, 'component-array layout cannot collide with generic add-button styles');
assert.ok(byClass(explicitComponents, 'plenti-array-item-label').length === 1, 'component names use the standard item label style');
console.log('PASS explicit component arrays use consistent card and add-row markup');
