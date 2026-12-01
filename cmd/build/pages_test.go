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
	if strings.Contains(string(postPage), "p-external-props") || !strings.Contains(string(postPage), `"allContent":[]`) {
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

func TestCMSLoaderScriptDefaults(t *testing.T) {
	got := cmsLoaderScript(map[string]any{})
	for _, want := range []string{
		`var BASE = "/";`,
		// No fingerprint configured: data.json URL stays unversioned.
		`var DATA_URL = "/admin/data.json";`,
		// No cms config: never eager-load on ?code= alone.
		"else if (false && /[?&]code=/.test(window.location.search))",
	} {
		if !strings.Contains(got, want) {
			t.Errorf("cmsLoaderScript() output missing %q", want)
		}
	}
}
