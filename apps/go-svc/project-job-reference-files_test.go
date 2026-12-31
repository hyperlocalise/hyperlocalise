package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/activitylog"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// storingActivityLog saves events at once, as the activity log's worker does a moment later.
type storingActivityLog struct {
	t          *testing.T
	scope      *testenv.Scope
	err        error
	actorKinds []string
}

func (l *storingActivityLog) Record(ctx context.Context, _ activitylog.Executor, input activityLogEventInput) error {
	return l.Publish(ctx, input)
}

func (l *storingActivityLog) Publish(_ context.Context, input activityLogEventInput) error {
	if l.err != nil {
		return l.err
	}
	if !activitylog.IsImplementedEventType(input.EventType) {
		return errors.New("unknown event type " + input.EventType)
	}
	payload, err := json.Marshal(input.Payload)
	require.NoError(l.t, err)
	l.actorKinds = append(l.actorKinds, input.ActorKind)
	mustActivityEvent(l.t, l.scope, input.ActorKind, input.EventType, input.TargetKind, input.TargetID, payload, time.Now(), &input.ActorUserID)
	return nil
}

func TestJobReferenceFiles(t *testing.T) {
	type fixture struct {
		taskFixture
		api   *projectAPI
		store objectstore.Store
	}
	setUp := func(t *testing.T, role string) fixture {
		t.Setenv("WORKOS_COOKIE_PASSWORD", strings.Repeat("a", 32))
		f := newTaskFixture(t, role)
		service, store, _ := newStoredFileTestService(t, f.scope.Pool)
		return fixture{f, &projectAPI{pool: f.scope.Pool, membership: f.scope.Membership("admin"), storedFiles: service}, store}
	}
	call := func(t *testing.T, fn func(*http.Request, projectActor) (any, int, error), actor projectActor, body string, path map[string]string) (any, error) {
		t.Helper()
		req := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(body))
		for name, value := range path {
			req.SetPathValue(name, value)
		}
		answer, _, err := fn(req, actor)
		return answer, err
	}
	add := func(t *testing.T, f fixture, actor projectActor, filename string, jobIDs ...string) error {
		t.Helper()
		key := "staged/" + uuid.NewString()
		putStoredFileTestObject(t, f.store, key, "brief")
		_, uploadID := uploadTestToken(t, func(token *uploadToken) {
			token.Nonce, token.Key, token.Size = uuid.NewString(), key, 5
			token.OrganizationID, token.UserID, token.ProjectID = actor.organizationID, actor.userID, f.scope.ProjectID
			token.Purpose, token.Filename, token.ExpiresAt = uploadPurposeJobReference, filename, time.Now().Add(time.Hour).Unix()
		})
		body, err := json.Marshal(jobReferenceFilesAddBody{UploadID: uploadID, JobIDs: jobIDs})
		require.NoError(t, err)
		_, err = call(t, f.api.projectJobReferenceFilesAddHandler, actor, string(body), map[string]string{"projectId": f.scope.ProjectID})
		return err
	}
	list := func(t *testing.T, f fixture, actor projectActor, jobID string) ([]jobReferenceFile, error) {
		t.Helper()
		answer, err := call(t, f.api.jobReferenceFilesHandler, actor, "", map[string]string{"jobId": jobID})
		if err != nil {
			return nil, err
		}
		return answer.(map[string]any)["files"].([]jobReferenceFile), nil
	}
	mustList := func(t *testing.T, f fixture, actor projectActor, jobID string) []jobReferenceFile {
		t.Helper()
		files, err := list(t, f, actor, jobID)
		require.NoError(t, err)
		return files
	}
	storedCount := func(t *testing.T, f fixture) (n int) {
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select count(*) from stored_files where project_id = $1 and role = 'reference'`,
			f.scope.ProjectID).Scan(&n))
		return n
	}

	t.Run("a file goes on a job and the steps linked to it, and goes away with the last of them", func(t *testing.T) {
		f := setUp(t, "admin")
		admin := orgActor(f.scope, "admin")
		translate := f.mustTask(t, taskSeed{kind: "translation", step: "translate"})
		review := f.mustTask(t, taskSeed{after: &translate, status: "queued"})
		signOff := f.mustTask(t, taskSeed{after: &review, status: "queued"})
		other := f.mustTask(t, taskSeed{storedFileID: f.otherStoredFile})

		require.NoError(t, add(t, f, admin, "brief.pdf", review))
		for _, job := range []string{translate, review, signOff} {
			files := mustList(t, f, admin, job)
			require.Len(t, files, 1)
			require.Equal(t, "brief.pdf", files[0].Filename)
			require.EqualValues(t, 5, files[0].ByteSize)
			require.True(t, files[0].CanRemove)
			require.NotNil(t, files[0].AddedBy)
		}
		require.Empty(t, mustList(t, f, admin, other))

		// A step made later shows it too.
		later := f.mustTask(t, taskSeed{after: &signOff, status: "queued"})
		require.Len(t, mustList(t, f, admin, later), 1)

		file := mustList(t, f, admin, translate)[0].ID
		link, err := call(t, f.api.jobReferenceFileDownloadHandler, admin, "", map[string]string{"jobId": later, "fileId": file})
		require.NoError(t, err)
		require.Contains(t, link.(storedFileDownload).URL, "brief.pdf")
		_, err = call(t, f.api.jobReferenceFileDownloadHandler, admin, "", map[string]string{"jobId": other, "fileId": file})
		requireWorkflowFailure(t, err, http.StatusNotFound, "file_not_found")
		// The job's page names no file but its reference files.
		_, err = call(t, f.api.jobReferenceFileDownloadHandler, admin, "", map[string]string{"jobId": translate, "fileId": f.storedFileID})
		requireWorkflowFailure(t, err, http.StatusNotFound, "file_not_found")

		_, err = call(t, f.api.jobReferenceFileRemoveHandler, admin, "", map[string]string{"jobId": later, "fileId": file})
		require.NoError(t, err)
		require.Empty(t, mustList(t, f, admin, translate))
		require.Zero(t, storedCount(t, f))
	})

	t.Run("one file goes on every job New job made, and deleting them all deletes it", func(t *testing.T) {
		captureJobActions(t, nil)
		f := setUp(t, "admin")
		admin := orgActor(f.scope, "admin")
		first, second := f.mustTask(t, taskSeed{}), f.mustTask(t, taskSeed{storedFileID: f.otherStoredFile})
		require.NoError(t, add(t, f, admin, "layout.png", first, second))
		require.Equal(t, 1, storedCount(t, f))

		_, err := f.api.bulkDeleteJobs(t.Context(), admin, []string{first})
		require.NoError(t, err)
		require.Len(t, mustList(t, f, admin, second), 1)
		_, err = f.api.bulkDeleteJobs(t.Context(), admin, []string{second})
		require.NoError(t, err)
		require.Zero(t, storedCount(t, f))
	})

	t.Run("a step linked later keeps the files when the step before it is deleted", func(t *testing.T) {
		captureJobActions(t, nil)
		f := setUp(t, "admin")
		admin := orgActor(f.scope, "admin")
		translate := f.mustTask(t, taskSeed{kind: "translation", step: "translate"})
		require.NoError(t, add(t, f, admin, "brief.pdf", translate))
		review := f.mustTask(t, taskSeed{after: &translate, status: "queued"})
		_, err := f.api.bulkDeleteJobs(t.Context(), admin, []string{translate})
		require.NoError(t, err)
		files := mustList(t, f, admin, review)
		require.Len(t, files, 1)
		require.NotNil(t, files[0].AddedBy)
		_, err = f.api.bulkDeleteJobs(t.Context(), admin, []string{review})
		require.NoError(t, err)
		require.Zero(t, storedCount(t, f))
	})

	t.Run("the limit counts the files of the linked steps", func(t *testing.T) {
		f := setUp(t, "admin")
		admin := orgActor(f.scope, "admin")
		first, second := f.mustTask(t, taskSeed{}), f.mustTask(t, taskSeed{storedFileID: f.otherStoredFile})
		for range jobReferenceFilesMax / 2 {
			require.NoError(t, add(t, f, admin, "a.pdf", first))
			require.NoError(t, add(t, f, admin, "b.pdf", second))
		}
		_, err := f.scope.Pool.Exec(t.Context(), `update jobs set after_job_id = $1 where id = $2`, first, second)
		require.NoError(t, err)
		require.Len(t, mustList(t, f, admin, first), jobReferenceFilesMax)
		requireWorkflowFailure(t, add(t, f, admin, "one-too-many.pdf", first), http.StatusConflict, "too_many_reference_files")
	})

	t.Run("a vendor reads the files of their own task only, and changes none", func(t *testing.T) {
		f := setUp(t, vendorRole)
		member := f.mustOtherMember(t)
		_, err := f.scope.Pool.Exec(t.Context(), `update organization_memberships set role = 'admin' where user_id = $1`, member)
		require.NoError(t, err)
		admin := projectActor{role: "admin", userID: member, organizationID: f.scope.OrganizationID}
		vendor := projectActor{role: "reviewer", userID: f.scope.UserID, organizationID: f.scope.OrganizationID, vendor: true}
		mine := f.mustTask(t, taskSeed{})
		theirs := f.mustTask(t, taskSeed{storedFileID: f.otherStoredFile, owner: &member})
		require.NoError(t, add(t, f, admin, "mine.pdf", mine))
		require.NoError(t, add(t, f, admin, "theirs.pdf", theirs))

		files := mustList(t, f, vendor, mine)
		require.Len(t, files, 1)
		require.False(t, files[0].CanRemove)
		require.Nil(t, files[0].AddedBy)
		_, err = call(t, f.api.jobReferenceFileDownloadHandler, vendor, "", map[string]string{"jobId": mine, "fileId": files[0].ID})
		require.NoError(t, err)

		_, err = list(t, f, vendor, theirs)
		requireWorkflowFailure(t, err, http.StatusNotFound, "job_not_found")
		other := mustList(t, f, admin, theirs)[0].ID
		_, err = call(t, f.api.jobReferenceFileDownloadHandler, vendor, "", map[string]string{"jobId": mine, "fileId": other})
		requireWorkflowFailure(t, err, http.StatusNotFound, "file_not_found")
		_, err = call(t, f.api.jobReferenceFileRemoveHandler, vendor, "", map[string]string{"jobId": mine, "fileId": files[0].ID})
		require.Error(t, err)
		require.Error(t, add(t, f, vendor, "no.pdf", mine))
		require.Len(t, mustList(t, f, admin, mine), 1)
	})

	t.Run("a translator removes what they added, not what a manager added", func(t *testing.T) {
		f := setUp(t, "admin")
		admin := orgActor(f.scope, "admin")
		job := f.mustTask(t, taskSeed{})
		translator := projectActor{role: "translator", userID: f.mustOtherMember(t), organizationID: f.scope.OrganizationID}
		teamID := f.scope.MustTeam(t, "linguists", "Linguists", "member")
		_, err := f.scope.Pool.Exec(t.Context(), `update projects set team_id = $2 where id = $1`, f.scope.ProjectID, teamID)
		require.NoError(t, err)
		_, err = f.scope.Pool.Exec(t.Context(), `insert into team_memberships (team_id, user_id, role) values ($1, $2, 'member')`,
			teamID, translator.userID)
		require.NoError(t, err)
		require.NoError(t, add(t, f, admin, "manager.pdf", job))
		require.NoError(t, add(t, f, translator, "translator.pdf", job))
		for _, file := range mustList(t, f, translator, job) {
			require.Equal(t, file.Filename == "translator.pdf", file.CanRemove)
			_, err := call(t, f.api.jobReferenceFileRemoveHandler, translator, "", map[string]string{"jobId": job, "fileId": file.ID})
			if file.CanRemove {
				require.NoError(t, err)
			} else {
				requireWorkflowFailure(t, err, http.StatusForbidden, "forbidden")
			}
		}
		require.Len(t, mustList(t, f, admin, job), 1)
	})

	t.Run("managers see who opened a file, and who on the job has not", func(t *testing.T) {
		f := setUp(t, vendorRole)
		log := &storingActivityLog{t: t, scope: f.scope}
		f.api.activityLog = log
		member := f.mustOtherMember(t)
		_, err := f.scope.Pool.Exec(t.Context(), `update organization_memberships set role = 'admin' where user_id = $1`, member)
		require.NoError(t, err)
		admin := projectActor{role: "admin", userID: member, organizationID: f.scope.OrganizationID}
		vendor := projectActor{role: "reviewer", userID: f.scope.UserID, organizationID: f.scope.OrganizationID, vendor: true}
		translate := f.mustTask(t, taskSeed{kind: "translation", step: "translate"})
		review := f.mustTask(t, taskSeed{after: &translate, status: "queued", owner: &member})
		other := f.mustTask(t, taskSeed{storedFileID: f.otherStoredFile, owner: &member})
		require.NoError(t, add(t, f, admin, "brief.pdf", translate, other))
		file := mustList(t, f, admin, translate)[0].ID
		open := func(actor projectActor, jobID string) {
			t.Helper()
			_, err := call(t, f.api.jobReferenceFileDownloadHandler, actor, "", map[string]string{"jobId": jobID, "fileId": file})
			require.NoError(t, err)
		}

		// The admin has the review and added the file, so only the vendor is waited for.
		opens := mustList(t, f, admin, review)[0].Opens
		require.Len(t, opens, 1)
		require.Equal(t, vendor.userID, opens[0].UserID)
		require.True(t, opens[0].OnJob)
		require.Nil(t, opens[0].OpenedAt)
		require.Nil(t, mustList(t, f, vendor, translate)[0].Opens)

		// A key of theirs is in the log, and is not them.
		key := vendor
		key.credentialID, key.credentialKind = "key_1", "api_key"
		open(key, translate)
		require.Equal(t, []string{"api_key"}, log.actorKinds)
		require.Nil(t, mustList(t, f, admin, translate)[0].Opens[0].OpenedAt)

		open(vendor, translate)
		first := mustList(t, f, admin, review)[0].Opens
		require.Len(t, first, 1)
		require.NotNil(t, first[0].OpenedAt)
		open(vendor, translate)
		open(admin, translate)
		require.Equal(t, []string{"api_key", "user", "user"}, log.actorKinds, "only the first time is logged")
		require.Equal(t, first, mustList(t, f, admin, review)[0].Opens)
		// The same file on another job says nothing of people who are not on that job.
		require.Empty(t, mustList(t, f, admin, other)[0].Opens)

		// Someone who opened it and then gave the job away still did.
		_, err = f.scope.Pool.Exec(t.Context(), `update jobs set owner_user_id = null where id = $1`, translate)
		require.NoError(t, err)
		left := mustList(t, f, admin, review)[0].Opens
		require.Len(t, left, 1)
		require.False(t, left[0].OnJob)
		require.Equal(t, first[0].OpenedAt, left[0].OpenedAt)

		// A person on two jobs with the same file reads it once.
		_, err = f.scope.Pool.Exec(t.Context(), `update jobs set owner_user_id = $2 where id = $1`, other, vendor.userID)
		require.NoError(t, err)
		elsewhere := mustList(t, f, admin, other)[0].Opens
		require.Len(t, elsewhere, 1)
		require.True(t, elsewhere[0].OnJob)
		require.Equal(t, first[0].OpenedAt, elsewhere[0].OpenedAt)
	})

	t.Run("a file opens also when the activity log is down", func(t *testing.T) {
		f := setUp(t, "admin")
		f.api.activityLog = &storingActivityLog{t: t, scope: f.scope, err: errors.New("queue is down")}
		admin := orgActor(f.scope, "admin")
		job := f.mustTask(t, taskSeed{})
		require.NoError(t, add(t, f, admin, "brief.pdf", job))
		_, err := call(t, f.api.jobReferenceFileDownloadHandler, admin, "",
			map[string]string{"jobId": job, "fileId": mustList(t, f, admin, job)[0].ID})
		require.NoError(t, err)
	})

	t.Run("refuses a job of another project and more than the limit, and keeps no file", func(t *testing.T) {
		f := setUp(t, "admin")
		admin := orgActor(f.scope, "admin")
		job := f.mustTask(t, taskSeed{})
		elsewhere := f.mustTask(t, taskSeed{})
		_, err := f.scope.Pool.Exec(t.Context(), `update jobs set project_id = $2 where id = $1`, elsewhere, f.mustSecondProject(t))
		require.NoError(t, err)
		requireWorkflowFailure(t, add(t, f, admin, "a.pdf", job, elsewhere), http.StatusNotFound, "job_not_found")
		require.Zero(t, storedCount(t, f))

		for range jobReferenceFilesMax {
			require.NoError(t, add(t, f, admin, "a.pdf", job))
		}
		requireWorkflowFailure(t, add(t, f, admin, "one-too-many.pdf", job), http.StatusConflict, "too_many_reference_files")
		require.Equal(t, jobReferenceFilesMax, storedCount(t, f))
	})
}
