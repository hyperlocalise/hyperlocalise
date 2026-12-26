package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestExtendWriteDeadline(t *testing.T) {
	short := &writeDeadlineRecorder{ResponseWriter: httptest.NewRecorder()}
	extendWriteDeadline(short, projectBranchTimeout)
	require.Zero(t, short.deadline, "the server's own deadline is late enough")

	long := &writeDeadlineRecorder{ResponseWriter: httptest.NewRecorder()}
	extendWriteDeadline(long, 2*time.Minute)
	require.Greater(t, time.Until(long.deadline), 2*time.Minute)

	// A recorder has no deadline to set, which must not fail.
	extendWriteDeadline(httptest.NewRecorder(), 2*time.Minute)
}

// These routes give their handler longer than serverWriteTimeout, so they have to move the write
// deadline too.
func TestLongProjectRoutesExtendWriteDeadline(t *testing.T) {
	api := &projectAPI{pool: &scriptPool{}}
	answer := func(*http.Request, projectActor) (any, int, error) { return nil, http.StatusNoContent, nil }
	serve := func(timeout time.Duration, path string) time.Time {
		w := &writeDeadlineRecorder{ResponseWriter: httptest.NewRecorder()}
		api.handleWith(answer, false, projectBodyLimit, timeout).ServeHTTP(w, httptest.NewRequest(http.MethodGet, path, nil))
		return w.deadline
	}

	require.Zero(t, serve(projectRequestTimeout, "/projects"))
	require.Greater(t, time.Until(serve(projectWorkflowTimeout, "/projects")), projectWorkflowTimeout)
	require.Greater(t, time.Until(serve(projectRequestTimeout, "/projects/1/tms/files")), tmsLiveRequestTimeout, "a live TMS request")
}
