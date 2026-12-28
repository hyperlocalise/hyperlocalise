package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

const (
	notificationsRequestTimeout = 30 * time.Second
	notificationsBodyLimit      = 64 << 10
)

type notificationsAPI struct {
	pool       dictionaryPool
	membership organizationMembershipLookup
}

type notificationsActor struct {
	userID, organizationID, role string
	// vendor is set for a person in a vendor team. They see only notifications about tasks they
	// own or may claim (vendor-access.go), never project or query notifications.
	vendor bool
}

// notificationAccessSQL limits issue_notifications (aliased n, joined to projects as p) to what
// the person may read: notifications on projects they can open, through their team or a grant, and notifications about
// tasks they own whatever the project's team, or may claim, and workflow approvals they may decide.
// A vendor gets only the two about tasks. That a task
// can be claimed is shown while it can: it goes once someone else has the task. The arguments are
// the positions of the org-wide flag, the person's user id and the organization id.
func notificationAccessSQL(vendor bool, orgWideParam, userParam, orgParam int) string {
	// Reading every project does not open an approval request: it is for its reviewers only.
	project := "(n.approval_request_id is null and " + formatProjectReadAccessSQL(orgWideParam, userParam, orgParam) + ")"
	ownedTask := fmt.Sprintf(`(n.job_id is not null and exists (
            select 1 from jobs oj
            where oj.id = n.job_id and oj.organization_id = $%d and oj.owner_user_id = $%d
        ))`, orgParam, userParam)
	claimableTask := fmt.Sprintf(`(n.type = 'job_available' and exists (
            select 1 from jobs j where j.id = n.job_id and %s
        ))`, availableTaskSQL(orgParam, userParam))
	if vendor {
		// Keep the project clause so every argument is still referenced, but never let it match.
		return fmt.Sprintf("((false and %s) or %s or %s)", project, ownedTask, claimableTask)
	}
	glossary := fmt.Sprintf(`(n.glossary_id is not null and exists (
            select 1 from glossaries ng where ng.id = n.glossary_id and %s
        ))`, glossaryAccessPredicate("ng", orgParam, userParam, orgWideParam))
	approval := fmt.Sprintf(`(n.approval_request_id is not null and exists (
            select 1 from visual_workflow_approval_requests na
            where na.id = n.approval_request_id and na.organization_id = $%d and %s
        ))`, orgParam, approvalReviewerSQL("na", userParam, orgParam))
	return fmt.Sprintf("(%s or %s or %s or %s or %s)", project, ownedTask, claimableTask, glossary, approval)
}

// approvalReviewerSQL is true when the person may decide the approval request: they are its
// reviewer, by either of their ids, or in the reviewing team. The web app applies the same rule in
// `listReviewerUserIds` (`src/lib/visual-workflows/human-approval-notifications.ts`).
func approvalReviewerSQL(alias string, userParam, orgParam int) string {
	return fmt.Sprintf(`(
            (
                %[1]s.reviewer_type = 'user'
                and (
                    %[1]s.reviewer_id = $%[2]d::text
                    or %[1]s.reviewer_id = (
                        select u.workos_user_id from users u where u.id = $%[2]d
                    )
                )
            )
            or (
                %[1]s.reviewer_type = 'team'
                and exists (
                    select 1 from team_memberships tm
                    join teams t on t.id = tm.team_id
                    where tm.team_id::text = %[1]s.reviewer_id
                        and tm.user_id = $%[2]d and t.organization_id = $%[3]d
                )
            )
        )`, alias, userParam, orgParam)
}

func (a notificationsActor) canReadAllTeams() bool {
	return a.role == "admin" || a.role == "localization_manager"
}

type notificationsError struct {
	status        int
	code, message string
}

func (e *notificationsError) Error() string { return e.code }

func notificationsFailure(status int, code, message string) error {
	return &notificationsError{status: status, code: code, message: message}
}

func missingNotification() error {
	return notificationsFailure(404, "notification_not_found", "Notification not found")
}

func invalidNotificationID() error {
	return notificationsFailure(400, "invalid_issue_notification_id", "Invalid issue notification id")
}

func notificationsJSON(ctx context.Context, w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(value); err != nil {
		slog.WarnContext(ctx, "notifications_response_write_failed")
	}
}

