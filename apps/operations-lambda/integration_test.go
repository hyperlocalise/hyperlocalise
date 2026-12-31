package main

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"strings"
	"testing"

	"github.com/aws/aws-sdk-go-v2/service/secretsmanager"
	"github.com/hyperlocalise/hyperlocalise/internal/branchops"
	"github.com/hyperlocalise/hyperlocalise/internal/interchangeruns"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/operations"
	secretstore "github.com/hyperlocalise/hyperlocalise/internal/secretsmanager"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

type databaseSecret string

func (s databaseSecret) GetSecretValue(context.Context, *secretsmanager.GetSecretValueInput, ...func(*secretsmanager.Options)) (*secretsmanager.GetSecretValueOutput, error) {
	body, err := json.Marshal(map[string]string{"DATABASE_URL": string(s)})
	value := string(body)
	return &secretsmanager.GetSecretValueOutput{SecretString: &value}, err
}

type noQueue struct{}

func (noQueue) Publish(context.Context, string, string) error { return nil }

func TestBranchOperationsHoldOneDirectConnectionWhileTheyRun(t *testing.T) {
	testenv.Require(t)
	ctx := t.Context()
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	require.NoError(t, nativeproject.EnsureDefaultBranch(ctx, scope.Pool, scope.OrganizationID, scope.ProjectID, scope.UserID))

	var direct []*pgxpool.Pool
	unreachable := false
	connect := func(ctx context.Context) (*pgxpool.Pool, error) {
		if unreachable {
			return nil, errors.New("connection refused")
		}
		config := secretstore.Config{ARN: "database", Key: "DATABASE_URL"}
		pool, err := openDatabase(ctx, databaseSecret(os.Getenv(testenv.EnvDatabaseURL)), config, directDatabaseMaxConns)
		if err == nil {
			direct = append(direct, pool)
		}
		return pool, err
	}
	worker := &operations.Worker{Pool: scope.Pool, Handlers: branchHandlers(connect, nil)}
	request := branchops.Request{
		OrganizationID: scope.OrganizationID, ProjectID: scope.ProjectID, Actor: branchops.Actor{UserID: scope.UserID},
	}

	created, _, err := branchops.StartCreate(ctx, scope.Pool, noQueue{}, request, branchops.Create{Name: "release"})
	require.NoError(t, err)
	unreachable = true
	outcome, err := worker.Work(ctx, created.ID)
	require.NoError(t, err)
	require.Equal(t, operations.StatusQueued, outcome.Status, "it is tried again when the database refuses a direct connection")

	unreachable = false
	outcome, err = worker.Work(ctx, created.ID)
	require.NoError(t, err)
	require.Equal(t, operations.StatusSucceeded, outcome.Status, "%v", outcome.Err)

	synced, _, err := branchops.StartSync(ctx, scope.Pool, noQueue{}, request, branchops.Sync{Name: "release", Strategy: "use_base"})
	require.NoError(t, err)
	outcome, err = worker.Work(ctx, synced.ID)
	require.NoError(t, err)
	require.Equal(t, operations.StatusSucceeded, outcome.Status, "%v", outcome.Err)

	target := "main"
	merged, _, err := branchops.StartMerge(ctx, scope.Pool, noQueue{}, request, branchops.Merge{SourceName: "release", TargetName: &target, Strategy: "use_branch"})
	require.NoError(t, err)
	outcome, err = worker.Work(ctx, merged.ID)
	require.NoError(t, err)
	require.Equal(t, operations.StatusSucceeded, outcome.Status, "%v", outcome.Err)

	_, err = worker.Sweep(ctx, noQueue{})
	require.NoError(t, err)
	require.Len(t, direct, 3, "one for each operation, and none for the sweep")
	for _, pool := range direct {
		require.EqualValues(t, 1, pool.Stat().MaxConns())
		require.Zero(t, pool.Stat().TotalConns(), "the connection is closed when the operation ends")
	}
}

// brokenOperations refuses the statements that read the operations table.
type brokenOperations struct{ *pgxpool.Pool }

func (db brokenOperations) Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error) {
	if strings.Contains(sql, "from operations") {
		return pgconn.CommandTag{}, errors.New("lock timeout")
	}
	return db.Pool.Exec(ctx, sql, args...)
}

type sentMessages struct{ bodies []string }

func (q *sentMessages) Send(_ context.Context, _ string, bodies []string) error {
	q.bodies = append(q.bodies, bodies...)
	return nil
}

func TestLostRunsAreSentAgainWhenTheTMSImportSweepFails(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	var id string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
		insert into memory_import_attempts (organization_id, memory_id, operation, format, mode, status, options, queued_at, send_after)
		values ($1, $2, 'export', 'csv', 'export', 'queued', '{}', now(), now()) returning id::text`,
		scope.OrganizationID, scope.MustMemory(t, "", "TM")).Scan(&id))
	queue := &sentMessages{}
	_, err := sweepRuns(t.Context(), brokenOperations{scope.Pool}, interchangeruns.Queues{interchangeruns.Memory: queue})
	require.ErrorContains(t, err, "lock timeout")
	require.Contains(t, strings.Join(queue.bodies, " "), id)
}
