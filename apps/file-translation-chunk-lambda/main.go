// Command file-translation-chunk-lambda translates one chunk of a file translation job per SQS
// message. The prepare Lambda plans the chunks and stores what each prompt is built from; this
// worker calls the model for each string through the AI Gateway, checks the answer as `hl run`
// does and against the chunk's glossary terms and custom placeholders, sends a failing string
// back once with feedback, and writes the outcome to Postgres. The chunk that settles a job's
// last chunk asks for the job to finish and sends the finish message. It never waits on other
// chunks.
package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/aws/aws-lambda-go/lambda"
	"github.com/aws/aws-sdk-go-v2/config"
	awssecretsmanager "github.com/aws/aws-sdk-go-v2/service/secretsmanager"
	"github.com/aws/aws-sdk-go-v2/service/sqs"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translator"
	secretstore "github.com/hyperlocalise/hyperlocalise/internal/secretsmanager"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog/lambdalog"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	aiGatewaySecretName           = "AI_GATEWAY"
	databaseConnectionTimeout     = 5 * time.Second
	databaseInitializationTimeout = 10 * time.Second
	// Each invocation holds one chunk; two connections cover the settle transaction and a read.
	databaseMaxConns = 2
)

func main() {
	logger := lambdalog.Setup("file-translation-chunk-lambda")
	ctx, cancel := context.WithTimeout(context.Background(), databaseInitializationTimeout)
	defer cancel()

	awsConfig, err := config.LoadDefaultConfig(ctx)
	if err != nil {
		lambdalog.Fatal("load_aws_configuration", err)
	}
	secrets := awssecretsmanager.NewFromConfig(awsConfig)

	pool, err := openDatabase(ctx, secrets)
	if err != nil {
		lambdalog.Fatal("connect_database", err)
	}
	defer pool.Close()

	tool, err := newTranslator(ctx, secrets)
	if err != nil {
		lambdalog.Fatal("configure_translator", err)
	}

	finishQueueURL := strings.TrimSpace(os.Getenv("FILE_TRANSLATION_FINISH_QUEUE_URL"))
	if finishQueueURL == "" {
		lambdalog.FatalEnv("FILE_TRANSLATION_FINISH_QUEUE_URL")
	}

	sqsClient := sqs.NewFromConfig(awsConfig)
	handler := &chunkHandler{
		logger:      logger,
		store:       &postgresStore{pool: pool},
		finish:      &pipeline.SQSQueue{Client: sqsClient, QueueURL: finishQueueURL},
		translate:   tool.Translate,
		concurrency: intFromEnv("FILE_TRANSLATION_CHUNK_CONCURRENCY", defaultConcurrency),
		maxReceives: intFromEnv("FILE_TRANSLATION_CHUNK_MAX_RECEIVES", defaultMaxReceives),
		now:         time.Now,
	}
	// Optional: the queue's own wait applies without it. The role must be allowed
	// sqs:ChangeMessageVisibility on this queue.
	if chunkQueueURL := strings.TrimSpace(os.Getenv("FILE_TRANSLATION_CHUNK_QUEUE_URL")); chunkQueueURL != "" {
		handler.retrySoon = (&pipeline.SQSQueue{Client: sqsClient, QueueURL: chunkQueueURL}).RetryAfter
	}
	lambda.Start(handler.Handle)
}

func openDatabase(ctx context.Context, secrets secretstore.API) (*pgxpool.Pool, error) {
	secretConfig, err := secretstore.ConfigFromEnv()
	if err != nil {
		return nil, err
	}
	loader, err := secretstore.NewLoader(secrets, secretConfig)
	if err != nil {
		return nil, err
	}
	databaseURL, err := loader.Load(ctx)
	if err != nil {
		return nil, fmt.Errorf("load database URL: %w", err)
	}
	poolConfig, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		return nil, errors.New("invalid database URL")
	}
	poolConfig.MaxConns = databaseMaxConns
	poolConfig.ConnConfig.ConnectTimeout = databaseConnectionTimeout
	pool, err := pgxpool.NewWithConfig(ctx, poolConfig)
	if err != nil {
		return nil, fmt.Errorf("create database connection pool: %w", err)
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("database connection failed: %w", err)
	}
	return pool, nil
}

func newTranslator(ctx context.Context, secrets secretstore.API) (*translator.Tool, error) {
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
	provider := translator.NewAIGatewayProviderWithCredentials(os.Getenv("AI_GATEWAY_BASE_URL"), apiKey)
	return translator.NewWithProviders(provider)
}

func intFromEnv(name string, fallback int) int {
	value, err := strconv.Atoi(strings.TrimSpace(os.Getenv(name)))
	if err != nil || value < 1 {
		return fallback
	}
	return value
}
