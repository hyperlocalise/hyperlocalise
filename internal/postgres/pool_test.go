package postgres

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestNewPoolPreservesParsedConnectionSettings(t *testing.T) {
	pool, err := NewPool(context.Background(), "postgres://dbuser:dbpassword@example.com:5433/app?sslmode=disable&pool_max_conns=7")
	require.NoError(t, err)
	require.NotNil(t, pool)
	t.Cleanup(pool.Close)

	config := pool.Config()
	require.Equal(t, "example.com", config.ConnConfig.Host)
	require.Equal(t, uint16(5433), config.ConnConfig.Port)
	require.Equal(t, "dbuser", config.ConnConfig.User)
	require.Equal(t, "app", config.ConnConfig.Database)
	require.EqualValues(t, 7, config.MaxConns)
	require.Nil(t, config.ConnConfig.Tracer)
}

func TestNewPoolRejectsInvalidURL(t *testing.T) {
	pool, err := NewPool(context.Background(), "not a postgres URL")
	require.Error(t, err)
	require.Nil(t, pool)
}

func TestNewPoolWithLimit(t *testing.T) {
	const url = "postgres://dbuser:dbpassword@example.com:5433/app?sslmode=disable"
	for name, test := range map[string]struct {
		url         string
		limit, want int32
	}{
		// 200 is above the CPU count of the machine, and 1 is below it.
		"limit above pgx's default": {url: url, limit: 200, want: 200},
		"limit below pgx's default": {url: url, limit: 1, want: 1},
		"smaller limit in the URL":  {url: url + "&pool_max_conns=2", limit: 16, want: 2},
		"larger limit in the URL":   {url: url + "&pool_max_conns=50", limit: 16, want: 16},
	} {
		t.Run(name, func(t *testing.T) {
			pool, err := NewPoolWithLimit(t.Context(), test.url, test.limit)
			require.NoError(t, err)
			t.Cleanup(pool.Close)
			require.Equal(t, test.want, pool.Config().MaxConns)
		})
	}
}
