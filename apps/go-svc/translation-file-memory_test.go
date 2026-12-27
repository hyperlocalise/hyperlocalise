package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"testing/synctest"
	"time"

	"github.com/stretchr/testify/require"
	"golang.org/x/sync/semaphore"
)

func TestLargeTranslationFilesTakeTurns(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		previous := largeTranslationFiles
		largeTranslationFiles = semaphore.NewWeighted(largeTranslationFileBudgetBytes)
		t.Cleanup(func() { largeTranslationFiles = previous })
		admit := func(ctx context.Context, size int64) (*httptest.ResponseRecorder, func(), bool) {
			req := httptest.NewRequestWithContext(ctx, http.MethodPost, "/", nil)
			req.ContentLength = size
			rec := httptest.NewRecorder()
			release, ok := admitTranslationFile(rec, req)
			return rec, release, ok
		}

		_, release, ok := admit(t.Context(), maxTranslationFileRenderBodyBytes)
		require.True(t, ok)

		// Small files do not wait for the large one.
		_, releaseSmall, ok := admit(t.Context(), largeTranslationFileBodyBytes)
		require.True(t, ok)
		releaseSmall()

		// A second large file, or one of unknown size, gives up when the first stays.
		for _, size := range []int64{largeTranslationFileBodyBytes + 1, -1} {
			started := time.Now()
			rec, _, ok := admit(t.Context(), size)
			require.False(t, ok)
			require.Equal(t, largeTranslationFileWait, time.Since(started))
			require.Equal(t, http.StatusServiceUnavailable, rec.Code)
			require.NotEmpty(t, rec.Header().Get("Retry-After"))
		}

		// It starts as soon as the first is done.
		time.AfterFunc(time.Second, release)
		started := time.Now()
		_, releaseNext, ok := admit(t.Context(), maxTranslationFileRenderBodyBytes)
		require.True(t, ok)
		require.Equal(t, time.Second, time.Since(started))
		releaseNext()

		// Two medium files fit together.
		_, releaseA, okA := admit(t.Context(), 30<<20)
		_, releaseB, okB := admit(t.Context(), 30<<20)
		require.True(t, okA && okB)
		releaseA()
		releaseB()
	})
}
