// Run: node scripts/test-cms-routes.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

let source = await readFile(new URL('../defaults/core/cms/cms.js', import.meta.url), 'utf8');
source = source.replace(/\}\)\(\);\s*$/, '  window.cmsRoutes = { computePath, currentPageItem, setData: data => { state.data = data; }, setTrayItem: item => { state.trayItem = item; } }; if (typeof pagerBase === "function") window.cmsRoutes.pagerBase = pagerBase;\n})();');

const window = { innerWidth: 1024, location: { pathname: '/' } };
const documentBody = { children: [], appendChild(child) { child.parentElement = this; this.children.push(child); } };
vm.runInNewContext(source, {
    window,
    document: {
        readyState: 'loading',
        body: documentBody,
        documentElement: { clientWidth: 1024 },
        addEventListener() {},
        removeEventListener() {},
        createElement() {
            return {
                style: {},
                classList: { add() {}, remove() {} },
                setAttribute() {},
                getAttribute() {},
                addEventListener() {},
                appendChild() {},
                remove() {},
            };
        },
        createTextNode(text) { return { nodeType: 3, textContent: text }; },
    },
    sessionStorage: { getItem() { return null; }, setItem() {}, removeItem() {} },
    localStorage: { getItem() { return null; }, setItem() {} },
});

const { computePath, currentPageItem, setData, setTrayItem } = window.cmsRoutes;
const pagerBase = window.cmsRoutes.pagerBase || (path => path);

const content = [
    { type: 'pages', path: '/', filepath: 'pages/_index.json', filename: '_index' },
    { type: 'blog_page', path: '/blog/:paginate(totalPages)', filepath: 'blog_page.json', filename: 'blog_page' },
    { type: 'references', path: '/references/page/:paginate(totalPages)', filepath: 'references.json', filename: 'references' },
    { type: 'pages', path: '/about', filepath: 'pages/about.json', filename: 'about' },
];
setData({
    env: {
        routes: {
            pages: '/pages',
            'pages/_index.json': '/',
            blog_page: '/blog/:paginate(totalPages)',
            'references.json': '/references/page/:paginate(totalPages)',
        },
    },
    content,
});
setTrayItem(null);

let passed = 0;
let failed = 0;
function test(name, run) {
    try {
        run();
        passed++;
        console.log('PASS ' + name);
    } catch (error) {
        failed++;
        console.error('FAIL ' + name + '\n' + error.stack);
    }
}

test('file-specific routes take precedence over content type routes', () => {
    assert.equal(
        computePath('pages', 'pages/_index', {}),
        '/',
        'a file-specific route takes precedence over the content type route'
    );
    assert.equal(
        computePath('blog_page', 'blog_page', {}),
        '/blog',
        'the paginate token is removed from the computed page path'
    );
    assert.equal(
        computePath('references', 'references', {}),
        '/references',
        'the first page of a /page/:paginate route drops the /page segment'
    );
});

test('paginated routes resolve to their built first-page paths', () => {
    assert.equal(pagerBase('/blog/:paginate(totalPages)'), '/blog');
    assert.equal(pagerBase('/blog/page/:paginate(totalPages)'), '/blog');
    assert.equal(pagerBase('/blog/page/:paginate(totalPages)/'), '/blog');
    assert.equal(pagerBase('/blog/page'), '/blog/page');
    assert.equal(pagerBase('/'), '/');
    assert.equal(pagerBase(''), '/');
});

test('paginated and numbered pages resolve to their content node', () => {
    for (const [pathname, expected] of [
        ['/', 'pages/_index.json'],
        ['/about', 'pages/about.json'],
        ['/blog', 'blog_page.json'],
        ['/blog/2', 'blog_page.json'],
        ['/references', 'references.json'],
        ['/references/page/2', 'references.json'],
    ]) {
        window.location.pathname = pathname;
        assert.equal(currentPageItem()?.filepath, expected, `${pathname} should resolve to ${expected}`);
    }
    for (const pathname of ['/blog/archive', '/blog/2/extra', '/references/page/archive', '/missing']) {
        window.location.pathname = pathname;
        assert.equal(currentPageItem(), null, `${pathname} should not resolve to a page`);
    }
});

if (failed) {
    console.error(`\n${failed} failed, ${passed} passed`);
    process.exitCode = 1;
} else {
    console.log(`\n${passed} passed`);
}