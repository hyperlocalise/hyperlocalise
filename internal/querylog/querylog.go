// Package querylog adds changes to queries and their replies to sync_changes, the log that Harmonia
// follows.
//
// The editor's tables are logged by triggers. These are not: every writer of issue_sheet_issues,
// issue_sheet_row_values, issue_sheet_comments and issue_comment_agent_replies calls this package in
// the transaction that writes, so a change is logged exactly when it is saved.
// docs/contributing/synced-table-writers.mdx lists the writers.
//
// Keep it in step with recordQueryChanges in
// apps/hyperlocalise-web/src/lib/sync/query-changes.ts.
package querylog

import (
	"context"
	"fmt"

	"github.com/hyperlocalise/hyperlocalise/internal/syncwake"
	"github.com/jackc/pgx/v5/pgconn"
)

// Entity kinds, as sync_changes.entity_kind stores them.
const (
	// Query is a query with its column values. A value is logged as a change to its query.
	Query = "query"
	// Reply is a reply with the state of the agent's answer to it.
	Reply = "query_reply"
)

// Family is sync_changes.reset_family for queries and replies.
const Family = "queries"

// resetThreshold is how many rows one call logs before it writes one reset marker in their place.
// The editor's triggers use the same number.
const resetThreshold = 5000

// Execer runs a statement in the transaction that writes the rows.
type Execer interface {
	Exec(context.Context, string, ...any) (pgconn.CommandTag, error)
}

// Project is where the rows are, and who changes them.
type Project struct {
	OrganizationID, ID string
	// UserID is the person who makes the change. When it is empty, the change is attributed to the
	// transaction's synctag, if it has one.
	UserID string
}

// Changed logs rows that were added or changed. Clients then get each one as it is now.
func (p Project) Changed(ctx context.Context, tx Execer, kind string, ids ...string) error {
	return p.log(ctx, tx, kind, false, ids)
}

// Deleted logs rows that are gone. A deleted query takes its replies with it, so they need no
// entry. A deleted reply does not: name the replies under it too.
func (p Project) Deleted(ctx context.Context, tx Execer, kind string, ids ...string) error {
	return p.log(ctx, tx, kind, true, ids)
}

func (p Project) log(ctx context.Context, tx Execer, kind string, deleted bool, ids []string) error {
	if len(ids) == 0 {
		return nil
	}
	if len(ids) > resetThreshold {
		return p.Reset(ctx, tx)
	}
	if _, err := tx.Exec(ctx, `
        insert into sync_changes (
            organization_id, project_id, entity_kind, entity_id, deleted, operation_id, actor_kind, actor_user_id
        )
        select $1, $2, $3, changed.id, $4, `+attributionSQL("$5")+`
        from unnest($6::uuid[]) as changed(id)`,
		p.OrganizationID, p.ID, kind, deleted, p.UserID, ids); err != nil {
		return fmt.Errorf("log query changes: %w", err)
	}
	syncwake.Note(ctx, p.ID)
	return nil
}

// Reset makes clients read all of the project's queries again. Use it for a change to too many to
// name, such as a deleted column.
func (p Project) Reset(ctx context.Context, tx Execer) error {
	if _, err := tx.Exec(ctx, `
        insert into sync_changes (
            organization_id, project_id, entity_kind, reset_family, operation_id, actor_kind, actor_user_id
        )
        values ($1, $2, 'reset', '`+Family+`', `+attributionSQL("$3")+`)`,
		p.OrganizationID, p.ID, p.UserID); err != nil {
		return fmt.Errorf("log query reset: %w", err)
	}
	syncwake.Note(ctx, p.ID)
	return nil
}

// attributionSQL is the operation, and who made it: the person in the parameter, or else the
// transaction's synctag.
func attributionSQL(user string) string {
	return `nullif(current_setting('sync.operation_id', true), ''),
            case when ` + user + `::text <> '' then 'user' else nullif(current_setting('sync.actor_kind', true), '') end,
            coalesce(nullif(` + user + `::text, ''), nullif(current_setting('sync.actor_user_id', true), ''))::uuid`
}
