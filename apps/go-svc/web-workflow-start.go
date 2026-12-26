package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/tmsauth"
)

const webWorkflowStartTimeout = 15 * time.Second

// errWorkflowStartUnknown is a start whose answer was lost: the workflow may be running.
var errWorkflowStartUnknown = errors.New("workflow start: the web app did not answer")

// startWebWorkflow asks the web app, where the workflow runtime lives, to start the workflow of a
// row that is already saved. An error other than errWorkflowStartUnknown means it did not start.
func startWebWorkflow(ctx context.Context, client *http.Client, path string) error {
	baseURL := strings.TrimRight(tmsauth.BaseURLFromEnv(), "/")
	if baseURL == "" {
		return errors.New("workflow start: missing web base URL")
	}
	ctx, cancel := context.WithTimeout(ctx, webWorkflowStartTimeout)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, baseURL+path, nil)
	if err != nil {
		return err
	}
	req.Header.Set(serverCallTokenHeader, serverCallToken())
	if client == nil {
		client = &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	}
	resp, err := client.Do(req)
	if err != nil {
		var network *net.OpError
		if errors.As(err, &network) && network.Op == "dial" {
			return err // never connected, so the web app was not asked
		}
		return errors.Join(errWorkflowStartUnknown, err)
	}
	defer func() { _ = resp.Body.Close() }()
	_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 1<<16))
	switch resp.StatusCode {
	case http.StatusBadGateway, http.StatusGatewayTimeout:
		// A proxy's answer: the web app may still have started it.
		return fmt.Errorf("%w: HTTP %d", errWorkflowStartUnknown, resp.StatusCode)
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("workflow start: the web app returned HTTP %d", resp.StatusCode)
	}
	return nil
}
