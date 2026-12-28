package main

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

type memoryHistoryTest struct {
	memoryReplaceTest
	path string
}

type memoryHistoryDetail struct {
	MemoryEntry memoryEntryRecord       `json:"memoryEntry"`
	AuditEvents []memoryEntryAuditEvent `json:"auditEvents"`
}

func newMemoryHistoryTest(t *testing.T) (memoryHistoryTest, string) {
	memory := newMemoryReplaceTest(t, "admin")
	id := mustMemoryEntry(t, memory.scope, memory.id, "en-US", "fr-FR", "Basket", "Panier")
	return memoryHistoryTest{memory, memory.scope.OrgPath("/translation-memories/" + memory.id + "/entries/" + id)}, id
}

func (h memoryHistoryTest) send(method, suffix, body string, status int) memoryHistoryDetail {
	h.t.Helper()
	rec := memoryRequest(h.api, h.scope, method, h.path+suffix, body)
	require.Equal(h.t, status, rec.Code, rec.Body.String())
	var detail memoryHistoryDetail
	require.NoError(h.t, json.Unmarshal(rec.Body.Bytes(), &detail))
	return detail
}

// lines renders a history as version, kind, target text before and after, and whether it can be restored.
func (d memoryHistoryDetail) lines() []string {
	lines := []string{}
	for _, event := range d.AuditEvents {
		line := itoa(event.Version) + " " + event.EventType + " " + event.ActorKind
		if event.Before != nil {
			line += " " + event.Before.TargetText + " >"
		}
		if event.After != nil {
			line += " " + event.After.TargetText
		}
		if event.Restorable {
			line += " (restore)"
		}
		lines = append(lines, line)
	}
	return lines
}

func TestMemoryEntryRestore(t *testing.T) {
	h, id := newMemoryHistoryTest(t)
	h.send(http.MethodPatch, "", `{"expectedVersion":1,"targetText":"Corbeille"}`, 200)
	// A job approves the string again, without an event.
	h.exec(`update memory_entries set target_text='Sac', version=version+1, updated_at=clock_timestamp() where id=$1`, id)
	h.send(http.MethodPatch, "", `{"expectedVersion":3,"reviewStatus":"rejected"}`, 200)
	require.Equal(t, []string{
		"1 created user Panier (restore)",
		"2 updated user Panier > Corbeille (restore)",
		"3 updated system Corbeille > Sac",
		"4 reviewed user",
	}, h.send(http.MethodGet, "", "", 200).lines())

	h.send(http.MethodPost, "/restore", `{"version":1,"expectedVersion":3}`, 409)
	h.send(http.MethodPost, "/restore", `{"version":3,"expectedVersion":4}`, 409)
	h.send(http.MethodPost, "/restore", `{"version":9,"expectedVersion":4}`, 409)
	h.send(http.MethodPost, "/restore", `{"version":1}`, 400)
	restored := h.send(http.MethodPost, "/restore", `{"version":1,"expectedVersion":4}`, 200)
	require.Equal(t, []any{"Panier", "pending", 5}, []any{restored.MemoryEntry.TargetText, restored.MemoryEntry.ReviewStatus, restored.MemoryEntry.Version})
	require.Equal(t, []string{
		"1 created user Panier",
		"2 updated user Panier > Corbeille (restore)",
		"3 updated system Corbeille > Sac (restore)",
		"4 reviewed user",
		"5 updated user Sac > Panier",
		"5 reviewed user",
	}, restored.lines(), "nothing is taken out of the history")
	require.JSONEq(t, `{"provenance":"manual","restoredFromVersion":1}`, string(restored.AuditEvents[4].Attributes))

	reader := memoryRequest(h.api, h.scope, http.MethodGet, h.path, "")
	require.Equal(t, 200, reader.Code)
	h.exec(`update organization_memberships set role='translator' where organization_id=(select organization_id from memories where id=$1)`, h.id)
	h.send(http.MethodPost, "/restore", `{"version":2,"expectedVersion":5}`, 403)
}

