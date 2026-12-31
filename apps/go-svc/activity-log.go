package main

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/url"
	"slices"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/activitylog"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/operations"
	"github.com/workos/workos-go/v11"
)

const activityLogRequestTimeout = 30 * time.Second

var implementedActivityEventTypes = []string{
	"member_invited",
	"member_invite_resent",
	"member_invite_revoked",
	"member_joined",
	"member_role_changed",
	"member_removed",
	"member_left",
	"workspace_updated",
	"workspace_archived",
	"activity_log_exported",
	"personal_access_token_created",
	"personal_access_token_revoked",
	"organization_api_key_created",
	"organization_api_key_revoked",
	"integration_connected",
	"integration_disconnected",
	"integration_credential_revealed",
	"integration_credential_rotated",
	"project_created",
	"project_deleted",
	"project_settings_changed",
	"project_strings_updated",
	"glossary_created",
	"glossary_deleted",
	"glossary_imported",
	"glossary_exported",
	"glossary_project_attached",
	"glossary_project_detached",
	"translation_memory_created",
	"translation_memory_deleted",
	"translation_memory_imported",
	"translation_memory_exported",
	"translation_memory_entries_deleted",
	"translation_memory_project_attached",
	"translation_memory_project_detached",
	"translation_memory_promoted",
	"translation_memory_action_rejected",
	"dictionary_created",
	"dictionary_deleted",
	"dictionary_imported",
	"dictionary_project_attached",
	"dictionary_words_added",
	"dictionary_words_removed",
	"dictionary_words_moved",
	"dictionary_word_match_case_changed",
	"dictionary_updated",
	"dictionary_status_changed",
	"linked_domain_created",
	"linked_domain_verified",
	"linked_domain_cancelled",
	"linked_domain_markets_changed",
	"job_created",
	"job_cancelled",
	"job_deleted",
	"job_failed",
	"job_updated",
	"job_retried",
	"job_completed",
	"job_opened",
	"job_reopened",
	"job_claimed",
	"job_released",
	"job_accepted",
	"job_declined",
	"job_reference_file_opened",
	"automation_created",
	"automation_deleted",
	"automation_run_started",
	"automation_enabled",
	"automation_disabled",
	"visual_workflow_created",
	"visual_workflow_deleted",
	"visual_workflow_published",
	"visual_workflow_enabled",
	"visual_workflow_disabled",
	"visual_workflow_run_started",
	"visual_workflow_approval_requested",
	"visual_workflow_approval_decided",
	"query_created",
	"query_deleted",
	"query_imported",
	"file_uploaded",
	"file_translations_imported",
	"string_segment_translation_updated",
	"string_segment_approved",
	"string_segment_status_changed",
	"string_segment_hidden",
	"string_segment_unhidden",
	"string_segment_source_approved",
	"string_segment_source_review_requested",
	"string_segment_locked",
	"string_segment_unlocked",
	"string_segment_commented",
	"string_segment_comments_deleted",
	"string_segment_qa_finding_ignored",
	"string_segment_qa_finding_reopened",
	"string_segment_qa_error_marked",
	"string_segment_qa_error_removed",
	"string_segment_qa_finding_reclassified",
	"webhook_endpoint_created",
	"webhook_endpoint_updated",
	"webhook_endpoint_deleted",
	"webhook_endpoint_secret_rotated",
	"notification_email_updated",
	"cdn_destination_created",
	"cdn_destination_updated",
	"cdn_destination_deleted",
	"ota_distribution_created",
	"ota_distribution_updated",
	"ota_distribution_released",
	"ota_distribution_rotated",
	"ota_distribution_moved",
	"ota_distribution_revoked",
	"hyperlab_experiment_created",
	"hyperlab_experiment_updated",
	"hyperlab_experiment_status_changed",
	"hyperlab_experiment_deleted",
	"tms_agent_automation_updated",
	"tms_agent_automation_removed",
	"team_created",
	"team_updated",
	"team_deleted",
	"team_member_added",
	"team_member_removed",
	"project_access_granted",
	"project_access_updated",
	"project_access_revoked",
	"dictionary_project_detached",
	"guideline_document_uploaded",
	"guideline_document_updated",
	"guideline_document_deleted",
	"guideline_document_linked",
	"guideline_document_unlinked",
	"guideline_document_source_changed",
	"guideline_document_source_failed",
	"guideline_document_project_attached",
	"guideline_document_project_detached",
	"project_branch_created",
	"project_branch_updated",
	"project_branch_deleted",
	"project_branch_merged",
	"project_branch_synced",
	"translations_reverted",
	"project_template_created",
	"project_template_updated",
	"project_template_deleted",
	"linked_domain_project_changed",
}

