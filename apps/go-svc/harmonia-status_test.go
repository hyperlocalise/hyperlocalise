package main

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniafeed"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniagateway"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniaservice"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/stretchr/testify/require"
)

func (f taskFixture) statusScope() *harmoniav1.Scope {
	return &harmoniav1.Scope{
		OrganizationId: f.scope.OrganizationID,
		ProjectId:      f.scope.ProjectID,
		Kind:           harmoniav1.ScopeKind_SCOPE_KIND_PROJECT_STATUS,
	}
}

func (f taskFixture) authorizeStatus(t *testing.T, role string, scope *harmoniav1.Scope) error {
	t.Helper()
	seeded := role
	if role == vendorRole {
		seeded = "reviewer"
	}
	files := harmoniaservice.Authorizer{Pool: f.scope.Pool, Membership: f.scope.Membership(seeded)}
	identity := harmoniagateway.Identity{UserID: f.scope.UserID, Credential: AuthClaims{UserID: f.scope.WorkOSUserID}}
	return harmoniaservice.StatusAuthorizer{Files: files}.Authorize(t.Context(), identity, scope)
}

// The status names every job of the project, so it is for people who reach all of it.
func TestHarmoniaStatusIsForTheWholeProject(t *testing.T) {
	t.Run("an admin and the project's team", func(t *testing.T) {
		admin := newTaskFixture(t, "admin")
		require.NoError(t, admin.authorizeStatus(t, "admin", admin.statusScope()))
		f := newTaskFixture(t, "translator")
		// A person who cannot open the project is not told that it exists.
		require.ErrorIs(t, f.authorizeStatus(t, "translator", f.statusScope()), harmoniagateway.ErrNotFound)
		f.scope.MustTeam(t, "default", "Default", "member")
		require.NoError(t, f.authorizeStatus(t, "translator", f.statusScope()))
	})

	t.Run("not a vendor, whatever task they have", func(t *testing.T) {
		f := newTaskFixture(t, vendorRole)
		f.mustTask(t, taskSeed{step: "edit"})
		require.ErrorIs(t, f.authorizeStatus(t, vendorRole, f.statusScope()), harmoniagateway.ErrPermissionDenied)
	})

	t.Run("not a person with some languages", func(t *testing.T) {
		f := newTaskFixture(t, "translator")
		f.mustGrant(t, "translator", []string{"fr"})
		require.ErrorIs(t, f.authorizeStatus(t, "translator", f.statusScope()), harmoniagateway.ErrPermissionDenied)
	})

	t.Run("not another workspace's project", func(t *testing.T) {
		f, elsewhere := newTaskFixture(t, "admin"), newTaskFixture(t, "admin")
		scope := f.statusScope()
		scope.ProjectId = elsewhere.scope.ProjectID
		require.ErrorIs(t, f.authorizeStatus(t, "admin", scope), harmoniagateway.ErrNotFound)
	})
}

