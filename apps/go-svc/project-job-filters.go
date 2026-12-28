package main

import (
	"fmt"
	"net/url"
	"slices"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/taskaudience"
)

const (
	// maxJobFilterValues is the most values of one filter a jobs list takes.
	maxJobFilterValues = 100

	jobAssigneeMe    = "me"
	jobAssigneeNone  = "none"
	jobAssigneeAgent = "agent"

	jobDueOverdue = "overdue"
	jobDueNone    = "none"
)

// jobPlanFilter narrows a jobs list by who works on a job, in which languages, by when and how far
// it is. Values of one filter widen the list, and filters narrow it.
type jobPlanFilter struct {
	locales   []string
	assignees []string
	due       []jobDueFilter
	progress  []string
}

// jobDueFilter is one of the words above, or a period. Its start counts and its end doesn't, and
// either can be open.
type jobDueFilter struct {
	word     string
	from, to *time.Time
}

// parseJobPlanFilter reads four query parameters, which may each repeat:
//
//	locale=<target language>
//	assignee=<user id>, me, agent or none
//	due=overdue, none or <from>..<to>, two RFC 3339 times
//	progress=not_started, translating, to_review or done
//
// The days of a period are the reader's, so the app works out when they start.
func parseJobPlanFilter(values url.Values) (jobPlanFilter, []jobQueryIssue) {
	var filter jobPlanFilter
	var issues []jobQueryIssue
	read := func(key, message string, add func(value string) bool) {
		raw := values[key]
		if len(raw) > maxJobFilterValues || slices.ContainsFunc(raw, func(value string) bool { return !add(value) }) {
			issues = append(issues, jobQueryIssue{Path: []any{key}, Message: message})
		}
	}
	read("locale", "Expected a language code", func(value string) bool {
		filter.locales = append(filter.locales, value)
		return value != "" && len(value) <= jobParamMaxLength
	})
	read("assignee", "Expected a user id, me, agent or none", func(value string) bool {
		filter.assignees = append(filter.assignees, value)
		return value == jobAssigneeMe || value == jobAssigneeAgent || value == jobAssigneeNone || isUUID36(value)
	})
	read("due", "Expected overdue, none or two times, as <from>..<to>", func(value string) bool {
		due, ok := parseJobDueFilter(value)
		filter.due = append(filter.due, due)
		return ok
	})
	read("progress", "Expected not_started, translating, to_review or done", func(value string) bool {
		filter.progress = append(filter.progress, value)
		return slices.Contains(jobProgressValues, value)
	})
	return filter, issues
}

func parseJobDueFilter(value string) (jobDueFilter, bool) {
	if value == jobDueOverdue || value == jobDueNone {
		return jobDueFilter{word: value}, true
	}
	from, to, found := strings.Cut(value, "..")
	if !found || (from == "" && to == "") {
		return jobDueFilter{}, false
	}
	var due jobDueFilter
	for _, end := range []struct {
		raw  string
		dest **time.Time
	}{{from, &due.from}, {to, &due.to}} {
		if end.raw == "" {
			continue
		}
		at, err := time.Parse(time.RFC3339, end.raw)
		if err != nil {
			return jobDueFilter{}, false
		}
		*end.dest = &at
	}
	return due, true
}

// jobTargetLocalesSQL is a job's target languages as a JSON array: the ones the job lists show
// (getJobTargetLocaleIds in the web app's job-row.tsx).
const jobTargetLocalesSQL = `case
                when jsonb_typeof(e.target_locales) = 'array' and e.target_locales <> '[]'::jsonb then e.target_locales
                when coalesce(r.target_locale, '') <> '' then jsonb_build_array(r.target_locale)
                else j.input_payload->'targetLocales' end`

const jobDueAtSQL = "coalesce(e.due_date, j.due_at)"

// conditions matches jobs (aliased j, with their details joined as in jobRecordFromSQL) by everything
// but progress, which jobProgressCondition matches among the jobs that are left.
func (f jobPlanFilter) conditions(actor projectActor, args []any, now time.Time) ([]string, []any) {
	var conditions []string
	arg := func(value any) int {
		args = append(args, value)
		return len(args)
	}
	if len(f.locales) > 0 {
		conditions = append(conditions, fmt.Sprintf("(%s) ?| $%d::text[]", jobTargetLocalesSQL, arg(f.locales)))
	}
	// Left out for a vendor: who else has work is the workspace's business.
	if len(f.assignees) > 0 && !actor.isVendor() {
		var anyOf []string
		var userIDs []string
		for _, assignee := range f.assignees {
			switch assignee {
			case jobAssigneeMe:
				userIDs = append(userIDs, actor.userID)
			case jobAssigneeAgent:
				anyOf = append(anyOf, "j.assignee_type = 'agent'")
			case jobAssigneeNone:
				anyOf = append(anyOf, `(j.owner_user_id is null and j.assignee_type is distinct from 'agent'
                and coalesce(j.owner_team_id, `+taskaudience.VendorTeamSQL+`) is null
                and coalesce(e.assigned_users, '[]'::jsonb) = '[]'::jsonb)`)
			default:
				userIDs = append(userIDs, assignee)
			}
		}
		if len(userIDs) > 0 {
			anyOf = append(anyOf, fmt.Sprintf(
				"(j.owner_user_id = any($%d::uuid[]) and j.assignee_type is distinct from 'agent')", arg(userIDs)))
		}
		conditions = append(conditions, "("+strings.Join(anyOf, " or ")+")")
	}
	if len(f.due) > 0 {
		anyOf := make([]string, len(f.due))
		for i, due := range f.due {
			switch due.word {
			case jobDueNone:
				anyOf[i] = jobDueAtSQL + " is null"
			case jobDueOverdue:
				// Finished work is never late.
				anyOf[i] = fmt.Sprintf("(%s < $%d and j.status not in ('succeeded', 'cancelled'))", jobDueAtSQL, arg(now))
			default:
				var ends []string
				if due.from != nil {
					ends = append(ends, fmt.Sprintf("%s >= $%d", jobDueAtSQL, arg(*due.from)))
				}
				if due.to != nil {
					ends = append(ends, fmt.Sprintf("%s < $%d", jobDueAtSQL, arg(*due.to)))
				}
				anyOf[i] = "(" + strings.Join(ends, " and ") + ")"
			}
		}
		conditions = append(conditions, "("+strings.Join(anyOf, " or ")+")")
	}
	return conditions, args
}
