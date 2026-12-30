package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"testing/synctest"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/background"
	"github.com/hyperlocalise/hyperlocalise/internal/elevenlabs"
	"github.com/hyperlocalise/hyperlocalise/internal/fal"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/memory"
	"github.com/stretchr/testify/require"
)

var irisTestImage = []irisProviderOutput{{Bytes: []byte("png-bytes"), Filename: "image.png", ContentType: "image/png"}}

// irisLinkStore is one instance's connection to the store that all instances share.
type irisLinkStore struct {
	presigningMemory
	// down makes every call fail. loseAnswers stores what is put, and then fails.
	down, loseAnswers atomic.Bool
	// panics makes every put panic.
	panics atomic.Bool
}

var errIrisStoreDown = errors.New("the store does not answer")

func (s *irisLinkStore) Put(ctx context.Context, input objectstore.PutInput) (objectstore.Info, error) {
	if s.panics.Load() {
		panic("put")
	}
	if s.down.Load() {
		return objectstore.Info{}, errIrisStoreDown
	}
	info, err := s.presigningMemory.Put(ctx, input)
	if err == nil && s.loseAnswers.Load() {
		return objectstore.Info{}, errIrisStoreDown
	}
	return info, err
}

// irisTestInstance is one go-svc task: its own background work, and a store it shares.
type irisTestInstance struct {
	*irisGenerationAPI
	provider  *stubIrisProvider
	meter     *stubIrisMeter
	link      *irisLinkStore
	stopLoops context.CancelFunc
}

func newIrisTestInstance(t *testing.T, shared *memory.Store, provider *stubIrisProvider) *irisTestInstance {
	t.Helper()
	api := newIrisGenerationFixture(t, provider)
	link := &irisLinkStore{presigningMemory: presigningMemory{Store: shared}}
	reg, err := objectstore.NewRegistry("s3-files", map[string]objectstore.Store{"s3-files": link})
	require.NoError(t, err)
	meter := &stubIrisMeter{features: true, tokens: true}
	api.objects, api.meter, api.credits = reg, meter, testIrisCredits()
	api.now, api.run, api.work = nil, nil, background.NewGroup()
	return &irisTestInstance{irisGenerationAPI: api, provider: provider, meter: meter, link: link}
}

// boot starts the instance's recovery loop, as main does.
func (i *irisTestInstance) boot(t *testing.T) {
	ctx, stop := context.WithCancel(t.Context())
	i.stopLoops = stop
	go i.RunRecovery(ctx)
}

// shutDown stops the instance the way main does, without waiting for the job to finish.
func (i *irisTestInstance) shutDown(t *testing.T) {
	t.Helper()
	i.stopLoops()
	i.work.Interrupt()
	require.True(t, i.work.Wait(t.Context()))
}

func (i *irisTestInstance) submit(t *testing.T, key string) string {
	t.Helper()
	rec := irisRequest(i.irisGenerationAPI, http.MethodPost, irisTestPath+"/generate", map[string]any{
		"idempotencyKey": key,
		"request":        map[string]any{"model": "flux-2-klein", "prompt": "a cat"},
	})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	return jsonJobID(t, rec)
}

func (i *irisTestInstance) stored(t *testing.T, jobID string) irisJobRecord {
	t.Helper()
	job, err := i.loadJob(t.Context(), "org_local", jobID)
	require.NoError(t, err)
	return job
}

func (i *irisTestInstance) isLeased(t *testing.T, jobID string) bool {
	t.Helper()
	lock, _, err := i.loadRunLock(t.Context(), jobID)
	if !errors.Is(err, objectstore.ErrNotFound) {
		require.NoError(t, err)
	}
	return lock.heldAt(i.clock())
}

const (
	irisTestKey = "aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaa1"
	// irisTestLook is long enough for every instance to look for jobs once.
	irisTestLook = irisRecoveryInterval + irisRecoveryJitter
)

// No client asks for the job after the first instance stops, and no instance starts.
func TestIrisJobCutOffByAShutdownFinishesOnceElsewhere(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		shared := memory.New()
		first := newIrisTestInstance(t, shared, &stubIrisProvider{blockUntilDone: true})
		second := newIrisTestInstance(t, shared, &stubIrisProvider{outputs: irisTestImage})
		first.boot(t)
		second.boot(t)
		synctest.Wait()
		jobID := first.submit(t, irisTestKey)

		time.Sleep(3 * time.Minute)
		synctest.Wait()
		require.Equal(t, 1, first.provider.calls)
		require.Zero(t, second.provider.calls, "a job whose lease is renewed is left alone")
		require.Equal(t, "running", second.stored(t, jobID).Status)

		first.shutDown(t)
		require.Equal(t, "queued", second.stored(t, jobID).Status)
		time.Sleep(irisTestLook)
		synctest.Wait()
		job := second.stored(t, jobID)
		require.Equal(t, "succeeded", job.Status)
		require.Equal(t, 2, job.Attempts)

		time.Sleep(10 * time.Minute)
		synctest.Wait()
		require.Equal(t, 1, second.provider.calls)
		require.Empty(t, first.meter.tokenTracks)
		require.Len(t, second.meter.tokenTracks, 1)
		pending, err := second.listPending(t.Context())
		require.NoError(t, err)
		require.Empty(t, pending)
		second.shutDown(t)
	})
}

