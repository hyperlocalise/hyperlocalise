package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"runtime/debug"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/aws/aws-lambda-go/events"
	"github.com/aws/aws-lambda-go/lambda"
	"github.com/aws/aws-sdk-go-v2/config"
	awssecretsmanager "github.com/aws/aws-sdk-go-v2/service/secretsmanager"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/s3compat"
	secretstore "github.com/hyperlocalise/hyperlocalise/internal/secretsmanager"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog/lambdalog"
	"github.com/jackc/pgx/v5/pgxpool"
)

type databaseConnection struct {
	mu       sync.Mutex
	provider interface {
		Load(context.Context) (string, error)
	}
	pool *pgxpool.Pool
	url  string
}

type batchItemFailure struct {
	ItemIdentifier string `json:"itemIdentifier"`
}

type batchResponse struct {
	BatchItemFailures []batchItemFailure `json:"batchItemFailures"`
}

type memoryInterchangeHandler struct {
	logger   *slog.Logger
	database *databaseConnection
	objects  *objectstore.Registry
}

const (
	databaseConnectionTimeout     = 5 * time.Second
	databaseInitializationTimeout = 10 * time.Second
	interchangeTimeout            = 14 * time.Minute
	// saveFailureTime is what a run leaves of the function's time, so that a run that took too long
	// can still be marked as failed.
	saveFailureTime = 15 * time.Second
	// maxReceives matches the queue's max_receive_count: nothing delivers the message after that.
	maxReceives = 5
)

func (h *memoryInterchangeHandler) Handle(ctx context.Context, event events.SQSEvent) (batchResponse, error) {
	if len(event.Records) == 0 {
		return batchResponse{}, nil
	}
	pool, err := h.currentPool(ctx)
	if err != nil {
		lambdalog.BatchFailed(ctx, h.logger, "memory_interchange_batch_failed", "connect_database", err, len(event.Records))
		return batchResponse{}, err
	}
	failed := make([]batchItemFailure, 0)
	for _, record := range event.Records {
		retry := lambdalog.Message(ctx, h.logger, record, func(ctx context.Context) lambdalog.Result {
			return h.interchangeRecord(ctx, pool, record)
		})
		if retry {
			failed = append(failed, batchItemFailure{ItemIdentifier: record.MessageId})
		}
	}
	return batchResponse{BatchItemFailures: failed}, nil
}

func (h *memoryInterchangeHandler) interchangeRecord(ctx context.Context, pool *pgxpool.Pool, record events.SQSMessage) lambdalog.Result {
	var message memoryInterchangeMessage
	if err := decodeMemoryInterchangeMessage(record.Body, &message); err != nil {
		return lambdalog.Rejected("memory_interchange_message_rejected", "invalid_message", "error", err.Error()).Again()
	}
	servicelog.Identify(ctx, "attempt_id", message.AttemptID)
	servicelog.NoteContext(ctx, "operation", message.Operation)

	runCtx, cancel := context.WithTimeout(ctx, interchangeTimeout)
	defer cancel()
	if deadline, ok := ctx.Deadline(); ok {
		runCtx, cancel = context.WithDeadline(runCtx, deadline.Add(-saveFailureTime))
		defer cancel()
	}
	outcome, err := processMemoryInterchangeRun(runCtx, pool, h.objects, message)
	if err != nil {
		if lambdalog.ReceiveCount(record) >= maxReceives && !isPermanentMemoryInterchangeFailure(err) {
			giveUpMemoryInterchangeRun(ctx, pool, message.AttemptID, err)
		}
		return runFailure(err)
	}
	switch outcome {
	case runNotClaimed:
		return lambdalog.Skipped("memory_interchange_run_skipped", "not_claimed")
	case runHeld:
		// The other delivery may have died or lost the database before it could say how the run
		// ended. Without another delivery nothing would ever pick the run up again.
		return lambdalog.Skipped("memory_interchange_run_skipped", "held").Again()
	default:
		return lambdalog.Completed("memory_interchange_run_completed")
	}
}

// runFailure describes a failed run. A permanent failure is about the file or the request, and its
// text may quote the file, so only its code is logged.
func runFailure(err error) lambdalog.Result {
	var permanent permanentMemoryInterchangeError
	switch {
	case errors.As(err, &permanent):
		return lambdalog.Refused("memory_interchange_run_failed", "run", permanent.code, "permanent", true).Again()
	case errors.Is(err, context.DeadlineExceeded), errors.Is(err, context.Canceled):
		return lambdalog.FailedCode("memory_interchange_run_failed", "run", "timeout", nil, "permanent", false).Again()
	default:
		return lambdalog.Failed("memory_interchange_run_failed", "run", err, "permanent", false).Again()
	}
}

