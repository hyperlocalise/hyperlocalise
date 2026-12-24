package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"os"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/hyperlocalise/hyperlocalise/internal/contenteditor"
	"github.com/hyperlocalise/hyperlocalise/internal/queries"
	"github.com/workos/workos-go/v11"
)

const (
	issueSheetBodyLimit      = 6 << 20
	issueSheetRequestTimeout = 30 * time.Second
)

// autumnChecker is the entitlement gate used by issue-sheet routes.
type autumnChecker interface {
	BooleanFeatureEnabled(ctx context.Context, organizationID, featureID string) bool
}

type autumnClientChecker struct {
	client *autumn.Client
}

func (c autumnClientChecker) BooleanFeatureEnabled(ctx context.Context, organizationID, featureID string) bool {
	return autumn.IsBooleanFeatureEnabled(ctx, c.client, organizationID, featureID)
}

type issueSheetAPI struct {
	pool        dictionaryPool
	membership  func(context.Context, string) (*workos.UserOrganizationMembership, error)
	autumn      autumnChecker
	activityLog activityLogPublisher
	flags       workspaceFlagChecker
	// checkAIAllowed refuses a workspace whose plan or credits do not cover AI work.
	checkAIAllowed func(ctx context.Context, organizationID, projectID string) error

	testForceBulkActionError func() error
	testAfterBulkCommit      func()
}

type issueSheetActor struct {
	userID, organizationID, organizationSlug, role string
}

func (a issueSheetActor) canRead() bool { return a.shared().CanRead() }

func (a issueSheetActor) canMutateIssues() bool { return a.shared().CanMutate() }

func (a issueSheetActor) canManageColumns() bool {
	switch a.role {
	case "admin", "localization_manager", "developer":
		return true
	default:
		return false
	}
}

func (a issueSheetActor) canWriteProjectTeam() bool {
	switch a.role {
	case "admin", "localization_manager":
		return true
	default:
		return false
	}
}

type (
	issueSheetError        = contenteditor.Error
	optionalNullableString = queries.Nullable
)

var issueSheetFailure = contenteditor.Failure

// shared is the person as the shared query rules know them.
func (a issueSheetActor) shared() queries.Actor {
	return queries.Actor{UserID: a.userID, OrganizationID: a.organizationID, Role: a.role}
}

// rules are the shared query rules. Give it the request when the change tells people, for the log
// line if that fails.
func (api *issueSheetAPI) rules(r *http.Request) queries.Rules {
	rules := queries.Rules{Pool: api.pool}
	if r != nil {
		rules.NotifyFailed = func(_ context.Context, label string, err error) {
			logRequestFailure(r, "issue_org_bulk_notify_failed", label, err)
		}
	}
	return rules
}

func missingIssueSheetIssue() error {
	return queries.Missing()
}

var errIssueSheetUnmatched = errors.New("issue_sheet_unmatched")

func issueSheetJSON(ctx context.Context, w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(value); err != nil {
		slog.WarnContext(ctx, "issue_sheet_json_encode_failed")
	}
}

func writeIssueSheetError(w http.ResponseWriter, r *http.Request, phase string, err error) {
	var failure *issueSheetError
	if !errors.As(err, &failure) {
		logRequestFailure(r, "issue_sheet_request_failed", phase, err)
		failure = &issueSheetError{Status: 500, Code: "internal_error", Message: "Internal server error"}
	} else {
		logRequestFailure(r, "issue_sheet_request_failed", phase, err, "status", failure.Status, "code", failure.Code)
	}
	issueSheetJSON(r.Context(), w, failure.Status, map[string]string{"error": failure.Code, "message": failure.Message})
}

func formatIssueSheetTime(t time.Time) string {
	return formatGlossaryTime(t)
}

func formatIssueSheetTimePtr(t *time.Time) *string {
	return formatGlossaryTimePtr(t)
}

func (api *issueSheetAPI) register(mux *http.ServeMux, verifier SessionVerifier) {
	s := orgRoutePrefix + "/projects/{projectId}/issue-sheet"
	route := func(pattern string, fn func(*http.Request, issueSheetActor, issueSheetProject) (any, int, error)) {
		registerAuthenticated(mux, verifier, pattern, api.handle(fn))
	}
	route("GET "+s, api.listIssuesHandler)
	route("POST "+s, api.createIssueHandler)
	route("POST "+s+"/import", api.importQueriesHandler)
	route("GET "+s+"/assignable-members", api.listAssignableMembersHandler)
	route("GET "+s+"/columns", api.listColumnsHandler)
	route("POST "+s+"/columns", api.createColumnHandler)
	route("PUT "+s+"/columns/order", api.reorderColumnsHandler)
	route("GET "+s+"/template-config", api.getTemplateConfigHandler)
	route("PUT "+s+"/template-config", api.putTemplateConfigHandler)
	route("GET "+s+"/{issueId}", api.getIssueHandler)
	route("PATCH "+s+"/{issueId}", api.updateIssueHandler)
	route("DELETE "+s+"/{issueId}", api.deleteIssueHandler)
	route("GET "+s+"/{issueId}/feed", api.listFeedHandler)
	route("GET "+s+"/{issueId}/subscriptions", api.listSubscriptionsHandler)
	route("POST "+s+"/{issueId}/subscription", api.watchIssueHandler)
	route("POST "+s+"/{issueId}/comments", api.createCommentHandler)
	// PATCH/DELETE two-segment patterns overlap (columns/{columnId} vs {issueId}/values
	// and {issueId}/subscription), so ServeMux cannot register both.
	route("PATCH "+s+"/{first}/{second}", api.patchTwoSegmentHandler)
	route("DELETE "+s+"/{first}/{second}", api.deleteTwoSegmentHandler)
	route("PATCH "+s+"/{issueId}/comments/{commentId}", api.updateCommentHandler)
	route("DELETE "+s+"/{issueId}/comments/{commentId}", api.deleteCommentHandler)
	route("POST "+s+"/{issueId}/comments/{commentId}/agent-reply/retry", api.retryAgentReplyHandler)
	route("GET "+s+"/{issueId}/relationships", api.listRelationshipsHandler)
	route("POST "+s+"/{issueId}/relationships", api.createRelationshipHandler)
	route("DELETE "+s+"/{issueId}/relationships/{relationshipId}", api.deleteRelationshipHandler)
}

