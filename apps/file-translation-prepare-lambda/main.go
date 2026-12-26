// Command file-translation-prepare-lambda starts a file translation job on the queued pipeline,
// one SQS message per job. It does what the web app's file translation workflow did before its
// chunk pipeline ran: it claims the job for the message's run, checks the project, the plan's AI
// features and the source file, assembles the prompt context (project, guidelines, glossary) and
// records it, reads the file's strings, fills them from the project's memory and saved
// translations, and plans the chunks the translate Lambda works through. It then moves the run to
// translating and sends the chunk messages, or asks for the job to finish when nothing is left
// for the model.
package main

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/aws/aws-lambda-go/lambda"
	"github.com/aws/aws-sdk-go-v2/config"
	awssecretsmanager "github.com/aws/aws-sdk-go-v2/service/secretsmanager"
	"github.com/aws/aws-sdk-go-v2/service/sqs"
	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/joblifecycle"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/promptctx"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/s3compat"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/vercelblob"
	secretstore "github.com/hyperlocalise/hyperlocalise/internal/secretsmanager"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog/lambdalog"
	"github.com/hyperlocalise/hyperlocalise/internal/storedfile"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	// Secret references, each read from NAME_ARN and NAME_KEY.
	autumnSecretName         = "AUTUMN_API_KEY"
	cookiePasswordSecretName = "WORKOS_COOKIE_PASSWORD"
	blobTokenSecretName      = "BLOB_READ_WRITE_TOKEN"

	databaseConnectionTimeout     = 5 * time.Second
	databaseInitializationTimeout = 20 * time.Second
	// A few locales are matched at once, each with its own reads, beside the event writes.
	databaseMaxConns = 6
	guidelineTimeout = 10 * time.Second
)

func main() {
	logger := lambdalog.Setup("file-translation-prepare-lambda")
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

	chunkQueueURL := requiredEnv("FILE_TRANSLATION_CHUNK_QUEUE_URL")
	finishQueueURL := requiredEnv("FILE_TRANSLATION_FINISH_QUEUE_URL")

	autumnKey, err := loadSecret(ctx, secrets, autumnSecretName, true)
	if err != nil {
		lambdalog.Fatal("configure_billing", err)
	}
	autumnClient, err := autumn.NewClient(autumn.Config{SecretKey: autumnKey, BaseURL: os.Getenv("AUTUMN_API_URL")})
	if err != nil {
		lambdalog.Fatal("configure_billing", err)
	}

	cookiePassword, err := loadSecret(ctx, secrets, cookiePasswordSecretName, false)
	if err != nil {
		lambdalog.Fatal("configure_guidelines", err)
	}
	guidelineBaseURL := strings.TrimSpace(os.Getenv("GO_SVC_BASE_URL"))
	if guidelineBaseURL == "" || cookiePassword == "" {
		logger.Warn("file_translation.prepare.guidelines_unavailable", "reason", "GO_SVC_BASE_URL or WORKOS_COOKIE_PASSWORD secret not configured")
	}
	guidelines := &promptctx.GuidelineClient{
		BaseURL:      guidelineBaseURL,
		ServiceToken: serviceToken(cookiePassword),
		HTTPClient:   &http.Client{Timeout: guidelineTimeout},
	}

	files, err := storedFiles(ctx, secrets)
	if err != nil {
		lambdalog.Fatal("configure_object_storage", err)
	}

	store := &postgresStore{pool: pool}
	preparer := &preparer{
		pool:        pool,
		store:       store,
		lifecycle:   &joblifecycle.Store{Pool: pool, Autumn: autumnClient, Logger: logger},
		autumn:      autumnClient,
		files:       &storedfile.Service{DB: pool, Objects: files},
		guidelines:  guidelines,
		model:       envOr("FILE_TRANSLATION_MODEL", defaultModel),
		matchBudget: time.Duration(intFromEnv("FILE_TRANSLATION_PREPARE_MATCH_BUDGET_SECONDS", int(defaultMatchBudget/time.Second))) * time.Second,
		logger:      logger,
		now:         time.Now,
	}
	sqsClient := sqs.NewFromConfig(awsConfig)
	handler := &prepareHandler{
		logger:      logger,
		prepare:     preparer,
		chunks:      &pipeline.SQSQueue{Client: sqsClient, QueueURL: chunkQueueURL},
		finish:      &pipeline.SQSQueue{Client: sqsClient, QueueURL: finishQueueURL},
		maxReceives: intFromEnv("FILE_TRANSLATION_PREPARE_MAX_RECEIVES", defaultMaxReceives),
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

// loadSecret reads a secret from Secrets Manager through NAME_ARN and NAME_KEY. An optional
// secret whose NAME_ARN is unset reads as "".
func loadSecret(ctx context.Context, secrets secretstore.API, name string, required bool) (string, error) {
	if !required && strings.TrimSpace(os.Getenv(name+"_ARN")) == "" {
		return "", nil
	}
	configs, err := secretstore.ConfigsFromEnv(name)
	if err != nil {
		return "", err
	}
	collection, err := secretstore.NewCollection(secrets, configs)
	if err != nil {
		return "", err
	}
	value, err := collection.Load(ctx, name)
	if err != nil {
		return "", fmt.Errorf("load %s secret", name)
	}
	return strings.TrimSpace(value), nil
}

// storedFiles builds the stored file registry as go-svc does: the object storage locations
// (OBJECT_STORAGE_*) and Vercel Blob, whose token comes from Secrets Manager.
func storedFiles(ctx context.Context, secrets secretstore.API) (*objectstore.Registry, error) {
	objects, err := s3compat.RegistryFromEnv(ctx)
	if err != nil {
		return nil, err
	}
	token, err := loadSecret(ctx, secrets, blobTokenSecretName, false)
	if err != nil {
		return nil, err
	}
	var blobs *vercelblob.Store
	if token != "" {
		blobs, err = vercelblob.New(vercelblob.Config{
			Token:       token,
			Access:      strings.TrimSpace(os.Getenv("FILE_STORAGE_ACCESS")),
			APIURL:      os.Getenv("VERCEL_BLOB_API_URL"),
			BlobBaseURL: os.Getenv("VERCEL_BLOB_STORE_URL"),
		})
		if err != nil {
			return nil, errors.New("invalid Vercel Blob configuration")
		}
	}
	registry, err := vercelblob.RegistryFromEnv(objects, blobs)
	if err != nil {
		return nil, err
	}
	if registry == nil {
		return nil, errors.New("no stored file storage configured")
	}
	return registry, nil
}

func serviceToken(cookiePassword string) string {
	if cookiePassword == "" {
		return ""
	}
	return promptctx.ServiceToken(cookiePassword)
}

func requiredEnv(name string) string {
	value := strings.TrimSpace(os.Getenv(name))
	if value == "" {
		lambdalog.FatalEnv(name)
	}
	return value
}

func envOr(name, fallback string) string {
	if value := strings.TrimSpace(os.Getenv(name)); value != "" {
		return value
	}
	return fallback
}

func intFromEnv(name string, fallback int) int {
	value, err := strconv.Atoi(strings.TrimSpace(os.Getenv(name)))
	if err != nil || value < 1 {
		return fallback
	}
	return value
}
