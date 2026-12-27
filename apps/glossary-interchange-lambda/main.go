package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/aws/aws-lambda-go/events"
	"github.com/aws/aws-lambda-go/lambda"
	"github.com/aws/aws-sdk-go-v2/config"
	awssecretsmanager "github.com/aws/aws-sdk-go-v2/service/secretsmanager"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/s3compat"
	secretstore "github.com/hyperlocalise/hyperlocalise/internal/secretsmanager"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog/lambdalog"
	"github.com/jackc/pgx/v5/pgxpool"
)

type interchangeMessage struct {
	SchemaVersion int    `json:"schemaVersion"`
	RunID         string `json:"runId"`
	Operation     string `json:"operation"`
}

type glossaryInterchangeHandler struct {
	logger   *slog.Logger
	database *databaseConnection
	objects  *objectstore.Registry
}

type databaseConnection struct {
	mu       sync.Mutex
	provider interface {
		Load(context.Context) (string, error)
	}
	logger      *slog.Logger
	pool        *pgxpool.Pool
	databaseURL string
}

type batchItemFailure struct {
	ItemIdentifier string `json:"itemIdentifier"`
}
type batchResponse struct {
	BatchItemFailures []batchItemFailure `json:"batchItemFailures"`
}

const (
	databaseConnectionTimeout     = 5 * time.Second
	databaseInitializationTimeout = 10 * time.Second
	interchangeTimeout            = 14 * time.Minute
	// saveFailureTime is what a run leaves of the function's time, so that a run that took too long
	// can still be marked as failed.
	saveFailureTime = 10 * time.Second
	// maxReceives matches the queue's max_receive_count: nothing delivers the message after that.
	maxReceives = 5
)

func (h *glossaryInterchangeHandler) Handle(ctx context.Context, event events.SQSEvent) (batchResponse, error) {
	pool, err := h.currentPool(ctx)
	if err != nil {
		lambdalog.BatchFailed(ctx, h.logger, "glossary_interchange_batch_failed", "connect_database", err, len(event.Records))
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

func (h *glossaryInterchangeHandler) interchangeRecord(ctx context.Context, pool *pgxpool.Pool, record events.SQSMessage) lambdalog.Result {
	var message interchangeMessage
	if err := decodeInterchangeMessage(record.Body, &message); err != nil {
		return lambdalog.Rejected("glossary_interchange_message_rejected", "invalid_message", "error", err.Error()).Again()
	}
	servicelog.Identify(ctx, "run_id", message.RunID)
	servicelog.NoteContext(ctx, "operation", message.Operation)

	runCtx, cancel := context.WithTimeout(ctx, interchangeTimeout)
	defer cancel()
	if deadline, ok := ctx.Deadline(); ok {
		runCtx, cancel = context.WithDeadline(runCtx, deadline.Add(-saveFailureTime))
		defer cancel()
	}
	outcome, err := processRun(runCtx, pool, h.objects, message)
	if err != nil {
		if lambdalog.ReceiveCount(record) >= maxReceives && !isPermanentGlossaryInterchangeFailure(err) {
			giveUpRun(ctx, pool, message.RunID, err)
		}
		return runFailure(err)
	}
	switch outcome {
	case runNotClaimed:
		return lambdalog.Skipped("glossary_interchange_run_skipped", "not_claimed")
	case runHeld:
		// The other delivery may have died or lost the database before it could say how the run
		// ended. Without another delivery nothing would ever pick the run up again.
		return lambdalog.Skipped("glossary_interchange_run_skipped", "held").Again()
	case runRefused:
		return lambdalog.Refused("glossary_interchange_run_failed", "run", codeReplaceRequiresValidInput, "permanent", true)
	default:
		return lambdalog.Completed("glossary_interchange_run_completed")
	}
}

// runFailure describes a failed run. A permanent failure is about the file or the request, and its
// text may quote the file, so only its code is logged.
func runFailure(err error) lambdalog.Result {
	var permanent permanentGlossaryInterchangeError
	switch {
	case errors.As(err, &permanent):
		// The failure is already recorded on the run; redelivery cannot change the outcome.
		return lambdalog.Refused("glossary_interchange_run_failed", "run", permanent.code, "permanent", true)
	case errors.Is(err, context.DeadlineExceeded), errors.Is(err, context.Canceled):
		return lambdalog.FailedCode("glossary_interchange_run_failed", "run", "timeout", nil, "permanent", false).Again()
	default:
		return lambdalog.Failed("glossary_interchange_run_failed", "run", err, "permanent", false).Again()
	}
}

func decodeInterchangeMessage(body string, message *interchangeMessage) error {
	if err := json.Unmarshal([]byte(body), message); err != nil {
		return errors.New("invalid glossary interchange message")
	}
	if message.SchemaVersion != 1 || message.RunID == "" || (message.Operation != "import" && message.Operation != "export") {
		return errors.New("unsupported glossary interchange message")
	}
	return nil
}

func (h *glossaryInterchangeHandler) currentPool(ctx context.Context) (*pgxpool.Pool, error) {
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
	if d.pool != nil && databaseURL == d.databaseURL {
		return d.pool, nil
	}
	config, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		return nil, fmt.Errorf("invalid database URL: %w", err)
	}
	config.MaxConns = 2
	config.ConnConfig.ConnectTimeout = databaseConnectionTimeout
	pool, err := pgxpool.NewWithConfig(ctx, config)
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
	d.pool, d.databaseURL = pool, databaseURL
	return pool, nil
}

func summarizeDatabaseURL(raw string) string {
	p, err := url.Parse(raw)
	if err != nil || p.Hostname() == "" {
		return "invalid"
	}
	port := p.Port()
	if port == "" {
		port = "5432"
	}
	return fmt.Sprintf("%s://%s:%s/%s", p.Scheme, p.Hostname(), port, strings.TrimPrefix(p.EscapedPath(), "/"))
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
	return objectstore.NewRegistry("s3-files", map[string]objectstore.Store{"s3-files": store})
}

func main() {
	logger := lambdalog.Setup("glossary-interchange-lambda")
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
	database := &databaseConnection{provider: loader, logger: logger}
	if _, err := database.currentPool(ctx); err != nil {
		lambdalog.Fatal("connect_database", err)
	}
	objects, err := newRegistry(ctx)
	if err != nil {
		lambdalog.Fatal("configure_object_storage", err)
	}
	defer database.pool.Close()
	lambda.Start((&glossaryInterchangeHandler{logger: logger, database: database, objects: objects}).Handle)
}
