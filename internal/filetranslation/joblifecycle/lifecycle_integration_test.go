package joblifecycle

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/hyperlocalise/hyperlocalise/internal/nativejob"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/memory"
	"github.com/hyperlocalise/hyperlocalise/internal/storedfile"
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

type fixture struct {
	pool      *pgxpool.Pool
	orgID     string
	userID    string
	projectID string
	fileID    string
}

func seed(t *testing.T, pool *pgxpool.Pool) fixture {
	t.Helper()
	ctx := context.Background()
	f := fixture{pool: pool, orgID: uuid.NewString(), userID: uuid.NewString(), projectID: "proj_" + uuid.NewString(), fileID: "file_" + uuid.NewString()}
	exec := func(sql string, args ...any) {
		t.Helper()
		_, err := pool.Exec(ctx, sql, args...)
		require.NoError(t, err, sql)
	}
	exec(`insert into users (id, workos_user_id, email) values ($1, $2, $3)`, f.userID, "wos_user_"+f.userID, f.userID+"@example.com")
	exec(`insert into organizations (id, workos_organization_id, name, slug, lifecycle_status) values ($1, $2, 'Lifecycle test', $3, 'active')`,
		f.orgID, "wos_org_"+f.orgID, "lifecycle-"+f.orgID[:8])
	exec(`insert into projects (id, organization_id, created_by_user_id, name, identifier, source, source_locale, target_locales)
        values ($1, $2, $3, 'Lifecycle', $4, 'native', 'en-US', '["fr-FR","de-DE"]'::jsonb)`,
		f.projectID, f.orgID, f.userID, "LC"+strings.ToUpper(f.orgID[:6]))
	exec(`insert into stored_files (id, organization_id, project_id, created_by_user_id, role, source_kind, storage_provider,
            storage_key, storage_url, filename, content_type, byte_size, sha256)
        values ($1, $2, $3, $4, 'source', 'chat_upload', 'primary', $1, $1, 'messages.json', 'application/json', 2, 'deadbeef')`,
		f.fileID, f.orgID, f.projectID, f.userID)
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = pool.Exec(ctx, `delete from usage_events where organization_id = $1`, f.orgID)
		_, _ = pool.Exec(ctx, `delete from jobs where organization_id = $1`, f.orgID)
		_, _ = pool.Exec(ctx, `delete from stored_files where organization_id = $1`, f.orgID)
		_, _ = pool.Exec(ctx, `delete from projects where organization_id = $1`, f.orgID)
		_, _ = pool.Exec(ctx, `delete from organizations where id = $1`, f.orgID)
		_, _ = pool.Exec(ctx, `delete from users where id = $1`, f.userID)
	})
	return f
}

// seedJob writes a queued file job with its reserved usage, as createFileTranslationJob does.
func (f fixture) seedJob(t *testing.T, metadata map[string]string) string {
	t.Helper()
	ctx := context.Background()
	jobID := "job_" + uuid.NewString()
	payload, err := json.Marshal(map[string]any{
		"sourceFileId": f.fileID, "fileFormat": "json", "sourceLocale": "en-US", "targetLocales": []string{"fr-FR", "de-DE"},
		"metadata": metadata,
	})
	require.NoError(t, err)
	_, err = f.pool.Exec(ctx, `insert into jobs (id, organization_id, project_id, created_by_user_id, assignee_type, kind, status, input_payload)
        values ($1, $2, $3, $4, 'agent', 'translation', 'queued', $5::jsonb)`, jobID, f.orgID, f.projectID, f.userID, string(payload))
	require.NoError(t, err)
	_, err = f.pool.Exec(ctx, `insert into translation_job_details (job_id, type) values ($1, 'file')`, jobID)
	require.NoError(t, err)
	_, err = f.pool.Exec(ctx, `insert into usage_events (organization_id, feature_id, operation_key, source, job_id, quantity)
        values ($1, 'translation_jobs', $2, 'translation_job_create', $3, 1)`, f.orgID, "job:"+jobID+":translation_jobs", jobID)
	require.NoError(t, err)
	return jobID
}

// fakeAutumn allows every check. Tokens cost $0.40, but the balance only covers $0.25.
const tokenChargePath = "/v1/balances.track_tokens"

type fakeAutumn struct {
	mu    sync.Mutex
	paths []string
	// failTokens is how many token charges to refuse before taking them.
	failTokens int
}

func (a *fakeAutumn) count(path string) int {
	a.mu.Lock()
	defer a.mu.Unlock()
	count := 0
	for _, called := range a.paths {
		if called == path {
			count++
		}
	}
	return count
}

