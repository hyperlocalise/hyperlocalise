package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/joblifecycle"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/memory"
	"github.com/hyperlocalise/hyperlocalise/internal/storedfile"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

// These tests run against a migrated database: set DATABASE_URL to one created for tests.
func integrationPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	url := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if url == "" {
		t.Skip("set DATABASE_URL to run file translation finish database tests")
	}
	pool, err := pgxpool.New(context.Background(), url)
	require.NoError(t, err)
	t.Cleanup(pool.Close)
	return pool
}

// trackingAutumn counts the usage Autumn is asked to track.
type trackingAutumn struct {
	mu     sync.Mutex
	tracks int
	tokens int
}

func (a *trackingAutumn) client(t *testing.T) *autumn.Client {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		a.mu.Lock()
		switch r.URL.Path {
		case "/v1/balances.track":
			a.tracks++
		case "/v1/balances.track_tokens":
			a.tokens++
		}
		a.mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/v1/balances.check":
			_, _ = w.Write([]byte(`{"allowed":true}`))
		case "/v1/balances.track_tokens":
			_, _ = w.Write([]byte(`{"value":0.25}`))
		default:
			_, _ = w.Write([]byte(`{}`))
		}
	}))
	t.Cleanup(server.Close)
	client, err := autumn.NewClient(autumn.Config{SecretKey: "am_sk_test", BaseURL: server.URL})
	require.NoError(t, err)
	return client
}

type finishFixture struct {
	pool      *pgxpool.Pool
	orgID     string
	userID    string
	projectID string
	fileID    string
	jobID     string
	runID     string
	handler   *finishHandler
	jobs      *flakyJobs
	queue     *fakeQueue
	autumn    *trackingAutumn
}

// flakyJobs fails the first Complete, as a Lambda that dies just before it would.
type flakyJobs struct {
	lifecycleJobs
	failNextComplete bool
}

func (j *flakyJobs) Complete(ctx context.Context, input joblifecycle.CompleteInput) error {
	if j.failNextComplete {
		j.failNextComplete = false
		return errors.New("lambda stopped")
	}
	return j.lifecycleJobs.Complete(ctx, input)
}

