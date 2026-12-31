package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/joblifecycle"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/promptctx"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/memory"
	"github.com/hyperlocalise/hyperlocalise/internal/storedfile"
	"github.com/hyperlocalise/hyperlocalise/internal/synctag"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

// These tests run against a migrated database: set DATABASE_URL to one created for tests, such
// as postgresql://hyperlocalise:hyperlocalise@localhost:5432/hyperlocalise_pipeline.
func integrationPool(t testing.TB) *pgxpool.Pool {
	t.Helper()
	return testenv.NewPool(t)
}

type fixture struct {
	pool      *pgxpool.Pool
	orgID     string
	projectID string
	fileID    string
	memoryID  string
	objects   *memory.Store
	preparer  *preparer
}

type noGuidelines struct{}

func (noGuidelines) RetrieveGuidelines(context.Context, string, promptctx.GuidelineRetrieveRequest) (promptctx.GuidelineRetrieveResult, error) {
	return promptctx.GuidelineRetrieveResult{}, nil
}

func allowAllAutumn(t testing.TB) *autumn.Client {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"allowed":true}`))
	}))
	t.Cleanup(server.Close)
	client, err := autumn.NewClient(autumn.Config{SecretKey: "am_sk_test", BaseURL: server.URL})
	require.NoError(t, err)
	return client
}

// seed makes a project with one memory and a stored JSON source file holding content.
func seed(t testing.TB, pool *pgxpool.Pool, content string) fixture {
	t.Helper()
	ctx := context.Background()
	f := fixture{pool: pool, objects: memory.New()}
	require.NoError(t, pool.QueryRow(ctx, `insert into organizations (workos_organization_id, name) values ('wos_'||gen_random_uuid(), 'Prepare test') returning id::text`).Scan(&f.orgID))
	f.projectID = "proj_" + strings.ReplaceAll(uuid.NewString(), "-", "")[:12]
	f.fileID = "file_" + uuid.NewString()
	mustExec(t, pool, `insert into projects (id, organization_id, name, source_locale, translation_context) values ($1, $2, 'Shop', 'en-US', 'An online shop')`, f.projectID, f.orgID)
	require.NoError(t, pool.QueryRow(ctx, `insert into memories (organization_id, name) values ($1, 'Project memory') returning id::text`, f.orgID).Scan(&f.memoryID))
	mustExec(t, pool, `insert into project_memories (organization_id, project_id, memory_id, priority, writable) values ($1, $2, $3, 0, true)`, f.orgID, f.projectID, f.memoryID)
	key := "files/" + f.fileID
	_, err := f.objects.Put(ctx, objectstore.PutInput{Key: key, Body: bytes.NewReader([]byte(content)), Size: int64(len(content)), ContentType: "application/json"})
	require.NoError(t, err)
	mustExec(t, pool, `insert into stored_files (id, organization_id, project_id, role, source_kind, storage_provider, storage_key, storage_url, filename, content_type, byte_size, sha256)
