package memoryusage

import (
	"context"
	"errors"
	"sync"
	"sync/atomic"
	"testing"
	"testing/synctest"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/background"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

// refusingDB counts the writes it refuses.
type refusingDB struct{ writes atomic.Int32 }

func (db *refusingDB) Begin(context.Context) (pgx.Tx, error) {
	db.writes.Add(1)
	return nil, errors.New("no connection")
}

func TestCounterWritesOnceAnIntervalAndKeepsWhatFailed(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		db, group := &refusingDB{}, background.NewGroup()
		counter := NewCounter(group, time.Minute)
		var people sync.WaitGroup
		for _, viewer := range []string{"ana", "ben", "ana"} {
			people.Go(func() { counter.Add(t.Context(), db, viewer, []string{"open", "close"}) })
		}
		people.Wait()
		require.Zero(t, db.writes.Load(), "adding writes nothing")
		require.True(t, group.Wait(t.Context()))
		require.EqualValues(t, 1, db.writes.Load())
		require.Equal(t, map[string]int{"open": 2, "close": 2}, counter.counts)

		// A new view starts the next write, which takes the failed counts along.
		counter.Add(t.Context(), db, "ana", []string{"open"})
		counter.Stop()
		counter.Stop()
		started := time.Now()
		require.True(t, group.Wait(t.Context()))
		require.Zero(t, time.Since(started), "a stopped counter does not wait")
		require.EqualValues(t, 2, db.writes.Load())
		require.Equal(t, map[string]int{"open": 3, "close": 2}, counter.counts)
	})
}
