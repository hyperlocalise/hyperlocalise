package main

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/projectmemory"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

type differingTextsPage struct {
	Texts      []memoryDifferingText   `json:"texts"`
	NextCursor *string                 `json:"nextCursor"`
	Summary    *memoryDifferingSummary `json:"summary"`
}

type differingTranslationsTest struct {
	t        *testing.T
	api      *memoryAPI
	scope    *testenv.Scope
	memoryID string
}

func newDifferingTranslationsTest(t *testing.T, role string) differingTranslationsTest {
	api, scope := memoryTestAPI(t, role)
	return differingTranslationsTest{t, api, scope, scope.MustMemory(t, "", "Product TM")}
}

func (d differingTranslationsTest) entry(targetLocale, source, target, status, key string) string {
	d.t.Helper()
	var id string
	require.NoError(d.t, d.scope.Pool.QueryRow(d.t.Context(), `insert into memory_entries
		(memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text, provenance, review_status, created_by_user_id, metadata)
		values ($1, 'en-US', $2, $3, $4, $5, 'manual', $6, $7, jsonb_build_object('segmentKey', $8::text)) returning id::text`,
		d.memoryID, targetLocale, source, normalizeMemorySourceText(source), target, status, d.scope.UserID, key).Scan(&id))
	return id
}

func (d differingTranslationsTest) request(method, path, body string) (int, string) {
	rec := memoryRequest(d.api, d.scope, method, d.scope.OrgPath("/translation-memories/"+d.memoryID+"/entries"+path), body)
	return rec.Code, rec.Body.String()
}

func (d differingTranslationsTest) page(query string) differingTextsPage {
	d.t.Helper()
	code, body := d.request(http.MethodGet, "/differing-translations"+query, "")
	require.Equal(d.t, http.StatusOK, code, body)
	var page differingTextsPage
	require.NoError(d.t, json.Unmarshal([]byte(body), &page))
	return page
}

func (d differingTranslationsTest) archive(path string, payload map[string]any) memoryArchiveResult {
	d.t.Helper()
	body, err := json.Marshal(payload)
	require.NoError(d.t, err)
	code, response := d.request(http.MethodPost, "/differing-translations/"+path, string(body))
	require.Equal(d.t, http.StatusOK, code, response)
	var result struct {
		Archive memoryArchiveResult `json:"archive"`
	}
	require.NoError(d.t, json.Unmarshal([]byte(response), &result))
	return result.Archive
}

func (d differingTranslationsTest) status(id string) string {
	d.t.Helper()
	var status string
	require.NoError(d.t, d.scope.Pool.QueryRow(d.t.Context(), `select review_status from memory_entries where id=$1`, id).Scan(&status))
	return status
}

