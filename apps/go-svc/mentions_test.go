package main

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestMentionSuggestionsUsersOrderedByName(t *testing.T) {
	api, scope := notificationsTestAPI(t, "admin")
	_, err := scope.Pool.Exec(t.Context(), `update users set first_name='Zed', last_name='Owner' where id=$1`, scope.UserID)
	require.NoError(t, err)
	other := mustSecondUser(t, scope)
	_, err = scope.Pool.Exec(t.Context(), `update users set first_name='Ada', last_name='Lovelace' where id=$1`, other)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `
        insert into organization_memberships (organization_id, user_id, workos_membership_id, role)
        values ($1, $2, $3, 'member')`, scope.OrganizationID, other, "om_"+other[:8])
	require.NoError(t, err)

	req := issueSheetAuthedRequest(http.MethodGet, scope.OrgPath("/mentions"), "")
	rec := notificationsServe(api, scope.WorkOSUserID, req)
	require.Equal(t, http.StatusOK, rec.Code)

	var resp struct {
		MentionSuggestions struct {
			Users []map[string]any `json:"users"`
		} `json:"mentionSuggestions"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
	require.Len(t, resp.MentionSuggestions.Users, 2)
	require.Equal(t, "Ada Lovelace", resp.MentionSuggestions.Users[0]["displayName"])
	require.Equal(t, "Zed Owner", resp.MentionSuggestions.Users[1]["displayName"])
}

func TestMentionSuggestionsUsersFilteredByQuery(t *testing.T) {
	api, scope := notificationsTestAPI(t, "admin")
	other := mustSecondUser(t, scope)
	_, err := scope.Pool.Exec(t.Context(), `update users set first_name='Ada', last_name='Lovelace' where id=$1`, other)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `
        insert into organization_memberships (organization_id, user_id, workos_membership_id, role)
        values ($1, $2, $3, 'member')`, scope.OrganizationID, other, "om_"+other[:8])
	require.NoError(t, err)

	req := issueSheetAuthedRequest(http.MethodGet, scope.OrgPath("/mentions?q=lovelace"), "")
	rec := notificationsServe(api, scope.WorkOSUserID, req)
	require.Equal(t, http.StatusOK, rec.Code)

	var resp struct {
		MentionSuggestions struct {
			Users []map[string]any `json:"users"`
		} `json:"mentionSuggestions"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
	require.Len(t, resp.MentionSuggestions.Users, 1)
	require.Equal(t, other, resp.MentionSuggestions.Users[0]["userId"])
}

func TestMentionSuggestionsIssuesOrderedAscending(t *testing.T) {
	api, scope := notificationsTestAPI(t, "admin")
	older, _ := mustOrgIssueFull(t, scope, scope.ProjectID, 1, "Alpha match", "", "", nil)
	newer, _ := mustOrgIssueFull(t, scope, scope.ProjectID, 2, "Beta match", "", "", nil)
	_, err := scope.Pool.Exec(t.Context(), `update issue_sheet_issues set updated_at = now() - interval '1 hour' where id=$1`, older)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `update issue_sheet_issues set updated_at = now() where id=$1`, newer)
	require.NoError(t, err)

	req := issueSheetAuthedRequest(http.MethodGet, scope.OrgPath("/mentions?q=match"), "")
	rec := notificationsServe(api, scope.WorkOSUserID, req)
	require.Equal(t, http.StatusOK, rec.Code)

	var resp struct {
		MentionSuggestions struct {
			Issues []map[string]any `json:"issues"`
		} `json:"mentionSuggestions"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
	require.Len(t, resp.MentionSuggestions.Issues, 2)
	require.Equal(t, older, resp.MentionSuggestions.Issues[0]["issueId"], "the older (less-recently-updated) issue must come first")
	require.Equal(t, newer, resp.MentionSuggestions.Issues[1]["issueId"])
}

func TestMentionSuggestionsIssuesScopedAndFiltered(t *testing.T) {
	api, scope := notificationsTestAPI(t, "member")
	projectA := scope.ProjectID
	teamA := scope.MustTeam(t, "team-a", "Team A", "member")
	teamB := scope.MustTeam(t, "team-b", "Team B", "")
	mustSetProjectTeam(t, scope, projectA, teamA)
	projectB := newOrgProject(t, scope, "Team B Project")
	mustSetProjectTeam(t, scope, projectB, teamB)

	visible, _ := mustOrgIssueFull(t, scope, projectA, 1, "Findable in A", "", "", nil)
	excludedByTeam, _ := mustOrgIssueFull(t, scope, projectB, 1, "Findable in B", "", "", nil)

	req := issueSheetAuthedRequest(http.MethodGet, scope.OrgPath("/mentions?q=Findable"), "")
	rec := notificationsServe(api, scope.WorkOSUserID, req)
	require.Equal(t, http.StatusOK, rec.Code)

	var resp struct {
		MentionSuggestions struct {
			Issues []map[string]any `json:"issues"`
		} `json:"mentionSuggestions"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
	got := make([]string, 0, len(resp.MentionSuggestions.Issues))
	for _, issue := range resp.MentionSuggestions.Issues {
		got = append(got, issue["issueId"].(string))
	}
	require.Contains(t, got, visible)
	require.NotContains(t, got, excludedByTeam, "issues in an inaccessible team's project must never appear in suggestions")

	req2 := issueSheetAuthedRequest(http.MethodGet, scope.OrgPath("/mentions?q=Findable&issueId="+visible), "")
	rec2 := notificationsServe(api, scope.WorkOSUserID, req2)
	var resp2 struct {
		MentionSuggestions struct {
			Issues []map[string]any `json:"issues"`
		} `json:"mentionSuggestions"`
	}
	require.NoError(t, json.Unmarshal(rec2.Body.Bytes(), &resp2))
	for _, issue := range resp2.MentionSuggestions.Issues {
		require.NotEqual(t, visible, issue["issueId"], "issueId param must exclude that issue from its own suggestions")
	}
}

