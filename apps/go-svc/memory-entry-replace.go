package main

import (
	"context"
	"net/http"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
	"golang.org/x/text/unicode/norm"
)

const (
	// memoryEntryReplaceMaxScan is how many entries with the find text one preview reads. A find
	// in more entries reports itself truncated; the replace still reaches all of them.
	memoryEntryReplaceMaxScan = 100_000
	// memoryEntryReplaceSamples is how many of the changes a preview shows.
	memoryEntryReplaceSamples = 50
	// memoryEntryReplaceAttempts is how often a batch runs again after another request took a
	// source text it was about to write.
	memoryEntryReplaceAttempts = 3
)

// memoryEntryReplacePayload is a find and replace in the entries of a memory that match filters,
// the ones a bulk review accepts. A preview sends no asOf, cursor or limit.
type memoryEntryReplacePayload struct {
	Find    string `json:"find"`
	Replace string `json:"replace"`
	// Field is the text to change: "target" or "source".
	Field     string            `json:"field"`
	MatchCase bool              `json:"matchCase"`
	WholeWord bool              `json:"wholeWord"`
	Filters   map[string]string `json:"filters"`
	// AsOf comes from the preview. Entries changed after it are left alone: they are not what the
	// person saw, and an entry this replace has changed is never changed twice, also when a
	// request is sent again.
	AsOf string `json:"asOf"`
	// Cursor is the nextCursor of the batch before.
	Cursor string `json:"cursor"`
	Limit  *int   `json:"limit"`
}

type memoryEntryReplaceSample struct {
	ID           string `json:"id"`
	SourceLocale string `json:"sourceLocale"`
	TargetLocale string `json:"targetLocale"`
	SourceText   string `json:"sourceText"`
	TargetText   string `json:"targetText"`
	ReplacedText string `json:"replacedText"`
}

type memoryEntryReplacePreview struct {
	// Matching is how many entries the replace would change.
	Matching int `json:"matching"`
	// Skipped is how many have the find text but would be left empty or too long.
	Skipped   int                        `json:"skipped"`
	Truncated bool                       `json:"truncated"`
	AsOf      string                     `json:"asOf"`
	Samples   []memoryEntryReplaceSample `json:"samples"`
}

type memoryEntryReplaceResult struct {
	Updated int `json:"updated"`
	// Skipped is how many were left alone because they would be empty or too long, or because
	// another entry has the new source text.
	Skipped    int     `json:"skipped"`
	NextCursor *string `json:"nextCursor"`
}

// memoryEntryReplacement is a payload that has been checked.
type memoryEntryReplacement struct {
	matcher *editorCatReplaceMatcher
	filters memoryEntryListFilters
	find    string
	source  bool
}

// column is the text a replace reads and writes.
func (r memoryEntryReplacement) column() string {
	if r.source {
		return "source_text"
	}
	return "target_text"
}

// apply returns an entry's text after the replace. changed is false when the text has no match or
// stays the same, and ok is false when an entry can't hold the result.
func (r memoryEntryReplacement) apply(text string) (replaced string, changed, ok bool) {
	text = norm.NFC.String(text)
	replaced, count := r.matcher.apply(text)
	if count == 0 || replaced == text {
		return text, false, true
	}
	return replaced, true, trimMemoryInput(replaced) != "" && utf16Length(replaced) <= 100000
}

// where narrows the entries of a memory to the ones that may match. ilike finds at least every
// exact match; the matcher decides.
func (r memoryEntryReplacement) where(m memoryRecord) (string, []any, error) {
	where, args, err := memoryEntryListWhere(m, r.filters)
	if err != nil {
		return "", nil, err
	}
	args = append(args, "%"+escapeEditorCatIlike(r.find)+"%")
	return where + ` and normalize(e.` + r.column() + `, NFC) ilike $` + itoa(len(args)) + ` escape '\'`, args, nil
}

func parseMemoryEntryReplacement(payload memoryEntryReplacePayload) (memoryEntryReplacement, error) {
	if payload.Field != "target" && payload.Field != "source" {
		return memoryEntryReplacement{}, invalidMemory()
	}
	matcher, err := newEditorCatReplaceMatcher(payload.Find, payload.Replace, payload.MatchCase, payload.WholeWord, false)
	if err != nil {
		// The only failure of a find that is not a regular expression is its length.
		return memoryEntryReplacement{}, invalidMemory()
	}
	filters, err := memoryEntryBulkFilters(payload.Filters)
	if err != nil {
		return memoryEntryReplacement{}, err
	}
	return memoryEntryReplacement{matcher: matcher, filters: filters, find: norm.NFC.String(payload.Find), source: payload.Field == "source"}, nil
}

