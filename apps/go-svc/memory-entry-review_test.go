package main

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

const memoryUnitSecondEntryID = "77777777-7777-4777-8777-777777777777"

func memoryUnitReferenceOnly() memoryRecord {
	mode := "reference_only"
	return memoryRecord{ID: memoryUnitMemoryID, Source: "external_tms", Status: "active", CapabilityMode: &mode}
}

func TestMemoryCapabilitiesFor(t *testing.T) {
	native := memoryCapabilitiesFor(memoryUnitActor("reviewer"), memoryUnitNative())
	require.True(t, native["review"].Allowed)
	require.False(t, native["bulk_mutation"].Allowed)
	require.Equal(t, "unauthorized", *native["bulk_mutation"].Reason)

	synced := memoryCapabilitiesFor(memoryUnitActor("admin"), memoryRecord{Source: "external_tms", Status: "active"})
	require.Equal(t, "read_only", *synced["review"].Reason)
	require.True(t, synced["search"].Allowed)

	reference := memoryCapabilitiesFor(memoryUnitActor("admin"), memoryUnitReferenceOnly())
	require.Equal(t, "unsupported", *reference["search"].Reason)
	require.Equal(t, "read_only", *reference["bulk_mutation"].Reason)
	require.True(t, reference["export"].Allowed)

	archived := memoryUnitNative()
	archived.Status = "archived"
	require.Equal(t, "archived", *memoryCapabilitiesFor(memoryUnitActor("admin"), archived)["review"].Reason)
}

func TestMemoryEntryReviewSummaryHandler(t *testing.T) {
	pool := &scriptPool{steps: []dbStep{{op: opQueryRow, scan: []any{3, 1, 2}}}}
	value, status, err := (&memoryAPI{pool: pool}).memoryEntryReviewSummaryHandler(memoryUnitRequest(http.MethodGet, ""), memoryUnitActor("viewer"), memoryUnitNative())
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, status)
	require.Equal(t, memoryEntryReviewSummary{Pending: 3, Rejected: 1, SameAsSource: 2}, value.(map[string]any)["reviewSummary"])
	requireScriptDone(t, pool)

	boom := errors.New("boom")
	pool = &scriptPool{steps: []dbStep{{op: opQueryRow, err: boom}}}
	_, _, err = (&memoryAPI{pool: pool}).memoryEntryReviewSummaryHandler(memoryUnitRequest(http.MethodGet, ""), memoryUnitActor("viewer"), memoryUnitNative())
	require.ErrorIs(t, err, boom)
}