func decodeMemoryInterchangeMessage(body string, message *memoryInterchangeMessage) error {
	if err := jsonUnmarshal([]byte(body), message); err != nil {
		return errors.New("invalid memory interchange message")
	}
	knownVersion := message.SchemaVersion == 1 ||
		(message.SchemaVersion == memoryinterchange.ExportSelectionSchemaVersion && message.Operation == "export")
	if !knownVersion || message.AttemptID == "" || (message.Operation != "import" && message.Operation != "export") {
		return errors.New("unsupported memory interchange message")
	}
	return nil
}

func (h *memoryInterchangeHandler) currentPool(ctx context.Context) (*pgxpool.Pool, error) {
	if h.database == nil {
		return nil, errors.New("database connection is not configured")
	}
	return h.database.currentPool(ctx)
}

func (d *databaseConnection) currentPool(ctx context.Context) (*pgxpool.Pool, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	if d.provider == nil {
		return d.pool, nil
	}
	databaseURL, err := d.provider.Load(ctx)
	if err != nil {
		return nil, fmt.Errorf("load database URL: %w", err)
	}
	if d.pool != nil && databaseURL == d.url {
		return d.pool, nil
	}
	poolConfig, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		return nil, fmt.Errorf("invalid database URL: %w", err)
	}
	poolConfig.MaxConns = 2
	poolConfig.ConnConfig.ConnectTimeout = databaseConnectionTimeout
	pool, err := pgxpool.NewWithConfig(ctx, poolConfig)
	if err != nil {
		return nil, fmt.Errorf("create database connection pool: %w", err)
	}
	pingCtx, cancel := context.WithTimeout(ctx, databaseConnectionTimeout)
	defer cancel()
	if err := pool.Ping(pingCtx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("database connection failed: %w", err)
	}
	if d.pool != nil {
		d.pool.Close()
	}
	d.pool, d.url = pool, databaseURL
	return pool, nil
}

func newRegistry(ctx context.Context) (*objectstore.Registry, error) {
	bucket := strings.TrimSpace(os.Getenv("OBJECT_STORAGE_S3_FILES_BUCKET"))
	if bucket == "" {
		return nil, errors.New("OBJECT_STORAGE_S3_FILES_BUCKET is required")
	}
	region := strings.TrimSpace(os.Getenv("OBJECT_STORAGE_S3_FILES_REGION"))
	if region == "" {
		region = "us-east-1"
	}
	store, err := s3compat.New(ctx, s3compat.Config{Provider: "s3", Bucket: bucket, Region: region, Endpoint: os.Getenv("OBJECT_STORAGE_S3_FILES_ENDPOINT")})
	if err != nil {
		return nil, err
	}
	location := strings.TrimSpace(os.Getenv("OBJECT_STORAGE_DEFAULT_LOCATION"))
	if location == "" {
		location = "s3-files"
	}
	return objectstore.NewRegistry(location, map[string]objectstore.Store{location: store})
}

// limitMemory makes Go free memory before the function reaches its limit, where Lambda would kill it.
// Reading a large file otherwise lets the heap grow to twice what is in use. megabytes is what
// Lambda gives the function; a tenth stays free for memory that Go does not count.
func limitMemory(megabytes string) {
	if limit, err := strconv.ParseInt(megabytes, 10, 64); err == nil && limit > 0 {
		debug.SetMemoryLimit(limit << 20 / 10 * 9)
	}
}

func main() {
	logger := lambdalog.Setup("memory-interchange-lambda")
	limitMemory(os.Getenv("AWS_LAMBDA_FUNCTION_MEMORY_SIZE"))
	secretConfig, err := secretstore.ConfigFromEnv()
	if err != nil {
		lambdalog.Fatal("load_secret_configuration", err)
	}
	awsConfig, err := config.LoadDefaultConfig(context.Background())
	if err != nil {
		lambdalog.Fatal("load_aws_configuration", err)
	}
	loader, err := secretstore.NewLoader(awssecretsmanager.NewFromConfig(awsConfig), secretConfig)
	if err != nil {
		lambdalog.Fatal("configure_secret_loader", err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), databaseInitializationTimeout)
	defer cancel()
	database := &databaseConnection{provider: loader}
	if _, err := database.currentPool(ctx); err != nil {
		lambdalog.Fatal("connect_database", err)
	}
	objects, err := newRegistry(ctx)
	if err != nil {
		lambdalog.Fatal("configure_object_storage", err)
	}
	defer database.pool.Close()
	lambda.Start((&memoryInterchangeHandler{logger: logger, database: database, objects: objects}).Handle)
}
