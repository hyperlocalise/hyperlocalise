// Package aipolicy reads whether AI is switched off for a workspace, a team or a project.
//
// Admins switch AI off so that none of their content reaches a model. Off wins: AI runs on a
// project only when its workspace, its owning team and the project itself all leave it on. The web
// app reads the same columns in src/lib/ai/ai-policy.ts.
package aipolicy

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
)

// CodeDisabled is the error code of every refusal, for clients to tell it from a plan or credit one.
const CodeDisabled = "ai_disabled"

// DisabledBy is the widest switch that is off. Empty means AI is on.
type DisabledBy string

// The levels at which AI can be switched off, widest first.
const (
	On        DisabledBy = ""
	Workspace DisabledBy = "workspace"
	Team      DisabledBy = "team"
	Project   DisabledBy = "project"
)

// DB reads the switches.
type DB interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}

// Level is SQL for the widest switch that is off, as a text that is empty when AI is on. The names
// are the query's aliases of organizations, teams and projects.
func Level(organization, team, project string) string {
	return fmt.Sprintf(`case when %s.ai_disabled then 'workspace' when coalesce(%s.ai_disabled, false) then 'team'
        when coalesce(%s.ai_disabled, false) then 'project' else '' end`, organization, team, project)
}

// Read returns the widest switch that is off for a project, or for the workspace alone when
// projectID is empty or is a project of a connected TMS, which has no switch of its own. A caller
// that gets an error must not call a model.
func Read(ctx context.Context, db DB, organizationID, projectID string) (DisabledBy, error) {
	var level string
	err := db.QueryRow(ctx, `
        select `+Level("o", "t", "p")+`
        from organizations o
        left join projects p on p.id = $2 and p.organization_id = o.id
        left join teams t on t.id = p.team_id
        where o.id = $1`, organizationID, projectID).Scan(&level)
	if errors.Is(err, pgx.ErrNoRows) {
		return On, nil
	}
	if err != nil {
		return Workspace, fmt.Errorf("read AI policy: %w", err)
	}
	return DisabledBy(level), nil
}

// JSON is how API answers give the level: null when AI is on.
func (d DisabledBy) JSON() *DisabledBy {
	if d == On {
		return nil
	}
	return &d
}

// Message says who switched AI off, for the person whose request was refused.
func (d DisabledBy) Message() string {
	switch d {
	case Team:
		return "AI is switched off for this project's team."
	case Project:
		return "AI is switched off for this project."
	default:
		return "AI is switched off for this workspace."
	}
}
