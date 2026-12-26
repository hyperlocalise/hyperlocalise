package harmoniagateway

import (
	"context"
	"errors"
	"sync"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/background"
	"github.com/hyperlocalise/hyperlocalise/internal/harmonia"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"google.golang.org/protobuf/encoding/protowire"
	"google.golang.org/protobuf/proto"
)

const (
	// snapshotWindow is how much of a load may wait for its slowest reader. Under it, a reader on a
	// slow network holds up nobody. A load keeps its place until its readers have it all, so a node
	// holds at most MaxSnapshots windows.
	snapshotWindow = 64 << 20
	// snapshotLoadTimeout ends a load that its readers have not finished.
	snapshotLoadTimeout = 10 * time.Minute
)

var errSnapshotLoadFailed = errors.New("harmoniagateway: reading the snapshot stopped")

// snapshotPage is one page of a load. Its readers share it, so nobody may change it.
type snapshotPage struct {
	records []*harmoniav1.Record // set for a JSON reader only
	encoded []byte               // a Snapshot message with nothing but the records
	rows    int
}

// snapshotLoad is one read of a scope for everyone on the node who opens it while the read runs.
// Whoever joins late starts at the first page, so a load takes readers until it drops a page.
type snapshotLoad struct {
	cancel context.CancelFunc

	mu      sync.Mutex
	changed *sync.Cond
	pages   []*snapshotPage
	dropped int // pages that every reader has, which are no longer in pages
	held    int // bytes in pages
	readers map[*snapshotReader]struct{}
	closed  bool // takes no more readers
	done    bool
	cursor  string
	err     error
}

type snapshotReader struct{ next int }

type snapshotLoadKey struct {
	scope  string
	format harmonia.Format
}

// shareSnapshot sends emit every page of the scope and returns the cursor it was read at. People who
// open a scope together get one read and one encoding of it. The snapshot depends on the scope only,
// never on who asks: access is checked for each subscription before.
func (g *Gateway) shareSnapshot(ctx context.Context, source ScopeSource, scope *harmoniav1.Scope, format harmonia.Format, emit func(*snapshotPage) error) (string, error) {
	if source.Watch != nil { // cheap to read, and the watch has to start before the read does
		return g.readSnapshot(ctx, source, scope, func(records []*harmoniav1.Record) error {
			page, err := newSnapshotPage(format, records)
			if err != nil {
				return err
			}
			return emit(page)
		})
	}
	key := snapshotLoadKey{scopeKey(scope), format}
	reader := &snapshotReader{}
	g.mu.Lock()
	load := g.snapshotLoads[key]
	if load == nil || !load.join(reader) {
		load = &snapshotLoad{readers: map[*snapshotReader]struct{}{reader: {}}, err: errSnapshotLoadFailed}
		load.changed = sync.NewCond(&load.mu)
		var loadCtx context.Context
		loadCtx, load.cancel = context.WithTimeout(context.WithoutCancel(ctx), snapshotLoadTimeout)
		g.snapshotLoads[key] = load
		go g.runSnapshotLoad(loadCtx, key, load, source, scope)
	}
	g.mu.Unlock()
	defer load.leave(reader)
	defer context.AfterFunc(ctx, load.wake)()
	for {
		page, err := load.page(ctx, reader)
		if err != nil {
			return "", err
		}
		if page == nil {
			return load.cursor, nil
		}
		if err := emit(page); err != nil {
			return "", err
		}
	}
}

func newSnapshotPage(format harmonia.Format, records []*harmoniav1.Record) (*snapshotPage, error) {
	if format == harmonia.FormatJSON {
		return &snapshotPage{records: records, rows: len(records)}, nil
	}
	encoded, err := proto.Marshal(&harmoniav1.Snapshot{Records: records})
	return &snapshotPage{encoded: encoded, rows: len(records)}, err
}

func (g *Gateway) runSnapshotLoad(ctx context.Context, key snapshotLoadKey, load *snapshotLoad, source ScopeSource, scope *harmoniav1.Scope) {
	defer load.cancel()
	defer context.AfterFunc(ctx, load.wake)()
	cursor, err := "", errSnapshotLoadFailed
	release := func() {}
	// Also after a panic, or the readers would wait for ever.
	defer func() {
		g.mu.Lock()
		if g.snapshotLoads[key] == load {
			delete(g.snapshotLoads, key)
		}
		g.mu.Unlock()
		load.finish(cursor, err)
		load.waitForReaders(ctx)
		release()
	}()
	defer background.Recover(ctx, "harmonia_snapshot_load")
	free, placeErr := g.snapshotPlace(ctx)
	if placeErr != nil {
		err = placeErr
		return
	}
	release = free
	cursor, err = source.Store.Snapshot(ctx, scope, g.cfg.SnapshotPageSize, func(records []*harmoniav1.Record) error {
		page, err := newSnapshotPage(key.format, records)
		if err != nil {
			return err
		}
		return load.add(ctx, page)
	})
}

