package main

import (
	"fmt"
	"os"
	"strconv"
	"testing"
	"time"

	editor_export "github.com/hyperlocalise/hyperlocalise/internal/i18n/editor-export"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

// TestSpikeSyncBilingualImport times one public API bilingual import of SPIKE_SYNC_ROWS rows for
// the HL-1094 trigger-cost spike. The orchestrator in tools/spikes/sync-changes runs it; it
// skips everywhere else. Throwaway.
func TestSpikeSyncBilingualImport(t *testing.T) {
	projectID := os.Getenv("SPIKE_SYNC_PROJECT")
	if projectID == "" || os.Getenv("SPIKE_SYNC_ROWS") == "" {
		t.Skip("run by the tools/spikes/sync-changes orchestrator")
	}
	ctx := t.Context()
	pool, err := pgxpool.New(ctx, os.Getenv("DATABASE_URL"))
	require.NoError(t, err)
	defer pool.Close()
	store := &postgresStore{pool: pool, webhookSecrets: &stubWebhookSecretMinter{}}
	actor := principal{TokenID: "spike", UserID: os.Getenv("SPIKE_SYNC_USER"), OrganizationID: os.Getenv("SPIKE_SYNC_ORG"), Role: "admin"}
	n, err := strconv.Atoi(os.Getenv("SPIKE_SYNC_ROWS"))
	require.NoError(t, err)
	path := "en.json"
	rows := make([]editor_export.Row, n)
	for i := range rows {
		rows[i] = editor_export.Row{SourcePath: path, Key: fmt.Sprintf("key_%d", i+1), TargetLocale: "fr", TargetText: fmt.Sprintf("Bilingue %d", i+1)}
	}
	start := time.Now()
	counts, err := store.importBilingualRows(ctx, actor, projectID, bilingualImportInput{Locale: "fr", FilePath: &path, Rows: rows})
	elapsed := time.Since(start)
	require.NoError(t, err)
	require.Equal(t, n, counts.Imported)
	require.NoError(t, os.WriteFile(os.Getenv("SPIKE_SYNC_REPORT"), []byte(strconv.FormatInt(elapsed.Microseconds(), 10)), 0o600))
}
