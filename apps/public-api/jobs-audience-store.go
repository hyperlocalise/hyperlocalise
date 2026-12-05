package main

import (
	"context"
	"errors"
	"fmt"
	"sort"

	"github.com/jackc/pgx/v5"
)

// jobAssigneesError is a create request whose assignees cannot be used, answered 400
// invalid_job_assignees as the web app answers it.
type jobAssigneesError struct{ Message string }

func (e jobAssigneesError) Error() string { return e.Message }

// taskAudienceError is an assignee that is not of the workspace, answered 400
// invalid_task_audience as validateTaskAudience does in the web app.
type taskAudienceError struct{ Message string }

func (e taskAudienceError) Error() string { return e.Message }

// taskAudienceEntry is one row of job_audience_entries.
type taskAudienceEntry struct {
	Kind   string
	UserID string
	TeamID string
	Roles  []string
}

func (e taskAudienceEntry) key() string {
	if e.Kind == "user" {
		return "user:" + e.UserID
	}
	return "team:" + e.TeamID
}

// resolveTaskAudience names each assignee's user or team, as the web app's
// resolvePublicTaskAssignees and validateTaskAudience do: a person is a workspace member by
// email, a team a team of the workspace. A repeated assignee keeps its first place and its last
// roles.
func resolveTaskAudience(ctx context.Context, db queryRower, organizationID string, assignees []jobAssignee) ([]taskAudienceEntry, error) {
	entries := make([]taskAudienceEntry, 0, len(assignees))
	index := map[string]int{}
	for _, assignee := range assignees {
		entry := taskAudienceEntry{Roles: assignee.Roles}
		if assignee.Email != nil {
			entry.Kind = "user"
			err := db.QueryRow(ctx, `SELECT u.id FROM users u
				JOIN organization_memberships om ON om.user_id = u.id
				WHERE lower(u.email) = lower($2) AND om.organization_id = $1
				LIMIT 1`, organizationID, *assignee.Email).Scan(&entry.UserID)
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, errJobOwnerNotFound
			}
			if err != nil {
				return nil, fmt.Errorf("find assignee: %w", err)
			}
		} else {
			entry.Kind = "team"
			var found bool
			if err := db.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM teams WHERE id = $2::uuid AND organization_id = $1)`,
				organizationID, *assignee.TeamID).Scan(&found); err != nil {
				return nil, fmt.Errorf("find assignee team: %w", err)
			}
			if !found {
				return nil, taskAudienceError{"Every team must be a team of the workspace"}
			}
			entry.TeamID = *assignee.TeamID
		}
		if at, seen := index[entry.key()]; seen {
			entries[at].Roles = entry.Roles
			continue
		}
		index[entry.key()] = len(entries)
		entries = append(entries, entry)
	}
	return entries, nil
}

// insertTaskAudience writes a new task's audience in its place order.
func insertTaskAudience(ctx context.Context, tx pgx.Tx, organizationID, jobID string, entries []taskAudienceEntry) error {
	for position, entry := range entries {
		var userID, teamID *string
		if entry.Kind == "user" {
			userID = &entry.UserID
		} else {
			teamID = &entry.TeamID
		}
		var roles []string
		if len(entry.Roles) > 0 {
			roles = sortedUnique(entry.Roles)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO job_audience_entries
				(organization_id, job_id, position, kind, user_id, team_id, roles)
			VALUES ($1, $2, $3, $4::job_audience_entry_kind, $5::uuid, $6::uuid, $7::organization_membership_role[])`,
			organizationID, jobID, position, entry.Kind, userID, teamID, roles); err != nil {
			return fmt.Errorf("insert task audience: %w", err)
		}
	}
	return nil
}

// taskAssignmentColumns is a new job's assignment_mode, auto_strategy and claim_within_hours:
// direct without an audience, else claim unless auto is asked for, an auto task least busy unless
// another strategy is named.
func taskAssignmentColumns(input jobCreate, audience []taskAudienceEntry) (string, *string, *int) {
	if audience == nil {
		return "direct", nil, nil
	}
	mode := "claim"
	var strategy *string
	var claimWithin *int
	if input.Assignment != nil {
		mode = input.Assignment.Mode
		claimWithin = input.Assignment.ClaimWithinHours
		if mode == "auto" {
			chosen := "least_busy"
			if input.Assignment.Strategy != nil {
				chosen = *input.Assignment.Strategy
			}
			strategy = &chosen
		}
	}
	return mode, strategy, claimWithin
}

// taskAssignmentSummary is the web app's taskAssignmentSummary for job activity: counts and the
// roles, never who.
func taskAssignmentSummary(mode string, audience []taskAudienceEntry) map[string]any {
	people, teams := 0, 0
	roleSet := map[string]bool{}
	for _, entry := range audience {
		if entry.Kind == "user" {
			people++
		} else {
			teams++
		}
		for _, role := range entry.Roles {
			roleSet[role] = true
		}
	}
	roles := make([]string, 0, len(roleSet))
	for role := range roleSet {
		roles = append(roles, role)
	}
	sort.Strings(roles)
	return map[string]any{"mode": mode, "people": people, "teams": teams, "roles": roles}
}
