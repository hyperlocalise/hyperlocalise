package main

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/stretchr/testify/require"
)

const (
	runTestAutomationID = "0b8e7c4e-9a55-4c0b-8d0e-0d8a3c1f7a01"
	runTestRunID        = "0b8e7c4e-9a55-4c0b-8d0e-0d8a3c1f7a02"
)

// automationWebApp is the web app answering each workflow action by name.
type automationWebApp struct {
	answers map[string]automationWebAnswer
	calls   []map[string]any
}

type automationWebAnswer struct {
	status int
	body   string
}

func newAutomationWebApp(t *testing.T, answers map[string]automationWebAnswer) *automationWebApp {
	t.Helper()
	web := &automationWebApp{answers: answers}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var call map[string]any
		_ = json.NewDecoder(r.Body).Decode(&call)
		web.calls = append(web.calls, call)
		answer := web.answers[call["action"].(string)]
		if answer.status == 0 {
			answer = automationWebAnswer{400, `{"error":"unknown_automation_action"}`}
		}
		w.WriteHeader(answer.status)
		_, _ = w.Write([]byte(answer.body))
	}))
	t.Cleanup(server.Close)
	t.Setenv("WORKOS_COOKIE_PASSWORD", "test-cookie")
	t.Setenv("HYPERLOCALISE_WEB_INTERNAL_URL", server.URL)
	return web
}

func (web *automationWebApp) actions() []string {
	actions := make([]string, 0, len(web.calls))
	for _, call := range web.calls {
		actions = append(actions, call["action"].(string))
	}
	return actions
}

func automationRunRequest(body string) *http.Request {
	r := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(body))
	r.SetPathValue("automationId", runTestAutomationID)
	r.SetPathValue("visualWorkflowId", runTestAutomationID)
	return r
}

func automationRow(status string) dbStep {
	now := time.Now()
	object := []byte(`{}`)
	return dbStep{op: opQueryRow, scan: []any{
		runTestAutomationID, "org_1", nil, status, "agent", "Nightly", "Translate.", "model", nil,
		object, object, object, []byte(`[]`), object, 1, nil, now, now, nil, nil, nil,
	}}
}

func automationRunRow(status, outputSummary string) dbStep {
	now := time.Now()
	return dbStep{op: opQueryRow, scan: []any{
		runTestRunID, runTestAutomationID, "org_1", "manual", status, "stored-key",
		[]byte(`{}`), []byte(outputSummary), nil, nil, nil, nil, now, now,
	}}
}

func visualWorkflowRow(status string) dbStep {
	now := time.Now()
	return dbStep{op: opQueryRow, scan: []any{
		runTestAutomationID, "org_1", nil, nil, status, "Flow", []byte(`{}`), 2, 1, 2, []byte(`{}`), nil, nil, now, now,
	}}
}

func visualRunRow(status string) dbStep {
	now := time.Now()
	return dbStep{op: opQueryRow, scan: []any{
		runTestRunID, runTestRunID, nil, nil, runTestAutomationID, "org_1", "manual", "live", nil, status, "stored-key",
		2, []byte(`{}`), []byte(`{}`), nil, nil, nil, now, now,
	}}
}

