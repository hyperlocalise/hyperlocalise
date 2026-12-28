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
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/joblifecycle"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/reportcapture"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/memory"
	"github.com/hyperlocalise/hyperlocalise/internal/storedfile"
	"github.com/hyperlocalise/hyperlocalise/internal/synctag"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

// These tests run against a migrated database: set DATABASE_URL to one created for tests.
func integrationPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	return testenv.NewPool(t)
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
	f.handler = &finishHandler{
		logger: logger,
		// The lock keeps its connection while the job finishes, so it has a pool of its own, as in
		// production behind PgBouncer.
		store:       &postgresStore{pool: pool, lockPool: testenv.NewPool(t)},
		results:     &postgresResults{pool: pool},
		files:       &storedFiles{service: &storedfile.Service{DB: pool, Objects: objects}},
		jobs:        f.jobs,
		maxReceives: defaultMaxReceives,
		now:         time.Now,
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
}

func TestFinishMakesNoOtherJobForAFailedLocale(t *testing.T) {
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
	require.NotContains(t, outcome, "followUpJobId")
	require.Equal(t, 1, f.count(t, `select count(*) from jobs where organization_id = $1::uuid`, f.orgID))
	require.Equal(t, 1, f.count(t, `select count(*) from usage_outbox where payload->>'jobId' = $1`, f.jobID))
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
	require.NotContains(t, outcome, "followUpJobId")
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
	otherLambda := &postgresStore{pool: testenv.NewPool(t)}
	unlock, acquired, err := otherLambda.Lock(context.Background(), f.jobID)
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

// analyse records the work prepare leaves the job in Reports: both strings but the saved keys.
func (f *finishFixture) analyse(t *testing.T, saved ...string) {
	t.Helper()
	entries := []reportcapture.Entry{}
	for _, entry := range []reportcapture.Entry{{Key: "a", SourceText: "Hello"}, {Key: "b", SourceText: "Goodbye"}} {
		if !slices.Contains(saved, entry.Key) {
			entries = append(entries, entry)
		}
	}
	for _, locale := range []string{"fr-FR", "de-DE"} {
		_, err := reportcapture.CaptureAnalysis(context.Background(), f.pool, reportcapture.AnalysisInput{
			OrganizationID: f.orgID, ProjectID: f.projectID, JobID: f.jobID, SourceLocale: "en-US", TargetLocale: locale,
			Entries: entries, SavedKeys: saved,
		})
		require.NoError(t, err)
	}
}

// projectFile makes the job's file a project file with the given keys, and returns their ids.
func (f *finishFixture) projectFile(t *testing.T, keys ...string) map[string]string {
	t.Helper()
	ctx := context.Background()
	sources := map[string]string{"a": "Hello", "b": "Goodbye"}
	ids := map[string]string{}
	var fileID string
	require.NoError(t, f.pool.QueryRow(ctx, `insert into repository_source_files (organization_id, project_id, source_path)
        values ($1, $2, 'messages.json') returning id::text`, f.orgID, f.projectID).Scan(&fileID))
	for _, key := range keys {
		var id string
		require.NoError(t, f.pool.QueryRow(ctx, `insert into project_translation_keys
            (organization_id, project_id, repository_source_file_id, key, source_text, normalized_source_text)
            values ($1, $2, $3, $4, $5, $5) returning id::text`, f.orgID, f.projectID, fileID, key, sources[key]).Scan(&id))
		ids[key] = id
	}
	_, err := f.pool.Exec(ctx, `update file_translation_runs set plan = plan || '{"repositorySourcePath": "messages.json"}' where job_id = $1`, f.jobID)
	require.NoError(t, err)
	return ids
}

// change writes to the project as the editor does.
func (f *finishFixture) change(t *testing.T, sql string, args ...any) {
	t.Helper()
	ctx := context.Background()
	require.NoError(t, synctag.InTx(ctx, f.pool, synctag.Tags{ActorKind: synctag.System}, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, sql, args...)
		return err
	}))
}

// reported is the job's work in Reports: "locale key source" for each string, with "-" for one not
// finished.
func (f *finishFixture) reported(t *testing.T) []string {
	t.Helper()
	rows, err := f.pool.Query(context.Background(), `
select concat_ws(' ', a.target_locale, a.segment_id, coalesce(c.source, '-'))
from reporting_analyses a
left join reporting_activity c on c.analysis_id = a.id and c.kind = 'completion'
where a.job_id = $1 and a.is_current order by 1`, f.jobID)
	require.NoError(t, err)
	work, err := pgx.CollectRows(rows, pgx.RowTo[string])
	require.NoError(t, err)
	return work
}

