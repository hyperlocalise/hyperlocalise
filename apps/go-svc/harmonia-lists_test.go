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

func (f taskFixture) progressScope() *pb.Scope {
	scope := f.filesScope()
	scope.Kind = pb.ScopeKind_SCOPE_KIND_PROJECT_PROGRESS
	return scope
}

func (f taskFixture) tasksScope() *pb.Scope {
	return &pb.Scope{OrganizationId: f.scope.OrganizationID, Kind: pb.ScopeKind_SCOPE_KIND_WORKSPACE_TASKS}
}

func (f taskFixture) personTasksScope(userID string) *pb.Scope {
	return &pb.Scope{OrganizationId: f.scope.OrganizationID, UserId: userID, Kind: pb.ScopeKind_SCOPE_KIND_PERSON_TASKS}
}

func (f taskFixture) guidelinesScope() *pb.Scope {
	return &pb.Scope{OrganizationId: f.scope.OrganizationID, Kind: pb.ScopeKind_SCOPE_KIND_WORKSPACE_GUIDELINES}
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
	require.ErrorIs(t, f.authorizeList(t, "translator", f.progressScope()), harmoniagateway.ErrNotFound)
	f.mustGrant(t, "translator", []string{"fr"})
	require.NoError(t, f.authorizeList(t, "translator", f.filesScope()), "a grant for some languages opens the files")
	require.NoError(t, f.authorizeList(t, "translator", f.progressScope()))

	vendor := newTaskFixture(t, vendorRole)
	vendor.mustTask(t, taskSeed{step: "edit"})
	require.ErrorIs(t, vendor.authorizeList(t, vendorRole, vendor.projectsScope()), harmoniagateway.ErrPermissionDenied)
	require.ErrorIs(t, vendor.authorizeList(t, vendorRole, vendor.filesScope()), harmoniagateway.ErrPermissionDenied)
	require.ErrorIs(t, vendor.authorizeList(t, vendorRole, vendor.progressScope()), harmoniagateway.ErrPermissionDenied)
	require.ErrorIs(t, vendor.authorizeList(t, vendorRole, vendor.tasksScope()), harmoniagateway.ErrPermissionDenied)
	require.ErrorIs(t, vendor.authorizeList(t, vendorRole, vendor.guidelinesScope()), harmoniagateway.ErrPermissionDenied)
	require.NoError(t, vendor.authorizeList(t, vendorRole, vendor.personTasksScope(vendor.scope.UserID)))
	require.ErrorIs(t, vendor.authorizeList(t, vendorRole, vendor.personTasksScope(vendor.mustOtherMember(t))),
		harmoniagateway.ErrPermissionDenied, "someone else's tasks")
	require.NoError(t, f.authorizeList(t, "translator", f.tasksScope()))
	require.NoError(t, f.authorizeList(t, "translator", f.guidelinesScope()))

	admin := newTaskFixture(t, "admin")
	elsewhere := admin.filesScope()
	elsewhere.ProjectId = f.scope.ProjectID
	require.ErrorIs(t, admin.authorizeList(t, "admin", elsewhere), harmoniagateway.ErrNotFound)
}

// listMark reads a list's mark now, with a watcher of its own.
func (f taskFixture) listMark(t *testing.T, scope *pb.Scope) string {
	t.Helper()
	ctx, stop := context.WithCancel(t.Context())
	defer stop()
	watcher := harmoniaservice.NewListWatcher(f.scope.Pool)
	go watcher.Run(ctx)
	_, err := watcher.Watch(ctx, scope)
	require.NoError(t, err)
	var status *pb.ListStatus
	cursor, err := harmoniaservice.ListStore{Watcher: watcher}.Snapshot(ctx, scope, 100, func(page []*pb.Record) error {
		require.Len(t, page, 1)
		status = page[0].GetListStatus()
		return nil
	})
	require.NoError(t, err)
	require.NotEmpty(t, cursor)
	require.NotEmpty(t, status.GetMark())
	return status.GetMark()
}

