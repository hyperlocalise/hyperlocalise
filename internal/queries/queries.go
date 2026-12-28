// Package queries holds the rules for changing a project's queries and their replies: who may, what
// is recorded, who is told. go-svc's REST API and Harmonia both save through it.
//
// Queries are the issue_sheet_* tables, which kept the name of the feature they began as.
package queries

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/contenteditor"
	"github.com/hyperlocalise/hyperlocalise/internal/querylog"
	"github.com/jackc/pgx/v5"
)

// Rules saves changes to queries. Its pool may be a transaction.
type Rules struct {
	Pool contenteditor.Pool
	// AfterCommit, when set, receives the work that must wait for the caller's transaction, such as
	// telling people. The caller runs it with a pool once the transaction commits, and drops it on
	// a rollback. When nil, the work runs at once.
	AfterCommit func(func(ctx context.Context, db contenteditor.DB))
	// NotifyFailed, when set, logs that people could not be told of a change that is saved.
	NotifyFailed func(ctx context.Context, label string, err error)
}

// Actor is the person who makes a change.
type Actor struct {
	UserID, OrganizationID, Role string
}

// CanMutate reports whether the person's workspace role may change queries.
func (a Actor) CanMutate() bool {
	switch a.Role {
	case "admin", "localization_manager", "developer", "translator", "reviewer":
		return true
	default:
		return false
	}
}

// CanChangeReply reports whether the person may change a reply: their own, or anyone's as an admin.
func (a Actor) CanChangeReply(authorUserID string) bool {
	return authorUserID == a.UserID || a.Role == "admin"
}

// Project is a project the person can open.
type Project struct {
	ID, Identifier string
	// GrantScope is what the person may do when they reach the project only through project access
	// grants. Nil is full access: an org-wide role, or the owning team.
	GrantScope *contenteditor.ProjectGrantScope
}

// AllowsEdit reports whether the person's access to the project lets them change a query in this
// language. A query with no language needs edit access to any language. The workspace role is
// checked by [Actor.CanMutate].
func (p Project) AllowsEdit(targetLocale *string) bool {
	if p.GrantScope == nil {
		return true
	}
	if targetLocale == nil || strings.TrimSpace(*targetLocale) == "" {
		return p.GrantScope.AllowsAny(contenteditor.ProjectGrantEdit)
	}
	return p.GrantScope.AllowsLocale(contenteditor.ProjectGrantEdit, strings.TrimSpace(*targetLocale))
}

// InLanguageSQL matches the queries (aliased i) that concern a language, given as an expression that
// goes after "=", such as "$3" or "any($3::text[])". A query about a string that names no language is
// about the string in every language. One with neither is about none of them in particular.
func InLanguageSQL(language string) string {
	return `(i.target_locale = ` + language + ` or (i.target_locale is null and i.translation_key_id is not null))`
}

// changeLog is where an actor's changes to a project's queries are logged for live clients.
func (a Actor) changeLog(projectID string) querylog.Project {
	return querylog.Project{OrganizationID: a.OrganizationID, ID: projectID, UserID: a.UserID}
}

func forbidden() error { return contenteditor.Failure(403, "forbidden", "Forbidden") }

// Missing is the error for a query that is not in the project.
func Missing() error { return contenteditor.Failure(404, "issue_not_found", "Issue not found") }

func (r Rules) after(ctx context.Context, label string, tell func(ctx context.Context, db contenteditor.DB) error) {
	work := func(ctx context.Context, db contenteditor.DB) {
		err := tell(ctx, db)
		switch {
		case err == nil:
		case r.NotifyFailed != nil:
			r.NotifyFailed(ctx, label, err)
		default:
			slog.WarnContext(ctx, "query_notify_failed", "label", label, "error", err)
		}
	}
	if r.AfterCommit != nil {
		r.AfterCommit(work)
		return
	}
	work(ctx, r.Pool)
}

// LockEditable holds a query for the rest of the transaction and checks its language, so that a
// change of language since the request was allowed cannot let a write through. Only a grant depends
// on the language, so it does nothing for anyone else.
func LockEditable(ctx context.Context, tx pgx.Tx, project Project, queryID string) error {
	if project.GrantScope == nil {
		return nil
	}
	var targetLocale *string
	err := tx.QueryRow(ctx, `
        select target_locale from issue_sheet_issues
        where project_id = $1 and id = $2
        for update`, project.ID, queryID).Scan(&targetLocale)
	if errors.Is(err, pgx.ErrNoRows) {
		return Missing()
	}
	if err != nil {
		return err
	}
	if !project.AllowsEdit(targetLocale) {
		return forbidden()
	}
	return nil
}

// RequireAssignable refuses a person who cannot be given work in the project.
func RequireAssignable(ctx context.Context, db contenteditor.DB, organizationID, projectID, userID string) error {
	allowed, err := contenteditor.UserHasIssueProjectAccess(ctx, db, organizationID, projectID, userID)
	if err != nil {
		return err
	}
	if !allowed {
		return contenteditor.Failure(400, "assignee_not_assignable", "Assignee is not assignable to this project")
	}
	return nil
}

// RequireTranslationKey refuses a string that is not in the project.
func RequireTranslationKey(ctx context.Context, db contenteditor.DB, organizationID, projectID, translationKeyID string) error {
	var id string
	err := db.QueryRow(ctx, `
        select id from project_translation_keys
        where id = $1 and organization_id = $2 and project_id = $3
        limit 1`, translationKeyID, organizationID, projectID).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return contenteditor.Failure(400, "translation_key_not_found", "Translation key not found in this project")
	}
	return err
}

// recordActivity adds an entry to a query's feed.
func recordActivity(ctx context.Context, tx pgx.Tx, actor Actor, projectID, queryID, kind string, payload map[string]any) error {
	raw, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
        insert into issue_sheet_activities (
            organization_id, project_id, issue_id, actor_user_id, type, payload, created_at
        ) values ($1, $2, $3, $4, $5, $6::jsonb, clock_timestamp())`,
		actor.OrganizationID, projectID, queryID, actor.UserID, kind, string(raw)); err != nil {
		return fmt.Errorf("record query activity: %w", err)
	}
	return nil
}

func subscribe(ctx context.Context, db contenteditor.DB, organizationID, projectID, queryID, userID string) error {
	_, err := db.Exec(ctx, `
        insert into issue_sheet_subscriptions (organization_id, project_id, issue_id, user_id)
        values ($1, $2, $3, $4)
        on conflict do nothing`, organizationID, projectID, queryID, userID)
	return err
}

// subscribeMembers makes the people who can open the project watch a query, and leaves out others.
func subscribeMembers(ctx context.Context, db contenteditor.DB, organizationID, projectID, queryID string, userIDs []string) error {
	for _, userID := range userIDs {
		if userID == "" {
			continue
		}
		allowed, err := contenteditor.UserHasIssueProjectAccess(ctx, db, organizationID, projectID, userID)
		if err != nil {
			return err
		}
		if !allowed {
			continue
		}
		if err := subscribe(ctx, db, organizationID, projectID, queryID, userID); err != nil {
			return err
		}
	}
	return nil
}

func filled(value *string) string {
	if value == nil {
		return ""
	}
	return strings.TrimSpace(*value)
}

func sameID(a, b *string) bool {
	return (a == nil) == (b == nil) && (a == nil || *a == *b)
}
