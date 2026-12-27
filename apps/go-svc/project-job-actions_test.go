package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

// jobAction runs one action through `POST …/projects/{id}/jobs/{jobId}/actions`, as Iris does.
func (f taskFixture) jobAction(jobID string, body map[string]any) *httptest.ResponseRecorder {
	return projectMutationRequest(f.jobs, f.scope, http.MethodPost,
		f.scope.OrgPath("/projects/"+f.scope.ProjectID+"/jobs/"+jobID+"/actions"), body)
}

func (f taskFixture) jobStatus(t *testing.T, jobID string) string {
	t.Helper()
	var status string
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select status::text from jobs where id = $1`, jobID).Scan(&status))
	return status
}

func TestProjectJobActions(t *testing.T) {
	requireAction := func(t *testing.T, rec *httptest.ResponseRecorder, want map[string]any) {
		t.Helper()
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var got map[string]any
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &got))
		require.Equal(t, want, got)
	}

	t.Run("gives a job to someone and takes it back", func(t *testing.T) {
		captureJobActions(t, nil)
		f := newTaskFixture(t, "admin")
		other := f.mustOtherMember(t)
		job := f.mustTask(t, taskSeed{})

		requireAction(t, f.jobAction(job, map[string]any{"action": "assign", "assigneeUserId": other}), map[string]any{"id": job, "action": "assign"})
		require.Equal(t, &other, jobOwner(t, f.scope, job))
		requireAction(t, f.jobAction(job, map[string]any{"action": "assign", "assigneeUserId": nil}), map[string]any{"id": job, "action": "assign"})
		require.Nil(t, jobOwner(t, f.scope, job))
		require.Equal(t, 2, jobChangeCount(t, f.scope, job, "job.assignee_changed"))
		changes := jobDetailChanges(t, f.scope, job)
		require.Equal(t, map[string]any{"field": "assignee", "from": map[string]any{"kind": "user", "userId": other}, "to": nil},
			changes[len(changes)-1])
	})

	t.Run("sets and clears a due date", func(t *testing.T) {
		f := newTaskFixture(t, "admin")
		job := f.mustTask(t, taskSeed{})
		dueAt := func() *time.Time {
			var due *time.Time
			require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select due_at from jobs where id = $1`, job).Scan(&due))
			return due
		}
		requireAction(t, f.jobAction(job, map[string]any{"action": "due", "dueAt": "2027-03-04"}), map[string]any{"id": job, "action": "due"})
		require.Equal(t, time.Date(2027, 3, 4, 0, 0, 0, 0, time.UTC), dueAt().UTC(), "a plain date is midnight UTC")
		requireAction(t, f.jobAction(job, map[string]any{"action": "due", "dueAt": "2027-03-04T09:30:00+02:00"}), map[string]any{"id": job, "action": "due"})
		require.Equal(t, time.Date(2027, 3, 4, 7, 30, 0, 0, time.UTC), dueAt().UTC())
		requireAction(t, f.jobAction(job, map[string]any{"action": "due", "dueAt": nil}), map[string]any{"id": job, "action": "due"})
		require.Nil(t, dueAt())
		require.Equal(t, []map[string]any{
			{"field": "due_date", "from": nil, "to": "2027-03-04T00:00:00.000Z"},
			{"field": "due_date", "from": "2027-03-04T00:00:00.000Z", "to": "2027-03-04T07:30:00.000Z"},
			{"field": "due_date", "from": "2027-03-04T07:30:00.000Z", "to": nil},
		}, jobDetailChanges(t, f.scope, job))
	})

	t.Run("renames a job and changes its description, also once it is done", func(t *testing.T) {
		f := newTaskFixture(t, "admin")
		job := f.mustTask(t, taskSeed{})
		text := func() (title, description *string, fields []string) {
			require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `
                select input_payload->'metadata'->>'title', input_payload->'metadata'->>'description',
                    (select array_agg(e.payload->>'field' order by e.created_at, e.id) from job_events e
                     where e.job_id = j.id and e.type = 'job_details_changed')
                from jobs j where id = $1`, job).Scan(&title, &description, &fields))
			return title, description, fields
		}
		var before map[string]any
		readPayload := `select input_payload - 'metadata' from jobs where id = $1`
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(), readPayload, job).Scan(&before))

		requireAction(t, f.jobAction(job, map[string]any{"action": "edit", "title": " Checkout ", "description": "Keep it **short**."}),
			map[string]any{"id": job, "action": "edit"})
		title, description, fields := text()
		require.Equal(t, "Checkout", *title)
		require.Equal(t, "Keep it **short**.", *description)
		require.ElementsMatch(t, []string{"title", "description"}, fields)

		_, err := f.scope.Pool.Exec(t.Context(), `update jobs set status = 'succeeded' where id = $1`, job)
		require.NoError(t, err)
		// The same title again is no change, and a null description takes it away.
		requireAction(t, f.jobAction(job, map[string]any{"action": "edit", "title": "Checkout", "description": nil}),
			map[string]any{"id": job, "action": "edit"})
		title, description, fields = text()
		require.Equal(t, "Checkout", *title)
		require.Nil(t, description)
		require.Len(t, fields, 3)

		var after map[string]any
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(), readPayload, job).Scan(&after))
		require.Equal(t, before, after, "the rest of the job stays")
	})

	t.Run("cancels a job, and the ones after it when asked", func(t *testing.T) {
		captureJobActions(t, nil)
		f := newTaskFixture(t, "admin")
		first := f.mustTask(t, taskSeed{})
		second := f.mustTask(t, taskSeed{status: "queued", after: &first})
		requireAction(t, f.jobAction(first, map[string]any{"action": "cancel", "cascade": true}),
			map[string]any{"id": first, "action": "cancel", "cancelledLaterJobIds": []any{second}})
		require.Equal(t, "cancelled", f.jobStatus(t, first))
		require.Equal(t, "cancelled", f.jobStatus(t, second))
		requireJobError(t, f.jobAction(first, map[string]any{"action": "cancel"}), http.StatusConflict, "job_action_unavailable")
	})

	t.Run("marks a task done only when its strings are translated, and reopens it", func(t *testing.T) {
		captureJobActions(t, nil)
		f := newTaskFixture(t, "admin")
		first := f.mustTask(t, taskSeed{})
		next := f.mustTask(t, taskSeed{status: "queued", after: &first})
		refused := f.jobAction(first, map[string]any{"action": "mark_done"})
		require.Equal(t, http.StatusConflict, refused.Code, refused.Body.String())
		require.Equal(t, "waiting_for_review", f.jobStatus(t, first))

		mustEditorCatTranslation(t, f.scope, f.keyID, "fr", "Bonjour", "approved")
		requireAction(t, f.jobAction(first, map[string]any{"action": "mark_done"}), map[string]any{"id": first, "action": "mark_done"})
		require.Equal(t, "succeeded", f.jobStatus(t, first))
		// The web app opens the task after it, from the recorded status change.
		_, err := f.scope.Pool.Exec(t.Context(), `update jobs set status = 'waiting_for_review' where id = $1`, next)
		require.NoError(t, err)

		requireAction(t, f.jobAction(first, map[string]any{"action": "reopen"}),
			map[string]any{"id": first, "action": "reopen", "requeuedLaterJobIds": []any{next}})
		require.Equal(t, "waiting_for_review", f.jobStatus(t, first))
		require.Equal(t, "queued", f.jobStatus(t, next), "the task after it waits again")
	})

	t.Run("gives up on an agent's job", func(t *testing.T) {
		f := newTaskFixture(t, "admin")
		job := f.mustTask(t, taskSeed{})
		requireJobError(t, f.jobAction(job, map[string]any{"action": "mark_failed"}), http.StatusConflict, "job_action_unavailable")
		_, err := f.scope.Pool.Exec(t.Context(), `update jobs set assignee_type = 'agent', owner_user_id = null, workflow_run_id = 'run_1' where id = $1`, job)
		require.NoError(t, err)
		requireAction(t, f.jobAction(job, map[string]any{"action": "mark_failed"}), map[string]any{"id": job, "action": "mark_failed"})
		require.Equal(t, "failed", f.jobStatus(t, job))
		var run *string
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select workflow_run_id from jobs where id = $1`, job).Scan(&run))
		require.Nil(t, run, "a stale run can no longer write to it")
	})

	t.Run("claims and gives back a task", func(t *testing.T) {
		captureJobActions(t, nil)
		f := newClaimFixture(t)
		f.scope.MustTeam(t, "default", "Default", "member")
		requireAction(t, f.jobAction(f.task, map[string]any{"action": "claim"}), map[string]any{"id": f.task, "action": "claim"})
		me := f.scope.UserID
		require.Equal(t, &me, jobOwner(t, f.scope, f.task))
		requireAction(t, f.jobAction(f.task, map[string]any{"action": "release"}), map[string]any{"id": f.task, "action": "release"})
		require.Nil(t, jobOwner(t, f.scope, f.task))
	})

	t.Run("refuses a change it cannot read", func(t *testing.T) {
		f := newTaskFixture(t, "admin")
		job := f.mustTask(t, taskSeed{})
		for _, body := range []map[string]any{
			{"action": "delete"},
			{"action": "assign"},
			{"action": "assign", "assigneeUserId": 7},
			{"action": "edit"},
			{"action": "edit", "title": " "},
			{"action": "edit", "title": nil},
			{"action": "edit", "title": strings.Repeat("a", 257)},
			{"action": "edit", "description": strings.Repeat("a", 20_001)},
			{"action": "due"},
			{"action": "due", "dueAt": "soon"},
		} {
			requireJobError(t, f.jobAction(job, body), http.StatusBadRequest, "invalid_request_body")
		}
		requireJobError(t, f.jobAction(job, map[string]any{"action": "assign", "assigneeUserId": uuid.NewString()}), http.StatusBadRequest, "owner_not_found")
		requireJobError(t, f.jobAction("job_missing", map[string]any{"action": "due", "dueAt": nil}), http.StatusNotFound, "job_not_found")
	})

	t.Run("keeps others' jobs from a translator, and a job from another project's address", func(t *testing.T) {
		f := newTaskFixture(t, "translator")
		f.scope.MustTeam(t, "default", "Default", "member")
		job := f.mustTask(t, taskSeed{})
		for _, action := range []string{"assign", "due", "edit", "cancel", "reopen", "mark_failed"} {
			requireJobError(t, f.jobAction(job, map[string]any{"action": action, "assigneeUserId": f.scope.UserID, "dueAt": nil}), http.StatusForbidden, "forbidden")
		}

		admin := newTaskFixture(t, "admin")
		elsewhere := admin.mustTask(t, taskSeed{})
		second := admin.mustSecondProject(t)
		rec := projectMutationRequest(admin.jobs, admin.scope, http.MethodPost,
			admin.scope.OrgPath("/projects/"+second+"/jobs/"+elsewhere+"/actions"), map[string]any{"action": "cancel"})
		requireJobError(t, rec, http.StatusNotFound, "job_not_found")
		require.Equal(t, "waiting_for_review", admin.jobStatus(t, elsewhere))
	})
}

func TestAudienceTaskAssignableOwners(t *testing.T) {
	f := newTaskFixture(t, "admin")
	invited, outsider := f.mustOtherMember(t), f.mustOtherMember(t)
	job := f.mustTask(t, taskSeed{})
	owners := func() []string {
		rec := projectRequest(f.jobs, f.scope, f.scope.OrgPath("/jobs/"+job+"/assignable-owners"))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			Members []struct {
				UserID string `json:"userId"`
			} `json:"members"`
			Teams []any `json:"teams"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		require.NotNil(t, body.Teams)
		ids := []string{}
		for _, member := range body.Members {
			ids = append(ids, member.UserID)
		}
		return ids
	}
	require.Contains(t, owners(), outsider, "a task given directly can go to anyone who works on jobs")

	giveTaskTo(t, f.scope, job, "claim", userEntry(invited))
	require.Equal(t, []string{invited}, owners(), "a task for chosen people goes only to them")

	_, err := f.scope.Pool.Exec(t.Context(), `update jobs set excluded_user_ids = array[$2::uuid] where id = $1`, job, invited)
	require.NoError(t, err)
	require.Empty(t, owners())
}
