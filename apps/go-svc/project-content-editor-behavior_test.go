package main

import (
	"encoding/json"
	"net/http"
	"sync"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

type contentEditorBehaviorResponseBody struct {
	ContentEditorBehavior struct {
		AutomaticallyGroupIdenticalStrings bool                         `json:"automaticallyGroupIdenticalStrings"`
		GroupingRevision                   int                          `json:"groupingRevision"`
		ApprovedTranslationsOnSourceChange string                       `json:"approvedTranslationsOnSourceChange"`
		DeliveryRequirement                string                       `json:"deliveryRequirement"`
		SourceTextEditable                 bool                         `json:"sourceTextEditable"`
		CanManage                          bool                         `json:"canManage"`
		CanEditSourceText                  bool                         `json:"canEditSourceText"`
		Pretranslation                     nativeproject.Pretranslation `json:"pretranslation"`
	} `json:"contentEditorBehavior"`
}

func TestUpdateContentEditorBehaviorPretranslation(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}
	path := scope.OrgPath("/projects/" + scope.ProjectID + "/content-editor-behavior")

	rec := projectMutationRequest(api, scope, http.MethodPatch, path, map[string]any{
		"pretranslation": map[string]any{
			"memoryThreshold": 85, "confirmExactMatches": true, "lockExactMatches": true, "strictTerminology": true,
			"memoryExamples": true,
		},
	})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var resp contentEditorBehaviorResponseBody
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
	require.Equal(t, nativeproject.Pretranslation{
		MemoryThreshold: 85, ConfirmExactMatches: true, LockExactMatches: true, AIFill: true,
		StrictTerminology: true, MemoryExamples: true,
	}, resp.ContentEditorBehavior.Pretranslation)

	// Turning confirmation off turns locking off with it.
	rec = projectMutationRequest(api, scope, http.MethodPatch, path, map[string]any{
		"pretranslation": map[string]any{"confirmExactMatches": false, "aiFill": false},
	})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
	// Fields the patch leaves out keep their values.
	require.Equal(t, nativeproject.Pretranslation{MemoryThreshold: 85, StrictTerminology: true, MemoryExamples: true}, resp.ContentEditorBehavior.Pretranslation)

	for _, invalid := range []map[string]any{
		{"memoryThreshold": 49},
		{"memoryThreshold": 101},
		{"lockExactMatches": true},
	} {
		rec = projectMutationRequest(api, scope, http.MethodPatch, path, map[string]any{"pretranslation": invalid})
		require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
	}
}

func TestUpdateContentEditorBehaviorSourceTextEditable(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}
	path := scope.OrgPath("/projects/" + scope.ProjectID + "/content-editor-behavior")

	rec := projectMutationRequest(api, scope, http.MethodPatch, path, map[string]any{"sourceTextEditable": true})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var resp contentEditorBehaviorResponseBody
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
	require.True(t, resp.ContentEditorBehavior.SourceTextEditable)
	require.True(t, resp.ContentEditorBehavior.CanEditSourceText)
	// Not a grouping change, so open content editors don't refresh.
	require.Equal(t, 0, resp.ContentEditorBehavior.GroupingRevision)

	rec = projectMutationRequest(api, scope, http.MethodPatch, path, map[string]any{"sourceTextEditable": false})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
	require.False(t, resp.ContentEditorBehavior.SourceTextEditable)
	require.False(t, resp.ContentEditorBehavior.CanEditSourceText)
}

func TestContentEditorBehaviorCanEditSourceTextByRole(t *testing.T) {
	for _, tc := range []struct {
		role string
		want bool
	}{
		{"admin", true},
		{"localization_manager", true},
		{"developer", true},
		{"reviewer", false},
		{"translator", false},
		{"member", false},
	} {
		on := contentEditorBehavior{sourceTextEditable: true}.response(projectActor{role: tc.role})
		require.Equal(t, tc.want, on["contentEditorBehavior"].(map[string]any)["canEditSourceText"], tc.role)
		off := contentEditorBehavior{}.response(projectActor{role: tc.role})
		require.Equal(t, false, off["contentEditorBehavior"].(map[string]any)["canEditSourceText"], tc.role)
	}
}

