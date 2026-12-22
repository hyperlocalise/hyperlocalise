package main

import (
	"context"
	"strings"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/jackc/pgx/v5"
)

const (
	// memoryImportApplyBatchSize bounds the units one group of statements writes.
	memoryImportApplyBatchSize = 1000
	// memoryImportMinBatchSize is the smallest batch tried after units that depend on each other.
	memoryImportMinBatchSize = 16
)

// memoryImportWriter applies an import's plan in the file's order, many units per statement. Units
// that touch the same entry, source or external key never share a statement, so the result is the
// same as writing them one at a time.
type memoryImportWriter struct {
	tx                  pgx.Tx
	memoryID, attemptID string
	userID              *string
	options             memoryinterchange.ImportOptions
	batchSize           int

	created, updated, variantCreated, skipped int
}

// memoryEntryState is what an update needs to know about the entry it replaces.
type memoryEntryState struct {
	version     int
	sourceKey   string
	segmentKey  string
	context     string
	externalKey *string
}

func applyPlannedMemoryImport(
	ctx context.Context,
	tx pgx.Tx,
	memoryID string,
	attemptID string,
	userID *string,
	planned []memoryinterchange.PlannedImport,
	options memoryinterchange.ImportOptions,
) (created, updated, variantCreated, skipped int, err error) {
	w := memoryImportWriter{tx: tx, memoryID: memoryID, attemptID: attemptID, userID: userID, options: options, batchSize: memoryImportApplyBatchSize}
	err = w.apply(ctx, planned)
	return w.created, w.updated, w.variantCreated, w.skipped, err
}

func (w *memoryImportWriter) apply(ctx context.Context, planned []memoryinterchange.PlannedImport) error {
	writes := make([]memoryinterchange.PlannedImport, 0, len(planned))
	for _, item := range planned {
		if item.Action == memoryinterchange.ImportActionSkip || (item.Action == memoryinterchange.ImportActionUpdate && item.ExistingID == "") {
			w.skipped++
			continue
		}
		writes = append(writes, item)
	}
	size := w.batchSize
	for len(writes) > 0 {
		window := writes[:min(size, len(writes))]
		entries, err := w.loadEntries(ctx, window)
		if err != nil {
			return err
		}
		independent := independentMemoryWrites(window, entries)
		if independent < len(window) {
			// Many dependent units in a row would load the same entries again and again, so look
			// less far ahead until they are past.
			size = min(max(independent*2, memoryImportMinBatchSize), w.batchSize)
		} else {
			size = min(size*2, w.batchSize)
		}
		if err := w.writeBatch(ctx, window[:independent], entries); err != nil {
			return err
		}
		writes = writes[independent:]
	}
	return nil
}

// loadEntries reads the entries the window's updates replace.
func (w *memoryImportWriter) loadEntries(ctx context.Context, window []memoryinterchange.PlannedImport) (map[string]memoryEntryState, error) {
	entries := map[string]memoryEntryState{}
	ids := make([]string, 0, len(window))
	for _, item := range window {
		if item.Action == memoryinterchange.ImportActionUpdate {
			ids = append(ids, item.ExistingID)
		}
	}
	if len(ids) == 0 {
		return entries, nil
	}
	rows, err := w.tx.Query(ctx, `select id::text, version, source_locale, target_locale, normalized_source_text, context_key,
			coalesce(metadata->>'segmentKey',''), coalesce(metadata->>'context',''), external_key
		from memory_entries where memory_id=$1 and id=any($2::uuid[])`, w.memoryID, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var id, sourceLocale, targetLocale, normalized, contextKey string
		var entry memoryEntryState
		if err := rows.Scan(&id, &entry.version, &sourceLocale, &targetLocale, &normalized, &contextKey, &entry.segmentKey, &entry.context, &entry.externalKey); err != nil {
			return nil, err
		}
		entry.sourceKey = memoryinterchange.EntryLookupKey(sourceLocale, targetLocale, normalized, contextKey)
		entries[id] = entry
	}
	return entries, rows.Err()
}

// independentMemoryWrites returns how many of the window's first units can be written in any
// order. It stops at the first unit that shares an entry, a source or an external key with an
// earlier one, counting the values an update replaces as well as the new ones.
func independentMemoryWrites(window []memoryinterchange.PlannedImport, entries map[string]memoryEntryState) int {
	type claim struct{ kind, value string }
	claimed := make(map[claim]struct{}, len(window)*2)
	for i, item := range window {
		candidate := item.Candidate
		claims := make([]claim, 0, 5)
		if item.Action == memoryinterchange.ImportActionUpdate {
			claims = append(claims, claim{"entry", item.ExistingID})
			if entry, ok := entries[item.ExistingID]; ok {
				claims = append(claims, claim{"source", entry.sourceKey})
				if entry.externalKey != nil {
					claims = append(claims, claim{"external", *entry.externalKey})
				}
				// An update adds to the entry's metadata, so a context the unit leaves out stays.
				if strings.TrimSpace(candidate.SegmentKey) == "" {
					candidate.SegmentKey = entry.segmentKey
				}
				if strings.TrimSpace(candidate.Context) == "" {
					candidate.Context = entry.context
				}
			}
		}
		claims = append(claims, claim{"source", memoryinterchange.CandidateLookupKey(candidate)})
		if candidate.ExternalKey != nil {
			claims = append(claims, claim{"external", *candidate.ExternalKey})
		}
		for _, c := range claims {
			if _, ok := claimed[c]; ok {
				return i
			}
		}
		for _, c := range claims {
			claimed[c] = struct{}{}
		}
	}
	return len(window)
}

