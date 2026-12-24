package main

import (
	"context"
	"encoding/json"
	"os"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/memorymatch"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

type staticDatabase struct{ pool *pgxpool.Pool }

func (d staticDatabase) querier(context.Context) (memorymatch.Querier, error) { return d.pool, nil }

type scopeFixture struct {
	pool           *pgxpool.Pool
	userID         string
	organizationID string
}

func newScopeFixture(t *testing.T) scopeFixture {
	t.Helper()
	url := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if url == "" {
		t.Skip("set DATABASE_URL to run memory match database tests")
	}
	pool, err := pgxpool.New(t.Context(), url)
	require.NoError(t, err)
	t.Cleanup(pool.Close)
	require.NoError(t, pool.Ping(t.Context()))
	suffix := uuid.NewString()
	f := scopeFixture{pool: pool, userID: uuid.NewString(), organizationID: uuid.NewString()}
	f.exec(t, `insert into users (id, workos_user_id, email) values ($1, $2, $3)`, f.userID, "user_"+suffix, suffix+"@example.com")
	f.exec(t, `insert into organizations (id, workos_organization_id, name, slug, lifecycle_status) values ($1, $2, $3, $4, 'active')`,
		f.organizationID, "org_"+suffix, "Acme "+suffix, "org-"+strings.ReplaceAll(suffix[:12], "-", ""))
	t.Cleanup(func() {
		cleanup := context.Background()
		_, _ = pool.Exec(cleanup, `delete from organizations where id = $1`, f.organizationID)
		_, _ = pool.Exec(cleanup, `delete from users where id = $1`, f.userID)
	})
	return f
}

func (f scopeFixture) exec(t *testing.T, sql string, args ...any) {
	t.Helper()
	_, err := f.pool.Exec(t.Context(), sql, args...)
	require.NoError(t, err)
}

func (f scopeFixture) memory(t *testing.T) string {
	t.Helper()
	id := uuid.NewString()
	f.exec(t, `insert into memories (id, organization_id, created_by_user_id, name, description, status, source) values ($1, $2, $3, 'Product TM', '', 'active', 'native')`,
		id, f.organizationID, f.userID)
	return id
}

func (f scopeFixture) entry(t *testing.T, memoryID, targetLocale, source, status string) {
	t.Helper()
	f.exec(t, `insert into memory_entries (memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text, match_score, provenance, review_status, created_by_user_id)
		values ($1, 'en-US', $2, $3, $4, $5, 100, 'manual', $6, $7)`,
		memoryID, targetLocale, source, memorymatch.NormalizeSourceText(source), "fr "+source, status, f.userID)
}

// Against Postgres: approved entries of the scope only, scored across slices exactly as one index
// over the whole scope scores them.
func TestHandleMatchesScopeInSlices(t *testing.T) {
	f := newScopeFixture(t)
	memoryID := f.memory(t)
	otherID := f.memory(t)
	sources := []string{
		"Save changes", "Save your changes", "Delete file", "Your changes were saved.",
		"Could not load the project. Try again later.", "Yes", "Open the settings", "Upload a new file",
		"Invite a team member", "Billing plan updated", "<b>Bold</b> & co",
	}
	for _, source := range sources {
		f.entry(t, memoryID, "fr-FR", source, "approved")
	}
	f.entry(t, memoryID, "de-DE", "Exact elsewhere", "approved")
	f.entry(t, otherID, "fr-FR", "Other memory text", "approved")
	f.entry(t, memoryID, "fr-FR", "Pending entry text", "pending")

	texts := []string{
		"Save changes", "Save  changes", "Delete files", "Yas", "Exact elsewhere", "Other memory text",
		"Pending entry text", "Something entirely different", "Save changes", "<b>Bold</b> & co!",
	}
	request := memoryMatchRequest{
		SchemaVersion: memoryMatchSchemaVersion, MemoryIDs: []string{memoryID},
		SourceLocale: "en-US", TargetLocale: "fr-FR", SourceTexts: texts,
	}
	whole := memorymatch.NewIndex(sources)
	for _, sliceEntries := range []int{3, 4, len(sources), 1000} {
		handler := &memoryMatchHandler{logger: quietLogger(), database: staticDatabase{pool: f.pool}, sliceEntries: sliceEntries}
		response, err := handler.Handle(t.Context(), request)
		require.NoError(t, err)
		require.Len(t, response.Matches, len(texts))
		for i, text := range texts {
			require.Equal(t, whole.BestScore(text), response.Matches[i].Score, "slice %d, %q", sliceEntries, text)
		}
		require.Equal(t, 100, response.Matches[0].Score)
		require.Equal(t, "Save changes", *response.Matches[0].NormalizedText)
		require.Equal(t, 99, response.Matches[1].Score)
		require.Less(t, response.Matches[4].Score, 100)
		require.Less(t, response.Matches[5].Score, 100)
		require.Less(t, response.Matches[6].Score, 100)
		require.Equal(t, response.Matches[0], response.Matches[8])
	}

	// Ranges cut on slice boundaries match as the whole scope does, an earlier range keeping a tie.
	var ids []string
	rows, err := f.pool.Query(t.Context(), `select id::text from memory_entries
        where memory_id = $1 and target_locale = 'fr-FR' and review_status = 'approved' order by id`, memoryID)
	require.NoError(t, err)
	for rows.Next() {
		var id string
		require.NoError(t, rows.Scan(&id))
		ids = append(ids, id)
	}
	require.NoError(t, rows.Err())
	require.Len(t, ids, len(sources))
	wholeResponse, err := (&memoryMatchHandler{logger: quietLogger(), database: staticDatabase{pool: f.pool}, sliceEntries: 3}).Handle(t.Context(), request)
	require.NoError(t, err)
	merged := make([]memoryMatchResult, len(texts))
	for _, bounds := range [][2]string{{"", ids[2]}, {ids[2], ids[8]}, {ids[8], ""}} {
		ranged := request
		ranged.AfterID, ranged.ThroughID = bounds[0], bounds[1]
		part, err := (&memoryMatchHandler{logger: quietLogger(), database: staticDatabase{pool: f.pool}, sliceEntries: 3}).Handle(t.Context(), ranged)
		require.NoError(t, err)
		for i, match := range part.Matches {
			if match.Score > merged[i].Score {
				merged[i] = match
			}
		}
	}
	require.Equal(t, wholeResponse.Matches, merged)

	// Fewer than four texts are scanned instead of indexed, with the same scores.
	few := request
	few.SourceTexts = []string{"Delete files", "Yas"}
	response, err := (&memoryMatchHandler{logger: quietLogger(), database: staticDatabase{pool: f.pool}}).Handle(t.Context(), few)
	require.NoError(t, err)
	require.Equal(t, whole.BestScore("Delete files"), response.Matches[0].Score)
	require.Equal(t, whole.BestScore("Yas"), response.Matches[1].Score)

	// A project can attach any number of memories, and all of them are matched.
	many := request
	many.MemoryIDs = make([]string, 0, 252)
	for range 250 {
		many.MemoryIDs = append(many.MemoryIDs, uuid.NewString())
	}
	many.MemoryIDs = append(many.MemoryIDs, memoryID, otherID)
	response, err = (&memoryMatchHandler{logger: quietLogger(), database: staticDatabase{pool: f.pool}}).Handle(t.Context(), many)
	require.NoError(t, err)
	require.Equal(t, 100, response.Matches[0].Score)
	require.Equal(t, whole.BestScore("Delete files"), response.Matches[2].Score)
	require.Equal(t, 100, response.Matches[5].Score, "the last memory of the list is matched too")

	// No memories: every text scores 0, encoded as null text.
	empty := request
	empty.MemoryIDs = nil
	response, err = (&memoryMatchHandler{logger: quietLogger(), database: staticDatabase{pool: f.pool}}).Handle(t.Context(), empty)
	require.NoError(t, err)
	encoded, err := json.Marshal(response.Matches[0])
	require.NoError(t, err)
	require.JSONEq(t, `{"score":0,"normalizedText":null}`, string(encoded))
}
