package main

import (
	"bytes"
	"context"
	"encoding/json"
	"log/slog"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniagateway"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniaservice"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	pb "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
	"google.golang.org/protobuf/proto"
)

func (f taskFixture) pushMutations(t *testing.T, role string, mutations ...*pb.Mutation) *pb.PushResult {
	t.Helper()
	m := harmoniaservice.Mutator{Pool: f.scope.Pool, Membership: f.scope.Membership(role)}
	identity := harmoniagateway.Identity{UserID: f.scope.UserID, Credential: AuthClaims{UserID: f.scope.WorkOSUserID}}
	result, err := m.Push(t.Context(), identity, &pb.ClientInfo{ClientId: "desktop"}, &pb.Push{Mutations: mutations})
	require.NoError(t, err)
	return result
}

func syncSave(key, text string, counter uint64, base int64) *pb.Mutation {
	return &pb.Mutation{MutationId: uuid.NewString(), Counter: counter, BaseVersion: base, Intent: &pb.Mutation_SaveTranslation{SaveTranslation: &pb.SaveTranslation{KeyId: key, Locale: "fr", Text: text}}}
}

func syncStatus(key string, status pb.TranslationStatus, counter uint64, base int64) *pb.Mutation {
	return &pb.Mutation{MutationId: uuid.NewString(), Counter: counter, BaseVersion: base, Intent: &pb.Mutation_SetTranslationStatus{SetTranslationStatus: &pb.SetTranslationStatus{KeyId: key, Locale: "fr", Status: status}}}
}