func TestDifferingTranslationsListIntegration(t *testing.T) {
	d := newDifferingTranslationsTest(t, "admin")
	_, err := d.scope.Pool.Exec(t.Context(), `update users set first_name='Ana', last_name='' where id=$1`, d.scope.UserID)
	require.NoError(t, err)
	// Two approved translations of one text, one of them for two strings, plus a rejected one.
	d.entry("de-DE", "Open", "Öffnen", "approved", "file.open")
	often := d.entry("de-DE", "Open", "Öffnen", "approved", "menu.open")
	d.entry("de-DE", "Open", "Offen", "approved", "status.open")
	d.entry("de-DE", "Open", "Auf", "rejected", "old.open")
	_, err = d.scope.Pool.Exec(t.Context(), `insert into memory_entry_usage values ($1, 7, now(), now())`, often)
	require.NoError(t, err)
	// One approved translation and two drafts that differ, one draft that does not.
	d.entry("fr-FR", "Save", "Enregistrer", "approved", "save")
	d.entry("fr-FR", "Save", "Enregistrer", "pending", "save.2")
	d.entry("fr-FR", "Save", "Sauver", "pending", "save.3")
	d.entry("fr-FR", "Save", "Garder", "pending", "save.4")
	// No differences: the same translation twice, and one per language.
	d.entry("de-DE", "Close", "Schließen", "approved", "close")
	d.entry("de-DE", "Close", "Schließen", "approved", "close.2")
	d.entry("fr-FR", "Close", "Fermer", "approved", "close")

	page := d.page("")
	bothLanguages := []memoryDifferingLanguage{{"de-DE", 1}, {"fr-FR", 1}}
	require.Equal(t, &memoryDifferingSummary{Texts: 2, DraftTexts: 1, Drafts: 2, Languages: bothLanguages}, page.Summary)
	require.Len(t, page.Texts, 2)
	require.Nil(t, page.NextCursor)
	open := page.Texts[0]
	require.Equal(t, "Open", open.SourceText)
	require.Equal(t, "de-DE", open.TargetLocale)
	require.Len(t, open.Translations, 2)
	require.Equal(t, often, open.Translations[0].Entry.ID)
	require.Equal(t, 2, open.Translations[0].EntryCount)
	require.Equal(t, int64(7), open.Translations[0].SuggestedCount)
	require.Equal(t, "Ana", *open.Translations[0].CreatedByName)
	require.Equal(t, "Offen", open.Translations[1].Entry.TargetText)
	require.Equal(t, "Enregistrer", page.Texts[1].Translations[0].Entry.TargetText)
	require.Equal(t, 2, page.Texts[1].Translations[0].EntryCount)

	french := d.page("?targetLocale=fr-FR")
	require.Equal(t, 1, french.Summary.Texts)
	require.Equal(t, bothLanguages, french.Summary.Languages)
	require.Equal(t, page.Texts[1:], french.Texts)

	first := d.page("?limit=1")
	require.Len(t, first.Texts, 1)
	require.NotNil(t, first.NextCursor)
	second := d.page("?limit=1&cursor=" + *first.NextCursor)
	require.Equal(t, page.Texts[1], second.Texts[0])
	require.Nil(t, second.Summary)
	require.Nil(t, second.NextCursor)
	code, _ := d.request(http.MethodGet, "/differing-translations?cursor="+testMemoryEntry, "")
	require.Equal(t, http.StatusBadRequest, code)
}

func TestDecideMemoryTranslationsIntegration(t *testing.T) {
	d := newDifferingTranslationsTest(t, "admin")
	first := d.entry("de-DE", "Open", "Öffnen", "approved", "file.open")
	same := d.entry("de-DE", "Open", "Öffnen", "pending", "menu.open")
	other := d.entry("de-DE", "Open", "Offen", "approved", "status.open")
	draft := d.entry("de-DE", "Open", "Auf", "pending", "door.open")
	var updatedAt, updatedAfter string
	require.NoError(t, d.scope.Pool.QueryRow(t.Context(), `select updated_at::text from memory_entries where id=$1`, other).Scan(&updatedAt))
	text := d.page("").Texts[0]

	code, body := d.request(http.MethodPost, "/differing-translations/decide", `{"id":"`+text.ID+`","revision":"old","keepEntryId":"`+first+`"}`)
	require.Equal(t, http.StatusConflict, code, body)
	require.Contains(t, body, "stale_memory_entry")

	result := d.archive("decide", map[string]any{"id": text.ID, "revision": text.Revision, "keepEntryId": first})
	require.Equal(t, 2, result.Archived)
	require.Equal(t, []string{"approved", "pending", "archived", "archived"}, []string{d.status(first), d.status(same), d.status(other), d.status(draft)})
	require.Empty(t, d.page("").Texts)

	// Archived entries are out of the list, unless it asks for them.
	code, body = d.request(http.MethodGet, "", "")
	require.Equal(t, http.StatusOK, code)
	require.Contains(t, body, `"total":2`)
	_, body = d.request(http.MethodGet, "?reviewStatus=archived", "")
	require.Contains(t, body, `"total":2`)

	code, body = d.request(http.MethodPost, "/differing-translations/undo", `{"id":"`+text.ID+`","archivedAt":"`+*result.ArchivedAt+`"}`)
	require.Equal(t, http.StatusOK, code, body)
	var undo struct {
		Undo struct {
			Restored int
			Text     memoryDifferingText
		}
	}
	require.NoError(t, json.Unmarshal([]byte(body), &undo))
	require.Equal(t, 2, undo.Undo.Restored)
	require.Len(t, undo.Undo.Text.Translations, 3)
	require.NotEqual(t, text.Revision, undo.Undo.Text.Revision)
	require.Equal(t, []string{"approved", "pending"}, []string{d.status(other), d.status(draft)})
	require.NoError(t, d.scope.Pool.QueryRow(t.Context(), `select updated_at::text from memory_entries where id=$1`, other).Scan(&updatedAfter))
	require.Equal(t, updatedAt, updatedAfter, "the newest approved translation wins a tie, so an undo must not make it newer")
	_, body = d.request(http.MethodPost, "/differing-translations/undo", `{"archivedAt":"`+*result.ArchivedAt+`"}`)
	require.JSONEq(t, `{"undo":{"restored":0,"text":null,"hasMore":false}}`, body)
}

