package main

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/service/sqs"
	"github.com/hyperlocalise/hyperlocalise/internal/activitylog"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/joblifecycle"
)

// activityLogQueueURLEnv is the activity log queue, as go-svc names it.
const activityLogQueueURLEnv = "ACTIVITY_LOG_QUEUE_URL"

type sqsSender interface {
	SendMessage(ctx context.Context, params *sqs.SendMessageInput, optFns ...func(*sqs.Options)) (*sqs.SendMessageOutput, error)
}

// sqsActivityPublisher sends joblifecycle's activity events (a follow-up job created, or one that
// could not be queued) to the activity log queue, as go-svc's publisher does.
type sqsActivityPublisher struct {
	client   sqsSender
	queueURL string
	now      func() time.Time
	newID    func() string
}

func (p *sqsActivityPublisher) PublishActivity(ctx context.Context, input joblifecycle.ActivityEvent) error {
	payload, err := json.Marshal(input.Payload)
	if err != nil {
		return fmt.Errorf("marshal activity payload: %w", err)
	}
	actorKind := strings.TrimSpace(input.ActorKind)
	if actorKind == "" {
		actorKind = "user"
	}
	message := activitylog.Message{
		Event: activitylog.Event{
			ActorCredentialID: input.ActorCredentialID,
			ActorKind:         actorKind,
			ActorUserID:       input.ActorUserID,
			CreatedAt:         p.now().UTC().Format(time.RFC3339Nano),
			EventType:         input.EventType,
			ID:                p.newID(),
			OrganizationID:    input.OrganizationID,
			Payload:           payload,
			TargetID:          input.TargetID,
			TargetKind:        input.TargetKind,
		},
		MessageType:   activitylog.MessageType,
		SchemaVersion: activitylog.SchemaVersion,
	}
	if err := activitylog.ValidateMessage(message); err != nil {
		return fmt.Errorf("validate activity message: %w", err)
	}
	body, err := json.Marshal(message)
	if err != nil {
		return fmt.Errorf("marshal activity message: %w", err)
	}
	if _, err := p.client.SendMessage(ctx, &sqs.SendMessageInput{
		MessageBody: aws.String(string(body)),
		QueueUrl:    aws.String(p.queueURL),
	}); err != nil {
		return fmt.Errorf("send activity message: %w", err)
	}
	return nil
}
