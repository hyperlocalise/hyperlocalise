package autumn

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"reflect"
	"testing"
)

const topupPlan = `{"plan_id":"growth","status":"active","plan":{"items":[
    {"feature_id":"ai_tokens","price":null},
    {"feature_id":"ai_tokens","price":{"interval":"one_off","billing_method":"prepaid"}}]}}`

func topupCustomer(subscription, paymentMethod, settings string) string {
	return `{"subscriptions":[` + subscription + `],"payment_method":` + paymentMethod +
		`,"billing_controls":{"auto_topups":[` + settings + `]}}`
}

func autumnServer(t *testing.T, answers map[string]string, bodies map[string]map[string]any) *Client {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		answer, ok := answers[r.URL.Path]
		if !ok {
			http.Error(w, "down", http.StatusInternalServerError)
			return
		}
		var body map[string]any
		_ = json.NewDecoder(r.Body).Decode(&body)
		if bodies != nil {
			bodies[r.URL.Path] = body
		}
		_, _ = w.Write([]byte(answer))
	}))
	t.Cleanup(srv.Close)
	client, err := NewClient(Config{SecretKey: "k", BaseURL: srv.URL, HTTPClient: srv.Client()})
	if err != nil {
		t.Fatal(err)
	}
	return client
}

func TestCheckAICredit(t *testing.T) {
	t.Parallel()
	const card = `{"type":"card"}`
	const on = `{"feature_id":"ai_tokens","enabled":true,"threshold":5,"quantity":20}`
	limited := func(limit string) string {
		return `{"feature_id":"ai_tokens","enabled":true,"threshold":5,"quantity":20,"purchase_limit":` + limit + `}`
	}
	noLimit := `{"limit_type":null,"interval":null,"interval_count":null,"limit":null,"count":4}`
	freePlan := `{"plan_id":"free","status":"active","plan":{"items":[{"feature_id":"ai_tokens","price":{"interval":"one_off","billing_method":"prepaid"}}]}}`
	for name, test := range map[string]struct {
		allowed  bool
		customer string
		want     bool
	}{
		"credit left":           {allowed: true, want: true},
		"on":                    {customer: topupCustomer(topupPlan, card, on), want: true},
		"on, null limit":        {customer: topupCustomer(topupPlan, card, limited(noLimit)), want: true},
		"below monthly limit":   {customer: topupCustomer(topupPlan, card, limited(`{"limit_type":"amount","interval":"month","limit":100,"amount":80}`)), want: true},
		"monthly limit reached": {customer: topupCustomer(topupPlan, card, limited(`{"limit_type":"amount","interval":"month","limit":100,"amount":90}`))},
		"limit of last month":   {customer: topupCustomer(topupPlan, card, limited(`{"limit_type":"amount","interval":"month","limit":100,"amount":90,"next_reset_at":1700000000000}`)), want: true},
		"limit of this month":   {customer: topupCustomer(topupPlan, card, limited(`{"limit_type":"amount","interval":"month","limit":100,"amount":90,"next_reset_at":4102444800000}`))},
		"count limit reached":   {customer: topupCustomer(topupPlan, card, limited(`{"limit_type":"count","interval":"month","limit":5,"count":5}`))},
		"off":                   {customer: topupCustomer(topupPlan, card, `{"feature_id":"ai_tokens","enabled":false,"threshold":5,"quantity":20}`)},
		"never set up":          {customer: topupCustomer(topupPlan, card, "")},
		"another feature":       {customer: topupCustomer(topupPlan, card, `{"feature_id":"seats","enabled":true,"threshold":5,"quantity":20}`)},
		"paused":                {customer: topupCustomer(topupPlan, card, `{"feature_id":"ai_tokens","enabled":true,"threshold":5,"quantity":20,"suspension":{"reason":"consecutive_failures"}}`)},
		"no card":               {customer: topupCustomer(topupPlan, "null", on)},
		"plan sells no credit":  {customer: topupCustomer(`{"plan_id":"growth","status":"active","plan":{"items":[]}}`, card, on)},
		"moved to free":         {customer: topupCustomer(freePlan, card, on)},
		"cannot be read":        {},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			answers := map[string]string{"/v1/balances.check": `{"allowed":false}`}
			if test.allowed {
				answers["/v1/balances.check"] = `{"allowed":true}`
			}
			if test.customer != "" {
				answers["/v1/customers.get"] = test.customer
			}
			credit, err := autumnServer(t, answers, nil).CheckAICredit(context.Background(), "org_1", 0.01)
			if err != nil {
				t.Fatal(err)
			}
			if credit.Allowed != test.want {
				t.Fatalf("allowed = %v, want %v", credit.Allowed, test.want)
			}
		})
	}
}

func TestSetAutoTopupLeavesWhatWasSpentAlone(t *testing.T) {
	t.Parallel()
	bodies := map[string]map[string]any{}
	client := autumnServer(t, map[string]string{"/v1/customers.update": `{}`}, bodies)
	limit := MonthlyAutoTopupLimit(100)
	limit.Amount, limit.Count = 40, 2
	err := client.SetAutoTopup(context.Background(), "org_1", AutoTopup{
		Enabled: true, Threshold: 5, Quantity: 20, PurchaseLimit: limit, Suspension: &AutoTopupSuspension{Reason: "x"},
	})
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]any{
		"customer_id": "org_1",
		"billing_controls": map[string]any{"auto_topups": []any{map[string]any{
			"feature_id": "ai_tokens", "enabled": true, "threshold": 5.0, "quantity": 20.0,
			"purchase_limit": map[string]any{"limit_type": "amount", "interval": "month", "limit": 100.0},
		}}},
	}
	if got := bodies["/v1/customers.update"]; !reflect.DeepEqual(got, want) {
		t.Fatalf("body = %#v", got)
	}
}
