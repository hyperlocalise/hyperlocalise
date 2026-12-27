package main

import (
	"context"
	"encoding/json"
	"net/http"
	"time"

	"golang.org/x/sync/semaphore"
)

// Reading or writing a string file takes 10 to 20 times its size in memory: about 0.9 GB for a
// 50 MB file, 1.2 GB for YAML, and 2 GB or more with millions of very short strings. Two at once could stop the task, so large ones take turns.
const (
	// A smaller request never waits.
	largeTranslationFileBodyBytes = 16 << 20
	// The bodies of the large requests that run at once add up to at most this much. A larger one
	// runs without other large ones.
	largeTranslationFileBudgetBytes = 64 << 20
	// The web server gives up after a minute, so the wait leaves time to do the work.
	largeTranslationFileWait = 25 * time.Second
)

var largeTranslationFiles = semaphore.NewWeighted(largeTranslationFileBudgetBytes)

// admitTranslationFile waits for room to hold the request's file in memory, before its body is
// read. It answers 503 and returns false when there is no room in time.
func admitTranslationFile(w http.ResponseWriter, r *http.Request) (release func(), ok bool) {
	size := r.ContentLength
	if size >= 0 && size <= largeTranslationFileBodyBytes {
		return func() {}, true
	}
	if size < 0 || size > largeTranslationFileBudgetBytes {
		size = largeTranslationFileBudgetBytes
	}
	ctx, cancel := context.WithTimeout(r.Context(), largeTranslationFileWait)
	defer cancel()
	if err := largeTranslationFiles.Acquire(ctx, size); err != nil {
		noteRequest(r, "code", "translation_file_busy")
		w.Header().Set("Retry-After", "30")
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusServiceUnavailable)
		_ = json.NewEncoder(w).Encode(map[string]string{
			"error":   "translation_file_busy",
			"message": "other large files are being processed",
		})
		return nil, false
	}
	return func() { largeTranslationFiles.Release(size) }, true
}
