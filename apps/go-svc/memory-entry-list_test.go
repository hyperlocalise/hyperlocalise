package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"sync"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

func TestMemoryEntryListFiltersAndCursor(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	memoryID := scope.MustMemory(t, "", "Product TM")
	hello := mustMemoryEntry(t, scope, memoryID, "en-US", "fr-FR", "Hello", "Bonjour")
	world := mustMemoryEntry(t, scope, memoryID, "en-US", "de-DE", "World", "Welt")
	same := mustMemoryEntry(t, scope, memoryID, "en-US", "es-ES", "Same", "Same")
	_, err := scope.Pool.Exec(t.Context(), `
        update memory_entries
        set created_at=$2::timestamptz, updated_at=$2::timestamptz, review_status='pending'
        where id=$1`, hello, time.Date(2026, 8, 1, 12, 0, 0, 0, time.UTC))
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `
        update memory_entries
        set created_at=$2::timestamptz, updated_at=$2::timestamptz, provenance='import'
        where id=$1`, world, time.Date(2026, 8, 2, 12, 0, 0, 0, time.UTC))
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `
        update memory_entries
        set created_at=$2::timestamptz, updated_at=$2::timestamptz
        where id=$1`, same, time.Date(2026, 8, 3, 12, 0, 0, 0, time.UTC))
	require.NoError(t, err)

	list := func(query string) []string {
		t.Helper()
		rec := memoryRequest(api, scope, http.MethodGet, scope.OrgPath("/translation-memories/"+memoryID+"/entries")+query, "")
		require.Equal(t, 200, rec.Code, rec.Body.String())
		var body struct {
			MemoryEntries []struct {
				ID string `json:"id"`
			} `json:"memoryEntries"`
			NextCursor *string `json:"nextCursor"`
			Total      int     `json:"total"`
			Pagination struct {
				HasMore bool `json:"hasMore"`
			} `json:"pagination"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		ids := make([]string, 0, len(body.MemoryEntries))
		for _, entry := range body.MemoryEntries {
			ids = append(ids, entry.ID)
		}
		return ids
	}

	require.Equal(t, []string{same, world, hello}, list(""))
	require.Equal(t, []string{hello}, list("?search=Hello"))
	require.Equal(t, []string{world}, list("?targetLocale=de-DE"))
	require.Equal(t, []string{hello}, list("?reviewStatus=pending"))
	require.Equal(t, []string{same}, list("?sameAsSource=true"))
	require.Equal(t, []string{world}, list("?origin=import"))

	rec := memoryRequest(api, scope, http.MethodGet, scope.OrgPath("/translation-memories/"+memoryID+"/entries?limit=1"), "")
	require.Equal(t, 200, rec.Code, rec.Body.String())
	var firstPage struct {
		MemoryEntries []struct {
			ID string `json:"id"`
		} `json:"memoryEntries"`
		NextCursor *string `json:"nextCursor"`
		Pagination struct {
			HasMore bool `json:"hasMore"`
		} `json:"pagination"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &firstPage))
	require.Equal(t, []string{same}, []string{firstPage.MemoryEntries[0].ID})
	require.True(t, firstPage.Pagination.HasMore)
	require.NotNil(t, firstPage.NextCursor)

	second := list("?limit=1&cursor=" + *firstPage.NextCursor)
	require.Equal(t, []string{world}, second)

	bad := memoryRequest(api, scope, http.MethodGet, scope.OrgPath("/translation-memories/"+memoryID+"/entries?cursor=not-a-cursor"), "")
	require.Equal(t, 400, bad.Code, bad.Body.String())
	require.Contains(t, bad.Body.String(), "invalid_cursor")

	mismatch := memoryRequest(api, scope, http.MethodGet, scope.OrgPath("/translation-memories/"+memoryID+"/entries?search=Hello&cursor="+*firstPage.NextCursor), "")
	require.Equal(t, 400, mismatch.Code, mismatch.Body.String())
	require.Contains(t, mismatch.Body.String(), "invalid_cursor")
}

