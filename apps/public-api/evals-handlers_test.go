package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/evals"
	"github.com/stretchr/testify/require"
)

type fakeEvalQueue struct{ messages []evals.Message }

func (f *fakeEvalQueue) Publish(_ context.Context, message evals.Message) error {
	f.messages = append(f.messages, message)
	return nil
}

type stubFlag struct {
	on  bool
	err error
}

func (f *stubFlag) Enabled(_ context.Context, organizationID, userID, slug string) (bool, error) {
	if !strings.HasPrefix(organizationID, "org_") || !strings.HasPrefix(userID, "user_") || slug != evalsFlag {
		return false, fmt.Errorf("unexpected flag request %q %q %q", organizationID, userID, slug)
	}
	return f.on, f.err
}

type evalTestClient struct {
	dbFixture
	queue       *fakeEvalQueue
	flag        *stubFlag
	permissions []string
}

func newEvalTestClient(t *testing.T) *evalTestClient {
	t.Helper()
	c := &evalTestClient{
		dbFixture: newDBFixture(t), queue: &fakeEvalQueue{}, flag: &stubFlag{on: true},
		permissions: []string{"evals:read", "evals:write"},
	}
	c.exec(t, `
        with keys as (
            insert into project_translation_keys (organization_id, project_id, key, source_text, normalized_source_text)
            select $1::uuid, $2, 'k'||n, 'Text '||n, 'text '||n from generate_series(1, 30) n returning id
        )
        insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text, status, reviewed_by_user_id)
        select $1::uuid, $2, id, 'fr', 'Approved', 'approved', $3::uuid from keys`,
		c.actor.OrganizationID, c.project, c.actor.UserID)
	return c
}

func (c *evalTestClient) call(t *testing.T, method, path, body string, status int) map[string]any {
	t.Helper()
	auth := authFunc(func(context.Context, string) (principal, error) {
		p := c.actor
		p.Permissions = c.permissions
		return p, nil
	})
	var queue evals.Publisher
	if c.queue != nil {
		queue = c.queue
	}
	h := newHandlerWithOutbound(auth, nil, fakeOutboundIP{}, withEvals(c.pool, queue, c.flag))
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	req.Header.Set("X-Api-Key", "good")
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	require.Equal(t, status, rec.Code, rec.Body.String())
	var answer map[string]any
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &answer))
	return answer
}

func (c *evalTestClient) modelsBody() string {
	return fmt.Sprintf(`{"projectId":%q,"targetLocale":"fr","baseline":{"model":"openai/a"},"candidate":{"model":"google/b"}}`, c.project)
}

func (c *evalTestClient) count(t *testing.T, table string) int {
	t.Helper()
	var n int
	require.NoError(t, c.pool.QueryRow(t.Context(), `select count(*) from `+table+` where organization_id = $1`, c.actor.OrganizationID).Scan(&n))
	return n
}