func TestRunWorkspaceAutomationSavesThenStarts(t *testing.T) {
	actor := automationActor{userID: uuid.NewString(), organizationID: "org_1", role: "admin"}
	inserted := dbStep{op: opExec, tag: pgconn.NewCommandTag("INSERT 0 1")}
	repeated := dbStep{op: opExec, tag: pgconn.NewCommandTag("INSERT 0 0")}
	failed := dbStep{op: opExec, tag: pgconn.NewCommandTag("UPDATE 1")}
	prepared := automationWebAnswer{200, `{"result":{"idempotencyKey":"stored-key","inputSnapshot":{"a":1},"skipReason":null}}`}
	const prepare, start = "workspace_automation_run_prepare", "workspace_automation_run_start"

	for _, tc := range []struct {
		name     string
		prepared automationWebAnswer
		start    automationWebAnswer
		steps    []dbStep
		actions  []string
		dispatch map[string]any
		status   int
		fails    string
	}{
		{
			name: "started", prepared: prepared, start: automationWebAnswer{200, `{"result":{"started":true}}`},
			steps: []dbStep{inserted, automationRunRow("queued", `{}`)}, actions: []string{prepare, start},
			dispatch: map[string]any{"outcome": "enqueued", "runId": runTestRunID, "inserted": true},
		},
		{
			name: "one that did not start is marked failed", prepared: prepared,
			start: automationWebAnswer{503, `{"error":"workflow_queue_unavailable"}`},
			steps: []dbStep{inserted, automationRunRow("queued", `{}`), failed}, actions: []string{prepare, start},
			status: http.StatusServiceUnavailable, fails: "workspace_automation_queue_unavailable",
		},
		{
			name: "after a lost answer it stays queued", prepared: prepared, start: automationWebAnswer{502, `bad gateway`},
			steps: []dbStep{inserted, automationRunRow("queued", `{}`)}, actions: []string{prepare, start},
			dispatch: map[string]any{"outcome": "enqueued", "runId": runTestRunID, "inserted": true},
		},
		{
			name: "the same request again finds the started run", prepared: prepared,
			start: automationWebAnswer{200, `{"result":{"started":false}}`},
			steps: []dbStep{repeated, automationRunRow("queued", `{}`)}, actions: []string{prepare, start},
			dispatch: map[string]any{"outcome": "enqueued", "runId": runTestRunID, "inserted": false},
		},
		{
			name: "the same request again after the run ended starts nothing", prepared: prepared,
			steps: []dbStep{repeated, automationRunRow("succeeded", `{}`)}, actions: []string{prepare},
			dispatch: map[string]any{"outcome": "enqueued", "runId": runTestRunID, "inserted": false},
		},
		{
			name:     "a skipped run is saved but not started",
			prepared: automationWebAnswer{200, `{"result":{"idempotencyKey":"stored-key","inputSnapshot":{},"skipReason":"contentful_entry_id_missing"}}`},
			steps:    []dbStep{inserted, automationRunRow("skipped", `{"skipReason":"contentful_entry_id_missing"}`)},
			actions:  []string{prepare},
			dispatch: map[string]any{"outcome": "skipped", "runId": runTestRunID, "inserted": true, "skipReason": "contentful_entry_id_missing"},
		},
		{
			name:     "a refusal saves nothing",
			prepared: automationWebAnswer{400, `{"error":"manual_run_not_supported"}`}, actions: []string{prepare},
			status: http.StatusBadRequest, fails: "manual_run_not_supported",
		},
		{
			name: "paused while it was being worked out", prepared: prepared,
			steps: []dbStep{repeated, {op: opQueryRow, err: pgx.ErrNoRows}}, actions: []string{prepare},
			status: http.StatusBadRequest, fails: "manual_run_not_supported",
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			web := newAutomationWebApp(t, map[string]automationWebAnswer{prepare: tc.prepared, start: tc.start})
			pool := &scriptPool{steps: append([]dbStep{automationRow("active")}, tc.steps...)}
			result, status, err := (&automationAPI{pool: pool}).createWorkspaceAutomationRun(automationRunRequest(`{"idempotencyKey":"click-1"}`), actor)
			require.NoError(t, pool.failed)
			require.Equal(t, len(pool.steps), pool.n)
			require.Equal(t, tc.actions, web.actions())
			if tc.fails != "" {
				requireAutomationWorkflowFailure(t, err, tc.status, tc.fails)
				return
			}
			require.NoError(t, err)
			require.Equal(t, http.StatusAccepted, status)
			require.Equal(t, tc.dispatch, result.(map[string]any)["dispatch"])
			if len(web.calls) == 2 {
				require.Equal(t, map[string]any{
					"organizationId": "org_1", "userId": actor.userID, "workosUserId": "", "runId": runTestRunID,
				}, web.calls[1]["payload"], "a start only names the run")
			}
		})
	}
}

func TestRunWorkspaceAutomationRefusals(t *testing.T) {
	web := newAutomationWebApp(t, nil)
	actor := automationActor{userID: uuid.NewString(), organizationID: "org_1", role: "admin"}
	run := func(step dbStep) error {
		_, _, err := (&automationAPI{pool: &scriptPool{steps: []dbStep{step}}}).createWorkspaceAutomationRun(automationRunRequest(`{}`), actor)
		return err
	}
	requireAutomationWorkflowFailure(t, run(dbStep{op: opQueryRow, err: pgx.ErrNoRows}), http.StatusNotFound, "workspace_automation_not_found")
	requireAutomationWorkflowFailure(t, run(automationRow("archived")), http.StatusBadRequest, "workspace_automation_archived")
	require.Empty(t, web.calls)
}