func TestMemoryEntryDetailAndPatch(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	memoryID := scope.MustMemory(t, "", "Product TM")
	entryID := mustMemoryEntry(t, scope, memoryID, "en-US", "fr-FR", "Hello", "Bonjour")
	variantID := mustMemoryEntry(t, scope, memoryID, "en-US", "de-DE", "Hello", "Hallo")

	rec := memoryRequest(api, scope, http.MethodGet, scope.OrgPath("/translation-memories/"+memoryID+"/entries/"+entryID), "")
	require.Equal(t, 200, rec.Code, rec.Body.String())
	var detail struct {
		MemoryEntry struct {
			ID string `json:"id"`
		} `json:"memoryEntry"`
		Provenance struct {
			Origin  string  `json:"origin"`
			Context *string `json:"context"`
		} `json:"provenance"`
		Variants []struct {
			ID string `json:"id"`
		} `json:"variants"`
		AuditEvents []struct {
			EventType string `json:"eventType"`
		} `json:"auditEvents"`
		Capabilities struct {
			CanEdit bool `json:"canEdit"`
		} `json:"capabilities"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &detail))
	require.Equal(t, entryID, detail.MemoryEntry.ID)
	require.Equal(t, "manual", detail.Provenance.Origin)
	require.True(t, detail.Capabilities.CanEdit)
	require.NotEmpty(t, detail.AuditEvents)
	require.Equal(t, variantID, detail.Variants[0].ID)

	patch := memoryRequest(api, scope, http.MethodPatch, scope.OrgPath("/translation-memories/"+memoryID+"/entries/"+entryID), `{"expectedVersion":1,"targetText":"Salut","metadata":{"context":"greeting"}}`)
	require.Equal(t, 200, patch.Code, patch.Body.String())
	require.Contains(t, patch.Body.String(), `"context":"greeting"`)
	require.Contains(t, patch.Body.String(), `"capabilities"`)
	require.Contains(t, patch.Body.String(), `"Salut"`)
}

func TestMemoryEntryCreateWithKeyAndReviewStatus(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	memoryID := scope.MustMemory(t, "", "Product TM")
	entries := scope.OrgPath("/translation-memories/" + memoryID + "/entries")
	create := func(fields string) *httptest.ResponseRecorder {
		return memoryRequest(api, scope, http.MethodPost, entries, `{"sourceLocale":"en-US","targetLocale":"fr-FR","sourceText":"Open","targetText":"Ouvrir"`+fields+`}`)
	}

	draft := create(`,"key":" menu.open ","reviewStatus":"pending"`)
	require.Equal(t, 201, draft.Code, draft.Body.String())
	// The same key is the same unit. Another key, or none, is another one.
	require.Equal(t, 409, create(`,"key":"menu.open"`).Code)
	require.Equal(t, 201, create(`,"key":"door.open"`).Code)
	require.Equal(t, 201, create(``).Code)
	require.Equal(t, 409, create(``).Code)

	rows, err := scope.Pool.Query(t.Context(), `select concat_ws('|', e.review_status, e.metadata->>'segmentKey', e.context_key = $2, v.attributes->>'reviewStatus')
		from memory_entries e join memory_entry_events v on v.memory_entry_id = e.id where e.memory_id = $1 order by e.created_at`, memoryID, memoryinterchange.ContextKey("menu.open", ""))
	require.NoError(t, err)
	saved, err := pgx.CollectRows(rows, pgx.RowTo[string])
	require.NoError(t, err)
	require.Equal(t, []string{"pending|menu.open|t|pending", "approved|door.open|f|approved", "approved|f|approved"}, saved)

	mustMemoryEntry(t, scope, memoryID, "de-DE", "fr-FR", "Hallo", "Bonjour")
	memory := memoryRequest(api, scope, http.MethodGet, scope.OrgPath("/translation-memories/"+memoryID), "")
	require.Equal(t, 200, memory.Code, memory.Body.String())
	require.Contains(t, memory.Body.String(), `"sourceLocale":"en-US"`)
}

func TestMemoryEntryPatchAuditAndReview(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	memoryID := scope.MustMemory(t, "", "Product TM")
	entryID := mustMemoryEntry(t, scope, memoryID, "en-US", "fr-FR", "Hello", "Bonjour")
	path := scope.OrgPath("/translation-memories/" + memoryID + "/entries/" + entryID)

	type eventRow struct {
		EventType     string
		ChangedFields []string
	}
	events := func() []eventRow {
		t.Helper()
		rows, err := scope.Pool.Query(t.Context(), `select event_type, changed_fields from memory_entry_events where memory_entry_id=$1 order by occurred_at, id`, entryID)
		require.NoError(t, err)
		defer rows.Close()
		out := []eventRow{}
		for rows.Next() {
			var row eventRow
			require.NoError(t, rows.Scan(&row.EventType, &row.ChangedFields))
			out = append(out, row)
		}
		require.NoError(t, rows.Err())
		return out
	}
	reviewer := func() *string {
		t.Helper()
		var reviewedBy *string
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select reviewed_by_user_id::text from memory_entries where id=$1`, entryID).Scan(&reviewedBy))
		return reviewedBy
	}

	content := memoryRequest(api, scope, http.MethodPatch, path, `{"expectedVersion":1,"targetText":"Salut","reviewStatus":"approved"}`)
	require.Equal(t, 200, content.Code, content.Body.String())
	require.Nil(t, reviewer(), "unchanged reviewStatus must not stamp a reviewer")
	require.Equal(t, []eventRow{
		{EventType: "created", ChangedFields: []string{"sourceLocale", "targetLocale", "sourceText", "targetText"}},
		{EventType: "updated", ChangedFields: []string{"targetText"}},
	}, events())

	noop := memoryRequest(api, scope, http.MethodPatch, path, `{"expectedVersion":2,"targetText":"Salut","reviewStatus":"approved"}`)
	require.Equal(t, 200, noop.Code, noop.Body.String())
	require.Contains(t, noop.Body.String(), `"version":2`)
	require.Len(t, events(), 2)

	review := memoryRequest(api, scope, http.MethodPatch, path, `{"expectedVersion":2,"reviewStatus":"rejected"}`)
	require.Equal(t, 200, review.Code, review.Body.String())
	require.NotNil(t, reviewer())
	require.Equal(t, scope.UserID, *reviewer())
	got := events()
	require.Len(t, got, 3)
	require.Equal(t, eventRow{EventType: "reviewed", ChangedFields: []string{"reviewStatus"}}, got[2])

	var detail struct {
		AuditEvents []struct {
			EventType string `json:"eventType"`
		} `json:"auditEvents"`
	}
	require.NoError(t, json.Unmarshal(review.Body.Bytes(), &detail))
	require.Len(t, detail.AuditEvents, 3)
	require.Equal(t, "reviewed", detail.AuditEvents[2].EventType)
}