var activityLogRanges = map[string]struct{}{
	"24h": {},
	"7d":  {},
	"30d": {},
	"all": {},
}

type activityLogAPI struct {
	pool       dictionaryPool
	membership func(context.Context, string) (*workos.UserOrganizationMembership, error)
	// history says how far back the workspace's plan shows. Nil shows everything.
	history *activityLogHistory
	// exports needs all three: who may export, the queue of the worker that writes the file, and
	// where the file is.
	exportAllowed func(ctx context.Context, organizationID string) (bool, error)
	operations    operations.Publisher
	objects       *objectstore.Registry
}

type activityLogActor struct {
	userID, organizationID, organizationSlug, role string
}

func (a activityLogActor) canReadActivityLogs() bool {
	return a.role == "admin" || a.role == "localization_manager"
}

type activityLogError struct {
	status        int
	code, message string
}

func (e *activityLogError) Error() string { return e.code }

func activityLogFailure(status int, code, message string) error {
	return &activityLogError{status, code, message}
}

func activityLogJSON(ctx context.Context, w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if value == nil {
		return
	}
	if err := json.NewEncoder(w).Encode(value); err != nil {
		slog.WarnContext(ctx, "activity_log_response_write_failed")
	}
}

func writeActivityLogError(w http.ResponseWriter, r *http.Request, phase string, err error) {
	var failure *activityLogError
	if !errors.As(err, &failure) {
		logRequestFailure(r, "activity_log_request_failed", phase, err)
		failure = &activityLogError{500, "internal_error", "Internal server error"}
	} else {
		logRequestFailure(r, "activity_log_request_failed", phase, err, "status", failure.status, "code", failure.code)
	}
	activityLogJSON(r.Context(), w, failure.status, map[string]string{"error": failure.code, "message": failure.message})
}

func formatActivityLogTime(t time.Time) string {
	return t.UTC().Format("2006-01-02T15:04:05.000Z")
}

func (api *activityLogAPI) register(mux *http.ServeMux, verifier SessionVerifier) {
	registerAuthenticated(mux, verifier, "GET "+orgRoutePrefix+"/activity-logs", http.HandlerFunc(api.serveHTTP))
	exports := orgRoutePrefix + "/activity-logs/exports"
	registerAuthenticated(mux, verifier, "GET "+exports, api.exportRoute(api.listExports))
	registerAuthenticated(mux, verifier, "POST "+exports, api.exportRoute(api.startExport))
	registerAuthenticated(mux, verifier, "GET "+exports+"/{exportId}/download", api.exportRoute(api.downloadExport))
}

func (api *activityLogAPI) actor(ctx context.Context, claims AuthClaims, slug string) (activityLogActor, error) {
	// The shared check, which also refuses a vendor (vendor-access.go).
	resolved, err := resolveOrganizationActor(ctx, api.pool, api.membership, claims, slug)
	if err != nil {
		return activityLogActor{}, mapOrganizationAccessError(err, activityLogFailure)
	}
	return activityLogActor{userID: resolved.UserID, organizationID: resolved.OrganizationID, organizationSlug: slug, role: resolved.Role}, nil
}