func TestEvalFromStartToResults(t *testing.T) {
	c := newEvalTestClient(t)
	started := c.call(t, http.MethodPost, "/v1/evals", c.modelsBody(), http.StatusAccepted)["eval"].(map[string]any)
	id := started["id"].(string)
	require.Equal(t, "preparing", started["status"])
	require.Equal(t, "fr", started["targetLocale"])
	require.Equal(t, "en", started["sourceLocale"])
	require.EqualValues(t, 30, started["stringCount"])
	require.Equal(t, map[string]any{"name": "openai/a", "model": "openai/a", "prompt": nil, "instructions": nil, "exampleCount": 0.0}, started["baseline"])
	require.Nil(t, started["result"])
	require.Equal(t, []evals.Message{{Kind: evals.KindPrepare, RunID: id}}, c.queue.messages)

	// The same test set with another prompt: the model as it was is not saved again.
	prompts := fmt.Sprintf(`{"testSetId":%q,"baseline":{"model":"openai/a"},"candidate":{"model":"openai/a","prompt":"Be brief."}}`, started["testSetId"])
	second := c.call(t, http.MethodPost, "/v1/evals", prompts, http.StatusAccepted)["eval"].(map[string]any)
	candidate := second["candidate"].(map[string]any)
	require.Equal(t, "openai/a (candidate)", candidate["name"])
	require.Equal(t, "Be brief.", candidate["prompt"])
	require.Equal(t, 1, c.count(t, "eval_test_sets"))
	require.Equal(t, 3, c.count(t, "eval_versions"))

	c.exec(t, `
        with chunk as (insert into eval_chunks (run_id, ordinal, status) values ($1::uuid, 0, 'done') returning id)
        insert into eval_results (run_id, test_string_id, chunk_id, baseline, candidate, winner, decided_by)
        select $1::uuid, s.id, chunk.id, '{"text":"Un","status":"accepted","similarity":50}', '{"text":"Deux","status":"accepted","similarity":80}',
            case when s.ordinal < 2 then 'baseline' else 'candidate' end, 'judge'
        from eval_test_strings s, chunk where s.test_set_id = $2::uuid`, id, started["testSetId"])
	c.exec(t, `update eval_runs set status = 'done', summary = '{"outcome":"better","winRate":0.9}', completed_at = now() where id = $1::uuid`, id)

	detail := c.call(t, http.MethodGet, "/v1/evals/"+id, "", http.StatusOK)
	require.Equal(t, "better", detail["eval"].(map[string]any)["result"].(map[string]any)["outcome"])
	require.Equal(t, "unchecked", detail["judgeCheck"].(map[string]any)["status"])

	all := c.call(t, http.MethodGet, "/v1/evals/"+id+"/results?limit=5", "", http.StatusOK)
	require.Len(t, all["results"], 5)
	require.EqualValues(t, 30, all["pagination"].(map[string]any)["total"])
	first := all["results"].([]any)[0].(map[string]any)
	require.Equal(t, "baseline", first["winner"])
	require.Equal(t, "Approved", first["approvedTranslation"])
	require.Equal(t, false, first["approvedFromAI"])
	require.Equal(t, "Un", first["baseline"].(map[string]any)["text"])
	lost := c.call(t, http.MethodGet, "/v1/evals/"+id+"/results?winner=baseline", "", http.StatusOK)
	require.EqualValues(t, len(lost["results"].([]any)), lost["pagination"].(map[string]any)["total"])
	require.Equal(t, "invalid_query", c.call(t, http.MethodGet, "/v1/evals/"+id+"/results?winner=me", "", http.StatusBadRequest)["error"])

	list := c.call(t, http.MethodGet, "/v1/evals?limit=1&projectId="+c.project, "", http.StatusOK)
	require.Equal(t, second["id"], list["evals"].([]any)[0].(map[string]any)["id"])
	require.EqualValues(t, 2, list["pagination"].(map[string]any)["total"])
	require.Empty(t, c.call(t, http.MethodGet, "/v1/evals?projectId=other", "", http.StatusOK)["evals"])

	cancelled := c.call(t, http.MethodPost, fmt.Sprintf("/v1/evals/%s/cancel", second["id"]), "", http.StatusOK)
	require.Equal(t, "cancelled", cancelled["eval"].(map[string]any)["status"])
	require.Equal(t, "eval_ended", c.call(t, http.MethodPost, "/v1/evals/"+id+"/cancel", "", http.StatusConflict)["error"])
}

