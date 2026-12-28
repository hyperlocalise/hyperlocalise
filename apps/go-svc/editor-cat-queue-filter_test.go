package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
	"github.com/stretchr/testify/require"
)

func TestParseEditorCatAdvancedFilter(t *testing.T) {
	empty, err := parseEditorCatAdvancedFilter("   ")
	require.NoError(t, err)
	require.Nil(t, empty)

	_, err = parseEditorCatAdvancedFilter("{")
	var catErr *editorCatError
	require.ErrorAs(t, err, &catErr)
	require.Equal(t, 400, catErr.Status)
	require.Equal(t, "invalid_project_payload", catErr.Code)

	_, err = parseEditorCatAdvancedFilter(strings.Repeat("x", 4097))
	require.ErrorAs(t, err, &catErr)
	require.Equal(t, 400, catErr.Status)

	compacted, err := parseEditorCatAdvancedFilter(`{
		"addedFrom":"2026-02-31",
		"stringType":"nope",
		"translationStatus":"done",
		"qaIssueType":"unknown",
		"visibility":"all"
	}`)
	require.NoError(t, err)
	require.Nil(t, compacted)

	mixedDates, err := parseEditorCatAdvancedFilter(`{
		"addedFrom":"2026-02-29",
		"addedTo":"2026-02-28",
		"updatedFrom":"2026-1-01",
		"updatedTo":"2100-02-29"
	}`)
	require.NoError(t, err)
	require.Equal(t, &editorCatAdvancedFilter{AddedTo: "2026-02-28"}, mixedDates)

	filter, err := parseEditorCatAdvancedFilter(`{
		"addedFrom":"2024-02-29",
		"addedTo":"2026-03-01",
		"updatedFrom":"2026-01-01",
		"updatedTo":"2026-01-31",
		"stringType":"icu",
		"translationStatus":"untranslated",
		"approvalStatus":"approved",
		"qaIssues":"with",
		"qaIssueType":"spelling",
		"comments":"without",
		"commentText":" refund ",
		"visibility":"hidden"
	}`)
	require.NoError(t, err)
	require.Equal(t, &editorCatAdvancedFilter{
		AddedFrom:         "2024-02-29",
		AddedTo:           "2026-03-01",
		UpdatedFrom:       "2026-01-01",
		UpdatedTo:         "2026-01-31",
		StringType:        "icu",
		TranslationStatus: "untranslated",
		ApprovalStatus:    "approved",
		QaIssues:          "with",
		QaIssueType:       "spelling",
		Comments:          "without",
		CommentText:       "refund",
		Visibility:        "hidden",
	}, filter)
}

func TestParseEditorCatAdvancedFilterLeavesOutLongCommentText(t *testing.T) {
	filter, err := parseEditorCatAdvancedFilter(`{"commentText":"` + strings.Repeat("ế", editorCatMaxSearchLen) + `"}`)
	require.NoError(t, err)
	require.Len(t, []rune(filter.CommentText), editorCatMaxSearchLen)

	filter, err = parseEditorCatAdvancedFilter(`{"commentText":"` + strings.Repeat("a", editorCatMaxSearchLen+1) + `"}`)
	require.NoError(t, err)
	require.Nil(t, filter)
}

func TestValidEditorCatISODate(t *testing.T) {
	cases := []struct {
		value string
		want  bool
	}{
		{"2026-01-01", true},
		{"2026-12-31", true},
		{"0000-01-01", true},
		{"9999-12-31", true},
		{"2024-02-29", true},
		{"2000-02-29", true},
		{"1600-02-29", true},
		{"2026-02-28", true},
		{"2026-04-30", true},
		{"2026-06-30", true},
		{"2026-09-30", true},
		{"2026-11-30", true},
		{"2026-01-31", true},
		{"2026-03-31", true},
		{"2026-05-31", true},
		{"2026-07-31", true},
		{"2026-08-31", true},
		{"2026-10-31", true},

		{"2026-02-29", false},
		{"1900-02-29", false},
		{"2100-02-29", false},
		{"2024-02-30", false},
		{"2026-02-31", false},
		{"2026-04-31", false},
		{"2026-06-31", false},
		{"2026-09-31", false},
		{"2026-11-31", false},
		{"2026-01-32", false},
		{"2026-00-10", false},
		{"2026-13-01", false},
		{"2026-99-01", false},
		{"2026-01-00", false},
		{"2026-01-99", false},

		{"", false},
		{"2026-1-01", false},
		{"2026-01-1", false},
		{"26-01-01", false},
		{"02026-01-01", false},
		{"2026-01-011", false},
		{" 2026-01-01", false},
		{"2026-01-01 ", false},
		{"2026/01/01", false},
		{"2026_01_01", false},
		{"20260-1-01", false},
		{"2026--01-01", false},
		{"+026-01-01", false},
		{"-026-01-01", false},
		{"2026-+1-01", false},
		{"2026-01-+1", false},
		{"2026-0a-01", false},
		{"2026-01-0a", false},
		{"20x6-01-01", false},
		{"2026-01-01T00:00:00Z", false},
		{"2026-01-01Z", false},
		{"2026-01-/1", false},
		{"2026-01-:1", false},
		{"２026-01-01", false},
		{"2026-01-0\x00", false},
		{"2026-01-0\xff", false},
	}
	for _, tc := range cases {
		require.Equalf(t, tc.want, validEditorCatISODate(tc.value), "value %q", tc.value)
	}
}

