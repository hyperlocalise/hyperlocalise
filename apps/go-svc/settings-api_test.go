package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/testenv"
	"github.com/hyperlocalise/hyperlocalise/internal/webhookendpoint"
	"github.com/stretchr/testify/require"
)

func settingsRequest(api *settingsAPI, scope *testenv.Scope, method, path string, body any) *httptest.ResponseRecorder {
	mux := http.NewServeMux()
	api.register(mux, stubSessionVerifier{claims: AuthClaims{UserID: scope.WorkOSUserID}})
	var reader io.Reader
	if body != nil {
		encoded, err := json.Marshal(body)
		if err != nil {
			panic(err)
		}
		reader = bytes.NewReader(encoded)
	}
	req := httptest.NewRequest(method, path, reader)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	req.AddCookie(&http.Cookie{Name: workOSSessionCookieName, Value: "session"})
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	return rec
}

func settingsBody(t *testing.T, rec *httptest.ResponseRecorder) map[string]any {
	t.Helper()
	var body map[string]any
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body), rec.Body.String())
	return body
}

func newSettingsTestAPI(scope *testenv.Scope, role string) (*settingsAPI, *recordingActivityLogPublisher) {
	publisher := &recordingActivityLogPublisher{}
	return &settingsAPI{
		pool:           scope.Pool,
		membership:     scope.Membership(role),
		activityLog:    publisher,
		webhookSecrets: &stubSettingsMinter{},
	}, publisher
}

type stubSettingsMinter struct{ n int }

func (s *stubSettingsMinter) Mint(context.Context) (webhookendpoint.MintedSecret, error) {
	s.n++
	return webhookendpoint.MintedSecret{
		Secret: fmt.Sprintf("whsec_stub%d", s.n),
		Encrypted: json.RawMessage(fmt.Sprintf(
			`{"algorithm":"aes-256-gcm","keyVersion":1,"ciphertext":"c%d","iv":"AAAA","authTag":"BBBB"}`, s.n)),
	}, nil
}

func TestSettingsJobTemplateLifecycle(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	api, _ := newSettingsTestAPI(scope, "admin")
	teamID := scope.MustTeam(t, "reviewers", "Reviewers", "")
	path := scope.OrgPath("/job-templates")

	steps := []map[string]any{
		{"id": "pe", "step": "post_edit", "assignment": map[string]any{"mode": "direct", "workosUserId": scope.WorkOSUserID}, "dueInHours": 24},
		{
			"id": "proof", "step": "proofread", "title": "  Final read  ", "differentReviewer": "previous",
			"assignment": map[string]any{"mode": "auto", "audience": []map[string]any{{"kind": "team", "teamId": teamID, "roles": []string{"reviewer"}}}},
		},
	}
	rec := settingsRequest(api, scope, http.MethodPost, path, map[string]any{"name": "  MTPE  ", "description": "Two steps", "head": "ai_translate", "steps": steps})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	created := settingsBody(t, rec)["jobTemplate"].(map[string]any)
	id := created["id"].(string)
	require.Equal(t, "MTPE", created["name"])
	require.Equal(t, float64(1), created["revision"])
	require.Equal(t, "ai_translate", created["head"])
	require.Nil(t, created["archivedAt"])
	savedSteps := created["steps"].([]any)
	require.Len(t, savedSteps, 2)
	proof := savedSteps[1].(map[string]any)
	require.Equal(t, "Final read", proof["title"])
	require.Equal(t, "least_busy", proof["assignment"].(map[string]any)["strategy"])
	require.NotContains(t, savedSteps[0].(map[string]any), "title")

	rec = settingsRequest(api, scope, http.MethodPost, path, map[string]any{"name": "MTPE", "steps": steps[:1]})
	require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
	require.Equal(t, "job_template_name_taken", settingsBody(t, rec)["error"])

	rec = settingsRequest(api, scope, http.MethodGet, path+"/"+id, nil)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())

	// A save from a stale revision is refused with the current one.
	rec = settingsRequest(api, scope, http.MethodPatch, path+"/"+id, map[string]any{"expectedRevision": 7, "name": "New"})
	require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
	conflict := settingsBody(t, rec)
	require.Equal(t, "job_template_revision_conflict", conflict["error"])
	require.Equal(t, float64(1), conflict["details"].(map[string]any)["revision"])

	// Fields left out keep their saved value.
	rec = settingsRequest(api, scope, http.MethodPatch, path+"/"+id, map[string]any{"expectedRevision": 1, "name": "MTPE v2"})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	updated := settingsBody(t, rec)["jobTemplate"].(map[string]any)
	require.Equal(t, "MTPE v2", updated["name"])
	require.Equal(t, "Two steps", updated["description"])
	require.Equal(t, "ai_translate", updated["head"])
	require.Equal(t, float64(2), updated["revision"])
	require.Len(t, updated["steps"].([]any), 2)

	rec = settingsRequest(api, scope, http.MethodPost, path+"/"+id+"/archive", nil)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.NotNil(t, settingsBody(t, rec)["jobTemplate"].(map[string]any)["archivedAt"])

	rec = settingsRequest(api, scope, http.MethodPatch, path+"/"+id, map[string]any{"expectedRevision": 2, "name": "x"})
	require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
	require.Equal(t, "job_template_archived", settingsBody(t, rec)["error"])

	rec = settingsRequest(api, scope, http.MethodGet, path, nil)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Empty(t, settingsBody(t, rec)["jobTemplates"])
	rec = settingsRequest(api, scope, http.MethodGet, path+"?includeArchived=true", nil)
	require.Len(t, settingsBody(t, rec)["jobTemplates"], 1)

	rec = settingsRequest(api, scope, http.MethodPost, path+"/"+id+"/restore", nil)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Nil(t, settingsBody(t, rec)["jobTemplate"].(map[string]any)["archivedAt"])

	rec = settingsRequest(api, scope, http.MethodGet, path+"/"+uuid.NewString(), nil)
	require.Equal(t, http.StatusNotFound, rec.Code)
	rec = settingsRequest(api, scope, http.MethodGet, path+"/not-a-uuid", nil)
	require.Equal(t, http.StatusBadRequest, rec.Code)
}

