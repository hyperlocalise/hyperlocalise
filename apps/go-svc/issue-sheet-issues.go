package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/publicauth"
	"github.com/hyperlocalise/hyperlocalise/internal/queries"
	"github.com/jackc/pgx/v5"
)

type createIssueBody struct {
	Title            string                     `json:"title"`
	Description      *string                    `json:"description"`
	IssueType        *string                    `json:"issueType"`
	Status           *string                    `json:"status"`
	TargetLocale     *string                    `json:"targetLocale"`
	SourcePath       *string                    `json:"sourcePath"`
	SegmentID        *string                    `json:"segmentId"`
	TranslationKeyID *string                    `json:"translationKeyId"`
	LinkedCommentID  *string                    `json:"linkedCommentId"`
	LinkedAgentRunID *string                    `json:"linkedAgentRunId"`
	LinkKind         *string                    `json:"linkKind"`
	LinkLabel        *string                    `json:"linkLabel"`
	LinkURL          *string                    `json:"linkUrl"`
	ExternalRef      *string                    `json:"externalRef"`
	TemplateKey      *string                    `json:"templateKey"`
	AssigneeUserID   *string                    `json:"assigneeUserId"`
	Priority         *string                    `json:"priority"`
	Values           map[string]json.RawMessage `json:"values"`
}

type updateIssueBody struct {
	Title            *string                `json:"title"`
	Description      *string                `json:"description"`
	IssueType        *string                `json:"issueType"`
	Status           *string                `json:"status"`
	TargetLocale     optionalNullableString `json:"targetLocale"`
	SourcePath       optionalNullableString `json:"sourcePath"`
	SegmentID        optionalNullableString `json:"segmentId"`
	TranslationKeyID optionalNullableString `json:"translationKeyId"`
	LinkKind         optionalNullableString `json:"linkKind"`
	LinkLabel        optionalNullableString `json:"linkLabel"`
	LinkURL          optionalNullableString `json:"linkUrl"`
	AssigneeUserID   optionalNullableString `json:"assigneeUserId"`
	// The texts the person started from. Without them the last save wins.
	BaseTitle       *string `json:"baseTitle"`
	BaseDescription *string `json:"baseDescription"`
}

type setValueBody struct {
	ColumnKey string          `json:"columnKey"`
	Value     json.RawMessage `json:"value"`
}

const issueSelectSQL = `
        select i.id, i.identifier, i.number, i.title, i.description, i.issue_type, i.status,
               i.target_locale, i.source_path, i.segment_id, i.translation_key_id,
               i.linked_comment_id, i.linked_agent_run_id, i.link_kind, i.link_label, i.link_url,
               i.external_ref, i.template_key, i.assignee_user_id,
               reporter.first_name, reporter.last_name, reporter.email,
               assignee.first_name, assignee.last_name, assignee.email,
               k.key, k.source_text,
               i.created_at, i.updated_at, i.resolved_at
        from issue_sheet_issues i
        left join users reporter on reporter.id = i.reporter_user_id
        left join users assignee on assignee.id = i.assignee_user_id
        left join project_translation_keys k on k.id = i.translation_key_id`

