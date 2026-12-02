package build

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/plentico/plenti/readers"
)

func TestPagesProvidesAllContent(t *testing.T) {
	projectDir := t.TempDir()
	previousDir, err := os.Getwd()
	if err != nil {
		t.Fatal(err)
	}
	if err := os.Chdir(projectDir); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := os.Chdir(previousDir); err != nil {
			t.Fatal(err)
		}
	})

	rootLayout := filepath.Join("layouts", "global", "html.pico")
	if err := os.MkdirAll(filepath.Dir(rootLayout), 0755); err != nil {
		t.Fatal(err)
	}
	root := `---
prop content;
prop allContent;
---
<html><head></head><body>
<='../content/{content.type}.pico' {content} {allContent} />
</body></html>`
	if err := os.WriteFile(rootLayout, []byte(root), 0644); err != nil {
		t.Fatal(err)
	}

	pagesLayout := filepath.Join("layouts", "content", "pages.pico")
	if err := os.MkdirAll(filepath.Dir(pagesLayout), 0755); err != nil {
		t.Fatal(err)
	}
	pagesTemplate := `---
prop content, allContent;
let posts = allContent.filter(node => node.type === "posts");
---
{for let post in posts}
<article data-path="{post.path}">{post.fields.title}</article>
{/for}`
	if err := os.WriteFile(pagesLayout, []byte(pagesTemplate), 0644); err != nil {
		t.Fatal(err)
	}
	postsLayout := filepath.Join("layouts", "content", "posts.pico")
	postsTemplate := `---
prop content;
---
<main>{content.fields.title}</main>`
	if err := os.WriteFile(postsLayout, []byte(postsTemplate), 0644); err != nil {
		t.Fatal(err)
	}

	content := []ContentNode{
		{Type: "pages", Path: "/", FilePath: "pages/index.json", FileName: "index", Fields: map[string]any{"title": "Home"}},
		{Type: "posts", Path: "/hello", FilePath: "posts/hello.json", FileName: "hello", Fields: map[string]any{"title": "Hello"}},
		{Type: "posts", Path: "/events", FilePath: "posts/events.json", FileName: "events", Fields: map[string]any{"title": "Events"}},
	}
	buildPath := filepath.Join(projectDir, "public")
	config := readers.SiteConfig{BaseLayout: "global/html.pico"}
	if err := Pages(buildPath, config, content); err != nil {
		t.Fatal(err)
	}

	page, err := os.ReadFile(filepath.Join(buildPath, "index.html"))
	if err != nil {
		t.Fatal(err)
	}
	html := string(page)
	for _, expected := range []string{
		`data-path="/hello"`,
		`data-path="/events"`,
		`>Hello</article>`,
		`>Events</article>`,
		`p-external-props="{&#34;allContent&#34;:&#34;/core/allContent.json&#34;}"`,
	} {
		if !strings.Contains(html, expected) {
			t.Errorf("rendered page does not contain %q:\n%s", expected, html)
		}
	}
	if strings.Contains(html, `"allContent":[{`) {
		t.Fatal("aggregate page embedded allContent in its hydration data")
	}
	shared, err := os.ReadFile(filepath.Join(buildPath, "core", "allContent.json"))
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(shared), `"filepath":"posts/hello.json"`) {
		t.Fatalf("shared data is incomplete: %s", shared)
	}

	postPage, err := os.ReadFile(filepath.Join(buildPath, "hello", "index.html"))
	if err != nil {
		t.Fatal(err)
	}
	// The loader stub's querySelector mentions p-external-props in code;
	// match the rendered attribute (space + equals) instead.
	if strings.Contains(string(postPage), " p-external-props=") || !strings.Contains(string(postPage), `"allContent":[]`) {
		t.Fatalf("ordinary content page did not receive the lightweight empty allContent default:\n%s", postPage)
	}
}
func TestCMSLoaderScript(t *testing.T) {
	env := map[string]any{
		"baseurl":     "/docs/",
		"local":       false,
		"fingerprint": "fp123",
		"cms": map[string]any{
			"provider":     "gitlab",
			"app_id":       "abc123",
			"redirect_url": "https://example.com/docs/",
		},
	}
	got := cmsLoaderScript(env)
	for _, want := range []string{
		`var BASE = "/docs/";`,
		// data.json URL is fingerprinted so the browser can cache it across
		// page loads without revalidation; new builds get a fresh URL.
		`var DATA_URL = "/docs/admin/data.json?v=fp123";`,
		"window.plentiCmsDataUrl = DATA_URL;",
		`fetch(DATA_URL, { cache: "force-cache" })`,
		"window.plentiCmsDataPromise",
		// allContent.json is the shared content payload (pages with the
		// allContent prop and the CMS editor use the same file), versioned
		// with the same build fingerprint.
		`var CONTENT_URL = "/docs/core/allContent.json?v=fp123";`,
		"window.plentiCmsContentUrl = CONTENT_URL;",
		`fetch(CONTENT_URL, { cache: "force-cache" })`,
		"window.plentiCmsContentPromise",
		// Pages that already load allContent for rendering skip the
		// duplicate prefetch.
		"PAGE_HAS_ALL_CONTENT",
		"loadCms",
		"plenti:cms-auth",
		// local=false, oauth=true: eager load on OAuth callback or stored token.
		"if (false && !localStorage.getItem(\"plenti_cms_local_logout\"))",
		"else if (true && /[?&]code=/.test(window.location.search))",
	} {
		if !strings.Contains(got, want) {
			t.Errorf("cmsLoaderScript() output missing %q", want)
		}
	}
}

