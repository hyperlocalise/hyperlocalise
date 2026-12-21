package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/publicauth"
	"github.com/jackc/pgx/v5"
)

const notificationDedupeBucketMillis = int64(5 * time.Minute / time.Millisecond)

const (
	notificationEmailStartTimeout = 10 * time.Second
	// notificationEmailBatch is the most ids the web app takes in one notification_emails_start.
	notificationEmailBatch = 100
)

type notificationRow struct {
	organizationID  string
	projectID       string // empty for a glossary notification
	issueID         string
	glossaryID      string // the subject when the notification is about a glossary, not an issue
	recipientUserID string
	notifType       string
	actorUserID     string
	payload         map[string]any
	dedupeKey       string
}

// sendNotifications saves the notifications and starts the emails of people who want them right
// away. Call it once the change they are about is committed.
func sendNotifications(ctx context.Context, db dictionaryDB, rows []notificationRow) error {
	if len(rows) == 0 {
		return nil
	}
	ids, err := upsertNotifications(ctx, db, rows)
	if err != nil {
		return err
	}
	startImmediateNotificationEmails(ctx, db, rows[0].organizationID, rows[0].actorUserID, ids)
	return nil
}

func upsertNotifications(ctx context.Context, db dictionaryDB, rows []notificationRow) ([]string, error) {
	ids := make([]string, 0, len(rows))
	for _, row := range rows {
		payload, err := json.Marshal(row.payload)
		if err != nil {
			return nil, err
		}
		var id string
		if err := db.QueryRow(ctx, `
            insert into issue_notifications (
                organization_id, project_id, recipient_user_id, actor_user_id, issue_id, type, dedupe_key, payload, glossary_id
            ) values ($1, nullif($2, ''), $3, $4, nullif($5, '')::uuid, $6, $7, $8::jsonb, nullif($9, '')::uuid)
            on conflict (recipient_user_id, dedupe_key) do update set
                type = excluded.type,
                actor_user_id = excluded.actor_user_id,
                payload = excluded.payload,
                read_at = null,
                emailed_at = null,
                created_at = now()
            returning id::text`,
			row.organizationID, row.projectID, row.recipientUserID, row.actorUserID, row.issueID,
			row.notifType, row.dedupeKey, string(payload), row.glossaryID,
		).Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, nil
}

// startImmediateNotificationEmails has the web app email the people who chose immediate email. Its
// digest tick emails everyone else, and skips them. Best effort: the notifications are already in
// the Inbox, so a failure is only logged.
func startImmediateNotificationEmails(ctx context.Context, db dictionaryDB, organizationID, actorUserID string, notificationIDs []string) {
	if len(notificationIDs) == 0 {
		return
	}
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), notificationEmailStartTimeout)
	defer cancel()
	rows, err := db.Query(ctx, `
        select n.id::text
        from issue_notifications n
        join user_notification_preferences p on p.user_id = n.recipient_user_id
        where n.id = any($1::uuid[]) and p.email_enabled and p.email_format = 'immediate'`, notificationIDs)
	var wanted []string
	if err == nil {
		wanted, err = pgx.CollectRows(rows, pgx.RowTo[string])
	}
	if err != nil {
		slog.WarnContext(ctx, "notification_emails_start_failed", "organization_id", organizationID, "error", err)
		return
	}
	actor := projectActor{organizationID: organizationID, userID: actorUserID}
	for batch := range slices.Chunk(wanted, notificationEmailBatch) {
		if _, _, err := callJobWorkflow(ctx, actor, "notification_emails_start", map[string]any{"notificationIds": batch}); err != nil {
			slog.WarnContext(ctx, "notification_emails_start_failed", "organization_id", organizationID, "count", len(batch), "error", err)
		}
	}
}

