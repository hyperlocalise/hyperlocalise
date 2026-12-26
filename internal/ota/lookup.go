package ota

import (
	"context"
	"errors"
	"strings"

	"github.com/jackc/pgx/v5"
)

type DB interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

var ErrNotFound = errors.New("ota release not found")

// Lookup reads from the latest successful release of a distribution that is not revoked. A missing
// distribution, release or file is ErrNotFound.
type Lookup interface {
	Manifest(ctx context.Context, hash string) ([]byte, error)
	Content(ctx context.Context, hash, locale, path string) (body, format string, err error)
}

type PGLookup struct {
	pool DB
}

func NewPGLookup(pool DB) *PGLookup {
	return &PGLookup{pool: pool}
}

const latestReleaseSQL = `
		from ota_distributions d
		inner join ota_releases r on r.distribution_id = d.id
		where d.public_hash = $1
			and d.revoked_at is null
			and r.status = 'success'
		order by r.sequence desc
		limit 1`

func (l *PGLookup) Manifest(ctx context.Context, hash string) ([]byte, error) {
	var manifest []byte
	err := l.read(ctx, `select r.manifest`+latestReleaseSQL, []any{strings.ToLower(hash)}, &manifest)
	return manifest, err
}

// Content reads one file. contents holds every file in every language, so Postgres takes the file
// out, and only of the release that the subquery picks.
func (l *PGLookup) Content(ctx context.Context, hash, locale, path string) (string, string, error) {
	var (
		body   *string
		format string
	)
	err := l.read(ctx, `
		select latest.contents -> $2::text ->> $3::text, latest.format
		from (select r.contents, d.format`+latestReleaseSQL+`) latest`,
		[]any{strings.ToLower(hash), locale, path}, &body, &format)
	if err != nil {
		return "", "", err
	}
	if body == nil {
		return "", "", ErrNotFound
	}
	return *body, format, nil
}

func (l *PGLookup) read(ctx context.Context, sql string, args []any, dest ...any) error {
	if l == nil || l.pool == nil {
		return ErrNotFound
	}
	err := l.pool.QueryRow(ctx, sql, args...).Scan(dest...)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	return err
}
