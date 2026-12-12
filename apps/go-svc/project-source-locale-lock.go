package main

import (
	"context"
	"net/http"
)

// projectHasContentSQL is a boolean expression that is true once the project
// referenced by projectIDExpr holds strings, translations or source files.
// Changing the source locale after that would silently relabel existing
// source text, translations, TM pairs and MT/QA source language (HL-1167).
func projectHasContentSQL(projectIDExpr string) string {
	return `(
		exists(select 1 from project_translation_keys k where k.project_id = ` + projectIDExpr + `)
		or exists(select 1 from project_translations t where t.project_id = ` + projectIDExpr + `)
		or exists(select 1 from repository_source_files rsf where rsf.project_id = ` + projectIDExpr + `)
		or exists(select 1 from stored_files sf where sf.project_id = ` + projectIDExpr + ` and sf.role = 'source')
	)`
}

func projectSourceLocaleLocked() error {
	return projectFailure(http.StatusConflict, "source_locale_locked",
		"The source locale cannot change once the project has strings, translations or source files")
}

func projectHasContent(ctx context.Context, db dictionaryDB, projectID string) (bool, error) {
	var hasContent bool
	err := db.QueryRow(ctx, `select `+projectHasContentSQL("$1"), projectID).Scan(&hasContent)
	return hasContent, err
}

// sameCanonicalLocale reports whether two locale codes name the same locale
// once canonicalised, so a PATCH that resends the saved source locale passes.
func sameCanonicalLocale(a, b string) bool {
	if canonicalA, ok := parseCanonicalLocale(a); ok {
		a = canonicalA
	}
	if canonicalB, ok := parseCanonicalLocale(b); ok {
		b = canonicalB
	}
	return a == b
}
