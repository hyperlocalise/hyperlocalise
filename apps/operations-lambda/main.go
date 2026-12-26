// Command operations-lambda does operations: slow actions that a client started and now polls, such
// as merging a branch. go-svc and the public API add them and send their IDs to one queue.
//
// A schedule invokes the same function to send lost messages again, to end operations whose worker
// died, and to remove old ones. The work itself is in internal/operations and in the packages that
// handler types come from.
package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"strings"
	"time"

	"github.com/aws/aws-lambda-go/lambda"
	"github.com/aws/aws-sdk-go-v2/config"
	awssecretsmanager "github.com/aws/aws-sdk-go-v2/service/secretsmanager"
	"github.com/aws/aws-sdk-go-v2/service/sqs"
	"github.com/hyperlocalise/hyperlocalise/internal/branchops"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/s3compat"
	"github.com/hyperlocalise/hyperlocalise/internal/operations"
	secretstore "github.com/hyperlocalise/hyperlocalise/internal/secretsmanager"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog/lambdalog"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	databaseConnectionTimeout     = 5 * time.Second
	databaseInitializationTimeout = 20 * time.Second
	// The work holds one connection and the lease needs another.
	databaseMaxConns = 3
	// saveReserve is what a try leaves of the function's time to save how it ended.
	saveReserve = 20 * time.Second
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
	pool, err := openDatabase(ctx, awssecretsmanager.NewFromConfig(awsConfig))
	if err != nil {
		lambdalog.Fatal("connect_database", err)
	}
	defer pool.Close()
	objects, err := s3compat.RegistryFromEnv(ctx)
	if err != nil {
		lambdalog.Fatal("configure_object_storage", err)
	}

	queue := &pipeline.SQSQueue{Client: sqs.NewFromConfig(awsConfig), QueueURL: queueURL}
	handler := &operationHandler{
		logger: logger,
		worker: &operations.Worker{
			Pool: pool, Handlers: branchops.Handlers(pool, objects), Reserve: saveReserve,
		},
		queue:      operations.QueuePublisher{Queue: queue},
		retryAfter: queue.RetryAfter,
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
