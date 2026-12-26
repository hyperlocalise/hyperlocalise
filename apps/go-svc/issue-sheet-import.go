package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/queries"
	"github.com/hyperlocalise/hyperlocalise/internal/querylog"
	"github.com/jackc/pgx/v5"
)

type issueImportNote struct {
	Row     int    `json:"row"`
	Message string `json:"message"`
}

type issueImportColumnCreated struct {
	Key   string `json:"key"`
	Label string `json:"label"`
}

type issueImportResult struct {
	DryRun            bool                       `json:"dryRun"`
	TotalRows         int                        `json:"totalRows"`
	Created           int                        `json:"created"`
	SkippedDuplicates int                        `json:"skippedDuplicates"`
	SkippedInvalid    int                        `json:"skippedInvalid"`
	Warnings          []issueImportNote          `json:"warnings"`
	Errors            []issueImportNote          `json:"errors"`
	ColumnsCreated    []issueImportColumnCreated `json:"columnsCreated"`
}

func (r *issueImportResult) warn(row int, message string) {
	r.Warnings = append(r.Warnings, issueImportNote{row, message})
}

func (r *issueImportResult) reject(row int, message string) {
	r.SkippedInvalid++
	r.Errors = append(r.Errors, issueImportNote{row, message})
}

type issueImportOption struct {
	ID    string `json:"id"`
	Label string `json:"label"`
}

type issueImportColumn struct {
	id, key, label, typ string
	options             []issueImportOption
}

// choose finds the option a cell names, by its ID and then by its label.
func (c issueImportColumn) choose(raw string) (string, bool) {
	for _, option := range c.options {
		if strings.EqualFold(option.ID, raw) {
			return option.ID, true
		}
	}
	for _, option := range c.options {
		if strings.EqualFold(option.Label, raw) {
			return option.ID, true
		}
	}
	return "", false
}

// issueImportRow is one query to create, as the insert reads it.
type issueImportRow struct {
	ID           string  `json:"id"`
	Offset       int     `json:"offset"`
	Title        string  `json:"title"`
	Description  string  `json:"description"`
	IssueType    string  `json:"issue_type"`
	Status       string  `json:"status"`
	TargetLocale *string `json:"target_locale"`
	SourcePath   *string `json:"source_path"`
	SegmentID    *string `json:"segment_id"`
	ExternalRef  *string `json:"external_ref"`
	LinkURL      *string `json:"link_url"`
	Assignee     *string `json:"assignee_user_id"`
	// values holds the custom cells by column ID.
	values map[string]string
}

type issueImportValue struct {
	IssueID  string `json:"issue_id"`
	ColumnID string `json:"column_id"`
	Value    string `json:"value"`
}

// issueImportBoard is what the project already has that decides how a row is read.
type issueImportBoard struct {
	columns map[string]issueImportColumn // by ID
	byKey   map[string]issueImportColumn
	refs    map[string]bool
	// members maps a member's lower-case email to their user ID, blank when they cannot be given
	// queries of this project.
	members map[string]string
}

// importQueriesHandler creates queries from a CSV file, or with dryRun says what it would create.
func (api *issueSheetAPI) importQueriesHandler(r *http.Request, actor issueSheetActor, project issueSheetProject) (any, int, error) {
	// The write_back:translation roles, as before the import moved here: anyone who may add
	// queries may import them, with the columns the mapping asks for.
	if !actor.canMutateIssues() {
		return nil, 0, issueSheetFailure(http.StatusForbidden, "forbidden", "Forbidden")
	}
	// A file can name any language, so importing through a grant needs edit access to all of them.
	if project.grantScope != nil && !project.grantScope.AllowsAllLocales(projectGrantEdit) {
		return nil, 0, issueSheetForbidden()
	}
	var body issueImportBody
	decoder := json.NewDecoder(r.Body)
	if err := decoder.Decode(&body); err != nil {
		return nil, 0, invalidIssueImport("Invalid import payload")
	}
	if err := body.validate(); err != nil {
		return nil, 0, err
	}
	// The workspace role does not limit new columns here, but a grant does, as on the columns route.
	if !project.allowsColumnChanges() && slices.ContainsFunc(body.Mapping, func(entry issueImportMapping) bool {
		return entry.Target.Kind == "create"
	}) {
		return nil, 0, issueSheetFailure(http.StatusForbidden, "forbidden",
			"Adding columns needs manager access to all languages of this project")
	}
	result, err := api.importQueries(r.Context(), actor, project, body)
	if err != nil {
		return nil, 0, err
	}
	if body.DryRun {
		return map[string]any{"import": result}, http.StatusOK, nil
	}
	if result.Created > 0 {
		api.publishActivity(r.Context(), activityLogEventInput{
			ActorUserID:    actor.userID,
			EventType:      "query_imported",
			OrganizationID: actor.organizationID,
			Payload:        map[string]any{"itemCount": result.Created, "projectId": project.ID},
			TargetID:       project.ID,
			TargetKind:     "project",
		})
	}
	return map[string]any{"import": result}, http.StatusCreated, nil
}

