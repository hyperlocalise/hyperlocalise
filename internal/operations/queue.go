package operations

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strings"

	awsconfig "github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/service/sqs"
	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
)

// QueueURLEnv names the variable with the URL of the operations queue.
const QueueURLEnv = "OPERATIONS_QUEUE_URL"

const schemaVersion = 1

type message struct {
	SchemaVersion int    `json:"schemaVersion"`
	OperationID   string `json:"operationId"`
}

// Decode reads the operation's ID from a queue message.
func Decode(body string) (string, error) {
	var m message
	if err := json.Unmarshal([]byte(body), &m); err != nil {
		return "", errors.New("invalid operation message")
	}
	if m.SchemaVersion != schemaVersion || uuid.Validate(m.OperationID) != nil {
		return "", errors.New("unsupported operation message")
	}
	return m.OperationID, nil
}

// Publisher asks a worker to do an operation.
type Publisher interface {
	Publish(ctx context.Context, organizationID, operationID string) error
}

// QueuePublisher sends to the operations queue. The workspace is the message's group, so that one
// workspace's operations do not hold up the others'.
type QueuePublisher struct{ Queue pipeline.Queue }

// Publish implements Publisher.
func (p QueuePublisher) Publish(ctx context.Context, organizationID, operationID string) error {
	body, err := json.Marshal(message{SchemaVersion: schemaVersion, OperationID: operationID})
	if err != nil {
		return err
	}
	return p.Queue.Send(ctx, organizationID, []string{string(body)})
}

// PublisherFromEnv returns nil when the queue is not configured. Slow requests are then answered
// when their work is done, whatever the client prefers.
func PublisherFromEnv(ctx context.Context) (Publisher, error) {
	queueURL := strings.TrimSpace(os.Getenv(QueueURLEnv))
	if queueURL == "" {
		return nil, nil
	}
	config, err := awsconfig.LoadDefaultConfig(ctx, awsconfig.WithRegion(strings.TrimSpace(os.Getenv("AWS_REGION"))))
	if err != nil {
		return nil, fmt.Errorf("load AWS configuration: %w", err)
	}
	return QueuePublisher{Queue: &pipeline.SQSQueue{Client: sqs.NewFromConfig(config), QueueURL: queueURL}}, nil
}
