package main

import (
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/authz"
	editor_export "github.com/hyperlocalise/hyperlocalise/internal/i18n/editor-export"
	"github.com/stretchr/testify/require"
)

func TestBuildProjectGrantScopeKeepsTheLowerOfGrantAndWorkspaceRole(t *testing.T) {
	frenchReviewer := []projectGrantEntry{{Role: "reviewer", Locales: []string{"fr"}}}

	reviewer := buildProjectGrantScope("reviewer", frenchReviewer)
	require.True(t, reviewer.allowsLocale(projectGrantApprove, "fr"))
	require.False(t, reviewer.allowsLocale(projectGrantEdit, "de"))
	require.False(t, reviewer.allowsAllLocales(projectGrantRead))

	// A translator in the workspace never approves, whatever the grant says.
	translator := buildProjectGrantScope("translator", frenchReviewer)
	require.True(t, translator.allowsLocale(projectGrantEdit, "fr"))
	require.False(t, translator.allowsAny(projectGrantApprove))

	// A viewer grant reads but never writes; no languages means all of them.
	viewer := buildProjectGrantScope("translator", []projectGrantEntry{{Role: "viewer"}})
	require.True(t, viewer.allowsAllLocales(projectGrantRead))
	require.False(t, viewer.allowsAny(projectGrantEdit))

	// A role with no project rights reads nothing through a grant.
	require.False(t, buildProjectGrantScope("vendor", frenchReviewer).allowsAny(projectGrantRead))
}

func TestPersonShareOpensTheProjectInItsLanguagesOnly(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	f.joinDefaultTeam(t, f.actor.UserID)
	item := f.createString(t, "", "home.title", "Welcome", nil)
	_, err := f.store.putTranslation(ctx, f.actor, f.project, item.ID, "de", translationWrite{Text: "Willkommen", Status: "approved"})
	require.NoError(t, err)

	translator := f.member(t, "translator")
	translator.Permissions = authz.EffectivePermissions([]string{"files:read", "files:write"}, "translator")
	_, err = f.store.getProject(ctx, translator, f.project)
	require.ErrorIs(t, err, errResourceNotFound)
	_, _, err = f.store.listStrings(ctx, translator, f.project, stringFilters{Limit: 20})
	require.ErrorIs(t, err, errProjectNotFound)

	grantID := uuid.NewString()
	f.exec(t, `INSERT INTO project_access_grants (id, organization_id, project_id, user_id, role, locales)
		VALUES ($1, $2, $3, $4, 'translator', '{fr}')`, grantID, f.actor.OrganizationID, f.project, translator.UserID)

	projects, total, err := f.store.listProjects(ctx, translator, 20, 0)
	require.NoError(t, err)
	require.Equal(t, 1, total)
	require.Equal(t, f.project, projects[0].ID)
	_, err = f.store.getProject(ctx, translator, f.project)
	require.NoError(t, err)

	locales, err := f.store.getProjectLocales(ctx, translator, f.project)
	require.NoError(t, err)
	require.Len(t, locales.Locales, 1)
	require.Equal(t, "fr", locales.Locales[0].Locale)

	strings, _, err := f.store.listStrings(ctx, translator, f.project, stringFilters{Limit: 20})
	require.NoError(t, err)
	require.Len(t, strings, 1)

	// German is not theirs: not in lists, and not readable or writable by name.
	translations, total, err := f.store.listTranslations(ctx, translator, f.project, translationFilters{Limit: 20})
	require.NoError(t, err)
	require.Zero(t, total)
	require.Empty(t, translations)
	_, err = f.store.getStringTranslation(ctx, translator, f.project, item.ID, "de")
	require.ErrorIs(t, err, errLocaleForbidden)
	_, err = f.store.putTranslation(ctx, translator, f.project, item.ID, "de", translationWrite{Text: "Hallo", Status: "draft"})
	require.ErrorIs(t, err, errLocaleForbidden)
	require.ErrorIs(t, f.store.deleteTranslation(ctx, translator, f.project, item.ID, "de"), errLocaleForbidden)

	f.giveTask(t, f.keyJob(t, `["fr"]`, item.ID), translator.UserID)
	saved, err := f.store.putTranslation(ctx, translator, f.project, item.ID, "fr", translationWrite{Text: "Bienvenue", Status: "needs_review"})
	require.NoError(t, err)
	require.Equal(t, "fr", saved.Locale)
	all, err := f.store.listStringTranslations(ctx, translator, f.project, item.ID)
	require.NoError(t, err)
	require.Len(t, all, 1)
	require.Equal(t, "fr", all[0].Locale)

	// A translator grant does not approve, and the project's other routes stay closed.
	_, err = f.store.putTranslation(ctx, translator, f.project, item.ID, "fr", translationWrite{Text: "Bienvenue", Status: "approved"})
	require.ErrorIs(t, err, errApprovalForbidden)
	_, err = f.store.reviewTranslations(ctx, translator, f.project, stringSelector{Keys: []string{"home.title"}}, []string{"fr"}, reviewApprove)
	require.ErrorIs(t, err, errLocaleForbidden)
	_, err = loadProjectScope(ctx, f.pool, translator, f.project)
	require.ErrorIs(t, err, errProjectNotFound)

	// A vendor never reaches a project through a share.
	vendorTeam := uuid.NewString()
	f.exec(t, `INSERT INTO teams (id, organization_id, slug, name, is_vendor) VALUES ($1, $2, 'agency', 'Agency', true)`,
		vendorTeam, f.actor.OrganizationID)
	f.exec(t, `INSERT INTO team_memberships (team_id, user_id, role) VALUES ($1, $2, 'member')`, vendorTeam, translator.UserID)
	_, err = f.store.getProject(ctx, translator, f.project)
	require.ErrorIs(t, err, errResourceNotFound)
	f.exec(t, `DELETE FROM team_memberships WHERE team_id = $1`, vendorTeam)

	// Taking the share away closes the project again.
	f.exec(t, `DELETE FROM project_access_grants WHERE id = $1`, grantID)
	_, err = f.store.getProject(ctx, translator, f.project)
	require.ErrorIs(t, err, errResourceNotFound)
}

