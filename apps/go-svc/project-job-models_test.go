package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/stretchr/testify/require"
)

// answerWebActions stands in for the web app: it answers each action, and keeps what it was asked.
func answerWebActions(t *testing.T, answers map[string]string) func(action string) []map[string]any {
	t.Helper()
	var mu sync.Mutex
	asked := map[string][]map[string]any{}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Action  string         `json:"action"`
			Payload map[string]any `json:"payload"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		mu.Lock()
		asked[body.Action] = append(asked[body.Action], body.Payload)
		mu.Unlock()
		answer, ok := answers[body.Action]
		if !ok {
			answer = `{"result":{}}`
		}
		if strings.HasPrefix(answer, `{"error"`) {
			w.WriteHeader(http.StatusBadRequest)
		}
		_, _ = w.Write([]byte(answer))
	}))
	t.Cleanup(server.Close)
	t.Setenv("HYPERLOCALISE_WEB_INTERNAL_URL", server.URL)
	t.Setenv("WORKOS_COOKIE_PASSWORD", "test-cookie")
	t.Setenv("HYPERLOCALISE_PUBLIC_APP_URL", "")
	return func(action string) []map[string]any {
		mu.Lock()
		defer mu.Unlock()
		return asked[action]
	}
}

const (
	laraChoice = `{"source":"managed","provider":"lara","id":"lara"}`
	laraPin    = `{"result":{"source":"managed","metadata":{"modelSource":"managed","modelProvider":"lara","modelId":"lara"}}}`
)

func TestJobModelChoice(t *testing.T) {
	type stored struct {
		kind, source, model string
		cost                *float64
	}
	setUp := func(t *testing.T) (taskFixture, *projectAPI) {
		f := newTaskFixture(t, "admin")
		_, err := f.scope.Pool.Exec(t.Context(), `update projects set source_locale = 'en', target_locales = '["fr"]'::jsonb where id = $1`, f.scope.ProjectID)
		require.NoError(t, err)
		return f, &projectAPI{pool: f.scope.Pool, membership: f.scope.Membership("admin"), autumn: allowingAutumn(t)}
	}
	readJobs := func(t *testing.T, f taskFixture) []stored {
		t.Helper()
		rows, err := f.scope.Pool.Query(t.Context(), `
            select kind::text, coalesce(input_payload->'metadata'->>'modelSource', ''),
                coalesce(input_payload->'metadata'->>'modelId', ''), estimated_ai_cost_usd::float8
            from jobs where project_id = $1 order by kind::text desc`, f.scope.ProjectID)
		require.NoError(t, err)
		defer rows.Close()
		var jobs []stored
		for rows.Next() {
			var job stored
			require.NoError(t, rows.Scan(&job.kind, &job.source, &job.model, &job.cost))
			jobs = append(jobs, job)
		}
		require.NoError(t, rows.Err())
		return jobs
	}
	cost := 0.25

	t.Run("keeps the model on the agent's job, not on the review after it", func(t *testing.T) {
		f, api := setUp(t)
		asked := answerWebActions(t, map[string]string{"job_model_pin": laraPin})
		_, err := createJobs(t, api, f.scope, `{"fileIds":["`+f.path+`"],"targetLocales":["fr"],"assignToAgent":true,"reviewStep":true,
            "model":`+laraChoice+`,"estimatedAiCostUsd":0.25}`)
		require.NoError(t, err)
		require.Equal(t, []stored{
			{kind: "translation", source: "managed", model: "lara", cost: &cost},
			{kind: "proofread"},
		}, readJobs(t, f))
		pin := asked("job_model_pin")[0]
		require.Equal(t, []any{"fr"}, pin["targetLocales"])
		require.Equal(t, f.scope.OrganizationID, pin["organizationId"])
	})

	t.Run("leaves out an estimate that several jobs share", func(t *testing.T) {
		f, api := setUp(t)
		answerWebActions(t, nil)
		_, err := createJobs(t, api, f.scope, `{"fileIds":["`+f.path+`","`+f.otherPath+`"],"targetLocales":["fr"],"assignToAgent":true,"estimatedAiCostUsd":0.25}`)
		require.NoError(t, err)
		require.Equal(t, []stored{{kind: "translation"}, {kind: "translation"}}, readJobs(t, f))
	})

	t.Run("translates one file on the model", func(t *testing.T) {
		f, api := setUp(t)
		answerWebActions(t, map[string]string{"job_model_pin": laraPin})
		req := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(`{"sourcePath":"`+f.path+`","locales":["fr"],"model":`+laraChoice+`,"estimatedAiCostUsd":0.25}`))
		req.SetPathValue("projectId", f.scope.ProjectID)
		_, _, err := api.translateFileHandler(req, orgActor(f.scope, "admin"))
		require.NoError(t, err)
		require.Equal(t, []stored{{kind: "translation", source: "managed", model: "lara", cost: &cost}}, readJobs(t, f))
	})

	t.Run("creates nothing when the model can't be used or the job is for people", func(t *testing.T) {
		f, api := setUp(t)
		answerWebActions(t, map[string]string{"job_model_pin": `{"error":"translation_model_key_missing","message":"Connect the provider before creating the job."}`})
		_, err := createJobs(t, api, f.scope, `{"fileIds":["`+f.path+`"],"targetLocales":["fr"],"assignToAgent":true,"model":`+laraChoice+`}`)
		requireWorkflowFailure(t, err, http.StatusBadRequest, "translation_model_key_missing")
		_, err = createJobs(t, api, f.scope, `{"fileIds":["`+f.path+`"],"targetLocales":["fr"],"model":`+laraChoice+`}`)
		requireWorkflowFailure(t, err, http.StatusBadRequest, "invalid_job_model")
		require.Empty(t, readJobs(t, f))
	})
}

func TestJobModelAndCostRoutes(t *testing.T) {
	f := newTaskFixture(t, "admin")
	asked := answerWebActions(t, map[string]string{
		"job_models_get":    `{"result":{"models":{"connections":[]}}}`,
		"job_cost_estimate": `{"result":{"estimate":{"words":3}}}`,
	})
	path := f.scope.OrgPath("/projects/" + f.scope.ProjectID)
	rec := projectMutationRequest(f.jobs, f.scope, http.MethodGet, path+"/job-models", nil)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.JSONEq(t, `{"models":{"connections":[]}}`, rec.Body.String())
	rec = projectMutationRequest(f.jobs, f.scope, http.MethodPost, path+"/job-cost-estimates", map[string]any{"parts": []any{"x"}})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.JSONEq(t, `{"estimate":{"words":3}}`, rec.Body.String())
	require.Equal(t, []any{"x"}, asked("job_cost_estimate")[0]["parts"])

	member := projectActor{role: "member", userID: "user-1", organizationID: "org-1"}
	for _, handler := range []func(*http.Request, projectActor) (any, int, error){f.jobs.jobModelsHandler, f.jobs.jobCostEstimateHandler} {
		_, _, err := handler(httptest.NewRequest(http.MethodPost, "/", strings.NewReader("{}")), member)
		requireForbidden(t, err)
	}
}
