package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"sort"
	"time"
)

type localeProgressCounts struct {
	Total      int `json:"total"`
	Translated int `json:"translated"`
	Approved   int `json:"approved"`
}

type localeProgressRow struct {
	Locale              string               `json:"locale"`
	TranslationProgress int                  `json:"translationProgress"`
	ApprovalProgress    int                  `json:"approvalProgress"`
	Words               localeProgressCounts `json:"words"`
	Phrases             localeProgressCounts `json:"phrases"`
	LastActivityAt      *string              `json:"lastActivityAt"`
}

type localeProgressStats struct {
	translatedPhrases int
	approvedPhrases   int
	translatedWords   int
	approvedWords     int
	lastActivityAt    *time.Time
}

func (api *projectAPI) localeProgressHandler(r *http.Request, actor projectActor) (any, int, error) {
	if id, live := parseLiveProjectID(r.PathValue("projectId")); live {
		return api.liveLocaleProgress(r, actor, id)
	}
	projectID, err := normalizedNativeProjectID(r.PathValue("projectId"))
	if err != nil {
		return nil, 0, err
	}
	rows, err := api.localeProgress(r.Context(), actor, projectID)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"locales": rows}, http.StatusOK, nil
}

func (api *projectAPI) localeProgress(ctx context.Context, actor projectActor, projectID string) ([]localeProgressRow, error) {
	var exists bool
	var targetLocalesRaw json.RawMessage
	if err := api.pool.QueryRow(ctx, `
		with project as (
			select p.id, p.target_locales
			from projects p
			where p.id = $1 and p.organization_id = $2 and p.source = 'native'
				and `+formatQaProjectTeamAccessSQL(3, 4, 2)+`
		)
		select exists(select 1 from project), coalesce((select target_locales from project), '[]'::jsonb)
		`,
		projectID,
		actor.organizationID,
		actor.canReadAllTeams(),
		actor.userID,
	).Scan(&exists, &targetLocalesRaw); err != nil {
		return nil, fmt.Errorf("get native project for locale progress: %w", err)
	}
	if !exists {
		return nil, projectNotFound()
	}
	var targetLocales []string
	if err := json.Unmarshal(targetLocalesRaw, &targetLocales); err != nil {
		return nil, fmt.Errorf("decode native project target locales: %w", err)
	}

	if err := api.fillNativeSourceWordCounts(ctx, actor.organizationID, projectID); err != nil {
		return nil, err
	}
	phraseTotal, wordTotal, err := api.nativeProjectSourceTotals(ctx, actor.organizationID, projectID)
	if err != nil {
		return nil, err
	}
	statsByLocale, err := api.nativeProjectLocaleStats(ctx, actor.organizationID, projectID)
	if err != nil {
		return nil, err
	}

	rows := make([]localeProgressRow, 0, len(targetLocales))
	seen := make(map[string]bool, len(targetLocales))
	for _, locale := range targetLocales {
		seen[locale] = true
		rows = append(rows, buildLocaleProgressRow(locale, statsByLocale[locale], wordTotal, phraseTotal))
	}
	extraLocales := make([]string, 0, len(statsByLocale))
	for locale := range statsByLocale {
		if !seen[locale] {
			extraLocales = append(extraLocales, locale)
		}
	}
	sort.Strings(extraLocales)
	for _, locale := range extraLocales {
		rows = append(rows, buildLocaleProgressRow(locale, statsByLocale[locale], wordTotal, phraseTotal))
	}
	return rows, nil
}

// nativeProgressKeysSQL selects the keys that progress counts: not hidden and not markdown callout
// fences. Parameters $1 and $2 are the organization and project.
const nativeProgressKeysSQL = `k.organization_id = $1 and k.project_id = $2 and k.is_hidden = false
		  and trim(k.source_text) <> ':::' and trim(k.source_text) not like ':::callout%'`

// nativeWordCountFillBatchSize bounds each word count write.
const nativeWordCountFillBatchSize = 1000

