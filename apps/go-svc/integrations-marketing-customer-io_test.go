package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestPingCustomerIo(t *testing.T) {
	for _, tc := range []struct {
		answer int
		status int
		code   string
	}{
		{answer: 200},
		{answer: 401, status: 400, code: "customer_io_credentials_invalid"},
		{answer: 403, status: 400, code: "customer_io_credentials_invalid"},
		{answer: 429, status: 503, code: "customer_io_temporarily_unavailable"},
		{answer: 503, status: 503, code: "customer_io_temporarily_unavailable"},
		{answer: 404, status: 400, code: "customer_io_region_unreachable"},
		{answer: 0, status: 400, code: "customer_io_region_unreachable"},
	} {
		t.Run(fmt.Sprint(tc.answer), func(t *testing.T) {
			provider := marketingStatus(tc.answer)
			api, _ := marketingTestAPI(t, provider)
			err := api.pingCustomerIo(t.Context(), "cio-key", "eu")
			require.Equal(t, "Bearer cio-key", provider.requests[0].Header.Get("Authorization"))
			if tc.code != "" {
				requirePipesFailure(t, err, tc.status, tc.code)
				return
			}
			require.NoError(t, err)
			require.Equal(t, []string{
				"api-eu.customer.io/v1/broadcasts?limit=1",
				"api-eu.customer.io/v1/campaigns?limit=1",
				"api-eu.customer.io/v1/newsletters?limit=1",
				"api-eu.customer.io/v1/transactional?limit=1",
			}, provider.urls)
		})
	}
}

func TestGetCustomerIoList(t *testing.T) {
	for _, tc := range []struct {
		name, responseKey, path string
		collectionKeys          []string
		answers                 map[string]string
		want                    string
	}{
		{
			name: "broadcasts fall back to the id", responseKey: "broadcasts", path: "/broadcasts?limit=100", collectionKeys: []string{"broadcasts"},
			answers: map[string]string{
				"api.customer.io/v1/broadcasts?limit=100": `{"broadcasts":[{"id":3,"name":" Launch ","updated_at":1552341937},{"id":4,"name":"","updated":1552341937},{"id":"5"},{"name":"No id"}]}`,
			},
			want: `{"broadcasts":[{"id":"3","name":"Launch","updatedAt":"2019-03-11T22:05:37.000Z"},{"id":"4","name":"4","updatedAt":"2019-03-11T22:05:37.000Z"},{"id":"5","name":"5","updatedAt":null}]}`,
		},
		{
			name: "newsletters follow next", responseKey: "newsletters", path: "/newsletters?limit=100", collectionKeys: []string{"newsletters"},
			answers: map[string]string{
				"api.customer.io/v1/newsletters?limit=100":                  `{"newsletters":[{"id":10,"name":"Weekly"}],"next":"page/two"}`,
				"api.customer.io/v1/newsletters?limit=100&start=page%2Ftwo": `{"newsletters":[{"id":11,"name":"Monthly"}],"next":""}`,
			},
			want: `{"newsletters":[{"id":"10","name":"Weekly","updatedAt":null},{"id":"11","name":"Monthly","updatedAt":null}]}`,
		},
		{
			name: "a repeated next token ends the list", responseKey: "campaigns", path: "/campaigns?limit=100", collectionKeys: []string{"campaigns"},
			answers: map[string]string{
				"api.customer.io/v1/campaigns?limit=100":             `{"campaigns":[{"id":7,"name":"A"}],"next":"stuck"}`,
				"api.customer.io/v1/campaigns?limit=100&start=stuck": `{"campaigns":[{"id":7,"name":"A"}],"next":"stuck"}`,
			},
			want: `{"campaigns":[{"id":"7","name":"A","updatedAt":null},{"id":"7","name":"A","updatedAt":null}]}`,
		},
		{
			name: "transactional under messages", responseKey: "transactionalMessages", path: "/transactional?limit=100", collectionKeys: []string{"messages", "transactional"},
			answers: map[string]string{"api.customer.io/v1/transactional?limit=100": `{"messages":[{"id":1,"name":"Receipt"}]}`},
			want:    `{"transactionalMessages":[{"id":"1","name":"Receipt","updatedAt":null}]}`,
		},
		{
			name: "transactional under its own name", responseKey: "transactionalMessages", path: "/transactional?limit=100", collectionKeys: []string{"messages", "transactional"},
			answers: map[string]string{"api.customer.io/v1/transactional?limit=100": `{"messages":null,"transactional":[{"id":2,"name":"Reset"}]}`},
			want:    `{"transactionalMessages":[{"id":"2","name":"Reset","updatedAt":null}]}`,
		},
		{
			name: "an unreadable answer is empty", responseKey: "campaigns", path: "/campaigns?limit=100", collectionKeys: []string{"campaigns"},
			answers: map[string]string{"api.customer.io/v1/campaigns?limit=100": `not json`},
			want:    `{"campaigns":[]}`,
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			api, accounts := marketingTestAPI(t, marketingAnswers(tc.answers), savedSetting("us"))
			value, status, err := api.getCustomerIoList(tc.responseKey, tc.path, tc.collectionKeys...)(marketingGet("/customer-io/x"), marketingActor)
			require.NoError(t, err)
			require.Equal(t, http.StatusOK, status)
			got, err := json.Marshal(value)
			require.NoError(t, err)
			require.JSONEq(t, tc.want, string(got))
			require.Equal(t, []string{"user_workos"}, accounts.vendedFor)
		})
	}
}