// An instance that is cut off, or killed, cannot put its job back.
func TestIrisJobOfALostInstanceFinishesOnceElsewhere(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		shared := memory.New()
		answer := make(chan struct{})
		first := newIrisTestInstance(t, shared, &stubIrisProvider{
			outputs: []irisProviderOutput{{Bytes: []byte("late"), Filename: "image.png", ContentType: "image/png"}},
			during:  func() { <-answer },
		})
		second := newIrisTestInstance(t, shared, &stubIrisProvider{outputs: irisTestImage})
		first.boot(t)
		second.boot(t)
		synctest.Wait()
		jobID := first.submit(t, irisTestKey)
		synctest.Wait()
		first.link.down.Store(true)

		time.Sleep(irisLeaseDuration + irisTestLook)
		synctest.Wait()
		require.Equal(t, "succeeded", second.stored(t, jobID).Status)
		require.Equal(t, 1, second.provider.calls)

		// The first instance is back and has its own result. It must not replace the other one.
		first.link.down.Store(false)
		close(answer)
		synctest.Wait()
		body, _, err := second.getBytes(t.Context(), irisOutputKey("org_local", jobID, "image.png"))
		require.NoError(t, err)
		require.Equal(t, "png-bytes", string(body))
		require.Equal(t, 2, second.stored(t, jobID).Attempts)
		require.Empty(t, first.meter.tokenTracks)
		require.Len(t, second.meter.tokenTracks, 1)
		first.shutDown(t)
		second.shutDown(t)
	})
}

func TestIrisRunLeaseOutlivesAShortStoreFailure(t *testing.T) {
	for name, fail := range map[string]func(*irisLinkStore) *atomic.Bool{
		"no answer":   func(s *irisLinkStore) *atomic.Bool { return &s.down },
		"lost answer": func(s *irisLinkStore) *atomic.Bool { return &s.loseAnswers },
	} {
		t.Run(name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				instance := newIrisTestInstance(t, memory.New(), &stubIrisProvider{})
				ctx, lease, err := instance.acquireRunLease(t.Context(), "job_1")
				require.NoError(t, err)
				require.NotNil(t, lease)
				failing := fail(instance.link)
				time.Sleep(irisLeaseRenewEvery / 2)
				failing.Store(true)
				time.Sleep(2 * irisLeaseRenewEvery)
				failing.Store(false)
				time.Sleep(2 * irisLeaseDuration)
				require.NoError(t, ctx.Err())
				require.True(t, instance.isLeased(t, "job_1"))
				lease.release()
				require.False(t, instance.isLeased(t, "job_1"))
			})
		})
	}
}

// A panic in the renewals would stop the whole service.
func TestIrisRunLeaseIsLostWhenRenewingItPanics(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		instance := newIrisTestInstance(t, memory.New(), &stubIrisProvider{})
		ctx, lease, err := instance.acquireRunLease(t.Context(), "job_1")
		require.NoError(t, err)
		instance.link.panics.Store(true)
		time.Sleep(irisLeaseRenewEvery)
		synctest.Wait()
		require.ErrorIs(t, context.Cause(ctx), errIrisLeaseLost)
		require.True(t, lease.isLost())
		lease.release()
	})
}

func TestIrisRunLeaseHasOneOwner(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		shared := memory.New()
		instances := make([]*irisTestInstance, 8)
		for i := range instances {
			instances[i] = newIrisTestInstance(t, shared, &stubIrisProvider{})
		}
		// The lock of an older version, which took it once for ten minutes.
		until := time.Now().Add(10 * time.Minute).UTC().Format(time.RFC3339)
		require.NoError(t, instances[0].putJSON(t.Context(), irisRunLockKey("job_1"), map[string]string{"until": until}))
		_, lease, err := instances[0].acquireRunLease(t.Context(), "job_1")
		require.ErrorIs(t, err, objectstore.ErrAlreadyExists)
		require.Nil(t, lease)

		time.Sleep(10 * time.Minute)
		leases := make(chan *irisRunLease, len(instances))
		for _, instance := range instances {
			go func() {
				_, lease, _ := instance.acquireRunLease(t.Context(), "job_1")
				leases <- lease
			}()
		}
		var owner *irisRunLease
		for range instances {
			if lease := <-leases; lease != nil {
				require.Nil(t, owner, "two instances took the same job")
				owner = lease
			}
		}
		require.NotNil(t, owner)
		owner.release()
	})
}