func (api *activityLogAPI) serveHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if api.pool == nil {
		writeActivityLogError(w, r, "availability", activityLogFailure(503, "activity_log_unavailable", "Activity log is unavailable"))
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), activityLogRequestTimeout)
	defer cancel()
	r = r.WithContext(ctx)
	claims, ok := ctx.Value(authContextKey{}).(AuthClaims)
	if !ok {
		writeActivityLogError(w, r, "auth", activityLogFailure(401, "unauthorized", "Unauthorized"))
		return
	}
	actor, err := api.actor(ctx, claims, r.PathValue("organizationSlug"))
	if err != nil {
		writeActivityLogError(w, r, "resolve_actor", err)
		return
	}
	if !actor.canReadActivityLogs() {
		writeActivityLogError(w, r, "capability", activityLogFailure(403, "activity_logs_read_forbidden", "Activity logs are restricted to workspace operators"))
		return
	}
	query, err := parseActivityLogQuery(r.URL.Query())
	if err != nil {
		writeActivityLogError(w, r, "query", err)
		return
	}
	value, status, err := api.listEvents(ctx, actor, query)
	if err != nil {
		writeActivityLogError(w, r, "handle", err)
		return
	}
	activityLogJSON(ctx, w, status, value)
}

type activityLogActorFilter struct {
	kind         string // system | agent | api_key | user
	credentialID string
	userID       string
}

// activityEventsNeedingNewerClients break the activity log page of a web app from before they
// existed. The rest of go-svc can be deployed before the web app, so the list leaves them out unless
// the client says, with newEventTypes=true, that it can show an event type it has no words for.
var activityEventsNeedingNewerClients = []string{"job_reference_file_opened", "activity_log_exported"}

type activityLogQuery struct {
	actor      *activityLogActorFilter
	cursor     string
	eventTypes []string
	limit      int
	// newEventTypes is set by a client that can show event types it has no words for.
	newEventTypes bool
	rangeKey      string
	// target, when set, keeps events about one resource: those that target it,
	// and its <kind>_project_* events, which target the project and name the
	// resource in payload.resourceId.
	target *activityLogTargetFilter
}

type activityLogTargetFilter struct {
	kind, id string
}

type activityLogActorView struct {
	CredentialID   *string `json:"credentialId"`
	CredentialName *string `json:"credentialName"`
	DisplayName    string  `json:"displayName"`
	KeyPrefix      *string `json:"keyPrefix"`
	Kind           string  `json:"kind"`
	UserID         *string `json:"userId"`
}

type activityLogTargetView struct {
	DisplayName *string `json:"displayName"`
	Href        *string `json:"href"`
	ID          string  `json:"id"`
	Kind        string  `json:"kind"`
}

type activityLogListItem struct {
	Actor     activityLogActorView  `json:"actor"`
	CreatedAt string                `json:"createdAt"`
	EventType string                `json:"eventType"`
	ID        string                `json:"id"`
	Payload   map[string]any        `json:"payload"`
	Target    activityLogTargetView `json:"target"`
}

type activityLogListResult struct {
	ActivityLogs []activityLogListItem  `json:"activityLogs"`
	Actors       []activityLogActorView `json:"actors"`
	NextCursor   *string                `json:"nextCursor"`
	// HistoryDays is how many days back the plan shows. Null when it shows everything.
	HistoryDays *int `json:"historyDays"`
	// OlderHidden says that older entries match, which the plan doesn't show.
	OlderHidden bool `json:"olderHidden"`
}

