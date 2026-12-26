package harmoniaservice

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/contenteditor"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniafeed"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniagateway"
	"github.com/hyperlocalise/hyperlocalise/internal/queries"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/jackc/pgx/v5"
	"google.golang.org/protobuf/types/known/timestamppb"
)

// PlanCheck reports whether an organization's plan includes a feature. An error means that it could
// not be found out.
type PlanCheck func(ctx context.Context, organizationID string) (bool, error)

// QueryAuthorizer holds a project's queries to the REST rules: anyone who can open the project
// reads all of them, when the workspace's plan includes queries. A vendor does not.
type QueryAuthorizer struct {
	Files Authorizer
	// Allowed is the plan check. Without one nobody may read queries.
	Allowed PlanCheck
}

func (a QueryAuthorizer) Authorize(ctx context.Context, identity harmoniagateway.Identity, scope *harmoniav1.Scope) error {
	_, _, err := a.access(ctx, identity, scope.GetOrganizationId(), scope.GetProjectId())
	return err
}

// access is the person and the project as the shared query rules know them.
func (a QueryAuthorizer) access(ctx context.Context, identity harmoniagateway.Identity, organizationID, projectID string) (queries.Actor, queries.Project, error) {
	none := func(err error) (queries.Actor, queries.Project, error) {
		return queries.Actor{}, queries.Project{}, err
	}
	person, err := a.Files.actor(ctx, identity, organizationID, false)
	if err != nil {
		return none(err)
	}
	actor := queries.Actor{UserID: person.UserID, OrganizationID: person.OrganizationID, Role: person.Role}
	if !actor.CanRead() || a.Allowed == nil {
		return none(harmoniagateway.ErrPermissionDenied)
	}
	allowed, err := a.Allowed(ctx, person.OrganizationID)
	if err != nil {
		return none(fmt.Errorf("check the plan for queries: %w", err))
	}
	if !allowed {
		return none(harmoniagateway.ErrPermissionDenied)
	}
	project, err := queries.ReadableProject(ctx, a.Files.Pool, actor, projectID)
	var missing *contenteditor.Error
	switch {
	case errors.As(err, &missing) && missing.Code == "project_not_found":
		return none(harmoniagateway.ErrNotFound)
	case err != nil:
		return none(err)
	case project.ID != projectID:
		return none(harmoniagateway.ErrNotFound)
	}
	return actor, project, nil
}

// QueryStore reads a project's queries, with their column values, and their replies.
type QueryStore struct{ Pool contenteditor.Pool }

// queryVersionSQL is the version of the query i: when it or one of its column values was last
// written, whichever is later. A value has its own time, and leaves the query's alone.
const queryVersionSQL = `(extract(epoch from greatest(i.updated_at, (
                select max(v.updated_at) from issue_sheet_row_values v where v.issue_id = i.id))) * 1000000)::bigint`

// recentQueries is how long a closed query without changes stays in a scope of recent queries.
const recentQueries = 30 * 24 * time.Hour