func TestIrisJobFailsAfterTooManyInterruptions(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		shared := memory.New()
		provider := &stubIrisProvider{blockUntilDone: true}
		var jobID string
		for attempt := range irisMaxAttempts {
			instance := newIrisTestInstance(t, shared, provider)
			instance.boot(t)
			if attempt == 0 {
				jobID = instance.submit(t, irisTestKey)
			}
			synctest.Wait()
			require.Equal(t, attempt+1, provider.calls)
			instance.shutDown(t)
			require.Equal(t, "queued", instance.stored(t, jobID).Status)
		}
		last := newIrisTestInstance(t, shared, provider)
		last.boot(t)
		synctest.Wait()
		job := last.stored(t, jobID)
		require.Equal(t, "failed", job.Status)
		require.Equal(t, "INTERNAL", job.Error.Code)
		require.Equal(t, irisMaxAttempts, provider.calls)
		last.shutDown(t)
	})
}

func TestIrisJobIsSavedWhenAShutdownComesAfterTheProviderAnswered(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		provider := &stubIrisProvider{outputs: irisTestImage}
		instance := newIrisTestInstance(t, memory.New(), provider)
		instance.boot(t)
		provider.during = func() { instance.work.Interrupt() }
		jobID := instance.submit(t, irisTestKey)
		synctest.Wait()
		instance.shutDown(t)
		require.Equal(t, "succeeded", instance.stored(t, jobID).Status)
		require.Len(t, instance.meter.tokenTracks, 1)
	})
}

func TestIrisRecoveryLeavesJobsToOthersAndForgetsEndedOnes(t *testing.T) {
	api := newIrisGenerationFixture(t, &stubIrisProvider{outputs: irisTestImage})
	api.run = func(func()) {}
	instance := &irisTestInstance{irisGenerationAPI: api}
	for i := range irisRecoveryMaxJobs + 2 {
		instance.submit(t, strings.Replace(irisTestKey, "a", string(rune('b'+i)), 1))
	}
	started := 0
	api.run = func(func()) { started++ }
	_, _ = api.recoverPending(t.Context())
	require.Equal(t, irisRecoveryMaxJobs, started)

	// A job whose record is gone would otherwise be looked up forever.
	api = newIrisGenerationFixture(t, &stubIrisProvider{})
	require.NoError(t, api.enqueuePending(t.Context(), irisJobRecord{ID: "job_gone", OrgID: "org_local"}))
	_, _ = api.recoverPending(t.Context())
	pending, err := api.listPending(t.Context())
	require.NoError(t, err)
	require.Empty(t, pending)
}

func TestIrisJobContinuesTheProviderJobAfterAnInterruption(t *testing.T) {
	for _, test := range []struct {
		name    string
		gone    bool
		submits int32
	}{
		{"fal still has it", false, 1},
		{"fal no longer has it", true, 2},
	} {
		t.Run(test.name, func(t *testing.T) {
			var submits atomic.Int32
			var finished atomic.Bool
			ctx, interrupt := context.WithCancelCause(t.Context())
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				switch {
				case r.Method == http.MethodPost:
					id := "req_" + string(rune('0'+submits.Add(1)))
					_ = json.NewEncoder(w).Encode(map[string]any{
						"request_id": id, "status_url": "http://" + r.Host + "/status/" + id, "response_url": "http://" + r.Host + "/result/" + id,
					})
				case strings.HasPrefix(r.URL.Path, "/status/"):
					if !finished.Load() {
						_ = json.NewEncoder(w).Encode(map[string]any{"status": "IN_PROGRESS"})
						interrupt(background.ErrInterrupted)
						return
					}
					if test.gone && r.URL.Path == "/status/req_1" {
						http.NotFound(w, r)
						return
					}
					_ = json.NewEncoder(w).Encode(map[string]any{"status": "COMPLETED"})
				default:
					_ = json.NewEncoder(w).Encode(map[string]any{"images": []map[string]any{{"url": "https://cdn.fal.ai/out.png"}}})
				}
			}))
			t.Cleanup(server.Close)
			client, err := fal.NewClientWithHTTPClient(fal.Config{APIKey: "fal-test", QueueBaseURL: server.URL, PollInterval: time.Millisecond}, server.Client())
			require.NoError(t, err)
			api := newIrisGenerationFixture(t, &irisCompositeProvider{
				fal: client,
				fetch: func(context.Context, string) ([]byte, string, error) {
					return []byte("png"), "image/png", nil
				},
			})
			api.run = func(func()) {}
			instance := &irisTestInstance{irisGenerationAPI: api}
			jobID := instance.submit(t, irisTestKey)

			api.runJob(ctx, "org_local", jobID)
			job := instance.stored(t, jobID)
			require.Equal(t, "queued", job.Status)
			require.NotNil(t, job.ProviderJob)
			require.Equal(t, "req_1", job.ProviderJob.ID)
			public := irisRequest(api, http.MethodGet, irisTestPath+"/jobs/"+jobID, nil).Body.String()
			for _, internal := range []string{"req_1", "providerJob", "attempts"} {
				require.NotContains(t, public, internal)
			}

			finished.Store(true)
			api.runJob(t.Context(), "org_local", jobID)
			require.Equal(t, "succeeded", instance.stored(t, jobID).Status)
			require.Equal(t, test.submits, submits.Load())
		})
	}
}

