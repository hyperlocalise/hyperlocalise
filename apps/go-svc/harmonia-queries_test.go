package main

import (
	"context"
	"encoding/json"
	"errors"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniafeed"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniagateway"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniaservice"
	"github.com/hyperlocalise/hyperlocalise/internal/queries"
	pb "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/stretchr/testify/require"
	"google.golang.org/protobuf/proto"
)

func queriesInPlan(context.Context, string) (bool, error) { return true, nil }

func (f taskFixture) queriesScope() *pb.Scope {
	return &pb.Scope{
		OrganizationId: f.scope.OrganizationID,
		ProjectId:      f.scope.ProjectID,
		Kind:           pb.ScopeKind_SCOPE_KIND_PROJECT_QUERIES,
	}
}

func (f taskFixture) identity() harmoniagateway.Identity {
	return harmoniagateway.Identity{UserID: f.scope.UserID, Credential: AuthClaims{UserID: f.scope.WorkOSUserID}}
}

func (f taskFixture) authorizeQueries(t *testing.T, role string, scope *pb.Scope, plan harmoniaservice.PlanCheck) error {
	t.Helper()
	seeded := role
	if role == vendorRole {
		seeded = "reviewer"
	}
	files := harmoniaservice.Authorizer{Pool: f.scope.Pool, Membership: f.scope.Membership(seeded)}
	return harmoniaservice.QueryAuthorizer{Files: files, Allowed: plan}.Authorize(t.Context(), f.identity(), scope)
}

func (f taskFixture) pushQueries(t *testing.T, role string, mutations ...*pb.Mutation) *pb.PushResult {
	t.Helper()
	m := harmoniaservice.Mutator{Pool: f.scope.Pool, Membership: f.scope.Membership(role), QueriesAllowed: queriesInPlan}
	result, err := m.Push(t.Context(), f.identity(), &pb.ClientInfo{ClientId: "laptop"}, &pb.Push{Mutations: mutations})
	require.NoError(t, err)
	return result
}

func createQuery(projectID, id string, counter uint64, locale string) *pb.Mutation {
	return &pb.Mutation{MutationId: uuid.NewString(), Counter: counter, Intent: &pb.Mutation_CreateQuery{CreateQuery: &pb.CreateQuery{
		QueryId: id, ProjectId: projectID, Title: "What does this mean?", TargetLocale: locale, Values: map[string]string{"priority": `"P0"`},
	}}}
}

func addQueryReply(queryID, id, parentID, body string, counter uint64) *pb.Mutation {
	return &pb.Mutation{MutationId: uuid.NewString(), Counter: counter, Intent: &pb.Mutation_AddQueryReply{AddQueryReply: &pb.AddQueryReply{
		QueryId: queryID, ReplyId: id, ParentId: parentID, Body: body,
	}}}
}

func setQueryStatus(queryID, status string, counter uint64) *pb.Mutation {
	return &pb.Mutation{MutationId: uuid.NewString(), Counter: counter, Intent: &pb.Mutation_SetQueryStatus{SetQueryStatus: &pb.SetQueryStatus{
		QueryId: queryID, Status: status,
	}}}
}

func TestHarmoniaQueriesAreForWhoeverOpensTheProject(t *testing.T) {
	admin := newTaskFixture(t, "admin")
	require.NoError(t, admin.authorizeQueries(t, "admin", admin.queriesScope(), queriesInPlan))
	require.ErrorIs(t, admin.authorizeQueries(t, "admin", admin.queriesScope(), nil), harmoniagateway.ErrPermissionDenied)
	require.ErrorIs(t, admin.authorizeQueries(t, "admin", admin.queriesScope(),
		func(context.Context, string) (bool, error) { return false, nil }), harmoniagateway.ErrPermissionDenied)
	down := errors.New("billing is down")
	require.ErrorIs(t, admin.authorizeQueries(t, "admin", admin.queriesScope(),
		func(context.Context, string) (bool, error) { return false, down }), down, "not a refusal")

	translator := newTaskFixture(t, "translator")
	require.ErrorIs(t, translator.authorizeQueries(t, "translator", translator.queriesScope(), queriesInPlan), harmoniagateway.ErrNotFound)
	translator.mustGrant(t, "translator", []string{"fr"})
	require.NoError(t, translator.authorizeQueries(t, "translator", translator.queriesScope(), queriesInPlan), "a grant reads them all")

	vendor := newTaskFixture(t, vendorRole)
	vendor.mustTask(t, taskSeed{step: "edit"})
	require.ErrorIs(t, vendor.authorizeQueries(t, vendorRole, vendor.queriesScope(), queriesInPlan), harmoniagateway.ErrPermissionDenied)

	elsewhere := admin.queriesScope()
	elsewhere.ProjectId = translator.scope.ProjectID
	require.ErrorIs(t, admin.authorizeQueries(t, "admin", elsewhere, queriesInPlan), harmoniagateway.ErrNotFound)
}