func TestKeepAllMemoryTranslationsIntegration(t *testing.T) {
	d := newDifferingTranslationsTest(t, "admin")
	first := d.entry("de-DE", "Open", "Öffnen", "approved", "file.open")
	d.entry("de-DE", "Open", "Offen", "approved", "status.open")
	text := d.page("").Texts[0]

	require.Equal(t, memoryArchiveResult{}, d.archive("decide", map[string]any{"id": text.ID, "revision": text.Revision}))
	kept := d.page("")
	require.Empty(t, kept.Texts)
	require.Equal(t, 0, kept.Summary.Texts)
	// Another string with one of the two is nothing new to decide on. A third translation is.
	d.entry("de-DE", "Open", "Offen", "pending", "shop.open")
	require.Empty(t, d.page("").Texts)
	third := d.entry("de-DE", "Open", "Auf", "pending", "door.open")
	require.Len(t, d.page("").Texts, 1)
	_, err := d.scope.Pool.Exec(t.Context(), `delete from memory_entries where id=$1`, third)
	require.NoError(t, err)
	require.Empty(t, d.page("").Texts)

	code, body := d.request(http.MethodPost, "/differing-translations/undo", `{"id":"`+first+`"}`)
	require.Equal(t, http.StatusOK, code, body)
	require.Len(t, d.page("").Texts, 1)
}

func TestArchiveMemoryDraftsIntegration(t *testing.T) {
	d := newDifferingTranslationsTest(t, "admin")
	approved := d.entry("fr-FR", "Save", "Enregistrer", "approved", "save")
	same := d.entry("fr-FR", "Save", "Enregistrer", "pending", "save.2")
	drafts := []string{d.entry("fr-FR", "Save", "Sauver", "pending", "save.3"), d.entry("fr-FR", "Save", "Garder", "pending", "save.4")}
	// A person decides on these: two approved translations, or none.
	d.entry("fr-FR", "Open", "Ouvrir", "approved", "open")
	d.entry("fr-FR", "Open", "Ouvert", "approved", "opened")
	undecided := d.entry("fr-FR", "Open", "Ouverte", "pending", "open.3")
	d.entry("fr-FR", "Exit", "Quitter", "pending", "exit")
	d.entry("fr-FR", "Exit", "Sortir", "pending", "exit.2")

	require.Zero(t, d.archive("archive-drafts", map[string]any{"targetLocale": "de-DE"}).Archived)
	result := d.archive("archive-drafts", map[string]any{"targetLocale": "fr-FR"})
	require.Equal(t, 2, result.Archived)
	require.Equal(t, []string{"approved", "pending", "archived", "archived", "pending"},
		[]string{d.status(approved), d.status(same), d.status(drafts[0]), d.status(drafts[1]), d.status(undecided)})
	require.Equal(t, 2, d.page("").Summary.Texts)

	// An entry somebody changed since stays as it is.
	_, err := d.scope.Pool.Exec(t.Context(), `update memory_entries set review_status='approved', version=version+1 where id=$1`, drafts[1])
	require.NoError(t, err)
	_, body := d.request(http.MethodPost, "/differing-translations/undo", `{"archivedAt":"`+*result.ArchivedAt+`"}`)
	require.JSONEq(t, `{"undo":{"restored":1,"text":null,"hasMore":false}}`, body)
	require.Equal(t, memoryArchiveResult{Archived: 0}, func() memoryArchiveResult {
		_, err := d.scope.Pool.Exec(t.Context(), `delete from memory_entries where id=any($1::uuid[])`, drafts)
		require.NoError(t, err)
		return d.archive("archive-drafts", map[string]any{})
	}())
}

