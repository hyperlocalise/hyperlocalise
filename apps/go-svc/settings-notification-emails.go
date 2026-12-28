package main

import (
	"errors"
	"net/http"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
)

// A workspace's own words for its notification emails. Managers write a subject and a message for a
// type of email, for every language or for one. These routes keep them; the web app builds and sends
// the emails, and checks a text by the same rules (src/lib/notifications/notification-email-texts.ts).
const (
	notificationEmailCapability       = "workspace:update"
	notificationEmailInvalidPayload   = "invalid_notification_email_payload"
	notificationEmailTargetKind       = "notification_email"
	notificationEmailEveryLanguage    = "all"
	notificationEmailSubjectMaxLength = 200
	notificationEmailMessageMaxLength = 2000
)

var (
	notificationEmailActorTypes = []string{
		"mentioned", "comment", "comment_resolved", "assigned", "assignee_changed", "status_changed", "source_mistake_raised",
		"query_answered", "sent_back", "job_declined", "job_late", "glossary_proposal_approved", "glossary_proposal_rejected",
	}
	// Emails about a task that is new to its reader. Only these carry its size.
	notificationEmailWordsTypes = []string{"job_assigned", "job_ready_for_review", "job_opened", "job_available"}
	notificationEmailDueTypes   = []string{
		"job_assigned", "job_ready_for_review", "job_opened", "job_available", "job_due_changed",
		"approval_requested", "approval_due_soon", "project_due_soon", "project_overdue",
	}
	notificationEmailTypesWithoutProject = []string{
		"approval_requested", "approval_due_soon", "glossary_proposal_approved", "glossary_proposal_rejected",
		"glossary_proposals_waiting", "guideline_source_failed", "project_due_soon", "project_overdue",
		"qa_errors_increased", "qa_scan_failed",
	}
	// linkedEndings are the endings that mail apps turn into a link by themselves.
	linkedEndings = []string{
		"ai", "app", "au", "biz", "br", "ca", "click", "cloud", "cn", "co", "com", "de", "dev", "dk", "es", "eu", "fr",
		"gg", "gl", "in", "info", "io", "it", "jp", "kr", "link", "live", "ly", "me", "net", "nl", "online", "org", "page",
		"ph", "ru", "shop", "site", "th", "tk", "top", "uk", "us", "vn", "xyz",
	}

	notificationEmailVariable = regexp.MustCompile(`\{\{([^{}]*)\}\}`)
)

func (api *settingsAPI) registerNotificationEmails(route func(string, string, settingsHandler)) {
	path := orgRoutePrefix + "/notification-emails"
	route("GET "+path, notificationEmailCapability, api.listNotificationEmails)
	route("PUT "+path+"/{type}/{locale}", notificationEmailCapability, api.saveNotificationEmail)
}

type notificationEmailRecord struct {
	Type   string `json:"type"`
	Locale string `json:"locale"`
	// Blank for our own words.
	Subject   string `json:"subject"`
	Message   string `json:"message"`
	Revision  int    `json:"revision"`
	UpdatedAt string `json:"updatedAt"`
}

const notificationEmailColumns = `type, locale, subject, message, revision, updated_at`

func scanNotificationEmail(row pgx.Row) (notificationEmailRecord, error) {
	var record notificationEmailRecord
	var updatedAt time.Time
	err := row.Scan(&record.Type, &record.Locale, &record.Subject, &record.Message, &record.Revision, &updatedAt)
	record.UpdatedAt = formatTeamTime(updatedAt)
	return record, err
}

// listNotificationEmails also gives the emails whose words were taken back: a new save of one
// needs its revision.
func (api *settingsAPI) listNotificationEmails(r *http.Request, actor organizationActor) (any, int, error) {
	rows, err := api.pool.Query(r.Context(), `select `+notificationEmailColumns+` from notification_email_texts
		where organization_id = $1 order by type, locale`, actor.OrganizationID)
	if err != nil {
		return nil, 0, err
	}
	records, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (notificationEmailRecord, error) {
		return scanNotificationEmail(row)
	})
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"notificationEmails": records}, http.StatusOK, nil
}

type notificationEmailBody struct {
	Subject string `json:"subject"`
	Message string `json:"message"`
	// 0 for an email that nobody has written yet.
	ExpectedRevision *int `json:"expectedRevision"`
}