func TestBulkReviewMemoryEntriesHandler(t *testing.T) {
	review := func(pool *scriptPool, role string, m memoryRecord, body string) (any, int, error) {
		return (&memoryAPI{pool: pool}).bulkReviewMemoryEntriesHandler(memoryUnitRequest(http.MethodPost, body), memoryUnitActor(role), m)
	}
	validBody := `{"entries":[{"id":"` + memoryUnitEntryID + `","version":2},{"id":"` + strings.ToUpper(memoryUnitEntryID) + `","version":9},{"id":"` + memoryUnitSecondEntryID + `","version":1}],"reviewStatus":"approved"}`

	t.Run("denied capabilities", func(t *testing.T) {
		details := requireMemoryFailure(t, func() error { _, _, err := review(&scriptPool{}, "viewer", memoryUnitNative(), validBody); return err }(), http.StatusForbidden, "memory_action_unauthorized")
		require.Equal(t, map[string]any{"action": "review"}, details)

		_, _, err := review(&scriptPool{}, "admin", memoryUnitReferenceOnly(), validBody)
		requireMemoryFailure(t, err, http.StatusForbidden, "memory_action_read_only")

		archived := memoryUnitNative()
		archived.Status = "archived"
		_, _, err = review(&scriptPool{}, "admin", archived, validBody)
		requireMemoryFailure(t, err, http.StatusForbidden, "memory_action_archived")
	})

	for name, body := range map[string]string{
		"empty":          `{"entries":[],"reviewStatus":"approved"}`,
		"bad status":     `{"entries":[{"id":"` + memoryUnitEntryID + `","version":1}],"reviewStatus":"draft"}`,
		"bad id":         `{"entries":[{"id":"nope","version":1}],"reviewStatus":"approved"}`,
		"bad version":    `{"entries":[{"id":"` + memoryUnitEntryID + `","version":0}],"reviewStatus":"approved"}`,
		"missing status": `{"entries":[{"id":"` + memoryUnitEntryID + `","version":1}]}`,
		"too many":       `{"entries":[` + strings.TrimSuffix(strings.Repeat(`{"id":"`+memoryUnitEntryID+`","version":1},`, memoryEntryBulkLimit+1), ",") + `],"reviewStatus":"approved"}`,
	} {
		t.Run(name, func(t *testing.T) {
			pool := &scriptPool{}
			_, _, err := review(pool, "reviewer", memoryUnitNative(), body)
			requireMemoryFailure(t, err, http.StatusBadRequest, "invalid_memory_payload")
			requireScriptDone(t, pool)
		})
	}

	t.Run("stale version", func(t *testing.T) {
		pool := &scriptPool{steps: []dbStep{
			{op: opBegin},
			{op: opQuery, table: [][]any{{memoryUnitEntryID, 3}, {memoryUnitSecondEntryID, 1}}},
		}}
		_, _, err := review(pool, "reviewer", memoryUnitNative(), validBody)
		requireMemoryFailure(t, err, http.StatusConflict, "stale_memory_entry")
		requireScriptDone(t, pool)
	})

	t.Run("missing entry is stale", func(t *testing.T) {
		pool := &scriptPool{steps: []dbStep{
			{op: opBegin},
			{op: opQuery, table: [][]any{{memoryUnitEntryID, 2}}},
		}}
		_, _, err := review(pool, "reviewer", memoryUnitNative(), validBody)
		requireMemoryFailure(t, err, http.StatusConflict, "stale_memory_entry")
		requireScriptDone(t, pool)
	})

	t.Run("approves the selection", func(t *testing.T) {
		pool := &scriptPool{steps: []dbStep{
			{op: opBegin},
			{op: opQuery, table: [][]any{{memoryUnitEntryID, 2}, {memoryUnitSecondEntryID, 1}}},
			{op: opQueryRow, scan: []any{2}},
		}}
		value, status, err := review(pool, "reviewer", memoryUnitNative(), validBody)
		require.NoError(t, err)
		require.Equal(t, http.StatusOK, status)
		require.Equal(t, map[string]any{"updated": 2, "hasMore": false}, value.(map[string]any)["bulkReview"])
		requireScriptDone(t, pool)
	})

	boom := errors.New("boom")
	for name, steps := range map[string][]dbStep{
		"begin":  {{op: opBegin, err: boom}},
		"select": {{op: opBegin}, {op: opQuery, err: boom}},
		"rows":   {{op: opBegin}, {op: opQuery, rowsErr: boom}},
		"update": {{op: opBegin}, {op: opQuery, table: [][]any{{memoryUnitEntryID, 2}, {memoryUnitSecondEntryID, 1}}}, {op: opQueryRow, err: boom}},
	} {
		t.Run(name+" fails", func(t *testing.T) {
			pool := &scriptPool{steps: steps}
			_, _, err := review(pool, "admin", memoryUnitNative(), validBody)
			require.ErrorIs(t, err, boom)
			requireScriptDone(t, pool)
		})
	}
}

