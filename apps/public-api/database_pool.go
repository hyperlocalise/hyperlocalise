package main

import (
	"context"
	"fmt"
	"log/slog"
	"strconv"

	"github.com/hyperlocalise/hyperlocalise/internal/postgres"
	"github.com/jackc/pgx/v5/pgxpool"
)

// publicAPIMaxDBConns is the number of connections one public-api task may open for the
// authenticated API. They go to PgBouncer.
const publicAPIMaxDBConns int32 = 16

// publicConsumerMaxDBConns is the connection ceiling of the separate pool that serves
// unauthenticated app traffic (OTA files and OFREP flags), so a spike there cannot take
// connections from the authenticated API, and the API cannot starve apps.
const publicConsumerMaxDBConns int32 = 2

// publicConsumerMaxDBConnsEnv overrides publicConsumerMaxDBConns with a value in
// 1..publicConsumerMaxDBConnsLimit.
const publicConsumerMaxDBConnsEnv = "PUBLIC_CONSUMER_MAX_DB_CONNS"

// publicConsumerMaxDBConnsLimit bounds the env override so a typo cannot exhaust Postgres.
const publicConsumerMaxDBConnsLimit = 16

func openServiceDatabase(ctx context.Context, databaseURL string) (*pgxpool.Pool, error) {
	return openCappedDatabase(ctx, databaseURL, publicAPIMaxDBConns, "api")
}

// openPublicConsumerDatabase opens the pool for OTA and OFREP. override is the raw value of
// publicConsumerMaxDBConnsEnv; empty uses publicConsumerMaxDBConns.
func openPublicConsumerDatabase(ctx context.Context, databaseURL, override string) (*pgxpool.Pool, error) {
	limit, err := publicConsumerConnLimit(override)
	if err != nil {
		return nil, err
	}
	return openCappedDatabase(ctx, databaseURL, limit, "public_consumers")
}

func publicConsumerConnLimit(override string) (int32, error) {
	if override == "" {
		return publicConsumerMaxDBConns, nil
	}
	value, err := strconv.Atoi(override)
	if err != nil || value < 1 || value > publicConsumerMaxDBConnsLimit {
		return 0, fmt.Errorf("%s must be between 1 and %d", publicConsumerMaxDBConnsEnv, publicConsumerMaxDBConnsLimit)
	}
	return int32(value), nil
}

func openCappedDatabase(ctx context.Context, databaseURL string, limit int32, name string) (*pgxpool.Pool, error) {
	pool, err := postgres.NewPoolWithLimit(ctx, databaseURL, limit)
	if err != nil {
		return nil, err
	}
	slog.Info("postgres_pool_configured", "pool", name, "max_conns", pool.Config().MaxConns)
	return pool, nil
}
