package main

import (
	"context"
	"errors"
	"log/slog"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/background"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
)

// The instance that runs a job holds a short lease on it and renews the lease until the job ends.
// When the instance goes away, however suddenly, the lease runs out and another one takes the job.

const (
	irisLeaseDuration = time.Minute
	// irisLeaseRenewEvery leaves three tries before the lease runs out.
	irisLeaseRenewEvery = 15 * time.Second
	// irisLeaseWriteTimeout fits between two renewals.
	irisLeaseWriteTimeout = 10 * time.Second
)

// errIrisLeaseLost is the cause of a run's context that ended because another instance may have
// the job now. Such a run must not save anything.
var errIrisLeaseLost = errors.New("the lease on the generation job was lost")

// irisRunLock is the stored lease. One without an Owner was written by an older version, which
// took it once for the whole run.
type irisRunLock struct {
	Until string `json:"until"`
	Owner string `json:"owner,omitempty"`
}

func (lock irisRunLock) heldAt(now time.Time) bool {
	until, err := time.Parse(time.RFC3339, lock.Until)
	return err == nil && until.After(now)
}

type irisRunLease struct {
	api   *irisGenerationAPI
	jobID string
	owner string
	// end stops the run, with errIrisLeaseLost when the lease was lost.
	end context.CancelCauseFunc
	// stopRenewing ends the renewals and waits for the last one.
	stopRenewing func()

	mu      sync.Mutex
	etag    string
	expires time.Time
	lost    bool
}

// acquireRunLease takes the job for this instance. It returns objectstore.ErrAlreadyExists when
// another one has it. The returned context ends when the lease is lost. The caller must release
// the lease.
func (api *irisGenerationAPI) acquireRunLease(ctx context.Context, jobID string) (context.Context, *irisRunLease, error) {
	lease := &irisRunLease{api: api, jobID: jobID, owner: uuid.NewString()}
	if err := lease.take(ctx); err != nil {
		if !errors.Is(err, objectstore.ErrAlreadyExists) && ctx.Err() == nil {
			slog.WarnContext(ctx, "iris_generation_lease_failed", "job_id", jobID, "error", err)
		}
		return ctx, nil, err
	}
	runCtx, end := context.WithCancelCause(ctx)
	lease.end = end
	// The renewals go on while an interrupted or timed out run still saves its result.
	renewCtx, stop := context.WithCancel(context.WithoutCancel(ctx))
	done := make(chan struct{})
	go func() {
		defer close(done)
		defer func() {
			if recovered := recover(); recovered != nil {
				background.LogPanic(renewCtx, "iris_generation_lease_renew", recovered, "job_id", jobID)
				// Nothing renews the lease any more, so another instance will take the job.
				lease.lose()
			}
		}()
		lease.keepRenewing(renewCtx)
	}()
	lease.stopRenewing = func() {
		stop()
		<-done
	}
	return runCtx, lease, nil
}

// take writes the lock when there is none, or replaces one that ran out. It returns
// objectstore.ErrAlreadyExists when another instance has the job.
func (l *irisRunLease) take(ctx context.Context) error {
	err := l.write(ctx, objectstore.PutInput{IfAbsent: true})
	if !errors.Is(err, objectstore.ErrAlreadyExists) {
		return err
	}
	lock, info, readErr := l.api.loadRunLock(ctx, l.jobID)
	if readErr != nil {
		return readErr
	}
	if lock.heldAt(l.api.clock()) {
		return err
	}
	// Only one instance can replace this exact lock.
	return l.write(ctx, objectstore.PutInput{IfMatch: info.ETag})
}

func (l *irisRunLease) keepRenewing(ctx context.Context) {
	ticker := time.NewTicker(irisLeaseRenewEvery)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
		if !l.confirm(ctx) {
			return
		}
	}
}

// confirm renews the lease and reports whether this instance still has the job. When the store
// does not answer, the lease holds until the next renewal would come too late.
func (l *irisRunLease) confirm(ctx context.Context) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.lost {
		return false
	}
	writeCtx, cancel := context.WithTimeout(ctx, irisLeaseWriteTimeout)
	defer cancel()
	err := l.write(writeCtx, objectstore.PutInput{IfMatch: l.etag})
	if err == nil {
		return true
	}
	taken := errors.Is(err, objectstore.ErrAlreadyExists) || errors.Is(err, objectstore.ErrNotFound)
	if !taken && time.Until(l.expires) > irisLeaseRenewEvery {
		return true
	}
	if ctx.Err() != nil && !taken {
		// Released while renewing.
		return time.Until(l.expires) > 0
	}
	l.lost = true
	slog.WarnContext(ctx, "iris_generation_lease_lost", "job_id", l.jobID, "error", err)
	l.end(errIrisLeaseLost)
	return false
}

// lose stops the run before it saves anything.
func (l *irisRunLease) lose() {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.lost = true
	l.end(errIrisLeaseLost)
}

func (l *irisRunLease) isLost() bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.lost
}

// write puts a lock of this owner in the store on the given condition.
func (l *irisRunLease) write(ctx context.Context, condition objectstore.PutInput) error {
	written := time.Now()
	condition.Key = irisRunLockKey(l.jobID)
	lock := irisRunLock{Until: l.api.clock().Add(irisLeaseDuration).Format(time.RFC3339Nano), Owner: l.owner}
	info, err := l.api.writeJSON(ctx, condition, lock)
	if err == nil {
		l.etag, l.expires = info.ETag, written.Add(irisLeaseDuration)
		return nil
	}
	if !errors.Is(err, objectstore.ErrAlreadyExists) {
		return err
	}
	// An earlier write may have arrived although its answer did not. The lock is ours then.
	current, info, readErr := l.api.loadRunLock(ctx, l.jobID)
	if readErr != nil {
		if errors.Is(readErr, objectstore.ErrNotFound) {
			return err
		}
		return readErr
	}
	if current.Owner != l.owner {
		return err
	}
	until, parseErr := time.Parse(time.RFC3339, current.Until)
	if parseErr != nil {
		return err
	}
	l.etag, l.expires = info.ETag, written.Add(until.Sub(l.api.clock()))
	return nil
}

// release gives the job up, so another instance can take it at once. A lease that is lost, or
// about to run out, is left alone: the delete could remove another instance's lock.
func (l *irisRunLease) release() {
	l.stopRenewing()
	l.end(nil)
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.lost || time.Until(l.expires) < 2*irisCleanupTimeout {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), irisCleanupTimeout)
	defer cancel()
	if err := l.api.deleteObject(ctx, irisRunLockKey(l.jobID)); err != nil {
		slog.WarnContext(ctx, "iris_generation_lease_release_failed", "job_id", l.jobID, "error", err)
	}
}

func (api *irisGenerationAPI) loadRunLock(ctx context.Context, jobID string) (irisRunLock, objectstore.Info, error) {
	var lock irisRunLock
	info, err := api.getJSONInfo(ctx, irisRunLockKey(jobID), &lock)
	return lock, info, err
}