// issueProjectMemberSQL matches a membership (aliased m) whose person works on the project (aliased
// p): not a vendor, and a manager, in the owning team, or given access to the project.
// organizationArg is the position of the organization id, such as "$1".
func issueProjectMemberSQL(organizationArg string) string {
	return activeOrgMembershipSQL + `
              and not ` + publicauth.VendorTeamMemberSQLFor("m.user_id", organizationArg) + `
              and (
                m.role in ('admin', 'localization_manager')
                or exists (
                    select 1
                    from team_memberships tm
                    join teams t on t.id = tm.team_id
                    where tm.user_id = m.user_id
                      and t.organization_id = ` + organizationArg + `
                      and (t.id = p.team_id or (p.team_id is null and t.slug = 'default'))
                )
                or ` + projectGrantAccessSQL("p.id", "m.user_id", organizationArg) + `
              )`
}

func userHasIssueProjectAccess(ctx context.Context, db dictionaryDB, organizationID, projectID, userID string) (bool, error) {
	var allowed bool
	err := db.QueryRow(ctx, `
        select exists(
            select 1
            from organization_memberships m
            join projects p on p.id = $3 and p.organization_id = $1
            where m.organization_id = $1
              and m.user_id = $2
              and `+issueProjectMemberSQL("$1")+`
        )`, organizationID, userID, projectID).Scan(&allowed)
	return allowed, err
}

