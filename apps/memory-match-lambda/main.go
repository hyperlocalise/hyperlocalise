// Command memory-match-lambda scores source texts against translation memory, as Reports records
// match bands, for the web app's file translation and Reports workflows. It reads the entries
// from Postgres itself, a slice at a time, and runs apart from the API servers so a large memory
// cannot take them down. The web app invokes it synchronously.
package main

import (
	"context"
	"fmt"
	"sync"
	"time"

	"github.com/aws/aws-lambda-go/lambda"
	"github.com/aws/aws-sdk-go-v2/config"
	awssecretsmanager "github.com/aws/aws-sdk-go-v2/service/secretsmanager"
	"github.com/hyperlocalise/hyperlocalise/internal/memorymatch"
	secretstore "github.com/hyperlocalise/hyperlocalise/internal/secretsmanager"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog/lambdalog"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	databaseConnectionTimeout     = 5 * time.Second
	databaseInitializationTimeout = 10 * time.Second
)

type databaseConnection struct {
	mu       sync.Mutex
	provider interface {
		Load(context.Context) (string, error)
	}
	pool *pgxpool.Pool
	url  string
}

func (d *databaseConnection) querier(ctx context.Context) (memorymatch.Querier, error) {
	return d.currentPool(ctx)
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

func main() {
	logger := lambdalog.Setup("memory-match-lambda")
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
	database := &databaseConnection{provider: loader}
	if _, err := database.currentPool(ctx); err != nil {
		lambdalog.Fatal("connect_database", err)
	}
	defer database.pool.Close()
	// Entry text often holds markup: leave < > & unescaped so responses stay within 6 MB.
	lambda.StartWithOptions((&memoryMatchHandler{logger: logger, database: database}).Handle, lambda.WithSetEscapeHTML(false))
}
