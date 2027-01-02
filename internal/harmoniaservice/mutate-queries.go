package harmoniaservice

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"strings"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/contenteditor"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniagateway"
	"github.com/hyperlocalise/hyperlocalise/internal/queries"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	"github.com/hyperlocalise/hyperlocalise/internal/synctag"
	pb "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/jackc/pgx/v5"
)

var queryStatuses = []string{"open", "in_progress", "resolved", "wont_fix"}

func changesQueries(mutation *pb.Mutation) bool {
	switch mutation.GetIntent().(type) {
	case *pb.Mutation_CreateQuery, *pb.Mutation_AddQueryReply, *pb.Mutation_SetQueryStatus,
		*pb.Mutation_UpdateQuery, *pb.Mutation_SetQueryValue:
		return true
	default:
		return false
	}
}

// editQueries applies a change to queries with the REST API's rules, and returns the version of the
// row it wrote.
func (m Mutator) editQueries(ctx context.Context, tx pgx.Tx, identity harmoniagateway.Identity, mutation *pb.Mutation, run *mutationRun) (int64, error) {
	invalid := contenteditor.Failure(400, "invalid_query_payload", "Invalid query change")
	if !validQueryIntent(mutation) {
		return 0, invalid
	}
	rules := queries.Rules{Pool: tx, AfterCommit: func(work func(context.Context, contenteditor.DB)) {
		run.afterCommit = append(run.afterCommit, work)
	}}
	switch intent := mutation.Intent.(type) {
	case *pb.Mutation_CreateQuery:
		create := intent.CreateQuery
		actor, project, err := m.queryAccess(ctx, tx, identity, create.GetProjectId(), mutation, run)
		if err != nil {
			return 0, err
		}
		values := map[string]json.RawMessage{}
		for column, value := range create.GetValues() {
			if !json.Valid([]byte(value)) {
				return 0, invalid
			}
			values[column] = json.RawMessage(value)
		}
		var priority string
		_ = json.Unmarshal(values[queries.PriorityColumn], &priority)
		created, err := rules.Create(ctx, actor, project, queries.NewQuery{
			ID: contenteditor.CanonicalID(create.GetQueryId()), Title: create.GetTitle(), Description: create.GetDescription(),
			IssueType: create.GetIssueType(), Status: create.GetStatus(), TargetLocale: filled(create.GetTargetLocale()),
			SourcePath: filled(create.GetSourcePath()), SegmentID: filled(create.GetSegmentId()),
			TranslationKeyID: filled(create.GetTranslationKeyId()), AssigneeUserID: filled(create.GetAssigneeUserId()),
			LinkKind: filled(create.GetLinkKind()), LinkLabel: filled(create.GetLinkLabel()), LinkURL: filled(create.GetLinkUrl()),
			TemplateKey: filled(create.GetTemplateKey()), Priority: priority, Values: values,
		})
		if err != nil {
			return 0, err
		}
		if err := queries.RecordCreated(ctx, tx, actor, project.ID, created); err != nil {
			return 0, err
		}
		return queryVersion(ctx, tx, created.ID)
	case *pb.Mutation_AddQueryReply:
		reply := intent.AddQueryReply
		queryID, actor, project, err := m.queryTarget(ctx, tx, identity, reply.GetQueryId(), mutation, run)
		if err != nil {
			return 0, err
		}
		id, err := rules.AddReply(ctx, actor, project.ID, queryID, queries.NewReply{
			ID: contenteditor.CanonicalID(reply.GetReplyId()), Body: reply.GetBody(), ParentID: reply.GetParentId(),
			MentionedUserIDs: reply.GetMentionedUserIds(), MentionedQueryIDs: reply.GetMentionedQueryIds(),
		})
		if err != nil {
			return 0, err
		}
		var version int64
		err = tx.QueryRow(ctx, `select (extract(epoch from updated_at) * 1000000)::bigint from issue_sheet_comments where id = $1`, id).Scan(&version)
		return version, err
	case *pb.Mutation_SetQueryStatus:
		queryID, actor, project, err := m.queryTarget(ctx, tx, identity, intent.SetQueryStatus.GetQueryId(), mutation, run)
		if err != nil {
			return 0, err
		}
		if err := rules.Update(ctx, actor, project, queryID, queries.Change{Status: &intent.SetQueryStatus.Status}); err != nil {
			return 0, err
		}
		return queryVersion(ctx, tx, queryID)
	case *pb.Mutation_UpdateQuery:
		update := intent.UpdateQuery
		queryID, actor, project, err := m.queryTarget(ctx, tx, identity, update.GetQueryId(), mutation, run)
		if err != nil {
			return 0, err
		}
		if err := rules.Update(ctx, actor, project, queryID, queries.Change{
			Title: update.Title, Description: update.Description, IssueType: update.IssueType, Status: update.Status,
			TargetLocale: changed(update.TargetLocale), SourcePath: changed(update.SourcePath), SegmentID: changed(update.SegmentId),
			TranslationKeyID: changed(update.TranslationKeyId), AssigneeUserID: changed(update.AssigneeUserId),
			LinkKind: changed(update.LinkKind), LinkLabel: changed(update.LinkLabel), LinkURL: changed(update.LinkUrl),
			BaseTitle: update.BaseTitle, BaseDescription: update.BaseDescription,
		}); err != nil {
			return 0, err
		}
		return queryVersion(ctx, tx, queryID)
	case *pb.Mutation_SetQueryValue:
		set := intent.SetQueryValue
		queryID, actor, project, err := m.queryTarget(ctx, tx, identity, set.GetQueryId(), mutation, run)
		if err != nil {
			return 0, err
		}
		if err := rules.SetValue(ctx, actor, project, queryID, set.GetColumnKey(), json.RawMessage(set.GetValue())); err != nil {
			return 0, err
		}
		return queryVersion(ctx, tx, queryID)
	default:
		return 0, invalid
	}
}