func (api *issueSheetAPI) importQueries(ctx context.Context, actor issueSheetActor, project issueSheetProject, body issueImportBody) (*issueImportResult, error) {
	result := &issueImportResult{
		DryRun: body.DryRun, Warnings: []issueImportNote{}, Errors: []issueImportNote{}, ColumnsCreated: []issueImportColumnCreated{},
	}
	headers, rows, err := parseIssueImportCSV(body.Content)
	if err != nil {
		return nil, err
	}
	result.TotalRows = len(rows)
	if len(rows) == 0 {
		return result, nil
	}
	bindIssueImportHeaders(headers, body.Mapping)

	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if !body.DryRun {
		// The project row gives out query numbers. Holding it from here also makes two imports of
		// one file take turns, so the second sees the first one's external IDs.
		if _, err := tx.Exec(ctx, `select 1 from projects where id = $1 for update`, project.ID); err != nil {
			return nil, err
		}
	}
	if err := queries.EnsureStarterColumns(ctx, tx, actor.organizationID, project.ID, actor.userID); err != nil {
		return nil, err
	}
	if err := createIssueImportColumns(ctx, tx, actor, project.ID, body, rows, result); err != nil {
		return nil, err
	}
	board, err := loadIssueImportBoard(ctx, tx, actor.organizationID, project.ID)
	if err != nil {
		return nil, err
	}
	planned := planIssueImport(body, rows, board, result)
	if !body.DryRun && len(planned) > 0 {
		if err := insertIssueImport(ctx, tx, actor, project.ID, planned); err != nil {
			return nil, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit query import: %w", err)
	}
	return result, nil
}

// createIssueImportColumns adds the columns the mapping asks for that the board does not have. A
// dry run only lists them.
func createIssueImportColumns(ctx context.Context, tx pgx.Tx, actor issueSheetActor, projectID string, body issueImportBody, rows []issueImportCSVRow, result *issueImportResult) error {
	for _, entry := range body.Mapping {
		target := entry.Target
		if target.Kind != "create" {
			continue
		}
		if !body.DryRun {
			config := map[string]any{}
			if target.Type == "select" {
				config["options"] = issueImportOptions(rows, entry.index)
			}
			encoded, err := json.Marshal(config)
			if err != nil {
				return err
			}
			tag, err := tx.Exec(ctx, `
                insert into issue_sheet_columns
                    (organization_id, project_id, key, label, layer, type, config, sort_order, hidden, created_by_user_id)
                select $1, $2, $3, $4, 'custom', $5, $6::jsonb, coalesce(max(sort_order), 0) + 10, false, $7
                from issue_sheet_columns where organization_id = $1 and project_id = $2
                on conflict (project_id, key) do nothing`,
				actor.organizationID, projectID, target.Key, target.Label, target.Type, string(encoded), actor.userID)
			if err != nil {
				return fmt.Errorf("create query import column: %w", err)
			}
			if tag.RowsAffected() == 0 {
				continue
			}
		}
		result.ColumnsCreated = append(result.ColumnsCreated, issueImportColumnCreated{target.Key, target.Label})
	}
	return nil
}

// issueImportOptions makes a select column's options from the values in the file.
func issueImportOptions(rows []issueImportCSVRow, index int) []issueImportOption {
	options := []issueImportOption{}
	seen := map[string]bool{}
	for _, row := range rows {
		value := issueImportCell(row.cells, index)
		if value == "" || seen[value] {
			continue
		}
		if len(options) == maxIssueImportOptions {
			break
		}
		seen[value] = true
		options = append(options, issueImportOption{ID: value, Label: value})
	}
	return options
}

func loadIssueImportBoard(ctx context.Context, tx pgx.Tx, organizationID, projectID string) (issueImportBoard, error) {
	board := issueImportBoard{
		columns: map[string]issueImportColumn{}, byKey: map[string]issueImportColumn{},
		refs: map[string]bool{}, members: map[string]string{},
	}
	rows, err := tx.Query(ctx, `
        select id::text, key, label, type, config from issue_sheet_columns
        where organization_id = $1 and project_id = $2`, organizationID, projectID)
	if err != nil {
		return board, err
	}
	var column issueImportColumn
	var config []byte
	if _, err := pgx.ForEachRow(rows, []any{&column.id, &column.key, &column.label, &column.typ, &config}, func() error {
		var parsed struct {
			Options []issueImportOption `json:"options"`
		}
		// A column without readable options accepts no value.
		_ = json.Unmarshal(config, &parsed)
		column.options = parsed.Options
		board.columns[column.id], board.byKey[column.key] = column, column
		return nil
	}); err != nil {
		return board, fmt.Errorf("load query columns: %w", err)
	}

	rows, err = tx.Query(ctx, `
        select external_ref from issue_sheet_issues
        where organization_id = $1 and project_id = $2 and external_ref is not null`, organizationID, projectID)
	if err != nil {
		return board, err
	}
	refs, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return board, fmt.Errorf("load query external IDs: %w", err)
	}
	for _, ref := range refs {
		board.refs[ref] = true
	}

	rows, err = tx.Query(ctx, `
        select lower(u.email), m.user_id::text, `+issueAssignableMemberSQL+`
        from organization_memberships m
        join users u on u.id = m.user_id
        join projects p on p.id = $2 and p.organization_id = $1
        where m.organization_id = $1`, organizationID, projectID)
	if err != nil {
		return board, err
	}
	var email, userID string
	var assignable bool
	if _, err := pgx.ForEachRow(rows, []any{&email, &userID, &assignable}, func() error {
		if !assignable {
			userID = ""
		}
		board.members[email] = userID
		return nil
	}); err != nil {
		return board, fmt.Errorf("load query assignees: %w", err)
	}
	return board, nil
}

