package build

import (
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

func TestMediaCopyUsesConfiguredRoot(t *testing.T) {
	projectDir := t.TempDir()
	previousDir, err := os.Getwd()
	if err != nil {
		t.Fatal(err)
	}
	if err := os.Chdir(projectDir); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chdir(previousDir) })

	if err := os.MkdirAll(filepath.Join("assets", "images"), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join("assets", "images", "hero.jpg"), []byte("image"), 0644); err != nil {
		t.Fatal(err)
	}
	index, err := MediaCopy("public", "assets")
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(index, []string{filepath.Join("assets", "images", "hero.jpg")}) {
		t.Fatalf("media index = %v", index)
	}
	copied, err := os.ReadFile(filepath.Join("public", "assets", "images", "hero.jpg"))
	if err != nil || string(copied) != "image" {
		t.Fatalf("custom media file was not copied: %q, %v", copied, err)
	}
	if _, err := os.Stat(filepath.Join("public", "media")); !os.IsNotExist(err) {
		t.Fatal("custom media root should not create the default public/media directory")
	}
}
