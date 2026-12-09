// Package atomicfile replaces files so readers see the old content or the new, never a
// partial write.
package atomicfile

import (
	"io/fs"
	"os"
	"path/filepath"
)

// fileMode is the mode every written file gets, whatever the file it replaces had: these are
// project files (lockfiles, locale files) that are committed and shared.
const fileMode fs.FileMode = 0o644

// Options tune WriteFile.
type Options struct {
	// Sync flushes the new content and the directory entry to disk before returning. Without it
	// a rename can reach disk before the data it points at, so a power loss can leave an empty
	// file where the old one was. It costs an fsync (a full device flush on macOS), so use it for
	// files that record state, such as the lockfile, rather than for bulk output.
	Sync bool
	// CreateDirs creates missing parent directories. Without it a missing directory is an
	// error, which catches a mistyped path.
	CreateDirs bool
}

// WriteFile writes content to a temporary file in path's directory, then renames it over path.
// The file ends up with mode 0644.
func WriteFile(path string, content []byte, opts Options) (err error) {
	dir := filepath.Dir(path)
	if opts.CreateDirs {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			return err
		}
	}

	tmp, err := os.CreateTemp(dir, "."+filepath.Base(path)+".tmp-*")
	if err != nil {
		return err
	}
	tmpPath := tmp.Name()
	defer func() {
		if err != nil {
			_ = tmp.Close()
			_ = os.Remove(tmpPath)
		}
	}()

	if _, err = tmp.Write(content); err != nil {
		return err
	}
	if opts.Sync {
		if err = tmp.Sync(); err != nil {
			return err
		}
	}
	if err = tmp.Close(); err != nil {
		return err
	}
	if err = os.Chmod(tmpPath, fileMode); err != nil {
		return err
	}
	if err = os.Rename(tmpPath, path); err != nil {
		return err
	}
	if opts.Sync {
		syncDir(dir)
	}
	return nil
}

// syncDir makes a rename into dir durable. Some platforms (Windows) and file systems cannot
// sync a directory; the rename has still happened, so that is not an error.
func syncDir(dir string) {
	d, err := os.Open(dir)
	if err != nil {
		return
	}
	_ = d.Sync()
	_ = d.Close()
}
