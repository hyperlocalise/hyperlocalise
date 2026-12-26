package main

import (
	"bytes"
	"context"
	"errors"
	"log/slog"
	"strings"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/joblifecycle"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
)

type fakeStore struct {
	chunks   []pipeline.ChunkRef
	stalled  []pipeline.RunRef
	resend   []pipeline.RunRef
	stuck    []stuckRun
	chunkErr error
	marked   map[string]string
	failed   []failedJobs
}

func (s *fakeStore) CloseAbandonedRuns(context.Context) (int64, error) { return 2, nil }
func (s *fakeStore) ChunksToResend(context.Context) ([]pipeline.ChunkRef, error) {
	return s.chunks, s.chunkErr
}

func (s *fakeStore) StalledRuns(context.Context) ([]pipeline.RunRef, error) { return s.stalled, nil }

func (s *fakeStore) FinishesToResend(context.Context) ([]pipeline.RunRef, error) {
	return s.resend, nil
}
func (s *fakeStore) RunsToFail(context.Context) ([]stuckRun, error) { return s.stuck, nil }
func (s *fakeStore) FailedJobs(context.Context, time.Duration) ([]failedJobs, error) {
	return s.failed, nil
}

func (s *fakeStore) MarkRun(_ context.Context, jobID, _ string, status string) error {
	if s.marked == nil {
		s.marked = map[string]string{}
	}
	s.marked[jobID] = status
	return nil
}

type fakeQueue struct {
	groups []string
	bodies []string
}

func (q *fakeQueue) Send(_ context.Context, groupID string, bodies []string) error {
	q.groups = append(q.groups, groupID)
	q.bodies = append(q.bodies, bodies...)
	return nil
}

type fakeFailer struct {
	inputs []joblifecycle.FailInput
	err    map[string]error
}

func (f *fakeFailer) Fail(_ context.Context, input joblifecycle.FailInput) (joblifecycle.StoredJob, error) {
	f.inputs = append(f.inputs, input)
	return joblifecycle.StoredJob{}, f.err[input.JobID]
}

func run(id string) pipeline.RunRef {
	return pipeline.RunRef{JobID: id, RunID: "ftp-" + id, OrganizationID: "org-" + id}
}

func TestSweepResendsChunksAndFinishesAndFailsStuckRuns(t *testing.T) {
	store := &fakeStore{
		chunks: []pipeline.ChunkRef{
			{RunRef: run("a"), ChunkID: "c1"},
			{RunRef: run("a"), ChunkID: "c2"},
			{RunRef: run("b"), ChunkID: "c3"},
		},
		stalled: []pipeline.RunRef{run("c")},
		resend:  []pipeline.RunRef{run("d")},
		stuck: []stuckRun{
			{RunRef: run("e"), ProjectID: "p", Status: pipeline.RunPreparing},
			{RunRef: run("f"), ProjectID: "p", Status: pipeline.RunFinishing},
			{RunRef: run("g"), ProjectID: "p", Status: pipeline.RunFinishing},
		},
	}
	chunks, finish := &fakeQueue{}, &fakeQueue{}
	failer := &fakeFailer{err: map[string]error{"g": joblifecycle.ErrNotOwned}}
	var logs bytes.Buffer
	handler := &sweepHandler{logger: slog.New(slog.NewJSONHandler(&logs, nil)), store: store, chunks: chunks, finish: finish, jobs: failer}

	result, err := handler.Handle(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if result != (sweepResult{Closed: 2, ChunksResent: 3, Stalled: 1, FinishesResent: 1, Failed: 2}) {
		t.Fatalf("unexpected result %+v", result)
	}
	if len(chunks.groups) != 2 || chunks.groups[0] != "org-a" || chunks.groups[1] != "org-b" ||
		chunks.bodies[0] != `{"version":1,"jobId":"a","chunkId":"c1","workflowRunId":"ftp-a"}` {
		t.Fatalf("chunks sent by workspace: %v %v", chunks.groups, chunks.bodies)
	}
	if len(finish.bodies) != 2 || finish.bodies[0] != `{"version":1,"jobId":"c","runId":"ftp-c"}` || finish.groups[1] != "org-d" {
		t.Fatalf("finish messages: %v %v", finish.groups, finish.bodies)
	}
	if failer.inputs[0].Code != codePrepareTimedOut || failer.inputs[1].Code != codeFinishTimedOut || failer.inputs[0].WorkflowRunID != "ftp-e" {
		t.Fatalf("fail inputs: %+v", failer.inputs)
	}
	if store.marked["e"] != pipeline.RunFailed || store.marked["f"] != pipeline.RunFailed || store.marked["g"] != pipeline.RunCancelled {
		t.Fatalf("run statuses: %v", store.marked)
	}
	for _, want := range []string{
		`"event":"file_translation.sweep.completed"`,
		`"msg":"file_translation.run.chunks_resent","organization_id":"org-a","job_id":"a","run_id":"ftp-a","chunks":2`,
		`"msg":"file_translation.run.finish_resent","organization_id":"org-c","job_id":"c","run_id":"ftp-c","reason":"stalled"`,
		`"msg":"file_translation.run.timed_out","organization_id":"org-e","job_id":"e","run_id":"ftp-e","project_id":"p"`,
	} {
		if !strings.Contains(logs.String(), want) {
			t.Fatalf("expected %s in the logs: %s", want, logs.String())
		}
	}
}

func TestSweepKeepsGoingAfterAFailedPart(t *testing.T) {
	store := &fakeStore{chunkErr: errors.New("db down"), stalled: []pipeline.RunRef{run("c")}}
	finish := &fakeQueue{}
	var logs bytes.Buffer
	handler := &sweepHandler{logger: slog.New(slog.NewJSONHandler(&logs, nil)), store: store, chunks: &fakeQueue{}, finish: finish, jobs: &fakeFailer{}}

	_, err := handler.Handle(context.Background())
	if err == nil {
		t.Fatal("expected the sweep to report the failed part")
	}
	if len(finish.bodies) != 1 {
		t.Fatalf("expected the finish to be sent anyway, got %v", finish.bodies)
	}
	if !strings.Contains(logs.String(), `"event":"file_translation.sweep.failed"`) || !strings.Contains(logs.String(), `"phase":"find_chunks"`) {
		t.Fatalf("expected the failed part in the summary: %s", logs.String())
	}
	if strings.Contains(logs.String(), "db down") {
		t.Fatalf("logs must not carry raw errors: %s", logs.String())
	}
}