values ($1, $2, $3, 'source', 'chat_upload', 'primary', $4, $4, 'messages.json', 'application/json', $5, 'deadbeef')`, f.fileID, f.orgID, f.projectID, key, len(content))
	registry, err := objectstore.NewRegistry("primary", map[string]objectstore.Store{"primary": f.objects})
	require.NoError(t, err)
	client := allowAllAutumn(t)
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	f.preparer = &preparer{
		pool:        pool,
		store:       &postgresStore{pool: pool},
		lifecycle:   &joblifecycle.Store{Pool: pool, Autumn: client, Logger: logger},
		autumn:      client,
		files:       &storedfile.Service{DB: pool, Objects: registry},
		guidelines:  noGuidelines{},
		model:       defaultModel,
		matchBudget: time.Minute,
		logger:      logger,
		now:         time.Now,
	}
	t.Cleanup(func() {
		bg := context.Background()
		_, _ = pool.Exec(bg, `delete from jobs where organization_id = $1::uuid`, f.orgID)
		_, _ = pool.Exec(bg, `delete from stored_files where organization_id = $1::uuid`, f.orgID)
		_, _ = pool.Exec(bg, `select set_config('sync.actor_kind', 'system', false)`)
		_, _ = pool.Exec(bg, `delete from organizations where id = $1::uuid`, f.orgID)
	})
	return f
}

func mustExec(t testing.TB, pool *pgxpool.Pool, sql string, args ...any) {
	t.Helper()
	_, err := pool.Exec(context.Background(), sql, args...)
	require.NoError(t, err, sql)
}

// job adds a queued file job for fr-FR and de-DE with the given extra input.
func (f fixture) job(t testing.TB, extra map[string]any) string {
	t.Helper()
	jobID := "job_" + uuid.NewString()
	input := map[string]any{
		"sourceFileId": f.fileID, "fileFormat": "json", "sourceLocale": "en-US", "targetLocales": []string{"fr-FR", "de-DE"},
		"metadata": map[string]string{"instructions": "Be brief", "context": "Checkout"},
	}
	for key, value := range extra {
		input[key] = value
	}
	payload, err := json.Marshal(input)
	require.NoError(t, err)
	mustExec(t, f.pool, `insert into jobs (id, organization_id, project_id, kind, status, input_payload) values ($1, $2::uuid, $3, 'translation', 'queued', $4::jsonb)`,
		jobID, f.orgID, f.projectID, string(payload))
	mustExec(t, f.pool, `insert into translation_job_details (job_id, type) values ($1, 'file')`, jobID)
	return jobID
}

// projectFile makes the job's file a file of the project and returns its ID.
func (f fixture) projectFile(t testing.TB, placeholderPatterns string) string {
	t.Helper()
	var fileID string
	require.NoError(t, f.pool.QueryRow(context.Background(), `
insert into repository_source_files (organization_id, project_id, source_path, branch_name, placeholder_patterns)
values ($1, $2, 'messages.json', 'main', $3::jsonb) returning id::text`, f.orgID, f.projectID, placeholderPatterns).Scan(&fileID))
	mustExec(t, f.pool, `
insert into repository_source_file_versions (organization_id, project_id, repository_source_file_id, stored_file_id, source_path)
values ($1, $2, $3, $4, 'messages.json')`, f.orgID, f.projectID, fileID, f.fileID)
	return fileID
}

func (f fixture) addMemory(t *testing.T, source, target string) {
	t.Helper()
	mustExec(t, f.pool, `
