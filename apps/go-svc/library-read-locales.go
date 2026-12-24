package main

import (
	"context"
	"slices"
)

// Someone who reaches a memory or glossary only through linked projects that they read in some
// languages reads its source language and those languages. Two things limit a project to some
// languages: a project access grant, and the project's limit on its owning team. Everyone else who
// can open the library reads every language: admins and localization managers, the glossary's team,
// anyone who reads a linked project in every language, and all members for a library open to the
// workspace.
//
// Keep in step with apps/public-api/library-read-locales.go and
// apps/hyperlocalise-web/src/api/auth/team-access.ts.

// linkedProjectTeamSQL is true when the user is in the team that owns a linked project p.
func linkedProjectTeamSQL(org, user int) string {
	o, u := itoa(org), itoa(user)
	return `exists(select 1 from team_memberships ptm join teams pt on pt.id=ptm.team_id where ptm.user_id=$` + u +
		` and pt.organization_id=$` + o + ` and (pt.id=p.team_id or (p.team_id is null and pt.slug='default')))`
}

// linkedProjectAccessSQL is true when the user reads a linked project p in any language.
func linkedProjectAccessSQL(org, user int) string {
	return `(` + linkedProjectTeamSQL(org, user) + ` or ` + projectGrantAccessSQL("p.id", "$"+itoa(user), "$"+itoa(org)) + `)`
}

// linkedProjectLocaleSQL is true when the user reads a linked project p in a language, given as a
// SQL expression.
func linkedProjectLocaleSQL(org, user int, locale string) string {
	return `((` + linkedProjectTeamSQL(org, user) + ` and (cardinality(p.owning_team_locales)=0 or ` + locale + `=any(p.owning_team_locales)))` +
		` or ` + projectGrantLocaleAccessSQL("p.id", "$"+itoa(user), "$"+itoa(org), locale) + `)`
}

// linkedProjectAllLocalesSQL is true when the user reads a linked project p in every language.
func linkedProjectAllLocalesSQL(org, user int) string {
	return `((` + linkedProjectTeamSQL(org, user) + ` and cardinality(p.owning_team_locales)=0)` +
		` or ` + projectGrantAllLocalesAccessSQL("p.id", "$"+itoa(user), "$"+itoa(org)) + `)`
}

// linkedProjectReadLocalesSQL lists, in rows, the languages the user reads a linked project p in,
// when linkedProjectAllLocalesSQL is false.
func linkedProjectReadLocalesSQL(org, user int) string {
	o, u := "$"+itoa(org), "$"+itoa(user)
	return `select unnest(p.owning_team_locales) as locale where ` + linkedProjectTeamSQL(org, user) + `
      union all
      select granted.locale from project_access_grants linked cross join unnest(linked.locales) granted(locale)
      where linked.project_id=p.id and linked.organization_id=` + o + `
        and ` + projectGrantLocaleAccessSQL("p.id", u, o, "granted.locale")
}

// memoryEntryReadPredicate is true for the entries (aliased entry) of a memory the user can open
// that are in a language they may read. Parameters are as for memoryAccessPredicate.
func memoryEntryReadPredicate(alias, entry string, org, user, manager int) string {
	return `(` + memoryAccessPredicateFor(alias, org, user, manager, linkedProjectLocaleSQL(org, user, entry+".target_locale")) + `)`
}

// glossaryTermReadPredicate is memoryEntryReadPredicate for a glossary's terms (aliased term).
func glossaryTermReadPredicate(alias, term string, org, user, manager int) string {
	return `(` + term + `.locale=` + alias + `.source_locale or (` + glossaryAccessPredicateFor(alias, org, user, manager,
		linkedProjectLocaleSQL(org, user, term+".locale")) + `))`
}

// memoryReadLocales returns the target languages the actor may read in each of the memories they
// can open. A memory it leaves out is open in every language.
func memoryReadLocales(ctx context.Context, db dictionaryDB, actor memoryActor, ids []string) (map[string][]string, error) {
	if actor.orgWideAccess() {
		return nil, nil
	}
	return libraryReadLocales(ctx, db, "memories", "project_memories", "memory_id",
		memoryAccessPredicateFor("lib", 1, 2, 3, linkedProjectAllLocalesSQL(1, 2)),
		actor.organizationID, actor.userID, ids)
}

// glossaryReadLocales is memoryReadLocales for glossaries, without their source language.
func glossaryReadLocales(ctx context.Context, db dictionaryDB, actor glossaryActor, ids []string) (map[string][]string, error) {
	if actor.orgWideAccess() {
		return nil, nil
	}
	return libraryReadLocales(ctx, db, "glossaries", "project_glossaries", "glossary_id",
		glossaryAccessPredicateFor("lib", 1, 2, 3, linkedProjectAllLocalesSQL(1, 2)),
		actor.organizationID, actor.userID, ids)
}

// libraryReadLocales lists the languages of each library (aliased lib) that the user reads through
// its linked projects, for the libraries fullAccessSQL does not open in every language.
func libraryReadLocales(ctx context.Context, db dictionaryDB, table, linkTable, linkColumn, fullAccessSQL, organizationID, userID string, ids []string) (map[string][]string, error) {
	limits := map[string][]string{}
	if len(ids) == 0 {
		return limits, nil
	}
	rows, err := db.Query(ctx, `select lib.id::text, coalesce((
    select array_agg(distinct readable.locale order by readable.locale)
    from `+linkTable+` link
    join projects p on p.id=link.project_id and p.organization_id=$1
    cross join lateral (
      `+linkedProjectReadLocalesSQL(1, 2)+`
    ) readable
    where link.`+linkColumn+`=lib.id and link.organization_id=$1), '{}'::text[])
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
