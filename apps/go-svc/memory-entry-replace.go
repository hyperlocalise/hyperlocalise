package main

import (
	"context"
	"net/http"
	"slices"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryadapt"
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
	// Field is the text to change: "target", "source" or "both".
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
	// ReplacedText is the new text of the field, or for both the new translation when it changes
	// and else the new source text.
	ReplacedText string `json:"replacedText"`
	// ReplacedSource and ReplacedTarget are the texts that change.
	ReplacedSource *string `json:"replacedSource"`
	ReplacedTarget *string `json:"replacedTarget"`
}

type memoryEntryReplacePreview struct {
	// Matching is how many entries the replace would change.
	Matching int `json:"matching"`
	// Skipped is how many have the find text but would be left empty or too long, or would lose or
	// change a placeholder or tag.
	Skipped int `json:"skipped"`
	// SkippedMarkup is how many of those are left alone for a placeholder or tag.
	SkippedMarkup int                        `json:"skippedMarkup"`
	Truncated     bool                       `json:"truncated"`
	AsOf          string                     `json:"asOf"`
	Samples       []memoryEntryReplaceSample `json:"samples"`
}

type memoryEntryReplaceResult struct {
	Updated int `json:"updated"`
	// Skipped is how many were left alone because they would be empty or too long, because a
	// placeholder or tag would change, or because another entry has the new source text.
	Skipped    int     `json:"skipped"`
	NextCursor *string `json:"nextCursor"`
}

// memoryEntryReplacement is a payload that has been checked.
type memoryEntryReplacement struct {
	matcher *editorCatReplaceMatcher
	filters memoryEntryListFilters
	find    string
	// source and target are the texts to change, one or both.
	source, target bool
}

// memoryEntryReplaceOutcome is what a replace does to one entry.
type memoryEntryReplaceOutcome int

const (
	memoryEntryReplaceNone memoryEntryReplaceOutcome = iota
	memoryEntryReplaceChanges
	// memoryEntryReplaceInvalid is for an entry that can't hold the result.
	memoryEntryReplaceInvalid
	// memoryEntryReplaceMarkup is for one that would lose or change a placeholder or tag.
	memoryEntryReplaceMarkup
)

// memoryEntryReplacedTexts holds the texts of an entry that a replace changes, nil for one that
// stays the same.
type memoryEntryReplacedTexts struct {
	source, target *string
}

// apply returns an entry's texts after the replace. An entry changes as a whole or not at all.
func (r memoryEntryReplacement) apply(source, target string) (memoryEntryReplacedTexts, memoryEntryReplaceOutcome) {
	var texts memoryEntryReplacedTexts
	outcome := memoryEntryReplaceNone
	for _, field := range []struct {
		in   bool
		text string
		out  **string
	}{{r.source, source, &texts.source}, {r.target, target, &texts.target}} {
		if !field.in {
			continue
		}
		text := norm.NFC.String(field.text)
		replaced, count := r.matcher.apply(text)
		if count == 0 || replaced == text {
			continue
		}
		if trimMemoryInput(replaced) == "" || utf16Length(replaced) > 100000 {
			return memoryEntryReplacedTexts{}, memoryEntryReplaceInvalid
		}
		if !memoryadapt.SameMarkup(text, replaced) {
			return memoryEntryReplacedTexts{}, memoryEntryReplaceMarkup
		}
		*field.out, outcome = &replaced, memoryEntryReplaceChanges
	}
	return texts, outcome
}

// where narrows the entries of a memory to the ones that may match. ilike finds at least every
// exact match; the matcher decides.
func (r memoryEntryReplacement) where(m memoryRecord) (string, []any, error) {
	where, args, err := memoryEntryListWhere(m, r.filters)
	if err != nil {
		return "", nil, err
	}
	args = append(args, "%"+escapeEditorCatIlike(r.find)+"%")
	like := func(column string) string {
		return `normalize(e.` + column + `, NFC) ilike $` + itoa(len(args)) + ` escape '\'`
	}
	switch {
	case r.source && r.target:
		where += ` and (` + like("source_text") + ` or ` + like("target_text") + `)`
	case r.source:
		where += ` and ` + like("source_text")
	default:
		where += ` and ` + like("target_text")
	}
	return where, args, nil
}

