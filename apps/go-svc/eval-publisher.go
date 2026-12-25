package main

import (
	"context"
	"fmt"
	"log/slog"
	"os"
	"strings"

	awsconfig "github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/service/sqs"
	"github.com/hyperlocalise/hyperlocalise/internal/evals"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
)

const evalQueueURLEnv = "EVAL_QUEUE_URL"

// evalPublisher asks apps/eval-lambda to work on a run.
type evalPublisher interface {
	Publish(ctx context.Context, message evals.Message) error
}

type sqsEvalPublisher struct{ queue *pipeline.SQSQueue }

// newEvalPublisher returns nil when the queue is not configured. Runs are then refused; the rest of
// the service starts as usual.
func newEvalPublisher(ctx context.Context) (evalPublisher, error) {
	queueURL := strings.TrimSpace(os.Getenv(evalQueueURLEnv))
	if queueURL == "" {
		slog.Warn("eval_publisher_disabled", "reason", "missing_queue_url", "environment_variable", evalQueueURLEnv)
		return nil, nil
	}
	config, err := awsconfig.LoadDefaultConfig(ctx, awsconfig.WithRegion(strings.TrimSpace(os.Getenv("AWS_REGION"))))
	if err != nil {
		return nil, fmt.Errorf("load AWS configuration: %w", err)
	}
	return &sqsEvalPublisher{queue: &pipeline.SQSQueue{Client: sqs.NewFromConfig(config), QueueURL: queueURL}}, nil
}

func (p *sqsEvalPublisher) Publish(ctx context.Context, message evals.Message) error {
	body, err := message.Encode()
	if err != nil {
		return err
	}
	return p.queue.Send(ctx, message.RunID, []string{body})
}
