package evals

import (
	"context"
	"fmt"
	"os"
	"strings"

	awsconfig "github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/service/sqs"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
)

// QueueURLEnv names the variable with the URL of the eval queue.
const QueueURLEnv = "EVAL_QUEUE_URL"

// Publisher asks apps/eval-lambda to work on a run.
type Publisher interface {
	Publish(ctx context.Context, message Message) error
}

type sqsPublisher struct{ queue *pipeline.SQSQueue }

// PublisherFromEnv returns nil when the queue is not configured. Runs are then refused; the rest of
// the service starts as usual.
func PublisherFromEnv(ctx context.Context) (Publisher, error) {
	queueURL := strings.TrimSpace(os.Getenv(QueueURLEnv))
	if queueURL == "" {
		return nil, nil
	}
	config, err := awsconfig.LoadDefaultConfig(ctx, awsconfig.WithRegion(strings.TrimSpace(os.Getenv("AWS_REGION"))))
	if err != nil {
		return nil, fmt.Errorf("load AWS configuration: %w", err)
	}
	return &sqsPublisher{queue: &pipeline.SQSQueue{Client: sqs.NewFromConfig(config), QueueURL: queueURL}}, nil
}

func (p *sqsPublisher) Publish(ctx context.Context, message Message) error {
	body, err := message.Encode()
	if err != nil {
		return err
	}
	return p.queue.Send(ctx, message.RunID, []string{body})
}