func TestMemoryEntryListModifiedRangeAcrossTimeZones(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	memoryID := scope.MustMemory(t, "", "Product TM")
	early := mustMemoryEntry(t, scope, memoryID, "en-US", "fr-FR", "Early", "Tôt")
	late := mustMemoryEntry(t, scope, memoryID, "en-US", "fr-FR", "Late", "Tard")
	for id, at := range map[string]time.Time{
		early: time.Date(2026, 1, 1, 23, 0, 0, 500000000, time.UTC),
		late:  time.Date(2026, 1, 2, 4, 0, 0, 0, time.UTC),
	} {
		_, err := scope.Pool.Exec(t.Context(), `update memory_entries set updated_at=$2::timestamptz where id=$1`, id, at)
		require.NoError(t, err)
	}

	list := func(from, to string) (int, []string) {
		t.Helper()
		query := url.Values{"modifiedFrom": {from}, "modifiedTo": {to}}
		rec := memoryRequest(api, scope, http.MethodGet, scope.OrgPath("/translation-memories/"+memoryID+"/entries?"+query.Encode()), "")
		var body struct {
			MemoryEntries []struct {
				ID string `json:"id"`
			} `json:"memoryEntries"`
		}
		ids := []string{}
		if rec.Code == http.StatusOK {
			require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
			for _, entry := range body.MemoryEntries {
				ids = append(ids, entry.ID)
			}
		}
		return rec.Code, ids
	}

	// 2026-01-02T01:00:00+02:00 is 2026-01-01T23:00:00Z, before the 23:30Z upper bound.
	status, ids := list("2026-01-02T01:00:00+02:00", "2026-01-01T23:30:00Z")
	require.Equal(t, http.StatusOK, status)
	require.Equal(t, []string{early}, ids)

	// Fractional seconds compare as instants: .4 includes the .5 entry, .6 excludes it.
	status, ids = list("2026-01-01T23:00:00.4Z", "2026-01-01T23:00:00.5Z")
	require.Equal(t, http.StatusOK, status)
	require.Equal(t, []string{early}, ids)
	status, ids = list("2026-01-01T23:00:00.6Z", "2026-01-01T23:00:01Z")
	require.Equal(t, http.StatusOK, status)
	require.Empty(t, ids)

	// 2026-01-01T23:00:00-05:00 is 2026-01-02T04:00:00Z.
	status, ids = list("2026-01-01T23:00:00-05:00", "2026-01-02T04:00:00Z")
	require.Equal(t, http.StatusOK, status)
	require.Equal(t, []string{late}, ids)

	status, _ = list("2026-01-01T23:00:00-05:00", "2026-01-02T01:00:00Z")
	require.Equal(t, http.StatusBadRequest, status)
}

