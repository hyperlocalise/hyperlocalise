package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/evals"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

type fakeEvalPublisher struct {
	messages []evals.Message
	err      error
}

func (f *fakeEvalPublisher) Publish(_ context.Context, message evals.Message) error {
	f.messages = append(f.messages, message)
	return f.err
}

// evalClient calls the eval API as one member.
type evalClient struct {
	t     *testing.T
	scope *testenv.Scope
	h     *handler
}

func (c evalClient) call(method, path, body string, status int) map[string]any {
	c.t.Helper()
	rec := workspaceRequest(c.t, c.h, c.scope, method, c.scope.OrgPath("/evals"+path), body)
	require.Equal(c.t, status, rec.Code, rec.Body.String())
	out := map[string]any{}
	if rec.Body.Len() > 0 {
		require.NoError(c.t, json.Unmarshal(rec.Body.Bytes(), &out))
	}
	return out
}

func (c evalClient) create(path, name, body string) string {
	c.t.Helper()
	created, _ := c.call(http.MethodPost, path, body, http.StatusCreated)[name].(map[string]any)
	id, _ := created["id"].(string)
	require.NotEmpty(c.t, id)
	return id
}

func newEvalClient(t *testing.T, role string) (evalClient, *fakeEvalPublisher) {
	t.Helper()
	scope := testenv.Seed(t, testenv.Options{Role: role, WithProject: true})
	h := workspaceHandler(scope, role, stubWorkspaceFlags{enabled: true})
	queue := &fakeEvalPublisher{}
	h.evalQueue = queue
	return evalClient{t: t, scope: scope, h: h}, queue
}

func (c evalClient) seedApproved(count int) {
	c.t.Helper()
	_, err := c.scope.Pool.Exec(c.t.Context(), `update projects set source_locale = 'en-US', target_locales = '["de-DE"]' where id = $1`, c.scope.ProjectID)
	require.NoError(c.t, err)
	_, err = c.scope.Pool.Exec(c.t.Context(), `
        with keys as (
            insert into project_translation_keys (organization_id, project_id, key, source_text, normalized_source_text)
            select $1::uuid, $2, 'k'||n, 'Text '||n, 'text '||n from generate_series(1, $4::int) n returning id
        )
        insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text, status, reviewed_by_user_id)
        select $1::uuid, $2, id, 'de-DE', 'Approved', 'approved', $3::uuid from keys`,
		c.scope.OrganizationID, c.scope.ProjectID, c.scope.UserID, count)
	require.NoError(c.t, err)
}