insert into memory_entries (memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text, metadata)
values ($1, 'en-US', 'fr-FR', $2, $3, $4, '{}'::jsonb)`, f.memoryID, source, memoryinterchange.NormalizeSourceText(source), target)
}

func count(t *testing.T, pool *pgxpool.Pool, sql string, args ...any) int {
	t.Helper()
	var n int
	require.NoError(t, pool.QueryRow(context.Background(), sql, args...).Scan(&n), sql)
	return n
}

// sourceFile is 45 strings: greeting, farewell and item00..item42.
func sourceFile() string {
	var b strings.Builder
	b.WriteString(`{"greeting": "Hello", "farewell": "Goodbye", "blank": "  "`)
	for i := range 43 {
		fmt.Fprintf(&b, `, "item%02d": "Item number %d"`, i, i)
	}
	b.WriteString("}")
	return b.String()
}

func TestPrepareClaimsWritesSegmentsAndPlansChunks(t *testing.T) {
	pool := integrationPool(t)
	ctx := context.Background()
	f := seed(t, pool, sourceFile())
	f.addMemory(t, "Hello", "Bonjour")
	jobID := f.job(t, nil)
	runID := "ftp_" + uuid.NewString()

	outcome, err := f.preparer.Prepare(ctx, pipeline.PrepareMessage{Version: 1, JobID: jobID, RunID: runID, Metered: true}, false)
	require.NoError(t, err)
	require.Equal(t, outcomePrepared, outcome.Status, outcome.Reason)
	require.Equal(t, f.orgID, outcome.OrganizationID)
	require.Equal(t, 45, outcome.StringCount)
	// fr-FR: 44 pending (Hello reused) → 2 chunks; de-DE: 45 pending → 2 chunks.
	require.Len(t, outcome.ChunkIDs, 4)
	require.False(t, outcome.FinishRequested)

	var jobStatus, jobRunID string
	require.NoError(t, pool.QueryRow(ctx, `select status::text, workflow_run_id from jobs where id = $1`, jobID).Scan(&jobStatus, &jobRunID))
	require.Equal(t, "running", jobStatus)
	require.Equal(t, runID, jobRunID)

	var status, model, extension string
	var stringCount, localeCount, chunksTotal, step int
	var strict bool
	var planRaw, reportedRaw []byte
	require.NoError(t, pool.QueryRow(ctx, `
select status, model, source_extension, string_count, locale_count, chunks_total, progress_step, strict_terminology, plan, progress_reported
from file_translation_runs where job_id = $1 and workflow_run_id = $2`, jobID, runID).Scan(
		&status, &model, &extension, &stringCount, &localeCount, &chunksTotal, &step, &strict, &planRaw, &reportedRaw))
	require.Equal(t, pipeline.RunTranslating, status)
	require.Equal(t, defaultModel, model)
	require.Equal(t, ".json", extension)
	require.Equal(t, 45, stringCount)
	require.Equal(t, 2, localeCount)
	require.Equal(t, 4, chunksTotal)
	require.Equal(t, 1, step)
	var plan pipeline.RunPlan
	require.NoError(t, json.Unmarshal(planRaw, &plan))
	require.True(t, plan.Metered)
	require.Equal(t, f.projectID, plan.ProjectID)
	require.Equal(t, f.fileID, plan.SourceFileID)
	require.Equal(t, "messages.json", plan.SourceFilename)
	require.Equal(t, []string{"fr-FR", "de-DE"}, plan.TargetLocales)
	require.Equal(t, []string{f.memoryID}, plan.MemoryIDs)
	require.Equal(t, "Be brief", plan.Metadata["instructions"])
	require.JSONEq(t, `{"fr-FR": 1}`, string(reportedRaw))

	// Strings in the order the web app read them, blank ones dropped.
	var firstKeys []string
	rows, err := pool.Query(ctx, `select key from file_translation_strings where job_id = $1 order by ordinal limit 3`, jobID)
	require.NoError(t, err)
	for rows.Next() {
		var key string
		require.NoError(t, rows.Scan(&key))
		firstKeys = append(firstKeys, key)
	}
	require.Equal(t, []string{"farewell", "greeting", "item00"}, firstKeys)

	var segmentStatus, origin, text string
	var score *int
	require.NoError(t, pool.QueryRow(ctx, `select status, origin, text, tm_score from file_translation_segments where job_id = $1 and locale = 'fr-FR' and key = 'greeting'`, jobID).
		Scan(&segmentStatus, &origin, &text, &score))
	require.Equal(t, segmentPrefilled, segmentStatus)
	require.Equal(t, "memory", origin)
	require.Equal(t, "Bonjour", text)
	require.NotNil(t, score)
	require.Equal(t, 100, *score)
	require.Equal(t, 89, count(t, pool, `select count(*) from file_translation_segments where job_id = $1 and status = 'pending' and chunk_id is not null`, jobID))
	require.Equal(t, 0, count(t, pool, `select count(*) from file_translation_segments where job_id = $1 and status = 'pending' and chunk_id is null`, jobID))

	// Every chunk's prompt input reads back as the chunk Lambda reads it.
	var promptRaw []byte
	var locale string
	var segmentCount int
	require.NoError(t, pool.QueryRow(ctx, `select locale, segment_count, prompt_input from file_translation_chunks where id = $1::uuid`, outcome.ChunkIDs[0]).Scan(&locale, &segmentCount, &promptRaw))
	var prompt promptctx.ChunkPrompt
	require.NoError(t, json.Unmarshal(promptRaw, &prompt))
	require.Equal(t, locale, prompt.Locale)
	require.Len(t, prompt.SourceTexts, segmentCount)
	require.Equal(t, chunkSize, segmentCount)
	require.Equal(t, "Shop", prompt.Context.ProjectName)
	require.Equal(t, "An online shop", prompt.Context.ProjectTranslationContext)
	require.Equal(t, "Checkout", prompt.Context.JobContext)
	require.Equal(t, "Be brief", prompt.Instructions)
	require.Contains(t, promptctx.BuildChunkPrompt(prompt), "User style instructions: Be brief")

	for _, eventType := range []string{"job_started", "context_ready", "strings_extracted", "translations_reused", "locale_progress"} {
		require.Equal(t, 1, count(t, pool, `select count(*) from job_events where job_id = $1 and workflow_run_id = $2 and type = $3`, jobID, runID, eventType), eventType)
	}
	require.Equal(t, 5, count(t, pool, `select count(*) from job_events where job_id = $1 and type = 'guideline_context'`, jobID))

	require.NoError(t, f.preparer.MarkChunksSent(ctx, outcome.ChunkIDs))
	require.Equal(t, 0, count(t, pool, `select count(*) from file_translation_chunks where job_id = $1 and sent_at is null`, jobID))
}

func TestPrepareRunsOnlyTheLanguagesOfARetry(t *testing.T) {
	pool := integrationPool(t)
	ctx := context.Background()
	f := seed(t, pool, sourceFile())
	jobID := f.job(t, nil)
	runID := "ftp_" + uuid.NewString()

	outcome, err := f.preparer.Prepare(ctx, pipeline.PrepareMessage{Version: 1, JobID: jobID, RunID: runID, TargetLocales: []string{"de-DE"}}, false)
	require.NoError(t, err)
	require.Equal(t, outcomePrepared, outcome.Status, outcome.Reason)
	var planRaw []byte
	require.NoError(t, pool.QueryRow(ctx, `select plan from file_translation_runs where job_id = $1`, jobID).Scan(&planRaw))
	var plan pipeline.RunPlan
	require.NoError(t, json.Unmarshal(planRaw, &plan))
	require.Equal(t, []string{"de-DE"}, plan.TargetLocales)
	require.Equal(t, 0, count(t, pool, `select count(*) from file_translation_segments where job_id = $1 and locale = 'fr-FR'`, jobID))
	require.Equal(t, 1, count(t, pool, `select count(*) from job_events where job_id = $1 and type = 'job_started'
        and payload->'targetLocales' = '["de-DE"]'::jsonb`, jobID))
}

func TestPrepareRedeliveryChangesNothingTwice(t *testing.T) {
	pool := integrationPool(t)
	ctx := context.Background()
	f := seed(t, pool, sourceFile())
	jobID := f.job(t, nil)
	message := pipeline.PrepareMessage{Version: 1, JobID: jobID, RunID: "ftp_" + uuid.NewString()}

	first, err := f.preparer.Prepare(ctx, message, false)
	require.NoError(t, err)
	require.Equal(t, outcomePrepared, first.Status)

	// A redelivery after the plan committed leaves it alone.
	again, err := f.preparer.Prepare(ctx, message, false)
	require.NoError(t, err)
	require.Equal(t, outcomeSkipped, again.Status)
	require.Equal(t, "run_started", again.Reason)
	require.Equal(t, len(first.ChunkIDs), count(t, pool, `select count(*) from file_translation_chunks where job_id = $1`, jobID))

	// A redelivery while still preparing (the first delivery died before its commit) starts
	// over and ends with the same rows and one copy of each event.
	mustExec(t, pool, `update file_translation_runs set status = 'preparing' where job_id = $1`, jobID)
	restarted, err := f.preparer.Prepare(ctx, message, false)
	require.NoError(t, err)
	require.Equal(t, outcomePrepared, restarted.Status)
	require.Len(t, restarted.ChunkIDs, len(first.ChunkIDs))
	require.Equal(t, len(first.ChunkIDs), count(t, pool, `select count(*) from file_translation_chunks where job_id = $1`, jobID))
	require.Equal(t, 90, count(t, pool, `select count(*) from file_translation_segments where job_id = $1`, jobID))
	require.Equal(t, 45, count(t, pool, `select count(*) from file_translation_strings where job_id = $1`, jobID))
	require.Equal(t, 1, count(t, pool, `select count(*) from job_events where job_id = $1 and type = 'job_started'`, jobID))
	require.Equal(t, 1, count(t, pool, `select count(*) from file_translation_runs where job_id = $1`, jobID))
}

func TestPrepareSkipsAStaleRun(t *testing.T) {
	pool := integrationPool(t)
	ctx := context.Background()
	f := seed(t, pool, sourceFile())
	jobID := f.job(t, nil)
	current := "ftp_" + uuid.NewString()
	mustExec(t, pool, `update jobs set workflow_run_id = $2 where id = $1`, jobID, current)

	outcome, err := f.preparer.Prepare(ctx, pipeline.PrepareMessage{Version: 1, JobID: jobID, RunID: "ftp_old"}, false)
	require.NoError(t, err)
	require.Equal(t, outcomeSkipped, outcome.Status)
	require.Equal(t, 0, count(t, pool, `select count(*) from file_translation_runs where job_id = $1`, jobID))

	// A row an older run of the job left is replaced by the current run's.
	mustExec(t, pool, `insert into file_translation_runs (job_id, organization_id, workflow_run_id, status, model, source_locale, source_extension)
values ($1, $2::uuid, 'ftp_old', 'translating', 'm', 'en-US', '.json')`, jobID, f.orgID)
	outcome, err = f.preparer.Prepare(ctx, pipeline.PrepareMessage{Version: 1, JobID: jobID, RunID: current}, false)
	require.NoError(t, err)
	require.Equal(t, outcomePrepared, outcome.Status)
	var runID string
	require.NoError(t, pool.QueryRow(ctx, `select workflow_run_id from file_translation_runs where job_id = $1`, jobID).Scan(&runID))
	require.Equal(t, current, runID)
}

func TestPrepareWithNothingForTheModelRequestsFinish(t *testing.T) {
	pool := integrationPool(t)
	ctx := context.Background()
	f := seed(t, pool, sourceFile())
	// AI fill off: every string is held for people, so no chunk is planned.
	jobID := f.job(t, map[string]any{"pretranslation": map[string]any{"aiFill": false}})
	runID := "ftp_" + uuid.NewString()

	outcome, err := f.preparer.Prepare(ctx, pipeline.PrepareMessage{Version: 1, JobID: jobID, RunID: runID}, false)
	require.NoError(t, err)
	require.Equal(t, outcomePrepared, outcome.Status)
	require.Empty(t, outcome.ChunkIDs)
	require.True(t, outcome.FinishRequested)
	var status string
	var finishRequested bool
	require.NoError(t, pool.QueryRow(ctx, `select status, finish_requested_at is not null from file_translation_runs where job_id = $1`, jobID).Scan(&status, &finishRequested))
	require.Equal(t, pipeline.RunFinishing, status)
	require.True(t, finishRequested)
	require.Equal(t, 90, count(t, pool, `select count(*) from file_translation_segments where job_id = $1 and status = 'held'`, jobID))
	require.Equal(t, 2, count(t, pool, `select count(*) from job_events where job_id = $1 and type = 'locale_progress'
        and payload = '{"translatedCount": 0, "heldCount": 45, "totalCount": 45}'`, jobID))
	require.Equal(t, 90, count(t, pool, `select count(*) from reporting_analyses where job_id = $1 and is_current`, jobID), "people still have them to do")
}

// Strings the project already has translated are not work for the job, whether the memory holds the
// same text or not: they get no segment, and Reports does not record them.
func TestPreparePlansOnlyTheUntranslatedStrings(t *testing.T) {
	pool := integrationPool(t)
	ctx := context.Background()
	f := seed(t, pool, `{"broken": "Pay now", "drafted": "Save the file", "hidden": "Secret", "memory": "Hello", "new": "Goodbye", "same": "Thanks", "saved": "Welcome", "term": "Open the basket"}`)
	f.addMemory(t, "Hello", "Bonjour")
	f.addMemory(t, "Thanks", "Merci")
	fileID := f.projectFile(t, `["now"]`)
	mustExec(t, pool, `
insert into project_translation_keys (organization_id, project_id, repository_source_file_id, key, source_text, normalized_source_text, is_hidden)
select $1, $2, $3, k.key, k.source, k.source, k.key = 'hidden'
from (values ('broken', 'Pay now'), ('drafted', 'Save the file'), ('hidden', 'Secret'), ('memory', 'Hello'), ('new', 'Goodbye'),
    ('same', 'Thanks'), ('saved', 'Welcome'), ('term', 'Open the basket')) as k(key, source)`, f.orgID, f.projectID, fileID)
	require.NoError(t, synctag.InTx(ctx, pool, synctag.Tags{ActorKind: synctag.System}, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `
insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text, status, provenance)
select $1, $2, k.id, 'fr-FR', v.text, 'needs_review', 'manual'
from (values ('broken', 'Payer'), ('drafted', 'Save the file'), ('same', 'Merci'), ('saved', 'Bienvenue')) as v(key, text)
join project_translation_keys k on k.project_id = $2 and k.key = v.key`, f.orgID, f.projectID)
		return err
	}))
	jobID := f.job(t, map[string]any{"targetLocales": []string{"fr-FR"}})
	outcome, err := f.preparer.Prepare(ctx, pipeline.PrepareMessage{Version: 1, JobID: jobID, RunID: "ftp_" + uuid.NewString()}, false)
	require.NoError(t, err)
	require.Equal(t, outcomePrepared, outcome.Status, outcome.Reason)

	var recorded string
	require.NoError(t, pool.QueryRow(ctx, `select string_agg(segment_id, ' ' order by segment_id) from reporting_analyses where job_id = $1 and is_current`, jobID).Scan(&recorded))
	require.Equal(t, "broken drafted memory new term", recorded)
	require.Equal(t, 1, count(t, pool, `select count(*) from job_events where job_id = $1 and type = 'translations_reused'
        and payload = '{"reusedCount": 4, "totalCount": 8}'`, jobID))
	var segments string
	require.NoError(t, pool.QueryRow(ctx, `select string_agg(key || ':' || status, ' ' order by key) from file_translation_segments where job_id = $1`, jobID).Scan(&segments))
	require.Equal(t, "broken:pending drafted:pending memory:prefilled new:pending term:pending", segments)
	require.Equal(t, 8, count(t, pool, `select count(*) from file_translation_strings where job_id = $1`, jobID), "the file is made of all of them")
	require.Equal(t, 1, count(t, pool, `select count(*) from job_events where job_id = $1 and type = 'locale_progress'
        and payload = '{"translatedCount": 4, "totalCount": 8}'`, jobID))
	require.Equal(t, 3, outcome.KeptCount)
	require.Equal(t, 4, outcome.PendingCount)
	require.Len(t, outcome.ChunkIDs, 1)
}

func TestPrepareOfATranslatedFileAsksForItsFinish(t *testing.T) {
	pool := integrationPool(t)
	f := seed(t, pool, `{"greeting": "Hello"}`)
	// The memory has other words, which changes nothing: the string is translated.
	f.addMemory(t, "Hello", "Bonjour")
	fileID := f.projectFile(t, `[]`)
	mustExec(t, pool, `