func subscriberUserIDs(ctx context.Context, db dictionaryDB, organizationID, projectID, issueID string) ([]string, error) {
	rows, err := db.Query(ctx, `
        select user_id from issue_sheet_subscriptions
        where organization_id = $1 and project_id = $2 and issue_id = $3`,
		organizationID, projectID, issueID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var ids []string
	for rows.Next() {
		var userID string
		if err := rows.Scan(&userID); err != nil {
			return nil, err
		}
		ids = append(ids, userID)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return ids, nil
}

func resolveAccessibleRecipients(ctx context.Context, db dictionaryDB, organizationID, projectID, actorUserID string, candidateUserIDs []string) ([]string, error) {
	seen := map[string]bool{}
	recipients := make([]string, 0, len(candidateUserIDs))
	for _, userID := range candidateUserIDs {
		if userID == "" || userID == actorUserID || seen[userID] {
			continue
		}
		seen[userID] = true
		ok, err := userHasIssueProjectAccess(ctx, db, organizationID, projectID, userID)
		if err != nil {
			return nil, err
		}
		if ok {
			recipients = append(recipients, userID)
		}
	}
	return recipients, nil
}

func notificationDedupeBucket() int64 {
	return time.Now().UTC().UnixMilli() / notificationDedupeBucketMillis
}

func assigneeDedupePart(userID *string) string {
	if userID == nil || strings.TrimSpace(*userID) == "" {
		return "none"
	}
	return *userID
}

func nullableAny(v *string) any {
	if v == nil {
		return nil
	}
	return *v
}

func (api *issueSheetAPI) notifyStatusChanged(ctx context.Context, db dictionaryDB, organizationID, projectID, issueID, actorUserID, issueTitle, previousStatus, nextStatus string) error {
	subscribers, err := subscriberUserIDs(ctx, db, organizationID, projectID, issueID)
	if err != nil {
		return err
	}
	recipients, err := resolveAccessibleRecipients(ctx, db, organizationID, projectID, actorUserID, subscribers)
	if err != nil {
		return err
	}
	if len(recipients) == 0 {
		return nil
	}
	bucket := notificationDedupeBucket()
	rows := make([]notificationRow, 0, len(recipients))
	for _, recipient := range recipients {
		rows = append(rows, notificationRow{
			organizationID:  organizationID,
			projectID:       projectID,
			issueID:         issueID,
			recipientUserID: recipient,
			notifType:       "status_changed",
			actorUserID:     actorUserID,
			payload: map[string]any{
				"issueTitle":     issueTitle,
				"projectId":      projectID,
				"previousStatus": previousStatus,
				"nextStatus":     nextStatus,
			},
			dedupeKey: fmt.Sprintf("status:%s:%s:%d", issueID, nextStatus, bucket),
		})
	}
	return sendNotifications(ctx, db, rows)
}

func (api *issueSheetAPI) notifyAssigned(ctx context.Context, db dictionaryDB, organizationID, projectID, issueID, actorUserID, issueTitle, assigneeUserID string) error {
	recipients, err := resolveAccessibleRecipients(ctx, db, organizationID, projectID, actorUserID, []string{assigneeUserID})
	if err != nil {
		return err
	}
	if len(recipients) == 0 {
		return nil
	}
	rows := make([]notificationRow, 0, 1)
	for _, recipient := range recipients {
		rows = append(rows, notificationRow{
			organizationID:  organizationID,
			projectID:       projectID,
			issueID:         issueID,
			recipientUserID: recipient,
			notifType:       "assigned",
			actorUserID:     actorUserID,
			payload: map[string]any{
				"issueTitle":         issueTitle,
				"projectId":          projectID,
				"nextAssigneeUserId": assigneeUserID,
			},
			dedupeKey: fmt.Sprintf("assigned:%s:%s", issueID, assigneeUserID),
		})
	}
	return sendNotifications(ctx, db, rows)
}

// notifySourceMistake tells every localization manager on the project that someone raised a
// mistake in the source text, which only they can have corrected.
func (api *issueSheetAPI) notifySourceMistake(ctx context.Context, db dictionaryDB, organizationID, projectID, issueID, actorUserID, issueTitle string) error {
	managers, err := localizationManagerUserIDs(ctx, db, organizationID)
	if err != nil {
		return err
	}
	recipients, err := resolveAccessibleRecipients(ctx, db, organizationID, projectID, actorUserID, managers)
	if err != nil {
		return err
	}
	rows := make([]notificationRow, 0, len(recipients))
	for _, recipient := range recipients {
		rows = append(rows, notificationRow{
			organizationID:  organizationID,
			projectID:       projectID,
			issueID:         issueID,
			recipientUserID: recipient,
			notifType:       "source_mistake_raised",
			actorUserID:     actorUserID,
			payload: map[string]any{
				"issueTitle": issueTitle,
				"projectId":  projectID,
			},
			dedupeKey: "source_mistake_raised:" + issueID,
		})
	}
	return sendNotifications(ctx, db, rows)
}

func localizationManagerUserIDs(ctx context.Context, db dictionaryDB, organizationID string) ([]string, error) {
	rows, err := db.Query(ctx, `
        select m.user_id::text from organization_memberships m
        where m.organization_id = $1 and m.role = 'localization_manager' and `+activeOrgMembershipSQL,
		organizationID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[string])
}

func (api *issueSheetAPI) notifyAssigneeChanged(ctx context.Context, db dictionaryDB, organizationID, projectID, issueID, actorUserID, issueTitle string, previousAssignee, nextAssignee *string) error {
	var nextAssigneeID string
	if nextAssignee != nil {
		nextAssigneeID = strings.TrimSpace(*nextAssignee)
	}
	if nextAssigneeID != "" {
		if err := api.notifyAssigned(ctx, db, organizationID, projectID, issueID, actorUserID, issueTitle, nextAssigneeID); err != nil {
			return err
		}
	}

	subscribers, err := subscriberUserIDs(ctx, db, organizationID, projectID, issueID)
	if err != nil {
		return err
	}
	candidates := make([]string, 0, len(subscribers)+1)
	candidates = append(candidates, subscribers...)
	if previousAssignee != nil {
		if previousID := strings.TrimSpace(*previousAssignee); previousID != "" {
			candidates = append(candidates, previousID)
		}
	}
	filtered := candidates[:0:0]
	for _, candidate := range candidates {
		if candidate != nextAssigneeID {
			filtered = append(filtered, candidate)
		}
	}

	recipients, err := resolveAccessibleRecipients(ctx, db, organizationID, projectID, actorUserID, filtered)
	if err != nil {
		return err
	}
	if len(recipients) == 0 {
		return nil
	}
	bucket := notificationDedupeBucket()
	payload := map[string]any{
		"issueTitle":             issueTitle,
		"projectId":              projectID,
		"previousAssigneeUserId": nullableAny(previousAssignee),
		"nextAssigneeUserId":     nullableAny(nextAssignee),
	}
	dedupeKey := fmt.Sprintf("assignee_changed:%s:%s:%s:%d", issueID, assigneeDedupePart(previousAssignee), assigneeDedupePart(nextAssignee), bucket)
	rows := make([]notificationRow, 0, len(recipients))
	for _, recipient := range recipients {
		rows = append(rows, notificationRow{
			organizationID:  organizationID,
			projectID:       projectID,
			issueID:         issueID,
			recipientUserID: recipient,
			notifType:       "assignee_changed",
			actorUserID:     actorUserID,
			payload:         payload,
			dedupeKey:       dedupeKey,
		})
	}
	return sendNotifications(ctx, db, rows)
}

func (api *issueSheetAPI) safeNotify(r *http.Request, label string, fn func() error) {
	if err := fn(); err != nil {
		logRequestFailure(r, "issue_org_bulk_notify_failed", label, err)
	}
}

const commentExcerptMaxLength = 160

var (
	commentExcerptFencedCode = regexp.MustCompile("(?s)```[\\w-]*\\n?(.*?)```")
	commentExcerptImage      = regexp.MustCompile(`!\[([^\]]*)\]\(((?:[^()]|\([^()]*\))*)\)`)
	commentExcerptLink       = regexp.MustCompile(`\[([^\]]*)\]\(((?:[^()]|\([^()]*\))*)\)`)
	commentExcerptInlineCode = regexp.MustCompile("`([^`]+)`")
	commentExcerptBoldStar   = regexp.MustCompile(`\*\*(.*?)\*\*`)
	commentExcerptBoldUnder  = regexp.MustCompile(`__(.*?)__`)
	commentExcerptItalic     = regexp.MustCompile(`\*([^*]+)\*`)
	commentExcerptHeading    = regexp.MustCompile(`(?m)^#{1,6}\s+`)
	commentExcerptBlockquote = regexp.MustCompile(`(?m)^>\s?`)
	commentExcerptUL         = regexp.MustCompile(`(?m)^[\s]*[-*+]\s+`)
	commentExcerptOL         = regexp.MustCompile(`(?m)^[\s]*\d+\.\s+`)
	commentExcerptHR         = regexp.MustCompile(`(?m)^(-{3,}|\*{3,}|_{3,})$`)
	commentExcerptWhitespace = regexp.MustCompile(`\s+`)
)

func stripMarkdownForCommentExcerpt(markdown string) string {
	text := commentExcerptFencedCode.ReplaceAllString(markdown, "$1")
	text = commentExcerptImage.ReplaceAllString(text, "$1")
	text = commentExcerptLink.ReplaceAllStringFunc(text, func(match string) string {
		parts := commentExcerptLink.FindStringSubmatch(match)
		if len(parts) < 3 {
			return match
		}
		if parts[1] != "" {
			return parts[1]
		}
		return parts[2]
	})
	text = commentExcerptInlineCode.ReplaceAllString(text, "$1")
	text = commentExcerptBoldStar.ReplaceAllString(text, "$1")
	text = commentExcerptBoldUnder.ReplaceAllString(text, "$1")
	text = commentExcerptItalic.ReplaceAllString(text, "$1")
	text = commentExcerptHeading.ReplaceAllString(text, "")
	text = commentExcerptBlockquote.ReplaceAllString(text, "")
	text = commentExcerptUL.ReplaceAllString(text, "")
	text = commentExcerptOL.ReplaceAllString(text, "")
	text = commentExcerptHR.ReplaceAllString(text, "")
	text = commentExcerptWhitespace.ReplaceAllString(text, " ")
	return strings.TrimSpace(text)
}

func commentExcerpt(body string) string {
	trimmed := stripMarkdownForCommentExcerpt(body)
	runes := []rune(trimmed)
	if len(runes) <= commentExcerptMaxLength {
		return trimmed
	}
	if commentExcerptMaxLength <= 1 {
		return string(runes[:commentExcerptMaxLength])
	}
	return string(runes[:commentExcerptMaxLength-1]) + "…"
}

func (api *issueSheetAPI) loadIssueNotificationTitle(ctx context.Context, db dictionaryDB, organizationID, projectID, issueID string) (string, error) {
	var title string
	err := db.QueryRow(ctx, `
        select title from issue_sheet_issues
        where organization_id = $1 and project_id = $2 and id = $3`,
		organizationID, projectID, issueID).Scan(&title)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil
	}
	return title, err
}

func (api *issueSheetAPI) notifyMentions(ctx context.Context, db dictionaryDB, organizationID, projectID, issueID, actorUserID, commentID, commentBody string, mentionedUserIDs []string) error {
	if len(mentionedUserIDs) == 0 {
		return nil
	}
	issueTitle, err := api.loadIssueNotificationTitle(ctx, db, organizationID, projectID, issueID)
	if err != nil {
		return err
	}
	if issueTitle == "" {
		return nil
	}

	recipients, err := resolveAccessibleRecipients(ctx, db, organizationID, projectID, actorUserID, mentionedUserIDs)
	if err != nil {
		return err
	}
	if len(recipients) == 0 {
		return nil
	}

	excerpt := commentExcerpt(commentBody)
	rows := make([]notificationRow, 0, len(recipients))
	for _, recipient := range recipients {
		rows = append(rows, notificationRow{
			organizationID:  organizationID,
			projectID:       projectID,
			issueID:         issueID,
			recipientUserID: recipient,
			notifType:       "mentioned",
			actorUserID:     actorUserID,
			payload: map[string]any{
				"issueTitle":     issueTitle,
				"projectId":      projectID,
				"commentId":      commentID,
				"commentExcerpt": excerpt,
			},
			dedupeKey: fmt.Sprintf("mentioned:%s:%s", commentID, recipient),
		})
	}
	return sendNotifications(ctx, db, rows)
}

func (api *issueSheetAPI) notifyCommentCreated(ctx context.Context, db dictionaryDB, organizationID, projectID, issueID, actorUserID, commentID, commentBody string, mentionedUserIDs []string) error {
	issueTitle, err := api.loadIssueNotificationTitle(ctx, db, organizationID, projectID, issueID)
	if err != nil {
		return err
	}
	if issueTitle == "" {
		return nil
	}

	if err := api.notifyMentions(ctx, db, organizationID, projectID, issueID, actorUserID, commentID, commentBody, mentionedUserIDs); err != nil {
		return err
	}

	subscribers, err := subscriberUserIDs(ctx, db, organizationID, projectID, issueID)
	if err != nil {
		return err
	}
	mentionedSet := make(map[string]bool, len(mentionedUserIDs))
	for _, userID := range mentionedUserIDs {
		mentionedSet[userID] = true
	}
	commentCandidates := make([]string, 0, len(subscribers))
	for _, userID := range subscribers {
		if !mentionedSet[userID] {
			commentCandidates = append(commentCandidates, userID)
		}
	}

	recipients, err := resolveAccessibleRecipients(ctx, db, organizationID, projectID, actorUserID, commentCandidates)
	if err != nil {
		return err
	}
	if len(recipients) == 0 {
		return nil
	}

	excerpt := commentExcerpt(commentBody)
	rows := make([]notificationRow, 0, len(recipients))
	for _, recipient := range recipients {
		rows = append(rows, notificationRow{
			organizationID:  organizationID,
			projectID:       projectID,
			issueID:         issueID,
			recipientUserID: recipient,
			notifType:       "comment",
			actorUserID:     actorUserID,
			payload: map[string]any{
				"issueTitle":     issueTitle,
				"projectId":      projectID,
				"commentId":      commentID,
				"commentExcerpt": excerpt,
			},
			dedupeKey: fmt.Sprintf("comment:%s:%s", commentID, recipient),
		})
	}
	return sendNotifications(ctx, db, rows)
}
