package main

import (
	"context"
	"strings"
	"time"
	"unicode/utf8"
)

// glossaryConceptSortedTextLength is how much of a term the order of concepts looks at, which keeps
// a cursor short enough for an address.
const glossaryConceptSortedTextLength = 100

// glossaryConceptOrder is what a page of concepts is ordered by. Concepts without a value come last
// both ways, and the id breaks a tie.
type glossaryConceptOrder struct {
	by      string
	sqlType string
	desc    bool
	// What by needs beside the concepts (alias c), with its arguments as `?`.
	join     string
	joinArgs []any
}

func (api *glossaryAPI) glossaryConceptOrder(ctx context.Context, g glossaryRecord, filters glossaryConceptPageFilters) (glossaryConceptOrder, error) {
	order := glossaryConceptOrder{desc: filters.SortDir == "desc"}
	text := func(column, locale string) error {
		collation, err := alphabetCollation(ctx, api.pool, locale)
		order.by = `nullif(` + editorCatAlphabeticalSQL(`left(`+column+`, `+itoa(glossaryConceptSortedTextLength)+`)`, collation) + `, '')`
		order.sqlType = "text"
		return err
	}
	switch filters.Sort {
	case "primary_term":
		return order, text("c.primary_term", g.SourceLocale)
	case "term":
		// The term that the table shows first in this language, if the reader may see the language.
		order.join = ` left join lateral (
			select t.term from glossary_terms t
			where t.concept_id=c.id and t.glossary_id=c.glossary_id and t.archived_at is null and t.term is not null
				and t.locale=? and (?::text[] is null or t.locale=any(?::text[]))
			order by case when t.forbidden or t.status in ('not_recommended','obsolete') then 2 when t.status='preferred' then 0 else 1 end, t.created_at, t.id
			limit 1
		) lead on true`
		order.joinArgs = []any{filters.SortLocale, g.readLocales, g.readLocales}
		return order, text("lead.term", filters.SortLocale)
	case "review_status":
		// What needs work first. A concept without a status is a draft.
		order.by, order.sqlType = `(case c.review_status when 'rejected' then 1 when 'approved' then 2 when 'superseded' then 3 else 0 end)`, "int"
	case "created_at":
		order.by, order.sqlType = "c.created_at", "timestamptz"
	default:
		order.by, order.sqlType = "c.updated_at", "timestamptz"
	}
	return order, nil
}

func (o glossaryConceptOrder) sql() string {
	direction := " asc"
	if o.desc {
		direction = " desc"
	}
	return o.by + direction + ` nulls last, c.id` + direction
}

// cursorValueSQL is what the last concept of a page is ordered by, as text for the cursor.
func (o glossaryConceptOrder) cursorValueSQL() string {
	if o.sqlType == "timestamptz" {
		return `to_char(` + o.by + ` at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`
	}
	return `(` + o.by + `)::text`
}

// after matches the concepts that come after the last one of a page, with its arguments as `?`.
func (o glossaryConceptOrder) after(cursor glossaryConceptPageCursor) (string, []any) {
	beyond := ">"
	if o.desc {
		beyond = "<"
	}
	if cursor.NoValue {
		return `(` + o.by + ` is null and c.id ` + beyond + ` ?::uuid)`, []any{cursor.ID}
	}
	value := `?::` + o.sqlType
	return `(` + o.by + ` is null or ` + o.by + ` ` + beyond + ` ` + value + ` or (` + o.by + ` = ` + value + ` and c.id ` + beyond + ` ?::uuid))`,
		[]any{cursor.SortValue, cursor.SortValue, cursor.ID}
}

// validGlossaryConceptSortValue is false for a cursor's value that the database would refuse.
func validGlossaryConceptSortValue(sort, value string) bool {
	switch sort {
	case "primary_term", "term":
		return value != "" && utf8.ValidString(value) && !strings.ContainsRune(value, 0)
	case "review_status":
		return value == "0" || value == "1" || value == "2" || value == "3"
	}
	_, err := time.Parse(time.RFC3339Nano, value)
	return err == nil
}

// numberGlossaryArgs turns every `?` of a clause into the number of its argument.
func numberGlossaryArgs(clause string, args []any, more ...any) (string, []any) {
	for _, arg := range more {
		args = append(args, arg)
		clause = strings.Replace(clause, "?", "$"+itoa(len(args)), 1)
	}
	return clause, args
}