insert into project_translation_keys (organization_id, project_id, repository_source_file_id, key, source_text, normalized_source_text)
values ($1, $2, $3, 'greeting', 'Hello', 'hello')`, f.orgID, f.projectID, fileID)
	require.NoError(t, synctag.InTx(t.Context(), pool, synctag.Tags{ActorKind: synctag.System}, func(tx pgx.Tx) error {
		_, err := tx.Exec(t.Context(), `
insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text, status, provenance)
select $1, $2, id, 'fr-FR', 'Salut', 'needs_review', 'manual' from project_translation_keys where project_id = $2`, f.orgID, f.projectID)
		return err
	}))
	jobID := f.job(t, map[string]any{"targetLocales": []string{"fr-FR"}, "pretranslation": map[string]any{"confirmExactMatches": true}})
	outcome, err := f.preparer.Prepare(t.Context(), pipeline.PrepareMessage{Version: 1, JobID: jobID, RunID: "ftp_" + uuid.NewString()}, false)
	require.NoError(t, err)
	require.Equal(t, outcomePrepared, outcome.Status, outcome.Reason)
	require.True(t, outcome.FinishRequested)
	require.Empty(t, outcome.ChunkIDs)
	require.Zero(t, count(t, pool, `select count(*) from file_translation_segments where job_id = $1`, jobID))
}

func TestPrepareFailsAJobWhoseSourceFileIsMissing(t *testing.T) {
	pool := integrationPool(t)
	ctx := context.Background()
	f := seed(t, pool, sourceFile())
	jobID := f.job(t, map[string]any{"sourceFileId": "file_missing"})
	runID := "ftp_" + uuid.NewString()

	outcome, err := f.preparer.Prepare(ctx, pipeline.PrepareMessage{Version: 1, JobID: jobID, RunID: runID}, false)
	require.NoError(t, err)
	require.Equal(t, outcomeFailed, outcome.Status)
	require.Equal(t, joblifecycle.CodeSourceFileNotFound, outcome.Reason)
	var jobStatus, runStatus string
	require.NoError(t, pool.QueryRow(ctx, `select j.status::text, r.status from jobs j join file_translation_runs r on r.job_id = j.id where j.id = $1`, jobID).Scan(&jobStatus, &runStatus))
	require.Equal(t, "failed", jobStatus)
	require.Equal(t, pipeline.RunFailed, runStatus)
	require.Equal(t, 1, count(t, pool, `select count(*) from job_events where job_id = $1 and type = 'job_failed'`, jobID))
}

func TestFailRunFailsThePreparingJob(t *testing.T) {
	pool := integrationPool(t)
	ctx := context.Background()
	f := seed(t, pool, sourceFile())
	jobID := f.job(t, nil)
	message := pipeline.PrepareMessage{Version: 1, JobID: jobID, RunID: "ftp_" + uuid.NewString()}
	claim, err := f.preparer.lifecycle.Claim(ctx, joblifecycle.ClaimInput{JobID: jobID, ProjectID: f.projectID, RunID: message.RunID})
	require.NoError(t, err)
	require.True(t, claim.Claimed)
	require.NoError(t, f.preparer.store.startRun(ctx, runStart{JobID: jobID, OrganizationID: f.orgID, RunID: message.RunID, Model: defaultModel, SourceLocale: "en-US"}))

	require.NoError(t, f.preparer.FailRun(ctx, message, codePrepareFailed, messagePrepareFail))
	var outcomeRaw []byte
	var runStatus string
	require.NoError(t, pool.QueryRow(ctx, `select j.outcome_payload, r.status from jobs j join file_translation_runs r on r.job_id = j.id where j.id = $1`, jobID).Scan(&outcomeRaw, &runStatus))
	require.Contains(t, string(outcomeRaw), codePrepareFailed)
	require.Equal(t, pipeline.RunFailed, runStatus)
}

// Branches share stored files, so a moved file has a different path on each branch.
func TestRepositorySourceFileFollowsTheJobsBranch(t *testing.T) {
	pool := integrationPool(t)
	ctx := context.Background()
	f := seed(t, pool, `{"greeting": "Hello"}`)
	store := &postgresStore{pool: pool}
	fileIDs := map[string]string{}
	for _, file := range []struct{ branch, path, patterns string }{
		{"main", "messages.json", `["main"]`},
		{"release", "checkout/messages.json", `["release"]`},
	} {
		var id string
		require.NoError(t, pool.QueryRow(ctx, `
