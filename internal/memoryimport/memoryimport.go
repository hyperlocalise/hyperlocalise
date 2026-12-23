// Package memoryimport saves the units of a translation memory file sent inside a request. It
// writes many units per statement, with the result of saving them one at a time in file order.
//
// A unit with an external key (TMX tuid) replaces the entry that has the key, whatever that entry's
// source is, so a corrected source updates the entry. Other units match the entry with their source
// and context, and so does a unit whose corrected source another entry already has.
package memoryimport

import (
	"cmp"
	"context"
	"strings"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/jackc/pgx/v5"
)

const (
	// maxBatchSize bounds the units one group of statements looks up and writes.
	maxBatchSize = 1000
	// minBatchSize is the smallest batch tried after units that depend on each other.
	minBatchSize = 16
)

// Import describes one file's import into a memory.
type Import struct {
	MemoryID, BatchID, UserID string
	Options                   memoryinterchange.ImportOptions
	// Created, when set, receives the IDs of each batch's new entries in file order, before later
	// units can change them.
	Created func(ctx context.Context, ids []string) error
	// Skipped, when set, receives each unit left out because an entry has its source, in file
	// order, with that entry's translation.
	Skipped func(candidate memoryinterchange.Candidate, existingTargetText string)
}

// Counts is what an import did.
type Counts struct {
	Created, Updated, Skipped int
}

// Apply saves the candidates in tx.
func (im Import) Apply(ctx context.Context, tx pgx.Tx, candidates []memoryinterchange.Candidate) (Counts, error) {
	return im.apply(ctx, tx, candidates, maxBatchSize)
}

func (im Import) apply(ctx context.Context, tx pgx.Tx, candidates []memoryinterchange.Candidate, batchSize int) (Counts, error) {
	var counts Counts
	// Batches lock their entries in the file's order, so two imports into one memory could each wait
	// for the other. They take turns instead.
	if _, err := tx.Exec(ctx, `select pg_advisory_xact_lock(hashtextextended($1, 0))`, "memory_import:"+im.MemoryID); err != nil {
		return counts, err
	}
	units := make([]unit, len(candidates))
	for i, candidate := range candidates {
		units[i] = newUnit(candidate)
	}
	size := batchSize
	for len(units) > 0 {
		window := units[:min(size, len(units))]
		if err := im.match(ctx, tx, window); err != nil {
			return counts, err
		}
		independent := independentUnits(window)
		if independent < len(window) {
			// Many dependent units in a row would be looked up again and again, so look less far
			// ahead until they are past.
			size = min(max(independent*2, minBatchSize), batchSize)
		} else {
			size = min(size*2, batchSize)
		}
		if err := im.write(ctx, tx, window[:independent], &counts); err != nil {
			return counts, err
		}
		units = units[independent:]
	}
	return counts, nil
}

type unitAction int

const (
	createEntry unitAction = iota
	updateEntry
	skipUnit
)

// unit is one candidate and what the last lookup decided for it.
type unit struct {
	candidate              memoryinterchange.Candidate
	normalized, contextKey string
	action                 unitAction
	entry                  *entry
	// externalKey is the key to store. It is nil when the candidate's key belongs to an entry that
	// the unit cannot replace.
	externalKey *string
	// keyContextKey is the context key that the entry with the candidate's external key gets when the
	// unit replaces it. It is the unit's own contextKey when there is no such entry.
	keyContextKey string
}

// contextKeyAfterUpdate returns the context key e has once the unit replaces it. An update adds to
// the entry's metadata, so a context the unit leaves out stays.
func (u unit) contextKeyAfterUpdate(e *entry) string {
	return memoryinterchange.ContextKey(
		cmp.Or(strings.TrimSpace(u.candidate.SegmentKey), e.segmentKey),
		cmp.Or(strings.TrimSpace(u.candidate.Context), e.context))
}

func newUnit(candidate memoryinterchange.Candidate) unit {
	return unit{
		candidate:  candidate,
		normalized: memoryinterchange.NormalizeSourceText(candidate.SourceText),
		contextKey: memoryinterchange.CandidateContextKey(candidate),
	}
}

