package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/aws/aws-lambda-go/events"
	"github.com/aws/aws-lambda-go/lambda"
	"github.com/aws/aws-sdk-go-v2/config"
	awssecretsmanager "github.com/aws/aws-sdk-go-v2/service/secretsmanager"
	"github.com/aws/aws-sdk-go-v2/service/textract"
	"github.com/hyperlocalise/hyperlocalise/internal/aisdk"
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

type visualContextMatchHandler struct {
	logger   *slog.Logger
	database *databaseConnection
	objects  *objectstore.Registry
	detector textDetector
	decider  *regionDecider
}

const (
	databaseConnectionTimeout     = 5 * time.Second
	databaseInitializationTimeout = 10 * time.Second
	matchTimeout                  = 2 * time.Minute
	aiGatewaySecretName           = "AI_GATEWAY"
	decisionModelEnv              = "VISUAL_CONTEXT_MATCH_DECISION_MODEL"
)

func (h *visualContextMatchHandler) Handle(ctx context.Context, event events.SQSEvent) (batchResponse, error) {
	if len(event.Records) == 0 {
		return batchResponse{}, nil
	}
	if h.database == nil {
		return batchResponse{}, errors.New("database connection is not configured")
	}
	pool, err := h.database.currentPool(ctx)
	if err != nil {
		lambdalog.BatchFailed(ctx, h.logger, "visual_context_match_batch_failed", "connect_database", err, len(event.Records))
		return batchResponse{}, err
	}
	worker := &matchWorker{repo: pgMatchRepository{pool: pool}, objects: h.objects, detector: h.detector, decider: h.decider}
	videoWorker := &videoScanWorker{repo: pgVideoScanRepository{pool: pool}, objects: h.objects, detector: h.detector}
	failed := make([]batchItemFailure, 0)
	for _, record := range event.Records {
		retry := lambdalog.Message(ctx, h.logger, record, func(ctx context.Context) lambdalog.Result {
			message, err := decodeVisualContextMatchMessage(record.Body)
			if err != nil {
				return lambdalog.Rejected("visual_context_match_message_rejected", "invalid_message", "error", err.Error()).Again()
			}
			servicelog.Identify(ctx, "process_id", message.ProcessID)
			runCtx, cancel := context.WithTimeout(ctx, matchTimeout)
			defer cancel()
			if message.Kind == messageKindVideoScan {
				return videoWorker.Process(runCtx, message.ProcessID)
			}
			result, _ := worker.Process(runCtx, message.ProcessID)
			return result
		})
		if retry {
			failed = append(failed, batchItemFailure{ItemIdentifier: record.MessageId})
		}
	}
	return batchResponse{BatchItemFailures: failed}, nil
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

// newDecider returns nil when AI_GATEWAY_ARN is unset, so matching keeps the
// edit-distance rules alone.
func newDecider(ctx context.Context, secrets secretstore.API, logger *slog.Logger) (*regionDecider, error) {
	if strings.TrimSpace(os.Getenv(aiGatewaySecretName+"_ARN")) == "" {
		return nil, nil
	}
	configs, err := secretstore.ConfigsFromEnv(aiGatewaySecretName)
	if err != nil {
		return nil, err
	}
	collection, err := secretstore.NewCollection(secrets, configs)
	if err != nil {
		return nil, err
	}
	apiKey, err := collection.Load(ctx, aiGatewaySecretName)
	if err != nil {
		return nil, errors.New("load AI Gateway secret")
	}
	client, err := aisdk.NewClient(aisdk.WithAPIKey(apiKey))
	if err != nil {
		return nil, err
	}
	model := strings.TrimSpace(os.Getenv(decisionModelEnv))
	if model == "" {
		model = aisdk.GeminiDecisionModelID
	}
	return &regionDecider{client: client, model: model, logger: logger}, nil
}

func main() {
	logger := lambdalog.Setup("visual-context-match-lambda")
	secretConfig, err := secretstore.ConfigFromEnv()
	if err != nil {
		lambdalog.Fatal("load_secret_configuration", err)
	}
	awsConfig, err := config.LoadDefaultConfig(context.Background())
	if err != nil {
		lambdalog.Fatal("load_aws_configuration", err)
	}
	secrets := awssecretsmanager.NewFromConfig(awsConfig)
	loader, err := secretstore.NewLoader(secrets, secretConfig)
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
	decider, err := newDecider(ctx, secrets, logger)
	if err != nil {
		lambdalog.Fatal("configure_decisions", err)
	}
	textractClient := textract.NewFromConfig(awsConfig, func(o *textract.Options) {
		if region := strings.TrimSpace(os.Getenv("TEXTRACT_REGION")); region != "" {
			o.Region = region
		}
	})
	defer database.pool.Close()
	lambda.Start((&visualContextMatchHandler{
		logger:   logger,
		database: database,
		objects:  objects,
		detector: textractDetector{client: textractClient},
		decider:  decider,
	}).Handle)
}