func parseMemoryEntryReplacement(payload memoryEntryReplacePayload) (memoryEntryReplacement, error) {
	if payload.Field != "target" && payload.Field != "source" && payload.Field != "both" {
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
	return memoryEntryReplacement{matcher: matcher, filters: filters, find: norm.NFC.String(payload.Find), source: payload.Field != "target", target: payload.Field != "source"}, nil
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
		texts, outcome := replacement.apply(sample.SourceText, sample.TargetText)
		switch outcome {
		case memoryEntryReplaceNone:
		case memoryEntryReplaceMarkup:
			preview.SkippedMarkup++
			preview.Skipped++
		case memoryEntryReplaceInvalid:
			preview.Skipped++
		case memoryEntryReplaceChanges:
			preview.Matching++
			if len(preview.Samples) < memoryEntryReplaceSamples {
				sample.ReplacedSource, sample.ReplacedTarget = texts.source, texts.target
				if texts.target != nil {
					sample.ReplacedText = *texts.target
				} else {
					sample.ReplacedText = *texts.source
				}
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
	id    string
	texts memoryEntryReplacedTexts
	// unit has the new source text when that changes.
	unit memoryEntryUnit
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
	rows, err := tx.Query(ctx, `select e.id::text, e.source_locale, e.target_locale, e.context_key, e.source_text, e.target_text
		from memory_entries e where `+where+` order by e.id limit $`+itoa(len(args))+` for update`, args...)
	if err != nil {
		return result, err
	}
	defer rows.Close()
	var changes []memoryEntryReplaceChange
	read, last := 0, ""
	for rows.Next() {
		var change memoryEntryReplaceChange
		var source, target string
		if err := rows.Scan(&change.id, &change.unit.sourceLocale, &change.unit.targetLocale, &change.unit.contextKey, &source, &target); err != nil {
			return result, err
		}
		read++
		last = change.id
		texts, outcome := replacement.apply(source, target)
		switch outcome {
		case memoryEntryReplaceNone:
		case memoryEntryReplaceInvalid, memoryEntryReplaceMarkup:
			result.Skipped++
		case memoryEntryReplaceChanges:
			change.texts = texts
			if texts.source != nil {
				change.unit.normalized = normalizeMemorySourceText(*texts.source)
			}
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
		result.Updated, err = writeMemoryEntryReplacements(ctx, tx, m.ID, actor.userID, changes)
		if err != nil {
			return result, err
		}
	}
	return result, tx.Commit(ctx)
}

// memoryEntryChangesWithFreeUnit drops the changes whose new source text another entry with the
// same languages and context has, also one that this batch changes, and all but the first of
// several changes to the same text. The unique index would refuse the whole batch for one. A change
// that leaves the source text alone always stays.
func memoryEntryChangesWithFreeUnit(ctx context.Context, tx pgx.Tx, memoryID string, changes []memoryEntryReplaceChange) ([]memoryEntryReplaceChange, error) {
	if len(changes) == 0 {
		return nil, nil
	}
	var ids, sourceLocales, targetLocales, normalized, contextKeys []string
	for _, change := range changes {
		if change.texts.source == nil {
			continue
		}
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
		if change.texts.source == nil {
			free = append(free, change)
			continue
		}
		if _, found := slices.BinarySearch(taken, change.id); found || seen[change.unit] {
			continue
		}
		seen[change.unit] = true
		free = append(free, change)
	}
	return free, nil
}

// writeMemoryEntryReplacements writes the new texts and sends the entries back to draft, because
// nobody has reviewed the new wording. Each gets one event that names what changed.
func writeMemoryEntryReplacements(ctx context.Context, tx pgx.Tx, memoryID, actorUserID string, changes []memoryEntryReplaceChange) (int, error) {
	ids := make([]string, len(changes))
	sources, normalized, targets := make([]*string, len(changes)), make([]*string, len(changes)), make([]*string, len(changes))
	for i, change := range changes {
		ids[i], sources[i], targets[i] = change.id, change.texts.source, change.texts.target
		if change.texts.source != nil {
			normalized[i] = &change.unit.normalized
		}
	}
	var updated int
	err := tx.QueryRow(ctx, `with changes as (
		select c.id, c.source, c.normalized, c.target, e.review_status<>'pending' as to_draft
		from unnest($2::uuid[], $3::text[], $4::text[], $5::text[]) as c(id, source, normalized, target)
		join memory_entries e on e.memory_id=$1 and e.id=c.id
	), updated as (
		update memory_entries e set source_text=coalesce(c.source, e.source_text),
			normalized_source_text=coalesce(c.normalized, e.normalized_source_text), target_text=coalesce(c.target, e.target_text),
			review_status='pending', modified_by_user_id=$6, version=e.version+1, updated_at=clock_timestamp()
		from changes c where e.memory_id=$1 and e.id=c.id
		returning e.id, e.version, e.provenance, e.updated_at, c.source is not null as source_changed, c.target is not null as target_changed, c.to_draft
	), events as (
		insert into memory_entry_events (memory_entry_id, memory_id, event_type, actor_kind, actor_user_id, version, changed_fields, attributes, occurred_at)
		select u.id, $1, 'updated', 'user', $6, u.version,
			to_jsonb(array_remove(array[case when source_changed then 'sourceText' end, case when target_changed then 'targetText' end, case when to_draft then 'reviewStatus' end], null)),
			jsonb_build_object('provenance', u.provenance) || case when to_draft then jsonb_build_object('reviewStatus', 'pending') else '{}'::jsonb end, u.updated_at
		from updated u
	)
	select count(*) from updated`, memoryID, ids, sources, normalized, targets, actorUserID).Scan(&updated)
	return updated, err
}
