package contenteditor

import (
	"context"
	"log/slog"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/publicauth"
	"github.com/hyperlocalise/hyperlocalise/internal/webworkflow"
	"github.com/jackc/pgx/v5"
)

const (
	notificationEmailStartTimeout = 10 * time.Second
	// notificationEmailBatch is the most ids the web app takes in one notification_emails_start.
	notificationEmailBatch = 100
)

// StartImmediateNotificationEmails has the web app email the people who chose immediate email. Its
// digest tick emails everyone else, and skips them. Best effort: the notifications are already in
// the Inbox, so a failure is only logged.
func StartImmediateNotificationEmails(ctx context.Context, db DB, organizationID, actorUserID string, notificationIDs []string) {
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
	for batch := range slices.Chunk(wanted, notificationEmailBatch) {
		if _, _, err := webworkflow.Call(ctx, webworkflow.JobActionPath, "notification_emails_start", map[string]any{
			"organizationId":  organizationID,
			"userId":          actorUserID,
			"notificationIds": batch,
		}); err != nil {
			slog.WarnContext(ctx, "notification_emails_start_failed", "organization_id", organizationID, "count", len(batch), "error", err)
		}
	}
}

// IssueProjectMemberSQL matches a membership (aliased m) whose person works on the project (aliased
// p): not a vendor, and a manager, in the owning team, or given access to the project.
// organizationArg is the position of the organization id, such as "$1".
func IssueProjectMemberSQL(organizationArg string) string {
	return ActiveOrgMembershipSQL + `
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
                or ` + ProjectGrantAccessSQL("p.id", "m.user_id", organizationArg) + `
              )`
}

func UserHasIssueProjectAccess(ctx context.Context, db DB, organizationID, projectID, userID string) (bool, error) {
	var allowed bool
	err := db.QueryRow(ctx, `
        select exists(
            select 1
            from organization_memberships m
            join projects p on p.id = $3 and p.organization_id = $1
            where m.organization_id = $1
              and m.user_id = $2
              and `+IssueProjectMemberSQL("$1")+`
        )`, organizationID, userID, projectID).Scan(&allowed)
	return allowed, err
}

func ResolveAccessibleRecipients(ctx context.Context, db DB, organizationID, projectID, actorUserID string, candidateUserIDs []string) ([]string, error) {
	seen := map[string]bool{"": true, actorUserID: true}
	candidates := make([]string, 0, len(candidateUserIDs))
	for _, userID := range candidateUserIDs {
		if !seen[userID] {
			seen[userID] = true
			candidates = append(candidates, userID)
		}
	}
	if len(candidates) == 0 {
		return []string{}, nil
	}
	// One query: a comment to everyone has as many candidates as the project has people.
	rows, err := db.Query(ctx, `
        select m.user_id::text
        from organization_memberships m
        join projects p on p.id = $3 and p.organization_id = $1
        where m.organization_id = $1
          and m.user_id = any($2::text[]::uuid[])
          and `+IssueProjectMemberSQL("$1")+`
        order by array_position($2::text[], m.user_id::text)`, organizationID, candidates, projectID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[string])
}

const CommentExcerptMaxLength = 160

// commentExcerptPictureMark stands before the name of a picture. An excerpt is saved for readers of
// any language, so it is a sign and not a word.
const commentExcerptPictureMark = "🖼️"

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
	// Marked, or a comment that is only a picture would read as the file's name.
	text = commentExcerptImage.ReplaceAllString(text, commentExcerptPictureMark+" $1")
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

func CommentExcerpt(body string) string {
	trimmed := stripMarkdownForCommentExcerpt(body)
	runes := []rune(trimmed)
	if len(runes) <= CommentExcerptMaxLength {
		return trimmed
	}
	if CommentExcerptMaxLength <= 1 {
		return string(runes[:CommentExcerptMaxLength])
	}
	return string(runes[:CommentExcerptMaxLength-1]) + "…"
}
