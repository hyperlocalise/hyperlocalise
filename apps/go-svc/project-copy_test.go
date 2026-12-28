package main

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func copyProject(t *testing.T, api *projectAPI, scope *testenv.Scope, body map[string]any) projectResponseBody {
	t.Helper()
	rec := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects"), body)
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var project projectResponseBody
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &project))
	return project
}

// archiveCopySource frees the one active project a workspace without billing may have.
func archiveCopySource(t *testing.T, scope *testenv.Scope) {
	t.Helper()
	_, err := scope.Pool.Exec(t.Context(), `update projects set is_active = false where id = $1`, scope.ProjectID)
	require.NoError(t, err)
}

func TestCopyProjectTakesSettingsAndLeavesContent(t *testing.T) {
	api, scope := sharedProjectAPI(t, "admin", "", nil)
	ctx := t.Context()
	memoryID, glossaryID := seedTemplateResources(t, scope, "en-US")
	exec := func(sql string, args ...any) {
		t.Helper()
		_, err := scope.Pool.Exec(ctx, sql, args...)
		require.NoError(t, err)
	}
	exec(`update projects set description = 'Trips', ai_disabled = true, delivery_requirement = 'two_reviews', qa_scan_cadence = 'daily',
		pretranslation_memory_threshold = 85, icon = '{"kind":"emoji","value":"x"}',
		locale_code_mapping = '{"fr-FR":"fr","de-DE":"de"}', owning_team_locales = '{fr-FR,de-DE}',
		issue_template_config = '{"defaultTemplateKey":"bug"}' where id = $1`, scope.ProjectID)
	exec(`insert into project_memories (organization_id, project_id, memory_id, priority, writable, match_penalty)
		values ($1, $2, $3, 0, true, 7)`, scope.OrganizationID, scope.ProjectID, memoryID)
	exec(`insert into project_glossaries (organization_id, project_id, glossary_id) values ($1, $2, $3)`,
		scope.OrganizationID, scope.ProjectID, glossaryID)
	exec(`insert into issue_sheet_columns (organization_id, project_id, key, label, type) values ($1, $2, 'area', 'Area', 'text')`,
		scope.OrganizationID, scope.ProjectID)
	exec(`with d as (insert into spellcheck_word_libraries (organization_id, name) values ($1, 'Brand words') returning id)
		insert into project_spellcheck_word_libraries (organization_id, project_id, library_id, priority) select $1, $2, id, 3 from d`,
		scope.OrganizationID, scope.ProjectID)
	exec(`with f as (insert into custom_fields (organization_id, key, name, type) values ($1, 'client', 'Client', 'text') returning id)
		insert into project_custom_field_values (project_id, field_id, value) select $2, id, '"Acme"' from f`,
		scope.OrganizationID, scope.ProjectID)
	exec(`with d as (insert into guideline_documents (organization_id, title, storage_location_id, storage_key, filename, content_type, byte_size)
			values ($1, 'Tone', 's3-files', 'tone.md', 'tone.md', 'text/markdown', 4) returning id)
		insert into guideline_document_projects (organization_id, document_id, project_id) select $1, id, $2 from d`,
		scope.OrganizationID, scope.ProjectID)
	exec(`insert into project_translation_keys (organization_id, project_id, key, source_text, normalized_source_text) values ($1, $2, 'home.hello', 'Hello', 'hello')`,
		scope.OrganizationID, scope.ProjectID)
	archiveCopySource(t, scope)

	created := copyProject(t, api, scope, map[string]any{
		"name": "Shared (copy)", "copyFromProjectId": scope.ProjectID, "targetLocales": []string{"fr-FR", "es-ES"},
	})
	require.NotEqual(t, scope.ProjectID, created.Project.ID)
	require.Equal(t, "Trips", created.Project.Description)
	require.Equal(t, []string{"fr-FR", "es-ES"}, created.Project.TargetLocales)

	var settings struct {
		Active, SameTeam, AIDisabled                bool
		Delivery, Cadence, Icon, Mapping, Templates string
		Threshold, Penalty, Strings, Glossaries     int
		Columns, Dictionaries, Guidelines, Grants   int
		OwningLocales                               []string
		Client                                      string
	}
	require.NoError(t, scope.Pool.QueryRow(ctx, `
		select p.is_active, p.team_id = s.team_id, p.ai_disabled, p.delivery_requirement, p.qa_scan_cadence, p.icon->>'kind',
			p.locale_code_mapping::text, p.issue_template_config->>'defaultTemplateKey', p.pretranslation_memory_threshold,
			(select match_penalty from project_memories where project_id = p.id and memory_id = $3 and writable),
			(select count(*) from project_translation_keys where project_id = p.id),
			(select count(*) from project_glossaries where project_id = p.id and glossary_id = $4),
			(select count(*) from issue_sheet_columns where project_id = p.id and key = 'area'),
			(select count(*) from project_spellcheck_word_libraries where project_id = p.id and priority = 3),
			(select count(*) from guideline_document_projects where project_id = p.id),
			(select count(*) from project_access_grants where project_id = p.id),
			p.owning_team_locales,
			(select value #>> '{}' from project_custom_field_values where project_id = p.id)
		from projects p join projects s on s.id = $2 where p.id = $1`,
		created.Project.ID, scope.ProjectID, memoryID, glossaryID).Scan(
		&settings.Active, &settings.SameTeam, &settings.AIDisabled, &settings.Delivery, &settings.Cadence, &settings.Icon,
		&settings.Mapping, &settings.Templates, &settings.Threshold, &settings.Penalty, &settings.Strings, &settings.Glossaries,
		&settings.Columns, &settings.Dictionaries, &settings.Guidelines, &settings.Grants, &settings.OwningLocales, &settings.Client))
	require.True(t, settings.Active, "a copy of an archived project is active")
	require.True(t, settings.SameTeam)
	require.True(t, settings.AIDisabled, "a copy of a project without AI has no AI")
	require.Equal(t, "two_reviews", settings.Delivery)
	require.Equal(t, "daily", settings.Cadence)
	require.Equal(t, "emoji", settings.Icon)
	require.JSONEq(t, `{"fr-FR":"fr"}`, settings.Mapping, "codes of languages the copy does not have are left out")
	require.Equal(t, "bug", settings.Templates)
	require.Equal(t, 85, settings.Threshold)
	require.Equal(t, 7, settings.Penalty)
	require.Zero(t, settings.Strings)
	require.Equal(t, []int{1, 1, 1, 1}, []int{settings.Glossaries, settings.Columns, settings.Dictionaries, settings.Guidelines})
	require.Zero(t, settings.Grants, "access is copied only when asked")
	require.Equal(t, []string{"fr-FR"}, settings.OwningLocales)
	require.Equal(t, "Acme", settings.Client)
}

