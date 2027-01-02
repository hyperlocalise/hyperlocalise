package queries

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/contenteditor"
	"github.com/hyperlocalise/hyperlocalise/internal/querylog"
	"github.com/jackc/pgx/v5"
)

// NewQuery is a query to create. Only the title is required.
type NewQuery struct {
	// ID is the id a client chose, or empty for a new one.
	ID                 string
	Title, Description string
	// IssueType and Status default to a general question that is open.
	IssueType, Status                                      string
	TargetLocale, SourcePath, SegmentID                    *string
	TranslationKeyID, LinkedCommentID, LinkedAgentRunID    *string
	LinkKind, LinkLabel, LinkURL, ExternalRef, TemplateKey *string
	AssigneeUserID                                         *string
	Priority                                               string
	// Values are the custom columns, by key.
	Values map[string]json.RawMessage
}

// Created names a query that was just made.
type Created struct{ ID, Identifier string }

// Create saves a new query, and tells its assignee and, for a mistake in the source, the managers.
func (r Rules) Create(ctx context.Context, actor Actor, project Project, query NewQuery) (Created, error) {
	if !actor.CanMutate() || !project.AllowsEdit(query.TargetLocale) {
		return Created{}, forbidden()
	}
	query.Title = strings.TrimSpace(query.Title)
	if query.Title == "" {
		return Created{}, contenteditor.Failure(400, "invalid_issue_sheet_issue_payload", "Title is required")
	}
	if query.IssueType == "" {
		query.IssueType = "general_question"
	}
	if query.Status == "" {
		query.Status = "open"
	}
	var created Created
	err := pgx.BeginFunc(ctx, r.Pool, func(tx pgx.Tx) error {
		if keyID := filled(query.TranslationKeyID); keyID != "" {
			if err := RequireTranslationKey(ctx, tx, actor.OrganizationID, project.ID, keyID); err != nil {
				return err
			}
		}
		if assignee := filled(query.AssigneeUserID); assignee != "" {
			if err := RequireAssignable(ctx, tx, actor.OrganizationID, project.ID, assignee); err != nil {
				return err
			}
		}
		var err error
		created, err = insertQuery(ctx, tx, actor, project.ID, query)
		return err
	})
	if err != nil {
		return Created{}, err
	}

	if assignee := filled(query.AssigneeUserID); assignee != "" {
		r.after(ctx, "assigned", func(ctx context.Context, db contenteditor.DB) error {
			return notifyAssigned(ctx, db, actor, project.ID, created.ID, query.Title, assignee)
		})
	}
	if query.IssueType == "source_mistake" {
		r.after(ctx, "source_mistake_raised", func(ctx context.Context, db contenteditor.DB) error {
			return notifySourceMistake(ctx, db, actor, project.ID, created.ID, query.Title)
		})
	}
	return created, nil
}

