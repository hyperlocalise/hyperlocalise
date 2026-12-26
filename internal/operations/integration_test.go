package operations

import (
	"context"
	"errors"
	"fmt"
	"sync/atomic"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

const testType = "test.rename"

// bench is a workspace whose operation renames its project, so that tests can see whether the work
// took effect.
type bench struct {
	*testing.T
	scope *testenv.Scope
	sent  sentTo
}

type sentTo struct {
	ids []string
	err error
}

func (s *sentTo) Publish(_ context.Context, _, id string) error {
	if s.err != nil {
		return s.err
	}
	s.ids = append(s.ids, id)
	return nil
}

func newBench(t *testing.T) *bench {
	testenv.Require(t)
	return &bench{T: t, scope: testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})}
}

func (b *bench) input(key, hash string) StartInput {
	return StartInput{
		OrganizationID: b.scope.OrganizationID, ProjectID: b.scope.ProjectID, Type: testType,
		Params: "renamed", CreatedByUserID: b.scope.UserID, IdempotencyKey: key, RequestHash: hash,
	}
}

func (b *bench) start() Operation {
	b.Helper()
	operation, replayed, err := Start(b.Context(), b.scope.Pool, &b.sent, b.input("", ""))
	require.NoError(b, err)
	require.False(b, replayed)
	return operation
}

func (b *bench) get(id string) Operation {
	b.Helper()
	operation, err := Get(b.Context(), b.scope.Pool, b.scope.OrganizationID, id)
	require.NoError(b, err)
	return operation
}

func (b *bench) exec(sql string, args ...any) {
	b.Helper()
	_, err := b.scope.Pool.Exec(b.Context(), sql, args...)
	require.NoError(b, err)
}

func (b *bench) projectName() string {
	b.Helper()
	var name string
	require.NoError(b, b.scope.Pool.QueryRow(b.Context(), `select name from projects where id = $1`, b.scope.ProjectID).Scan(&name))
	return name
}

// rename adds to the project's name and succeeds in one transaction.
func rename(pool *pgxpool.Pool) Handler {
	return func(ctx context.Context, run *Run) error {
		return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
			if _, err := tx.Exec(ctx, `update projects set name = name || ' ' || ($2::jsonb #>> '{}') where id = $1`, run.ProjectID, string(run.Params)); err != nil {
				return err
			}
			return run.Succeed(ctx, tx, map[string]string{"name": "renamed"})
		})
	}
}

func worker(pool *pgxpool.Pool, handler Handler) *Worker {
	return &Worker{Pool: pool, Handlers: map[string]Handler{testType: handler}, Beat: 20 * time.Millisecond}
}

func (b *bench) work(w *Worker, id string) Outcome {
	b.Helper()
	outcome, err := w.Work(b.Context(), id)
	require.NoError(b, err)
	return outcome
}

func TestOperationSucceedsOnceForManyMessages(t *testing.T) {
	b := newBench(t)
	operation := b.start()
	require.Equal(t, StatusQueued, operation.Status)
	require.Equal(t, []string{operation.ID}, b.sent.ids)

	var succeeded atomic.Int32
	testenv.AtOnce(5, func(int) {
		outcome, err := worker(b.scope.Pool, rename(b.scope.Pool)).Work(t.Context(), operation.ID)
		if err == nil && outcome.Status == StatusSucceeded {
			succeeded.Add(1)
		}
	})
	require.EqualValues(t, 1, succeeded.Load())
	require.Equal(t, "Project renamed", b.projectName())
	ended := b.get(operation.ID)
	require.Equal(t, StatusSucceeded, ended.Status)
	require.JSONEq(t, `{"name":"renamed"}`, string(ended.Result))
	require.NotNil(t, ended.StartedAt)
	require.True(t, ended.Ended())

	cancelled, err := Cancel(t.Context(), b.scope.Pool, b.scope.OrganizationID, operation.ID)
	require.NoError(t, err)
	require.Equal(t, StatusSucceeded, cancelled.Status)
	require.False(t, cancelled.CancelRequested, "an ended operation stays as it is")
}

func TestCompletedAtIsWhenTheWorkEnded(t *testing.T) {
	b := newBench(t)
	operation := b.start()
	const slow = 50 * time.Millisecond
	b.work(worker(b.scope.Pool, func(ctx context.Context, run *Run) error {
		return pgx.BeginFunc(ctx, b.scope.Pool, func(tx pgx.Tx) error {
			if _, err := tx.Exec(ctx, `select pg_sleep($1)`, slow.Seconds()); err != nil {
				return err
			}
			return run.Succeed(ctx, tx, nil)
		})
	}), operation.ID)
	ended := b.get(operation.ID)
	require.GreaterOrEqual(t, ended.CompletedAt.Sub(*ended.StartedAt), slow)
}

