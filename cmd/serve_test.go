package cmd

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestFilePathValidationUsesConfiguredMediaRoot(t *testing.T) {
	oldMediaDir := serveMediaDir
	serveMediaDir = "assets"
	t.Cleanup(func() { serveMediaDir = oldMediaDir })

	for _, file := range []string{"assets/image.jpg", "assets/docs/guide.pdf"} {
		if err := validate.Struct(localChange{Action: "update", Encoding: "base64", File: file, Contents: "aW1hZ2U="}); err != nil {
			t.Errorf("expected %q to be valid: %v", file, err)
		}
	}
	for _, file := range []string{"media/image.jpg", "assets/file.txt", "assets/../content/index.json"} {
		if err := validate.Struct(localChange{Action: "update", Encoding: "base64", File: file, Contents: "aW1hZ2U="}); err == nil {
			t.Errorf("expected %q to be rejected", file)
		}
	}
}

func TestMediaListUsesConfiguredRoot(t *testing.T) {
	projectDir := t.TempDir()
	previousDir, err := os.Getwd()
	if err != nil {
		t.Fatal(err)
	}
	if err := os.Chdir(projectDir); err != nil {
		t.Fatal(err)
	}
	oldMediaDir := serveMediaDir
	serveMediaDir = "assets"
	t.Cleanup(func() {
		serveMediaDir = oldMediaDir
		_ = os.Chdir(previousDir)
	})
	if err := os.MkdirAll(filepath.Join("assets", "images"), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join("assets", "images", "hero.jpg"), []byte("image"), 0644); err != nil {
		t.Fatal(err)
	}
	response := httptest.NewRecorder()
	mediaList(response, httptest.NewRequest(http.MethodGet, "/plenti-media", nil))
	var entries []string
	if err := json.Unmarshal(response.Body.Bytes(), &entries); err != nil {
		t.Fatal(err)
	}
	if len(entries) != 1 || entries[0] != "/assets/images/hero.jpg" {
		t.Fatalf("media listing = %v", entries)
	}
}
