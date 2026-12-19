package readers

import (
	"os"
	"path/filepath"
	"testing"
)

func TestGetSiteConfigMediaRoot(t *testing.T) {
	projectDir := t.TempDir()
	CheckConfigFileFlag("plenti.json")
	if err := os.WriteFile(filepath.Join(projectDir, "plenti.json"), []byte(`{"media":"/assets/uploads/"}`), 0644); err != nil {
		t.Fatal(err)
	}
	config, _ := GetSiteConfig(projectDir)
	if config.Media != "assets/uploads" {
		t.Errorf("media root = %q, want assets/uploads", config.Media)
	}
}

func TestGetSiteConfigDefaultsMediaRoot(t *testing.T) {
	projectDir := t.TempDir()
	CheckConfigFileFlag("plenti.json")
	if err := os.WriteFile(filepath.Join(projectDir, "plenti.json"), []byte(`{}`), 0644); err != nil {
		t.Fatal(err)
	}
	config, _ := GetSiteConfig(projectDir)
	if config.Media != "media" {
		t.Errorf("default media root = %q, want media", config.Media)
	}
}