func TestSettingsJobTemplateValidation(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	api, _ := newSettingsTestAPI(scope, "admin")
	path := scope.OrgPath("/job-templates")
	step := func(overrides map[string]any) map[string]any {
		out := map[string]any{"id": "pe", "step": "post_edit", "assignment": map[string]any{"mode": "unassigned"}}
		for key, value := range overrides {
			out[key] = value
		}
		return out
	}
	cases := []struct {
		name string
		body map[string]any
		code string
	}{
		{"missing steps", map[string]any{"name": "A"}, jobTemplateInvalidPayload},
		{"blank name", map[string]any{"name": "  ", "steps": []any{step(nil)}}, jobTemplateInvalidPayload},
		{"bad step id", map[string]any{"name": "A", "steps": []any{step(map[string]any{"id": "Bad-Id"})}}, jobTemplateInvalidPayload},
		{"duplicate ids", map[string]any{"name": "A", "steps": []any{step(nil), step(nil)}}, jobTemplateInvalidPayload},
		{"fractional hours", map[string]any{"name": "A", "steps": []any{step(map[string]any{"dueInHours": 1.5})}}, jobTemplateInvalidPayload},
		{"bad head", map[string]any{"name": "A", "head": "x", "steps": []any{step(nil)}}, jobTemplateInvalidPayload},
		{"empty audience", map[string]any{"name": "A", "steps": []any{step(map[string]any{"assignment": map[string]any{"mode": "claim", "audience": []any{}}})}}, jobTemplateInvalidPayload},
		{"unknown person", map[string]any{"name": "A", "steps": []any{step(map[string]any{"assignment": map[string]any{"mode": "direct", "workosUserId": "user_missing"}})}}, "assignee_not_found"},
		{"other team", map[string]any{"name": "A", "steps": []any{step(map[string]any{"assignment": map[string]any{"mode": "claim", "audience": []any{map[string]any{"kind": "team", "teamId": uuid.NewString()}}}})}}, "invalid_task_audience"},
	}
	for _, tc := range cases {
		rec := settingsRequest(api, scope, http.MethodPost, path, tc.body)
		require.Equal(t, http.StatusBadRequest, rec.Code, tc.name+": "+rec.Body.String())
		body := settingsBody(t, rec)
		require.Equal(t, tc.code, body["error"], tc.name)
		if tc.code == "assignee_not_found" || tc.code == "invalid_task_audience" {
			require.Equal(t, "pe", body["details"].(map[string]any)["stepId"], tc.name)
		}
	}
}

