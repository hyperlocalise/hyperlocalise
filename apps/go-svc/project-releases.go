package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"os"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/tmsauth"
)

// The Releases page of a project: its CDN distributions, what they released and where apps load
// them from. The web app builds and publishes the releases (its ota-distribution.route.ts). These
// routes check who asks, and pass the request and the answer on as they are.

const (
	releasesWebPath       = "/api/internal/iris/orgs/"
	releasesResponseLimit = 16 << 20
)

// projectReleaseRoutes are the routes under a project's /ota-distributions. A GET is for everyone
// who can open the project.
var projectReleaseRoutes = []string{
	"GET ",
	"POST ",
	"POST /check",
	"GET /activity",
	"PATCH /{distributionId}",
	"GET /{distributionId}/review",
	"POST /{distributionId}/release",
	"GET /{distributionId}/releases",
	"GET /{distributionId}/releases/{releaseId}/comparison",
	"GET /{distributionId}/live-release",
	"GET /{distributionId}/integration",
	"GET /{distributionId}/access-check/{locale}",
	"GET /{distributionId}/delivery",
	"PATCH /{distributionId}/locales/{locale}",
	"POST /{distributionId}/language-mapping",
	"DELETE /{distributionId}/language-mapping/{alias}",
	"GET /{distributionId}/impact",
	"GET /{distributionId}/compare/{otherDistributionId}",
	"POST /{distributionId}/move",
	"DELETE /{distributionId}/locations/{locationId}",
	"POST /{distributionId}/cleanup",
	"POST /{distributionId}/rotate",
	"POST /{distributionId}/revoke",
}

func (api *projectAPI) registerReleases(route func(string, func(*http.Request, projectActor) (any, int, error)), project string) {
	for _, pattern := range projectReleaseRoutes {
		method, path, _ := strings.Cut(pattern, " ")
		route(method+" "+project+"/ota-distributions"+path, bindActor(api, (*projectAPI).releasesHandler))
	}
}

func (api *projectAPI) releasesHandler(r *http.Request, actor projectActor) (any, int, error) {
	// Checking files changes nothing, but only someone who sets up a distribution needs it.
	if r.Method != http.MethodGet && !actor.canMutateProjects() {
		return nil, 0, projectForbidden()
	}
	projectID := strings.TrimSpace(r.PathValue("projectId"))
	if err := api.requireAccessibleNativeProject(r.Context(), actor, projectID); err != nil {
		return nil, 0, err
	}
	path, err := releasesPath(r)
	if err != nil {
		return nil, 0, err
	}
	target := releasesWebPath + url.PathEscape(r.PathValue("organizationSlug")) + "/projects/" + url.PathEscape(projectID) + "/ota-distributions" + path
	if query := r.URL.Query().Encode(); query != "" {
		target += "?" + query
	}
	return forwardReleases(r.Context(), r, actor, target)
}

// releasesPath is what follows /ota-distributions, with every part encoded again.
func releasesPath(r *http.Request) (string, error) {
	_, rest, _ := strings.Cut(r.URL.EscapedPath(), "/ota-distributions")
	var path strings.Builder
	for part := range strings.SplitSeq(strings.Trim(rest, "/"), "/") {
		if part == "" {
			continue
		}
		value, err := url.PathUnescape(part)
		if err != nil || value == "." || value == ".." || strings.ContainsAny(value, `/\`) {
			return "", projectFailure(http.StatusNotFound, "distribution_not_found", "Distribution not found")
		}
		path.WriteString("/" + url.PathEscape(value))
	}
	return path.String(), nil
}

func forwardReleases(ctx context.Context, r *http.Request, actor projectActor, target string) (any, int, error) {
	base := strings.TrimRight(tmsauth.BaseURLFromEnv(), "/")
	if base == "" || strings.TrimSpace(os.Getenv("WORKOS_COOKIE_PASSWORD")) == "" {
		return nil, 0, projectFailure(http.StatusServiceUnavailable, "project_workflow_unconfigured",
			"This action needs the web app workflow service.")
	}
	// Read first, so that a body over the limit is told apart from a lost connection.
	body, err := io.ReadAll(r.Body)
	if err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			return nil, 0, projectFailure(http.StatusRequestEntityTooLarge, "request_body_too_large", "The request is too large")
		}
		return nil, 0, err
	}
	req, err := http.NewRequestWithContext(ctx, r.Method, base+target, bytes.NewReader(body))
	if err != nil {
		return nil, 0, err
	}
	if len(body) > 0 {
		req.Header.Set("Content-Type", "application/json")
	}
	req.Header.Set(serverCallTokenHeader, serverCallToken())
	req.Header.Set(automationAssistantOrgHeader, actor.organizationID)
	req.Header.Set(automationAssistantUserHeader, actor.userID)
	client := &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	resp, err := client.Do(req)
	if err != nil {
		slog.WarnContext(ctx, "project_releases_unreachable", "organization_id", actor.organizationID, "error", err)
		return nil, 0, projectFailure(http.StatusBadGateway, "project_workflow_unavailable", "The web app workflow service did not respond.")
	}
	defer func() { _ = resp.Body.Close() }()
	answer, err := io.ReadAll(io.LimitReader(resp.Body, releasesResponseLimit+1))
	if err != nil {
		slog.WarnContext(ctx, "project_releases_answer_broken", "organization_id", actor.organizationID, "error", err)
		return nil, 0, projectFailure(http.StatusBadGateway, "project_workflow_unavailable", "The web app workflow service did not respond.")
	}
	// A 401 is about this server's own token, never the person's session.
	if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode/100 == 3 ||
		len(answer) > releasesResponseLimit || !json.Valid(answer) {
		slog.WarnContext(ctx, "project_releases_answer_unusable", "organization_id", actor.organizationID, "status", resp.StatusCode)
		return nil, 0, projectFailure(http.StatusBadGateway, "project_workflow_failed", "The web app workflow service rejected the action.")
	}
	return json.RawMessage(answer), resp.StatusCode, nil
}