func TestBulkDeleteMemoryEntriesHandler(t *testing.T) {
	remove := func(pool *scriptPool, role string, m memoryRecord, body string) (any, int, error) {
		return (&memoryAPI{pool: pool}).bulkDeleteMemoryEntriesHandler(memoryUnitRequest(http.MethodPost, body), memoryUnitActor(role), m)
	}
	validBody := `{"entryIds":["` + memoryUnitEntryID + `","` + memoryUnitEntryID + `","` + memoryUnitSecondEntryID + `"]}`

	details := requireMemoryFailure(t, func() error {
		_, _, err := remove(&scriptPool{}, "reviewer", memoryUnitNative(), validBody)
		return err
	}(), http.StatusForbidden, "memory_action_unauthorized")
	require.Equal(t, map[string]any{"action": "bulk_mutation"}, details)

	_, _, err := remove(&scriptPool{}, "admin", memoryRecord{ID: memoryUnitMemoryID, Source: "external_tms", Status: "active"}, validBody)
	requireMemoryFailure(t, err, http.StatusForbidden, "memory_action_read_only")

	for name, body := range map[string]string{
		"empty":   `{"entryIds":[]}`,
		"bad id":  `{"entryIds":["nope"]}`,
		"null":    `{"entryIds":null}`,
		"missing": `{}`,
	} {
		t.Run(name, func(t *testing.T) {
			_, _, err := remove(&scriptPool{}, "admin", memoryUnitNative(), body)
			requireMemoryFailure(t, err, http.StatusBadRequest, "invalid_memory_payload")
		})
	}

	pool := &scriptPool{steps: []dbStep{{op: opQueryRow, scan: []any{2}}}}
	value, status, err := remove(pool, "admin", memoryUnitNative(), validBody)
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, status)
	require.Equal(t, map[string]any{"deleted": int64(2), "hasMore": false}, value.(map[string]any)["bulkDelete"])
	requireScriptDone(t, pool)

	boom := errors.New("boom")
	pool = &scriptPool{steps: []dbStep{{op: opQueryRow, err: boom}}}
	_, _, err = remove(pool, "admin", memoryUnitNative(), validBody)
	require.ErrorIs(t, err, boom)
}