func (api *issueSheetAPI) listIssues(ctx context.Context, actor issueSheetActor, project issueSheetProject, r *http.Request) (any, int, error) {
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := queries.EnsureStarterColumns(ctx, tx, actor.organizationID, project.ID, actor.userID); err != nil {
		return nil, 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, err
	}

	query, err := parseIssueListQuery(r, actor.userID)
	if err != nil {
		return nil, 0, err
	}

	columns, err := api.loadColumns(ctx, actor.organizationID, project.ID)
	if err != nil {
		return nil, 0, err
	}

	whereSQL, whereArgs, needsPriorityJoin := buildIssueListWhere(actor.organizationID, project.ID, actor.userID, query)
	countSQL := `select count(*)::int from issue_sheet_issues i`
	if needsPriorityJoin {
		countSQL += `
            left join issue_sheet_columns priority_columns
              on priority_columns.organization_id = i.organization_id
             and priority_columns.project_id = i.project_id
             and priority_columns.key = 'priority'
            left join issue_sheet_row_values priority_values
              on priority_values.issue_id = i.id
             and priority_values.column_id = priority_columns.id`
	}
	countSQL += ` where ` + whereSQL

	var total int
	if err := api.pool.QueryRow(ctx, countSQL, whereArgs...).Scan(&total); err != nil {
		return nil, 0, err
	}

	summary, err := api.loadIssueSummary(ctx, actor.organizationID, project.ID)
	if err != nil {
		return nil, 0, err
	}

	orderSQL := buildIssueListOrderBy(query)
	listSQL := issueSelectSQL
	if needsPriorityJoin || query.sort == "priority" {
		listSQL += `
            left join issue_sheet_columns priority_columns
              on priority_columns.organization_id = i.organization_id
             and priority_columns.project_id = i.project_id
             and priority_columns.key = 'priority'
            left join issue_sheet_row_values priority_values
              on priority_values.issue_id = i.id
             and priority_values.column_id = priority_columns.id`
	}
	listArgs := append([]any{}, whereArgs...)
	listArgs = append(listArgs, query.limit, query.offset)
	listSQL += ` where ` + whereSQL + ` order by ` + orderSQL +
		fmt.Sprintf(` limit $%d offset $%d`, len(whereArgs)+1, len(whereArgs)+2)

	rows, err := api.pool.Query(ctx, listSQL, listArgs...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	issues := []map[string]any{}
	issueIDs := []string{}
	for rows.Next() {
		issue, id, scanErr := scanIssueRow(rows)
		if scanErr != nil {
			return nil, 0, scanErr
		}
		issues = append(issues, issue)
		issueIDs = append(issueIDs, id)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}

	valuesByIssue, err := api.loadValuesByIssueID(ctx, actor.organizationID, project.ID, issueIDs)
	if err != nil {
		return nil, 0, err
	}
	for i, id := range issueIDs {
		if vals, ok := valuesByIssue[id]; ok {
			issues[i]["values"] = vals
		} else {
			issues[i]["values"] = map[string]any{}
		}
	}

	return map[string]any{
		"issues":  issues,
		"columns": columns,
		"total":   total,
		"summary": summary,
	}, 200, nil
}

type issueListQuery struct {
	view             string
	status           string
	issueType        string
	priority         string
	locales          []string // empty for all
	assignee         string
	translationKeyID string
	qaCheckType      string
	search           string
	sort             string
	sortDir          string
	limit            int
	offset           int
}

var validQACheckTypes = map[string]struct{}{
	"not_localized":         {},
	"whitespace_only":       {},
	"same_as_source":        {},
	"escaped_char_mismatch": {},
	"length":                {},
	"placeholder_mismatch":  {},
	"glossary_violation":    {},
}

func parseIssueListQuery(r *http.Request, actorUserID string) (issueListQuery, error) {
	q := r.URL.Query()
	out := issueListQuery{
		view:             strings.TrimSpace(q.Get("view")),
		status:           strings.TrimSpace(q.Get("status")),
		issueType:        strings.TrimSpace(q.Get("issueType")),
		priority:         strings.TrimSpace(q.Get("priority")),
		assignee:         strings.TrimSpace(q.Get("assignee")),
		translationKeyID: strings.TrimSpace(q.Get("translationKeyId")),
		qaCheckType:      strings.TrimSpace(q.Get("qaCheckType")),
		search:           strings.TrimSpace(q.Get("search")),
		sort:             strings.TrimSpace(q.Get("sort")),
		sortDir:          strings.TrimSpace(q.Get("sortDir")),
		limit:            50,
		offset:           0,
	}
	for _, locale := range q["locale"] {
		if locale = strings.TrimSpace(locale); locale != "" {
			out.locales = append(out.locales, locale)
		}
	}
	if out.view != "" {
		switch out.view {
		case "my_work", "qa_triage", "source_context", "all_open":
		default:
			return out, issueSheetFailure(400, "invalid_issue_sheet_query", "Invalid issue sheet query")
		}
	}
	if out.status != "" {
		switch out.status {
		case "open", "in_progress", "resolved", "wont_fix", "all":
		default:
			return out, issueSheetFailure(400, "invalid_issue_sheet_query", "Invalid issue sheet query")
		}
	}
	if out.issueType != "" {
		switch out.issueType {
		case "general_question", "translation_mistake", "context_request", "source_mistake",
			"glossary_violation", "qa_failure", "all":
		default:
			return out, issueSheetFailure(400, "invalid_issue_sheet_query", "Invalid issue sheet query")
		}
	}
	if out.priority != "" {
		switch out.priority {
		case "P0", "P1", "P2":
		default:
			return out, issueSheetFailure(400, "invalid_issue_sheet_query", "Invalid issue sheet query")
		}
	}
	if out.qaCheckType != "" {
		if _, ok := validQACheckTypes[out.qaCheckType]; !ok {
			return out, issueSheetFailure(400, "invalid_issue_sheet_query", "Invalid issue sheet query")
		}
	}
	if out.sort != "" {
		switch out.sort {
		case "updated_at", "created_at", "priority", "status":
		default:
			return out, issueSheetFailure(400, "invalid_issue_sheet_query", "Invalid issue sheet query")
		}
	}
	if out.sortDir != "" {
		switch out.sortDir {
		case "asc", "desc":
		default:
			return out, issueSheetFailure(400, "invalid_issue_sheet_query", "Invalid issue sheet query")
		}
	}
	if out.view == "my_work" && out.assignee == "" {
		out.assignee = actorUserID
	}
	if raw := strings.TrimSpace(q.Get("limit")); raw != "" {
		n, parseErr := strconv.Atoi(raw)
		if parseErr != nil || n < 1 || n > 200 {
			return out, issueSheetFailure(400, "invalid_issue_sheet_query", "Invalid issue sheet query")
		}
		out.limit = n
	}
	if raw := strings.TrimSpace(q.Get("offset")); raw != "" {
		n, parseErr := strconv.Atoi(raw)
		if parseErr != nil || n < 0 {
			return out, issueSheetFailure(400, "invalid_issue_sheet_query", "Invalid issue sheet query")
		}
		out.offset = n
	}
	return out, nil
}

func buildIssueListWhere(organizationID, projectID, actorUserID string, query issueListQuery) (string, []any, bool) {
	parts := []string{"i.organization_id = $1", "i.project_id = $2"}
	args := []any{organizationID, projectID}
	add := func(clause string, value any) {
		args = append(args, value)
		parts = append(parts, fmt.Sprintf(clause, len(args)))
	}

	hasStatusFilter := query.status != "" && query.status != "all"
	hasTypeFilter := query.issueType != "" && query.issueType != "all"
	hasAssigneeFilter := query.assignee != ""

	switch query.view {
	case "my_work":
		if !hasAssigneeFilter {
			add("i.assignee_user_id = $%d", actorUserID)
		}
		if !hasStatusFilter {
			parts = append(parts, "i.status in ('open', 'in_progress')")
		}
	case "qa_triage":
		if !hasTypeFilter {
			parts = append(parts, "i.issue_type = 'qa_failure'")
		}
		if !hasAssigneeFilter {
			parts = append(parts, "i.assignee_user_id is null")
		}
		if !hasStatusFilter {
			parts = append(parts, "i.status in ('open', 'in_progress')")
		}
	case "source_context":
		if !hasTypeFilter {
			parts = append(parts, "i.issue_type in ('source_mistake', 'context_request', 'general_question')")
		}
		if !hasStatusFilter {
			parts = append(parts, "i.status in ('open', 'in_progress')")
		}
	case "all_open":
		if !hasStatusFilter {
			parts = append(parts, "i.status in ('open', 'in_progress')")
		}
	}

	if hasStatusFilter {
		add("i.status = $%d", query.status)
	}
	if hasTypeFilter {
		add("i.issue_type = $%d", query.issueType)
	}
	needsPriorityJoin := query.priority != "" || query.sort == "priority"
	if query.priority != "" {
		add("priority_values.value #>> '{}' = $%d", query.priority)
	}
	if len(query.locales) > 0 {
		add(queries.InLanguageSQL("any($%d::text[])"), query.locales)
	}
	switch query.assignee {
	case "":
	case "me":
		add("i.assignee_user_id = $%d", actorUserID)
	case "unassigned":
		parts = append(parts, "i.assignee_user_id is null")
	default:
		add("i.assignee_user_id = $%d", query.assignee)
	}
	if query.translationKeyID != "" {
		add("i.translation_key_id = $%d", query.translationKeyID)
	}
	if query.qaCheckType != "" {
		add("i.metadata #>> '{qaFinding,checkType}' = $%d", query.qaCheckType)
	}
	if query.search != "" {
		var clause string
		clause, args = everyWordClause(query.search, args, "i.identifier", "i.title", "i.description", "i.source_path")
		parts = append(parts, clause)
	}

	return strings.Join(parts, " and "), args, needsPriorityJoin
}

func buildIssueListOrderBy(query issueListQuery) string {
	sort := query.sort
	if sort == "" {
		sort = "status"
	}
	direction := query.sortDir
	if direction == "" {
		if sort == "priority" || sort == "status" {
			direction = "asc"
		} else {
			direction = "desc"
		}
	}
	ordered := func(expr string) string {
		return expr + " " + direction
	}
	statusRank := `case
        when i.status = 'open' then 0
        when i.status = 'in_progress' then 1
        when i.status = 'resolved' then 2
        when i.status = 'wont_fix' then 3
        else 4 end`
	priorityRank := `case
        when priority_values.value #>> '{}' = 'P0' then 0
        when priority_values.value #>> '{}' = 'P1' then 1
        when priority_values.value #>> '{}' = 'P2' then 2
        else 3 end`
	idTie := "i.id asc"
	withinUpdated := "i.updated_at desc"

	switch sort {
	case "status":
		return ordered(statusRank) + ", " + withinUpdated + ", " + idTie
	case "created_at":
		return statusRank + " asc, " + ordered("i.created_at") + ", " + idTie
	case "priority":
		return statusRank + " asc, " + ordered(priorityRank) + ", " + idTie
	default:
		return statusRank + " asc, " + ordered("i.updated_at") + ", " + idTie
	}
}

func (api *issueSheetAPI) loadIssueSummary(ctx context.Context, organizationID, projectID string) (map[string]int, error) {
	rows, err := api.pool.Query(ctx, `
        select status, count(*)::int
        from issue_sheet_issues
        where organization_id = $1 and project_id = $2
        group by status`, organizationID, projectID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	summary := map[string]int{"total": 0, "open": 0, "inProgress": 0, "resolved": 0, "wontFix": 0}
	for rows.Next() {
		var status string
		var count int
		if err := rows.Scan(&status, &count); err != nil {
			return nil, err
		}
		summary["total"] += count
		switch status {
		case "open":
			summary["open"] = count
		case "in_progress":
			summary["inProgress"] = count
		case "resolved":
			summary["resolved"] = count
		case "wont_fix":
			summary["wontFix"] = count
		}
	}
	return summary, rows.Err()
}

// issueAssignableMemberSQL is true for a member who can be given queries of a project. It expects
// organization_memberships m, projects p and the organization ID as $1.
var issueAssignableMemberSQL = `(
            ` + activeOrgMembershipSQL + `
            and not ` + publicauth.VendorTeamMemberSQLFor("m.user_id", "$1") + `
            and (
                m.role in ('admin', 'localization_manager')
                or exists (
                    select 1
                    from team_memberships tm
                    join teams t on t.id = tm.team_id
                    where tm.user_id = m.user_id
                      and t.organization_id = $1
                      and (t.id = p.team_id or (p.team_id is null and t.slug = 'default'))
                )
                or ` + projectGrantAccessSQL("p.id", "m.user_id", "$1") + `
            ))`

func (api *issueSheetAPI) listAssignableMembers(ctx context.Context, actor issueSheetActor, project issueSheetProject) (any, int, error) {
	rows, err := api.pool.Query(ctx, `
        select u.id, u.workos_user_id, u.email, u.first_name, u.last_name, u.avatar_url
        from organization_memberships m
        join users u on u.id = m.user_id
        join projects p on p.id = $2 and p.organization_id = $1
        where m.organization_id = $1 and `+issueAssignableMemberSQL+`
        order by u.email asc`, actor.organizationID, project.ID)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	members := []map[string]any{}
	userIDs := []string{}
	for rows.Next() {
		var userID, workosUserID, email string
		var firstName, lastName, avatarURL *string
		if err := rows.Scan(&userID, &workosUserID, &email, &firstName, &lastName, &avatarURL); err != nil {
			return nil, 0, err
		}
		display := strings.TrimSpace(stringFromPtr(firstName) + " " + stringFromPtr(lastName))
		if display == "" {
			display = email
		}
		userIDs = append(userIDs, userID)
		members = append(members, map[string]any{
			"userId":        userID,
			"workosUserId":  workosUserID,
			"email":         email,
			"firstName":     firstName,
			"lastName":      lastName,
			"displayName":   display,
			"avatarUrl":     avatarURL,
			"isCurrentUser": userID == actor.userID,
		})
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	rows.Close()
	if err := addPeopleDetails(ctx, api.pool, actor.organizationID, actor.role, userIDs, members); err != nil {
		return nil, 0, err
	}
	return map[string]any{"members": members}, 200, nil
}

func stringFromPtr(v *string) string {
	if v == nil {
		return ""
	}
	return *v
}

func scanIssueRow(rows pgx.Rows) (map[string]any, string, error) {
	var (
		id, identifier, title, description, issueType, status  string
		number                                                 int
		targetLocale, sourcePath, segmentID                    *string
		translationKeyID, linkedCommentID, linkedAgentRunID    *string
		linkKind, linkLabel, linkURL, externalRef, templateKey *string
		assigneeUserID                                         *string
		reporterFirst, reporterLast, reporterEmail             *string
		assigneeFirst, assigneeLast, assigneeEmail             *string
		key, sourceText                                        *string
		createdAt, updatedAt                                   time.Time
		resolvedAt                                             *time.Time
	)
	if err := rows.Scan(
		&id, &identifier, &number, &title, &description, &issueType, &status,
		&targetLocale, &sourcePath, &segmentID, &translationKeyID,
		&linkedCommentID, &linkedAgentRunID, &linkKind, &linkLabel, &linkURL,
		&externalRef, &templateKey, &assigneeUserID,
		&reporterFirst, &reporterLast, &reporterEmail,
		&assigneeFirst, &assigneeLast, &assigneeEmail,
		&key, &sourceText,
		&createdAt, &updatedAt, &resolvedAt,
	); err != nil {
		return nil, "", err
	}
	return map[string]any{
		"id":               id,
		"identifier":       identifier,
		"number":           number,
		"title":            title,
		"description":      description,
		"issueType":        issueType,
		"status":           status,
		"targetLocale":     targetLocale,
		"sourcePath":       sourcePath,
		"segmentId":        segmentID,
		"translationKeyId": translationKeyID,
		"linkedCommentId":  linkedCommentID,
		"linkedAgentRunId": linkedAgentRunID,
		"linkKind":         linkKind,
		"linkLabel":        linkLabel,
		"linkUrl":          linkURL,
		"externalRef":      externalRef,
		"templateKey":      templateKey,
		"reporter":         formatIssueUser(reporterFirst, reporterLast, reporterEmail),
		"assignee":         formatIssueUser(assigneeFirst, assigneeLast, assigneeEmail),
		"assigneeUserId":   assigneeUserID,
		"key":              key,
		"sourceText":       sourceText,
		"createdAt":        formatIssueSheetTime(createdAt),
		"updatedAt":        formatIssueSheetTime(updatedAt),
		"resolvedAt":       formatIssueSheetTimePtr(resolvedAt),
		"values":           map[string]any{},
		"isWatching":       false,
	}, id, nil
}

func formatIssueUser(first, last, email *string) *string {
	if email == nil || *email == "" {
		return nil
	}
	name := strings.TrimSpace(stringFromPtr(first) + " " + stringFromPtr(last))
	if name == "" {
		name = *email
	}
	return &name
}

func (api *issueSheetAPI) loadValuesByIssueID(ctx context.Context, organizationID, projectID string, issueIDs []string) (map[string]map[string]any, error) {
	out := map[string]map[string]any{}
	if len(issueIDs) == 0 {
		return out, nil
	}
	rows, err := api.pool.Query(ctx, `
        select v.issue_id, c.key, v.value
        from issue_sheet_row_values v
        join issue_sheet_columns c on c.id = v.column_id
        where v.organization_id = $1 and v.project_id = $2 and v.issue_id = any($3)`,
		organizationID, projectID, issueIDs)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var issueID, key string
		var raw []byte
		if err := rows.Scan(&issueID, &key, &raw); err != nil {
			return nil, err
		}
		var value any
		if len(raw) > 0 {
			_ = json.Unmarshal(raw, &value)
		}
		if out[issueID] == nil {
			out[issueID] = map[string]any{}
		}
		out[issueID][key] = value
	}
	return out, rows.Err()
}

func (api *issueSheetAPI) getIssue(ctx context.Context, actor issueSheetActor, project issueSheetProject, issueRef string) (any, int, error) {
	issue, err := api.loadIssue(ctx, actor, project, issueRef)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"issue": issue}, 200, nil
}

func (api *issueSheetAPI) deleteIssue(ctx context.Context, actor issueSheetActor, project issueSheetProject, issueRef string) (any, int, error) {
	issueID, err := api.resolveIssueID(ctx, actor.organizationID, project.ID, issueRef)
	if err != nil {
		return nil, 0, err
	}
	identifier, err := api.rules(nil).Delete(ctx, actor.shared(), project.shared(), issueID)
	if err != nil {
		return nil, 0, err
	}
	api.publishActivity(ctx, activityLogEventInput{
		ActorUserID:    actor.userID,
		EventType:      "query_deleted",
		OrganizationID: actor.organizationID,
		Payload: map[string]any{
			"identifier": identifier,
			"name":       identifier,
			"projectId":  project.ID,
			"queryId":    issueID,
		},
		TargetID:   issueID,
		TargetKind: "query",
	})
	return nil, http.StatusNoContent, nil
}

func (api *issueSheetAPI) loadIssue(ctx context.Context, actor issueSheetActor, project issueSheetProject, issueRef string) (map[string]any, error) {
	var sql string
	if isLegacyIssueUUID(issueRef) {
		sql = issueSelectSQL + `
        where i.organization_id = $1 and i.project_id = $2 and i.id = $3
        limit 1`
	} else {
		sql = issueSelectSQL + `
        where i.organization_id = $1 and i.project_id = $2 and i.identifier = $3
        limit 1`
	}
	rows, err := api.pool.Query(ctx, sql, actor.organizationID, project.ID, issueRef)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	if !rows.Next() {
		return nil, missingIssueSheetIssue()
	}
	issue, id, err := scanIssueRow(rows)
	if err != nil {
		return nil, err
	}
	// Give the connection back before the next query asks the pool for one.
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}
	values, err := api.loadValuesByIssueID(ctx, actor.organizationID, project.ID, []string{id})
	if err != nil {
		return nil, err
	}
	if vals, ok := values[id]; ok {
		issue["values"] = vals
	}
	var watching bool
	_ = api.pool.QueryRow(ctx, `
        select exists(
            select 1 from issue_sheet_subscriptions
            where issue_id = $1 and user_id = $2
        )`, id, actor.userID).Scan(&watching)
	issue["isWatching"] = watching
	targetLocale, _ := issue["targetLocale"].(*string)
	issue["canEdit"] = actor.canMutateIssues() && project.allowsQueryEdit(targetLocale)
	issue["linearIssue"], err = loadTrackerQueryIssue(ctx, api.pool, linearTracker, id)
	if err != nil {
		return nil, err
	}
	issue["jiraIssue"], err = loadTrackerQueryIssue(ctx, api.pool, jiraTracker, id)
	if err != nil {
		return nil, err
	}
	issue["canSendToIssueTracker"] = canSendQueriesToTracker(actor.role, project)
	return issue, nil
}

