package harmoniagateway

import (
	"context"
	"errors"
	"slices"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/background"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniafeed"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
)

const (
	// changeReadTimeout ends a shared read, which goes on when the client that started it leaves.
	changeReadTimeout = 30 * time.Second
	// changeReadKept is how long a finished read is kept for the scope's other subscribers. They get
	// the same batch at the same moment, so nearly all of them ask while it is still being read.
	changeReadKept = 2 * time.Second
)

var errChangeReadFailed = errors.New("harmoniagateway: reading the changes stopped")

type changeReadKey struct{ scope, cursor string }

// changeRead is one read of a scope's changes, for everyone on the node who follows the scope.
type changeRead struct {
	changes []harmoniafeed.Change
	done    chan struct{} // closed once out and err are set
	out     []*harmoniav1.Change
	err     error
}

// readChanges asks the scope's store for its changes up to cursor, once for all of its subscribers.
// What a store returns depends on the scope and the changes only, never on who asks: access is
// checked for each subscription apart. The result is shared, so nobody may change it.
func (g *Gateway) readChanges(ctx context.Context, source ScopeSource, scope *harmoniav1.Scope, cursor string, changes []harmoniafeed.Change) ([]*harmoniav1.Change, error) {
	if source.Watch != nil { // answers from memory
		return source.Store.Changes(ctx, scope, changes)
	}
	key := changeReadKey{scopeKey(scope), cursor}
	g.mu.Lock()
	read := g.changeReads[key]
	if read == nil {
		read = &changeRead{changes: changes, done: make(chan struct{}), err: errChangeReadFailed}
		g.changeReads[key] = read
		go g.runChangeRead(context.WithoutCancel(ctx), key, read, source.Store, scope)
	}
	g.mu.Unlock()
	// Someone who has just joined catches up from a cursor of their own, so they can have more to read.
	if !slices.EqualFunc(read.changes, changes, func(a, b harmoniafeed.Change) bool { return a.Seq == b.Seq }) {
		return source.Store.Changes(ctx, scope, changes)
	}
	select {
	case <-read.done:
		return read.out, read.err
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

func (g *Gateway) runChangeRead(ctx context.Context, key changeReadKey, read *changeRead, store Store, scope *harmoniav1.Scope) {
	forget := func() {
		g.mu.Lock()
		defer g.mu.Unlock()
		delete(g.changeReads, key)
	}
	// Also after a panic, or the scope's subscribers would wait for ever.
	defer func() {
		if read.err != nil {
			forget() // whoever comes back reads again
		} else {
			time.AfterFunc(changeReadKept, forget)
		}
		close(read.done)
	}()
	defer background.Recover(ctx, "harmonia_change_read")
	ctx, cancel := context.WithTimeout(ctx, changeReadTimeout)
	defer cancel()
	out, err := store.Changes(ctx, scope, read.changes)
	read.out, read.err = slices.Clip(out), err
}
