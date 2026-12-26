package main

import (
	"encoding/json"
	"net/http"
	"net/url"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

type issueFeedPage struct {
	Items []struct {
		Kind     string         `json:"kind"`
		Activity map[string]any `json:"activity"`
		Root     struct {
			ID   string `json:"id"`
			Body string `json:"body"`
		} `json:"root"`
		Replies []struct {
			Body string `json:"body"`
		} `json:"replies"`
	} `json:"items"`
	Total      int     `json:"total"`
	NextCursor *string `json:"nextCursor"`
}

// labels names each item: an activity by its type, a thread by its comments.
func (p issueFeedPage) labels() []string {
	out := []string{}
	for _, item := range p.Items {
		if item.Kind == "activity" {
			out = append(out, item.Activity["type"].(string))
			continue
		}
		label := item.Root.Body
		for _, reply := range item.Replies {
			label += "/" + reply.Body
		}
		out = append(out, label)
	}
	return out
}

func getIssueFeed(t *testing.T, api *issueSheetAPI, scope *testenv.Scope, issue string, query url.Values) issueFeedPage {
	t.Helper()
	rec := issueSheetGet(t, api, scope, issue+"/feed?"+query.Encode())
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var page issueFeedPage
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &page))
	return page
}

func mustIssueComment(t *testing.T, api *issueSheetAPI, scope *testenv.Scope, issue, body, parentID string) string {
	t.Helper()
	payload := map[string]any{"body": body}
	if parentID != "" {
		payload["parentId"] = parentID
	}
	encoded, err := json.Marshal(payload)
	require.NoError(t, err)
	rec := issueSheetPost(t, api, scope, issue+"/comments", string(encoded))
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var answer struct {
		IssueComment struct {
			ID string `json:"id"`
		} `json:"issueComment"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &answer))
	return answer.IssueComment.ID
}

func TestIssueSheetFeed(t *testing.T) {
	api, scope := issueSheetTestAPI(t, true)
	teamID := scope.MustTeam(t, "default", "Default", "member")
	assignee := mustAssignableOrgMember(t, scope, teamID)

	rec := issueSheetPost(t, api, scope, "", `{"title":"Which cart?","issueType":"general_question"}`)
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var issue string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select id::text from issue_sheet_issues where project_id = $1`, scope.ProjectID).Scan(&issue))
	first := mustIssueComment(t, api, scope, issue, "First", "")
	rec = issueSheetPatch(t, api, scope, issue, `{"status":"in_progress"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	rec = issueSheetPatch(t, api, scope, issue, `{"assigneeUserId":"`+assignee+`"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	reply := mustIssueComment(t, api, scope, issue, "Reply", first)
	mustIssueComment(t, api, scope, issue, "Deeper", reply)
	second := mustIssueComment(t, api, scope, issue, "Second", "")
	other, _ := mustIssueSheetIssue(t, scope, 900, "Another query")
	mustIssueComment(t, api, scope, other, "Elsewhere", "")

	everything := []string{"issue_created", "First/Reply/Deeper", "status_changed", "assignee_changed", "Second"}

	t.Run("lists activity and comment threads in order", func(t *testing.T) {
		page := getIssueFeed(t, api, scope, issue, nil)
		require.Equal(t, everything, page.labels())
		require.Equal(t, len(everything), page.Total, "a reply is part of its thread")
		require.Nil(t, page.NextCursor)
		require.Equal(t, "open", page.Items[2].Activity["previousStatus"])
		require.Equal(t, "in_progress", page.Items[2].Activity["nextStatus"])
		require.Equal(t, scope.UserID, page.Items[2].Activity["actor"].(map[string]any)["userId"])
		require.Nil(t, page.Items[3].Activity["previousAssignee"])
		require.Equal(t, assignee, page.Items[3].Activity["nextAssignee"].(map[string]any)["userId"])
	})

	t.Run("pages without losing or repeating an item", func(t *testing.T) {
		// Items of the same instant are where paging goes wrong.
		for _, table := range []string{"issue_sheet_activities", "issue_sheet_comments"} {
			_, err := scope.Pool.Exec(t.Context(), `update `+table+` set created_at = '2026-06-01 10:00:00.123456+00' where issue_id = $1 and created_at > (
                select min(created_at) from issue_sheet_activities where issue_id = $1)`, issue)
			require.NoError(t, err)
		}
		want := getIssueFeed(t, api, scope, issue, nil).labels()
		for mode, labels := range map[string][]string{"all": want, "comments": {"First", "Second"}} {
			got, query := []string{}, url.Values{"limit": {"1"}, "mode": {mode}}
			for range len(everything) + 1 {
				page := getIssueFeed(t, api, scope, issue, query)
				require.Len(t, page.Items, 1)
				require.Equal(t, len(labels), page.Total)
				got = append(got, page.labels()...)
				if page.NextCursor == nil {
					break
				}
				query.Set("cursor", *page.NextCursor)
			}
			if mode == "comments" {
				for i := range got {
					got[i], _, _ = strings.Cut(got[i], "/")
				}
				require.ElementsMatch(t, labels, got)
				continue
			}
			require.Equal(t, labels, got)
		}
	})

	t.Run("refuses a query it cannot read", func(t *testing.T) {
		refuse := func(query url.Values, code string) {
			t.Helper()
			rec := issueSheetGet(t, api, scope, issue+"/feed?"+query.Encode())
			require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
			require.Contains(t, rec.Body.String(), code)
		}
		for _, query := range []url.Values{{"limit": {"0"}}, {"limit": {"101"}}, {"limit": {"x"}}, {"mode": {"activity"}}} {
			refuse(query, "invalid_issue_sheet_feed_query")
		}
		at := "2026-06-01 10:00:00+00|1|" + first
		for _, query := range []url.Values{
			{"cursor": {"nonsense"}},
			{"cursor": {"13th of never|1|" + first}},
			{"cursor": {at + "|" + other}},
			{"cursor": {at}, "mode": {"comments"}},
		} {
			refuse(query, "invalid_issue_sheet_feed_cursor")
		}
	})

	t.Run("reads a cursor time with an offset Postgres refuses", func(t *testing.T) {
		rec := issueSheetGet(t, api, scope, issue+"/feed?"+url.Values{"cursor": {"2026-06-01 10:00:00+20|1|" + first}}.Encode())
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	})

	t.Run("deletes a comment with its replies", func(t *testing.T) {
		require.Equal(t, http.StatusNotFound, issueSheetDelete(t, api, scope, other+"/comments/"+first).Code, "the comment is on another query")
		require.Equal(t, http.StatusNotFound, issueSheetDelete(t, api, scope, issue+"/comments/"+uuid.NewString()).Code)
		require.Equal(t, http.StatusNoContent, issueSheetDelete(t, api, scope, issue+"/comments/"+first).Code)
		page := getIssueFeed(t, api, scope, issue, url.Values{"mode": {"comments"}})
		require.Equal(t, []string{"Second"}, page.labels())
		require.Equal(t, second, page.Items[0].Root.ID)
		var left int
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from issue_sheet_comments where issue_id = $1`, issue).Scan(&left))
		require.Equal(t, 1, left)
	})
}

func TestIssueSheetFeedShowsRelatedQueriesAndTypeChanges(t *testing.T) {
	api, scope := issueSheetTestAPI(t, true)
	issue, _ := mustIssueSheetIssue(t, scope, 901, "Which cart?")
	related, _ := mustIssueSheetIssue(t, scope, 902, "Cart or basket?")
	add := func(typ, payload string) {
		_, err := scope.Pool.Exec(t.Context(), `
            insert into issue_sheet_activities (organization_id, project_id, issue_id, actor_user_id, type, payload, created_at)
            values ($1, $2, $3, null, $4, $5::jsonb, clock_timestamp())`, scope.OrganizationID, scope.ProjectID, issue, typ, payload)
		require.NoError(t, err)
	}
	gone := uuid.NewString()
	add("relationship_added", `{"relatedIssueId":"`+related+`","kind":"related"}`)
	add("relationship_removed", `{"relatedIssueId":"`+gone+`","kind":"blocks"}`)
	add("issue_type_changed", `{"previousIssueType":"general_question","nextIssueType":"source_mistake"}`)
	add("priority_changed", `{"previousPriority":null,"nextPriority":"P1"}`)
	add("assignee_changed", `{"previousAssigneeUserId":"`+gone+`","nextAssigneeUserId":null}`)

	page := getIssueFeed(t, api, scope, issue, nil)
	require.Equal(t, []string{"relationship_added", "relationship_removed", "issue_type_changed", "priority_changed", "assignee_changed"}, page.labels())
	activity := func(i int) map[string]any { return page.Items[i].Activity }
	require.Nil(t, activity(0)["actor"])
	require.Equal(t, map[string]any{"issueId": related, "title": "Cart or basket?"}, activity(0)["relatedIssue"])
	require.Equal(t, map[string]any{"issueId": gone, "title": nil}, activity(1)["relatedIssue"], "a deleted query keeps its line")
	require.Equal(t, "source_mistake", activity(2)["nextIssueType"])
	require.Nil(t, activity(3)["previousPriority"])
	require.Equal(t, "P1", activity(3)["nextPriority"])
	require.Equal(t, "Unknown", activity(4)["previousAssignee"].(map[string]any)["displayName"])
	require.Nil(t, activity(4)["nextAssignee"])
}

func TestIssueSheetDeleteCommentKeepsOthersComments(t *testing.T) {
	api, scope := issueSheetTestAPIRole(t, true, "translator")
	teamID := scope.MustTeam(t, "default", "Default", "member")
	issue, _ := mustIssueSheetIssue(t, scope, 903, "Which cart?")
	own := mustIssueComment(t, api, scope, issue, "Mine", "")
	others := mustIssueComment(t, api, scope, issue, "Theirs", "")
	_, err := scope.Pool.Exec(t.Context(), `update issue_sheet_comments set author_user_id = $2 where id = $1`, others, mustAssignableOrgMember(t, scope, teamID))
	require.NoError(t, err)
	require.Equal(t, http.StatusForbidden, issueSheetDelete(t, api, scope, issue+"/comments/"+others).Code)
	require.Equal(t, http.StatusNoContent, issueSheetDelete(t, api, scope, issue+"/comments/"+own).Code)
}

func TestIssueSheetAssignableMembers(t *testing.T) {
	api, scope := issueSheetTestAPI(t, true)
	teamID := scope.MustTeam(t, "default", "Default", "member")
	inTeam := mustAssignableOrgMember(t, scope, teamID)
	vendor := mustAssignableOrgMember(t, scope, teamID)
	mustVendorTeam(t, scope, vendor)
	outside := mustAssignableOrgMember(t, scope, teamID)
	_, err := scope.Pool.Exec(t.Context(), `delete from team_memberships where user_id = $1`, outside)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `update users set first_name = 'Grace', last_name = 'Hopper' where id = $1`, inTeam)
	require.NoError(t, err)

	rec := issueSheetGet(t, api, scope, "assignable-members")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Members []struct {
			UserID        string `json:"userId"`
			DisplayName   string `json:"displayName"`
			IsCurrentUser bool   `json:"isCurrentUser"`
		} `json:"members"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	names, current := map[string]string{}, []string{}
	for _, member := range body.Members {
		names[member.UserID] = member.DisplayName
		if member.IsCurrentUser {
			current = append(current, member.UserID)
		}
	}
	require.Len(t, names, 2, "neither a vendor nor someone outside the project's team: %v", names)
	require.Contains(t, names, scope.UserID)
	require.Equal(t, "Grace Hopper", names[inTeam])
	require.Equal(t, []string{scope.UserID}, current)
}

func TestIssueSheetListFilters(t *testing.T) {
	api, scope := issueSheetTestAPI(t, true)
	add := func(number int, title, change string) {
		id, _ := mustIssueSheetIssue(t, scope, number, title)
		_, err := scope.Pool.Exec(t.Context(), `update issue_sheet_issues set `+change+` where id = $1`, id)
		require.NoError(t, err)
	}
	add(1, "mine", `assignee_user_id = reporter_user_id, issue_type = 'general_question'`)
	add(2, "mine done", `assignee_user_id = reporter_user_id, status = 'resolved', issue_type = 'general_question'`)
	add(3, "qa", `issue_type = 'qa_failure', target_locale = 'fr'`)
	add(4, "source 100% wrong", `issue_type = 'source_mistake', status = 'in_progress'`)
	// A query about a string that names no language is in the list of each language, once.
	add(5, "all languages", `issue_type = 'general_question', status = 'resolved', translation_key_id = '`+
		mustEditorCatKey(t, scope, mustEditorCatSourceFile(t, scope, "home.json"), "home.cta", "Launch")+`'`)
	list := func(query string) []string {
		t.Helper()
		rec := issueSheetServe(api, scope.WorkOSUserID, issueSheetAuthedRequest(http.MethodGet, issueSheetPath(scope, "")+query, ""))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			Issues []struct {
				Title string `json:"title"`
			} `json:"issues"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		titles := []string{}
		for _, issue := range body.Issues {
			titles = append(titles, issue.Title)
		}
		return titles
	}
	for query, want := range map[string][]string{
		"":                              {"mine", "mine done", "qa", "source 100% wrong", "all languages"},
		"?view=my_work":                 {"mine"},
		"?view=my_work&status=resolved": {"mine done"},
		"?view=qa_triage":               {"qa"},
		"?view=source_context":          {"mine", "source 100% wrong"},
		"?view=all_open":                {"mine", "qa", "source 100% wrong"},
		"?status=resolved":              {"mine done", "all languages"},
		"?issueType=source_mistake":     {"source 100% wrong"},
		"?locale=fr":                    {"qa", "all languages"},
		"?locale=de":                    {"all languages"},
		"?locale=de&locale=fr":          {"qa", "all languages"},
		"?search=100%25":                {"source 100% wrong"},
		"?search=source_100":            {},
		"?assignee=" + scope.UserID:     {"mine", "mine done"},
	} {
		require.ElementsMatch(t, want, list(query), query)
	}
	// Every order keeps open queries before finished ones.
	require.Equal(t, []string{"qa", "source 100% wrong"}, list("?sort=created_at&sortDir=asc&limit=2&offset=1"))

	for _, query := range []string{
		"view=x", "status=x", "issueType=x", "priority=P9", "sort=title", "sortDir=up", "limit=0", "limit=201", "limit=x", "offset=-1",
	} {
		rec := issueSheetServe(api, scope.WorkOSUserID, issueSheetAuthedRequest(http.MethodGet, issueSheetPath(scope, "")+"?"+query, ""))
		require.Equal(t, http.StatusBadRequest, rec.Code, query)
		require.Contains(t, rec.Body.String(), "invalid_issue_sheet_query", query)
	}
}

// Installed copies of Iris read the saved comment from comment, the web app from issueComment.
func TestIssueCommentAnswersUnderBothNames(t *testing.T) {
	api, scope := issueSheetTestAPIRole(t, true, "admin")
	mustSetProjectTeam(t, scope, scope.ProjectID, scope.MustTeam(t, "default", "Default", "member"))
	_, identifier := mustOrgIssueFull(t, scope, scope.ProjectID, 1, "Basket", "open", "", nil)

	send := func(method, path, body string, status int) string {
		t.Helper()
		rec := issueSheetServe(api, scope.WorkOSUserID, issueSheetAuthedRequest(method,
			issueSheetPath(scope, identifier+"/comments"+path), bulkActionBody(t, map[string]any{"body": body})))
		require.Equal(t, status, rec.Code, rec.Body.String())
		var answer map[string]struct {
			ID   string `json:"id"`
			Body string `json:"body"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &answer))
		require.Equal(t, body, answer["comment"].Body)
		require.NotEmpty(t, answer["comment"].ID)
		require.Equal(t, answer["issueComment"], answer["comment"])
		return answer["comment"].ID
	}

	id := send(http.MethodPost, "", "Is this formal?", http.StatusCreated)
	require.Equal(t, id, send(http.MethodPatch, "/"+id, "Is this informal?", http.StatusOK))
}