func patchContentEditorBehavior(api *projectAPI, scope *testenv.Scope, value bool) *contentEditorBehaviorResponseBody {
	rec := projectMutationRequest(api, scope, http.MethodPatch, scope.OrgPath("/projects/"+scope.ProjectID+"/content-editor-behavior"), map[string]any{
		"automaticallyGroupIdenticalStrings": value,
	})
	if rec.Code != http.StatusOK {
		return nil
	}
	var resp contentEditorBehaviorResponseBody
	if json.Unmarshal(rec.Body.Bytes(), &resp) != nil {
		return nil
	}
	return &resp
}

func TestUpdateContentEditorBehaviorHappyPath(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}

	rec := projectMutationRequest(api, scope, http.MethodPatch, scope.OrgPath("/projects/"+scope.ProjectID+"/content-editor-behavior"), map[string]any{
		"automaticallyGroupIdenticalStrings": true,
	})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var resp contentEditorBehaviorResponseBody
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
	require.True(t, resp.ContentEditorBehavior.AutomaticallyGroupIdenticalStrings)
	require.Equal(t, 1, resp.ContentEditorBehavior.GroupingRevision)
	require.True(t, resp.ContentEditorBehavior.CanManage)

	rec = projectMutationRequest(api, scope, http.MethodPatch, scope.OrgPath("/projects/"+scope.ProjectID+"/content-editor-behavior"), map[string]any{
		"automaticallyGroupIdenticalStrings": false,
	})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
	require.False(t, resp.ContentEditorBehavior.AutomaticallyGroupIdenticalStrings)
	require.Equal(t, 2, resp.ContentEditorBehavior.GroupingRevision)
}

func TestUpdateContentEditorBehaviorNoOpDoesNotIncrementRevision(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}

	first := patchContentEditorBehavior(api, scope, true)
	require.NotNil(t, first)
	require.Equal(t, 1, first.ContentEditorBehavior.GroupingRevision)

	second := patchContentEditorBehavior(api, scope, true)
	require.NotNil(t, second)
	require.True(t, second.ContentEditorBehavior.AutomaticallyGroupIdenticalStrings)
	require.Equal(t, 1, second.ContentEditorBehavior.GroupingRevision, "a no-op request for the same value must not bump the revision")
}

func TestUpdateContentEditorBehaviorAuthorizationMatrix(t *testing.T) {
	testenv.Require(t)
	cases := []struct {
		role    string
		allowed bool
	}{
		{"admin", true},
		{"localization_manager", true},
		{"developer", false},
		{"reviewer", false},
		{"translator", false},
		{"member", false},
	}
	for _, tc := range cases {
		t.Run(tc.role, func(t *testing.T) {
			scope := testenv.Seed(t, testenv.Options{Role: tc.role})
			teamID := scope.MustTeam(t, "team-cat-"+tc.role, "Team", "member")
			scope.MustProject(t, scope.ProjectID, "CAT Behavior Role Test")
			_, err := scope.Pool.Exec(t.Context(), `update projects set team_id=$2 where id=$1`, scope.ProjectID, teamID)
			require.NoError(t, err)

			api := &projectAPI{pool: scope.Pool, membership: scope.Membership(tc.role)}
			rec := projectMutationRequest(api, scope, http.MethodPatch, scope.OrgPath("/projects/"+scope.ProjectID+"/content-editor-behavior"), map[string]any{
				"automaticallyGroupIdenticalStrings": true,
			})
			if tc.allowed {
				require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			} else {
				require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
				require.Contains(t, rec.Body.String(), `"forbidden"`)
			}
		})
	}
}

func TestUpdateContentEditorBehaviorNotFound(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}

	rec := projectMutationRequest(api, scope, http.MethodPatch, scope.OrgPath("/projects/does-not-exist/content-editor-behavior"), map[string]any{
		"automaticallyGroupIdenticalStrings": true,
	})
	require.Equal(t, http.StatusNotFound, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"project_not_found"`)
}

func TestUpdateContentEditorBehaviorInvalidPayload(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}

	rec := projectMutationRequest(api, scope, http.MethodPatch, scope.OrgPath("/projects/"+scope.ProjectID+"/content-editor-behavior"), map[string]any{})
	require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"invalid_project_payload"`)
}