// seedFinish makes a running json job whose run is finishing: fr-FR and de-DE, two strings each.
// segments sets each locale's segments as (key, status, text).
func seedFinish(t *testing.T, segments map[string][][3]string) *finishFixture {
	t.Helper()
	pool := integrationPool(t)
	ctx := context.Background()
	f := &finishFixture{
		pool: pool, orgID: uuid.NewString(), userID: uuid.NewString(), projectID: "proj_" + uuid.NewString(),
		fileID: "file_" + uuid.NewString(), jobID: "job_" + uuid.NewString(), runID: "ftp_" + uuid.NewString(),
	}
	exec := func(sql string, args ...any) {
		t.Helper()
		_, err := pool.Exec(ctx, sql, args...)
		require.NoError(t, err, sql)
	}
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = pool.Exec(ctx, `delete from usage_events where organization_id = $1`, f.orgID)
		_, _ = pool.Exec(ctx, `delete from usage_outbox where organization_id = $1`, f.orgID)
		_, _ = pool.Exec(ctx, `delete from jobs where organization_id = $1`, f.orgID)
		_, _ = pool.Exec(ctx, `delete from stored_files where organization_id = $1`, f.orgID)
		_, _ = pool.Exec(ctx, `delete from projects where organization_id = $1`, f.orgID)
		_, _ = pool.Exec(ctx, `delete from organizations where id = $1`, f.orgID)
		_, _ = pool.Exec(ctx, `delete from users where id = $1`, f.userID)
	})
	exec(`insert into users (id, workos_user_id, email) values ($1, $2, $3)`, f.userID, "wos_user_"+f.userID, f.userID+"@example.com")
	exec(`insert into organizations (id, workos_organization_id, name, slug, lifecycle_status) values ($1, $2, 'Finish test', $3, 'active')`,
		f.orgID, "wos_org_"+f.orgID, "finish-"+f.orgID[:8])
	exec(`insert into projects (id, organization_id, created_by_user_id, name, identifier, source, source_locale, target_locales)
        values ($1, $2, $3, 'Finish', $4, 'native', 'en-US', '["fr-FR","de-DE"]'::jsonb)`,
		f.projectID, f.orgID, f.userID, "FN"+strings.ToUpper(f.orgID[:6]))

	objects, err := objectstore.NewRegistry("primary", map[string]objectstore.Store{"primary": memory.New()})
	require.NoError(t, err)
	source := []byte(`{"a":"Hello","b":"Goodbye"}`)
	_, _, err = objects.Put(ctx, objectstore.PutInput{Key: f.fileID, Body: bytes.NewReader(source), Size: int64(len(source)), ContentType: "application/json"})
	require.NoError(t, err)
	exec(`insert into stored_files (id, organization_id, project_id, created_by_user_id, role, source_kind, storage_provider,
            storage_key, storage_url, filename, content_type, byte_size, sha256)
        values ($1, $2, $3, $4, 'source', 'chat_upload', 'primary', $1, $1, 'messages.json', 'application/json', $5, 'deadbeef')`,
		f.fileID, f.orgID, f.projectID, f.userID, len(source))

	input, err := json.Marshal(map[string]any{
		"sourceFileId": f.fileID, "fileFormat": "json", "sourceLocale": "en-US", "targetLocales": []string{"fr-FR", "de-DE"},
		"metadata": map[string]string{"title": "messages"},
	})
	require.NoError(t, err)
	exec(`insert into jobs (id, organization_id, project_id, created_by_user_id, assignee_type, kind, status, input_payload, workflow_run_id)
        values ($1, $2, $3, $4, 'agent', 'translation', 'running', $5::jsonb, $6)`, f.jobID, f.orgID, f.projectID, f.userID, string(input), f.runID)
	exec(`insert into translation_job_details (job_id, type) values ($1, 'file')`, f.jobID)
	exec(`insert into usage_events (organization_id, feature_id, operation_key, source, job_id, quantity)
        values ($1, 'translation_jobs', $2, 'translation_job_create', $3, 1)`, f.orgID, "job:"+f.jobID+":translation_jobs", f.jobID)

	plan, err := json.Marshal(pipeline.RunPlan{
		ProjectID: f.projectID, SourceFileID: f.fileID, SourceFilename: "messages.json", FileFormat: "json",
		TargetLocales: []string{"fr-FR", "de-DE"}, Metadata: map[string]string{"title": "messages"},
	})
	require.NoError(t, err)
	exec(`insert into file_translation_runs (job_id, organization_id, workflow_run_id, status, model, source_locale, source_extension,
            plan, string_count, locale_count, chunks_total, chunks_settled, finish_requested_at)
        values ($1, $2::uuid, $3, 'finishing', 'openai/gpt-test', 'en-US', '.json', $4::jsonb, 2, 2, 2, 2, now())`,
		f.jobID, f.orgID, f.runID, string(plan))
	exec(`insert into file_translation_strings (job_id, key, ordinal, source_text) values ($1, 'a', 0, 'Hello'), ($1, 'b', 1, 'Goodbye')`, f.jobID)
	for locale, rows := range segments {
		for _, row := range rows {
			var text *string
			if row[2] != "" {
				text = &row[2]
			}
			exec(`insert into file_translation_segments (job_id, locale, key, status, text, origin) values ($1, $2, $3, $4, $5, 'model')`,
				f.jobID, locale, row[0], row[1], text)
		}
		exec(`insert into file_translation_chunks (job_id, locale, status, ordinal, segment_count, prompt_input, input_tokens, output_tokens)
            values ($1, $2, 'done', 0, 2, '{}'::jsonb, 60, 20)`, f.jobID, locale)
	}

	f.autumn = &trackingAutumn{}
	logger := slog.New(slog.NewJSONHandler(io.Discard, nil))
	f.jobs = &flakyJobs{lifecycleJobs: lifecycleJobs{Store: &joblifecycle.Store{Pool: pool, Autumn: f.autumn.client(t), Logger: logger}}}
	f.queue = &fakeQueue{}
	f.handler = &finishHandler{
		logger:      logger,
		store:       &postgresStore{pool: pool},
		results:     &postgresResults{pool: pool},
		files:       &storedFiles{service: &storedfile.Service{DB: pool, Objects: objects}},
		jobs:        f.jobs,
		prepare:     f.queue,
		maxReceives: defaultMaxReceives,
		now:         time.Now,
		newRunID:    newPipelineRunID(uuid.NewString),
	}
	return f
}

func (f *finishFixture) message(receives string) bool {
	body := `{"version":1,"jobId":"` + f.jobID + `","runId":"` + f.runID + `"}`
	return deliver(f.handler, finishRecord(body, receives))
}

func (f *finishFixture) state(t *testing.T) (jobStatus, runStatus string, outcome map[string]any) {
	t.Helper()
	var raw []byte
	require.NoError(t, f.pool.QueryRow(context.Background(), `
select j.status::text, r.status, coalesce(j.outcome_payload, '{}'::jsonb)
from jobs j join file_translation_runs r on r.job_id = j.id where j.id = $1`, f.jobID).Scan(&jobStatus, &runStatus, &raw))
	require.NoError(t, json.Unmarshal(raw, &outcome))
	return jobStatus, runStatus, outcome
}

func (f *finishFixture) count(t *testing.T, sql string, args ...any) int {
	t.Helper()
	var n int
	require.NoError(t, f.pool.QueryRow(context.Background(), sql, args...).Scan(&n))
	return n
}

