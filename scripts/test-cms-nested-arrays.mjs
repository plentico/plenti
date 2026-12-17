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
    addEventListener(name, handler) { (this.listeners ||= {})[name] = handler; }
    setAttribute(name, value) { this.attributes[name] = value; }
    getAttribute(name) { return this.attributes[name]; }
    querySelectorAll(selector) {
        const className = selector.split(' ').pop().slice(1);
        return descendants(this, node => node.className?.split(/\s+/).includes(className));
    }
    set innerHTML(value) { if (value === '') this.children = []; }
}
const text = node => node.text ? node.text : [node.textContent, ...node.children.map(text)].join('');
const descendants = (node, predicate, found = []) => {
    if (predicate(node)) found.push(node);
    (node.children || []).forEach(child => descendants(child, predicate, found));
    return found;
};
const byClass = (node, name) => descendants(node, child => child.className?.split(/\s+/).includes(name));

const document = {
    readyState: 'loading',
    body: new Element('body'),
    addEventListener() {},
    createElement: tag => new Element(tag),
    createTextNode: value => ({ text: value }),
};
const window = {};
let source = await readFile(new URL('../defaults/core/cms/cms.js', import.meta.url), 'utf8');
source = source.replace(/\}\)\(\);\s*$/, '  window.arrayTest = { renderArrayField, state };\n})();');
vm.runInNewContext(source, { window, document });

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
const labels = byClass(root, 'plenti-field-nested').map(field => text(field.children[0]));
assert.deepEqual(labels, ['image', 'image'], 'object values render labeled nested fieldsets');
const scalarLabels = descendants(root, node => node.tag === 'label').map(text);
for (const name of ['alt', 'height', 'url', 'width', 'title']) {
    assert.ok(scalarLabels.includes(name), name + ' field is rendered');
}
assert.equal(byClass(root, 'plenti-field').filter(field => text(field.children[0]) === 'image' && !field.className.includes('plenti-field-nested')).length, 1, 'null image remains editable');
console.log('PASS nested arrays render complete reorderable/removable component groups');
console.log('PASS nested objects render recursively, including null values');

window.arrayTest.state.data = {
    components: {
        hero: { name: 'hero', fields: { headline: 'Default heading' } },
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
const components = [{ name: 'hero', fields: { headline: 'Welcome', variant: 'light', layout: 'basic' } }];
const componentRoot = window.arrayTest.renderArrayField(tray, null, 'components', 'components', components, () => {}, {
    components: { type: 'component', options: { allowed: ['hero', 'cta'] } },
});
assert.ok(descendants(componentRoot, node => node.tag === 'label').map(text).includes('Hero heading'), 'array items use their component field schema');
assert.equal(descendants(componentRoot, node => node.tag === 'textarea').length, 1, 'array items use their component input types');
assert.equal(descendants(componentRoot, node => node.tag === 'input' && node.value === 'hero')[0].attributes.disabled, 'disabled', 'component identity fields honor disabled schema options');
const variantSelect = descendants(componentRoot, node => node.tag === 'select' && node.children.some(child => child.value === 'surface'))[0];
const layoutSelect = descendants(componentRoot, node => node.tag === 'select' && node.children.some(child => child.value === 'gallery'))[0];
assert.ok(variantSelect, 'fields.variant renders a select with its configured choices');
assert.equal(variantSelect.children.find(child => child.attributes.selected).value, 'light');
assert.ok(layoutSelect, 'fields.layout renders a select with its configured choices');
assert.equal(layoutSelect.children.find(child => child.attributes.selected).value, 'basic');
byClass(componentRoot, 'plenti-array-add')[0].listeners.click();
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