func TestStartRepeatsByKey(t *testing.T) {
	b := newBench(t)
	var started atomic.Int32
	ids := make([]string, 8)
	queue := &countingQueue{}
	testenv.AtOnce(len(ids), func(call int) {
		operation, replayed, err := Start(t.Context(), b.scope.Pool, queue, b.input("key", "hash"))
		if err == nil && !replayed {
			started.Add(1)
		}
		ids[call] = operation.ID
	})
	require.EqualValues(t, 1, started.Load())
	require.EqualValues(t, 1, queue.calls.Load())
	for _, id := range ids {
		require.Equal(t, ids[0], id)
	}
	_, _, err := Start(t.Context(), b.scope.Pool, &b.sent, b.input("key", "other"))
	require.ErrorIs(t, err, ErrKeyReused)
	_, err = FindRepeated(t.Context(), b.scope.Pool, b.input("new", "hash"))
	require.ErrorIs(t, err, ErrNotFound)

	other := newBench(t)
	_, replayed, err := Start(t.Context(), other.scope.Pool, &other.sent, other.input("key", "other"))
	require.NoError(t, err)
	require.False(t, replayed, "keys belong to one person in one workspace")
	_, err = Get(t.Context(), other.scope.Pool, other.scope.OrganizationID, ids[0])
	require.ErrorIs(t, err, ErrNotFound)
	_, err = Get(t.Context(), other.scope.Pool, other.scope.OrganizationID, "not-an-id")
	require.ErrorIs(t, err, ErrNotFound)
}

// countingQueue counts sends from many goroutines.
type countingQueue struct{ calls atomic.Int32 }

func (q *countingQueue) Publish(context.Context, string, string) error {
	q.calls.Add(1)
	return nil
}

func TestOperationIsTriedAgainAndThenFails(t *testing.T) {
	b := newBench(t)
	operation := b.start()
	broken := worker(b.scope.Pool, func(context.Context, *Run) error { return errors.New("secret detail") })
	for range MaxAttempts - 1 {
		require.Equal(t, StatusQueued, b.work(broken, operation.ID).Status)
	}
	outcome := b.work(broken, operation.ID)
	require.Equal(t, StatusFailed, outcome.Status)
	require.Equal(t, CodeInternal, outcome.Code)
	require.ErrorContains(t, outcome.Err, "secret detail")

	ended := b.get(operation.ID)
	require.Equal(t, StatusFailed, ended.Status)
	require.Equal(t, internalFailure, ended.Failure, "people do not read our errors")
	require.Equal(t, Outcome{}, b.work(broken, operation.ID), "a late message does nothing")
}

func TestOperationRefusalIsNotTriedAgain(t *testing.T) {
	b := newBench(t)
	operation := b.start()
	refusal := &Failure{Code: "name_taken", Message: "That name is taken."}
	outcome := b.work(worker(b.scope.Pool, func(context.Context, *Run) error { return fmt.Errorf("rename: %w", refusal) }), operation.ID)
	require.Equal(t, StatusFailed, outcome.Status)
	require.Equal(t, refusal, b.get(operation.ID).Failure)
}

// Whatever breaks around the commit, the rename and the operation's status agree, and the rename is
// made once.
func TestOperationSurvivesLostConnections(t *testing.T) {
	for name, test := range map[string]struct {
		fragment string
		hook     func(*pgx.Conn)
		first    string
	}{
		"before the work": {"update projects", testenv.LoseConnection, StatusQueued},
		"before commit":   {"commit", testenv.LoseConnection, StatusQueued},
		"commit reply":    {"commit", testenv.LoseCommitReply, StatusSucceeded},
	} {
		t.Run(name, func(t *testing.T) {
			b := newBench(t)
			operation := b.start()
			w := worker(testenv.PoolWithHook(t, test.fragment, 1, test.hook), nil)
			w.Handlers[testType] = rename(w.Pool)
			require.Equal(t, test.first, b.work(w, operation.ID).Status)
			require.Equal(t, test.first, b.get(operation.ID).Status)
			b.work(w, operation.ID)
			require.Equal(t, StatusSucceeded, b.get(operation.ID).Status)
			require.Equal(t, "Project renamed", b.projectName())
		})
	}
}

func TestCancelQueuedOperation(t *testing.T) {
	b := newBench(t)
	operation := b.start()
	cancelled, err := Cancel(t.Context(), b.scope.Pool, b.scope.OrganizationID, operation.ID)
	require.NoError(t, err)
	require.Equal(t, StatusCancelled, cancelled.Status)
	require.Equal(t, Outcome{}, b.work(worker(b.scope.Pool, rename(b.scope.Pool)), operation.ID))
	require.Equal(t, "Project", b.projectName())
}

func TestCancelRunningOperation(t *testing.T) {
	b := newBench(t)
	operation := b.start()
	cancel := func() {
		running, err := Cancel(t.Context(), b.scope.Pool, b.scope.OrganizationID, operation.ID)
		require.NoError(t, err)
		require.Equal(t, StatusRunning, running.Status)
		require.True(t, running.CancelRequested)
	}
	outcome := b.work(worker(b.scope.Pool, func(ctx context.Context, _ *Run) error {
		cancel()
		<-ctx.Done()
		return ctx.Err()
	}), operation.ID)
	require.Equal(t, StatusCancelled, outcome.Status)
	require.Equal(t, StatusCancelled, b.get(operation.ID).Status)
	require.Nil(t, b.get(operation.ID).Failure)

	// Cancelled just before the work fails by itself: it must not start again.
	operation = b.start()
	slowBeat := worker(b.scope.Pool, func(context.Context, *Run) error {
		cancel()
		return errors.New("broken")
	})
	slowBeat.Beat = time.Hour
	b.work(slowBeat, operation.ID)
	require.Equal(t, StatusCancelled, b.get(operation.ID).Status)
}

