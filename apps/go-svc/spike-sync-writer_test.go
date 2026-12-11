package main

import (
	"errors"
	"fmt"
	"math/rand/v2"
	"net/http/httptest"
	"os"
	"strconv"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

// TestSpikeSyncWriter is the go-svc writer of the HL-1088 spike. The orchestrator in
// tools/spikes/sync-changes runs it; it skips everywhere else. Throwaway.
func TestSpikeSyncWriter(t *testing.T) {
	projectID := os.Getenv("SPIKE_SYNC_PROJECT")
	if projectID == "" {
		t.Skip("run by the tools/spikes/sync-changes orchestrator")
	}
	pool, err := pgxpool.New(t.Context(), os.Getenv("DATABASE_URL"))
	require.NoError(t, err)
	defer pool.Close()
	api := &editorCatAPI{pool: pool}
	actor := editorCatActor{userID: os.Getenv("SPIKE_SYNC_USER"), organizationID: os.Getenv("SPIKE_SYNC_ORG"), organizationSlug: "spike", role: "admin"}
	project := editorCatProject{ID: projectID, Source: "native", SourceLocale: "en"}
	keys := strings.Split(os.Getenv("SPIKE_SYNC_KEYS"), ",")
	writes, err := strconv.Atoi(os.Getenv("SPIKE_SYNC_WRITES"))
	require.NoError(t, err)

	saved := 0
	for i := range writes {
		body := fmt.Sprintf(`{"sourcePath":"en.json","targetLocale":%q,"externalStringId":%q,"text":"go-svc %d","approve":%t}`,
			[]string{"fr", "de"}[rand.IntN(2)], keys[rand.IntN(len(keys))], i, i%2 == 0)
		_, _, err := api.saveTranslation(httptest.NewRequest("POST", "/", strings.NewReader(body)), actor, project)
		var catErr *editorCatError
		if errors.As(err, &catErr) && (catErr.code == "translation_key_not_found" || catErr.code == "group_membership_changed") {
			continue // the public API writer deleted this key
		}
		require.NoError(t, err)
		saved++
	}
	require.NoError(t, os.WriteFile(os.Getenv("SPIKE_SYNC_REPORT"), []byte(strconv.Itoa(saved)), 0o600))
}
