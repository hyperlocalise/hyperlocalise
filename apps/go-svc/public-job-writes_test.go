package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/publicauth"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// publicJobWrite calls one write route as the given principal, past the credential check that
// public-api-auth_test.go covers.
func publicJobWrite(api *publicJobWritesAPI, fn func(*publicJobWritesAPI) func(*http.Request, projectActor) (any, int, error), principal publicAPIPrincipal, jobID string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodPost, "/v1/jobs/"+jobID+"/action", nil)
	req.SetPathValue("jobId", jobID)
	req = req.WithContext(context.WithValue(req.Context(), publicAPIPrincipalKey{}, principal))
	rec := httptest.NewRecorder()
	api.handle(fn(api)).ServeHTTP(rec, req)
	return rec
}

func decodePublicJobWrite(t *testing.T, rec *httptest.ResponseRecorder) map[string]any {
	t.Helper()
	var body map[string]any
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body), rec.Body.String())
	return body
}

func TestPublicJobWritesRegister(t *testing.T) {
	mux := http.NewServeMux()
	// Registered beside the reads, as main.go does: the patterns must not clash.
	(&publicJobsAPI{auth: &publicAPIAuth{}}).register(mux)
	(&publicJobWritesAPI{auth: &publicAPIAuth{}}).register(mux)

	for _, action := range []string{"claim", "complete", "release", "analysis"} {
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/v1/jobs/job_1/"+action, nil))
		requirePublicAPIError(t, rec, http.StatusUnauthorized, "unauthorized", "Authentication required")
		require.Equal(t, "no-store", rec.Header().Get("Cache-Control"), action)
	}
}

func TestPublicJobWritesRequireJobsWrite(t *testing.T) {
	auth := &publicAPIAuth{}
	api := &publicJobWritesAPI{auth: auth}
	handler := auth.requirePermission("jobs:write", api.handle(func(*http.Request, projectActor) (any, int, error) {
		t.Fatal("the route ran without jobs:write")
		return nil, 0, nil
	}))
	req := httptest.NewRequest(http.MethodPost, "/v1/jobs/job_1/claim", nil)
	req = req.WithContext(context.WithValue(req.Context(), publicAPIPrincipalKey{}, publicAPIPrincipal{
		OrganizationID: "org", UserID: "user", Role: "admin", Permissions: []string{"jobs:read"},
	}))
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	requirePublicAPIError(t, rec, http.StatusForbidden, "forbidden", "Missing required permission: jobs:write")
}

func TestPublicJobWritesHandle(t *testing.T) {
	ran := func(body any, status int, err error) func(*publicJobWritesAPI) func(*http.Request, projectActor) (any, int, error) {
		return func(*publicJobWritesAPI) func(*http.Request, projectActor) (any, int, error) {
			return func(*http.Request, projectActor) (any, int, error) { return body, status, err }
		}
	}
	api := &publicJobWritesAPI{auth: &publicAPIAuth{}, projects: &projectAPI{pool: noRowsPool{}}}
	admin := publicAPIPrincipal{OrganizationID: "org", UserID: "user", Role: "admin", Kind: publicauth.KindPAT}

	t.Run("answers with the route's body and status", func(t *testing.T) {
		rec := publicJobWrite(api, ran(map[string]any{"analysis": map[string]any{"status": "pending"}}, http.StatusAccepted, nil), admin, "job_1")
		require.Equal(t, http.StatusAccepted, rec.Code)
		require.JSONEq(t, `{"analysis":{"status":"pending"}}`, rec.Body.String())
	})

	t.Run("refuses a role that cannot work on jobs", func(t *testing.T) {
		viewer := admin
		viewer.Role = "viewer"
		rec := publicJobWrite(api, ran(nil, http.StatusOK, nil), viewer, "job_1")
		require.Equal(t, http.StatusForbidden, rec.Code)
		require.JSONEq(t, `{"error":"forbidden"}`, rec.Body.String())
	})

	t.Run("answers project errors in the web app's shape", func(t *testing.T) {
		failure := projectFailureDetails(http.StatusConflict, "qa_must_fix_findings", "x", map[string]any{"count": 2})
		rec := publicJobWrite(api, ran(nil, 0, failure), admin, "job_1")
		require.Equal(t, http.StatusConflict, rec.Code)
		require.JSONEq(t, `{"error":"qa_must_fix_findings","message":"x","details":{"count":2}}`, rec.Body.String())
	})

	t.Run("hides other errors", func(t *testing.T) {
		rec := publicJobWrite(api, ran(nil, 0, errors.New("database down")), admin, "job_1")
		require.Equal(t, http.StatusInternalServerError, rec.Code)
		require.JSONEq(t, `{"error":"internal_error","message":"Internal server error"}`, rec.Body.String())
	})

	t.Run("without a database", func(t *testing.T) {
		rec := publicJobWrite(&publicJobWritesAPI{auth: &publicAPIAuth{}}, ran(nil, http.StatusOK, nil), admin, "job_1")
		requirePublicAPIError(t, rec, http.StatusServiceUnavailable, "public_api_unavailable", "Public API is unavailable")
	})
}