func TestArchiveMemoryDraftsInStepsIntegration(t *testing.T) {
	size := memoryArchiveRequestSize
	memoryArchiveRequestSize = 2
	t.Cleanup(func() { memoryArchiveRequestSize = size })
	d := newDifferingTranslationsTest(t, "admin")
	d.entry("fr-FR", "Save", "Enregistrer", "approved", "save")
	for _, translation := range []string{"Sauver", "Garder", "Conserver"} {
		d.entry("fr-FR", "Save", translation, "pending", translation)
	}

	first := d.archive("archive-drafts", map[string]any{})
	require.Equal(t, 2, first.Archived)
	require.True(t, first.HasMore)
	second := d.archive("archive-drafts", map[string]any{"archivedAt": *first.ArchivedAt})
	require.Equal(t, memoryArchiveResult{Archived: 1, ArchivedAt: first.ArchivedAt}, second)

	undo := `{"archivedAt":"` + *first.ArchivedAt + `"}`
	_, body := d.request(http.MethodPost, "/differing-translations/undo", undo)
	require.JSONEq(t, `{"undo":{"restored":2,"text":null,"hasMore":true}}`, body)
	_, body = d.request(http.MethodPost, "/differing-translations/undo", undo)
	require.JSONEq(t, `{"undo":{"restored":1,"text":null,"hasMore":false}}`, body)

	code, _ := d.request(http.MethodPost, "/differing-translations/archive-drafts", `{"archivedAt":"2020-01-01T00:00:00Z"}`)
	require.Equal(t, http.StatusBadRequest, code)
}

func TestDifferingTranslationsNeedReviewRightsIntegration(t *testing.T) {
	d := newDifferingTranslationsTest(t, "translator")
	id := d.entry("de-DE", "Open", "Öffnen", "approved", "a")
	for path, body := range map[string]string{
		"decide": `{"id":"` + id + `","revision":"x"}`, "archive-drafts": `{}`, "undo": `{"id":"` + id + `"}`,
	} {
		code, response := d.request(http.MethodPost, "/differing-translations/"+path, body)
		require.GreaterOrEqual(t, code, 403, "%s: %s", path, response)
		require.LessOrEqual(t, code, 404, "%s: %s", path, response)
	}
}

func TestArchivedMemoryEntryComesBackOnlyWithNewTextIntegration(t *testing.T) {
	d := newDifferingTranslationsTest(t, "admin")
	id := d.entry("de-DE", "Open", "Offen", "archived", "")
	draft := func(target string) {
		_, err := projectmemory.UpsertPending(t.Context(), d.scope.Pool, d.memoryID, "en-US", projectmemory.ProvenanceFileJob,
			[]projectmemory.Entry{{TargetLocale: "de-DE", SourceText: "Open", TargetText: target}})
		require.NoError(t, err)
	}
	draft("Offen")
	require.Equal(t, "archived", d.status(id))
	draft("Öffnen")
	require.Equal(t, "pending", d.status(id))

	_, err := d.scope.Pool.Exec(t.Context(), `update memory_entries set review_status='archived' where id=$1`, id)
	require.NoError(t, err)
	code, body := d.request(http.MethodPost, "", `{"sourceLocale":"en-US","targetLocale":"de-DE","sourceText":"Open","targetText":"Aufmachen"}`)
	require.Equal(t, http.StatusCreated, code, body)
	require.Contains(t, body, id)
	require.Equal(t, "approved", d.status(id))
	code, body = d.request(http.MethodPost, "", `{"sourceLocale":"en-US","targetLocale":"de-DE","sourceText":"Open","targetText":"Auf"}`)
	require.Equal(t, http.StatusConflict, code, body)
}
