package main

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

type projectTemplateResponse struct {
	ProjectTemplate struct {
		ID                                 string   `json:"id"`
		Name                               string   `json:"name"`
		SourceLocale                       string   `json:"sourceLocale"`
		TargetLocales                      []string `json:"targetLocales"`
		ProjectDescription                 string   `json:"projectDescription"`
		TranslationContext                 string   `json:"translationContext"`
		TeamID                             *string  `json:"teamId"`
		SourceTextEditable                 bool     `json:"sourceTextEditable"`
		ApprovedTranslationsOnSourceChange string   `json:"approvedTranslationsOnSourceChange"`
		DeliveryRequirement                string   `json:"deliveryRequirement"`
		MemoryIDs                          []string `json:"memoryIds"`
		GlossaryIDs                        []string `json:"glossaryIds"`
		DefaultJobTemplateID               *string  `json:"defaultJobTemplateId"`
	} `json:"projectTemplate"`
}

func seedTemplateResources(t *testing.T, scope *testenv.Scope, glossaryLocale string) (memoryID, glossaryID string) {
	t.Helper()
	ctx := t.Context()
	require.NoError(t, scope.Pool.QueryRow(ctx, `
		insert into memories (organization_id, created_by_user_id, name, description, source)
		values ($1, $2, 'Shared TM', '', 'native') returning id::text`,
		scope.OrganizationID, scope.UserID).Scan(&memoryID))
	require.NoError(t, scope.Pool.QueryRow(ctx, `
		insert into glossaries (organization_id, created_by_user_id, name, source_locale, status, source)
		values ($1, $2, 'Brand terms', $3, 'active', 'native') returning id::text`,
		scope.OrganizationID, scope.UserID, glossaryLocale).Scan(&glossaryID))
	return memoryID, glossaryID
}

func createTemplate(t *testing.T, api *projectAPI, scope *testenv.Scope, body map[string]any) projectTemplateResponse {
	t.Helper()
	rec := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/project-templates"), body)
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var resp projectTemplateResponse
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
	return resp
}

func TestProjectTemplateCreateAndApply(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}
	memoryID, glossaryID := seedTemplateResources(t, scope, "zh-CN")

	tmpl := createTemplate(t, api, scope, map[string]any{
		"name":                               "App UI strings",
		"sourceLocale":                       "zh_CN",
		"targetLocales":                      []string{"en-US", "es-419", "az", "en-us"},
		"projectDescription":                 "Request from the intake form",
		"translationContext":                 "Product UI, formal tone",
		"sourceTextEditable":                 true,
		"approvedTranslationsOnSourceChange": "needs_review",
		"deliveryRequirement":                "two_reviews",
		"memoryIds":                          []string{memoryID},
		"glossaryIds":                        []string{glossaryID},
	})
	require.Equal(t, "zh-CN", tmpl.ProjectTemplate.SourceLocale)
	require.Equal(t, []string{"en-US", "es-419", "az"}, tmpl.ProjectTemplate.TargetLocales)
	require.Equal(t, []string{memoryID}, tmpl.ProjectTemplate.MemoryIDs)
	require.Equal(t, []string{glossaryID}, tmpl.ProjectTemplate.GlossaryIDs)

	list := projectMutationRequest(api, scope, http.MethodGet, scope.OrgPath("/project-templates"), nil)
	require.Equal(t, http.StatusOK, list.Code, list.Body.String())
	require.Contains(t, list.Body.String(), "App UI strings")

	rec := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects"), map[string]any{
		"name":          "REQ-1042 Futures page",
		"templateId":    tmpl.ProjectTemplate.ID,
		"targetLocales": []string{"en-US", "vi-VN"},
	})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var project projectResponseBody
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &project))
	require.Equal(t, "zh-CN", *project.Project.SourceLocale)
	require.Equal(t, []string{"en-US", "vi-VN"}, project.Project.TargetLocales, "request locales override the template")
	require.Equal(t, "Request from the intake form", project.Project.Description)
	require.Equal(t, "Product UI, formal tone", project.Project.TranslationContext)

	ctx := t.Context()
	var editable bool
	var sourceChange, delivery string
	require.NoError(t, scope.Pool.QueryRow(ctx, `
		select source_text_editable, approved_translations_on_source_change, delivery_requirement from projects where id=$1`,
		project.Project.ID).Scan(&editable, &sourceChange, &delivery))
	require.True(t, editable)
	require.Equal(t, "needs_review", sourceChange)
	require.Equal(t, "two_reviews", delivery)

	var memories []string
	rows, err := scope.Pool.Query(ctx, `select memory_id::text from project_memories where project_id=$1`, project.Project.ID)
	require.NoError(t, err)
	for rows.Next() {
		var id string
		require.NoError(t, rows.Scan(&id))
		memories = append(memories, id)
	}
	require.NoError(t, rows.Err())
	require.Equal(t, []string{memoryID}, memories, "the template TM replaces the per-project default TM")

	var glossaryCount int
	require.NoError(t, scope.Pool.QueryRow(ctx, `
		select count(*) from project_glossaries where project_id=$1 and glossary_id=$2`,
		project.Project.ID, glossaryID).Scan(&glossaryCount))
	require.Equal(t, 1, glossaryCount)
}