func (a *fakeAutumn) client(t *testing.T) *autumn.Client {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		a.mu.Lock()
		a.paths = append(a.paths, r.URL.Path)
		refuse := r.URL.Path == tokenChargePath && a.failTokens > 0
		if refuse {
			a.failTokens--
		}
		a.mu.Unlock()
		if refuse {
			w.WriteHeader(http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/v1/balances.check":
			_, _ = w.Write([]byte(`{"allowed":true}`))
		case tokenChargePath:
			_, _ = w.Write([]byte(`{"value":0.4,"balance":{"remaining":0},"deductions":[{"feature_id":"ai_tokens","value":0.25}]}`))
		default:
			_, _ = w.Write([]byte(`{}`))
		}
	}))
	t.Cleanup(server.Close)
	client, err := autumn.NewClient(autumn.Config{SecretKey: "am_sk_test", BaseURL: server.URL})
	require.NoError(t, err)
	return client
}

func TestJobLifecycle(t *testing.T) {
	pool := integrationPool(t)
	f := seed(t, pool)
	ctx := context.Background()
	fake := &fakeAutumn{}
	store := &Store{Pool: pool, Autumn: fake.client(t)}
	jobID := f.seedJob(t, map[string]string{"title": "messages"})
	runID := "wrun_" + uuid.NewString()

	claim, err := store.Claim(ctx, ClaimInput{JobID: jobID, ProjectID: f.projectID, RunID: runID, KnowledgeMemoryEnabled: true})
	require.NoError(t, err)
	require.True(t, claim.Claimed)
	require.Equal(t, "file", claim.Job.Type)
	require.Equal(t, f.orgID, claim.Job.OrganizationID)
	require.True(t, claim.Job.KnowledgeMemoryEnabled)

	var claimedVersion int
	require.NoError(t, pool.QueryRow(ctx, `select version from jobs where id = $1`, jobID).Scan(&claimedVersion))
	require.Equal(t, 3, claimedVersion, "attaching the run and claiming each advance the version")
	staleWrite, err := pool.Exec(ctx, `update jobs set version = version + 1, status = 'failed' where id = $1 and version = 1`, jobID)
	require.NoError(t, err)
	require.Zero(t, staleWrite.RowsAffected(), "a pre-claim snapshot must not overwrite the worker")

	again, err := store.Claim(ctx, ClaimInput{JobID: jobID, ProjectID: f.projectID, RunID: runID})
	require.NoError(t, err)
	require.True(t, again.Claimed, "a retry of the same run claims again")
	var retriedVersion int
	require.NoError(t, pool.QueryRow(ctx, `select version from jobs where id = $1`, jobID).Scan(&retriedVersion))
	require.Equal(t, claimedVersion+1, retriedVersion)
	other, err := store.Claim(ctx, ClaimInput{JobID: jobID, ProjectID: f.projectID, RunID: "wrun_other"})
	require.NoError(t, err)
	require.False(t, other.Claimed)
	require.Equal(t, "running", other.Skipped.Status)

	var changes int
	require.NoError(t, pool.QueryRow(ctx, `select count(*) from job_change_events
        where job_id = $1 and type = 'job.status_changed' and from_status = 'queued' and to_status = 'running'`, jobID).Scan(&changes))
	require.Equal(t, 1, changes)

	cancelled, err := IsCancelled(ctx, pool, jobID)
	require.NoError(t, err)
	require.False(t, cancelled)
	owns, err := StillOwns(ctx, pool, jobID, runID)
	require.NoError(t, err)
	require.True(t, owns)

	require.NoError(t, store.RecordEvents(ctx, RecordEventsInput{JobID: jobID, WorkflowRunID: runID, Events: []Event{
		{Type: EventJobStarted, Payload: map[string]any{"targetLocales": []string{"fr-FR", "de-DE"}}},
		{Type: EventLocaleProgress, Locale: "fr-FR", Payload: map[string]any{"translatedCount": 1, "totalCount": 2}},
	}}))
	require.NoError(t, store.RecordEvents(ctx, RecordEventsInput{JobID: jobID, WorkflowRunID: "wrun_stale", Events: []Event{{Type: EventJobStarted}}}))
	var events int
	var locale *string
	require.NoError(t, pool.QueryRow(ctx, `select count(*), max(locale) from job_events where job_id = $1`, jobID).Scan(&events, &locale))
	require.Equal(t, 2, events, "the stale run's event is dropped")
	require.Equal(t, "fr-FR", *locale)

	provenance, err := store.RecordGenerationProvenance(ctx, jobID, GenerationProvenance{
		Model:      &GenerationModel{Provider: "openai", Model: "gpt-6-luna", CredentialSource: CredentialSourceGateway},
		Glossaries: GlossaryUses([]GlossaryTermRef{{GlossaryID: "g1", GlossaryName: "Brand"}, {GlossaryID: "g1", GlossaryName: "Brand"}}),
	})
	require.NoError(t, err)
	require.Equal(t, &GenerationTrigger{Kind: "user", UserID: f.userID}, provenance.Trigger)
	require.Equal(t, 2, provenance.Glossaries[0].TermCount)
	require.NoError(t, store.WriteContextSnapshot(ctx, jobID, f.projectID, ContextSnapshot{
		Project: SnapshotProject{ID: f.projectID, OrganizationID: f.orgID},
		Job:     SnapshotJob{SourceLocale: "en-US", TargetLocales: []string{"fr-FR", "de-DE"}},
	}))
	var snapshot map[string]any
	require.NoError(t, pool.QueryRow(ctx, `select context_snapshot from jobs where id = $1`, jobID).Scan(&snapshot))
	require.NotEmpty(t, snapshot["assembledAt"])
	require.Equal(t, []any{}, snapshot["glossaryTerms"])

	files := &storedfile.Service{DB: pool, Objects: memoryRegistry(t)}
	output, err := files.CreateJobOutput(ctx, storedfile.JobOutputInput{
		OrganizationID: f.orgID, ProjectID: f.projectID, JobID: jobID, RunID: runID, Locale: "fr-FR",
		Filename: "messages.fr-FR.json", ContentType: "application/json", Content: []byte(`{"a":"Bonjour"}`),
	})
	require.NoError(t, err)
	retried, err := files.CreateJobOutput(ctx, storedfile.JobOutputInput{
		OrganizationID: f.orgID, ProjectID: f.projectID, JobID: jobID, RunID: runID, Locale: "fr-FR",
		Filename: "messages.fr-FR.json", ContentType: "application/json", Content: []byte(`{"a":"Bonjour"}`),
	})
	require.NoError(t, err)
	require.Equal(t, output.ID, retried.ID, "a retried output write finds the first file")
	var role, sourceKind, sourceJob string
	require.NoError(t, pool.QueryRow(ctx, `select role::text, source_kind::text, source_job_id from stored_files where id = $1`, output.ID).
		Scan(&role, &sourceKind, &sourceJob))
	require.Equal(t, []string{"output", "job_output", jobID}, []string{role, sourceKind, sourceJob})

	_, err = store.Fail(ctx, FailInput{JobID: jobID, ProjectID: f.projectID, WorkflowRunID: "wrun_other", Code: "x", Message: "x"})
	require.ErrorIs(t, err, ErrNotOwned)

	require.NoError(t, store.Complete(ctx, CompleteInput{
		JobID: jobID, ProjectID: f.projectID, WorkflowRunID: runID,
		OutputFiles:   []OutputFile{{FileID: output.ID, Locale: "fr-FR", Filename: "messages.fr-FR.json"}},
		TokenUsage:    &TokenUsage{InputTokens: 100, OutputTokens: 40, TotalTokens: 140},
		FailedLocales: []string{"de-DE"},
		Message:       LeftoverLocalesMessage, Code: CodeLeftoverLocales,
	}))
	stored, err := GetStored(ctx, pool, jobID, f.projectID)
	require.NoError(t, err)
	require.Equal(t, "succeeded", stored.Status)
	require.Equal(t, "file_result", *stored.OutcomeKind)
	require.NotNil(t, stored.CompletedAt)
	var outcome map[string]any
	require.NoError(t, json.Unmarshal(stored.OutcomePayload, &outcome))
	require.Equal(t, []any{"de-DE"}, outcome["failedLocales"])
	require.NotContains(t, outcome, "followUpJobId")
	require.Equal(t, CodeLeftoverLocales, outcome["code"])
	require.Len(t, outcome["outputFiles"], 1)
	details := ReadFailureDetails(stored.LastError, stored.OutcomePayload)
	require.Equal(t, FailureDetails{Reason: LeftoverLocalesMessage, FailedLocales: []string{"de-DE"}, Code: CodeLeftoverLocales}, details)

	var succeededPayload map[string]any
	require.NoError(t, pool.QueryRow(ctx, `select payload from job_events where job_id = $1 and type = 'job_succeeded'`, jobID).Scan(&succeededPayload))
	require.Equal(t, []any{"fr-FR"}, succeededPayload["completedLocales"])

	var jobUsage, tokenUsage, tokenModel, amount string
	var tokenQuantity int
	require.NoError(t, pool.QueryRow(ctx, `select status::text from usage_events where operation_key = $1`, "job:"+jobID+":translation_jobs").Scan(&jobUsage))
	require.NoError(t, pool.QueryRow(ctx, `select status::text, model_id, quantity, amount_usd::text from usage_events where operation_key = $1`,
		"job:"+jobID+":translation_jobs:ai_tokens").Scan(&tokenUsage, &tokenModel, &tokenQuantity, &amount))
	require.Equal(t, "tracking_succeeded", jobUsage)
	require.Equal(t, "tracking_succeeded", tokenUsage)
	require.Equal(t, sandboxGatewayModelID, tokenModel)
	require.Equal(t, 140, tokenQuantity)
	require.Equal(t, "0.250000000", amount)
	require.Contains(t, fake.paths, "/v1/balances.track")
	require.Contains(t, fake.paths, "/v1/balances.track_tokens")

	// The run that completed the job still holds it, so it could fail it; another job shows failing.
	failJobID := f.seedJob(t, nil)
	failRun := "wrun_" + uuid.NewString()
	_, err = store.Claim(ctx, ClaimInput{JobID: failJobID, ProjectID: f.projectID, RunID: failRun})
	require.NoError(t, err)
	failed, err := store.Fail(ctx, FailInput{
		JobID: failJobID, ProjectID: f.projectID, WorkflowRunID: failRun,
		Code: CodeFileTranslationFailed, Message: "the translation failed", FailedLocales: []string{"fr-FR"},
	})
	require.NoError(t, err)
	require.Equal(t, "failed", failed.Status)
	require.Equal(t, "error", *failed.OutcomeKind)
	require.Equal(t, "the translation failed", *failed.LastError)
	var failedEvent map[string]any
	require.NoError(t, pool.QueryRow(ctx, `select payload from job_events where job_id = $1 and type = 'job_failed'`, failJobID).Scan(&failedEvent))
	require.Equal(t, CodeFileTranslationFailed, failedEvent["code"])
	require.Nil(t, failedEvent["followUpJobId"])

	_, err = pool.Exec(ctx, `update jobs set status = 'cancelled' where id = $1`, failJobID)
	require.NoError(t, err)
	cancelled, err = IsCancelled(ctx, pool, failJobID)
	require.NoError(t, err)
	require.True(t, cancelled)
}