var bothTranslated = map[string][][3]string{
	"fr-FR": {{"a", "accepted", "Bonjour"}, {"b", "prefilled", "Au revoir"}},
	"de-DE": {{"a", "review", "Hallo"}, {"b", "held", "Goodbye"}},
}

func TestFinishStoresOutputsAndCompletesOnceAcrossReruns(t *testing.T) {
	f := seedFinish(t, bothTranslated)
	ctx := context.Background()

	// The first delivery stops just before the job completes; the next finishes it.
	f.jobs.failNextComplete = true
	require.True(t, f.message("1"), "an interrupted finish is retried")
	jobStatus, runStatus, _ := f.state(t)
	require.Equal(t, []string{"running", "finishing"}, []string{jobStatus, runStatus})

	require.False(t, f.message("2"))
	jobStatus, runStatus, outcome := f.state(t)
	require.Equal(t, []string{"succeeded", "done"}, []string{jobStatus, runStatus})
	files := outcome["outputFiles"].([]any)
	require.Len(t, files, 2)
	require.Nil(t, outcome["failedLocales"])

	fr := files[0].(map[string]any)
	require.Equal(t, "fr-FR", fr["locale"])
	require.Equal(t, "messages-fr-FR.json", fr["filename"])
	require.Equal(t, storedfile.JobOutputID(f.jobID, f.runID, "fr-FR"), fr["fileId"])
	record, err := f.handler.files.(*storedFiles).service.Load(ctx, f.orgID, fr["fileId"].(string))
	require.NoError(t, err)
	content, err := f.handler.files.(*storedFiles).service.ReadAll(ctx, record, 0)
	require.NoError(t, err)
	require.JSONEq(t, `{"a":"Bonjour","b":"Au revoir"}`, string(content))
	de, err := f.handler.files.(*storedFiles).service.Load(ctx, f.orgID, storedfile.JobOutputID(f.jobID, f.runID, "de-DE"))
	require.NoError(t, err)
	content, err = f.handler.files.(*storedFiles).service.ReadAll(ctx, de, 0)
	require.NoError(t, err)
	require.JSONEq(t, `{"a":"Hallo","b":"Goodbye"}`, string(content), "a held string keeps its source text")

	// Another delivery after the run is done, and one after a crash between the job and the run,
	// change nothing.
	require.False(t, f.message("1"))
	_, err = f.pool.Exec(ctx, `update file_translation_runs set status = 'finishing' where job_id = $1`, f.jobID)
	require.NoError(t, err)
	require.False(t, f.message("1"))
	_, runStatus, _ = f.state(t)
	require.Equal(t, "done", runStatus)

	require.Equal(t, 2, f.count(t, `select count(*) from stored_files where source_job_id = $1`, f.jobID))
	require.Equal(t, 2, f.count(t, `select count(*) from job_events where job_id = $1 and type = 'locale_completed'`, f.jobID))
	require.Equal(t, 1, f.count(t, `select count(*) from job_events where job_id = $1 and type = 'job_succeeded'`, f.jobID))
	require.Equal(t, 1, f.autumn.tracks, "the job is billed once")
	require.Equal(t, 1, f.autumn.tokens)
	var quantity int
	var model string
	require.NoError(t, f.pool.QueryRow(ctx, `select quantity, model_id from usage_events where operation_key = $1`,
		"job:"+f.jobID+":translation_jobs:ai_tokens").Scan(&quantity, &model))
	require.Equal(t, 160, quantity, "every chunk's tokens")
	require.Empty(t, f.queue.bodies)
}

func TestFinishSendsAFollowUpForAFailedLocale(t *testing.T) {
	f := seedFinish(t, map[string][][3]string{
		"fr-FR": {{"a", "accepted", "Bonjour"}, {"b", "accepted", "Au revoir"}},
		"de-DE": {{"a", "accepted", "Hallo"}, {"b", "failed", ""}},
	})
	_, err := f.pool.Exec(context.Background(), `update file_translation_runs set plan = plan || '{"metered":true}' where job_id = $1`, f.jobID)
	require.NoError(t, err)
	require.False(t, f.message("1"))
	require.Zero(t, f.autumn.tokens, "the billing service charges the tokens")
	jobStatus, runStatus, outcome := f.state(t)
	require.Equal(t, []string{"succeeded", "done"}, []string{jobStatus, runStatus})
	require.Equal(t, []any{"de-DE"}, outcome["failedLocales"])
	require.Equal(t, joblifecycle.CodeLocaleTranslationFailed, outcome["code"])
	followUpID, _ := outcome["followUpJobId"].(string)
	require.NotEmpty(t, followUpID)

	var targets []string
	var parent string
	require.NoError(t, f.pool.QueryRow(context.Background(), `
select array(select jsonb_array_elements_text(input_payload->'targetLocales')), input_payload->'metadata'->>'parentJobId'
from jobs where id = $1`, followUpID).Scan(&targets, &parent))
	require.Equal(t, []string{"de-DE"}, targets)
	require.Equal(t, f.jobID, parent)
	require.Len(t, f.queue.bodies, 1)
	message, err := pipeline.DecodePrepare(f.queue.bodies[0])
	require.NoError(t, err)
	require.Equal(t, followUpID, message.JobID)
	require.True(t, strings.HasPrefix(message.RunID, "ftp_"))
	require.True(t, message.Metered, "a follow-up run is charged like the first")
	require.Equal(t, 1, f.count(t, `select count(*) from usage_outbox where payload->>'jobId' = $1`, f.jobID))
	require.Equal(t, []string{f.orgID}, f.queue.groups)
	require.Equal(t, 1, f.count(t, `select count(*) from job_events where job_id = $1 and type = 'locale_failed' and locale = 'de-DE'`, f.jobID))
}

