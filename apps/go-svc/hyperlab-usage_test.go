package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

const japanCriterion = `{"type":"attribute","name":"country","match":"exact","value":"JP"}`

func (c hyperlabClient) createAudience(name string) string {
	c.t.Helper()
	body := c.do(http.MethodPost, "/audiences", fmt.Sprintf(`{"name":"%s","criterion":%s}`, name, japanCriterion), 201)
	return body["audience"].(map[string]any)["id"].(string)
}

func (c hyperlabClient) createExperiment(body string) string {
	c.t.Helper()
	return c.do(http.MethodPost, "/experiments", body, 201)["experiment"].(map[string]any)["id"].(string)
}

func usageExperiments(raw any) []map[string]any {
	items := []map[string]any{}
	for _, item := range raw.(map[string]any)["experiments"].([]any) {
		items = append(items, item.(map[string]any))
	}
	return items
}

func TestHyperlabCheckJSONValue(t *testing.T) {
	for raw, want := range map[string]error{
		`{"a":1,"b":{"a":2}}`:        nil,
		`[{"a":1},{"a":1}]`:          nil,
		`"text"`:                     nil,
		`null`:                       nil,
		`{"a":1,"a":2}`:              errDuplicateJSONKey,
		`{"x":[{"b":1,"\u0062":2}]}`: errDuplicateJSONKey,
		`{"a":"\u0000"}`:             errInvalidJSONValue,
		`{"a":1`:                     errInvalidJSONValue,
		`{} {}`:                      errInvalidJSONValue,
		``:                           errInvalidJSONValue,
	} {
		key, err := checkJSONValue(json.RawMessage(raw))
		require.ErrorIs(t, err, want, raw)
		if errors.Is(want, errDuplicateJSONKey) {
			require.NotEmpty(t, key, raw)
		}
	}
}

func TestHyperlabCriterionValues(t *testing.T) {
	rule := func(match, value string) string {
		return fmt.Sprintf(`{"type":"attribute","name":"age","match":"%s"%s}`, match, value)
	}
	for raw, valid := range map[string]bool{
		rule("exact", `,"value":"US"`):                            true,
		rule("exact", `,"value":false`):                           true,
		rule("exact", `,"value":""`):                              false,
		rule("exact", ""):                                         false,
		rule("exact", `,"value":["a"]`):                           false,
		rule("gt", `,"value":3`):                                  true,
		rule("gt", `,"value":"3"`):                                false,
		rule("in", `,"value":["US","FR"]`):                        true,
		rule("in", `,"value":[]`):                                 false,
		rule("in", `,"value":["US",""]`):                          false,
		rule("contains_substring", ""):                            false,
		rule("is_null", ""):                                       true,
		`{"type":"not","children":[` + rule("is_null", "") + `]}`: true,
		`{"type":"not","children":[` + rule("is_null", "") + `,` + rule("is_null", "") + `]}`: false,
	} {
		require.Equal(t, valid, validCriterion(json.RawMessage(raw)), raw)
	}
}