// entry is a stored entry that a unit matched.
type entry struct {
	id, sourceLocale, targetLocale, normalized, contextKey string
	segmentKey, context, targetText                        string
	externalKey                                            *string
}

const entryColumns = `u.position, e.id::text, e.source_locale, e.target_locale, e.normalized_source_text, e.context_key,
	coalesce(e.metadata->>'segmentKey',''), coalesce(e.metadata->>'context',''), e.target_text, e.external_key`

// The lookups join unnest instead of comparing with any(...): during a large import the planner
// still has the statistics of the smaller table, and any(...) can read the whole memory.
const matchSourcesSQL = `select ` + entryColumns + `
	from unnest($2::text[], $3::text[], $4::text[], $5::text[]) with ordinality
	  as u(source_locale, target_locale, normalized_source_text, context_key, position)
	join memory_entries e on e.memory_id=$1 and e.source_locale=u.source_locale and e.target_locale=u.target_locale
	  and e.normalized_source_text=u.normalized_source_text and e.context_key=u.context_key
	order by e.id for update of e`

const matchExternalKeysSQL = `select ` + entryColumns + `
	from unnest($2::text[]) with ordinality as u(external_key, position)
	join memory_entries e on e.memory_id=$1 and e.external_key=u.external_key
	order by e.id for update of e`

// match decides what each unit of the window does, given the entries stored now.
func (im Import) match(ctx context.Context, tx pgx.Tx, window []unit) error {
	var sourceLocales, targetLocales, normalized, contextKeys []string
	var externalKeys []*string
	for _, u := range window {
		sourceLocales = append(sourceLocales, u.candidate.SourceLocale)
		targetLocales = append(targetLocales, u.candidate.TargetLocale)
		normalized = append(normalized, u.normalized)
		contextKeys = append(contextKeys, u.contextKey)
		externalKeys = append(externalKeys, u.candidate.ExternalKey)
	}
	bySource, err := loadEntries(ctx, tx, matchSourcesSQL, im.MemoryID, sourceLocales, targetLocales, normalized, contextKeys)
	if err != nil {
		return err
	}
	byExternalKey, err := loadEntries(ctx, tx, matchExternalKeysSQL, im.MemoryID, externalKeys)
	if err != nil {
		return err
	}
	sourceOwners, err := im.sourceOwners(ctx, tx, window, bySource, byExternalKey)
	if err != nil {
		return err
	}
	for i := range window {
		u := &window[i]
		u.externalKey = u.candidate.ExternalKey
		if byKey := byExternalKey[i]; byKey != nil {
			owner := sourceOwners[i]
			if byKey.targetLocale == u.candidate.TargetLocale && (owner == nil || owner.id == byKey.id) {
				u.action, u.entry = updateEntry, byKey
				continue
			}
			// The file uses one key for several languages, or another entry already has the unit's
			// source. Import the unit without the key rather than replacing another language's entry
			// or giving two entries the same source.
			u.externalKey = nil
		}
		u.entry = bySource[i]
		switch {
		case u.entry == nil:
			u.action = createEntry
		case im.Options.Overwrite():
			u.action = updateEntry
		default:
			u.action = skipUnit
		}
	}
	return nil
}

// sourceOwners returns, for each unit whose external key has an entry, the entry that already has the
// source and context the update would store. It sets each unit's keyContextKey.
func (im Import) sourceOwners(ctx context.Context, tx pgx.Tx, window []unit, bySource, byExternalKey map[int]*entry) (map[int]*entry, error) {
	owners := map[int]*entry{}
	var positions []int
	var sourceLocales, targetLocales, normalized, contextKeys []string
	for i := range window {
		u := &window[i]
		u.keyContextKey = u.contextKey
		byKey := byExternalKey[i]
		if byKey == nil {
			continue
		}
		u.keyContextKey = u.contextKeyAfterUpdate(byKey)
		if u.keyContextKey == u.contextKey {
			owners[i] = bySource[i]
			continue
		}
		positions = append(positions, i)
		sourceLocales = append(sourceLocales, u.candidate.SourceLocale)
		targetLocales = append(targetLocales, u.candidate.TargetLocale)
		normalized = append(normalized, u.normalized)
		contextKeys = append(contextKeys, u.keyContextKey)
	}
	if len(positions) == 0 {
		return owners, nil
	}
	found, err := loadEntries(ctx, tx, matchSourcesSQL, im.MemoryID, sourceLocales, targetLocales, normalized, contextKeys)
	for i, position := range positions {
		owners[position] = found[i]
	}
	return owners, err
}