func (api *issueSheetAPI) createIssue(ctx context.Context, actor issueSheetActor, project issueSheetProject, r *http.Request) (any, int, error) {
	var body createIssueBody
	if err := readIssueSheetBody(r, &body); err != nil {
		return nil, 0, err
	}
	created, err := api.createQuery(ctx, actor, project, r, queries.NewQuery{
		Title: body.Title, Description: stringFromPtr(body.Description),
		IssueType: stringFromPtr(body.IssueType), Status: stringFromPtr(body.Status),
		TargetLocale: body.TargetLocale, SourcePath: body.SourcePath, SegmentID: body.SegmentID,
		TranslationKeyID: body.TranslationKeyID, LinkedCommentID: body.LinkedCommentID, LinkedAgentRunID: body.LinkedAgentRunID,
		LinkKind: body.LinkKind, LinkLabel: body.LinkLabel, LinkURL: body.LinkURL,
		ExternalRef: body.ExternalRef, TemplateKey: body.TemplateKey, AssigneeUserID: body.AssigneeUserID,
		Priority: stringFromPtr(body.Priority), Values: body.Values,
	})
	if err != nil {
		return nil, 0, err
	}
	issue, err := api.loadIssue(ctx, actor, project, created.ID)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"issue": issue}, 201, nil
}

