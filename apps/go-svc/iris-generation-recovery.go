package main

import (
	"context"
	"errors"
	"log/slog"
	"math/rand/v2"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/background"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
)

const (
	// irisRecoveryInterval is about how often each instance looks for jobs nobody runs.
	irisRecoveryInterval = time.Minute
	// irisRecoveryJitter keeps the instances of one deploy from looking at the same moment.
	irisRecoveryJitter  = 10 * time.Second
	irisRecoveryTimeout = 45 * time.Second
	// irisRecoveryMaxJobs is how many jobs one look may start, so the first instance to find
	// many leaves some to the others.
	irisRecoveryMaxJobs = 5
)

// RunRecovery starts the jobs that another instance left behind, now and then about every minute,
// until ctx ends. End ctx when a shutdown begins, so a stopping instance takes on no jobs.
func (api *irisGenerationAPI) RunRecovery(ctx context.Context) {
	for {
		api.recoverOnce(ctx)
		wait := irisRecoveryInterval - irisRecoveryJitter + rand.N(2*irisRecoveryJitter)
		select {
		case <-ctx.Done():
			return
		case <-time.After(wait):
		}
	}
}

func (api *irisGenerationAPI) recoverOnce(ctx context.Context) {
	defer background.Recover(ctx, "iris_generation_recovery")
	ctx, cancel := context.WithTimeout(ctx, irisRecoveryTimeout)
	defer cancel()
	api.recoverPending(ctx)
}

// recoverPending starts jobs that wait or were cut off, and forgets those that ended.
func (api *irisGenerationAPI) recoverPending(ctx context.Context) {
	pending, err := api.listPending(ctx)
	if err != nil {
		if !errors.Is(err, context.Canceled) {
			slog.ErrorContext(ctx, "iris_generation_recover_failed", "error", err)
		}
		return
	}
	started := 0
	for _, item := range pending {
		if started == irisRecoveryMaxJobs || ctx.Err() != nil {
			return
		}
		if api.isRunning(ctx, item.JobID) {
			continue
		}
		orgID := item.OrgID
		if orgID == "" {
			orgID = item.UserID
		}
		job, err := api.loadJob(ctx, orgID, item.JobID)
		if err != nil && !errors.Is(err, objectstore.ErrNotFound) {
			slog.WarnContext(ctx, "iris_generation_recover_job_failed", "job_id", item.JobID, "error", err)
			continue
		}
		if err == nil && (job.Status == "queued" || job.Status == "running") {
			started++
			api.start(ctx, func(ctx context.Context) { api.runJob(ctx, orgID, item.JobID) })
			continue
		}
		if err := api.dequeuePending(ctx, item.JobID); err != nil {
			slog.WarnContext(ctx, "iris_generation_dequeue_failed", "job_id", item.JobID, "error", err)
		}
	}
}

// isRunning reports whether this or another instance has the job. Taking the lease decides that
// for certain; this only saves the work of trying.
func (api *irisGenerationAPI) isRunning(ctx context.Context, jobID string) bool {
	if _, ok := api.inflight.Load(jobID); ok {
		return true
	}
	lock, _, err := api.loadRunLock(ctx, jobID)
	return err == nil && lock.heldAt(api.clock())
}