func TestTeamShareWithReviewerApprovesInItsLanguages(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	f.joinDefaultTeam(t, f.actor.UserID)
	item := f.createString(t, "", "home.title", "Welcome", nil)

	reviewer := f.member(t, "reviewer")
	reviewer.Permissions = authz.EffectivePermissions([]string{"files:read", "files:write"}, "reviewer")
	team := uuid.NewString()
	f.exec(t, `INSERT INTO teams (id, organization_id, slug, name) VALUES ($1, $2, 'reviewers', 'Reviewers')`,
		team, f.actor.OrganizationID)
	f.exec(t, `INSERT INTO team_memberships (team_id, user_id, role) VALUES ($1, $2, 'member')`, team, reviewer.UserID)
	f.exec(t, `INSERT INTO project_access_grants (organization_id, project_id, team_id, role, locales)
		VALUES ($1, $2, $3, 'reviewer', '{fr}')`, f.actor.OrganizationID, f.project, team)

	_, err := f.store.putTranslation(ctx, reviewer, f.project, item.ID, "fr", translationWrite{Text: "Bienvenue", Status: "draft"})
	require.NoError(t, err)
	moved, err := f.store.reviewTranslations(ctx, reviewer, f.project, stringSelector{Keys: []string{"home.title"}}, []string{"fr"}, reviewApprove)
	require.NoError(t, err)
	require.Equal(t, 1, moved)
	// With no languages named the review reaches German too, which the share does not cover.
	_, err = f.store.reviewTranslations(ctx, reviewer, f.project, stringSelector{Keys: []string{"home.title"}}, nil, reviewSendToReview)
	require.ErrorIs(t, err, errLocaleForbidden)
}