// createQuery saves a query and records it in the workspace's activity log. r is used only to log a
// failed notification.
func (api *issueSheetAPI) createQuery(ctx context.Context, actor issueSheetActor, project issueSheetProject, r *http.Request, query queries.NewQuery) (queries.Created, error) {
	created, err := api.rules(r).Create(ctx, actor.shared(), project.shared(), query)
	if err != nil {
		return queries.Created{}, err
	}
	api.publishActivity(ctx, activityLogEventInput{
		ActorUserID:    actor.userID,
		EventType:      "query_created",
		OrganizationID: actor.organizationID,
		Payload: map[string]any{
			"identifier": created.Identifier,
			"name":       created.Identifier,
			"projectId":  project.ID,
			"queryId":    created.ID,
			"source":     "manual",
		},
		TargetID:   created.ID,
		TargetKind: "query",
	})
	return created, nil
}

func (api *issueSheetAPI) updateIssue(ctx context.Context, actor issueSheetActor, project issueSheetProject, issueRef string, r *http.Request) (any, int, error) {
	var body updateIssueBody
	if err := readIssueSheetBody(r, &body); err != nil {
		return nil, 0, err
	}
	// Nor may a query move to a language they cannot edit.
	if body.TargetLocale.Present && !project.allowsQueryEdit(body.TargetLocale.Value) {
		return nil, 0, issueSheetForbidden()
	}
	issueID, err := api.resolveIssueID(ctx, actor.organizationID, project.ID, issueRef)
	if err != nil {
		var failure *issueSheetError
		if errors.As(err, &failure) && failure.Code == "issue_not_found" {
			return nil, 0, issueSheetFailure(400, "issue_sheet_issue_not_found", "Issue not found")
		}
		return nil, 0, err
	}

	if err := api.rules(r).Update(ctx, actor.shared(), project.shared(), issueID, queries.Change{
		Title: body.Title, Description: body.Description, IssueType: body.IssueType, Status: body.Status,
		TargetLocale: body.TargetLocale, SourcePath: body.SourcePath, SegmentID: body.SegmentID,
		TranslationKeyID: body.TranslationKeyID, AssigneeUserID: body.AssigneeUserID,
		LinkKind: body.LinkKind, LinkLabel: body.LinkLabel, LinkURL: body.LinkURL,
		BaseTitle: body.BaseTitle, BaseDescription: body.BaseDescription,
	}); err != nil {
		return nil, 0, err
	}
	issue, err := api.loadIssue(ctx, actor, project, issueID)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"issue": issue}, 200, nil
}

func (api *issueSheetAPI) setIssueValue(ctx context.Context, actor issueSheetActor, project issueSheetProject, issueRef string, r *http.Request) (any, int, error) {
	var body setValueBody
	if err := readIssueSheetBody(r, &body); err != nil {
		return nil, 0, err
	}
	if strings.TrimSpace(body.ColumnKey) == "" {
		return nil, 0, issueSheetFailure(400, "invalid_issue_sheet_value_payload", "Invalid issue sheet value payload")
	}
	issueID, err := api.resolveIssueID(ctx, actor.organizationID, project.ID, issueRef)
	if err != nil {
		return nil, 0, issueSheetFailure(400, "issue_sheet_issue_not_found", "Issue not found")
	}
	if err := api.rules(r).SetValue(ctx, actor.shared(), project.shared(), issueID, body.ColumnKey, body.Value); err != nil {
		return nil, 0, err
	}
	var value any
	if len(body.Value) > 0 {
		_ = json.Unmarshal(body.Value, &value)
	}
	return map[string]any{
		"value": map[string]any{
			"issueId":   issueRef,
			"columnKey": body.ColumnKey,
			"value":     value,
		},
	}, 200, nil
}