// planIssueImport reads each row into the query it creates, and records in result what is skipped
// and why.
func planIssueImport(body issueImportBody, rows []issueImportCSVRow, board issueImportBoard, result *issueImportResult) []issueImportRow {
	skipInvalid := body.Options.SkipInvalidRows == nil || *body.Options.SkipInvalidRows
	hasRef := false
	for _, entry := range body.Mapping {
		hasRef = hasRef || entry.Target.Field == "external_ref" && entry.Target.Kind == "system"
	}
	if !hasRef {
		result.warn(0, "No External ID column mapped — re-importing the same file may create duplicates")
	}
	planned := []issueImportRow{}
	for _, line := range rows {
		row, reason := readIssueImportRow(body, line.cells, line.number, board, result)
		if reason != "" {
			result.reject(line.number, reason)
			if !skipInvalid {
				return nil
			}
			continue
		}
		if row == nil {
			result.SkippedDuplicates++
			continue
		}
		row.Offset = len(planned) + 1
		planned = append(planned, *row)
		if row.ExternalRef != nil {
			board.refs[*row.ExternalRef] = true
		}
	}
	result.Created = len(planned)
	return planned
}

// readIssueImportRow reads one row. It returns a reason when the row is invalid, and no row when
// the project already has a query with its external ID.
func readIssueImportRow(body issueImportBody, cells []string, number int, board issueImportBoard, result *issueImportResult) (*issueImportRow, string) {
	system := map[string]string{}
	for _, entry := range body.Mapping {
		if entry.Target.Kind == "system" {
			system[entry.Target.Field] = issueImportCell(cells, entry.index)
		}
	}
	if system["title"] == "" {
		return nil, "Title is required"
	}
	ref := system["external_ref"]
	if ref != "" && board.refs[ref] {
		return nil, ""
	}
	status, ok := issueImportStatus(system["status"])
	if !ok {
		return nil, "Unknown status: " + system["status"]
	}
	issueType, ok := issueImportType(system["issue_type"])
	if !ok {
		result.warn(number, fmt.Sprintf(`Unknown issue type "%s", defaulted to general question`, system["issue_type"]))
	}
	assignee := ""
	if name := system["assignee"]; name != "" {
		userID, member := board.members[strings.ToLower(name)]
		switch {
		case !member:
			result.warn(number, fmt.Sprintf(`Assignee "%s" was not found in the organization`, name))
		case userID == "":
			result.warn(number, fmt.Sprintf(`Assignee "%s" cannot be assigned to this project`, name))
		default:
			assignee = userID
		}
	}

	values := map[string]string{}
	for _, entry := range body.Mapping {
		value := issueImportCell(cells, entry.index)
		if value == "" {
			continue
		}
		var column issueImportColumn
		var found bool
		switch entry.Target.Kind {
		case "column":
			if column, found = board.columns[entry.Target.ColumnID]; !found {
				return nil, "Mapped column no longer exists"
			}
		case "create":
			// A dry run has not made the column, so there is nothing to check the value against.
			if column, found = board.byKey[entry.Target.Key]; !found {
				continue
			}
		default:
			continue
		}
		switch column.typ {
		case "enrichment":
			// An agent fills these.
			continue
		case "select":
			option, ok := column.choose(value)
			if !ok {
				result.warn(number, fmt.Sprintf(`Value "%s" is not a valid option for %s`, value, column.label))
				continue
			}
			value = option
		}
		values[column.id] = value
	}
	return &issueImportRow{
		ID: uuid.NewString(), Title: system["title"], Description: system["description"], IssueType: issueType, Status: status,
		TargetLocale: nonBlank(system["target_locale"]), SourcePath: nonBlank(system["source_path"]),
		SegmentID: nonBlank(system["segment_id"]), ExternalRef: nonBlank(ref), LinkURL: nonBlank(system["link_url"]),
		Assignee: nonBlank(assignee), values: values,
	}, ""
}