func TestFinishCountsOnlyWhatTheProjectTookFromTheJob(t *testing.T) {
	allAccepted := map[string][][3]string{
		"fr-FR": {{"a", "accepted", "Bonjour"}, {"b", "accepted", "Au revoir"}},
		"de-DE": {{"a", "accepted", "Hallo"}, {"b", "accepted", "Tschüss"}},
	}
	german := []string{"de-DE a ai", "de-DE b ai"}
	const insertTranslation = `insert into project_translations
        (organization_id, project_id, translation_key_id, target_locale, text, status, provenance, updated_at)
        values ($1, $2, $3, 'fr-FR', $4, $5::project_translation_status, 'manual', now() + $6::interval)`
	for name, tc := range map[string]struct {
		// meanwhile is what people do in French before the job finishes.
		meanwhile func(t *testing.T, f *finishFixture, ids map[string]string)
		want      []string
	}{
		"nothing changed": {
			func(*testing.T, *finishFixture, map[string]string) {},
			[]string{"fr-FR a ai", "fr-FR b ai"},
		},
		"a person translated one": {
			func(t *testing.T, f *finishFixture, ids map[string]string) {
				f.change(t, insertTranslation, f.orgID, f.projectID, ids["a"], "Salut", "needs_review", "1 second")
			},
			[]string{"fr-FR a -", "fr-FR b ai"},
		},
		"a person typed the same text": {
			func(t *testing.T, f *finishFixture, ids map[string]string) {
				f.change(t, insertTranslation, f.orgID, f.projectID, ids["a"], "Bonjour", "needs_review", "1 second")
			},
			[]string{"fr-FR a -", "fr-FR b ai"},
		},
		"one was approved before the job": {
			func(t *testing.T, f *finishFixture, ids map[string]string) {
				f.change(t, insertTranslation, f.orgID, f.projectID, ids["a"], "Salut", "approved", "-1 hour")
			},
			[]string{"fr-FR a -", "fr-FR b ai"},
		},
		"an old draft is replaced": {
			func(t *testing.T, f *finishFixture, ids map[string]string) {
				f.change(t, insertTranslation, f.orgID, f.projectID, ids["a"], "Hello", "needs_review", "-1 hour")
			},
			[]string{"fr-FR a ai", "fr-FR b ai"},
		},
		// The project leaves such a translation as it is, but the job did the work.
		"an earlier job saved the same text": {
			func(t *testing.T, f *finishFixture, ids map[string]string) {
				earlierJobID := f.jobID + "_earlier"
				f.change(t, `insert into jobs (id, organization_id, kind, input_payload, status) values ($1, $2, 'translation', '{}', 'succeeded')`, earlierJobID, f.orgID)
				f.change(t, `insert into project_translations
                    (organization_id, project_id, translation_key_id, target_locale, text, status, provenance, origin, source_job_id, updated_at)
                    values ($1, $2, $3, 'fr-FR', 'Bonjour', 'needs_review', 'translation_job', 'machine', $4, now() - interval '1 hour')`,
					f.orgID, f.projectID, ids["a"], earlierJobID)
			},
			[]string{"fr-FR a ai", "fr-FR b ai"},
		},
		"one was locked": {
			func(t *testing.T, f *finishFixture, ids map[string]string) {
				f.change(t, `insert into project_cat_segment_locks (organization_id, project_id, target_locale, external_string_id)
                    values ($1, $2, 'fr-FR', $3)`, f.orgID, f.projectID, ids["b"])
			},
			[]string{"fr-FR a ai", "fr-FR b -"},
		},
	} {
		t.Run(name, func(t *testing.T) {
			f := seedFinish(t, allAccepted)
			f.analyse(t)
			tc.meanwhile(t, f, f.projectFile(t, "a", "b"))
			require.False(t, f.message("1"))
			jobStatus, _, _ := f.state(t)
			require.Equal(t, "succeeded", jobStatus)
			require.Equal(t, append(slices.Clone(german), tc.want...), f.reported(t))
		})
	}

	t.Run("hidden in every language", func(t *testing.T) {
		f := seedFinish(t, allAccepted)
		f.analyse(t)
		f.change(t, `update project_translation_keys set is_hidden = true where id = $1`, f.projectFile(t, "a", "b")["b"])
		require.False(t, f.message("1"))
		require.Equal(t, []string{"de-DE a ai", "de-DE b -", "fr-FR a ai", "fr-FR b -"}, f.reported(t))
	})
	t.Run("not in the project file", func(t *testing.T) {
		f := seedFinish(t, allAccepted)
		f.analyse(t)
		f.projectFile(t, "a")
		require.False(t, f.message("1"))
		require.Equal(t, []string{"de-DE a ai", "de-DE b -", "fr-FR a ai", "fr-FR b -"}, f.reported(t))
	})
	t.Run("a file outside the project", func(t *testing.T) {
		f := seedFinish(t, allAccepted)
		f.analyse(t)
		require.False(t, f.message("1"))
		require.Equal(t, append(slices.Clone(german), "fr-FR a ai", "fr-FR b ai"), f.reported(t))
	})
}