func TestProjectTemplateValidation(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}
	_, glossaryID := seedTemplateResources(t, scope, "en")

	t.Run("glossary must use the template source locale", func(t *testing.T) {
		rec := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/project-templates"), map[string]any{
			"name": "Mismatch", "sourceLocale": "zh-CN", "targetLocales": []string{"en"}, "glossaryIds": []string{glossaryID},
		})
		require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), "glossary_source_locale_mismatch")
	})

	t.Run("source locale cannot be a target", func(t *testing.T) {
		rec := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/project-templates"), map[string]any{
			"name": "Clash", "sourceLocale": "en", "targetLocales": []string{"EN"},
		})
		require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), "invalid_project_template")
	})

	t.Run("names are unique per workspace", func(t *testing.T) {
		createTemplate(t, api, scope, map[string]any{"name": "Docs", "sourceLocale": "en", "targetLocales": []string{"fr"}})
		rec := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/project-templates"), map[string]any{
			"name": "Docs", "sourceLocale": "en", "targetLocales": []string{"de"},
		})
		require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
	})

	t.Run("overriding the source locale rechecks glossaries", func(t *testing.T) {
		tmpl := createTemplate(t, api, scope, map[string]any{
			"name": "English glossary", "sourceLocale": "en", "targetLocales": []string{"fr"}, "glossaryIds": []string{glossaryID},
		})
		rec := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects"), map[string]any{
			"name": "Chinese source", "templateId": tmpl.ProjectTemplate.ID, "sourceLocale": "zh-CN",
		})
		require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), "glossary_source_locale_mismatch")
	})

	t.Run("unknown template", func(t *testing.T) {
		rec := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects"), map[string]any{
			"name": "Nope", "templateId": "00000000-0000-0000-0000-000000000000",
		})
		require.Equal(t, http.StatusNotFound, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), "project_template_not_found")
	})
}

func TestProjectTemplatePermissions(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "developer"})
	developer := &projectAPI{pool: scope.Pool, membership: scope.Membership("developer")}
	admin := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}

	rec := projectMutationRequest(developer, scope, http.MethodPost, scope.OrgPath("/project-templates"), map[string]any{
		"name": "Dev template", "sourceLocale": "en", "targetLocales": []string{"fr"},
	})
	require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())

	scope.SetRole(t, "admin")
	tmpl := createTemplate(t, admin, scope, map[string]any{"name": "Shared", "sourceLocale": "en", "targetLocales": []string{"fr"}})
	scope.SetRole(t, "developer")

	list := projectMutationRequest(developer, scope, http.MethodGet, scope.OrgPath("/project-templates"), nil)
	require.Equal(t, http.StatusOK, list.Code, list.Body.String())
	require.Contains(t, list.Body.String(), tmpl.ProjectTemplate.ID)

	created := projectMutationRequest(developer, scope, http.MethodPost, scope.OrgPath("/projects"), map[string]any{
		"name": "From template", "templateId": tmpl.ProjectTemplate.ID,
	})
	require.Equal(t, http.StatusCreated, created.Code, created.Body.String())

	del := projectMutationRequest(developer, scope, http.MethodDelete, scope.OrgPath("/project-templates/"+tmpl.ProjectTemplate.ID), nil)
	require.Equal(t, http.StatusForbidden, del.Code, del.Body.String())
}

