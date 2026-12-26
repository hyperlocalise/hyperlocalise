package queries

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/contenteditor"
	"github.com/hyperlocalise/hyperlocalise/internal/taskaudience"
	"github.com/jackc/pgx/v5"
)

// dedupeWindow is how long a repeated change of the same kind updates the notification that is
// already there, instead of adding one.
const dedupeWindow = 5 * time.Minute

// Notification is an entry in a person's Inbox.
type Notification struct {
	OrganizationID      string
	ProjectID           string // empty for a glossary or guideline notification
	QueryID             string
	JobID               string // the subject when the reader reaches the query only through their task
	GlossaryID          string // the subject when the notification is about a glossary, not a query
	GuidelineDocumentID string // the subject when the notification is about a guideline
	RecipientID         string
	Type                string
	ActorUserID         string
	Payload             map[string]any
	DedupeKey           string
}

// Send saves the notifications and starts the emails of people who want them right away. Call it
// once the change they are about is committed.
func Send(ctx context.Context, db contenteditor.DB, notifications []Notification) error {
	if len(notifications) == 0 {
		return nil
	}
	ids := make([]string, 0, len(notifications))
	for _, n := range notifications {
		payload, err := json.Marshal(n.Payload)
		if err != nil {
			return err
		}
		var id string
		if err := db.QueryRow(ctx, `
            insert into issue_notifications (
                organization_id, project_id, recipient_user_id, actor_user_id, issue_id, type, dedupe_key, payload, glossary_id, job_id, guideline_document_id
            ) values ($1, nullif($2, ''), $3, nullif($4, '')::uuid, nullif($5, '')::uuid, $6, $7, $8::jsonb, nullif($9, '')::uuid, nullif($10, ''), nullif($11, '')::uuid)
            on conflict (recipient_user_id, dedupe_key) do update set
                type = excluded.type,
                actor_user_id = excluded.actor_user_id,
                payload = excluded.payload,
                read_at = null,
                emailed_at = null,
                created_at = now()
            returning id::text`,
			n.OrganizationID, n.ProjectID, n.RecipientID, n.ActorUserID, n.QueryID,
			n.Type, n.DedupeKey, string(payload), n.GlossaryID, n.JobID, n.GuidelineDocumentID,
		).Scan(&id); err != nil {
			return err
		}
		ids = append(ids, id)
	}
	first := notifications[0]
	contenteditor.StartImmediateNotificationEmails(ctx, db, first.OrganizationID, first.ActorUserID, ids)
	return nil
}

// tell sends one notification about a query to each candidate who can open the project, except the
// person who made the change.
func tell(ctx context.Context, db contenteditor.DB, actor Actor, projectID, queryID, kind string, candidates []string, payload map[string]any, dedupeKey func(recipient string) string) error {
	recipients, err := contenteditor.ResolveAccessibleRecipients(ctx, db, actor.OrganizationID, projectID, actor.UserID, candidates)
	if err != nil {
		return err
	}
	notifications := make([]Notification, 0, len(recipients))
	for _, recipient := range recipients {
		notifications = append(notifications, Notification{
			OrganizationID: actor.OrganizationID, ProjectID: projectID, QueryID: queryID,
			RecipientID: recipient, Type: kind, ActorUserID: actor.UserID,
			Payload: payload, DedupeKey: dedupeKey(recipient),
		})
	}
	return Send(ctx, db, notifications)
}

func dedupeBucket() int64 { return time.Now().UnixMilli() / dedupeWindow.Milliseconds() }

func watchers(ctx context.Context, db contenteditor.DB, organizationID, projectID, queryID string) ([]string, error) {
	rows, err := db.Query(ctx, `
        select user_id::text from issue_sheet_subscriptions
        where organization_id = $1 and project_id = $2 and issue_id = $3`, organizationID, projectID, queryID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[string])
}

func notifyStatusChanged(ctx context.Context, db contenteditor.DB, actor Actor, projectID, queryID, title, previous, next string) error {
	candidates, err := watchers(ctx, db, actor.OrganizationID, projectID, queryID)
	if err != nil {
		return err
	}
	return tell(ctx, db, actor, projectID, queryID, "status_changed", candidates, map[string]any{
		"issueTitle": title, "projectId": projectID, "previousStatus": previous, "nextStatus": next,
	}, func(string) string { return fmt.Sprintf("status:%s:%s:%d", queryID, next, dedupeBucket()) })
}

func notifyAssigned(ctx context.Context, db contenteditor.DB, actor Actor, projectID, queryID, title, assignee string) error {
	return tell(ctx, db, actor, projectID, queryID, "assigned", []string{assignee}, map[string]any{
		"issueTitle": title, "projectId": projectID, "nextAssigneeUserId": assignee,
	}, func(string) string { return fmt.Sprintf("assigned:%s:%s", queryID, assignee) })
}

// notifySourceMistake tells every localization manager on the project that someone raised a
// mistake in the source text, which only they can have corrected.
func notifySourceMistake(ctx context.Context, db contenteditor.DB, actor Actor, projectID, queryID, title string) error {
	rows, err := db.Query(ctx, `
        select m.user_id::text from organization_memberships m
        where m.organization_id = $1 and m.role = 'localization_manager' and `+contenteditor.ActiveOrgMembershipSQL,
		actor.OrganizationID)
	if err != nil {
		return err
	}
	managers, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return err
	}
	return tell(ctx, db, actor, projectID, queryID, "source_mistake_raised", managers, map[string]any{
		"issueTitle": title, "projectId": projectID,
	}, func(string) string { return "source_mistake_raised:" + queryID })
}

