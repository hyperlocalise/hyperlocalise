package projecttm

import (
	"cmp"
	"context"
	"errors"
	"slices"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryadapt"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/hyperlocalise/hyperlocalise/internal/memorymatch"
)

const (
	// ExactMatchScore is a memory match of exactly this source text.
	ExactMatchScore = 100
	// InContextMatchScore is an exact match whose unit was translated under the same string key
	// and context note.
	InContextMatchScore = 101
	// DefaultMatchBudget is how long a language's fuzzy matching may take in all, as the web
	// app's FILE_LOCALE_MATCH_BUDGET_MS. Matching that runs out of time goes on with exact
	// matches only.
	DefaultMatchBudget = 10 * time.Minute
	// memoryLookupMaxNormalizedBytes: normalized text longer than this cannot be in the btree
	// index, so it is not looked up (MEMORY_LOOKUP_MAX_NORMALIZED_BYTES).
	memoryLookupMaxNormalizedBytes = 2712
	// memoryLookupBatchSize is how many normalized texts one memory lookup reads.
	memoryLookupBatchSize = 500
	// minSourceWordsForSameAsSource: a memory unit that copies a source of at least this many
	// words is no translation.
	minSourceWordsForSameAsSource = 2
)

// searchableProviderKinds are the external TMS providers whose synced memories jobs may search:
// those whose adapter implements translation memory search (providerSupportsTranslationMemoryMatch
// in the web app's tms-provider-registry.ts). Keep it in step with the adapters.
var searchableProviderKinds = map[string]struct{}{
	"crowdin": {}, "lokalise": {}, "phrase": {}, "smartling": {},
}

// IsConfirmableMatchScore reports whether pre-translation may confirm a match without a person:
// an exact or in-context match, never a fuzzy one.
func IsConfirmableMatchScore(score int) bool {
	return score == ExactMatchScore || score == InContextMatchScore
}

// AttachedMemoryIDs lists the project's attached memories in search order: lower priority first
// (listAttachedProjectMemoryIds).
func AttachedMemoryIDs(ctx context.Context, db DB, projectID string) ([]string, error) {
	rows, err := db.Query(ctx, `
		select pm.memory_id::text
		from project_memories pm
		join memories m on m.id = pm.memory_id
		where pm.project_id = $1
		order by pm.priority, pm.created_at`, projectID)
	if err != nil {
		return nil, err
	}
	return collectStrings(rows)
}

