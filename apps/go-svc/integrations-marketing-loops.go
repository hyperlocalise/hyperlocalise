package main

import (
	"context"
	"net/http"
)

const loopsBaseURL = "https://app.loops.so/api/v1"

func (api *pipesAPI) pingLoops(ctx context.Context, apiKey string) error {
	status, _, err := api.bearerClient(loopsBaseURL, apiKey).get(ctx, "/api-key")
	switch {
	case err != nil || status == http.StatusTooManyRequests || status >= 500:
		return loopsProvider.failure(http.StatusServiceUnavailable, "temporarily_unavailable", "Loops did not accept the request. Wait a moment and try saving again.")
	case status >= 200 && status <= 299:
		return nil
	default:
		return loopsProvider.failure(http.StatusBadRequest, "credentials_invalid", "Loops rejected this API key. Check the key and try again.")
	}
}
