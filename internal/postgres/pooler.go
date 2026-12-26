package postgres

import (
	"errors"
	"net/url"
	"os"
	"strings"
)

const (
	// DirectURLEnv is the direct PostgreSQL connection string. Migrations always use it.
	DirectURLEnv = "DATABASE_URL"
	// PoolerURLEnv is the PgBouncer connection string. Apps and services prefer it over
	// DirectURLEnv when it is set.
	PoolerURLEnv = "DATABASE_POOLER_URL"

	execModeParam = "default_query_exec_mode"
	// poolerExecMode keeps typed parameters (pgx describes each statement once per connection
	// and caches the result) while executing through unnamed statements, which PgBouncer in
	// transaction pooling mode supports at every version. pgx's default mode names prepared
	// statements, which PgBouncer before 1.21, or with max_prepared_statements = 0, rejects.
	poolerExecMode = "cache_describe"
)

// RuntimeURLFromEnv returns the connection string an app or service should use: the PgBouncer
// URL when PoolerURLEnv is set, made safe for transaction pooling by PoolerURL, otherwise
// DirectURLEnv unchanged. It returns "" when neither is set.
func RuntimeURLFromEnv() (string, error) {
	if pooler := strings.TrimSpace(os.Getenv(PoolerURLEnv)); pooler != "" {
		return PoolerURL(pooler)
	}
	return os.Getenv(DirectURLEnv), nil
}

// PoolerURL sets pgx's default_query_exec_mode on a PgBouncer connection string so queries run
// without named prepared statements. A mode already set in the string is kept, so a PgBouncer
// with max_prepared_statements enabled can opt back into cache_statement.
func PoolerURL(connString string) (string, error) {
	connString = strings.TrimSpace(connString)
	if connString == "" {
		return "", errors.New("pooler connection string is empty")
	}
	if strings.HasPrefix(connString, "postgres://") || strings.HasPrefix(connString, "postgresql://") {
		parsed, err := url.Parse(connString)
		if err != nil {
			return "", errors.New("invalid pooler connection URL")
		}
		query := parsed.Query()
		if query.Get(execModeParam) != "" {
			return connString, nil
		}
		query.Set(execModeParam, poolerExecMode)
		parsed.RawQuery = query.Encode()
		return parsed.String(), nil
	}
	// Keyword/value form, such as "host=pgbouncer dbname=app".
	for _, field := range strings.Fields(connString) {
		if strings.HasPrefix(field, execModeParam+"=") {
			return connString, nil
		}
	}
	return connString + " " + execModeParam + "=" + poolerExecMode, nil
}
