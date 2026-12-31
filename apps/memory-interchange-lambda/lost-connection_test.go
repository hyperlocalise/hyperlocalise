package main

import (
	"context"
	"fmt"
	"strconv"
	"testing"
	"time"

	"github.com/aws/aws-lambda-go/events"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

// lostConnectionUnits makes an import of three batches.
const lostConnectionUnits = 2*memoryImportApplyBatchSize + 10

func (f memoryFixture) manyUnits(t *testing.T, target string) string {
	t.Helper()
	units := make([]string, lostConnectionUnits)
	for i := range units {
		units[i] = tmxUnit(fmt.Sprintf("u%d", i), fmt.Sprintf("Source %d", i), target)
	}
	return f.importFile(t, "apply", "tmx", tmxDocument(units...), `{"conflictMode":"overwrite"}`)
}

// deliver hands the run's message to the worker, and reports whether SQS has to deliver it again.
func (f memoryFixture) deliver(t *testing.T, attemptID string) (again bool) {
	t.Helper()
	return f.deliverNth(t.Context(), t, attemptID, 1)
}

// deliverNth is deliver for the message's nth delivery.
func (f memoryFixture) deliverNth(ctx context.Context, t *testing.T, attemptID string, nth int) (again bool) {
	t.Helper()
	handler := &memoryInterchangeHandler{logger: discardLogger(), database: &databaseConnection{pool: f.pool}, objects: f.objects}
	response, err := handler.Handle(ctx, events.SQSEvent{Records: []events.SQSMessage{
		{MessageId: "import", Attributes: map[string]string{"ApproximateReceiveCount": strconv.Itoa(nth)}, Body: `{"schemaVersion":1,"attemptId":"` + attemptID + `","operation":"import"}`},
	}})
	require.NoError(t, err)
	return len(response.BatchItemFailures) > 0
}

func (f memoryFixture) withTarget(t *testing.T, target string) int {
	t.Helper()
	var count int
	require.NoError(t, f.pool.QueryRow(t.Context(), `select count(*) from memory_entries where memory_id=$1 and target_text=$2`, f.memoryID, target).Scan(&count))
	return count
}

func (f memoryFixture) importActivities(t *testing.T) int {
	t.Helper()
	var count int
	require.NoError(t, f.pool.QueryRow(t.Context(), `select count(*) from organization_activity_events where organization_id=$1 and event_type='translation_memory_imported'`, f.organizationID).Scan(&count))
	return count
}

// A lost connection leaves nothing half saved, and the next delivery imports the whole file.
func TestMemoryImportAfterALostConnection(t *testing.T) {
	for _, tc := range []struct {
		name      string
		statement string
		nth       int
	}{
		{"before the second batch", "insert into memory_entries", 2},
		{"before the run is marked as completed", "update memory_import_attempts set status=$2, processing_started_at=null, source_sha256", 1},
		{"before the commit", "commit", 1},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := newMemoryFixture(t)
			attemptID := f.manyUnits(t, "Đích")
			broken := f
			broken.pool = testenv.PoolWithHook(t, tc.statement, tc.nth, testenv.LoseConnection)

			require.True(t, broken.deliver(t, attemptID))
			state := f.state(t, attemptID)
			require.Equal(t, "queued", state.Status)
			require.NotNil(t, state.FailureCode)
			require.Equal(t, "memory_interchange_retryable", *state.FailureCode)
			require.Zero(t, f.entryCount(t))
			require.Zero(t, f.importActivities(t))

			require.False(t, f.deliver(t, attemptID))
			state = f.state(t, attemptID)
			require.Equal(t, "completed", state.Status)
			require.EqualValues(t, lostConnectionUnits, state.Counts["created"])
			require.Equal(t, lostConnectionUnits, f.entryCount(t))
			require.Equal(t, 1, f.importActivities(t))
		})
	}
}

// An import that overwrites entries keeps every old text when it loses the connection.
func TestMemoryImportOverwriteAfterALostConnection(t *testing.T) {
	f := newMemoryFixture(t)
	require.False(t, f.deliver(t, f.manyUnits(t, "Cũ")))
	attemptID := f.manyUnits(t, "Mới")
	broken := f
	broken.pool = testenv.PoolWithHook(t, "update memory_entries e", 2, testenv.LoseConnection)

	require.True(t, broken.deliver(t, attemptID))
	require.Equal(t, lostConnectionUnits, f.withTarget(t, "Cũ"))

	require.False(t, f.deliver(t, attemptID))
	require.Equal(t, lostConnectionUnits, f.withTarget(t, "Mới"))
	require.EqualValues(t, lostConnectionUnits, f.state(t, attemptID).Counts["updated"])
}