func TestEvalRunFromTestSetToBlindReview(t *testing.T) {
	c, queue := newEvalClient(t, "admin")
	c.seedApproved(20)
	setBody := fmt.Sprintf(`{"projectId":%q,"name":"Checkout","targetLocale":"de-DE"}`, c.scope.ProjectID)
	require.Equal(t, "too_few_approved_translations", c.call(http.MethodPost, "/test-sets", setBody, http.StatusConflict)["error"])
	_, err := c.scope.Pool.Exec(t.Context(), `delete from project_translation_keys where project_id = $1`, c.scope.ProjectID)
	require.NoError(t, err)
	c.seedApproved(40)
	setID := c.create("/test-sets", "testSet", setBody)
	sets, _ := c.call(http.MethodGet, "/test-sets", "", http.StatusOK)["testSets"].([]any)
	require.Len(t, sets, 1)
	require.Subset(t, sets[0], map[string]any{"id": setID, "stringCount": 40.0, "estimatedCalls": 160.0, "sourceLocale": "en-US"})
	set, _ := sets[0].(map[string]any)
	require.NotEmpty(t, set["projectName"])

	today := c.create("/versions", "version", `{"name":"Today","model":"openai/gpt-6-luna"}`)
	other := c.create("/versions", "version", `{"name":"With examples","model":"anthropic/claude-sonnet-5","basePrompt":"Be brief.","exampleCount":3}`)
	versions, _ := c.call(http.MethodGet, "/versions", "", http.StatusOK)["versions"].([]any)
	require.Len(t, versions, 2)

	started, _ := c.call(http.MethodPost, "/runs", fmt.Sprintf(`{"testSetId":%q,"baselineVersionId":%q,"candidateVersionId":%q}`, setID, today, other), http.StatusAccepted)["run"].(map[string]any)
	require.Subset(t, started, map[string]any{"status": "preparing", "judgeModel": "google/gemini-3.8-flash", "callLimit": 240.0, "summary": nil})
	runID, _ := started["id"].(string)
	require.Equal(t, []evals.Message{{Kind: evals.KindPrepare, RunID: runID}}, queue.messages)

	// What the Lambda would have written: the candidate won everything but one identical pair.
	_, err = c.scope.Pool.Exec(t.Context(), `
        with chunk as (insert into eval_chunks (run_id, ordinal, status) values ($1::uuid, 0, 'done') returning id)
        insert into eval_results (run_id, test_string_id, chunk_id, baseline, candidate, winner, decided_by)
        select $1::uuid, t.id, chunk.id, jsonb_build_object('text', 'baseline text'), jsonb_build_object('text', 'candidate text'),
            case when t.ordinal = 0 then 'tie' else 'candidate' end, case when t.ordinal = 0 then 'identical' else 'judge' end
        from eval_test_strings t, chunk where t.test_set_id = $2::uuid`, runID, setID)
	require.NoError(t, err)

	page := c.call(http.MethodGet, "/runs/"+runID+"/results?winner=candidate&limit=30", "", http.StatusOK)
	require.Len(t, page["results"], 30)
	require.Subset(t, page["results"].([]any)[0], map[string]any{"referenceFromAI": false})
	require.EqualValues(t, 30, page["nextOffset"])
	page = c.call(http.MethodGet, "/runs/"+runID+"/results?winner=candidate&limit=30&offset=30", "", http.StatusOK)
	require.Len(t, page["results"], 9)
	require.Nil(t, page["nextOffset"])

	// A person sees two texts, the versions on changing sides, and nothing that names them.
	judged, sides := 0, map[bool]int{}
	for {
		pairs, _ := c.call(http.MethodGet, "/runs/"+runID+"/blind-pairs", "", http.StatusOK)["pairs"].([]any)
		if len(pairs) == 0 {
			break
		}
		for _, raw := range pairs {
			pair, _ := raw.(map[string]any)
			require.Len(t, pair, 5)
			require.NotEmpty(t, pair["key"])
			candidateFirst := pair["first"] == "candidate text"
			sides[candidateFirst]++
			choice := "second"
			if candidateFirst {
				choice = "first"
			}
			id, _ := pair["stringId"].(string)
			c.call(http.MethodPut, "/runs/"+runID+"/choices/"+id, fmt.Sprintf(`{"choice":%q}`, choice), http.StatusNoContent)
			judged++
		}
	}
	require.Equal(t, 39, judged)
	require.Positive(t, sides[true])
	require.Positive(t, sides[false])
	one := c.call(http.MethodGet, "/runs/"+runID, "", http.StatusOK)
	require.Subset(t, one["judgeCheck"], map[string]any{"status": "trusted", "choices": 39.0, "choicesNeeded": 31.0, "people": 1.0, "possible": true, "agreement": 1.0})
	require.Equal(t, map[string]any{runID: one["judgeCheck"]}, c.call(http.MethodGet, "/runs", "", http.StatusOK)["judgeChecks"])
	// The page names what a run compared, also when newer versions fill the list.
	c.create("/versions", "version", `{"name":"Newer","model":"openai/gpt-6-luna"}`)
	for _, answer := range []map[string]any{one, c.call(http.MethodGet, "/runs", "", http.StatusOK)} {
		require.Len(t, answer["versions"], 2)
		require.Len(t, answer["testSets"], 1)
	}

	require.Contains(t, one, "costs")
	export := workspaceRequest(t, c.h, c.scope, http.MethodGet, c.scope.OrgPath("/evals/runs/"+runID+"/export"), "")
	require.Equal(t, http.StatusOK, export.Code)
	require.Equal(t, "text/csv; charset=utf-8", export.Header().Get("Content-Type"))
	require.Contains(t, export.Header().Get("Content-Disposition"), ".csv")
	require.Equal(t, 41, strings.Count(export.Body.String(), "\r\n"))

	require.Subset(t, c.call(http.MethodPost, "/runs/"+runID+"/cancel", "", http.StatusOK)["run"], map[string]any{"status": "cancelled"})
	c.call(http.MethodPost, "/runs/"+runID+"/cancel", "", http.StatusConflict)

	// Another workspace sees nothing of it.
	stranger, _ := newEvalClient(t, "admin")
	for _, path := range []string{"", "/results", "/blind-pairs", "/export"} {
		stranger.call(http.MethodGet, "/runs/"+runID+path, "", http.StatusNotFound)
	}
	stranger.call(http.MethodPost, "/runs/"+runID+"/cancel", "", http.StatusNotFound)
	pairID := ""
	require.NoError(t, c.scope.Pool.QueryRow(t.Context(), `select test_string_id::text from eval_results where run_id = $1 and decided_by = 'judge' limit 1`, runID).Scan(&pairID))
	stranger.call(http.MethodPut, "/runs/"+runID+"/choices/"+pairID, `{"choice":"first"}`, http.StatusNotFound)
	stranger.call(http.MethodPost, "/runs", fmt.Sprintf(`{"testSetId":%q,"baselineVersionId":%q,"candidateVersionId":%q}`, setID, today, other), http.StatusNotFound)
	stranger.call(http.MethodPost, "/test-sets", setBody, http.StatusNotFound)
}

