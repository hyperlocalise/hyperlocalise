package main

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestOpenServiceDatabaseCapsPool(t *testing.T) {
	pool, err := openServiceDatabase(t.Context(), "postgres://dbuser:dbpassword@example.com:5433/app?sslmode=disable")
	require.NoError(t, err)
	t.Cleanup(pool.Close)

	require.EqualValues(t, publicAPIMaxDBConns, pool.Config().MaxConns)
}

func TestOpenServiceDatabaseKeepsSmallerPoolCap(t *testing.T) {
	pool, err := openServiceDatabase(t.Context(), "postgres://dbuser:dbpassword@example.com:5433/app?sslmode=disable&pool_max_conns=2")
	require.NoError(t, err)
	t.Cleanup(pool.Close)

	require.EqualValues(t, 2, pool.Config().MaxConns)
}

func TestOpenPublicConsumerDatabaseUsesOwnCap(t *testing.T) {
	pool, err := openPublicConsumerDatabase(t.Context(), "postgres://dbuser:dbpassword@example.com:5433/app?sslmode=disable", "")
	require.NoError(t, err)
	t.Cleanup(pool.Close)

	require.EqualValues(t, publicConsumerMaxDBConns, pool.Config().MaxConns)
}

func TestOpenPublicConsumerDatabaseHonoursOverride(t *testing.T) {
	pool, err := openPublicConsumerDatabase(t.Context(), "postgres://dbuser:dbpassword@example.com:5433/app?sslmode=disable", "3")
	require.NoError(t, err)
	t.Cleanup(pool.Close)

	require.EqualValues(t, 3, pool.Config().MaxConns)
}

func TestPublicConsumerConnLimitRejectsBadOverride(t *testing.T) {
	for _, value := range []string{"0", "-1", "abc", "17"} {
		_, err := publicConsumerConnLimit(value)
		require.Error(t, err, value)
	}
}