func parseActivityLogQuery(values url.Values) (activityLogQuery, error) {
	query := activityLogQuery{
		eventTypes: []string{},
		limit:      50,
		rangeKey:   "all",
	}

	if raw := strings.TrimSpace(values.Get("actor")); raw != "" {
		if len(raw) > 160 {
			return query, activityLogFailure(400, "invalid_activity_log_query", "Activity log query is invalid")
		}
		switch {
		case raw == "system" || raw == "agent" || raw == "api_key":
			query.actor = &activityLogActorFilter{kind: raw}
		case strings.HasPrefix(raw, "user:"):
			userID := strings.TrimPrefix(raw, "user:")
			if uuid.Validate(userID) != nil {
				return query, activityLogFailure(400, "invalid_activity_log_query", "Activity log query is invalid")
			}
			query.actor = &activityLogActorFilter{kind: "user", userID: userID}
		case strings.HasPrefix(raw, "api_key:"):
			credentialID := strings.TrimPrefix(raw, "api_key:")
			if uuid.Validate(credentialID) != nil {
				return query, activityLogFailure(400, "invalid_activity_log_query", "Activity log query is invalid")
			}
			query.actor = &activityLogActorFilter{kind: "api_key", credentialID: credentialID}
		default:
			return query, activityLogFailure(400, "invalid_activity_log_query", "Activity log query is invalid")
		}
	}

	if raw := strings.TrimSpace(values.Get("cursor")); raw != "" {
		if len(raw) > 2048 {
			return query, activityLogFailure(400, "invalid_activity_log_query", "Activity log query is invalid")
		}
		query.cursor = raw
	}

	for _, raw := range values["eventTypes"] {
		eventType := strings.TrimSpace(raw)
		if eventType == "" {
			continue
		}
		if !activitylog.IsImplementedEventType(eventType) {
			return query, activityLogFailure(400, "invalid_activity_log_query", "Activity log query is invalid")
		}
		query.eventTypes = append(query.eventTypes, eventType)
	}

	if raw := strings.TrimSpace(values.Get("limit")); raw != "" {
		limit, err := strconv.Atoi(raw)
		if err != nil || limit < 1 || limit > 100 {
			return query, activityLogFailure(400, "invalid_activity_log_query", "Activity log query is invalid")
		}
		query.limit = limit
	}
	query.newEventTypes = values.Get("newEventTypes") == "true"

	if raw := strings.TrimSpace(values.Get("range")); raw != "" {
		if _, ok := activityLogRanges[raw]; !ok {
			return query, activityLogFailure(400, "invalid_activity_log_query", "Activity log query is invalid")
		}
		query.rangeKey = raw
	}

	targetKind := strings.TrimSpace(values.Get("targetKind"))
	targetID := strings.TrimSpace(values.Get("targetId"))
	if targetKind != "" || targetID != "" {
		if targetKind == "" || targetID == "" || len(targetID) > 128 || !activitylog.IsTargetKind(targetKind) {
			return query, activityLogFailure(400, "invalid_activity_log_query", "Activity log query is invalid")
		}
		query.target = &activityLogTargetFilter{kind: targetKind, id: targetID}
	}

	return query, nil
}

type activityLogUserActorPayload struct {
	Kind   string `json:"kind"`
	UserID string `json:"userId"`
}

type activityLogAPIKeyActorPayload struct {
	CredentialID string `json:"credentialId"`
	Kind         string `json:"kind"`
}

func activityLogFilterFingerprint(query activityLogQuery) (string, error) {
	// BOLT OPTIMIZATION: Avoid unnecessary slice allocations when eventTypes is already sorted,
	// and replace map[string]string with a typed struct to avoid map heap allocations during json.Marshal.
	// Keep a zero-length filter as nil so json.Marshal emits "eventTypes":null and matches
	// cursors issued before the sorted-slice fast path.
	var eventTypes []string
	if len(query.eventTypes) == 0 {
		eventTypes = nil
	} else if len(query.eventTypes) > 1 && !slices.IsSorted(query.eventTypes) {
		eventTypes = slices.Clone(query.eventTypes)
		slices.Sort(eventTypes)
	} else {
		eventTypes = query.eventTypes
	}

	var targetKind, targetID string
	if query.target != nil {
		targetKind, targetID = query.target.kind, query.target.id
	}

	var actor any
	if query.actor != nil {
		switch {
		case query.actor.kind == "user":
			actor = activityLogUserActorPayload{Kind: "user", UserID: query.actor.userID}
		case query.actor.kind == "api_key" && query.actor.credentialID != "":
			actor = activityLogAPIKeyActorPayload{CredentialID: query.actor.credentialID, Kind: "api_key"}
		default:
			actor = query.actor.kind
		}
	}

	payload, err := json.Marshal(struct {
		Actor      any      `json:"actor"`
		EventTypes []string `json:"eventTypes"`
		ProjectID  any      `json:"projectId"`
		Range      string   `json:"range"`
		SourcePath any      `json:"sourcePath"`
		// Omitted when unset so cursors issued before the target filter still match.
		TargetKind string `json:"targetKind,omitempty"`
		TargetID   string `json:"targetId,omitempty"`
	}{
		Actor:      actor,
		EventTypes: eventTypes,
		ProjectID:  nil,
		Range:      query.rangeKey,
		SourcePath: nil,
		TargetKind: targetKind,
		TargetID:   targetID,
	})
	if err != nil {
		return "", err
	}
	sum := sha256.Sum256(payload)
	return hex.EncodeToString(sum[:]), nil
}