func TestHarmoniaStatusSnapshotAndChanges(t *testing.T) {
	f, elsewhere := newTaskFixture(t, "admin"), newTaskFixture(t, "admin")
	ctx := t.Context()
	store := harmoniaservice.StatusStore{Pool: f.scope.Pool}
	running := f.mustTask(t, taskSeed{status: "running", kind: "translation"})
	done := f.mustTask(t, taskSeed{status: "succeeded", kind: "translation"})
	otherProject := elsewhere.mustTask(t, taskSeed{status: "running", kind: "translation"})
	var eventID string
	require.NoError(t, f.scope.Pool.QueryRow(ctx, `insert into job_events (job_id, organization_id, type)
        values ($1, $2, 'locale_progress') returning id::text`, running, f.scope.OrganizationID).Scan(&eventID))
	scan := uuid.NewString()
	_, err := f.scope.Pool.Exec(ctx, `insert into translation_qa_runs (id, organization_id, project_id, trigger, status, summary)
        values ($1, $2, $3, 'manual', 'running', '{}')`,
		scan, f.scope.OrganizationID, f.scope.ProjectID)
	require.NoError(t, err)
	version := f.versions[f.storedFileID]
	_, err = f.scope.Pool.Exec(ctx, `update repository_source_file_versions set ingest_state = 'ingested' where id = $1`,
		f.versions[f.otherStoredFile])
	require.NoError(t, err)

	var records []*harmoniav1.Record
	cursor, err := store.Snapshot(ctx, f.statusScope(), 2, func(page []*harmoniav1.Record) error {
		records = append(records, page...)
		return nil
	})
	require.NoError(t, err)
	require.NotEmpty(t, cursor)
	require.Len(t, records, 3, "only what is still going on, in this project")
	job := records[0].GetJobStatus()
	require.Equal(t, []string{running, "running", eventID}, []string{job.GetId(), job.GetStatus(), job.GetLastEventId()})
	require.Equal(t, scan, records[1].GetQaScanStatus().GetId())
	require.Equal(t, "running", records[1].GetQaScanStatus().GetStatus())
	require.Equal(t, version, records[2].GetSourceImportStatus().GetId())
	require.Equal(t, "pending", records[2].GetSourceImportStatus().GetState())

	// Whoever writes a status, and without anyone logging it.
	watcher := harmoniaservice.NewStatusWatcher(f.scope.Pool)
	watching, stop := context.WithCancel(ctx)
	defer stop()
	go watcher.Run(watching)
	sub, err := watcher.Watch(ctx, f.statusScope())
	require.NoError(t, err)
	require.Empty(t, nextStatusBatch(t, sub).Changes)
	_, err = f.scope.Pool.Exec(ctx, `update jobs set updated_at = now() where id = $1`, running)
	require.NoError(t, err)
	_, err = f.scope.Pool.Exec(ctx, `update jobs set status = 'succeeded' where id = $1`, otherProject)
	require.NoError(t, err)
	_, err = f.scope.Pool.Exec(ctx, `update translation_qa_runs set status = 'succeeded' where id = $1`, scan)
	require.NoError(t, err)
	batch := nextStatusBatch(t, sub)
	require.Len(t, batch.Changes, 1, "not a heartbeat, nor another project's job")
	changes, err := store.Changes(ctx, f.statusScope(), batch.Changes)
	require.NoError(t, err)
	require.Equal(t, "succeeded", changes[0].GetUpsert().GetQaScanStatus().GetStatus())

	_, err = f.scope.Pool.Exec(ctx, `update jobs set status = 'succeeded' where id = $1`, running)
	require.NoError(t, err)
	changes, err = store.Changes(ctx, f.statusScope(), nextStatusBatch(t, sub).Changes)
	require.NoError(t, err)
	require.Equal(t, "succeeded", changes[0].GetUpsert().GetJobStatus().GetStatus())

	// One that is not this project's, or is gone, is named as deleted and says nothing else.
	changes, err = store.Changes(ctx, f.statusScope(), []harmoniafeed.Change{
		{Kind: "job", EntityID: done}, {Kind: "job", EntityID: otherProject}, {Kind: "source_import", EntityID: version},
	})
	require.NoError(t, err)
	require.Len(t, changes, 3)
	require.Equal(t, "succeeded", changes[0].GetUpsert().GetJobStatus().GetStatus())
	require.Equal(t, otherProject, changes[1].GetTombstone().GetId())
	require.Equal(t, harmoniav1.EntityKind_ENTITY_KIND_JOB_STATUS, changes[1].GetTombstone().GetKind())
	require.Equal(t, version, changes[2].GetUpsert().GetSourceImportStatus().GetId())
}

func nextStatusBatch(t *testing.T, sub harmoniagateway.FeedSubscription) harmoniafeed.Batch {
	t.Helper()
	select {
	case batch, open := <-sub.C():
		require.True(t, open)
		return batch
	case <-time.After(10 * time.Second):
		t.Fatal("no status change arrived")
		return harmoniafeed.Batch{}
	}
}
