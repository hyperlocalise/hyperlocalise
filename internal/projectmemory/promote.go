package projectmemory

import (
	"context"
	"log/slog"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"
)

// Master promotion modes of a project_memories attachment. A Master TM (manual or auto) is never
// writable: drafts and approvals go to the project's Working TMs, and approved translations reach
// the Master TM only when they are promoted.
const (
	MasterPromotionNone   = "none"
	MasterPromotionManual = "manual"
	MasterPromotionAuto   = "auto"
)

// Attachment roles the API shows, derived from writable and master_promotion.
const (
	RoleWorking   = "working"
	RoleMaster    = "master"
	RoleReference = "reference"
)

// Role is the role of an attachment with these stored values.
func Role(writable bool, masterPromotion string) string {
	switch {
	case masterPromotion == MasterPromotionManual || masterPromotion == MasterPromotionAuto:
		return RoleMaster
	case writable:
		return RoleWorking
	default:
		return RoleReference
	}
}

// promoteBatchSize is how many units one promotion statement takes.
const promoteBatchSize = 1000

// PromoteScope narrows which approved translations of a project are promoted. Empty fields do
// not narrow.
type PromoteScope struct {
	TargetLocales []string
	SourceFileID  string
	KeyIDs        []string
}

func (s PromoteScope) where(args []any) (string, []any) {
	where := ""
	if len(s.TargetLocales) > 0 {
		locales := make([]string, 0, len(s.TargetLocales))
		for _, locale := range s.TargetLocales {
			if normalized := NormalizeLocale(locale); normalized != "" {
				locales = append(locales, normalized)
			}
		}
		args = append(args, locales)
		where += ` and t.target_locale = any($` + strconv.Itoa(len(args)) + `::text[])`
	}
	if s.SourceFileID != "" {
		args = append(args, s.SourceFileID)
		where += ` and k.repository_source_file_id = $` + strconv.Itoa(len(args)) + `::uuid`
	}
	if len(s.KeyIDs) > 0 {
		args = append(args, s.KeyIDs)
		where += ` and k.id = any($` + strconv.Itoa(len(args)) + `::uuid[])`
	}
	return where, args
}

// ApprovedEntries loads the project's approved, non-empty translations in scope as memory
// entries, with the project's source locale. Units are built as TranslationEntries builds them.
func ApprovedEntries(ctx context.Context, db Querier, organizationID, projectID string, scope PromoteScope) (string, []Entry, error) {
	where, args := scope.where([]any{organizationID, projectID})
	rows, err := db.Query(ctx, `
		select coalesce(p.source_locale, ''), k.id::text, k.key, coalesce(k.context, ''), k.source_text,
			t.id::text, t.target_locale, t.text, f.source_path
		from project_translations t
		join project_translation_keys k on k.id = t.translation_key_id and k.organization_id = t.organization_id
		join projects p on p.id = t.project_id and p.organization_id = t.organization_id
		left join repository_source_files f on f.id = k.repository_source_file_id
		where t.organization_id = $1 and t.project_id = $2 and k.project_id = $2
			and t.status = 'approved' and btrim(t.text) <> ''`+where, args...)
	if err != nil {
		return "", nil, err
	}
	defer rows.Close()
	sourceLocale := ""
	entries := []Entry{}
	for rows.Next() {
		var (
			keyID, key, keyContext, sourceText, translationID, targetLocale, targetText string
			sourcePath                                                                  *string
		)
		if err := rows.Scan(&sourceLocale, &keyID, &key, &keyContext, &sourceText,
			&translationID, &targetLocale, &targetText, &sourcePath); err != nil {
			return "", nil, err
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
		})
	}
	return sourceLocale, entries, rows.Err()
}

// PromoteEntries writes approved entries into one memory in batches. It returns the units
// written.
func PromoteEntries(ctx context.Context, db Querier, memoryID, sourceLocale string, entries []Entry) (int, error) {
	sourceLocale = NormalizeLocale(sourceLocale)
	if sourceLocale == "" {
		return 0, nil
	}
	written := 0
	for start := 0; start < len(entries); start += promoteBatchSize {
		end := min(start+promoteBatchSize, len(entries))
		n, err := UpsertApproved(ctx, db, memoryID, sourceLocale, entries[start:end])
		if err != nil {
			return written, err
		}
		written += n
	}
	return written, nil
}

// MasterMemoryIDs lists the project's Master TMs that can take writes: its attachments to active
// native memories with master promotion on, in search order. autoOnly keeps only the ones that
// promote when a task chain finishes.
func MasterMemoryIDs(ctx context.Context, db Querier, organizationID, projectID string, autoOnly bool) ([]string, error) {
	modes := []string{MasterPromotionAuto}
	if !autoOnly {
		modes = append(modes, MasterPromotionManual)
	}
	rows, err := db.Query(ctx, `
		select m.id::text
		from project_memories pm
		join memories m on m.id = pm.memory_id and m.organization_id = pm.organization_id
		where pm.organization_id = $1 and pm.project_id = $2 and pm.master_promotion = any($3::text[])
			and m.source = 'native' and m.status = 'active'
		order by pm.priority, pm.created_at, m.id`,
		organizationID, projectID, modes)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[string])
}