// The first delivery saves the strings and dies before it records them. People work on them before
// the second one, which must still count what the job did, once.
func TestFinishCountsItsOwnSavesOnALaterDelivery(t *testing.T) {
	f := seedFinish(t, map[string][][3]string{
		"fr-FR": {{"a", "accepted", "Bonjour"}, {"b", "prefilled", "Au revoir"}},
		"de-DE": {{"a", "accepted", "Hallo"}, {"b", "review", "Tschüss"}},
	})
	ctx := context.Background()
	// The memory's exact match is approved and locked by the job.
	_, err := f.pool.Exec(ctx, `update file_translation_segments set origin = 'memory', approved = true, locked = true
        where job_id = $1 and locale = 'fr-FR' and key = 'b'`, f.jobID)
	require.NoError(t, err)
	f.analyse(t)
	ids := f.projectFile(t, "a", "b")
	f.jobs.failNextComplete = true
	require.True(t, f.message("1"))
	_, err = f.pool.Exec(ctx, `delete from reporting_activity where job_id = $1`, f.jobID)
	require.NoError(t, err)
	// Approved as it is, and rewritten.
	f.change(t, `update project_translations set status = 'approved', updated_at = now() + interval '1 second'
        where translation_key_id = $1 and target_locale = 'fr-FR'`, ids["a"])
	f.change(t, `update project_translations set text = 'Servus', provenance = 'manual', updated_at = now() + interval '1 second'
        where translation_key_id = $1 and target_locale = 'de-DE'`, ids["a"])

	want := []string{"de-DE a -", "de-DE b ai", "fr-FR a ai", "fr-FR b memory"}
	require.False(t, f.message("2"))
	require.Equal(t, want, f.reported(t))
	_, err = f.pool.Exec(ctx, `update file_translation_runs set status = 'finishing' where job_id = $1`, f.jobID)
	require.NoError(t, err)
	require.False(t, f.message("3"))
	require.Equal(t, want, f.reported(t))
	require.Equal(t, 3, f.count(t, `select count(*) from reporting_activity where job_id = $1 and kind = 'completion'`, f.jobID))
}

func TestFinishLeavesSavedTranslationsOutOfItsWork(t *testing.T) {
	f := seedFinish(t, map[string][][3]string{
		"fr-FR": {{"a", "accepted", "Bonjour"}, {"b", "prefilled", "Au revoir"}},
		"de-DE": {{"a", "accepted", "Hallo"}, {"b", "prefilled", "Tschüss"}},
	})
	ctx := context.Background()
	// The project has both. The memory holds the German one too, so it comes from the memory.
	_, err := f.pool.Exec(ctx, `update file_translation_segments
        set origin = case locale when 'de-DE' then 'memory' else 'project' end where job_id = $1 and key = 'b'`, f.jobID)
	require.NoError(t, err)
	ids := f.projectFile(t, "a", "b")
	f.change(t, `insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text, status, provenance, updated_at)
        values ($1, $2, $3, 'fr-FR', 'Au revoir', 'approved', 'manual', now() - interval '1 day'),
               ($1, $2, $3, 'de-DE', 'Tschüss', 'needs_review', 'manual', now() - interval '1 day')`, f.orgID, f.projectID, ids["b"])
	f.analyse(t, "b")
	require.False(t, f.message("1"))
	require.Equal(t, []string{"de-DE a ai", "fr-FR a ai"}, f.reported(t))
	require.Equal(t, 2, f.count(t, `select count(*) from reporting_activity where job_id = $1 and kind = 'completion'`, f.jobID))
}

func TestFinishSaysHowManyStringsAreLeftForPeople(t *testing.T) {
	f := seedFinish(t, map[string][][3]string{
		"fr-FR": {{"a", "accepted", "Bonjour"}, {"b", "held", "Goodbye"}},
		"de-DE": {{"a", "failed", ""}, {"b", "held", "Goodbye"}},
	})
	f.analyse(t)
	require.False(t, f.message("1"))
	event := func(eventType, locale string) (payload map[string]any) {
		t.Helper()
		var raw []byte
		require.NoError(t, f.pool.QueryRow(context.Background(), `select payload from job_events where job_id = $1 and type = $2 and locale = $3`,
			f.jobID, eventType, locale).Scan(&raw))
		require.NoError(t, json.Unmarshal(raw, &payload))
		return payload
	}
	require.Equal(t, 1.0, event("locale_completed", "fr-FR")["heldCount"])
	require.Equal(t, map[string]any{"translatedCount": 0.0, "heldCount": 1.0, "totalCount": 2.0}, event("locale_progress", "de-DE"))
	require.Equal(t, []string{"de-DE a -", "de-DE b -", "fr-FR a ai", "fr-FR b -"}, f.reported(t))
}