// A translate step goes first, in a template that does not start with AI translation. An edit
// that changes only the head or only the steps is checked against what is saved.
func TestSettingsJobTemplateTranslateStep(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	api, _ := newSettingsTestAPI(scope, "admin")
	path := scope.OrgPath("/job-templates")
	translate := map[string]any{"id": "tr", "step": "translate", "assignment": map[string]any{"mode": "unassigned"}}
	proofread := map[string]any{"id": "pr", "step": "proofread", "assignment": map[string]any{"mode": "unassigned"}}

	rec := settingsRequest(api, scope, http.MethodPost, path, map[string]any{"name": "TP", "steps": []any{translate, proofread}})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	id := settingsBody(t, rec)["jobTemplate"].(map[string]any)["id"].(string)

	for name, body := range map[string]map[string]any{
		"translate not first":        {"name": "PT", "steps": []any{proofread, translate}},
		"translate after AI on save": {"name": "AT", "head": "ai_translate", "steps": []any{translate}},
	} {
		rec = settingsRequest(api, scope, http.MethodPost, path, body)
		require.Equal(t, http.StatusBadRequest, rec.Code, name+": "+rec.Body.String())
		require.Equal(t, jobTemplateStepOrderCode, settingsBody(t, rec)["error"], name)
	}

	// Only the head changes, but the saved steps start with a translate step.
	rec = settingsRequest(api, scope, http.MethodPatch, path+"/"+id, map[string]any{"expectedRevision": 1, "head": "ai_translate"})
	require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
	require.Equal(t, jobTemplateStepOrderCode, settingsBody(t, rec)["error"])
	rec = settingsRequest(api, scope, http.MethodPatch, path+"/"+id, map[string]any{"expectedRevision": 1, "head": "ai_translate", "steps": []any{proofread}})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
}

func TestSettingsJobTemplatesNeedWorkspaceUpdate(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "translator"})
	api, _ := newSettingsTestAPI(scope, "translator")
	path := scope.OrgPath("/job-templates")
	rec := settingsRequest(api, scope, http.MethodGet, path, nil)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	rec = settingsRequest(api, scope, http.MethodPost, path, map[string]any{"name": "A"})
	require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
}