func TestFinishFailsTheJobWhenEveryLocaleFailed(t *testing.T) {
	f := seedFinish(t, map[string][][3]string{
		"fr-FR": {{"a", "failed", ""}, {"b", "pending", ""}},
		"de-DE": {{"a", "accepted", "Hallo"}, {"b", "failed", ""}},
	})
	_, err := f.pool.Exec(context.Background(), `update file_translation_segments set failure_code = 'model_rate_limited' where job_id = $1 and key = 'b'`, f.jobID)
	require.NoError(t, err)
	// fr-FR's count of 0 is up to date, and de-DE's 1 was never reported.
	require.False(t, f.message("1"))
	jobStatus, runStatus, outcome := f.state(t)
	require.Equal(t, []string{"failed", "failed"}, []string{jobStatus, runStatus})
	require.Equal(t, joblifecycle.CodeFileTranslationFailed, outcome["code"])
	require.Equal(t, joblifecycle.CauseMessage("model_rate_limited"), outcome["message"])
	require.Equal(t, "model_rate_limited", outcome["cause"])
	require.Equal(t, map[string]any{"model_rate_limited": 2.0, "no_answer": 1.0}, outcome["failureCounts"])
	require.Equal(t, 1, f.count(t, `select count(*) from job_events where job_id = $1 and type = 'locale_progress'`, f.jobID))
	require.Equal(t, 1, f.count(t, `select count(*) from job_events where job_id = $1 and type = 'locale_progress' and locale = 'de-DE' and payload = '{"translatedCount": 1, "totalCount": 2}'`, f.jobID))
	require.Equal(t, 1, f.count(t, `select count(*) from job_events where job_id = $1 and type = 'locale_failed' and locale = 'de-DE' and payload = '{"cause": "model_rate_limited", "failureCounts": {"model_rate_limited": 1}}'`, f.jobID))
	require.Equal(t, 1, f.count(t, `select count(*) from job_events where job_id = $1 and type = 'job_failed' and payload->>'cause' = 'model_rate_limited'`, f.jobID))
	require.Equal(t, []any{"fr-FR", "de-DE"}, outcome["failedLocales"])
	require.NotEmpty(t, outcome["followUpJobId"])
	require.Equal(t, 0, f.count(t, `select count(*) from stored_files where source_job_id = $1`, f.jobID))
	require.Equal(t, 0, f.autumn.tracks)
}

func TestFinishDropsAnotherRunsMessage(t *testing.T) {
	f := seedFinish(t, bothTranslated)
	body := `{"version":1,"jobId":"` + f.jobID + `","runId":"ftp_other"}`
	require.False(t, deliver(f.handler, finishRecord(body, "1")))
	jobStatus, runStatus, _ := f.state(t)
	require.Equal(t, []string{"running", "finishing"}, []string{jobStatus, runStatus})
	require.Equal(t, 0, f.count(t, `select count(*) from stored_files where source_job_id = $1`, f.jobID))
	require.Equal(t, 0, f.count(t, `select count(*) from job_events where job_id = $1`, f.jobID))
}

func TestFinishLockKeepsASecondDeliveryOut(t *testing.T) {
	f := seedFinish(t, bothTranslated)
	store := f.handler.store.(*postgresStore)
	unlock, acquired, err := store.Lock(context.Background(), f.jobID)
	require.NoError(t, err)
	require.True(t, acquired)
	require.False(t, f.message("1"), "a delivery that finds the job in progress is dropped")
	jobStatus, _, _ := f.state(t)
	require.Equal(t, "running", jobStatus)
	unlock()
	require.False(t, f.message("1"))
	jobStatus, _, _ = f.state(t)
	require.Equal(t, "succeeded", jobStatus)
}