func referenceEditorCatISODate(value string) bool {
	if len(value) != 10 || value[4] != '-' || value[7] != '-' {
		return false
	}
	for i := 0; i < len(value); i++ {
		if i == 4 || i == 7 {
			continue
		}
		if value[i] < '0' || value[i] > '9' {
			return false
		}
	}
	_, err := time.Parse(time.DateOnly, value)
	return err == nil
}

func TestValidEditorCatISODateMatchesTimeParse(t *testing.T) {
	years := []int{0, 1, 4, 100, 400, 1582, 1600, 1700, 1800, 1900, 1999, 2000, 2023, 2024, 2025, 2026, 2100, 2400, 9996, 9999}
	for _, year := range years {
		for month := 0; month <= 99; month++ {
			for day := 0; day <= 99; day++ {
				value := fmt.Sprintf("%04d-%02d-%02d", year, month, day)
				require.Equalf(t, referenceEditorCatISODate(value), validEditorCatISODate(value), "value %q", value)
			}
		}
	}
}

func FuzzValidEditorCatISODate(f *testing.F) {
	for _, seed := range []string{"2024-02-29", "2026-02-29", "0000-01-01", "9999-12-31", "2026-13-01", "2026/01/01", "", "2026-01-0\xff"} {
		f.Add(seed)
	}
	f.Fuzz(func(t *testing.T, value string) {
		if got, want := validEditorCatISODate(value), referenceEditorCatISODate(value); got != want {
			t.Fatalf("validEditorCatISODate(%q) = %v, want %v", value, got, want)
		}
	})
}

func TestParseEditorCatQueueFilterQualifier(t *testing.T) {
	require.Equal(t, "spelling", parseEditorCatQueueFilterQualifier(" spelling "))
	require.Empty(t, parseEditorCatQueueFilterQualifier(""))
	require.Empty(t, parseEditorCatQueueFilterQualifier("not-a-qualifier"))
}

func TestEditorCatQueueNeedsLocale(t *testing.T) {
	require.True(t, editorCatQueueNeedsLocale(editorCatQueueQuery{queueFilter: "untranslated"}))
	require.True(t, editorCatQueueNeedsLocale(editorCatQueueQuery{queueFilter: "origin"}))
	require.False(t, editorCatQueueNeedsLocale(editorCatQueueQuery{queueFilter: "hidden"}))
	require.True(t, editorCatQueueNeedsLocale(editorCatQueueQuery{
		advancedFilter: &editorCatAdvancedFilter{TranslationStatus: "translated"},
	}))
	require.True(t, editorCatQueueNeedsLocale(editorCatQueueQuery{
		advancedFilter: &editorCatAdvancedFilter{Comments: "with"},
	}))
	require.False(t, editorCatQueueNeedsLocale(editorCatQueueQuery{
		advancedFilter: &editorCatAdvancedFilter{Visibility: "hidden"},
	}))
	// The partial statuses compare every target language, so they bind no locale.
	require.False(t, editorCatQueueNeedsLocale(editorCatQueueQuery{
		advancedFilter: &editorCatAdvancedFilter{TranslationStatus: "partially_translated", ApprovalStatus: "partially_approved"},
	}))
}

