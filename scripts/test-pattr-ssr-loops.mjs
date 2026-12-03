// Run: node scripts/test-pattr-ssr-loops.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const window = {};
const document = {
    documentElement: { tagName: 'HTML', attributes: [], children: [], hasAttribute: () => false },
    getElementById: () => null,
};
const source = await readFile(new URL('../defaults/core/pattr.js', import.meta.url), 'utf8');
vm.runInNewContext(source.replace(',window.Pattr.start();', ''), {
    window, document, console, setTimeout, clearTimeout,
});

const element = attributes => ({
    tagName: 'A',
    attributes: Object.entries(attributes).map(([name, value]) => ({ name, value })),
    children: [],
    hasAttribute(name) { return this.attributes.some(attr => attr.name === name); },
    getAttribute(name) { return this.attributes.find(attr => attr.name === name)?.value ?? null; },
    setAttribute(name, value) {
        const attr = this.attributes.find(attr => attr.name === name);
        if (attr) attr.value = String(value);
        else this.attributes.push({ name, value: String(value) });
    },
});

// SSR emits keyed items even when a hidden ancestor prevents their loop from
// hydrating. A later reactive walk must not evaluate their item-scoped bindings.
const pending = element({
    'p-for-key': 's1:0',
    'p-attr:href': 'item.href',
    'p-text': '`${item.label}`',
});
pending.setAttribute('href', '/');
pending.innerText = 'Home';
assert.doesNotThrow(() => window.Pattr.walkDom(pending, {}));
assert.equal(pending.getAttribute('href'), '/');
assert.equal(pending.innerText, 'Home');

// Hydration still owns and evaluates the same SSR item once its loop is reached.
window.Pattr.walkDom(pending, { item: { href: '/hydrated', label: 'Hydrated' } }, true);
assert.equal(pending.getAttribute('href'), '/hydrated');
assert.equal(pending.innerText, 'Hydrated');

// Client-rendered loop components remain reactive during later root walks.
const rendered = element({ 'p-for-key': 's2:0', 'p-text': '`${item.label}`' });
rendered._forTemplate = {};
rendered._p_forKey = 's2:0';
rendered._pCompRoot = true;
window.Pattr.walkDom(rendered, { item: { label: 'Updated' } });
assert.equal(rendered.innerText, 'Updated');

console.log('PASS reactive walks skip unhydrated SSR loop items');
console.log('PASS hydration and rendered loop component updates still run');
