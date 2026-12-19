package build

import (
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"

	"github.com/plentico/plenti/readers"
)

func TestWriteCmsDataLoadsCollectionAndSingleTypeMetadata(t *testing.T) {
	projectDir := t.TempDir()
	previousDir, err := os.Getwd()
	if err != nil {
		t.Fatal(err)
	}
	if err := os.Chdir(projectDir); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chdir(previousDir) })

	files := map[string]string{
		"content/pages/_defaults.json":             `{"title":"Default page"}`,
		"content/pages/_fieldtypes.json":           `{"title":"text"}`,
		"content/index.json":                       `{"title":"Home"}`,
		"content/index._fieldtypes.json":           `{"title":"textarea"}`,
		"content/_index.json":                      `{"title":"Special home"}`,
		"content/_index.fieldtypes.json":           `{"title":"markdown"}`,
		"content/_components/cta/_defaults.json":   `{"label":"Learn more"}`,
		"content/_components/cta/_fieldtypes.json": `{"label":{"type":"text","options":{"required":true}}}`,
	}
	for name, body := range files {
		if err := os.MkdirAll(filepath.Dir(name), 0755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(name, []byte(body), 0644); err != nil {
			t.Fatal(err)
		}
	}

	buildDir := filepath.Join(projectDir, "public")
	if err := writeCmsData(buildDir, readers.SiteConfig{Media: "assets"}, nil); err != nil {
		t.Fatal(err)
	}
	fileBytes, err := os.ReadFile(filepath.Join(buildDir, "admin", "data.json"))
	if err != nil {
		t.Fatal(err)
	}
	var data cmsData
	if err := json.Unmarshal(fileBytes, &data); err != nil {
		t.Fatal(err)
	}

	if data.Env.Media != "assets" {
		t.Errorf("CMS media root = %q, want assets", data.Env.Media)
	}

	for typeName, want := range map[string]string{
		"pages":  "text",
		"index":  "textarea",
		"_index": "markdown",
	} {
		if got := data.Schemas[typeName]["title"]; got != want {
			t.Errorf("%s schema title = %v, want %q", typeName, got, want)
		}
	}
	for typeName, want := range map[string]string{
		"pages": "Default page",
	} {
		var fields map[string]any
		if err := json.Unmarshal(data.Defaults[typeName], &fields); err != nil {
			t.Fatal(err)
		}
		if got := fields["title"]; got != want {
			t.Errorf("%s default title = %v, want %q", typeName, got, want)
		}
	}
	if len(data.Defaults) != 1 {
		t.Errorf("got %d defaults, want only the collection defaults", len(data.Defaults))
	}
	var component map[string]any
	if err := json.Unmarshal(data.Components["cta"], &component); err != nil {
		t.Fatal(err)
	}
	if component["label"] != "Learn more" || data.ComponentSchemas["cta"]["label"] == nil {
		t.Error("component defaults and field types were not included in the CMS payload")
	}
}

func TestWriteCmsDataRendersComponentPreviewsWithoutRecursiveContent(t *testing.T) {
	projectDir := t.TempDir()
	previousDir, err := os.Getwd()
	if err != nil {
		t.Fatal(err)
	}
	if err := os.Chdir(projectDir); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chdir(previousDir) })

	files := map[string]string{
		"content/_components/cta/_defaults.json": `{"name":"cta","fields":{"label":"Learn more","body":"<p>Rich <strong>text</strong></p>","services":["featured"]}}`,
		"layouts/components/cta.pico": `---
import RichText from "./rich_text.pico";
prop label, body, services, allContent;
prop content;
let matches = allContent.filter(item => services.includes(item.fields.slug));
---
{if label}<section data-label="{content.fields.label}"><h1>{label}</h1><RichText content={body} />{for let item of matches}<p>{item.fields.title}</p>{/for}</section>{/if}
<style>section { display: grid; } h1 { color: red; }</style>`,
		"layouts/components/rich_text.pico": `---
prop content;
---
<div>{content | html}</div>`,
		"static/global.css": `body { font-family: sans-serif; }`,
	}
	for name, body := range files {
		if err := os.MkdirAll(filepath.Dir(name), 0755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(name, []byte(body), 0644); err != nil {
			t.Fatal(err)
		}
	}

	buildDir := filepath.Join(projectDir, "public")
	if err := os.MkdirAll(filepath.Join(buildDir, "core"), 0755); err != nil {
		t.Fatal(err)
	}
	allContent := `[{"type":"service","path":"/service/featured","fields":{"slug":"featured","title":"Featured service"}}]`
	if err := os.WriteFile(filepath.Join(buildDir, "core", "allContent.json"), []byte(allContent), 0644); err != nil {
		t.Fatal(err)
	}
	if err := writeCmsData(buildDir, readers.SiteConfig{}, nil); err != nil {
		t.Fatal(err)
	}
	fileBytes, err := os.ReadFile(filepath.Join(buildDir, "admin", "data.json"))
	if err != nil {
		t.Fatal(err)
	}
	var data cmsData
	if err := json.Unmarshal(fileBytes, &data); err != nil {
		t.Fatal(err)
	}

	preview := data.ComponentPreviews["cta"]
	classes := regexp.MustCompile(`class="(p-[A-Za-z0-9]+)"`).FindAllStringSubmatch(preview, -1)
	if len(classes) < 2 {
		t.Fatalf("expected scoped classes on section and h1: %s", preview)
	}
	for _, class := range classes[:2] {
		if !strings.Contains(preview, "."+class[1]) {
			t.Errorf("preview stylesheet does not target markup class %s: %s", class[1], preview)
		}
	}
	for _, expected := range []string{`data-label="Learn more"`, ">Learn more</h1>", `Rich <strong class="p-`, `>text</strong>`, ">Featured service</p>", `<link rel="stylesheet" href="/global.css">`, `<meta name="viewport" content="width=1200">`} {
		if !strings.Contains(preview, expected) {
			t.Errorf("component preview does not contain %q:\n%s", expected, preview)
		}
	}
}