func TestAppendEditorCatQueueFilterSQL(t *testing.T) {
	where, args := appendEditorCatQueueFilterSQL("where org=$1 and project=$2", []any{"org", "proj"}, editorCatQueueQuery{
		targetLocale: "fr-FR",
		queueFilter:  "qa_issues",
		advancedFilter: &editorCatAdvancedFilter{
			AddedFrom:         "2026-01-01",
			StringType:        "plain",
			TranslationStatus: "translated",
			Visibility:        "visible",
		},
	}, 1, 2)
	// The zone comes before the dates it applies to; UTC when the request names none.
	require.Equal(t, []any{"org", "proj", "fr-FR", time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)}, args)
	require.Contains(t, where, "t.target_locale=$3")
	require.Contains(t, where, "k.created_at >= $4::timestamptz")
	require.Contains(t, where, "k.type in ('text', 'plain', 'string')")
	require.Contains(t, where, "k.is_hidden = false")

	hiddenWhere, hiddenArgs := appendEditorCatQueueFilterSQL("where org=$1", []any{"org"}, editorCatQueueQuery{
		queueFilter:    "hidden",
		advancedFilter: &editorCatAdvancedFilter{Visibility: "hidden"},
	}, 1, 2)
	require.Equal(t, []any{"org"}, hiddenArgs)
	require.Contains(t, hiddenWhere, "k.is_hidden = true")
	require.NotContains(t, hiddenWhere, "target_locale")

	originWhere, originArgs := appendEditorCatQueueFilterSQL("where org=$1 and project=$2", []any{"org", "proj"}, editorCatQueueQuery{
		targetLocale:         "fr-FR",
		queueFilter:          "origin",
		queueFilterQualifier: "machine_post_edited",
	}, 1, 2)
	require.Equal(t, []any{"org", "proj", "fr-FR", "machine_post_edited"}, originArgs)
	require.Contains(t, originWhere, "t.target_locale=$3")
	require.Contains(t, originWhere, "t.origin::text=$4")

	anyOriginWhere, anyOriginArgs := appendEditorCatQueueFilterSQL("where org=$1 and project=$2", []any{"org", "proj"}, editorCatQueueQuery{
		targetLocale: "de",
		queueFilter:  "origin",
	}, 1, 2)
	require.Equal(t, []any{"org", "proj", "de"}, anyOriginArgs)
	require.Contains(t, anyOriginWhere, "trim(t.text) != ''")
	require.NotContains(t, anyOriginWhere, "t.origin::text=")

	untranslatedWhere, _ := appendEditorCatQueueFilterSQL("", []any{"org", "proj"}, editorCatQueueQuery{
		targetLocale: "fr-FR",
		queueFilter:  "untranslated",
	}, 1, 2)
	require.Contains(t, untranslatedWhere, "k.is_hidden = false")

	advUntranslatedWhere, _ := appendEditorCatQueueFilterSQL("", []any{"org", "proj"}, editorCatQueueQuery{
		targetLocale:   "fr-FR",
		advancedFilter: &editorCatAdvancedFilter{TranslationStatus: "untranslated"},
	}, 1, 2)
	require.Contains(t, advUntranslatedWhere, "k.is_hidden = false")

	hiddenPresetUntranslated, _ := appendEditorCatQueueFilterSQL("", []any{"org", "proj"}, editorCatQueueQuery{
		targetLocale:   "fr-FR",
		queueFilter:    "hidden",
		advancedFilter: &editorCatAdvancedFilter{TranslationStatus: "untranslated"},
	}, 1, 2)
	require.Contains(t, hiddenPresetUntranslated, "k.is_hidden = true")
	require.NotContains(t, hiddenPresetUntranslated, "k.is_hidden = false")

	hiddenAdvUntranslated, _ := appendEditorCatQueueFilterSQL("", []any{"org", "proj"}, editorCatQueueQuery{
		targetLocale:   "fr-FR",
		advancedFilter: &editorCatAdvancedFilter{TranslationStatus: "untranslated", Visibility: "hidden"},
	}, 1, 2)
	require.Contains(t, hiddenAdvUntranslated, "k.is_hidden = true")
	require.NotContains(t, hiddenAdvUntranslated, "k.is_hidden = false")

	untranslatedPresetHiddenAdv, _ := appendEditorCatQueueFilterSQL("", []any{"org", "proj"}, editorCatQueueQuery{
		targetLocale:   "fr-FR",
		queueFilter:    "untranslated",
		advancedFilter: &editorCatAdvancedFilter{Visibility: "hidden"},
	}, 1, 2)
	require.Contains(t, untranslatedPresetHiddenAdv, "k.is_hidden = true")
	require.NotContains(t, untranslatedPresetHiddenAdv, "k.is_hidden = false")
}

