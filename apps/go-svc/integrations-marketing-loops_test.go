package main

import (
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestGetLoopsLibrary(t *testing.T) {
	provider := marketingAnswers(map[string]string{
		"app.loops.so/api/v1/transactional-emails?perPage=50":            `{"pagination":{"nextCursor":"a b"},"data":[{"id":"t1","name":"Reset password"},{"id":"t2","name":"Reset password [fr-FR]"}]}`,
		"app.loops.so/api/v1/transactional-emails?perPage=50&cursor=a+b": `{"pagination":{"nextCursor":null},"data":[{"id":"t3","name":"Promo [Q4]"}]}`,
		"app.loops.so/api/v1/campaigns?perPage=50":                       `{"pagination":{"nextCursor":null},"data":[{"id":"c1","name":"Spring sale"}]}`,
		"app.loops.so/api/v1/workflows?perPage=50":                       `{"pagination":{"nextCursor":null},"data":[]}`,
	})
	api, accounts := marketingTestAPI(t, provider)
	value, status, err := api.getLoopsLibrary(marketingGet("/loops/library"), marketingActor)
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, status)
	require.Equal(t, loopsLibrary{
		Transactional: []marketingItem{{ID: "t1", Name: "Reset password"}, {ID: "t3", Name: "Promo [Q4]"}},
		Campaigns:     []marketingItem{{ID: "c1", Name: "Spring sale"}},
		Workflows:     []marketingItem{},
	}, value)
	require.Equal(t, []string{"user_workos"}, accounts.vendedFor)
}

func TestGetLoopsLibraryFailures(t *testing.T) {
	get := func(api *pipesAPI) error {
		_, _, err := api.getLoopsLibrary(marketingGet("/loops/library"), marketingActor)
		return err
	}
	api, accounts := marketingTestAPI(t, marketingStatus(http.StatusOK))
	delete(accounts.apiKeys, "loops")
	requirePipesFailure(t, get(api), http.StatusNotFound, "loops_not_connected")

	api, _ = marketingTestAPI(t, marketingStatus(http.StatusUnauthorized))
	requirePipesFailure(t, get(api), http.StatusBadRequest, "loops_credentials_invalid")

	api, _ = marketingTestAPI(t, marketingStatus(http.StatusInternalServerError))
	requirePipesFailure(t, get(api), http.StatusServiceUnavailable, "loops_temporarily_unavailable")
}