// fillNativeSourceWordCounts stores the word count of keys that have none: new keys, and keys
// whose source text changed (a database trigger clears the count on that update). Only those
// keys' text is read, so progress no longer loads every key's source text on each request.
func (api *projectAPI) fillNativeSourceWordCounts(ctx context.Context, organizationID, projectID string) error {
	rows, err := api.pool.Query(ctx, `
		select k.id::text, k.source_text
		from project_translation_keys k
		where `+nativeProgressKeysSQL+` and k.source_word_count is null
		`, organizationID, projectID)
	if err != nil {
		return fmt.Errorf("list native keys without word counts: %w", err)
	}
	var ids, texts []string
	var counts []int
	for rows.Next() {
		var keyID, sourceText string
		if err := rows.Scan(&keyID, &sourceText); err != nil {
			rows.Close()
			return fmt.Errorf("scan native key without word count: %w", err)
		}
		ids = append(ids, keyID)
		texts = append(texts, sourceText)
		counts = append(counts, countNativeSourceWords(sourceText))
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return fmt.Errorf("list native keys without word counts: %w", err)
	}
	for start := 0; start < len(ids); start += nativeWordCountFillBatchSize {
		end := min(start+nativeWordCountFillBatchSize, len(ids))
		// The source text must still be the counted text, so a concurrent edit keeps its cleared count.
		if _, err := api.pool.Exec(ctx, `
			update project_translation_keys k
			set source_word_count = v.words
			from unnest($1::text[]::uuid[], $2::int[], $3::text[]) as v(id, words, source_text)
			where k.id = v.id and k.source_text = v.source_text and k.source_word_count is null
			`, ids[start:end], counts[start:end], texts[start:end]); err != nil {
			return fmt.Errorf("store native key word counts: %w", err)
		}
	}
	return nil
}

func (api *projectAPI) nativeProjectSourceTotals(ctx context.Context, organizationID, projectID string) (int, int, error) {
	var phraseTotal, wordTotal int
	if err := api.pool.QueryRow(ctx, `
		select count(*)::int, coalesce(sum(k.source_word_count), 0)::int
		from project_translation_keys k
		where `+nativeProgressKeysSQL, organizationID, projectID).Scan(&phraseTotal, &wordTotal); err != nil {
		return 0, 0, fmt.Errorf("total native project source words: %w", err)
	}
	return phraseTotal, wordTotal, nil
}

// nonSpaceCharPattern matches a character that Go's strings.TrimSpace would keep: anything but
// ASCII whitespace and the Unicode spaces unicode.IsSpace also counts.
const nonSpaceCharPattern = `[^\s\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]`

func (api *projectAPI) nativeProjectLocaleStats(
	ctx context.Context,
	organizationID, projectID string,
) (map[string]*localeProgressStats, error) {
	// The counted keys and their stored word counts are joined in Postgres, and the totals are
	// summed there: one row comes back per locale, not one per translation.
	rows, err := api.pool.Query(ctx, `
		with marked as (
			select t.target_locale, coalesce(k.source_word_count, 0) as words, t.updated_at,
				t.text ~ '`+nonSpaceCharPattern+`' as translated,
				t.status = 'approved' as approved
			from project_translation_keys k
			join project_translations t on t.translation_key_id = k.id
			where `+nativeProgressKeysSQL+`
			  and t.organization_id = $1 and t.project_id = $2
		)
		select target_locale,
			count(*) filter (where translated)::int,
			coalesce(sum(words) filter (where translated), 0)::int,
			count(*) filter (where approved)::int,
			coalesce(sum(words) filter (where approved), 0)::int,
			max(updated_at)
		from marked
		group by target_locale
		`, organizationID, projectID)
	if err != nil {
		return nil, fmt.Errorf("list native project translations: %w", err)
	}
	defer rows.Close()

	statsByLocale := make(map[string]*localeProgressStats)
	for rows.Next() {
		var locale string
		var lastActivityAt time.Time
		stats := &localeProgressStats{}
		if err := rows.Scan(
			&locale,
			&stats.translatedPhrases, &stats.translatedWords,
			&stats.approvedPhrases, &stats.approvedWords,
			&lastActivityAt,
		); err != nil {
			return nil, fmt.Errorf("scan native project locale stats: %w", err)
		}
		stats.lastActivityAt = &lastActivityAt
		statsByLocale[locale] = stats
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("list native project translations: %w", err)
	}
	return statsByLocale, nil
}

func buildLocaleProgressRow(locale string, stats *localeProgressStats, wordTotal, phraseTotal int) localeProgressRow {
	row := localeProgressRow{
		Locale:  locale,
		Words:   localeProgressCounts{Total: wordTotal},
		Phrases: localeProgressCounts{Total: phraseTotal},
	}
	if stats != nil {
		row.Words.Translated = stats.translatedWords
		row.Words.Approved = stats.approvedWords
		row.Phrases.Translated = stats.translatedPhrases
		row.Phrases.Approved = stats.approvedPhrases
		if stats.lastActivityAt != nil {
			formatted := stats.lastActivityAt.UTC().Format("2006-01-02T15:04:05.000Z")
			row.LastActivityAt = &formatted
		}
	}
	row.TranslationProgress = progressPercent(row.Words.Translated, wordTotal)
	row.ApprovalProgress = progressPercent(row.Words.Approved, wordTotal)
	return row
}

func progressPercent(completed, total int) int {
	if total <= 0 {
		return 0
	}
	percent := (completed*100 + total/2) / total
	if percent < 0 {
		return 0
	}
	if percent > 100 {
		return 100
	}
	return percent
}
