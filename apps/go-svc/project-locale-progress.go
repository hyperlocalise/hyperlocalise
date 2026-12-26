package main

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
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

	source, pluralTotals, statsByLocale, err := api.nativeProjectProgress(ctx, actor.organizationID, projectID, branch, targetLocales)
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
		rows = append(rows, buildLocaleProgressRow(locale, statsByLocale[locale], source.words+extra.words, source.phrases+extra.phrases))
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

// nativeProgressSaveTimeout bounds saving one project's word counts and progress after its request answered.
const nativeProgressSaveTimeout = 5 * time.Minute

// nativeWordCount is a key's word count that is not stored yet.
type nativeWordCount struct {
	keyID pgtype.UUID
	// text is what was counted.
	text   string
	words  int
	branch string
}

// nativeWordCountSQL is key k's word count: the stored one, or the one counted for this request.
// It reads the join from nativeWordCountJoinSQL.
const nativeWordCountSQL = `coalesce(k.source_word_count, counted.words, 0)`

// nativeWordCountJoinSQL joins the counts of a branch's keys that are not stored yet to keys k,
// and appends them to args.
func nativeWordCountJoinSQL(pending []nativeWordCount, branch string, args []any) (string, []any) {
	ids := make([]pgtype.UUID, 0, len(pending))
	words := make([]int, 0, len(pending))
	for _, count := range pending {
		if count.branch == branch {
			ids = append(ids, count.keyID)
			words = append(words, count.words)
		}
	}
	args = append(args, ids, words)
	return fmt.Sprintf(` left join unnest($%d::uuid[], $%d::int[]) as counted(id, words) on counted.id = k.id`,
		len(args)-1, len(args)), args
}

// fillNativeSourceWordCounts counts the words of a scope's keys that have no stored count: new keys, and
// keys whose source text changed (a database trigger clears the count on that update). Only those
// keys' text is read, so progress does not load every key's source text on each request.
//
// Up to one batch is stored here. Storing more takes far longer than counting, about 20 seconds
// for 100,000 keys because each write updates the key's search index too, so those counts are
// returned, and so are the counts of keys that an import is changing now. The caller answers from
// them and then calls startProgressSave.
func (api *projectAPI) fillNativeSourceWordCounts(ctx context.Context, organizationID, projectID string, scope progressScope) ([]nativeWordCount, error) {
	pending, err := countMissingNativeSourceWords(ctx, api.pool, organizationID, projectID, scope)
	if err != nil || len(pending) > nativeWordCountFillBatchSize {
		return pending, err
	}
	return api.saveNativeWordCounts(ctx, pending)
}

// countMissingNativeSourceWords counts the words of a scope's keys that have no stored count, and
// stores nothing.
func countMissingNativeSourceWords(ctx context.Context, q dictionaryDB, organizationID, projectID string, scope progressScope) ([]nativeWordCount, error) {
	args := &progressArgs{values: []any{organizationID, projectID}}
	rows, err := q.Query(ctx, `
		select k.id, k.source_text, k.branch_name
		from project_translation_keys k
		where `+nativeProgressKeysSQL+` and k.source_word_count is null`+scope.sourceSQL(args), args.values...)
	if err != nil {
		return nil, fmt.Errorf("list native keys without word counts: %w", err)
	}
	defer rows.Close()
	var counted []nativeWordCount
	for rows.Next() {
		var count nativeWordCount
		if err := rows.Scan(&count.keyID, &count.text, &count.branch); err != nil {
			return nil, fmt.Errorf("scan native key without word count: %w", err)
		}
		count.words = countNativeSourceWords(count.text)
		counted = append(counted, count)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("list native keys without word counts: %w", err)
	}
	return counted, nil
}

// saveNativeWordCounts stores counts and returns those it did not store. It never waits for a key
// that another transaction holds: an import or a branch merge holds its keys until it ends, and the
// file list would wait as long.
func (api *projectAPI) saveNativeWordCounts(ctx context.Context, counted []nativeWordCount) ([]nativeWordCount, error) {
	var unsaved []nativeWordCount
	for batch := range slices.Chunk(counted, nativeWordCountFillBatchSize) {
		ids := make([]pgtype.UUID, len(batch))
		words := make([]int, len(batch))
		texts := make([]string, len(batch))
		for i, count := range batch {
			ids[i], words[i], texts[i] = count.keyID, count.words, count.text
		}
		// The source text must still be the counted text, so a concurrent edit keeps its cleared count.
		// Untagged: a word count alone bumps no sync version, so sync_changes logs nothing.
		rows, err := api.pool.Query(ctx, `
			with free as (
				select k.id, v.words
				from project_translation_keys k
				join unnest($1::uuid[], $2::int[], $3::text[]) as v(id, words, source_text) on v.id = k.id
				where k.source_text = v.source_text and k.source_word_count is null
				for no key update of k skip locked
			)
			update project_translation_keys k
			set source_word_count = free.words
			from free
			where k.id = free.id
			returning k.id
			`, ids, words, texts)
		if err != nil {
			return nil, fmt.Errorf("store native key word counts: %w", err)
		}
		saved, err := pgx.CollectRows(rows, pgx.RowTo[pgtype.UUID])
		if err != nil {
			return nil, fmt.Errorf("store native key word counts: %w", err)
		}
		if len(saved) == len(batch) {
			continue
		}
		isSaved := make(map[pgtype.UUID]bool, len(saved))
		for _, id := range saved {
			isSaved[id] = true
		}
		for _, count := range batch {
			if !isSaved[count.keyID] {
				unsaved = append(unsaved, count)
			}
		}
	}
	return unsaved, nil
}

type progressTotals struct {
	phrases int
	words   int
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

// nativeProjectProgress adds up a branch: the source strings every locale has, the plural forms only
// some of the locales use, such as few and many for Polish, and what each locale has finished.
func (api *projectAPI) nativeProjectProgress(ctx context.Context, organizationID, projectID, branch string, targetLocales []string) (
	source progressTotals, pluralTotals map[string]progressTotals, statsByLocale map[string]*localeProgressStats, err error,
) {
	pluralTotals = map[string]progressTotals{}
	statsByLocale = map[string]*localeProgressStats{}
	err = api.readProgress(ctx, organizationID, projectID, branch, targetLocales,
		func(counts string, args *progressArgs) string {
			return `
		select target_locale, plural_category,
			case when plural_category <> '' then array(
				select distinct locale from unnest(` + args.add(targetLocales) + `::text[]) as locale
				where plural_category_used(plural_category, locale)) end,
			sum(phrases)::int, sum(words)::int,
			sum(translated_phrases)::int, sum(translated_words)::int,
			sum(approved_phrases)::int, sum(approved_words)::int, max(last_activity_at)
		from (` + counts + `
		) counts
		group by target_locale, plural_category`
		},
		func(rows pgx.Rows) error {
			var locale, category string
			var pluralLocales []string
			var totals progressTotals
			stats := &localeProgressStats{}
			if err := rows.Scan(&locale, &category, &pluralLocales, &totals.phrases, &totals.words,
				&stats.translatedPhrases, &stats.translatedWords,
				&stats.approvedPhrases, &stats.approvedWords, &stats.lastActivityAt); err != nil {
				return err
			}
			switch {
			case locale != "":
				statsByLocale[locale] = stats
			case category == "":
				source = totals
			default:
				for _, locale := range pluralLocales {
					extra := pluralTotals[locale]
					pluralTotals[locale] = progressTotals{phrases: extra.phrases + totals.phrases, words: extra.words + totals.words}
				}
			}
			return nil
		})
	return source, pluralTotals, statsByLocale, err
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
