package main

import (
	"errors"
	"fmt"
	"math/rand/v2"
	"os"
	"strconv"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

// TestSpikeSyncWriter is the public API writer of the HL-1088 spike: translation writes, source
// text changes that reset approved translations, and string deletes. The orchestrator in
// tools/spikes/sync-changes runs it; it skips everywhere else. Throwaway.
func TestSpikeSyncWriter(t *testing.T) {
	projectID := os.Getenv("SPIKE_SYNC_PROJECT")
	if projectID == "" {
		t.Skip("run by the tools/spikes/sync-changes orchestrator")
	}
	ctx := t.Context()
	pool, err := pgxpool.New(ctx, os.Getenv("DATABASE_URL"))
	require.NoError(t, err)
	defer pool.Close()
	store := &postgresStore{pool: pool, webhookSecrets: &stubWebhookSecretMinter{}}
	actor := principal{TokenID: "spike", UserID: os.Getenv("SPIKE_SYNC_USER"), OrganizationID: os.Getenv("SPIKE_SYNC_ORG"), Role: "admin"}
	keys := strings.Split(os.Getenv("SPIKE_SYNC_KEYS"), ",")
	loose := strings.Split(os.Getenv("SPIKE_SYNC_LOOSE_KEYS"), ",")
	doomed := strings.Split(os.Getenv("SPIKE_SYNC_DELETE_KEYS"), ",")
	writes, err := strconv.Atoi(os.Getenv("SPIKE_SYNC_WRITES"))
	require.NoError(t, err)

	saved := 0
	for i := range writes {
		key := keys[rand.IntN(len(keys))]
		switch {
		case i%10 == 9 && len(doomed) > 0:
			// Spread the deletes through the run so other writers race them.
			require.NoError(t, store.deleteString(ctx, actor, projectID, doomed[0]))
			doomed = doomed[1:]
		case i%7 == 6:
			// Approve both locales of a file-less string, then change its source text: one
			// transaction sends every approved translation back to review.
			key = loose[rand.IntN(len(loose))]
			for _, locale := range []string{"fr", "de"} {
				_, err := store.putTranslation(ctx, actor, projectID, key, locale,
					translationWrite{Text: fmt.Sprintf("public-api %d", i), Status: "approved"})
				require.NoError(t, err)
			}
			source := fmt.Sprintf("Source changed %d", i)
			_, err := store.updateString(ctx, actor, projectID, key, stringPatch{SourceText: &source})
			require.NoError(t, err)
		default:
			status := []string{"draft", "approved"}[i%2]
			_, err := store.putTranslation(ctx, actor, projectID, key, []string{"fr", "de"}[rand.IntN(2)],
				translationWrite{Text: fmt.Sprintf("public-api %d", i), Status: status})
			if errors.Is(err, errStringNotFound) {
				continue
			}
			require.NoError(t, err)
			saved++
		}
	}
	require.NoError(t, os.WriteFile(os.Getenv("SPIKE_SYNC_REPORT"), []byte(strconv.Itoa(saved)), 0o600))
}