// validQueryIntent checks what the database would otherwise refuse with an error that a client
// would retry for ever.
func validQueryIntent(mutation *pb.Mutation) bool {
	ids := func(ids ...string) bool {
		return !slices.ContainsFunc(ids, func(id string) bool { return uuid.Validate(id) != nil })
	}
	optional := func(id string) bool { return id == "" || ids(id) }
	text := func(texts ...string) bool {
		return !slices.ContainsFunc(texts, func(text string) bool { return strings.ContainsRune(text, 0) })
	}
	// jsonb cannot hold a NUL, not even an escaped one.
	jsonText := func(column, value string) bool { return text(column, value) && !strings.Contains(value, `\u0000`) }
	switch intent := mutation.GetIntent().(type) {
	case *pb.Mutation_CreateQuery:
		c := intent.CreateQuery
		for column, value := range c.GetValues() {
			if !jsonText(column, value) {
				return false
			}
		}
		if c.GetStatus() != "" && !slices.Contains(queryStatuses, c.GetStatus()) {
			return false
		}
		return ids(c.GetQueryId()) && optional(c.GetTranslationKeyId()) && optional(c.GetAssigneeUserId()) &&
			text(c.GetProjectId(), c.GetTitle(), c.GetDescription(), c.GetIssueType(), c.GetTargetLocale(), c.GetSourcePath(),
				c.GetSegmentId(), c.GetLinkKind(), c.GetLinkLabel(), c.GetLinkUrl(), c.GetTemplateKey())
	case *pb.Mutation_AddQueryReply:
		r := intent.AddQueryReply
		return ids(r.GetReplyId(), r.GetQueryId()) && optional(r.GetParentId()) && ids(r.GetMentionedUserIds()...) &&
			ids(r.GetMentionedQueryIds()...) && text(r.GetBody())
	case *pb.Mutation_SetQueryStatus:
		return ids(intent.SetQueryStatus.GetQueryId()) && slices.Contains(queryStatuses, intent.SetQueryStatus.GetStatus())
	case *pb.Mutation_UpdateQuery:
		u := intent.UpdateQuery
		if u.Status != nil && !slices.Contains(queryStatuses, u.GetStatus()) {
			return false
		}
		return ids(u.GetQueryId()) && optional(u.GetTranslationKeyId()) && optional(u.GetAssigneeUserId()) &&
			text(u.GetTitle(), u.GetDescription(), u.GetIssueType(), u.GetTargetLocale(), u.GetSourcePath(), u.GetSegmentId(),
				u.GetLinkKind(), u.GetLinkLabel(), u.GetLinkUrl())
	case *pb.Mutation_SetQueryValue:
		v := intent.SetQueryValue
		return ids(v.GetQueryId()) && jsonText(v.GetColumnKey(), v.GetValue()) && json.Valid([]byte(v.GetValue()))
	default:
		return false
	}
}

