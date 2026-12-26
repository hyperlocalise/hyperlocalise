package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
)

const (
	linearPipesSlug         = "linear"
	linearGraphQLURL        = "https://api.linear.app/graphql"
	linearTeamsPageSize     = 250
	linearTeamIDMax         = 128
	linearRequestFailedCode = "linear_request_failed"

	linearTeamsQuery = `query Teams($first: Int!, $after: String) {
  teams(first: $first, after: $after) {
    nodes { id key name }
    pageInfo { hasNextPage endCursor }
  }
}`
	linearIssueCreateMutation = `mutation IssueCreate($input: IssueCreateInput!) {
  issueCreate(input: $input) {
    success
    issue { id identifier title url }
  }
}`
)

var linearTracker = issueTracker{slug: "linear", name: "Linear"}

type linearTeam struct {
	ID   string `json:"id"`
	Key  string `json:"key"`
	Name string `json:"name"`
}

type linearIssueInput struct {
	TeamID      string `json:"teamId"`
	Title       string `json:"title"`
	Description string `json:"description"`
	// Priority: Linear uses the numbers of issuePriority.
	Priority int `json:"priority,omitempty"`
}

func linearFailure(code, message string) error {
	status := http.StatusServiceUnavailable
	switch code {
	case "linear_not_connected", "linear_pipes_needs_reauthorization", "linear_credentials_invalid":
		status = http.StatusBadRequest
	case "linear_rate_limited":
		status = http.StatusTooManyRequests
	}
	return pipesFailure(status, code, message)
}

func linearStatusFailure(status int, message string) error {
	switch status {
	case http.StatusUnauthorized, http.StatusForbidden:
		return linearFailure("linear_credentials_invalid", message)
	case http.StatusTooManyRequests:
		return linearFailure("linear_rate_limited", message)
	}
	return linearFailure(linearRequestFailedCode, message)
}

func (api *pipesAPI) linearToken(ctx context.Context, actor pipesActor) (string, error) {
	token, err := api.pipeAccessToken(ctx, actor, linearPipesSlug)
	var failure *pipesError
	if !errors.As(err, &failure) {
		return token, err
	}
	switch failure.code {
	case "pipes_not_connected":
		return "", linearFailure("linear_not_connected", "Connect Linear in Integrations before using it.")
	case "pipes_needs_reauthorization":
		return "", linearFailure("linear_pipes_needs_reauthorization", "Reconnect Linear in Integrations, then try again.")
	}
	return "", linearFailure("linear_pipes_unavailable", "Linear isn't available right now. Contact support if this continues.")
}

// linearGraphQL runs one operation and decodes its data into dest.
func (api *pipesAPI) linearGraphQL(ctx context.Context, token, query string, variables map[string]any, dest any) error {
	payload, err := json.Marshal(map[string]any{"query": query, "variables": variables})
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, linearGraphQLURL, bytes.NewReader(payload))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Content-Type", "application/json")
	status, _, body, err := api.sendIntegration(req)
	if err != nil {
		return &trackerUnreachableError{linearFailure(linearRequestFailedCode, "Linear could not be reached.")}
	}
	var answer struct {
		Data   json.RawMessage `json:"data"`
		Errors []struct {
			Message    string `json:"message"`
			Extensions struct {
				Code string `json:"code"`
			} `json:"extensions"`
		} `json:"errors"`
	}
	// An answer that is not JSON is judged by its status below.
	_ = json.Unmarshal(body, &answer)
	if len(answer.Errors) > 0 {
		message := strings.TrimSpace(answer.Errors[0].Message)
		if message == "" {
			message = "Linear rejected the request."
		}
		switch answer.Errors[0].Extensions.Code {
		case "AUTHENTICATION_ERROR", "FORBIDDEN":
			return linearStatusFailure(http.StatusUnauthorized, message)
		case "RATELIMITED":
			return linearStatusFailure(http.StatusTooManyRequests, message)
		}
		return linearStatusFailure(http.StatusBadRequest, message)
	}
	if status < 200 || status >= 300 {
		return linearStatusFailure(status, fmt.Sprintf("Linear returned HTTP %d.", status))
	}
	if len(answer.Data) == 0 || string(answer.Data) == "null" || json.Unmarshal(answer.Data, dest) != nil {
		return linearFailure(linearRequestFailedCode, "Linear returned an empty response.")
	}
	return nil
}