func TestHarmoniaQueryEditsSync(t *testing.T) {
	f := newTaskFixture(t, "admin")
	ctx := t.Context()
	mark := lastSyncSeq(t, f.scope.Pool)
	query, first, second := uuid.NewString(), uuid.NewString(), uuid.NewString()
	batch := []*pb.Mutation{
		createQuery(f.scope.ProjectID, query, 1, "fr"),
		addQueryReply(query, first, "", "It is a greeting.", 2),
		addQueryReply(query, second, first, "Thanks!", 3),
		setQueryStatus(query, "resolved", 4),
	}
	pushed := f.pushQueries(t, "admin", batch...)
	for _, result := range pushed.Results {
		require.Positive(t, result.GetApplied().GetVersion(), result.String())
	}
	// A receipt lost on the way back must not post anything twice.
	require.True(t, proto.Equal(pushed, f.pushQueries(t, "admin", batch...)))

	store := harmoniaservice.QueryStore{Pool: f.scope.Pool}
	var records []*pb.Record
	cursor, err := store.Snapshot(ctx, f.queriesScope(), 2, func(page []*pb.Record) error {
		records = append(records, page...)
		return nil
	})
	require.NoError(t, err)
	require.NotEmpty(t, cursor)
	require.Len(t, records, 3)
	saved := records[0].GetQuery()
	require.Equal(t, query, saved.GetId())
	require.NotEmpty(t, saved.GetIdentifier())
	require.Equal(t, []string{"What does this mean?", "resolved", "fr", f.scope.UserID, `"P0"`},
		[]string{saved.GetTitle(), saved.GetStatus(), saved.GetTargetLocale(), saved.GetReporterUserId(), saved.GetValues()["priority"]})
	require.NotNil(t, saved.GetResolvedAt())
	root, answer := records[1].GetQueryReply(), records[2].GetQueryReply()
	require.Equal(t, []string{first, second, first}, []string{root.GetId(), answer.GetId(), answer.GetParentId()})
	require.Greater(t, answer.GetPath(), root.GetPath())
	require.Equal(t, int32(1), answer.GetDepth())
	require.Nil(t, root.GetAgentAnswer())

	// Every change names the mutation that made it.
	logged := map[string][]string{}
	rows, err := f.scope.Pool.Query(ctx, `select entity_kind, entity_id, coalesce(operation_id, '') from sync_changes
        where project_id = $1 and seq > $2 and entity_kind in ('query', 'query_reply') order by seq`, f.scope.ProjectID, mark)
	require.NoError(t, err)
	defer rows.Close()
	for rows.Next() {
		var kind, id, operation string
		require.NoError(t, rows.Scan(&kind, &id, &operation))
		logged[operation] = append(logged[operation], kind+" "+id)
	}
	require.NoError(t, rows.Err())
	require.Contains(t, logged[batch[0].GetMutationId()], "query "+query)
	require.Contains(t, logged[batch[1].GetMutationId()], "query_reply "+first)
	require.Contains(t, logged[batch[3].GetMutationId()], "query "+query)

	// A row that is gone, or is another project's, is named as deleted and says nothing else.
	elsewhere := newTaskFixture(t, "admin")
	changes, err := store.Changes(ctx, elsewhere.queriesScope(), []harmoniafeed.Change{{Kind: harmoniafeed.KindQuery, EntityID: query}})
	require.NoError(t, err)
	require.Equal(t, query, changes[0].GetTombstone().GetId())
	require.Equal(t, pb.EntityKind_ENTITY_KIND_QUERY, changes[0].GetTombstone().GetKind())
	require.NoError(t, queries.Rules{Pool: f.scope.Pool}.DeleteReply(ctx,
		queries.Actor{UserID: f.scope.UserID, OrganizationID: f.scope.OrganizationID, Role: "admin"}, f.scope.ProjectID, query, first))
	changes, err = store.Changes(ctx, f.queriesScope(), []harmoniafeed.Change{
		{Kind: harmoniafeed.KindQuery, EntityID: query}, {Kind: harmoniafeed.KindQueryReply, EntityID: second},
	})
	require.NoError(t, err)
	require.Equal(t, query, changes[0].GetUpsert().GetQuery().GetId())
	require.Equal(t, second, changes[1].GetTombstone().GetId())

	// An answer to a reply that was deleted while its writer was offline.
	late := f.pushQueries(t, "admin", addQueryReply(query, uuid.NewString(), first, "Too late", 5)).Results[0]
	require.Equal(t, pb.RejectReason_REJECT_REASON_NOT_FOUND, late.GetRejected().GetReason())
}

