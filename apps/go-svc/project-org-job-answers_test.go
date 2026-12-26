package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func (f claimFixture) decline(jobID, reason string) *httptest.ResponseRecorder {
	return projectMutationRequest(f.jobs, f.scope, http.MethodPost, f.scope.OrgPath("/jobs/"+jobID+"/decline"),
		map[string]any{"reason": reason})
}

// taskAnswer is a person's stored answer to a task and their reason, or "" for none.
func taskAnswer(t *testing.T, scope *testenv.Scope, jobID, userID string) (string, string) {
	t.Helper()
	var answer, reason string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
        select coalesce(max(answer), ''), coalesce(max(reason), '') from job_task_answers
        where job_id = $1 and user_id = $2::uuid`, jobID, userID).Scan(&answer, &reason))
	return answer, reason
}

// declineNotices maps who was told that the task was declined to the reason they were given.
func declineNotices(t *testing.T, scope *testenv.Scope, jobID string) map[string]string {
	t.Helper()
	rows, err := scope.Pool.Query(t.Context(), `
        select recipient_user_id::text, coalesce(payload->>'declineReason', '') from issue_notifications
        where job_id = $1 and type = 'job_declined'`, jobID)
	require.NoError(t, err)
	defer rows.Close()
	notices := map[string]string{}
	for rows.Next() {
		var userID, reason string
		require.NoError(t, rows.Scan(&userID, &reason))
		notices[userID] = reason
	}
	require.NoError(t, rows.Err())
	return notices
}

func (f claimFixture) setMaker(t *testing.T, jobID, userID string) {
	t.Helper()
	_, err := f.scope.Pool.Exec(t.Context(), `update jobs set created_by_user_id = $2 where id = $1`, jobID, userID)
	require.NoError(t, err)
}

func (f claimFixture) mustManager(t *testing.T) string {
	t.Helper()
	manager := f.mustOtherMember(t)
	_, err := f.scope.Pool.Exec(t.Context(), `update organization_memberships set role = 'localization_manager' where user_id = $1`, manager)
	require.NoError(t, err)
	return manager
}

func (f claimFixture) available(t *testing.T) []string {
	t.Helper()
	rec := projectRequest(f.jobs, f.scope, f.scope.OrgPath("/jobs?relationship=available"))
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Jobs []struct {
			ID string `json:"id"`
		} `json:"jobs"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	ids := []string{}
	for _, job := range body.Jobs {
		ids = append(ids, job.ID)
	}
	return ids
}

func TestOrgJobAccept(t *testing.T) {
	t.Run("records the owner's yes once, and shows it on the task", func(t *testing.T) {
		f := newClaimFixture(t)
		me := f.scope.UserID
		task := f.mustTask(t, taskSeed{})

		acceptedAt := func() *string {
			rec := projectRequest(f.jobs, f.scope, f.scope.OrgPath("/jobs/"+task))
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			var body struct {
				Job struct {
					OwnerAcceptedAt *string `json:"ownerAcceptedAt"`
				} `json:"job"`
			}
			require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
			return body.Job.OwnerAcceptedAt
		}
		require.Nil(t, acceptedAt())
		rec := f.post(task, "accept")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.JSONEq(t, `{"job":{"id":"`+task+`","ownerUserId":"`+me+`"}}`, rec.Body.String())
		first := acceptedAt()
		require.NotNil(t, first)

		require.Equal(t, http.StatusOK, f.post(task, "accept").Code)
		require.Equal(t, first, acceptedAt(), "a second yes keeps the time of the first")
		require.Zero(t, jobChangeCount(t, f.scope, task, "job.assignee_changed"))
	})

	t.Run("is refused for someone else's task, one nobody has, and a finished one", func(t *testing.T) {
		f := newClaimFixture(t)
		requireJobError(t, f.post(f.mustTask(t, taskSeed{owner: &f.other}), "accept"), http.StatusNotFound, "job_not_found")
		requireJobError(t, f.post(f.task, "accept"), http.StatusNotFound, "job_not_found")
		requireJobError(t, f.post(f.mustTask(t, taskSeed{status: "succeeded"}), "accept"), http.StatusConflict, "job_action_unavailable")
	})

	t.Run("comes with a claim, and is forgotten once the task is given back", func(t *testing.T) {
		captureJobActions(t, nil)
		f := newClaimFixture(t)
		require.Equal(t, http.StatusOK, f.post(f.task, "claim").Code)
		answer, _ := taskAnswer(t, f.scope, f.task, f.scope.UserID)
		require.Equal(t, "accepted", answer)
		require.Equal(t, http.StatusOK, f.post(f.task, "release").Code)
		answer, _ = taskAnswer(t, f.scope, f.task, f.scope.UserID)
		require.Empty(t, answer)
	})
}

