package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"strings"
	"time"

	awsconfig "github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/service/sqs"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
)

const (
	// irisGenerationQueueURLEnv names the variable with the URL of the generation queue.
	irisGenerationQueueURLEnv = "IRIS_GENERATION_QUEUE_URL"

	irisGenerationMessageVersion = 1

	// irisResendAfter is when a message counts as lost although no worker died with it. Jobs may
	// wait longer than this when many are queued; the extra messages then find nothing to do.
	irisResendAfter = 10 * time.Minute
)

// irisGenerationMessage asks a worker to run a job. The job itself is in object storage.
type irisGenerationMessage struct {
	SchemaVersion  int    `json:"schemaVersion"`
	OrganizationID string `json:"organizationId"`
	JobID          string `json:"jobId"`
}

func decodeIrisGenerationMessage(body string) (irisGenerationMessage, error) {
	var message irisGenerationMessage
	if err := json.Unmarshal([]byte(body), &message); err != nil {
		return irisGenerationMessage{}, errors.New("invalid generation message")
	}
	if message.SchemaVersion != irisGenerationMessageVersion || !isIrisKeyPart(message.OrganizationID) || !isIrisKeyPart(message.JobID) {
		return irisGenerationMessage{}, errors.New("unsupported generation message")
	}
	return message, nil
}

// isIrisKeyPart reports whether an ID can be one part of an object key.
func isIrisKeyPart(id string) bool {
	return id != "" && id == strings.TrimSpace(id) && !strings.Contains(id, "/")
}

// newIrisGenerationQueue returns nil when the queue is not configured. Jobs then run in go-svc.
func newIrisGenerationQueue(ctx context.Context) (pipeline.Queue, error) {
	queueURL := strings.TrimSpace(os.Getenv(irisGenerationQueueURLEnv))
	if queueURL == "" {
		return nil, nil
	}
	config, err := awsconfig.LoadDefaultConfig(ctx, awsconfig.WithRegion(strings.TrimSpace(os.Getenv("AWS_REGION"))))
	if err != nil {
		return nil, fmt.Errorf("load AWS configuration: %w", err)
	}
	return &pipeline.SQSQueue{Client: sqs.NewFromConfig(config), QueueURL: queueURL}, nil
}

// enqueueAndStart puts a saved job on the pending list and has it run, by the Lambda or here.
func (api *irisGenerationAPI) enqueueAndStart(ctx context.Context, job irisJobRecord) error {
	if err := api.enqueuePending(ctx, job); err != nil {
		return err
	}
	if api.queue == nil {
		api.start(ctx, func(ctx context.Context) { _ = api.runJob(ctx, job.OrgID, job.ID) })
		return nil
	}
	if err := api.sendJob(ctx, job.OrgID, job.ID); err != nil {
		// The job is saved, so the next sweep sends it.
		slog.WarnContext(ctx, "iris_generation_send_failed", "job_id", job.ID, "error", err)
		cleanupCtx, cancel := irisCleanupContext(ctx)
		defer cancel()
		item, info, loadErr := api.loadPendingItem(cleanupCtx, job.ID)
		if loadErr == nil {
			api.markUnsent(cleanupCtx, item, info)
		}
	}
	return nil
}

// sendJob sends a job's message. The workspace is the message's group, so that one workspace's
// jobs do not hold up the others'.
func (api *irisGenerationAPI) sendJob(ctx context.Context, orgID, jobID string) error {
	body, err := json.Marshal(irisGenerationMessage{SchemaVersion: irisGenerationMessageVersion, OrganizationID: orgID, JobID: jobID})
	if err != nil {
		return err
	}
	return api.queue.Send(ctx, orgID, []string{string(body)})
}

// resend sends a job again when its message or its worker was lost, and reports whether it did.
// lock is the last lease on the job; the caller has checked that nobody holds it now.
func (api *irisGenerationAPI) resend(ctx context.Context, orgID string, item irisPendingJob, lock irisRunLock) (bool, error) {
	stored, info, err := api.loadPendingItem(ctx, item.JobID)
	switch {
	case err == nil:
		item = stored
	case !errors.Is(err, objectstore.ErrNotFound):
		return false, err
	}
	now := api.clock()
	if !irisResendDue(now, item, lock) {
		return false, nil
	}
	// Written first and on condition, so that two sweeps do not both send it.
	item.SentAt = now.Format(time.RFC3339Nano)
	info, err = api.writePendingItem(ctx, item, info)
	if errors.Is(err, objectstore.ErrAlreadyExists) || errors.Is(err, objectstore.ErrNotFound) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	if err := api.sendJob(ctx, orgID, item.JobID); err != nil {
		cleanupCtx, cancel := irisCleanupContext(ctx)
		defer cancel()
		api.markUnsent(cleanupCtx, item, info)
		return false, err
	}
	return true, nil
}

func irisResendDue(now time.Time, item irisPendingJob, lock irisRunLock) bool {
	sent, err := time.Parse(time.RFC3339, item.SentAt)
	if err != nil {
		return true
	}
	// A lease that ran out after the message was sent belonged to a worker that died.
	if until, err := time.Parse(time.RFC3339, lock.Until); err == nil && until.After(sent) {
		return true
	}
	return now.Sub(sent) >= irisResendAfter
}

// markUnsent lets the next sweep send the job.
func (api *irisGenerationAPI) markUnsent(ctx context.Context, item irisPendingJob, info objectstore.Info) {
	item.SentAt = ""
	_, err := api.writePendingItem(ctx, item, info)
	if err != nil && !errors.Is(err, objectstore.ErrAlreadyExists) && !errors.Is(err, objectstore.ErrNotFound) {
		slog.WarnContext(ctx, "iris_generation_mark_unsent_failed", "job_id", item.JobID, "error", err)
	}
}

func (api *irisGenerationAPI) loadPendingItem(ctx context.Context, jobID string) (irisPendingJob, objectstore.Info, error) {
	var item irisPendingJob
	info, err := api.getJSONInfo(ctx, irisPendingKey(jobID), &item)
	return item, info, err
}

// writePendingItem replaces the entry that info describes, or adds one when info is empty.
func (api *irisGenerationAPI) writePendingItem(ctx context.Context, item irisPendingJob, info objectstore.Info) (objectstore.Info, error) {
	input := objectstore.PutInput{Key: irisPendingKey(item.JobID), IfMatch: info.ETag, IfAbsent: info.ETag == ""}
	return api.writeJSON(ctx, input, item)
}
