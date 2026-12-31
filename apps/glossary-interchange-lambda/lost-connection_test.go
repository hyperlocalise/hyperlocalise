package main

import (
	"context"
	"fmt"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/aws/aws-lambda-go/events"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

// lostConnectionConcepts makes an import of three batches.
const lostConnectionConcepts = 2*importBatchConcepts + 10

func (f glossaryFixture) manyConcepts(t *testing.T, mode, prefix string) string {
	t.Helper()
	var file strings.Builder
	file.WriteString("conceptId,locale,term,primaryTerm,description\n")
	for i := range lostConnectionConcepts {
		fmt.Fprintf(&file, "%s%d,en-US,%s %d,%s %d,\n", prefix, i, prefix, i, prefix, i)
		fmt.Fprintf(&file, "%s%d,fr-FR,Le %s %d,%s %d,\n", prefix, i, prefix, i, prefix, i)
	}
	return f.importRun(t, "csv", mode, []byte(file.String()), `{}`)
}

// deliver hands the run's message to the worker, and reports whether SQS has to deliver it again.
func (f glossaryFixture) deliver(t *testing.T, runID string) (again bool) {
	t.Helper()
	return f.deliverNth(t.Context(), t, runID, 1)
}

// deliverNth is deliver for the message's nth delivery.
func (f glossaryFixture) deliverNth(ctx context.Context, t *testing.T, runID string, nth int) (again bool) {
	t.Helper()
	handler := &glossaryInterchangeHandler{logger: discardLogger(), database: &databaseConnection{pool: f.pool}, objects: f.objects}
	response, err := handler.Handle(ctx, events.SQSEvent{Records: []events.SQSMessage{
		{MessageId: "import", Attributes: map[string]string{"ApproximateReceiveCount": strconv.Itoa(nth)}, Body: `{"schemaVersion":1,"runId":"` + runID + `","operation":"import"}`},
	}})
	require.NoError(t, err)
	return len(response.BatchItemFailures) > 0
}

func (f glossaryFixture) importEvents(t *testing.T) int {
	t.Helper()
	var count int
	require.NoError(t, f.pool.QueryRow(t.Context(), `select count(*) from glossary_history_events where glossary_id=$1 and event_type='imported'`, f.glossaryID).Scan(&count))
	return count
}

// A lost connection leaves nothing half saved, and the next delivery imports the whole file.
func TestGlossaryImportAfterALostConnection(t *testing.T) {
	for _, tc := range []struct {
		name      string
		statement string
		nth       int
	}{
		{"before the second batch", "insert into glossary_concepts", 2},
		{"between the concepts and their terms", "insert into glossary_terms", 1},
		{"before the run is marked as completed", "update glossary_import_runs set status='completed'", 1},
		{"before the commit", "commit", 1},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := newGlossaryFixture(t)
			runID := f.manyConcepts(t, "create", "Term")
			broken := f
			broken.pool = testenv.PoolWithHook(t, tc.statement, tc.nth, testenv.LoseConnection)

			require.True(t, broken.deliver(t, runID))
			state := f.state(t, runID)
			require.Equal(t, "queued", state.Status)
			require.NotNil(t, state.ErrorCode)
			require.Equal(t, "glossary_interchange_retryable", *state.ErrorCode)
			require.Zero(t, f.conceptCount(t))
			require.Zero(t, f.importEvents(t))

			require.False(t, f.deliver(t, runID))
			state = f.state(t, runID)
			require.Equal(t, "completed", state.Status)
			require.Equal(t, lostConnectionConcepts, state.Counts["conceptsCreated"])
			require.Equal(t, 2*lostConnectionConcepts, state.Counts["termsCreated"])
			require.Equal(t, lostConnectionConcepts, f.conceptCount(t))
			require.Len(t, f.terms(t), 2*lostConnectionConcepts)
			require.Equal(t, 1, f.importEvents(t))
		})
	}
}

// Replacing removes the old concepts first. A lost connection has to bring them back.
func TestGlossaryReplaceAfterALostConnection(t *testing.T) {
	f := newGlossaryFixture(t)
	f.seed(t)
	before := f.terms(t)
	runID := f.manyConcepts(t, "replace", "New")
	broken := f
	broken.pool = testenv.PoolWithHook(t, "insert into glossary_concepts", 2, testenv.LoseConnection)

	require.True(t, broken.deliver(t, runID))
	require.Equal(t, before, f.terms(t))

	require.False(t, f.deliver(t, runID))
	require.Equal(t, "completed", f.state(t, runID).Status)
	require.Len(t, f.terms(t), 2*lostConnectionConcepts)
}

