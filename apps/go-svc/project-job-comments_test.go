package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/require"
)

type jobCommentsPage struct {
	Comments []jobComment       `json:"comments"`
	People   []jobCommentPerson `json:"people"`
}

func (f taskFixture) comments(method, jobID, suffix string, body any) *httptest.ResponseRecorder {
	return projectMutationRequest(f.jobs, f.scope, method, f.scope.OrgPath("/jobs/"+jobID+"/job-comments"+suffix), body)
}

func requireJobComments(t *testing.T, rec *httptest.ResponseRecorder) (page jobCommentsPage) {
	t.Helper()
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &page))
	return page
}

func (f taskFixture) mustJobComment(t *testing.T, jobID, text string, parentID *string, mentioned ...string) jobComment {
	t.Helper()
	page := requireJobComments(t, f.comments(http.MethodPost, jobID, "", map[string]any{"body": text, "parentId": parentID, "mentionedUserIds": mentioned}))
	return page.Comments[len(page.Comments)-1]
}

// mustCommentBy saves a comment that someone other than the fixture's person wrote.
func (f taskFixture) mustCommentBy(t *testing.T, jobID, userID string) (id string) {
	t.Helper()
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `
        insert into job_comments (organization_id, job_id, author_user_id, body) values ($1, $2, $3, 'Theirs') returning id::text`,
		f.scope.OrganizationID, jobID, userID).Scan(&id))
	return id
}

// toldAbout is who has the comment in their Inbox, and as what.
func (f taskFixture) toldAbout(t *testing.T, commentID string) map[string]string {
	t.Helper()
	told := map[string]string{}
	rows, err := f.scope.Pool.Query(t.Context(), `select recipient_user_id::text, type from issue_notifications
        where job_id is not null and payload->>'commentId' = $1`, commentID)
	require.NoError(t, err)
	defer rows.Close()
	for rows.Next() {
		var userID, kind string
		require.NoError(t, rows.Scan(&userID, &kind))
		told[userID] = kind
	}
	require.NoError(t, rows.Err())
	return told
}

func (f taskFixture) mustManager(t *testing.T) string {
	t.Helper()
	id := f.mustOtherMember(t)
	f.mustExec(t, `update organization_memberships set role = 'localization_manager' where user_id = $1`, id)
	return id
}

func TestJobComments(t *testing.T) {
	t.Run("a thread is written, answered, changed and deleted", func(t *testing.T) {
		f := newTaskFixture(t, "admin")
		job := f.mustTask(t, taskSeed{})
		require.Empty(t, requireJobComments(t, f.comments(http.MethodGet, job, "", nil)).Comments)

		root := f.mustJobComment(t, job, "  Is the tone formal?\n", nil)
		require.Equal(t, "Is the tone formal?", root.Body)
		require.Equal(t, f.scope.UserID, root.Author.UserID)
		require.True(t, root.CanEdit && root.CanDelete)
		require.Nil(t, root.ParentID)
		require.Nil(t, root.EditedAt)
		reply := f.mustJobComment(t, job, "Yes", &root.ID)
		require.Equal(t, root.ID, *reply.ParentID)

		page := requireJobComments(t, f.comments(http.MethodPatch, job, "/"+reply.ID, map[string]any{"body": "Yes, formal"}))
		require.Equal(t, "Yes, formal", page.Comments[1].Body)
		require.NotNil(t, page.Comments[1].EditedAt)
		page = requireJobComments(t, f.comments(http.MethodPatch, job, "/"+root.ID, map[string]any{"body": root.Body}))
		require.Nil(t, page.Comments[0].EditedAt, "the same text is no change")

		require.Empty(t, requireJobComments(t, f.comments(http.MethodDelete, job, "/"+root.ID, nil)).Comments)
	})

	t.Run("refuses what it can't save", func(t *testing.T) {
		f := newTaskFixture(t, "admin")
		job, other := f.mustTask(t, taskSeed{}), f.mustTask(t, taskSeed{})
		root := f.mustJobComment(t, job, "Root", nil)
		reply := f.mustJobComment(t, job, "Reply", &root.ID)
		for _, text := range []string{"", " \n", string(make([]byte, 10)), fmt.Sprintf("%010001d", 1)} {
			requireJobError(t, f.comments(http.MethodPost, job, "", map[string]any{"body": text}), http.StatusBadRequest, "invalid_request_body")
		}
		for _, parent := range []string{"x", reply.ID, "00000000-0000-4000-8000-000000000000"} {
			requireJobError(t, f.comments(http.MethodPost, job, "", map[string]any{"body": "a", "parentId": parent}), http.StatusNotFound, "comment_not_found")
		}
		requireJobError(t, f.comments(http.MethodPost, other, "", map[string]any{"body": "a", "parentId": root.ID}), http.StatusNotFound, "comment_not_found")
		requireJobError(t, f.comments(http.MethodDelete, other, "/"+root.ID, nil), http.StatusNotFound, "comment_not_found")
		requireJobError(t, f.comments(http.MethodGet, "job_none", "", nil), http.StatusNotFound, "job_not_found")
	})

	t.Run("only the writer changes a comment, and the writer or a manager deletes it", func(t *testing.T) {
		for role, mayDelete := range map[string]bool{"admin": true, "localization_manager": true, "translator": false, vendorRole: false} {
			f := newTaskFixture(t, role)
			job := f.mustTask(t, taskSeed{})
			theirs := f.mustCommentBy(t, job, f.mustOtherMember(t))
			comment := requireJobComments(t, f.comments(http.MethodGet, job, "", nil)).Comments[0]
			require.False(t, comment.CanEdit)
			require.Equal(t, mayDelete, comment.CanDelete, role)
			requireJobError(t, f.comments(http.MethodPatch, job, "/"+theirs, map[string]any{"body": "Mine"}), http.StatusForbidden, "forbidden")
			deleted := f.comments(http.MethodDelete, job, "/"+theirs, nil)
			if mayDelete {
				requireJobComments(t, deleted)
			} else {
				requireJobError(t, deleted, http.StatusForbidden, "forbidden")
			}
		}
	})

	t.Run("a vendor takes part in the jobs they can open, and reads no email address", func(t *testing.T) {
		f := newTaskFixture(t, vendorRole)
		other := f.mustOtherMember(t)
		job := f.mustTask(t, taskSeed{})
		f.mustCommentBy(t, job, other)
		rec := f.comments(http.MethodGet, job, "", nil)
		require.NotContains(t, rec.Body.String(), "@example.test")
		require.Nil(t, requireJobComments(t, rec).Comments[0].Author.Name)
		require.Equal(t, "From a vendor", f.mustJobComment(t, job, "From a vendor", nil).Body)

		theirs := f.mustTask(t, taskSeed{owner: &other})
		for _, method := range []string{http.MethodGet, http.MethodPost} {
			requireJobError(t, f.comments(method, theirs, "", map[string]any{"body": "a"}), http.StatusNotFound, "job_not_found")
		}
	})
}