func (api *pipesAPI) listLinearTeams(r *http.Request, actor pipesActor) (any, int, error) {
	token, err := api.linearToken(r.Context(), actor)
	if err != nil {
		return nil, 0, err
	}
	teams, err := api.linearTeams(r.Context(), token)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"teams": teams}, http.StatusOK, nil
}

func (api *pipesAPI) linearTeams(ctx context.Context, token string) ([]linearTeam, error) {
	teams := []linearTeam{}
	var after *string
	for {
		var page struct {
			Teams struct {
				Nodes    []linearTeam `json:"nodes"`
				PageInfo struct {
					HasNextPage bool    `json:"hasNextPage"`
					EndCursor   *string `json:"endCursor"`
				} `json:"pageInfo"`
			} `json:"teams"`
		}
		if err := api.linearGraphQL(ctx, token, linearTeamsQuery, map[string]any{"first": linearTeamsPageSize, "after": after}, &page); err != nil {
			return nil, err
		}
		teams = append(teams, page.Teams.Nodes...)
		after = page.Teams.PageInfo.EndCursor
		if !page.Teams.PageInfo.HasNextPage || after == nil || *after == "" {
			return teams, nil
		}
	}
}

// createLinearQaFindingIssues files one Linear issue per open finding the person can reach.
func (api *pipesAPI) createLinearQaFindingIssues(r *http.Request, actor pipesActor) (any, int, error) {
	var body struct {
		TeamID     string   `json:"teamId"`
		FindingIDs []string `json:"findingIds"`
	}
	valid := decodeDevToolsBody(r, &body)
	teamID, validTeam := linearTeamID(body.TeamID)
	if !valid || !validTeam || !validTrackerFindingIDs(body.FindingIDs) {
		return nil, 0, pipesFailure(http.StatusBadRequest, "invalid_linear_issue_payload", "Choose a team and findings.")
	}
	return api.fileQaFindings(r, actor, linearTracker, body.FindingIDs, api.linearIssueCreator(actor, teamID))
}

// createLinearQueryIssue files an open query in Linear, or answers with the issue it has.
func (api *pipesAPI) createLinearQueryIssue(r *http.Request, actor pipesActor) (any, int, error) {
	var body struct {
		TeamID    string `json:"teamId"`
		ProjectID string `json:"projectId"`
		QueryID   string `json:"queryId"`
	}
	valid := decodeDevToolsBody(r, &body)
	teamID, validTeam := linearTeamID(body.TeamID)
	if !valid || !validTeam || !isUUID36(body.QueryID) || body.ProjectID == "" {
		return nil, 0, pipesFailure(http.StatusBadRequest, "invalid_linear_issue_payload", "Choose a team and a query.")
	}
	return api.fileQuery(r, actor, linearTracker, body.ProjectID, body.QueryID, api.linearIssueCreator(actor, teamID))
}

func linearTeamID(value string) (string, bool) {
	teamID := strings.TrimSpace(value)
	return teamID, teamID != "" && utf16Length(teamID) <= linearTeamIDMax
}

func (api *pipesAPI) linearIssueCreator(actor pipesActor, teamID string) prepareIssueCreator {
	return func(ctx context.Context) (issueCreator, error) {
		token, err := api.linearToken(ctx, actor)
		if err != nil {
			return nil, err
		}
		return func(ctx context.Context, draft issueDraft) (*trackerIssue, error) {
			return api.createLinearIssue(ctx, token, linearIssueInput{
				TeamID: teamID, Title: draft.title, Description: draft.markdown(), Priority: int(draft.priority),
			})
		}, nil
	}
}

func (api *pipesAPI) createLinearIssue(ctx context.Context, token string, input linearIssueInput) (*trackerIssue, error) {
	var result struct {
		IssueCreate struct {
			Success bool `json:"success"`
			Issue   *struct {
				Identifier string `json:"identifier"`
				URL        string `json:"url"`
			} `json:"issue"`
		} `json:"issueCreate"`
	}
	if err := api.linearGraphQL(ctx, token, linearIssueCreateMutation, map[string]any{"input": input}, &result); err != nil {
		return nil, err
	}
	issue := result.IssueCreate.Issue
	if !result.IssueCreate.Success || issue == nil {
		return nil, linearFailure(linearRequestFailedCode, "Linear did not create the issue.")
	}
	return &trackerIssue{Identifier: issue.Identifier, URL: issue.URL}, nil
}