// queryTarget is the query an edit changes, and what the person may do in its project.
func (m Mutator) queryTarget(ctx context.Context, tx pgx.Tx, identity harmoniagateway.Identity, queryID string, mutation *pb.Mutation, run *mutationRun) (string, queries.Actor, queries.Project, error) {
	fail := func(err error) (string, queries.Actor, queries.Project, error) {
		return "", queries.Actor{}, queries.Project{}, err
	}
	queryID = contenteditor.CanonicalID(queryID)
	servicelog.Identify(ctx, "query_id", queryID)
	var projectID string
	err := tx.QueryRow(ctx, `select project_id from issue_sheet_issues where id = $1`, queryID).Scan(&projectID)
	if errors.Is(err, pgx.ErrNoRows) {
		return fail(queries.Missing())
	}
	if err != nil {
		return fail(err)
	}
	actor, project, err := m.queryAccess(ctx, tx, identity, projectID, mutation, run)
	if err != nil {
		return fail(err)
	}
	// A change of the query takes the full lock at once. With the weaker one first, two people who
	// change a query at the same time would wait for each other.
	lock := "for update"
	if _, isReply := mutation.GetIntent().(*pb.Mutation_AddQueryReply); isReply {
		lock = "for key share"
	}
	// The access check can call out, so hold the query only now, and see that it is still there.
	err = tx.QueryRow(ctx, `select project_id from issue_sheet_issues where id = $1 and project_id = $2 `+lock,
		queryID, projectID).Scan(&projectID)
	if errors.Is(err, pgx.ErrNoRows) {
		return fail(queries.Missing())
	}
	if err != nil {
		return fail(err)
	}
	return queryID, actor, project, nil
}

func (m Mutator) queryAccess(ctx context.Context, tx pgx.Tx, identity harmoniagateway.Identity, projectID string, mutation *pb.Mutation, run *mutationRun) (queries.Actor, queries.Project, error) {
	var organizationID string
	err := tx.QueryRow(ctx, `select organization_id::text from projects where id = $1`, projectID).Scan(&organizationID)
	if errors.Is(err, pgx.ErrNoRows) {
		return queries.Actor{}, queries.Project{}, harmoniagateway.ErrNotFound
	}
	if err != nil {
		return queries.Actor{}, queries.Project{}, err
	}
	servicelog.Identify(ctx, "organization_id", organizationID, "project_id", projectID)
	auth := QueryAuthorizer{Files: Authorizer{Pool: tx, Membership: m.Membership}, Allowed: m.QueriesAllowed}
	actor, project, err := auth.access(ctx, identity, organizationID, projectID)
	if err != nil {
		return queries.Actor{}, queries.Project{}, err
	}
	if actor.UserID != identity.UserID {
		return queries.Actor{}, queries.Project{}, harmoniagateway.ErrPermissionDenied
	}
	run.projectID = project.ID
	// The change log then names the edit, as it does for the editor's.
	return actor, project, synctag.Tag(ctx, tx, synctag.UserOrSystem(actor.UserID).WithOperation(mutation.GetMutationId()))
}

func queryVersion(ctx context.Context, tx pgx.Tx, queryID string) (int64, error) {
	var version int64
	err := tx.QueryRow(ctx, `select `+queryVersionSQL+` from issue_sheet_issues i where i.id = $1`, queryID).Scan(&version)
	return version, err
}

// changed is a field of a change: left alone when the client did not set it, cleared when empty.
func changed(value *string) queries.Nullable {
	if value == nil {
		return queries.Nullable{}
	}
	return queries.Nullable{Present: true, Value: filled(*value)}
}

// filled is a field the client set, or nil.
func filled(value string) *string {
	if value == "" {
		return nil
	}
	return &value
}