func TestEditorCatDateBoundSQL(t *testing.T) {
	args := []any{"org"}
	require.Empty(t, editorCatDateBoundSQL("k.created_at", "", "", "Pacific/Auckland", &args))
	require.Equal(t, []any{"org"}, args)

	sql := editorCatDateBoundSQL("k.updated_at", "2026-01-01", "2026-01-31", "Pacific/Auckland", &args)
	require.Equal(t, " and k.updated_at >= $2::timestamptz and k.updated_at < $3::timestamptz", sql)
	require.Equal(t, []any{
		"org",
		time.Date(2025, 12, 31, 11, 0, 0, 0, time.UTC), // Auckland is UTC+13 in January
		time.Date(2026, 1, 31, 11, 0, 0, 0, time.UTC),
	}, args)
	require.NotContains(t, sql, "TIME ZONE", "PostgreSQL never reads the zone's name")

	utc := []any{}
	require.Equal(t, " and k.created_at < $1::timestamptz", editorCatDateBoundSQL("k.created_at", "", "2026-01-31", "", &utc))
	require.Equal(t, []any{time.Date(2026, 2, 1, 0, 0, 0, 0, time.UTC)}, utc, "no zone counts UTC days, as before")
}

func TestEditorCatDateBoundSQLAcceptsOldZoneNames(t *testing.T) {
	// Browsers still report some zones by their old names, which PostgreSQL may not know.
	oldName, currentName := []any{}, []any{}
	sql := editorCatDateBoundSQL("k.created_at", "2026-03-01", "2026-03-02", "Asia/Saigon", &oldName)
	editorCatDateBoundSQL("k.created_at", "2026-03-01", "2026-03-02", "Asia/Ho_Chi_Minh", &currentName)
	require.Equal(t, currentName, oldName)
	require.Equal(t, time.Date(2026, 2, 28, 17, 0, 0, 0, time.UTC), oldName[0])
	require.NotContains(t, sql, "Saigon")
}

func TestParseEditorCatTimeZone(t *testing.T) {
	name, location := parseEditorCatTimeZone(" Pacific/Auckland ")
	require.Equal(t, "Pacific/Auckland", name)
	require.Equal(t, "Pacific/Auckland", location.String())
	for _, value := range []string{"", "Mars/Olympus", "UTC'; drop table x", "../etc/passwd"} {
		name, location = parseEditorCatTimeZone(value)
		require.Equal(t, "UTC", name, value)
		require.Equal(t, time.UTC, location, value)
	}
}

func TestEditorCatQueueQueryCarriesTimeZone(t *testing.T) {
	values := url.Values{}
	values.Set("sourcePath", "en.json")
	values.Set("targetLocale", "fr-FR")
	values.Set("queueAdvanced", `{"updatedFrom":"2026-11-10"}`)
	values.Set("timeZone", "Pacific/Auckland")
	query, err := parseEditorCatQueueQuery(values)
	require.NoError(t, err)
	require.Equal(t, "Pacific/Auckland", query.advancedFilter.TimeZone)

	values.Del("timeZone")
	query, err = parseEditorCatQueueQuery(values)
	require.NoError(t, err)
	require.Equal(t, "UTC", query.advancedFilter.TimeZone)
}

func TestEditorCatStringTypeSQL(t *testing.T) {
	require.Empty(t, editorCatStringTypeSQL("unknown"))
	require.Equal(t, " and (k.type = 'plural' or "+editorCatICUPluralSourceSQL+")", editorCatStringTypeSQL("plural"))
	require.Equal(t, " and (k.type = 'icu' or "+editorCatICUMessageSourceSQL+")", editorCatStringTypeSQL("icu"))
	require.Contains(t, editorCatStringTypeSQL("plain"), "and not "+editorCatICUMessageSourceSQL)
	require.Equal(t, " and k.type in ('asset', 'image', 'video')", editorCatStringTypeSQL("asset"))
}

// The filter's patterns are POSIX regular expressions run by PostgreSQL. Go's RE2 reads
// these ones the same way, so this checks what each matches without a database.
func TestEditorCatICUSourcePatterns(t *testing.T) {
	pattern := func(sql string) *regexp.Regexp {
		start := strings.Index(sql, "'") + 1
		return regexp.MustCompile(`(?i)` + sql[start:len(sql)-1])
	}
	plural := pattern(editorCatICUPluralSourceSQL)
	message := pattern(editorCatICUMessageSourceSQL)

	for _, text := range []string{
		"{count, plural, one {# file} other {# files}}",
		"You have {itemCount,plural,=0{no items} other{# items}}",
		"{place, selectordinal, one {#st} other {#th}}",
		"{ cart.count , PLURAL , other {#} }",
		"{item-count, plural, one {# file} other {# files}}",
		"{$count, plural, other {#}}",
	} {
		require.True(t, plural.MatchString(text), text)
		require.True(t, message.MatchString(text), text)
	}
	for _, text := range []string{
		"{gender, select, female {She} other {They}}",
		"Paid {amount, number}",
		"Due {due, date, short}",
	} {
		require.False(t, plural.MatchString(text), text)
		require.True(t, message.MatchString(text), text)
	}
	for _, text := range []string{
		"Hello {name}",
		"{{count}} files",
		"%d files",
		"Plural forms, explained",
		"<b>Save</b>",
	} {
		require.False(t, plural.MatchString(text), text)
		require.False(t, message.MatchString(text), text)
	}
}