func TestBulkMemoryEntriesByFilters(t *testing.T) {
	review := func(pool *scriptPool, body string) (any, int, error) {
		return (&memoryAPI{pool: pool}).bulkReviewMemoryEntriesHandler(memoryUnitRequest(http.MethodPost, body), memoryUnitActor("admin"), memoryUnitNative())
	}
	remove := func(pool *scriptPool, body string) (any, int, error) {
		return (&memoryAPI{pool: pool}).bulkDeleteMemoryEntriesHandler(memoryUnitRequest(http.MethodPost, body), memoryUnitActor("admin"), memoryUnitNative())
	}

	for name, body := range map[string]string{
		"entries and filters": `{"entries":[{"id":"` + memoryUnitEntryID + `","version":1}],"filters":{},"reviewStatus":"approved"}`,
		"unknown filter":      `{"filters":{"sort":"created_at"},"reviewStatus":"approved"}`,
		"bad filter value":    `{"filters":{"reviewStatus":"maybe"},"reviewStatus":"approved"}`,
		"null filters":        `{"filters":null,"reviewStatus":"approved"}`,
	} {
		t.Run("review "+name, func(t *testing.T) {
			pool := &scriptPool{}
			_, _, err := review(pool, body)
			requireMemoryFailure(t, err, http.StatusBadRequest, "invalid_memory_payload")
			requireScriptDone(t, pool)
		})
	}
	for name, body := range map[string]string{
		"ids and filters":  `{"entryIds":["` + memoryUnitEntryID + `"],"filters":{}}`,
		"unknown filter":   `{"filters":{"cursor":"abc"}}`,
		"bad import batch": `{"filters":{"importBatchId":"nope"}}`,
		"limit with ids":   `{"entryIds":["` + memoryUnitEntryID + `"],"limit":10}`,
		"zero limit":       `{"filters":{},"limit":0}`,
		"limit too large":  `{"filters":{},"limit":` + itoa(memoryEntryFilterLimitMax+1) + `}`,
		"null limit":       `{"filters":{},"limit":null}`,
	} {
		t.Run("delete "+name, func(t *testing.T) {
			pool := &scriptPool{}
			_, _, err := remove(pool, body)
			requireMemoryFailure(t, err, http.StatusBadRequest, "invalid_memory_payload")
			requireScriptDone(t, pool)
		})
	}

	t.Run("review runs batches until one is short", func(t *testing.T) {
		pool := &scriptPool{steps: []dbStep{
			{op: opQueryRow, scan: []any{memoryEntryFilterBatchSize}},
			{op: opQueryRow, scan: []any{7}},
		}}
		value, status, err := review(pool, `{"filters":{"reviewStatus":"pending","targetLocale":"vi-VN"},"reviewStatus":"approved"}`)
		require.NoError(t, err)
		require.Equal(t, http.StatusOK, status)
		require.Equal(t, map[string]any{"updated": memoryEntryFilterBatchSize + 7, "hasMore": false}, value.(map[string]any)["bulkReview"])
		requireScriptDone(t, pool)
	})

	t.Run("delete with empty filters covers the memory", func(t *testing.T) {
		pool := &scriptPool{steps: []dbStep{{op: opQueryRow, scan: []any{3}}}}
		value, status, err := remove(pool, `{"filters":{}}`)
		require.NoError(t, err)
		require.Equal(t, http.StatusOK, status)
		require.Equal(t, map[string]any{"deleted": int64(3), "hasMore": false}, value.(map[string]any)["bulkDelete"])
		requireScriptDone(t, pool)
	})

	t.Run("limit runs one batch and reports more", func(t *testing.T) {
		pool := &scriptPool{steps: []dbStep{{op: opQueryRow, scan: []any{500}}}}
		value, status, err := remove(pool, `{"filters":{"reviewStatus":"rejected"},"limit":500}`)
		require.NoError(t, err)
		require.Equal(t, http.StatusOK, status)
		require.Equal(t, map[string]any{"deleted": int64(500), "hasMore": true}, value.(map[string]any)["bulkDelete"])
		requireScriptDone(t, pool)

		pool = &scriptPool{steps: []dbStep{{op: opQueryRow, scan: []any{12}}}}
		value, _, err = remove(pool, `{"filters":{},"limit":500}`)
		require.NoError(t, err)
		require.Equal(t, map[string]any{"deleted": int64(12), "hasMore": false}, value.(map[string]any)["bulkDelete"])
		requireScriptDone(t, pool)

		pool = &scriptPool{steps: []dbStep{{op: opQueryRow, scan: []any{memoryEntryFilterLimitMax}}}}
		value, _, err = review(pool, `{"filters":{},"limit":`+itoa(memoryEntryFilterLimitMax)+`,"reviewStatus":"approved"}`)
		require.NoError(t, err)
		require.Equal(t, map[string]any{"updated": memoryEntryFilterLimitMax, "hasMore": true}, value.(map[string]any)["bulkReview"])
		requireScriptDone(t, pool)
	})

	boom := errors.New("boom")
	t.Run("batch error", func(t *testing.T) {
		pool := &scriptPool{steps: []dbStep{{op: opQueryRow, scan: []any{memoryEntryFilterBatchSize}}, {op: opQueryRow, err: boom}}}
		_, _, err := remove(pool, `{"filters":{"reviewStatus":"rejected"}}`)
		require.ErrorIs(t, err, boom)
		requireScriptDone(t, pool)

		pool = &scriptPool{steps: []dbStep{{op: opQueryRow, err: boom}}}
		_, _, err = review(pool, `{"filters":{},"reviewStatus":"rejected"}`)
		require.ErrorIs(t, err, boom)
		requireScriptDone(t, pool)
	})
}

func TestUniqueMemoryEntryIDsKeepsFirstOccurrence(t *testing.T) {
	ids, err := uniqueMemoryEntryIDs([]string{strings.ToUpper(memoryUnitEntryID), memoryUnitEntryID, memoryUnitSecondEntryID})
	require.NoError(t, err)
	require.Equal(t, []string{memoryUnitEntryID, memoryUnitSecondEntryID}, ids)

	selection, err := uniqueMemoryEntryBulkSelection([]memoryEntryBulkSelection{{ID: memoryUnitEntryID, Version: 2}, {ID: memoryUnitEntryID, Version: 5}})
	require.NoError(t, err)
	require.Equal(t, []memoryEntryBulkSelection{{ID: memoryUnitEntryID, Version: 2}}, selection)
}

