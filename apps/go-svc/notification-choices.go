package main

import (
	"fmt"
	"slices"
	"strings"
)

// notificationGroupTypes is what people choose notifications by, and the types in each group. The
// web app sends emails by the same list (`src/lib/notifications/notification-choices.ts`).
var notificationGroupTypes = map[string][]string{
	"tasks": {
		"job_assigned", "job_ready_for_review", "job_opened", "job_unclaimed", "job_declined", "job_completed",
		"job_cancelled", "job_due_soon", "job_overdue", "job_due_changed", "job_marked_urgent", "job_late",
		"job_failed", "sent_back", "source_changed", "approval_requested", "approval_due_soon",
	},
	"claimable":  {"job_available"},
	"mentions":   {"mentioned", "comment", "comment_resolved"},
	"queries":    {"assigned", "assignee_changed", "status_changed", "source_mistake_raised", "query_answered"},
	"qa":         {"qa_errors_increased", "qa_scan_failed"},
	"glossaries": {"glossary_proposal_approved", "glossary_proposal_rejected", "glossary_proposals_waiting", "guideline_source_failed"},
	"projects":   {"project_due_soon", "project_overdue"},
	"workspace":  {"run_failed", "ai_credit_low", "ai_credit_used_up", "auto_topup_failed", "plan_change_requested", "webhook_stopped", "content_sync_failed"},
}

const claimableNotificationGroup = "claimable"

// personalNotificationTypes still come from a project set to "mentions": mentions, and work given
// to the reader.
var personalNotificationTypes = []string{
	"mentioned", "assigned", "job_assigned", "job_ready_for_review", "job_opened", "job_due_soon", "job_overdue",
	"job_due_changed", "job_marked_urgent", "sent_back", "approval_requested", "approval_due_soon",
}

func sqlStringList(values []string) string {
	return "'" + strings.Join(values, "', '") + "'"
}

// notificationWantedSQL leaves out the issue_notifications (aliased n) whose group the reader turned
// off in the Inbox, and those of projects they hear less of. It is for lists and counts. A single
// notification still opens, because its email links to it. userParam is the position of their id.
func notificationWantedSQL(userParam int) string {
	groups := make([]string, 0, len(notificationGroupTypes))
	for group := range notificationGroupTypes {
		groups = append(groups, group)
	}
	slices.Sort(groups)
	var cases strings.Builder
	for _, group := range groups {
		fmt.Fprintf(&cases, " when n.type in (%s) then '%s'", sqlStringList(notificationGroupTypes[group]), group)
	}
	return fmt.Sprintf(`(not exists (
            select 1 from user_notification_preferences np
            where np.user_id = $%[1]d and (case%[2]s end) = any(np.inbox_off)
        ) and not exists (
            select 1 from user_project_notification_levels nl
            where nl.user_id = $%[1]d and nl.project_id = n.project_id
              and (nl.level = 'muted' or n.type not in (%[3]s))
        ))`, userParam, cases.String(), sqlStringList(personalNotificationTypes))
}

// cleanNotificationGroups sorts the groups and drops repeats. It is false when one does not exist.
func cleanNotificationGroups(groups []string) ([]string, bool) {
	cleaned := make([]string, 0, len(groups))
	for _, group := range groups {
		if _, ok := notificationGroupTypes[group]; !ok {
			return nil, false
		}
		cleaned = append(cleaned, group)
	}
	slices.Sort(cleaned)
	return slices.Compact(cleaned), true
}