type memoryEntryEvents struct {
	entryIDs, types []string
	versions        []int
}

func (e *memoryEntryEvents) add(entryID, eventType string, version int) {
	e.entryIDs = append(e.entryIDs, entryID)
	e.types = append(e.types, eventType)
	e.versions = append(e.versions, version)
}

func (w *memoryImportWriter) writeBatch(ctx context.Context, items []memoryinterchange.PlannedImport, entries map[string]memoryEntryState) error {
	var updates, creates []memoryinterchange.PlannedImport
	for _, item := range items {
		if item.Action != memoryinterchange.ImportActionUpdate {
			creates = append(creates, item)
		} else if _, ok := entries[item.ExistingID]; ok {
			updates = append(updates, item)
		} else {
			w.skipped++
		}
	}
	var events memoryEntryEvents
	if err := w.updateEntries(ctx, updates, entries, &events); err != nil {
		return err
	}
	if err := w.createEntries(ctx, creates, &events); err != nil {
		return err
	}
	return w.recordEvents(ctx, events)
}

// memoryImportColumns holds the values of several units, one slice per column.
type memoryImportColumns struct {
	ids, sourceLocales, targetLocales, sourceTexts, normalizedTexts, targetTexts, statuses, metadata []string
	scores, versions                                                                                 []int
	externalKeys                                                                                     []*string
}

func (w *memoryImportWriter) columns(items []memoryinterchange.PlannedImport) memoryImportColumns {
	var c memoryImportColumns
	for _, item := range items {
		candidate := item.Candidate
		c.sourceLocales = append(c.sourceLocales, candidate.SourceLocale)
		c.targetLocales = append(c.targetLocales, candidate.TargetLocale)
		c.sourceTexts = append(c.sourceTexts, candidate.SourceText)
		c.normalizedTexts = append(c.normalizedTexts, memoryinterchange.NormalizeSourceText(candidate.SourceText))
		c.targetTexts = append(c.targetTexts, candidate.TargetText)
		c.scores = append(c.scores, candidate.MatchScore)
		c.externalKeys = append(c.externalKeys, candidate.ExternalKey)
		c.statuses = append(c.statuses, w.options.StatusFor(candidate))
		c.metadata = append(c.metadata, string(memoryinterchange.ImportMetadataJSON(candidate)))
	}
	return c
}

// updateEntriesSQL replaces entries. The new text has not been reviewed, so the status is reset to
// the import's status rather than kept: a rejected entry must not stay rejected with different
// text, and an approved one must not stay approved.
const updateEntriesSQL = `
	update memory_entries e
	set source_locale=u.source_locale, target_locale=u.target_locale, source_text=u.source_text,
	    normalized_source_text=u.normalized_source_text, target_text=u.target_text, match_score=u.match_score,
	    provenance='import', modified_by_user_id=$2::uuid, import_batch_id=$3::uuid,
	    external_key=coalesce(u.external_key, e.external_key), version=e.version+1, updated_at=now(),
	    review_status=u.review_status,
	    reviewed_by_user_id=case when u.review_status='approved' then $2::uuid end,
	    reviewed_at=case when u.review_status='approved' then now() end,
	    metadata=coalesce(e.metadata, '{}'::jsonb) || u.metadata::jsonb
	from unnest($4::uuid[], $5::int[], $6::text[], $7::text[], $8::text[], $9::text[], $10::text[], $11::int[], $12::text[], $13::text[], $14::text[])
	  as u(id, version, source_locale, target_locale, source_text, normalized_source_text, target_text, match_score, external_key, review_status, metadata)
	where e.id=u.id and e.memory_id=$1 and e.version=u.version
	returning e.id::text, e.version`

