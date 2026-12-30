package main

import (
	"encoding/json"
	"net/http"
	"net/url"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/memoryentries"
	"github.com/hyperlocalise/hyperlocalise/internal/projectmemory"
	"github.com/stretchr/testify/require"
)

type orphansPage struct {
	Orphans    []memoryOrphan      `json:"orphans"`
	NextCursor *string             `json:"nextCursor"`
	Counts     []memoryOrphanCount `json:"counts"`
}

type orphansTest struct {
	differingTranslationsTest
	projectID, fileID string
}

func newOrphansTest(t *testing.T, role string) orphansTest {
	o := orphansTest{differingTranslationsTest: newDifferingTranslationsTest(t, role)}
	o.projectID = o.scope.MustProject(t, "", "Mobile app")
	o.fileID = o.file(o.projectID, "main", "en.json")
	return o
}

func (o orphansTest) file(projectID, branch, path string) string {
	o.t.Helper()
	var id string
	require.NoError(o.t, o.scope.Pool.QueryRow(o.t.Context(), `insert into repository_source_files (organization_id, project_id, branch_name, source_path)
		values ($1,$2,$3,$4) returning id::text`, o.scope.OrganizationID, projectID, branch, path).Scan(&id))
	return id
}

func (o orphansTest) key(projectID, fileID, branch, key, source string) string {
	o.t.Helper()
	var id string
	require.NoError(o.t, o.scope.Pool.QueryRow(o.t.Context(), `insert into project_translation_keys
		(organization_id, project_id, repository_source_file_id, branch_name, key, source_text, normalized_source_text)
		values ($1,$2,$3,$4,$5,$6,lower($6)) returning id::text`, o.scope.OrganizationID, projectID, fileID, branch, key, source).Scan(&id))
	return id
}

// from adds an entry that an approval wrote for a string.
func (o orphansTest) from(projectID, path, key, source, target string) string {
	o.t.Helper()
	id := o.entry("de-DE", source, target, "approved", key)
	_, err := o.scope.Pool.Exec(o.t.Context(), `update memory_entries set provenance=$2,
		metadata=metadata || jsonb_build_object('projectId', $3::text, 'sourcePath', $4::text) where id=$1`,
		id, projectmemory.ProvenanceApproved, projectID, path)
	require.NoError(o.t, err)
	return id
}

func (o orphansTest) orphans(query string) orphansPage {
	o.t.Helper()
	code, body := o.request(http.MethodGet, "/orphans"+query, "")
	require.Equal(o.t, http.StatusOK, code, body)
	var page orphansPage
	require.NoError(o.t, json.Unmarshal([]byte(body), &page))
	return page
}

// reasons are the reasons of all orphans, by entry.
func (o orphansTest) reasons() map[string]string {
	o.t.Helper()
	found := map[string]string{}
	for _, reason := range memoryentries.OrphanReasons {
		for _, orphan := range o.orphans("?reason=" + url.QueryEscape(reason)).Orphans {
			found[orphan.Entry.ID] = reason
		}
	}
	return found
}

