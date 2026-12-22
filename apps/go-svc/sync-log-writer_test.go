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

// TestSyncLogConcurrentWriter is the go-svc writer of the HL-1098 concurrent-writer test:
// editor saves. TestConcurrentWritersAcrossCodebases in internal/synclog runs it; it skips
// everywhere else.
func TestSyncLogConcurrentWriter(t *testing.T) {
	projectID := os.Getenv("SYNC_LOG_PROJECT")
	if projectID == "" {
		t.Skip("run by TestConcurrentWritersAcrossCodebases in internal/synclog")
	}
	pool, err := pgxpool.New(t.Context(), os.Getenv("DATABASE_URL"))
	require.NoError(t, err)
	defer pool.Close()
	api := &editorCatAPI{editorCatCore: editorCatCore{Pool: pool}}
	actor := editorCatActor{UserID: os.Getenv("SYNC_LOG_USER"), OrganizationID: os.Getenv("SYNC_LOG_ORG"), OrganizationSlug: "sync-log", Role: "admin"}
	project := editorCatProject{ID: projectID, Source: "native", SourceLocale: "en"}
	keys := strings.Split(os.Getenv("SYNC_LOG_KEYS"), ",")
	writes, err := strconv.Atoi(os.Getenv("SYNC_LOG_WRITES"))
	require.NoError(t, err)

	saved := 0
	for i := range writes {
		body := fmt.Sprintf(`{"sourcePath":"en.json","targetLocale":%q,"externalStringId":%q,"text":"go-svc %d","approve":%t}`,
			[]string{"fr", "de"}[rand.IntN(2)], keys[rand.IntN(len(keys))], i, i%2 == 0)
		_, _, err := api.saveTranslation(httptest.NewRequest("POST", "/", strings.NewReader(body)), actor, project)
		var catErr *editorCatError
		if errors.As(err, &catErr) && (catErr.Code == "translation_key_not_found" || catErr.Code == "group_membership_changed") {
			continue // the public API writer deleted this key
		}
		require.NoError(t, err)
		saved++
	}
	require.NoError(t, os.WriteFile(os.Getenv("SYNC_LOG_REPORT"), []byte(strconv.Itoa(saved)), 0o600))
}