// updateEntries writes the updates. One whose new source or external key belongs to another entry
// is skipped: the statement fails, and halving the batch finds the unit.
func (w *memoryImportWriter) updateEntries(ctx context.Context, items []memoryinterchange.PlannedImport, entries map[string]memoryEntryState, events *memoryEntryEvents) error {
	if len(items) == 0 {
		return nil
	}
	c := w.columns(items)
	for _, item := range items {
		c.ids = append(c.ids, item.ExistingID)
		c.versions = append(c.versions, entries[item.ExistingID].version)
	}
	savepoint, err := w.tx.Begin(ctx)
	if err != nil {
		return err
	}
	var updated memoryEntryEvents
	rows, err := savepoint.Query(ctx, updateEntriesSQL, w.memoryID, w.userID, w.attemptID, c.ids, c.versions,
		c.sourceLocales, c.targetLocales, c.sourceTexts, c.normalizedTexts, c.targetTexts, c.scores, c.externalKeys, c.statuses, c.metadata)
	if err == nil {
		var id string
		var version int
		_, err = pgx.ForEachRow(rows, []any{&id, &version}, func() error {
			updated.add(id, "updated", version)
			return nil
		})
	}
	if err != nil {
		if rollbackErr := savepoint.Rollback(ctx); rollbackErr != nil {
			return rollbackErr
		}
		if !isUniqueViolation(err) {
			return err
		}
		if len(items) == 1 {
			w.skipped++
			return nil
		}
		half := len(items) / 2
		if err := w.updateEntries(ctx, items[:half], entries, events); err != nil {
			return err
		}
		return w.updateEntries(ctx, items[half:], entries, events)
	}
	if err := savepoint.Commit(ctx); err != nil {
		return err
	}
	w.updated += len(updated.entryIDs)
	// The rest changed or disappeared since they were read.
	w.skipped += len(items) - len(updated.entryIDs)
	events.entryIDs = append(events.entryIDs, updated.entryIDs...)
	events.types = append(events.types, updated.types...)
	events.versions = append(events.versions, updated.versions...)
	return nil
}

// createEntriesSQL always sets review_status: the column default (approved) must not apply to
// imported text.
const createEntriesSQL = `
	insert into memory_entries (
		id, memory_id, source_locale, target_locale, source_text, normalized_source_text,
		target_text, match_score, provenance, created_by_user_id, import_batch_id, external_key,
		review_status, reviewed_by_user_id, reviewed_at, metadata
	)
	select n.id, $1::uuid, n.source_locale, n.target_locale, n.source_text, n.normalized_source_text,
		n.target_text, n.match_score, 'import', $2::uuid, $3::uuid, n.external_key,
		n.review_status, case when n.review_status='approved' then $2::uuid end,
		case when n.review_status='approved' then now() end, n.metadata::jsonb
	from unnest($4::uuid[], $5::text[], $6::text[], $7::text[], $8::text[], $9::text[], $10::int[], $11::text[], $12::text[], $13::text[])
	  as n(id, source_locale, target_locale, source_text, normalized_source_text, target_text, match_score, external_key, review_status, metadata)
	on conflict (memory_id, source_locale, target_locale, normalized_source_text, context_key) do nothing
	returning id::text`

func (w *memoryImportWriter) createEntries(ctx context.Context, items []memoryinterchange.PlannedImport, events *memoryEntryEvents) error {
	if len(items) == 0 {
		return nil
	}
	c := w.columns(items)
	actions := make(map[string]memoryinterchange.ImportAction, len(items))
	for _, item := range items {
		id := uuid.NewString()
		c.ids = append(c.ids, id)
		actions[id] = item.Action
	}
	rows, err := w.tx.Query(ctx, createEntriesSQL, w.memoryID, w.userID, w.attemptID, c.ids,
		c.sourceLocales, c.targetLocales, c.sourceTexts, c.normalizedTexts, c.targetTexts, c.scores, c.externalKeys, c.statuses, c.metadata)
	if err != nil {
		return err
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return err
	}
	for _, id := range ids {
		if actions[id] == memoryinterchange.ImportActionVariant {
			w.variantCreated++
		} else {
			w.created++
		}
		events.add(id, "created", 1)
	}
	w.skipped += len(items) - len(ids)
	return nil
}

// recordEvents adds the entries' history. A database without the history table keeps the import.
func (w *memoryImportWriter) recordEvents(ctx context.Context, events memoryEntryEvents) error {
	if len(events.entryIDs) == 0 {
		return nil
	}
	savepoint, err := w.tx.Begin(ctx)
	if err != nil {
		return err
	}
	if _, err := savepoint.Exec(ctx, `
		insert into memory_entry_events (
			memory_entry_id, memory_id, event_type, actor_kind, actor_user_id, version, changed_fields, attributes
		)
		select v.entry_id, $1::uuid, v.event_type, 'import', $2::uuid, v.version,
			'["sourceLocale","targetLocale","sourceText","targetText","matchScore","provenance","externalKey","reviewStatus","metadata"]'::jsonb,
			'{"provenance":"import"}'::jsonb
		from unnest($3::uuid[], $4::text[], $5::int[]) as v(entry_id, event_type, version)`,
		w.memoryID, w.userID, events.entryIDs, events.types, events.versions,
	); err != nil {
		if rollbackErr := savepoint.Rollback(ctx); rollbackErr != nil {
			return rollbackErr
		}
		if isUndefinedRelation(err) {
			return nil
		}
		return err
	}
	return savepoint.Commit(ctx)
}