// The second of two people who change the same text is told, and nothing of their change is saved.
func TestHarmoniaQueryTextChangedMeanwhile(t *testing.T) {
	f := newTaskFixture(t, "admin")
	query := uuid.NewString()
	change := func(counter uint64, update *pb.UpdateQuery) *pb.MutationResult {
		update.QueryId = query
		return f.pushQueries(t, "admin", &pb.Mutation{
			MutationId: uuid.NewString(), Counter: counter, Intent: &pb.Mutation_UpdateQuery{UpdateQuery: update},
		}).Results[0]
	}
	require.NotNil(t, f.pushQueries(t, "admin", createQuery(f.scope.ProjectID, query, 1, "fr")).Results[0].GetApplied())
	require.NotNil(t, change(2, &pb.UpdateQuery{Description: new("Theirs"), BaseDescription: new("")}).GetApplied())

	late := change(3, &pb.UpdateQuery{Description: new("Mine"), BaseDescription: new(""), Status: new("resolved")})
	require.Equal(t, pb.RejectReason_REJECT_REASON_CONFLICT, late.GetRejected().GetReason(), late.String())
	var description, status string
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(),
		`select description, status from issue_sheet_issues where id = $1`, query).Scan(&description, &status))
	require.Equal(t, []string{"Theirs", "open"}, []string{description, status})

	// Over the text they have read by now, and from a client that names no base.
	require.NotNil(t, change(4, &pb.UpdateQuery{Description: new("Mine"), BaseDescription: new("Theirs")}).GetApplied())
	require.NotNil(t, change(5, &pb.UpdateQuery{Description: new("Older client")}).GetApplied())
}