// The import was saved, but the answer to the commit never arrived. The next delivery has nothing
// left to do.
func TestMemoryImportAfterALostCommitReply(t *testing.T) {
	f := newMemoryFixture(t)
	attemptID := f.manyUnits(t, "Đích")
	broken := f
	broken.pool = testenv.PoolWithHook(t, "commit", 1, testenv.LoseCommitReply)

	require.True(t, broken.deliver(t, attemptID))
	require.Equal(t, "completed", f.state(t, attemptID).Status)

	require.False(t, f.deliver(t, attemptID))
	state := f.state(t, attemptID)
	require.Equal(t, "completed", state.Status)
	require.Nil(t, state.FailureCode)
	require.EqualValues(t, lostConnectionUnits, state.Counts["created"])
	require.Equal(t, lostConnectionUnits, f.entryCount(t))
	require.Equal(t, 1, f.importActivities(t))
}

// The database is still away when the worker wants to say that the import failed, so the run
// stays marked as running. The next delivery must not end the message, or nothing would ever
// finish the run.
func TestMemoryImportLeftRunningIsPickedUpAgain(t *testing.T) {
	f := newMemoryFixture(t)
	attemptID := f.manyUnits(t, "Đích")
	broken := f
	broken.pool = testenv.PoolWithHook(t, "insert into memory_entries", 2, func(conn *pgx.Conn) {
		testenv.LoseConnection(conn)
		// The pool opens no connection after this, as when the database is away.
		go broken.pool.Close()
		for broken.pool.Ping(t.Context()) == nil {
			continue
		}
	})
	require.True(t, broken.deliver(t, attemptID))
	require.Equal(t, "running", f.state(t, attemptID).Status)

	require.True(t, f.deliver(t, attemptID), "the message has to come back while the run is held")
	require.Equal(t, "running", f.state(t, attemptID).Status)

	f.exec(t, `update memory_import_attempts set processing_started_at = now() - interval '16 minutes' where id=$1`, attemptID)
	require.False(t, f.deliver(t, attemptID))
	require.Equal(t, "completed", f.state(t, attemptID).Status)
	require.Equal(t, lostConnectionUnits, f.entryCount(t))
}

// Nothing delivers the message again after the last time, so the run has to end there.
func TestMemoryImportFailsOnItsLastDelivery(t *testing.T) {
	f := newMemoryFixture(t)
	attemptID := f.attempt(t, "import", "apply", "csv", "memory-interchange/missing.csv", `{}`)

	require.True(t, f.deliverNth(t.Context(), t, attemptID, maxReceives-1))
	require.Equal(t, "queued", f.state(t, attemptID).Status)
	var waits bool
	require.NoError(t, f.pool.QueryRow(t.Context(), `select attempts = 1 and send_after between now() + interval '9 minutes' and now() + interval '10 minutes' from memory_import_attempts where id=$1`, attemptID).Scan(&waits))
	require.True(t, waits, "the sweep looks at it again")

	require.True(t, f.deliverNth(t.Context(), t, attemptID, maxReceives), "the message goes to the dead-letter queue")
	state := f.state(t, attemptID)
	require.Equal(t, "failed", state.Status)
	require.Equal(t, "memory_interchange_failed", *state.FailureCode)
	var ended bool
	require.NoError(t, f.pool.QueryRow(t.Context(), `select completed_at is not null and processing_started_at is null from memory_import_attempts where id=$1`, attemptID).Scan(&ended))
	require.True(t, ended)
}

// The function's own time runs out during the last delivery.
func TestMemoryImportOutOfTimeOnItsLastDelivery(t *testing.T) {
	f := newMemoryFixture(t)
	attemptID := f.manyUnits(t, "Đích")
	ctx, cancel := context.WithTimeout(t.Context(), saveFailureTime+20*time.Millisecond)
	defer cancel()

	require.True(t, f.deliverNth(ctx, t, attemptID, maxReceives))
	require.Equal(t, "failed", f.state(t, attemptID).Status)
	var message string
	require.NoError(t, f.pool.QueryRow(t.Context(), `select failure_message from memory_import_attempts where id=$1`, attemptID).Scan(&message))
	require.Equal(t, interruptedMessage, message)
}

// The import was saved on the last delivery, and only the answer to the commit was lost.
func TestMemoryImportSavedOnItsLastDelivery(t *testing.T) {
	f := newMemoryFixture(t)
	attemptID := f.manyUnits(t, "Đích")
	broken := f
	broken.pool = testenv.PoolWithHook(t, "commit", 1, testenv.LoseCommitReply)

	require.True(t, broken.deliverNth(t.Context(), t, attemptID, maxReceives))
	require.Equal(t, "completed", f.state(t, attemptID).Status)
}
