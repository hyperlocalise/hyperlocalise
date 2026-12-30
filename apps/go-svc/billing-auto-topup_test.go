package main

import (
	"context"
	"encoding/json"
	"errors"
	"maps"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/stretchr/testify/require"
)

// fakeTopupAutumn keeps the auto top-up of one workspace, as Autumn does.
type fakeTopupAutumn struct {
	planItems     string
	paymentMethod any
	settings      map[string]any
	updates       int
}

const prepaidAICredit = `[{"feature_id":"ai_tokens","price":{"interval":"one_off","billing_method":"prepaid"}}]`

func (f *fakeTopupAutumn) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	var body struct {
		BillingControls struct {
			AutoTopups []map[string]any `json:"auto_topups"`
		} `json:"billing_controls"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	if r.URL.Path == "/v1/customers.update" {
		f.updates++
		f.settings = body.BillingControls.AutoTopups[0]
	}
	topups := []any{}
	if f.settings != nil {
		read := maps.Clone(f.settings)
		if limit, ok := read["purchase_limit"].(map[string]any); ok {
			limit = maps.Clone(limit)
			limit["amount"] = 20
			read["purchase_limit"] = limit
		}
		topups = append(topups, read)
	}
	_ = json.NewEncoder(w).Encode(map[string]any{
		"subscriptions":    []any{map[string]any{"plan_id": "growth", "status": "active", "plan": map[string]any{"items": json.RawMessage(f.planItems)}}},
		"payment_method":   f.paymentMethod,
		"billing_controls": map[string]any{"auto_topups": topups},
	})
}

func (f *fakeTopupAutumn) client(t *testing.T) *autumn.Client {
	t.Helper()
	srv := httptest.NewServer(f)
	t.Cleanup(srv.Close)
	client, err := autumn.NewClient(autumn.Config{SecretKey: "k", BaseURL: srv.URL, HTTPClient: srv.Client()})
	require.NoError(t, err)
	return client
}

func topupReadiness(ready bool) settingsWorkflow {
	return func(_ context.Context, action string, _ map[string]any) (any, int, error) {
		if action != "read_auto_topup_readiness" {
			return nil, 0, errors.New(action)
		}
		return map[string]any{"ready": ready}, http.StatusOK, nil
	}
}

func TestAutoTopup(t *testing.T) {
	api, scope := billingTestAPI(t, "admin")
	api.webActions = topupReadiness(true)
	fake := &fakeTopupAutumn{planItems: prepaidAICredit, paymentMethod: map[string]any{"type": "card"}}
	api.autumn = fake.client(t)
	path := scope.OrgPath("/billing/auto-topup")

	read := billingJSONRequest(api, scope.WorkOSUserID, http.MethodGet, path, "")
	require.Equal(t, http.StatusOK, read.Code, read.Body.String())
	require.JSONEq(t, `{"available":true,"hasPaymentMethod":true,"paused":false,"settings":null,"chargedThisMonthUsd":null}`, read.Body.String())

	const on = `{"enabled":true,"thresholdUsd":5,"amountUsd":20,"monthlyLimitUsd":100}`
	saved := billingJSONRequest(api, scope.WorkOSUserID, http.MethodPut, path, on)
	require.Equal(t, http.StatusOK, saved.Code, saved.Body.String())
	require.JSONEq(t, `{"available":true,"hasPaymentMethod":true,"paused":false,"settings":`+on+`,"chargedThisMonthUsd":20}`, saved.Body.String())

	// Turning it off keeps the amounts, and works when the plan and the card are gone.
	fake.planItems, fake.paymentMethod = `[]`, nil
	off := billingJSONRequest(api, scope.WorkOSUserID, http.MethodPut, path, `{"enabled":false}`)
	require.Equal(t, http.StatusOK, off.Code, off.Body.String())
	require.Equal(t, false, fake.settings["enabled"])
	require.Equal(t, 20.0, fake.settings["quantity"])
	require.NotContains(t, fake.settings["purchase_limit"], "amount")

	unavailable := billingJSONRequest(api, scope.WorkOSUserID, http.MethodPut, path, on)
	require.Equal(t, http.StatusConflict, unavailable.Code)
	require.Contains(t, unavailable.Body.String(), "auto_topup_unavailable")

	fake.planItems = prepaidAICredit
	noCard := billingJSONRequest(api, scope.WorkOSUserID, http.MethodPut, path, on)
	require.Equal(t, http.StatusConflict, noCard.Code)
	require.Contains(t, noCard.Body.String(), "payment_method_required")
	require.Equal(t, 2, fake.updates)
}

// Only Autumn's webhooks turn it off when each top-up fails.
func TestAutoTopupNeedsTheWebhook(t *testing.T) {
	const on = `{"enabled":true,"thresholdUsd":5,"amountUsd":20,"monthlyLimitUsd":null}`
	for name, webActions := range map[string]settingsWorkflow{
		"no secret": topupReadiness(false),
		"no answer": func(context.Context, string, map[string]any) (any, int, error) { return nil, 0, errors.New("down") },
	} {
		t.Run(name, func(t *testing.T) {
			api, scope := billingTestAPI(t, "admin")
			api.webActions = webActions
			fake := &fakeTopupAutumn{planItems: prepaidAICredit, paymentMethod: map[string]any{"type": "card"}}
			api.autumn = fake.client(t)
			path := scope.OrgPath("/billing/auto-topup")
			refused := billingJSONRequest(api, scope.WorkOSUserID, http.MethodPut, path, on)
			require.Equal(t, http.StatusServiceUnavailable, refused.Code)
			require.Contains(t, refused.Body.String(), "auto_topup_not_ready")
			require.Zero(t, fake.updates)

			fake.settings = map[string]any{"feature_id": "ai_tokens", "enabled": true, "threshold": 5, "quantity": 20}
			off := billingJSONRequest(api, scope.WorkOSUserID, http.MethodPut, path, `{"enabled":false}`)
			require.Equal(t, http.StatusOK, off.Code, off.Body.String())
			require.Equal(t, false, fake.settings["enabled"])
		})
	}
}

func TestAutoTopupRefusesWrongAmounts(t *testing.T) {
	api, scope := billingTestAPI(t, "admin")
	fake := &fakeTopupAutumn{planItems: prepaidAICredit, paymentMethod: map[string]any{"type": "card"}}
	api.autumn = fake.client(t)
	for name, body := range map[string]string{
		"below the smallest top-up": `{"enabled":true,"thresholdUsd":5,"amountUsd":9,"monthlyLimitUsd":null}`,
		"threshold of 0":            `{"enabled":true,"thresholdUsd":0,"amountUsd":20,"monthlyLimitUsd":null}`,
		"limit below one top-up":    `{"enabled":true,"thresholdUsd":5,"amountUsd":20,"monthlyLimitUsd":19}`,
		"cents":                     `{"enabled":true,"thresholdUsd":5,"amountUsd":20.5,"monthlyLimitUsd":null}`,
		"far too much":              `{"enabled":true,"thresholdUsd":5,"amountUsd":20000,"monthlyLimitUsd":null}`,
	} {
		t.Run(name, func(t *testing.T) {
			rec := billingJSONRequest(api, scope.WorkOSUserID, http.MethodPut, scope.OrgPath("/billing/auto-topup"), body)
			require.Equal(t, http.StatusBadRequest, rec.Code)
			require.Contains(t, rec.Body.String(), "invalid_auto_topup")
		})
	}
	require.Zero(t, fake.updates)
}

func TestAutoTopupIsForAdmins(t *testing.T) {
	const on = `{"enabled":true,"thresholdUsd":5,"amountUsd":20,"monthlyLimitUsd":null}`
	for role, readStatus := range map[string]int{"localization_manager": http.StatusOK, "translator": http.StatusForbidden} {
		t.Run(role, func(t *testing.T) {
			api, scope := billingTestAPI(t, role)
			fake := &fakeTopupAutumn{planItems: prepaidAICredit, paymentMethod: map[string]any{"type": "card"}}
			api.autumn = fake.client(t)
			path := scope.OrgPath("/billing/auto-topup")
			require.Equal(t, readStatus, billingJSONRequest(api, scope.WorkOSUserID, http.MethodGet, path, "").Code)
			require.Equal(t, http.StatusForbidden, billingJSONRequest(api, scope.WorkOSUserID, http.MethodPut, path, on).Code)
			require.Zero(t, fake.updates)
		})
	}
}