func TestCopyProjectAccess(t *testing.T) {
	api, scope := sharedProjectAPI(t, "admin", "reviewer", []string{"fr-FR", "de-DE"})
	ctx := t.Context()
	germans := scope.MustTeam(t, "germans", "Germans", "")
	everyone := scope.MustTeam(t, "everyone", "Everyone", "")
	_, err := scope.Pool.Exec(ctx, `
		insert into project_access_grants (organization_id, project_id, team_id, role, locales)
		values ($1, $2, $3, 'translator', '{de-DE}'), ($1, $2, $4, 'viewer', '{}')`,
		scope.OrganizationID, scope.ProjectID, germans, everyone)
	require.NoError(t, err)
	archiveCopySource(t, scope)

	created := copyProject(t, api, scope, map[string]any{
		"name": "French only", "copyFromProjectId": scope.ProjectID, "targetLocales": []string{"fr-FR"}, "copyAccess": true,
	})
	rows, err := scope.Pool.Query(ctx, `
		select coalesce(team_id, user_id)::text, role::text, locales from project_access_grants where project_id = $1`, created.Project.ID)
	require.NoError(t, err)
	defer rows.Close()
	type grant struct {
		role    string
		locales []string
	}
	grants := map[string]grant{}
	for rows.Next() {
		var id string
		var g grant
		require.NoError(t, rows.Scan(&id, &g.role, &g.locales))
		grants[id] = g
	}
	require.NoError(t, rows.Err())
	// The German team would otherwise have every language of a project without German.
	require.Equal(t, map[string]grant{
		scope.UserID: {"reviewer", []string{"fr-FR"}},
		everyone:     {"viewer", []string{}},
	}, grants)
}

func TestCopyProjectRefusals(t *testing.T) {
	t.Run("a developer without the project does not find it", func(t *testing.T) {
		api, scope := sharedProjectAPI(t, "developer", "", nil)
		rec := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects"),
			map[string]any{"name": "Copy", "copyFromProjectId": scope.ProjectID})
		require.Equal(t, http.StatusNotFound, rec.Code, rec.Body.String())
	})
	t.Run("a viewer of the project may not copy it", func(t *testing.T) {
		api, scope := sharedProjectAPI(t, "developer", "viewer", []string{})
		rec := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects"),
			map[string]any{"name": "Copy", "copyFromProjectId": scope.ProjectID})
		require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
	})
	t.Run("a manager of the project may copy it into their own team, but not who it is shared with", func(t *testing.T) {
		api, scope := sharedProjectAPI(t, "developer", "manager", []string{})
		own := scope.MustTeam(t, "own", "Own", "member")
		archiveCopySource(t, scope)
		rec := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects"),
			map[string]any{"name": "Copy", "copyFromProjectId": scope.ProjectID, "copyAccess": true})
		require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), "project_access_copy_forbidden")

		created := copyProject(t, api, scope, map[string]any{"name": "Copy", "copyFromProjectId": scope.ProjectID})
		require.Equal(t, own, *created.Project.TeamID)
	})
	t.Run("a template and a project cannot both be the start", func(t *testing.T) {
		api, scope := sharedProjectAPI(t, "admin", "", nil)
		rec := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects"),
			map[string]any{"name": "Copy", "copyFromProjectId": scope.ProjectID, "templateId": scope.ProjectID})
		require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
	})
}
