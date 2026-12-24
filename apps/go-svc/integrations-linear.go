package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/url"
	"os"
	"strings"
	"unicode/utf16"

	"golang.org/x/sync/errgroup"
)

const (
	linearPipesSlug         = "linear"
	linearGraphQLURL        = "https://api.linear.app/graphql"
	linearTeamsPageSize     = 250
	linearIssueConcurrency  = 3
	linearIssueTitleMax     = 200
	linearIssueTextMax      = 2000
	linearTeamIDMax         = 128
	linearFindingIssuesMax  = 25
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

// linearPriorityBySeverity uses Linear's priorities: 2 is High, 3 is Medium.
var linearPriorityBySeverity = map[string]int{"error": 2, "warning": 3}

type linearTeam struct {
	ID   string `json:"id"`
	Key  string `json:"key"`
	Name string `json:"name"`
}

type linearQaFinding struct {
	id, projectID, projectName, key, targetLocale, checkType, severity, message, sourceText, targetText string
	sourcePath                                                                                          *string
}

type linearIssueInput struct {
	TeamID      string `json:"teamId"`
	Title       string `json:"title"`
	Description string `json:"description"`
	Priority    int    `json:"priority,omitempty"`
}

type linearCreatedIssue struct {
	FindingID  string `json:"findingId"`
	Identifier string `json:"identifier"`
	URL        string `json:"url"`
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
		return linearFailure(linearRequestFailedCode, "Linear could not be reached.")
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
		if err := api.linearGraphQL(r.Context(), token, linearTeamsQuery, map[string]any{"first": linearTeamsPageSize, "after": after}, &page); err != nil {
			return nil, 0, err
		}
		teams = append(teams, page.Teams.Nodes...)
		after = page.Teams.PageInfo.EndCursor
		if !page.Teams.PageInfo.HasNextPage || after == nil || *after == "" {
			return map[string]any{"teams": teams}, http.StatusOK, nil
		}
	}
}

// createLinearQaFindingIssues files one Linear issue per open finding the person can reach. A
// finding that has an issue keeps it, and one that fails does not stop the others.
func (api *pipesAPI) createLinearQaFindingIssues(r *http.Request, actor pipesActor) (any, int, error) {
	ctx := r.Context()
	var body struct {
		TeamID     string   `json:"teamId"`
		FindingIDs []string `json:"findingIds"`
	}
	valid := decodeDevToolsBody(r, &body)
	teamID := strings.TrimSpace(body.TeamID)
	valid = valid && teamID != "" && utf16Length(teamID) <= linearTeamIDMax &&
		len(body.FindingIDs) > 0 && len(body.FindingIDs) <= linearFindingIssuesMax
	for _, id := range body.FindingIDs {
		valid = valid && isUUID36(id)
	}
	if !valid {
		return nil, 0, pipesFailure(http.StatusBadRequest, "invalid_linear_issue_payload", "Choose a team and findings.")
	}

	findings, err := api.loadLinearQaFindings(ctx, actor, body.FindingIDs)
	if err != nil {
		return nil, 0, err
	}
	if len(findings) == 0 {
		return nil, 0, pipesFailure(http.StatusBadRequest, "linear_findings_unavailable", "None of these findings are open in a project you can access.")
	}
	token, err := api.linearToken(ctx, actor)
	if err != nil {
		return nil, 0, err
	}

	claims, err := api.claimLinearQaFindings(ctx, actor, findings)
	if err != nil {
		return nil, 0, err
	}
	skipped := len(body.FindingIDs) - len(findings) + claims.busy
	if len(claims.findings) == 0 {
		if len(claims.alreadySent) == 0 {
			return nil, 0, pipesFailure(http.StatusConflict, "linear_issues_in_progress", "These findings are being sent to Linear right now.")
		}
		return linearFindingIssuesAnswer(nil, claims.alreadySent, 0, skipped), http.StatusOK, nil
	}
	findings = claims.findings
	// Linear may already have made an issue when the person closes the page, so its number is
	// still saved.
	ctx = context.WithoutCancel(ctx)

	results := make([]*linearCreatedIssue, len(findings))
	failures := make([]error, len(findings))
	var group errgroup.Group
	group.SetLimit(linearIssueConcurrency)
	for i, finding := range findings {
		group.Go(func() error {
			issue := buildLinearQaFindingIssue(finding, linearQaPageURL(r.PathValue("organizationSlug"), finding.projectID))
			issue.TeamID = teamID
			results[i], failures[i] = api.createLinearIssue(ctx, token, finding.id, issue)
			api.settleLinearClaim(ctx, linearClaimOfFinding, finding.id, results[i])
			return nil
		})
	}
	_ = group.Wait()

	created := []linearCreatedIssue{}
	var firstFailure error
	failed := 0
	for i := range findings {
		if failures[i] == nil {
			created = append(created, *results[i])
			continue
		}
		failed++
		if firstFailure == nil {
			firstFailure = failures[i]
		}
	}
	slog.InfoContext(ctx, "linear issues created from qa findings",
		"organization_id", actor.organizationID, "created", len(created), "failed", failed, "skipped", skipped, "already_sent", len(claims.alreadySent))
	if len(created) == 0 {
		code := linearRequestFailedCode
		var failure *pipesError
		if errors.As(firstFailure, &failure) {
			code = failure.code
		}
		return nil, 0, linearFailure(code, "Linear did not create the issues.")
	}
	return linearFindingIssuesAnswer(created, claims.alreadySent, failed, skipped), http.StatusCreated, nil
}