func TestMemoryEntryReviewRoutesIntegration(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	id := scope.MustMemory(t, "", "Product TM")
	first := mustMemoryEntry(t, scope, id, "en-US", "fr-FR", "Hello", "Bonjour")
	second := mustMemoryEntry(t, scope, id, "en-US", "fr-FR", "OK", "OK")
	third := mustMemoryEntry(t, scope, id, "en-US", "fr-FR", "Bye", "Au revoir")
	base := scope.OrgPath("/translation-memories/" + id + "/entries")
	// Entries default to approved; start them as drafts awaiting review.
	_, err := scope.Pool.Exec(t.Context(), `update memory_entries set review_status='pending' where memory_id=$1`, id)
	require.NoError(t, err)

	summary := memoryRequest(api, scope, "GET", base+"/review-summary", "")
	require.Equal(t, 200, summary.Code, summary.Body.String())
	require.JSONEq(t, `{"reviewSummary":{"pending":3,"rejected":0,"sameAsSource":1}}`, summary.Body.String())

	stale := memoryRequest(api, scope, "POST", base+"/bulk-review", `{"entries":[{"id":"`+first+`","version":2}],"reviewStatus":"approved"}`)
	require.Equal(t, 409, stale.Code, stale.Body.String())
	require.Contains(t, stale.Body.String(), "stale_memory_entry")

	reviewed := memoryRequest(api, scope, "POST", base+"/bulk-review", `{"entries":[{"id":"`+first+`","version":1},{"id":"`+second+`","version":1}],"reviewStatus":"rejected"}`)
	require.Equal(t, 200, reviewed.Code, reviewed.Body.String())
	require.JSONEq(t, `{"bulkReview":{"updated":2,"hasMore":false}}`, reviewed.Body.String())

	var status string
	var version int
	var reviewer *string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select review_status::text, version, reviewed_by_user_id::text from memory_entries where id=$1`, first).Scan(&status, &version, &reviewer))
	require.Equal(t, "rejected", status)
	require.Equal(t, 2, version)
	require.NotNil(t, reviewer)
	require.Equal(t, scope.UserID, *reviewer)
	var events int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from memory_entry_events where memory_id=$1 and event_type='reviewed' and attributes->>'reviewStatus'='rejected'`, id).Scan(&events))
	require.Equal(t, 2, events)

	summary = memoryRequest(api, scope, "GET", base+"/review-summary", "")
	require.JSONEq(t, `{"reviewSummary":{"pending":1,"rejected":2,"sameAsSource":1}}`, summary.Body.String())

	// Pending sends entries back to draft: chosen ones, and every one that matches.
	draft := memoryRequest(api, scope, "POST", base+"/bulk-review", `{"entries":[{"id":"`+first+`","version":2}],"reviewStatus":"pending"}`)
	require.JSONEq(t, `{"bulkReview":{"updated":1,"hasMore":false}}`, draft.Body.String())
	draft = memoryRequest(api, scope, "POST", base+"/bulk-review", `{"filters":{"reviewStatus":"rejected"},"reviewStatus":"pending"}`)
	require.JSONEq(t, `{"bulkReview":{"updated":1,"hasMore":false}}`, draft.Body.String())
	summary = memoryRequest(api, scope, "GET", base+"/review-summary", "")
	require.JSONEq(t, `{"reviewSummary":{"pending":3,"rejected":0,"sameAsSource":1}}`, summary.Body.String())

	deleted := memoryRequest(api, scope, "POST", base+"/bulk-delete", `{"entryIds":["`+second+`","`+third+`","`+uuid.NewString()+`"]}`)
	require.Equal(t, 200, deleted.Code, deleted.Body.String())
	require.JSONEq(t, `{"bulkDelete":{"deleted":2,"hasMore":false}}`, deleted.Body.String())

	_, err = scope.Pool.Exec(t.Context(), `update memories set source='external_tms' where id=$1`, id)
	require.NoError(t, err)
	readOnly := memoryRequest(api, scope, "POST", base+"/bulk-delete", `{"entryIds":["`+first+`"]}`)
	require.Equal(t, 403, readOnly.Code, readOnly.Body.String())
	require.JSONEq(t, `{"error":"memory_action_read_only","message":"This translation memory is read-only","details":{"action":"bulk_mutation"}}`, readOnly.Body.String())
}

