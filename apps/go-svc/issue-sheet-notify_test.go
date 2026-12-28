package main

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

func TestIssueSheetUpdateIssueNotifiesStatusChanged(t *testing.T) {
	api, scope := issueSheetTestAPI(t, true)
	team := scope.MustTeam(t, "default", "Default", "")
	mustSetProjectTeam(t, scope, scope.ProjectID, team)
	watcher := mustAssignableOrgMember(t, scope, team)
	id, identifier := mustOrgIssueFull(t, scope, scope.ProjectID, 1, "Single update title", "open", "", nil)
	_, err := scope.Pool.Exec(t.Context(), `
        insert into issue_sheet_subscriptions (organization_id, project_id, issue_id, user_id)
        values ($1, $2, $3, $4)`, scope.OrganizationID, scope.ProjectID, id, watcher)
	require.NoError(t, err)

	body := bulkActionBody(t, map[string]any{"status": "resolved"})
	req := issueSheetAuthedRequest(http.MethodPatch, issueSheetPath(scope, identifier), body)
	rec := issueSheetServe(api, scope.WorkOSUserID, req)
	require.Equal(t, http.StatusOK, rec.Code)

	var notified bool
	require.NoError(t, scope.Pool.QueryRow(t.Context(),
		`select exists(select 1 from issue_notifications where issue_id=$1 and recipient_user_id=$2 and type='status_changed')`,
		id, watcher,
	).Scan(&notified))
	require.True(t, notified)
}

func TestIssueSheetCreateCommentNotifiesMentionedAndWatcher(t *testing.T) {
	api, scope := issueSheetTestAPI(t, true)
	team := scope.MustTeam(t, "default", "Default", "")
	mustSetProjectTeam(t, scope, scope.ProjectID, team)
	mentioned := mustAssignableOrgMember(t, scope, team)
	watcher := mustAssignableOrgMember(t, scope, team)
	id, identifier := mustOrgIssueFull(t, scope, scope.ProjectID, 1, "Comment notify", "open", "", nil)
	_, err := scope.Pool.Exec(t.Context(), `
        insert into issue_sheet_subscriptions (organization_id, project_id, issue_id, user_id)
        values ($1, $2, $3, $4)`, scope.OrganizationID, scope.ProjectID, id, watcher)
	require.NoError(t, err)

	payload := bulkActionBody(t, map[string]any{
		"body":             "Hello [@teammate](mention:user:" + mentioned + ")",
		"mentionedUserIds": []string{mentioned},
	})
	req := issueSheetAuthedRequest(http.MethodPost, issueSheetPath(scope, identifier+"/comments"), payload)
	rec := issueSheetServe(api, scope.WorkOSUserID, req)
	require.Equal(t, http.StatusCreated, rec.Code)

	var mentionedNotified bool
	require.NoError(t, scope.Pool.QueryRow(t.Context(),
		`select exists(select 1 from issue_notifications where issue_id=$1 and recipient_user_id=$2 and type='mentioned')`,
		id, mentioned,
	).Scan(&mentionedNotified))
	require.True(t, mentionedNotified)

	var watcherNotified bool
	require.NoError(t, scope.Pool.QueryRow(t.Context(),
		`select exists(select 1 from issue_notifications where issue_id=$1 and recipient_user_id=$2 and type='comment')`,
		id, watcher,
	).Scan(&watcherNotified))
	require.True(t, watcherNotified)

	var subscribed bool
	require.NoError(t, scope.Pool.QueryRow(t.Context(),
		`select exists(select 1 from issue_sheet_subscriptions where issue_id=$1 and user_id=$2)`,
		id, mentioned,
	).Scan(&subscribed))
	require.True(t, subscribed)
}

func TestCommentExcerptTruncatesLongMarkdown(t *testing.T) {
	text := "**Hello** " + strings.Repeat("x", 200)
	excerpt := commentExcerpt(text)
	require.LessOrEqual(t, len([]rune(excerpt)), commentExcerptMaxLength)
	require.Contains(t, excerpt, "Hello")
}

func TestCommentExcerptMarksPictures(t *testing.T) {
	require.Equal(t, "It's cut off here: 🖼️ checkout", commentExcerpt("It's cut off here:\n\n![checkout](/api/orgs/acme/files/file_1)"))
	require.Equal(t, "🖼️ image", commentExcerpt("![image](/api/orgs/acme/files/file_1)"))
	require.Equal(t, "🖼️", commentExcerpt("![](/api/orgs/acme/files/file_1)"))
}

