// Package wasmcache provides the wazero compilation cache shared by the
// PDFium WebAssembly engines.
package wasmcache

import (
	"os"

	"github.com/tetratelabs/wazero"
)

// DirEnv names a directory where compiled WebAssembly modules are kept across
// processes. Compiling PDFium takes seconds, so test runs and CI set it to
// compile once and reuse the result; when it is unset or unusable the cache
// lives in memory for the life of the process.
const DirEnv = "HYPERLOCALISE_WAZERO_CACHE_DIR"

// New returns a compilation cache, backed by the directory in DirEnv when set.
func New() wazero.CompilationCache {
	if dir := os.Getenv(DirEnv); dir != "" {
		if cache, err := wazero.NewCompilationCacheWithDir(dir); err == nil {
			return cache
		}
	}
	return wazero.NewCompilationCache()
}
