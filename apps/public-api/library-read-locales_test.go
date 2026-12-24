package main

import (
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

// limitedLibraries are a memory and a glossary linked to the fixture's project, each with "Kasse"
// in German and "Paiement" in French for the source text "Checkout".
type limitedLibraries struct{ memory, glossary, report string }

func (f dbFixture) limitedLibraries(t *testing.T) limitedLibraries {
	t.Helper()
	ids := limitedLibraries{uuid.NewString(), uuid.NewString(), uuid.NewString()}
	concept, org := uuid.NewString(), f.actor.OrganizationID
	f.exec(t, `INSERT INTO memories (id, organization_id, name, source, status, locale_coverage)
		VALUES ($1, $2, 'Product TM', 'native', 'active', '["en","fr","de"]')`, ids.memory, org)
	f.exec(t, `INSERT INTO project_memories (organization_id, project_id, memory_id) VALUES ($1, $2, $3)`, org, f.project, ids.memory)
	f.exec(t, `INSERT INTO memory_entries (memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text, match_score, provenance, review_status)
		VALUES ($1, 'en', 'fr', 'Checkout', 'checkout', 'Paiement', 100, 'manual', 'approved'),
			($1, 'en', 'de', 'Checkout', 'checkout', 'Kasse', 100, 'manual', 'approved')`, ids.memory)
	f.exec(t, `INSERT INTO glossaries (id, organization_id, name, source_locale, source, control_level, locale_coverage)
		VALUES ($1, $2, 'Shop terms', 'en', 'native', 'team', '["en","fr","de"]')`, ids.glossary, org)
	f.exec(t, `INSERT INTO project_glossaries (organization_id, project_id, glossary_id) VALUES ($1, $2, $3)`, org, f.project, ids.glossary)
	f.exec(t, `INSERT INTO glossary_concepts (id, glossary_id, primary_term) VALUES ($1, $2, 'Checkout')`, concept, ids.glossary)
	for locale, term := range map[string]string{"en": "Checkout", "fr": "Paiement", "de": "Kasse"} {
		f.exec(t, `INSERT INTO glossary_terms (glossary_id, concept_id, locale, term, source_term, target_term, review_status)
			VALUES ($1, $2, $3, $4, $4, $4, 'approved')`, ids.glossary, concept, locale, term)
	}
	f.exec(t, `INSERT INTO glossary_import_runs (id, organization_id, glossary_id, operation, format, mode, status, error_code, error_message)
		VALUES ($1, $2, $3, 'import', 'tbx', 'merge', 'failed', 'glossary_import_failed', 'invalid entity &Kasse;')`, ids.report, org, ids.glossary)
	f.exec(t, `INSERT INTO glossary_import_report_entries (run_id, severity, code, message) VALUES ($1, 'warning', 'duplicate', 'Kasse is already there')`, ids.report)
	return ids
}

// readsGerman reports whether the actor finds German in every route that reads the memory, and in
// every one that reads the glossary. A route that differs from the others fails the test.
func (f dbFixture) readsGerman(t *testing.T, actor principal, ids limitedLibraries) (memory, glossary bool) {
	t.Helper()
	ctx := t.Context()

	item, err := f.store.getMemory(ctx, actor, ids.memory)
	require.NoError(t, err)
	require.Subset(t, item.Locales, []string{"en", "fr"})
	entries, total, err := f.store.listMemoryEntries(ctx, actor, ids.memory, memoryEntryFilters{Limit: 20})
	require.NoError(t, err)
	require.Len(t, entries, total)
	memory = total == 2
	_, found, err := f.store.listMemoryEntries(ctx, actor, ids.memory, memoryEntryFilters{Limit: 20, Search: "Kasse", TargetLocale: "de"})
	require.NoError(t, err)
	memories, _, err := f.store.listMemories(ctx, actor, 20, 0)
	require.NoError(t, err)
	require.Len(t, memories, 1)
	file, err := f.store.exportMemoryEntries(ctx, actor, ids.memory, memoryExportQuery{Format: "csv"})
	require.NoError(t, err)
	require.Contains(t, string(file.Body), "Paiement")
	requireContains(t, memory, item.Locales, "de")
	requireContains(t, memory, memories[0].Locales, "de")
	require.Contains(t, memories[0].Locales, "en")
	requireContains(t, memory, string(file.Body), "Kasse")
	require.Equal(t, memory, found == 1)

	terms, termTotal, err := f.store.listGlossaryTerms(ctx, actor, ids.glossary, glossaryTermFilters{Limit: 20})
	require.NoError(t, err)
	require.Len(t, terms, termTotal)
	glossary = termTotal == 3
	if !glossary {
		require.Equal(t, 2, termTotal)
	}
	_, found, err = f.store.listGlossaryTerms(ctx, actor, ids.glossary, glossaryTermFilters{Limit: 20, Search: "Kasse", Locale: "de"})
	require.NoError(t, err)
	require.Equal(t, glossary, found == 1)
	single, err := f.store.getGlossary(ctx, actor, ids.glossary)
	require.NoError(t, err)
	requireContains(t, glossary, single.Locales, "de")
	require.Contains(t, single.Locales, "en")
	glossaries, _, err := f.store.listGlossaries(ctx, actor, 20, 0)
	require.NoError(t, err)
	require.Len(t, glossaries, 1)
	requireContains(t, glossary, glossaries[0].Locales, "de")
	file, err = f.store.exportGlossary(ctx, actor, ids.glossary, "csv")
	require.NoError(t, err)
	require.Contains(t, string(file.Body), "Paiement")
	requireContains(t, glossary, string(file.Body), "Kasse")
	report, err := f.store.getGlossaryImportReport(ctx, actor, ids.glossary, ids.report)
	require.NoError(t, err)
	require.Equal(t, "glossary_import_failed", *report.ErrorCode)
	// A report can quote any language of the file, so it needs every language.
	everyLanguage := single.readLocales == nil
	require.Equal(t, everyLanguage, report.ErrorMessage != nil)
	require.NotNil(t, report.Diagnostics)
	require.Equal(t, everyLanguage, len(report.Diagnostics) == 1)
	return memory, glossary
}

func requireContains(t *testing.T, want bool, container, element any) {
	t.Helper()
	if want {
		require.Contains(t, container, element)
		return
	}
	require.NotContains(t, container, element)
}

func TestLimitedOwningTeamReadsLibrariesInItsLanguages(t *testing.T) {
	type access struct{ memory, glossary bool }
	for name, test := range map[string]struct {
		role    string
		arrange func(t *testing.T, f dbFixture, person principal, ids limitedLibraries)
		want    access
	}{
		"nothing else":         {role: "translator"},
		"developer":            {role: "developer"},
		"localization manager": {role: "localization_manager", want: access{true, true}},
		"no limit": {role: "translator", want: access{true, true}, arrange: func(t *testing.T, f dbFixture, _ principal, _ limitedLibraries) {
			f.exec(t, `UPDATE projects SET owning_team_locales = '{}' WHERE id = $1`, f.project)
		}},
		"share on German": {role: "translator", want: access{true, true}, arrange: func(t *testing.T, f dbFixture, person principal, _ limitedLibraries) {
			f.exec(t, `INSERT INTO project_access_grants (organization_id, project_id, user_id, role, locales) VALUES ($1, $2, $3, 'viewer', '{de}')`,
				f.actor.OrganizationID, f.project, person.UserID)
		}},
		"share on every language": {role: "translator", want: access{true, true}, arrange: func(t *testing.T, f dbFixture, person principal, _ limitedLibraries) {
			f.exec(t, `INSERT INTO project_access_grants (organization_id, project_id, user_id, role, locales) VALUES ($1, $2, $3, 'viewer', '{}')`,
				f.actor.OrganizationID, f.project, person.UserID)
		}},
		"share for someone else": {role: "translator", arrange: func(t *testing.T, f dbFixture, _ principal, _ limitedLibraries) {
			f.exec(t, `INSERT INTO project_access_grants (organization_id, project_id, user_id, role, locales) VALUES ($1, $2, $3, 'viewer', '{}')`,
				f.actor.OrganizationID, f.project, f.member(t, "translator").UserID)
		}},
		"team of the glossary": {role: "translator", want: access{false, true}, arrange: func(t *testing.T, f dbFixture, person principal, ids limitedLibraries) {
			team := uuid.NewString()
			f.exec(t, `INSERT INTO teams (id, organization_id, slug, name) VALUES ($1, $2, 'terms', 'Terms')`, team, f.actor.OrganizationID)
			f.exec(t, `INSERT INTO team_memberships (team_id, user_id, role) VALUES ($1, $2, 'member')`, team, person.UserID)
			f.exec(t, `UPDATE glossaries SET team_id = $2 WHERE id = $1`, ids.glossary, team)
		}},
		"open to the workspace": {role: "translator", want: access{true, true}, arrange: func(t *testing.T, f dbFixture, _ principal, ids limitedLibraries) {
			f.exec(t, `DELETE FROM project_memories WHERE memory_id = $1`, ids.memory)
			f.exec(t, `UPDATE glossaries SET control_level = 'org' WHERE id = $1`, ids.glossary)
		}},
		"second project": {role: "translator", want: access{true, true}, arrange: func(t *testing.T, f dbFixture, _ principal, ids limitedLibraries) {
			second := "project_" + uuid.NewString()[:8]
			f.exec(t, `INSERT INTO projects (id, organization_id, name, identifier, source, owning_team_locales) VALUES ($1, $2, 'Second', 'SECOND01', 'native', '{de}')`,
				second, f.actor.OrganizationID)
			f.exec(t, `INSERT INTO project_memories (organization_id, project_id, memory_id) VALUES ($1, $2, $3)`, f.actor.OrganizationID, second, ids.memory)
			f.exec(t, `INSERT INTO project_glossaries (organization_id, project_id, glossary_id) VALUES ($1, $2, $3)`, f.actor.OrganizationID, second, ids.glossary)
		}},
	} {
		t.Run(name, func(t *testing.T) {
			f := newDBFixture(t)
			ids := f.limitedLibraries(t)
			person := f.member(t, test.role)
			f.joinDefaultTeam(t, person.UserID)
			f.exec(t, `UPDATE projects SET owning_team_locales = '{fr}' WHERE id = $1`, f.project)
			if test.arrange != nil {
				test.arrange(t, f, person, ids)
			}
			memory, glossary := f.readsGerman(t, person, ids)
			require.Equal(t, test.want, access{memory, glossary})
		})
	}
}