func TestHyperlabAudienceUsage(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	c := newHyperlabClient(t, scope, "admin")
	audienceID, otherID := c.createAudience("Japan"), c.createAudience("Everyone else")
	pack, _ := insertHyperlabDistribution(t, scope, "Pack", "json", "main", false)
	releaseHyperlabDistribution(t, scope, pack, "ja-JP")

	detail := c.do(http.MethodGet, "/audiences/"+audienceID, "", 200)
	require.Empty(t, usageExperiments(detail["usage"]))
	reviewed := detail["usage"].(map[string]any)["revision"].(string)
	updatedAt := detail["audience"].(map[string]any)["updatedAt"].(string)

	whole := c.createExperiment(fmt.Sprintf(`{"name":"A whole","audienceId":"%s","variants":[
		{"key":"control","isControl":true,"rolloutPercentage":10000,"distributionId":"%s","flags":[{"newFlagKey":"cta"}]}]}`, audienceID, pack))
	part := c.createExperiment(fmt.Sprintf(`{"name":"B part","audienceId":"%s","variants":[
		{"key":"control","isControl":true,"rolloutPercentage":5000},
		{"key":"warm","audienceId":"%s","rolloutPercentage":5000}]}`, otherID, audienceID))

	usage := c.do(http.MethodGet, "/audiences/"+audienceID, "", 200)["usage"]
	items := usageExperiments(usage)
	require.Len(t, items, 2)
	require.Equal(t, true, items[0]["wholeExperiment"])
	require.Equal(t, "draft", items[0]["delivery"])
	require.Equal(t, scope.ProjectID, items[0]["projects"].([]any)[0].(map[string]any)["id"])
	require.Equal(t, false, items[1]["wholeExperiment"])
	require.Equal(t, "warm", items[1]["variants"].([]any)[0].(map[string]any)["key"])

	// Two experiments appeared after the member reviewed the impact.
	save := func(revision, updated string, status int) map[string]any {
		return c.do(http.MethodPut, "/audiences/"+audienceID, fmt.Sprintf(
			`{"criterion":%s,"expectedUsageRevision":"%s","expectedUpdatedAt":"%s"}`, japanCriterion, revision, updated), status)
	}
	refused := save(reviewed, updatedAt, 409)
	require.Equal(t, "audience_usage_changed", refused["error"])
	fresh := refused["details"].(map[string]any)["usage"].(map[string]any)
	require.Len(t, fresh["experiments"], 2)

	// Starting one of them changes what the save does too.
	c.do(http.MethodPut, "/experiments/"+whole, `{"status":"active"}`, 200)
	require.Equal(t, "audience_usage_changed", save(fresh["revision"].(string), updatedAt, 409)["error"])
	current := c.do(http.MethodGet, "/audiences/"+audienceID, "", 200)["usage"].(map[string]any)["revision"].(string)
	time.Sleep(2 * time.Millisecond)
	save(current, updatedAt, 200)
	require.Equal(t, "audience_changed", save(current, updatedAt, 409)["error"])
	// Older clients send neither.
	c.do(http.MethodPut, "/audiences/"+audienceID, `{"description":"Old client"}`, 200)
	c.do(http.MethodPut, "/audiences/"+audienceID, `{"criterion":{"type":"attribute","name":"age","match":"gt","value":"x"}}`, 400)

	// A draft or archived experiment keeps its audience as well: it can start later.
	c.do(http.MethodDelete, "/experiments/"+whole, "", 204)
	c.do(http.MethodPut, "/experiments/"+part, `{"status":"archived"}`, 200)
	refused = c.do(http.MethodDelete, "/audiences/"+audienceID, "", 409)
	require.Equal(t, "audience_in_use", refused["error"])
	require.Equal(t, part, usageExperiments(refused["details"].(map[string]any)["usage"])[0]["id"])
	c.do(http.MethodDelete, "/experiments/"+part, "", 204)
	c.do(http.MethodDelete, "/audiences/"+audienceID, "", 204)
	c.do(http.MethodDelete, "/audiences/"+audienceID, "", 404)
}