func TestEditorCatWholeFileDateMatches(t *testing.T) {
	day := time.Date(2026, 3, 2, 15, 0, 0, 0, time.UTC)
	require.True(t, editorCatWholeFileDateMatches(day, "", "", time.UTC))
	require.True(t, editorCatWholeFileDateMatches(day, "2026-03-02", "2026-03-02", time.UTC))
	require.False(t, editorCatWholeFileDateMatches(day, "2026-03-03", "", time.UTC))
	require.False(t, editorCatWholeFileDateMatches(day, "", "2026-03-01", time.UTC))
	require.False(t, editorCatWholeFileDateMatches(time.Time{}, "2026-03-01", "", time.UTC))
	require.False(t, editorCatWholeFileDateMatches(day, "not-a-date", "", time.UTC))
	require.True(t, editorCatWholeFileDateMatches(day, "2026-03-02", "2026-03-02", nil))

	// 15:00 UTC on 2 March is already 3 March in Auckland.
	auckland, err := time.LoadLocation("Pacific/Auckland")
	require.NoError(t, err)
	require.False(t, editorCatWholeFileDateMatches(day, "2026-03-02", "2026-03-02", auckland))
	require.True(t, editorCatWholeFileDateMatches(day, "2026-03-03", "2026-03-03", auckland))
}

func TestEditorCatWholeFileApprovalAndTranslation(t *testing.T) {
	require.True(t, editorCatWholeFileTranslationMatches(false, ""))
	require.True(t, editorCatWholeFileTranslationMatches(false, "untranslated"))
	require.False(t, editorCatWholeFileTranslationMatches(true, "untranslated"))
	require.True(t, editorCatWholeFileTranslationMatches(true, "translated"))
	require.True(t, editorCatWholeFileApprovalMatches(true, "approved", "approved"))
	require.False(t, editorCatWholeFileApprovalMatches(true, "needs_review", "approved"))
	require.True(t, editorCatWholeFileApprovalMatches(true, "needs_review", "not_approved"))
	require.False(t, editorCatWholeFileApprovalMatches(false, "", "not_approved"))
	// One variant per language: a whole file is never partly translated or approved.
	require.False(t, editorCatWholeFileTranslationMatches(true, "partially_translated"))
	require.False(t, editorCatWholeFileApprovalMatches(true, "approved", "partially_approved"))
}

func TestParseEditorCatAdvancedFilterErrorIsEditorCatFailure(t *testing.T) {
	_, err := parseEditorCatAdvancedFilter("{")
	require.True(t, errors.As(err, new(*editorCatError)))
}

func TestEditorCatAdvancedFilterSQLBranches(t *testing.T) {
	require.Empty(t, strings.Join(editorCatAdvancedFilterSQL(nil, 1, 2, 3, false, &[]any{}), ""))

	args := []any{"org", "proj", "fr"}
	sql := strings.Join(editorCatAdvancedFilterSQL(&editorCatAdvancedFilter{
		UpdatedFrom:       "2026-02-01",
		UpdatedTo:         "2026-02-28",
		StringType:        "asset",
		TranslationStatus: "partially_translated",
		ApprovalStatus:    "approved",
		QaIssues:          "with",
		QaIssueType:       "spelling",
		Comments:          "with",
		Visibility:        "hidden",
	}, 1, 2, 3, false, &args), "")
	require.Equal(t, []any{
		"org", "proj", "fr",
		time.Date(2026, 2, 1, 0, 0, 0, 0, time.UTC),
		time.Date(2026, 3, 1, 0, 0, 0, 0, time.UTC),
		"spelling",
	}, args)
	require.Contains(t, sql, "k.updated_at >= $4::timestamptz and k.updated_at < $5::timestamptz")
	require.Contains(t, sql, "k.type in ('asset', 'image', 'video')")
	require.Contains(t, sql, "exists (select 1 from project_translations t where")
	require.Contains(t, sql, "t.status='approved'")
	require.Contains(t, sql, "q.check_type=$6")
	require.Contains(t, sql, "jsonb_array_elements_text(p.target_locales)", "partly translated looks at every language")
	require.Contains(t, sql, "from project_translation_comments c")
	require.Contains(t, sql, "k.is_hidden = true")

	partial := strings.Join(editorCatAdvancedFilterSQL(&editorCatAdvancedFilter{
		ApprovalStatus: "partially_approved",
	}, 1, 2, 3, false, &[]any{"org", "proj", "fr"}), "")
	require.Contains(t, partial, "t.status = 'approved'")
	require.Contains(t, partial, "between 1 and count(*) - 1")
	require.Contains(t, partial, "plural_category_used(k.plural_category, l.locale)")
	require.NotContains(t, partial, "t.target_locale=$3", "not only the open language")

	notApproved := strings.Join(editorCatAdvancedFilterSQL(&editorCatAdvancedFilter{
		ApprovalStatus: "not_approved",
	}, 1, 2, 3, false, &[]any{"org", "proj", "fr"}), "")
	require.Contains(t, notApproved, "t.status != 'approved'")

	withoutLabels := strings.Join(editorCatAdvancedFilterSQL(&editorCatAdvancedFilter{WithoutLabels: true}, 1, 2, 0, false, &[]any{"org", "proj"}), "")
	require.Contains(t, withoutLabels, "cardinality(k.tags) = 0")
}