func TestCompleteKeepsFilesOfLanguagesEarlierRunsFinished(t *testing.T) {
	pool := integrationPool(t)
	f := seed(t, pool)
	ctx := context.Background()
	store := &Store{Pool: pool, Autumn: (&fakeAutumn{}).client(t)}
	jobID := f.seedJob(t, nil)
	files := &storedfile.Service{DB: pool, Objects: memoryRegistry(t)}
	outputFor := func(runID, locale string) OutputFile {
		filename := "messages." + locale + ".json"
		id, err := files.CreateJobOutput(ctx, storedfile.JobOutputInput{
			OrganizationID: f.orgID, ProjectID: f.projectID, JobID: jobID, RunID: runID, Locale: locale,
			Filename: filename, ContentType: "application/json", Content: []byte(`{}`),
		})
		require.NoError(t, err)
		return OutputFile{FileID: id.ID, Locale: locale, Filename: filename}
	}
	french, german := outputFor("run_1", "fr-FR"), outputFor("run_2", "de-DE")
	require.NoError(t, store.RecordEvents(ctx, RecordEventsInput{JobID: jobID, Events: LocaleOutcomeEvents([]OutputFile{french}, nil, nil, nil)}))

	_, err := store.Claim(ctx, ClaimInput{JobID: jobID, ProjectID: f.projectID, RunID: "run_2"})
	require.NoError(t, err)
	require.NoError(t, store.Complete(ctx, CompleteInput{
		JobID: jobID, ProjectID: f.projectID, WorkflowRunID: "run_2", OutputFiles: []OutputFile{german},
	}))
	var raw []byte
	require.NoError(t, pool.QueryRow(ctx, `select outcome_payload from jobs where id = $1`, jobID).Scan(&raw))
	var outcome struct {
		OutputFiles []OutputFile `json:"outputFiles"`
	}
	require.NoError(t, json.Unmarshal(raw, &outcome))
	require.Equal(t, []OutputFile{french, german}, outcome.OutputFiles)
}