// A reviewer helps to check the judge of a run in their project, and sees nothing else of it.
func TestReviewersOnlyComparePairs(t *testing.T) {
	c, _ := newEvalClient(t, "admin")
	c.seedApproved(30)
	setID := c.create("/test-sets", "testSet", fmt.Sprintf(`{"projectId":%q,"name":"Set","targetLocale":"de-DE"}`, c.scope.ProjectID))
	a := c.create("/versions", "version", `{"name":"A","model":"openai/a"}`)
	b := c.create("/versions", "version", `{"name":"B","model":"openai/b"}`)
	run, _ := c.call(http.MethodPost, "/runs", fmt.Sprintf(`{"testSetId":%q,"baselineVersionId":%q,"candidateVersionId":%q}`, setID, a, b), http.StatusAccepted)["run"].(map[string]any)
	runID, _ := run["id"].(string)
	exec := func(sql string, args ...any) {
		t.Helper()
		_, err := c.scope.Pool.Exec(t.Context(), sql, args...)
		require.NoError(t, err)
	}
	exec(`
        with chunk as (insert into eval_chunks (run_id, ordinal, status) values ($1::uuid, 0, 'done') returning id)
        insert into eval_results (run_id, test_string_id, chunk_id, baseline, candidate, winner, decided_by)
        select $1::uuid, t.id, chunk.id, '{"text":"a"}', '{"text":"b"}', 'candidate', 'judge'
        from eval_test_strings t, chunk where t.test_set_id = $2::uuid`, runID, setID)
	stringID := ""
	require.NoError(t, c.scope.Pool.QueryRow(t.Context(), `select test_string_id::text from eval_results where run_id = $1 limit 1`, runID).Scan(&stringID))
	pairs, choice := "/runs/"+runID+"/blind-pairs", "/runs/"+runID+"/choices/"+stringID

	as := func(role string) evalClient {
		exec(`update organization_memberships set role = $3 where organization_id = $1 and user_id = $2`, c.scope.OrganizationID, c.scope.UserID, role)
		member := c
		member.h = workspaceHandler(c.scope, role, stubWorkspaceFlags{enabled: true})
		return member
	}
	// Not in the project's team, the run doesn't exist for them.
	exec(`delete from team_memberships where user_id = $1`, c.scope.UserID)
	reviewer := as("reviewer")
	reviewer.call(http.MethodGet, pairs, "", http.StatusNotFound)
	reviewer.call(http.MethodPut, choice, `{"choice":"first"}`, http.StatusNotFound)

	// With a grant for another language, they may open the project but not compare.
	exec(`insert into project_access_grants (organization_id, project_id, user_id, role, locales) values ($1, $2, $3, 'reviewer', '{fr-FR}')`,
		c.scope.OrganizationID, c.scope.ProjectID, c.scope.UserID)
	reviewer.call(http.MethodGet, pairs, "", http.StatusForbidden)

	exec(`update project_access_grants set locales = '{de-DE}' where project_id = $1`, c.scope.ProjectID)
	answer := reviewer.call(http.MethodGet, pairs, "", http.StatusOK)
	require.Len(t, answer["pairs"], 20)
	require.Subset(t, answer, map[string]any{"sourceLocale": "en-US", "targetLocale": "de-DE"})
	reviewer.call(http.MethodPut, choice, `{"choice":"tie"}`, http.StatusNoContent)
	for _, path := range []string{"/runs", "/runs/" + runID, "/runs/" + runID + "/results", "/versions", "/test-sets"} {
		reviewer.call(http.MethodGet, path, "", http.StatusForbidden)
	}
	// Someone who only translates can't approve either.
	as("translator").call(http.MethodGet, pairs, "", http.StatusForbidden)

	require.Subset(t, as("admin").call(http.MethodGet, "/runs/"+runID, "", http.StatusOK)["judgeCheck"], map[string]any{"people": 1.0, "choices": 0.0})
}

