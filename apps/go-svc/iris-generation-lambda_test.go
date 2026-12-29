package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"sync"
	"testing"
	"testing/synctest"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/memory"
	"github.com/stretchr/testify/require"
)

// irisTestQueue keeps what is sent, for the test to deliver.
type irisTestQueue struct {
	mu     sync.Mutex
	bodies []string
	groups []string
	err    error
}

func (q *irisTestQueue) Send(_ context.Context, groupID string, bodies []string) error {
	q.mu.Lock()
	defer q.mu.Unlock()
	if q.err != nil {
		return q.err
	}
	q.bodies = append(q.bodies, bodies...)
	q.groups = append(q.groups, groupID)
	return nil
}

// irisTestLambda is one running copy of the Lambda.
type irisTestLambda struct {
	*irisTestInstance
	handler *irisGenerationHandler
	retries []time.Duration
}

func newIrisTestLambda(t *testing.T, shared *memory.Store, queue *irisTestQueue, provider *stubIrisProvider) *irisTestLambda {
	t.Helper()
	worker := &irisTestLambda{irisTestInstance: newIrisTestInstance(t, shared, provider)}
	worker.queue = queue
	worker.handler = &irisGenerationHandler{
		logger: slog.New(slog.NewTextHandler(io.Discard, nil)),
		api:    worker.irisGenerationAPI,
		retryAfter: func(_ context.Context, handle string, wait time.Duration) error {
			require.Equal(t, "handle", handle)
			worker.retries = append(worker.retries, wait)
			return nil
		},
	}
	return worker
}

// deliver invokes the Lambda with one message, and reports whether SQS must deliver it again.
func (l *irisTestLambda) deliver(t *testing.T, body string) bool {
	t.Helper()
	payload, err := json.Marshal(map[string]any{"Records": []map[string]any{{
		"messageId": "m", "receiptHandle": "handle", "body": body,
	}}})
	require.NoError(t, err)
	response, err := l.handler.Handle(t.Context(), payload)
	require.NoError(t, err)
	return len(response.BatchItemFailures) == 1
}

func (l *irisTestLambda) sweep(t *testing.T) {
	t.Helper()
	_, err := l.handler.Handle(t.Context(), json.RawMessage(`{"source":"aws.events"}`))
	require.NoError(t, err)
}

// newIrisTestSender is go-svc with a queue. Its provider must never be asked for anything.
func newIrisTestSender(t *testing.T, shared *memory.Store, queue *irisTestQueue) *irisTestInstance {
	t.Helper()
	provider := &stubIrisProvider{during: func() { t.Error("go-svc ran the job itself") }}
	sender := newIrisTestInstance(t, shared, provider)
	sender.queue = queue
	return sender
}

func TestIrisJobRunsInTheLambdaOnly(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		shared, queue := memory.New(), &irisTestQueue{}
		sender := newIrisTestSender(t, shared, queue)
		worker := newIrisTestLambda(t, shared, queue, &stubIrisProvider{outputs: irisTestImage})

		jobID := sender.submit(t, irisTestKey)
		require.Equal(t, []string{`{"schemaVersion":1,"organizationId":"org_local","jobId":"` + jobID + `"}`}, queue.bodies)
		require.Equal(t, []string{"org_local"}, queue.groups)

		// Clients poll while the job waits, also for longer than a provider may take.
		time.Sleep(irisProviderTimeout + time.Minute)
		poll := func() map[string]any {
			rec := irisRequest(sender.irisGenerationAPI, http.MethodGet, irisTestPath+"/jobs/"+jobID, nil)
			require.Equal(t, http.StatusOK, rec.Code)
			var job map[string]any
			require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &job))
			return job
		}
		require.Equal(t, "queued", poll()["status"])
		require.Len(t, queue.bodies, 1)

		require.False(t, worker.deliver(t, queue.bodies[0]))
		job := poll()
		require.Equal(t, "succeeded", job["status"])
		require.Len(t, job["assets"], 1)
		// The answer has what go-svc always sent and nothing of the queue.
		for _, internal := range []string{"attempts", "providerJob", "sentAt", "organizationId"} {
			require.NotContains(t, job, internal)
		}

		// SQS can deliver a message twice.
		require.False(t, worker.deliver(t, queue.bodies[0]))
		require.Equal(t, 1, worker.provider.calls)
		require.Len(t, worker.meter.tokenTracks, 1)
		worker.sweep(t)
		require.Len(t, queue.bodies, 1)
	})
}

