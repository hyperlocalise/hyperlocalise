package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

const planLimitsTestPlans = `{"list":[
    {"id":"ai_credit_topup","name":"Growth credit","add_on":true,"items":[{"feature_id":"seats","unlimited":true}]},
    {"id":"growth","name":"Growth","items":[{"feature_id":"seats","unlimited":true},{"feature_id":"integrations","included":5},
        {"feature_id":"automations","included":20},{"feature_id":"guidelines"},{"feature_id":"guideline_checks","included":2000}]},
    {"id":"free","name":"Free","items":[{"feature_id":"seats","included":1},{"feature_id":"automations","included":0}]},
    {"id":"starter","name":"Starter","items":[{"feature_id":"seats","included":5},{"feature_id":"integrations","included":2},{"feature_id":"guidelines"}]}
]}`

const planLimitsTestCustomer = `{"id":"org","subscriptions":[{"plan_id":"starter","status":"active","plan":{"name":"Starter"}}],"balances":{
    "seats":{"feature_id":"seats","granted":5,"usage":0},
    "projects":{"feature_id":"projects","unlimited":true},
    "integrations":{"feature_id":"integrations","granted":2,"overage_allowed":true},
    "guideline_checks":{"feature_id":"guideline_checks","granted":20,"usage":20,"next_reset_at":1767571200000}
}}`

func planLimitsAutumn(t *testing.T, customer, plans string) *autumn.Client {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body := map[string]string{"/v1/customers.get": customer, "/v1/plans.list": plans}[r.URL.Path]
		if body == "" {
			http.Error(w, "down", http.StatusInternalServerError)
			return
		}
		_, _ = w.Write([]byte(body))
	}))
	t.Cleanup(srv.Close)
	client, err := autumn.NewClient(autumn.Config{SecretKey: "k", BaseURL: srv.URL, HTTPClient: srv.Client()})
	require.NoError(t, err)
	return client
}

func mustPlanMember(t *testing.T, scope *testenv.Scope, firstName, role string) string {
	t.Helper()
	userID := uuid.NewString()
	mustBillingExec(t, scope, `insert into users (id, workos_user_id, email, first_name) values ($1, $2, $3, $4)`,
		userID, "user_"+userID, userID+"@example.com", firstName)
	mustBillingExec(t, scope, `insert into organization_memberships (organization_id, user_id, workos_membership_id, role)
        values ($1, $2, $3, $4)`, scope.OrganizationID, userID, "om_"+userID, role)
	t.Cleanup(func() { _, _ = scope.Pool.Exec(context.Background(), `delete from users where id=$1`, userID) })
	return userID
}

func readPlanLimits(t *testing.T, api *billingAPI, scope *testenv.Scope) planLimitsResponse {
	t.Helper()
	rec := billingRequest(api, scope.WorkOSUserID, http.MethodGet, scope.OrgPath("/plan-limits"))
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body planLimitsResponse
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	return body
}

func TestPlanLimitsSayWhatIsLeft(t *testing.T) {
	api, scope := billingTestAPI(t, "translator")
	api.autumn = planLimitsAutumn(t, planLimitsTestCustomer, planLimitsTestPlans)
	mustPlanMember(t, scope, "Mina", "admin")
	mustPlanMember(t, scope, "", "admin")
	mustPendingSeat(t, scope)

	body := readPlanLimits(t, api, scope)
	require.Equal(t, planReference{ID: "starter", Name: "Starter"}, body.Plan)
	require.False(t, body.CanChangePlan)
	require.Equal(t, []string{"Mina"}, body.AdminNames)
	require.Empty(t, body.Requests)

	limits := map[string]planLimit{}
	for _, limit := range body.Limits {
		limits[limit.FeatureID] = limit
	}
	growth := planReference{ID: "growth", Name: "Growth"}
	five, none, twenty := 5, 0, 20
	resets, checks := int64(1767571200000), 2000
	require.Equal(t, map[string]planLimit{
		"seats":       {FeatureID: "seats", Used: 4, Limit: &five, NextPlan: &nextPlan{planReference: growth}},
		"projects":    {FeatureID: "projects"},
		"automations": {FeatureID: "automations", Limit: &none, NextPlan: &nextPlan{planReference: growth, Limit: &twenty}},
		// More can be bought, so nothing is refused.
		"integrations":     {FeatureID: "integrations"},
		"guideline_checks": {FeatureID: "guideline_checks", Used: 20, Limit: &twenty, ResetsAt: &resets, NextPlan: &nextPlan{planReference: growth, Limit: &checks}},
	}, limits)
	require.Equal(t, map[string]planReference{"guidelines": {ID: "starter", Name: "Starter"}, "automations": growth}, body.FeaturePlans)

	api.usageBilling = fixedUsageBilling(true)
	require.Len(t, readPlanLimits(t, api, scope).Limits, 4, "checks are paid with AI credit")
}