func TestHarmoniaReplay(t *testing.T) {
	f := newTaskFixture(t, "admin")
	root := uuid.NewString()
	batch := []*pb.Mutation{
		syncSave(f.keyID, "Bonjour", 1, 0),
		syncSave(f.keyID, "Salut", 2, 0),
		syncSave(f.keyID, "Bonjour", 3, 0),
		syncStatus(f.keyID, pb.TranslationStatus_TRANSLATION_STATUS_NEEDS_REVIEW, 4, 1),
		{MutationId: uuid.NewString(), Counter: 5, Intent: &pb.Mutation_AddComment{AddComment: &pb.AddComment{KeyId: f.keyID, Locale: "fr", Text: "Question", CommentId: root}}},
		{MutationId: uuid.NewString(), Counter: 6, Intent: &pb.Mutation_AddComment{AddComment: &pb.AddComment{KeyId: f.keyID, Locale: "fr", Text: "Reply", CommentId: uuid.NewString(), ParentId: root}}},
		{MutationId: uuid.NewString(), Counter: 7, Intent: &pb.Mutation_ResolveComment{ResolveComment: &pb.ResolveComment{CommentId: root, Resolved: true}}},
	}
	first := f.pushMutations(t, "admin", batch...)
	for i, version := range []int64{1, 0, 1, 2, 1, 1, 2} {
		require.Equal(t, version, first.Results[i].GetApplied().GetVersion(), first.Results[i].String())
	}
	conflict := first.Results[1].GetRejected()
	require.Equal(t, pb.RejectReason_REJECT_REASON_CONFLICT, conflict.GetReason())
	require.Equal(t, "Bonjour", conflict.GetCurrent().GetTranslation().GetText())
	mark := lastSyncSeq(t, f.scope.Pool)
	require.True(t, proto.Equal(first, f.pushMutations(t, "admin", batch...)))
	require.Empty(t, syncLogAfter(t, f.scope.Pool, f.scope.ProjectID, mark))
	var revisions, events, comments int
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select
 (select count(*) from project_translation_revisions where translation_key_id=$1),
 (select count(*) from organization_activity_events where target_id=$1::uuid::text),
 (select count(*) from project_translation_comments where translation_key_id=$1)`, f.keyID).Scan(&revisions, &events, &comments))
	require.Equal(t, 2, revisions)
	require.Equal(t, 4, events)
	require.Equal(t, 2, comments)
}

func TestHarmoniaSaveMatchesREST(t *testing.T) {
	f := newTaskFixture(t, "admin")
	ctx := t.Context()
	snapshot := func(db dictionaryDB) string {
		t.Helper()
		var data string
		require.NoError(t, db.QueryRow(ctx, `select jsonb_build_array(
   to_jsonb(t)-'{id,created_at,updated_at}'::text[],
   to_jsonb(r)-'{id,translation_id,created_at,txid}'::text[],
   e.event_type,e.actor_kind,e.actor_user_id,e.target_kind,e.target_id,e.payload-'revisionId'
  )::text from project_translations t join project_translation_revisions r on r.translation_id=t.id
  join organization_activity_events e on e.target_id=t.translation_key_id::text
  where t.translation_key_id=$1`, f.keyID).Scan(&data))
		return data
	}
	tx, err := f.scope.Pool.Begin(ctx)
	require.NoError(t, err)
	defer func() { _ = tx.Rollback(ctx) }()
	api := editorCatAPI{Pool: tx}
	actor := editorCatActor{UserID: f.scope.UserID, OrganizationID: f.scope.OrganizationID, Role: "admin"}
	project := editorCatProject{ID: f.scope.ProjectID, Source: "native"}
	body := `{"sourcePath":"` + f.path + `","externalStringId":"` + f.keyID + `","targetLocale":"fr","text":"Bonjour"}`
	_, _, err = api.saveTranslation(httptest.NewRequest("POST", "/", strings.NewReader(body)), actor, project)
	require.NoError(t, err)
	rest := snapshot(tx)
	require.NoError(t, tx.Rollback(ctx))
	require.NotNil(t, f.pushMutations(t, "admin", syncSave(f.keyID, "Bonjour", 1, 0)).Results[0].GetApplied())
	require.JSONEq(t, rest, snapshot(f.scope.Pool))
}

func TestHarmoniaRejections(t *testing.T) {
	f := newTaskFixture(t, "admin")
	_, err := f.scope.Pool.Exec(t.Context(), `insert into project_cat_segment_locks(organization_id,project_id,target_locale,external_string_id,locked_by_user_id) values($1,$2,'fr',$3,$4)`, f.scope.OrganizationID, f.scope.ProjectID, f.keyID, f.scope.UserID)
	require.NoError(t, err)
	batch := []*pb.Mutation{syncSave(f.keyID, "Hello", 1, 0), syncSave(uuid.NewString(), "Hello", 2, 0), syncSave(f.otherKey, strings.Repeat("a", 100001), 3, 0), syncSave(f.otherKey, "Gap", 5, 0)}
	result := f.pushMutations(t, "admin", batch...)
	for i, want := range []pb.RejectReason{pb.RejectReason_REJECT_REASON_LOCKED, pb.RejectReason_REJECT_REASON_NOT_FOUND, pb.RejectReason_REJECT_REASON_INVALID_ARGUMENT, pb.RejectReason_REJECT_REASON_INVALID_ARGUMENT} {
		require.Equal(t, want, result.Results[i].GetRejected().GetReason())
	}
	require.Equal(t, pb.RejectReason_REJECT_REASON_PERMISSION_DENIED, f.pushMutations(t, "translator", syncSave(f.otherKey, "Denied", 4, 0)).Results[0].GetRejected().GetReason())
}

func TestHarmoniaConcurrentRetry(t *testing.T) {
	f := newTaskFixture(t, "admin")
	m := harmoniaservice.Mutator{Pool: f.scope.Pool, Membership: f.scope.Membership("admin")}
	identity := harmoniagateway.Identity{UserID: f.scope.UserID, Credential: AuthClaims{UserID: f.scope.WorkOSUserID}}
	batch := &pb.Push{Mutations: []*pb.Mutation{syncSave(f.keyID, "Bonjour", 1, 0)}}
	type reply struct {
		result *pb.PushResult
		err    error
	}
	replies := make(chan reply, 2)
	for range 2 {
		go func() {
			result, err := m.Push(t.Context(), identity, &pb.ClientInfo{ClientId: "desktop"}, batch)
			replies <- reply{result, err}
		}()
	}
	first, second := <-replies, <-replies
	require.NoError(t, first.err)
	require.NoError(t, second.err)
	require.True(t, proto.Equal(first.result, second.result))
	require.Equal(t, int64(1), first.result.Results[0].GetApplied().GetVersion())
	// A different id cannot take over a committed counter.
	require.Equal(t, pb.RejectReason_REJECT_REASON_INVALID_ARGUMENT, f.pushMutations(t, "admin", syncSave(f.keyID, "Salut", 1, 1)).Results[0].GetRejected().GetReason())
}

func TestHarmoniaReplayAfterAccessRevoked(t *testing.T) {
	f := newTaskFixture(t, "admin")
	_, err := f.scope.Pool.Exec(t.Context(), `update users set first_name='Ada', last_name='Lovelace' where id=$1`, f.scope.UserID)
	require.NoError(t, err)
	stale := syncSave(f.keyID, "Another draft", 2, 0)
	batch := f.pushMutations(t, "admin", syncSave(f.keyID, "Bonjour", 1, 0), stale)
	require.NotNil(t, batch.Results[1].GetRejected().GetCurrent())
	require.Equal(t, "Ada Lovelace", batch.Results[1].GetRejected().GetChangedByName())
	_, err = f.scope.Pool.Exec(t.Context(), `delete from organization_memberships where user_id=$1 and organization_id=$2`, f.scope.UserID, f.scope.OrganizationID)
	require.NoError(t, err)
	replay := f.pushMutations(t, "admin", stale, syncSave(f.keyID, "Denied", 3, 1))
	require.Equal(t, pb.RejectReason_REJECT_REASON_CONFLICT, replay.Results[0].GetRejected().GetReason())
	require.Nil(t, replay.Results[0].GetRejected().GetCurrent())
	require.Empty(t, replay.Results[0].GetRejected().GetChangedByName())
	require.Equal(t, pb.RejectReason_REJECT_REASON_PERMISSION_DENIED, replay.Results[1].GetRejected().GetReason())
}

func TestHarmoniaApprovesInOneStep(t *testing.T) {
	f := newTaskFixture(t, "admin")
	save := syncSave(f.keyID, "Bonjour", 1, 0)
	save.GetSaveTranslation().Approve = true
	save.GetSaveTranslation().Qa = &pb.SaveQaReport{Overridden: true, Failed: []*pb.SaveQaFailure{{Id: "spelling", Status: "warn", Category: "qa"}}}
	require.NotNil(t, f.pushMutations(t, "admin", save).Results[0].GetApplied())
	var status, reviewer, reported string
	var revisions int
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `
        select t.status::text, t.reviewed_by_user_id::text, r.qa_check#>>'{editorReported,0,id}', count(*) over ()
        from project_translations t join project_translation_revisions r on r.translation_id=t.id
        where t.translation_key_id=$1`, f.keyID).Scan(&status, &reviewer, &reported, &revisions))
	require.Equal(t, []any{"approved", f.scope.UserID, "spelling", 1}, []any{status, reviewer, reported, revisions})

	// Approving text someone changed since is refused, and shows their text.
	stale := syncSave(f.keyID, "Salut", 2, 0)
	stale.GetSaveTranslation().Approve = true
	rejected := f.pushMutations(t, "admin", stale).Results[0].GetRejected()
	require.Equal(t, pb.RejectReason_REJECT_REASON_CONFLICT, rejected.GetReason())
	require.Equal(t, "Bonjour", rejected.GetCurrent().GetTranslation().GetText())
}

// An approval made offline can arrive after someone else changed the text. It must not approve
// what the reviewer never saw.
func TestHarmoniaRefusesStaleStatus(t *testing.T) {
	f := newTaskFixture(t, "admin")
	_, err := f.scope.Pool.Exec(t.Context(), `update users set first_name='Ada', last_name='Lovelace' where id=$1`, f.scope.UserID)
	require.NoError(t, err)
	approved := pb.TranslationStatus_TRANSLATION_STATUS_APPROVED
	stale := syncStatus(f.keyID, approved, 3, 1)
	batch := f.pushMutations(t, "admin",
		syncSave(f.keyID, "Bonjour", 1, 0),
		syncSave(f.keyID, "Salut", 2, 1),
		stale,
		syncStatus(f.keyID, approved, 4, 0),
		syncStatus(f.otherKey, approved, 5, 0),
	)
	for _, result := range batch.Results[2:4] {
		rejected := result.GetRejected()
		require.Equal(t, pb.RejectReason_REJECT_REASON_CONFLICT, rejected.GetReason(), result.String())
		require.Equal(t, "Salut", rejected.GetCurrent().GetTranslation().GetText())
		require.Equal(t, int64(2), rejected.GetCurrent().GetTranslation().GetVersion())
		require.Equal(t, "Ada Lovelace", rejected.GetChangedByName())
	}
	require.Equal(t, pb.RejectReason_REJECT_REASON_NOT_FOUND, batch.Results[4].GetRejected().GetReason(), "nothing to approve")
	require.True(t, proto.Equal(batch.Results[2], f.pushMutations(t, "admin", stale).Results[0]))

	status := func() (status string) {
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select status::text from project_translations where translation_key_id=$1`, f.keyID).Scan(&status))
		return status
	}
	require.Equal(t, "draft", status())
	require.Equal(t, int64(3), f.pushMutations(t, "admin", syncStatus(f.keyID, approved, 6, 2)).Results[0].GetApplied().GetVersion())
	require.Equal(t, "approved", status())
}