type activityLogCursor struct {
	createdAt time.Time
	id        string
}

func encodeActivityLogCursor(cursor activityLogCursor, fingerprint string) string {
	payload, err := json.Marshal(struct {
		CreatedAt         string `json:"createdAt"`
		FilterFingerprint string `json:"filterFingerprint"`
		ID                string `json:"id"`
	}{
		// Microseconds, as Postgres stores them: rounding to milliseconds would skip the
		// events between the rounded time and the last row's own.
		CreatedAt:         cursor.createdAt.UTC().Format(time.RFC3339Nano),
		FilterFingerprint: fingerprint,
		ID:                cursor.id,
	})
	if err != nil {
		return ""
	}
	return base64.RawURLEncoding.EncodeToString(payload)
}

func decodeActivityLogCursor(raw, fingerprint string) (activityLogCursor, error) {
	decoded, err := base64.RawURLEncoding.DecodeString(raw)
	if err != nil {
		return activityLogCursor{}, activityLogFailure(400, "invalid_activity_log_cursor", "Activity log cursor is invalid")
	}
	var payload struct {
		CreatedAt         string `json:"createdAt"`
		FilterFingerprint string `json:"filterFingerprint"`
		ID                string `json:"id"`
	}
	if err := json.Unmarshal(decoded, &payload); err != nil {
		return activityLogCursor{}, activityLogFailure(400, "invalid_activity_log_cursor", "Activity log cursor is invalid")
	}
	createdAt, err := time.Parse(time.RFC3339Nano, payload.CreatedAt)
	if err != nil {
		createdAt, err = time.Parse(time.RFC3339, payload.CreatedAt)
	}
	if err != nil || uuid.Validate(payload.ID) != nil || payload.FilterFingerprint != fingerprint {
		return activityLogCursor{}, activityLogFailure(400, "invalid_activity_log_cursor", "Activity log cursor is invalid")
	}
	return activityLogCursor{createdAt: createdAt, id: payload.ID}, nil
}

func activityLogActorDisplayName(kind string, firstName, lastName, email *string) string {
	return activityLogActorDisplayNameWithCredential(kind, firstName, lastName, email, nil)
}

func activityLogActorDisplayNameWithCredential(kind string, firstName, lastName, email *string, credential *activityLogCredentialView) string {
	switch kind {
	case "system":
		return "System"
	case "agent":
		return "Agent"
	case "api_key":
		if person := activityLogPersonName(firstName, lastName, email); person != activityLogDeletedUserName {
			return person
		}
		if credential != nil && credential.name != "" {
			return credential.name
		}
		return "API credential"
	default:
		return activityLogPersonName(firstName, lastName, email)
	}
}

type activityLogCredentialView struct {
	id        string
	name      string
	keyPrefix string
}

func activityLogActorViewFromRow(
	kind string,
	userID, credentialID, firstName, lastName, email *string,
	credential *activityLogCredentialView,
) activityLogActorView {
	view := activityLogActorView{
		CredentialID: credentialID,
		DisplayName:  activityLogActorDisplayNameWithCredential(kind, firstName, lastName, email, credential),
		Kind:         kind,
		UserID:       userID,
	}
	if credential != nil {
		if credential.name != "" {
			view.CredentialName = new(credential.name)
		}
		if credential.keyPrefix != "" {
			view.KeyPrefix = new(credential.keyPrefix)
		}
	}
	return view
}

