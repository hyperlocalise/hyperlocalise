package main

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/testenv"
	"github.com/stretchr/testify/require"
)

type projectTemplateQAResponse struct {
	ProjectTemplate struct {
		ID                  string                    `json:"id"`
		QACheckPolicy       map[string]qaCheckSetting `json:"qaCheckPolicy"`
		QAScoringPolicy     *qaScoringSetting         `json:"qaScoringPolicy"`
		PlaceholderPatterns []string                  `json:"placeholderPatterns"`
	} `json:"projectTemplate"`
}

func TestProjectTemplateQASettingsFromProjectAndApply(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}
	ctx := t.Context()

	// Seeded inactive so the projects created below stay within the plan's project limit.
	seedNativeProjectWithLocales(t, scope, scope.ProjectID, "en", []string{"fr"})
	_, err := scope.Pool.Exec(ctx, `update projects set is_active=false where id=$1`, scope.ProjectID)
	require.NoError(t, err)

	_, err = scope.Pool.Exec(ctx, `
		update projects set
			qa_check_policy = jsonb_set(qa_check_policy, '{numbers_mismatch}', '{"enabled":true,"severity":"error"}'),
			qa_scoring_policy = '{"enabled":true,"passThreshold":88,"penalties":{}}'::jsonb,
			placeholder_patterns = '["%\\w+%"]'::jsonb
		where id = $1`, scope.ProjectID)
	require.NoError(t, err)

	created := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/project-templates"), map[string]any{
		"name": "QA template", "fromProjectId": scope.ProjectID,
	})
	require.Equal(t, http.StatusCreated, created.Code, created.Body.String())
	var tmpl projectTemplateQAResponse
	require.NoError(t, json.Unmarshal(created.Body.Bytes(), &tmpl))
	require.True(t, tmpl.ProjectTemplate.QACheckPolicy["numbers_mismatch"].Enabled, "saving from a project copies its QA checks")
	require.NotNil(t, tmpl.ProjectTemplate.QAScoringPolicy)
	require.True(t, tmpl.ProjectTemplate.QAScoringPolicy.Enabled)
	require.Equal(t, 88.0, tmpl.ProjectTemplate.QAScoringPolicy.PassThreshold)
	require.Equal(t, []string{`%\w+%`}, tmpl.ProjectTemplate.PlaceholderPatterns)

	rec := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects"), map[string]any{
		"name": "From QA template", "templateId": tmpl.ProjectTemplate.ID,
	})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var project projectResponseBody
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &project))

	var checks, scoring, patterns []byte
	require.NoError(t, scope.Pool.QueryRow(ctx, `
		select qa_check_policy, qa_scoring_policy, placeholder_patterns from projects where id=$1`,
		project.Project.ID).Scan(&checks, &scoring, &patterns))
	var storedChecks map[string]qaCheckSetting
	require.NoError(t, json.Unmarshal(checks, &storedChecks))
	require.True(t, storedChecks["numbers_mismatch"].Enabled, "the new project starts with the template's QA checks")
	require.Equal(t, "error", storedChecks["numbers_mismatch"].Severity)
	var storedScoring qaScoringSetting
	require.NoError(t, json.Unmarshal(scoring, &storedScoring))
	require.True(t, storedScoring.Enabled)
	require.Equal(t, 88.0, storedScoring.PassThreshold)
	require.JSONEq(t, `["%\\w+%"]`, string(patterns))

	t.Run("null policies keep the project defaults", func(t *testing.T) {
		_, err := scope.Pool.Exec(ctx, `update projects set is_active=false where id=$1`, project.Project.ID)
		require.NoError(t, err)
		path := scope.OrgPath("/project-templates/" + tmpl.ProjectTemplate.ID)
		patch := projectMutationRequest(api, scope, http.MethodPatch, path, map[string]any{
			"qaCheckPolicy": nil, "qaScoringPolicy": nil, "placeholderPatterns": []string{},
		})
		require.Equal(t, http.StatusOK, patch.Code, patch.Body.String())
		require.Contains(t, patch.Body.String(), `"qaCheckPolicy":null`)

		rec := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects"), map[string]any{
			"name": "Default QA project", "templateId": tmpl.ProjectTemplate.ID,
		})
		require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
		var plain projectResponseBody
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &plain))
		var enabled bool
		var scoringEnabled bool
		require.NoError(t, scope.Pool.QueryRow(ctx, `
			select (qa_check_policy->'numbers_mismatch'->>'enabled')::boolean,
				(qa_scoring_policy->>'enabled')::boolean
			from projects where id=$1`, plain.Project.ID).Scan(&enabled, &scoringEnabled))
		require.False(t, enabled)
		require.False(t, scoringEnabled)
	})

	t.Run("invalid QA settings are rejected", func(t *testing.T) {
		for name, body := range map[string]map[string]any{
			"partial checks":  {"qaCheckPolicy": map[string]any{"length": map[string]any{"enabled": true, "severity": "error"}}},
			"bad scoring":     {"qaScoringPolicy": map[string]any{"passThreshold": 500}},
			"bad placeholder": {"placeholderPatterns": []string{"("}},
		} {
			body["name"] = "Invalid " + name
			body["sourceLocale"] = "en"
			body["targetLocales"] = []string{"fr"}
			rec := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/project-templates"), body)
			require.Equal(t, http.StatusBadRequest, rec.Code, name+": "+rec.Body.String())
			require.Contains(t, rec.Body.String(), `"invalid_project_template"`, name)
		}
	})
}
