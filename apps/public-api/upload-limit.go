package main

import (
	"fmt"
	"net/http"
	"strconv"
	"sync"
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
	// defaultConcurrentUploadsPerOrganization bounds the slots one workspace holds at once, so a
	// single key sending slow bodies cannot take every slot of a task for the whole read deadline.
	defaultConcurrentUploadsPerOrganization = 2
	// uploadSlotWait is how long an upload waits for a free slot before it is refused.
	uploadSlotWait = 2 * time.Second
	// uploadsBusyRetryAfter is the Retry-After, in seconds, of a refused upload.
	uploadsBusyRetryAfter = "5"
)

// uploadLimiter bounds the request bodies a process reads fully into memory: a process-wide
// semaphore shared by every workspace, and a smaller cap for each workspace.
type uploadLimiter struct {
	slots           chan struct{}
	wait            time.Duration
	perOrganization int

	mu     sync.Mutex
	active map[string]int
}

func newUploadLimiter(size int) *uploadLimiter {
	if size < 1 {
		size = defaultConcurrentUploads
	}
	return &uploadLimiter{
		slots:           make(chan struct{}, size),
		wait:            uploadSlotWait,
		perOrganization: min(defaultConcurrentUploadsPerOrganization, size),
		active:          map[string]int{},
	}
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

// acquire takes an upload slot for organizationID. Call it after authentication and before
// reading the body, and call release once the handler is done with the body. A workspace that
// already holds its share of slots is refused at once with 429; when no process-wide slot frees
// up within the wait, or the caller goes away, the upload is refused with 503. Both carry
// Retry-After. A nil limiter admits every upload.
func (l *uploadLimiter) acquire(w http.ResponseWriter, r *http.Request, organizationID string) (release func(), ok bool) {
	if l == nil {
		return func() {}, true
	}
	if !l.reserve(organizationID) {
		w.Header().Set("Retry-After", uploadsBusyRetryAfter)
		writeError(w, http.StatusTooManyRequests, "too_many_uploads",
			"This workspace has too many uploads in progress; retry when one finishes")
		return nil, false
	}
	if !l.takeSlot(r) {
		l.unreserve(organizationID)
		writeUploadsBusy(w)
		return nil, false
	}
	var once sync.Once
	return func() {
		once.Do(func() {
			<-l.slots
			l.unreserve(organizationID)
		})
	}, true
}

// reserve counts an upload against organizationID unless it already holds perOrganization.
func (l *uploadLimiter) reserve(organizationID string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.active[organizationID] >= l.perOrganization {
		return false
	}
	l.active[organizationID]++
	return true
}

func (l *uploadLimiter) unreserve(organizationID string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.active[organizationID] <= 1 {
		delete(l.active, organizationID)
		return
	}
	l.active[organizationID]--
}

// takeSlot waits up to l.wait for a process-wide slot.
func (l *uploadLimiter) takeSlot(r *http.Request) bool {
	select {
	case l.slots <- struct{}{}:
		return true
	default:
	}
	timer := time.NewTimer(l.wait)
	defer timer.Stop()
	select {
	case l.slots <- struct{}{}:
		return true
	case <-timer.C:
		return false
	case <-r.Context().Done():
		return false
	}
}

func writeUploadsBusy(w http.ResponseWriter) {
	w.Header().Set("Retry-After", uploadsBusyRetryAfter)
	writeError(w, http.StatusServiceUnavailable, "uploads_busy", "Too many uploads are in progress; retry shortly")
}
