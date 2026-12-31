package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/nativejob"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

// jobActionCalls records what go-svc asked the web app's job action bridge for, answering each
// action with the result given for it.
type jobActionCalls struct {
	mu    sync.Mutex
	calls []map[string]any
}

func (c *jobActionCalls) all() []map[string]any {
	c.mu.Lock()
	defer c.mu.Unlock()
	return append([]map[string]any(nil), c.calls...)
}

func captureJobActions(t *testing.T, results map[string]any) *jobActionCalls {
	t.Helper()
	calls := &jobActionCalls{}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		require.Equal(t, jobWorkflowPath, r.URL.Path)
		var body map[string]any
		require.NoError(t, json.NewDecoder(r.Body).Decode(&body))
		calls.mu.Lock()
		calls.calls = append(calls.calls, body)
		calls.mu.Unlock()
		action, _ := body["action"].(string)
		result, ok := results[action]
		if !ok {
			result = map[string]any{}
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{"result": result})
	}))
	t.Cleanup(server.Close)
	t.Setenv("HYPERLOCALISE_WEB_INTERNAL_URL", server.URL)
	t.Setenv("WORKOS_COOKIE_PASSWORD", "test-cookie")
	t.Setenv("HYPERLOCALISE_PUBLIC_APP_URL", "")
	return calls
}

func jobActionPayload(t *testing.T, call map[string]any) map[string]any {
	t.Helper()
	payload, ok := call["payload"].(map[string]any)
	require.True(t, ok, "%v", call)
	return payload
}

func requireJobError(t *testing.T, rec *httptest.ResponseRecorder, status int, code string) {
	t.Helper()
	require.Equal(t, status, rec.Code, rec.Body.String())
	var body struct {
		Error string `json:"error"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, code, body.Error)
}

func jobOwner(t *testing.T, scope *testenv.Scope, jobID string) *string {
	t.Helper()
	var owner *string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select owner_user_id::text from jobs where id = $1`, jobID).Scan(&owner))
	return owner
}

