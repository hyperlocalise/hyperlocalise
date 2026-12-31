package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

func TestEditorCatTmBestMatches(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	memoryID := scope.MustMemory(t, "", "Product TM")
	mustAttachMemory(t, scope, scope.ProjectID, memoryID)
	exact := mustMemoryEntry(t, scope, memoryID, "en", "fr", "Click Save to continue", "Cliquez sur Enregistrer pour continuer")
	mustMemoryEntry(t, scope, memoryID, "en", "fr", "Click Save to continue now", "Cliquez sur Enregistrer maintenant")
	mustMemoryEntry(t, scope, memoryID, "en", "de", "Cancel", "Abbrechen")
	mustMemoryEntry(t, scope, memoryID, "en", "fr", "us", "nous")
	// The stored score is a quality hint, not how close the entry is to the segment.
	_, err := scope.Pool.Exec(t.Context(), `update memory_entries set match_score=72 where id=$1`, exact)
	require.NoError(t, err)
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/tm-best-matches"), `{
		"sourceLocale":"en","targetLocale":"fr",
		"segments":[
			{"externalStringId":"save","sourceText":"Click Save to continue"},
			{"externalStringId":"later","sourceText":"Click Save to continue later"},
			{"externalStringId":"cancel","sourceText":"Cancel"},
			{"externalStringId":"country","sourceText":"US"},
			{"externalStringId":"blank","sourceText":"  "},
			{"externalStringId":"wild","sourceText":"100%_off"}
		]}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Matches []editorCatTmBestMatch `json:"matches"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	// Scores are computed between the sources as pre-translation does. Other locales, blank text,
	// unmatched strings and "us" for "US" (case is kept) are left out.
	require.Equal(t, []editorCatTmBestMatch{
		{ExternalStringID: "save", MatchPercent: 100},
		{ExternalStringID: "later", MatchPercent: 82},
	}, body.Matches)
}

func TestEditorCatTmBestMatchesInContext(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	memoryID := scope.MustMemory(t, "", "Product TM")
	mustAttachMemory(t, scope, scope.ProjectID, memoryID)
	// A homograph: one source text, a unit per context.
	for _, unit := range []struct{ segmentKey, context, target string }{
		{"dialog.close", "Button that closes the dialog", "Fermer"},
		{"distance.close", "Adjective: near", "Proche"},
	} {
		_, err := scope.Pool.Exec(t.Context(), `
            insert into memory_entries (
                memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text,
                match_score, provenance, created_by_user_id, metadata
            ) values ($1, 'en', 'fr', 'Close', 'Close', $2, 100, 'manual', $3,
                jsonb_build_object('segmentKey', $4::text, 'context', $5::text))`,
			memoryID, unit.target, scope.UserID, unit.segmentKey, unit.context)
		require.NoError(t, err)
	}
	keyID := uuid.NewString()
	_, err := scope.Pool.Exec(t.Context(), `
        insert into project_translation_keys (
            id, organization_id, project_id, key, context, source_text, normalized_source_text
        ) values ($1, $2, $3, 'dialog.close', 'Button that closes the dialog', 'Close', 'close')`,
		keyID, scope.OrganizationID, scope.ProjectID)
	require.NoError(t, err)

	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/tm-best-matches"), `{
		"sourceLocale":"en","targetLocale":"fr",
		"segments":[
			{"externalStringId":"`+keyID+`","sourceText":"Close"},
			{"externalStringId":"elsewhere","sourceText":"Close"}
		]}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Matches []editorCatTmBestMatch `json:"matches"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	// The string's own unit is in context (101); a string with no known context gets 100.
	require.Equal(t, []editorCatTmBestMatch{
		{ExternalStringID: keyID, MatchPercent: 101},
		{ExternalStringID: "elsewhere", MatchPercent: 100},
	}, body.Matches)
}

// The exact-match lookup finds a string's own unit however many contexts share its source, and
// scores a source that differs only in spacing just below an exact match.
func TestEditorCatTmBestMatchesExactLookup(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	memoryID := scope.MustMemory(t, "", "Product TM")
	mustAttachMemory(t, scope, scope.ProjectID, memoryID)
	mustMemoryEntry(t, scope, memoryID, "en", "fr", "Save changes", "Enregistrer")
	// The string's own unit is the oldest, so it is not among the most recent candidates.
	_, err := scope.Pool.Exec(t.Context(), `
        insert into memory_entries (
            memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text,
            match_score, provenance, created_by_user_id, metadata, updated_at
        )
        select $1, 'en', 'fr', 'Close', 'Close', 'Fermer', 100, 'manual', $2,
            jsonb_build_object('segmentKey', 'close.' || n), now() + n * interval '1 minute'
        from generate_series(0, $3::int) as n`,
		memoryID, scope.UserID, editorCatTmBestMatchCandidateLimit+10)
	require.NoError(t, err)
	keyID := uuid.NewString()
	_, err = scope.Pool.Exec(t.Context(), `
        insert into project_translation_keys (
            id, organization_id, project_id, key, source_text, normalized_source_text
        ) values ($1, $2, $3, 'close.0', 'Close', 'close')`,
		keyID, scope.OrganizationID, scope.ProjectID)
	require.NoError(t, err)

	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/tm-best-matches"), `{
		"sourceLocale":"en","targetLocale":"fr",
		"segments":[
			{"externalStringId":"`+keyID+`","sourceText":"Close"},
			{"externalStringId":"spacing","sourceText":"Save  changes "}
		]}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Matches []editorCatTmBestMatch `json:"matches"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, []editorCatTmBestMatch{
		{ExternalStringID: keyID, MatchPercent: 101},
		{ExternalStringID: "spacing", MatchPercent: 99},
	}, body.Matches)
}

// The word search is the slow part, so it runs only when a string on the page has no exact match.
func TestEditorCatTmBestMatchesSkipsWordSearchForExactMatches(t *testing.T) {
	_, scope := editorCatTestAPI(t, "translator")
	memoryID := scope.MustMemory(t, "", "Product TM")
	mustAttachMemory(t, scope, scope.ProjectID, memoryID)
	mustMemoryEntry(t, scope, memoryID, "en", "fr", "Save changes", "Enregistrer")
	mustMemoryEntry(t, scope, memoryID, "en", "fr", "Delete this file", "Supprimer ce fichier")
	pool, statements := testenv.PoolWithConnections(t, 1)
	api := &editorCatAPI{Pool: pool}
	actor := editorCatActor{}
	actor.OrganizationID = scope.OrganizationID
	project := editorCatProject{ID: scope.ProjectID, Source: "native"}

	for name, test := range map[string]struct {
		segments string
		sent     int
		want     []editorCatTmBestMatch
	}{
		"all exact": {
			segments: `{"externalStringId":"save","sourceText":"Save changes"},{"externalStringId":"spacing","sourceText":"Delete  this file"}`,
			sent:     2, // The project's memories, and the exact matches.
			want:     []editorCatTmBestMatch{{"save", 100}, {"spacing", 99}},
		},
		"one without": {
			segments: `{"externalStringId":"save","sourceText":"Save changes"},{"externalStringId":"files","sourceText":"Delete this files"}`,
			sent:     4, // Also the words to search for, and the word search.
			want:     []editorCatTmBestMatch{{"save", 100}, {"files", 94}},
		},
	} {
		t.Run(name, func(t *testing.T) {
			request := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(
				`{"sourceLocale":"en","targetLocale":"fr","segments":[`+test.segments+`]}`))
			var body any
			var err error
			count := statements.During(func() { body, _, err = api.loadTmBestMatches(request, actor, project) })
			require.NoError(t, err)
			require.Equal(t, map[string]any{"matches": test.want}, body)
			require.Equal(t, test.sent, count.Sent)
		})
	}
}

// tmWordSearch is the statement that finds the entries sharing words with a page of strings. As a
// tracer, it keeps the one its pool sends.
type tmWordSearch struct {
	sql  string
	args []any
}

func (s *tmWordSearch) TraceQueryStart(ctx context.Context, _ *pgx.Conn, data pgx.TraceQueryStartData) context.Context {
	if strings.Contains(data.SQL, "ts_rank") {
		s.sql, s.args = data.SQL, data.Args
	}
	return ctx
}

func (s *tmWordSearch) TraceQueryEnd(context.Context, *pgx.Conn, pgx.TraceQueryEndData) {}

// captureTmWordSearch looks up the best matches of the sources, and returns the word search it sent.
func captureTmWordSearch(t testing.TB, scope *testenv.Scope, projectID, targetLocale string, sources []string) *tmWordSearch {
	t.Helper()
	config, err := pgxpool.ParseConfig(os.Getenv(testenv.EnvDatabaseURL))
	require.NoError(t, err)
	search := &tmWordSearch{}
	config.ConnConfig.Tracer = search
	pool, err := pgxpool.NewWithConfig(t.Context(), config)
	require.NoError(t, err)
	defer pool.Close()
	segments := make([]editorCatTmBestMatchSegment, len(sources))
	for i, source := range sources {
		segments[i] = editorCatTmBestMatchSegment{ExternalStringID: fmt.Sprintf("string-%d", i), SourceText: source}
	}
	body, err := json.Marshal(editorCatTmBestMatchesBody{SourceLocale: "en", TargetLocale: targetLocale, Segments: segments})
	require.NoError(t, err)
	actor := editorCatActor{}
	actor.OrganizationID = scope.OrganizationID
	_, _, err = (&editorCatAPI{Pool: pool}).loadTmBestMatches(
		httptest.NewRequest(http.MethodPost, "/", strings.NewReader(string(body))), actor,
		editorCatProject{ID: projectID, Source: "native"})
	require.NoError(t, err)
	require.NotEmpty(t, search.sql, "no word search was sent")
	return search
}

// Without the index of approved entries, a common word matches every pending entry and every other
// language of a memory first. The search stops using it if its conditions and the index's drift apart.
func TestEditorCatTmBestMatchesSearchesApprovedEntriesOfTheLanguage(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	memoryID := scope.MustMemory(t, "", "Product TM")
	mustAttachMemory(t, scope, scope.ProjectID, memoryID)
	_, err := scope.Pool.Exec(t.Context(), `
        insert into memory_entries (
            memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text, provenance, review_status
        )
        select $1, 'en', locale, text, text, 'x' || n, 'manual', case when n % 10 = 0 then 'approved' else 'pending' end
        from generate_series(1, 1000) as n
        cross join lateral (select 'Open billing page ' || n as text) as texts
        cross join unnest(array['fr', 'de', 'es']) as locale`, memoryID)
	require.NoError(t, err)
	// Closer than any approved French entry, but one is pending and one is German.
	mustMemoryEntry(t, scope, memoryID, "en", "de", "Open billing page settings now", "Jetzt")
	pending := mustMemoryEntry(t, scope, memoryID, "en", "fr", "Open billing page settings today", "Aujourd'hui")
	_, err = scope.Pool.Exec(t.Context(), `update memory_entries set review_status = 'pending' where id = $1`, pending)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `analyze memory_entries`)
	require.NoError(t, err)

	const source = "Open billing page settings"
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/tm-best-matches"),
		`{"sourceLocale":"en","targetLocale":"fr","segments":[{"externalStringId":"billing","sourceText":"`+source+`"}]}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Matches []editorCatTmBestMatch `json:"matches"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Len(t, body.Matches, 1)
	require.Equal(t, memoryinterchange.MatchScore(source, "Open billing page 10"), body.Matches[0].MatchPercent)

	search := captureTmWordSearch(t, scope, scope.ProjectID, "fr", []string{source})
	var plan string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), "explain (format json) "+search.sql, search.args...).Scan(&plan))
	require.Contains(t, plan, "idx_memory_entries_approved_search_vector")
}

// A string of another project does not lend its context, and an entry stored under an outdated
// normalized source still leaves the string to the word search.
func TestEditorCatTmBestMatchesExactLookupLimits(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	memoryID := scope.MustMemory(t, "", "Product TM")
	mustAttachMemory(t, scope, scope.ProjectID, memoryID)
	_, err := scope.Pool.Exec(t.Context(), `
        insert into memory_entries (
            memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text,
            match_score, provenance, created_by_user_id, metadata
        ) values
            ($1, 'en', 'fr', 'Close', 'Close', 'Fermer', 100, 'manual', $2, '{"segmentKey":"dialog.close"}'),
            ($1, 'en', 'fr', 'Archive', 'Save the file', 'Archiver', 100, 'manual', $2, '{}'),
            ($1, 'en', 'fr', 'Save the files', 'Save the files', 'Enregistrer', 100, 'manual', $2, '{}')`,
		memoryID, scope.UserID)
	require.NoError(t, err)
	projectID := scope.ProjectID
	otherProject := scope.MustProject(t, "project_"+uuid.NewString()[:8], "Other")
	scope.ProjectID = projectID // MustProject points the scope at the project it makes.
	keyID := uuid.NewString()
	_, err = scope.Pool.Exec(t.Context(), `
        insert into project_translation_keys (
            id, organization_id, project_id, key, source_text, normalized_source_text
        ) values ($1, $2, $3, 'dialog.close', 'Close', 'close')`,
		keyID, scope.OrganizationID, otherProject)
	require.NoError(t, err)

	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/tm-best-matches"), `{
		"sourceLocale":"en","targetLocale":"fr",
		"segments":[
			{"externalStringId":"`+keyID+`","sourceText":"Close"},
			{"externalStringId":"outdated","sourceText":"Save the file"}
		]}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Matches []editorCatTmBestMatch `json:"matches"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, []editorCatTmBestMatch{
		{ExternalStringID: keyID, MatchPercent: 100},
		{ExternalStringID: "outdated", MatchPercent: 92},
	}, body.Matches)
}

func TestEditorCatTmBestMatchesInvalid(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	path := editorCatPathFor(scope, "/files/detail/cat/tm-best-matches")
	tooMany := make([]string, editorCatTmBestMatchMaxSegments+1)
	for i := range tooMany {
		tooMany[i] = `{"externalStringId":"s` + strings.Repeat("x", i+1) + `","sourceText":"a"}`
	}
	for name, payload := range map[string]string{
		"no segments":       `{"sourceLocale":"en","targetLocale":"fr","segments":[]}`,
		"no target locale":  `{"sourceLocale":"en","targetLocale":"","segments":[{"externalStringId":"a","sourceText":"a"}]}`,
		"duplicate segment": `{"sourceLocale":"en","targetLocale":"fr","segments":[{"externalStringId":"a","sourceText":"a"},{"externalStringId":"a","sourceText":"b"}]}`,
		"too many segments": `{"sourceLocale":"en","targetLocale":"fr","segments":[` + strings.Join(tooMany, ",") + `]}`,
	} {
		rec := editorCatRequestScope(api, scope, http.MethodPost, path, payload)
		require.Equal(t, http.StatusBadRequest, rec.Code, name)
	}
}

// A close but older match is still found when many newer entries share only a common word: the
// candidates are ranked by the words they share before they are cut to the limit.
func TestEditorCatTmMatchesRankCandidatesBeforeLimit(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	memoryID := scope.MustMemory(t, "", "Product TM")
	mustAttachMemory(t, scope, scope.ProjectID, memoryID)
	mustMemoryEntry(t, scope, memoryID, "en", "fr", "Save the file to the folder.", "Enregistrez le fichier dans le dossier.")
	_, err := scope.Pool.Exec(t.Context(), `update memory_entries set updated_at = now() - interval '1 year' where memory_id=$1`, memoryID)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `
        insert into memory_entries (
            memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text,
            match_score, provenance, created_by_user_id
        )
        select $1, 'en', 'fr', 'Open the item ' || n, 'Open the item ' || n, 'Ouvrir ' || n, 100, 'manual', $2
        from generate_series(1, $3::int) as n`,
		memoryID, scope.UserID, editorCatMemoryCandidateLimit+50)
	require.NoError(t, err)

	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/tm-best-matches"), `{
		"sourceLocale":"en","targetLocale":"fr",
		"segments":[{"externalStringId":"save","sourceText":"Save the file to the folder"}]}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var best struct {
		Matches []editorCatTmBestMatch `json:"matches"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &best))
	require.Len(t, best.Matches, 1)
	require.GreaterOrEqual(t, best.Matches[0].MatchPercent, 95)

	rec = editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/concordance"),
		`{"sourceLocale":"en","targetLocale":"fr","sourceText":"Save the file to the folder"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var concordance struct {
		Concordance struct {
			TranslationMemoryMatches []editorCatMemoryMatch `json:"translationMemoryMatches"`
		} `json:"concordance"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &concordance))
	require.NotEmpty(t, concordance.Concordance.TranslationMemoryMatches)
	require.Equal(t, "Save the file to the folder.", concordance.Concordance.TranslationMemoryMatches[0].SourceText)
}

// A memory's match penalty lowers its scores in the match list and on the grid alike.
func TestEditorCatMatchPenalty(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	trusted, old := scope.MustMemory(t, "", "Product TM"), scope.MustMemory(t, "", "Old agency TM")
	mustAttachMemory(t, scope, scope.ProjectID, trusted)
	mustAttachMemory(t, scope, scope.ProjectID, old)
	_, err := scope.Pool.Exec(t.Context(), `update project_memories set match_penalty=20 where memory_id=$1`, old)
	require.NoError(t, err)
	mustMemoryEntry(t, scope, old, "en", "fr", "Click Save to continue", "ancien")
	mustMemoryEntry(t, scope, trusted, "en", "fr", "Click Save to continue!", "actuel")
	mustMemoryEntry(t, scope, old, "en", "fr", "Open the settings", "ancien")
	// Both hold this text; the trusted memory differs in spacing only.
	mustMemoryEntry(t, scope, old, "en", "fr", "Delete the file", "ancien")
	mustMemoryEntry(t, scope, trusted, "en", "fr", "Delete  the file", "actuel")
	mustMemoryEntry(t, scope, old, "en", "fr", "Invite a colleague to this project", "ancien")

	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/tm-best-matches"), `{
		"sourceLocale":"en","targetLocale":"fr",
		"segments":[
			{"externalStringId":"save","sourceText":"Click Save to continue"},
			{"externalStringId":"open","sourceText":"Open the settings"},
			{"externalStringId":"delete","sourceText":"Delete the file"},
			{"externalStringId":"far","sourceText":"Invite a colleague to that big team"}
		]}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var grid struct {
		Matches []editorCatTmBestMatch `json:"matches"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &grid))
	require.Equal(t, []editorCatTmBestMatch{
		{ExternalStringID: "save", MatchPercent: 95},
		{ExternalStringID: "open", MatchPercent: 80},
		{ExternalStringID: "delete", MatchPercent: 99},
		{ExternalStringID: "far", MatchPercent: 54},
	}, grid.Matches)

	rec = editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/concordance"),
		`{"sourceLocale":"en","targetLocale":"fr","sourceText":"Click Save to continue"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var list struct {
		Concordance struct {
			Matches []editorCatMemoryMatch `json:"translationMemoryMatches"`
		} `json:"concordance"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &list))
	require.Len(t, list.Concordance.Matches, 2)
	require.Equal(t, "actuel", list.Concordance.Matches[0].TargetText)
	require.Equal(t, 95, list.Concordance.Matches[0].MatchPercent)
	require.Zero(t, list.Concordance.Matches[0].MatchPenalty)
	require.Equal(t, 80, list.Concordance.Matches[1].MatchPercent)
	require.Equal(t, 20, list.Concordance.Matches[1].MatchPenalty)
}