// queryReads read each kind of row in a project: $1 organization, $2 project. Changes are looked up
// by the id column, a query's own rows by queryMatch, and recent narrows the rows to the queries that
// are open or changed since $3.
var queryReads = []struct {
	kind                                    harmoniafeed.EntityKind
	sql, order, idMatch, queryMatch, recent string
}{
	{
		harmoniafeed.KindQuery,
		`select i.id::text, i.project_id, i.identifier, i.number, i.title, i.description, i.issue_type, i.status,
            coalesce(i.target_locale, ''), coalesce(i.source_path, ''), coalesce(i.segment_id, ''),
            coalesce(i.translation_key_id::text, ''), coalesce(i.linked_comment_id::text, ''),
            coalesce(i.linked_agent_run_id::text, ''), coalesce(i.link_kind, ''), coalesce(i.link_label, ''),
            coalesce(i.link_url, ''), coalesce(i.external_ref, ''), coalesce(i.template_key, ''),
            coalesce(i.reporter_user_id::text, ''), reporter.first_name, reporter.last_name, reporter.email,
            coalesce(i.assignee_user_id::text, ''), assignee.first_name, assignee.last_name, assignee.email,
            coalesce(k.key, ''), coalesce(k.source_text, ''), coalesce(i.metadata #>> '{qaFinding,checkType}', ''),
            (select jsonb_object_agg(c.key, v.value) from issue_sheet_row_values v
                join issue_sheet_columns c on c.id = v.column_id where v.issue_id = i.id),
            i.created_at, i.updated_at, i.resolved_at, ` + queryVersionSQL + `
        from issue_sheet_issues i
        left join users reporter on reporter.id = i.reporter_user_id
        left join users assignee on assignee.id = i.assignee_user_id
        left join project_translation_keys k on k.id = i.translation_key_id
        where i.organization_id = $1::uuid and i.project_id = $2`,
		` order by i.number`, ` and i.id = any($3::uuid[])`, ` and i.id = any($3::uuid[])`,
		` and (i.resolved_at is null or i.updated_at >= $3)`,
	},
	{
		harmoniafeed.KindQueryReply,
		`select c.id::text, c.issue_id::text, coalesce(c.parent_id::text, ''), c.path, c.depth, c.body,
            c.author_kind = 'agent', coalesce(c.author_user_id::text, ''), u.first_name, u.last_name, u.email,
            coalesce(u.avatar_url, ''), c.mentioned_user_ids, c.mentioned_issue_ids, c.created_at, c.updated_at,
            a.status, coalesce(a.error_code, ''), coalesce(a.reply_comment_id::text, ''), a.updated_at
        from issue_sheet_comments c
        left join users u on u.id = c.author_user_id
        left join issue_comment_agent_replies a on a.request_comment_id = c.id
        where c.organization_id = $1::uuid and c.project_id = $2`,
		` order by c.created_at, c.id`, ` and c.id = any($3::uuid[])`, ` and c.issue_id = any($3::uuid[])`,
		` and exists (select 1 from issue_sheet_issues i where i.id = c.issue_id
            and (i.resolved_at is null or i.updated_at >= $3))`,
	},
}

func (s QueryStore) Snapshot(ctx context.Context, scope *harmoniav1.Scope, pageSize int, emit func([]*harmoniav1.Record) error) (string, error) {
	tx, cursor, err := beginSnapshot(ctx, s.Pool)
	if err != nil {
		return "", err
	}
	defer func() { _ = tx.Rollback(context.WithoutCancel(ctx)) }()
	page := make([]*harmoniav1.Record, 0, pageSize)
	since := time.Now().Add(-recentQueries)
	for _, read := range queryReads {
		sql, args := read.sql, []any{scope.GetOrganizationId(), scope.GetProjectId()}
		if scope.GetRecentQueries() {
			sql, args = sql+read.recent, append(args, since)
		}
		err := scanQueryRecords(ctx, tx, read.kind, sql+read.order, args,
			func(record *harmoniav1.Record) error {
				page = append(page, record)
				if len(page) < pageSize {
					return nil
				}
				full := page
				page = make([]*harmoniav1.Record, 0, pageSize)
				return emit(full)
			})
		if err != nil {
			return "", err
		}
	}
	if len(page) > 0 {
		if err := emit(page); err != nil {
			return "", err
		}
	}
	return cursor, tx.Commit(ctx)
}