insert into repository_source_files (organization_id, project_id, source_path, branch_name, placeholder_patterns)
values ($1, $2, $3, $4, $5::jsonb) returning id::text`, f.orgID, f.projectID, file.path, file.branch, file.patterns).Scan(&id))
		mustExec(t, pool, `
insert into repository_source_file_versions (organization_id, project_id, repository_source_file_id, stored_file_id, source_path)
values ($1, $2, $3, $4, $5)`, f.orgID, f.projectID, id, f.fileID, file.path)
		fileIDs[file.branch] = id
	}

	for _, tc := range []struct{ branch, wantFile, wantPath string }{
		{"", "main", "messages.json"},
		{"main", "main", "messages.json"},
		{"release", "release", "checkout/messages.json"},
	} {
		id, path, err := store.repositorySourceFile(ctx, f.orgID, f.fileID, tc.branch)
		require.NoError(t, err)
		require.Equal(t, fileIDs[tc.wantFile], id, "branch %q", tc.branch)
		require.Equal(t, tc.wantPath, path, "branch %q", tc.branch)
		patterns, err := store.placeholderPatterns(ctx, f.orgID, f.fileID, tc.branch)
		require.NoError(t, err)
		require.Equal(t, []string{tc.wantFile}, patterns, "branch %q", tc.branch)
	}

	id, path, err := store.repositorySourceFile(ctx, f.orgID, f.fileID, "gone")
	require.NoError(t, err)
	require.Empty(t, id)
	require.Empty(t, path, "a branch job never falls back to main")
}

func TestPrepareKeepsTheModelOfEachLanguage(t *testing.T) {
	pool := integrationPool(t)
	ctx := context.Background()
	f := seed(t, pool, sourceFile())
	jobID := f.job(t, nil)
	const sonnet = "anthropic/claude-sonnet-4.6"

	outcome, err := f.preparer.Prepare(ctx, pipeline.PrepareMessage{
		Version: 1, JobID: jobID, RunID: "ftp_" + uuid.NewString(), LocaleModels: map[string]string{"de-DE": sonnet},
	}, false)
	require.NoError(t, err)
	require.Equal(t, outcomePrepared, outcome.Status, outcome.Reason)

	var planRaw, provenanceRaw []byte
	require.NoError(t, pool.QueryRow(ctx, `select r.plan, j.generation_provenance from file_translation_runs r join jobs j on j.id = r.job_id where j.id = $1`, jobID).
		Scan(&planRaw, &provenanceRaw))
	var plan pipeline.RunPlan
	require.NoError(t, json.Unmarshal(planRaw, &plan))
	require.Equal(t, sonnet, plan.ModelFor("de-DE", defaultModel))
	require.Equal(t, defaultModel, plan.ModelFor("fr-FR", defaultModel))
	var provenance joblifecycle.GenerationProvenance
	require.NoError(t, json.Unmarshal(provenanceRaw, &provenance))
	require.Equal(t, "gpt-6-luna", provenance.Model.Model)
	require.Len(t, provenance.LanguageModels, 2)
	require.Equal(t, []string{"de-DE"}, provenance.LanguageModels[1].Locales)
	require.Equal(t, "claude-sonnet-4.6", provenance.LanguageModels[1].Model)
}
