package main

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
)

type localeProgressCounts struct {
	Total      int `json:"total"`
	Translated int `json:"translated"`
	Approved   int `json:"approved"`
}

type localeProgressRow struct {
	Locale              string               `json:"locale"`
	TranslationProgress float64              `json:"translationProgress"`
	ApprovalProgress    float64              `json:"approvalProgress"`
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
	branch, err := parseProgressBranch(r)
	if err != nil {
		return nil, 0, err
	}
	rows, err := api.localeProgress(r.Context(), actor, projectID, branch)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"locales": rows}, http.StatusOK, nil
}

// maxProgressBranchLength matches the files list's branch limit.
const maxProgressBranchLength = 256

// parseProgressBranch reads the optional branch query parameter. Like the files list, an absent
// branch means the default branch, and a present but blank one is rejected.
func parseProgressBranch(r *http.Request) (string, error) {
	values := r.URL.Query()
	branch := strings.TrimSpace(values.Get("branch"))
	if len(branch) > maxProgressBranchLength || (values.Has("branch") && branch == "") {
		return "", invalidProjectPayload()
	}
	return nativeproject.ResolveBranchName(branch), nil
}

// localeProgress returns one row per configured target locale, in their configured order.
// Translations in locales the project no longer targets are left out.
func (api *projectAPI) localeProgress(ctx context.Context, actor projectActor, projectID, branch string) ([]localeProgressRow, error) {
	var exists bool
	var targetLocalesRaw json.RawMessage
	if err := api.pool.QueryRow(ctx, `
		with project as (
			select p.id, p.target_locales
			from projects p
			where p.id = $1 and p.organization_id = $2 and p.source = 'native'
				and `+formatProjectReadAccessSQL(3, 4, 2)+`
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
	phraseTotal, wordTotal, err := api.nativeProjectSourceTotals(ctx, actor.organizationID, projectID, branch)
	if err != nil {
		return nil, err
	}
	pluralTotals, err := api.nativeProjectTargetPluralTotals(ctx, actor.organizationID, projectID, branch, targetLocales)
	if err != nil {
		return nil, err
	}
	statsByLocale, err := api.nativeProjectLocaleStats(ctx, actor.organizationID, projectID, branch, targetLocales)
	if err != nil {
		return nil, err
	}

	rows := make([]localeProgressRow, 0, len(targetLocales))
	seen := make(map[string]bool, len(targetLocales))
	for _, locale := range targetLocales {
		if seen[locale] {
			continue
		}
		seen[locale] = true
		extra := pluralTotals[locale]
		rows = append(rows, buildLocaleProgressRow(locale, statsByLocale[locale], wordTotal+extra.words, phraseTotal+extra.phrases))
	}
	return rows, nil
}

// nativeProgressKeysSQL selects the keys that progress counts: not hidden and not markdown callout
// fences. Parameters $1 and $2 are the organization and project. It spans every branch; use
// nativeBranchProgressKeysSQL to count one branch.
const nativeProgressKeysSQL = `k.organization_id = $1 and k.project_id = $2 and k.is_hidden = false
		  and trim(k.source_text) <> ':::' and trim(k.source_text) not like ':::callout%'`

// nativeBranchProgressKeysSQL narrows nativeProgressKeysSQL to the branch in $3. Creating a branch
// copies every key and translation, so progress counted across branches would double.
const nativeBranchProgressKeysSQL = nativeProgressKeysSQL + ` and k.branch_name = $3`

// nativeTranslatedSQL is true when translation t counts as translated: it has visible text and was
// not rejected. Rejecting keeps the text, but downloads leave rejected rows out.
const nativeTranslatedSQL = `(t.status <> 'rejected' and t.text ~ '` + nonSpaceCharPattern + `')`

// nativeApprovedSQL is true when translation t counts as approved.
const nativeApprovedSQL = `(t.status = 'approved')`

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
		// Untagged: a word count alone bumps no sync version, so sync_changes logs nothing.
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

// nativeProjectSourceTotals counts the keys every target locale has. Plural forms only some
// locales use are counted per locale by nativeProjectTargetPluralTotals.
func (api *projectAPI) nativeProjectSourceTotals(ctx context.Context, organizationID, projectID, branch string) (int, int, error) {
	var phraseTotal, wordTotal int
	if err := api.pool.QueryRow(ctx, `
		select count(*)::int, coalesce(sum(k.source_word_count), 0)::int
		from project_translation_keys k
		where `+nativeBranchProgressKeysSQL+` and not k.plural_target_only`, organizationID, projectID, branch).Scan(&phraseTotal, &wordTotal); err != nil {
		return 0, 0, fmt.Errorf("total native project source words: %w", err)
	}
	return phraseTotal, wordTotal, nil
}

type progressTotals struct {
	phrases int
	words   int
}

// nativeProjectTargetPluralTotals counts, per target locale, the plural forms ingest added for
// the locales that use them, such as few and many for Polish.
func (api *projectAPI) nativeProjectTargetPluralTotals(ctx context.Context, organizationID, projectID, branch string, targetLocales []string) (map[string]progressTotals, error) {
	if len(targetLocales) == 0 {
		return nil, nil
	}
	rows, err := api.pool.Query(ctx, `
		select locale, count(*)::int, coalesce(sum(k.source_word_count), 0)::int
		from unnest($4::text[]) as locale
		join project_translation_keys k on k.plural_target_only
			and plural_category_used(k.plural_category, locale)
		where `+nativeBranchProgressKeysSQL+`
		group by locale`, organizationID, projectID, branch, targetLocales)
	if err != nil {
		return nil, fmt.Errorf("total native project plural forms: %w", err)
	}
	defer rows.Close()
	out := map[string]progressTotals{}
	for rows.Next() {
		var locale string
		var totals progressTotals
		if err := rows.Scan(&locale, &totals.phrases, &totals.words); err != nil {
			return nil, fmt.Errorf("scan native project plural forms: %w", err)
		}
		out[locale] = totals
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("total native project plural forms: %w", err)
	}
	return out, nil
}

// pluralFormAppliesSQL is true when key alias applies to the locale localeExpr: every key
// does, except a plural form ingest added for target locales, which applies only where the
// locale uses its category.
func pluralFormAppliesSQL(alias, localeExpr string) string {
	return `(not ` + alias + `.plural_target_only or plural_category_used(` + alias + `.plural_category, ` + localeExpr + `))`
}

// nonSpaceCharPattern matches a character that Go's strings.TrimSpace would keep: anything but
// ASCII whitespace and the Unicode spaces unicode.IsSpace also counts.
const nonSpaceCharPattern = `[^\s\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]`

func (api *projectAPI) nativeProjectLocaleStats(
	ctx context.Context,
	organizationID, projectID, branch string,
	targetLocales []string,
) (map[string]*localeProgressStats, error) {
	if targetLocales == nil {
		targetLocales = []string{}
	}
	// The counted keys and their stored word counts are joined in Postgres, and the totals are
	// summed there: one row comes back per locale, not one per translation.
	rows, err := api.pool.Query(ctx, `
		with marked as (
			select t.target_locale, coalesce(k.source_word_count, 0) as words, t.updated_at,
				`+nativeTranslatedSQL+` as translated,
				`+nativeApprovedSQL+` as approved
			from project_translation_keys k
			join project_translations t on t.translation_key_id = k.id
			where `+nativeBranchProgressKeysSQL+`
			  and t.organization_id = $1 and t.project_id = $2
			  and t.target_locale = any($4::text[])
			  and `+pluralFormAppliesSQL("k", "t.target_locale")+`
		)
		select target_locale,
			count(*) filter (where translated)::int,
			coalesce(sum(words) filter (where translated), 0)::int,
			count(*) filter (where approved)::int,
			coalesce(sum(words) filter (where approved), 0)::int,
			max(updated_at)
		from marked
		group by target_locale
		`, organizationID, projectID, branch, targetLocales)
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
	row.TranslationProgress, row.ApprovalProgress = wordWeightedProgress(row.Words, row.Phrases)
	return row
}

// wordWeightedProgress returns translation and approval percentages weighted by words. Strings with
// no countable words, such as a lone placeholder, carry no weight but still count as work: they are
// the basis when nothing has words, and while one is left the percentage stays below 100.
func wordWeightedProgress(words, phrases localeProgressCounts) (translation, approval float64) {
	basis := words
	if basis.Total == 0 {
		basis = phrases
	}
	translation = progressPercent(basis.Translated, basis.Total)
	if phrases.Translated < phrases.Total {
		translation = min(translation, maxPartialProgressPercent)
	}
	approval = progressPercent(basis.Approved, basis.Total)
	if phrases.Approved < phrases.Total {
		approval = min(approval, maxPartialProgressPercent)
	}
	return translation, approval
}

// progressPercentScale keeps two decimal places in progress percentages.
const progressPercentScale = 100

// minPartialProgressPercent and maxPartialProgressPercent keep partial progress off the
// endpoints: 99.995% must not read as 100%, and 0.001% must not read as 0%.
const (
	minPartialProgressPercent = 1.0 / progressPercentScale
	maxPartialProgressPercent = 100 - minPartialProgressPercent
)

// progressPercent returns completed/total as a percentage with two decimal places. Only complete
// work reads as 100 and only no work as 0, matching toProgressPercent in the web app.
func progressPercent(completed, total int) float64 {
	if total <= 0 || completed <= 0 {
		return 0
	}
	if completed >= total {
		return 100
	}
	percent := math.Round(float64(completed)/float64(total)*100*progressPercentScale) / progressPercentScale
	return min(maxPartialProgressPercent, max(minPartialProgressPercent, percent))
}
