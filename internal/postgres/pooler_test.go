package postgres

import (
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

func TestPoolerURLSetsExecMode(t *testing.T) {
	got, err := PoolerURL("postgres://app:secret@pgbouncer:6432/app?sslmode=require")
	require.NoError(t, err)
	config, err := pgx.ParseConfig(got)
	require.NoError(t, err)
	require.Equal(t, pgx.QueryExecModeCacheDescribe, config.DefaultQueryExecMode)
	require.Equal(t, "pgbouncer", config.Host)
}

func TestPoolerURLKeepsExplicitExecMode(t *testing.T) {
	in := "postgresql://app@pgbouncer/app?default_query_exec_mode=cache_statement"
	got, err := PoolerURL(in)
	require.NoError(t, err)
	require.Equal(t, in, got)
}

func TestPoolerURLKeywordForm(t *testing.T) {
	got, err := PoolerURL("host=pgbouncer dbname=app")
	require.NoError(t, err)
	config, err := pgx.ParseConfig(got)
	require.NoError(t, err)
	require.Equal(t, pgx.QueryExecModeCacheDescribe, config.DefaultQueryExecMode)

	kept, err := PoolerURL("host=pgbouncer default_query_exec_mode=exec")
	require.NoError(t, err)
	require.Equal(t, "host=pgbouncer default_query_exec_mode=exec", kept)
}

func TestPoolerURLRejectsEmpty(t *testing.T) {
	_, err := PoolerURL("  ")
	require.Error(t, err)
}

func TestRuntimeURLFromEnvPrefersPooler(t *testing.T) {
	t.Setenv(DirectURLEnv, "postgres://app@db/app")
	t.Setenv(PoolerURLEnv, "")
	got, err := RuntimeURLFromEnv()
	require.NoError(t, err)
	require.Equal(t, "postgres://app@db/app", got)

	t.Setenv(PoolerURLEnv, "postgres://app@pgbouncer/app")
	got, err = RuntimeURLFromEnv()
	require.NoError(t, err)
	require.Equal(t, "postgres://app@pgbouncer/app?default_query_exec_mode=cache_describe", got)
}