// loadEntries returns the matched entries by the position of the unit in the window.
func loadEntries(ctx context.Context, tx pgx.Tx, query string, args ...any) (map[int]*entry, error) {
	rows, err := tx.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	entries := map[int]*entry{}
	var position int
	var e entry
	_, err = pgx.ForEachRow(rows, []any{
		&position, &e.id, &e.sourceLocale, &e.targetLocale, &e.normalized, &e.contextKey,
		&e.segmentKey, &e.context, &e.targetText, &e.externalKey,
	}, func() error {
		matched := e
		entries[position-1] = &matched
		return nil
	})
	return entries, err
}

// independentUnits returns how many of the window's first units can be written in any order. It
// stops at the first unit that shares an entry, a source or an external key with one written
// before it, counting the values an update replaces as well as the new ones.
func independentUnits(window []unit) int {
	type claim struct{ kind, value string }
	claimed := make(map[claim]struct{}, len(window)*2)
	source := func(sourceLocale, targetLocale, normalized, contextKey string) claim {
		return claim{"source", memoryinterchange.EntryLookupKey(sourceLocale, targetLocale, normalized, contextKey)}
	}
	for i, u := range window {
		claims := []claim{
			source(u.candidate.SourceLocale, u.candidate.TargetLocale, u.normalized, u.contextKey),
			source(u.candidate.SourceLocale, u.candidate.TargetLocale, u.normalized, u.keyContextKey),
		}
		if u.candidate.ExternalKey != nil {
			claims = append(claims, claim{"external", *u.candidate.ExternalKey})
		}
		if u.action == updateEntry {
			claims = append(claims,
				claim{"entry", u.entry.id},
				source(u.entry.sourceLocale, u.entry.targetLocale, u.entry.normalized, u.entry.contextKey),
				source(u.candidate.SourceLocale, u.candidate.TargetLocale, u.normalized, u.contextKeyAfterUpdate(u.entry)))
			if u.entry.externalKey != nil {
				claims = append(claims, claim{"external", *u.entry.externalKey})
			}
		}
		for _, c := range claims {
			if _, ok := claimed[c]; ok {
				return i
			}
		}
		if u.action == skipUnit {
			// Nothing is written, so later units with the same source find the same entry.
			continue
		}
		for _, c := range claims {
			claimed[c] = struct{}{}
		}
	}
	return len(window)
}

func (im Import) write(ctx context.Context, tx pgx.Tx, units []unit, counts *Counts) error {
	var creates, updates []unit
	for _, u := range units {
		switch u.action {
		case createEntry:
			creates = append(creates, u)
		case updateEntry:
			updates = append(updates, u)
		default:
			counts.Skipped++
			if im.Skipped != nil {
				im.Skipped(u.candidate, u.entry.targetText)
			}
		}
	}
	if len(updates) > 0 {
		c := im.columns(updates)
		for _, u := range updates {
			c.ids = append(c.ids, u.entry.id)
		}
		if _, err := tx.Exec(ctx, updateEntriesSQL, im.args(c)...); err != nil {
			return err
		}
		counts.Updated += len(updates)
	}
	if len(creates) > 0 {
		c := im.columns(creates)
		for range creates {
			c.ids = append(c.ids, uuid.NewString())
		}
		if _, err := tx.Exec(ctx, createEntriesSQL, im.args(c)...); err != nil {
			return err
		}
		counts.Created += len(creates)
		if im.Created != nil {
			return im.Created(ctx, c.ids)
		}
	}
	return nil
}

// columns holds the values of several units, one slice per column.
type columns struct {
	ids, sourceLocales, targetLocales, sourceTexts, normalizedTexts, targetTexts, statuses, metadata []string
	scores                                                                                           []int
	externalKeys                                                                                     []*string
}