func (l *snapshotLoad) wake() {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.changed.Broadcast()
}

func (l *snapshotLoad) join(reader *snapshotReader) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.closed || len(l.readers) == 0 { // without readers it is being cancelled
		return false
	}
	l.readers[reader] = struct{}{}
	return true
}

// leave cancels the load when nobody is left to read it.
func (l *snapshotLoad) leave(reader *snapshotReader) {
	l.mu.Lock()
	defer l.mu.Unlock()
	delete(l.readers, reader)
	if len(l.readers) == 0 {
		l.cancel()
	}
	l.changed.Broadcast()
}

// add waits while the window is full, and from then on drops the pages that every reader has.
func (l *snapshotLoad) add(ctx context.Context, page *snapshotPage) error {
	l.mu.Lock()
	defer l.mu.Unlock()
	for ctx.Err() == nil && l.held > 0 && l.held+len(page.encoded) > snapshotWindow {
		l.closed = true
		if !l.drop() {
			l.changed.Wait()
		}
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	l.pages = append(l.pages, page)
	l.held += len(page.encoded)
	l.changed.Broadcast()
	return nil
}

// drop lets go of the pages that every reader has, and reports whether there were any.
func (l *snapshotLoad) drop() bool {
	slowest := l.dropped + len(l.pages)
	for reader := range l.readers {
		slowest = min(slowest, reader.next)
	}
	count := slowest - l.dropped
	for i := range count {
		l.held -= len(l.pages[i].encoded)
		l.pages[i] = nil
	}
	l.pages = l.pages[count:]
	l.dropped = slowest
	return count > 0
}

// page returns the reader's next page, or nil after the last one.
func (l *snapshotLoad) page(ctx context.Context, reader *snapshotReader) (*snapshotPage, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	for {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		if at := reader.next - l.dropped; at < len(l.pages) {
			reader.next++
			page := l.pages[at]
			if l.closed {
				l.drop()
				l.changed.Broadcast() // add may have room now
			}
			return page, nil
		}
		if l.done {
			return nil, l.err
		}
		l.changed.Wait()
	}
}

func (l *snapshotLoad) finish(cursor string, err error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.closed, l.done = true, true
	l.cursor, l.err = cursor, err
	l.changed.Broadcast()
}

func (l *snapshotLoad) waitForReaders(ctx context.Context) {
	l.mu.Lock()
	defer l.mu.Unlock()
	for len(l.readers) > 0 && ctx.Err() == nil {
		l.changed.Wait()
	}
}

// sharedSnapshot is a page on its way to one client. The page is common to all of its readers; the
// rest is the client's own.
type sharedSnapshot struct {
	requestID uint64
	page      *snapshotPage
	// rest is the Snapshot without its records.
	rest *harmoniav1.Snapshot
}

// marshal encodes the ServerMessage. A protobuf message may be split into parts that follow each
// other, so the client's fields go in front of the encoded records.
func (s *sharedSnapshot) marshal(format harmonia.Format) ([]byte, error) {
	if format == harmonia.FormatJSON {
		s.rest.Records = s.page.records
		return harmonia.Marshal(format, snapshotMessage(s.requestID, s.rest))
	}
	rest, err := proto.Marshal(s.rest)
	if err != nil {
		return nil, err
	}
	size := len(rest) + len(s.page.encoded)
	data := make([]byte, 0, size+32)
	if s.requestID != 0 {
		data = protowire.AppendTag(data, requestIDField, protowire.VarintType)
		data = protowire.AppendVarint(data, s.requestID)
	}
	data = protowire.AppendTag(data, snapshotField, protowire.BytesType)
	data = protowire.AppendVarint(data, uint64(size))
	return append(append(data, rest...), s.page.encoded...), nil
}

var (
	serverMessageFields = (&harmoniav1.ServerMessage{}).ProtoReflect().Descriptor().Fields()
	requestIDField      = serverMessageFields.ByName("request_id").Number()
	snapshotField       = serverMessageFields.ByName("snapshot").Number()
)