func TestIrisJobCanceledWhileTheProviderStartsStaysCanceled(t *testing.T) {
	api := newIrisGenerationFixture(t, nil)
	instance := &irisTestInstance{irisGenerationAPI: api}
	api.provider = irisProviderFunc(func(_ context.Context, req irisProviderRequest) ([]irisProviderOutput, error) {
		pending, err := api.listPending(t.Context())
		require.NoError(t, err)
		require.Len(t, pending, 1)
		canceled := irisRequest(api, http.MethodPost, irisTestPath+"/jobs/"+pending[0].JobID+"/cancel", nil)
		require.Equal(t, http.StatusOK, canceled.Code)
		req.started(irisProviderJob{Provider: irisProviderFal, Endpoint: "e", ID: "req_1"})
		return irisTestImage, nil
	})
	jobID := instance.submit(t, irisTestKey)
	require.Equal(t, "canceled", instance.stored(t, jobID).Status)
}

type irisProviderFunc func(context.Context, irisProviderRequest) ([]irisProviderOutput, error)

func (f irisProviderFunc) Generate(ctx context.Context, req irisProviderRequest) ([]irisProviderOutput, error) {
	return f(ctx, req)
}

func TestIrisElevenLabsJobsContinueByID(t *testing.T) {
	for _, test := range []struct {
		model, endpoint, path, start string
	}{
		{"elevenlabs-dubbing", irisDubbingEndpoint, "/v1/dubbing", `{"dubbing_id":"new"}`},
		{"elevenlabs-lipsync", irisLipsyncEndpoint, "/v1/lipsync", `{"lipsync_id":"new"}`},
	} {
		for _, resume := range []string{"", "saved", "expired"} {
			t.Run(test.model+" "+resume, func(t *testing.T) {
				var starts int
				server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
					switch {
					case r.Method == http.MethodPost && r.URL.Path == test.path:
						starts++
						_, _ = w.Write([]byte(test.start))
					case r.URL.Path == test.path+"/expired":
						http.NotFound(w, r)
					case strings.HasSuffix(r.URL.Path, "/audio/fr"):
						w.Header().Set("Content-Type", "video/mp4")
						_, _ = w.Write([]byte("video"))
					case r.Method == http.MethodGet && test.endpoint == irisDubbingEndpoint:
						_, _ = w.Write([]byte(`{"status":"dubbed"}`))
					case r.Method == http.MethodGet:
						_, _ = w.Write([]byte(`{"status":"completed","outputs":{"synced_video":"https://cdn.test/out.mp4"}}`))
					}
				}))
				t.Cleanup(server.Close)
				client, err := elevenlabs.NewClientWithHTTPClient(elevenlabs.Config{APIKey: "test", BaseURL: server.URL}, server.Client())
				require.NoError(t, err)
				model, ok := irisModelByID(test.model)
				require.True(t, ok)
				var started []irisProviderJob
				req := irisProviderRequest{
					Model:   model,
					Inputs:  []irisProviderInput{{Role: "video", Bytes: []byte("in"), ContentType: "video/mp4"}},
					Fields:  irisGenerateRequest{"targetLanguage": "fr"},
					Started: func(job irisProviderJob) { started = append(started, job) },
				}
				if resume != "" {
					req.Resume = &irisProviderJob{Provider: irisProviderElevenLabs, Endpoint: test.endpoint, ID: resume}
				}
				outputs, err := generateElevenLabs(t.Context(), client, func(context.Context, string) ([]byte, string, error) {
					return []byte("video"), "video/mp4", nil
				}, req)
				require.NoError(t, err)
				require.Equal(t, "video", string(outputs[0].Bytes))
				if resume == "saved" {
					require.Zero(t, starts)
					require.Empty(t, started)
					return
				}
				require.Equal(t, 1, starts)
				require.Equal(t, []irisProviderJob{{Provider: irisProviderElevenLabs, Endpoint: test.endpoint, ID: "new"}}, started)
			})
		}
	}
}