func TestEditorCatAdvancedFilterWithoutLabels(t *testing.T) {
	filter, err := parseEditorCatAdvancedFilter(`{"withoutLabels":true}`)
	require.NoError(t, err)
	require.Equal(t, &editorCatAdvancedFilter{WithoutLabels: true}, filter)
	filter, err = parseEditorCatAdvancedFilter(`{"withoutLabels":false}`)
	require.NoError(t, err)
	require.Nil(t, filter)
}

func TestEditorCatQueueKindAndDownloadPath(t *testing.T) {
	require.Equal(t, "all_files", editorCatQueueKind("*"))
	require.Equal(t, "office", editorCatQueueKind("brief.docx"))
	require.Equal(t, "pdf", editorCatQueueKind("docs/Handbook.PDF"))
	require.Equal(t, "whole_file", editorCatQueueKind("hero.png"))
	require.Equal(t, "document", editorCatQueueKind("guide.md"))
	require.Equal(t, "text", editorCatQueueKind("locales/en.json"))

	path := editorCatGeneratedDownloadPath("acme/prod", "proj 1", "a b.json", "pt-BR", "")
	require.Equal(t, "/api/orgs/acme%2Fprod/projects/proj%201/files/translations/download?sourcePath=a+b.json&locale=pt-BR&preview=true", path)
	require.Equal(t, path, editorCatGeneratedDownloadPath("acme/prod", "proj 1", "a b.json", "pt-BR", "main"))
	require.Equal(t,
		strings.TrimSuffix(path, "&preview=true")+"&branch=release%2F2.0&preview=true",
		editorCatGeneratedDownloadPath("acme/prod", "proj 1", "a b.json", "pt-BR", "release/2.0"))
}

func TestEditorCatAdvancedFilterTagsAndJob(t *testing.T) {
	filter, err := parseEditorCatAdvancedFilter(`{
		"includeLabelMode":"include_any",
		"includeLabelIds":["checkout","checkout","has space","release-7"],
		"excludeLabelIds":["old"],
		"jobId":" job_1 "
	}`)
	require.NoError(t, err)
	require.Equal(t, &editorCatAdvancedFilter{
		IncludeLabelMode: "include_any",
		IncludeLabelIDs:  []string{"checkout", "release-7"},
		ExcludeLabelMode: "exclude_all",
		ExcludeLabelIDs:  []string{"old"},
		JobID:            "job_1",
	}, filter)

	sql, args := appendEditorCatQueueFilterSQL("", []any{"org", "proj"}, editorCatQueueQuery{advancedFilter: filter}, 1, 2)
	require.Equal(t, []any{"org", "proj", []string{"checkout", "release-7"}, []string{"old"}, "job_1"}, args)
	require.Contains(t, sql, "k.tags && $3::text[]")
	require.Contains(t, sql, "not (k.tags @> $4::text[])")
	require.Contains(t, sql, "jk.job_id = $5 and jk.translation_key_id = k.id")
	jobOnly := &editorCatAdvancedFilter{JobID: "job_1"}
	where, _ := appendEditorCatQueueFilterSQL("", []any{"org", "proj"}, editorCatQueueQuery{advancedFilter: jobOnly}, 1, 2)
	require.Contains(t, where, "k.is_hidden = false")
	hiddenPreset, _ := appendEditorCatQueueFilterSQL("", []any{"org", "proj"}, editorCatQueueQuery{advancedFilter: jobOnly, queueFilter: "hidden"}, 1, 2)
	require.Contains(t, hiddenPreset, "k.is_hidden = true")
	require.NotContains(t, hiddenPreset, "k.is_hidden = false")
	hiddenAdvanced, _ := appendEditorCatQueueFilterSQL("", []any{"org", "proj"}, editorCatQueueQuery{
		advancedFilter: &editorCatAdvancedFilter{JobID: "job_1", Visibility: "hidden"},
	}, 1, 2)
	require.NotContains(t, hiddenAdvanced, "k.is_hidden = false")

	allOf := strings.Join(editorCatAdvancedFilterSQL(&editorCatAdvancedFilter{
		IncludeLabelIDs: []string{"a"}, IncludeLabelMode: "include_all",
		ExcludeLabelIDs: []string{"b"}, ExcludeLabelMode: "exclude_any",
	}, 1, 2, 0, false, &[]any{"org", "proj"}), "")
	require.Contains(t, allOf, "k.tags @> $3::text[]")
	require.Contains(t, allOf, "not (k.tags && $4::text[])")

	require.False(t, editorCatWholeFileMatchesAdvanced(editorCatWholeFileSubject{}, &editorCatAdvancedFilter{JobID: "job_1"}))
	require.False(t, editorCatWholeFileMatchesAdvanced(editorCatWholeFileSubject{}, &editorCatAdvancedFilter{IncludeLabelIDs: []string{"a"}}))
	require.False(t, editorCatWholeFileMatchesAdvanced(editorCatWholeFileSubject{}, &editorCatAdvancedFilter{ExcludeLabelIDs: []string{"a"}}))
}