func jobChangeCount(t *testing.T, scope *testenv.Scope, jobID, changeType string) int {
	t.Helper()
	var count int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
        select count(*) from job_change_events where job_id = $1 and type = $2`, jobID, changeType).Scan(&count))
	return count
}

// jobDetailChanges lists the field changes in a job's Activity, oldest first.
func jobDetailChanges(t *testing.T, scope *testenv.Scope, jobID string) []map[string]any {
	t.Helper()
	rows, err := scope.Pool.Query(t.Context(), `
        select payload from job_events where job_id = $1 and type = $2 order by created_at, id`, jobID, jobDetailsChangedEvent)
	require.NoError(t, err)
	changes, err := pgx.CollectRows(rows, pgx.RowTo[map[string]any])
	require.NoError(t, err)
	return changes
}

// giveTaskTo gives a task to the people and teams named, to be claimed or given out by mode,
// with nobody owning it.
func giveTaskTo(t *testing.T, scope *testenv.Scope, jobID, mode string, entries ...taskAudienceEntry) {
	t.Helper()
	_, err := scope.Pool.Exec(t.Context(), `
        update jobs set owner_user_id = null, assignee_type = null, assignment_mode = $2::job_assignment_mode
        where id = $1`, jobID, mode)
	require.NoError(t, err)
	tx, err := scope.Pool.Begin(t.Context())
	require.NoError(t, err)
	require.NoError(t, replaceTaskAudience(t.Context(), tx, scope.OrganizationID, jobID, entries))
	require.NoError(t, tx.Commit(t.Context()))
}

func userEntry(userID string) taskAudienceEntry { return taskAudienceEntry{Kind: "user", ID: userID} }

func teamEntry(teamID string) taskAudienceEntry { return taskAudienceEntry{Kind: "team", ID: teamID} }

// asTeamMember makes the fixture's person a plain member of their vendor team, not its manager.
func (f teamTaskFixture) asTeamMember(t *testing.T) teamTaskFixture {
	t.Helper()
	_, err := f.scope.Pool.Exec(t.Context(), `update team_memberships set role = 'member' where team_id = $1 and user_id = $2`, f.teamID, f.scope.UserID)
	require.NoError(t, err)
	return f
}

func (f teamTaskFixture) handOut(jobID string, owner *string) *httptest.ResponseRecorder {
	return projectMutationRequest(f.jobs, f.scope, http.MethodPost, f.scope.OrgPath("/jobs/"+jobID+"/hand-out"),
		map[string]any{"ownerUserId": owner})
}

func TestOrgJobHandOut(t *testing.T) {
	t.Run("is handed by the team's manager to a person in the team, and back to the team", func(t *testing.T) {
		f := newTeamTaskFixture(t)

		rec := f.handOut(f.task, &f.teammate)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.JSONEq(t, `{"job":{"id":"`+f.task+`","ownerUserId":"`+f.teammate+`"}}`, rec.Body.String())
		require.Equal(t, &f.teammate, jobOwner(t, f.scope, f.task))
		require.Equal(t, 1, jobChangeCount(t, f.scope, f.task, "job.assignee_changed"))

		me := f.scope.UserID
		require.Equal(t, http.StatusOK, f.handOut(f.task, &me).Code)
		require.Equal(t, &me, jobOwner(t, f.scope, f.task))

		require.Equal(t, http.StatusOK, f.handOut(f.task, nil).Code)
		require.Nil(t, jobOwner(t, f.scope, f.task))

		team := map[string]any{"kind": "audience", "teamIds": []any{f.teamID}}
		teammate, self := map[string]any{"kind": "user", "userId": f.teammate}, map[string]any{"kind": "user", "userId": me}
		require.Equal(t, []map[string]any{
			{"field": "assignee", "from": team, "to": teammate},
			{"field": "assignee", "from": teammate, "to": self},
			{"field": "assignee", "from": self, "to": team},
		}, jobDetailChanges(t, f.scope, f.task))
	})

	t.Run("changes nothing when handed to where it already is", func(t *testing.T) {
		f := newTeamTaskFixture(t)
		require.Equal(t, http.StatusOK, f.handOut(f.task, &f.teammate).Code)
		var handedAt time.Time
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select updated_at from jobs where id = $1`, f.task).Scan(&handedAt))

		rec := f.handOut(f.task, &f.teammate)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.JSONEq(t, `{"job":{"id":"`+f.task+`","ownerUserId":"`+f.teammate+`"}}`, rec.Body.String())
		var after time.Time
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select updated_at from jobs where id = $1`, f.task).Scan(&after))
		require.True(t, handedAt.Equal(after))
		require.Equal(t, 1, jobChangeCount(t, f.scope, f.task, "job.assignee_changed"))
	})

	t.Run("is not handed to anyone outside the team, nor to someone whose role only reads", func(t *testing.T) {
		f := newTeamTaskFixture(t)
		outsider := f.mustOtherMember(t)
		requireJobError(t, f.handOut(f.task, &outsider), http.StatusBadRequest, "assignee_not_assignable")

		_, err := f.scope.Pool.Exec(t.Context(), `update organization_memberships set role = 'member' where user_id = $1`, f.teammate)
		require.NoError(t, err)
		requireJobError(t, f.handOut(f.task, &f.teammate), http.StatusBadRequest, "assignee_not_assignable")
		require.Nil(t, jobOwner(t, f.scope, f.task))
	})

	t.Run("is not handed to someone left out of it, nor to whoever did an earlier step", func(t *testing.T) {
		f := newTeamTaskFixture(t)
		ctx := t.Context()
		// translate (the teammate) -> edit (nobody yet) -> this task, which wants a reviewer
		// from outside the whole chain.
		translate, edit := "job_"+uuid.NewString(), "job_"+uuid.NewString()
		for _, job := range []struct {
			id    string
			after *string
			owner *string
		}{{translate, nil, &f.teammate}, {edit, &translate, nil}} {
			_, err := f.scope.Pool.Exec(ctx, `
                insert into jobs (id, organization_id, project_id, kind, status, input_payload, owner_user_id, after_job_id)
                select $1, organization_id, project_id, 'proofread', 'succeeded', '{}'::jsonb, $2::uuid, $3
                from jobs where id = $4`, job.id, job.owner, job.after, f.task)
			require.NoError(t, err)
		}
		_, err := f.scope.Pool.Exec(ctx, `update jobs set after_job_id = $2, exclude_after_job_owner = true where id = $1`, f.task, edit)
		require.NoError(t, err)

		// Only the step right before is ruled out, and nobody owns it: the translator may have it.
		require.Equal(t, http.StatusOK, f.handOut(f.task, &f.teammate).Code)
		require.Equal(t, http.StatusOK, f.handOut(f.task, nil).Code)

		_, err = f.scope.Pool.Exec(ctx, `update jobs set exclude_all_earlier_owners = true where id = $1`, f.task)
		require.NoError(t, err)
		requireJobError(t, f.handOut(f.task, &f.teammate), http.StatusBadRequest, "assignee_same_as_previous_review")

		me := f.scope.UserID
		_, err = f.scope.Pool.Exec(ctx, `update jobs set excluded_user_ids = array[$2::uuid] where id = $1`, f.task, me)
		require.NoError(t, err)
		requireJobError(t, f.handOut(f.task, &me), http.StatusBadRequest, "assignee_same_as_previous_review")
		require.Nil(t, jobOwner(t, f.scope, f.task))
	})

	t.Run("is handed out by no one but the team's manager, and only while open or waiting", func(t *testing.T) {
		member := newTeamTaskFixture(t).asTeamMember(t)
		me := member.scope.UserID
		requireJobError(t, member.handOut(member.task, &me), http.StatusNotFound, "job_not_found")
		require.Nil(t, jobOwner(t, member.scope, member.task))

		f := newTeamTaskFixture(t)
		me = f.scope.UserID
		otherTeamsTask := f.mustTask(t, taskSeed{})
		giveTaskTo(t, f.scope, otherTeamsTask, "claim", teamEntry(mustVendorTeam(t, f.scope)))
		finished := f.mustTask(t, taskSeed{status: "succeeded"})
		giveTaskTo(t, f.scope, finished, "claim", teamEntry(f.teamID))
		notTheTeams := f.mustTask(t, taskSeed{owner: &f.teammate})
		for name, jobID := range map[string]string{
			"another team's task":                  otherTeamsTask,
			"a finished task":                      finished,
			"a task given to a person in the team": notTheTeams,
		} {
			t.Run(name, func(t *testing.T) {
				requireJobError(t, f.handOut(jobID, &me), http.StatusNotFound, "job_not_found")
			})
		}
	})

	t.Run("refuses a body without an owner", func(t *testing.T) {
		f := newTeamTaskFixture(t)
		for _, body := range []any{map[string]any{}, map[string]any{"ownerUserId": "not-a-uuid"}} {
			rec := projectMutationRequest(f.jobs, f.scope, http.MethodPost, f.scope.OrgPath("/jobs/"+f.task+"/hand-out"), body)
			requireJobError(t, rec, http.StatusBadRequest, "invalid_job_update")
		}
	})
}

// claimFixture: a translator, and a task given to them and someone else to be claimed.
type claimFixture struct {
	taskFixture
	other, task string
}

func newClaimFixture(t *testing.T) claimFixture {
	t.Helper()
	f := newTaskFixture(t, "translator")
	// The seed stores a stand-in role; the stored role decides who may claim a task.
	_, err := f.scope.Pool.Exec(t.Context(), `update organization_memberships set role = 'translator' where user_id = $1`, f.scope.UserID)
	require.NoError(t, err)
	other := f.mustOtherMember(t)
	task := f.mustTask(t, taskSeed{})
	giveTaskTo(t, f.scope, task, "claim", userEntry(f.scope.UserID), userEntry(other))
	return claimFixture{taskFixture: f, other: other, task: task}
}

func (f claimFixture) post(jobID, action string) *httptest.ResponseRecorder {
	return projectMutationRequest(f.jobs, f.scope, http.MethodPost, f.scope.OrgPath("/jobs/"+jobID+"/"+action), nil)
}

func TestOrgJobClaimAndRelease(t *testing.T) {
	t.Run("claims a task given to them, and gives it back to be claimed", func(t *testing.T) {
		calls := captureJobActions(t, nil)
		f := newClaimFixture(t)

		rec := f.post(f.task, "claim")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		me := f.scope.UserID
		require.JSONEq(t, `{"job":{"id":"`+f.task+`","ownerUserId":"`+me+`"}}`, rec.Body.String())
		require.Equal(t, &me, jobOwner(t, f.scope, f.task))
		require.Equal(t, 1, jobChangeCount(t, f.scope, f.task, "job.assignee_changed"))

		rec = f.post(f.task, "release")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.JSONEq(t, `{"job":{"id":"`+f.task+`","ownerUserId":null}}`, rec.Body.String())
		require.Nil(t, jobOwner(t, f.scope, f.task))
		require.Equal(t, 2, jobChangeCount(t, f.scope, f.task, "job.assignee_changed"))
		require.Empty(t, calls.all(), "a claim task is not given out again")

		waiting := map[string]any{"kind": "audience", "userIds": []any{me, f.other}}
		mine := map[string]any{"kind": "user", "userId": me}
		require.Equal(t, []map[string]any{
			{"field": "assignee", "from": waiting, "to": mine},
			{"field": "assignee", "from": mine, "to": waiting},
		}, jobDetailChanges(t, f.scope, f.task))
	})

	t.Run("says when someone else claimed it first", func(t *testing.T) {
		f := newClaimFixture(t)
		_, err := f.scope.Pool.Exec(t.Context(), `update jobs set owner_user_id = $2, assignee_type = 'user' where id = $1`, f.task, f.other)
		require.NoError(t, err)
		requireJobError(t, f.post(f.task, "claim"), http.StatusConflict, "task_already_claimed")
	})

	t.Run("refuses someone the task was not given to", func(t *testing.T) {
		f := newClaimFixture(t)
		task := f.mustTask(t, taskSeed{})
		giveTaskTo(t, f.scope, task, "claim", userEntry(f.other))
		requireJobError(t, f.post(task, "claim"), http.StatusForbidden, "not_in_task_audience")
		require.Nil(t, jobOwner(t, f.scope, task))
	})

	t.Run("refuses the step before a review they already claimed, until they give the review back", func(t *testing.T) {
		captureJobActions(t, nil)
		f := newClaimFixture(t)
		review := f.mustTask(t, taskSeed{})
		giveTaskTo(t, f.scope, review, "claim", userEntry(f.scope.UserID), userEntry(f.other))
		_, err := f.scope.Pool.Exec(t.Context(), `
            update jobs set status = 'queued', after_job_id = $2, exclude_after_job_owner = true where id = $1`, review, f.task)
		require.NoError(t, err)

		require.Equal(t, http.StatusOK, f.post(review, "claim").Code)
		requireJobError(t, f.post(f.task, "claim"), http.StatusForbidden, "not_in_task_audience")
		require.Nil(t, jobOwner(t, f.scope, f.task))

		require.Equal(t, http.StatusOK, f.post(review, "release").Code)
		require.Equal(t, http.StatusOK, f.post(f.task, "claim").Code)
		requireJobError(t, f.post(review, "claim"), http.StatusForbidden, "not_in_task_audience")
	})

	t.Run("refuses a task in a language their project access leaves out", func(t *testing.T) {
		f := newClaimFixture(t)
		_, err := f.scope.Pool.Exec(t.Context(), `
            insert into project_access_grants (organization_id, project_id, user_id, role, locales)
            values ($1, $2, $3, 'translator', array['FR'])`, f.scope.OrganizationID, f.scope.ProjectID, f.scope.UserID)
		require.NoError(t, err)
		german := f.mustTask(t, taskSeed{locales: `["de"]`})
		giveTaskTo(t, f.scope, german, "claim", userEntry(f.scope.UserID))
		requireJobError(t, f.post(german, "claim"), http.StatusForbidden, "not_in_task_audience")
		require.Nil(t, jobOwner(t, f.scope, german))

		// The French task is theirs to claim: languages compare without case.
		rec := f.post(f.task, "claim")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	})

	t.Run("refuses a task that cannot be claimed, and one that does not exist", func(t *testing.T) {
		f := newClaimFixture(t)
		finished := f.mustTask(t, taskSeed{status: "succeeded"})
		giveTaskTo(t, f.scope, finished, "claim", userEntry(f.scope.UserID))
		requireJobError(t, f.post(finished, "claim"), http.StatusConflict, "job_action_unavailable")
		requireJobError(t, f.post("job_"+uuid.NewString(), "claim"), http.StatusNotFound, "job_not_found")
	})

	t.Run("releases only a task with an audience they own", func(t *testing.T) {
		f := newClaimFixture(t)
		direct := f.mustTask(t, taskSeed{})
		requireJobError(t, f.post(direct, "release"), http.StatusConflict, "job_action_unavailable")
		someoneElses := f.mustTask(t, taskSeed{owner: &f.other})
		requireJobError(t, f.post(someoneElses, "release"), http.StatusNotFound, "job_not_found")
	})

	t.Run("gives an auto task to someone else once given back", func(t *testing.T) {
		f := newClaimFixture(t)
		calls := captureJobActions(t, map[string]any{"task_auto_assign": map[string]any{"ownerUserId": f.other}})
		giveTaskTo(t, f.scope, f.task, "auto", userEntry(f.scope.UserID), userEntry(f.other))
		_, err := f.scope.Pool.Exec(t.Context(), `update jobs set owner_user_id = $2, assignee_type = 'user' where id = $1`, f.task, f.scope.UserID)
		require.NoError(t, err)

		rec := f.post(f.task, "release")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.JSONEq(t, `{"job":{"id":"`+f.task+`","ownerUserId":"`+f.other+`"}}`, rec.Body.String())
		got := calls.all()
		require.Len(t, got, 1)
		require.Equal(t, "task_auto_assign", got[0]["action"])
		payload := jobActionPayload(t, got[0])
		require.Equal(t, f.task, payload["jobId"])
		require.Equal(t, true, payload["leaveOutReleasers"])
		require.Equal(t, f.scope.OrganizationID, payload["organizationId"])
	})
}

func TestOrgJobAudience(t *testing.T) {
	put := func(f taskFixture, jobID string, body any) *httptest.ResponseRecorder {
		return projectMutationRequest(f.jobs, f.scope, http.MethodPut, f.scope.OrgPath("/jobs/"+jobID+"/audience"), body)
	}

	t.Run("gives a task to people to claim, keeping its owner", func(t *testing.T) {
		f := newTaskFixture(t, "admin")
		other := f.mustOtherMember(t)
		task := f.mustTask(t, taskSeed{})

		rec := put(f, task, map[string]any{
			"mode": "claim",
			"assignees": []map[string]any{
				{"kind": "user", "userId": other},
				{"kind": "user", "userId": f.scope.UserID},
				{"kind": "user", "userId": other, "roles": []string{"translator"}},
			},
			"claimWithinHours": 24,
		})
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		me := f.scope.UserID
		require.JSONEq(t, `{"job":{"id":"`+task+`","ownerUserId":"`+me+`"}}`, rec.Body.String())

		var mode string
		var within *int
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `
            select assignment_mode::text, claim_within_hours from jobs where id = $1`, task).Scan(&mode, &within))
		require.Equal(t, "claim", mode)
		require.NotNil(t, within)
		require.Equal(t, 24, *within)

		rows, err := f.scope.Pool.Query(t.Context(), `
            select user_id::text, coalesce(roles::text[], '{}') from job_audience_entries where job_id = $1 order by position`, task)
		require.NoError(t, err)
		defer rows.Close()
		type entry struct {
			user  string
			roles []string
		}
		var entries []entry
		for rows.Next() {
			var e entry
			require.NoError(t, rows.Scan(&e.user, &e.roles))
			entries = append(entries, e)
		}
		require.NoError(t, rows.Err())
		require.Equal(t, []entry{{other, []string{"translator"}}, {me, []string{}}}, entries)
	})

	t.Run("gives an auto task nobody owns to someone", func(t *testing.T) {
		f := newTaskFixture(t, "admin")
		other := f.mustOtherMember(t)
		calls := captureJobActions(t, map[string]any{"task_auto_assign": map[string]any{"ownerUserId": other}})
		task := f.mustTask(t, taskSeed{})
		giveTaskTo(t, f.scope, task, "claim", userEntry(other))

		rec := put(f, task, map[string]any{
			"mode":      "auto",
			"strategy":  "round_robin",
			"assignees": []map[string]any{{"kind": "user", "userId": other}},
		})
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.JSONEq(t, `{"job":{"id":"`+task+`","ownerUserId":"`+other+`"}}`, rec.Body.String())
		got := calls.all()
		require.Len(t, got, 1)
		require.Equal(t, false, jobActionPayload(t, got[0])["leaveOutReleasers"])
	})

	t.Run("refuses an invalid audience", func(t *testing.T) {
		f := newTaskFixture(t, "admin")
		task := f.mustTask(t, taskSeed{})
		for _, body := range []map[string]any{
			{"mode": "everyone"},
			{"mode": "claim", "assignees": []map[string]any{}},
			{"mode": "claim", "assignees": []map[string]any{{"kind": "user", "userId": "nope"}}},
			{"mode": "claim", "assignees": []map[string]any{{"kind": "user", "userId": uuid.NewString()}}},
			{"mode": "claim", "assignees": []map[string]any{{"kind": "team", "teamId": uuid.NewString()}}},
			{"mode": "claim", "claimWithinHours": 0, "assignees": []map[string]any{{"kind": "user", "userId": f.scope.UserID}}},
		} {
			requireJobError(t, put(f, task, body), http.StatusBadRequest, "invalid_task_audience")
		}
	})

	t.Run("refuses a job that is no task for people", func(t *testing.T) {
		f := newTaskFixture(t, "admin")
		job := mustProjectJob(t, f.scope, projectJobSeed{kind: "translation"})
		rec := put(f, job, map[string]any{"mode": "claim", "assignees": []map[string]any{{"kind": "user", "userId": f.scope.UserID}}})
		requireJobError(t, rec, http.StatusConflict, "job_action_unavailable")
	})

	t.Run("is for managers only", func(t *testing.T) {
		f := newTaskFixture(t, "member")
		task := f.mustTask(t, taskSeed{})
		rec := put(f, task, map[string]any{"mode": "direct"})
		requireJobError(t, rec, http.StatusForbidden, "forbidden")
	})
}

// failingLookupPool fails the accessible jobs lookup, on the pool or in a transaction.
type failingLookupPool struct{ dictionaryPool }

func (p failingLookupPool) Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error) {
	if isAccessibleJobsLookup(sql) {
		return nil, errors.New("lookup failed")
	}
	return p.dictionaryPool.Query(ctx, sql, args...)
}

func (p failingLookupPool) Begin(ctx context.Context) (pgx.Tx, error) {
	tx, err := p.dictionaryPool.Begin(ctx)
	return failingLookupTx{tx}, err
}

type failingLookupTx struct{ pgx.Tx }

func (tx failingLookupTx) Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error) {
	if isAccessibleJobsLookup(sql) {
		return nil, errors.New("lookup failed")
	}
	return tx.Tx.Query(ctx, sql, args...)
}

func isAccessibleJobsLookup(sql string) bool {
	return strings.HasPrefix(sql, "select j.id from jobs j") && !strings.Contains(sql, "for update")
}

func TestOrgJobsBulk(t *testing.T) {
	bulk := func(api *projectAPI, scope *testenv.Scope, body any) *httptest.ResponseRecorder {
		return projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/jobs/bulk"), body)
	}
	type result struct {
		ID      string `json:"id"`
		Outcome string `json:"outcome"`
		Error   string `json:"error"`
	}
	decode := func(t *testing.T, rec *httptest.ResponseRecorder) []result {
		t.Helper()
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			Jobs []result `json:"jobs"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		return body.Jobs
	}
	adminAPI := func(t *testing.T) (*projectAPI, *testenv.Scope) {
		scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
		return &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}, scope
	}

	t.Run("sets the due date of each job", func(t *testing.T) {
		api, scope := adminAPI(t)
		first := mustProjectJob(t, scope, projectJobSeed{})
		second := mustProjectJob(t, scope, projectJobSeed{})
		results := decode(t, bulk(api, scope, map[string]any{
			"action":  "update",
			"jobIds":  []string{first, second, first},
			"changes": map[string]any{"dueAt": "2027-01-15T10:00:00Z"},
		}))
		require.Equal(t, []result{{ID: first, Outcome: "updated"}, {ID: second, Outcome: "updated"}}, results)
		for _, id := range []string{first, second} {
			var dueAt time.Time
			require.NoError(t, scope.Pool.QueryRow(t.Context(), `select due_at from jobs where id = $1`, id).Scan(&dueAt))
			require.True(t, dueAt.Equal(time.Date(2027, 1, 15, 10, 0, 0, 0, time.UTC)))
			require.Equal(t, 1, jobChangeCount(t, scope, id, "job.due_date_changed"))
		}
	})

	t.Run("leaves finished jobs as they are", func(t *testing.T) {
		api, scope := adminAPI(t)
		open := mustProjectJob(t, scope, projectJobSeed{})
		finished := map[string]string{}
		for _, status := range []string{"succeeded", "failed", "cancelled"} {
			finished[status] = mustProjectJob(t, scope, projectJobSeed{status: status})
		}
		results := decode(t, bulk(api, scope, map[string]any{
			"action":  "update",
			"jobIds":  []string{open, finished["succeeded"], finished["failed"], finished["cancelled"]},
			"changes": map[string]any{"dueAt": "2027-01-15T10:00:00Z"},
		}))
		require.Equal(t, []result{
			{ID: open, Outcome: "updated"},
			{ID: finished["succeeded"], Outcome: "failed", Error: "job_finished"},
			{ID: finished["failed"], Outcome: "failed", Error: "job_finished"},
			{ID: finished["cancelled"], Outcome: "failed", Error: "job_finished"},
		}, results)
		for _, id := range finished {
			var dueAt *time.Time
			require.NoError(t, scope.Pool.QueryRow(t.Context(), `select due_at from jobs where id = $1`, id).Scan(&dueAt))
			require.Nil(t, dueAt)
		}
	})

	t.Run("gives a task for one person to nobody left out of it, nor to whoever did an earlier step", func(t *testing.T) {
		f := newTaskFixture(t, "admin")
		other := f.mustOtherMember(t)
		edit := f.mustTask(t, taskSeed{owner: &other})
		proofread, unrelated := f.mustTask(t, taskSeed{}), f.mustTask(t, taskSeed{})
		_, err := f.scope.Pool.Exec(t.Context(), `
            update jobs set owner_user_id = null, assignee_type = null, after_job_id = $2, exclude_after_job_owner = true
            where id = $1`, proofread, edit)
		require.NoError(t, err)
		give := func(userID string) []result {
			t.Helper()
			var workosUserID string
			require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select workos_user_id from users where id = $1`, userID).Scan(&workosUserID))
			return decode(t, bulk(f.jobs, f.scope, map[string]any{
				"action": "update", "jobIds": []string{proofread, unrelated},
				"changes": map[string]any{"ownerWorkosUserId": workosUserID},
			}))
		}
		listed := func() []string {
			t.Helper()
			rec := projectRequest(f.jobs, f.scope, f.scope.OrgPath("/jobs/"+proofread+"/assignable-owners"))
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			var body struct {
				Members []struct {
					UserID string `json:"userId"`
				} `json:"members"`
			}
			require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
			ids := []string{}
			for _, member := range body.Members {
				ids = append(ids, member.UserID)
			}
			return ids
		}
		third := f.mustOtherMember(t)
		refused := []result{
			{ID: proofread, Outcome: "failed", Error: "assignee_same_as_previous_review"},
			{ID: unrelated, Outcome: "updated"},
		}
		require.Equal(t, refused, give(other))
		require.Nil(t, jobOwner(t, f.scope, proofread))

		me := f.scope.UserID
		// The seed stores a stand-in role; only a role that works on jobs may be given one.
		_, err = f.scope.Pool.Exec(t.Context(), `update organization_memberships set role = 'admin' where user_id = $1`, me)
		require.NoError(t, err)
		_, err = f.scope.Pool.Exec(t.Context(), `update jobs set excluded_user_ids = array[$2::uuid] where id = $1`, proofread, me)
		require.NoError(t, err)
		require.Equal(t, refused, give(me))
		require.Nil(t, jobOwner(t, f.scope, proofread))

		// The people the task's page offers leave them out too, but keep whoever has it now.
		require.Equal(t, []string{third}, listed())
		_, err = f.scope.Pool.Exec(t.Context(), `update jobs set owner_user_id = $2, assignee_type = 'user' where id = $1`, proofread, other)
		require.NoError(t, err)
		require.ElementsMatch(t, []string{third, other}, listed())
	})

	t.Run("deletes what it can and says what it could not", func(t *testing.T) {
		api, scope := adminAPI(t)
		queued := mustProjectJob(t, scope, projectJobSeed{})
		running := mustProjectJob(t, scope, projectJobSeed{status: "running"})
		foreign := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
		foreignJob := mustProjectJob(t, foreign, projectJobSeed{})

		results := decode(t, bulk(api, scope, map[string]any{
			"action": "delete",
			"jobIds": []string{queued, running, foreignJob},
		}))
		require.Equal(t, []result{
			{ID: queued, Outcome: "deleted"},
			{ID: running, Outcome: "failed", Error: "job_action_unavailable"},
			{ID: foreignJob, Outcome: "failed", Error: "job_not_found"},
		}, results)
		var left int
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from jobs where id = any($1)`,
			[]string{queued, running, foreignJob}).Scan(&left))
		require.Equal(t, 2, left)
	})

	t.Run("deletes nothing when looking up the jobs left over fails", func(t *testing.T) {
		api, scope := adminAPI(t)
		api.pool = failingLookupPool{scope.Pool}
		queued := mustProjectJob(t, scope, projectJobSeed{})
		running := mustProjectJob(t, scope, projectJobSeed{status: "running"})

		rec := bulk(api, scope, map[string]any{"action": "delete", "jobIds": []string{queued, running}})
		require.Equal(t, http.StatusInternalServerError, rec.Code, rec.Body.String())
		var left int
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from jobs where id = any($1)`,
			[]string{queued, running}).Scan(&left))
		require.Equal(t, 2, left)
	})

	t.Run("cancels through the web app, and only the jobs the member may work on", func(t *testing.T) {
		api, scope := adminAPI(t)
		job := mustProjectJob(t, scope, projectJobSeed{})
		foreign := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
		foreignJob := mustProjectJob(t, foreign, projectJobSeed{})
		calls := captureJobActions(t, map[string]any{
			"jobs_bulk_cancel": map[string]any{"jobs": []map[string]any{{"id": job, "outcome": "cancelled"}}},
		})

		results := decode(t, bulk(api, scope, map[string]any{"action": "cancel", "jobIds": []string{job, foreignJob}}))
		require.Equal(t, []result{
			{ID: job, Outcome: "cancelled"},
			{ID: foreignJob, Outcome: "failed", Error: "job_not_found"},
		}, results)
		got := calls.all()
		require.Len(t, got, 1)
		require.Equal(t, "jobs_bulk_cancel", got[0]["action"])
		require.Equal(t, []any{job}, jobActionPayload(t, got[0])["jobIds"])
	})

	t.Run("names the later jobs a cascading cancel took with it", func(t *testing.T) {
		api, scope := adminAPI(t)
		job := mustProjectJob(t, scope, projectJobSeed{})
		calls := captureJobActions(t, map[string]any{
			"jobs_bulk_cancel": map[string]any{"jobs": []map[string]any{
				{"id": job, "outcome": "cancelled", "cancelledLaterJobIds": []string{"job_later"}},
			}},
		})

		rec := bulk(api, scope, map[string]any{"action": "cancel", "jobIds": []string{job}, "cascade": true})
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			Jobs []struct {
				ID                   string   `json:"id"`
				Outcome              string   `json:"outcome"`
				CancelledLaterJobIDs []string `json:"cancelledLaterJobIds"`
			} `json:"jobs"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		require.Len(t, body.Jobs, 1)
		require.Equal(t, "cancelled", body.Jobs[0].Outcome)
		require.Equal(t, []string{"job_later"}, body.Jobs[0].CancelledLaterJobIDs)
		require.Equal(t, true, jobActionPayload(t, calls.all()[0])["cascade"])
	})

	t.Run("refuses an invalid request", func(t *testing.T) {
		api, scope := adminAPI(t)
		for _, body := range []map[string]any{
			{"action": "archive", "jobIds": []string{"job_1"}},
			{"action": "delete", "jobIds": []string{}},
			{"action": "update", "jobIds": []string{"job_1"}},
			{"action": "update", "jobIds": []string{"job_1"}, "changes": map[string]any{}},
			{"action": "update", "jobIds": []string{"job_1"}, "changes": map[string]any{"dueAt": "tomorrow"}},
			{"action": "update", "jobIds": []string{"job_1"}, "changes": map[string]any{
				"ownerWorkosUserId": "user_1", "ownerTeamId": uuid.NewString(),
			}},
		} {
			requireJobError(t, bulk(api, scope, body), http.StatusBadRequest, "invalid_bulk_job_action")
		}
	})

	t.Run("is for those who manage jobs", func(t *testing.T) {
		scope := testenv.Seed(t, testenv.Options{Role: "translator", WithProject: true})
		api := &projectAPI{pool: scope.Pool, membership: scope.Membership("translator")}
		job := mustProjectJob(t, scope, projectJobSeed{})
		requireJobError(t, bulk(api, scope, map[string]any{"action": "delete", "jobIds": []string{job}}),
			http.StatusForbidden, "forbidden")
	})
}

