// Run: node scripts/test-cms-field-types.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

let source = await readFile(new URL('../defaults/core/cms/cms.js', import.meta.url), 'utf8');
source = source.replace(/\}\)\(\);\s*$/, '  window.fieldTypes = { schemaType, isMediaPath, isStructuredArray, fieldOptions, fieldChoices, fieldInput, referenceValue, referenceItems, applyFieldDefaults, fieldLabel, arrayGroupOpen, formatMediaValue, mediaPreviewPath, mediaRelativePath, mediaPath, richTextLinkDialog, formatRichHeading, clearRichFormatting, setData: data => { state.data = data; } };\n})();');
const window = { innerWidth: 1024 };
const execCommands = [];
const documentBody = { children: [], appendChild(child) { child.parentElement = this; this.children.push(child); } };
vm.runInNewContext(source, {
    window,
    document: {
        readyState: 'loading',
        body: documentBody,
        documentElement: { clientWidth: 1024 },
        addEventListener() {},
        removeEventListener() {},
        execCommand(command, showUI, value) { execCommands.push([command, value]); },
        createElement(tag) {
            const element = {
                nodeType: 1,
                tag,
                children: [],
                attributes: {},
                listeners: {},
                style: {},
                set innerHTML(value) { if (value === '') this.children = []; },
                classList: {
                    add(name) { this.owner.className = `${this.owner.className || ''} ${name}`.trim(); },
                    remove(name) { this.owner.className = (this.owner.className || '').split(/\s+/).filter(part => part !== name).join(' '); },
                },
                offsetWidth: 300,
                setAttribute(name, value) { this.attributes[name] = String(value); },
                getAttribute(name) { return this.attributes[name]; },
                addEventListener(name, handler) { this.listeners[name] = handler; },
                getBoundingClientRect() {
                    const top = this.parentElement ? this.parentElement.children.indexOf(this) * 30 : 0;
                    return { top, bottom: top + 30, left: 0, width: 300, height: 30 };
                },
                animate(frames, options) { this.animation = { frames, options }; },
                focus() { this.focused = true; },
                select() {},
                click() { if (this.listeners.click) this.listeners.click({ preventDefault() {}, target: this, currentTarget: this }); },
                get nextSibling() {
                    if (!this.parentElement) return null;
                    return this.parentElement.children[this.parentElement.children.indexOf(this) + 1] || null;
                },
                appendChild(child) {
                    assert.equal(child?.nodeType !== undefined, true, 'appendChild only accepts DOM nodes');
                    child.parentElement = this;
                    this.children.push(child);
                    return child;
                },
                insertBefore(child, sibling) {
                    if (child.parentElement) child.parentElement.children = child.parentElement.children.filter(item => item !== child);
                    const index = sibling ? this.children.indexOf(sibling) : this.children.length;
                    this.children.splice(index, 0, child);
                    child.parentElement = this;
                    return child;
                },
                remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(child => child !== this); },
            };
            element.classList.owner = element;
            return element;
        },
        createTextNode(text) { return { nodeType: 3, textContent: text }; },
    },
});
const { schemaType, isMediaPath, isStructuredArray, fieldOptions, fieldChoices, fieldInput, referenceValue, referenceItems, applyFieldDefaults, fieldLabel, arrayGroupOpen, formatMediaValue, mediaPreviewPath, mediaRelativePath, mediaPath, richTextLinkDialog, formatRichHeading, clearRichFormatting, setData } = window.fieldTypes;

