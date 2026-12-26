// Command file-translation-finish-lambda finishes a file translation job once all its chunks have
// settled, one SQS message per job. It does what the web app's file translation workflow did after
// its chunk pipeline returned: it saves every locale's finished strings to the project, its memory
// and Reports, writes each locale's file from the source file and stores it, records the locale
// outcomes, queues a follow-up job for the locales that failed, and completes (and bills) or fails
// the job. The translate Lambda that settles a job's last chunk sends the message; the sweeper
// sends it again for a run still finishing later. Finishing twice changes nothing.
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
	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/joblifecycle"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/s3compat"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/vercelblob"
	secretstore "github.com/hyperlocalise/hyperlocalise/internal/secretsmanager"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog/lambdalog"
	"github.com/hyperlocalise/hyperlocalise/internal/storedfile"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	autumnSecretName              = "AUTUMN_API_KEY"
	blobSecretName                = "BLOB_READ_WRITE_TOKEN"
	databaseConnectionTimeout     = 5 * time.Second
	databaseInitializationTimeout = 15 * time.Second
	// One connection holds the job's finish lock; the rest cover a transaction and the reads and
	// writes made beside it.
	databaseMaxConns = 4
	// lockDatabaseMaxConns sizes the direct pool that holds finish locks when queries go through
	// PgBouncer.
	lockDatabaseMaxConns = 2
)

func main() {
	logger := lambdalog.Setup("file-translation-finish-lambda")
	ctx, cancel := context.WithTimeout(context.Background(), databaseInitializationTimeout)
	defer cancel()

	awsConfig, err := config.LoadDefaultConfig(ctx)
	if err != nil {
		lambdalog.Fatal("load_aws_configuration", err)
	}
	secrets := awssecretsmanager.NewFromConfig(awsConfig)

	secretConfig, err := secretstore.ConfigFromEnv()
	if err != nil {
		lambdalog.Fatal("load_secret_configuration", err)
	}
	pool, err := openDatabase(ctx, secrets, secretConfig, databaseMaxConns)
	if err != nil {
		lambdalog.Fatal("connect_database", err)
	}
	defer pool.Close()
	// The finish lock is a session advisory lock. PgBouncer in transaction pooling mode may run
	// the lock and unlock on different server connections, so the lock takes its own direct pool.
	lockPool := pool
	if secretConfig.Pooled {
		directConfig, err := secretstore.DirectConfigFromEnv()
		if err != nil {
			lambdalog.Fatal("load_secret_configuration", err)
		}
		lockPool, err = openDatabase(ctx, secrets, directConfig, lockDatabaseMaxConns)
		if err != nil {
			lambdalog.Fatal("connect_lock_database", err)
		}
		defer lockPool.Close()
	}

	objects, err := storedFileRegistry(ctx, secrets)
	if err != nil {
		lambdalog.Fatal("configure_object_storage", err)
	}
	if objects == nil {
		lambdalog.Fatal("configure_object_storage", errors.New("stored file storage is not configured: set OBJECT_STORAGE_LOCATIONS or BLOB_READ_WRITE_TOKEN_ARN"))
	}

	autumnClient, err := newAutumnClient(ctx, secrets)
	if err != nil {
		lambdalog.Fatal("configure_billing", err)
	}

	prepareQueueURL := strings.TrimSpace(os.Getenv("FILE_TRANSLATION_PREPARE_QUEUE_URL"))
	if prepareQueueURL == "" {
		lambdalog.FatalEnv("FILE_TRANSLATION_PREPARE_QUEUE_URL")
	}
	sqsClient := sqs.NewFromConfig(awsConfig)

	lifecycle := &joblifecycle.Store{Pool: pool, Autumn: autumnClient, Logger: logger}
	if queueURL := strings.TrimSpace(os.Getenv(activityLogQueueURLEnv)); queueURL != "" {
		lifecycle.Activity = &sqsActivityPublisher{client: sqsClient, queueURL: queueURL, now: time.Now, newID: uuid.NewString}
	} else {
		logger.Warn("activity_log_publisher_disabled", "reason", "missing_queue_url", "environment_variable", activityLogQueueURLEnv)
	}

	handler := &finishHandler{
		logger:      logger,
		store:       &postgresStore{pool: pool, lockPool: lockPool},
		results:     &postgresResults{pool: pool},
		files:       &storedFiles{service: &storedfile.Service{DB: pool, Objects: objects}},
		jobs:        lifecycleJobs{Store: lifecycle},
		prepare:     &pipeline.SQSQueue{Client: sqsClient, QueueURL: prepareQueueURL},
		maxReceives: intFromEnv("FILE_TRANSLATION_FINISH_MAX_RECEIVES", defaultMaxReceives),
		now:         time.Now,
		newRunID:    newPipelineRunID(uuid.NewString),
	}
	lambda.Start(handler.Handle)
}

func openDatabase(ctx context.Context, secrets secretstore.API, secretConfig secretstore.Config, maxConns int32) (*pgxpool.Pool, error) {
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
	poolConfig.MaxConns = maxConns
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

// storedFileRegistry builds the stored file stores as go-svc does: the object storage locations
// from OBJECT_STORAGE_* (an S3 location reads through the Lambda's role), and Vercel Blob for
// files the web app stored there, its token read from Secrets Manager when one is named.
func storedFileRegistry(ctx context.Context, secrets secretstore.API) (*objectstore.Registry, error) {
	s3Objects, err := s3compat.RegistryFromEnv(ctx)
	if err != nil {
		return nil, err
	}
	var blobs *vercelblob.Store
	if strings.TrimSpace(os.Getenv(blobSecretName+"_ARN")) != "" {
		token, err := loadSecret(ctx, secrets, blobSecretName)
		if err != nil {
			return nil, err
		}
		blobs, err = vercelblob.New(vercelblob.Config{
			Token:       token,
			Access:      strings.TrimSpace(os.Getenv("FILE_STORAGE_ACCESS")),
			APIURL:      os.Getenv("VERCEL_BLOB_API_URL"),
			BlobBaseURL: os.Getenv("VERCEL_BLOB_STORE_URL"),
		})
		if err != nil {
			return nil, errors.New("invalid Vercel Blob token")
		}
	}
	return vercelblob.RegistryFromEnv(s3Objects, blobs)
}

// newAutumnClient bills completed jobs. The key is required: without it every job's usage would
// stay tracking_pending.
func newAutumnClient(ctx context.Context, secrets secretstore.API) (*autumn.Client, error) {
	key, err := loadSecret(ctx, secrets, autumnSecretName)
	if err != nil {
		return nil, err
	}
	client, err := autumn.NewClient(autumn.Config{SecretKey: key, BaseURL: os.Getenv("AUTUMN_API_URL")})
	if err != nil {
		return nil, errors.New("invalid Autumn configuration")
	}
	return client, nil
}

// loadSecret reads one named secret through NAME_ARN and NAME_KEY. The value stays in memory.
func loadSecret(ctx context.Context, secrets secretstore.API, name string) (string, error) {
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
	return value, nil
}

func intFromEnv(name string, fallback int) int {
	value, err := strconv.Atoi(strings.TrimSpace(os.Getenv(name)))
	if err != nil || value < 1 {
		return fallback
	}
	return value
}