// The worker dies without a word, and no client asks for the job.
func TestIrisJobOfADeadLambdaFinishesOnce(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		shared, queue := memory.New(), &irisTestQueue{}
		sender := newIrisTestSender(t, shared, queue)
		jobID := sender.submit(t, irisTestKey)

		thaw := make(chan struct{})
		dead := newIrisTestLambda(t, shared, queue, &stubIrisProvider{
			outputs: []irisProviderOutput{{Bytes: []byte("late"), Filename: "image.png", ContentType: "image/png"}},
			during:  func() { <-thaw },
		})
		first := queue.bodies[0]
		go dead.deliver(t, first)
		synctest.Wait()

		worker := newIrisTestLambda(t, shared, queue, &stubIrisProvider{outputs: irisTestImage})
		time.Sleep(5 * time.Minute)
		worker.sweep(t)
		require.Len(t, queue.bodies, 1, "a job whose lease is renewed is left alone")
		require.False(t, worker.deliver(t, first))
		require.Zero(t, worker.provider.calls)

		dead.link.down.Store(true)
		died := time.Now()
		for len(queue.bodies) == 1 {
			time.Sleep(time.Minute)
			worker.sweep(t)
		}
		require.LessOrEqual(t, time.Since(died), 2*time.Minute)
		worker.sweep(t)
		require.Len(t, queue.bodies, 2, "one message for one death")
		require.False(t, worker.deliver(t, queue.bodies[1]))
		require.Equal(t, "succeeded", sender.stored(t, jobID).Status)

		// Lambda can wake a frozen copy, and SQS delivers its message again in the end.
		dead.link.down.Store(false)
		close(thaw)
		synctest.Wait()
		require.False(t, worker.deliver(t, first))
		body, _, err := sender.getBytes(t.Context(), irisOutputKey("org_local", jobID, "image.png"))
		require.NoError(t, err)
		require.Equal(t, "png-bytes", string(body))
		require.Equal(t, 1, worker.provider.calls)
		require.Empty(t, dead.meter.tokenTracks)
		require.Len(t, worker.meter.tokenTracks, 1)
	})
}

func TestIrisJobFailsAfterTooManyDeadLambdas(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		shared, queue := memory.New(), &irisTestQueue{}
		sender := newIrisTestSender(t, shared, queue)
		jobID := sender.submit(t, irisTestKey)
		worker := newIrisTestLambda(t, shared, queue, &stubIrisProvider{outputs: irisTestImage})
		for attempt := range irisMaxAttempts {
			dead := newIrisTestLambda(t, shared, queue, &stubIrisProvider{blockUntilDone: true})
			go dead.deliver(t, queue.bodies[attempt])
			synctest.Wait()
			require.Equal(t, 1, dead.provider.calls)
			dead.link.down.Store(true)
			time.Sleep(2 * time.Minute)
			worker.sweep(t)
			require.Len(t, queue.bodies, attempt+2)
		}
		require.False(t, worker.deliver(t, queue.bodies[irisMaxAttempts]))
		job := sender.stored(t, jobID)
		require.Equal(t, "failed", job.Status)
		require.Equal(t, "INTERNAL", job.Error.Code)
		require.Zero(t, worker.provider.calls)
		time.Sleep(irisResendAfter)
		worker.sweep(t)
		require.Len(t, queue.bodies, irisMaxAttempts+1)
	})
}

func TestIrisLostMessagesAreSentAgain(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		shared, queue := memory.New(), &irisTestQueue{err: errors.New("SQS does not answer")}
		sender := newIrisTestSender(t, shared, queue)
		worker := newIrisTestLambda(t, shared, queue, &stubIrisProvider{outputs: irisTestImage})

		// The client gets its job although the queue did not take the message.
		jobID := sender.submit(t, irisTestKey)
		_, err := worker.handler.Handle(t.Context(), json.RawMessage(`{}`))
		require.Error(t, err)
		queue.err = nil
		worker.sweep(t)
		require.Len(t, queue.bodies, 1)

		// SQS took this one and lost it. Until then, waiting in the queue is not being lost.
		time.Sleep(irisResendAfter - time.Second)
		worker.sweep(t)
		require.Len(t, queue.bodies, 1)
		time.Sleep(time.Second)
		var sweeps sync.WaitGroup
		for range 4 {
			sweeps.Go(func() { newIrisTestLambda(t, shared, queue, nil).sweep(t) })
		}
		sweeps.Wait()
		require.Len(t, queue.bodies, 2, "sweeps at the same moment send it once")

		require.False(t, worker.deliver(t, queue.bodies[1]))
		require.Equal(t, "succeeded", sender.stored(t, jobID).Status)
	})
}

