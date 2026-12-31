package harmoniagateway

import (
	"context"
	"log/slog"
	"strings"
	"sync/atomic"
	"time"

	"github.com/coder/websocket"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"google.golang.org/protobuf/proto"
)

// Why a connection or a subscription ended: the "reason" of its closing log line, and for a
// connection the tag of harmonia.connections.closed. Keep the set small and fixed.
const (
	causeDraining       = "server_draining"
	causeClientClosed   = "client_closed"
	causeConnectionLost = "connection_lost"
	causeIdle           = "idle"
	causeSlowClient     = "slow_client"
	causeTokenExpired   = "token_expired"
	causeAuthFailed     = "auth_failed"
	causeUserLimit      = "user_limit"
	causeVersion        = "version"
	causeNoHello        = "no_hello"
	causeProtocolError  = "protocol_error"
	causeFeedClosed     = "feed_closed"
	causeInternalError  = "internal_error"

	causeUnsubscribed     = "unsubscribed"
	causeAccessRevoked    = "access_revoked"
	causeReset            = "reset"
	causeReadFailed       = "read_failed"
	causeConnectionClosed = "connection_closed"
)

// connectionTotals is what one connection did, for its closing line.
type connectionTotals struct {
	subscriptions, resets, reauthentications atomic.Int64
	applied, rejected, changes, malformed    atomic.Int64
}

// enumSlug turns ERROR_CODE_NOT_FOUND into not_found, given the enum's prefix.
func enumSlug(name, prefix string) string {
	return strings.ToLower(strings.TrimPrefix(name, prefix))
}

func errorCode(failure *harmoniav1.Error) string {
	return enumSlug(failure.GetCode().String(), "ERROR_CODE_")
}

func resetReason(reason harmoniav1.ResetReason) string {
	return enumSlug(reason.String(), "RESET_REASON_")
}

func clientKind(client *harmoniav1.ClientInfo) string {
	return enumSlug(client.GetKind().String(), "CLIENT_KIND_")
}

func withError(attrs []any, err error) []any {
	return append(append(attrs, "error", err), servicelog.ErrorAttrs(err)...)
}

// identifyScope puts a scope's ids on every later line logged with ctx.
func identifyScope(ctx context.Context, subscriptionID string, scope *harmoniav1.Scope) {
	servicelog.Identify(ctx,
		"subscription_id", subscriptionID,
		"organization_id", scope.GetOrganizationId(),
		"project_id", scope.GetProjectId(),
		"file_id", scope.GetFileId(),
		"locale", scope.GetLocale())
	if kind := scope.GetKind(); kind != kindFile {
		servicelog.Identify(ctx, "scope_kind", enumSlug(kind.String(), "SCOPE_KIND_"))
	}
}

// snapshotSize adds up what a snapshot sent.
type snapshotSize struct{ rows, bytes int }

func (s *snapshotSize) add(snapshot *harmoniav1.Snapshot) {
	s.rows += len(snapshot.GetRecords())
	s.bytes += proto.Size(snapshot)
}

func (s *snapshotSize) addPage(page *snapshotPage) {
	s.rows += page.rows
	s.bytes += len(page.encoded)
}

func (g *Gateway) measureSnapshot(size snapshotSize) {
	g.cfg.Metrics.Histogram("harmonia.snapshot.rows", float64(size.rows))
	g.cfg.Metrics.Histogram("harmonia.snapshot.bytes", float64(size.bytes))
}

// logConnectionEnd writes the one line a connection ends in: why it closed and all it did.
func (c *connection) logConnectionEnd() {
	c.mu.Lock()
	closed, opened := c.closed, c.opened
	c.mu.Unlock()
	if opened.IsZero() {
		return // already logged as rejected
	}
	level := slog.LevelInfo
	if closed.cause == causeInternalError {
		level = slog.LevelWarn
	}
	c.g.log.Log(c.ctx, level, "harmonia_connection_closed",
		"reason", closed.cause,
		"close_code", int(closed.code),
		"duration_ms", time.Since(opened).Milliseconds(),
		"client_kind", clientKind(c.client),
		"client_version", c.client.GetVersion(),
		"subscriptions", c.totals.subscriptions.Load(),
		"mutations_applied", c.totals.applied.Load(),
		"mutations_rejected", c.totals.rejected.Load(),
		"changes_delivered", c.totals.changes.Load(),
		"resets", c.totals.resets.Load(),
		"malformed_frames", c.totals.malformed.Load(),
		"reauthentications", c.totals.reauthentications.Load())
	c.g.cfg.Metrics.Count("harmonia.connections.closed", 1, "reason:"+closed.cause)
}

// readEndCause says why a read ended when the server did not close the connection itself.
func readEndCause(err error, idle bool) closeRequest {
	switch status := websocket.CloseStatus(err); {
	case idle:
		return closeRequest{code: closeNormal, cause: causeIdle}
	case status != -1:
		return closeRequest{code: status, cause: causeClientClosed}
	default:
		return closeRequest{code: closeNormal, cause: causeConnectionLost}
	}
}
