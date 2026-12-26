// Package jobwrite writes `jobs` rows and records their changes (creation, a new status, assignee,
// due date, urgency, title or description) in job_change_events in the same transaction, so outbound
// webhooks, Job changed workflows and the `job_available` notice hear about every change and never
// about one that rolled back.
//
// The web app does the same in src/lib/job-change-events/job-writes.ts and the public API in
// apps/public-api/jobs-store.go. Keep them in step.
package jobwrite

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

// Change event types, as job-change-events-contract.ts names them.
const (
	EventCreated         = "job.created"
	EventStatusChanged   = "job.status_changed"
	EventAssigneeChanged = "job.assignee_changed"
	EventDueDateChanged  = "job.due_date_changed"
	EventUrgencyChanged  = "job.urgency_changed"
	EventDetailsChanged  = "job.details_changed"
)

// Row is a job as a change event sees it.
type Row struct {
	ID             string
	OrganizationID string
	ProjectID      *string
	Kind           string
	Status         string
	OwnerUserID    *string
	AssigneeType   *string
	DueAt          *time.Time
	// Urgency is whether the job is marked as urgent, and which of its files are. Only its changes matter.
	Urgency     string
	Title       *string
	Description *string
}

// ChangeTypes names what changed between two states of one job.
func ChangeTypes(before, after Row) []string {
	var types []string
	if before.Status != after.Status {
		types = append(types, EventStatusChanged)
	}
	if !SameOptionalString(before.OwnerUserID, after.OwnerUserID) || !SameOptionalString(before.AssigneeType, after.AssigneeType) {
		types = append(types, EventAssigneeChanged)
	}
	if !sameOptionalTime(before.DueAt, after.DueAt) {
		types = append(types, EventDueDateChanged)
	}
	if before.Urgency != after.Urgency {
		types = append(types, EventUrgencyChanged)
	}
	if !SameOptionalString(before.Title, after.Title) || !SameOptionalString(before.Description, after.Description) {
		types = append(types, EventDetailsChanged)
	}
	return types
}

// SameOptionalString reports whether two optional strings are both unset or equal.
func SameOptionalString(a, b *string) bool {
	if a == nil || b == nil {
		return a == b
	}
	return *a == *b
}

func sameOptionalTime(a, b *time.Time) bool {
	if a == nil || b == nil {
		return a == b
	}
	return a.Equal(*b)
}

// trackedColumnsAs reads what a change event compares, from the jobs row aliased j, under names, so
// one statement can return a row before and after its update.
const trackedColumnsAs = `j.id as t_id, j.organization_id::text as t_organization_id, j.project_id as t_project_id,
            j.kind::text as t_kind, j.status::text as t_status, j.owner_user_id::text as t_owner_user_id,
            j.assignee_type::text as t_assignee_type, j.due_at as t_due_at,
            j.is_urgent::text || array_to_string(j.urgent_source_file_ids, ',') as t_urgency,
            j.input_payload->'metadata'->>'title' as t_title,
            j.input_payload->'metadata'->>'description' as t_description`

// UpdateTracked runs `update jobs j set <set> where <where>` in tx and records each change of each
// row it changed. set and where use the alias j and share the positional args. One statement locks
// the matching rows, keeps them as they were and updates them, so set may use args that where does
// not. actorUserID, when not empty, is the person making the change, so they are not told about
// their own change. It returns the rows as they are after the update, ordered by ID.
func UpdateTracked(ctx context.Context, tx pgx.Tx, actorUserID, set, where string, args ...any) ([]Row, error) {
	rows, err := tx.Query(ctx, `
        with before as (
            select `+trackedColumnsAs+` from jobs j where `+where+` for update of j
        ), after as (
            update jobs j set version = j.version + 1, `+set+` from before b where j.id = b.t_id
            returning `+trackedColumnsAs+`
        )
        select b.t_id, b.t_organization_id, b.t_project_id, b.t_kind, b.t_status, b.t_owner_user_id,
            b.t_assignee_type, b.t_due_at, b.t_urgency, b.t_title, b.t_description,
            a.t_id, a.t_organization_id, a.t_project_id, a.t_kind, a.t_status, a.t_owner_user_id,
            a.t_assignee_type, a.t_due_at, a.t_urgency, a.t_title, a.t_description
        from after a join before b on b.t_id = a.t_id
        order by a.t_id`, args...)
	if err != nil {
		return nil, fmt.Errorf("update jobs: %w", err)
	}
	type change struct{ before, after Row }
	changes := []change{}
	for rows.Next() {
		var c change
		if err := rows.Scan(
			&c.before.ID, &c.before.OrganizationID, &c.before.ProjectID, &c.before.Kind, &c.before.Status,
			&c.before.OwnerUserID, &c.before.AssigneeType, &c.before.DueAt, &c.before.Urgency, &c.before.Title, &c.before.Description,
			&c.after.ID, &c.after.OrganizationID, &c.after.ProjectID, &c.after.Kind, &c.after.Status,
			&c.after.OwnerUserID, &c.after.AssigneeType, &c.after.DueAt, &c.after.Urgency, &c.after.Title, &c.after.Description,
		); err != nil {
			rows.Close()
			return nil, fmt.Errorf("scan updated job: %w", err)
		}
		changes = append(changes, c)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("update jobs: %w", err)
	}

	updated := make([]Row, 0, len(changes))
	for _, c := range changes {
		for _, changeType := range ChangeTypes(c.before, c.after) {
			if err := insertChange(ctx, tx, changeType, &c.before.Status, c.after, actorUserID); err != nil {
				return nil, err
			}
		}
		updated = append(updated, c.after)
	}
	return updated, nil
}

// RecordCreated records job.created for a job tx just inserted, as the web app's insertJobs does.
func RecordCreated(ctx context.Context, tx pgx.Tx, created Row, actorUserID string) error {
	return insertChange(ctx, tx, EventCreated, nil, created, actorUserID)
}

func insertChange(ctx context.Context, tx pgx.Tx, changeType string, fromStatus *string, after Row, actorUserID string) error {
	var actor *string
	if strings.TrimSpace(actorUserID) != "" {
		actor = &actorUserID
	}
	if _, err := tx.Exec(ctx, `insert into job_change_events
            (organization_id, job_id, project_id, kind, type, from_status, to_status, assignee_type, actor_user_id)
        values ($1, $2, $3, $4::job_kind, $5, $6::job_status, $7::job_status, $8::job_assignee_type, $9::uuid)`,
		after.OrganizationID, after.ID, after.ProjectID, after.Kind, changeType, fromStatus, after.Status,
		after.AssigneeType, actor); err != nil {
		return fmt.Errorf("record job change event: %w", err)
	}
	return nil
}