func TestBillingWithoutAutumnLeavesUsagePending(t *testing.T) {
	pool := integrationPool(t)
	f := seed(t, pool)
	ctx := context.Background()
	store := &Store{Pool: pool}
	jobID := f.seedJob(t, nil)
	status, err := store.CompleteAndTrackBillableUsage(ctx, pool, BillableUsageInput{
		OrganizationID: f.orgID, OperationKey: "job:" + jobID + ":translation_jobs", AutumnEventName: translationJobCompletedEvent,
		Unit: "job", JobID: jobID, AICreditSource: translationJobCompleteSource,
		TokenUsage: WithBillingMetadata(&TokenUsage{InputTokens: 5, OutputTokens: 5, TotalTokens: 10}, &BYOKModel{Provider: "anthropic", Model: "claude-opus-4-1"}),
	})
	require.NoError(t, err)
	require.Equal(t, TrackPending, status)
	var trackError, tokenStatus, model, credential string
	require.NoError(t, pool.QueryRow(ctx, `select autumn_track_error from usage_events where operation_key = $1`, "job:"+jobID+":translation_jobs").Scan(&trackError))
	require.Equal(t, autumnNotConfigured, trackError)
	require.NoError(t, pool.QueryRow(ctx, `select status::text, model_id, credential_source from usage_events where operation_key = $1`,
		"job:"+jobID+":translation_jobs:ai_tokens").Scan(&tokenStatus, &model, &credential))
	require.Equal(t, []string{"tracking_succeeded", "anthropic/claude-opus-4.1", "byok"}, []string{tokenStatus, model, credential},
		"a workspace's own key is $0 and needs no Autumn")

	_, err = store.CompleteAndTrackBillableUsage(ctx, pool, BillableUsageInput{OrganizationID: f.orgID, OperationKey: "job:missing:translation_jobs"})
	require.True(t, errors.Is(err, ErrUsageEventNotFound))
}

