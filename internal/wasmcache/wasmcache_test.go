package wasmcache

import (
	"testing"
)

func TestNewFallsBackToMemoryWhenDirIsUnusable(t *testing.T) {
	t.Setenv(DirEnv, "/dev/null/not-a-dir")
	if New() == nil {
		t.Fatal("New() = nil")
	}
}

func TestNewUsesDirectory(t *testing.T) {
	t.Setenv(DirEnv, t.TempDir())
	if New() == nil {
		t.Fatal("New() = nil")
	}
}
