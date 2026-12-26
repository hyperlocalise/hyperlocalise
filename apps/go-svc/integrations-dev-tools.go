package main

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
)

// registerDevTools adds the routes for Bitbucket, Linear, Jira, Figma and the email agent.
func (api *pipesAPI) registerDevTools(mux *http.ServeMux, verifier SessionVerifier) {
	register := func(method, path, capability string, fn func(*pipesAPI, *http.Request, pipesActor) (any, int, error)) {
		registerAuthenticated(mux, verifier, method+" "+orgRoutePrefix+path, api.handleCapability(capability, bindActor(api, fn)))
	}

	register(http.MethodGet, "/bitbucket/connection", "integrations:read", (*pipesAPI).getBitbucketConnection)
	register(http.MethodDelete, "/bitbucket/connection", "integrations:write", (*pipesAPI).deleteBitbucketConnection)
	register(http.MethodGet, "/bitbucket/connection/authorize-url", "integrations:write", (*pipesAPI).getBitbucketAuthorizeURL)
	register(http.MethodGet, "/bitbucket/repositories", "integrations:read", (*pipesAPI).listBitbucketRepositories)

	// Filing QA findings and queries is part of reviewing, so it does not need access to integrations.
	register(http.MethodGet, "/linear/teams", "reviews:approve", (*pipesAPI).listLinearTeams)
	register(http.MethodPost, "/linear/qa-finding-issues", "reviews:approve", (*pipesAPI).createLinearQaFindingIssues)
	register(http.MethodPost, "/linear/query-issues", "reviews:approve", (*pipesAPI).createLinearQueryIssue)
	register(http.MethodPost, "/linear/ux-problem-issues", "reviews:approve", (*pipesAPI).createLinearUXProblemIssue)
	register(http.MethodGet, "/jira/projects", "reviews:approve", (*pipesAPI).listJiraProjects)
	register(http.MethodPost, "/jira/qa-finding-issues", "reviews:approve", (*pipesAPI).createJiraQaFindingIssues)
	register(http.MethodPost, "/jira/query-issues", "reviews:approve", (*pipesAPI).createJiraQueryIssue)
	register(http.MethodPost, "/jira/ux-problem-issues", "reviews:approve", (*pipesAPI).createJiraUXProblemIssue)

	register(http.MethodGet, "/figma-connections", "integrations:read", (*pipesAPI).listFigmaConnections)
	register(http.MethodPost, "/figma-connections", "provider_credentials:write", (*pipesAPI).createFigmaConnection)
	register(http.MethodGet, "/figma-connections/{connectionId}", "integrations:read", (*pipesAPI).getFigmaConnection)
	register(http.MethodPatch, "/figma-connections/{connectionId}", "provider_credentials:write", (*pipesAPI).updateFigmaConnection)
	register(http.MethodDelete, "/figma-connections/{connectionId}", "provider_credentials:write", (*pipesAPI).deleteFigmaConnection)
	register(http.MethodPost, "/figma-connections/{connectionId}/regenerate-token", "provider_credentials:write", (*pipesAPI).regenerateFigmaConnectionToken)

	register(http.MethodGet, "/agent-email", "integrations:read", (*pipesAPI).getEmailAgent)
	register(http.MethodPatch, "/agent-email", "provider_credentials:write", (*pipesAPI).updateEmailAgent)
}

// decodeDevToolsBody reads one JSON value and reports whether it was valid. Fields the route does
// not know are ignored.
func decodeDevToolsBody(r *http.Request, dest any) bool {
	decoder := json.NewDecoder(r.Body)
	if err := decoder.Decode(dest); err != nil {
		return false
	}
	return errors.Is(decoder.Decode(&struct{}{}), io.EOF)
}
