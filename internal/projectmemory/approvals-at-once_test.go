package projectmemory

import (
	"context"
	"fmt"
	"slices"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// seedSharedMemories gives two projects the same two memories, each project in its own order.
func seedSharedMemories(t *testing.T) (scope *testenv.Scope, projectIDs, memoryIDs []string) {
	t.Helper()
	testenv.Require(t)
	scope = testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	projectIDs = []string{scope.ProjectID, scope.MustProject(t, "second_"+uuid.NewString(), "Second")}
	memoryIDs = []string{scope.MustMemory(t, "", "First TM"), scope.MustMemory(t, "", "Second TM")}
	for project, projectID := range projectIDs {
		for memory, memoryID := range memoryIDs {
			_, err := scope.Pool.Exec(t.Context(), `
				insert into project_memories (organization_id, project_id, memory_id, priority, writable)
				values ($1, $2, $3, $4, true)
				on conflict (project_id, memory_id) do update set priority = excluded.priority, writable = true`,
				scope.OrganizationID, projectID, memoryID, (project+memory)%2)
			require.NoError(t, err)
		}
	}
	return scope, projectIDs, memoryIDs
}

// Two people approve the same strings at once. PostgreSQL stops one of two writers that wait for
// each other, and an approval goes on without its memory write, so the text would be missing from
// the memory with nothing to show for it.
func TestApprovalsAtOnceAllReachTheMemory(t *testing.T) {
	scope, projectIDs, memoryIDs := seedSharedMemories(t)
	const rounds, units = 15, 300
	for round := range rounds {
		written := make([]int, len(projectIDs))
		var group sync.WaitGroup
		for call, projectID := range projectIDs {
			entries := make([]Entry, 0, units)
			for i := range units {
				entries = append(entries, Entry{
					TargetLocale: "fr", SourceText: fmt.Sprintf("Source %d of round %d", i, round), TargetText: "Cible",
					ExternalKey: fmt.Sprintf("%s:%d:%d", projectID, round, i),
				})
			}
			// The query that reads the approved strings has no order, so two approvals can bring
			// the same strings in opposite orders.
			if call == 1 {
				slices.Reverse(entries)
			}
			group.Go(func() {
				written[call] = WriteEntriesBestEffort(t.Context(), scope.Pool, scope.OrganizationID, projectID, "en", entries)
			})
		}
		group.Wait()
		require.Equal(t, []int{units * len(memoryIDs), units * len(memoryIDs)}, written, "round %d", round)
	}
}

// An import writes units in the order of its file, so it can still wait for an approval that waits
// for the import. PostgreSQL then stops the approval's memory write, which has to be tried again.
func TestApprovalTriesAgainAfterADeadlock(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	memoryID := scope.MustMemory(t, "", "Product TM")
	ctx := t.Context()
	_, err := scope.Pool.Exec(ctx, `
		insert into project_memories (organization_id, project_id, memory_id, priority, writable) values ($1, $2, $3, 0, true)
		on conflict (project_id, memory_id) do update set writable = true`, scope.OrganizationID, scope.ProjectID, memoryID)
	require.NoError(t, err)
	entries := []Entry{
		{TargetLocale: "fr", SourceText: "Apple", TargetText: "Pomme"},
		{TargetLocale: "fr", SourceText: "Banana", TargetText: "Banane"},
	}
	_, err = UpsertApproved(ctx, scope.Pool, memoryID, "en", entries)
	require.NoError(t, err)

	other, err := scope.Pool.Begin(ctx)
	require.NoError(t, err)
	defer func() { _ = other.Rollback(context.Background()) }()
	touch := func(source string) error {
		_, err := other.Exec(ctx, `update memory_entries set updated_at = now() where memory_id = $1 and source_text = $2`, memoryID, source)
		return err
	}
	require.NoError(t, touch("Banana"))
	written := make(chan int, 1)
	go func() {
		written <- WriteEntriesBestEffort(ctx, scope.Pool, scope.OrganizationID, scope.ProjectID, "en", entries)
	}()
	// The approval has the first unit and waits for the second one.
	require.Eventually(t, func() bool {
		var waiting bool
		err := scope.Pool.QueryRow(ctx, `select exists(
			select 1 from pg_stat_activity where $1::int = any(pg_blocking_pids(pid)))`, other.Conn().PgConn().PID()).Scan(&waiting)
		return err == nil && waiting
	}, 5*time.Second, 5*time.Millisecond)
	require.NoError(t, touch("Apple"))
	require.NoError(t, other.Commit(ctx))
	require.Equal(t, len(entries), <-written)
}