func writeNotificationsError(w http.ResponseWriter, r *http.Request, phase string, err error) {
	var failure *notificationsError
	if !errors.As(err, &failure) {
		logRequestFailure(r, "notifications_request_failed", phase, err)
		failure = &notificationsError{500, "internal_error", "Internal server error"}
	} else {
		logRequestFailure(r, "notifications_request_failed", phase, err, "status", failure.status, "code", failure.code)
	}
	notificationsJSON(r.Context(), w, failure.status, map[string]string{"error": failure.code, "message": failure.message})
}

func (api *notificationsAPI) actor(ctx context.Context, claims AuthClaims, slug string) (notificationsActor, error) {
	// Vendors may read the Inbox, limited by notificationAccessSQL to tasks they own or may claim.
	resolved, vendor, err := resolveOrganizationActorAllowingVendorIf(ctx, api.pool, api.membership, claims, slug, true)
	if err != nil {
		return notificationsActor{}, mapOrganizationAccessError(err, notificationsFailure)
	}
	return notificationsActor{
		userID:         resolved.UserID,
		organizationID: resolved.OrganizationID,
		role:           resolved.Role,
		vendor:         vendor,
	}, nil
}

func (api *notificationsAPI) handle(fn func(*http.Request, notificationsActor) (any, int, error)) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if denyBrowserMutation(r) {
			writeNotificationsError(w, r, "origin_guard", notificationsFailure(403, "forbidden", "Cross-origin request denied"))
			return
		}
		if api.pool == nil {
			writeNotificationsError(w, r, "availability", notificationsFailure(503, "notifications_unavailable", "Notifications are unavailable"))
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), notificationsRequestTimeout)
		defer cancel()
		r = r.WithContext(ctx)
		claims, ok := ctx.Value(authContextKey{}).(AuthClaims)
		if !ok {
			writeNotificationsError(w, r, "auth", notificationsFailure(401, "unauthorized", "Authentication required"))
			return
		}
		actor, err := api.actor(ctx, claims, r.PathValue("organizationSlug"))
		if err != nil {
			writeNotificationsError(w, r, "resolve_actor", err)
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, notificationsBodyLimit)
		value, status, err := fn(r, actor)
		if err != nil {
			writeNotificationsError(w, r, "handle", err)
			return
		}
		if status == http.StatusNoContent {
			w.WriteHeader(status)
			return
		}
		notificationsJSON(r.Context(), w, status, value)
	})
}

func (api *notificationsAPI) register(mux *http.ServeMux, verifier SessionVerifier) {
	route := func(pattern string, fn func(*http.Request, notificationsActor) (any, int, error)) {
		registerAuthenticated(mux, verifier, pattern, api.handle(fn))
	}
	route("GET "+orgRoutePrefix+"/notifications", api.listNotificationsHandler)
	route("GET "+orgRoutePrefix+"/notifications/unread-count", api.unreadCountHandler)
	route("POST "+orgRoutePrefix+"/notifications/read-all", api.readAllHandler)
	route("GET "+orgRoutePrefix+"/notifications/{notificationId}", api.getNotificationHandler)
	route("POST "+orgRoutePrefix+"/notifications/{notificationId}/read", api.markReadHandler)
	route("GET "+orgRoutePrefix+"/notification-preferences", api.getPreferencesHandler)
	route("PUT "+orgRoutePrefix+"/notification-preferences", api.putPreferencesHandler)
	route("PUT "+orgRoutePrefix+"/notification-preferences/projects/{projectId}", api.putProjectLevelHandler)
	route("GET "+orgRoutePrefix+"/mentions", api.mentionSuggestionsHandler)
}

type notificationListQuery struct {
	unreadOnly bool
	limit      int
	offset     int
}

func invalidNotificationsQuery() error {
	return notificationsFailure(400, "invalid_issue_notifications_query", "Invalid issue notifications query")
}

func parseNotificationListQuery(r *http.Request) (notificationListQuery, error) {
	q := r.URL.Query()
	out := notificationListQuery{limit: 50, offset: 0}
	if raw := strings.TrimSpace(q.Get("unreadOnly")); raw != "" {
		switch raw {
		case "true":
			out.unreadOnly = true
		case "false":
			out.unreadOnly = false
		default:
			return out, invalidNotificationsQuery()
		}
	}
	if raw := strings.TrimSpace(q.Get("limit")); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil || n < 1 || n > 100 {
			return out, invalidNotificationsQuery()
		}
		out.limit = n
	}
	if raw := strings.TrimSpace(q.Get("offset")); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil || n < 0 {
			return out, invalidNotificationsQuery()
		}
		out.offset = n
	}
	return out, nil
}

