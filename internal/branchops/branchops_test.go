package branchops

import (
	"context"
	"sync"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/operations"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5"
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

// slowImages deletes slower than a worker's beat.
type slowImages struct {
	objectstore.Store
	mu      sync.Mutex
	deleted []string
}

func (s *slowImages) Delete(ctx context.Context, key string) error {
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-time.After(50 * time.Millisecond):
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.deleted = append(s.deleted, key)
	return nil
}

// Once the merge is saved, the next beat stops the operation's context. The replaced images are in no
// row any more, so they must still be deleted.
func TestMergeDeletesReplacedImagesAfterItHasEnded(t *testing.T) {
	const countsAfterMerge = "count(*)::int from repository_source_files"
	for name, pool := range map[string]func(*testing.T, fixture) *pgxpool.Pool{
		"while the worker beats": func(_ *testing.T, f fixture) *pgxpool.Pool { return f.scope.Pool },
		"when the read after the commit fails": func(t *testing.T, _ fixture) *pgxpool.Pool {
			return testenv.PoolWithHook(t, countsAfterMerge, 1, testenv.LoseConnection)
		},
	} {
		t.Run(name, func(t *testing.T) {
			f := newFixture(t)
			ctx := t.Context()
			_, _, err := CreateNow(ctx, f.scope.Pool, f.request, Create{Name: "release"})
			require.NoError(t, err)
			for _, shot := range []string{"one", "two", "three"} {
				_, err := f.scope.Pool.Exec(ctx, `
					with files as (
						insert into stored_files (
							id, organization_id, project_id, role, source_kind, storage_provider, storage_key, storage_url,
							filename, content_type, byte_size, sha256
						)
						select b.name || $2 || $3, $1, $2, 'reference', 'editor_upload', 'local', b.name || $2 || $3, '',
							'shot.png', 'image/png', 10, 'sha'
						from project_branches b where b.project_id = $2
						returning id
					)
					insert into project_visual_context_screenshots (
						id, organization_id, project_id, name, filename, content_type, object_location, object_key, status,
						stored_file_id, branch_id
					)
					select gen_random_uuid(), $1, $2, $3, 'shot.png', 'image/png', 'local', files.id, 'ready', files.id,
						case when b.name = 'release' then b.id end
					from files join project_branches b on b.project_id = $2 and b.name || $2 || $3 = files.id`, f.scope.OrganizationID, f.scope.ProjectID, shot)
				require.NoError(t, err)
			}
			images := &slowImages{}
			objects, err := objectstore.NewRegistry("local", map[string]objectstore.Store{"local": images})
			require.NoError(t, err)

			started, _, err := StartMerge(ctx, f.scope.Pool, noQueue{}, f.request, Merge{SourceName: "release", Strategy: "use_branch"})
			require.NoError(t, err)
			worker := operations.Worker{Pool: f.scope.Pool, Handlers: Handlers(pool(t, f), objects), Beat: 10 * time.Millisecond}
			outcome, err := worker.Work(ctx, started.ID)
			require.NoError(t, err)
			require.Equal(t, operations.StatusSucceeded, outcome.Status, "%v", outcome.Err)
			main := "main" + f.scope.ProjectID
			require.ElementsMatch(t, []string{main + "one", main + "two", main + "three"}, images.deleted)
		})
	}
}

// A service without a queue does the work in the request. A repeated request, sent because the first
// answer was lost, finds that the work is done.
func TestWorkInTheRequestIsDoneOnceForAKey(t *testing.T) {
	f := newFixture(t)
	ctx := t.Context()
	f.request.IdempotencyKey = "create"
	unheard := testenv.PoolWithHook(t, "commit", 2, testenv.LoseCommitReply)
	_, earlier, err := CreateNow(ctx, unheard, f.request, Create{Name: "release"})
	require.NoError(t, err)
	require.NotNil(t, earlier, "the commit was made, though its reply was lost")
	require.Equal(t, operations.StatusSucceeded, earlier.Status)
	require.Contains(t, string(earlier.Result), `"name": "release"`)

	_, again, err := CreateNow(ctx, f.scope.Pool, f.request, Create{Name: "release"})
	require.NoError(t, err)
	require.Equal(t, earlier.ID, again.ID)
	require.Equal(t, 1, f.count(branches))
	_, _, err = CreateNow(ctx, f.scope.Pool, f.request, Create{Name: "other"})
	require.ErrorIs(t, err, operations.ErrKeyReused)

	f.request.IdempotencyKey = "merge"
	merge := Merge{SourceName: "release", Strategy: "use_branch"}
	branch, _, earlier, err := MergeNow(ctx, f.scope.Pool, f.request, merge)
	require.NoError(t, err)
	require.Nil(t, earlier)
	require.Equal(t, "main", branch.Name)
	_, _, earlier, err = MergeNow(ctx, f.scope.Pool, f.request, merge)
	require.NoError(t, err)
	require.Contains(t, string(earlier.Result), `"name": "main"`)

	f.request.IdempotencyKey = ""
	_, _, _, err = MergeNow(ctx, f.scope.Pool, f.request, merge)
	require.Error(t, err, "without a key it is another merge")
}

// A refused request leaves no operation behind, so the key can be used for the next try.
func TestRefusedWorkDoesNotUseTheKey(t *testing.T) {
	f := newFixture(t)
	f.request.IdempotencyKey = "create"
	missing := "missing"
	_, _, err := CreateNow(t.Context(), f.scope.Pool, f.request, Create{Name: "release", BaseBranchName: &missing})
	code, _ := nativeproject.AsError(err)
	require.Equal(t, "branch_not_found", code)
	_, earlier, err := CreateNow(t.Context(), f.scope.Pool, f.request, Create{Name: "release"})
	require.NoError(t, err)
	require.Nil(t, earlier)
}

// The browser can repeat a request while the first one still runs.
func TestRepeatedRequestWaitsForTheFirst(t *testing.T) {
	f := newFixture(t)
	f.request.IdempotencyKey = "create"
	type answer struct {
		earlier *operations.Operation
		err     error
	}
	second := make(chan answer, 1)
	pool := testenv.PoolWithHook(t, "insert into operations", 1, func(*pgx.Conn) {
		go func() {
			_, earlier, err := CreateNow(context.Background(), f.scope.Pool, f.request, Create{Name: "release"})
			second <- answer{earlier, err}
		}()
		require.Eventually(t, func() bool {
			var waiting bool
			err := f.scope.Pool.QueryRow(context.Background(), `
				select exists (
					select 1 from pg_stat_activity
					where datname = current_database() and wait_event_type = 'Lock' and query like '%insert into project_branches%'
				)`).Scan(&waiting)
			return err == nil && waiting
		}, 10*time.Second, 10*time.Millisecond)
	})
	_, earlier, err := CreateNow(t.Context(), pool, f.request, Create{Name: "release"})
	require.NoError(t, err)
	require.Nil(t, earlier)
	got := <-second
	require.NoError(t, got.err)
	require.NotNil(t, got.earlier)
	require.Equal(t, 1, f.count(branches))
}
