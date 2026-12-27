package main

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestOpenServiceDatabaseSizesPool(t *testing.T) {
	const url = "postgres://dbuser:dbpassword@example.com:5433/app?sslmode=disable"
	for name, test := range map[string]struct {
		url, override string
		want          int32
	}{
		"default":              {url: url, want: goSvcMaxDBConns},
		"override up":          {url: url, override: "40", want: 40},
		"override down":        {url: url, override: "2", want: 2},
		"smaller limit in URL": {url: url + "&pool_max_conns=2", want: 2},
		"larger limit in URL":  {url: url + "&pool_max_conns=50", want: goSvcMaxDBConns},
	} {
		t.Run(name, func(t *testing.T) {
			pool, err := openServiceDatabase(t.Context(), test.url, test.override)
			require.NoError(t, err)
			t.Cleanup(pool.Close)
			require.Equal(t, test.want, pool.Config().MaxConns)
		})
	}
}

func TestOpenServiceDatabaseRejectsBadOverride(t *testing.T) {
	for _, override := range []string{"0", "-1", "65", "many"} {
		_, err := openServiceDatabase(t.Context(), "postgres://dbuser@example.com/app", override)
		require.ErrorContains(t, err, goSvcMaxDBConnsEnv, override)
	}
}