// notificationTaskColumnsSQL is the task a notification (n, joined to jobs as j) is about, as it is
// now: the payload keeps how it was when the notification was sent. For a string sent back it also
// says whether the string still waits to be fixed, and for an approval request what became of it. One
// past its deadline counts as timed out before the workflow gets to it. userParam is the position of
// the reader's id.
func notificationTaskColumnsSQL(userParam int) string {
	return fmt.Sprintf(`j.id, nullif(btrim(j.input_payload -> 'metadata' ->> 'title'), ''), j.status::text, j.due_at,
               case when jsonb_typeof(j.input_payload -> 'targetLocales') = 'array' then j.input_payload -> 'targetLocales' end,
               j.owner_user_id is not distinct from $%d::uuid,
               case when n.type = '%s' then exists (
                   select 1 from project_translations st
                   where st.translation_key_id = (n.payload ->> 'translationKeyId')::uuid
                     and st.target_locale = n.payload ->> 'targetLocale'
                     and st.status = '%s'
               ) end,
               case when ar.status = 'pending' and ar.expires_at <= now() then 'timed_out' else ar.status::text end`, userParam, editorCatSendBackNotification, editorCatSendBackStatus)
}

const notificationTaskJoinSQL = `left join jobs j on j.id = n.job_id and j.organization_id = n.organization_id
        left join visual_workflow_approval_requests ar
          on ar.id = n.approval_request_id and ar.organization_id = n.organization_id`