func TestReportsHistoryIsReadOnlyWhileTheWorkspaceHasNoStart(t *testing.T) {
	pool := integrationPool(t)
	for name, record := range map[string]func(ctx context.Context, tx pgx.Tx, f fixture, jobID string) error{
		"a task's status changes": func(ctx context.Context, tx pgx.Tx, f fixture, jobID string) error {
			return nativejob.CaptureStatus(ctx, tx, f.orgID, jobID, "succeeded")
		},
		"AI tokens are used": func(ctx context.Context, tx pgx.Tx, f fixture, jobID string) error {
			_, err := (&Store{Pool: pool}).ReserveUsageEvent(ctx, tx, ReserveUsageInput{
				OrganizationID: f.orgID, FeatureID: FeatureAITokens, OperationKey: uuid.NewString(), Source: "test", JobID: jobID,
			})
			return err
		},
	} {
		t.Run(name, func(t *testing.T) {
			f := seed(t, pool)
			ctx := t.Context()
			jobID := f.seedJob(t, nil)
			earliest := time.Date(2026, 2, 1, 0, 0, 0, 0, time.UTC)
			tx, err := pool.Begin(ctx)
			require.NoError(t, err)
			defer func() { _ = tx.Rollback(context.Background()) }()
			_, err = tx.Exec(ctx, `insert into reporting_costs (organization_id, project_id, job_id, operation_key, kind, step, basis, created_at)
                values ($1, $2, $3, 'old:1', 'ai', 'translation', 'unpriced', $4)`, f.orgID, f.projectID, jobID, earliest)
			require.NoError(t, err)

			// Only the search for the earliest record reads reporting_activity here.
			historyReads := func() int64 {
				t.Helper()
				var before, after int64
				const scans = `select seq_scan + coalesce(idx_scan, 0) from pg_stat_xact_user_tables where relname = 'reporting_activity'`
				require.NoError(t, tx.QueryRow(ctx, scans).Scan(&before))
				require.NoError(t, record(ctx, tx, f, jobID))
				require.NoError(t, tx.QueryRow(ctx, scans).Scan(&after))
				return after - before
			}
			requireStart := func() {
				t.Helper()
				var started time.Time
				require.NoError(t, tx.QueryRow(ctx, `select started_at from reporting_workspaces where organization_id = $1`, f.orgID).Scan(&started))
				require.True(t, earliest.Equal(started), "started at %s", started)
			}

			require.Positive(t, historyReads(), "the first record looks for the earliest one")
			requireStart()
			require.Zero(t, historyReads(), "a saved start is not looked for again")
			requireStart()
		})
	}
}

func TestRepeatedAICreditIsChargedOnce(t *testing.T) {
	pool := integrationPool(t)
	f := seed(t, pool)
	ctx := context.Background()
	for name, tc := range map[string]struct {
		failTokens int
		calls      int
		statuses   []string
	}{
		"a finished charge is not taken again": {calls: 1, statuses: []string{TrackSucceeded, TrackAlreadyTracked}},
		"a failed charge is tried again":       {failTokens: 1, calls: 2, statuses: []string{"", TrackSucceeded}},
	} {
		t.Run(name, func(t *testing.T) {
			fake := &fakeAutumn{failTokens: tc.failTokens}
			store := &Store{Pool: pool, Autumn: fake.client(t)}
			jobID := f.seedJob(t, nil)
			for _, want := range tc.statuses {
				status, err := store.TrackAICredit(ctx, pool, AICreditInput{
					OrganizationID: f.orgID, ParentOperationKey: "job:" + jobID + ":translation_jobs", JobID: jobID,
					Source: translationJobCompleteSource, ModelID: "openai/gpt-6-luna",
					TokenUsage: TokenUsage{InputTokens: 5, OutputTokens: 5, TotalTokens: 10},
				})
				if want == "" {
					require.ErrorIs(t, err, ErrAutumnTrackingFailed)
				} else {
					require.NoError(t, err)
				}
				require.Equal(t, want, status)
			}
			require.Equal(t, tc.calls, fake.count(tokenChargePath))
			var rowStatus, amount string
			require.NoError(t, pool.QueryRow(ctx, `select status::text, amount_usd::float8::text from usage_events where operation_key = $1`,
				"job:"+jobID+":translation_jobs:ai_tokens").Scan(&rowStatus, &amount))
			require.Equal(t, []string{TrackSucceeded, "0.25"}, []string{rowStatus, amount})
		})
	}
}

