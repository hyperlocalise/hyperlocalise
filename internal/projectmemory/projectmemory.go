// Package projectmemory writes approved project translations into the translation memories a
// project writes to. go-svc (editor approvals, image approvals, promote from project) and
// public-api (string, review and import writes) share it, so every approval path builds the same
// memory units.
package projectmemory

import (
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"maps"
	"slices"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// ProvenanceApproved marks a memory unit written from an approved translation.
const ProvenanceApproved = "approved_job"

// Querier runs statements on a pool, connection or transaction.
type Querier interface {
	Query(context.Context, string, ...any) (pgx.Rows, error)
	Exec(context.Context, string, ...any) (pgconn.CommandTag, error)
}

// DB is a Querier that can also open a (nested) transaction: a pool, or a transaction, where
// Begin makes a savepoint.
type DB interface {
	Querier
	Begin(context.Context) (pgx.Tx, error)
}

// Entry is one approved source/target pair bound for a native memory.
type Entry struct {
	TargetLocale string
	SourceText   string
	TargetText   string
	// ExternalKey identifies the unit for sync and dedupe (unique per memory).
	ExternalKey string
	// SegmentKey and Context make the unit's context_key, as the database derives it from the
	// metadata's segmentKey and context values. Both are written into the metadata.
	SegmentKey string
	Context    string
	// Metadata is extra metadata to store; segmentKey and context are set from the fields above.
	Metadata map[string]any
	// ReviewedBy is the user who approved the translation and ReviewedAt when they did. Both are
	// nil when nobody is known to have.
	ReviewedBy *string
	ReviewedAt *time.Time
}

func (e Entry) normalized() string {
	return memoryinterchange.NormalizeSourceText(e.SourceText)
}

// ContextKey is the unit's context_key (memoryinterchange.ContextKey).
func (e Entry) ContextKey() string {
	return memoryinterchange.ContextKey(e.SegmentKey, e.Context)
}

func (e Entry) metadataJSON() ([]byte, error) {
	metadata := make(map[string]any, len(e.Metadata)+2)
	maps.Copy(metadata, e.Metadata)
	delete(metadata, "segmentKey")
	delete(metadata, "context")
	if e.SegmentKey != "" {
		metadata["segmentKey"] = e.SegmentKey
	}
	if e.Context != "" {
		metadata["context"] = e.Context
	}
	return json.Marshal(metadata)
}

// dedupeEntries keeps the last entry per unit (target locale, normalized source, context key):
// one statement may write each unit once. Entries with an empty side are dropped. The units come
// back in one fixed order: PostgreSQL locks them in the order they are written, so two approvals
// of the same strings then wait for each other's turn instead of deadlocking.
func dedupeEntries(entries []Entry) []Entry {
	index := make(map[string]int, len(entries))
	out := make([]Entry, 0, len(entries))
	for _, entry := range entries {
		if strings.TrimSpace(entry.SourceText) == "" || strings.TrimSpace(entry.TargetText) == "" || strings.TrimSpace(entry.TargetLocale) == "" {
			continue
		}
		key := entry.TargetLocale + "\x00" + entry.normalized() + "\x00" + entry.ContextKey()
		if i, ok := index[key]; ok {
			out[i] = entry
			continue
		}
		index[key] = len(out)
		out = append(out, entry)
	}
	// Two units must not claim one external key either (the unique memory/external_key index):
	// the later unit keeps it.
	owner := make(map[string]int, len(out))
	for i, entry := range out {
		if entry.ExternalKey == "" {
			continue
		}
		if previous, ok := owner[entry.ExternalKey]; ok {
			out[previous].ExternalKey = ""
		}
		owner[entry.ExternalKey] = i
	}
	slices.SortFunc(out, func(a, b Entry) int {
		return cmp.Or(
			cmp.Compare(a.TargetLocale, b.TargetLocale),
			cmp.Compare(a.normalized(), b.normalized()),
			cmp.Compare(a.ContextKey(), b.ContextKey()),
		)
	})
	return out
}

// UpsertApproved writes approved pairs into one memory, replacing the unit with the same
// normalized source and context; the unit takes the new source text too, so its source and
// target agree. Entries are de-duplicated by unit first. Another unit holding one of the
// external keys (its source text has since changed) gives the key up and stays as a unit of its
// own. The unit names the entry's reviewer and nobody from before, who approved another text. It
// returns the number of units written. The caller checks the memory is writable.
func UpsertApproved(ctx context.Context, db Querier, memoryID, sourceLocale string, entries []Entry) (int, error) {
	entries = dedupeEntries(entries)
	if len(entries) == 0 {
		return 0, nil
	}
	n := len(entries)
	targetLocales := make([]string, n)
	sourceTexts := make([]string, n)
	normalized := make([]string, n)
	targetTexts := make([]string, n)
	externalKeys := make([]*string, n)
	contextKeys := make([]string, n)
	metadata := make([]string, n)
	reviewedBy := make([]*string, n)
	reviewedAt := make([]*time.Time, n)
	for i, entry := range entries {
		meta, err := entry.metadataJSON()
		if err != nil {
			return 0, err
		}
		targetLocales[i] = entry.TargetLocale
		sourceTexts[i] = entry.SourceText
		normalized[i] = entry.normalized()
		targetTexts[i] = entry.TargetText
		if entry.ExternalKey != "" {
			key := entry.ExternalKey
			externalKeys[i] = &key
		}
		contextKeys[i] = entry.ContextKey()
		metadata[i] = string(meta)
		reviewedBy[i], reviewedAt[i] = entry.ReviewedBy, entry.ReviewedAt
	}
	if _, err := db.Exec(ctx, `
		update memory_entries e
		set external_key = null, version = e.version + 1, updated_at = now()
		from unnest($3::text[], $4::text[], $5::text[], $6::text[]) as t(target_locale, normalized, context_key, external_key)
		where e.memory_id = $1 and t.external_key is not null and e.external_key = t.external_key
			and not (e.source_locale = $2 and e.target_locale = t.target_locale
				and e.normalized_source_text = t.normalized and e.context_key = t.context_key)`,
		memoryID, sourceLocale, targetLocales, normalized, contextKeys, externalKeys); err != nil {
		return 0, err
	}
	tag, err := db.Exec(ctx, `
		insert into memory_entries (
			memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text,
			provenance, review_status, external_key, metadata, reviewed_by_user_id, reviewed_at
		)
		select $1, $2, t.target_locale, t.source_text, t.normalized, t.target_text,
			$9, 'approved', t.external_key, t.metadata::jsonb, t.reviewed_by::uuid, t.reviewed_at
		from unnest($3::text[], $4::text[], $5::text[], $6::text[], $7::text[], $8::text[], $10::text[], $11::timestamptz[])
			as t(target_locale, source_text, normalized, target_text, external_key, metadata, reviewed_by, reviewed_at)
		on conflict (memory_id, source_locale, target_locale, normalized_source_text, context_key) do update set
			source_text = excluded.source_text,
			target_text = excluded.target_text,
			provenance = excluded.provenance,
			review_status = excluded.review_status,
			external_key = excluded.external_key,
			metadata = excluded.metadata,
			reviewed_by_user_id = excluded.reviewed_by_user_id,
			reviewed_at = excluded.reviewed_at,
			modified_by_user_id = excluded.reviewed_by_user_id,
			version = memory_entries.version + 1,
			updated_at = now()`,
		memoryID, sourceLocale, targetLocales, sourceTexts, normalized, targetTexts, externalKeys, metadata, ProvenanceApproved,
		reviewedBy, reviewedAt)
	if err != nil {
		return 0, err
	}
	return int(tag.RowsAffected()), nil
}

// ProvenanceFileJob marks a draft unit a file translation job wrote.
const ProvenanceFileJob = "file_job"

// PendingWriteBatchSize is how many units one pending write statement takes.
const PendingWriteBatchSize = 500

// UpsertPending writes draft pairs into one memory for review (review_status 'pending'), in
// batches of PendingWriteBatchSize. An approved unit with the same normalized source and context
// is never overwritten; any other unit takes the new source and target text, provenance, external
// key and metadata. A unit somebody archived stays archived while its translation is the same: a job
// that writes it again must not bring it back. A unit whose texts, provenance and review status would stay the same is left
// alone, so it keeps the external key, metadata, version and date of the write that last changed
// it. Entries are de-duplicated by unit first. It returns the units written. The caller checks the
// memory is writable. It mirrors persistEntries in the web app's
// src/lib/translation/file-memory.ts.
func UpsertPending(ctx context.Context, db Querier, memoryID, sourceLocale, provenance string, entries []Entry) (int, error) {
	entries = dedupeEntries(entries)
	written := 0
	for start := 0; start < len(entries); start += PendingWriteBatchSize {
		batch := entries[start:min(start+PendingWriteBatchSize, len(entries))]
		n := len(batch)
		targetLocales := make([]string, n)
		sourceTexts := make([]string, n)
		normalized := make([]string, n)
		targetTexts := make([]string, n)
		externalKeys := make([]*string, n)
		contextKeys := make([]string, n)
		metadata := make([]string, n)
		for i, entry := range batch {
			meta, err := entry.metadataJSON()
			if err != nil {
				return written, err
			}
			targetLocales[i] = entry.TargetLocale
			sourceTexts[i] = entry.SourceText
			normalized[i] = entry.normalized()
			targetTexts[i] = entry.TargetText
			if entry.ExternalKey != "" {
				key := entry.ExternalKey
				externalKeys[i] = &key
			}
			contextKeys[i] = entry.ContextKey()
			metadata[i] = string(meta)
		}
		// Units to leave alone are filtered out before the insert, not only in its conflict clause:
		// PostgreSQL builds a row's search documents before it looks for the conflict.
		tag, err := db.Exec(ctx, `
			insert into memory_entries (
				memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text,
				provenance, review_status, external_key, metadata
			)
			select $1, $2, t.target_locale, t.source_text, t.normalized, t.target_text,
				$9, 'pending', t.external_key, t.metadata::jsonb
			from unnest($3::text[], $4::text[], $5::text[], $6::text[], $7::text[], $8::text[], $10::text[])
				as t(target_locale, source_text, normalized, target_text, external_key, metadata, context_key)
			where not exists (
				select 1 from memory_entries e
				where e.memory_id = $1 and e.source_locale = $2 and e.target_locale = t.target_locale
					and e.normalized_source_text = t.normalized and e.context_key = t.context_key
					and (e.review_status = 'approved'
						or (e.review_status = 'pending' and e.provenance = $9
							and e.source_text = t.source_text and e.target_text = t.target_text)
						or (e.review_status = 'archived' and e.target_text = t.target_text))
			)
			on conflict (memory_id, source_locale, target_locale, normalized_source_text, context_key) do update set
				source_text = excluded.source_text,
				target_text = excluded.target_text,
				provenance = excluded.provenance,
				review_status = excluded.review_status,
				external_key = excluded.external_key,
				metadata = excluded.metadata,
				version = memory_entries.version + 1,
				updated_at = now()
			where memory_entries.review_status <> 'approved'
				and not (memory_entries.review_status = 'archived' and memory_entries.target_text = excluded.target_text)`,
			memoryID, sourceLocale, targetLocales, sourceTexts, normalized, targetTexts, externalKeys, metadata, provenance, contextKeys)
		if err != nil {
			return written, err
		}
		written += int(tag.RowsAffected())
	}
	return written, nil
}

// WritableMemoryIDs lists the memories a project writes approved translations to: its writable
// attachments to active native memories of its workspace, in search order. Read-only, archived,
// draft and external memories are left out, and so are memories that take nothing from projects
// by themselves (auto_add_from_projects).
func WritableMemoryIDs(ctx context.Context, db Querier, organizationID, projectID string) ([]string, error) {
	rows, err := db.Query(ctx, `
		select m.id::text
		from project_memories pm
		join memories m on m.id = pm.memory_id and m.organization_id = pm.organization_id
		where pm.organization_id = $1 and pm.project_id = $2 and pm.writable
			and m.source = 'native' and m.status = 'active' and m.auto_add_from_projects
		order by pm.priority, pm.created_at, m.id`,
		organizationID, projectID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[string])
}

// WriteEntries writes approved pairs into every writable memory of the project. sourceLocale is
// the project's source locale. It returns the units written across memories.
func WriteEntries(ctx context.Context, db Querier, organizationID, projectID, sourceLocale string, entries []Entry) (int, error) {
	sourceLocale = NormalizeLocale(sourceLocale)
	if sourceLocale == "" || len(entries) == 0 {
		return 0, nil
	}
	memoryIDs, err := WritableMemoryIDs(ctx, db, organizationID, projectID)
	if err != nil {
		return 0, err
	}
	// Projects that share memories can each have them in another order; see dedupeEntries.
	slices.Sort(memoryIDs)
	written := 0
	for _, memoryID := range memoryIDs {
		n, err := UpsertApproved(ctx, db, memoryID, sourceLocale, entries)
		if err != nil {
			return written, err
		}
		written += n
	}
	return written, nil
}

// NormalizeLocale writes a locale the way memory units store it (en_US as en-US).
func NormalizeLocale(locale string) string {
	return strings.ReplaceAll(strings.TrimSpace(locale), "_", "-")
}

// TranslationEntries loads the approved, non-empty project translations among translationIDs as
// memory entries, with the project's source locale. A unit's context is its string key and
// context note, and its external key is "<translation key id>:<target locale>", as promotion
// from a project writes them.
func TranslationEntries(ctx context.Context, db Querier, organizationID, projectID string, translationIDs []string) (string, []Entry, error) {
	if len(translationIDs) == 0 {
		return "", nil, nil
	}
	rows, err := db.Query(ctx, `
		select p.source_locale, k.id::text, k.key, coalesce(k.context, ''), k.source_text,
			t.id::text, t.target_locale, t.text, f.source_path, t.reviewed_by_user_id::text, t.reviewed_at
		from project_translations t
		join project_translation_keys k on k.id = t.translation_key_id and k.organization_id = t.organization_id
		join projects p on p.id = t.project_id and p.organization_id = t.organization_id
		left join repository_source_files f on f.id = k.repository_source_file_id
		where t.organization_id = $1 and t.project_id = $2 and t.id = any($3::uuid[])
			and t.status = 'approved' and btrim(t.text) <> ''`,
		organizationID, projectID, translationIDs)
	if err != nil {
		return "", nil, err
	}
	defer rows.Close()
	sourceLocale := ""
	entries := []Entry{}
	for rows.Next() {
		var (
			projectSourceLocale                                                         *string
			keyID, key, keyContext, sourceText, translationID, targetLocale, targetText string
			sourcePath, reviewedBy                                                      *string
			reviewedAt                                                                  *time.Time
		)
		if err := rows.Scan(&projectSourceLocale, &keyID, &key, &keyContext, &sourceText,
			&translationID, &targetLocale, &targetText, &sourcePath, &reviewedBy, &reviewedAt); err != nil {
			return "", nil, err
		}
		if projectSourceLocale != nil {
			sourceLocale = *projectSourceLocale
		}
		entries = append(entries, Entry{
			TargetLocale: targetLocale,
			SourceText:   sourceText,
			TargetText:   targetText,
			ExternalKey:  keyID + ":" + targetLocale,
			SegmentKey:   key,
			Context:      keyContext,
			Metadata: map[string]any{
				"projectId": projectID, "sourcePath": sourcePath, "translationId": translationID,
			},
			ReviewedBy: reviewedBy,
			ReviewedAt: reviewedAt,
		})
	}
	return sourceLocale, entries, rows.Err()
}

// WriteApprovedTranslations writes the approved translations among translationIDs into the
// project's writable memories. Run it in the approval's transaction so the memory sees what the
// approval commits.
func WriteApprovedTranslations(ctx context.Context, db Querier, organizationID, projectID string, translationIDs []string) (int, error) {
	sourceLocale, entries, err := TranslationEntries(ctx, db, organizationID, projectID, translationIDs)
	if err != nil || len(entries) == 0 {
		return 0, err
	}
	return WriteEntries(ctx, db, organizationID, projectID, sourceLocale, entries)
}

// WriteApprovedTranslationsBestEffort is WriteApprovedTranslations that never fails the
// approval: it runs in a nested transaction (a savepoint inside a transaction), and a failure is
// rolled back to it and logged without text. It returns the units written.
func WriteApprovedTranslationsBestEffort(ctx context.Context, db DB, organizationID, projectID string, translationIDs []string) int {
	if len(translationIDs) == 0 {
		return 0
	}
	written, err := runNested(ctx, db, func(tx pgx.Tx) (int, error) {
		return WriteApprovedTranslations(ctx, tx, organizationID, projectID, translationIDs)
	})
	if err != nil {
		slog.ErrorContext(ctx, "project_memory_approved_write_failed",
			"organization_id", organizationID, "project_id", projectID,
			"translations", len(translationIDs), "error", err)
		return 0
	}
	return written
}

// WriteEntriesBestEffort is WriteEntries in a nested transaction that never fails the caller.
func WriteEntriesBestEffort(ctx context.Context, db DB, organizationID, projectID, sourceLocale string, entries []Entry) int {
	if len(entries) == 0 {
		return 0
	}
	written, err := runNested(ctx, db, func(tx pgx.Tx) (int, error) {
		return WriteEntries(ctx, tx, organizationID, projectID, sourceLocale, entries)
	})
	if err != nil {
		slog.ErrorContext(ctx, "project_memory_approved_write_failed",
			"organization_id", organizationID, "project_id", projectID,
			"entries", len(entries), "error", err)
		return 0
	}
	return written
}

// nestedAttempts is how often a nested write is tried when it clashes with another writer.
const nestedAttempts = 3

// clashed reports a write that PostgreSQL stopped because of another writer of the same units: a
// deadlock, as an import writes in the order of its file, or a unique violation when both add one
// new unit at the same moment. Trying again finds what the other one wrote.
func clashed(err error) bool {
	var failure *pgconn.PgError
	return errors.As(err, &failure) && (failure.Code == "40P01" || failure.Code == "23505")
}

// runNested runs write in a nested transaction. A clash rolls back only the nested transaction,
// so it is safe to try again.
func runNested(ctx context.Context, db DB, write func(pgx.Tx) (int, error)) (int, error) {
	for attempt := 1; ; attempt++ {
		written, err := runNestedOnce(ctx, db, write)
		if attempt == nestedAttempts || !clashed(err) {
			return written, err
		}
	}
}

func runNestedOnce(ctx context.Context, db DB, write func(pgx.Tx) (int, error)) (int, error) {
	tx, err := db.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	written, err := write(tx)
	if err != nil {
		return 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return 0, err
	}
	return written, nil
}