// Changes sends each row as it is now. One that is gone was deleted, whatever its change said.
func (s QueryStore) Changes(ctx context.Context, scope *harmoniav1.Scope, changes []harmoniafeed.Change) ([]*harmoniav1.Change, error) {
	type key struct {
		kind harmoniafeed.EntityKind
		id   string
	}
	rows := map[key]*harmoniav1.Record{}
	for _, read := range queryReads {
		var wanted []string
		for _, c := range changes {
			if c.Kind == read.kind && !c.Deleted && !slices.Contains(wanted, c.EntityID) {
				wanted = append(wanted, c.EntityID)
			}
		}
		if len(wanted) == 0 {
			continue
		}
		err := scanQueryRecords(ctx, s.Pool, read.kind, read.sql+read.idMatch,
			[]any{scope.GetOrganizationId(), scope.GetProjectId(), wanted},
			func(record *harmoniav1.Record) error {
				rows[key{read.kind, recordID(record)}] = record
				return nil
			})
		if err != nil {
			return nil, err
		}
	}
	out := make([]*harmoniav1.Change, 0, len(changes))
	if scope.GetRecentQueries() {
		var touched []*harmoniav1.Record
		for _, record := range rows {
			touched = append(touched, record)
		}
		whole, err := s.oldQueries(ctx, scope, touched)
		if err != nil {
			return nil, err
		}
		for _, record := range whole {
			out = append(out, &harmoniav1.Change{Change: &harmoniav1.Change_Upsert{Upsert: record}})
		}
	}
	for _, c := range changes {
		change := &harmoniav1.Change{MutationId: c.OperationID, Attribution: attribution(c.Actor)}
		if record := rows[key{c.Kind, c.EntityID}]; record != nil && !c.Deleted {
			change.Change = &harmoniav1.Change_Upsert{Upsert: record}
		} else {
			change.Change = &harmoniav1.Change_Tombstone{Tombstone: &harmoniav1.Tombstone{Kind: entityKind(c.Kind), Id: c.EntityID}}
		}
		out = append(out, change)
	}
	return out, nil
}

// oldQueries reads the queries that the records belong to, with all their replies, when a client's
// snapshot can have left them out.
//
// A query that itself changed may have been closed until now, so its age decides. A reply leaves its
// query as it was: if that is open or changed recently, every client has it, or gets it with the
// change that made it so.
func (s QueryStore) oldQueries(ctx context.Context, scope *harmoniav1.Scope, records []*harmoniav1.Record) ([]*harmoniav1.Record, error) {
	since := time.Now().Add(-recentQueries)
	var old, changed, replied []string
	for _, record := range records {
		if query := record.GetQuery(); query != nil {
			changed = append(changed, query.GetId())
			if query.GetCreatedAt().AsTime().Before(since) {
				old = append(old, query.GetId())
			}
		}
	}
	for _, record := range records {
		id := record.GetQueryReply().GetQueryId()
		if id != "" && !slices.Contains(changed, id) && !slices.Contains(replied, id) {
			replied = append(replied, id)
		}
	}
	if len(replied) > 0 {
		rows, err := s.Pool.Query(ctx, `select id::text from issue_sheet_issues
            where id = any($1::uuid[]) and resolved_at is not null and updated_at < $2`, replied, since)
		if err != nil {
			return nil, fmt.Errorf("find old queries: %w", err)
		}
		closed, err := pgx.CollectRows(rows, pgx.RowTo[string])
		if err != nil {
			return nil, fmt.Errorf("find old queries: %w", err)
		}
		old = append(old, closed...)
	}
	if len(old) == 0 {
		return nil, nil
	}
	var whole []*harmoniav1.Record
	for _, read := range queryReads {
		err := scanQueryRecords(ctx, s.Pool, read.kind, read.sql+read.queryMatch+read.order,
			[]any{scope.GetOrganizationId(), scope.GetProjectId(), old}, func(record *harmoniav1.Record) error {
				whole = append(whole, record)
				return nil
			})
		if err != nil {
			return nil, err
		}
	}
	return whole, nil
}

func scanQueryRecords(ctx context.Context, db contenteditor.DB, kind harmoniafeed.EntityKind, sql string, args []any, each func(*harmoniav1.Record) error) error {
	rows, err := db.Query(ctx, sql, args...)
	if err != nil {
		return fmt.Errorf("read %s: %w", kind, err)
	}
	defer rows.Close()
	for rows.Next() {
		record, err := scanQueryRecord(kind, rows)
		if err != nil {
			return fmt.Errorf("scan %s: %w", kind, err)
		}
		if err := each(record); err != nil {
			return err
		}
	}
	return rows.Err()
}