func insertQuery(ctx context.Context, tx pgx.Tx, actor Actor, projectID string, query NewQuery) (Created, error) {
	if err := EnsureStarterColumns(ctx, tx, actor.OrganizationID, projectID, actor.UserID); err != nil {
		return Created{}, err
	}
	last, projectIdentifier, err := ReserveNumbers(ctx, tx, projectID, 1)
	if err != nil {
		return Created{}, err
	}
	id, err := newID(ctx, tx, "issue_sheet_issues", query.ID)
	if err != nil {
		return Created{}, err
	}
	created := Created{Identifier: fmt.Sprintf("%s-%d", projectIdentifier, last)}
	if err := tx.QueryRow(ctx, `
        insert into issue_sheet_issues (
            identifier, number, organization_id, project_id, title, description, issue_type, status,
            target_locale, source_path, segment_id, translation_key_id, linked_comment_id, linked_agent_run_id,
            link_kind, link_label, link_url, external_ref, template_key, reporter_user_id, assignee_user_id, resolved_at, id
        ) values (
            $1, $2, $3, $4, $5, $6, $7, $8,
            $9, $10, $11, $12, $13, $14,
            $15, $16, $17, $18, $19, $20, $21, $22, $23
        )
        returning id`,
		created.Identifier, last, actor.OrganizationID, projectID, query.Title, query.Description, query.IssueType, query.Status,
		query.TargetLocale, query.SourcePath, query.SegmentID, query.TranslationKeyID, query.LinkedCommentID, query.LinkedAgentRunID,
		query.LinkKind, query.LinkLabel, query.LinkURL, query.ExternalRef, query.TemplateKey, actor.UserID, query.AssigneeUserID,
		resolvedAt(query.Status), id,
	).Scan(&created.ID); err != nil {
		return Created{}, err
	}
	if err := recordActivity(ctx, tx, actor, projectID, created.ID, "issue_created", map[string]any{}); err != nil {
		return Created{}, err
	}
	if err := subscribe(ctx, tx, actor.OrganizationID, projectID, created.ID, actor.UserID); err != nil {
		return Created{}, err
	}
	if assignee := query.AssigneeUserID; assignee != nil && *assignee != "" && *assignee != actor.UserID {
		if err := subscribe(ctx, tx, actor.OrganizationID, projectID, created.ID, *assignee); err != nil {
			return Created{}, err
		}
	}
	if query.Priority != "" {
		if err := writeValue(ctx, tx, actor, projectID, created.ID, PriorityColumn, json.RawMessage(strconv.Quote(query.Priority))); err != nil {
			return Created{}, err
		}
	}
	for columnKey, value := range query.Values {
		if columnKey == PriorityColumn {
			continue
		}
		if err := writeValue(ctx, tx, actor, projectID, created.ID, columnKey, value); err != nil {
			return Created{}, err
		}
	}
	return created, actor.changeLog(projectID).Changed(ctx, tx, querylog.Query, created.ID)
}

// newID is the id for a new row: the one a client chose, when no row has it yet, or a fresh one.
func newID(ctx context.Context, tx pgx.Tx, table, chosen string) (string, error) {
	if chosen == "" {
		return uuid.NewString(), nil
	}
	var taken bool
	if err := tx.QueryRow(ctx, `select exists (select 1 from `+table+` where id = $1)`, chosen).Scan(&taken); err != nil {
		return "", err
	}
	if taken {
		return "", contenteditor.Failure(409, "id_taken", "Another one already has this id")
	}
	return chosen, nil
}