func notifyAssigneeChanged(ctx context.Context, db contenteditor.DB, actor Actor, projectID, queryID, title string, previous, next *string) error {
	assignee := filled(next)
	if assignee != "" {
		if err := notifyAssigned(ctx, db, actor, projectID, queryID, title, assignee); err != nil {
			return err
		}
	}
	candidates, err := watchers(ctx, db, actor.OrganizationID, projectID, queryID)
	if err != nil {
		return err
	}
	candidates = append(candidates, filled(previous))
	candidates = slices.DeleteFunc(candidates, func(id string) bool { return id == assignee })
	part := func(id *string) string {
		if filled(id) == "" {
			return "none"
		}
		return *id
	}
	return tell(ctx, db, actor, projectID, queryID, "assignee_changed", candidates, map[string]any{
		"issueTitle": title, "projectId": projectID,
		"previousAssigneeUserId": previous, "nextAssigneeUserId": next,
	}, func(string) string {
		return fmt.Sprintf("assignee_changed:%s:%s:%s:%d", queryID, part(previous), part(next), dedupeBucket())
	})
}

func queryTitle(ctx context.Context, db contenteditor.DB, actor Actor, projectID, queryID string) (string, error) {
	var title string
	err := db.QueryRow(ctx, `
        select title from issue_sheet_issues
        where organization_id = $1 and project_id = $2 and id = $3`,
		actor.OrganizationID, projectID, queryID).Scan(&title)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil
	}
	return title, err
}

func notifyMentions(ctx context.Context, db contenteditor.DB, actor Actor, projectID, queryID, replyID, body string, mentioned []string) error {
	if len(mentioned) == 0 {
		return nil
	}
	title, err := queryTitle(ctx, db, actor, projectID, queryID)
	if err != nil || title == "" {
		return err
	}
	return tell(ctx, db, actor, projectID, queryID, "mentioned", mentioned, replyPayload(title, projectID, replyID, body),
		func(recipient string) string { return strings.Join([]string{"mentioned", replyID, recipient}, ":") })
}

func notifyReply(ctx context.Context, db contenteditor.DB, actor Actor, projectID, queryID, replyID, body string, mentioned []string) error {
	title, err := queryTitle(ctx, db, actor, projectID, queryID)
	if err != nil || title == "" {
		return err
	}
	groupMembers, err := contenteditor.GroupsMentionedIn(body).Members(ctx, db, actor.OrganizationID, projectID)
	if err != nil {
		return err
	}
	mentioned = append(slices.Clone(mentioned), groupMembers...)
	if err := notifyMentions(ctx, db, actor, projectID, queryID, replyID, body, mentioned); err != nil {
		return err
	}
	candidates, err := watchers(ctx, db, actor.OrganizationID, projectID, queryID)
	if err != nil {
		return err
	}
	candidates = slices.DeleteFunc(candidates, func(id string) bool { return slices.Contains(mentioned, id) })
	if err := tell(ctx, db, actor, projectID, queryID, "comment", candidates, replyPayload(title, projectID, replyID, body),
		func(recipient string) string { return strings.Join([]string{"comment", replyID, recipient}, ":") }); err != nil {
		return err
	}
	return notifyReporterThroughTask(ctx, db, actor, projectID, queryID, replyID, body)
}

// notifyReporterThroughTask tells the person who asked a query about a string that it was answered,
// when they cannot open the project: someone in a vendor team, or given a task outside their teams.
// They read the answer on the string, in the editor of their open task, so the notification is about
// that task, and nobody is told once the task has ended. Keep in step with
// notifyReporterThroughTask in the web app's issue-notification-service.ts, which tells them of the
// agent's answers.
func notifyReporterThroughTask(ctx context.Context, db contenteditor.DB, actor Actor, projectID, queryID, replyID, body string) error {
	var title, reporter, keyID string
	var queryLocale *string // nil when the query is about the string in every language
	err := db.QueryRow(ctx, `
        select i.title, i.reporter_user_id::text, i.translation_key_id::text, i.target_locale
        from issue_sheet_issues i
        join organization_memberships m on m.organization_id = i.organization_id and m.user_id = i.reporter_user_id
        where i.organization_id = $1 and i.project_id = $2 and i.id = $3
            and i.translation_key_id is not null
            and `+contenteditor.ActiveOrgMembershipSQL,
		actor.OrganizationID, projectID, queryID).Scan(&title, &reporter, &keyID, &queryLocale)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && reporter == actor.UserID) {
		return nil
	}
	if err != nil {
		return err
	}
	opensProject, err := contenteditor.UserHasIssueProjectAccess(ctx, db, actor.OrganizationID, projectID, reporter)
	if err != nil || opensProject {
		return err
	}
	var taskID, locale string
	err = db.QueryRow(ctx, taskaudience.OwnedFileTaskOfKeySQL(),
		actor.OrganizationID, projectID, reporter, queryLocale, keyID).Scan(&taskID, &locale)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	payload := replyPayload(title, projectID, replyID, body)
	payload["queryId"] = queryID
	payload["translationKeyId"] = keyID
	payload["targetLocale"] = locale
	return Send(ctx, db, []Notification{{
		OrganizationID: actor.OrganizationID, ProjectID: projectID, JobID: taskID,
		RecipientID: reporter, Type: "query_answered", ActorUserID: actor.UserID,
		Payload: payload, DedupeKey: strings.Join([]string{"query_answered", replyID, reporter}, ":"),
	}})
}

func replyPayload(title, projectID, replyID, body string) map[string]any {
	return map[string]any{
		"issueTitle": title, "projectId": projectID,
		"commentId": replyID, "commentExcerpt": contenteditor.CommentExcerpt(body),
	}
}
