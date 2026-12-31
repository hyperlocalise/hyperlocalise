package main

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	"golang.org/x/text/language"
)

// editorCatQueueTextCollation returns the PostgreSQL collation of the language that the queue is
// sorted by, or "" when the queue is not sorted by a text or the database has no ICU collations.
func editorCatQueueTextCollation(ctx context.Context, tx pgx.Tx, project editorCatProject, query editorCatQueueQuery) (string, error) {
	var locale string
	switch query.queueSort {
	case "source_text_asc", "source_text_desc":
		locale = project.SourceLocale
	case "target_text_asc", "target_text_desc":
		locale = query.targetLocale
	default:
		return "", nil
	}
	return alphabetCollation(ctx, tx, locale)
}

// alphabetCollation returns the PostgreSQL collation of a language, or the one for all languages
// when it has none or locale is empty. It is "" when the database has no ICU collations.
func alphabetCollation(ctx context.Context, db interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}, locale string) (string, error) {
	var collation string
	err := db.QueryRow(ctx, `
        select collname::text from pg_collation
        where collname::text = any($1::text[]) and collprovider = 'i' and collnamespace = 'pg_catalog'::regnamespace
        order by array_position($1::text[], collname::text)
        limit 1`, editorCatCollationNames(locale)).Scan(&collation)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil
	}
	return collation, err
}

// editorCatCollationNames lists the collations that fit a language, best first. PostgreSQL names
// them after ICU's locales, which spell out the script where a language has several: zh-TW is
// zh-Hant-TW there, and plain zh would sort it as Simplified Chinese. The last one, und, is the
// order for languages that have none of their own.
func editorCatCollationNames(locale string) []string {
	names := []string{}
	if tag, err := language.Parse(locale); err == nil {
		base, _ := tag.Base()
		script, _ := tag.Script()
		region, _ := tag.Region()
		withScript := base.String() + "-" + script.String()
		names = append(names, base.String()+"-"+region.String(), withScript+"-"+region.String(), withScript, base.String())
		if _, written, _ := tag.Raw(); written.String() != "Zzzz" {
			// The language names its script, as sr-Latn-RS does, so sr-RS would be another one.
			names = names[1:]
		}
	}
	names = append(names, "und")
	for i := range names {
		names[i] += "-x-icu"
	}
	return names
}

// editorCatAlphabeticalSQL is what to order by to sort textExpr by the alphabet of collation, which
// must come from editorCatQueueTextCollation. Without one, capitals still don't come before all
// other letters.
func editorCatAlphabeticalSQL(textExpr, collation string) string {
	if collation == "" {
		return `lower(` + textExpr + `)`
	}
	return textExpr + ` collate ` + pgx.Identifier{collation}.Sanitize()
}