func (api *notificationsAPI) listNotificationsHandler(r *http.Request, actor notificationsActor) (any, int, error) {
	query, err := parseNotificationListQuery(r)
	if err != nil {
		return nil, 0, err
	}
	orgWide := actor.canReadAllTeams()
	args := []any{actor.organizationID, actor.userID, orgWide}
	where := `n.organization_id = $1 and n.recipient_user_id = $2 and ` + notificationAccessSQL(actor.vendor, 3, 2, 1) +
		` and ` + notificationWantedSQL(2)
	if query.unreadOnly {
		where += " and n.read_at is null"
	}

	var total int
	if err := api.pool.QueryRow(r.Context(),
		`select count(*) from issue_notifications n left join projects p on p.id = n.project_id where `+where,
		args...,
	).Scan(&total); err != nil {
		return nil, 0, err
	}

	listArgs := append(append([]any{}, args...), query.limit, query.offset)
	rows, err := api.pool.Query(r.Context(), `
        select n.id, n.organization_id, n.project_id, n.issue_id, n.qa_run_id, n.job_id, n.translation_comment_id, n.glossary_id,
               priority_values.value #>> '{}', n.type, n.payload, n.read_at, n.created_at,
               n.actor_user_id, u.first_name, u.last_name, u.email, u.avatar_url,
               `+notificationTaskColumnsSQL(2)+`
        from issue_notifications n
        `+notificationTaskJoinSQL+`
        left join projects p on p.id = n.project_id
        left join issue_sheet_columns priority_columns
          on priority_columns.organization_id = n.organization_id
         and priority_columns.project_id = n.project_id
         and priority_columns.key = 'priority'
        left join issue_sheet_row_values priority_values
          on priority_values.issue_id = n.issue_id
         and priority_values.column_id = priority_columns.id
        left join users u on u.id = n.actor_user_id
        where `+where+`
        order by n.created_at desc, n.id desc
        limit $`+strconv.Itoa(len(args)+1)+` offset $`+strconv.Itoa(len(args)+2),
		listArgs...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	notifications := []map[string]any{}
	for rows.Next() {
		notification, err := scanNotificationRow(rows, actor)
		if err != nil {
			return nil, 0, err
		}
		notifications = append(notifications, notification)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	return map[string]any{"notifications": notifications, "total": total}, 200, nil
}

func (api *notificationsAPI) unreadCountHandler(r *http.Request, actor notificationsActor) (any, int, error) {
	orgWide := actor.canReadAllTeams()
	var count int
	err := api.pool.QueryRow(r.Context(), `
        select count(*) from issue_notifications n
        left join projects p on p.id = n.project_id
        where n.organization_id = $1 and n.recipient_user_id = $2 and `+notificationAccessSQL(actor.vendor, 3, 2, 1)+`
        and `+notificationWantedSQL(2)+`
        and n.read_at is null`,
		actor.organizationID, actor.userID, orgWide,
	).Scan(&count)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"unreadCount": count}, 200, nil
}

// scanNotificationRow reads one notification for its reader. A vendor sees the name of whoever acted,
// never their email address.
func scanNotificationRow(rows pgx.Rows, reader notificationsActor) (map[string]any, error) {
	var (
		id, organizationID, notifType                  string
		issueID, qaRunID, jobID, translationCommentID  *string
		projectID, glossaryID                          *string
		priority                                       *string
		payloadRaw                                     []byte
		readAt                                         *time.Time
		createdAt                                      time.Time
		actorUserID, actorFirst, actorLast, actorEmail *string
		actorAvatar                                    *string
		taskID, taskTitle, taskStatus                  *string
		taskDueAt                                      *time.Time
		taskLocalesRaw                                 []byte
		taskIsReaders                                  bool
		needsFix                                       *bool
		approvalStatus                                 *string
	)
	if err := rows.Scan(
		&id, &organizationID, &projectID, &issueID, &qaRunID, &jobID, &translationCommentID, &glossaryID, &priority, &notifType, &payloadRaw, &readAt, &createdAt,
		&actorUserID, &actorFirst, &actorLast, &actorEmail, &actorAvatar,
		&taskID, &taskTitle, &taskStatus, &taskDueAt, &taskLocalesRaw, &taskIsReaders, &needsFix, &approvalStatus,
	); err != nil {
		return nil, err
	}
	if reader.vendor {
		actorEmail = nil
	}
	actor := formatNotificationActor(actorUserID, actorFirst, actorLast, actorEmail, actorAvatar)
	if actor == nil && notificationFromAgent(payloadRaw) {
		// userId is empty, not null: installed copies of Iris read it as text.
		actor = map[string]any{
			"kind": commentAuthorAgent, "userId": "", "displayName": agentDisplayName, "email": "", "avatarUrl": nil,
		}
	}
	var task map[string]any
	if taskID != nil {
		locales := json.RawMessage("[]")
		if taskLocalesRaw != nil {
			locales = taskLocalesRaw
		}
		task = map[string]any{
			"title": taskTitle, "status": taskStatus, "dueAt": taskDueAt, "targetLocales": locales, "isReaders": taskIsReaders,
		}
	}
	var approval map[string]any
	if approvalStatus != nil {
		approval = map[string]any{"status": *approvalStatus}
	}
	return map[string]any{
		"id":             id,
		"organizationId": organizationID,
		// Empty for a glossary notification and an approval request. Clients read this as text, so it is never null.
		"projectId":            stringFromPtr(projectID),
		"glossaryId":           glossaryID,
		"issueId":              issueID,
		"qaRunId":              qaRunID,
		"jobId":                jobID,
		"translationCommentId": translationCommentID,
		"priority":             normalizedNotificationPriority(priority),
		"type":                 notifType,
		"payload":              json.RawMessage(payloadRaw),
		"actor":                actor,
		"task":                 task,
		"needsFix":             needsFix,
		"approval":             approval,
		"readAt":               readAt,
		"createdAt":            createdAt,
	}, nil
}

// notificationFromAgent reports whether the Hyperlocalise agent did what the notification is about.
func notificationFromAgent(payload []byte) bool {
	var fields struct {
		ActorKind string `json:"actorKind"`
	}
	return json.Unmarshal(payload, &fields) == nil && fields.ActorKind == commentAuthorAgent
}

func normalizedNotificationPriority(value *string) *string {
	if value != nil && (*value == "P0" || *value == "P1" || *value == "P2") {
		return value
	}
	return nil
}

func formatNotificationActor(userID, first, last, email, avatarURL *string) map[string]any {
	if userID == nil {
		return nil
	}
	display := trimSpaceJoin(stringFromPtr(first), stringFromPtr(last))
	if display == "" {
		display = stringFromPtr(email)
	}
	if display == "" {
		display = *userID
	}
	return map[string]any{
		"userId":      *userID,
		"displayName": display,
		"email":       stringFromPtr(email),
		"avatarUrl":   avatarURL,
	}
}