// loadLinearQaFindings returns the open findings among ids in projects the person's teams reach,
// in the languages they read there.
func (api *pipesAPI) loadLinearQaFindings(ctx context.Context, actor pipesActor, ids []string) ([]linearQaFinding, error) {
	orgWide := workspaceActor{role: actor.role}.orgWideProjectAccess()
	rows, err := api.pool.Query(ctx, `
        select f.id, f.project_id, p.name, f.source_path, f.key, f.target_locale, f.check_type,
               f.severity, f.message, f.source_text, f.target_text
        from translation_qa_findings f join projects p on p.id = f.project_id
        where f.id = any($1::uuid[]) and f.organization_id = $2 and f.status = 'open'
          and p.organization_id = $2 and `+formatQaProjectTeamAccessSQL(3, 4, 2)+`
          and ($3 or `+linkedProjectLocaleSQL(2, 4, "f.target_locale")+`)`,
		ids, actor.organizationID, orgWide, actor.userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	findings := []linearQaFinding{}
	for rows.Next() {
		var f linearQaFinding
		if err := rows.Scan(&f.id, &f.projectID, &f.projectName, &f.sourcePath, &f.key, &f.targetLocale, &f.checkType,
			&f.severity, &f.message, &f.sourceText, &f.targetText); err != nil {
			return nil, err
		}
		findings = append(findings, f)
	}
	return findings, rows.Err()
}

func (api *pipesAPI) createLinearIssue(ctx context.Context, token, findingID string, input linearIssueInput) (*linearCreatedIssue, error) {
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
	return &linearCreatedIssue{FindingID: findingID, Identifier: issue.Identifier, URL: issue.URL}, nil
}

func linearQaPageURL(organizationSlug, projectID string) string {
	return linearProjectPageURL(organizationSlug, projectID, "/qa")
}

// linearProjectPageURL is empty when the app's address is unknown.
func linearProjectPageURL(organizationSlug, projectID, page string) string {
	origin := strings.TrimRight(strings.TrimSpace(os.Getenv("HYPERLOCALISE_PUBLIC_APP_URL")), "/")
	if origin == "" || organizationSlug == "" {
		return ""
	}
	return origin + "/org/" + url.PathEscape(organizationSlug) + "/projects/" + url.PathEscape(projectID) + page
}

// buildLinearQaFindingIssue writes the issue. qaPageURL is empty when the app's address is unknown.
func buildLinearQaFindingIssue(finding linearQaFinding, qaPageURL string) linearIssueInput {
	location := ""
	if finding.sourcePath != nil && *finding.sourcePath != "" {
		location = "`" + *finding.sourcePath + "` · "
	}
	lines := []string{
		truncateLinearText(finding.message, linearIssueTextMax),
		"",
		"**Project:** " + finding.projectName,
		"**String:** " + location + "`" + finding.key + "`",
		"**Language:** " + finding.targetLocale,
		"**Severity:** " + finding.severity,
		"",
		"**Source**",
		linearFence(finding.sourceText),
		"",
		"**Translation**",
		linearFence(finding.targetText),
	}
	if qaPageURL != "" {
		lines = append(lines, "", "[Open QA in Hyperlocalise]("+qaPageURL+")")
	}
	checkType := strings.TrimSpace(strings.ReplaceAll(finding.checkType, "_", " "))
	if checkType != "" {
		checkType = strings.ToUpper(checkType[:1]) + checkType[1:]
	}
	return linearIssueInput{
		Title:       truncateLinearText(checkType+" in "+finding.targetLocale+": "+finding.key, linearIssueTitleMax),
		Description: strings.Join(lines, "\n"),
		Priority:    linearPriorityBySeverity[finding.severity],
	}
}

// truncateLinearText counts UTF-16 units, the way Linear and the browser measure text.
func truncateLinearText(value string, limit int) string {
	if utf16Length(value) <= limit {
		return value
	}
	units := 0
	for i, r := range value {
		units += utf16.RuneLen(r)
		if units > limit-1 {
			return value[:i] + "…"
		}
	}
	return value
}

// linearFence keeps translated text from closing the fence it is quoted in.
func linearFence(value string) string {
	return "```\n" + strings.ReplaceAll(truncateLinearText(value, linearIssueTextMax), "```", "ʼʼʼ") + "\n```"
}
