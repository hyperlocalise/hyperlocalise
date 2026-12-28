// Package languagelog adds changes to glossaries and dictionaries to sync_changes, the log that
// Harmonia follows.
//
// Like queries, these tables have no triggers. Every writer of glossary_concepts, glossary_terms,
// project_glossaries, spellcheck_word_library_words and project_spellcheck_word_libraries, and of
// what a glossary or dictionary itself says about its use, calls this package in the transaction
// that writes. docs/contributing/synced-table-writers.mdx lists the writers.
//
// A glossary or dictionary belongs to no project, so its changes carry a topic, which every project
// that uses it follows. Which ones a project uses is logged on the project.
//
// Keep it in step with apps/hyperlocalise-web/src/lib/sync/language-changes.ts.
package languagelog

import (
	"context"
	"fmt"
	"slices"

	"github.com/hyperlocalise/hyperlocalise/internal/syncwake"
	"github.com/jackc/pgx/v5/pgconn"
)

// Entity kinds, as sync_changes.entity_kind stores them.
const (
	// Concept is a glossary concept with its terms. A term is logged as a change to its concept.
	Concept = "glossary_concept"
	// Words is a dictionary. A word is logged as a change to its dictionary.
	Words = "dictionary"
)

// Family is sync_changes.reset_family for all of them.
const Family = "language"

// resetThreshold is how many concepts one call logs before it writes one reset marker in their
// place. Clients read a whole project's terms quickly, so it is lower than the editor's.
const resetThreshold = 1000

// Execer runs a statement in the transaction that writes the rows.
type Execer interface {
	Exec(context.Context, string, ...any) (pgconn.CommandTag, error)
}

// GlossaryTopic is sync_changes.topic for a glossary.
func GlossaryTopic(id string) string { return "glossary:" + id }

// DictionaryTopic is sync_changes.topic for a dictionary.
func DictionaryTopic(id string) string { return "dictionary:" + id }

// Log is the workspace the rows are in, and who changes them.
type Log struct {
	OrganizationID string
	// UserID is the person who makes the change. When it is empty, the change is attributed to the
	// transaction's synctag, if it has one.
	UserID string
}

// Concepts logs concepts of a glossary that were added, changed or deleted, or whose terms were.
// Clients then get each one as it is now.
func (l Log) Concepts(ctx context.Context, tx Execer, glossaryID string, ids ...string) error {
	if len(ids) > resetThreshold {
		return l.Glossary(ctx, tx, glossaryID)
	}
	return l.changed(ctx, tx, GlossaryTopic(glossaryID), Concept, ids)
}

// Glossary makes clients read all terms of a glossary again. Use it for an import, and when the
// glossary is deleted or its source language changes.
func (l Log) Glossary(ctx context.Context, tx Execer, glossaryID string) error {
	return l.reset(ctx, tx, "", GlossaryTopic(glossaryID))
}

// Dictionary logs a dictionary whose words, status or shared locales changed, or that was deleted.
func (l Log) Dictionary(ctx context.Context, tx Execer, dictionaryID string) error {
	return l.changed(ctx, tx, DictionaryTopic(dictionaryID), Words, []string{dictionaryID})
}

// Projects logs projects whose glossaries or dictionaries were added, removed or put in another
// order, or whose source language changed.
func (l Log) Projects(ctx context.Context, tx Execer, projectIDs ...string) error {
	for _, projectID := range slices.Compact(slices.Sorted(slices.Values(projectIDs))) {
		if err := l.reset(ctx, tx, projectID, ""); err != nil {
			return err
		}
	}
	return nil
}

func (l Log) changed(ctx context.Context, tx Execer, topic, kind string, ids []string) error {
	if len(ids) == 0 {
		return nil
	}
	if _, err := tx.Exec(ctx, `
        insert into sync_changes (organization_id, topic, entity_kind, entity_id, operation_id, actor_kind, actor_user_id)
        select $1, $2, $3, changed.id, `+attributionSQL("$4")+`
        from unnest($5::uuid[]) as changed(id)`,
		l.OrganizationID, topic, kind, l.UserID, ids); err != nil {
		return fmt.Errorf("log %s changes: %w", kind, err)
	}
	syncwake.Note(ctx, topic)
	return nil
}

func (l Log) reset(ctx context.Context, tx Execer, projectID, topic string) error {
	if _, err := tx.Exec(ctx, `
        insert into sync_changes (organization_id, project_id, topic, entity_kind, reset_family, operation_id, actor_kind, actor_user_id)
        values ($1, nullif($2, ''), nullif($3, ''), 'reset', '`+Family+`', `+attributionSQL("$4")+`)`,
		l.OrganizationID, projectID, topic, l.UserID); err != nil {
		return fmt.Errorf("log language reset: %w", err)
	}
	syncwake.Note(ctx, projectID)
	syncwake.Note(ctx, topic)
	return nil
}

// attributionSQL is the operation, and who made it: the person in the parameter, or else the
// transaction's synctag.
func attributionSQL(user string) string {
	return `nullif(current_setting('sync.operation_id', true), ''),
            case when ` + user + `::text <> '' then 'user' else nullif(current_setting('sync.actor_kind', true), '') end,
            coalesce(nullif(` + user + `::text, ''), nullif(current_setting('sync.actor_user_id', true), ''))::uuid`
}