// Who has a job is named for people on its project, whether or not they may give it to someone.
func TestOrgJobOwnerName(t *testing.T) {
	ownerName := func(t *testing.T, f taskFixture, task string) string {
		t.Helper()
		rec := projectRequest(f.jobs, f.scope, f.scope.OrgPath("/jobs/"+task))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			Job struct {
				OwnerName string `json:"ownerName"`
			} `json:"job"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		return body.Job.OwnerName
	}

	t.Run("names the owner for a member of the project", func(t *testing.T) {
		f := newTaskFixture(t, "member")
		_, err := f.scope.Pool.Exec(t.Context(), `update projects set team_id = $1 where id = $2`,
			f.scope.MustTeam(t, "mine", "Mine", "member"), f.scope.ProjectID)
		require.NoError(t, err)
		other := f.mustOtherMember(t)
		_, err = f.scope.Pool.Exec(t.Context(), `
            update users set first_name = 'Rita', last_name = 'Lopez' where id = $1`, other)
		require.NoError(t, err)
		task := f.mustTask(t, taskSeed{})
		_, err = f.scope.Pool.Exec(t.Context(), `update jobs set owner_user_id = $1 where id = $2`, other, task)
		require.NoError(t, err)
		require.Equal(t, "Rita Lopez", ownerName(t, f, task))

		_, err = f.scope.Pool.Exec(t.Context(), `update jobs set owner_user_id = null where id = $1`, task)
		require.NoError(t, err)
		require.Empty(t, ownerName(t, f, task))
	})

	t.Run("does not name anyone for a vendor", func(t *testing.T) {
		f := newTaskFixture(t, vendorRole)
		require.Empty(t, ownerName(t, f, f.mustTask(t, taskSeed{})))
	})
}

func TestOrgJobDecline(t *testing.T) {
	t.Run("takes a task off the one person it was given to, and tells its maker and the managers why", func(t *testing.T) {
		captureJobActions(t, nil)
		f := newClaimFixture(t)
		manager := f.mustManager(t)
		task := f.mustTask(t, taskSeed{})
		f.setMaker(t, task, f.other)

		rec := f.decline(task, "  On holiday until Monday ")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.JSONEq(t, `{"job":{"id":"`+task+`","ownerUserId":null}}`, rec.Body.String())
		require.Nil(t, jobOwner(t, f.scope, task))
		require.Equal(t, 1, jobChangeCount(t, f.scope, task, "job.assignee_changed"))
		answer, reason := taskAnswer(t, f.scope, task, f.scope.UserID)
		require.Equal(t, "declined", answer)
		require.Equal(t, "On holiday until Monday", reason)
		require.Equal(t, map[string]string{
			f.other: "On holiday until Monday", manager: "On holiday until Monday",
		}, declineNotices(t, f.scope, task))

		requireJobError(t, f.decline(task, ""), http.StatusNotFound, "job_not_found")
	})

	t.Run("does not tell people about their own answer", func(t *testing.T) {
		captureJobActions(t, nil)
		f := newClaimFixture(t)
		task := f.mustTask(t, taskSeed{})
		f.setMaker(t, task, f.scope.UserID)
		require.Equal(t, http.StatusOK, f.post(task, "decline").Code)
		require.Empty(t, declineNotices(t, f.scope, task))
	})

	t.Run("leaves a task to the rest of its group, and tells the managers once the last one declines", func(t *testing.T) {
		captureJobActions(t, nil)
		f := newClaimFixture(t)
		manager := f.mustManager(t)
		require.Contains(t, f.available(t), f.task)

		require.Equal(t, http.StatusOK, f.decline(f.task, "").Code)
		require.NotContains(t, f.available(t), f.task)
		requireJobError(t, f.post(f.task, "claim"), http.StatusForbidden, "not_in_task_audience")
		require.Zero(t, jobChangeCount(t, f.scope, f.task, "job.assignee_changed"), "nobody owned it")
		require.Empty(t, declineNotices(t, f.scope, f.task), "someone else can still claim it")

		// The other one claimed it meanwhile, then only this person is left and says no.
		last := f.mustTask(t, taskSeed{})
		giveTaskTo(t, f.scope, last, "claim", userEntry(f.scope.UserID), userEntry(f.other))
		_, err := f.scope.Pool.Exec(t.Context(), `
            insert into job_task_answers (job_id, user_id, organization_id, answer) values ($1, $2, $3, 'declined')`,
			last, f.other, f.scope.OrganizationID)
		require.NoError(t, err)
		require.Equal(t, http.StatusOK, f.post(last, "claim").Code)
		require.Equal(t, http.StatusOK, f.decline(last, "Too long").Code)
		require.Nil(t, jobOwner(t, f.scope, last))
		require.Equal(t, map[string]string{manager: "Too long"}, declineNotices(t, f.scope, last))
	})

	t.Run("offers a task again once its group changes", func(t *testing.T) {
		captureJobActions(t, nil)
		f := newClaimFixture(t)
		require.Equal(t, http.StatusOK, f.decline(f.task, "").Code)
		giveTaskTo(t, f.scope, f.task, "claim", userEntry(f.scope.UserID))
		require.Contains(t, f.available(t), f.task)
		require.Equal(t, http.StatusOK, f.post(f.task, "claim").Code)
	})

	t.Run("gives an auto task to someone else", func(t *testing.T) {
		f := newClaimFixture(t)
		calls := captureJobActions(t, map[string]any{"task_auto_assign": map[string]any{"ownerUserId": f.other}})
		giveTaskTo(t, f.scope, f.task, "auto", userEntry(f.scope.UserID), userEntry(f.other))
		_, err := f.scope.Pool.Exec(t.Context(), `update jobs set owner_user_id = $2, assignee_type = 'user' where id = $1`, f.task, f.scope.UserID)
		require.NoError(t, err)

		rec := f.decline(f.task, "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.JSONEq(t, `{"job":{"id":"`+f.task+`","ownerUserId":"`+f.other+`"}}`, rec.Body.String())
		require.Len(t, calls.all(), 1)
		require.Equal(t, "task_auto_assign", calls.all()[0]["action"])
	})

	t.Run("is refused for a task that is not theirs, a finished one, and too long a reason", func(t *testing.T) {
		f := newClaimFixture(t)
		requireJobError(t, f.decline(f.mustTask(t, taskSeed{owner: &f.other}), ""), http.StatusNotFound, "job_not_found")
		requireJobError(t, f.decline("job_"+uuid.NewString(), ""), http.StatusNotFound, "job_not_found")
		requireJobError(t, f.decline(f.mustTask(t, taskSeed{status: "succeeded"}), ""), http.StatusConflict, "job_action_unavailable")
		mine := f.mustTask(t, taskSeed{})
		requireJobError(t, f.decline(mine, strings.Repeat("a", maxDeclineReasonLength+1)), http.StatusBadRequest, "invalid_decline_reason")
		require.Equal(t, &f.scope.UserID, jobOwner(t, f.scope, mine))
	})

	t.Run("a vendor declines, and sees nobody else's answer", func(t *testing.T) {
		captureJobActions(t, nil)
		f := newTeamTaskFixture(t)
		_, err := f.scope.Pool.Exec(t.Context(), `
            insert into job_task_answers (job_id, user_id, organization_id, answer, reason)
            values ($1, $2, $3, 'declined', 'secret')`, f.task, f.teammate, f.scope.OrganizationID)
		require.NoError(t, err)
		rec := projectRequest(f.jobs, f.scope, f.scope.OrgPath("/jobs/"+f.task))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.NotContains(t, rec.Body.String(), "secret")

		rec = projectMutationRequest(f.jobs, f.scope, http.MethodPost, f.scope.OrgPath("/jobs/"+f.task+"/decline"), nil)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	})

	t.Run("shows managers who declined and why", func(t *testing.T) {
		f := newTaskFixture(t, "admin")
		other := f.mustOtherMember(t)
		task := f.mustTask(t, taskSeed{})
		_, err := f.scope.Pool.Exec(t.Context(), `
            insert into job_task_answers (job_id, user_id, organization_id, answer, reason)
            values ($1, $2, $3, 'declined', 'Not my field')`, task, other, f.scope.OrganizationID)
		require.NoError(t, err)
		rec := projectRequest(f.jobs, f.scope, f.scope.OrgPath("/jobs/"+task))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			Job struct {
				DeclinedBy []taskDecline `json:"declinedBy"`
			} `json:"job"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		require.Len(t, body.Job.DeclinedBy, 1)
		require.Equal(t, other, body.Job.DeclinedBy[0].UserID)
		require.Equal(t, "Not my field", *body.Job.DeclinedBy[0].Reason)
	})
}