func TestEvalRunIsRefused(t *testing.T) {
	c, queue := newEvalClient(t, "admin")
	c.seedApproved(30)
	setID := c.create("/test-sets", "testSet", fmt.Sprintf(`{"projectId":%q,"name":"Set","targetLocale":"de-DE"}`, c.scope.ProjectID))
	a := c.create("/versions", "version", `{"name":"A","model":"openai/a"}`)
	b := c.create("/versions", "version", `{"name":"B","model":"openai/b"}`)
	body := func(extra string) string {
		return fmt.Sprintf(`{"testSetId":%q,"baselineVersionId":%q,"candidateVersionId":%q%s}`, setID, a, b, extra)
	}
	for extra, code := range map[string]string{
		`,"judgeModel":"openai/c"`: "judge_not_independent",
		`,"judgeModel":"no model"`: "invalid_model",
		`,"callLimit":0`:           "invalid_call_limit",
		`,"callLimit":100000`:      "invalid_call_limit",
	} {
		require.Equal(t, code, c.call(http.MethodPost, "/runs", body(extra), http.StatusBadRequest)["error"], extra)
	}
	require.Empty(t, queue.messages)

	queue.err = errors.New("queue down")
	c.call(http.MethodPost, "/runs", body(""), http.StatusServiceUnavailable)
	runs, _ := c.call(http.MethodGet, "/runs", "", http.StatusOK)["runs"].([]any)
	require.Len(t, runs, 1)
	require.Subset(t, runs[0], map[string]any{"status": "failed", "failureCode": evals.CodeQueueUnavailable})

	queue.err = nil
	for range evals.MaxWorkingRuns {
		c.call(http.MethodPost, "/runs", body(""), http.StatusAccepted)
	}
	require.Equal(t, "too_many_eval_runs", c.call(http.MethodPost, "/runs", body(""), http.StatusConflict)["error"])

	_, err := c.scope.Pool.Exec(t.Context(), `update projects set ai_disabled = true where id = $1`, c.scope.ProjectID)
	require.NoError(t, err)
	require.Equal(t, "ai_disabled", c.call(http.MethodPost, "/runs", body(""), http.StatusForbidden)["error"])

	c.h.evalQueue = nil
	c.call(http.MethodPost, "/runs", body(""), http.StatusServiceUnavailable)
}