func TestRunVisualWorkflowSavesThenStarts(t *testing.T) {
	actor := automationActor{userID: uuid.NewString(), organizationID: "org_1", role: "admin"}
	inserted := dbStep{op: opExec, tag: pgconn.NewCommandTag("INSERT 0 1")}
	repeated := dbStep{op: opExec, tag: pgconn.NewCommandTag("INSERT 0 0")}
	prepared := automationWebAnswer{200, `{"result":{"idempotencyKey":"stored-key","definitionVersion":2,"mode":"live","realNodeIds":null,"encryptedPayload":{"ciphertext":"x"},"inputSnapshot":{}}}`}
	started := automationWebAnswer{200, `{"result":{"started":true}}`}
	const start = "visual_workflow_run_start"

	for _, tc := range []struct {
		name     string
		test     bool
		start    automationWebAnswer
		save     dbStep
		status   string
		enqueued bool
		events   int
		calls    int
	}{
		{"a run of the published version", false, started, inserted, "queued", true, 1, 2},
		{"a test run is not activity", true, started, inserted, "queued", true, 0, 2},
		{"one that did not start waits for the recovery cron", false, automationWebAnswer{503, `{"error":"workflow_queue_unavailable"}`}, inserted, "queued", false, 1, 2},
		{"after a lost answer it stays queued", false, automationWebAnswer{502, ``}, inserted, "queued", false, 1, 2},
		{"the same request again does not repeat the activity", false, automationWebAnswer{200, `{"result":{"started":false}}`}, repeated, "queued", false, 0, 2},
		{"the same request again after the run ended starts nothing", false, started, repeated, "succeeded", false, 0, 1},
	} {
		t.Run(tc.name, func(t *testing.T) {
			web := newAutomationWebApp(t, map[string]automationWebAnswer{
				"visual_workflow_run_prepare": prepared, "visual_workflow_test_prepare": prepared, start: tc.start,
			})
			pool := &scriptPool{steps: []dbStep{visualWorkflowRow("active"), tc.save, visualRunRow(tc.status)}}
			activity := &recordingActivityLogPublisher{}
			api := &automationAPI{pool: pool, activityLog: activity}
			handler, prepare := api.createVisualWorkflowRun, "visual_workflow_run_prepare"
			if tc.test {
				handler, prepare = api.testVisualWorkflow, "visual_workflow_test_prepare"
			}
			result, status, err := handler(automationRunRequest(`{"idempotencyKey":"click-1"}`), actor)
			require.NoError(t, err)
			require.NoError(t, pool.failed)
			require.Equal(t, len(pool.steps), pool.n)
			require.Equal(t, http.StatusAccepted, status)
			require.Equal(t, map[string]any{"runId": runTestRunID, "enqueued": tc.enqueued}, result.(map[string]any)["dispatch"])
			require.Equal(t, []string{prepare, start}[:tc.calls], web.actions())
			require.Len(t, activity.recorded(), tc.events)
		})
	}
}

func TestRunVisualWorkflowRefusals(t *testing.T) {
	actor := automationActor{userID: uuid.NewString(), organizationID: "org_1", role: "admin"}
	run := func(steps ...dbStep) error {
		pool := &scriptPool{steps: steps}
		_, _, err := (&automationAPI{pool: pool}).createVisualWorkflowRun(automationRunRequest(`{}`), actor)
		require.NoError(t, pool.failed)
		require.Equal(t, len(steps), pool.n)
		return err
	}
	const prepare = "visual_workflow_run_prepare"
	web := newAutomationWebApp(t, map[string]automationWebAnswer{prepare: {400, `{"error":"workflow_not_published"}`}})
	requireAutomationWorkflowFailure(t, run(visualWorkflowRow("archived")), http.StatusNotFound, "visual_workflow_not_found")
	require.Empty(t, web.calls)
	requireAutomationWorkflowFailure(t, run(visualWorkflowRow("active")), http.StatusBadRequest, "workflow_not_published")
	web.answers[prepare] = automationWebAnswer{200, `{"result":{"idempotencyKey":"stored-key"}}`}
	require.ErrorContains(t, run(visualWorkflowRow("active")), "incomplete answer")
	down := errors.New("database down")
	web.answers[prepare] = automationWebAnswer{200, `{"result":{"idempotencyKey":"k","definitionVersion":1,"mode":"live","encryptedPayload":{"a":1}}}`}
	require.ErrorIs(t, run(visualWorkflowRow("active"), dbStep{op: opExec, err: down}), down)
}

func TestAutomationWorkflowNotStarted(t *testing.T) {
	newAutomationWebApp(t, map[string]automationWebAnswer{
		"refused": {409, `<html>`}, "unqueued": {503, `{"error":"workflow_queue_unavailable"}`}, "unknown": {500, `oops`},
	})
	for action, want := range map[string]bool{"refused": true, "unqueued": true, "unknown": false} {
		_, _, err := callAutomationWorkflow(t.Context(), action, nil)
		require.Error(t, err)
		require.Equal(t, want, automationWorkflowNotStarted(err), action)
	}
	require.False(t, automationWorkflowNotStarted(nil))
}