func TestPublicActor(t *testing.T) {
	pat := publicActor(publicAPIPrincipal{OrganizationID: "org", UserID: "user", Role: "translator", CredentialID: "key_1", Kind: publicauth.KindPAT})
	require.Equal(t, projectActor{userID: "user", organizationID: "org", role: "translator", credentialID: "key_1", credentialKind: "api_key"}, pat)
	kind, credential := pat.activityActor()
	require.Equal(t, "api_key", kind)
	require.Equal(t, "key_1", credential)

	agent := publicActor(publicAPIPrincipal{OrganizationID: "org", UserID: "user", Role: "admin", CredentialID: "agent_1", Kind: publicauth.KindAgent})
	kind, credential = agent.activityActor()
	require.Equal(t, "agent", kind)
	require.Equal(t, "agent_1", credential)

	kind, credential = projectActor{userID: "user"}.activityActor()
	require.Equal(t, "user", kind)
	require.Empty(t, credential)
}

func TestWithCode(t *testing.T) {
	failure := projectFailureDetails(http.StatusConflict, "qa_must_fix_findings", "Resolve them", map[string]any{"count": 1})
	var got *projectError
	require.ErrorAs(t, withCode(failure, "qa_must_fix_findings", "qa_must_fix_findings", "Fix them"), &got)
	require.Equal(t, &projectError{status: http.StatusConflict, code: "qa_must_fix_findings", message: "Fix them", details: map[string]any{"count": 1}}, got)

	require.ErrorAs(t, withCode(projectFailure(http.StatusForbidden, "not_task_assignee", "Not yours"), "not_task_assignee", "forbidden", ""), &got)
	require.Equal(t, &projectError{status: http.StatusForbidden, code: "forbidden"}, got)

	other := projectJobNotFound()
	require.Same(t, other, withCode(other, "not_task_assignee", "forbidden", ""))
	plain := errors.New("plain")
	require.Same(t, plain, withCode(plain, "not_task_assignee", "forbidden", ""))
}

func TestAnalysedTaskReportStep(t *testing.T) {
	require.Equal(t, "review", analysedTask{kind: "proofread"}.reportStep())
	require.Equal(t, "translation", analysedTask{kind: "translation", workflowTaskStep: "translate"}.reportStep())
	require.Empty(t, analysedTask{kind: "translation"}.reportStep(), "an AI translation job records its own analysis")
	require.Empty(t, analysedTask{kind: "translation", workflowTaskStep: "edit"}.reportStep())
	require.Empty(t, analysedTask{kind: "qa"}.reportStep())
}

// The routes below write to the database: they run in CI.

func publicPrincipalOf(scope *testenv.Scope, role string) publicAPIPrincipal {
	return publicAPIPrincipal{
		OrganizationID: scope.OrganizationID, UserID: scope.UserID, Role: role,
		CredentialID: "key_1", Kind: publicauth.KindPAT, Permissions: []string{"jobs:write"},
	}
}

