// Package visualcapture stores versioned captures of a screen and binds strings to them.
//
// A capture is identified by project, branch, source instance, screen ID, locale, viewport
// and variant; each new content is a new immutable revision. go-svc uses it for uploads from
// the browser and the Figma plugin, and public-api for uploads with an API key. Callers check
// who may write and which branch they write to before they call it.
package visualcapture

import (
	"context"
	"log/slog"

	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// Pool is the database access the package needs.
type Pool interface {
	Begin(ctx context.Context) (pgx.Tx, error)
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// Store reads and writes captures.
type Store struct {
	Pool    Pool
	Objects *objectstore.Registry
}

// Scope is the project branch a caller may write to, and who writes.
type Scope struct {
	OrganizationID string
	ProjectID      string
	UserID         string
	// BranchID is nil on the default branch, whose captures carry no branch_id.
	BranchID *string
	Branch   string
}

// Error is a refusal the client can act on. Each service writes it in its own format.
type Error struct {
	Status        int
	Code, Message string
}

func (e *Error) Error() string { return e.Code }

func failure(status int, code, message string) error {
	return &Error{Status: status, Code: code, Message: message}
}

func (s Store) deleteObject(ctx context.Context, location, key string) {
	store, err := s.Objects.Resolve(location)
	if err == nil {
		err = store.Delete(ctx, key)
	}
	if err != nil {
		slog.WarnContext(ctx, "visual_context_object_delete_failed", "object_location", location, "error", err)
	}
}
