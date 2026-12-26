package pipeline

import (
	"context"
	"fmt"
	"strconv"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/service/sqs"
	"github.com/aws/aws-sdk-go-v2/service/sqs/types"
)

const sqsBatchLimit = 10

// Queue sends message bodies to one SQS queue.
type Queue interface {
	Send(ctx context.Context, groupID string, bodies []string) error
}

// SQSQueue sends to an SQS queue. Each message carries the workspace as its group, so a fair
// queue keeps one workspace's large jobs from holding up the others.
type SQSQueue struct {
	Client   *sqs.Client
	QueueURL string
}

func (q *SQSQueue) Send(ctx context.Context, groupID string, bodies []string) error {
	for offset := 0; offset < len(bodies); offset += sqsBatchLimit {
		end := min(offset+sqsBatchLimit, len(bodies))
		entries := make([]types.SendMessageBatchRequestEntry, 0, end-offset)
		for index, body := range bodies[offset:end] {
			entry := types.SendMessageBatchRequestEntry{
				Id:          aws.String(strconv.Itoa(index)),
				MessageBody: aws.String(body),
			}
			if groupID != "" {
				entry.MessageGroupId = aws.String(groupID)
			}
			entries = append(entries, entry)
		}
		result, err := q.Client.SendMessageBatch(ctx, &sqs.SendMessageBatchInput{
			QueueUrl: aws.String(q.QueueURL),
			Entries:  entries,
		})
		if err != nil {
			return fmt.Errorf("send messages: %w", err)
		}
		if len(result.Failed) > 0 {
			return fmt.Errorf("send messages: %d of %d failed", len(result.Failed), len(entries))
		}
	}
	return nil
}

// RetryAfter makes a received message come back after wait, counted from now, instead of the
// queue's visibility timeout.
func (q *SQSQueue) RetryAfter(ctx context.Context, receiptHandle string, wait time.Duration) error {
	_, err := q.Client.ChangeMessageVisibility(ctx, &sqs.ChangeMessageVisibilityInput{
		QueueUrl:          aws.String(q.QueueURL),
		ReceiptHandle:     aws.String(receiptHandle),
		VisibilityTimeout: int32(wait / time.Second),
	})
	if err != nil {
		return fmt.Errorf("change message visibility: %w", err)
	}
	return nil
}