func uniqueActivityLogCredentialIDs(ids []*string) []string {
	out := make([]string, 0, len(ids))
	seen := map[string]struct{}{}
	for _, raw := range ids {
		if raw == nil {
			continue
		}
		id := strings.TrimSpace(*raw)
		if uuid.Validate(id) != nil {
			continue
		}
		if _, ok := seen[id]; ok {
			continue
		}
		seen[id] = struct{}{}
		out = append(out, id)
	}
	return out
}

func loadActivityLogCredentialViews(ctx context.Context, pool dictionaryPool, organizationID string, credentialIDs []string) (map[string]activityLogCredentialView, error) {
	views := map[string]activityLogCredentialView{}
	if len(credentialIDs) == 0 {
		return views, nil
	}
	rows, err := pool.Query(ctx, `
        select id::text, name, key_prefix
        from organization_api_keys
        where organization_id = $1 and id = any($2::uuid[])`, organizationID, credentialIDs)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var view activityLogCredentialView
		if err := rows.Scan(&view.id, &view.name, &view.keyPrefix); err != nil {
			return nil, err
		}
		views[view.id] = view
	}
	return views, rows.Err()
}

// activityLogDeletedUserName stands for a person whose user row is gone.
const activityLogDeletedUserName = "Deleted user"

// activityLogPersonName is a person's name, or their email address when they have none. Every user
// row has an email, so pass the row's: without one the person counts as deleted.
func activityLogPersonName(firstName, lastName, email *string) string {
	// BOLT OPTIMIZATION: Direct string checking and concatenation avoids slice allocation (make([]string, 0, 2))
	// and strings.Join overhead on activity log display name formatting.
	var f, l string
	if firstName != nil {
		f = strings.TrimSpace(*firstName)
	}
	if lastName != nil {
		l = strings.TrimSpace(*lastName)
	}
	if f != "" && l != "" {
		return f + " " + l
	}
	if f != "" {
		return f
	}
	if l != "" {
		return l
	}
	if email != nil {
		if e := strings.TrimSpace(*email); e != "" {
			return e
		}
	}
	return activityLogDeletedUserName
}