func TestProjectJobAddKeys(t *testing.T) {
	f := newTaskFixture(t, "admin")
	mustKeyJob := func(t *testing.T, payload string, keyIDs ...string) string {
		job := mustProjectJob(t, f.scope, projectJobSeed{kind: "proofread", status: "waiting_for_review", jobType: "keys", inputPayload: payload})
		_, err := f.scope.Pool.Exec(t.Context(),
			`insert into translation_job_keys (job_id, translation_key_id) select $1::text, unnest($2::uuid[])`, job, keyIDs)
		require.NoError(t, err)
		return job
	}
	add := func(jobID string, body map[string]any) *httptest.ResponseRecorder {
		return projectMutationRequest(f.jobs, f.scope, http.MethodPost,
			f.scope.OrgPath("/projects/"+f.scope.ProjectID+"/jobs/"+jobID+"/keys"), body)
	}
	picked := func(ids ...string) map[string]any { return map[string]any{"stringIds": ids} }
	const french, german = `{"sourceLocale":"en","targetLocales":["fr"]}`, `{"sourceLocale":"en","targetLocales":["de"]}`

	t.Run("adds strings once and has Reports count them", func(t *testing.T) {
		calls := captureJobActions(t, nil)
		job := mustKeyJob(t, french, f.keyID)
		rec := add(job, picked(f.keyID, f.otherKey))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.JSONEq(t, `{"added":1}`, rec.Body.String())
		rec = add(job, picked(f.keyID, f.otherKey))
		require.JSONEq(t, `{"added":0}`, rec.Body.String())
		require.Len(t, calls.all(), 1)
		require.Equal(t, "task_analysis_start", calls.all()[0]["action"])
		payload := jobActionPayload(t, calls.all()[0])
		require.Equal(t, []any{"review", "en", []any{"fr"}, nil},
			[]any{payload["step"], payload["sourceLocale"], payload["targetLocales"], payload["repositorySourceFileId"]})

		clash := mustKeyJob(t, french)
		requireJobError(t, add(clash, picked(f.keyID)), http.StatusConflict, nativejob.StringsInActiveTaskCode)
		// A task chained after the one that holds the strings may hold them too.
		_, err := f.scope.Pool.Exec(t.Context(), `update jobs set after_job_id = $1 where id = $2`, job, clash)
		require.NoError(t, err)
		require.Equal(t, http.StatusOK, add(clash, picked(f.keyID)).Code)
	})

	t.Run("refuses what does not belong in the job", func(t *testing.T) {
		calls := captureJobActions(t, nil)
		job := mustKeyJob(t, german)
		for _, body := range []map[string]any{{}, picked(), picked("nope")} {
			requireJobError(t, add(job, body), http.StatusBadRequest, "invalid_job_payload")
		}
		requireJobError(t, add("job_"+uuid.NewString(), picked(f.keyID)), http.StatusNotFound, "job_not_found")
		requireJobError(t, add(job, picked(uuid.NewString())), http.StatusBadRequest, "no_strings_matched")
		onBranch := mustKeyJob(t, `{"sourceLocale":"en","targetLocales":["de"],"branch":"release"}`)
		requireJobError(t, add(onBranch, picked(f.keyID)), http.StatusBadRequest, "no_strings_matched")
		onFile := mustProjectJob(t, f.scope, projectJobSeed{kind: "proofread", status: "waiting_for_review", jobType: "file"})
		requireJobError(t, add(onFile, picked(f.keyID)), http.StatusConflict, "not_key_job")
		done := mustProjectJob(t, f.scope, projectJobSeed{kind: "proofread", status: "succeeded", jobType: "keys"})
		requireJobError(t, add(done, picked(f.keyID)), http.StatusConflict, "job_not_open")
		require.Empty(t, calls.all())
	})

	t.Run("keeps to the string limit", func(t *testing.T) {
		captureJobActions(t, nil)
		job := mustKeyJob(t, german)
		_, err := f.scope.Pool.Exec(t.Context(), `
            with keys as (
                insert into project_translation_keys (organization_id, project_id, repository_source_file_id, key, source_text, normalized_source_text)
                select organization_id, project_id, repository_source_file_id, 'limit.' || n, 'x', 'x'
                from project_translation_keys, generate_series(1, $3::int) n where id = $2::uuid returning id)
            insert into translation_job_keys (job_id, translation_key_id) select $1::text, id from keys`, job, f.keyID, maxKeyJobStrings)
		require.NoError(t, err)
		requireJobError(t, add(job, picked(f.otherKey)), http.StatusBadRequest, "too_many_strings")
		var held int
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select count(*) from translation_job_keys where job_id = $1`, job).Scan(&held))
		require.Equal(t, maxKeyJobStrings, held)
	})
}
