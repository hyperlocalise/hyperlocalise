package main

import (
	"bytes"
	"context"
	"log/slog"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

func TestSweepReportsFailingJobsOnlyFromTheLimit(t *testing.T) {
	for name, test := range map[string]struct {
		failed   []failedJobs
		total    int
		reported bool
	}{
		"none":            {},
		"below the limit": {failed: []failedJobs{{"timeout", 4, 2}}, total: 4},
		"at the limit":    {failed: []failedJobs{{"timeout", 3, 2}, {"unknown", 2, 1}}, total: 5, reported: true},
	} {
		t.Run(name, func(t *testing.T) {
			var logs bytes.Buffer
			handler := &sweepHandler{
				logger: slog.New(slog.NewJSONHandler(&logs, nil)), store: &fakeStore{failed: test.failed},
				chunks: &fakeQueue{}, finish: &fakeQueue{}, jobs: &fakeFailer{},
			}

			result, err := handler.Handle(context.Background())

			require.NoError(t, err)
			require.Equal(t, test.total, result.RecentlyFailed)
			if !test.reported {
				require.NotContains(t, logs.String(), eventJobsFailing)
				return
			}
			require.Contains(t, logs.String(), `"level":"ERROR","msg":"translation_jobs.failing","failed_jobs":5,"window_minutes":30,"main_reason":"timeout","main_reason_workspaces":2,"reasons":{"timeout":3,"unknown":2}`)
		})
	}
}

// Needs a migrated database: set DATABASE_URL to one created for tests.
func TestFailedJobsCountsRecentFailuresOfEveryWorkspace(t *testing.T) {
	pool := testenv.NewPool(t)
	store := &postgresStore{pool: pool}
	before := reasonsOf(t, store)
	first, second := newWorkspace(t, pool), newWorkspace(t, pool)
	reason := "test_" + uuid.NewString()

	// Counted: a cause wins over its code, and a job without either is unknown.
	addJob(t, pool, first, "translation", "failed", `{"code":"locale_translation_failed","cause":"`+reason+`"}`, "1 minute")
	addJob(t, pool, second, "translation", "failed", `{"code":"`+reason+`"}`, "29 minutes")
	addJob(t, pool, second, "translation", "failed", `null`, "1 minute")
	// Not counted: too old, not failed, another kind, or for the customer to act on.
	addJob(t, pool, first, "translation", "failed", `{"code":"`+reason+`"}`, "31 minutes")
	addJob(t, pool, first, "translation", "succeeded", `{"code":"`+reason+`"}`, "1 minute")
	addJob(t, pool, first, "review", "failed", `{"code":"`+reason+`"}`, "1 minute")
	addJob(t, pool, first, "translation", "failed", `{"code":"ai_credit_exhausted"}`, "1 minute")
	addJob(t, pool, first, "translation", "failed", `{"code":"ai_disabled","cause":"no_answer"}`, "1 minute")
	addJob(t, pool, first, "translation", "failed", `{"code":"locale_translation_failed","cause":"content_filtered"}`, "1 minute")

	after := reasonsOf(t, store)

	require.Equal(t, failedJobs{Reason: reason, Jobs: 2, Workspaces: 2}, after[reason])
	require.Equal(t, before["unknown"].Jobs+1, after["unknown"].Jobs)
	require.Equal(t, before["no_answer"], after["no_answer"])
	require.NotContains(t, after, "ai_credit_exhausted")
	require.NotContains(t, after, "content_filtered")
}

func reasonsOf(t *testing.T, store *postgresStore) map[string]failedJobs {
	t.Helper()
	failed, err := store.FailedJobs(context.Background(), 30*time.Minute)
	require.NoError(t, err)
	reasons := map[string]failedJobs{}
	for _, group := range failed {
		reasons[group.Reason] = group
	}
	return reasons
}

func newWorkspace(t *testing.T, pool *pgxpool.Pool) string {
	t.Helper()
	var id string
	require.NoError(t, pool.QueryRow(context.Background(),
		`insert into organizations (workos_organization_id, name) values ('wos_' || gen_random_uuid(), 'Failing jobs test') returning id::text`).Scan(&id))
	t.Cleanup(func() {
		_, err := pool.Exec(context.Background(), `delete from organizations where id = $1`, id)
		require.NoError(t, err)
	})
	return id
}

func addJob(t *testing.T, pool *pgxpool.Pool, organizationID, kind, status, outcome, age string) {
	t.Helper()
	_, err := pool.Exec(context.Background(), `
insert into jobs (id, organization_id, kind, status, input_payload, outcome_payload, completed_at, updated_at)
values ($1, $2, $3::job_kind, $4::job_status, '{}', $5::jsonb, now() - $6::text::interval, now() - $6::text::interval)`,
		"job_"+uuid.NewString(), organizationID, kind, status, outcome, age)
	require.NoError(t, err)
}
