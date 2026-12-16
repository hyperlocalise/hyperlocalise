// Command file-translation-chunk-lambda translates one chunk of a file translation job per SQS
// message. The web app's workflow parses the file, prepares each locale and builds each chunk's
// prompt; this worker calls the model for each string through the AI Gateway, checks the answer
// as `hl run` does, writes it to Postgres, keeps the job's window of chunks full and wakes the
// workflow when a round's last chunk settles. It never waits on other chunks.
package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"log/slog"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/aws/aws-lambda-go/lambda"
	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/config"
	awssecretsmanager "github.com/aws/aws-sdk-go-v2/service/secretsmanager"
	"github.com/aws/aws-sdk-go-v2/service/sqs"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translator"
	secretstore "github.com/hyperlocalise/hyperlocalise/internal/secretsmanager"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	aiGatewaySecretName           = "AI_GATEWAY"
	databaseConnectionTimeout     = 5 * time.Second
	databaseInitializationTimeout = 10 * time.Second
	// Each invocation holds one chunk; two connections cover the settle transaction and a read.
	databaseMaxConns = 2
)

type sqsSender struct {
	client   *sqs.Client
	queueURL string
}

func (s *sqsSender) Send(ctx context.Context, message chunkMessage) error {
	body, err := encodeChunkMessage(message)
	if err != nil {
		return err
	}
	_, err = s.client.SendMessage(ctx, &sqs.SendMessageInput{
		QueueUrl:    aws.String(s.queueURL),
		MessageBody: aws.String(body),
	})
	return err
}

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	ctx, cancel := context.WithTimeout(context.Background(), databaseInitializationTimeout)
	defer cancel()

	awsConfig, err := config.LoadDefaultConfig(ctx)
	if err != nil {
		log.Fatal(err)
	}
	secrets := awssecretsmanager.NewFromConfig(awsConfig)

	pool, err := openDatabase(ctx, secrets)
	if err != nil {
		log.Fatalf("configure file translation chunk database: %v", err)
	}
	defer pool.Close()

	tool, err := newTranslator(ctx, secrets)
	if err != nil {
		log.Fatalf("configure file translation chunk translator: %v", err)
	}

	queueURL := strings.TrimSpace(os.Getenv("FILE_TRANSLATION_CHUNK_QUEUE_URL"))
	if queueURL == "" {
		log.Fatal("FILE_TRANSLATION_CHUNK_QUEUE_URL is required")
	}

	handler := &chunkHandler{
		logger:      logger,
		store:       &postgresStore{pool: pool},
		sender:      &sqsSender{client: sqs.NewFromConfig(awsConfig), queueURL: queueURL},
		translate:   tool.Translate,
		httpClient:  &http.Client{Timeout: resumeTimeout},
		concurrency: intFromEnv("FILE_TRANSLATION_CHUNK_CONCURRENCY", defaultConcurrency),
		maxReceives: intFromEnv("FILE_TRANSLATION_CHUNK_MAX_RECEIVES", defaultMaxReceives),
		now:         time.Now,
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