// TestCMSLoaderScriptLoginRace guards the first-click login flow: the stub
// must listen for plenti:cms-auth BEFORE loading the CMS bundle. With the
// data.json prefetch in flight, cms.js can publish the real user (and
// dispatch the event) in microtasks right after the script evaluates —
// before the script's load callback runs — so a listener attached there
// misses it and swallows the first click.
func TestCMSLoaderScriptLoginRace(t *testing.T) {
	got := cmsLoaderScript(map[string]any{})
	listen := strings.Index(got, `window.addEventListener("plenti:cms-auth", beginLogin, { once: true })`)
	load := strings.Index(got, "loadCms(beginLogin)")
	if listen == -1 || load == -1 {
		t.Fatalf("cmsLoaderScript() missing listener/load pair (listen=%d, load=%d)", listen, load)
	}
	if listen > load {
		t.Errorf("plenti:cms-auth listener must be registered before loadCms (listen=%d, load=%d)", listen, load)
	}
	if !strings.Contains(got, "if (loginRequested) return;") {
		t.Errorf("cmsLoaderScript() stub login is not guarded against duplicate clicks")
	}
}

func TestCMSLoaderScriptDefaults(t *testing.T) {
	got := cmsLoaderScript(map[string]any{})
	for _, want := range []string{
		`var BASE = "/";`,
		// No fingerprint configured: data.json URL stays unversioned.
		`var DATA_URL = "/admin/data.json";`,
		// Same for the shared content payload.
		`var CONTENT_URL = "/core/allContent.json";`,
		// No cms config: never eager-load on ?code= alone.
		"else if (false && /[?&]code=/.test(window.location.search))",
	} {
		if !strings.Contains(got, want) {
			t.Errorf("cmsLoaderScript() output missing %q", want)
		}
	}
}

// TestPagesAlwaysWritesAllContent verifies the shared content payload is
// written even when no layout declares the allContent prop: the CMS editor
// loads its content nodes from this file, and pages that do use the prop
// then share the same URL instead of downloading the list twice.
func TestPagesAlwaysWritesAllContent(t *testing.T) {
	projectDir := t.TempDir()
	previousDir, err := os.Getwd()
	if err != nil {
		t.Fatal(err)
	}
	if err := os.Chdir(projectDir); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := os.Chdir(previousDir); err != nil {
			t.Fatal(err)
		}
	})

	rootLayout := filepath.Join("layouts", "global", "html.pico")
	if err := os.MkdirAll(filepath.Dir(rootLayout), 0755); err != nil {
		t.Fatal(err)
	}
	root := `---
prop content;
---
<html><head></head><body>
<='../content/{content.type}.pico' {content} />
</body></html>`
	if err := os.WriteFile(rootLayout, []byte(root), 0644); err != nil {
		t.Fatal(err)
	}

	pagesLayout := filepath.Join("layouts", "content", "pages.pico")
	if err := os.MkdirAll(filepath.Dir(pagesLayout), 0755); err != nil {
		t.Fatal(err)
	}
	pagesTemplate := `---
prop content;
---
<main>{content.fields.title}</main>`
	if err := os.WriteFile(pagesLayout, []byte(pagesTemplate), 0644); err != nil {
		t.Fatal(err)
	}

	content := []ContentNode{
		{Type: "pages", Path: "/", FilePath: "pages/index.json", FileName: "index", Fields: map[string]any{"title": "Home"}},
	}
	buildPath := filepath.Join(projectDir, "public")
	config := readers.SiteConfig{BaseLayout: "global/html.pico"}
	if err := Pages(buildPath, config, content); err != nil {
		t.Fatal(err)
	}

	shared, err := os.ReadFile(filepath.Join(buildPath, "core", "allContent.json"))
	if err != nil {
		t.Fatalf("allContent.json should be written even without allContent pages: %v", err)
	}
	if !strings.Contains(string(shared), `"filepath":"pages/index.json"`) {
		t.Fatalf("shared data is incomplete: %s", shared)
	}

	page, err := os.ReadFile(filepath.Join(buildPath, "index.html"))
	if err != nil {
		t.Fatal(err)
	}
	// The loader stub's querySelector mentions p-external-props in code;
	// match the rendered attribute (space + equals) instead.
	if strings.Contains(string(page), " p-external-props=") {
		t.Fatalf("ordinary content page unexpectedly references external props:\n%s", page)
	}
}

