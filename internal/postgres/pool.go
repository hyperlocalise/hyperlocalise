// Package postgres contains shared PostgreSQL connection setup.
package postgres

import (
	"context"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// NewPool creates a PostgreSQL pool from databaseURL.
func NewPool(ctx context.Context, databaseURL string) (*pgxpool.Pool, error) {
	return pgxpool.New(ctx, databaseURL)
}

// NewPoolWithLimit creates a PostgreSQL pool of up to limit connections. A smaller pool_max_conns
// in databaseURL wins. Without a limit, pgx uses the number of CPUs, which on Fargate is that of
// the host.
func NewPoolWithLimit(ctx context.Context, databaseURL string, limit int32) (*pgxpool.Pool, error) {
	config, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		return nil, err
	}
	// pgxpool takes pool_max_conns out of its own config, so only pgx's shows whether the URL had
	// it. Without it, MaxConns is pgx's default, which can be below the limit.
	connConfig, err := pgx.ParseConfig(databaseURL)
	if err != nil {
		return nil, err
	}
	if _, set := connConfig.RuntimeParams["pool_max_conns"]; !set || config.MaxConns > limit {
		config.MaxConns = limit
	}
	return pgxpool.NewWithConfig(ctx, config)
}
