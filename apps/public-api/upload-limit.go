package main

import (
	"fmt"
	"net/http"
	"strconv"
	"time"
)

const (
	// defaultConcurrentUploads bounds the uploads one task reads and processes at once. Each
	// upload route buffers up to 25 MiB, so this caps that memory at about 200 MiB a task.
	defaultConcurrentUploads = 8
	// maxConcurrentUploadsEnv overrides defaultConcurrentUploads with a value in
	// 1..maxConcurrentUploadsLimit.
	maxConcurrentUploadsEnv   = "PUBLIC_API_MAX_CONCURRENT_UPLOADS"
	maxConcurrentUploadsLimit = 64
	// uploadSlotWait is how long an upload waits for a free slot before it is refused.
	uploadSlotWait = 2 * time.Second
	// uploadsBusyRetryAfter is the Retry-After, in seconds, of a refused upload.
	uploadsBusyRetryAfter = "5"
)

// uploadLimiter is a process-wide semaphore for request bodies that are read fully into memory.
type uploadLimiter struct {
	slots chan struct{}
	wait  time.Duration
}

func newUploadLimiter(size int) *uploadLimiter {
	if size < 1 {
		size = defaultConcurrentUploads
	}
	return &uploadLimiter{slots: make(chan struct{}, size), wait: uploadSlotWait}
}

// concurrentUploadsFromEnv parses maxConcurrentUploadsEnv; empty uses defaultConcurrentUploads.
func concurrentUploadsFromEnv(value string) (int, error) {
	if value == "" {
		return defaultConcurrentUploads, nil
	}
	n, err := strconv.Atoi(value)
	if err != nil || n < 1 || n > maxConcurrentUploadsLimit {
		return 0, fmt.Errorf("%s must be between 1 and %d", maxConcurrentUploadsEnv, maxConcurrentUploadsLimit)
	}
	return n, nil
}

// withUploadLimit sets how many uploads the server reads at once.
func withUploadLimit(size int) handlerOption {
	return func(s *apiServer) { s.uploads = newUploadLimiter(size) }
}

// limit holds a slot while next handles a POST, the method that carries an upload body. When no
// slot frees up within the wait, or the caller goes away, it answers 503 with Retry-After. Other
// methods (such as GET of a bilingual file) pass straight through.
func (l *uploadLimiter) limit(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if l == nil || r.Method != http.MethodPost {
			next(w, r)
			return
		}
		select {
		case l.slots <- struct{}{}:
		default:
			timer := time.NewTimer(l.wait)
			defer timer.Stop()
			select {
			case l.slots <- struct{}{}:
			case <-timer.C:
				writeUploadsBusy(w)
				return
			case <-r.Context().Done():
				writeUploadsBusy(w)
				return
			}
		}
		defer func() { <-l.slots }()
		next(w, r)
	}
}

func writeUploadsBusy(w http.ResponseWriter) {
	w.Header().Set("Retry-After", uploadsBusyRetryAfter)
	writeError(w, http.StatusServiceUnavailable, "uploads_busy", "Too many uploads are in progress; retry shortly")
}