func TestEvalRefusalsLeaveNothingBehind(t *testing.T) {
	c := newEvalTestClient(t)
	for name, test := range map[string]struct {
		body   string
		status int
		code   string
	}{
		"no versions":        {`{"projectId":"p","targetLocale":"fr"}`, 400, "invalid_body"},
		"no project":         {`{"baseline":{"model":"openai/a"},"candidate":{"model":"openai/b"}}`, 400, "invalid_body"},
		"set and project":    {`{"testSetId":"x","projectId":"p","baseline":{"model":"openai/a"},"candidate":{"model":"openai/b"}}`, 400, "invalid_body"},
		"empty set":          {`{"testSetId":" ","baseline":{"model":"openai/a"},"candidate":{"model":"openai/b"}}`, 400, "invalid_body"},
		"unknown field":      {`{"models":[]}`, 400, "invalid_body"},
		"no such set":        {`{"testSetId":"x","baseline":{"model":"openai/a"},"candidate":{"model":"openai/b"}}`, 404, "eval_test_set_not_found"},
		"same version":       {strings.Replace(c.modelsBody(), "google/b", "openai/a", 1), 400, "same_version"},
		"same, other name":   {strings.Replace(c.modelsBody(), `"google/b"`, `"openai/a","name":"New"`, 1), 400, "same_version"},
		"bad model":          {strings.Replace(c.modelsBody(), "google/b", "b", 1), 400, "invalid_model"},
		"dependent judge":    {strings.Replace(c.modelsBody(), `{"projectId"`, `{"judgeModel":"openai/c","projectId"`, 1), 400, "judge_not_independent"},
		"other language":     {strings.Replace(c.modelsBody(), `"fr"`, `"ja"`, 1), 400, "invalid_target_locale"},
		"nothing approved":   {strings.Replace(c.modelsBody(), `"fr"`, `"de"`, 1), 409, "too_few_approved_translations"},
		"small set":          {strings.Replace(c.modelsBody(), `"fr"`, `"fr","size":5`, 1), 400, "invalid_size"},
		"project of another": {strings.Replace(c.modelsBody(), c.project, "project_other", 1), 404, "project_not_found"},
	} {
		t.Run(name, func(t *testing.T) {
			require.Equal(t, test.code, c.call(t, http.MethodPost, "/v1/evals", test.body, test.status)["error"])
		})
	}
	require.Zero(t, c.count(t, "eval_test_sets"))
	require.Zero(t, c.count(t, "eval_versions"))

	for range evals.MaxWorkingRuns {
		c.call(t, http.MethodPost, "/v1/evals", c.modelsBody(), http.StatusAccepted)
	}
	require.Equal(t, "too_many_evals", c.call(t, http.MethodPost, "/v1/evals", c.modelsBody(), http.StatusConflict)["error"])
	require.Equal(t, evals.MaxWorkingRuns, c.count(t, "eval_test_sets"))
}

func TestEvalsNeedPermissionFlagAndQueue(t *testing.T) {
	c := newEvalTestClient(t)
	id := c.call(t, http.MethodPost, "/v1/evals", c.modelsBody(), http.StatusAccepted)["eval"].(map[string]any)["id"].(string)

	c.permissions = []string{"evals:read"}
	c.call(t, http.MethodGet, "/v1/evals/"+id, "", http.StatusOK)
	require.Equal(t, "forbidden", c.call(t, http.MethodPost, "/v1/evals", c.modelsBody(), http.StatusForbidden)["error"])
	require.Equal(t, "forbidden", c.call(t, http.MethodPost, "/v1/evals/"+id+"/cancel", "", http.StatusForbidden)["error"])
	c.permissions = []string{"jobs:read", "jobs:write"}
	for _, path := range []string{"", "/" + id, "/" + id + "/results"} {
		require.Equal(t, "forbidden", c.call(t, http.MethodGet, "/v1/evals"+path, "", http.StatusForbidden)["error"])
	}

	// Another workspace's key finds nothing.
	c.permissions = []string{"evals:read", "evals:write"}
	other := newDBFixture(t)
	mine := c.actor
	c.actor = other.actor
	for _, path := range []string{"/" + id, "/" + id + "/results", "/not-an-id"} {
		require.Equal(t, "eval_not_found", c.call(t, http.MethodGet, "/v1/evals"+path, "", http.StatusNotFound)["error"])
	}
	require.Equal(t, "eval_not_found", c.call(t, http.MethodPost, "/v1/evals/"+id+"/cancel", "", http.StatusNotFound)["error"])
	require.Equal(t, "project_not_found", c.call(t, http.MethodPost, "/v1/evals", c.modelsBody(), http.StatusNotFound)["error"])
	require.Empty(t, c.call(t, http.MethodGet, "/v1/evals", "", http.StatusOK)["evals"])
	c.actor = mine

	c.flag.on = false
	require.Equal(t, "feature_unavailable", c.call(t, http.MethodPost, "/v1/evals", c.modelsBody(), http.StatusForbidden)["error"])
	c.call(t, http.MethodGet, "/v1/evals/"+id, "", http.StatusOK)
	c.flag.err = errors.New("WorkOS is down")
	require.Equal(t, "service_unavailable", c.call(t, http.MethodPost, "/v1/evals", c.modelsBody(), http.StatusServiceUnavailable)["error"])
	c.flag.on, c.flag.err = true, nil
	c.queue = nil
	require.Equal(t, "evals_unavailable", c.call(t, http.MethodPost, "/v1/evals", c.modelsBody(), http.StatusServiceUnavailable)["error"])
	require.Equal(t, 1, c.count(t, "eval_runs"))
}
