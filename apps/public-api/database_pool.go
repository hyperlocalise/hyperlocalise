package main

import (
	"context"
	"fmt"
	"log/slog"
	"strconv"

	"github.com/jackc/pgx/v5/pgxpool"
)

// publicAPIMaxDBConns is the connection ceiling for one public-api task.
// pgx otherwise uses max(4, runtime.NumCPU()). On Fargate, NumCPU is the host
// size, so a 1 vCPU task can hold one connection per host CPU.
const publicAPIMaxDBConns int32 = 4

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
	config, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		return nil, err
	}
	if config.MaxConns > limit {
		config.MaxConns = limit
	}
	slog.Info("postgres_pool_configured", "pool", name, "max_conns", config.MaxConns)
	return pgxpool.NewWithConfig(ctx, config)
}