func TestEditorCatQueueSortOptions(t *testing.T) {
	allSorts := []string{
		"file_order",
		"file_order_desc",
		"untranslated_first",
		"key_asc",
		"key_desc",
		"source_length_asc",
		"source_length_desc",
		"source_text_asc",
		"source_text_desc",
		"target_text_asc",
		"target_text_desc",
		"target_length_asc",
		"target_length_desc",
		"inline_tags_desc",
		"inline_tags_asc",
		"updated_desc",
		"updated_asc",
		"created_desc",
		"created_asc",
		"qa_issues_desc",
	}
	for _, sort := range allSorts {
		query, err := parseEditorCatQueueQuery(url.Values{
			"sourcePath":   {"lang/en.json"},
			"targetLocale": {"de-DE"},
			"queueSort":    {sort},
		})
		require.NoError(t, err, sort)
		require.Equal(t, sort, query.queueSort)
	}

	_, err := parseEditorCatQueueQuery(url.Values{
		"sourcePath":   {"lang/en.json"},
		"targetLocale": {"de-DE"},
		"queueSort":    {"unknown_sort"},
	})
	require.Error(t, err)

	checkOrder := func(sort string, includeSourcePath bool, wantContains []string, wantLocaleBound bool) {
		t.Helper()
		args := []any{"org_1", "proj_1"}
		order := editorCatQueueOrderSQL(editorCatQueueQuery{queueSort: sort, targetLocale: "de-DE", textCollation: "de-x-icu"}, includeSourcePath, &args)
		sql := order.join + ` order by ` + order.by()
		for _, fragment := range wantContains {
			require.Contains(t, sql, fragment, "sort=%s includeSourcePath=%v", sort, includeSourcePath)
		}
		if wantLocaleBound {
			require.Equal(t, []any{"org_1", "proj_1", "de-DE"}, args, "sort=%s", sort)
			require.Contains(t, sql, "$3", "sort=%s", sort)
		} else {
			require.Equal(t, []any{"org_1", "proj_1"}, args, "sort=%s", sort)
			require.NotContains(t, sql, "$3", "sort=%s", sort)
		}
	}

	checkOrder("file_order", false, []string{"k.position, k.key, k.id"}, false)
	checkOrder("file_order", true, []string{"f.source_path, k.position, k.key, k.id"}, false)
	checkOrder("file_order_desc", false, []string{"k.position desc nulls first, k.key desc, k.id desc"}, false)
	checkOrder("file_order_desc", true, []string{"f.source_path desc, k.position desc nulls first, k.key desc, k.id desc"}, false)
	checkOrder("untranslated_first", false, []string{"when k.is_hidden then 3", "coalesce(trim(st.text), '') = '' then 0", "st.target_locale=$3", "k.position, k.key, k.id"}, true)
	checkOrder("key_asc", false, []string{"lower(k.key) asc, k.key asc, k.id asc"}, false)
	checkOrder("key_desc", false, []string{"lower(k.key) desc, k.key desc, k.id desc"}, false)
	checkOrder("source_length_asc", false, []string{"char_length(k.source_text) asc, k.position, k.key, k.id"}, false)
	checkOrder("source_length_desc", true, []string{"char_length(k.source_text) desc, f.source_path, k.position, k.key, k.id"}, false)
	checkOrder("source_text_asc", false, []string{`k.source_text collate "de-x-icu" asc, k.position, k.key, k.id`}, false)
	checkOrder("source_text_desc", true, []string{`k.source_text collate "de-x-icu" desc, f.source_path, k.position`}, false)
	checkOrder("target_text_asc", false, []string{"st.target_locale=$3", `collate "de-x-icu" asc nulls last, k.position, k.key, k.id`}, true)
	checkOrder("target_text_desc", false, []string{"st.target_locale=$3", `collate "de-x-icu" desc nulls last, k.position, k.key, k.id`}, true)
	checkOrder("target_length_asc", false, []string{"char_length((case when trim(st.text)", "asc nulls last, k.position, k.key, k.id"}, true)
	checkOrder("target_length_desc", true, []string{"char_length((case when trim(st.text)", "desc nulls last, f.source_path, k.position"}, true)
	checkOrder("updated_desc", false, []string{"greatest(k.updated_at", "st.target_locale=$3", "desc, k.position, k.key, k.id"}, true)
	checkOrder("updated_asc", false, []string{"greatest(k.updated_at", "st.target_locale=$3", "asc, k.position, k.key, k.id"}, true)
	checkOrder("created_desc", false, []string{"k.created_at desc, k.position, k.key, k.id"}, false)
	checkOrder("created_asc", false, []string{"k.created_at asc, k.position, k.key, k.id"}, false)
	checkOrder("qa_issues_desc", false, []string{"select count(*) from translation_qa_findings q", "q.target_locale=$3", "desc, k.position, k.key, k.id"}, true)
}

