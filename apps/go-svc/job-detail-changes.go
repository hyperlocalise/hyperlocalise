package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
)

// A job's Activity says what a field was and what it is now. The web app writes the same rows
// (job-detail-changes.ts), so a change to a payload belongs in both.

// jobAssignee is who has a job, or who may take it. A nil one is nobody.
type jobAssignee struct {
	// Kind is `user`, `agent`, or `audience` for a task that waits for one of several people.
	Kind    string   `json:"kind"`
	UserID  string   `json:"userId,omitempty"`
	UserIDs []string `json:"userIds,omitempty"`
	TeamIDs []string `json:"teamIds,omitempty"`
}

func sameJobAssignee(a, b *jobAssignee) bool {
	if a == nil || b == nil {
		return a == b
	}
	return a.Kind == b.Kind && a.UserID == b.UserID &&
		slices.Equal(a.UserIDs, b.UserIDs) && slices.Equal(a.TeamIDs, b.TeamIDs)
}

// readJobAssignee reads who has the job as the transaction sees it. It is nil for a job that is
// not there, so callers that check for it later still can.
func readJobAssignee(ctx context.Context, tx pgx.Tx, jobID string) (*jobAssignee, error) {
	var owner, assigneeType *string
	var userIDs, teamIDs []string
	err := tx.QueryRow(ctx, `
        select j.owner_user_id::text, j.assignee_type::text,
            array(select e.user_id::text from job_audience_entries e
                where e.job_id = j.id and e.user_id is not null order by e.position),
            array(select e.team_id::text from job_audience_entries e
                where e.job_id = j.id and e.team_id is not null order by e.position)
        from jobs j where j.id = $1`, jobID).Scan(&owner, &assigneeType, &userIDs, &teamIDs)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read job assignee: %w", err)
	}
	switch {
	case owner != nil:
		return &jobAssignee{Kind: "user", UserID: *owner}, nil
	case assigneeType != nil && *assigneeType == "agent":
		return &jobAssignee{Kind: "agent"}, nil
	case len(userIDs)+len(teamIDs) > 0:
		return &jobAssignee{Kind: "audience", UserIDs: userIDs, TeamIDs: teamIDs}, nil
	}
	return nil, nil
}

// recordJobAssigneeChange lists a new assignee in the job's Activity, unless it is who had the
// job before. It must run after the job and its audience are written.
func recordJobAssigneeChange(ctx context.Context, tx pgx.Tx, actor projectActor, jobID string, before *jobAssignee) error {
	after, err := readJobAssignee(ctx, tx, jobID)
	if err != nil {
		return err
	}
	if sameJobAssignee(before, after) {
		return nil
	}
	return insertJobEventWithPayload(ctx, tx, actor, jobID, jobDetailsChangedEvent,
		map[string]any{"field": "assignee", "from": before, "to": after})
}

// jobDetailsBefore is what a job's fields were before an edit.
type jobDetailsBefore struct {
	title, description string
	dueAt              *time.Time
}

// recordJobFieldChanges lists a new title, description or due date in the job's Activity, unless
// it is the same as before. A description can be as long as a page, so only that it changed is kept.
func recordJobFieldChanges(ctx context.Context, tx pgx.Tx, actor projectActor, jobID string, before jobDetailsBefore, changes bulkJobChanges) error {
	var payloads []map[string]any
	if changes.title != nil && *changes.title != before.title {
		payloads = append(payloads, map[string]any{"field": "title", "from": optionalJobText(before.title), "to": *changes.title})
	}
	if changes.description != nil && *changes.description != before.description {
		payloads = append(payloads, map[string]any{"field": "description"})
	}
	if changes.dueAtSet && !sameOptionalTime(before.dueAt, changes.dueAt) {
		payloads = append(payloads, map[string]any{"field": "due_date",
			"from": formatOptionalPublicJobTime(before.dueAt), "to": formatOptionalPublicJobTime(changes.dueAt)})
	}
	for _, payload := range payloads {
		if err := insertJobEventWithPayload(ctx, tx, actor, jobID, jobDetailsChangedEvent, payload); err != nil {
			return err
		}
	}
	return nil
}

func optionalJobText(value string) *string {
	if value == "" {
		return nil
	}
	return &value
}

func sameOptionalTime(a, b *time.Time) bool {
	if a == nil || b == nil {
		return a == b
	}
	return a.Equal(*b)
}

// jobEventNames names the people and teams that a job's assignee changes point to, by id. People
// who left the workspace keep their name, as they do in the rest of the history.
type jobEventNames struct {
	Users map[string]string `json:"users"`
	Teams map[string]string `json:"teams"`
}

func (api *projectAPI) loadJobEventNames(ctx context.Context, organizationID string, events []jobEventRecord) (jobEventNames, error) {
	names := jobEventNames{Users: map[string]string{}, Teams: map[string]string{}}
	var userIDs, teamIDs []string
	for _, event := range events {
		if event.Type != jobDetailsChangedEvent {
			continue
		}
		var field struct {
			Field string `json:"field"`
		}
		if json.Unmarshal(event.Payload, &field) != nil || field.Field != "assignee" {
			continue
		}
		var change struct {
			From *jobAssignee `json:"from"`
			To   *jobAssignee `json:"to"`
		}
		if json.Unmarshal(event.Payload, &change) != nil {
			continue
		}
		for _, assignee := range []*jobAssignee{change.From, change.To} {
			if assignee == nil {
				continue
			}
			if assignee.UserID != "" {
				userIDs = append(userIDs, assignee.UserID)
			}
			userIDs = append(userIDs, assignee.UserIDs...)
			teamIDs = append(teamIDs, assignee.TeamIDs...)
		}
	}
	if len(userIDs)+len(teamIDs) == 0 {
		return names, nil
	}
	rows, err := api.pool.Query(ctx, `
        select 'user', u.id::text, coalesce(nullif(trim(concat_ws(' ', u.first_name, u.last_name)), ''), u.email)
        from users u where u.id = any($2::text[]::uuid[])
        union all
        select 'team', t.id::text, t.name
        from teams t where t.organization_id = $1 and t.id = any($3::text[]::uuid[])`,
		organizationID, userIDs, teamIDs)
	if err != nil {
		return names, fmt.Errorf("list job event names: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var kind, id, name string
		if err := rows.Scan(&kind, &id, &name); err != nil {
			return names, fmt.Errorf("scan job event name: %w", err)
		}
		if kind == "user" {
			names.Users[id] = name
		} else {
			names.Teams[id] = name
		}
	}
	if err := rows.Err(); err != nil {
		return names, fmt.Errorf("list job event names: %w", err)
	}
	return names, nil
}
