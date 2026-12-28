// Command file-translation-sweeper-lambda runs on a schedule and keeps queued file translation
// jobs moving when a message is lost: it sends chunks that have no message left, finishes runs
// that stopped making progress, sends finish messages again, fails runs that can no longer end
// on their own, and closes runs whose job was cancelled or retried. It also logs an error while
// many translation jobs of any kind are failing.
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
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/joblifecycle"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
	secretstore "github.com/hyperlocalise/hyperlocalise/internal/secretsmanager"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog/lambdalog"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	databaseConnectionTimeout     = 5 * time.Second
	databaseInitializationTimeout = 10 * time.Second
	databaseMaxConns              = 2
)

func main() {
	logger := lambdalog.Setup("file-translation-sweeper-lambda")
	ctx, cancel := context.WithTimeout(context.Background(), databaseInitializationTimeout)
	defer cancel()

	awsConfig, err := config.LoadDefaultConfig(ctx)
	if err != nil {
		lambdalog.Fatal("load_aws_configuration", err)
	}
	pool, err := openDatabase(ctx, awssecretsmanager.NewFromConfig(awsConfig))
	if err != nil {
		lambdalog.Fatal("connect_database", err)
	}
	defer pool.Close()

	client := sqs.NewFromConfig(awsConfig)
	handler := &sweepHandler{
		logger: logger,
		store:  &postgresStore{pool: pool},
		chunks: &pipeline.SQSQueue{Client: client, QueueURL: requiredEnv("FILE_TRANSLATION_CHUNK_QUEUE_URL")},
		finish: &pipeline.SQSQueue{Client: client, QueueURL: requiredEnv("FILE_TRANSLATION_FINISH_QUEUE_URL")},
		jobs:   &joblifecycle.Store{Pool: pool, Logger: logger},
	}
	lambda.Start(handler.Handle)
}

func requiredEnv(name string) string {
	value := strings.TrimSpace(os.Getenv(name))
	if value == "" {
		lambdalog.FatalEnv(name)
	}
	return value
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