func TestPublicJobClaimAndRelease(t *testing.T) {
	t.Run("claims and gives back a task in the web app's shape", func(t *testing.T) {
		captureJobActions(t, nil)
		f := newClaimFixture(t)
		api := &publicJobWritesAPI{auth: &publicAPIAuth{}, projects: f.jobs}
		principal := publicPrincipalOf(f.scope, "translator")

		rec := publicJobWrite(api, func(a *publicJobWritesAPI) func(*http.Request, projectActor) (any, int, error) { return a.claim }, principal, f.task)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.JSONEq(t, `{"job":{"id":"`+f.task+`","claimed":true}}`, rec.Body.String())
		me := f.scope.UserID
		require.Equal(t, &me, jobOwner(t, f.scope, f.task))

		rec = publicJobWrite(api, func(a *publicJobWritesAPI) func(*http.Request, projectActor) (any, int, error) { return a.release }, principal, f.task)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.JSONEq(t, `{"job":{"id":"`+f.task+`","claimed":false}}`, rec.Body.String())
		require.Nil(t, jobOwner(t, f.scope, f.task))
	})

	t.Run("keeps the web app's error codes", func(t *testing.T) {
		f := newClaimFixture(t)
		api := &publicJobWritesAPI{auth: &publicAPIAuth{}, projects: f.jobs}
		principal := publicPrincipalOf(f.scope, "translator")
		claim := func(a *publicJobWritesAPI) func(*http.Request, projectActor) (any, int, error) { return a.claim }

		_, err := f.scope.Pool.Exec(t.Context(), `update jobs set owner_user_id = $2, assignee_type = 'user' where id = $1`, f.task, f.other)
		require.NoError(t, err)
		requireJobError(t, publicJobWrite(api, claim, principal, f.task), http.StatusConflict, "task_already_claimed")

		notMine := f.mustTask(t, taskSeed{})
		giveTaskTo(t, f.scope, notMine, "claim", userEntry(f.other))
		rec := publicJobWrite(api, claim, principal, notMine)
		require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
		require.Equal(t, "You are not one of the people this task was given to", decodePublicJobWrite(t, rec)["message"])
	})
}

func TestPublicJobComplete(t *testing.T) {
	complete := func(a *publicJobWritesAPI) func(*http.Request, projectActor) (any, int, error) { return a.complete }

	t.Run("marks an open task for people done", func(t *testing.T) {
		captureJobActions(t, nil)
		f := newTaskFixture(t, "translator")
		me := f.scope.UserID
		task := f.mustTask(t, taskSeed{owner: &me})
		mustEditorCatTranslation(t, f.scope, f.keyID, "fr", "Bonjour", "draft")
		api := &publicJobWritesAPI{auth: &publicAPIAuth{}, projects: f.jobs}

		rec := publicJobWrite(api, complete, publicPrincipalOf(f.scope, "translator"), task)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.JSONEq(t, `{"job":{"id":"`+task+`","status":"succeeded"}}`, rec.Body.String())
	})

	t.Run("refuses someone else's task", func(t *testing.T) {
		f := newClaimFixture(t)
		api := &publicJobWritesAPI{auth: &publicAPIAuth{}, projects: f.jobs}
		principal := publicPrincipalOf(f.scope, "translator")

		someoneElses := f.mustTask(t, taskSeed{owner: &f.other})
		rec := publicJobWrite(api, complete, principal, someoneElses)
		require.NotEqual(t, http.StatusOK, rec.Code, rec.Body.String())
	})

	t.Run("answers job_action_unavailable for a finished task", func(t *testing.T) {
		// An admin sees every job: a translator is shown only their open tasks, so 404.
		f := newTaskFixture(t, "admin")
		api := &publicJobWritesAPI{auth: &publicAPIAuth{}, projects: f.jobs}
		me := f.scope.UserID
		finished := f.mustTask(t, taskSeed{owner: &me, status: "succeeded"})
		rec := publicJobWrite(api, complete, publicPrincipalOf(f.scope, "admin"), finished)
		requireJobError(t, rec, http.StatusConflict, "job_action_unavailable")
		require.Equal(t, "Only an open task for people can be completed", decodePublicJobWrite(t, rec)["message"])
	})
}