// previewMemoryEntryReplaceHandler counts the entries a find and replace would change and shows
// the first of them. It writes nothing.
func (api *memoryAPI) previewMemoryEntryReplaceHandler(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	ctx := r.Context()
	if err := api.requireMemoryCapability(ctx, actor, m, "bulk_mutation"); err != nil {
		return nil, 0, err
	}
	var payload memoryEntryReplacePayload
	if err := readMemoryBody(r, []string{"find", "replace", "field", "matchCase", "wholeWord", "filters"}, &payload); err != nil {
		return nil, 0, err
	}
	replacement, err := parseMemoryEntryReplacement(payload)
	if err != nil {
		return nil, 0, err
	}
	preview := memoryEntryReplacePreview{Samples: []memoryEntryReplaceSample{}}
	// The database's clock, as it is read before the entries: one changed in between is left alone.
	var asOf time.Time
	if err := api.pool.QueryRow(ctx, `select clock_timestamp()`).Scan(&asOf); err != nil {
		return nil, 0, err
	}
	preview.AsOf = asOf.UTC().Format(time.RFC3339Nano)

	where, args, err := replacement.where(m)
	if err != nil {
		return nil, 0, err
	}
	args = append(args, memoryEntryReplaceMaxScan+1)
	rows, err := api.pool.Query(ctx, `select e.id::text, e.source_locale, e.target_locale, e.source_text, e.target_text
		from memory_entries e where `+where+` order by e.id limit $`+itoa(len(args)), args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	for read := 0; rows.Next(); read++ {
		if read == memoryEntryReplaceMaxScan {
			preview.Truncated = true
			break
		}
		var sample memoryEntryReplaceSample
		if err := rows.Scan(&sample.ID, &sample.SourceLocale, &sample.TargetLocale, &sample.SourceText, &sample.TargetText); err != nil {
			return nil, 0, err
		}
		text := sample.TargetText
		if replacement.source {
			text = sample.SourceText
		}
		replaced, changed, ok := replacement.apply(text)
		switch {
		case !changed:
		case !ok:
			preview.Skipped++
		default:
			preview.Matching++
			if len(preview.Samples) < memoryEntryReplaceSamples {
				sample.ReplacedText = replaced
				preview.Samples = append(preview.Samples, sample)
			}
		}
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	return map[string]any{"replacePreview": preview}, 200, nil
}

// replaceMemoryEntriesHandler runs one batch of a find and replace. The caller sends the
// nextCursor of each batch with the next, until there is none.
func (api *memoryAPI) replaceMemoryEntriesHandler(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	ctx := r.Context()
	if err := api.requireMemoryCapability(ctx, actor, m, "bulk_mutation"); err != nil {
		return nil, 0, err
	}
	var payload memoryEntryReplacePayload
	if err := readMemoryBody(r, []string{"find", "replace", "field", "matchCase", "wholeWord", "filters", "asOf", "cursor", "limit"}, &payload); err != nil {
		return nil, 0, err
	}
	replacement, err := parseMemoryEntryReplacement(payload)
	if err != nil {
		return nil, 0, err
	}
	asOf, err := time.Parse(time.RFC3339Nano, payload.AsOf)
	if err != nil || (payload.Cursor != "" && !validMemoryID(payload.Cursor)) {
		return nil, 0, invalidMemory()
	}
	limit, err := memoryEntryFilterLimit(payload.Limit, true)
	if err != nil {
		return nil, 0, err
	}
	var result memoryEntryReplaceResult
	for attempt := 1; ; attempt++ {
		result, err = api.replaceMemoryEntryBatch(ctx, actor, m, replacement, asOf, payload.Cursor, memoryEntryBatchSize(limit))
		if !isUniqueViolation(err) || attempt == memoryEntryReplaceAttempts {
			break
		}
	}
	if isUniqueViolation(err) {
		return nil, 0, duplicateMemoryEntry()
	}
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"replace": result}, 200, nil
}

// memoryEntryUnit is what makes an entry unique in its memory.
type memoryEntryUnit struct {
	sourceLocale, targetLocale, normalized, contextKey string
}

type memoryEntryReplaceChange struct {
	id, text string
	unit     memoryEntryUnit
}

// replaceMemoryEntryBatch replaces in the next entries after cursor, in the order of their ids,
// and records each change in the entry's history.
func (api *memoryAPI) replaceMemoryEntryBatch(ctx context.Context, actor memoryActor, m memoryRecord, replacement memoryEntryReplacement, asOf time.Time, cursor string, limit int) (memoryEntryReplaceResult, error) {
	var result memoryEntryReplaceResult
	where, args, err := replacement.where(m)
	if err != nil {
		return result, err
	}
	args = append(args, asOf)
	where += ` and e.updated_at <= $` + itoa(len(args))
	if cursor != "" {
		args = append(args, cursor)
		where += ` and e.id > $` + itoa(len(args)) + `::uuid`
	}
	args = append(args, limit)

	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return result, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	rows, err := tx.Query(ctx, `select e.id::text, e.source_locale, e.target_locale, e.context_key, e.`+replacement.column()+`
		from memory_entries e where `+where+` order by e.id limit $`+itoa(len(args))+` for update`, args...)
	if err != nil {
		return result, err
	}
	defer rows.Close()
	var changes []memoryEntryReplaceChange
	read, last := 0, ""
	for rows.Next() {
		var change memoryEntryReplaceChange
		var text string
		if err := rows.Scan(&change.id, &change.unit.sourceLocale, &change.unit.targetLocale, &change.unit.contextKey, &text); err != nil {
			return result, err
		}
		read++
		last = change.id
		replaced, changed, ok := replacement.apply(text)
		switch {
		case !changed:
		case !ok:
			result.Skipped++
		default:
			change.text = replaced
			change.unit.normalized = normalizeMemorySourceText(replaced)
			changes = append(changes, change)
		}
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return result, err
	}
	if read == limit {
		result.NextCursor = &last
	}
	if replacement.source {
		free, err := memoryEntryChangesWithFreeUnit(ctx, tx, m.ID, changes)
		if err != nil {
			return result, err
		}
		result.Skipped += len(changes) - len(free)
		changes = free
	}
	if len(changes) > 0 {
		result.Updated, err = writeMemoryEntryReplacements(ctx, tx, m.ID, actor.userID, replacement, changes)
		if err != nil {
			return result, err
		}
	}
	return result, tx.Commit(ctx)
}

// memoryEntryChangesWithFreeUnit drops the changes whose new source text another entry with the
// same languages and context has, also one that this batch changes, and all but the first of
// several changes to the same text. The unique index would refuse the whole batch for one.
func memoryEntryChangesWithFreeUnit(ctx context.Context, tx pgx.Tx, memoryID string, changes []memoryEntryReplaceChange) ([]memoryEntryReplaceChange, error) {
	if len(changes) == 0 {
		return nil, nil
	}
	var ids, sourceLocales, targetLocales, normalized, contextKeys []string
	for _, change := range changes {
		ids = append(ids, change.id)
		sourceLocales = append(sourceLocales, change.unit.sourceLocale)
		targetLocales = append(targetLocales, change.unit.targetLocale)
		normalized = append(normalized, change.unit.normalized)
		contextKeys = append(contextKeys, change.unit.contextKey)
	}
	rows, err := tx.Query(ctx, `select c.id::text
		from unnest($2::uuid[], $3::text[], $4::text[], $5::text[], $6::text[]) as c(id, source_locale, target_locale, normalized, context_key)
		where exists (select 1 from memory_entries e where e.memory_id=$1 and e.source_locale=c.source_locale and e.target_locale=c.target_locale
			and e.normalized_source_text=c.normalized and e.context_key=c.context_key and e.id<>c.id)`,
		memoryID, ids, sourceLocales, targetLocales, normalized, contextKeys)
	if err != nil {
		return nil, err
	}
	taken, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return nil, err
	}
	seen := make(map[memoryEntryUnit]bool, len(changes))
	free := make([]memoryEntryReplaceChange, 0, len(changes))
	slices.Sort(taken)
	for _, change := range changes {
		if _, found := slices.BinarySearch(taken, change.id); found || seen[change.unit] {
			continue
		}
		seen[change.unit] = true
		free = append(free, change)
	}
	return free, nil
}

