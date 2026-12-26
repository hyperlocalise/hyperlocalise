// Command operations-lambda does operations: slow actions that a client started and now polls, such
// as merging a branch. go-svc and the public API add them and send their IDs to one queue.
//
// A schedule invokes the same function to send lost messages again, to end operations whose worker
// died, and to remove old ones. It does the same for the import and export runs of glossaries and
// translation memories. The work itself is in internal/operations and in the packages that
// handler types come from.
package main

import (
	"context"
	"errors"
	"fmt"
	"maps"
	"os"
	"strings"
	"time"

	"github.com/aws/aws-lambda-go/lambda"
	"github.com/aws/aws-sdk-go-v2/config"
	awssecretsmanager "github.com/aws/aws-sdk-go-v2/service/secretsmanager"
	"github.com/aws/aws-sdk-go-v2/service/sqs"
	"github.com/hyperlocalise/hyperlocalise/internal/branchops"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
	"github.com/hyperlocalise/hyperlocalise/internal/interchangeruns"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/s3compat"
	"github.com/hyperlocalise/hyperlocalise/internal/operations"
	secretstore "github.com/hyperlocalise/hyperlocalise/internal/secretsmanager"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog/lambdalog"
	"github.com/hyperlocalise/hyperlocalise/internal/tmsconnect"
	"github.com/hyperlocalise/hyperlocalise/internal/tmsimport"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	databaseConnectionTimeout     = 5 * time.Second
	databaseInitializationTimeout = 20 * time.Second
	// The work holds one connection and the lease needs another.
	databaseMaxConns = 3
	// saveReserve is what a try leaves of the function's time to save how it ended.
	saveReserve = 20 * time.Second

	cookiePasswordSecret = "WORKOS_COOKIE_PASSWORD"
)

func main() {
	logger := lambdalog.Setup("operations-lambda")
	ctx, cancel := context.WithTimeout(context.Background(), databaseInitializationTimeout)
	defer cancel()

	queueURL := strings.TrimSpace(os.Getenv(operations.QueueURLEnv))
	if queueURL == "" {
		lambdalog.FatalEnv(operations.QueueURLEnv)
	}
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
	objects, err := s3compat.RegistryFromEnv(ctx)
	if err != nil {
		lambdalog.Fatal("configure_object_storage", err)
	}

	cookiePassword, err := loadCookiePassword(ctx, secrets)
	if err != nil {
		lambdalog.Fatal("load_cookie_password", err)
	}
	runs, err := interchangeruns.QueuesFromEnv(ctx)
	if err != nil {
		lambdalog.Fatal("configure_interchange_queues", err)
	}
	importer := &tmsimport.Importer{Pool: pool, Objects: objects, TMS: tmsconnect.New(cookiePassword), Queues: runs}
	handlers := branchops.Handlers(pool, objects)
	maps.Copy(handlers, importer.Handlers())

	queue := &pipeline.SQSQueue{Client: sqs.NewFromConfig(awsConfig), QueueURL: queueURL}
	handler := &operationHandler{
		logger: logger,
		worker: &operations.Worker{
			Pool: pool, Handlers: handlers, Reserve: saveReserve,
		},
		sweepRuns:  func(ctx context.Context) (interchangeruns.Swept, error) { return sweepRuns(ctx, pool, runs) },
		queue:      operations.QueuePublisher{Queue: queue},
		retryAfter: queue.RetryAfter,
	}
	lambda.Start(handler.Handle)
}

// sweepRuns looks after the import and export runs of glossaries and translation memories, which
// have workers of their own.
func sweepRuns(ctx context.Context, pool *pgxpool.Pool, runs interchangeruns.Queues) (interchangeruns.Swept, error) {
	ended, err := tmsimport.SweepRuns(ctx, pool)
	if err != nil {
		return interchangeruns.Swept{Failed: ended}, err
	}
	swept, err := runs.Sweep(ctx, pool)
	swept.Failed += ended
	return swept, err
}

// loadCookiePassword reads the secret with which the web app gives out TMS tokens. Without it, TMS
// imports are refused.
func loadCookiePassword(ctx context.Context, secrets secretstore.API) (string, error) {
	if strings.TrimSpace(os.Getenv(cookiePasswordSecret+"_ARN")) == "" {
		return "", nil
	}
	configs, err := secretstore.ConfigsFromEnv(cookiePasswordSecret)
	if err != nil {
		return "", err
	}
	loader, err := secretstore.NewLoader(secrets, configs[cookiePasswordSecret])
	if err != nil {
		return "", err
	}
	return loader.Load(ctx)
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
