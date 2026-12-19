package main

import (
	"context"
	"log/slog"
	"sync"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/projectmemory"
)

// masterPromotionTimeout bounds one task chain's promotion into its Master TMs.
const masterPromotionTimeout = 2 * time.Minute

// masterPromotions counts promotions still running after their request answered, so shutdown
// can wait for them.
var masterPromotions sync.WaitGroup

// startMasterPromotion runs autoPromoteFinishedChain after the request answers, so marking a
// task done never waits on a large promotion. A promotion cut short (a timeout or a shutdown)
// is safe: it writes the same units again next time, and the project's settings show what is
// still waiting to be promoted.
func (api *projectAPI) startMasterPromotion(ctx context.Context, actor projectActor, job actionJob) {
	promoteCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), masterPromotionTimeout)
	masterPromotions.Add(1)
	go func() {
		defer masterPromotions.Done()
		defer cancel()
		defer func() {
			if recovered := recover(); recovered != nil {
				slog.ErrorContext(promoteCtx, "master_promotion_panicked", "job_id", job.ID, "panic", recovered)
			}
		}()
		api.autoPromoteFinishedChain(promoteCtx, actor, job)
	}()
}

// waitForMasterPromotions waits for running promotions until ctx ends.
func waitForMasterPromotions(ctx context.Context) {
	done := make(chan struct{})
	go func() {
		masterPromotions.Wait()
		close(done)
	}()
	select {
	case <-done:
	case <-ctx.Done():
		slog.WarnContext(ctx, "master_promotion_shutdown_timeout")
	}
}

// autoPromoteFinishedChain promotes a finished task's approved translations into the project's
// auto-promoting Master TMs when it was the last step of its task chain: no unfinished, uncancelled
// task waits on it. Only the task's strings (its chosen strings, or its file) in its languages are
// promoted. It never fails the caller: errors are logged, and the task stays done.
func (api *projectAPI) autoPromoteFinishedChain(ctx context.Context, actor projectActor, job actionJob) {
	if job.ProjectID == nil || api.pool == nil {
		return
	}
	projectID := *job.ProjectID
	var laterOpen bool
	if err := api.pool.QueryRow(ctx, `
		select exists (
			select 1 from jobs n
			where n.after_job_id = $1 and n.organization_id = $2 and n.status::text <> 'cancelled'
		)`, job.ID, actor.organizationID).Scan(&laterOpen); err != nil {
		slog.ErrorContext(ctx, "master_promotion_chain_check_failed", "job_id", job.ID, "error", err)
		return
	}
	if laterOpen {
		return
	}
	masters, err := projectmemory.MasterMemoryIDs(ctx, api.pool, actor.organizationID, projectID, true)
	if err != nil {
		slog.ErrorContext(ctx, "master_promotion_lookup_failed", "job_id", job.ID, "error", err)
		return
	}
	if len(masters) == 0 {
		return
	}
	scope, ok, err := api.taskPromotionScope(ctx, actor.organizationID, job)
	if err != nil {
		slog.ErrorContext(ctx, "master_promotion_scope_failed", "job_id", job.ID, "error", err)
		return
	}
	if !ok {
		return
	}
	result := projectmemory.PromoteToMastersBestEffort(ctx, api.pool, actor.organizationID, projectID, scope, true)
	actorKind, credentialID := actor.activityActor()
	for _, promoted := range result.Memories {
		api.publishActivity(ctx, activityLogEventInput{
			ActorCredentialID: credentialID,
			ActorKind:         actorKind,
			ActorUserID:       actor.userID,
			EventType:         "translation_memory_promoted",
			OrganizationID:    actor.organizationID,
			Payload: map[string]any{
				"projectId": projectID, "resourceId": promoted.MemoryID, "trigger": "auto", "jobId": job.ID,
				"translations": result.Translations, "units": promoted.Units,
			},
			TargetID:   promoted.MemoryID,
			TargetKind: "translation_memory",
		})
	}
}

// taskPromotionScope is the strings and languages a task covers: its chosen strings, or else its
// file. ok is false for a task with neither, which promotes nothing.
func (api *projectAPI) taskPromotionScope(ctx context.Context, organizationID string, job actionJob) (projectmemory.PromoteScope, bool, error) {
	scope := projectmemory.PromoteScope{TargetLocales: job.TargetLocales}
	if len(scope.TargetLocales) == 0 {
		return scope, false, nil
	}
	rows, err := api.pool.Query(ctx, `select translation_key_id::text from translation_job_keys where job_id = $1`, job.ID)
	if err != nil {
		return scope, false, err
	}
	defer rows.Close()
	for rows.Next() {
		var keyID string
		if err := rows.Scan(&keyID); err != nil {
			return scope, false, err
		}
		scope.KeyIDs = append(scope.KeyIDs, keyID)
	}
	if err := rows.Err(); err != nil {
		return scope, false, err
	}
	if len(scope.KeyIDs) > 0 {
		return scope, true, nil
	}
	var fileID *string
	err = api.pool.QueryRow(ctx, `
		select sf.id::text from jobs j
		`+taskFileJoinSQL+`
		where j.id = $1 and j.organization_id = $2
			and coalesce(j.input_payload->>'sourceFileId', '') <> ''
		limit 1`, job.ID, organizationID).Scan(&fileID)
	if errorsIsNoRows(err) || (err == nil && fileID == nil) {
		return scope, false, nil
	}
	if err != nil {
		return scope, false, err
	}
	scope.SourceFileID = *fileID
	return scope, true, nil
}
