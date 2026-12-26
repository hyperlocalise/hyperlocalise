package main

import (
	"errors"
	"io"
	"net/http"
	"time"
)

const (
	integrationHTTPTimeout  = 20 * time.Second
	integrationMaxBodyBytes = 8 << 20
)

// integrationHTTP is the client used for a connected provider's API; tests replace it.
type integrationHTTP interface {
	Do(req *http.Request) (*http.Response, error)
}

var errIntegrationBodyTooLarge = errors.New("provider response is too large")

// defaultIntegrationHTTP never follows a redirect: it would carry the customer's credential to
// another host.
var defaultIntegrationHTTP integrationHTTP = &http.Client{
	Timeout:       integrationHTTPTimeout,
	CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
}

func (api *pipesAPI) integrationClient() integrationHTTP {
	if api.providerHTTP != nil {
		return api.providerHTTP
	}
	return defaultIntegrationHTTP
}

// sendIntegration sends a request to a provider and reads its whole answer. The error covers only
// transport failures; the caller maps the status to the provider's own error codes.
func (api *pipesAPI) sendIntegration(req *http.Request) (status int, header http.Header, body []byte, err error) {
	return api.sendIntegrationUpTo(req, integrationMaxBodyBytes)
}

// sendIntegrationUpTo is sendIntegration for a provider whose lists carry whole documents.
func (api *pipesAPI) sendIntegrationUpTo(req *http.Request, maxBodyBytes int64) (status int, header http.Header, body []byte, err error) {
	resp, err := api.integrationClient().Do(req)
	if err != nil {
		return 0, nil, nil, err
	}
	defer func() { _ = resp.Body.Close() }()
	body, err = io.ReadAll(io.LimitReader(resp.Body, maxBodyBytes+1))
	if err != nil {
		return 0, nil, nil, err
	}
	if int64(len(body)) > maxBodyBytes {
		return 0, nil, nil, errIntegrationBodyTooLarge
	}
	return resp.StatusCode, resp.Header, body, nil
}