func TestSettingsWebhookEndpointLifecycle(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	api, publisher := newSettingsTestAPI(scope, "admin")
	path := scope.OrgPath("/webhook-endpoints")

	rec := settingsRequest(api, scope, http.MethodPost, path, map[string]any{"url": "http://hooks.example.com/in"})
	require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
	require.Equal(t, "webhook_url_invalid", settingsBody(t, rec)["error"])

	rec = settingsRequest(api, scope, http.MethodPost, path, map[string]any{"url": "https://hooks.example.com/in", "projectId": "proj_missing"})
	require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
	require.Equal(t, "webhook_project_not_found", settingsBody(t, rec)["error"])

	rec = settingsRequest(api, scope, http.MethodPost, path, map[string]any{
		"url": " https://hooks.example.com/in ", "description": " CI ", "eventTypes": []string{"job.created", "job.created"}, "projectId": scope.ProjectID,
	})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	require.Equal(t, "no-store", rec.Header().Get("Cache-Control"))
	created := settingsBody(t, rec)
	require.Equal(t, "whsec_stub1", created["secret"])
	endpoint := created["webhookEndpoint"].(map[string]any)
	id := endpoint["id"].(string)
	require.Equal(t, "https://hooks.example.com/in", endpoint["url"])
	require.Equal(t, "CI", endpoint["description"])
	require.Equal(t, []any{"job.created"}, endpoint["eventTypes"])
	require.Equal(t, true, endpoint["enabled"])

	rec = settingsRequest(api, scope, http.MethodPatch, path+"/"+id, map[string]any{"enabled": false, "description": nil})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	endpoint = settingsBody(t, rec)["webhookEndpoint"].(map[string]any)
	require.Equal(t, false, endpoint["enabled"])
	require.Equal(t, "disabled_by_user", endpoint["disabledReason"])
	require.Nil(t, endpoint["description"])

	rec = settingsRequest(api, scope, http.MethodPatch, path+"/"+id, map[string]any{})
	require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())

	rec = settingsRequest(api, scope, http.MethodPost, path+"/"+id+"/rotate-secret", nil)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	rotated := settingsBody(t, rec)
	require.Equal(t, "whsec_stub2", rotated["secret"])
	require.NotNil(t, rotated["previousSecretExpiresAt"], "the old secret keeps signing for the default grace period")

	// An empty body sent with Content-Type: application/json still uses the default grace period.
	emptyReq := httptest.NewRequest(http.MethodPost, path+"/"+id+"/rotate-secret", strings.NewReader(""))
	emptyReq.Header.Set("Content-Type", "application/json")
	emptyReq.ContentLength = -1
	emptyReq.AddCookie(&http.Cookie{Name: workOSSessionCookieName, Value: "session"})
	emptyMux := http.NewServeMux()
	api.register(emptyMux, stubSessionVerifier{claims: AuthClaims{UserID: scope.WorkOSUserID}})
	rec = httptest.NewRecorder()
	emptyMux.ServeHTTP(rec, emptyReq)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.NotNil(t, settingsBody(t, rec)["previousSecretExpiresAt"])

	rec = settingsRequest(api, scope, http.MethodPost, path+"/"+id+"/rotate-secret", map[string]any{"gracePeriodSeconds": 0})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Nil(t, settingsBody(t, rec)["previousSecretExpiresAt"])

	rec = settingsRequest(api, scope, http.MethodPost, path+"/"+id+"/rotate-secret", map[string]any{"gracePeriodSeconds": 604801})
	require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())

	// Redelivery: the endpoint is off, so a finished delivery cannot be sent again until it is on.
	var deliveryID string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `INSERT INTO webhook_deliveries
		(organization_id, endpoint_id, event_id, event_type, payload, status, attempt_count, completed_at)
		VALUES ($1, $2, gen_random_uuid(), 'file.translated', '{}'::jsonb, 'failed', 8, now())
		RETURNING id`, scope.OrganizationID, id).Scan(&deliveryID))
	redeliver := path + "/" + id + "/deliveries/" + deliveryID + "/redeliver"
	rec = settingsRequest(api, scope, http.MethodPost, redeliver, nil)
	require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
	require.Equal(t, "webhook_endpoint_disabled", settingsBody(t, rec)["error"])
	rec = settingsRequest(api, scope, http.MethodPatch, path+"/"+id, map[string]any{"enabled": true})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	rec = settingsRequest(api, scope, http.MethodPost, redeliver, nil)
	require.Equal(t, http.StatusAccepted, rec.Code, rec.Body.String())
	delivery := settingsBody(t, rec)["webhookDelivery"].(map[string]any)
	require.Equal(t, "pending", delivery["status"])
	require.EqualValues(t, 0, delivery["attemptCount"])
	rec = settingsRequest(api, scope, http.MethodPost, redeliver, nil)
	require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
	require.Equal(t, "webhook_delivery_pending", settingsBody(t, rec)["error"])
	rec = settingsRequest(api, scope, http.MethodPost, path+"/"+id+"/deliveries/not-a-uuid/redeliver", nil)
	require.Equal(t, http.StatusNotFound, rec.Code, rec.Body.String())
	require.Equal(t, "webhook_delivery_not_found", settingsBody(t, rec)["error"])
	_, err := scope.Pool.Exec(t.Context(), `DELETE FROM webhook_deliveries WHERE id = $1`, deliveryID)
	require.NoError(t, err)

	rec = settingsRequest(api, scope, http.MethodGet, path+"/"+id+"/deliveries?limit=10", nil)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Empty(t, settingsBody(t, rec)["webhookDeliveries"])

	rec = settingsRequest(api, scope, http.MethodPost, path, map[string]any{
		"url": "https://hooks.example.com/content", "eventTypes": []string{"file.translated", "translation.approved"},
	})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	contentID := settingsBody(t, rec)["webhookEndpoint"].(map[string]any)["id"].(string)
	rec = settingsRequest(api, scope, http.MethodDelete, path+"/"+contentID, nil)
	require.Equal(t, http.StatusNoContent, rec.Code, rec.Body.String())

	rec = settingsRequest(api, scope, http.MethodGet, path, nil)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Len(t, settingsBody(t, rec)["webhookEndpoints"], 1)

	rec = settingsRequest(api, scope, http.MethodDelete, path+"/"+id, nil)
	require.Equal(t, http.StatusNoContent, rec.Code, rec.Body.String())
	rec = settingsRequest(api, scope, http.MethodDelete, path+"/"+id, nil)
	require.Equal(t, http.StatusNotFound, rec.Code, rec.Body.String())
	rec = settingsRequest(api, scope, http.MethodDelete, path+"/not-a-uuid", nil)
	require.Equal(t, http.StatusNotFound, rec.Code, rec.Body.String())

	var types []string
	for _, event := range publisher.recorded() {
		require.Equal(t, "webhook_endpoint", event.TargetKind)
		if event.TargetID != id {
			continue
		}
		types = append(types, event.EventType)
	}
	require.Equal(t, []string{
		"webhook_endpoint_created", "webhook_endpoint_updated", "webhook_endpoint_secret_rotated",
		"webhook_endpoint_secret_rotated", "webhook_endpoint_secret_rotated", "webhook_endpoint_updated", "webhook_endpoint_deleted",
	}, types)
	require.Equal(t, []string{"description", "enabled"}, publisher.recorded()[1].Payload["changedFields"])
}