// Two people change different things about a query at once, and both changes stay.
func TestHarmoniaQueryChangesSync(t *testing.T) {
	f := newTaskFixture(t, "admin")
	query := uuid.NewString()
	change := func(counter uint64, update *pb.UpdateQuery) *pb.Mutation {
		update.QueryId = query
		return &pb.Mutation{MutationId: uuid.NewString(), Counter: counter, Intent: &pb.Mutation_UpdateQuery{UpdateQuery: update}}
	}
	value := func(counter uint64, column, json string) *pb.Mutation {
		return &pb.Mutation{MutationId: uuid.NewString(), Counter: counter, Intent: &pb.Mutation_SetQueryValue{
			SetQueryValue: &pb.SetQueryValue{QueryId: query, ColumnKey: column, Value: json},
		}}
	}
	created := f.pushQueries(t, "admin", createQuery(f.scope.ProjectID, query, 1, "fr")).Results[0].GetApplied()
	require.NotNil(t, created)
	mark := lastSyncSeq(t, f.scope.Pool)
	edits := []*pb.Mutation{
		change(2, &pb.UpdateQuery{Title: new("Which greeting?"), TargetLocale: new("")}),
		change(3, &pb.UpdateQuery{AssigneeUserId: &f.scope.UserID, Status: new("in_progress")}),
		value(4, "priority", `"P1"`),
		value(5, "owner_note", `"Ask Ada"`),
		value(6, "owner_note", "null"),
	}
	// Each version is higher than the last, also when only a column value changes: a client keeps its
	// own edit on screen by it.
	last := created.GetVersion()
	for _, edit := range edits {
		applied := f.pushQueries(t, "admin", edit).Results[0].GetApplied()
		require.NotNil(t, applied, edit.String())
		require.Greater(t, applied.GetVersion(), last, edit.String())
		last = applied.GetVersion()
	}
	changes, err := harmoniaservice.QueryStore{Pool: f.scope.Pool}.Changes(t.Context(), f.queriesScope(),
		[]harmoniafeed.Change{{Kind: harmoniafeed.KindQuery, EntityID: query}})
	require.NoError(t, err)
	saved := changes[0].GetUpsert().GetQuery()
	require.Equal(t, last, saved.GetVersion())
	require.Equal(t, []string{"Which greeting?", "", "in_progress", f.scope.UserID, `"P1"`, "null"},
		[]string{
			saved.GetTitle(), saved.GetTargetLocale(), saved.GetStatus(), saved.GetAssigneeUserId(),
			saved.GetValues()["priority"], saved.GetValues()["owner_note"],
		})
	var logged int
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select count(distinct operation_id) from sync_changes
        where project_id = $1 and seq > $2 and entity_kind = 'query' and entity_id = $3`, f.scope.ProjectID, mark, query).Scan(&logged))
	require.Equal(t, len(edits), logged)

	refused := f.pushQueries(t, "admin",
		value(7, "no_such_column", `"x"`),
		value(8, "priority", `"urgent"`),
		change(9, &pb.UpdateQuery{AssigneeUserId: new(uuid.NewString())}),
	)
	for _, result := range refused.Results {
		require.NotNil(t, result.GetRejected(), result.String())
	}
}

func TestHarmoniaQueryRejections(t *testing.T) {
	f := newTaskFixture(t, "translator")
	f.mustGrant(t, "translator", []string{"fr"})
	french, german := uuid.NewString(), uuid.NewString()
	malformed := createQuery(f.scope.ProjectID, uuid.NewString(), 7, "fr")
	malformed.GetCreateQuery().Values["priority"] = "P0"
	result := f.pushQueries(t, "translator",
		createQuery(f.scope.ProjectID, french, 1, "fr"),
		createQuery(f.scope.ProjectID, german, 2, "de"),
		createQuery(f.scope.ProjectID, french, 3, "fr"),
		setQueryStatus(uuid.NewString(), "resolved", 4),
		setQueryStatus(french, "done", 5),
		addQueryReply(french, uuid.NewString(), "", "  ", 6),
		malformed,
	)
	require.NotNil(t, result.Results[0].GetApplied(), result.String())
	for i, want := range []pb.RejectReason{
		pb.RejectReason_REJECT_REASON_PERMISSION_DENIED,
		pb.RejectReason_REJECT_REASON_INVALID_ARGUMENT,
		pb.RejectReason_REJECT_REASON_NOT_FOUND,
		pb.RejectReason_REJECT_REASON_INVALID_ARGUMENT,
		pb.RejectReason_REJECT_REASON_INVALID_ARGUMENT,
		pb.RejectReason_REJECT_REASON_INVALID_ARGUMENT,
	} {
		require.Equal(t, want, result.Results[i+1].GetRejected().GetReason(), i+1)
	}
}

// A query made in Harmonia is recorded like one made over REST.
func TestHarmoniaCreatedQueryIsInTheActivityLog(t *testing.T) {
	f := newTaskFixture(t, "admin")
	query := uuid.NewString()
	require.NotNil(t, f.pushQueries(t, "admin", createQuery(f.scope.ProjectID, query, 1, "fr")).Results[0].GetApplied())
	var raw []byte
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select payload from organization_activity_events
        where event_type = 'query_created' and target_kind = 'query' and target_id = $1`, query).Scan(&raw))
	var payload map[string]string
	require.NoError(t, json.Unmarshal(raw, &payload))
	require.Equal(t, query, payload["queryId"])
	require.Equal(t, "manual", payload["source"])
}