func memoryRegistry(t *testing.T) *objectstore.Registry {
	t.Helper()
	registry, err := objectstore.NewRegistry("primary", map[string]objectstore.Store{"primary": memory.New()})
	require.NoError(t, err)
	return registry
}

func TestBillingChargesEachModelApart(t *testing.T) {
	pool := integrationPool(t)
	f := seed(t, pool)
	ctx := context.Background()
	store := &Store{Pool: pool}
	jobID := f.seedJob(t, nil)
	key := "job:" + jobID + ":translation_jobs"
	_, err := store.CompleteAndTrackBillableUsage(ctx, pool, BillableUsageInput{
		OrganizationID: f.orgID, OperationKey: key, AutumnEventName: translationJobCompletedEvent, JobID: jobID,
		TokenUsage: WithBillingMetadata(&TokenUsage{InputTokens: 5, OutputTokens: 5, TotalTokens: 10}, nil),
		OtherModelUsage: []TokenUsage{
			{InputTokens: 20, OutputTokens: 10, TotalTokens: 30, ModelID: "anthropic/claude-sonnet-4.6", CredentialSource: CredentialSourceGateway},
			{ModelID: "google/gemini-3-pro"},
		},
	})
	require.NoError(t, err)
	charged := map[string]int{}
	rows, err := pool.Query(ctx, `select operation_key || ' ' || model_id, quantity from usage_events where job_id = $1 and feature_id = 'ai_tokens'`, jobID)
	require.NoError(t, err)
	for rows.Next() {
		var row string
		var quantity int
		require.NoError(t, rows.Scan(&row, &quantity))
		charged[row] = quantity
	}
	require.NoError(t, rows.Err())
	require.Equal(t, map[string]int{
		key + ":ai_tokens " + sandboxGatewayModelID:                                        10,
		key + ":ai_tokens:gateway:anthropic/claude-sonnet-4.6 anthropic/claude-sonnet-4.6": 30,
	}, charged)
	var inputTokens int
	require.NoError(t, pool.QueryRow(ctx, `select (dimensions->>'input_tokens')::int from usage_events where operation_key = $1`, key).Scan(&inputTokens))
	require.Equal(t, 25, inputTokens)
}

// partialJob is a job whose first run translated French and left German, and which someone then
// retried for German only. retryRun holds it.
func (f fixture) partialJob(t *testing.T, store *Store, retryRun string) (jobID string, french OutputFile) {
	t.Helper()
	ctx := t.Context()
	jobID = f.seedJob(t, nil)
	french = f.jobOutput(t, jobID, "run_1", "fr-FR")
	_, err := store.Claim(ctx, ClaimInput{JobID: jobID, ProjectID: f.projectID, RunID: "run_1"})
	require.NoError(t, err)
	require.NoError(t, store.RecordEvents(ctx, RecordEventsInput{
		JobID: jobID, WorkflowRunID: "run_1", Events: LocaleOutcomeEvents([]OutputFile{french}, []string{"de-DE"}, nil, nil),
	}))
	require.NoError(t, store.Complete(ctx, CompleteInput{
		JobID: jobID, ProjectID: f.projectID, WorkflowRunID: "run_1", OutputFiles: []OutputFile{french},
		TokenUsage: &TokenUsage{InputTokens: 100, OutputTokens: 40, TotalTokens: 140}, FailedLocales: []string{"de-DE"},
	}))
	// As go-svc's requeueJob does.
	_, err = f.pool.Exec(ctx, `update jobs set status = 'queued', workflow_run_id = null, outcome_payload = null where id = $1`, jobID)
	require.NoError(t, err)
	_, err = f.pool.Exec(ctx, `insert into job_events (job_id, organization_id, type, payload)
        values ($1, $2, 'job_retried', '{"targetLocales":["de-DE"],"previousStatus":"succeeded"}')`, jobID, f.orgID)
	require.NoError(t, err)
	_, err = store.Claim(ctx, ClaimInput{JobID: jobID, ProjectID: f.projectID, RunID: retryRun})
	require.NoError(t, err)
	return jobID, french
}

func (f fixture) jobOutput(t *testing.T, jobID, runID, locale string) OutputFile {
	t.Helper()
	filename := "messages." + locale + ".json"
	files := &storedfile.Service{DB: f.pool, Objects: memoryRegistry(t)}
	output, err := files.CreateJobOutput(t.Context(), storedfile.JobOutputInput{
		OrganizationID: f.orgID, ProjectID: f.projectID, JobID: jobID, RunID: runID, Locale: locale,
		Filename: filename, ContentType: "application/json", Content: []byte(`{}`),
	})
	require.NoError(t, err)
	return OutputFile{FileID: output.ID, Locale: locale, Filename: filename}
}

