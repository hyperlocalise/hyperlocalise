package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// issueSheetGrantAPI is a workspace where the person reaches the project only through a grant.
func issueSheetGrantAPI(t *testing.T, workspaceRole, grantRole string, locales []string) (*issueSheetAPI, *testenv.Scope) {
	t.Helper()
	api, scope := issueSheetTestAPIRole(t, true, workspaceRole)
	mustSetProjectTeam(t, scope, scope.ProjectID, scope.MustTeam(t, "owners", "Owners", ""))
	_, err := scope.Pool.Exec(t.Context(), `
        insert into project_access_grants (organization_id, project_id, user_id, role, locales)
        values ($1, $2, $3, $4, $5)`, scope.OrganizationID, scope.ProjectID, scope.UserID, grantRole, locales)
	require.NoError(t, err)
	return api, scope
}

func setIssueLocale(t *testing.T, scope *testenv.Scope, issueID, locale string) {
	t.Helper()
	_, err := scope.Pool.Exec(t.Context(), `update issue_sheet_issues set target_locale=$1 where id=$2`, locale, issueID)
	require.NoError(t, err)
}

func decodeIssue(t *testing.T, rec *httptest.ResponseRecorder) map[string]any {
	t.Helper()
	var body struct {
		Issue map[string]any `json:"issue"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	return body.Issue
}

func TestIssueSheetGrantOpensQueryEverywhere(t *testing.T) {
	api, scope := issueSheetGrantAPI(t, "translator", "translator", []string{})
	id, _ := mustOrgIssueFull(t, scope, scope.ProjectID, 1, "Shared query", "", "", &scope.UserID)
	other, _ := mustOrgIssueFull(t, scope, scope.ProjectID, 2, "Shared other query", "", "", nil)

	get := func(serve func(*issueSheetAPI, string, *http.Request) *httptest.ResponseRecorder, path string) *httptest.ResponseRecorder {
		rec := serve(api, scope.WorkOSUserID, issueSheetAuthedRequest(http.MethodGet, path, ""))
		require.Equal(t, http.StatusOK, rec.Code, "%s: %s", path, rec.Body.String())
		return rec
	}
	require.Contains(t, get(issueSheetServe, issueSheetPath(scope, "")).Body.String(), id)
	require.Equal(t, true, decodeIssue(t, get(issueSheetServe, issueSheetPath(scope, "/"+id)))["canEdit"])
	require.Equal(t, true, decodeIssue(t, get(issueSheetServeOrg, scope.OrgPath("/issue-sheet/"+id)))["canEdit"])
	require.Contains(t, get(issueSheetServeOrg, scope.OrgPath("/issue-sheet/search?q=Shared")).Body.String(), id)

	link := issueSheetServe(api, scope.WorkOSUserID, issueSheetAuthedRequest(http.MethodPost, issueSheetPath(scope, "/"+id+"/relationships"),
		`{"relatedIssueId":"`+other+`","kind":"blocks"}`))
	require.Equal(t, http.StatusCreated, link.Code, link.Body.String())
	require.Contains(t, get(issueSheetServe, issueSheetPath(scope, "/"+id+"/relationships")).Body.String(), other)
}

func TestIssueSheetWithoutGrantStaysHidden(t *testing.T) {
	api, scope := issueSheetTestAPIRole(t, true, "translator")
	mustSetProjectTeam(t, scope, scope.ProjectID, scope.MustTeam(t, "owners", "Owners", ""))
	id, _ := mustIssueSheetIssue(t, scope, 1, "Hidden query")

	rec := issueSheetServe(api, scope.WorkOSUserID, issueSheetAuthedRequest(http.MethodGet, issueSheetPath(scope, "/"+id), ""))
	require.Equal(t, http.StatusNotFound, rec.Code)
	rec = issueSheetServeOrg(api, scope.WorkOSUserID, issueSheetAuthedRequest(http.MethodGet, scope.OrgPath("/issue-sheet/"+id), ""))
	require.Equal(t, http.StatusNotFound, rec.Code)
}

func TestIssueSheetGrantLimitsChanges(t *testing.T) {
	for _, tc := range []struct {
		name, workspaceRole, grantRole string
		locales                        []string
		issueLocale                    string
		allowed                        bool
	}{
		{"translator grant", "translator", "translator", []string{}, "fr-FR", true},
		{"viewer grant", "translator", "viewer", []string{}, "", false},
		{"member with a translator grant", "member", "translator", []string{}, "", false},
		{"language of the grant", "translator", "translator", []string{"fr-FR"}, "fr-FR", true},
		{"other language", "translator", "translator", []string{"fr-FR"}, "de-DE", false},
		{"no language", "translator", "translator", []string{"fr-FR"}, "", true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			api, scope := issueSheetGrantAPI(t, tc.workspaceRole, tc.grantRole, tc.locales)
			id, _ := mustIssueSheetIssue(t, scope, 1, "Shared query")
			other, _ := mustIssueSheetIssue(t, scope, 2, "Other query")
			if tc.issueLocale != "" {
				setIssueLocale(t, scope, id, tc.issueLocale)
			}

			got := issueSheetServe(api, scope.WorkOSUserID, issueSheetAuthedRequest(http.MethodGet, issueSheetPath(scope, "/"+id), ""))
			require.Equal(t, http.StatusOK, got.Code, got.Body.String())
			require.Equal(t, tc.allowed, decodeIssue(t, got)["canEdit"])
			// Everyone who can read a query may comment on it and watch it.
			comment := issueSheetServe(api, scope.WorkOSUserID, issueSheetAuthedRequest(http.MethodPost, issueSheetPath(scope, "/"+id+"/comments"), `{"body":"Hello"}`))
			require.Equal(t, http.StatusCreated, comment.Code, comment.Body.String())

			ensured := issueSheetServe(api, scope.WorkOSUserID, issueSheetAuthedRequest(http.MethodGet, issueSheetPath(scope, "/columns"), ""))
			require.Equal(t, http.StatusOK, ensured.Code)
			for _, change := range []struct{ method, suffix, body string }{
				{http.MethodPatch, "/" + id, `{"status":"in_progress"}`},
				{http.MethodPatch, "/" + id + "/values", `{"columnKey":"priority","value":"P1"}`},
				{http.MethodPost, "/" + id + "/relationships", `{"relatedIssueId":"` + other + `","kind":"blocks"}`},
				{http.MethodDelete, "/" + id, ""},
			} {
				if change.method == http.MethodDelete {
					// Bulk changes ask the same question for each query.
					bulk := issueSheetServeOrg(api, scope.WorkOSUserID, issueSheetAuthedRequest(http.MethodPost, scope.OrgPath("/issues/bulk-actions"),
						bulkActionBody(t, map[string]any{
							"action": "set_status", "status": "resolved",
							"issues": []map[string]string{{"issueId": id, "projectId": scope.ProjectID}},
						})))
					if tc.allowed {
						require.Contains(t, bulk.Body.String(), `"succeeded":1`)
					} else {
						require.Contains(t, bulk.Body.String(), `"forbidden"`)
					}
				}
				rec := issueSheetServe(api, scope.WorkOSUserID, issueSheetAuthedRequest(change.method, issueSheetPath(scope, change.suffix), change.body))
				if tc.allowed {
					require.Less(t, rec.Code, 300, "%s %s: %s", change.method, change.suffix, rec.Body.String())
				} else {
					require.Equal(t, http.StatusForbidden, rec.Code, "%s %s", change.method, change.suffix)
				}
			}
		})
	}
}

func TestIssueSheetGrantKeepsToItsLanguages(t *testing.T) {
	api, scope := issueSheetGrantAPI(t, "developer", "translator", []string{"fr-FR"})
	id, _ := mustIssueSheetIssue(t, scope, 1, "Shared query")
	for _, tc := range []struct {
		method, suffix, body string
		status               int
	}{
		{http.MethodPatch, "/" + id, `{"targetLocale":"de-DE"}`, http.StatusForbidden},
		{http.MethodPatch, "/" + id, `{"targetLocale":"fr-FR"}`, http.StatusOK},
		{http.MethodPost, "", `{"title":"German","targetLocale":"de-DE"}`, http.StatusForbidden},
		{http.MethodPost, "", `{"title":"French","targetLocale":"fr-FR"}`, http.StatusCreated},
		{http.MethodPost, "/import", `{}`, http.StatusForbidden},
		// A developer may change columns, but this grant does not let them manage the project.
		{http.MethodPost, "/columns", `{"key":"extra","label":"Extra","type":"text"}`, http.StatusForbidden},
	} {
		rec := issueSheetServe(api, scope.WorkOSUserID, issueSheetAuthedRequest(tc.method, issueSheetPath(scope, tc.suffix), tc.body))
		require.Equal(t, tc.status, rec.Code, "%s %s %s: %s", tc.method, tc.suffix, tc.body, rec.Body.String())
	}
}

func TestIssueSheetGrantImportAddsNoColumns(t *testing.T) {
	for _, tc := range []struct {
		grantRole, kind string
		status          int
	}{
		{"translator", "create", http.StatusForbidden},
		{"translator", "skip", http.StatusCreated},
		{"manager", "create", http.StatusCreated},
	} {
		t.Run(tc.grantRole+" "+tc.kind, func(t *testing.T) {
			api, scope := issueSheetGrantAPI(t, "developer", tc.grantRole, []string{})
			target := map[string]any{"kind": tc.kind}
			if tc.kind == "create" {
				target = map[string]any{"kind": "create", "key": "sprint", "label": "Sprint", "type": "text"}
			}
			body, err := json.Marshal(map[string]any{
				"content": "Title,Sprint\nImported,One",
				"mapping": []map[string]any{
					{"csvHeader": "Title", "target": map[string]any{"kind": "system", "field": "title"}},
					{"csvHeader": "Sprint", "target": target},
				},
			})
			require.NoError(t, err)
			rec := issueSheetServe(api, scope.WorkOSUserID, issueSheetAuthedRequest(http.MethodPost, issueSheetPath(scope, "/import"), string(body)))
			require.Equal(t, tc.status, rec.Code, rec.Body.String())
			var columns int
			require.NoError(t, scope.Pool.QueryRow(t.Context(), `
                select count(*) from issue_sheet_columns where project_id=$1 and key='sprint'`, scope.ProjectID).Scan(&columns))
			require.Equal(t, tc.status == http.StatusCreated && tc.kind == "create", columns == 1)
		})
	}
}

// The language can change after the handler's check and before the write, so each write checks it
// again. Calling the write directly stands in for that moment.
func TestIssueSheetWritesCheckTheLanguageAgain(t *testing.T) {
	api, scope := issueSheetGrantAPI(t, "translator", "translator", []string{"fr-FR"})
	id, _ := mustIssueSheetIssue(t, scope, 1, "Shared query")
	other, _ := mustIssueSheetIssue(t, scope, 2, "Other query")
	var relationshipID string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
        insert into issue_sheet_relationships (organization_id, project_id, issue_id, related_issue_id, kind)
        values ($1, $2, $3, $4, 'related') returning id`, scope.OrganizationID, scope.ProjectID, id, other).Scan(&relationshipID))
	actor := issueSheetActor{userID: scope.UserID, organizationID: scope.OrganizationID, role: "translator"}
	project, err := api.readableProject(t.Context(), actor, scope.ProjectID)
	require.NoError(t, err)
	setIssueLocale(t, scope, id, "fr-FR")
	require.NoError(t, api.requireIssueEdit(t.Context(), actor, project, id))
	setIssueLocale(t, scope, id, "de-DE")

	request := func(body string) *http.Request {
		return issueSheetAuthedRequest(http.MethodPost, issueSheetPath(scope, "/"+id), body)
	}
	for name, write := range map[string]func() error{
		"update": func() error {
			_, _, err := api.updateIssue(t.Context(), actor, project, id, request(`{"status":"resolved"}`))
			return err
		},
		"move to their language": func() error {
			_, _, err := api.updateIssue(t.Context(), actor, project, id, request(`{"targetLocale":"fr-FR"}`))
			return err
		},
		"set a value": func() error {
			_, _, err := api.setIssueValue(t.Context(), actor, project, id, request(`{"columnKey":"priority","value":"P1"}`))
			return err
		},
		"link": func() error {
			_, _, err := api.createRelationship(t.Context(), actor, project, id, request(`{"relatedIssueId":"`+other+`","kind":"blocks"}`))
			return err
		},
		"unlink": func() error {
			_, _, err := api.deleteRelationship(t.Context(), actor, project, id, relationshipID)
			return err
		},
		"delete": func() error {
			_, _, err := api.deleteIssue(t.Context(), actor, project, id)
			return err
		},
	} {
		t.Run(name, func(t *testing.T) {
			requireIssueFailure(t, write(), http.StatusForbidden, "forbidden")
		})
	}
	var status string
	var links int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
        select status, (select count(*) from issue_sheet_relationships where issue_id=$1)
        from issue_sheet_issues where id=$1`, id).Scan(&status, &links))
	require.Equal(t, "open", status)
	require.Equal(t, 1, links)
}

func TestIssueSheetPriorityChangeIsLogged(t *testing.T) {
	api, scope := issueSheetTestAPI(t, true)
	id, _ := mustIssueSheetIssue(t, scope, 1, "Query")
	columns := issueSheetServe(api, scope.WorkOSUserID, issueSheetAuthedRequest(http.MethodGet, issueSheetPath(scope, "/columns"), ""))
	require.Equal(t, http.StatusOK, columns.Code)
	// The same value again, and clearing it, add nothing.
	for _, value := range []string{`"P1"`, `"P1"`, `"P0"`, `null`} {
		rec := issueSheetServe(api, scope.WorkOSUserID, issueSheetAuthedRequest(http.MethodPatch, issueSheetPath(scope, "/"+id+"/values"),
			`{"columnKey":"priority","value":`+value+`}`))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	}
	rows, err := scope.Pool.Query(t.Context(), `
        select coalesce(payload->>'previousPriority', '-') || ' ' || (payload->>'nextPriority')
        from issue_sheet_activities where issue_id=$1 and type='priority_changed' order by created_at`, id)
	require.NoError(t, err)
	defer rows.Close()
	var changes []string
	for rows.Next() {
		var change string
		require.NoError(t, rows.Scan(&change))
		changes = append(changes, change)
	}
	require.Equal(t, []string{"- P1", "P1 P0"}, changes)
}

func TestIssueSheetRemovedRelationshipHistoryNamesTheOtherQuery(t *testing.T) {
	for _, tc := range []struct{ kind, fromStart, fromEnd string }{
		{"blocks", "blocks", "blocked_by"},
		{"duplicate_of", "duplicate_of", "duplicate"},
		{"related", "related", "related"},
	} {
		for _, fromEnd := range []bool{false, true} {
			api, scope := issueSheetTestAPI(t, true)
			start, _ := mustIssueSheetIssue(t, scope, 1, "Start")
			end, _ := mustIssueSheetIssue(t, scope, 2, "End")
			var relationshipID string
			require.NoError(t, scope.Pool.QueryRow(t.Context(), `
                insert into issue_sheet_relationships (organization_id, project_id, issue_id, related_issue_id, kind)
                values ($1, $2, $3, $4, $5) returning id`, scope.OrganizationID, scope.ProjectID, start, end, tc.kind).Scan(&relationshipID))
			page, other, want := start, end, tc.fromStart
			if fromEnd {
				page, other, want = end, start, tc.fromEnd
			}
			rec := issueSheetServe(api, scope.WorkOSUserID, issueSheetAuthedRequest(http.MethodDelete, issueSheetPath(scope, "/"+page+"/relationships/"+relationshipID), ""))
			require.Equal(t, http.StatusNoContent, rec.Code, rec.Body.String())
			var relatedID, kind string
			require.NoError(t, scope.Pool.QueryRow(t.Context(), `
                select payload->>'relatedIssueId', payload->>'kind' from issue_sheet_activities
                where issue_id=$1 and type='relationship_removed'`, page).Scan(&relatedID, &kind))
			require.Equal(t, other, relatedID)
			require.Equal(t, want, kind)
		}
	}
}
