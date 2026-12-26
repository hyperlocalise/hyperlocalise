package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/authz"
	"github.com/jackc/pgx/v5"
)

const issueDestinationMax = 256

// issuePriorityByName has the priorities a workflow step can give. An empty name leaves the
// priority to the tracker.
var issuePriorityByName = map[string]issuePriority{
	"":       0,
	"urgent": issuePriorityUrgent,
	"high":   issuePriorityHigh,
	"medium": issuePriorityMedium,
	"low":    issuePriorityLow,
}

// trackerUnreachableError marks a request that got no answer. The tracker may have done it all the
// same, which matters to whoever would send it again.
type trackerUnreachableError struct{ error }

func (e *trackerUnreachableError) Unwrap() error { return e.error }

type workflowIssuePayload struct {
	OrganizationID string `json:"organizationId"`
	// WorkosUserID is whose account the issue is created with: the person who set up the step.
	WorkosUserID string `json:"workosUserId"`
	// Destination is a Linear team or a Jira project; linearTeamByRef and jiraDestinationByRef say how
	// it is written.
	Destination string `json:"destination"`
	Title       string `json:"title"`
	Description string `json:"description"`
	Priority    string `json:"priority"`
}

func (p workflowIssuePayload) draft() issueDraft {
	return issueDraft{
		title:    truncateIssueText(strings.Join(strings.Fields(p.Title), " "), issueTitleMax),
		text:     truncateIssueText(strings.TrimSpace(p.Description), issueDescriptionMax),
		priority: issuePriorityByName[p.Priority],
	}
}

// registerInternalIssues adds the route behind a workflow's "Create Linear or Jira issue" step. A
// workflow runs without a session, so the web app's server calls it with the service token.
func (api *pipesAPI) registerInternalIssues(mux *http.ServeMux) {
	mux.HandleFunc("POST /internal/issue-trackers/{tracker}/issues", func(w http.ResponseWriter, r *http.Request) {
		if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" {
			writeUnauthorized(w, "service authentication unavailable")
			return
		}
		if !requireServerCallToken(w, r) {
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		if api.pool == nil {
			writePipesError(w, r, "availability", pipesFailure(http.StatusServiceUnavailable, "pipes_unavailable", "Pipes service unavailable"))
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), pipesRequestTimeout)
		defer cancel()
		r = r.WithContext(ctx)
		r.Body = http.MaxBytesReader(w, r.Body, pipesBodyLimit)
		issue, err := api.createWorkflowIssue(r)
		if err != nil {
			writePipesError(w, r, "create_workflow_issue", err)
			return
		}
		pipesJSON(ctx, w, http.StatusCreated, map[string]any{"issue": issue})
	})
}

func (api *pipesAPI) createWorkflowIssue(r *http.Request) (*trackerIssue, error) {
	ctx := r.Context()
	var payload workflowIssuePayload
	valid := decodeDevToolsBody(r, &payload)
	payload.Destination = strings.TrimSpace(payload.Destination)
	draft := payload.draft()
	_, knownPriority := issuePriorityByName[payload.Priority]
	if !valid || !knownPriority || !isUUID36(payload.OrganizationID) || payload.WorkosUserID == "" ||
		payload.Destination == "" || len(payload.Destination) > issueDestinationMax || draft.title == "" {
		return nil, pipesFailure(http.StatusBadRequest, "invalid_issue_payload", "Choose where the issue goes and give it a title.")
	}
	var tracker issueTracker
	switch r.PathValue("tracker") {
	case linearTracker.slug:
		tracker = linearTracker
	case jiraTracker.slug:
		tracker = jiraTracker
	default:
		return nil, pipesFailure(http.StatusNotFound, "unknown_issue_tracker", "Unknown issue tracker")
	}

	actor, err := api.workflowActor(ctx, payload.OrganizationID, payload.WorkosUserID)
	if err != nil {
		return nil, err
	}
	if !authz.HasCapability(actor.role, "reviews:approve") {
		return nil, pipesFailure(http.StatusForbidden, "forbidden", "Insufficient permissions")
	}
	var prepare prepareIssueCreator
	if tracker == linearTracker {
		teamID, err := api.linearTeamByRef(ctx, actor, payload.Destination)
		if err != nil {
			return nil, err
		}
		prepare = api.linearIssueCreator(actor, teamID)
	} else {
		to, err := api.jiraDestinationByRef(ctx, actor, payload.Destination)
		if err != nil {
			return nil, err
		}
		prepare = api.jiraIssueCreator(actor, to)
	}
	create, err := prepare(ctx)
	if err != nil {
		return nil, err
	}
	issue, err := create(ctx, draft)
	var unreachable *trackerUnreachableError
	if errors.As(err, &unreachable) {
		return nil, pipesFailure(http.StatusServiceUnavailable, "issue_outcome_unknown", "The answer did not arrive, so the issue may exist.")
	}
	if err != nil {
		return nil, err
	}
	slog.InfoContext(ctx, "issue created from a workflow", "tracker", tracker.slug, "organization_id", actor.organizationID)
	return issue, nil
}

