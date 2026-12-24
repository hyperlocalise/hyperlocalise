package main

import (
	"context"
	"slices"
)

// Someone who reaches a memory or glossary only through project access grants limited to some
// languages reads its source language and those languages. Everyone else who can open it reads
// every language: admins and localization managers, the team of the glossary or of a linked
// project, a grant on every language, and all members for a library open to the workspace.

// memoryEntryReadPredicate is true for the entries (aliased entry) of a memory the user can open
// that are in a language they may read. Parameters are as for memoryAccessPredicate.
func memoryEntryReadPredicate(alias, entry string, org, user, manager int) string {
	return `(` + memoryAccessPredicateFor(alias, org, user, manager,
		projectGrantLocaleAccessSQL("p.id", "$"+itoa(user), "$"+itoa(org), entry+".target_locale")) + `)`
}

// glossaryTermReadPredicate is memoryEntryReadPredicate for a glossary's terms (aliased term).
func glossaryTermReadPredicate(alias, term string, org, user, manager int) string {
	return `(` + term + `.locale=` + alias + `.source_locale or (` + glossaryAccessPredicateFor(alias, org, user, manager,
		projectGrantLocaleAccessSQL("p.id", "$"+itoa(user), "$"+itoa(org), term+".locale")) + `))`
}

// memoryReadLocales returns the target languages the actor may read in each of the memories they
// can open. A memory it leaves out is open in every language.
func memoryReadLocales(ctx context.Context, db dictionaryDB, actor memoryActor, ids []string) (map[string][]string, error) {
	if actor.orgWideAccess() {
		return nil, nil
	}
	return libraryReadLocales(ctx, db, "memories", "project_memories", "memory_id",
		memoryAccessPredicateFor("lib", 1, 2, 3, projectGrantAllLocalesAccessSQL("p.id", "$2", "$1")),
		actor.organizationID, actor.userID, ids)
}

// glossaryReadLocales is memoryReadLocales for glossaries, without their source language.
func glossaryReadLocales(ctx context.Context, db dictionaryDB, actor glossaryActor, ids []string) (map[string][]string, error) {
	if actor.orgWideAccess() {
		return nil, nil
	}
	return libraryReadLocales(ctx, db, "glossaries", "project_glossaries", "glossary_id",
		glossaryAccessPredicateFor("lib", 1, 2, 3, projectGrantAllLocalesAccessSQL("p.id", "$2", "$1")),
		actor.organizationID, actor.userID, ids)
}

// libraryReadLocales lists the grant languages of each library (aliased lib) that fullAccessSQL
// does not open in every language.
func libraryReadLocales(ctx context.Context, db dictionaryDB, table, linkTable, linkColumn, fullAccessSQL, organizationID, userID string, ids []string) (map[string][]string, error) {
	limits := map[string][]string{}
	if len(ids) == 0 {
		return limits, nil
	}
	rows, err := db.Query(ctx, `select lib.id::text, coalesce((
    select array_agg(distinct granted.locale order by granted.locale)
    from `+linkTable+` link
    join project_access_grants linked on linked.project_id=link.project_id and linked.organization_id=$1
    cross join unnest(linked.locales) granted(locale)
    where link.`+linkColumn+`=lib.id and link.organization_id=$1
      and `+projectGrantLocaleAccessSQL("link.project_id", "$2", "$1", "granted.locale")+`), '{}'::text[])
from `+table+` lib where lib.id=any($4::uuid[]) and not (`+fullAccessSQL+`)`, organizationID, userID, false, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var id string
		locales := []string{}
		if err := rows.Scan(&id, &locales); err != nil {
			return nil, err
		}
		limits[id] = locales
	}
	return limits, rows.Err()
}

// limitTo holds the glossary to its source language and locales, and leaves the other languages
// out of the lists it shows.
func (g *glossaryRecord) limitTo(locales []string) {
	g.readLocales = append([]string{g.SourceLocale}, locales...)
	unreadable := func(locale string) bool { return !g.canRead(locale) }
	g.LocaleCoverage = slices.DeleteFunc(g.LocaleCoverage, unreadable)
	g.RequiredLocales = slices.DeleteFunc(g.RequiredLocales, unreadable)
	g.Languages = glossaryLanguages(*g)
}

// canRead reports whether the reader may see the glossary's terms in a language.
func (g glossaryRecord) canRead(locale string) bool {
	return g.readLocales == nil || slices.Contains(g.readLocales, locale)
}

// glossaryLanguagesLimited refuses a stored file that holds every language of the glossary.
func glossaryLanguagesLimited() error {
	return glossaryFailure(403, "glossary_language_forbidden", "This file can hold languages that are not shared with you")
}