func TestSettingsWebhookEndpointsWithoutMinter(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	api, _ := newSettingsTestAPI(scope, "admin")
	api.webhookSecrets = nil
	rec := settingsRequest(api, scope, http.MethodPost, scope.OrgPath("/webhook-endpoints"), map[string]any{"url": "https://hooks.example.com/in"})
	require.Equal(t, http.StatusInternalServerError, rec.Code, rec.Body.String())
	require.Equal(t, "webhook_secret_encryption_failed", settingsBody(t, rec)["error"])
}

func TestSettingsWebhookEndpointsNeedAPIKeyAccess(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "developer"})
	api, _ := newSettingsTestAPI(scope, "developer")
	rec := settingsRequest(api, scope, http.MethodGet, scope.OrgPath("/webhook-endpoints"), nil)
	require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
}

func insertCDNDestination(t *testing.T, scope *testenv.Scope, name string) string {
	t.Helper()
	var id string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `insert into organization_cdn_destinations
		(organization_id, name, bucket, region, public_base_url, masked_secret_suffix,
		 encryption_algorithm, ciphertext, iv, auth_tag, key_version)
		values ($1, $2, 'my-bucket', 'us-east-1', 'https://cdn.example.com', 'ABCD',
		 'aes-256-gcm', 'c', 'i', 'a', 1)
		returning id::text`, scope.OrganizationID, name).Scan(&id))
	return id
}