func TestPlanLimitsWithoutAnswers(t *testing.T) {
	t.Run("the plans can't be read", func(t *testing.T) {
		api, scope := billingTestAPI(t, "admin")
		api.autumn = planLimitsAutumn(t, planLimitsTestCustomer, "")
		body := readPlanLimits(t, api, scope)
		require.True(t, body.CanChangePlan)
		require.Equal(t, 5, *body.Limits[0].Limit)
		require.Nil(t, body.Limits[0].NextPlan)
		require.Empty(t, body.FeaturePlans)
	})
	t.Run("the billing service is down", func(t *testing.T) {
		api, scope := billingTestAPI(t, "admin")
		api.autumn = planLimitsAutumn(t, "", "")
		rec := billingRequest(api, scope.WorkOSUserID, http.MethodGet, scope.OrgPath("/plan-limits"))
		require.Equal(t, http.StatusBadGateway, rec.Code)
	})
	t.Run("there is no billing service", func(t *testing.T) {
		api, scope := billingTestAPI(t, "member")
		body := readPlanLimits(t, api, scope)
		require.Equal(t, "Free", body.Plan.Name)
		require.Equal(t, 1, *body.Limits[0].Limit)
	})
}

func TestAskForPlan(t *testing.T) {
	api, scope := billingTestAPI(t, "translator")
	api.autumn = planLimitsAutumn(t, planLimitsTestCustomer, planLimitsTestPlans)
	ask := func(body string) *httptest.ResponseRecorder {
		return billingJSONRequest(api, scope.WorkOSUserID, http.MethodPost, scope.OrgPath("/plan-limits/requests"), body)
	}
	count := func(where string) (n int) {
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from issue_notifications
            where organization_id=$1 and type='plan_change_requested' and `+where, scope.OrganizationID).Scan(&n))
		return n
	}

	rec := ask(`{"featureId":"seats"}`)
	require.Equal(t, http.StatusConflict, rec.Code)
	require.Contains(t, rec.Body.String(), "plan_admin_missing")

	mina := mustPlanMember(t, scope, "Mina", "admin")
	mustPlanMember(t, scope, "Omar", "localization_manager")
	require.Equal(t, http.StatusBadRequest, ask(`{"featureId":"boats"}`).Code)

	rec = ask(`{"featureId":"seats"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var recipient, actor string
	var payload map[string]any
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select recipient_user_id::text, actor_user_id::text, payload
        from issue_notifications where organization_id=$1`, scope.OrganizationID).Scan(&recipient, &actor, &payload))
	require.Equal(t, []string{mina, scope.UserID}, []string{recipient, actor})
	require.Equal(t, "seats", payload["planFeatureId"])
	require.Equal(t, "Starter", payload["planName"])
	require.EqualValues(t, 3, payload["planUsed"])
	require.EqualValues(t, 5, payload["planLimit"])
	require.NotEmpty(t, payload["issueTitle"])

	// Asking again while it stands sends nothing. Something else is a request of its own.
	require.Equal(t, http.StatusOK, ask(`{"featureId":"seats"}`).Code)
	require.Equal(t, 1, count("true"))
	requests := readPlanLimits(t, api, scope).Requests
	require.Len(t, requests, 1)
	require.True(t, requests[0].ByReader)
	require.Equal(t, http.StatusOK, ask(`{"featureId":"guidelines"}`).Code)
	require.Equal(t, 2, count("read_at is null"))

	// After three days it can be asked again, in place of the old one.
	mustBillingExec(t, scope, `update issue_notifications set created_at=now() - interval '4 days' where organization_id=$1`, scope.OrganizationID)
	require.Empty(t, readPlanLimits(t, api, scope).Requests)
	require.Equal(t, http.StatusOK, ask(`{"featureId":"seats"}`).Code)
	require.Equal(t, 3, count("true"))
	require.Equal(t, 1, count("read_at is null and payload->>'planFeatureId'='seats'"))
}

func TestAskForPlanWithoutBillingService(t *testing.T) {
	api, scope := billingTestAPI(t, "member")
	api.autumn = planLimitsAutumn(t, "", "")
	mustPlanMember(t, scope, "Mina", "admin")
	for _, featureID := range []string{"seats", activityLogHistoryFeatureID} {
		rec := billingJSONRequest(api, scope.WorkOSUserID, http.MethodPost, scope.OrgPath("/plan-limits/requests"), `{"featureId":"`+featureID+`"}`)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	}
}

func TestAskForPlanRefusesWhoCanChangeIt(t *testing.T) {
	api, scope := billingTestAPI(t, "admin")
	rec := billingJSONRequest(api, scope.WorkOSUserID, http.MethodPost, scope.OrgPath("/plan-limits/requests"), `{"featureId":"seats"}`)
	require.Equal(t, http.StatusConflict, rec.Code)
	require.Contains(t, rec.Body.String(), "plan_request_not_needed")
}