func (api *activityLogAPI) listEvents(ctx context.Context, actor activityLogActor, query activityLogQuery) (any, int, error) {
	fingerprint, err := activityLogFilterFingerprint(query)
	if err != nil {
		return nil, 0, err
	}

	var cursor *activityLogCursor
	if query.cursor != "" {
		decoded, err := decodeActivityLogCursor(query.cursor, fingerprint)
		if err != nil {
			return nil, 0, err
		}
		cursor = &decoded
	}

	eventTypes := query.eventTypes
	if len(eventTypes) == 0 {
		eventTypes = implementedActivityEventTypes
		if !query.newEventTypes {
			eventTypes = slices.DeleteFunc(slices.Clone(eventTypes), func(eventType string) bool {
				return slices.Contains(activityEventsNeedingNewerClients, eventType)
			})
		}
	}

	window := api.history.window(ctx, actor.organizationID)

	args := []any{actor.organizationID, eventTypes}
	conditions := []string{
		"e.organization_id = $1",
		"e.event_type = any($2::text[])",
	}
	argN := 3

	switch query.rangeKey {
	case "24h":
		conditions = append(conditions, "e.created_at > clock_timestamp() - interval '24 hours'")
	case "7d":
		conditions = append(conditions, "e.created_at > clock_timestamp() - interval '7 days'")
	case "30d":
		conditions = append(conditions, "e.created_at > clock_timestamp() - interval '30 days'")
	}

	if query.actor != nil {
		if query.actor.kind == "user" {
			conditions = append(conditions, "e.actor_user_id = $"+strconv.Itoa(argN))
			args = append(args, query.actor.userID)
			argN++
		} else if query.actor.kind == "api_key" && query.actor.credentialID != "" {
			conditions = append(conditions, "e.actor_kind = 'api_key'", "e.actor_credential_id = $"+strconv.Itoa(argN))
			args = append(args, query.actor.credentialID)
			argN++
		} else {
			conditions = append(conditions, "e.actor_kind = $"+strconv.Itoa(argN))
			args = append(args, query.actor.kind)
			argN++
		}
	}

	if query.target != nil {
		kindParam, idParam := "$"+strconv.Itoa(argN), "$"+strconv.Itoa(argN+1)
		conditions = append(conditions, "((e.target_kind = "+kindParam+" and e.target_id = "+idParam+") or (e.target_kind = 'project' and e.event_type like "+kindParam+" || '\\_project\\_%' and e.payload->>'resourceId' = "+idParam+"))")
		args = append(args, query.target.kind, query.target.id)
		argN += 2
	}

	if cursor != nil {
		conditions = append(conditions,
			"(e.created_at < $"+strconv.Itoa(argN)+" or (e.created_at = $"+strconv.Itoa(argN)+" and e.id < $"+strconv.Itoa(argN+1)+"::uuid))")
		args = append(args, cursor.createdAt, cursor.id)
		argN += 2
	}

	args = append(args, query.limit+1)
	limitParam := argN

	rows, err := api.pool.Query(ctx, `
        select e.actor_credential_id, e.actor_kind, e.actor_user_id, e.created_at, e.event_type, e.id,
               e.payload, e.target_id, e.target_kind, u.first_name, u.last_name, u.email
        from organization_activity_events e
        left join users u on u.id = e.actor_user_id
        where `+strings.Join(conditions, " and ")+`
        order by e.created_at desc, e.id desc
        limit $`+strconv.Itoa(limitParam), args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	type eventRow struct {
		actorCredentialID *string
		actorKind         string
		actorUserID       *string
		createdAt         time.Time
		eventType         string
		id                string
		payload           map[string]any
		targetID          string
		targetKind        string
		userFirstName     *string
		userLastName      *string
		userEmail         *string
	}
	events := make([]eventRow, 0)
	olderHidden := false
	for rows.Next() {
		var row eventRow
		var payloadRaw []byte
		if err := rows.Scan(
			&row.actorCredentialID,
			&row.actorKind,
			&row.actorUserID,
			&row.createdAt,
			&row.eventType,
			&row.id,
			&payloadRaw,
			&row.targetID,
			&row.targetKind,
			&row.userFirstName,
			&row.userLastName,
			&row.userEmail,
		); err != nil {
			return nil, 0, err
		}
		// Newest first, so everything from here on is older than the plan shows.
		if olderHidden = window.hides(row.createdAt); olderHidden {
			break
		}
		row.payload = map[string]any{}
		if len(payloadRaw) > 0 && string(payloadRaw) != "null" {
			_ = json.Unmarshal(payloadRaw, &row.payload)
		}
		events = append(events, row)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	rows.Close()

	actors, err := api.listActors(ctx, actor.organizationID, window.since)
	if err != nil {
		return nil, 0, err
	}

	hasNext := len(events) > query.limit
	page := events
	if hasNext {
		page = events[:query.limit]
	}

	targetInputs := make([]activityLogTargetInput, 0, len(page))
	credentialIDPtrs := make([]*string, 0, len(page))
	for _, row := range page {
		targetInputs = append(targetInputs, activityLogTargetInput{
			targetID:   row.targetID,
			targetKind: row.targetKind,
			payload:    row.payload,
		})
		credentialIDPtrs = append(credentialIDPtrs, row.actorCredentialID)
	}
	credentialIDs := uniqueActivityLogCredentialIDs(credentialIDPtrs)
	targets, err := loadActivityLogTargetViews(ctx, api.pool, actor.organizationID, actor.organizationSlug, targetInputs)
	if err != nil {
		return nil, 0, err
	}
	credentials, err := loadActivityLogCredentialViews(ctx, api.pool, actor.organizationID, credentialIDs)
	if err != nil {
		return nil, 0, err
	}

	activityLogs := make([]activityLogListItem, 0, len(page))
	for _, row := range page {
		key := activityLogTargetKey(row.targetKind, row.targetID)
		target, ok := targets[key]
		if !ok {
			target = activityLogTargetView{ID: row.targetID, Kind: row.targetKind}
		}
		var credential *activityLogCredentialView
		if row.actorCredentialID != nil {
			if view, found := credentials[*row.actorCredentialID]; found {
				credential = &view
			}
		}
		activityLogs = append(activityLogs, activityLogListItem{
			Actor:     activityLogActorViewFromRow(row.actorKind, row.actorUserID, row.actorCredentialID, row.userFirstName, row.userLastName, row.userEmail, credential),
			CreatedAt: formatActivityLogTime(row.createdAt),
			EventType: row.eventType,
			ID:        row.id,
			Payload:   row.payload,
			Target:    target,
		})
	}

	var nextCursor *string
	if hasNext && len(page) > 0 {
		last := page[len(page)-1]
		encoded := encodeActivityLogCursor(activityLogCursor{createdAt: last.createdAt, id: last.id}, fingerprint)
		nextCursor = &encoded
	}

	return activityLogListResult{
		ActivityLogs: activityLogs,
		Actors:       actors,
		NextCursor:   nextCursor,
		HistoryDays:  window.days,
		OlderHidden:  olderHidden,
	}, 200, nil
}

// listActors returns who did something since the given moment, or ever when it is nil.
func (api *activityLogAPI) listActors(ctx context.Context, organizationID string, since *time.Time) ([]activityLogActorView, error) {
	userRows, err := api.pool.Query(ctx, `
        select distinct e.actor_user_id, u.first_name, u.last_name, u.email
        from organization_activity_events e
        inner join users u on u.id = e.actor_user_id
        where e.organization_id = $1 and e.actor_user_id is not null
            and ($2::timestamptz is null or e.created_at >= $2)`, organizationID, since)
	if err != nil {
		return nil, err
	}
	defer userRows.Close()

	actors := make([]activityLogActorView, 0)
	for userRows.Next() {
		var userID string
		var firstName, lastName, email *string
		if err := userRows.Scan(&userID, &firstName, &lastName, &email); err != nil {
			return nil, err
		}
		id := userID
		actors = append(actors, activityLogActorView{
			CredentialID: nil,
			DisplayName:  activityLogPersonName(firstName, lastName, email),
			Kind:         "user",
			UserID:       &id,
		})
	}
	if err := userRows.Err(); err != nil {
		return nil, err
	}

	keyRows, err := api.pool.Query(ctx, `
        select distinct e.actor_credential_id
        from organization_activity_events e
        where e.organization_id = $1 and e.actor_kind = 'api_key' and e.actor_credential_id is not null
            and ($2::timestamptz is null or e.created_at >= $2)`, organizationID, since)
	if err != nil {
		return nil, err
	}
	credentialIDPtrs := make([]*string, 0)
	for keyRows.Next() {
		var credentialID string
		if err := keyRows.Scan(&credentialID); err != nil {
			keyRows.Close()
			return nil, err
		}
		id := credentialID
		credentialIDPtrs = append(credentialIDPtrs, &id)
	}
	credentialIDs := uniqueActivityLogCredentialIDs(credentialIDPtrs)
	if err := keyRows.Err(); err != nil {
		keyRows.Close()
		return nil, err
	}
	keyRows.Close()

	credentials, err := loadActivityLogCredentialViews(ctx, api.pool, organizationID, credentialIDs)
	if err != nil {
		return nil, err
	}
	for _, credentialID := range credentialIDs {
		id := credentialID
		displayName := "API credential"
		view := activityLogActorView{
			CredentialID: &id,
			DisplayName:  displayName,
			Kind:         "api_key",
			UserID:       nil,
		}
		if credential, ok := credentials[credentialID]; ok {
			if credential.name != "" {
				view.DisplayName = credential.name
				view.CredentialName = new(credential.name)
			}
			if credential.keyPrefix != "" {
				view.KeyPrefix = new(credential.keyPrefix)
			}
		}
		actors = append(actors, view)
	}

	sort.Slice(actors, func(i, j int) bool {
		if actors[i].Kind != actors[j].Kind {
			return actors[i].Kind < actors[j].Kind
		}
		return actors[i].DisplayName < actors[j].DisplayName
	})
	return actors, nil
}
