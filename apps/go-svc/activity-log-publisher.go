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

	"github.com/aws/aws-sdk-go-v2/aws"
	awsconfig "github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/service/sqs"
	"github.com/aws/aws-sdk-go-v2/service/sqs/types"
	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/activitylog"
	"github.com/jackc/pgx/v5"
)

const (
	activityLogQueueURLEnv    = "ACTIVITY_LOG_QUEUE_URL"
	activityLogPublishTimeout = 2 * time.Second
	// Leaves half of the publish time for the queue.
	activityLogInsertTimeout = time.Second
)

type activityLogEventInput struct {
	ActorCredentialID string
	ActorKind         string
	ActorUserID       string
	EventType         string
	OrganizationID    string
	Payload           map[string]any
	TargetID          string
	TargetKind        string
}

type activityLogPublisher interface {
	// Publish saves an event for a change that has already committed.
	Publish(context.Context, activityLogEventInput) error
	// Record saves an event through db, the transaction that makes the change, so both are saved
	// or neither is. After an error the caller must roll back.
	Record(ctx context.Context, db activitylog.Executor, input activityLogEventInput) error
}

// databaseActivityLog writes events straight to organization_activity_events. The queue is only
// for an event the database did not take in time.
type databaseActivityLog struct {
	db    activitylog.Executor
	queue *sqsActivityLogPublisher
}

func (l *databaseActivityLog) Publish(ctx context.Context, input activityLogEventInput) error {
	event, err := newActivityLogEvent(input)
	if err != nil {
		return err
	}
	insertErr := errors.New("database is not configured")
	if l.db != nil {
		insertCtx, cancel := context.WithTimeout(ctx, activityLogInsertTimeout)
		insertErr = activitylog.NewStore(l.db).Insert(insertCtx, event)
		cancel()
		if insertErr == nil {
			return nil
		}
	}
	if l.queue == nil {
		return fmt.Errorf("insert activity event: %w", insertErr)
	}
	slog.WarnContext(ctx, "activity_log_insert_failed",
		"event_type", input.EventType,
		"organization_id", input.OrganizationID,
		"target_id", input.TargetID,
		"target_kind", input.TargetKind,
		"error", insertErr,
	)
	// The event keeps its id, so it is saved once even if the insert did go through.
	if err := l.queue.Send(ctx, event); err != nil {
		return errors.Join(fmt.Errorf("insert activity event: %w", insertErr), err)
	}
	return nil
}

func (l *databaseActivityLog) Record(ctx context.Context, db activitylog.Executor, input activityLogEventInput) error {
	event, err := newActivityLogEvent(input)
	if err != nil {
		return err
	}
	if err := activitylog.NewStore(db).Insert(ctx, event); err != nil {
		return fmt.Errorf("insert activity event: %w", err)
	}
	return nil
}

func newActivityLogEvent(input activityLogEventInput) (activitylog.Event, error) {
	payload, err := json.Marshal(input.Payload)
	if err != nil {
		return activitylog.Event{}, fmt.Errorf("marshal activity log payload: %w", err)
	}
	actorKind := strings.TrimSpace(input.ActorKind)
	if actorKind == "" {
		actorKind = "user"
	}
	event := activitylog.Event{
		ActorKind:      actorKind,
		CreatedAt:      time.Now().UTC().Format(time.RFC3339Nano),
		EventType:      input.EventType,
		ID:             uuid.NewString(),
		OrganizationID: input.OrganizationID,
		Payload:        payload,
		TargetID:       input.TargetID,
		TargetKind:     input.TargetKind,
	}
	if userID := strings.TrimSpace(input.ActorUserID); userID != "" {
		event.ActorUserID = aws.String(userID)
	}
	if credentialID := strings.TrimSpace(input.ActorCredentialID); credentialID != "" {
		event.ActorCredentialID = aws.String(credentialID)
	}
	if err := activitylog.ValidateMessage(activityLogMessage(event)); err != nil {
		return activitylog.Event{}, fmt.Errorf("validate activity log message: %w", err)
	}
	return event, nil
}

func activityLogMessage(event activitylog.Event) activitylog.Message {
	return activitylog.Message{
		Event:         event,
		MessageType:   activitylog.MessageType,
		SchemaVersion: activitylog.SchemaVersion,
	}
}

type activityLogSQSClient interface {
	SendMessage(context.Context, *sqs.SendMessageInput, ...func(*sqs.Options)) (*sqs.SendMessageOutput, error)
	GetQueueAttributes(context.Context, *sqs.GetQueueAttributesInput, ...func(*sqs.Options)) (*sqs.GetQueueAttributesOutput, error)
}

type sqsActivityLogPublisher struct {
	client   activityLogSQSClient
	initErr  error
	queueURL string
}

// newActivityLogQueue returns nil when no queue is configured.
func newActivityLogQueue(ctx context.Context) (*sqsActivityLogPublisher, error) {
	queueURL := strings.TrimSpace(os.Getenv(activityLogQueueURLEnv))
	if queueURL == "" {
		slog.Warn(
			"activity_log_queue_disabled",
			"reason", "missing_queue_url",
			"environment_variable", activityLogQueueURLEnv,
		)
		return nil, nil
	}

	region := strings.TrimSpace(os.Getenv("AWS_REGION"))
	config, err := awsconfig.LoadDefaultConfig(ctx, awsconfig.WithRegion(region))
	if err != nil {
		slog.Error(
			"activity_log_queue_configuration_failed",
			"reason", "load_aws_config",
			"environment_variable", activityLogQueueURLEnv,
			"aws_region", region,
			"error", err,
		)
		publisher := newSQSActivityLogPublisher(nil, queueURL)
		publisher.initErr = fmt.Errorf("load AWS configuration: %w", err)
		return publisher, publisher.initErr
	}

	slog.Info(
		"activity_log_queue_configured",
		"environment_variable", activityLogQueueURLEnv,
		"aws_region", region,
	)
	return newSQSActivityLogPublisher(sqs.NewFromConfig(config), queueURL), nil
}