func TestOperationOutOfTime(t *testing.T) {
	b := newBench(t)
	operation := b.start()
	w := worker(b.scope.Pool, func(ctx context.Context, _ *Run) error {
		<-ctx.Done()
		return ctx.Err()
	})
	w.Reserve = time.Hour
	ctx, cancel := context.WithTimeout(t.Context(), time.Hour+50*time.Millisecond)
	defer cancel()
	outcome, err := w.Work(ctx, operation.ID)
	require.NoError(t, err)
	require.Equal(t, CodeTimeout, outcome.Code)
	require.Equal(t, CodeTimeout, b.get(operation.ID).Failure.Code)
}

func TestHandlerMustSaveAResult(t *testing.T) {
	b := newBench(t)
	operation := b.start()
	outcome := b.work(worker(b.scope.Pool, func(context.Context, *Run) error { return nil }), operation.ID)
	require.Equal(t, StatusFailed, outcome.Status)
	require.ErrorContains(t, outcome.Err, "did not save a result")
}

func (b *bench) sweep(queue Publisher) Swept {
	b.Helper()
	swept, err := worker(b.scope.Pool, nil).Sweep(b.Context(), queue)
	require.NoError(b, err)
	return swept
}

// A worker that hangs past its lease loses the operation, and its late commit must not count.
func TestSweepReplacesADeadWorker(t *testing.T) {
	b := newBench(t)
	operation := b.start()
	b.sent.ids = nil
	hung := worker(b.scope.Pool, func(ctx context.Context, run *Run) error {
		b.exec(`update operations set lease_expires_at = now() - interval '1 second' where id = $1`, run.ID)
		b.sweep(&b.sent)
		require.Contains(t, b.sent.ids, operation.ID)
		require.Equal(t, StatusSucceeded, b.work(worker(b.scope.Pool, rename(b.scope.Pool)), run.ID).Status)
		return rename(b.scope.Pool)(ctx, run)
	})
	hung.Beat = time.Hour
	require.Equal(t, Outcome{}, b.work(hung, operation.ID))
	require.Equal(t, StatusSucceeded, b.get(operation.ID).Status)
	require.Equal(t, "Project renamed", b.projectName())
}

func TestSweep(t *testing.T) {
	b := newBench(t)
	ended := func(set string) Operation {
		operation := b.start()
		b.exec(`update operations set `+set+` where id = $1`, operation.ID)
		return operation
	}
	dead := `status = 'running', lease_expires_at = now() - interval '1 second'`
	lastTry := ended(dead + `, attempts = 3`)
	stopping := ended(dead + `, attempts = 1, cancel_requested_at = now()`)
	expired := ended(`send_after = now(), created_at = now() - interval '3 hours'`)
	old := ended(`status = 'cancelled', completed_at = now() - interval '31 days'`)
	kept := ended(`status = 'cancelled', completed_at = now() - interval '29 days'`)
	lost := ended(`send_after = now() - interval '1 second'`)
	waiting := b.start()
	b.sent.ids = nil

	b.sweep(&b.sent)
	require.Equal(t, internalFailure, b.get(lastTry.ID).Failure)
	require.Equal(t, StatusCancelled, b.get(stopping.ID).Status)
	require.Equal(t, internalFailure, b.get(expired.ID).Failure)
	_, err := Get(t.Context(), b.scope.Pool, b.scope.OrganizationID, old.ID)
	require.ErrorIs(t, err, ErrNotFound)
	b.get(kept.ID)
	require.Contains(t, b.sent.ids, lost.ID)
	require.NotContains(t, b.sent.ids, waiting.ID)
	require.NotContains(t, b.sent.ids, expired.ID)

	b.sent.ids = nil
	b.sweep(&b.sent)
	require.NotContains(t, b.sent.ids, lost.ID, "it waits for a worker before it is sent again")
}

// After an outage a message can come before the sweep.
func TestExpiredOperationDoesNotStart(t *testing.T) {
	b := newBench(t)
	operation := b.start()
	b.exec(`update operations set created_at = now() - interval '3 hours' where id = $1`, operation.ID)
	outcome := b.work(worker(b.scope.Pool, rename(b.scope.Pool)), operation.ID)
	require.Equal(t, StatusFailed, outcome.Status)
	require.Equal(t, internalFailure, b.get(operation.ID).Failure)
	require.Equal(t, "Project", b.projectName())
}

func TestStartSurvivesALostMessage(t *testing.T) {
	b := newBench(t)
	b.sent.err = errors.New("queue down")
	operation := b.start()
	b.sent.err = nil
	b.exec(`update operations set send_after = now() where id = $1`, operation.ID)
	b.sweep(&b.sent)
	require.Contains(t, b.sent.ids, operation.ID)
}