func TestHarmoniaGroupSaveUndoesAsOneOperation(t *testing.T) {
	f := newTaskFixture(t, "admin")
	var fileID string
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select repository_source_file_id::text from project_translation_keys where id=$1`, f.otherKey).Scan(&fileID))
	copyID := mustEditorCatKey(t, f.scope, fileID, "greeting-copy", "Hello")
	save := syncSave(f.keyID, "Bonjour", 1, 0)
	save.GetSaveTranslation().Group = &pb.SaveGroup{SourcePath: "*"}
	first := f.pushMutations(t, "admin", save)
	require.Equal(t, int64(1), first.Results[0].GetApplied().GetVersion(), first.Results[0].String())
	// A receipt lost on the way back must not write the group a second time.
	require.True(t, proto.Equal(first, f.pushMutations(t, "admin", save)))

	texts := func() []string {
		rows, err := f.scope.Pool.Query(t.Context(), `select text from project_translations where translation_key_id=any($1::uuid[]) order by text`, []string{f.keyID, copyID})
		require.NoError(t, err)
		out, err := pgx.CollectRows(rows, pgx.RowTo[string])
		require.NoError(t, err)
		return out
	}
	require.Equal(t, []string{"Bonjour", "Bonjour"}, texts())
	var operations, revisions int
	var operationID string
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `
        select count(distinct operation_id), count(*), min(operation_id) from project_translation_revisions
        where translation_key_id=any($1::uuid[])`, []string{f.keyID, copyID}).Scan(&operations, &revisions, &operationID))
	require.Equal(t, []int{1, 2}, []int{operations, revisions})

	api := editorCatAPI{Pool: f.scope.Pool}
	actor := editorCatActor{UserID: f.scope.UserID, OrganizationID: f.scope.OrganizationID, Role: "admin"}
	r := httptest.NewRequest("POST", "/", nil)
	r.SetPathValue("operationId", operationID)
	_, _, err := api.undoOperation(r, actor, editorCatProject{ID: f.scope.ProjectID, Source: "native"})
	require.NoError(t, err)
	require.NotContains(t, texts(), "Bonjour")
}

// The copy a group save starts from can be locked. The others are saved, and there is no version
// to report for it.
func TestHarmoniaGroupSaveSkipsItsLockedCopy(t *testing.T) {
	f := newTaskFixture(t, "admin")
	var fileID string
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select repository_source_file_id::text from project_translation_keys where id=$1`, f.otherKey).Scan(&fileID))
	mustEditorCatKey(t, f.scope, fileID, "greeting-copy", "Hello")
	_, err := f.scope.Pool.Exec(t.Context(), `insert into project_cat_segment_locks(organization_id,project_id,target_locale,external_string_id,locked_by_user_id) values($1,$2,'fr',$3,$4)`, f.scope.OrganizationID, f.scope.ProjectID, f.keyID, f.scope.UserID)
	require.NoError(t, err)
	save := syncSave(f.keyID, "Bonjour", 1, 0)
	save.GetSaveTranslation().Group = &pb.SaveGroup{SourcePath: "*"}
	result := f.pushMutations(t, "admin", save).Results[0]
	require.NotNil(t, result.GetApplied(), result.String())
	require.Zero(t, result.GetApplied().GetVersion())
}