func TestMemoryOrphansIntegration(t *testing.T) {
	o := newOrphansTest(t, "admin")
	exec := func(sql string, args ...any) {
		t.Helper()
		_, err := o.scope.Pool.Exec(t.Context(), sql, args...)
		require.NoError(t, err)
	}
	o.key(o.projectID, o.fileID, "main", "save", "Save")
	o.key(o.projectID, o.fileID, "main", "title", "Welcome back")
	removed := o.key(o.projectID, o.fileID, "main", "bye", "Goodbye")
	exec(`update project_translation_keys set is_hidden=true, hidden_by_sync_at=now() where id=$1`, removed)
	hidden := o.key(o.projectID, o.fileID, "main", "beta", "Beta")
	exec(`update project_translation_keys set is_hidden=true where id=$1`, hidden)
	o.key(o.projectID, o.file(o.projectID, "next", "en.json"), "next", "soon", "Coming soon")
	other := o.scope.MustProject(t, "website_"+o.memoryID, "Website")
	o.key(other, o.file(other, "main", "en.json"), "main", "contact", "Contact")
	exec(`insert into project_memories (organization_id, project_id, memory_id) values ($1,$2,$3)`, o.scope.OrganizationID, other, o.memoryID)
	o.file(o.projectID, "main", "brochure.docx")

	// Still used: by its string, in another case, by a string a person hid, on a branch, elsewhere.
	o.from(o.projectID, "en.json", "save", "Save", "Speichern")
	o.from(o.projectID, "en.json", "save.2", "SAVE", "SPEICHERN")
	o.from(o.projectID, "en.json", "beta", "Beta", "Beta")
	o.from(o.projectID, "en.json", "soon", "Coming soon", "Demnächst")
	o.from(o.projectID, "en.json", "contact", "Contact", "Kontakt")
	// Never had a string that we know: made by hand, on an image, of a file without strings.
	o.entry("de-DE", "By hand", "Von Hand", "approved", "hand")
	image := o.from(o.projectID, "hero.png", "hero.png", "On an image", "Auf einem Bild")
	exec(`update memory_entries set metadata=metadata || '{"imageVariantId":"v"}' where id=$1`, image)
	o.from(o.projectID, "brochure.docx", "p1", "Brochure", "Broschüre")
	marked := o.from(o.projectID, "en.json", "save", "Save \x1eb\x1e", "Speichern")
	exec(`update memory_entries set provenance=$2 where id=$1`, marked, projectmemory.ProvenanceFileJob)
	rejected := o.from(o.projectID, "en.json", "bad", "Bad", "Schlecht")
	exec(`update memory_entries set review_status='rejected' where id=$1`, rejected)
	connected := o.scope.MustProject(t, "connected_"+o.memoryID, "Connected")
	exec(`update projects set source='external_tms' where id=$1`, connected)
	o.from(connected, "en.json", "x", "In the TMS", "Im TMS")

	changed := o.from(o.projectID, "en.json", "title", "Welcome", "Willkommen")
	gone := o.from(o.projectID, "en.json", "bye", "Goodbye", "Tschüss")
	fileGone := o.from(o.projectID, "old.json", "old", "Old file", "Alte Datei")
	deleted := o.from("deleted-project", "en.json", "hi", "Hi", "Hallo")

	require.Equal(t, map[string]string{
		changed: memoryentries.OrphanTextChanged, gone: memoryentries.OrphanTextRemoved,
		fileGone: memoryentries.OrphanTextRemoved, deleted: memoryentries.OrphanProjectDeleted,
	}, o.reasons())

	page := o.orphans("?reason=textChanged")
	require.Equal(t, "Mobile app", *page.Orphans[0].ProjectName)
	require.Equal(t, "Welcome back", *page.Orphans[0].CurrentSourceText)
	require.Nil(t, page.Orphans[0].LastSuggestedAt)
	require.Equal(t, []memoryOrphanCount{
		{memoryentries.OrphanProjectDeleted, "de-DE", 1}, {memoryentries.OrphanTextChanged, "de-DE", 1}, {memoryentries.OrphanTextRemoved, "de-DE", 2},
	}, o.orphans("").Counts)
	require.Empty(t, o.orphans("?reason=textRemoved&targetLocale=fr-FR").Orphans)

	first := o.orphans("?reason=textRemoved&limit=1")
	require.Equal(t, gone, first.Orphans[0].Entry.ID)
	second := o.orphans("?reason=textRemoved&limit=1&cursor=" + *first.NextCursor)
	require.Equal(t, fileGone, second.Orphans[0].Entry.ID)
	require.Nil(t, second.NextCursor)

	// The list, a bulk delete and an export share the filter.
	code, body := o.request(http.MethodPost, "/bulk-delete", `{"filters":{"orphan":"textRemoved"},"limit":100}`)
	require.Equal(t, http.StatusOK, code, body)
	require.JSONEq(t, `{"bulkDelete":{"deleted":2,"hasMore":false}}`, body)
	require.Equal(t, map[string]string{changed: memoryentries.OrphanTextChanged, deleted: memoryentries.OrphanProjectDeleted}, o.reasons())
	code, _ = o.request(http.MethodGet, "?orphan=other", "")
	require.Equal(t, http.StatusBadRequest, code)
}

func TestMemoryOrphansOfAnEmptiedProjectIntegration(t *testing.T) {
	o := newOrphansTest(t, "admin")
	id := o.from(o.projectID, "gone.json", "a", "Alone", "Allein")
	// The project has a file, and we have no strings of it, so nothing is known.
	require.Empty(t, o.reasons())
	_, err := o.scope.Pool.Exec(t.Context(), `delete from repository_source_files where id=$1`, o.fileID)
	require.NoError(t, err)
	require.Equal(t, map[string]string{id: memoryentries.OrphanTextRemoved}, o.reasons())
}

func TestMemoryOrphansNeedDeleteRightsIntegration(t *testing.T) {
	o := newOrphansTest(t, "translator")
	code, body := o.request(http.MethodGet, "/orphans", "")
	require.Equal(t, http.StatusForbidden, code, body)
}
