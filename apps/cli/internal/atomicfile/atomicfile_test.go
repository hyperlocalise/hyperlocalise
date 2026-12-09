package atomicfile

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

func readFile(t *testing.T, path string) string {
	t.Helper()
	content, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read %s: %v", path, err)
	}
	return string(content)
}

func requireNoTempFiles(t *testing.T, dir string) {
	t.Helper()
	entries, err := os.ReadDir(dir)
	if err != nil {
		t.Fatalf("readdir: %v", err)
	}
	for _, entry := range entries {
		if strings.Contains(entry.Name(), ".tmp-") {
			t.Fatalf("temp file left behind: %s", entry.Name())
		}
	}
}

func TestWriteFile(t *testing.T) {
	for _, opts := range []Options{{CreateDirs: true}, {CreateDirs: true, Sync: true}} {
		t.Run(map[bool]string{false: "plain", true: "sync"}[opts.Sync], func(t *testing.T) {
			dir := t.TempDir()
			path := filepath.Join(dir, "nested", "dir", "out.json")
			if err := WriteFile(path, []byte("first"), opts); err != nil {
				t.Fatalf("create: %v", err)
			}
			if got := readFile(t, path); got != "first" {
				t.Fatalf("content = %q", got)
			}
			if err := WriteFile(path, []byte("second"), opts); err != nil {
				t.Fatalf("overwrite: %v", err)
			}
			if got := readFile(t, path); got != "second" {
				t.Fatalf("content = %q", got)
			}
			if err := WriteFile(path, nil, opts); err != nil {
				t.Fatalf("empty: %v", err)
			}
			if got := readFile(t, path); got != "" {
				t.Fatalf("content = %q", got)
			}
			requireNoTempFiles(t, filepath.Dir(path))
		})
	}
}

func TestWriteFileSetsMode0644(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("Windows has no Unix permission bits")
	}
	dir := t.TempDir()
	for name, seed := range map[string]os.FileMode{"fresh.json": 0, "private.json": 0o600, "exec.json": 0o755} {
		path := filepath.Join(dir, name)
		if seed != 0 {
			if err := os.WriteFile(path, []byte("old"), seed); err != nil {
				t.Fatalf("seed: %v", err)
			}
			if err := os.Chmod(path, seed); err != nil {
				t.Fatalf("chmod: %v", err)
			}
		}
		if err := WriteFile(path, []byte("x"), Options{Sync: true}); err != nil {
			t.Fatalf("write %s: %v", name, err)
		}
		info, err := os.Stat(path)
		if err != nil {
			t.Fatalf("stat: %v", err)
		}
		if info.Mode().Perm() != fileMode {
			t.Fatalf("%s mode = %v, want %v", name, info.Mode().Perm(), fileMode)
		}
	}
}

func TestWriteFileMissingDirectory(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "missing", "out.json")
	if err := WriteFile(path, []byte("x"), Options{}); err == nil {
		t.Fatal("expected an error without CreateDirs")
	}
	if err := WriteFile(path, []byte("x"), Options{CreateDirs: true}); err != nil {
		t.Fatalf("with CreateDirs: %v", err)
	}
}

func TestWriteFileFailureKeepsOldContentAndCleansUp(t *testing.T) {
	dir := t.TempDir()
	target := filepath.Join(dir, "target-dir")
	if err := os.MkdirAll(filepath.Join(target, "child"), 0o755); err != nil {
		t.Fatalf("mkdir: %v", err)
	}
	if err := WriteFile(target, []byte("new"), Options{Sync: true}); err == nil {
		t.Fatal("expected an error replacing a non-empty directory")
	}
	requireNoTempFiles(t, dir)
	if _, err := os.Stat(filepath.Join(target, "child")); err != nil {
		t.Fatalf("directory was disturbed: %v", err)
	}
}

func TestWriteFileParentIsAFile(t *testing.T) {
	dir := t.TempDir()
	blocker := filepath.Join(dir, "file")
	if err := os.WriteFile(blocker, []byte("x"), 0o644); err != nil {
		t.Fatalf("seed: %v", err)
	}
	if err := WriteFile(filepath.Join(blocker, "child.json"), []byte("x"), Options{CreateDirs: true}); err == nil {
		t.Fatal("expected an error when the parent is a file")
	}
}

func BenchmarkWriteFile(b *testing.B) {
	content := []byte(strings.Repeat(`{"key":"value"},`, 4096))
	for _, opts := range []Options{{}, {Sync: true}} {
		b.Run(map[bool]string{false: "plain", true: "sync"}[opts.Sync], func(b *testing.B) {
			path := filepath.Join(b.TempDir(), "out.json")
			b.SetBytes(int64(len(content)))
			b.ReportAllocs()
			for b.Loop() {
				if err := WriteFile(path, content, opts); err != nil {
					b.Fatal(err)
				}
			}
		})
	}
}