// The first request can stop after it saved the job and before it put it on the pending list.
func TestIrisRepeatedRequestQueuesAForgottenJob(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		shared, queue := memory.New(), &irisTestQueue{}
		sender := newIrisTestSender(t, shared, queue)
		jobID := sender.submit(t, irisTestKey)
		require.NoError(t, sender.dequeuePending(t.Context(), jobID))
		queue.bodies = nil

		require.Equal(t, jobID, sender.submit(t, irisTestKey))
		require.Len(t, queue.bodies, 1)
		pending, err := sender.listPending(t.Context())
		require.NoError(t, err)
		require.Len(t, pending, 1)

		worker := newIrisTestLambda(t, shared, queue, &stubIrisProvider{outputs: irisTestImage})
		require.False(t, worker.deliver(t, queue.bodies[0]))
		require.Equal(t, jobID, sender.submit(t, irisTestKey))
		require.Len(t, queue.bodies, 1, "a job that ended is not sent again")
	})
}

// Jobs that go-svc took before it had a queue, and jobs it still runs while it is replaced.
func TestIrisLambdaTakesOverJobsOfGoSvc(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		shared, queue := memory.New(), &irisTestQueue{}
		before := newIrisTestInstance(t, shared, &stubIrisProvider{blockUntilDone: true})
		before.boot(t)
		jobID := before.submit(t, irisTestKey)
		synctest.Wait()
		worker := newIrisTestLambda(t, shared, queue, &stubIrisProvider{outputs: irisTestImage})
		worker.sweep(t)
		require.Empty(t, queue.bodies)

		before.shutDown(t)
		worker.sweep(t)
		require.Len(t, queue.bodies, 1)
		require.False(t, worker.deliver(t, queue.bodies[0]))
		require.Equal(t, "succeeded", worker.stored(t, jobID).Status)
	})
}

func TestIrisLambdaRetriesOnlyItsOwnFailures(t *testing.T) {
	for name, test := range map[string]struct {
		provider *stubIrisProvider
		prepare  func(t *testing.T, sender *irisTestInstance, worker *irisTestLambda, jobID string)
		body     string
		retried  bool
		status   string
	}{
		"provider error": {provider: &stubIrisProvider{err: errors.New("content policy")}, status: "failed"},
		"panic":          {provider: &stubIrisProvider{during: func() { panic("a bug") }}, status: "failed"},
		"canceled": {
			provider: &stubIrisProvider{outputs: irisTestImage},
			prepare: func(t *testing.T, sender *irisTestInstance, _ *irisTestLambda, jobID string) {
				rec := irisRequest(sender.irisGenerationAPI, http.MethodPost, irisTestPath+"/jobs/"+jobID+"/cancel", nil)
				require.Equal(t, http.StatusOK, rec.Code)
			},
			status: "canceled",
		},
		"store down": {
			provider: &stubIrisProvider{outputs: irisTestImage},
			prepare: func(_ *testing.T, _ *irisTestInstance, worker *irisTestLambda, _ string) {
				worker.link.down.Store(true)
			},
			retried: true, status: "queued",
		},
		"unreadable":      {body: "{}", status: "queued"},
		"unknown version": {body: `{"schemaVersion":2,"organizationId":"o","jobId":"j"}`, status: "queued"},
		"path in an ID":   {body: `{"schemaVersion":1,"organizationId":"o/../p","jobId":"j"}`, status: "queued"},
		"no such job":     {body: `{"schemaVersion":1,"organizationId":"o","jobId":"j"}`, status: "queued"},
	} {
		t.Run(name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				shared, queue := memory.New(), &irisTestQueue{}
				sender := newIrisTestSender(t, shared, queue)
				jobID := sender.submit(t, irisTestKey)
				worker := newIrisTestLambda(t, shared, queue, test.provider)
				if test.prepare != nil {
					test.prepare(t, sender, worker, jobID)
				}
				body := test.body
				if body == "" {
					body = queue.bodies[0]
				}
				require.Equal(t, test.retried, worker.deliver(t, body))
				require.Equal(t, test.status, sender.stored(t, jobID).Status)
				if test.retried {
					require.Equal(t, []time.Duration{irisLambdaRetryWait}, worker.retries)
				} else {
					require.Empty(t, worker.retries)
				}
			})
		})
	}
}