// A scope of recent queries leaves out the ones closed long ago, until something of one changes. Then
// the whole query comes, because a client that has only a part of its replies would show only those.
func TestHarmoniaRecentQueries(t *testing.T) {
	f := newTaskFixture(t, "admin")
	ctx := t.Context()
	open, closed, old := uuid.NewString(), uuid.NewString(), uuid.NewString()
	first, second, recent, asked, answered := uuid.NewString(), uuid.NewString(), uuid.NewString(), uuid.NewString(), uuid.NewString()
	for _, result := range f.pushQueries(t, "admin",
		createQuery(f.scope.ProjectID, open, 1, "fr"),
		createQuery(f.scope.ProjectID, closed, 2, "fr"),
		createQuery(f.scope.ProjectID, old, 3, "fr"),
		addQueryReply(old, first, "", "First", 4),
		addQueryReply(old, second, first, "Second", 5),
		addQueryReply(closed, recent, "", "Recent", 6),
		setQueryStatus(closed, "resolved", 7),
		setQueryStatus(old, "resolved", 8),
		addQueryReply(open, asked, "", "Asked", 9),
		addQueryReply(open, answered, asked, "Answered", 10),
	).Results {
		require.NotNil(t, result.GetApplied(), result.String())
	}
	// An open query stays, however old it is.
	_, err := f.scope.Pool.Exec(ctx, `update issue_sheet_issues set created_at = now() - interval '90 days', updated_at = now() - interval '60 days'
        where id = any($1::uuid[])`, []string{open, old})
	require.NoError(t, err)

	store := harmoniaservice.QueryStore{Pool: f.scope.Pool}
	idOf := func(record *pb.Record) string {
		return record.GetQuery().GetId() + record.GetQueryReply().GetId()
	}
	snapshot := func(scope *pb.Scope) (ids []string) {
		_, err := store.Snapshot(ctx, scope, 2, func(page []*pb.Record) error {
			for _, record := range page {
				ids = append(ids, idOf(record))
			}
			return nil
		})
		require.NoError(t, err)
		return ids
	}
	changed := func(scope *pb.Scope, changes ...harmoniafeed.Change) (ids []string) {
		out, err := store.Changes(ctx, scope, changes)
		require.NoError(t, err)
		for _, change := range out {
			ids = append(ids, idOf(change.GetUpsert())+change.GetTombstone().GetId())
		}
		return ids
	}
	scope := f.queriesScope()
	require.ElementsMatch(t, []string{open, closed, old, first, second, recent, asked, answered}, snapshot(scope), "an older app asks for all of them")
	reply := harmoniafeed.Change{Kind: harmoniafeed.KindQueryReply, EntityID: second}
	require.Equal(t, []string{second}, changed(scope, reply))

	scope.RecentQueries = true
	require.ElementsMatch(t, []string{open, closed, recent, asked, answered}, snapshot(scope))
	require.Equal(t, []string{old, first, second, second}, changed(scope, reply))
	require.Equal(t, []string{old, first, second, old}, changed(scope, harmoniafeed.Change{Kind: harmoniafeed.KindQuery, EntityID: old}))
	require.Equal(t, []string{recent}, changed(scope, harmoniafeed.Change{Kind: harmoniafeed.KindQueryReply, EntityID: recent}), "every client has it")
	require.Equal(t, []string{first}, changed(scope, harmoniafeed.Change{Kind: harmoniafeed.KindQueryReply, EntityID: first, Deleted: true}))

	// Every client has an open query, so a reply to it comes alone. A change to the query itself may
	// have just opened it again, and then clients lack its replies.
	answer := harmoniafeed.Change{Kind: harmoniafeed.KindQueryReply, EntityID: answered}
	reopened := harmoniafeed.Change{Kind: harmoniafeed.KindQuery, EntityID: open}
	require.Equal(t, []string{answered}, changed(scope, answer))
	require.Equal(t, []string{open, asked, answered, open}, changed(scope, reopened))
	require.Equal(t, []string{open, asked, answered, answered, open}, changed(scope, answer, reopened))
	require.Equal(t, []string{old, first, second, answered, second}, changed(scope, answer, reply), "only the closed one comes whole")
}