func (api *issueSheetAPI) actor(ctx context.Context, claims AuthClaims, slug string) (issueSheetActor, error) {
	// The shared check, which also refuses a vendor (vendor-access.go).
	resolved, err := resolveOrganizationActor(ctx, api.pool, api.membership, claims, slug)
	if err != nil {
		return issueSheetActor{}, mapOrganizationAccessError(err, issueSheetFailure)
	}
	return issueSheetActor{userID: resolved.UserID, organizationID: resolved.OrganizationID, organizationSlug: slug, role: resolved.Role}, nil
}

func localAutumnFeaturesEnabled() bool {
	return strings.EqualFold(strings.TrimSpace(os.Getenv("LOCAL_AUTUMN_FEATURES_ENABLED")), "true")
}

func (api *issueSheetAPI) queriesBoardEnabled(ctx context.Context, organizationID string) bool {
	if localAutumnFeaturesEnabled() {
		return true
	}
	if api.autumn == nil {
		return false
	}
	return api.autumn.BooleanFeatureEnabled(ctx, organizationID, autumn.QueriesBoard)
}

func (api *issueSheetAPI) handle(fn func(*http.Request, issueSheetActor, issueSheetProject) (any, int, error)) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if denyBrowserMutation(r) {
			writeIssueSheetError(w, r, "origin_guard", issueSheetFailure(403, "forbidden", "Cross-origin request denied"))
			return
		}
		if api.pool == nil {
			writeIssueSheetError(w, r, "availability", issueSheetFailure(503, "issue_sheet_unavailable", "Issue sheet service unavailable"))
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), issueSheetRequestTimeout)
		defer cancel()
		r = r.WithContext(ctx)
		claims, ok := ctx.Value(authContextKey{}).(AuthClaims)
		if !ok {
			writeIssueSheetError(w, r, "auth", issueSheetFailure(401, "unauthorized", "Authentication required"))
			return
		}
		actor, err := api.actor(ctx, claims, r.PathValue("organizationSlug"))
		if err != nil {
			writeIssueSheetError(w, r, "resolve_actor", err)
			return
		}
		if !actor.canRead() {
			writeIssueSheetError(w, r, "authorize", issueSheetFailure(403, "forbidden", "Forbidden"))
			return
		}
		if !api.queriesBoardEnabled(ctx, actor.organizationID) {
			writeIssueSheetError(w, r, "autumn", issueSheetFailure(403, "feature_unavailable", "Queries is not included in your current plan."))
			return
		}

		project, err := api.readableProject(ctx, actor, strings.TrimSpace(r.PathValue("projectId")))
		if err != nil {
			writeIssueSheetError(w, r, "resolve_project", err)
			return
		}

		r.Body = http.MaxBytesReader(w, r.Body, issueSheetBodyLimit)
		value, status, err := fn(r, actor, project)
		if errors.Is(err, errIssueSheetUnmatched) {
			http.NotFound(w, r)
			return
		}
		if err != nil {
			writeIssueSheetError(w, r, "handle", err)
			return
		}
		if status == http.StatusNoContent {
			w.WriteHeader(status)
			return
		}
		issueSheetJSON(r.Context(), w, status, value)
	})
}

func readIssueSheetBody(r *http.Request, dest any) error {
	decoder := json.NewDecoder(r.Body)
	if err := decoder.Decode(dest); err != nil {
		return issueSheetFailure(400, "invalid_issue_sheet_payload", "Invalid issue sheet payload")
	}
	var trailing any
	if err := decoder.Decode(&trailing); err != io.EOF {
		return issueSheetFailure(400, "invalid_issue_sheet_payload", "Invalid issue sheet payload")
	}
	return nil
}

// Matches TS isLegacyIssueUuid (UUID versions 1–8, RFC variant).
var legacyIssueUUIDPattern = regexp.MustCompile(`(?i)^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`)

func isLegacyIssueUUID(issueID string) bool {
	return legacyIssueUUIDPattern.MatchString(issueID)
}

func issueIDMatchSQL(issueID string, argIndex int) (string, any) {
	if isLegacyIssueUUID(issueID) {
		return "id = $" + strconv.Itoa(argIndex), issueID
	}
	return "identifier = $" + strconv.Itoa(argIndex), issueID
}