func TestLimitedOwningTeamReadsQAFindingsInItsLanguages(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	item := f.createString(t, "", "home.title", "Welcome", nil)
	for locale, text := range map[string]string{"de": "Wilkommen", "fr": "Bienvenu"} {
		_, err := f.store.putTranslation(ctx, f.actor, f.project, item.ID, locale, translationWrite{Text: text, Status: "draft"})
		require.NoError(t, err)
	}
	runID := uuid.NewString()
	f.exec(t, `INSERT INTO translation_qa_runs (id, organization_id, project_id, trigger, status, summary, finding_count, error_count, completed_at)
		VALUES ($1, $2, $3, 'manual', 'succeeded', '{"byCheckType":{}}'::jsonb, 2, 2, now())`, runID, f.actor.OrganizationID, f.project)
	f.exec(t, `INSERT INTO translation_qa_findings (run_id, organization_id, project_id, translation_key_id, key, target_locale,
			check_type, severity, category, message, source_text, target_text)
		VALUES ($1, $2, $3, $4, 'home.title', 'de', 'spelling', 'error', 'spelling', 'Misspelled', 'Welcome', 'Wilkommen'),
			($1, $2, $3, $4, 'home.title', 'fr', 'spelling', 'error', 'spelling', 'Misspelled', 'Welcome', 'Bienvenu')`,
		runID, f.actor.OrganizationID, f.project, item.ID)
	listed := func(actor principal, filters qaFindingFilters) []string {
		t.Helper()
		filters.Status, filters.Limit = "open", 10
		findings, total, _, err := f.store.listQAFindings(ctx, actor, f.project, filters)
		require.NoError(t, err)
		require.Len(t, findings, total)
		locales := []string{}
		for _, finding := range findings {
			locales = append(locales, finding.Locale)
		}
		return locales
	}

	translator := f.member(t, "translator")
	f.joinDefaultTeam(t, translator.UserID)
	require.Equal(t, []string{"de", "fr"}, listed(translator, qaFindingFilters{}))
	f.exec(t, `UPDATE projects SET owning_team_locales = '{fr}' WHERE id = $1`, f.project)
	require.Equal(t, []string{"fr"}, listed(translator, qaFindingFilters{}))
	require.Equal(t, []string{"fr"}, listed(translator, qaFindingFilters{RunID: runID}))
	require.Empty(t, listed(translator, qaFindingFilters{Locale: "de"}))
	require.Equal(t, []string{"de", "fr"}, listed(f.actor, qaFindingFilters{}), "an admin reads every language")

	// A share adds its languages to the team's.
	f.exec(t, `INSERT INTO project_access_grants (organization_id, project_id, user_id, role, locales)
		VALUES ($1, $2, $3, 'viewer', '{de}')`, f.actor.OrganizationID, f.project, translator.UserID)
	require.Equal(t, []string{"de", "fr"}, listed(translator, qaFindingFilters{}))
}