// PromotedMemory is one Master TM a promotion wrote, with its units written.
type PromotedMemory struct {
	MemoryID string
	Units    int
}

// PromoteResult counts one promotion into a project's Master TMs.
type PromoteResult struct {
	// Memories is the Master TMs written.
	Memories []PromotedMemory
	// Translations is the approved translations in scope.
	Translations int
	// Units is the memory units written across the Master TMs.
	Units int
}

// PromoteToMasters promotes the project's approved translations in scope into its Master TMs
// (only the auto ones when autoOnly).
func PromoteToMasters(ctx context.Context, db Querier, organizationID, projectID string, scope PromoteScope, autoOnly bool) (PromoteResult, error) {
	result := PromoteResult{Memories: []PromotedMemory{}}
	memoryIDs, err := MasterMemoryIDs(ctx, db, organizationID, projectID, autoOnly)
	if err != nil || len(memoryIDs) == 0 {
		return result, err
	}
	sourceLocale, entries, err := ApprovedEntries(ctx, db, organizationID, projectID, scope)
	if err != nil {
		return result, err
	}
	result.Translations = len(entries)
	if len(entries) == 0 {
		return result, nil
	}
	for _, memoryID := range memoryIDs {
		n, err := PromoteEntries(ctx, db, memoryID, sourceLocale, entries)
		if err != nil {
			return result, err
		}
		result.Memories = append(result.Memories, PromotedMemory{MemoryID: memoryID, Units: n})
		result.Units += n
	}
	return result, nil
}

// PromoteToMastersBestEffort is PromoteToMasters in a nested transaction that never fails the
// caller: a failure is rolled back and logged without text.
func PromoteToMastersBestEffort(ctx context.Context, db DB, organizationID, projectID string, scope PromoteScope, autoOnly bool) PromoteResult {
	var result PromoteResult
	_, err := runNested(ctx, db, func(tx pgx.Tx) (int, error) {
		var err error
		result, err = PromoteToMasters(ctx, tx, organizationID, projectID, scope, autoOnly)
		return result.Units, err
	})
	if err != nil {
		slog.ErrorContext(ctx, "project_memory_master_promotion_failed",
			"organization_id", organizationID, "project_id", projectID, "error", err)
		return PromoteResult{Memories: []PromotedMemory{}}
	}
	return result
}

// PendingPromotionCount counts the project's approved translations that the Master TM does not
// hold yet with the same text: never promoted, or changed since. It matches units the way
// UpsertApproved writes them (target locale, normalized source and context key), so
// translations that share a unit count as promoted once that unit holds the text a promotion
// would write.
func PendingPromotionCount(ctx context.Context, db Querier, organizationID, projectID, memoryID string) (int, error) {
	sourceLocale, entries, err := ApprovedEntries(ctx, db, organizationID, projectID, PromoteScope{})
	if err != nil {
		return 0, err
	}
	sourceLocale = NormalizeLocale(sourceLocale)
	if sourceLocale == "" || len(entries) == 0 {
		// Without a source locale a promotion writes nothing, so nothing waits for one.
		return 0, nil
	}
	// The last entry for a unit is the one a promotion writes (dedupeEntries).
	type unit struct {
		targetLocale, normalized, contextKey string
	}
	winners := map[unit]string{}
	counts := map[unit]int{}
	order := []unit{}
	for _, entry := range dedupeInput(entries) {
		key := unit{entry.TargetLocale, entry.normalized(), entry.ContextKey()}
		if _, seen := counts[key]; !seen {
			order = append(order, key)
		}
		winners[key] = entry.TargetText
		counts[key]++
	}
	n := len(order)
	targetLocales := make([]string, n)
	normalized := make([]string, n)
	contextKeys := make([]string, n)
	targetTexts := make([]string, n)
	translations := make([]int32, n)
	for i, key := range order {
		targetLocales[i] = key.targetLocale
		normalized[i] = key.normalized
		contextKeys[i] = key.contextKey
		targetTexts[i] = winners[key]
		translations[i] = int32(counts[key])
	}
	rows, err := db.Query(ctx, `
		select coalesce(sum(t.translations), 0)::int
		from unnest($3::text[], $4::text[], $5::text[], $6::text[], $7::int[])
			as t(target_locale, normalized, context_key, target_text, translations)
		where not exists (
			select 1 from memory_entries e
			where e.memory_id = $1::uuid and e.source_locale = $2
				and e.target_locale = t.target_locale and e.normalized_source_text = t.normalized
				and e.context_key = t.context_key and e.target_text = t.target_text
		)`,
		memoryID, sourceLocale, targetLocales, normalized, contextKeys, targetTexts, translations)
	if err != nil {
		return 0, err
	}
	return pgx.CollectExactlyOneRow(rows, pgx.RowTo[int])
}

// dedupeInput keeps the entries UpsertApproved would write, before it merges units.
func dedupeInput(entries []Entry) []Entry {
	out := make([]Entry, 0, len(entries))
	for _, entry := range entries {
		if strings.TrimSpace(entry.SourceText) == "" || strings.TrimSpace(entry.TargetText) == "" || strings.TrimSpace(entry.TargetLocale) == "" {
			continue
		}
		out = append(out, entry)
	}
	return out
}