func writeMemoryEntryReplacements(ctx context.Context, tx pgx.Tx, memoryID, actorUserID string, replacement memoryEntryReplacement, changes []memoryEntryReplaceChange) (int, error) {
	ids, texts := make([]string, len(changes)), make([]string, len(changes))
	set, args := `target_text=c.text`, []any{memoryID, ids, texts, actorUserID, `["targetText"]`}
	normalized := make([]string, len(changes))
	for i, change := range changes {
		ids[i], texts[i], normalized[i] = change.id, change.text, change.unit.normalized
	}
	from := `unnest($2::uuid[], $3::text[]) as c(id, text)`
	if replacement.source {
		set = `source_text=c.text, normalized_source_text=c.normalized`
		from = `unnest($2::uuid[], $3::text[], $6::text[]) as c(id, text, normalized)`
		args[4] = `["sourceText"]`
		args = append(args, normalized)
	}
	var updated int
	err := tx.QueryRow(ctx, `with updated as (
		update memory_entries e set `+set+`, modified_by_user_id=$4, version=e.version+1, updated_at=clock_timestamp()
		from `+from+` where e.memory_id=$1 and e.id=c.id
		returning e.id, e.version, e.provenance, e.updated_at
	), events as (
		insert into memory_entry_events (memory_entry_id, memory_id, event_type, actor_kind, actor_user_id, version, changed_fields, attributes, occurred_at)
		select updated.id, $1, 'updated', 'user', $4, updated.version, $5::jsonb, jsonb_build_object('provenance', updated.provenance), updated.updated_at
		from updated
	)
	select count(*) from updated`, args...).Scan(&updated)
	return updated, err
}