func TestLimitedOwningTeamWorksOnlyInItsLanguages(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	item := f.createString(t, "", "home.title", "Welcome", nil)
	_, err := f.store.putTranslation(ctx, f.actor, f.project, item.ID, "de", translationWrite{Text: "Willkommen", Status: "approved"})
	require.NoError(t, err)

	translator := f.member(t, "translator")
	translator.Permissions = authz.EffectivePermissions([]string{"files:read", "files:write"}, "translator")
	f.joinDefaultTeam(t, translator.UserID)
	f.exec(t, `UPDATE projects SET owning_team_locales = '{fr}' WHERE id = $1`, f.project)

	locales, err := f.store.getProjectLocales(ctx, translator, f.project)
	require.NoError(t, err)
	require.Len(t, locales.Locales, 1)
	require.Equal(t, "fr", locales.Locales[0].Locale)

	// German is outside the team's languages: not listed, read or written.
	translations, total, err := f.store.listTranslations(ctx, translator, f.project, translationFilters{Limit: 20})
	require.NoError(t, err)
	require.Zero(t, total)
	require.Empty(t, translations)
	_, err = f.store.getStringTranslation(ctx, translator, f.project, item.ID, "de")
	require.ErrorIs(t, err, errLocaleForbidden)
	_, err = f.store.putTranslation(ctx, translator, f.project, item.ID, "de", translationWrite{Text: "Hallo", Status: "draft"})
	require.ErrorIs(t, err, errLocaleForbidden)
	require.ErrorIs(t, f.store.deleteTranslation(ctx, translator, f.project, item.ID, "de"), errLocaleForbidden)
	_, err = f.store.exportBilingualRows(ctx, translator, f.project, bilingualExportQuery{Locale: "de"})
	require.ErrorIs(t, err, errLocaleForbidden)
	_, err = f.store.importBilingualRows(ctx, translator, f.project, bilingualImportInput{
		Locale: "de",
		Rows:   []editor_export.Row{{Key: "home.title", TargetText: "Hallo"}},
	})
	require.ErrorIs(t, err, errLocaleForbidden)
	stored, err := f.store.getStringTranslation(ctx, f.actor, f.project, item.ID, "de")
	require.NoError(t, err)
	require.Equal(t, "Willkommen", stored.Text)

	// French is theirs, and the project's other routes stay open to the owning team.
	f.giveTask(t, f.keyJob(t, `["fr"]`, item.ID), translator.UserID)
	saved, err := f.store.putTranslation(ctx, translator, f.project, item.ID, "fr", translationWrite{Text: "Bienvenue", Status: "draft"})
	require.NoError(t, err)
	require.Equal(t, "fr", saved.Locale)
	_, err = f.store.exportBilingualRows(ctx, translator, f.project, bilingualExportQuery{Locale: "fr"})
	require.NoError(t, err)

	// HL-1433: their role does not approve, so a bilingual import that would save rows as
	// approved is refused in French too; needs_review is an edit and goes through.
	for _, status := range []bilingualImportStatus{"", bilingualImportStatusApproveChanged, bilingualImportStatusApproved} {
		_, err = f.store.importBilingualRows(ctx, translator, f.project, bilingualImportInput{
			Locale: "fr",
			Status: status,
			Rows:   []editor_export.Row{{Key: "home.title", TargetText: "Bonjour"}},
		})
		require.ErrorIs(t, err, errApprovalForbidden, "status %q", status)
	}
	french, err := f.store.getStringTranslation(ctx, f.actor, f.project, item.ID, "fr")
	require.NoError(t, err)
	require.Equal(t, "Bienvenue", french.Text)
	require.Equal(t, "draft", french.Status)
	counts, err := f.store.importBilingualRows(ctx, translator, f.project, bilingualImportInput{
		Locale: "fr",
		Status: bilingualImportStatusNeedsReview,
		Rows:   []editor_export.Row{{Key: "home.title", TargetText: "Bonjour"}},
	})
	require.NoError(t, err)
	require.Equal(t, 1, counts.Imported)
	french, err = f.store.getStringTranslation(ctx, f.actor, f.project, item.ID, "fr")
	require.NoError(t, err)
	require.Equal(t, "Bonjour", french.Text)
	require.Equal(t, "needs_review", french.Status)

	_, err = loadProjectScope(ctx, f.pool, translator, f.project)
	require.NoError(t, err)

	// A share adds its languages to the team's.
	f.exec(t, `INSERT INTO project_access_grants (organization_id, project_id, user_id, role, locales)
		VALUES ($1, $2, $3, 'translator', '{de}')`, f.actor.OrganizationID, f.project, translator.UserID)
	german, err := f.store.getStringTranslation(ctx, translator, f.project, item.ID, "de")
	require.NoError(t, err)
	require.Equal(t, "Willkommen", german.Text)
	// HL-1438: the bilingual routes honor the share too. The German translation is approved, so
	// a translator's import may not change it, but may leave it as it is.
	germanRows, err := f.store.exportBilingualRows(ctx, translator, f.project, bilingualExportQuery{Locale: "de"})
	require.NoError(t, err)
	require.Len(t, germanRows, 1)
	_, err = f.store.importBilingualRows(ctx, translator, f.project, bilingualImportInput{
		Locale: "de",
		Status: bilingualImportStatusNeedsReview,
		Rows:   []editor_export.Row{{Key: "home.title", TargetText: "Hallo"}},
	})
	require.ErrorIs(t, err, errApprovalForbidden)
	counts, err = f.store.importBilingualRows(ctx, translator, f.project, bilingualImportInput{
		Locale: "de",
		Status: bilingualImportStatusNeedsReview,
		Rows:   []editor_export.Row{{Key: "home.title", TargetText: "Willkommen"}},
	})
	require.NoError(t, err)
	require.Equal(t, 1, counts.Unchanged)
	german, err = f.store.getStringTranslation(ctx, f.actor, f.project, item.ID, "de")
	require.NoError(t, err)
	require.Equal(t, "Willkommen", german.Text)
	require.Equal(t, "approved", german.Status)

	// Clearing the limit opens every language again.
	f.exec(t, `DELETE FROM project_access_grants WHERE project_id = $1`, f.project)
	f.exec(t, `UPDATE projects SET owning_team_locales = '{}' WHERE id = $1`, f.project)
	scope, err := loadSharedProjectScope(ctx, f.pool, translator, f.project)
	require.NoError(t, err)
	require.Nil(t, scope.Grant)
}
