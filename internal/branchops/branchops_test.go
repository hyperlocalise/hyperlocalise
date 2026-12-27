package branchops

import (
	"context"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/operations"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

type noQueue struct{}

func (noQueue) Publish(context.Context, string, string) error { return nil }

type fixture struct {
	*testing.T
	scope   *testenv.Scope
	request Request
}

func newFixture(t *testing.T) fixture {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	require.NoError(t, nativeproject.EnsureDefaultBranch(t.Context(), scope.Pool, scope.OrganizationID, scope.ProjectID, scope.UserID))
	return fixture{t, scope, Request{
		OrganizationID: scope.OrganizationID, ProjectID: scope.ProjectID, Actor: Actor{UserID: scope.UserID},
	}}
}

func (f fixture) work(pool *pgxpool.Pool, id string) operations.Operation {
	f.Helper()
	worker := operations.Worker{Pool: pool, Handlers: Handlers(pool, nil)}
	_, err := worker.Work(f.Context(), id)
	require.NoError(f, err)
	operation, err := operations.Get(f.Context(), f.scope.Pool, f.scope.OrganizationID, id)
	require.NoError(f, err)
	return operation
}

func (f fixture) count(sql string) (count int) {
	f.Helper()
	require.NoError(f, f.scope.Pool.QueryRow(f.Context(), sql, f.scope.ProjectID).Scan(&count))
	return count
}

const (
	branches = `select count(*) from project_branches where project_id = $1 and name = 'release'`
	events   = `select count(*) from organization_activity_events where target_id = $1`
)

func TestBranchChangesAsOperations(t *testing.T) {
	f := newFixture(t)
	ctx := t.Context()
	f.request.Actor.CredentialID, f.request.Actor.CredentialKind = "11111111-1111-4111-8111-111111111111", "api_key"
	f.request.IdempotencyKey = "create"
	created, replayed, err := StartCreate(ctx, f.scope.Pool, noQueue{}, f.request, Create{Name: "release"})
	require.NoError(t, err)
	require.False(t, replayed)
	done := f.work(f.scope.Pool, created.ID)
	require.Equal(t, operations.StatusSucceeded, done.Status, "%+v", done.Failure)
	require.Contains(t, string(done.Result), `"name": "release"`)

	// The branch exists now, so only the key tells that this is the first request again.
	again, replayed, err := StartCreate(ctx, f.scope.Pool, noQueue{}, f.request, Create{Name: "release"})
	require.NoError(t, err)
	require.True(t, replayed)
	require.Equal(t, created.ID, again.ID)
	f.request.IdempotencyKey = ""
	_, _, err = StartCreate(ctx, f.scope.Pool, noQueue{}, f.request, Create{Name: "release"})
	code, _ := nativeproject.AsError(err)
	require.Equal(t, "branch_name_taken", code)

	_, err = f.scope.Pool.Exec(ctx, `
		insert into project_translation_keys (organization_id, project_id, key, branch_name, source_text, normalized_source_text)
		values ($1, $2, 'new', 'main', 'New', 'new')`, f.scope.OrganizationID, f.scope.ProjectID)
	require.NoError(t, err)
	synced, _, err := StartSync(ctx, f.scope.Pool, noQueue{}, f.request, Sync{Name: "release", Strategy: "use_base"})
	require.NoError(t, err)
	done = f.work(f.scope.Pool, synced.ID)
	require.Equal(t, operations.StatusSucceeded, done.Status, "%+v", done.Failure)
	require.Contains(t, string(done.Result), `"name": "release"`)
	require.Equal(t, 1, f.count(`select count(*) from project_translation_keys where project_id = $1 and branch_name = 'release' and key = 'new'`))

	target := "main"
	merged, _, err := StartMerge(ctx, f.scope.Pool, noQueue{}, f.request, Merge{SourceName: "release", TargetName: &target, Strategy: "use_branch"})
	require.NoError(t, err)
	done = f.work(f.scope.Pool, merged.ID)
	require.Equal(t, operations.StatusSucceeded, done.Status, "%+v", done.Failure)
	require.Contains(t, string(done.Result), `"name": "main"`)

	rows, err := f.scope.Pool.Query(ctx, `
		select event_type || ' ' || actor_kind || ' ' || (payload->>'branchName') || ' ' || coalesce(payload->>'targetBranchName', '')
		from organization_activity_events where target_id = $1 order by created_at`, f.scope.ProjectID)
	require.NoError(t, err)
	defer rows.Close()
	var recorded []string
	for rows.Next() {
		var event string
		require.NoError(t, rows.Scan(&event))
		recorded = append(recorded, event)
	}
	require.Equal(t, []string{"project_branch_created api_key release ", "project_branch_synced api_key release ", "project_branch_merged api_key release main"}, recorded)
}

// The branch, the activity event and the operation's status are saved together.
func TestCreateIsAllOrNothing(t *testing.T) {
	f := newFixture(t)
	started, _, err := StartCreate(t.Context(), f.scope.Pool, noQueue{}, f.request, Create{Name: "release"})
	require.NoError(t, err)

	// The first statement with "commit" copies files, whose rows have a commit_sha.
	lost := testenv.PoolWithHook(t, "commit", 2, testenv.LoseConnection)
	require.Equal(t, operations.StatusQueued, f.work(lost, started.ID).Status)
	require.Zero(t, f.count(branches))
	require.Zero(t, f.count(events))

	unheard := testenv.PoolWithHook(t, "commit", 2, testenv.LoseCommitReply)
	require.Equal(t, operations.StatusSucceeded, f.work(unheard, started.ID).Status)
	require.Equal(t, 1, f.count(branches))
	require.Equal(t, 1, f.count(events))
}

func TestSyncIsAllOrNothing(t *testing.T) {
	f := newFixture(t)
	created, _, err := StartCreate(t.Context(), f.scope.Pool, noQueue{}, f.request, Create{Name: "release"})
	require.NoError(t, err)
	require.Equal(t, operations.StatusSucceeded, f.work(f.scope.Pool, created.ID).Status)
	started, _, err := StartSync(t.Context(), f.scope.Pool, noQueue{}, f.request, Sync{Name: "release", Strategy: "use_base"})
	require.NoError(t, err)
	const synced = branches + " and last_synced_at is not null"

	lost := testenv.PoolWithHook(t, "commit", 1, testenv.LoseConnection)
	require.Equal(t, operations.StatusQueued, f.work(lost, started.ID).Status)
	require.Zero(t, f.count(synced))
	require.Equal(t, 1, f.count(events), "only of the create")

	unheard := testenv.PoolWithHook(t, "commit", 1, testenv.LoseCommitReply)
	require.Equal(t, operations.StatusSucceeded, f.work(unheard, started.ID).Status)
	require.Equal(t, 1, f.count(synced))
	require.Equal(t, 2, f.count(events))
}

func TestCreateThatBecameImpossible(t *testing.T) {
	f := newFixture(t)
	start := func() operations.Operation {
		started, _, err := StartCreate(t.Context(), f.scope.Pool, noQueue{}, f.request, Create{Name: "release"})
		require.NoError(t, err)
		return started
	}
	first, second := start(), start()
	require.Equal(t, operations.StatusSucceeded, f.work(f.scope.Pool, first.ID).Status)
	require.Equal(t, &operations.Failure{
		Code: "branch_name_taken", Message: "A branch with this name already exists.",
	}, f.work(f.scope.Pool, second.ID).Failure)
}

// A branch that took the name after the request was accepted is not the one the person chose.
func TestReplacedBranchesAreLeftAlone(t *testing.T) {
	f := newFixture(t)
	ctx := t.Context()
	create := func(name string) {
		_, err := nativeproject.CreateBranch(ctx, f.scope.Pool, nativeproject.CreateBranchInput{
			OrganizationID: f.scope.OrganizationID, ProjectID: f.scope.ProjectID, Name: name, CreatedByUserID: f.scope.UserID,
		})
		require.NoError(t, err)
	}
	replace := func(name string) {
		_, err := f.scope.Pool.Exec(ctx, `delete from project_branches where project_id = $1 and name = $2`, f.scope.ProjectID, name)
		require.NoError(t, err)
		create(name)
	}
	create("release")
	create("target")
	target := "target"
	merge := func() operations.Operation {
		started, _, err := StartMerge(ctx, f.scope.Pool, noQueue{}, f.request, Merge{SourceName: "release", TargetName: &target, Strategy: "use_branch"})
		require.NoError(t, err)
		return started
	}
	expectRefused := func(started operations.Operation) {
		t.Helper()
		failure := f.work(f.scope.Pool, started.ID).Failure
		require.NotNil(t, failure)
		require.Equal(t, "branch_not_found", failure.Code)
	}

	started := merge()
	replace("release")
	expectRefused(started)
	started = merge()
	replace("target")
	expectRefused(started)

	_, err := f.scope.Pool.Exec(ctx, `
		update project_branches set base_branch_id = (select id from project_branches where project_id = $1 and name = 'main')
		where project_id = $1 and name = 'release'`, f.scope.ProjectID)
	require.NoError(t, err)
	started, _, err = StartSync(ctx, f.scope.Pool, noQueue{}, f.request, Sync{Name: "release", Strategy: "use_base"})
	require.NoError(t, err)
	replace("release")
	expectRefused(started)

	started, _, err = StartCreate(ctx, f.scope.Pool, noQueue{}, f.request, Create{Name: "new", BaseBranchName: &target})
	require.NoError(t, err)
	replace("target")
	expectRefused(started)
	require.Equal(t, 1, f.count(branches+" and status = 'active'"))
}
