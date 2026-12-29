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

// RunRecovery starts the jobs that another instance left behind, about every minute until ctx
// ends. It is for go-svc without a queue; with one, a schedule invokes the Lambda. End ctx when a
// shutdown begins, so a stopping instance takes on no jobs.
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
	_, _ = api.recoverPending(ctx) // It logs what fails.
}

// irisSwept counts what one look at the pending jobs did.
type irisSwept struct {
	// Started jobs run in this process, Resent ones were sent to the queue.
	Started int
	Resent  int
	Removed int
	// Failed jobs could not be looked at or sent. The next look tries them again.
	Failed int
}

// recoverPending sees to it that jobs that wait or were cut off run, and forgets those that ended.
func (api *irisGenerationAPI) recoverPending(ctx context.Context) (irisSwept, error) {
	var swept irisSwept
	pending, err := api.listPending(ctx)
	if err != nil {
		if !errors.Is(err, context.Canceled) {
			slog.ErrorContext(ctx, "iris_generation_recover_failed", "error", err)
		}
		return swept, err
	}
	for _, item := range pending {
		if err := ctx.Err(); err != nil {
			return swept, err
		}
		if swept.Started == irisRecoveryMaxJobs {
			break
		}
		if err := api.recoverJob(ctx, item, &swept); err != nil {
			swept.Failed++
			slog.WarnContext(ctx, "iris_generation_recover_job_failed", "job_id", item.JobID, "error", err)
		}
	}
	return swept, nil
}

func (api *irisGenerationAPI) recoverJob(ctx context.Context, item irisPendingJob, swept *irisSwept) error {
	if _, ok := api.inflight.Load(item.JobID); ok {
		return nil
	}
	// Taking the lease decides for certain who runs a job; this only saves the work of trying.
	lock, _, err := api.loadRunLock(ctx, item.JobID)
	if err != nil && !errors.Is(err, objectstore.ErrNotFound) {
		return err
	}
	if lock.heldAt(api.clock()) {
		return nil
	}
	orgID := item.OrgID
	if orgID == "" {
		orgID = item.UserID
	}
	job, err := api.loadJob(ctx, orgID, item.JobID)
	if err != nil && !errors.Is(err, objectstore.ErrNotFound) {
		return err
	}
	switch {
	case err != nil || (job.Status != "queued" && job.Status != "running"):
		if err := api.dequeuePending(ctx, item.JobID); err != nil {
			return err
		}
		swept.Removed++
	case api.queue == nil:
		swept.Started++
		api.start(ctx, func(ctx context.Context) { _ = api.runJob(ctx, orgID, item.JobID) })
	default:
		sent, err := api.resend(ctx, orgID, item, lock)
		if err != nil {
			return err
		}
		if sent {
			swept.Resent++
		}
	}
	return nil
}