func TestProjectTemplateFromProjectUpdateDelete(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}

	rec := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects"), map[string]any{
		"name": "Marketing site", "translationContext": "Formal tone", "sourceLocale": "en", "targetLocales": []string{"fr", "de"},
	})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var project projectResponseBody
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &project))

	_, err := scope.Pool.Exec(t.Context(), `update projects set delivery_requirement='one_review' where id=$1`, project.Project.ID)
	require.NoError(t, err)

	tmpl := createTemplate(t, api, scope, map[string]any{"name": "From marketing", "fromProjectId": project.Project.ID})
	require.Equal(t, "one_review", tmpl.ProjectTemplate.DeliveryRequirement)
	require.Equal(t, "en", tmpl.ProjectTemplate.SourceLocale)
	require.Equal(t, []string{"fr", "de"}, tmpl.ProjectTemplate.TargetLocales)
	require.Equal(t, "Formal tone", tmpl.ProjectTemplate.TranslationContext)
	require.Len(t, tmpl.ProjectTemplate.MemoryIDs, 1, "the project's TM is copied")
	require.Equal(t, project.Project.TeamID, tmpl.ProjectTemplate.TeamID)

	path := scope.OrgPath("/project-templates/" + tmpl.ProjectTemplate.ID)
	patch := projectMutationRequest(api, scope, http.MethodPatch, path, map[string]any{"targetLocales": []string{"ja"}, "teamId": nil})
	require.Equal(t, http.StatusOK, patch.Code, patch.Body.String())
	var patched projectTemplateResponse
	require.NoError(t, json.Unmarshal(patch.Body.Bytes(), &patched))
	require.Equal(t, []string{"ja"}, patched.ProjectTemplate.TargetLocales)
	require.Nil(t, patched.ProjectTemplate.TeamID)
	require.Equal(t, "Formal tone", patched.ProjectTemplate.TranslationContext, "absent fields keep their value")
	require.Equal(t, "one_review", patched.ProjectTemplate.DeliveryRequirement)

	patch = projectMutationRequest(api, scope, http.MethodPatch, path, map[string]any{"deliveryRequirement": "approved"})
	require.Equal(t, http.StatusOK, patch.Code, patch.Body.String())
	require.Contains(t, patch.Body.String(), `"deliveryRequirement":"approved"`)
	unknown := projectMutationRequest(api, scope, http.MethodPatch, path, map[string]any{"deliveryRequirement": "three_reviews"})
	require.Equal(t, http.StatusBadRequest, unknown.Code, unknown.Body.String())

	empty := projectMutationRequest(api, scope, http.MethodPatch, path, map[string]any{})
	require.Equal(t, http.StatusBadRequest, empty.Code, empty.Body.String())

	del := projectMutationRequest(api, scope, http.MethodDelete, path, nil)
	require.Equal(t, http.StatusNoContent, del.Code, del.Body.String())
	get := projectMutationRequest(api, scope, http.MethodGet, path, nil)
	require.Equal(t, http.StatusNotFound, get.Code, get.Body.String())
}