func TestMemoryEntryHistoryWithoutKeptTexts(t *testing.T) {
	h, id := newMemoryHistoryTest(t)
	h.send(http.MethodPatch, "", `{"expectedVersion":1,"targetText":"Corbeille"}`, 200)
	h.send(http.MethodPatch, "", `{"expectedVersion":2,"targetText":"Sac"}`, 200)
	// As for an entry that changed before the texts were kept.
	h.exec(`delete from memory_entry_versions where memory_entry_id=$1`, id)
	require.Equal(t, []string{"1 created user", "2 updated user", "3 updated user Sac"}, h.send(http.MethodGet, "", "", 200).lines())
	h.send(http.MethodPost, "/restore", `{"version":1,"expectedVersion":3}`, 409)

	h.send(http.MethodPatch, "", `{"expectedVersion":3,"targetText":"Panier"}`, 200)
	require.Equal(t, []string{"1 created user", "2 updated user", "3 updated user Sac (restore)", "4 updated user Sac > Panier"},
		h.send(http.MethodGet, "", "", 200).lines())
}

func TestMemoryEntryRestoreRefusesATakenSource(t *testing.T) {
	h, _ := newMemoryHistoryTest(t)
	h.send(http.MethodPatch, "", `{"expectedVersion":1,"sourceText":"Bag"}`, 200)
	h.add("fr-FR", "Basket", "Autre")
	h.send(http.MethodPost, "/restore", `{"version":1,"expectedVersion":2}`, 409)
}

// The database keeps the replaced texts, so a bulk action costs as many round trips for many
// entries as for a few.
func TestMemoryEntryBulkChangesKeepReplacedTexts(t *testing.T) {
	roundTrips := func(entries int) (replace, review int) {
		memory := newMemoryReplaceTest(t, "admin")
		memory.exec(`insert into memory_entries (memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text, match_score, provenance, review_status)
			select $1, 'en-US', 'fr-FR', 'Acme '||n, 'acme '||n, 'Ouvrir Acme '||n, 100, 'manual', 'approved' from generate_series(1, $2::int) n`, memory.id, entries)
		pool, statements := testenv.PoolWithConnections(t, 2)
		memory.api.pool = pool
		kept := func() (count int) {
			require.NoError(t, memory.scope.Pool.QueryRow(t.Context(), `select count(*) from memory_entry_versions v join memory_entries e on e.id=v.memory_entry_id
				where e.memory_id=$1 and v.version=1 and e.version>1 and v.target_text='Ouvrir '||v.source_text and e.target_text='Ouvrir Globex '||split_part(v.source_text, ' ', 2)`, memory.id).Scan(&count))
			return count
		}
		find := map[string]any{"find": "Acme", "replace": "Globex", "field": "target"}
		asOf := memory.preview(find).AsOf
		replace = statements.During(func() {
			result := memory.replace(find, map[string]any{"asOf": asOf})
			require.Equal(t, entries, result.Updated)
		}).RoundTrips
		require.Equal(t, entries, kept())
		review = statements.During(func() {
			rec := memoryRequest(memory.api, memory.scope, http.MethodPost, memory.scope.OrgPath("/translation-memories/"+memory.id+"/entries/bulk-review"),
				`{"filters":{"reviewStatus":"pending"},"reviewStatus":"approved"}`)
			require.Equal(t, 200, rec.Code, rec.Body.String())
		}).RoundTrips
		var versions int
		require.NoError(t, memory.scope.Pool.QueryRow(t.Context(), `select count(*) from memory_entry_versions v join memory_entries e on e.id=v.memory_entry_id where e.memory_id=$1`, memory.id).Scan(&versions))
		require.Equal(t, entries, versions, "a review leaves the texts alone, so it keeps no version")
		return replace, review
	}
	replaceFew, reviewFew := roundTrips(5)
	replaceMany, reviewMany := roundTrips(150)
	require.Equal(t, replaceFew, replaceMany)
	require.Equal(t, reviewFew, reviewMany)
}