func TestHyperlabUsageHidesProjects(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	c := newHyperlabClient(t, scope, "admin")
	audienceID := c.createAudience("Japan")
	pack, _ := insertHyperlabDistribution(t, scope, "Secret pack", "json", "main", false)
	c.createExperiment(fmt.Sprintf(`{"name":"Tone","audienceId":"%s","variants":[
		{"key":"control","isControl":true,"rolloutPercentage":10000,"distributionId":"%s","flags":[{"newFlagKey":"tone"}]}]}`, audienceID, pack))
	teamID := scope.MustTeam(t, "private-"+uuid.NewString()[:8], "Private", "")
	_, err := scope.Pool.Exec(t.Context(), `update projects set team_id=$2 where id=$1`, scope.ProjectID, teamID)
	require.NoError(t, err)

	scope.SetRole(t, "translator")
	reader := newHyperlabClient(t, scope, "translator")
	rec := workspaceRequest(t, reader.h, scope, http.MethodGet, reader.base+"/audiences", "")
	require.Equal(t, 200, rec.Code, rec.Body.String())
	require.NotContains(t, rec.Body.String(), scope.ProjectID)
	rec = workspaceRequest(t, reader.h, scope, http.MethodGet, reader.base+"/flags", "")
	require.Equal(t, 200, rec.Code, rec.Body.String())
	require.NotContains(t, rec.Body.String(), scope.ProjectID)
	require.NotContains(t, rec.Body.String(), "Secret pack")

	item := usageExperiments(reader.do(http.MethodGet, "/audiences/"+audienceID, "", 200)["usage"])[0]
	require.Empty(t, item["projects"])
	require.EqualValues(t, 1, item["hiddenProjectCount"])

	// A grant opens the project without the team, so its usage shows too.
	_, err = scope.Pool.Exec(t.Context(), `
		insert into project_access_grants (organization_id, project_id, user_id, role)
		values ($1, $2, $3, 'viewer')`, scope.OrganizationID, scope.ProjectID, scope.UserID)
	require.NoError(t, err)
	item = usageExperiments(reader.do(http.MethodGet, "/audiences/"+audienceID, "", 200)["usage"])[0]
	require.Equal(t, scope.ProjectID, item["projects"].([]any)[0].(map[string]any)["id"])
	require.EqualValues(t, 0, item["hiddenProjectCount"])
	rec = workspaceRequest(t, reader.h, scope, http.MethodGet, reader.base+"/flags", "")
	require.Contains(t, rec.Body.String(), "Secret pack")

	reader.do(http.MethodDelete, "/audiences/"+audienceID, "", 403)
	reader.do(http.MethodPut, "/audiences/"+audienceID, `{"name":"Mine"}`, 403)
}

func TestHyperlabFlagUsageAndSettings(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	c := newHyperlabClient(t, scope, "admin")
	pack, _ := insertHyperlabDistribution(t, scope, "Pack", "json", "main", false)
	releaseHyperlabDistribution(t, scope, pack, "fr-FR")
	c.createExperiment(fmt.Sprintf(`{"name":"First","variants":[
		{"key":"control","isControl":true,"rolloutPercentage":10000,"distributionId":"%s","flags":[{"newFlagKey":"cta","payload":{"tone":"calm"}}]}]}`, pack))
	flagID := c.do(http.MethodGet, "/flags", "", 200)["flags"].([]any)[0].(map[string]any)["id"].(string)
	second := c.createExperiment(`{"name":"Second"}`)
	variant := c.do(http.MethodGet, "/experiments/"+second, "", 200)["variants"].([]any)[0].(map[string]any)["id"].(string)
	assign := fmt.Sprintf(`{"flagId":"%s","variantId":"%s","payload":%%s}`, flagID, variant)
	require.Equal(t, "duplicate_json_key", c.do(http.MethodPost, "/assignments", fmt.Sprintf(assign, `{"a":1,"a":2}`), 400)["error"])
	c.do(http.MethodPost, "/assignments", fmt.Sprintf(assign, "null"), 201)
	require.Equal(t, "assignment_exists", c.do(http.MethodPost, "/assignments", fmt.Sprintf(assign, "null"), 409)["error"])

	items := usageExperiments(c.do(http.MethodGet, "/flags/"+flagID, "", 200)["usage"])
	require.Len(t, items, 2)
	control := items[0]["variants"].([]any)[0].(map[string]any)
	require.Equal(t, map[string]any{"tone": "calm"}, control["payload"])
	require.Equal(t, "Pack", control["distribution"].(map[string]any)["name"])
	require.EqualValues(t, 1, control["distribution"].(map[string]any)["releaseSequence"])
	require.NotEmpty(t, control["assignmentId"])

	refused := c.do(http.MethodDelete, "/flags/"+flagID, "", 409)
	require.Equal(t, "flag_in_use", refused["error"])
	require.Len(t, usageExperiments(refused["details"].(map[string]any)["usage"]), 2)

	setting := c.do(http.MethodPost, "/flags", `{"key":"banner","kind":"config"}`, 201)["flag"].(map[string]any)["id"].(string)
	refused = c.do(http.MethodPut, "/flags/"+setting+"/config", `{"value":{"a":{"b":1,"b":2}}}`, 400)
	require.Equal(t, "duplicate_json_key", refused["error"])
	require.Equal(t, "b", refused["details"].(map[string]any)["key"])
	c.do(http.MethodPut, "/flags/"+setting+"/config", `{"value":"\u0000"}`, 400)
	c.do(http.MethodPut, "/flags/"+setting+"/config", `{"value":{"a":1}}`, 200)
	listed := c.do(http.MethodGet, "/flags", "", 200)["flags"].([]any)[0].(map[string]any)
	require.Equal(t, `{"a": 1}`, listed["configPreview"])
	c.do(http.MethodDelete, "/flags/"+setting, "", 204)
}