func newSQSActivityLogPublisher(client activityLogSQSClient, queueURL string) *sqsActivityLogPublisher {
	return &sqsActivityLogPublisher{
		client:   client,
		queueURL: strings.TrimSpace(queueURL),
	}
}

func (p *sqsActivityLogPublisher) Send(ctx context.Context, event activitylog.Event) error {
	if p.initErr != nil {
		return p.initErr
	}
	if p.client == nil {
		return errors.New("activity log SQS client is unavailable")
	}
	body, err := json.Marshal(activityLogMessage(event))
	if err != nil {
		return fmt.Errorf("marshal activity log message: %w", err)
	}
	if _, err := p.client.SendMessage(ctx, &sqs.SendMessageInput{
		MessageBody: aws.String(string(body)),
		QueueUrl:    aws.String(p.queueURL),
	}); err != nil {
		return fmt.Errorf("send activity log message: %w", err)
	}
	return nil
}

func (p *sqsActivityLogPublisher) Ping(ctx context.Context) error {
	if p == nil {
		return nil
	}
	if p.initErr != nil {
		return p.initErr
	}
	if p.client == nil {
		return errors.New("activity log SQS client is unavailable")
	}
	_, err := p.client.GetQueueAttributes(ctx, &sqs.GetQueueAttributesInput{
		QueueUrl: aws.String(p.queueURL),
		AttributeNames: []types.QueueAttributeName{
			types.QueueAttributeNameQueueArn,
		},
	})
	if err != nil {
		return fmt.Errorf("get activity log queue attributes: %w", err)
	}
	return nil
}

func (api *glossaryAPI) publishActivity(ctx context.Context, input activityLogEventInput) {
	publishActivityEvent(ctx, api.activityLog, "glossary", input)
}

func (api *issueSheetAPI) publishActivity(ctx context.Context, input activityLogEventInput) {
	publishActivityEvent(ctx, api.activityLog, "issue_sheet", input)
}

func (api *qaReportAPI) publishActivity(ctx context.Context, input activityLogEventInput) {
	publishActivityEvent(ctx, api.activityLog, "qa_report", input)
}

func (api *dictionaryAPI) publishActivity(ctx context.Context, input activityLogEventInput) {
	publishActivityEvent(ctx, api.activityLog, "dictionary", input)
}

func (api *workspaceAPI) publishActivity(ctx context.Context, input activityLogEventInput) {
	publishActivityEvent(ctx, api.activityLog, "workspace", input)
}

func (api *projectAPI) publishActivity(ctx context.Context, input activityLogEventInput) {
	publishActivityEvent(ctx, api.activityLog, "project", input)
}

func (api *memoryAPI) publishActivity(ctx context.Context, input activityLogEventInput) {
	publishActivityEvent(ctx, api.activityLog, "memory", input)
}

func (api *qaReportAPI) publishQueryCreated(ctx context.Context, actor qaReportActor, projectID string, result promoteFindingResult) {
	if !result.Created {
		return
	}
	api.publishActivity(ctx, activityLogEventInput{
		ActorUserID:    actor.userID,
		EventType:      "query_created",
		OrganizationID: actor.organizationID,
		Payload: map[string]any{
			"identifier": result.Identifier,
			"name":       result.Identifier,
			"projectId":  projectID,
			"queryId":    result.IssueID,
			"source":     "qa_promote",
		},
		TargetID:   result.IssueID,
		TargetKind: "query",
	})
}

// publishActivityEvent saves one activity event for a change that has already committed, so a
// failure is logged and never fails the request. It still saves when the client has disconnected.
// scope names the API in log lines, such as "pipes" or "team".
func publishActivityEvent(ctx context.Context, publisher activityLogPublisher, scope string, input activityLogEventInput) {
	if publisher == nil {
		logActivityEventSkipped(ctx, scope, input)
		return
	}
	publishCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), activityLogPublishTimeout)
	defer cancel()
	if err := publisher.Publish(publishCtx, input); err != nil {
		slog.ErrorContext(ctx, scope+"_activity_log_publish_failed",
			"event_type", input.EventType,
			"organization_id", input.OrganizationID,
			"target_id", input.TargetID,
			"target_kind", input.TargetKind,
			"error", err,
		)
	}
}

// recordActivityEvent saves the event in tx, the transaction that makes the change. Use it for
// changes to access, tokens and workspace settings, and for deletions: they must not happen
// without a record. The caller rolls back on an error.
func recordActivityEvent(ctx context.Context, publisher activityLogPublisher, scope string, tx pgx.Tx, input activityLogEventInput) error {
	if publisher == nil {
		logActivityEventSkipped(ctx, scope, input)
		return nil
	}
	if err := publisher.Record(ctx, tx, input); err != nil {
		return fmt.Errorf("record %s activity: %w", input.EventType, err)
	}
	return nil
}

func logActivityEventSkipped(ctx context.Context, scope string, input activityLogEventInput) {
	slog.WarnContext(ctx, scope+"_activity_log_publish_skipped",
		"reason", "publisher_disabled",
		"event_type", input.EventType,
		"organization_id", input.OrganizationID,
		"target_id", input.TargetID,
		"target_kind", input.TargetKind,
	)
}