func TestRenderEditorCatDocumentWritesStringsIntoTheSource(t *testing.T) {
	for _, filename := range []string{"guide.md", "guide.mdx"} {
		source := []byte("# Welcome\n\nRead the guide first.\n")
		entries, err := translationfileparser.NewDefaultStrategy().Parse(filename, source)
		require.NoError(t, err)
		values := map[string]string{}
		for key, text := range entries {
			if text == "Welcome" {
				values[key] = "Bienvenue"
			}
		}
		require.Len(t, values, 1, filename)

		out, err := renderEditorCatDocument(filename, source, values, "fr-FR")
		require.NoError(t, err, filename)
		// The untranslated paragraph keeps its source text.
		require.Equal(t, "# Bienvenue\n\nRead the guide first.\n", string(out), filename)
	}
}

func TestEditorCatQueueShowsRejectedStringsAsUntranslated(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	_, err := scope.Pool.Exec(t.Context(), `update projects set target_locales = '["fr","de"]'::jsonb where id = $1`, scope.ProjectID)
	require.NoError(t, err)
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	draft := mustEditorCatKey(t, scope, fileID, "draft", "Draft")
	mustEditorCatKey(t, scope, fileID, "empty", "Empty")
	rejected := mustEditorCatKey(t, scope, fileID, "rejected", "Rejected")
	mustEditorCatTranslation(t, scope, draft, "fr", "Brouillon", "draft")
	mustEditorCatTranslation(t, scope, draft, "de", "Entwurf", "draft")
	mustEditorCatTranslation(t, scope, rejected, "fr", "Rejeté", "rejected")
	mustEditorCatTranslation(t, scope, rejected, "de", "Abgelehnt", "draft")

	for name, tc := range map[string]struct {
		params url.Values
		want   []string
	}{
		"untranslated":          {url.Values{"queueFilter": {"untranslated"}}, []string{"empty", "rejected"}},
		"grouped untranslated":  {url.Values{"queueFilter": {"untranslated"}, "grouped": {"true"}}, []string{"empty", "rejected"}},
		"needs review":          {url.Values{"queueFilter": {"needs_review"}}, []string{"draft", "rejected"}},
		"advanced untranslated": {url.Values{"queueAdvanced": {`{"translationStatus":"untranslated"}`}}, []string{"empty", "rejected"}},
		"advanced translated":   {url.Values{"queueAdvanced": {`{"translationStatus":"translated"}`}}, []string{"draft"}},
		"advanced partially":    {url.Values{"queueAdvanced": {`{"translationStatus":"partially_translated"}`}}, []string{"rejected"}},
	} {
		t.Run(name, func(t *testing.T) {
			tc.params.Set("sourcePath", "a.json")
			tc.params.Set("targetLocale", "fr")
			rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?"+tc.params.Encode()), "")
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			var body struct {
				ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
			}
			require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
			keys := []string{}
			for _, segment := range body.ContentEditorQueue.Segments {
				keys = append(keys, segment.Key)
			}
			require.ElementsMatch(t, tc.want, keys)
		})
	}
}
