package servicelog

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"testing"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/stretchr/testify/require"
)

func TestIdentifyIsOnEveryLine(t *testing.T) {
	var buf bytes.Buffer
	logger := slog.New(NewHandler(slog.NewJSONHandler(&buf, nil), Resource{Name: "worker"}))
	ctx, line := NewLine(context.Background())
	Identify(ctx, "organization_id", "org_1", "project_id", "", "job_id", "job_1", "source_file_id", nil)
	Identify(ctx, "organization_id", "org_2", "project_id", "project_1")

	logger.WarnContext(ctx, "halfway", "job_id", "other_job")
	logger.With("project_id", "with_project").InfoContext(ctx, "with")
	logger.InfoContext(context.Background(), "elsewhere")

	entries := decodeLogLines(t, &buf)
	require.Len(t, entries, 3)
	require.Equal(t, "org_1", entries[0]["organization_id"], "the first value is kept")
	require.Equal(t, "project_1", entries[0]["project_id"])
	require.Equal(t, "other_job", entries[0]["job_id"], "the record's own field wins")
	require.NotContains(t, entries[0], "source_file_id")
	require.Equal(t, "with_project", entries[1]["project_id"])
	require.NotContains(t, entries[2], "organization_id")
	require.Equal(t, []any{"organization_id", "org_1", "job_id", "job_1", "project_id", "project_1"}, line.Attrs(nil))
}

func TestIdentifyWritesEachKeyOnceOnTheAccessLine(t *testing.T) {
	var buf bytes.Buffer
	previous := slog.Default()
	slog.SetDefault(slog.New(NewHandler(slog.NewJSONHandler(&buf, nil), Resource{Name: "svc"})))
	t.Cleanup(func() { slog.SetDefault(previous) })

	serve(Options{}, "GET /v1/jobs", "/v1/jobs", func(_ http.ResponseWriter, r *http.Request) {
		Identify(r.Context(), "organization_id", "org_1", "project_id", "project_1")
	})

	require.Equal(t, 1, bytes.Count(buf.Bytes(), []byte(`"organization_id"`)), buf.String())
	entry := decodeLogLine(t, &buf)
	require.Equal(t, "org_1", entry["organization_id"])
	require.Equal(t, "project_1", entry["project_id"])
}

func TestFailContext(t *testing.T) {
	ctx, line := NewLine(context.Background())
	FailContext(ctx, "save_failed", "save", fmt.Errorf("save: %w", &pgconn.PgError{Code: "23505", ConstraintName: "uniq", Detail: "Key (name)=(secret)"}))
	FailContext(ctx, "second", "later", errors.New("ignored"))
	attrs := line.Attrs(nil)
	require.Contains(t, attrs, "save_failed")
	require.Contains(t, attrs, "23505")
	require.NotContains(t, attrs, "second")
	require.NotContains(t, fmt.Sprint(attrs...), "secret")

	buf := captureLog(t)
	FailContext(context.Background(), "alone", "save", errors.New("boom"))
	require.Equal(t, "alone", decodeLogLine(t, buf)["msg"])
}