// An experiment starts using the item while another member deletes it: the delete waits, then sees it.
func TestHyperlabDeleteRacesNewLink(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	c := newHyperlabClient(t, scope, "admin")
	flagID := c.do(http.MethodPost, "/flags", `{"key":"race"}`, 201)["flag"].(map[string]any)["id"].(string)
	audienceID := c.createAudience("Race")
	experimentID := c.createExperiment(`{"name":"Late"}`)

	tx, err := scope.Pool.Begin(t.Context())
	require.NoError(t, err)
	defer func() { _ = tx.Rollback(t.Context()) }()
	require.NoError(t, assertAudienceIn(t.Context(), tx, scope.OrganizationID, &audienceID))
	_, err = lockExperimentFlag(t.Context(), tx, scope.OrganizationID, flagID)
	require.NoError(t, err)
	_, err = tx.Exec(t.Context(), `update experiments set audience_id=$2 where id=$1`, experimentID, audienceID)
	require.NoError(t, err)
	_, err = tx.Exec(t.Context(), `insert into experiment_flag_assignments (flag_id, variant_id)
		select $1, id from experiment_variants where experiment_id=$2`, flagID, experimentID)
	require.NoError(t, err)

	results := make(chan *httptest.ResponseRecorder, 2)
	for _, path := range []string{"/flags/" + flagID, "/audiences/" + audienceID} {
		go func() { results <- workspaceRequest(t, c.h, scope, http.MethodDelete, c.base+path, "") }()
	}
	select {
	case rec := <-results:
		t.Fatalf("the delete did not wait: %d %s", rec.Code, rec.Body.String())
	case <-time.After(300 * time.Millisecond):
	}
	require.NoError(t, tx.Commit(t.Context()))
	for range 2 {
		rec := <-results
		require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
	}
}

func TestHyperlabRevokeKeyKeepsFirstTime(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	c := newHyperlabClient(t, scope, "admin")
	created := c.do(http.MethodPost, "/keys", `{"name":"Web"}`, 201)["key"].(map[string]any)
	path := "/keys/" + created["id"].(string)
	rec := workspaceRequest(t, c.h, scope, http.MethodGet, c.base+"/keys", "")
	require.NotContains(t, rec.Body.String(), created["secret"].(string))
	require.NotContains(t, rec.Body.String(), "secret")
	first := c.do(http.MethodDelete, path, "", 200)["key"].(map[string]any)["revokedAt"]
	time.Sleep(5 * time.Millisecond)
	require.Equal(t, first, c.do(http.MethodDelete, path, "", 200)["key"].(map[string]any)["revokedAt"])
	newHyperlabClient(t, scope, "translator").do(http.MethodDelete, path, "", 403)
}
