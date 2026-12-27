package ota

import (
	"context"
	"errors"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

// failingDB fails every read. public-api's tests run the queries against Postgres.
type failingDB struct{ err error }

func (f failingDB) QueryRow(context.Context, string, ...any) pgx.Row { return f }

func (f failingDB) Scan(...any) error { return f.err }

func TestPGLookupErrors(t *testing.T) {
	down := errors.New("db down")
	for name, test := range map[string]struct {
		lookup *PGLookup
		want   error
	}{
		"nil lookup":  {nil, ErrNotFound},
		"no rows":     {NewPGLookup(failingDB{pgx.ErrNoRows}), ErrNotFound},
		"query error": {NewPGLookup(failingDB{down}), down},
	} {
		t.Run(name, func(t *testing.T) {
			_, err := test.lookup.Manifest(t.Context(), "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")
			require.ErrorIs(t, err, test.want)
			_, _, err = test.lookup.Content(t.Context(), "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "fr", "a.json")
			require.ErrorIs(t, err, test.want)
		})
	}
}
