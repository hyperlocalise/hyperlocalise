package projectmemory

import (
	"context"
	"log/slog"
	"strconv"
	"time"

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
// Entries come oldest change first, so when several translations share a unit the most recently
// changed one is last and is the one a promotion writes (dedupeEntries keeps the last).
func ApprovedEntries(ctx context.Context, db Querier, organizationID, projectID string, scope PromoteScope) (string, []Entry, error) {
	where, args := scope.where([]any{organizationID, projectID})
	rows, err := db.Query(ctx, `
		select coalesce(p.source_locale, ''), k.id::text, k.key, coalesce(k.context, ''), k.source_text,
			t.id::text, t.target_locale, t.text, f.source_path, t.reviewed_by_user_id::text, t.reviewed_at
		from project_translations t
		join project_translation_keys k on k.id = t.translation_key_id and k.organization_id = t.organization_id
		join projects p on p.id = t.project_id and p.organization_id = t.organization_id
		left join repository_source_files f on f.id = k.repository_source_file_id
		where t.organization_id = $1 and t.project_id = $2 and k.project_id = $2
			and t.status = 'approved' and btrim(t.text) <> ''`+where+`
		order by t.updated_at, t.id`, args...)
	if err != nil {
		return "", nil, err
	}
	defer rows.Close()
	sourceLocale := ""
	entries := []Entry{}
	for rows.Next() {
		var (
			keyID, key, keyContext, sourceText, translationID, targetLocale, targetText string
			sourcePath, reviewedBy                                                      *string
			reviewedAt                                                                  *time.Time
		)
		if err := rows.Scan(&sourceLocale, &keyID, &key, &keyContext, &sourceText,
			&translationID, &targetLocale, &targetText, &sourcePath, &reviewedBy, &reviewedAt); err != nil {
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
			ReviewedBy: reviewedBy,
			ReviewedAt: reviewedAt,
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
// promote when a task chain finishes: automatic ones whose memory takes translations from projects
// by itself (auto_add_from_projects). A person can still promote to any of them.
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
			and m.source = 'native' and m.status = 'active' and (m.auto_add_from_projects or not $4)
		order by pm.priority, pm.created_at, m.id`,
		organizationID, projectID, modes, autoOnly)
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

// sqlSourceWhitespace is the whitespace NormalizeSourceText collapses (Go's unicode.IsSpace plus
// U+FEFF), as a Postgres regex bracket expression. It matches the memory-entry key migration.
const sqlSourceWhitespace = `[\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]`

// sqlTrimSpace is the whitespace strings.TrimSpace trims (Go's unicode.IsSpace).
const sqlTrimSpace = `[\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]`

// PendingPromotionCount counts the project's approved translations that the Master TM does not
// hold yet with the same text: never promoted, or changed since. It matches units the way
// UpsertApproved writes them (target locale, normalized source and context key), so
// translations that share a unit count as promoted once that unit holds the text a promotion
// would write: the most recently changed one (ApprovedEntries' order).
//
// The count runs in Postgres, so no translation text leaves the database. The source text is
// normalized as NormalizeSourceText does (NFKC, whitespace runs collapsed, trimmed) and the
// context key is derived as memory_entries.context_key is.
func PendingPromotionCount(ctx context.Context, db Querier, organizationID, projectID, memoryID string) (int, error) {
	rows, err := db.Query(ctx, `
		with project as (
			select replace(btrim(coalesce(p.source_locale, '')), '_', '-') as source_locale
			from projects p
			where p.id = $2 and p.organization_id = $1
		),
		approved as (
			select t.target_locale, t.text as target_text, t.updated_at, t.id,
				btrim(regexp_replace(normalize(k.source_text, NFKC), '`+sqlSourceWhitespace+`+', ' ', 'g'), ' ') as normalized,
				case
					when k.key = '' and coalesce(k.context, '') = '' then ''
					else md5(k.key || chr(31) || coalesce(k.context, ''))
				end as context_key
			from project_translations t
			join project_translation_keys k on k.id = t.translation_key_id and k.organization_id = t.organization_id
			where t.organization_id = $1 and t.project_id = $2 and k.project_id = $2
				and t.status = 'approved'
				and t.text !~ '^`+sqlTrimSpace+`*$'
				and k.source_text !~ '^`+sqlTrimSpace+`*$'
				and t.target_locale !~ '^`+sqlTrimSpace+`*$'
		),
		units as (
			select a.target_locale, a.normalized, a.context_key, a.target_text,
				row_number() over unit_window as rank,
				count(*) over (partition by a.target_locale, a.normalized, a.context_key) as translations
			from approved a
			window unit_window as (
				partition by a.target_locale, a.normalized, a.context_key
				order by a.updated_at desc, a.id desc
			)
		)
		select coalesce(sum(u.translations), 0)::int
		from units u
		cross join project
		where u.rank = 1 and project.source_locale <> ''
			and not exists (
				select 1 from memory_entries e
				where e.memory_id = $3::uuid and e.source_locale = project.source_locale
					and e.target_locale = u.target_locale and e.normalized_source_text = u.normalized
					and e.context_key = u.context_key and e.target_text = u.target_text
			)`,
		organizationID, projectID, memoryID)
	if err != nil {
		return 0, err
	}
	return pgx.CollectExactlyOneRow(rows, pgx.RowTo[int])
}