assert.equal(schemaType({}, 'count', 165), 'number');
assert.equal(schemaType({}, 'settings', { enabled: true }), 'object');
assert.equal(schemaType({}, 'hero', '/media/hero.WEBP'), 'media');
assert.equal(schemaType({}, 'hero', 'media/document.pdf'), 'media');
assert.equal(schemaType({}, 'hero', 'media/file.txt'), 'text');
assert.equal(schemaType({ hero: 'text' }, 'hero', '/media/hero.png'), 'text');
assert.equal(schemaType({ 'settings.count': { type: 'text' } }, 'count', 165, 'settings.count'), 'text');
assert.equal(isMediaPath('/assets/image.png'), false);
assert.equal(mediaPreviewPath('/images/main.png'), '/media/images/main.png');
assert.equal(mediaPreviewPath('media/images/main.png'), '/media/images/main.png');
assert.equal(mediaPreviewPath('/media/images/main.png'), '/media/images/main.png');
assert.equal(mediaPreviewPath('https://example.com/main.png'), 'https://example.com/main.png');
assert.equal(formatMediaValue('/media/images/new.png'), '/media/images/new.png');
assert.equal(formatMediaValue('media/test/new.jpg', '/media/*'), 'test/new.jpg');
assert.equal(formatMediaValue('/media/another-folder/mypic.webp', '/media/another-folder/*.webp'), 'mypic');
assert.equal(formatMediaValue('/media/images/mypic.jpg', '/media/images/*.jpg'), 'mypic');
assert.equal(formatMediaValue('/media/images/mypic.jpg', '/media/images/*'), 'mypic.jpg');
assert.throws(() => formatMediaValue('/media/test/new.png', '/media/images/*.jpg'), /does not match pattern/);
assert.throws(() => formatMediaValue('/media/test/new.jpg', '/media/*/*.jpg'), /exactly one/);
assert.equal(mediaPreviewPath('test/new.jpg', '/media/*'), '/media/test/new.jpg');
assert.equal(mediaPreviewPath('mypic', '/media/another-folder/*.webp'), '/media/another-folder/mypic.webp');
assert.equal(mediaPreviewPath('mypic.jpg', '/media/images/*'), '/media/images/mypic.jpg');
assert.equal(mediaRelativePath('media/images/large/hero.jpg'), 'images/large/hero.jpg');
assert.equal(mediaRelativePath('/media/docs/guide.pdf'), 'docs/guide.pdf');
assert.equal(mediaRelativePath('/media/root.jpg'), 'root.jpg');
console.log('PASS media paths normalize for root and nested folder filters');
setData({ env: { media: 'assets' } });
assert.equal(isMediaPath('/assets/images/hero.jpg'), true);
assert.equal(isMediaPath('/media/images/hero.jpg'), false);
assert.equal(mediaRelativePath('/assets/images/large/hero.jpg'), 'images/large/hero.jpg');
assert.equal(mediaPath('images/large/hero.jpg'), 'assets/images/large/hero.jpg');
assert.equal(mediaPreviewPath('hero', '/assets/images/*.jpg'), '/assets/images/hero.jpg');
assert.equal(formatMediaValue('assets/images/hero.jpg', '/assets/images/*.jpg'), 'hero');
setData({ env: { media: 'static/uploads' } });
assert.equal(mediaPreviewPath('photo.jpg'), '/static/uploads/photo.jpg');
assert.equal(mediaRelativePath('static/uploads/images/photo.jpg'), 'images/photo.jpg');
setData(null);
console.log('PASS custom and nested media roots drive paths, inference, and patterns');
console.log('PASS media patterns save and restore their wildcard values');
const consequenceRows = [[
    { image: { alt: '', url: '/media/card.jpg' }, title: 'Brain & Body Alterations' },
    { image: { alt: '', url: '/media/card-2.jpg' }, title: 'Public Health' },
]];
assert.equal(isStructuredArray(consequenceRows), true, 'arrays of arrays use recursive groups');
assert.equal(isStructuredArray(consequenceRows[0]), true, 'arrays of objects use recursive groups');
assert.equal(isStructuredArray([{ title: 'Card' }, 'not an object']), false, 'mixed arrays retain scalar behavior');
console.log('PASS automatic number, object, and media field type inference');
console.log('PASS explicit and nested schema overrides take precedence');
console.log('PASS nested arrays are treated as recursive structured groups');

