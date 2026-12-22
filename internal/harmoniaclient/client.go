// Package harmoniaclient is a small Harmonia client in Go, for tests and the load tool
// (tools/harmonia-load). It behaves like the web client where it matters for a deploy: it keeps
// its rows, cursor and edit queue across connections, sends one edit at a time, and sends an
// unanswered edit again with the same id. It counts what a correct server must never do.
package harmoniaclient

import (
	"context"
	"errors"
	"fmt"
	"math/rand/v2"
	"strings"
	"sync"
	"time"

	"github.com/coder/websocket"
	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/harmonia"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
)

const (
	minBackoff   = 100 * time.Millisecond
	maxBackoff   = 5 * time.Second
	pingInterval = 10 * time.Second
	readTimeout  = 45 * time.Second
	readLimit    = 64 << 20
)

// Options configures a Client.
type Options struct {
	// URL is the service's address, such as https://harmonia.hyperlocalise.com. It is asked for
	// again on every connection.
	URL func() string
	// Token is a session access token.
	Token string
	Scope *harmoniav1.Scope
}

// Row is a translation as the client sees it.
type Row struct {
	Text    string
	Version int64
}

// Stats counts what a client saw.
type Stats struct {
	Connections int
	Applied     int
	Rejected    int
	Resets      int
	// Duplicates counts changes delivered again at a version the client already had.
	Duplicates int
	// Restarting counts connections the server closed with "going away".
	Restarting int
	LastError  string
	// LastRejection is why the server refused the last edit it refused.
	LastRejection string
}

// Client follows one scope and saves translations to it.
type Client struct {
	options Options
	id      string

	mu       sync.Mutex
	rows     map[string]Row
	keys     []string
	staged   map[string]Row
	cursor   string
	caughtUp bool // the first snapshot is complete
	partial  bool // a snapshot has started and not ended
	queue    []*harmoniav1.Mutation
	counter  uint64
	sending  bool
	socket   *websocket.Conn
	stats    Stats
}

// New returns a Client. Run connects it.
func New(options Options) *Client {
	return &Client{options: options, id: uuid.NewString(), rows: map[string]Row{}}
}

// Run keeps the client connected until ctx ends.
func (c *Client) Run(ctx context.Context) {
	backoff := minBackoff
	for ctx.Err() == nil {
		opened, err := c.connect(ctx)
		if ctx.Err() != nil {
			return
		}
		c.mu.Lock()
		c.socket, c.sending = nil, false
		if err != nil {
			c.stats.LastError = err.Error()
			if websocket.CloseStatus(err) == websocket.StatusGoingAway {
				c.stats.Restarting++
			}
		}
		c.mu.Unlock()
		if opened {
			backoff = minBackoff
		}
		select {
		case <-ctx.Done():
		case <-time.After(backoff/2 + rand.N(backoff/2)):
		}
		backoff = min(backoff*2, maxBackoff)
	}
}

// Save queues an edit based on the version the client sees now.
func (c *Client) Save(ctx context.Context, keyID, text string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.counter++
	c.queue = append(c.queue, &harmoniav1.Mutation{
		MutationId: uuid.NewString(), Counter: c.counter, BaseVersion: c.rows[keyID].Version,
		Intent: &harmoniav1.Mutation_SaveTranslation{SaveTranslation: &harmoniav1.SaveTranslation{
			KeyId: keyID, Locale: c.options.Scope.GetLocale(), Text: text,
		}},
	})
	c.flushLocked(ctx)
}

// Pending is how many edits have no answer yet.
func (c *Client) Pending() int {
	c.mu.Lock()
	defer c.mu.Unlock()
	return len(c.queue)
}

// Ready reports whether the first snapshot has arrived.
func (c *Client) Ready() bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.caughtUp
}

// Rows is a copy of the translations by key id.
func (c *Client) Rows() map[string]Row {
	c.mu.Lock()
	defer c.mu.Unlock()
	rows := make(map[string]Row, len(c.rows))
	for id, row := range c.rows {
		rows[id] = row
	}
	return rows
}

// Keys is the ids of the file's strings, from the last snapshot.
func (c *Client) Keys() []string {
	c.mu.Lock()
	defer c.mu.Unlock()
	return append([]string(nil), c.keys...)
}

// Stats is what the client has seen so far.
func (c *Client) Stats() Stats {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.stats
}

func (c *Client) connect(ctx context.Context) (opened bool, err error) {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	address := "ws" + strings.TrimPrefix(strings.TrimSuffix(c.options.URL(), "/"), "http") + "/v1/harmonia/connect"
	socket, response, err := websocket.Dial(ctx, address, nil)
	if response != nil && response.Body != nil {
		_ = response.Body.Close()
	}
	if err != nil {
		return false, err
	}
	defer func() { _ = socket.CloseNow() }()
	socket.SetReadLimit(readLimit)
	if err := write(ctx, socket, &harmoniav1.ClientMessage{Body: &harmoniav1.ClientMessage_Hello{Hello: &harmoniav1.Hello{
		ProtocolVersion: harmonia.ProtocolVersion,
		Client:          &harmoniav1.ClientInfo{Kind: harmoniav1.ClientKind_CLIENT_KIND_WEB, Version: "0.0.0-test", ClientId: c.id},
		SessionToken:    c.options.Token,
	}}}); err != nil {
		return false, err
	}
	go ping(ctx, socket)
	for {
		message, err := read(ctx, socket)
		if err != nil {
			return opened, err
		}
		if message.GetWelcome() != nil {
			opened = true
			c.mu.Lock()
			c.socket = socket
			c.stats.Connections++
			c.mu.Unlock()
		}
		if err := c.receive(ctx, socket, message); err != nil {
			return opened, err
		}
	}
}

