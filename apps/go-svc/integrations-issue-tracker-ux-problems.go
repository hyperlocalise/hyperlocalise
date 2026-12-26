package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"net/url"
	"os"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/authz"
	"github.com/jackc/pgx/v5"
	"golang.org/x/text/language"
	"golang.org/x/text/language/display"
)

type trackerUXProblem struct {
	id, siteKey, country, title, reason, pageURL string
	advice, element, found, expected             *string
	impact, confidence                           int
}

// createLinearUXProblemIssue files a UX audit's problem in Linear, or answers with the issue it has.
func (api *pipesAPI) createLinearUXProblemIssue(r *http.Request, actor pipesActor) (any, int, error) {
	var body struct {
		TeamID    string `json:"teamId"`
		ProblemID string `json:"problemId"`
	}
	valid := decodeDevToolsBody(r, &body)
	teamID, validTeam := linearTeamID(body.TeamID)
	if !valid || !validTeam || !isUUID36(body.ProblemID) {
		return nil, 0, pipesFailure(http.StatusBadRequest, "invalid_linear_issue_payload", "Choose a team and a problem.")
	}
	return api.fileUXProblem(r, actor, linearTracker, body.ProblemID, api.linearIssueCreator(actor, teamID))
}

// createJiraUXProblemIssue files a UX audit's problem in Jira, or answers with the issue it has.
func (api *pipesAPI) createJiraUXProblemIssue(r *http.Request, actor pipesActor) (any, int, error) {
	var body struct {
		jiraDestination
		ProblemID string `json:"problemId"`
	}
	if !decodeDevToolsBody(r, &body) || !body.valid() || !isUUID36(body.ProblemID) {
		return nil, 0, pipesFailure(http.StatusBadRequest, "invalid_jira_issue_payload", "Choose a Jira project and a problem.")
	}
	return api.fileUXProblem(r, actor, jiraTracker, body.ProblemID, api.jiraIssueCreator(actor, body.jiraDestination))
}

func (api *pipesAPI) fileUXProblem(r *http.Request, actor pipesActor, tracker issueTracker, problemID string, prepare prepareIssueCreator) (any, int, error) {
	ctx := r.Context()
	// The page shows audits to people who can change projects or only read them. Only the first may act.
	if !authz.HasCapability(actor.role, "projects:write") {
		return nil, 0, pipesFailure(http.StatusForbidden, "forbidden", "Insufficient permissions")
	}
	problem, err := api.loadTrackerUXProblem(ctx, actor, problemID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, pipesFailure(http.StatusBadRequest, tracker.slug+"_problem_unavailable", "This problem isn't in this workspace.")
	}
	if err != nil {
		return nil, 0, err
	}
	create, err := prepare(ctx)
	if err != nil {
		return nil, 0, err
	}
	existing, err := api.claimUXProblem(ctx, actor, tracker, problem.id)
	if err != nil {
		return nil, 0, err
	}
	if existing != nil {
		return map[string]any{"issue": existing, "alreadySent": true}, http.StatusOK, nil
	}
	// The tracker may already have made the issue when the person closes the page, so it is still
	// saved.
	ctx = context.WithoutCancel(ctx)
	created, err := create(ctx, draftUXProblemIssue(problem, uxAuditPageURL(r.PathValue("organizationSlug"))))
	api.settleUXProblemClaim(ctx, tracker, problem.id, created)
	if err != nil {
		return nil, 0, err
	}
	slog.InfoContext(ctx, "issue created from a ux audit problem", "tracker", tracker.slug, "organization_id", actor.organizationID)
	return map[string]any{"issue": created, "alreadySent": false}, http.StatusCreated, nil
}

// loadTrackerUXProblem returns the problem as the newest audit described it.
func (api *pipesAPI) loadTrackerUXProblem(ctx context.Context, actor pipesActor, problemID string) (trackerUXProblem, error) {
	var p trackerUXProblem
	err := api.pool.QueryRow(ctx, `
        select p.id, p.site_key, p.country, f.title, f.reason, f.advice, c.url, f.element, f.found, f.expected, f.impact, f.confidence
        from ux_audit_problems p
        join ux_audit_findings f on f.problem_id = p.id
        join ux_audit_captures c on c.id = f.capture_id
        where p.id = $1 and p.organization_id = $2
        order by f.created_at desc limit 1`, problemID, actor.organizationID).Scan(
		&p.id, &p.siteKey, &p.country, &p.title, &p.reason, &p.advice, &p.pageURL, &p.element, &p.found, &p.expected, &p.impact, &p.confidence)
	return p, err
}

