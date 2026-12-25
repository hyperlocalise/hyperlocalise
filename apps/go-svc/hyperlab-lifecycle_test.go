package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/experiment"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func releaseHyperlabDistribution(t *testing.T, scope *testenv.Scope, distributionID string, locales ...string) {
	t.Helper()
	var format string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select format::text from ota_distributions where id=$1`,
		distributionID).Scan(&format))
	manifest, err := json.Marshal(map[string]any{"languages": locales, "format": publicOtaFormat(format)})
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `insert into ota_releases
		(organization_id, distribution_id, sequence, manifest) values ($1, $2, 1, $3)`,
		scope.OrganizationID, distributionID, string(manifest))
	require.NoError(t, err)
}

func TestClosestLocale(t *testing.T) {
	locales := []string{"de-DE", "fr-FR", "fr-CA"}
	for wanted, expected := range map[string]string{"fr": "fr-FR", "fr_CA": "fr-CA", "FR-ca": "fr-CA", "fr-BE": "fr-FR"} {
		got := closestLocale(locales, wanted)
		require.NotNil(t, got, wanted)
		require.Equal(t, expected, *got, wanted)
	}
	for _, test := range []struct {
		locales          []string
		wanted, expected string
	}{
		{[]string{"zh-CN", "zh-TW"}, "zh-Hant-HK", "zh-TW"},
		{[]string{"zh-TW", "zh-CN"}, "zh-Hans-CN", "zh-CN"},
		{[]string{"zh-CN"}, "zh-TW", "zh-CN"},
		{[]string{"fr-CA", "fr-FR", "fr"}, "fr-BE", "fr"},
		{[]string{"sv-SE", "nb-NO"}, "no", "nb-NO"},
	} {
		got := closestLocale(test.locales, test.wanted)
		require.NotNil(t, got, test.wanted)
		require.Equal(t, test.expected, *got, test.wanted)
	}
	require.Nil(t, closestLocale(locales, "ja-JP"))
	require.Nil(t, closestLocale(locales, ""))
}

func TestExperimentDelivery(t *testing.T) {
	now := time.Now()
	item := hyperlabExperiment{Status: "active", StartAt: now.Add(-time.Hour), EndAt: now.Add(time.Hour)}
	require.Equal(t, "running", experimentDelivery(item, now))
	require.Equal(t, "scheduled", experimentDelivery(item, now.Add(-2*time.Hour)))
	require.Equal(t, "ended", experimentDelivery(item, now.Add(2*time.Hour)))
	item.Status = "draft"
	require.Equal(t, "draft", experimentDelivery(item, now))
}

type hyperlabClient struct {
	t     *testing.T
	h     *handler
	scope *testenv.Scope
	base  string
}

func newHyperlabClient(t *testing.T, scope *testenv.Scope, role string) hyperlabClient {
	return hyperlabClient{t, workspaceHandler(scope, role, stubWorkspaceFlags{enabled: true}), scope, scope.OrgPath("/hyperlab")}
}

func (c hyperlabClient) do(method, path, body string, status int) map[string]any {
	c.t.Helper()
	rec := workspaceRequest(c.t, c.h, c.scope, method, c.base+path, body)
	require.Equal(c.t, status, rec.Code, rec.Body.String())
	var out map[string]any
	if status != http.StatusNoContent {
		require.NoError(c.t, json.Unmarshal(rec.Body.Bytes(), &out))
	}
	return out
}

func issueCodes(raw any) []string {
	codes := []string{}
	for _, issue := range raw.([]any) {
		codes = append(codes, issue.(map[string]any)["code"].(string))
	}
	return codes
}

func TestHyperlabFlagOnlyDraft(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	c := newHyperlabClient(t, scope, "admin")
	created := c.do(http.MethodPost, "/experiments", `{"name":"Banner","kind":"toggle","variants":[
		{"key":"control","isControl":true,"rolloutPercentage":10000,"flags":[{"newFlagKey":"banner","payload":{"tone":"calm"}}]}]}`, 201)
	id := created["experiment"].(map[string]any)["id"].(string)
	require.Equal(t, "draft", created["experiment"].(map[string]any)["status"])

	listed := c.do(http.MethodGet, "/experiments", "", 200)["experiments"].([]any)[0].(map[string]any)
	require.Empty(t, listed["projectIds"], "without a pack it belongs to no project")
	require.Len(t, listed["variants"], 1)

	readiness := c.do(http.MethodGet, "/experiments/"+id+"/readiness", "", 200)["readiness"].(map[string]any)
	require.Equal(t, true, readiness["ready"])

	result := c.do(http.MethodPost, "/experiments/"+id+"/test-visitor", `{"targetingKey":"v1"}`, 200)["result"].(map[string]any)
	require.Equal(t, "matched", result["outcome"])
	require.Equal(t, "draft", result["delivery"])
	require.Nil(t, result["pack"])
	require.Equal(t, map[string]any{"tone": "calm"}, result["flags"].([]any)[0].(map[string]any)["value"])
}

func TestHyperlabThreeVariantExperiment(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	c := newHyperlabClient(t, scope, "admin")
	controlPack, _ := insertHyperlabDistribution(t, scope, "Control pack", "json", "main", false)
	warmPack, _ := insertHyperlabDistribution(t, scope, "Warm pack", "json", "main", false)
	xmlPack, _ := insertHyperlabDistribution(t, scope, "XML pack", "android_xml", "main", false)
	releaseHyperlabDistribution(t, scope, controlPack, "fr-FR", "de-DE")
	releaseHyperlabDistribution(t, scope, xmlPack, "fr-FR")

	body := func(rollout int, extra string) string {
		return fmt.Sprintf(`{"name":"Tone","kind":"ab"%s,"variants":[
			{"key":"control","isControl":true,"rolloutPercentage":%d,"distributionId":"%s","flags":[{"newFlagKey":"tone"}]},
			{"key":"warm","rolloutPercentage":3000,"distributionId":"%s","flags":[{"newFlagKey":"tone","payload":"warm"},{"newFlagKey":"emoji"}]},
			{"key":"formal","rolloutPercentage":3000,"flags":[{"newFlagKey":"tone","payload":"formal"}]}]}`, extra, rollout, controlPack, warmPack)
	}
	require.Equal(t, "invalid_variant_rollouts", c.do(http.MethodPost, "/experiments", body(3000, ""), 400)["error"])
	setting := c.do(http.MethodPost, "/flags", `{"key":"setting","kind":"config"}`, 201)["flag"].(map[string]any)["id"].(string)
	require.Equal(t, "flag_is_config", c.do(http.MethodPost, "/experiments", fmt.Sprintf(`{"name":"Setting","variants":[
		{"key":"control","isControl":true,"rolloutPercentage":10000,"flags":[{"flagId":"%s"}]}]}`, setting), 400)["error"])
	require.Equal(t, "invalid_experiment_payload", c.do(http.MethodPost, "/experiments", body(4000, `,"timezone":"Mars/Base"`), 400)["error"])
	id := c.do(http.MethodPost, "/experiments", body(4000, ""), 201)["experiment"].(map[string]any)["id"].(string)

	detail := c.do(http.MethodGet, "/experiments/"+id, "", 200)
	variants := detail["variants"].([]any)
	require.Len(t, variants, 3)
	ids := map[string]string{}
	for i, key := range []string{"control", "warm", "formal"} {
		variant := variants[i].(map[string]any)
		require.Equal(t, key, variant["key"])
		ids[key] = variant["id"].(string)
	}
	require.Len(t, detail["allocations"], 3)

	// The warm pack has no release yet.
	refused := c.do(http.MethodPut, "/experiments/"+id, `{"status":"active"}`, 409)
	require.Equal(t, "experiment_not_ready", refused["error"])
	require.Equal(t, []string{"pack_unpublished"}, issueCodes(refused["details"].(map[string]any)["issues"]))

	releaseHyperlabDistribution(t, scope, warmPack, "fr-FR")
	// Saved formats that are not published yet change nothing: apps still get the released files.
	_, err := scope.Pool.Exec(t.Context(), `update ota_distributions set format =
		(case when id=$1 then 'android_xml' else 'json' end)::ota_distribution_format where id = any($2::uuid[])`,
		warmPack, []string{warmPack, xmlPack})
	require.NoError(t, err)
	bindings, err := experiment.NewPGStoreFromPool(scope.Pool).LoadOtaBindings(t.Context(), scope.OrganizationID, []string{ids["warm"]})
	require.NoError(t, err)
	require.Len(t, bindings, 1)
	require.Equal(t, "json", bindings[0].Format)
	readiness := c.do(http.MethodGet, "/experiments/"+id+"/readiness", "", 200)["readiness"].(map[string]any)
	require.Equal(t, true, readiness["ready"])
	require.Equal(t, []string{"pack_locale_limited"}, issueCodes(readiness["issues"]))
	c.do(http.MethodPut, "/experiments/"+id, `{"status":"active"}`, 200)

	// Nothing may break the running test.
	refused = c.do(http.MethodPut, "/variants/"+ids["warm"]+"/ota", fmt.Sprintf(`{"distributionId":"%s"}`, xmlPack), 409)
	require.Equal(t, []string{"pack_format_mismatch"}, issueCodes(refused["details"].(map[string]any)["issues"]))
	require.Equal(t, "variant_is_control", c.do(http.MethodDelete, "/variants/"+ids["control"], "", 409)["error"])
	c.do(http.MethodPut, "/variants/"+ids["warm"], `{"isControl":true}`, 200)
	detail = c.do(http.MethodGet, "/experiments/"+id, "", 200)
	require.Equal(t, false, detail["variants"].([]any)[0].(map[string]any)["isControl"], "one control at a time")
	c.do(http.MethodPut, "/variants/"+ids["control"], `{"isControl":true}`, 200)

	// Every visitor lands on one variant, and the pack answer follows the locale.
	seen := map[string]bool{}
	for i := 0; i < 200 && len(seen) < 3; i++ {
		result := c.do(http.MethodPost, "/experiments/"+id+"/test-visitor", fmt.Sprintf(`{"targetingKey":"v%d","locale":"de"}`, i), 200)["result"].(map[string]any)
		require.Equal(t, "matched", result["outcome"])
		require.Equal(t, "running", result["delivery"])
		key := result["variant"].(map[string]any)["key"].(string)
		seen[key] = true
		switch key {
		case "control":
			require.Equal(t, "served", result["pack"].(map[string]any)["status"])
			require.Equal(t, "de-DE", result["pack"].(map[string]any)["locale"])
		case "warm":
			require.Equal(t, "locale_missing", result["pack"].(map[string]any)["status"])
			require.Equal(t, "json", result["pack"].(map[string]any)["format"])
		case "formal":
			require.Nil(t, result["pack"])
		}
	}
	require.Len(t, seen, 3)

	// A new variant joins the running test without visitors, then gets its flag.
	added := c.do(http.MethodPost, "/experiments/"+id+"/variants", `{"key":"brief","rolloutPercentage":0}`, 201)
	briefID := added["variant"].(map[string]any)["id"].(string)
	c.do(http.MethodPost, "/experiments/"+id+"/variants", `{"key":"empty","rolloutPercentage":1000}`, 409)
	c.do(http.MethodDelete, "/variants/"+briefID, "", 204)

	// Deleting a variant gives its visitors to the control and moves nobody else.
	ranges := func(variantID string) []string {
		var out []string
		for _, raw := range c.do(http.MethodGet, "/experiments/"+id, "", 200)["allocations"].([]any) {
			if item := raw.(map[string]any); item["variantId"] == variantID {
				out = append(out, fmt.Sprintf("%v-%v", item["start"], item["end"]))
			}
		}
		return out
	}
	warmBefore, freed := ranges(ids["warm"]), ranges(ids["formal"])
	require.Len(t, warmBefore, 1)
	c.do(http.MethodDelete, "/variants/"+ids["formal"], "", 204)
	detail = c.do(http.MethodGet, "/experiments/"+id, "", 200)
	require.EqualValues(t, 7000, detail["variants"].([]any)[0].(map[string]any)["rolloutPercentage"])
	require.Equal(t, warmBefore, ranges(ids["warm"]))
	require.Len(t, ranges(ids["control"]), 2)
	require.Contains(t, ranges(ids["control"]), freed[0])

	// Changes that leave every share as it is move nobody either.
	controlBefore := ranges(ids["control"])
	late := c.do(http.MethodPost, "/experiments/"+id+"/variants", fmt.Sprintf(`{"key":"late","rolloutPercentage":0,"siblingRollouts":[
		{"variantId":"%s","rolloutPercentage":7000},{"variantId":"%s","rolloutPercentage":3000}]}`, ids["control"], ids["warm"]), 201)
	lateID := late["variant"].(map[string]any)["id"].(string)
	c.do(http.MethodPut, "/experiments/"+id+"/rollouts", fmt.Sprintf(`{"rollouts":[{"variantId":"%s","rolloutPercentage":7000},
		{"variantId":"%s","rolloutPercentage":3000},{"variantId":"%s","rolloutPercentage":0}]}`, ids["control"], ids["warm"], lateID), 200)
	c.do(http.MethodPut, "/variants/"+ids["warm"], `{"rolloutPercentage":3000}`, 200)
	c.do(http.MethodPut, "/experiments/"+id, `{"rolloutPercentage":10000}`, 200)
	require.Equal(t, controlBefore, ranges(ids["control"]))
	require.Equal(t, warmBefore, ranges(ids["warm"]))
	c.do(http.MethodDelete, "/variants/"+lateID, "", 204)

	// Its pack is revoked under it: unrelated edits still work, and it can be ended.
	_, err = scope.Pool.Exec(t.Context(), `update ota_distributions set revoked_at=now() where id=$1`, warmPack)
	require.NoError(t, err)
	readiness = c.do(http.MethodGet, "/experiments/"+id+"/readiness", "", 200)["readiness"].(map[string]any)
	require.Contains(t, issueCodes(readiness["issues"]), "pack_revoked")
	c.do(http.MethodPut, "/experiments/"+id, `{"name":"Tone 2"}`, 200)
	c.do(http.MethodPut, "/experiments/"+id, fmt.Sprintf(`{"startAt":"%s","endAt":"%s"}`,
		time.Now().Add(-time.Hour).UTC().Format(time.RFC3339), time.Now().Add(-time.Second).UTC().Format(time.RFC3339)), 200)
	c.do(http.MethodPut, "/experiments/"+id, `{"status":"draft"}`, 200)
	refused = c.do(http.MethodPut, "/experiments/"+id, `{"status":"active"}`, 409)
	require.ElementsMatch(t, []string{"ended_schedule", "pack_revoked"}, issueCodes(refused["details"].(map[string]any)["issues"]))
	c.do(http.MethodPut, "/experiments/"+id, `{"status":"archived"}`, 200)
	c.do(http.MethodPut, "/experiments/"+id, `{"status":"draft"}`, 200)
	c.do(http.MethodDelete, "/experiments/"+id, "", 204)
}

func TestHyperlabVisitorOutsideAndReadOnly(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	c := newHyperlabClient(t, scope, "admin")
	audience := c.do(http.MethodPost, "/audiences", `{"name":"Japan","criterion":{"type":"attribute","name":"country","match":"exact","value":"JP"}}`, 201)
	audienceID := audience["audience"].(map[string]any)["id"].(string)
	create := func(name, flag string) string {
		return c.do(http.MethodPost, "/experiments", fmt.Sprintf(`{"name":"%s","audienceId":"%s","variants":[
			{"key":"control","isControl":true,"rolloutPercentage":10000,"flags":[%s]}]}`, name, audienceID, flag), 201)["experiment"].(map[string]any)["id"].(string)
	}
	older := create("Older", `{"newFlagKey":"cta"}`)
	flags := c.do(http.MethodGet, "/flags", "", 200)["flags"].([]any)
	newer := create("Newer", fmt.Sprintf(`{"flagId":"%s"}`, flags[0].(map[string]any)["id"]))
	c.do(http.MethodPut, "/experiments/"+older, `{"status":"active"}`, 200)
	c.do(http.MethodPut, "/experiments/"+newer, `{"status":"active"}`, 200)

	visit := func(c hyperlabClient, body string) map[string]any {
		return c.do(http.MethodPost, "/experiments/"+older+"/test-visitor", body, 200)["result"].(map[string]any)
	}
	require.Equal(t, "outside_audience", visit(c, `{"targetingKey":"v1","attributes":{"country":"FR"}}`)["outcome"])
	matched := visit(c, `{"targetingKey":"v1","attributes":{"country":"JP"}}`)
	require.Equal(t, "Newer", matched["flags"].([]any)[0].(map[string]any)["answeredBy"].(map[string]any)["name"])
	readiness := c.do(http.MethodGet, "/experiments/"+older+"/readiness", "", 200)["readiness"].(map[string]any)
	require.Equal(t, []string{"flag_conflict"}, issueCodes(readiness["issues"]))

	c.do(http.MethodPut, "/experiments/"+older, `{"rolloutPercentage":0}`, 200)
	require.Equal(t, "outside_traffic", visit(c, `{"targetingKey":"v1"}`)["outcome"])

	reader := newHyperlabClient(t, scope, "translator")
	require.NotEmpty(t, visit(reader, `{"targetingKey":"v1"}`)["outcome"])
	reader.do(http.MethodPut, "/experiments/"+older, `{"status":"draft"}`, 403)
}