func TestProjectTemplateTeamOfOthers(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "developer"})
	developer := &projectAPI{pool: scope.Pool, membership: scope.Membership("developer"), autumn: allowingAutumn(t)}
	admin := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin"), autumn: allowingAutumn(t)}
	var otherTeam string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
		insert into teams (organization_id, slug, name) values ($1, 'not-mine', 'Not mine') returning id::text`,
		scope.OrganizationID).Scan(&otherTeam))
	ownTeam := scope.MustTeam(t, "mine", "Mine", "member")

	scope.SetRole(t, "admin")
	tmpl := createTemplate(t, admin, scope, map[string]any{
		"name": "Team template", "sourceLocale": "en", "targetLocales": []string{"fr"}, "teamId": otherTeam,
	})
	create := func(api *projectAPI, body map[string]any) (int, projectResponseBody) {
		body["templateId"] = tmpl.ProjectTemplate.ID
		rec := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects"), body)
		var project projectResponseBody
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &project), rec.Body.String())
		return rec.Code, project
	}

	status, project := create(admin, map[string]any{"name": "By an admin"})
	require.Equal(t, http.StatusCreated, status)
	require.Equal(t, otherTeam, *project.Project.TeamID, "an admin may use every team")

	scope.SetRole(t, "developer")
	status, project = create(developer, map[string]any{"name": "By a developer"})
	require.Equal(t, http.StatusCreated, status)
	require.Equal(t, ownTeam, *project.Project.TeamID, "the project goes to the developer's own team")
	var joined bool
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
		select exists(select 1 from team_memberships where team_id=$1 and user_id=$2)`,
		otherTeam, scope.UserID).Scan(&joined))
	require.False(t, joined, "a template does not let anyone into its team")

	status, _ = create(developer, map[string]any{"name": "Asked for", "teamId": otherTeam})
	require.Equal(t, http.StatusBadRequest, status, "a team the request names is still refused")
}