func TestMentionSuggestionsDisplayKey(t *testing.T) {
	api, scope := notificationsTestAPI(t, "admin")
	withRef, _ := mustOrgIssueFull(t, scope, scope.ProjectID, 1, "Has external ref", "", "", nil)
	_, err := scope.Pool.Exec(t.Context(), `update issue_sheet_issues set external_ref='JIRA-42' where id=$1`, withRef)
	require.NoError(t, err)
	withoutRef, _ := mustOrgIssueFull(t, scope, scope.ProjectID, 2, "No external ref", "", "", nil)

	req := issueSheetAuthedRequest(http.MethodGet, scope.OrgPath("/mentions?q=external+ref"), "")
	rec := notificationsServe(api, scope.WorkOSUserID, req)
	require.Equal(t, http.StatusOK, rec.Code)

	var resp struct {
		MentionSuggestions struct {
			Issues []map[string]any `json:"issues"`
		} `json:"mentionSuggestions"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
	byID := map[string]map[string]any{}
	for _, issue := range resp.MentionSuggestions.Issues {
		byID[issue["issueId"].(string)] = issue
	}
	require.Equal(t, "JIRA-42", byID[withRef]["displayKey"])
	require.Len(t, byID[withoutRef]["displayKey"], 8, "fallback display key is the first 8 chars of the id, uppercased")
	require.Equal(t, withoutRef[:8], toLower(byID[withoutRef]["displayKey"].(string)))
}

func toLower(s string) string {
	b := []byte(s)
	for i, c := range b {
		if c >= 'A' && c <= 'Z' {
			b[i] = c + ('a' - 'A')
		}
	}
	return string(b)
}

func TestMentionSuggestionsInvalidQuery(t *testing.T) {
	api, scope := notificationsTestAPI(t, "admin")
	req := issueSheetAuthedRequest(http.MethodGet, scope.OrgPath("/mentions?limit=21"), "")
	rec := notificationsServe(api, scope.WorkOSUserID, req)
	require.Equal(t, http.StatusBadRequest, rec.Code)
	require.Contains(t, rec.Body.String(), "invalid_mention_suggestions_query")
}

func TestMentionSuggestionsUsersInProject(t *testing.T) {
	api, scope := notificationsTestAPI(t, "admin")
	teamID := scope.MustTeam(t, "team-a", "Team A", "")
	otherTeamID := scope.MustTeam(t, "team-b", "Team B", "")
	mustSetProjectTeam(t, scope, scope.ProjectID, teamID)
	onProject := mustAssignableOrgMember(t, scope, teamID)
	outsider := mustAssignableOrgMember(t, scope, otherTeamID)

	suggested := func(query string) []string {
		rec := notificationsServe(api, scope.WorkOSUserID, issueSheetAuthedRequest(http.MethodGet, scope.OrgPath("/mentions"+query), ""))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var resp struct {
			MentionSuggestions struct {
				Users []struct {
					UserID string `json:"userId"`
				} `json:"users"`
			} `json:"mentionSuggestions"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
		ids := []string{}
		for _, user := range resp.MentionSuggestions.Users {
			ids = append(ids, user.UserID)
		}
		return ids
	}
	require.ElementsMatch(t, []string{scope.UserID, onProject}, suggested("?projectId="+scope.ProjectID))
	require.ElementsMatch(t, []string{scope.UserID, onProject, outsider}, suggested(""), "without a project everyone is offered")
}

func TestMentionSuggestionsGroups(t *testing.T) {
	suggest := func(t *testing.T, role string) (int, []map[string]any) {
		api, scope := notificationsTestAPI(t, role)
		team := scope.MustTeam(t, "team-a", "Team A", "member")
		mustSetProjectTeam(t, scope, scope.ProjectID, team)
		teammate := mustAssignableOrgMember(t, scope, team)
		// Someone on the project is in this team, and the caller is not.
		reviewers := scope.MustTeam(t, "reviewers", "Reviewers", "")
		_, err := scope.Pool.Exec(t.Context(), `insert into team_memberships (team_id, user_id, role) values ($1, $2, 'member')`, reviewers, teammate)
		require.NoError(t, err)
		// Nobody of this one can open the project.
		mustAssignableOrgMember(t, scope, scope.MustTeam(t, "elsewhere", "Elsewhere", ""))
		mustVendorTeam(t, scope, mustAssignableOrgMember(t, scope, team))

		req := issueSheetAuthedRequest(http.MethodGet, scope.OrgPath("/mentions?projectId="+scope.ProjectID), "")
		rec := notificationsServe(api, scope.WorkOSUserID, req)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var resp struct {
			MentionSuggestions struct {
				EveryoneCount int              `json:"everyoneCount"`
				Teams         []map[string]any `json:"teams"`
			} `json:"mentionSuggestions"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
		return resp.MentionSuggestions.EveryoneCount, resp.MentionSuggestions.Teams
	}
	names := func(teams []map[string]any) []string {
		out := make([]string, 0, len(teams))
		for _, team := range teams {
			require.EqualValues(t, 1, team["memberCount"], "the caller is not counted")
			out = append(out, team["name"].(string))
		}
		return out
	}

	everyone, teams := suggest(t, "admin")
	require.Equal(t, 1, everyone)
	require.Equal(t, []string{"Reviewers", "Team A"}, names(teams))
	everyone, teams = suggest(t, "member")
	require.Equal(t, 1, everyone)
	require.Equal(t, []string{"Team A"}, names(teams), "no names of teams the caller has nothing to do with")
}