const schema = {
    status: { type: 'select', options: { choices: ['draft', 'published'], default: 'draft' } },
    featured: { type: 'boolean', options: { disabled: true, hidden: true, required: true } },
};
assert.deepEqual(fieldOptions(schema, 'featured'), { disabled: true, hidden: true, required: true });
assert.deepEqual(Array.from(fieldChoices(schema, 'status')), ['draft', 'published']);
const componentSchema = {
    'props.variant': { type: 'select', options: { choices: ['light', 'surface'] } },
    'settings.layout': { type: 'select', options: { choices: ['basic', 'gallery', 'media'] } },
};
assert.equal(schemaType(componentSchema, 'variant', 'light'), 'select');
assert.deepEqual(Array.from(fieldChoices(componentSchema, 'variant')), ['light', 'surface']);
assert.equal(schemaType(componentSchema, 'layout', 'basic'), 'select');
assert.deepEqual(Array.from(fieldChoices(componentSchema, 'layout')), ['basic', 'gallery', 'media']);
const nestedComponentSchema = {
    'fields.image.src': { type: 'select', options: { choices: ['small.jpg', 'large.jpg'] } },
};
assert.equal(schemaType(nestedComponentSchema, 'src', 'small.jpg', 'image.src'), 'select');
assert.deepEqual(Array.from(fieldChoices(nestedComponentSchema, 'src', 'image.src')), ['small.jpg', 'large.jpg']);
console.log('PASS nested component schema paths match their complete relative paths');
console.log('PASS component fields accept arbitrarily prefixed select schemas');
const nestedObject = fieldInput('seo', 'nested', { title: 'About', description: 'Description' }, () => {}, {
    seo: { type: 'nested', options: { label: 'SEO settings' } },
    'seo.description': { type: 'textarea' },
});
assert.equal(nestedObject.className, 'plenti-field-nested', 'nested fields use the legacy field class');
assert.equal(nestedObject.children[0].children[0].textContent, 'SEO settings');
assert.equal(nestedObject.children[1].className, 'plenti-nested-body');
assert.equal(nestedObject.children[1].children[1].children[1].tag, 'textarea', 'nested child overrides still apply');
console.log('PASS nested object field type renders labeled, non-collapsible fields');
const primitiveChoices = {
    level: { type: 'select', options: { choices: [1, 2] } },
    enabled: { type: 'select', options: { choices: [true, false] } },
};
const levelSelect = fieldInput('level', 'select', 1, () => {}, primitiveChoices);
assert.equal(levelSelect.children[0].children[0].textContent, '1');
const enabledSelect = fieldInput('enabled', 'select', true, () => {}, primitiveChoices);
assert.equal(enabledSelect.children[1].children[0].textContent, 'false');
console.log('PASS primitive select choices render as text nodes');
let textListValue;
const textList = fieldInput('tags', 'list_text', ['first', 'second'], value => { textListValue = value; }, {});
const textListRows = textList.children[0];
assert.equal(textListRows.children.length, 2);
assert.deepEqual(textListRows.children.map(row => row.children[1].value), ['first', 'second']);
textListRows.children[0].children[1].listeners.input({ target: { value: 'edited' } });
assert.deepEqual(Array.from(textListValue), ['edited', 'second'], 'editing saves a string array');
textListRows.children[0].children[3].click();
assert.deepEqual(Array.from(textListValue), ['second', 'edited'], 'move down reorders the array');
assert.deepEqual(textListRows.children.map(row => row.children[1].value), ['second', 'edited']);
assert.equal(textListRows.children[1].animation.frames[0].transform, 'translateY(-30px)', 'arrow reorder animates from the old row position');
textListRows.children[0].children[4].click();
assert.deepEqual(Array.from(textListValue), ['edited'], 'remove updates the array');
textList.children[1].click();
assert.deepEqual(Array.from(textListValue), ['edited', ''], 'add appends an editable string');
assert.equal(textListRows.children.length, 2);
assert.equal(textListRows.children[1].children[1].focused, true, 'adding focuses the new input');
let draggedValue;
const draggedList = fieldInput('tags', 'list_text', ['first', 'second', 'third'], value => { draggedValue = value; }, {});
const draggedRows = draggedList.children[0].children;
assert.equal(draggedRows[0].children[0].getAttribute('draggable'), 'true');
let dragImage;
const dataTransfer = { setData() {}, setDragImage(element, x, y) { dragImage = { element, x, y }; } };
draggedRows[0].children[0].listeners.dragstart({ dataTransfer });
assert.equal(dragImage.element, draggedRows[0], 'the cursor drag image contains the complete row');
assert.match(draggedRows[0].className, /plenti-dragging/, 'the original row is translucent while dragging');
draggedRows[2].listeners.dragover({ dataTransfer, clientY: 80, preventDefault() {} });
assert.deepEqual(Array.from(draggedValue), ['second', 'third', 'first'], 'dragover reorders before dropping');
assert.deepEqual(draggedList.children[0].children.map(row => row.children[1].value), ['second', 'third', 'first'], 'the dragged DOM row moves live');
assert.equal(draggedRows[2].animation.frames[0].transform, 'translateY(30px)', 'the displaced row animates during dragover');
draggedRows[2].listeners.drop({ dataTransfer, preventDefault() {} });
draggedRows[0].children[0].listeners.dragend();
assert.doesNotMatch(draggedList.children[0].children[2].className, /plenti-dragging/, 'drag end clears the ghost state');
console.log('PASS list_text edits, animates arrow moves, drag-reorders, adds, and removes string-array items');
const richTextWithoutToolbar = fieldInput('body', 'rich_text', '', () => {}, { body: { options: { toolbar: [] } } });
assert.equal(richTextWithoutToolbar.children.length, 1);
assert.equal(richTextWithoutToolbar.children[0].className, 'plenti-rich-editor');
const richTextWithToolbar = fieldInput('body', 'rich_text', '', () => {}, {});
assert.equal(richTextWithToolbar.children[0].className, 'plenti-rich-toolbar');
assert.equal(richTextWithToolbar.children.length, 2);
assert.equal(richTextWithToolbar.children[0].children.length, 11);
assert.deepEqual(Array.from(richTextWithToolbar.children[0].children, button => button.getAttribute('title')), [
    'Bold', 'Italic', 'Underline', 'Strikethrough', 'Link', 'Heading 2', 'Heading 3', 'Heading 4',
    'Bulleted list', 'Numbered list', 'Clear formatting',
]);
console.log('PASS rich text includes all formatting commands and accessible toolbar labels');
richTextWithToolbar.children[0].children.forEach((button, index) => { if (index !== 4) button.click(); });
assert.deepEqual(execCommands, [
    ['bold', null], ['italic', null], ['underline', null], ['strikethrough', null],
    ['formatBlock', 'h2'], ['formatBlock', 'h3'], ['formatBlock', 'h4'],
    ['insertUnorderedList', null], ['insertOrderedList', null], ['removeFormat', null], ['formatBlock', 'p'],
]);
const heading = { nodeType: 1, tagName: 'H2', closest(selector) { return selector === 'h2, h3, h4' ? this : null; } };
formatRichHeading({ startContainer: heading }, 'h2');
assert.deepEqual(execCommands.at(-1), ['formatBlock', 'p'], 'clicking the active heading toggles back to a paragraph');
formatRichHeading({ startContainer: heading }, 'h3');
assert.deepEqual(execCommands.at(-1), ['formatBlock', 'h3'], 'a different heading replaces the current heading');
const list = { nodeType: 1, tagName: 'UL', closest(selector) { return selector === 'ul, ol' ? this : null; } };
clearRichFormatting({ startContainer: list });
assert.deepEqual(execCommands.slice(-3), [['removeFormat', null], ['insertUnorderedList', null], ['formatBlock', 'p']], 'clear removes inline formatting, bullets, and block formatting');
richTextWithToolbar.children[0].children[4].click();
const linkDialog = documentBody.children.at(-1).children[0];
assert.equal(linkDialog.children.length, 3);
assert.equal(linkDialog.children[2].disabled, true);
linkDialog.children[0].value = 'https://example.com/docs';
linkDialog.children[1].click();
assert.deepEqual(execCommands.at(-1), ['createLink', 'https://example.com/docs']);
let unlinked = false;
const existingAnchor = {
    nodeType: 1,
    attributes: { href: '/existing' },
    firstChild: null,
    parentNode: { removeChild(node) { assert.equal(node, existingAnchor); unlinked = true; } },
    getAttribute(name) { return this.attributes[name]; },
    setAttribute(name, value) { this.attributes[name] = value; },
    closest() { return this; },
};
window.innerWidth = 1000;
richTextLinkDialog(richTextWithToolbar.children[1], { commonAncestorContainer: existingAnchor }, () => {}, { getBoundingClientRect() { return { left: 200, width: 80, bottom: 40 }; } });
const editLinkDialog = documentBody.children.at(-1).children[0];
assert.equal(editLinkDialog.style.left, '90px');
assert.equal(editLinkDialog.style.top, '50px', 'the compact link popover opens with space below the selected link');
assert.equal(editLinkDialog.children[0].value, '/existing');
assert.equal(editLinkDialog.children[2].disabled, false);
editLinkDialog.children[0].value = '/updated';
editLinkDialog.children[1].click();
assert.equal(existingAnchor.getAttribute('href'), '/updated', 'saving edits the existing anchor instead of inserting a nested link');
richTextLinkDialog(richTextWithToolbar.children[1], { collapsed: true, commonAncestorContainer: existingAnchor }, () => {}, existingAnchor);
documentBody.children.at(-1).children[0].children[2].click();
assert.equal(unlinked, true, 'unlink removes the entire anchor with a collapsed cursor');
const editor = richTextWithToolbar.children[1];
existingAnchor.getBoundingClientRect = () => ({ left: 200, width: 80, bottom: 40 });
const autoLinkRange = { collapsed: true, startContainer: existingAnchor, commonAncestorContainer: existingAnchor, cloneRange() { return this; } };
editor.contains = node => node === existingAnchor;
window.getSelection = () => ({ rangeCount: 1, anchorNode: existingAnchor, getRangeAt() { return autoLinkRange; } });
editor.listeners.mouseup();
const automaticLinkOverlay = documentBody.children.at(-1);
assert.equal(automaticLinkOverlay.children[0].children[0].value, '/updated', 'clicking an existing link opens its prefilled popover');
assert.equal(automaticLinkOverlay.children[0].style.left, '90px', 'the popover is centered over the linked text');
automaticLinkOverlay.click();
assert.equal(documentBody.children.includes(automaticLinkOverlay), false);
autoLinkRange.collapsed = false;
autoLinkRange.getBoundingClientRect = () => ({ left: 300, width: 100, bottom: 60 });
richTextWithToolbar.children[0].children[4].click();
const selectedLinkPopover = documentBody.children.at(-1).children[0];
assert.equal(selectedLinkPopover.style.left, '200px', 'a toolbar-opened popover is centered over the text selection');
assert.equal(selectedLinkPopover.style.top, '70px', 'a toolbar-opened popover appears below the text selection');
selectedLinkPopover.children[0].value = '/selection-updated';
selectedLinkPopover.children[1].click();
assert.equal(existingAnchor.getAttribute('href'), '/selection-updated');
delete window.getSelection;
console.log('PASS rich text commands execute correctly and links use a custom URL dialog with unlink');
console.log('PASS rich text omits an empty toolbar and preserves the default toolbar');
const blog = { type: 'blog', path: '/blog/post', fields: { title: 'A post' } };
const page = { type: 'pages', path: '/about', fields: { title: 'About' } };
window.fieldTypes.setData({ content: [blog, page], schemas: { pages: schema }, defaults: { pages: { title: 'Existing' } } });
assert.deepEqual(Array.from(referenceItems({ related: { options: { types: ['blog'], search: ['fields.title'] } } }, 'related', null, 'post')), [blog]);
assert.equal(referenceValue(blog, 'fields.title'), 'A post');
assert.equal(referenceValue(blog, 'path'), '/blog/post');
const defaults = applyFieldDefaults('pages', {});
assert.equal(defaults.status, 'draft');
assert.equal(applyFieldDefaults('pages', { status: 'published' }).status, 'published', 'explicit defaults win');
const groupSchema = { seo: { type: 'group', options: { expand: true, label: 'SEO Settings' } } };
assert.equal(schemaType(groupSchema, 'seo', {}), 'group');
assert.equal(fieldLabel(groupSchema, 'seo'), 'SEO Settings');
assert.equal(arrayGroupOpen('seo', groupSchema), true, 'expand opens arrays');
assert.equal(arrayGroupOpen('untitled', {}), false, 'arrays default to collapsed');
console.log('PASS object options, references, draft defaults, and group options');