func TestRetryingUnfinishedLanguagesChargesOnlyTheNewTokens(t *testing.T) {
	pool := integrationPool(t)
	f := seed(t, pool)
	fake := &fakeAutumn{}
	store := &Store{Pool: pool, Autumn: fake.client(t)}
	jobID, french := f.partialJob(t, store, "run_2")
	german := f.jobOutput(t, jobID, "run_2", "de-DE")
	complete := CompleteInput{
		JobID: jobID, ProjectID: f.projectID, WorkflowRunID: "run_2", OutputFiles: []OutputFile{german},
		TokenUsage:      &TokenUsage{InputTokens: 10, OutputTokens: 5, TotalTokens: 15},
		OtherModelUsage: []TokenUsage{{InputTokens: 3, OutputTokens: 4, TotalTokens: 7, ModelID: "anthropic/claude-sonnet-4.6"}},
	}
	require.NoError(t, store.Complete(t.Context(), complete))
	// The message of a finished run can come again.
	require.NoError(t, store.Complete(t.Context(), complete))

	stored, err := GetStored(t.Context(), pool, jobID, f.projectID)
	require.NoError(t, err)
	var outcome struct {
		OutputFiles   []OutputFile `json:"outputFiles"`
		FailedLocales []string     `json:"failedLocales"`
	}
	require.NoError(t, json.Unmarshal(stored.OutcomePayload, &outcome))
	require.Equal(t, []OutputFile{french, german}, outcome.OutputFiles)
	require.Empty(t, outcome.FailedLocales)

	rows, err := pool.Query(t.Context(), `select operation_key, quantity from usage_events where job_id = $1 and status = 'tracking_succeeded'`, jobID)
	require.NoError(t, err)
	quantities := map[string]int{}
	var key string
	var quantity int
	_, err = pgx.ForEachRow(rows, []any{&key, &quantity}, func() error { quantities[key] = quantity; return nil })
	require.NoError(t, err)
	parent := "job:" + jobID + ":translation_jobs"
	require.Equal(t, map[string]int{
		parent:                          1,
		parent + ":ai_tokens":           140,
		parent + ":ai_tokens:run:run_2": 15,
		parent + ":ai_tokens:run:run_2:gateway:anthropic/claude-sonnet-4.6": 7,
	}, quantities)
	require.Equal(t, 1, fake.count("/v1/balances.track"), "the job counts once")
	require.Equal(t, 3, fake.count(tokenChargePath))
}

func TestAFailedRetryKeepsTheLanguagesTheJobHad(t *testing.T) {
	pool := integrationPool(t)
	f := seed(t, pool)
	store := &Store{Pool: pool, Autumn: (&fakeAutumn{}).client(t)}
	jobID, french := f.partialJob(t, store, "run_2")
	// The sweeper and prepare name no languages.
	job, err := store.Fail(t.Context(), FailInput{
		JobID: jobID, ProjectID: f.projectID, WorkflowRunID: "run_2", Code: CodeFileTranslationFailed, Message: "it failed", Cause: "model_timeout",
	})
	require.NoError(t, err)
	require.Equal(t, "succeeded", job.Status)
	require.Equal(t, "file_result", *job.OutcomeKind)
	require.Nil(t, job.LastError)
	want, err := json.Marshal(map[string]any{
		"outputFiles": []OutputFile{french}, "failedLocales": []string{"de-DE"},
		"code": CodeFileTranslationFailed, "message": "it failed", "cause": "model_timeout",
	})
	require.NoError(t, err)
	require.JSONEq(t, string(want), string(job.OutcomePayload))
}

// incompleteJob is a job whose only file is an incomplete German one, and which someone then
// retried for its unfinished languages. retryRun holds it.
func (f fixture) incompleteJob(t *testing.T, store *Store, retryRun string) (jobID string, german IncompleteFile) {
	t.Helper()
	ctx := t.Context()
	jobID = f.seedJob(t, nil)
	german = IncompleteFile{OutputFile: f.jobOutput(t, jobID, "run_1", "de-DE"), FailedCount: 1, TotalCount: 40}
	failed := []string{"fr-FR", "de-DE"}
	_, err := store.Claim(ctx, ClaimInput{JobID: jobID, ProjectID: f.projectID, RunID: "run_1"})
	require.NoError(t, err)
	require.NoError(t, store.RecordEvents(ctx, RecordEventsInput{
		JobID: jobID, WorkflowRunID: "run_1",
		Events: LocaleOutcomeEvents(nil, failed, map[string]LocaleFailure{"de-DE": {Cause: "model_timeout", File: &german}}, nil),
	}))
	require.NoError(t, store.Complete(ctx, CompleteInput{
		JobID: jobID, ProjectID: f.projectID, WorkflowRunID: "run_1", IncompleteFiles: []IncompleteFile{german}, FailedLocales: failed,
	}))
	require.Equal(t, []IncompleteFile{german}, f.incompleteFiles(t, jobID))
	_, err = f.pool.Exec(ctx, `update jobs set status = 'queued', workflow_run_id = null, outcome_payload = null where id = $1`, jobID)
	require.NoError(t, err)
	_, err = f.pool.Exec(ctx, `insert into job_events (job_id, organization_id, type, payload)
        values ($1, $2, 'job_retried', '{"targetLocales":["fr-FR","de-DE"],"previousStatus":"succeeded"}')`, jobID, f.orgID)
	require.NoError(t, err)
	_, err = store.Claim(ctx, ClaimInput{JobID: jobID, ProjectID: f.projectID, RunID: retryRun})
	require.NoError(t, err)
	return jobID, german
}

