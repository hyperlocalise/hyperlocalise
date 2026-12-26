package main

import (
	"context"
	"fmt"
	"log/slog"
	"strconv"

	"github.com/hyperlocalise/hyperlocalise/internal/postgres"
	"github.com/jackc/pgx/v5/pgxpool"
)

// goSvcMaxDBConns is the number of connections one go-svc task may open. They go to PgBouncer,
// which shares fewer Postgres connections between all its clients. Requests wait here when all are
// busy, and BenchmarkDatabaseEditorOpenAtOnce shows how long. Guideline search shares this pool.
const goSvcMaxDBConns int32 = 16

// goSvcMaxDBConnsEnv overrides goSvcMaxDBConns with a value in 1..goSvcMaxDBConnsLimit.
const goSvcMaxDBConnsEnv = "GO_SVC_MAX_DB_CONNS"

// goSvcMaxDBConnsLimit bounds the env override so a typo cannot use up PgBouncer's clients.
const goSvcMaxDBConnsLimit = 64

// openServiceDatabase opens the pool that all routes share. override is the raw value of
// goSvcMaxDBConnsEnv; empty uses goSvcMaxDBConns. A smaller pool_max_conns in the URL wins.
func openServiceDatabase(ctx context.Context, databaseURL, override string) (*pgxpool.Pool, error) {
	limit, err := goSvcConnLimit(override)
	if err != nil {
		return nil, err
	}
	pool, err := postgres.NewPoolWithLimit(ctx, databaseURL, limit)
	if err != nil {
		return nil, err
	}
	slog.Info("postgres_pool_configured", "max_conns", pool.Config().MaxConns)
	return pool, nil
}

func goSvcConnLimit(override string) (int32, error) {
	if override == "" {
		return goSvcMaxDBConns, nil
	}
	value, err := strconv.Atoi(override)
	if err != nil || value < 1 || value > goSvcMaxDBConnsLimit {
		return 0, fmt.Errorf("%s must be between 1 and %d", goSvcMaxDBConnsEnv, goSvcMaxDBConnsLimit)
	}
	return int32(value), nil
}