func TestMemoryEntryConcurrentCreateConflicts(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	memoryID := scope.MustMemory(t, "", "Product TM")
	path := scope.OrgPath("/translation-memories/" + memoryID + "/entries")
	body := `{"sourceLocale":"en-US","targetLocale":"fr-FR","sourceText":"Hello","targetText":"Bonjour"}`

	const attempts = 8
	codes := make([]int, attempts)
	bodies := make([]string, attempts)
	start := make(chan struct{})
	var wg sync.WaitGroup
	for i := range attempts {
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-start
			rec := memoryRequest(api, scope, http.MethodPost, path, body)
			codes[i], bodies[i] = rec.Code, rec.Body.String()
		}()
	}
	close(start)
	wg.Wait()

	created := 0
	for i, code := range codes {
		switch code {
		case http.StatusCreated:
			created++
		case http.StatusConflict:
			require.Contains(t, bodies[i], "duplicate_memory_entry")
		default:
			t.Fatalf("unexpected status %d: %s", code, bodies[i])
		}
	}
	require.Equal(t, 1, created)

	var count int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from memory_entries where memory_id=$1`, memoryID).Scan(&count))
	require.Equal(t, 1, count)
}

func TestMemoryEntryPatchRejectsNonObjectMetadata(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	memoryID := scope.MustMemory(t, "", "Product TM")
	entryID := mustMemoryEntry(t, scope, memoryID, "en-US", "fr-FR", "Hello", "Bonjour")
	path := scope.OrgPath("/translation-memories/" + memoryID + "/entries/" + entryID)

	for _, metadata := range []string{`null`, `[]`, `"context"`, `1`} {
		rec := memoryRequest(api, scope, http.MethodPatch, path, `{"expectedVersion":1,"metadata":`+metadata+`}`)
		require.Equal(t, http.StatusBadRequest, rec.Code, metadata)
		require.Contains(t, rec.Body.String(), "invalid_memory_payload")
	}

	var stored string
	var version int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select metadata::text, version from memory_entries where id=$1`, entryID).Scan(&stored, &version))
	require.JSONEq(t, `{}`, stored)
	require.Equal(t, 1, version)

	rec := memoryRequest(api, scope, http.MethodPatch, path, `{"expectedVersion":1,"metadata":{}}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"metadata":{}`)
}

func TestMemoryEntryPatchDuplicate(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	memoryID := scope.MustMemory(t, "", "Product TM")
	mustMemoryEntry(t, scope, memoryID, "en-US", "fr-FR", "Hello", "Bonjour")
	entryID := mustMemoryEntry(t, scope, memoryID, "en-US", "fr-FR", "World", "Monde")

	rec := memoryRequest(api, scope, http.MethodPatch, scope.OrgPath("/translation-memories/"+memoryID+"/entries/"+entryID), `{"expectedVersion":1,"sourceText":"  Hello "}`)
	require.Equal(t, 409, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "duplicate_memory_entry")

	var version int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select version from memory_entries where id=$1`, entryID).Scan(&version))
	require.Equal(t, 1, version)

	// Case is kept: "hello" is a unit of its own beside "Hello".
	rec = memoryRequest(api, scope, http.MethodPatch, scope.OrgPath("/translation-memories/"+memoryID+"/entries/"+entryID), `{"expectedVersion":1,"sourceText":"hello"}`)
	require.Equal(t, 200, rec.Code, rec.Body.String())

	// The same source in another context is a unit of its own too.
	contextual := mustMemoryEntry(t, scope, memoryID, "en-US", "fr-FR", "Close", "Fermer")
	rec = memoryRequest(api, scope, http.MethodPatch, scope.OrgPath("/translation-memories/"+memoryID+"/entries/"+contextual),
		`{"expectedVersion":1,"metadata":{"segmentKey":"dialog.close","context":"Button"}}`)
	require.Equal(t, 200, rec.Code, rec.Body.String())
	other := mustMemoryEntry(t, scope, memoryID, "en-US", "fr-FR", "Close", "Proche")
	rec = memoryRequest(api, scope, http.MethodPatch, scope.OrgPath("/translation-memories/"+memoryID+"/entries/"+other),
		`{"expectedVersion":1,"metadata":{"segmentKey":"dialog.close","context":"Button"}}`)
	require.Equal(t, 409, rec.Code, rec.Body.String())
}