// The import was saved, but the answer to the commit never arrived. The next delivery has nothing
// left to do.
func TestGlossaryImportAfterALostCommitReply(t *testing.T) {
	f := newGlossaryFixture(t)
	runID := f.manyConcepts(t, "create", "Term")
	broken := f
	broken.pool = testenv.PoolWithHook(t, "commit", 1, testenv.LoseCommitReply)

	require.True(t, broken.deliver(t, runID))
	require.False(t, f.deliver(t, runID))
	state := f.state(t, runID)
	require.Equal(t, "completed", state.Status)
	require.Nil(t, state.ErrorCode)
	require.Equal(t, lostConnectionConcepts, state.Counts["conceptsCreated"])
	require.Equal(t, lostConnectionConcepts, f.conceptCount(t))
	require.Equal(t, 1, f.importEvents(t))
}

// The database is still away when the worker wants to say that the import failed, so the run
// stays marked as running. The next delivery must not end the message, or nothing would ever
// finish the run.
func TestGlossaryImportLeftRunningIsPickedUpAgain(t *testing.T) {
	f := newGlossaryFixture(t)
	runID := f.manyConcepts(t, "create", "Term")
	broken := f
	broken.pool = testenv.PoolWithHook(t, "insert into glossary_concepts", 2, func(conn *pgx.Conn) {
		testenv.LoseConnection(conn)
		// The pool opens no connection after this, as when the database is away.
		go broken.pool.Close()
		for broken.pool.Ping(t.Context()) == nil {
			continue
		}
	})
	require.True(t, broken.deliver(t, runID))
	require.Equal(t, "running", f.state(t, runID).Status)

	require.True(t, f.deliver(t, runID), "the message has to come back while the run is held")
	require.Equal(t, "running", f.state(t, runID).Status)

	f.exec(t, `update glossary_import_runs set processing_started_at = now() - interval '16 minutes' where id=$1`, runID)
	require.False(t, f.deliver(t, runID))
	require.Equal(t, "completed", f.state(t, runID).Status)
	require.Equal(t, lostConnectionConcepts, f.conceptCount(t))
}

// Nothing delivers the message again after the last time, so the run has to end there.
func TestGlossaryImportFailsOnItsLastDelivery(t *testing.T) {
	f := newGlossaryFixture(t)
	runID := f.queueRun(t, "import", "csv", "create", "glossary-interchange/missing.csv", `{}`)

	require.True(t, f.deliverNth(t.Context(), t, runID, maxReceives-1))
	require.Equal(t, "queued", f.state(t, runID).Status)
	var waits bool
	require.NoError(t, f.pool.QueryRow(t.Context(), `select attempts = 1 and send_after between now() + interval '9 minutes' and now() + interval '10 minutes' from glossary_import_runs where id=$1`, runID).Scan(&waits))
	require.True(t, waits, "the sweep looks at it again")

	require.True(t, f.deliverNth(t.Context(), t, runID, maxReceives), "the message goes to the dead-letter queue")
	state := f.state(t, runID)
	require.Equal(t, "failed", state.Status)
	require.Equal(t, "glossary_interchange_failed", *state.ErrorCode)
	var ended bool
	require.NoError(t, f.pool.QueryRow(t.Context(), `select completed_at is not null and processing_started_at is null from glossary_import_runs where id=$1`, runID).Scan(&ended))
	require.True(t, ended)
}

// The function's own time runs out during the last delivery.
func TestGlossaryImportOutOfTimeOnItsLastDelivery(t *testing.T) {
	f := newGlossaryFixture(t)
	runID := f.manyConcepts(t, "create", "Term")
	ctx, cancel := context.WithTimeout(t.Context(), saveFailureTime+20*time.Millisecond)
	defer cancel()

	require.True(t, f.deliverNth(ctx, t, runID, maxReceives))
	require.Equal(t, "failed", f.state(t, runID).Status)
	var message string
	require.NoError(t, f.pool.QueryRow(t.Context(), `select error_message from glossary_import_runs where id=$1`, runID).Scan(&message))
	require.Equal(t, interruptedMessage, message)
}

// The import was saved on the last delivery, and only the answer to the commit was lost.
func TestGlossaryImportSavedOnItsLastDelivery(t *testing.T) {
	f := newGlossaryFixture(t)
	runID := f.manyConcepts(t, "create", "Term")
	broken := f
	broken.pool = testenv.PoolWithHook(t, "commit", 1, testenv.LoseCommitReply)

	require.True(t, broken.deliverNth(t.Context(), t, runID, maxReceives))
	require.Equal(t, "completed", f.state(t, runID).Status)
}