// RecordCreated adds a new query to the workspace's activity log, in its transaction. go-svc sends
// the same event through its queue instead.
func RecordCreated(ctx context.Context, tx pgx.Tx, actor Actor, projectID string, created Created) error {
	payload, err := json.Marshal(map[string]any{
		"identifier": created.Identifier, "name": created.Identifier,
		"projectId": projectID, "queryId": created.ID, "source": "manual",
	})
	if err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
        insert into organization_activity_events (
            organization_id, actor_kind, actor_user_id, event_type, target_kind, target_id, payload
        ) values ($1, 'user', $2, 'query_created', 'query', $3, $4::jsonb)`,
		actor.OrganizationID, actor.UserID, created.ID, string(payload)); err != nil {
		return fmt.Errorf("record a new query: %w", err)
	}
	return nil
}

// ReserveNumbers takes the next numbers for a project's queries. It returns the last of them, and
// the project's identifier, which a query's own identifier starts with.
func ReserveNumbers(ctx context.Context, tx pgx.Tx, projectID string, count int) (last int, projectIdentifier string, err error) {
	err = tx.QueryRow(ctx, `
        update projects set
            issue_number_seq = greatest(
                issue_number_seq,
                coalesce((select max(number) from issue_sheet_issues where project_id = $1), 0)
            ) + $2,
            updated_at = now()
        where id = $1
        returning issue_number_seq, identifier`, projectID, count).Scan(&last, &projectIdentifier)
	return last, projectIdentifier, err
}

// resolvedAt is when a query that gets this status was settled: now, or nil when it is still open.
func resolvedAt(status string) *time.Time {
	if status != "resolved" && status != "wont_fix" {
		return nil
	}
	now := time.Now().UTC()
	return &now
}

// Nullable is a field that a change may leave alone, clear, or set.
type Nullable struct {
	Present bool
	Value   *string
}

// UnmarshalJSON tells a field that is left out from one that is null.
func (n *Nullable) UnmarshalJSON(data []byte) error {
	n.Present = true
	return json.Unmarshal(data, &n.Value)
}

// Change is an edit to a query. A field that is nil or not present stays as it is.
type Change struct {
	Title, Description, IssueType, Status *string
	TargetLocale, SourcePath, SegmentID   Nullable
	TranslationKeyID, AssigneeUserID      Nullable
	LinkKind, LinkLabel, LinkURL          Nullable
	// BaseTitle and BaseDescription are the texts the person started from, or nil when the client
	// does not say. A change over another text is then refused.
	BaseTitle, BaseDescription *string
}

// Before is what a query held when it was locked for a change.
type Before struct {
	Title, Status, IssueType string
	AssigneeUserID           *string
}

// Update saves an edit to a query, and tells the people who watch it.
func (r Rules) Update(ctx context.Context, actor Actor, project Project, queryID string, change Change) error {
	missing := func() error {
		return contenteditor.Failure(400, "issue_sheet_issue_not_found", "Issue not found")
	}
	// Nor may a query move to a language they cannot edit.
	if !actor.CanMutate() || (change.TargetLocale.Present && !project.AllowsEdit(change.TargetLocale.Value)) {
		return forbidden()
	}
	var before Before
	var description string
	err := pgx.BeginFunc(ctx, r.Pool, func(tx pgx.Tx) error {
		if assignee := filled(change.AssigneeUserID.Value); assignee != "" {
			if err := RequireAssignable(ctx, tx, actor.OrganizationID, project.ID, assignee); err != nil {
				return err
			}
		}
		if keyID := filled(change.TranslationKeyID.Value); keyID != "" {
			if err := RequireTranslationKey(ctx, tx, actor.OrganizationID, project.ID, keyID); err != nil {
				return err
			}
		}
		if err := LockEditable(ctx, tx, project, queryID); err != nil {
			return err
		}
		err := tx.QueryRow(ctx, `
            select status, issue_type, assignee_user_id, title, description
            from issue_sheet_issues
            where organization_id = $1 and project_id = $2 and id = $3
            for update`, actor.OrganizationID, project.ID, queryID,
		).Scan(&before.Status, &before.IssueType, &before.AssigneeUserID, &before.Title, &description)
		if errors.Is(err, pgx.ErrNoRows) {
			return missing()
		}
		if err != nil {
			return err
		}
		if replacesUnseen(change.BaseTitle, change.Title, before.Title) {
			return contenteditor.Failure(409, "query_text_changed", "Someone changed this title since you opened the query")
		}
		if replacesUnseen(change.BaseDescription, change.Description, description) {
			return contenteditor.Failure(409, "query_text_changed", "Someone changed this description since you opened the query")
		}
		return WriteChange(ctx, tx, actor, project.ID, queryID, before, change)
	})
	if err != nil {
		return err
	}
	r.TellOfChange(ctx, actor, project.ID, queryID, before, change)
	return nil
}

// replacesUnseen reports whether saving next would replace a text that its writer has not seen.
// Space at the ends does not count: a client can show a text before the server has trimmed it.
func replacesUnseen(base, next *string, current string) bool {
	if base == nil || next == nil {
		return false
	}
	current = strings.TrimSpace(current)
	return current != strings.TrimSpace(*base) && current != strings.TrimSpace(*next)
}

// WriteChange saves an edit to a query that the caller holds, and records what changed in its feed.
func WriteChange(ctx context.Context, tx pgx.Tx, actor Actor, projectID, queryID string, before Before, change Change) error {
	sets, args := change.assignments(actor.OrganizationID, projectID, queryID)
	if len(sets) == 0 {
		return contenteditor.Failure(400, "invalid_issue_sheet_issue_payload", "At least one field must be provided")
	}
	// The time after the lock, not of the transaction's start, so that a later change is never older:
	// live sync orders a query's versions by it.
	if _, err := tx.Exec(ctx, `
        update issue_sheet_issues set updated_at = clock_timestamp(), `+strings.Join(sets, ", ")+`
        where organization_id = $1 and project_id = $2 and id = $3`, args...); err != nil {
		return err
	}
	if err := actor.changeLog(projectID).Changed(ctx, tx, querylog.Query, queryID); err != nil {
		return err
	}
	if change.Status != nil && *change.Status != before.Status {
		if err := recordActivity(ctx, tx, actor, projectID, queryID, "status_changed", map[string]any{
			"previousStatus": before.Status, "nextStatus": *change.Status,
		}); err != nil {
			return err
		}
	}
	if change.IssueType != nil && *change.IssueType != before.IssueType {
		if err := recordActivity(ctx, tx, actor, projectID, queryID, "issue_type_changed", map[string]any{
			"previousIssueType": before.IssueType, "nextIssueType": *change.IssueType,
		}); err != nil {
			return err
		}
	}
	if !change.assigns(before) {
		return nil
	}
	next := change.AssigneeUserID.Value
	if err := recordActivity(ctx, tx, actor, projectID, queryID, "assignee_changed", map[string]any{
		"previousAssigneeUserId": before.AssigneeUserID, "nextAssigneeUserId": next,
	}); err != nil {
		return err
	}
	if filled(next) == "" {
		return nil
	}
	return subscribe(ctx, tx, actor.OrganizationID, projectID, queryID, *next)
}

// TellOfChange tells people about a new status or assignee, once the change is saved.
func (r Rules) TellOfChange(ctx context.Context, actor Actor, projectID, queryID string, before Before, change Change) {
	if change.Status != nil && *change.Status != before.Status {
		r.after(ctx, "status_changed", func(ctx context.Context, db contenteditor.DB) error {
			return notifyStatusChanged(ctx, db, actor, projectID, queryID, before.Title, before.Status, *change.Status)
		})
	}
	if change.assigns(before) {
		r.after(ctx, "assignee_changed", func(ctx context.Context, db contenteditor.DB) error {
			return notifyAssigneeChanged(ctx, db, actor, projectID, queryID, before.Title, before.AssigneeUserID, change.AssigneeUserID.Value)
		})
	}
}

// Alters reports whether the change would leave a new status, type or assignee.
func (c Change) Alters(before Before) bool {
	return (c.Status != nil && *c.Status != before.Status) ||
		(c.IssueType != nil && *c.IssueType != before.IssueType) || c.assigns(before)
}

func (c Change) assigns(before Before) bool {
	return c.AssigneeUserID.Present && !sameID(before.AssigneeUserID, c.AssigneeUserID.Value)
}

// assignments lists the columns to set. The first three arguments find the query.
func (c Change) assignments(organizationID, projectID, queryID string) (sets []string, args []any) {
	args = []any{organizationID, projectID, queryID}
	set := func(column string, value any) {
		args = append(args, value)
		sets = append(sets, fmt.Sprintf("%s = $%d", column, len(args)))
	}
	for _, field := range []struct {
		column string
		value  *string
	}{{"title", c.Title}, {"description", c.Description}, {"issue_type", c.IssueType}, {"status", c.Status}} {
		if field.value != nil {
			set(field.column, *field.value)
		}
	}
	if c.Status != nil {
		set("resolved_at", resolvedAt(*c.Status))
	}
	for _, field := range []struct {
		column string
		value  Nullable
	}{
		{"target_locale", c.TargetLocale},
		{"source_path", c.SourcePath},
		{"segment_id", c.SegmentID},
		{"translation_key_id", c.TranslationKeyID},
		{"link_kind", c.LinkKind},
		{"link_label", c.LinkLabel},
		{"link_url", c.LinkURL},
		{"assignee_user_id", c.AssigneeUserID},
	} {
		if field.value.Present {
			set(field.column, field.value.Value)
		}
	}
	return sets, args
}

// Delete removes a query with its replies, and returns the identifier it had.
func (r Rules) Delete(ctx context.Context, actor Actor, project Project, queryID string) (string, error) {
	if !actor.CanMutate() {
		return "", forbidden()
	}
	var identifier string
	err := pgx.BeginFunc(ctx, r.Pool, func(tx pgx.Tx) error {
		if err := LockEditable(ctx, tx, project, queryID); err != nil {
			return err
		}
		err := tx.QueryRow(ctx, `
            delete from issue_sheet_issues
            where organization_id = $1 and project_id = $2 and id = $3
            returning identifier`, actor.OrganizationID, project.ID, queryID).Scan(&identifier)
		if errors.Is(err, pgx.ErrNoRows) {
			return Missing()
		}
		if err != nil {
			return err
		}
		return actor.changeLog(project.ID).Deleted(ctx, tx, querylog.Query, queryID)
	})
	return identifier, err
}