func TestConcurrentContentEditorBehaviorToggle(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}

	var initialRevision int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select cat_grouping_revision from projects where id=$1`, scope.ProjectID).Scan(&initialRevision))

	const concurrency = 12
	var wg sync.WaitGroup
	results := make(chan *contentEditorBehaviorResponseBody, concurrency)
	for i := 0; i < concurrency; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			results <- patchContentEditorBehavior(api, scope, true)
		}()
	}
	wg.Wait()
	close(results)

	for resp := range results {
		require.NotNil(t, resp, "every concurrent request must succeed")
		require.True(t, resp.ContentEditorBehavior.AutomaticallyGroupIdenticalStrings)
		require.Equal(t, initialRevision+1, resp.ContentEditorBehavior.GroupingRevision,
			"every response, real transition or no-op fallback, must observe the single post-transition revision")
	}

	var finalValue bool
	var finalRevision int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
		select automatically_group_identical_strings, cat_grouping_revision from projects where id=$1`,
		scope.ProjectID).Scan(&finalValue, &finalRevision))
	require.True(t, finalValue)
	require.Equal(t, initialRevision+1, finalRevision, "concurrent requests for the same value must produce exactly one increment, never lost or duplicated")
}

func TestUpdateApprovedTranslationsOnSourceChange(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}
	path := scope.OrgPath("/projects/" + scope.ProjectID + "/content-editor-behavior")

	rec := projectRequest(api, scope, path)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var resp contentEditorBehaviorResponseBody
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
	require.Equal(t, "needs_review", resp.ContentEditorBehavior.ApprovedTranslationsOnSourceChange, "new projects send approved translations back to review")

	rec = projectMutationRequest(api, scope, http.MethodPatch, path, map[string]any{
		"approvedTranslationsOnSourceChange": "stay_approved",
	})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
	require.Equal(t, "stay_approved", resp.ContentEditorBehavior.ApprovedTranslationsOnSourceChange)
	require.False(t, resp.ContentEditorBehavior.AutomaticallyGroupIdenticalStrings)
	require.Equal(t, 0, resp.ContentEditorBehavior.GroupingRevision, "the source change setting must not bump the grouping revision")

	rec = projectMutationRequest(api, scope, http.MethodPatch, path, map[string]any{
		"approvedTranslationsOnSourceChange": "clear",
	})
	require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"invalid_project_payload"`)

	var stored string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select approved_translations_on_source_change from projects where id=$1`, scope.ProjectID).Scan(&stored))
	require.Equal(t, "stay_approved", stored)
}

func TestUpdateDeliveryRequirement(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}
	path := scope.OrgPath("/projects/" + scope.ProjectID + "/content-editor-behavior")

	rec := projectRequest(api, scope, path)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var resp contentEditorBehaviorResponseBody
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
	require.Equal(t, "any", resp.ContentEditorBehavior.DeliveryRequirement, "projects deliver as before until someone asks for more")

	for _, value := range []string{"approved", "one_review", "two_reviews", "any", "two_reviews"} {
		rec = projectMutationRequest(api, scope, http.MethodPatch, path, map[string]any{"deliveryRequirement": value})
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
		require.Equal(t, value, resp.ContentEditorBehavior.DeliveryRequirement)
	}

	rec = projectMutationRequest(api, scope, http.MethodPatch, path, map[string]any{"deliveryRequirement": "three_reviews"})
	require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"invalid_project_payload"`)

	reviewer := &projectAPI{pool: scope.Pool, membership: scope.Membership("reviewer")}
	rec = projectMutationRequest(reviewer, scope, http.MethodPatch, path, map[string]any{"deliveryRequirement": "any"})
	require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())

	var stored string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select delivery_requirement from projects where id=$1`, scope.ProjectID).Scan(&stored))
	require.Equal(t, "two_reviews", stored)
}

func TestUpdateBothContentEditorBehaviorSettings(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}

	rec := projectMutationRequest(api, scope, http.MethodPatch, scope.OrgPath("/projects/"+scope.ProjectID+"/content-editor-behavior"), map[string]any{
		"automaticallyGroupIdenticalStrings": true,
		"approvedTranslationsOnSourceChange": "needs_review",
	})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var resp contentEditorBehaviorResponseBody
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
	require.True(t, resp.ContentEditorBehavior.AutomaticallyGroupIdenticalStrings)
	require.Equal(t, 1, resp.ContentEditorBehavior.GroupingRevision)
	require.Equal(t, "needs_review", resp.ContentEditorBehavior.ApprovedTranslationsOnSourceChange)
}