func (c *Client) receive(ctx context.Context, socket *websocket.Conn, message *harmoniav1.ServerMessage) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	switch body := message.GetBody().(type) {
	case *harmoniav1.ServerMessage_Welcome:
		c.partial = false
		if err := c.subscribeLocked(ctx, socket); err != nil {
			return err
		}
		c.flushLocked(ctx)
	case *harmoniav1.ServerMessage_Snapshot:
		if !c.partial {
			c.partial, c.keys, c.staged = true, nil, map[string]Row{}
		}
		for _, record := range body.Snapshot.GetRecords() {
			if key := record.GetKey(); key != nil {
				c.keys = append(c.keys, key.GetId())
			}
			if row := record.GetTranslation(); row != nil {
				c.staged[row.GetKeyId()] = Row{Text: row.GetText(), Version: row.GetVersion()}
			}
		}
		if body.Snapshot.GetComplete() {
			c.rows, c.staged, c.partial = c.staged, nil, false
			c.cursor, c.caughtUp = body.Snapshot.GetCursor(), true
		}
	case *harmoniav1.ServerMessage_Delta:
		for _, change := range body.Delta.GetChanges() {
			if row := change.GetUpsert().GetTranslation(); row != nil {
				if row.GetVersion() <= c.rows[row.GetKeyId()].Version {
					c.stats.Duplicates++
					continue
				}
				c.rows[row.GetKeyId()] = Row{Text: row.GetText(), Version: row.GetVersion()}
			}
		}
		c.cursor = body.Delta.GetCursor()
	case *harmoniav1.ServerMessage_Reset_:
		c.stats.Resets++
		c.cursor = ""
		return c.subscribeLocked(ctx, socket)
	case *harmoniav1.ServerMessage_PushResult:
		c.sending = false
		for _, result := range body.PushResult.GetResults() {
			if len(c.queue) == 0 || c.queue[0].GetMutationId() != result.GetMutationId() {
				return fmt.Errorf("answer for mutation %s, which was not sent", result.GetMutationId())
			}
			c.queue = c.queue[1:]
			if result.GetApplied() != nil {
				c.stats.Applied++
			} else {
				c.stats.Rejected++
				c.stats.LastRejection = result.GetRejected().GetReason().String()
			}
		}
		c.flushLocked(ctx)
	case *harmoniav1.ServerMessage_Error:
		return errors.New(body.Error.GetCode().String() + ": " + body.Error.GetMessage())
	}
	return nil
}

func (c *Client) subscribeLocked(ctx context.Context, socket *websocket.Conn) error {
	return write(ctx, socket, &harmoniav1.ClientMessage{Body: &harmoniav1.ClientMessage_Subscribe{Subscribe: &harmoniav1.Subscribe{
		SubscriptionId: uuid.NewString(), Scope: c.options.Scope, Cursor: c.cursor,
	}}})
}

// flushLocked sends the oldest edit. A failed write shows up in the read loop, which reconnects.
func (c *Client) flushLocked(ctx context.Context) {
	if c.socket == nil || c.sending || len(c.queue) == 0 {
		return
	}
	c.sending = true
	_ = write(ctx, c.socket, &harmoniav1.ClientMessage{Body: &harmoniav1.ClientMessage_Push{
		Push: &harmoniav1.Push{Mutations: c.queue[:1]},
	}})
}

func ping(ctx context.Context, socket *websocket.Conn) {
	ticker := time.NewTicker(pingInterval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			_ = write(ctx, socket, &harmoniav1.ClientMessage{Body: &harmoniav1.ClientMessage_Ping{Ping: &harmoniav1.Ping{}}})
		}
	}
}

func write(ctx context.Context, socket *websocket.Conn, message *harmoniav1.ClientMessage) error {
	data, err := harmonia.Marshal(harmonia.FormatBinary, message)
	if err != nil {
		return err
	}
	return socket.Write(ctx, websocket.MessageBinary, data)
}

func read(ctx context.Context, socket *websocket.Conn) (*harmoniav1.ServerMessage, error) {
	ctx, cancel := context.WithTimeout(ctx, readTimeout)
	defer cancel()
	_, data, err := socket.Read(ctx)
	if err != nil {
		return nil, err
	}
	message := &harmoniav1.ServerMessage{}
	return message, harmonia.Unmarshal(harmonia.FormatBinary, data, message)
}
