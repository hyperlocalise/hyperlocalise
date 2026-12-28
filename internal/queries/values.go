package queries

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/hyperlocalise/hyperlocalise/internal/contenteditor"
	"github.com/hyperlocalise/hyperlocalise/internal/querylog"
	"github.com/jackc/pgx/v5"
)

// PriorityColumn is the key of the column that holds a query's priority.
const PriorityColumn = "priority"

// EnsureStarterColumns adds the columns every project's queries have.
func EnsureStarterColumns(ctx context.Context, db contenteditor.DB, organizationID, projectID, actorUserID string) error {
	starter := []struct {
		key, label, layer, typ string
		sortOrder              int
		config                 string
	}{
		{PriorityColumn, "Priority", "custom", "select", 10, `{"options":[{"id":"P0","label":"P0","color":"red"},{"id":"P1","label":"P1","color":"amber"},{"id":"P2","label":"P2","color":"slate"}]}`},
		{"owner_note", "Owner note", "custom", "long_text", 20, `{}`},
		{"context", "Context", "enrichment", "enrichment", 30, `{"agentKind":"context","autoRun":"never"}`},
	}
	for _, column := range starter {
		if _, err := db.Exec(ctx, `
            insert into issue_sheet_columns (
                organization_id, project_id, key, label, layer, type, config, sort_order, created_by_user_id
            ) values ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9)
            on conflict (project_id, key) do nothing`,
			organizationID, projectID, column.key, column.label, column.layer, column.typ, column.config, column.sortOrder, actorUserID); err != nil {
			return err
		}
	}
	return nil
}

// SetValue saves a query's value in one column.
func (r Rules) SetValue(ctx context.Context, actor Actor, project Project, queryID, columnKey string, value json.RawMessage) error {
	if !actor.CanMutate() {
		return forbidden()
	}
	return pgx.BeginFunc(ctx, r.Pool, func(tx pgx.Tx) error {
		if err := LockEditable(ctx, tx, project, queryID); err != nil {
			return err
		}
		if err := actor.changeLog(project.ID).Changed(ctx, tx, querylog.Query, queryID); err != nil {
			return err
		}
		if columnKey != PriorityColumn {
			return writeValue(ctx, tx, actor, project.ID, queryID, columnKey, value)
		}
		// Hold the query, so that two changes at once are logged one after the other.
		if _, err := tx.Exec(ctx, `select 1 from issue_sheet_issues where id = $1 for update`, queryID); err != nil {
			return err
		}
		previous, err := readPriority(ctx, tx, project.ID, queryID)
		if err != nil {
			return err
		}
		if err := writeValue(ctx, tx, actor, project.ID, queryID, columnKey, value); err != nil {
			return err
		}
		var next string
		_ = json.Unmarshal(value, &next)
		// The feed has no text for a cleared priority, so only a new one is logged.
		if next == "" || (previous != nil && *previous == next) {
			return nil
		}
		return recordPriority(ctx, tx, actor, project.ID, queryID, previous, next)
	})
}

// SetPriority saves a query's priority and reports whether it changed. The caller holds the query.
func SetPriority(ctx context.Context, tx pgx.Tx, actor Actor, projectID, queryID, priority string) (bool, error) {
	if err := EnsureStarterColumns(ctx, tx, actor.OrganizationID, projectID, actor.UserID); err != nil {
		return false, err
	}
	previous, err := readPriority(ctx, tx, projectID, queryID)
	if err != nil {
		return false, err
	}
	if previous != nil && *previous == priority {
		return false, nil
	}
	raw, err := json.Marshal(priority)
	if err != nil {
		return false, err
	}
	if err := writeValue(ctx, tx, actor, projectID, queryID, PriorityColumn, raw); err != nil {
		return false, err
	}
	if err := actor.changeLog(projectID).Changed(ctx, tx, querylog.Query, queryID); err != nil {
		return false, err
	}
	return true, recordPriority(ctx, tx, actor, projectID, queryID, previous, priority)
}

func readPriority(ctx context.Context, tx pgx.Tx, projectID, queryID string) (*string, error) {
	var priority *string
	err := tx.QueryRow(ctx, `
        select v.value #>> '{}' from issue_sheet_row_values v
        join issue_sheet_columns c on c.id = v.column_id
        where v.issue_id = $1 and c.project_id = $2 and c.key = $3`,
		queryID, projectID, PriorityColumn).Scan(&priority)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return priority, err
}

func recordPriority(ctx context.Context, tx pgx.Tx, actor Actor, projectID, queryID string, previous *string, next string) error {
	return recordActivity(ctx, tx, actor, projectID, queryID, "priority_changed", map[string]any{
		"previousPriority": previous,
		"nextPriority":     next,
	})
}

// columnValue reads the value a client sent for a column, and refuses one the column cannot hold.
// Nothing, null and empty text all clear it.
func columnValue(columnType string, config []byte, raw json.RawMessage) (any, error) {
	if len(raw) == 0 || string(raw) == "null" || string(raw) == `""` {
		return nil, nil
	}
	var value any
	if err := json.Unmarshal(raw, &value); err != nil {
		return nil, contenteditor.Failure(400, "invalid_issue_sheet_value_payload", "Invalid issue sheet value payload")
	}
	if columnType != "select" || value == nil {
		return value, nil
	}
	var choices struct {
		Options []struct {
			ID string `json:"id"`
		} `json:"options"`
	}
	_ = json.Unmarshal(config, &choices)
	if chosen, ok := value.(string); ok {
		for _, option := range choices.Options {
			if option.ID == chosen {
				return value, nil
			}
		}
	}
	return nil, contenteditor.Failure(400, "invalid_issue_sheet_select_value", "Invalid select value")
}

func writeValue(ctx context.Context, tx pgx.Tx, actor Actor, projectID, queryID, columnKey string, raw json.RawMessage) error {
	var columnID, columnType string
	var config []byte
	err := tx.QueryRow(ctx, `
        select id, type, config from issue_sheet_columns
        where organization_id = $1 and project_id = $2 and key = $3
        limit 1`, actor.OrganizationID, projectID, columnKey).Scan(&columnID, &columnType, &config)
	if errors.Is(err, pgx.ErrNoRows) {
		return contenteditor.Failure(400, "issue_sheet_column_not_found", "Column not found")
	}
	if err != nil {
		return err
	}
	value, err := columnValue(columnType, config, raw)
	if err != nil {
		return err
	}
	saved, err := json.Marshal(value)
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `
        insert into issue_sheet_row_values (organization_id, project_id, issue_id, column_id, value, updated_at)
        values ($1, $2, $3, $4, $5::jsonb, clock_timestamp())
        on conflict (issue_id, column_id) do update set value = excluded.value, updated_at = clock_timestamp()`,
		actor.OrganizationID, projectID, queryID, columnID, string(saved))
	return err
}
