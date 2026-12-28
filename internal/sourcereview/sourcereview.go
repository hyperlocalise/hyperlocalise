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
// ones, plural forms that only target languages have, the callout marks the editor leaves out, and
// images and videos never need it.
func UnapprovedSQL(alias string) string {
	return `(` + alias + `.source_approved_at is null and ` + reviewableSQL(alias) + `)`
}

func reviewableSQL(alias string) string {
	return `(not ` + alias + `.is_hidden and not ` + alias + `.plural_target_only
            and btrim(` + alias + `.source_text) not in ('', ':::') and btrim(` + alias + `.source_text) not like ':::callout%'
            and not ` + MediaSQL(alias) + `)`
}

// MediaSQL is a SQL predicate, true when the key aliased `alias` is an image or a video: it says so,
// or its source text is the address of one. The addresses are those the editor shows as media
// (looksLikeEditorCatImageURL and looksLikeEditorCatVideoURL in go-svc).
func MediaSQL(alias string) string {
	text := `trim(` + alias + `.source_text)`
	path := `split_part(split_part(lower(regexp_replace(` + text + `, '^https?://[^/?#]+', '', 'i')), '?', 1), '#', 1)`
	return `(coalesce(` + alias + `.metadata->>'contentKind', '') in ('image_url','video_url')
            or ((` + text + ` like 'http://%' or ` + text + ` like 'https://%') and ` + path + ` ~ '\.(png|jpe?g|webp|mp4)$'))`
}

// AwaitsSQL is a SQL predicate, true when the key aliased `alias` waits for its source text to be
// approved: UnapprovedSQL in a project that asks for it.
func AwaitsSQL(alias string) string {
	return `(` + UnapprovedSQL(alias) + ` and exists (
            select 1 from projects srp where srp.id = ` + alias + `.project_id and srp.source_review_required))`
}

// AwaitingSQL reads which strings $2 of the project $1 wait, for a caller that sends it in a batch.
var AwaitingSQL = `
        select k.id::text from project_translation_keys k
        where k.project_id = $1 and k.id = any($2::uuid[]) and ` + AwaitsSQL("k")

// Awaiting returns which of a project's strings wait, by ID in lower case.
func Awaiting(ctx context.Context, db DB, projectID string, keyIDs []string) (map[string]bool, error) {
	waiting := map[string]bool{}
	if len(keyIDs) == 0 {
		return waiting, nil
	}
	rows, err := db.Query(ctx, AwaitingSQL, projectID, keyIDs)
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

// NotifyEditors makes open editors read the project's strings again, after its setting changed:
// which strings wait is worked out from the setting, so no row of theirs says that it changed.
func NotifyEditors(ctx context.Context, tx pgx.Tx, projectID string) error {
	if _, err := tx.Exec(ctx, `
        insert into sync_changes (organization_id, project_id, entity_kind, operation_id)
        select organization_id, id, 'reset', nullif(current_setting('sync.operation_id', true), '')
        from projects where id = $1`, projectID); err != nil {
		return fmt.Errorf("tell editors that the source review setting changed: %w", err)
	}
	return nil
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