func (im Import) columns(units []unit) columns {
	var c columns
	for _, u := range units {
		c.sourceLocales = append(c.sourceLocales, u.candidate.SourceLocale)
		c.targetLocales = append(c.targetLocales, u.candidate.TargetLocale)
		c.sourceTexts = append(c.sourceTexts, u.candidate.SourceText)
		c.normalizedTexts = append(c.normalizedTexts, u.normalized)
		c.targetTexts = append(c.targetTexts, u.candidate.TargetText)
		c.scores = append(c.scores, u.candidate.MatchScore)
		c.externalKeys = append(c.externalKeys, u.externalKey)
		c.statuses = append(c.statuses, im.Options.StatusFor(u.candidate))
		c.metadata = append(c.metadata, string(memoryinterchange.ImportMetadataJSON(u.candidate)))
	}
	return c
}

func (im Import) args(c columns) []any {
	return []any{
		im.MemoryID, im.UserID, im.BatchID, c.ids, c.sourceLocales, c.targetLocales, c.sourceTexts, c.normalizedTexts,
		c.targetTexts, c.scores, c.externalKeys, c.statuses, c.metadata,
	}
}

const unitRows = `unnest($4::uuid[], $5::text[], $6::text[], $7::text[], $8::text[], $9::text[], $10::int[], $11::text[], $12::text[], $13::text[])
	  as u(id, source_locale, target_locale, source_text, normalized_source_text, target_text, match_score, external_key, review_status, metadata)`

// createEntriesSQL always sets review_status: the column default (approved) must not apply to
// imported text.
const createEntriesSQL = `insert into memory_entries (
		id, memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text, match_score,
		provenance, created_by_user_id, import_batch_id, external_key, review_status, reviewed_by_user_id, reviewed_at, metadata
	)
	select u.id, $1::uuid, u.source_locale, u.target_locale, u.source_text, u.normalized_source_text, u.target_text, u.match_score,
		'import', $2::uuid, $3::uuid, u.external_key, u.review_status,
		case when u.review_status='approved' then $2::uuid end, case when u.review_status='approved' then now() end, u.metadata::jsonb
	from ` + unitRows

// updateEntriesSQL resets the review status, because the new text has not been reviewed.
const updateEntriesSQL = `update memory_entries e set
		source_locale=u.source_locale, target_locale=u.target_locale, source_text=u.source_text,
		normalized_source_text=u.normalized_source_text,
		target_text=u.target_text, match_score=u.match_score, provenance='import',
		modified_by_user_id=$2::uuid, import_batch_id=$3::uuid,
		external_key=coalesce(u.external_key, e.external_key),
		review_status=u.review_status,
		reviewed_by_user_id=case when u.review_status='approved' then $2::uuid end,
		reviewed_at=case when u.review_status='approved' then now() end,
		metadata=coalesce(e.metadata, '{}'::jsonb) || u.metadata::jsonb,
		version=e.version+1, updated_at=now()
	from ` + unitRows + `
	where e.id=u.id and e.memory_id=$1::uuid`

// RecordIssues adds the issues to an import attempt's report, in order: reports list them by
// created_at, so each one is a microsecond after the last.
func RecordIssues(ctx context.Context, tx pgx.Tx, attemptID string, issues []memoryinterchange.Issue) error {
	for start := 0; start < len(issues); start += maxBatchSize {
		var severities, codes, messages []string
		var unitIndexes []*int
		var tuids []*string
		for _, issue := range issues[start:min(start+maxBatchSize, len(issues))] {
			severities = append(severities, issue.Severity)
			codes = append(codes, issue.Code)
			messages = append(messages, issue.Message)
			unitIndexes = append(unitIndexes, issue.UnitIndex)
			tuids = append(tuids, issue.Tuid)
		}
		if _, err := tx.Exec(ctx, `insert into memory_import_attempt_diagnostics (attempt_id, severity, code, message, unit_index, tuid, created_at)
			select $1::uuid, d.severity, d.code, d.message, d.unit_index, d.tuid, now() + ($2::bigint + d.position) * interval '1 microsecond'
			from unnest($3::text[], $4::text[], $5::text[], $6::int[], $7::text[]) with ordinality as d(severity, code, message, unit_index, tuid, position)`,
			attemptID, start, severities, codes, messages, unitIndexes, tuids); err != nil {
			return err
		}
	}
	return nil
}