func TestIssueSheetUpdateCommentNotifiesOnlyNewMentions(t *testing.T) {
	api, scope := issueSheetTestAPI(t, true)
	team := scope.MustTeam(t, "default", "Default", "")
	mustSetProjectTeam(t, scope, scope.ProjectID, team)
	firstMention := mustAssignableOrgMember(t, scope, team)
	secondMention := mustAssignableOrgMember(t, scope, team)
	id, identifier := mustOrgIssueFull(t, scope, scope.ProjectID, 1, "Edit mentions", "open", "", nil)

	createBody := bulkActionBody(t, map[string]any{
		"body":             "Ping",
		"mentionedUserIds": []string{firstMention},
	})
	createReq := issueSheetAuthedRequest(http.MethodPost, issueSheetPath(scope, identifier+"/comments"), createBody)
	createRec := issueSheetServe(api, scope.WorkOSUserID, createReq)
	require.Equal(t, http.StatusCreated, createRec.Code)

	var created struct {
		IssueComment struct {
			ID string `json:"id"`
		} `json:"issueComment"`
	}
	require.NoError(t, json.Unmarshal(createRec.Body.Bytes(), &created))
	commentID := created.IssueComment.ID
	require.NotEmpty(t, commentID)

	updateBody := bulkActionBody(t, map[string]any{
		"body":             "Ping again",
		"mentionedUserIds": []string{firstMention, secondMention},
	})
	updateReq := issueSheetAuthedRequest(http.MethodPatch, issueSheetPath(scope, identifier+"/comments/"+commentID), updateBody)
	updateRec := issueSheetServe(api, scope.WorkOSUserID, updateReq)
	require.Equal(t, http.StatusOK, updateRec.Code)

	var secondNotified bool
	require.NoError(t, scope.Pool.QueryRow(t.Context(),
		`select exists(select 1 from issue_notifications where issue_id=$1 and recipient_user_id=$2 and type='mentioned')`,
		id, secondMention,
	).Scan(&secondNotified))
	require.True(t, secondNotified)

	var firstCount int
	require.NoError(t, scope.Pool.QueryRow(t.Context(),
		`select count(*) from issue_notifications where issue_id=$1 and recipient_user_id=$2 and type='mentioned'`,
		id, firstMention,
	).Scan(&firstCount))
	require.Equal(t, 1, firstCount, "re-mentioning an existing user must not create a duplicate mention notification on edit")
}

func TestIssueSheetCommentTellsTheGroupsItMentions(t *testing.T) {
	api, scope := issueSheetTestAPI(t, true)
	team := scope.MustTeam(t, "default", "Default", "")
	mustSetProjectTeam(t, scope, scope.ProjectID, team)
	teammate := mustAssignableOrgMember(t, scope, team)
	reviewers := scope.MustTeam(t, "reviewers", "Reviewers", "")
	reviewer := mustAssignableOrgMember(t, scope, team)
	_, err := scope.Pool.Exec(t.Context(), `insert into team_memberships (team_id, user_id, role) values ($1, $2, 'member')`, reviewers, reviewer)
	require.NoError(t, err)
	// In the team, but not on the project.
	mustAssignableOrgMember(t, scope, reviewers)
	agency := mustAssignableOrgMember(t, scope, team)
	mustVendorTeam(t, scope, agency)
	id, identifier := mustOrgIssueFull(t, scope, scope.ProjectID, 1, "Groups", "open", "", nil)

	send := func(method, path, text string) string {
		rec := issueSheetServe(api, scope.WorkOSUserID, issueSheetAuthedRequest(method, issueSheetPath(scope, identifier+path), bulkActionBody(t, map[string]any{"body": text})))
		require.Less(t, rec.Code, 300, rec.Body.String())
		var body struct {
			IssueComment struct {
				ID string `json:"id"`
			} `json:"issueComment"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		return body.IssueComment.ID
	}
	told := func(commentID string) []string {
		rows, err := scope.Pool.Query(t.Context(), `
            select recipient_user_id::text from issue_notifications
            where issue_id=$1 and type='mentioned' and payload->>'commentId'=$2 and read_at is null`, id, commentID)
		require.NoError(t, err)
		people, err := pgx.CollectRows(rows, pgx.RowTo[string])
		require.NoError(t, err)
		return people
	}

	require.Empty(t, told(send(http.MethodPost, "/comments", "The link is mention:everyone")))
	comment := send(http.MethodPost, "/comments", "[@Reviewers](mention:team:"+reviewers+") please")
	require.Equal(t, []string{reviewer}, told(comment))
	_, err = scope.Pool.Exec(t.Context(), `update issue_notifications set read_at=now() where issue_id=$1`, id)
	require.NoError(t, err)
	send(http.MethodPatch, "/comments/"+comment, "[@Reviewers](mention:team:"+reviewers+") please, today")
	require.Empty(t, told(comment), "an edit does not call the same team again")

	require.ElementsMatch(t, []string{teammate, reviewer},
		told(send(http.MethodPost, "/comments", "[@Everyone](mention:everyone) and [@Reviewers](mention:team:"+reviewers+")")))
	var followers int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from issue_sheet_subscriptions where issue_id=$1`, id).Scan(&followers))
	require.Equal(t, 1, followers, "only the writer follows the query")
}