// claimUXProblem reserves the problem, so that two people who send it make one issue. It returns the
// issue that the problem already has.
func (api *pipesAPI) claimUXProblem(ctx context.Context, actor pipesActor, tracker issueTracker, problemID string) (*trackerIssue, error) {
	// A claim that was never settled is taken over.
	tag, err := api.pool.Exec(ctx, `
        insert into ux_audit_issue_links (problem_id, tracker, created_by_user_id) values ($1, $2, $3)
        on conflict (problem_id, tracker) do update set created_by_user_id = excluded.created_by_user_id, created_at = now()
        where ux_audit_issue_links.identifier is null and ux_audit_issue_links.created_at < now() - make_interval(secs => $4)`,
		problemID, tracker.slug, actor.userID, issueClaimTTL.Seconds())
	if err != nil || tag.RowsAffected() > 0 {
		return nil, err
	}
	var identifier, issueURL *string
	if err := api.pool.QueryRow(ctx, `
        select identifier, url from ux_audit_issue_links where problem_id = $1 and tracker = $2`, problemID, tracker.slug).Scan(&identifier, &issueURL); err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	if existing := trackerIssueReference(identifier, issueURL); existing != nil {
		return existing, nil
	}
	return nil, pipesFailure(http.StatusConflict, tracker.slug+"_issues_in_progress", "This problem is being sent to "+tracker.name+" right now.")
}

func (api *pipesAPI) settleUXProblemClaim(ctx context.Context, tracker issueTracker, problemID string, issue *trackerIssue) {
	var err error
	if issue == nil {
		_, err = api.pool.Exec(ctx, `delete from ux_audit_issue_links where problem_id = $1 and tracker = $2 and identifier is null`, problemID, tracker.slug)
	} else {
		_, err = api.pool.Exec(ctx, `update ux_audit_issue_links set identifier = $3, url = $4 where problem_id = $1 and tracker = $2`,
			problemID, tracker.slug, issue.Identifier, issue.URL)
	}
	if err != nil {
		slog.ErrorContext(ctx, "saving an issue failed", "tracker", tracker.slug, "problem_id", problemID, "error", err)
	}
}

// uxProblemPriority follows the report: frictionScore and priorityOf in the web app's ux-audit.ts.
func uxProblemPriority(impact, confidence int) issuePriority {
	friction := (impact*impact*confidence + 5) / 10
	switch {
	case friction >= 40:
		return issuePriorityHigh
	case friction >= 20:
		return issuePriorityMedium
	default:
		return issuePriorityLow
	}
}

func draftUXProblemIssue(problem trackerUXProblem, pageURL string) issueDraft {
	market := uxMarketName(problem.country)
	fields := []issueDraftField{
		{label: "Market", text: market},
		{label: "Page", text: truncateIssueText(problem.pageURL, issueTextMax)},
	}
	if problem.element != nil {
		fields = append(fields, issueDraftField{label: "Element", codes: []string{strings.ReplaceAll(*problem.element, "`", "'")}})
	}
	text := problem.reason
	if problem.advice != nil {
		text += "\n\n" + *problem.advice
	}
	quotes := []issueDraftQuote{}
	if problem.found != nil {
		quotes = append(quotes, issueDraftQuote{"Found", *problem.found})
	}
	if problem.expected != nil {
		quotes = append(quotes, issueDraftQuote{"Expected in " + market, *problem.expected})
	}
	return issueDraft{
		title:    truncateIssueText(problem.title+" ("+problem.siteKey+", "+market+")", issueTitleMax),
		text:     truncateIssueText(text, issueTextMax),
		fields:   fields,
		quotes:   quotes,
		linkText: "Open the UX audit in Hyperlocalise",
		linkURL:  pageURL,
		priority: uxProblemPriority(problem.impact, problem.confidence),
	}
}

func uxMarketName(country string) string {
	region, err := language.ParseRegion(country)
	if err != nil {
		return country
	}
	return display.English.Regions().Name(region)
}

// uxAuditPageURL is empty when the app's address is unknown.
func uxAuditPageURL(organizationSlug string) string {
	origin := strings.TrimRight(strings.TrimSpace(os.Getenv("HYPERLOCALISE_PUBLIC_APP_URL")), "/")
	if origin == "" || organizationSlug == "" {
		return ""
	}
	return origin + "/org/" + url.PathEscape(organizationSlug) + "/ux-audit"
}