func TestMemoryEntryReviewSummaryIntegration(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	id := scope.MustMemory(t, "", "Product TM")
	other := scope.MustMemory(t, "", "Other TM")
	empty := scope.MustMemory(t, "", "Empty TM")
	add := func(memoryID, source, target, status string) {
		entry := mustMemoryEntry(t, scope, memoryID, "en-US", "fr-FR", source, target)
		_, err := scope.Pool.Exec(t.Context(), `update memory_entries set review_status=$2 where id=$1`, entry, status)
		require.NoError(t, err)
	}
	add(id, "Hello", "Bonjour", "approved")
	add(id, "Bye", "Au revoir", "pending")
	add(id, "Save", "save", "rejected")
	// These count twice: by status, and as the same as their source.
	add(id, "OK", "OK", "pending")
	add(id, "Email", "Email", "rejected")
	add(id, "Menu", "Menu", "approved")
	add(other, "Blog", "Blog", "pending")
	add(other, "Logo", "Logo", "rejected")

	for memoryID, want := range map[string]string{
		id:    `{"reviewSummary":{"pending":2,"rejected":2,"sameAsSource":3}}`,
		other: `{"reviewSummary":{"pending":1,"rejected":1,"sameAsSource":2}}`,
		empty: `{"reviewSummary":{"pending":0,"rejected":0,"sameAsSource":0}}`,
	} {
		rec := memoryRequest(api, scope, "GET", scope.OrgPath("/translation-memories/"+memoryID+"/entries/review-summary"), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.JSONEq(t, want, rec.Body.String())
	}
}

// statementRecorder keeps the last statement a handler read one row with.
type statementRecorder struct {
	dictionaryPool
	sql  string
	args []any
}

func (r *statementRecorder) QueryRow(ctx context.Context, sql string, args ...any) pgx.Row {
	r.sql, r.args = sql, args
	return r.dictionaryPool.QueryRow(ctx, sql, args...)
}

// The same-as-source count reads every entry again if its condition and the partial index's drift apart.
func TestMemoryEntryReviewSummaryUsesSameAsSourceIndex(t *testing.T) {
	_, scope := memoryTestAPI(t, "admin")
	m := memoryUnitNative()
	m.ID = scope.MustMemory(t, "", "Product TM")
	tx, err := scope.Pool.Begin(t.Context())
	require.NoError(t, err)
	defer func() { _ = tx.Rollback(context.Background()) }()
	// A small table is quicker to read whole, so take that choice away from the planner.
	_, err = tx.Exec(t.Context(), `set local enable_seqscan = off`)
	require.NoError(t, err)

	recorder := &statementRecorder{dictionaryPool: tx}
	_, _, err = (&memoryAPI{pool: recorder}).memoryEntryReviewSummaryHandler(memoryUnitRequest(http.MethodGet, ""), memoryUnitActor("viewer"), m)
	require.NoError(t, err)
	var plan string
	require.NoError(t, tx.QueryRow(t.Context(), "explain (format json) "+recorder.sql, recorder.args...).Scan(&plan))
	require.Contains(t, plan, "idx_memory_entries_memory_same_as_source")
}

func TestMemoryEntryBulkByFiltersIntegration(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	id := scope.MustMemory(t, "", "Product TM")
	other := scope.MustMemory(t, "", "Other TM")
	mustMemoryEntry(t, scope, id, "en-US", "fr-FR", "Hello", "Bonjour")
	mustMemoryEntry(t, scope, id, "en-US", "fr-FR", "OK", "OK")
	mustMemoryEntry(t, scope, id, "en-US", "de-DE", "Bye", "Tschüss")
	kept := mustMemoryEntry(t, scope, id, "en-US", "fr-FR", "Approved", "Approuvé")
	untouched := mustMemoryEntry(t, scope, other, "en-US", "fr-FR", "Hello", "Bonjour")
	base := scope.OrgPath("/translation-memories/" + id + "/entries")
	_, err := scope.Pool.Exec(t.Context(), `update memory_entries set review_status='pending' where memory_id in ($1, $2) and id <> $3`, id, other, kept)
	require.NoError(t, err)

	rejected := memoryRequest(api, scope, "POST", base+"/bulk-review", `{"filters":{"reviewStatus":"pending","targetLocale":"fr-FR"},"reviewStatus":"rejected"}`)
	require.Equal(t, 200, rejected.Code, rejected.Body.String())
	require.JSONEq(t, `{"bulkReview":{"updated":2,"hasMore":false}}`, rejected.Body.String())

	var events int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from memory_entry_events where memory_id=$1 and event_type='reviewed'`, id).Scan(&events))
	require.Equal(t, 2, events)

	// A limited delete takes one batch at a time and says when more match.
	deleted := memoryRequest(api, scope, "POST", base+"/bulk-delete", `{"filters":{"reviewStatus":"rejected"},"limit":1}`)
	require.Equal(t, 200, deleted.Code, deleted.Body.String())
	require.JSONEq(t, `{"bulkDelete":{"deleted":1,"hasMore":true}}`, deleted.Body.String())
	deleted = memoryRequest(api, scope, "POST", base+"/bulk-delete", `{"filters":{"reviewStatus":"rejected"},"limit":5}`)
	require.Equal(t, 200, deleted.Code, deleted.Body.String())
	require.JSONEq(t, `{"bulkDelete":{"deleted":1,"hasMore":false}}`, deleted.Body.String())

	var remaining int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from memory_entries where memory_id=$1`, id).Scan(&remaining))
	require.Equal(t, 2, remaining)
	var otherStatus string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select review_status::text from memory_entries where id=$1`, untouched).Scan(&otherStatus))
	require.Equal(t, "pending", otherStatus)
}

func TestMemoryEntryReviewRoutesReviewerIntegration(t *testing.T) {
	api, scope := memoryTestAPI(t, "reviewer")
	id := scope.MustMemory(t, "", "Product TM")
	entry := mustMemoryEntry(t, scope, id, "en-US", "fr-FR", "Hello", "Bonjour")
	base := scope.OrgPath("/translation-memories/" + id + "/entries")

	reviewed := memoryRequest(api, scope, "POST", base+"/bulk-review", `{"entries":[{"id":"`+entry+`","version":1}],"reviewStatus":"approved"}`)
	require.Equal(t, 200, reviewed.Code, reviewed.Body.String())

	deleted := memoryRequest(api, scope, "POST", base+"/bulk-delete", `{"entryIds":["`+entry+`"]}`)
	require.Equal(t, 403, deleted.Code, deleted.Body.String())
	require.Contains(t, deleted.Body.String(), "memory_action_unauthorized")
}

func TestDeleteMemoryEntriesKeepsUnreadableLanguages(t *testing.T) {
	_, scope := memoryTestAPI(t, "admin")
	id := scope.MustMemory(t, "", "Product TM")
	french := mustMemoryEntry(t, scope, id, "en-US", "fr-FR", "Hello", "Bonjour")
	german := mustMemoryEntry(t, scope, id, "en-US", "de-DE", "Hello", "Hallo")
	deleted, err := deleteMemoryEntriesAudited(t.Context(), scope.Pool, id, []string{french, german}, []string{"fr-FR"}, scope.UserID)
	require.NoError(t, err)
	require.Equal(t, 1, deleted)
	var left string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select id::text from memory_entries where memory_id=$1`, id).Scan(&left))
	require.Equal(t, german, left)
}