func TestEvalBatchComparesSeveralLanguages(t *testing.T) {
	c, queue := newEvalClient(t, "admin")
	c.seedApproved(40)
	_, err := c.scope.Pool.Exec(t.Context(), `update projects set target_locales = '["de-DE","fr-FR","it-IT","es-ES","ja-JP","ko-KR"]' where id = $1`, c.scope.ProjectID)
	require.NoError(t, err)
	_, err = c.scope.Pool.Exec(t.Context(), `
        insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text, status, reviewed_by_user_id)
        select organization_id, project_id, translation_key_id, l, text, status, reviewed_by_user_id
        from project_translations, unnest('{fr-FR,it-IT,es-ES,ja-JP}'::text[]) l where project_id = $1`, c.scope.ProjectID)
	require.NoError(t, err)
	today := c.create("/versions", "version", `{"name":"Today","model":"openai/a"}`)
	other := c.create("/versions", "version", `{"name":"Other","model":"anthropic/b"}`)
	body := func(baseline string, locales ...string) string {
		languages := []string{}
		for _, locale := range locales {
			languages = append(languages, fmt.Sprintf(`{"targetLocale":%q,"name":"Set %s"}`, locale, locale))
		}
		return fmt.Sprintf(`{"projectId":%q,"size":100,"languages":[%s],"baselineVersionId":%q,"candidateVersionId":%q}`,
			c.scope.ProjectID, strings.Join(languages, ","), baseline, other)
	}
	require.Equal(t, "invalid_languages", c.call(http.MethodPost, "/batches", body(today), http.StatusBadRequest)["error"])
	require.Equal(t, "invalid_languages", c.call(http.MethodPost, "/batches", body(today, "de-DE", "de-DE"), http.StatusBadRequest)["error"])
	require.Equal(t, "same_version", c.call(http.MethodPost, "/batches", body(other, "de-DE"), http.StatusBadRequest)["error"])
	require.Equal(t, "invalid_target_locale", c.call(http.MethodPost, "/batches", body(today, "de-DE", "pt-PT"), http.StatusBadRequest)["error"])
	require.Equal(t, "too_few_approved_translations", c.call(http.MethodPost, "/batches", body(today, "ko-KR"), http.StatusConflict)["error"])
	require.Empty(t, queue.messages)

	batch, _ := c.call(http.MethodPost, "/batches", body(today, "de-DE", "fr-FR", "it-IT", "es-ES", "ja-JP", "ko-KR"), http.StatusAccepted)["batch"].(map[string]any)
	require.Equal(t, []any{"ko-KR"}, batch["skippedLocales"])
	path := fmt.Sprintf("/batches/%s", batch["id"])
	read := func() (runs []map[string]any, waiting int) {
		t.Helper()
		answer := c.call(http.MethodGet, path, "", http.StatusOK)
		require.Len(t, answer["versions"], 2)
		require.Len(t, answer["testSets"], 5)
		for _, raw := range answer["runs"].([]any) {
			run := raw.(map[string]any)
			require.Equal(t, batch["id"], run["batchId"])
			if run["waiting"] == true {
				waiting++
			}
			runs = append(runs, run)
		}
		return runs, waiting
	}
	runs, waiting := read()
	require.Len(t, runs, 5)
	require.Equal(t, 2, waiting)
	require.Len(t, queue.messages, evals.MaxWorkingRuns)

	// One that ends makes room for one that waits.
	c.call(http.MethodPost, "/runs/"+queue.messages[0].RunID+"/cancel", "", http.StatusOK)
	_, waiting = read()
	require.Equal(t, 1, waiting)
	require.Len(t, queue.messages, evals.MaxWorkingRuns+1)

	stranger, _ := newEvalClient(t, "admin")
	stranger.call(http.MethodGet, path, "", http.StatusNotFound)
	stranger.call(http.MethodPost, path+"/cancel", "", http.StatusNotFound)
	c.call(http.MethodPost, path+"/cancel", "", http.StatusNoContent)
	runs, _ = read()
	for _, run := range runs {
		require.Equal(t, "cancelled", run["status"])
	}
	c.call(http.MethodPost, path+"/cancel", "", http.StatusConflict)
	require.Len(t, queue.messages, evals.MaxWorkingRuns+1)
}

func TestEvalsNeedTheFlagAndAccessToEveryProject(t *testing.T) {
	c, _ := newEvalClient(t, "localization_manager")
	c.call(http.MethodGet, "/runs", "", http.StatusOK)
	c.h.workspace.flags = stubWorkspaceFlags{enabled: false}
	c.call(http.MethodGet, "/runs", "", http.StatusForbidden)
	for _, role := range []string{"developer", "reviewer", "translator"} {
		member, _ := newEvalClient(t, role)
		member.call(http.MethodGet, "/runs", "", http.StatusForbidden)
	}
}