func seedJobTemplate(t *testing.T, scope *testenv.Scope, name string, archived bool) string {
	t.Helper()
	var id string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
		insert into job_templates (organization_id, created_by_user_id, name, archived_at)
		values ($1, $2, $3, case when $4::boolean then now() end) returning id::text`,
		scope.OrganizationID, scope.UserID, name, archived).Scan(&id))
	return id
}

func TestProjectTemplateDefaultJobTemplate(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}
	jobTemplateID := seedJobTemplate(t, scope, "TEP", false)
	archivedID := seedJobTemplate(t, scope, "Old TEP", true)
	other := testenv.Seed(t, testenv.Options{Role: "admin"})
	otherID := seedJobTemplate(t, other, "Other workspace", false)

	for name, id := range map[string]string{
		"archived":        archivedID,
		"other workspace": otherID,
		"unknown":         "00000000-0000-0000-0000-000000000000",
	} {
		rec := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/project-templates"), map[string]any{
			"name": "Bad " + name, "sourceLocale": "en", "targetLocales": []string{"fr"}, "defaultJobTemplateId": id,
		})
		require.Equal(t, http.StatusBadRequest, rec.Code, name+": "+rec.Body.String())
		require.Contains(t, rec.Body.String(), "job_template_not_found", name)
	}

	tmpl := createTemplate(t, api, scope, map[string]any{
		"name": "With steps", "sourceLocale": "en", "targetLocales": []string{"fr"}, "defaultJobTemplateId": jobTemplateID,
	})
	require.NotNil(t, tmpl.ProjectTemplate.DefaultJobTemplateID)
	require.Equal(t, jobTemplateID, *tmpl.ProjectTemplate.DefaultJobTemplateID)

	rec := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects"), map[string]any{
		"name": "From steps template", "templateId": tmpl.ProjectTemplate.ID,
	})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var project projectResponseBody
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &project))
	require.NotNil(t, project.Project.DefaultJobTemplateID, "the project copies the template's default job template")
	require.Equal(t, jobTemplateID, *project.Project.DefaultJobTemplateID)

	fromProject := createTemplate(t, api, scope, map[string]any{"name": "From project", "fromProjectId": project.Project.ID})
	require.NotNil(t, fromProject.ProjectTemplate.DefaultJobTemplateID, "a template made from a project copies it back")
	require.Equal(t, jobTemplateID, *fromProject.ProjectTemplate.DefaultJobTemplateID)

	// An archived job template stays on the project template, and saving other fields still works.
	_, err := scope.Pool.Exec(t.Context(), `update job_templates set archived_at=now() where id=$1`, jobTemplateID)
	require.NoError(t, err)
	path := scope.OrgPath("/project-templates/" + tmpl.ProjectTemplate.ID)
	rename := projectMutationRequest(api, scope, http.MethodPatch, path, map[string]any{"name": "Renamed"})
	require.Equal(t, http.StatusOK, rename.Code, rename.Body.String())

	clearRec := projectMutationRequest(api, scope, http.MethodPatch, path, map[string]any{"defaultJobTemplateId": nil})
	require.Equal(t, http.StatusOK, clearRec.Code, clearRec.Body.String())
	var cleared projectTemplateResponse
	require.NoError(t, json.Unmarshal(clearRec.Body.Bytes(), &cleared))
	require.Nil(t, cleared.ProjectTemplate.DefaultJobTemplateID)

	again := projectMutationRequest(api, scope, http.MethodPatch, path, map[string]any{"defaultJobTemplateId": jobTemplateID})
	require.Equal(t, http.StatusBadRequest, again.Code, "an archived job template cannot be chosen again")
	require.Contains(t, again.Body.String(), "job_template_not_found")
}

func TestProjectDefaultJobTemplateUpdate(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}
	jobTemplateID := seedJobTemplate(t, scope, "MTPE", false)
	archivedID := seedJobTemplate(t, scope, "Archived", true)

	rec := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects"), map[string]any{
		"name": "Docs", "sourceLocale": "en", "targetLocales": []string{"fr"},
	})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var project projectResponseBody
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &project))
	require.Nil(t, project.Project.DefaultJobTemplateID)
	path := scope.OrgPath("/projects/" + project.Project.ID)

	bad := projectMutationRequest(api, scope, http.MethodPatch, path, map[string]any{"defaultJobTemplateId": archivedID})
	require.Equal(t, http.StatusBadRequest, bad.Code, bad.Body.String())
	require.Contains(t, bad.Body.String(), "job_template_not_found")

	set := projectMutationRequest(api, scope, http.MethodPatch, path, map[string]any{"defaultJobTemplateId": jobTemplateID})
	require.Equal(t, http.StatusOK, set.Code, set.Body.String())
	var updated projectResponseBody
	require.NoError(t, json.Unmarshal(set.Body.Bytes(), &updated))
	require.NotNil(t, updated.Project.DefaultJobTemplateID)
	require.Equal(t, jobTemplateID, *updated.Project.DefaultJobTemplateID)

	detail := projectMutationRequest(api, scope, http.MethodGet, path, nil)
	require.Equal(t, http.StatusOK, detail.Code, detail.Body.String())
	require.Contains(t, detail.Body.String(), `"defaultJobTemplateId":"`+jobTemplateID+`"`)

	clearRec := projectMutationRequest(api, scope, http.MethodPatch, path, map[string]any{"defaultJobTemplateId": nil})
	require.Equal(t, http.StatusOK, clearRec.Code, clearRec.Body.String())
	var cleared projectResponseBody
	require.NoError(t, json.Unmarshal(clearRec.Body.Bytes(), &cleared))
	require.Nil(t, cleared.Project.DefaultJobTemplateID)
}

// A template whose first memory cannot take writes (archived here) makes the first native,
// active memory the project's writable one, so approvals and drafts still land somewhere.
func TestProjectTemplateWritableMemorySkipsArchived(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}
	ctx := t.Context()
	activeID, _ := seedTemplateResources(t, scope, "en")
	var archivedID string
	require.NoError(t, scope.Pool.QueryRow(ctx, `
		insert into memories (organization_id, created_by_user_id, name, description, source, status)
		values ($1, $2, 'Old TM', '', 'native', 'archived') returning id::text`,
		scope.OrganizationID, scope.UserID).Scan(&archivedID))

	tmpl := createTemplate(t, api, scope, map[string]any{
		"name":          "Archived first",
		"sourceLocale":  "en",
		"targetLocales": []string{"fr"},
		"memoryIds":     []string{archivedID, activeID},
	})
	rec := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects"), map[string]any{
		"name":       "Writable pick",
		"templateId": tmpl.ProjectTemplate.ID,
	})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var project projectResponseBody
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &project))

	writable := map[string]bool{}
	rows, err := scope.Pool.Query(ctx, `select memory_id::text, writable from project_memories where project_id=$1`, project.Project.ID)
	require.NoError(t, err)
	for rows.Next() {
		var id string
		var w bool
		require.NoError(t, rows.Scan(&id, &w))
		writable[id] = w
	}
	require.NoError(t, rows.Err())
	require.Equal(t, map[string]bool{archivedID: false, activeID: true}, writable)
}

func projectMemoryStates(t *testing.T, scope *testenv.Scope, projectID string) map[string]string {
	t.Helper()
	states := map[string]string{}
	rows, err := scope.Pool.Query(t.Context(), `select memory_id::text, writable, master_promotion from project_memories where project_id=$1`, projectID)
	require.NoError(t, err)
	defer rows.Close()
	for rows.Next() {
		var id, promotion string
		var writable bool
		require.NoError(t, rows.Scan(&id, &writable, &promotion))
		if writable {
			promotion = "writable"
		}
		states[id] = promotion
	}
	require.NoError(t, rows.Err())
	return states
}

func seedNamedMemory(t *testing.T, scope *testenv.Scope, name, source, status string) string {
	t.Helper()
	var id string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
		insert into memories (organization_id, created_by_user_id, name, description, source, status)
		values ($1, $2, $3, '', $4, $5) returning id::text`,
		scope.OrganizationID, scope.UserID, name, source, status).Scan(&id))
	return id
}