// A support question starts from an id, so each mutation has one line with all of them, and never
// the text.
func TestHarmoniaMutationLogs(t *testing.T) {
	f := newTaskFixture(t, "admin")
	var out bytes.Buffer
	var woken []string
	m := harmoniaservice.Mutator{
		Pool: f.scope.Pool, Membership: f.scope.Membership("admin"),
		Notify: func(_ context.Context, projectID string) { woken = append(woken, projectID) },
		Logger: slog.New(servicelog.NewHandler(slog.NewJSONHandler(&out, nil), servicelog.Resource{Name: "harmonia"})),
	}
	identity := harmoniagateway.Identity{UserID: f.scope.UserID, Credential: AuthClaims{UserID: f.scope.WorkOSUserID}}
	saved, stale := syncSave(f.keyID, "Texte confidentiel", 1, 0), syncSave(f.keyID, "Autre texte", 2, 0)
	for range 2 { // the second time is a replay
		_, err := m.Push(t.Context(), identity, &pb.ClientInfo{ClientId: "desktop"}, &pb.Push{Mutations: []*pb.Mutation{saved, stale}})
		require.NoError(t, err)
	}
	require.NotContains(t, out.String(), "texte")
	require.NotContains(t, out.String(), "Texte")
	require.Equal(t, []string{f.scope.ProjectID}, woken, "only what was newly written wakes the feeds")

	var lines []map[string]any
	for line := range strings.Lines(out.String()) {
		var fields map[string]any
		require.NoError(t, json.Unmarshal([]byte(line), &fields))
		if message, _ := fields["msg"].(string); strings.HasPrefix(message, "harmonia_mutation_") {
			lines = append(lines, fields)
		}
	}
	require.Len(t, lines, 4)
	applied, rejected := lines[0], lines[1]
	require.Equal(t, "harmonia_mutation_applied", applied["msg"])
	for field, want := range map[string]any{
		"mutation_id": saved.GetMutationId(), "user_id": f.scope.UserID, "client_id": "desktop",
		"organization_id": f.scope.OrganizationID, "project_id": f.scope.ProjectID, "translation_key_id": f.keyID,
		"locale": "fr", "kind": "save_translation", "version": float64(1), "replayed": false,
	} {
		require.Equal(t, want, applied[field], field)
	}
	require.Equal(t, "harmonia_mutation_rejected", rejected["msg"])
	require.Equal(t, "conflict", rejected["reason"])
	require.Equal(t, "stale_base", rejected["code"])
	require.Equal(t, float64(1), rejected["current_version"])
	require.Equal(t, true, lines[2]["replayed"])
	require.Equal(t, true, lines[3]["replayed"])
}

// Each trip holds one of the few database connections, so the number of saves a node can take at once
// depends on how many a save makes.
func TestHarmoniaSaveMakesFewRoundTrips(t *testing.T) {
	f := newTaskFixture(t, "admin")
	pool, statements := testenv.PoolWithConnections(t, 1)
	m := harmoniaservice.Mutator{Pool: pool, Membership: f.scope.Membership("admin")}
	save := func(text string, counter uint64, base int64) (*pb.Applied, int) {
		var applied *pb.Applied
		used := statements.During(func() {
			result, err := m.Push(t.Context(), f.identity(), &pb.ClientInfo{ClientId: "laptop"},
				&pb.Push{Mutations: []*pb.Mutation{syncSave(f.keyID, text, counter, base)}})
			require.NoError(t, err)
			applied = result.Results[0].GetApplied()
			require.NotNil(t, applied, result.String())
		})
		return applied, used.RoundTrips
	}
	first, _ := save("Bonjour", 1, 0)
	_, trips := save("Salut", 2, first.GetVersion())
	require.LessOrEqual(t, trips, 22)
}