// saveNotificationEmail saves the words of one email in one language. Leaving both blank goes back
// to our own words.
func (api *settingsAPI) saveNotificationEmail(r *http.Request, actor organizationActor) (any, int, error) {
	emailType, locale := r.PathValue("type"), r.PathValue("locale")
	if !isNotificationEmailType(emailType) || !isNotificationEmailLocale(locale) {
		return nil, 0, settingsFailure(http.StatusNotFound, "notification_email_not_found", "Notification email not found")
	}
	var body notificationEmailBody
	if err := decodeSettingsBody(r, &body, notificationEmailInvalidPayload); err != nil {
		return nil, 0, err
	}
	if body.ExpectedRevision == nil || *body.ExpectedRevision < 0 {
		return nil, 0, settingsBadRequest(notificationEmailInvalidPayload, "expectedRevision must be a whole number of at least 0")
	}
	subject := strings.Join(strings.Fields(body.Subject), " ")
	message := strings.TrimSpace(strings.ReplaceAll(body.Message, "\r\n", "\n"))
	for _, field := range []struct {
		name, text string
		limit      int
	}{
		{"subject", subject, notificationEmailSubjectMaxLength},
		{"message", message, notificationEmailMessageMaxLength},
	} {
		if problem := notificationEmailTextProblem(emailType, field.text, field.limit); problem != "" {
			return nil, 0, settingsFailureDetails(http.StatusBadRequest, notificationEmailInvalidPayload,
				"Notification email payload is invalid.", map[string]any{"field": field.name, "problem": problem})
		}
	}
	record, err := scanNotificationEmail(api.pool.QueryRow(r.Context(), `
		insert into notification_email_texts as saved (organization_id, type, locale, subject, message, updated_by_user_id)
		values ($1, $2, $3, $4, $5, $6)
		on conflict (organization_id, type, locale) do update set
			subject = excluded.subject, message = excluded.message, updated_by_user_id = excluded.updated_by_user_id,
			revision = saved.revision + 1, updated_at = now()
		where saved.revision = $7
		returning `+notificationEmailColumns,
		actor.OrganizationID, emailType, locale, subject, message, actor.UserID, *body.ExpectedRevision))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, settingsFailure(http.StatusConflict, "notification_email_changed", "Someone changed this email since you opened it.")
	}
	if err != nil {
		return nil, 0, err
	}
	api.publishActivity(r.Context(), actor, "notification_email_updated", notificationEmailTargetKind, emailType,
		map[string]any{"locale": locale, "custom": subject != "" || message != ""})
	return map[string]any{"notificationEmail": record}, http.StatusOK, nil
}

// isNotificationEmailType is false for the warnings about the workspace itself, which go to its
// admins in our words.
func isNotificationEmailType(emailType string) bool {
	for group, types := range notificationGroupTypes {
		if slices.Contains(types, emailType) {
			return group != "workspace"
		}
	}
	return false
}

func isNotificationEmailLocale(locale string) bool {
	_, supported := supportedUserAppearanceLocales[locale]
	return supported || locale == notificationEmailEveryLanguage
}

func isNotificationEmailVariable(emailType, name string) bool {
	switch name {
	case "recipient", "title", "workspace":
		return true
	case "actor":
		return slices.Contains(notificationEmailActorTypes, emailType)
	case "words":
		return slices.Contains(notificationEmailWordsTypes, emailType)
	case "due":
		return slices.Contains(notificationEmailDueTypes, emailType)
	case "project":
		return !slices.Contains(notificationEmailTypesWithoutProject, emailType)
	}
	return false
}

// notificationEmailTextProblem says why a text can't be sent, or "" when it can.
func notificationEmailTextProblem(emailType, text string, limit int) string {
	if utf8.RuneCountInString(text) > limit {
		return "too_long"
	}
	if strings.ContainsRune(text, 0) || !utf8.ValidString(text) {
		return "invalid_text"
	}
	if hasWebAddress(text) {
		return "web_address"
	}
	for _, match := range notificationEmailVariable.FindAllStringSubmatch(text, -1) {
		if !isNotificationEmailVariable(emailType, strings.TrimSpace(match[1])) {
			return "unknown_variable"
		}
	}
	return ""
}

// hasWebAddress finds web addresses, also those that mail apps would make a link of. Emails come
// from our own address, so a link in them would look like ours. An email address is fine.
func hasWebAddress(text string) bool {
	if strings.Contains(text, "://") {
		return true
	}
	words := strings.FieldsFunc(text, func(char rune) bool {
		return !unicode.IsLetter(char) && !unicode.IsNumber(char) && !strings.ContainsRune("@._-", char)
	})
	for _, word := range words {
		parts := strings.Split(strings.ToLower(strings.TrimRight(word, ".")), ".")
		if strings.Contains(word, "@") || len(parts) < 2 || slices.Contains(parts, "") {
			continue
		}
		if parts[0] == "www" || slices.Contains(linkedEndings, parts[len(parts)-1]) {
			return true
		}
	}
	return false
}