func nonBlank(value string) *string {
	if value == "" {
		return nil
	}
	return &value
}

// insertIssueImport writes the queries in a few statements however many rows there are, so a full
// file fits in one request.
func insertIssueImport(ctx context.Context, tx pgx.Tx, actor issueSheetActor, projectID string, planned []issueImportRow) error {
	issues, err := json.Marshal(planned)
	if err != nil {
		return err
	}
	last, identifier, err := queries.ReserveNumbers(ctx, tx, projectID, len(planned))
	if err != nil {
		return fmt.Errorf("number imported queries: %w", err)
	}
	if _, err := tx.Exec(ctx, `
        insert into issue_sheet_issues
            (id, identifier, number, organization_id, project_id, title, description, issue_type, status,
             target_locale, source_path, segment_id, link_kind, link_label, link_url, external_ref,
             reporter_user_id, assignee_user_id, resolved_at)
        select i.id, $5::text || '-' || ($4::int + i."offset"), $4::int + i."offset", $1, $2, i.title, i.description,
            i.issue_type, i.status, i.target_locale, i.source_path, i.segment_id,
            case when i.link_url is not null then 'url' end, case when i.link_url is not null then 'Open link' end,
            i.link_url, i.external_ref, $3, i.assignee_user_id,
            case when i.status in ('resolved', 'wont_fix') then now() end
        from jsonb_to_recordset($6::jsonb) as i(
            id uuid, "offset" int, title text, description text, issue_type text, status text, target_locale text,
            source_path text, segment_id text, external_ref text, link_url text, assignee_user_id uuid)`,
		actor.organizationID, projectID, actor.userID, last-len(planned), identifier, string(issues)); err != nil {
		return fmt.Errorf("insert imported queries: %w", err)
	}
	if _, err := tx.Exec(ctx, `
        insert into issue_sheet_activities (organization_id, project_id, issue_id, actor_user_id, type, payload, created_at)
        select $1, $2, i.id, $3, 'issue_created', '{}'::jsonb, clock_timestamp()
        from jsonb_to_recordset($4::jsonb) as i(id uuid)`,
		actor.organizationID, projectID, actor.userID, string(issues)); err != nil {
		return fmt.Errorf("record imported queries: %w", err)
	}
	if _, err := tx.Exec(ctx, `
        insert into issue_sheet_activities (organization_id, project_id, issue_id, actor_user_id, type, payload, created_at)
        select $1, $2, i.id, $3, 'assignee_changed',
            jsonb_build_object('previousAssigneeUserId', null, 'nextAssigneeUserId', i.assignee_user_id), clock_timestamp()
        from jsonb_to_recordset($4::jsonb) as i(id uuid, assignee_user_id uuid)
        where i.assignee_user_id is not null`,
		actor.organizationID, projectID, actor.userID, string(issues)); err != nil {
		return fmt.Errorf("record imported query assignees: %w", err)
	}
	if _, err := tx.Exec(ctx, `
        insert into issue_sheet_subscriptions (organization_id, project_id, issue_id, user_id)
        select $1, $2, i.id, watcher.user_id
        from jsonb_to_recordset($4::jsonb) as i(id uuid, assignee_user_id uuid)
        cross join lateral (values ($3::uuid), (i.assignee_user_id)) as watcher(user_id)
        where watcher.user_id is not null
        on conflict do nothing`,
		actor.organizationID, projectID, actor.userID, string(issues)); err != nil {
		return fmt.Errorf("watch imported queries: %w", err)
	}
	imported := make([]string, len(planned))
	for i, row := range planned {
		imported[i] = row.ID
	}
	log := querylog.Project{OrganizationID: actor.organizationID, ID: projectID, UserID: actor.userID}
	if err := log.Changed(ctx, tx, querylog.Query, imported...); err != nil {
		return err
	}

	cells := []issueImportValue{}
	for _, row := range planned {
		for columnID, value := range row.values {
			cells = append(cells, issueImportValue{row.ID, columnID, value})
		}
	}
	if len(cells) == 0 {
		return nil
	}
	encoded, err := json.Marshal(cells)
	if err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
        insert into issue_sheet_row_values (organization_id, project_id, issue_id, column_id, value)
        select $1, $2, v.issue_id, v.column_id, to_jsonb(v.value)
        from jsonb_to_recordset($3::jsonb) as v(issue_id uuid, column_id uuid, value text)`,
		actor.organizationID, projectID, string(encoded)); err != nil {
		return fmt.Errorf("insert imported query values: %w", err)
	}
	return nil
}