func TestPublicJobRestartAnalysis(t *testing.T) {
	restart := func(a *publicJobWritesAPI) func(*http.Request, projectActor) (any, int, error) {
		return a.restartAnalysis
	}
	setup := func(t *testing.T) (taskFixture, *publicJobWritesAPI, publicAPIPrincipal, *jobActionCalls) {
		calls := captureJobActions(t, nil)
		f := newTaskFixture(t, "admin")
		return f, &publicJobWritesAPI{auth: &publicAPIAuth{}, projects: f.jobs}, publicPrincipalOf(f.scope, "admin"), calls
	}
	setAnalysis := func(t *testing.T, f taskFixture, jobID, step, status, age string) {
		t.Helper()
		_, err := f.scope.Pool.Exec(t.Context(), `
            insert into reporting_task_analyses (organization_id, job_id, step, status, updated_at)
            values ($1, $2, $3, $4, now() - $5::interval)
            on conflict (organization_id, job_id, step) do update set status = excluded.status, updated_at = excluded.updated_at`,
			f.scope.OrganizationID, jobID, step, status, age)
		require.NoError(t, err)
	}

	t.Run("starts the analysis of a file task", func(t *testing.T) {
		f, api, principal, calls := setup(t)
		job := f.mustTask(t, taskSeed{locales: `["fr","de"]`})
		setAnalysis(t, f, job, "review", "succeeded", "1 minute")

		rec := publicJobWrite(api, restart, principal, job)
		require.Equal(t, http.StatusAccepted, rec.Code, rec.Body.String())
		require.JSONEq(t, `{"analysis":{"jobId":"`+job+`","step":"review","status":"pending"}}`, rec.Body.String())
		require.Len(t, calls.all(), 1)
		require.Equal(t, "task_analysis_start", calls.all()[0]["action"])
		payload := jobActionPayload(t, calls.all()[0])
		require.NotEmpty(t, payload["repositorySourceFileId"])
		delete(payload, "repositorySourceFileId")
		require.Equal(t, map[string]any{
			"organizationId": f.scope.OrganizationID, "userId": f.scope.UserID, "projectId": f.scope.ProjectID,
			"jobId": job, "step": "review", "sourceLocale": "en", "targetLocales": []any{"fr", "de"},
		}, payload)
	})

	t.Run("analyses a translate task on chosen strings without a file", func(t *testing.T) {
		f, api, principal, calls := setup(t)
		job := f.mustTask(t, taskSeed{kind: "translation", step: "translate"})
		_, err := f.scope.Pool.Exec(t.Context(), `update translation_job_details set type = 'keys' where job_id = $1`, job)
		require.NoError(t, err)

		rec := publicJobWrite(api, restart, principal, job)
		require.Equal(t, http.StatusAccepted, rec.Code, rec.Body.String())
		payload := jobActionPayload(t, calls.all()[0])
		require.Equal(t, "translation", payload["step"])
		require.Nil(t, payload["repositorySourceFileId"])
	})

	t.Run("waits for a running analysis, but not for one that stopped", func(t *testing.T) {
		f, api, principal, calls := setup(t)
		job := f.mustTask(t, taskSeed{})
		setAnalysis(t, f, job, "review", "pending", "1 minute")
		rec := publicJobWrite(api, restart, principal, job)
		require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
		require.Equal(t, "analysis_in_progress", decodePublicJobWrite(t, rec)["error"])
		require.Empty(t, calls.all())

		setAnalysis(t, f, job, "review", "pending", "2 hours")
		require.Equal(t, http.StatusAccepted, publicJobWrite(api, restart, principal, job).Code)
	})

	t.Run("refuses a job it cannot analyse", func(t *testing.T) {
		f, api, principal, calls := setup(t)
		for name, change := range map[string]string{
			"an agent's job":     `update jobs set assignee_type = 'agent' where id = $1`,
			"no target language": `update jobs set input_payload = input_payload - 'targetLocales' where id = $1`,
			"no source language": `update jobs set input_payload = input_payload - 'sourceLocale' where id = $1`,
			"no strings":         `update translation_job_details set source_file_version_id = null where job_id = $1`,
			"another kind":       `update jobs set kind = 'translation' where id = $1`,
			"a provider's job": `insert into external_job_details (job_id, organization_id, provider_kind, external_job_id, external_status, sync_state)
                select id, organization_id, 'crowdin', id, 'todo', 'synced' from jobs where id = $1`,
		} {
			job := f.mustTask(t, taskSeed{})
			_, err := f.scope.Pool.Exec(t.Context(), change, job)
			require.NoError(t, err, name)
			rec := publicJobWrite(api, restart, principal, job)
			require.Equal(t, http.StatusConflict, rec.Code, name+": "+rec.Body.String())
			require.Equal(t, "job_action_unavailable", decodePublicJobWrite(t, rec)["error"], name)
		}
		require.Empty(t, calls.all())
	})

	t.Run("hides a job of another workspace", func(t *testing.T) {
		f, api, principal, _ := setup(t)
		job := f.mustTask(t, taskSeed{})
		other := newTaskFixture(t, "admin")
		principal.OrganizationID, principal.UserID = other.scope.OrganizationID, other.scope.UserID
		rec := publicJobWrite(api, restart, principal, job)
		require.Equal(t, http.StatusNotFound, rec.Code, rec.Body.String())
	})
}