// workflowActor is the person a workflow step acts as. Someone who left the workspace, or whose role
// changed, is judged as they are now and not as they were when they saved the step.
func (api *pipesAPI) workflowActor(ctx context.Context, organizationID, workosUserID string) (pipesActor, error) {
	var userID, workosOrganizationID string
	err := api.pool.QueryRow(ctx, `
        select u.id, o.workos_organization_id from users u cross join organizations o
        where u.workos_user_id = $1 and o.id = $2`, workosUserID, organizationID).Scan(&userID, &workosOrganizationID)
	if errors.Is(err, pgx.ErrNoRows) {
		return pipesActor{}, pipesFailure(http.StatusForbidden, "forbidden", "Insufficient permissions")
	}
	if err != nil {
		return pipesActor{}, err
	}
	resolved, err := resolveOrganizationActorByID(ctx, api.pool, api.membership, userID, organizationID)
	if err != nil {
		return pipesActor{}, mapOrganizationAccessError(err, pipesFailure)
	}
	return pipesActor{
		userID:               resolved.UserID,
		organizationID:       resolved.OrganizationID,
		workosOrganizationID: workosOrganizationID,
		role:                 resolved.Role,
		workosUserID:         workosUserID,
	}, nil
}

// linearTeamByRef returns the ID of a team written as its ID, or as its key, such as LOC.
func (api *pipesAPI) linearTeamByRef(ctx context.Context, actor pipesActor, ref string) (string, error) {
	if isUUID36(ref) {
		return ref, nil
	}
	token, err := api.linearToken(ctx, actor)
	if err != nil {
		return "", err
	}
	teams, err := api.linearTeams(ctx, token)
	if err != nil {
		return "", err
	}
	for _, team := range teams {
		if strings.EqualFold(team.Key, ref) {
			return team.ID, nil
		}
	}
	return "", pipesFailure(http.StatusBadRequest, "linear_team_not_found", "Linear has no team with the key "+ref+" that this account can use.")
}

// jiraDestinationByRef reads a project written as <site ID>:<project ID>, or as its key, such as LOC.
func (api *pipesAPI) jiraDestinationByRef(ctx context.Context, actor pipesActor, ref string) (jiraDestination, error) {
	if siteID, projectID, ok := strings.Cut(ref, ":"); ok {
		to := jiraDestination{SiteID: siteID, JiraProjectID: projectID}
		if !to.valid() {
			return jiraDestination{}, pipesFailure(http.StatusBadRequest, "jira_project_not_found", ref+" is not a Jira project.")
		}
		return to, nil
	}
	token, err := api.jiraToken(ctx, actor)
	if err != nil {
		return jiraDestination{}, err
	}
	projects, err := api.jiraProjects(ctx, token, actor.organizationID)
	if err != nil {
		return jiraDestination{}, err
	}
	var found []jiraProject
	for _, project := range projects {
		if strings.EqualFold(project.Key, ref) {
			found = append(found, project)
		}
	}
	switch len(found) {
	case 0:
		return jiraDestination{}, pipesFailure(http.StatusBadRequest, "jira_project_not_found", "Jira has no project with the key "+ref+" in which this account can create issues.")
	case 1:
		return jiraDestination{SiteID: found[0].SiteID, JiraProjectID: found[0].ID}, nil
	}
	return jiraDestination{}, pipesFailure(http.StatusBadRequest, "jira_project_ambiguous", "More than one Jira site has a project with the key "+ref+". Choose the project from the list in the step.")
}