func TestGetCustomerIoListStopsAtThePageCap(t *testing.T) {
	pages := 0
	provider := &stubMarketingHTTP{answer: func(string) (int, string) {
		pages++
		return http.StatusOK, fmt.Sprintf(`{"campaigns":[{"id":%d}],"next":"n%d"}`, pages, pages)
	}}
	api, _ := marketingTestAPI(t, provider)
	items, err := listCustomerIoSummaries(t.Context(), api.bearerClient(customerIoBaseURLs["us"], "key"), "/campaigns?limit=100", []string{"campaigns"})
	require.NoError(t, err)
	require.Len(t, items, customerIoMaxPages)
}

func TestGetCustomerIoActions(t *testing.T) {
	for kind, path := range map[string]string{
		"broadcast":     "/broadcasts/a%2Fb/actions",
		"campaign":      "/campaigns/a%2Fb/actions",
		"newsletter":    "/newsletters/a%2Fb/contents",
		"transactional": "/transactional/a%2Fb/contents",
	} {
		t.Run(kind, func(t *testing.T) {
			key := "actions"
			if kind == "newsletter" || kind == "transactional" {
				key = "contents"
			}
			provider := marketingAnswers(map[string]string{
				"api-eu.customer.io/v1" + path: `{"` + key + `":[
                    {"id":96,"name":"Opening","type":"email","language":"","subject":"","preheader_text":"Pre","body":"World","updated":1552341937},
                    {"id":"97","type":"push","language":"zh-CN","title":"Hi"},
                    {"id":98},{"type":"email"}]}`,
			})
			api, _ := marketingTestAPI(t, provider, savedSetting("eu"))
			value, status, err := api.getCustomerIoActions(marketingGet("/customer-io/actions?kind="+kind+"&id=a%2Fb"), marketingActor)
			require.NoError(t, err)
			require.Equal(t, http.StatusOK, status)
			got, err := json.Marshal(value)
			require.NoError(t, err)
			require.JSONEq(t, `{"actions":[
                {"id":"96","name":"Opening","type":"email","language":"","subject":"","preheaderText":"Pre","body":"World","updatedAt":"2019-03-11T22:05:37.000Z"},
                {"id":"97","name":"","type":"push","language":"zh-CN","title":"Hi","updatedAt":null}]}`, string(got))
		})
	}
}

func TestCustomerIoFailures(t *testing.T) {
	list := func(api *pipesAPI, query string) error {
		_, _, err := api.getCustomerIoList("campaigns", "/campaigns?limit=100", "campaigns")(marketingGet("/x"+query), marketingActor)
		return err
	}
	actions := func(api *pipesAPI, query string) error {
		_, _, err := api.getCustomerIoActions(marketingGet("/x"+query), marketingActor)
		return err
	}
	api, _ := marketingTestAPI(t, marketingStatus(http.StatusOK))
	requirePipesFailure(t, list(api, "?projectId="), http.StatusBadRequest, "invalid_query_params")
	for _, query := range []string{"", "?kind=campaign", "?kind=campaign&id=", "?id=1", "?kind=segment&id=1", "?kind=campaign&id=.."} {
		requirePipesFailure(t, actions(api, query), http.StatusBadRequest, "invalid_query_params")
	}

	for name, call := range map[string]func(*pipesAPI) error{
		"list":    func(api *pipesAPI) error { return list(api, "") },
		"actions": func(api *pipesAPI) error { return actions(api, "?kind=campaign&id=1") },
	} {
		t.Run(name, func(t *testing.T) {
			api, _ := marketingTestAPI(t, marketingStatus(http.StatusOK), noSavedSetting())
			requireMarketingMessage(t, call(api), http.StatusBadRequest, "customer_io_region_missing", "Save a Customer.io region in Integrations before using it.")

			api, accounts := marketingTestAPI(t, marketingStatus(http.StatusOK), savedSetting("us"))
			delete(accounts.apiKeys, "customer-io")
			requirePipesFailure(t, call(api), http.StatusNotFound, "customer_io_not_connected")

			// Customer.io answers every failed list the same way, a rejected key included.
			for _, status := range []int{0, 401, 429, 500} {
				api, _ = marketingTestAPI(t, marketingStatus(status), savedSetting("us"))
				requireMarketingMessage(t, call(api), http.StatusServiceUnavailable, "customer_io_temporarily_unavailable",
					"Customer.io did not accept the request. Wait a moment and try again.")
			}
		})
	}
}
