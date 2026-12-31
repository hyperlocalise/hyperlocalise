// Command operations-lambda does operations: slow actions that a client started and now polls, such
// as merging a branch. go-svc and the public API add them and send their IDs to one queue.
//
// A schedule invokes the same function to send lost messages again, to end operations whose worker
// died, and to remove old ones. It does the same for the import and export runs of glossaries and
// translation memories, and deletes exported activity logs after a week. The work itself is in internal/operations and in the packages that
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
	"github.com/hyperlocalise/hyperlocalise/internal/activityexport"
	"github.com/hyperlocalise/hyperlocalise/internal/branchops"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
	"github.com/hyperlocalise/hyperlocalise/internal/interchangeruns"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/s3compat"
	"github.com/hyperlocalise/hyperlocalise/internal/operations"
	secretstore "github.com/hyperlocalise/hyperlocalise/internal/secretsmanager"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog/lambdalog"
	"github.com/hyperlocalise/hyperlocalise/internal/tmsconnect"
	"github.com/hyperlocalise/hyperlocalise/internal/tmsimport"
	"github.com/hyperlocalise/hyperlocalise/internal/translationundo"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	databaseConnectionTimeout     = 5 * time.Second
	databaseInitializationTimeout = 20 * time.Second
	// Claims, leases and results, which are short and go through PgBouncer.
	databaseMaxConns = 2
	// The work itself, which is one statement after another.
	directDatabaseMaxConns = 1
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
	secretConfig, err := secretstore.ConfigFromEnv()
	if err != nil {
		lambdalog.Fatal("load_secret_configuration", err)
	}
	pool, err := openDatabase(ctx, secrets, secretConfig, databaseMaxConns)
	if err != nil {
		lambdalog.Fatal("connect_database", err)
	}
	defer pool.Close()
	directConfig, err := secretstore.DirectConfigFromEnv()
	if err != nil {
		lambdalog.Fatal("load_secret_configuration", err)
	}
	connectDirect := func(ctx context.Context) (*pgxpool.Pool, error) {
		return openDatabase(ctx, secrets, directConfig, directDatabaseMaxConns)
	}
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
	all := handlers(pool, connectDirect, objects)
	maps.Copy(all, importer.Handlers())

	queue := &pipeline.SQSQueue{Client: sqs.NewFromConfig(awsConfig), QueueURL: queueURL}
	handler := &operationHandler{
		logger: logger,
		worker: &operations.Worker{
			Pool: pool, Handlers: all, Reserve: saveReserve,
		},
		sweepRuns:  func(ctx context.Context) (interchangeruns.Swept, error) { return sweepRuns(ctx, pool, runs) },
		queue:      operations.QueuePublisher{Queue: queue},
		retryAfter: queue.RetryAfter,
		removeFiles: func(ctx context.Context) (int, error) {
			return activityexport.RemoveExpired(ctx, pool, objects)
		},
	}
	lambda.Start(handler.Handle)
}

// sweepRuns looks after the import and export runs of glossaries and translation memories, which
// have workers of their own.
func sweepRuns(ctx context.Context, db interchangeruns.DB, runs interchangeruns.Queues) (interchangeruns.Swept, error) {
	ended, importsErr := tmsimport.SweepRuns(ctx, db)
	// Also when the first one failed: lost runs would wait for as long as it does.
	swept, runsErr := runs.Sweep(ctx, db)
	swept.Failed += ended
	return swept, errors.Join(importsErr, runsErr)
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

func handlers(pool *pgxpool.Pool, connectDirect func(context.Context) (*pgxpool.Pool, error), objects *objectstore.Registry) map[string]operations.Handler {
	all := branchHandlers(connectDirect, objects)
	// Its transactions are short, so it shares the pool through PgBouncer.
	all[translationundo.Type] = translationundo.Handler(pool)
	all[activityexport.Type] = activityexport.Handler(pool, connectDirect, objects)
	return all
}

// branchHandlers does branch operations on a direct database connection. Their transactions can take
// minutes, for which PgBouncer would give up one of the connections that all services share.
//
// Each operation opens the connection and closes it, so the queue's concurrency limits how many there
// are: an idle function and the sweep hold none.
func branchHandlers(connect func(context.Context) (*pgxpool.Pool, error), objects *objectstore.Registry) map[string]operations.Handler {
	handle := func(ctx context.Context, run *operations.Run) error {
		pool, err := connect(ctx)
		if err != nil {
			return fmt.Errorf("connect directly: %w", err)
		}
		defer pool.Close()
		return branchops.Handlers(pool, objects)[run.Type](ctx, run)
	}
	return map[string]operations.Handler{branchops.TypeCreate: handle, branchops.TypeMerge: handle, branchops.TypeSync: handle}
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
