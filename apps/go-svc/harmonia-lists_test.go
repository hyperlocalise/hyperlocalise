package main

import (
	"context"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/harmoniafeed"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniagateway"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniaservice"
	pb "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/stretchr/testify/require"
)

func (f taskFixture) projectsScope() *pb.Scope {
	return &pb.Scope{OrganizationId: f.scope.OrganizationID, Kind: pb.ScopeKind_SCOPE_KIND_WORKSPACE_PROJECTS}
}

func (f taskFixture) filesScope() *pb.Scope {
	return &pb.Scope{
		OrganizationId: f.scope.OrganizationID, ProjectId: f.scope.ProjectID, Kind: pb.ScopeKind_SCOPE_KIND_PROJECT_FILES,
	}
}

func (f taskFixture) authorizeList(t *testing.T, role string, scope *pb.Scope) error {
	t.Helper()
	seeded := role
	if role == vendorRole {
		seeded = "reviewer"
	}
	files := harmoniaservice.Authorizer{Pool: f.scope.Pool, Membership: f.scope.Membership(seeded)}
	identity := harmoniagateway.Identity{UserID: f.scope.UserID, Credential: AuthClaims{UserID: f.scope.WorkOSUserID}}
	return harmoniaservice.ListAuthorizer{Files: files}.Authorize(t.Context(), identity, scope)
}

func TestHarmoniaListsAreForThoseWhoReadThem(t *testing.T) {
	f := newTaskFixture(t, "translator")
	require.NoError(t, f.authorizeList(t, "translator", f.projectsScope()))
	require.ErrorIs(t, f.authorizeList(t, "translator", f.filesScope()), harmoniagateway.ErrNotFound)
	f.mustGrant(t, "translator", []string{"fr"})
	require.NoError(t, f.authorizeList(t, "translator", f.filesScope()), "a grant for some languages opens the files")

	vendor := newTaskFixture(t, vendorRole)
	vendor.mustTask(t, taskSeed{step: "edit"})
	require.ErrorIs(t, vendor.authorizeList(t, vendorRole, vendor.projectsScope()), harmoniagateway.ErrPermissionDenied)
	require.ErrorIs(t, vendor.authorizeList(t, vendorRole, vendor.filesScope()), harmoniagateway.ErrPermissionDenied)

	admin := newTaskFixture(t, "admin")
	elsewhere := admin.filesScope()
	elsewhere.ProjectId = f.scope.ProjectID
	require.ErrorIs(t, admin.authorizeList(t, "admin", elsewhere), harmoniagateway.ErrNotFound)
}

// The marks move with every write to a list's own rows, whoever makes it, and with no other. They do
// not move with translations, which a file's progress also depends on.
func TestHarmoniaListMarks(t *testing.T) {
	f, elsewhere := newTaskFixture(t, "admin"), newTaskFixture(t, "admin")
	ctx := t.Context()
	mark := func(scope *pb.Scope) string {
		t.Helper()
		// A watcher of its own, so that the mark is read now.
		watching, stop := context.WithCancel(ctx)
		defer stop()
		watcher := harmoniaservice.NewListWatcher(f.scope.Pool)
		go watcher.Run(watching)
		_, err := watcher.Watch(watching, scope)
		require.NoError(t, err)
		store := harmoniaservice.ListStore{Watcher: watcher}
		var status *pb.ListStatus
		cursor, err := store.Snapshot(ctx, scope, 100, func(page []*pb.Record) error {
			require.Len(t, page, 1)
			status = page[0].GetListStatus()
			return nil
		})
		require.NoError(t, err)
		require.NotEmpty(t, cursor)
		require.NotEmpty(t, status.GetMark())
		return status.GetMark()
	}
	exec := func(sql string, args ...any) {
		t.Helper()
		_, err := f.scope.Pool.Exec(ctx, sql, args...)
		require.NoError(t, err)
	}
	check := func(name string, projectsMove, filesMove bool, write func()) {
		t.Helper()
		projects, files := mark(f.projectsScope()), mark(f.filesScope())
		write()
		require.Equal(t, projectsMove, projects != mark(f.projectsScope()), "%s: projects", name)
		require.Equal(t, filesMove, files != mark(f.filesScope()), "%s: files", name)
	}

	check("nothing", false, false, func() {})
	check("a project renamed without updated_at", true, false, func() {
		exec(`update projects set name = 'Renamed' where id = $1`, f.scope.ProjectID)
	})
	check("a grant", true, false, func() { f.mustGrant(t, "translator", nil) })
	check("a team", true, false, func() { f.scope.MustTeam(t, "design", "Design", "member") })
	check("a file hidden", false, true, func() {
		exec(`update repository_source_files set is_hidden = true where project_id = $1 and source_path = $2`, f.scope.ProjectID, f.path)
	})
	check("an import that ended", false, true, func() {
		exec(`update repository_source_file_versions set ingest_state = 'ingested' where id = $1`, f.versions[f.storedFileID])
	})
	var job string
	check("a job", true, true, func() { job = f.mustTask(t, taskSeed{status: "running", kind: "translation"}) })
	check("a job's heartbeat", false, false, func() { exec(`update jobs set updated_at = now() where id = $1`, job) })
	check("a job that ended", true, true, func() { exec(`update jobs set status = 'succeeded' where id = $1`, job) })
	check("a file deleted", false, true, func() {
		exec(`delete from repository_source_files where project_id = $1 and source_path = $2`, f.scope.ProjectID, f.otherPath)
	})
	check("another workspace", false, false, func() {
		exec(`update projects set name = 'Renamed' where id = $1`, elsewhere.scope.ProjectID)
		exec(`update repository_source_files set is_hidden = true where project_id = $1`, elsewhere.scope.ProjectID)
	})
}

func TestHarmoniaListWatcher(t *testing.T) {
	f := newTaskFixture(t, "admin")
	ctx := t.Context()
	watcher := harmoniaservice.NewListWatcher(f.scope.Pool)
	watching, stop := context.WithCancel(ctx)
	defer stop()
	go watcher.Run(watching)
	projects, err := watcher.Watch(ctx, f.projectsScope())
	require.NoError(t, err)
	files, err := watcher.Watch(ctx, f.filesScope())
	require.NoError(t, err)
	require.Empty(t, nextStatusBatch(t, projects).Changes)
	require.Empty(t, nextStatusBatch(t, files).Changes)

	_, err = f.scope.Pool.Exec(ctx, `update repository_source_files set is_hidden = true where project_id = $1`, f.scope.ProjectID)
	require.NoError(t, err)
	batch := nextStatusBatch(t, files)
	require.Len(t, batch.Changes, 1)
	changes, err := harmoniaservice.ListStore{Watcher: watcher}.Changes(ctx, f.filesScope(), batch.Changes)
	require.NoError(t, err)
	require.Equal(t, "files", changes[0].GetUpsert().GetListStatus().GetId())
	// The next batch for the projects is the one for their own change, so the files' was not sent.
	_, err = f.scope.Pool.Exec(ctx, `update projects set name = 'Renamed' where id = $1`, f.scope.ProjectID)
	require.NoError(t, err)
	batch = nextStatusBatch(t, projects)
	require.Equal(t, []harmoniafeed.Change{
		{ProjectID: "projects/" + f.scope.OrganizationID, Kind: "list", EntityID: "projects"},
	}, batch.Changes)
	changed, err := harmoniaservice.ListStore{Watcher: watcher}.Changes(ctx, f.projectsScope(), batch.Changes)
	require.NoError(t, err)
	require.Equal(t, "projects", changed[0].GetUpsert().GetListStatus().GetId())
}