func (f fixture) incompleteFiles(t *testing.T, jobID string) []IncompleteFile {
	t.Helper()
	stored, err := GetStored(t.Context(), f.pool, jobID, f.projectID)
	require.NoError(t, err)
	require.Equal(t, "succeeded", stored.Status)
	var outcome struct {
		OutputFiles     []OutputFile     `json:"outputFiles"`
		IncompleteFiles []IncompleteFile `json:"incompleteFiles"`
	}
	require.NoError(t, json.Unmarshal(stored.OutcomePayload, &outcome))
	for _, file := range outcome.OutputFiles {
		require.NotEqual(t, "de-DE", file.Locale, "an incomplete file is never an output file")
	}
	return outcome.IncompleteFiles
}

func TestARetryThatFailsKeepsAnIncompleteFile(t *testing.T) {
	pool := integrationPool(t)
	f := seed(t, pool)
	store := &Store{Pool: pool, Autumn: (&fakeAutumn{}).client(t)}
	jobID, german := f.incompleteJob(t, store, "run_2")
	// The retry's own failure, which has no file, comes after the one that does.
	require.NoError(t, store.RecordEvents(t.Context(), RecordEventsInput{
		JobID: jobID, WorkflowRunID: "run_2", Events: LocaleOutcomeEvents(nil, []string{"fr-FR", "de-DE"}, nil, nil),
	}))
	job, err := store.Fail(t.Context(), FailInput{
		JobID: jobID, ProjectID: f.projectID, WorkflowRunID: "run_2", Code: CodeFileTranslationFailed, Message: "it failed",
	})
	require.NoError(t, err)
	require.Equal(t, "succeeded", job.Status)
	require.Equal(t, []IncompleteFile{german}, f.incompleteFiles(t, jobID))
}

func TestARetryThatFinishesALanguageReplacesItsIncompleteFile(t *testing.T) {
	pool := integrationPool(t)
	f := seed(t, pool)
	store := &Store{Pool: pool, Autumn: (&fakeAutumn{}).client(t)}

	// French finishes and German does worse: its earlier file stays.
	jobID, german := f.incompleteJob(t, store, "run_2")
	french := f.jobOutput(t, jobID, "run_2", "fr-FR")
	require.NoError(t, store.Complete(t.Context(), CompleteInput{
		JobID: jobID, ProjectID: f.projectID, WorkflowRunID: "run_2", OutputFiles: []OutputFile{french}, FailedLocales: []string{"de-DE"},
	}))
	require.Equal(t, []IncompleteFile{german}, f.incompleteFiles(t, jobID))

	// German finishes: only its complete file is left.
	jobID, _ = f.incompleteJob(t, store, "run_2")
	require.NoError(t, store.Complete(t.Context(), CompleteInput{
		JobID: jobID, ProjectID: f.projectID, WorkflowRunID: "run_2",
		OutputFiles: []OutputFile{f.jobOutput(t, jobID, "run_2", "de-DE")}, FailedLocales: []string{"fr-FR"},
	}))
	stored, err := GetStored(t.Context(), pool, jobID, f.projectID)
	require.NoError(t, err)
	require.NotContains(t, string(stored.OutcomePayload), "incompleteFiles")
}

func TestCancellingARetryKeepsAnIncompleteFile(t *testing.T) {
	pool := integrationPool(t)
	f := seed(t, pool)
	store := &Store{Pool: pool, Autumn: (&fakeAutumn{}).client(t)}
	jobID, german := f.incompleteJob(t, store, "run_2")
	outcome := map[string]any{}
	require.NoError(t, pgx.BeginFunc(t.Context(), pool, func(tx pgx.Tx) error {
		return KeepFilesOnCancel(t.Context(), tx, jobID, outcome)
	}))
	require.Equal(t, []IncompleteFile{german}, outcome["incompleteFiles"])
}