func TestJobCommentNotifications(t *testing.T) {
	t.Run("tells the job's owner, its maker and whoever wrote before, and never the writer", func(t *testing.T) {
		f := newTaskFixture(t, "admin")
		owner, maker, writer, mentioned, outsider := f.mustManager(t), f.mustManager(t), f.mustManager(t), f.mustManager(t), f.mustManager(t)
		job := f.mustTask(t, taskSeed{owner: &owner})
		f.mustExec(t, `update jobs set created_by_user_id = $2, input_payload = jsonb_set(input_payload, '{metadata}', '{"title":"Checkout"}') where id = $1`, job, maker)
		f.mustCommentBy(t, job, writer)
		comment := f.mustJobComment(t, job, "**Hello**", nil, mentioned, f.scope.UserID)
		require.Equal(t, map[string]string{owner: "comment", maker: "comment", writer: "comment", mentioned: "mentioned"}, f.toldAbout(t, comment.ID))
		require.NotContains(t, f.toldAbout(t, comment.ID), outsider)

		var payload map[string]any
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select payload from issue_notifications where payload->>'commentId' = $1 limit 1`, comment.ID).Scan(&payload))
		require.Equal(t, map[string]any{"issueTitle": "Checkout", "projectId": f.scope.ProjectID, "commentId": comment.ID,
			"commentExcerpt": "Hello", "threadCommentId": comment.ID}, payload)

		// An edit tells only whom it newly mentions.
		requireJobComments(t, f.comments(http.MethodPatch, job, "/"+comment.ID, map[string]any{"body": "Hello you", "mentionedUserIds": []string{mentioned, outsider}}))
		require.Equal(t, "mentioned", f.toldAbout(t, comment.ID)[outsider])
		require.Equal(t, "comment", f.toldAbout(t, comment.ID)[owner])

		requireJobComments(t, f.comments(http.MethodDelete, job, "/"+comment.ID, nil))
		require.Empty(t, f.toldAbout(t, comment.ID))
	})

	t.Run("reaches a vendor who has the job, and only while it is open", func(t *testing.T) {
		for status, want := range map[string]map[string]string{"waiting_for_review": {"vendor": "comment"}, "succeeded": {}} {
			f := newTaskFixture(t, "admin")
			vendor := f.mustOtherMember(t)
			mustVendorTeam(t, f.scope, vendor)
			job := f.mustTask(t, taskSeed{owner: &vendor, status: status})
			told := f.toldAbout(t, f.mustJobComment(t, job, "Hello", nil).ID)
			require.Len(t, told, len(want), status)
			require.Equal(t, want["vendor"], told[vendor])
		}
	})

	t.Run("everyone holds the people of the project and the vendor who has the job", func(t *testing.T) {
		f := newTaskFixture(t, "admin")
		vendor, manager := f.mustOtherMember(t), f.mustManager(t)
		mustVendorTeam(t, f.scope, vendor)
		job := f.mustTask(t, taskSeed{owner: &vendor})
		comment := f.mustJobComment(t, job, "[@Everyone](mention:everyone) hi", nil)
		require.Equal(t, map[string]string{vendor: "mentioned", manager: "mentioned"}, f.toldAbout(t, comment.ID))
	})

	t.Run("a vendor mentions only the people on the job, and a manager hears of it when nobody else would", func(t *testing.T) {
		f := newTaskFixture(t, vendorRole)
		manager := f.mustManager(t)
		job := f.mustTask(t, taskSeed{})
		first := f.mustJobComment(t, job, "[@Everyone](mention:everyone) hi", nil, manager)
		require.Empty(t, first.MentionedUserIDs)
		require.Equal(t, map[string]string{manager: "comment"}, f.toldAbout(t, first.ID))

		f.mustCommentBy(t, job, manager)
		page := requireJobComments(t, f.comments(http.MethodGet, job, "", nil))
		require.Len(t, page.People, 1)
		require.Equal(t, manager, page.People[0].UserID)
		second := f.mustJobComment(t, job, "hi", nil, manager)
		require.Equal(t, []string{manager}, second.MentionedUserIDs)
		require.Equal(t, map[string]string{manager: "mentioned"}, f.toldAbout(t, second.ID))
	})
}
