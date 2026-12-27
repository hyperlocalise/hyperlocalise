// Package synctag tags a transaction's writes to synced tables for the Harmonia change log,
// sync_changes (HL-1098, HL-1105).
//
// Triggers write the log, so they capture every write but cannot see who made it. A writer calls
// Tag once at the start of each transaction that changes project_translations,
// project_translation_keys, project_translation_comments or project_cat_segment_locks. The
// settings last until the transaction ends, and the log's column defaults read them, so every log
// row the transaction writes names its actor and operation.
//
// Keep it in step with tagSyncChanges in apps/hyperlocalise-web/src/lib/sync/sync-changes.ts.
// docs/contributing/synced-table-writers.mdx lists every writer.
package synctag

import (
	"context"
	"errors"

	"github.com/hyperlocalise/hyperlocalise/internal/syncwake"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// Actor kinds, matching sync_changes.actor_kind and project_translation_revisions.actor_kind.
const (
	// User is a person, named by UserID.
	User = "user"
	// Agent is an AI agent or translation job. UserID names the person who started it, if any.
	Agent = "agent"
	// System is an import, sync, merge or other write no person made directly. UserID names the
	// person who started it, if any.
	System = "system"
)

// Tags says who made a transaction's writes.
type Tags struct {
	// ActorKind is User, Agent or System. Required.
	ActorKind string
	// ActorUserID is the person behind the write. Required for User.
	ActorUserID string
	// OperationID groups the writes of one mutation or operation; optional.
	OperationID string
	// Bulk marks one transaction of an operation that writes more rows than the reset threshold
	// across several transactions: each writes one reset marker per project.
	Bulk bool
}

// ErrInvalidTags is returned for an unknown actor kind, or a user actor with no user id.
var ErrInvalidTags = errors.New("synctag: invalid tags")

// Execer runs a statement: a pgx.Tx, or a pgx.Conn or pool inside a transaction.
type Execer interface {
	Exec(context.Context, string, ...any) (pgconn.CommandTag, error)
}

// UserOrSystem names a person when userID is set, and the system otherwise.
func UserOrSystem(userID string) Tags {
	if userID == "" {
		return Tags{ActorKind: System}
	}
	return Tags{ActorKind: User, ActorUserID: userID}
}

// WithOperation returns t with OperationID set.
func (t Tags) WithOperation(operationID string) Tags {
	t.OperationID = operationID
	return t
}

// Tag sets the transaction's sync settings. Call it inside the transaction, before its first
// write to a synced table. Calling it again replaces the earlier tags for later writes.
func Tag(ctx context.Context, tx Execer, tags Tags) error {
	args, err := tags.args()
	if err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, tagSQL, args...); err != nil {
		return err
	}
	syncwake.NoteTagged(ctx)
	return nil
}

// Queue is Tag as a part of a batch that the transaction sends. Queue it before the batch's writes.
func Queue(ctx context.Context, batch *pgx.Batch, tags Tags) error {
	args, err := tags.args()
	if err != nil {
		return err
	}
	batch.Queue(tagSQL, args...).Exec(func(pgconn.CommandTag) error {
		syncwake.NoteTagged(ctx)
		return nil
	})
	return nil
}

const tagSQL = `
        select set_config('sync.actor_kind', $1, true),
            set_config('sync.actor_user_id', $2, true),
            set_config('sync.operation_id', $3, true),
            set_config('sync.bulk', $4, true)`

func (t Tags) args() ([]any, error) {
	switch t.ActorKind {
	case User:
		if t.ActorUserID == "" {
			return nil, ErrInvalidTags
		}
	case Agent, System:
	default:
		return nil, ErrInvalidTags
	}
	bulk := ""
	if t.Bulk {
		bulk = "on"
	}
	return []any{t.ActorKind, t.ActorUserID, t.OperationID, bulk}, nil
}

// Beginner starts a transaction: a pgxpool.Pool, a pgx.Conn or a pgx.Tx.
type Beginner interface {
	Begin(context.Context) (pgx.Tx, error)
}

// InTx runs fn in a transaction on db that Tag has tagged, and commits it when fn returns nil.
// Use it for a write to a synced table that would otherwise run outside a transaction, where
// the transaction-local tags would be lost.
func InTx(ctx context.Context, db Beginner, tags Tags, fn func(pgx.Tx) error) error {
	return pgx.BeginFunc(ctx, db, func(tx pgx.Tx) error {
		if err := Tag(ctx, tx, tags); err != nil {
			return err
		}
		return fn(tx)
	})
}