func TestProjectTemplateMemoryRoles(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin"), autumn: allowingAutumn(t)}
	working := seedNamedMemory(t, scope, "Working", "native", "active")
	master := seedNamedMemory(t, scope, "Master", "native", "active")
	manual := seedNamedMemory(t, scope, "Manual master", "native", "active")
	archived := seedNamedMemory(t, scope, "Archived master", "native", "archived")
	reference := seedNamedMemory(t, scope, "Reference", "native", "active")

	tmpl := createTemplate(t, api, scope, map[string]any{
		"name": "Roles", "sourceLocale": "en", "targetLocales": []string{"fr"},
		"memoryIds": []string{reference, working, master, manual, archived},
		"memoryRoles": map[string]any{
			reference: map[string]any{"role": "reference"},
			working:   map[string]any{"role": "working"},
			master:    map[string]any{"role": "master", "autoPromote": true},
			manual:    map[string]any{"role": "master", "autoPromote": false},
			archived:  map[string]any{"role": "master", "autoPromote": true},
		},
	})
	get := projectMutationRequest(api, scope, http.MethodGet, scope.OrgPath("/project-templates/"+tmpl.ProjectTemplate.ID), nil)
	require.Equal(t, http.StatusOK, get.Code, get.Body.String())
	require.Contains(t, get.Body.String(), `"memoryRoles"`)

	rec := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects"), map[string]any{
		"name": "From roles", "templateId": tmpl.ProjectTemplate.ID,
	})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var project projectResponseBody
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &project))
	require.Equal(t, map[string]string{
		reference: "none", working: "writable", master: "auto", manual: "manual",
		archived: "none", // an archived memory cannot be a master, so it is a reference memory
	}, projectMemoryStates(t, scope, project.Project.ID))

	// Saving the project as a template keeps each memory's role.
	copied := createTemplate(t, api, scope, map[string]any{"name": "Copied roles", "fromProjectId": project.Project.ID})
	rec = projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects"), map[string]any{
		"name": "From copied roles", "templateId": copied.ProjectTemplate.ID,
	})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &project))
	require.Equal(t, map[string]string{
		reference: "none", working: "writable", master: "auto", manual: "manual", archived: "none",
	}, projectMemoryStates(t, scope, project.Project.ID))

	external := seedNamedMemory(t, scope, "Connected", "external_tms", "active")
	bad := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/project-templates"), map[string]any{
		"name": "Bad", "sourceLocale": "en", "targetLocales": []string{"fr"},
		"memoryIds": []string{external}, "memoryRoles": map[string]any{external: map[string]any{"role": "master"}},
	})
	require.Equal(t, http.StatusBadRequest, bad.Code, bad.Body.String())
}
