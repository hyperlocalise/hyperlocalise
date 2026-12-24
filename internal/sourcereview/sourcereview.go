// Package sourcereview decides which strings wait for a person to approve their source text before
// they are translated.
//
// A project asks for it with projects.source_review_required. A string then waits until
// project_translation_keys.source_approved_at is set, and a database trigger clears that when the
// source text changes. While a string waits, translation jobs leave it alone and nobody saves a
// translation of it in the editor or through the API. Imports of existing translations are let
// through: they were made elsewhere. Keep the rule in step with
// apps/hyperlocalise-web/src/lib/projects/source-review/source-review.ts.
package sourcereview

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"
)

const (
	// PendingCode is the error code of a write refused because the string waits.
	PendingCode = "source_review_pending"
	// PendingMessage says so to people.
	PendingMessage = "The source text waits for review. It can be translated once it is approved."
)

// DB is a pool or a transaction.
type DB interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
}

// UnapprovedSQL is a SQL predicate, true when the key aliased `alias` has source text a person
// could approve and nobody has. It does not look at the project's setting. Hidden strings, blank
// ones, plural forms that only target languages have, and the callout marks the editor leaves out
// never need it.
func UnapprovedSQL(alias string) string {
	return `(` + alias + `.source_approved_at is null and not ` + alias + `.is_hidden and not ` + alias + `.plural_target_only
            and btrim(` + alias + `.source_text) not in ('', ':::') and btrim(` + alias + `.source_text) not like ':::callout%')`
}

// AwaitsSQL is a SQL predicate, true when the key aliased `alias` waits for its source text to be
// approved: UnapprovedSQL in a project that asks for it.
func AwaitsSQL(alias string) string {
	return `(` + UnapprovedSQL(alias) + ` and exists (
            select 1 from projects srp where srp.id = ` + alias + `.project_id and srp.source_review_required))`
}

// Awaiting returns which of a project's strings wait, by ID in lower case.
func Awaiting(ctx context.Context, db DB, projectID string, keyIDs []string) (map[string]bool, error) {
	waiting := map[string]bool{}
	if len(keyIDs) == 0 {
		return waiting, nil
	}
	rows, err := db.Query(ctx, `
        select k.id::text from project_translation_keys k
        where k.project_id = $1 and k.id = any($2::uuid[]) and `+AwaitsSQL("k"), projectID, keyIDs)
	if err != nil {
		return nil, fmt.Errorf("find strings waiting for source review: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return nil, fmt.Errorf("find strings waiting for source review: %w", err)
	}
	for _, id := range ids {
		waiting[id] = true
	}
	return waiting, nil
}

// ApproveTranslated approves the source text of every string of a project that has a translation,
// for a project that starts to ask for the review: what is translated already goes on as before, and
// the review starts with what is left. No person approved it, so none is named.
func ApproveTranslated(ctx context.Context, tx pgx.Tx, projectID string) error {
	if _, err := tx.Exec(ctx, `
        update project_translation_keys k
        set source_approved_at = now(), source_approved_by_user_id = null
        where k.project_id = $1 and k.source_approved_at is null
            and exists (
                select 1 from project_translations t
                where t.translation_key_id = k.id and btrim(t.text) <> ''
            )`, projectID); err != nil {
		return fmt.Errorf("approve source text that is translated: %w", err)
	}
	return nil
}