// MemoryPenalties are the match penalties of the project's attached memories, by memory id. A
// memory without one is left out.
func MemoryPenalties(ctx context.Context, db DB, projectID string) (map[string]int, error) {
	rows, err := db.Query(ctx, `
		select memory_id::text, match_penalty from project_memories
		where project_id = $1 and match_penalty > 0`, projectID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	penalties := map[string]int{}
	for rows.Next() {
		var id string
		var penalty int
		if err := rows.Scan(&id, &penalty); err != nil {
			return nil, err
		}
		penalties[id] = penalty
	}
	return penalties, rows.Err()
}

// ExactMemoryIDs lists the attached memories whose exact matches count as exact: those without a
// match penalty.
func ExactMemoryIDs(ctx context.Context, db DB, projectID string) ([]string, error) {
	ids, err := AttachedMemoryIDs(ctx, db, projectID)
	if err != nil {
		return nil, err
	}
	penalties, err := MemoryPenalties(ctx, db, projectID)
	if err != nil {
		return nil, err
	}
	return slices.DeleteFunc(ids, func(id string) bool { return penalties[id] > 0 }), nil
}

// SearchableMemoryIDs lists the attached memories a job may search, in search order: active
// native memories, and active synced memories of a provider that supports memory search unless
// they are reference only (searchableMemoryIds, isMemorySearchableForExecution).
func SearchableMemoryIDs(ctx context.Context, db DB, projectID string) ([]string, error) {
	attached, err := AttachedMemoryIDs(ctx, db, projectID)
	if err != nil || len(attached) == 0 {
		return nil, err
	}
	rows, err := db.Query(ctx, `
		select id::text, source::text, coalesce(capability_mode::text, ''), coalesce(external_provider_kind::text, '')
		from memories where id = any($1::uuid[]) and status = 'active'`, attached)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	searchable := map[string]struct{}{}
	for rows.Next() {
		var id, source, capabilityMode, providerKind string
		if err := rows.Scan(&id, &source, &capabilityMode, &providerKind); err != nil {
			return nil, err
		}
		if source == "native" {
			searchable[id] = struct{}{}
			continue
		}
		if _, ok := searchableProviderKinds[providerKind]; ok && capabilityMode != "reference_only" {
			searchable[id] = struct{}{}
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	out := make([]string, 0, len(searchable))
	for _, id := range attached {
		if _, ok := searchable[id]; ok {
			out = append(out, id)
		}
	}
	return out, nil
}

// MemoryInput is one language of a file job matched against the project's memory.
type MemoryInput struct {
	ProjectID    string
	SourceLocale string
	TargetLocale string
	Entries      []SourceEntry
	// Reuse fills strings from the memory. Off, the memory is still matched for AnalysisScores.
	Reuse bool
	// Threshold is the lowest match score reused, 50 to 100; 0 means exact matches only.
	Threshold int
	// MatchBudget bounds fuzzy matching; 0 means DefaultMatchBudget.
	MatchBudget time.Duration
	// MatchOptions tunes memorymatch.MatchScope.
	MatchOptions memorymatch.ScopeOptions
}

// MemoryResult is a language's memory reuse and match analysis.
type MemoryResult struct {
	// Prefilled is the memory's text for each key it fills.
	Prefilled map[string]string
	// Scores is the match score of each key in Prefilled: 101 in context, 100 exact, or the fuzzy
	// score, less the memory's match penalty.
	Scores map[string]int
	// EntryIDs is the memory entry each key in Prefilled comes from.
	EntryIDs map[string]string
	// AnalysisScores is, for every key, the best match score of its source text in the project's
	// attached memories (0 when none), for Reports' match analysis. Empty when
	// MatchingUnavailable.
	AnalysisScores map[string]int
	// MatchingUnavailable means fuzzy matching ran out of time: Reports records the strings
	// without match bands, and reuse filled exact matches only.
	MatchingUnavailable bool
}

// MatchMemory matches one language of a file job against the project's memory and, with Reuse,
// fills strings from it (prepareLocale in file-locale-memory.ts, without recording the analysis:
// the caller passes AnalysisScores on to Reports). The attached memories are matched once; reuse
// shares those matches when it searches the same memories, and matches on its own otherwise.
func MatchMemory(ctx context.Context, db DB, in MemoryInput) (MemoryResult, error) {
	result := MemoryResult{Prefilled: map[string]string{}, Scores: map[string]int{}, EntryIDs: map[string]string{}, AnalysisScores: map[string]int{}}
	budget := in.MatchBudget
	if budget <= 0 {
		budget = DefaultMatchBudget
	}
	matchCtx, cancel := context.WithTimeout(ctx, budget)
	defer cancel()

	attachedIDs, err := AttachedMemoryIDs(ctx, db, in.ProjectID)
	if err != nil {
		return result, err
	}
	penalties, err := MemoryPenalties(ctx, db, in.ProjectID)
	if err != nil {
		return result, err
	}
	sourceTexts := make([]string, 0, len(in.Entries))
	for _, entry := range in.Entries {
		sourceTexts = append(sourceTexts, entry.SourceText)
	}
	scope := memorymatch.Scope{MemoryIDs: attachedIDs, SourceLocale: in.SourceLocale, TargetLocale: in.TargetLocale, Penalties: penalties}
	matched, err := memorymatch.MatchScope(matchCtx, db, scope, sourceTexts, in.MatchOptions)
	var matches map[string]memorymatch.Match
	switch {
	case err == nil:
		matches = matched.Matches
		for _, entry := range in.Entries {
			result.AnalysisScores[entry.Key] = matches[entry.SourceText].Score
		}
	case outOfTime(ctx, matchCtx):
		result.MatchingUnavailable = true
	default:
		return result, err
	}

	if !in.Reuse {
		return result, nil
	}
	threshold := in.Threshold
	if threshold <= 0 {
		threshold = ExactMatchScore
	}
	searchableIDs, err := SearchableMemoryIDs(ctx, db, in.ProjectID)
	if err != nil {
		return result, err
	}
	reuse := reuseInput{
		memoryIDs:    searchableIDs,
		penalties:    penalties,
		sourceLocale: in.SourceLocale,
		targetLocale: in.TargetLocale,
		entries:      in.Entries,
		threshold:    threshold,
		matchCtx:     matchCtx,
		options:      in.MatchOptions,
	}
	switch {
	case result.MatchingUnavailable:
		// Matching again for reuse would run out of time the same way: exact matches only.
		reuse.fuzzy = map[string]memorymatch.Match{}
	case threshold < ExactMatchScore && sameMemories(searchableIDs, attachedIDs):
		reuse.fuzzy = map[string]memorymatch.Match{}
		for text, match := range matches {
			if hasNormalizedText(match) && match.Score >= threshold {
				reuse.fuzzy[text] = match
			}
		}
	}
	prefilled, scores, entryIDs, err := reuseEntries(ctx, db, reuse)
	if err != nil && reuse.fuzzy == nil && outOfTime(ctx, matchCtx) {
		// Reuse matched on its own (it searches other memories) and ran out of time: exact
		// matches only.
		reuse.fuzzy = map[string]memorymatch.Match{}
		prefilled, scores, entryIDs, err = reuseEntries(ctx, db, reuse)
	}
	if err != nil {
		return result, err
	}
	result.Prefilled, result.Scores, result.EntryIDs = prefilled, scores, entryIDs
	return result, nil
}

// outOfTime reports whether matchCtx ran out of its budget while ctx itself is still live.
func outOfTime(ctx, matchCtx context.Context) bool {
	return ctx.Err() == nil && errors.Is(matchCtx.Err(), context.DeadlineExceeded)
}

func hasNormalizedText(match memorymatch.Match) bool {
	return match.HasText && match.NormalizedText != ""
}

func sameMemories(left, right []string) bool {
	if len(left) != len(right) {
		return false
	}
	set := stringSet(left)
	for _, id := range right {
		if _, ok := set[id]; !ok {
			return false
		}
	}
	return true
}

type reuseInput struct {
	memoryIDs []string
	// penalties are the match penalties of the memories that have one.
	penalties    map[string]int
	sourceLocale string
	targetLocale string
	entries      []SourceEntry
	threshold    int
	// fuzzy is each source text's fuzzy match already found; nil to match here under matchCtx.
	fuzzy    map[string]memorymatch.Match
	matchCtx context.Context
	options  memorymatch.ScopeOptions
}

// memoryUnit is a file string looked up in the memory.
type memoryUnit struct {
	key        string
	sourceText string
	normalized string
}

// memoryRow is an approved memory unit.
type memoryRow struct {
	id           string
	memoryID     string
	sourceText   string
	normalized   string
	contextKey   string
	targetLocale string
	targetText   string
	updatedAt    time.Time
}

// reuseEntries fills strings from the approved memory entries: exact matches always, and with a
// threshold under 100 the closest entry scoring at least the threshold (reuseEntries in
// file-memory.ts). It returns the text, score and memory entry of each key filled.
func reuseEntries(ctx context.Context, db DB, in reuseInput) (map[string]string, map[string]int, map[string]string, error) {
	prefilled, scores, entryIDs := map[string]string{}, map[string]int{}, map[string]string{}
	units := lookupUnits(in.entries)
	if len(units) == 0 || len(in.memoryIDs) == 0 {
		return prefilled, scores, entryIDs, nil
	}
	normalizedTexts := make([]string, 0, len(units))
	seen := map[string]struct{}{}
	for _, unit := range units {
		if _, ok := seen[unit.normalized]; !ok {
			seen[unit.normalized] = struct{}{}
			normalizedTexts = append(normalizedTexts, unit.normalized)
		}
	}
	rows, err := loadMemoryRows(ctx, db, in, normalizedTexts)
	if err != nil {
		return nil, nil, nil, err
	}
	pickExact(units, rows, in, prefilled, scores, entryIDs)

	if in.threshold >= ExactMatchScore {
		return prefilled, scores, entryIDs, nil
	}
	// An exact match lowered by a penalty can lose to a closer fuzzy one of another memory.
	remaining := make([]memoryUnit, 0, len(units))
	for _, unit := range units {
		if scores[unit.key] < ExactMatchScore {
			remaining = append(remaining, unit)
		}
	}
	if len(remaining) == 0 {
		return prefilled, scores, entryIDs, nil
	}
	best := in.fuzzy
	if best == nil {
		texts := make([]string, 0, len(remaining))
		for _, unit := range remaining {
			texts = append(texts, unit.sourceText)
		}
		scope := memorymatch.Scope{MemoryIDs: in.memoryIDs, SourceLocale: in.sourceLocale, TargetLocale: in.targetLocale, Penalties: in.penalties}
		matchCtx := in.matchCtx
		if matchCtx == nil {
			matchCtx = ctx
		}
		matched, err := memorymatch.MatchScope(matchCtx, db, scope, texts, in.options)
		if err != nil {
			return nil, nil, nil, err
		}
		best = matched.Matches
	}
	wanted := map[string]struct{}{}
	for _, match := range best {
		if match.Score >= in.threshold && hasNormalizedText(match) {
			wanted[match.NormalizedText] = struct{}{}
		}
	}
	if len(wanted) == 0 {
		return prefilled, scores, entryIDs, nil
	}
	// Rows for the normalized texts the exact pass already loaded are reused.
	loaded := map[string]struct{}{}
	fuzzyRows := []memoryRow{}
	for _, row := range rows {
		loaded[row.normalized] = struct{}{}
		if _, ok := wanted[row.normalized]; ok {
			fuzzyRows = append(fuzzyRows, row)
		}
	}
	missing := []string{}
	for text := range wanted {
		if _, ok := loaded[text]; !ok {
			missing = append(missing, text)
		}
	}
	slices.Sort(missing)
	more, err := loadMemoryRows(ctx, db, in, missing)
	if err != nil {
		return nil, nil, nil, err
	}
	fuzzyRows = append(fuzzyRows, more...)
	pickFuzzy(remaining, fuzzyRows, best, in, prefilled, scores, entryIDs)
	return prefilled, scores, entryIDs, nil
}

// lookupUnits are the strings that may match: not blank, and short enough to look up.
func lookupUnits(entries []SourceEntry) []memoryUnit {
	units := make([]memoryUnit, 0, len(entries))
	for _, entry := range entries {
		normalized := memoryinterchange.NormalizeSourceText(entry.SourceText)
		if strings.TrimSpace(entry.SourceText) == "" || len(normalized) > memoryLookupMaxNormalizedBytes {
			continue
		}
		units = append(units, memoryUnit{key: entry.Key, sourceText: entry.SourceText, normalized: normalized})
	}
	return units
}

// newestUnitFirst orders a source's units so the most recently written one is reused first.
func newestUnitFirst(left, right memoryRow) int {
	// Milliseconds, as the web app's Date comparison sees them.
	if c := cmp.Compare(right.updatedAt.UnixMilli(), left.updatedAt.UnixMilli()); c != 0 {
		return c
	}
	return cmp.Compare(left.id, right.id)
}

// pickExact fills each unit from an approved unit with exactly its source text, preferring one
// translated in the string's own context (score 101) over any other (score 100). A memory's match
// penalty lowers its scores, and a unit then under the threshold is left out. Of the units with
// the highest score, one in context wins, then the first memory in search order; within a memory
// the newest unit wins.
func pickExact(units []memoryUnit, rows []memoryRow, in reuseInput, prefilled map[string]string, scores map[string]int, entryIDs map[string]string) {
	sorted := slices.Clone(rows)
	slices.SortStableFunc(sorted, newestUnitFirst)
	reusable := map[string]memoryRow{}
	inContext := map[string]memoryRow{}
	for _, row := range sorted {
		if strings.TrimSpace(row.targetText) == "" || isSameAsSource(row.sourceText, row.targetText) {
			continue
		}
		unitKey := row.memoryID + "\x00" + row.sourceText + "\x00" + row.targetLocale
		if _, ok := reusable[unitKey]; !ok {
			reusable[unitKey] = row
		}
		if row.contextKey != "" {
			contextUnitKey := unitKey + "\x00" + row.contextKey
			if _, ok := inContext[contextUnitKey]; !ok {
				inContext[contextUnitKey] = row
			}
		}
	}
	for _, unit := range units {
		contextKey := memoryinterchange.ContextKey(unit.key, "")
		var (
			best          memoryRow
			bestScore     int
			bestInContext bool
		)
		for _, memoryID := range in.memoryIDs {
			unitKey := memoryID + "\x00" + unit.sourceText + "\x00" + in.targetLocale
			raw := ExactMatchScore
			row, found := memoryRow{}, false
			if contextKey != "" {
				row, found = inContext[unitKey+"\x00"+contextKey]
			}
			isInContext := found
			if isInContext {
				raw = InContextMatchScore
			} else if row, found = reusable[unitKey]; !found {
				continue
			}
			score := memoryinterchange.PenalizedMatchScore(raw, in.penalties[memoryID])
			if score > bestScore || (score == bestScore && isInContext && !bestInContext) {
				best, bestScore, bestInContext = row, score, isInContext
			}
		}
		if bestScore == 0 || bestScore < in.threshold {
			continue
		}
		prefilled[unit.key] = best.targetText
		scores[unit.key] = bestScore
		entryIDs[unit.key] = best.id
	}
}

// pickFuzzy fills each remaining unit whose best match scores at least the threshold from a unit
// with that match's normalized source: the memory with the lowest penalty wins, then the first in
// search order, then the newest unit. Where only numbers, tags or placeholders differ, the string's
// own are swapped in; the score stays that of the unit, so a person still checks it. A unit that
// copies the string's own source is skipped, and so is one that scores no more than the exact match
// already filled in.
func pickFuzzy(remaining []memoryUnit, rows []memoryRow, best map[string]memorymatch.Match, in reuseInput, prefilled map[string]string, scores map[string]int, entryIDs map[string]string) {
	byNormalized := map[string][]memoryRow{}
	for _, row := range rows {
		if strings.TrimSpace(row.targetText) == "" || isSameAsSource(row.sourceText, row.targetText) {
			continue
		}
		byNormalized[row.normalized] = append(byNormalized[row.normalized], row)
	}
	rank := make(map[string]int, len(in.memoryIDs))
	for i, id := range in.memoryIDs {
		rank[id] = i
	}
	for _, unit := range remaining {
		match, ok := best[unit.sourceText]
		if !ok || !hasNormalizedText(match) || match.Score < in.threshold {
			continue
		}
		candidates := slices.Clone(byNormalized[match.NormalizedText])
		if len(candidates) == 0 {
			continue
		}
		slices.SortStableFunc(candidates, newestUnitFirst)
		winner := candidates[0]
		for _, candidate := range candidates[1:] {
			if cmp.Or(
				cmp.Compare(in.penalties[candidate.memoryID], in.penalties[winner.memoryID]),
				cmp.Compare(rank[candidate.memoryID], rank[winner.memoryID]),
			) < 0 {
				winner = candidate
			}
		}
		// The entry's numbers, tags and placeholders become the string's own where that is certain.
		text, _ := memoryadapt.Adapt(unit.sourceText, winner.sourceText, winner.targetText)
		if isSameAsSource(unit.sourceText, text) {
			continue
		}
		score := match.Score
		// The unit may sit in a memory with another penalty than the one the match came from.
		if penalty := in.penalties[winner.memoryID]; penalty > 0 {
			score = memoryinterchange.PenalizedMatchScore(memoryinterchange.MatchScore(unit.sourceText, winner.sourceText), penalty)
		}
		if score < in.threshold || score <= scores[unit.key] {
			continue
		}
		prefilled[unit.key] = text
		scores[unit.key] = score
		entryIDs[unit.key] = winner.id
	}
}

// isSameAsSource reports a translation that copies a source of two or more words: no useful
// translation (isSameAsSourceMemoryPrefill). Single-word copies often stay untranslated on
// purpose (brands, codes).
func isSameAsSource(sourceText, targetText string) bool {
	source := strings.TrimSpace(sourceText)
	if source == "" || source != strings.TrimSpace(targetText) {
		return false
	}
	return len(strings.Fields(source)) >= minSourceWordsForSameAsSource
}

func loadMemoryRows(ctx context.Context, db DB, in reuseInput, normalizedTexts []string) ([]memoryRow, error) {
	out := []memoryRow{}
	for _, batch := range chunk(normalizedTexts, memoryLookupBatchSize) {
		rows, err := db.Query(ctx, `
			select e.id::text, e.memory_id::text, e.source_text, e.normalized_source_text, e.context_key,
				e.target_locale, e.target_text, e.updated_at
			from memory_entries e
			join memories m on m.id = e.memory_id
			where e.source_locale = $1 and e.target_locale = $2 and e.review_status = 'approved'
				and e.memory_id = any($3::uuid[]) and e.normalized_source_text = any($4::text[])`,
			in.sourceLocale, in.targetLocale, in.memoryIDs, batch)
		if err != nil {
			return nil, err
		}
		for rows.Next() {
			var row memoryRow
			if err := rows.Scan(&row.id, &row.memoryID, &row.sourceText, &row.normalized, &row.contextKey,
				&row.targetLocale, &row.targetText, &row.updatedAt); err != nil {
				rows.Close()
				return nil, err
			}
			out = append(out, row)
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return nil, err
		}
	}
	return out, nil
}

func collectStrings(rows interface {
	Next() bool
	Scan(...any) error
	Err() error
	Close()
},
) ([]string, error) {
	defer rows.Close()
	out := []string{}
	for rows.Next() {
		var value string
		if err := rows.Scan(&value); err != nil {
			return nil, err
		}
		out = append(out, value)
	}
	return out, rows.Err()
}