func TestSettingsCDNDestinations(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "developer", WithProject: true})
	api, publisher := newSettingsTestAPI(scope, "developer")
	path := scope.OrgPath("/cdn-destinations")
	var calls []map[string]any
	api.cdnWorkflow = func(_ context.Context, action string, payload map[string]any) (any, int, error) {
		calls = append(calls, map[string]any{"action": action, "payload": payload})
		if action == "update_cdn_destination" {
			return nil, 0, projectFailureDetails(http.StatusBadRequest, "invalid_cdn_destination_payload", "Invalid CDN destination",
				map[string]any{"issues": []any{"x"}})
		}
		return map[string]any{"destination": map[string]any{"id": "new"}}, http.StatusCreated, nil
	}

	usedID := insertCDNDestination(t, scope, "In use")
	freeID := insertCDNDestination(t, scope, "Free")
	_, err := scope.Pool.Exec(t.Context(), `insert into ota_distributions
		(organization_id, project_id, destination_id, name, public_hash, format)
		values ($1, $2, $3, 'Dist', $4, 'json')`, scope.OrganizationID, scope.ProjectID, usedID, strings.ReplaceAll(uuid.NewString(), "-", ""))
	require.NoError(t, err)

	rec := settingsRequest(api, scope, http.MethodGet, path, nil)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	destinations := settingsBody(t, rec)["destinations"].([]any)
	require.Len(t, destinations, 2)
	first := destinations[0].(map[string]any)
	require.Equal(t, "ABCD", first["maskedSecretSuffix"])
	require.Equal(t, "unvalidated", first["validationStatus"])
	require.NotContains(t, first, "ciphertext")

	rec = settingsRequest(api, scope, http.MethodPost, path, map[string]any{"name": "New", "organizationId": "spoofed"})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	payload := calls[0]["payload"].(map[string]any)
	require.Equal(t, scope.OrganizationID, payload["organizationId"])
	require.JSONEq(t, `{"name":"New","organizationId":"spoofed"}`, string(payload["body"].(json.RawMessage)))

	rec = settingsRequest(api, scope, http.MethodPatch, path+"/"+freeID, map[string]any{"name": ""})
	require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
	failure := settingsBody(t, rec)
	require.Equal(t, "invalid_cdn_destination_payload", failure["error"])
	require.NotNil(t, failure["details"])
	require.Equal(t, freeID, calls[1]["payload"].(map[string]any)["destinationId"])

	rec = settingsRequest(api, scope, http.MethodDelete, path+"/"+usedID, nil)
	require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
	require.Equal(t, "destination_in_use", settingsBody(t, rec)["error"])

	rec = settingsRequest(api, scope, http.MethodDelete, path+"/"+freeID, nil)
	require.Equal(t, http.StatusNoContent, rec.Code, rec.Body.String())
	rec = settingsRequest(api, scope, http.MethodDelete, path+"/"+freeID, nil)
	require.Equal(t, http.StatusNotFound, rec.Code, rec.Body.String())

	events := publisher.recorded()
	require.Len(t, events, 1)
	require.Equal(t, "cdn_destination_deleted", events[0].EventType)
	require.Equal(t, freeID, events[0].TargetID)
}

func TestSettingsCDNDestinationsNeedProjectAccess(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "translator"})
	api, _ := newSettingsTestAPI(scope, "translator")
	rec := settingsRequest(api, scope, http.MethodDelete, scope.OrgPath("/cdn-destinations/"+uuid.NewString()), nil)
	require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
}