// The marks move with every write to a list's own rows, whoever makes it, and with no other. They do
// not move with translations, which a file's progress also depends on.
func TestHarmoniaListMarks(t *testing.T) {
	f, elsewhere := newTaskFixture(t, "admin"), newTaskFixture(t, "admin")
	ctx := t.Context()
	mark := func(scope *pb.Scope) string { return f.listMark(t, scope) }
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

// A person's own tasks move their mark, and someone else's do not: that is all a vendor may learn.
func TestHarmoniaTaskMarks(t *testing.T) {
	f, elsewhere := newTaskFixture(t, "admin"), newTaskFixture(t, "admin")
	other := f.mustOtherMember(t)
	exec := func(sql string, args ...any) {
		t.Helper()
		_, err := f.scope.Pool.Exec(t.Context(), sql, args...)
		require.NoError(t, err)
	}
	check := func(name string, tasksMove, ownMove bool, write func()) {
		t.Helper()
		tasks, own := f.listMark(t, f.tasksScope()), f.listMark(t, f.personTasksScope(f.scope.UserID))
		write()
		require.Equal(t, tasksMove, tasks != f.listMark(t, f.tasksScope()), "%s: tasks", name)
		require.Equal(t, ownMove, own != f.listMark(t, f.personTasksScope(f.scope.UserID)), "%s: own", name)
	}

	var mine, theirs, machine, nobody string
	check("nothing", false, false, func() {})
	check("a task of the person", true, true, func() { mine = f.mustTask(t, taskSeed{}) })
	check("a task of someone else", true, false, func() { theirs = f.mustTask(t, taskSeed{owner: &other}) })
	check("someone else's task that ended", true, false, func() { exec(`update jobs set status = 'succeeded' where id = $1`, theirs) })
	check("a due date", true, true, func() { exec(`update jobs set due_at = now() where id = $1`, mine) })
	check("a running job", true, false, func() { machine = f.mustTask(t, taskSeed{status: "running", kind: "translation", owner: &other}) })
	check("its heartbeat", false, false, func() { exec(`update jobs set updated_at = now() where id = $1`, machine) })
	check("its end", true, false, func() { exec(`update jobs set status = 'failed' where id = $1`, machine) })
	check("a task of nobody", true, false, func() {
		nobody = f.mustTask(t, taskSeed{owner: &other})
		exec(`update jobs set owner_user_id = null, assignment_mode = 'claim' where id = $1`, nobody)
	})
	check("offered to someone else", true, false, func() {
		exec(`insert into job_audience_entries (organization_id, job_id, kind, user_id) values ($1, $2, 'user', $3)`, f.scope.OrganizationID, nobody, other)
	})
	check("offered to the person", true, true, func() {
		exec(`insert into job_audience_entries (organization_id, job_id, kind, user_id) values ($1, $2, 'user', $3)`, f.scope.OrganizationID, nobody, f.scope.UserID)
	})
	check("declined by the person", true, true, func() {
		exec(`insert into job_task_answers (job_id, user_id, organization_id, answer) values ($1, $2, $3, 'declined')`, nobody, f.scope.UserID, f.scope.OrganizationID)
	})
	check("taken by someone else", true, true, func() { exec(`update jobs set owner_user_id = $2 where id = $1`, nobody, other) })
	check("then changed by them", true, false, func() { exec(`update jobs set due_at = now() where id = $1`, nobody) })
	check("a project renamed", true, false, func() { exec(`update projects set name = 'Renamed' where id = $1`, f.scope.ProjectID) })

	// Offered to a team, and then to a vendor team that the person manages.
	team, vendors := f.scope.MustTeam(t, "design", "Design", "member"), f.scope.MustTeam(t, "acme", "Acme", "member")
	exec(`update teams set is_vendor = true where id = $1`, vendors)
	var offered, managed string
	check("a task that others can take", true, false, func() {
		offered, managed = f.mustTask(t, taskSeed{owner: &other}), f.mustTask(t, taskSeed{owner: &other})
		exec(`update jobs set owner_user_id = null, assignment_mode = 'claim' where id = $1`, offered)
	})
	check("offered to their team for another role", true, false, func() {
		exec(`insert into job_audience_entries (organization_id, job_id, kind, team_id, roles) values ($1, $2, 'team', $3, '{translator}')`,
			f.scope.OrganizationID, offered, team)
	})
	check("offered to their team", true, true, func() { exec(`update job_audience_entries set roles = null where job_id = $1`, offered) })
	check("a vendor team's task", true, false, func() {
		exec(`insert into job_audience_entries (organization_id, job_id, kind, team_id) values ($1, $2, 'team', $3)`, f.scope.OrganizationID, managed, vendors)
	})
	// Who may see a task depends on the teams, so every change to a team moves the workspace's mark too.
	check("whose manager they become", true, true, func() {
		exec(`update team_memberships set role = 'manager' where team_id = $1 and user_id = $2`, vendors, f.scope.UserID)
	})
	check("a due date of it", true, true, func() { exec(`update jobs set due_at = now() where id = $1`, managed) })
	check("done", true, true, func() { exec(`update jobs set status = 'succeeded' where id = $1`, mine) })
	check("a copy of another system's job", false, false, func() {
		tx, err := f.scope.Pool.Begin(t.Context())
		require.NoError(t, err)
		defer func() { _ = tx.Rollback(context.Background()) }()
		_, err = tx.Exec(t.Context(), `insert into jobs (id, organization_id, project_id, kind, status, input_payload)
            values ('job_copy_' || $1::text, $1::uuid, $2, 'proofread', 'queued', '{}')`, f.scope.OrganizationID, f.scope.ProjectID)
		require.NoError(t, err)
		_, err = tx.Exec(t.Context(), `insert into external_job_details (job_id, organization_id, provider_kind, external_job_id, external_status)
            values ('job_copy_' || $1::text, $1::uuid, 'crowdin', '7', 'todo')`, f.scope.OrganizationID)
		require.NoError(t, err)
		require.NoError(t, tx.Commit(t.Context()))
	})
	check("another workspace", false, false, func() { elsewhere.mustTask(t, taskSeed{}) })
}

func TestHarmoniaGuidelineMark(t *testing.T) {
	f, elsewhere := newTaskFixture(t, "admin"), newTaskFixture(t, "admin")
	check := func(name string, moves bool, write func()) {
		t.Helper()
		before := f.listMark(t, f.guidelinesScope())
		write()
		require.Equal(t, moves, before != f.listMark(t, f.guidelinesScope()), name)
	}
	exec := func(sql string, args ...any) {
		t.Helper()
		_, err := f.scope.Pool.Exec(t.Context(), sql, args...)
		require.NoError(t, err)
	}
	var voice string
	check("nothing", false, func() {})
	check("a guideline", true, func() { voice = f.mustGuideline(t, "Voice", false) })
	check("a project it applies to", true, func() {
		exec(`insert into guideline_document_projects (document_id, organization_id, project_id) values ($1, $2, $3)`, voice, f.scope.OrganizationID, f.scope.ProjectID)
	})
	check("a new title without updated_at", true, func() { exec(`update guideline_documents set title = 'Tone' where id = $1`, voice) })
	check("no project", true, func() { exec(`delete from guideline_document_projects where document_id = $1`, voice) })
	check("deleted", true, func() { exec(`delete from guideline_documents where id = $1`, voice) })
	check("another workspace", false, func() { elsewhere.mustGuideline(t, "Voice", true) })
}

// The feed goes on from the snapshot that the store answers with.
func TestHarmoniaProgressSnapshot(t *testing.T) {
	f := newTaskFixture(t, "admin")
	var status *pb.ListStatus
	cursor, err := harmoniaservice.ProgressStore{Pool: f.scope.Pool}.Snapshot(t.Context(), f.progressScope(), 100, func(page []*pb.Record) error {
		require.Len(t, page, 1)
		status = page[0].GetListStatus()
		return nil
	})
	require.NoError(t, err)
	require.NotEmpty(t, cursor)
	require.Equal(t, "progress", status.GetId())
	require.Equal(t, cursor, status.GetMark())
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