func scanQueryRecord(kind harmoniafeed.EntityKind, row pgx.Row) (*harmoniav1.Record, error) {
	if kind == harmoniafeed.KindQueryReply {
		return scanQueryReply(row)
	}
	q := &harmoniav1.Query{}
	var reporterFirst, reporterLast, reporterEmail, assigneeFirst, assigneeLast, assigneeEmail *string
	var values []byte
	var createdAt, updatedAt time.Time
	var resolvedAt *time.Time
	if err := row.Scan(&q.Id, &q.ProjectId, &q.Identifier, &q.Number, &q.Title, &q.Description, &q.IssueType, &q.Status,
		&q.TargetLocale, &q.SourcePath, &q.SegmentId, &q.TranslationKeyId, &q.LinkedCommentId, &q.LinkedAgentRunId,
		&q.LinkKind, &q.LinkLabel, &q.LinkUrl, &q.ExternalRef, &q.TemplateKey,
		&q.ReporterUserId, &reporterFirst, &reporterLast, &reporterEmail,
		&q.AssigneeUserId, &assigneeFirst, &assigneeLast, &assigneeEmail,
		&q.KeyName, &q.SourceText, &q.QaCheckType, &values, &createdAt, &updatedAt, &resolvedAt, &q.Version); err != nil {
		return nil, err
	}
	var err error
	if q.Values, err = columnValues(values); err != nil {
		return nil, err
	}
	q.ReporterName = memberName(reporterFirst, reporterLast, reporterEmail)
	q.AssigneeName = memberName(assigneeFirst, assigneeLast, assigneeEmail)
	q.CreatedAt, q.UpdatedAt = timestamppb.New(createdAt), timestamppb.New(updatedAt)
	q.ResolvedAt = optionalTimestamp(resolvedAt)
	return &harmoniav1.Record{Entity: &harmoniav1.Record_Query{Query: q}}, nil
}

func scanQueryReply(row pgx.Row) (*harmoniav1.Record, error) {
	r := &harmoniav1.QueryReply{}
	var first, last, email, answerStatus *string
	var users, mentionedQueries []byte
	var createdAt, updatedAt time.Time
	var answeredAt *time.Time
	answer := &harmoniav1.QueryAgentAnswer{}
	if err := row.Scan(&r.Id, &r.QueryId, &r.ParentId, &r.Path, &r.Depth, &r.Body, &r.ByAgent, &r.AuthorUserId,
		&first, &last, &email, &r.AuthorAvatarUrl, &users, &mentionedQueries, &createdAt, &updatedAt,
		&answerStatus, &answer.ErrorCode, &answer.ReplyId, &answeredAt); err != nil {
		return nil, err
	}
	// A malformed list mentions no one; the reply still syncs.
	_ = json.Unmarshal(users, &r.MentionedUserIds)
	_ = json.Unmarshal(mentionedQueries, &r.MentionedQueryIds)
	r.AuthorName = memberName(first, last, email)
	r.CreatedAt, r.UpdatedAt = timestamppb.New(createdAt), timestamppb.New(updatedAt)
	r.Version = updatedAt.UnixMicro()
	if answerStatus != nil {
		answer.Status, answer.UpdatedAt = *answerStatus, optionalTimestamp(answeredAt)
		r.AgentAnswer = answer
	}
	return &harmoniav1.Record{Entity: &harmoniav1.Record_QueryReply{QueryReply: r}}, nil
}

// columnValues splits a query's values into one JSON text for each column.
func columnValues(raw []byte) (map[string]string, error) {
	if len(raw) == 0 {
		return nil, nil
	}
	var parts map[string]json.RawMessage
	if err := json.Unmarshal(raw, &parts); err != nil {
		return nil, fmt.Errorf("read column values: %w", err)
	}
	values := make(map[string]string, len(parts))
	for column, value := range parts {
		values[column] = string(value)
	}
	return values, nil
}

// memberName is a person's name, or their email address when they have none, as the queries REST API
// shows them. Unlike a file's scope, everyone who reads queries is a member who may see it.
func memberName(first, last, email *string) string {
	if name := contenteditor.FormatAuthor(first, last, email); name != nil {
		return *name
	}
	return ""
}