func TestSettingsCDNDestinationRemoval(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "developer", WithProject: true})
	api, _ := newSettingsTestAPI(scope, "developer")
	path := scope.OrgPath("/cdn-destinations")

	insertDistribution := func(destinationID, name string, revoked, released bool) (id, hash string) {
		t.Helper()
		hash = strings.ReplaceAll(uuid.NewString(), "-", "")
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `insert into ota_distributions
			(organization_id, project_id, destination_id, name, public_hash, format, revoked_at)
			values ($1, $2, $3, $4, $5, 'json', case when $6 then now() end) returning id::text`,
			scope.OrganizationID, scope.ProjectID, destinationID, name, hash, revoked).Scan(&id))
		if released {
			_, err := scope.Pool.Exec(t.Context(), `insert into ota_releases
				(organization_id, distribution_id, sequence, manifest, contents)
				values ($1, $2, 3, '{"languages":["fr-FR"]}', '{"fr-FR":{"messages.json":"{}"}}')`,
				scope.OrganizationID, id)
			require.NoError(t, err)
		}
		return id, hash
	}
	remove := func(id string) *httptest.ResponseRecorder {
		t.Helper()
		return settingsRequest(api, scope, http.MethodDelete, path+"/"+id, nil)
	}

	t.Run("active only", func(t *testing.T) {
		id := insertCDNDestination(t, scope, "Active only")
		insertDistribution(id, "Live", false, true)
		rec := remove(id)
		require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
		body := settingsBody(t, rec)
		require.Equal(t, "destination_in_use", body["error"])
		require.EqualValues(t, 1, body["details"].(map[string]any)["activeDistributionCount"])
	})

	t.Run("mixed reports both kinds and stays", func(t *testing.T) {
		id := insertCDNDestination(t, scope, "Mixed")
		liveID, liveHash := insertDistribution(id, "Mixed live", false, true)
		// Two variants of one experiment count once; an archived experiment does not count.
		for _, experiment := range []struct{ name, status, key string }{
			{"Checkout copy", "active", "control"}, {"Old test", "archived", "control"},
		} {
			var experimentID string
			require.NoError(t, scope.Pool.QueryRow(t.Context(), `insert into experiments
				(organization_id, name, kind, status, seed, start_at, end_at)
				values ($1, $2, 'ab', $3::experiment_status, 1, now(), now() + interval '1 day')
				returning id::text`, scope.OrganizationID, experiment.name, experiment.status).Scan(&experimentID))
			for _, key := range []string{experiment.key, "b"} {
				_, err := scope.Pool.Exec(t.Context(), `with v as (insert into experiment_variants
					(experiment_id, key) values ($2, $3) returning id)
					insert into ota_experiment_bindings (organization_id, distribution_id, variant_id)
					select $1, $4, id from v`, scope.OrganizationID, experimentID, key, liveID)
				require.NoError(t, err)
			}
		}
		revokedID, _ := insertDistribution(id, "Mixed revoked", true, true)

		rec := settingsRequest(api, scope, http.MethodGet, path, nil)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		for _, raw := range settingsBody(t, rec)["destinations"].([]any) {
			if item := raw.(map[string]any); item["id"] == id {
				require.EqualValues(t, 1, item["activeDistributionCount"])
				require.EqualValues(t, 1, item["revokedDistributionCount"])
			}
		}
		rec = settingsRequest(api, scope, http.MethodGet, path+"/"+id+"/usage", nil)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		used := settingsBody(t, rec)["usage"].(map[string]any)["distributions"].([]any)
		require.Len(t, used, 2)
		require.Equal(t, "Mixed live", used[0].(map[string]any)["name"])
		require.EqualValues(t, 3, used[0].(map[string]any)["lastReleaseSequence"])
		require.Equal(t, liveHash, used[0].(map[string]any)["publicHash"])
		require.Equal(t, []any{"Checkout copy"}, used[0].(map[string]any)["experimentNames"])
		require.Equal(t, []any{}, used[1].(map[string]any)["experimentNames"])
		require.NotNil(t, used[1].(map[string]any)["revokedAt"])

		require.Equal(t, http.StatusConflict, remove(id).Code)
		var destinationID *string
		require.NoError(t, scope.Pool.QueryRow(t.Context(),
			`select destination_id::text from ota_distributions where id=$1`, revokedID).Scan(&destinationID))
		require.Equal(t, id, *destinationID, "a refused removal detaches nothing")
	})

	t.Run("revoked only detaches and keeps history", func(t *testing.T) {
		id := insertCDNDestination(t, scope, "Revoked only")
		revokedID, hash := insertDistribution(id, "Gone", true, true)
		rec := remove(id)
		require.Equal(t, http.StatusNoContent, rec.Code, rec.Body.String())

		var destinationID *string
		var releases int
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select destination_id::text,
			(select count(*) from ota_releases where distribution_id = d.id and contents <> '{}')
			from ota_distributions d where id=$1`, revokedID).Scan(&destinationID, &releases))
		require.Nil(t, destinationID)
		require.Equal(t, 1, releases)
		var name, bucket, keptHash string
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select destination_name, bucket, public_hash
			from ota_retired_locations where distribution_id=$1 and destination_id is null`, revokedID).
			Scan(&name, &bucket, &keptHash))
		require.Equal(t, []string{"Revoked only", "my-bucket", hash}, []string{name, bucket, keptHash})
	})

	t.Run("unreferenced", func(t *testing.T) {
		require.Equal(t, http.StatusNoContent, remove(insertCDNDestination(t, scope, "Unused")).Code)
	})

	t.Run("a distribution saved at the same time blocks it", func(t *testing.T) {
		id := insertCDNDestination(t, scope, "Raced")
		tx, err := scope.Pool.Begin(t.Context())
		require.NoError(t, err)
		defer func() { _ = tx.Rollback(context.Background()) }()
		_, err = tx.Exec(t.Context(), `insert into ota_distributions
			(organization_id, project_id, destination_id, name, public_hash, format)
			values ($1, $2, $3, 'Racing', $4, 'json')`,
			scope.OrganizationID, scope.ProjectID, id, strings.ReplaceAll(uuid.NewString(), "-", ""))
		require.NoError(t, err)
		done := make(chan int, 1)
		go func() { done <- remove(id).Code }()
		select {
		case code := <-done:
			t.Fatalf("removal answered %d without waiting for the open insert", code)
		case <-time.After(200 * time.Millisecond):
		}
		require.NoError(t, tx.Commit(t.Context()))
		require.Equal(t, http.StatusConflict, <-done)
	})
}
