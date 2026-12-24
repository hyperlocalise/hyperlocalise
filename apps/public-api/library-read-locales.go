package main

import (
	"context"
	"fmt"
	"maps"
	"slices"
)

// A key whose owner reaches a glossary or memory only through teams that their projects limit to
// some languages (projects.owning_team_locales) reads its source language and those languages, plus
// the languages of their project access grants on its projects. Everyone else who can open it
// reads every language: admins and localization managers, the glossary's team, people who read one
// of its projects in every language, and all members for a library open to the workspace. Grants
// alone do not open a library here (project-grants.go).
//
// Keep in step with apps/go-svc/library-read-locales.go and
// apps/hyperlocalise-web/src/api/auth/team-access.ts.

// projectAllLocalesPredicate is true when the person reads the project aliased p in every
// language. It expects $1 organization and $2 user.
const projectAllLocalesPredicate = `(
	(` + projectTeamMemberPredicate + ` AND cardinality(p.owning_team_locales) = 0)
	OR (` + projectGrantPredicate + ` AND EXISTS (
		SELECT 1 FROM json_array_elements(` + projectGrantsJSON + `) entry WHERE json_array_length(entry->'locales') = 0
	))
)`

// libraryReadLocales lists, for each library in ids that the person does not read in every
// language, the languages they read through its projects. table is glossaries or memories, aliased
// lib in the query, and openPredicate is what opens it in every language besides its projects.
func (s *postgresStore) libraryReadLocales(ctx context.Context, actor principal, table, linkTable, linkColumn, openPredicate string, ids []string) (map[string][]string, error) {
	limits := map[string][]string{}
	if len(ids) == 0 {
		return limits, nil
	}
	linked := `FROM ` + linkTable + ` link JOIN projects p ON p.id = link.project_id AND p.organization_id = $1`
	rows, err := s.pool.Query(ctx, `SELECT lib.id::text, coalesce((
			SELECT array_agg(DISTINCT readable.locale ORDER BY readable.locale) `+linked+`
			CROSS JOIN LATERAL (
				SELECT unnest(p.owning_team_locales) AS locale WHERE `+projectTeamMemberPredicate+`
				UNION ALL
				SELECT json_array_elements_text(entry->'locales')
				FROM json_array_elements(`+projectGrantsJSON+`) entry WHERE `+projectGrantPredicate+`
			) readable
			WHERE link.`+linkColumn+` = lib.id AND link.organization_id = $1
		), '{}'::text[])
		FROM `+table+` lib
		WHERE lib.id = ANY($3::uuid[]) AND NOT (
			`+workspaceOperatorPredicate(actor)+`
			OR `+openPredicate+`
			OR EXISTS (
				SELECT 1 `+linked+`
				WHERE link.`+linkColumn+` = lib.id AND link.organization_id = $1 AND `+projectAllLocalesPredicate+`
			)
		)`, actor.OrganizationID, actor.UserID, ids)
	if err != nil {
		return nil, fmt.Errorf("load readable languages: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var id string
		locales := []string{}
		if err := rows.Scan(&id, &locales); err != nil {
			return nil, fmt.Errorf("load readable languages: %w", err)
		}
		limits[id] = locales
	}
	return limits, rows.Err()
}

// limitGlossaries sets readLocales on the glossaries the person reads in some languages only, and
// leaves the other languages out of their locales.
func (s *postgresStore) limitGlossaries(ctx context.Context, actor principal, items []glossary) error {
	ids := make([]string, len(items))
	for i := range items {
		ids[i] = items[i].ID
	}
	limits, err := s.libraryReadLocales(ctx, actor, "glossaries", "project_glossaries", "glossary_id", `lib.control_level = 'org'
			OR EXISTS (
				SELECT 1 FROM team_memberships gtm JOIN teams gt ON gt.id = gtm.team_id
				WHERE gtm.user_id = $2 AND gt.organization_id = $1 AND gt.id = lib.team_id
			)`, ids)
	if err != nil {
		return err
	}
	for i := range items {
		if locales, limited := limits[items[i].ID]; limited {
			items[i].readLocales = append([]string{items[i].SourceLocale}, locales...)
			items[i].Locales = keepLocales(items[i].Locales, items[i].readLocales)
		}
	}
	return nil
}

// limitMemories is limitGlossaries for memories. Only their target languages are limited, so
// locales also keeps the source languages of the entries the person reads.
func (s *postgresStore) limitMemories(ctx context.Context, actor principal, items []translationMemory) error {
	ids := make([]string, len(items))
	for i := range items {
		ids[i] = items[i].ID
	}
	limits, err := s.libraryReadLocales(ctx, actor, "memories", "project_memories", "memory_id", `NOT EXISTS (
				SELECT 1 FROM project_memories pm0 WHERE pm0.memory_id = lib.id AND pm0.organization_id = $1
			)`, ids)
	if err != nil {
		return err
	}
	if len(limits) == 0 {
		return nil
	}
	rows, err := s.pool.Query(ctx, `SELECT DISTINCT memory_id::text, source_locale, target_locale
		FROM memory_entries WHERE memory_id = ANY($1::uuid[])`, slices.Collect(maps.Keys(limits)))
	if err != nil {
		return fmt.Errorf("load memory source languages: %w", err)
	}
	defer rows.Close()
	sources := map[string][]string{}
	for rows.Next() {
		var id, source, target string
		if err := rows.Scan(&id, &source, &target); err != nil {
			return fmt.Errorf("load memory source languages: %w", err)
		}
		if slices.Contains(limits[id], target) {
			sources[id] = append(sources[id], source)
		}
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("load memory source languages: %w", err)
	}
	for i := range items {
		if locales, limited := limits[items[i].ID]; limited {
			items[i].readLocales = locales
			items[i].Locales = keepLocales(items[i].Locales, slices.Concat(locales, sources[items[i].ID]))
		}
	}
	return nil
}

func keepLocales(locales, readable []string) []string {
	return slices.DeleteFunc(locales, func(locale string) bool { return !slices.Contains(readable, locale) })
}
