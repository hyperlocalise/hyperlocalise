package main

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// sourceChangesTime is a fixed point the tests place versions, strings and runs around.
var sourceChangesTime = time.Date(2026, 6, 1, 12, 0, 0, 0, time.UTC)

func mustSourceVersion(t *testing.T, scope *testenv.Scope, fileID, sourcePath, runID string, at time.Time) string {
	t.Helper()
	storedFileID := "file_" + uuid.NewString()
	_, err := scope.Pool.Exec(t.Context(), `
		insert into stored_files (id, organization_id, project_id, role, source_kind, storage_provider, storage_key, storage_url, filename, content_type, byte_size, sha256)
		values ($1, $2, $3, 'source', 'repository_file', 'vercel_blob', $1, '', $4, 'application/json', 2, 'deadbeef')`,
		storedFileID, scope.OrganizationID, scope.ProjectID, sourcePath)
	require.NoError(t, err)
	var id string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
		insert into repository_source_file_versions (
			repository_source_file_id, organization_id, project_id, source_path, stored_file_id, workflow_run_id, created_at
		) values ($1, $2, $3, $4, $5, nullif($6, ''), $7) returning id`,
		fileID, scope.OrganizationID, scope.ProjectID, sourcePath, storedFileID, runID, at).Scan(&id))
	return id
}

// mustChangeString says which version last changed a string, and when the string was created.
func mustChangeString(t *testing.T, scope *testenv.Scope, keyID, versionID string, createdAt time.Time) {
	t.Helper()
	_, err := scope.Pool.Exec(t.Context(),
		`update project_translation_keys set source_changed_version_id = $2, created_at = $3 where id = $1`,
		keyID, versionID, createdAt)
	require.NoError(t, err)
}

func mustContentSyncRun(t *testing.T, scope *testenv.Scope, status string, startedAt time.Time) string {
	t.Helper()
	return mustContentSyncRunOf(t, scope, "app", status, startedAt)
}

// mustContentSyncRunOf adds a run of the project's sync with this project folder.
func mustContentSyncRunOf(t *testing.T, scope *testenv.Scope, folder, status string, startedAt time.Time) string {
	t.Helper()
	var syncID, runID string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
		with known as (
			select id from project_content_syncs where project_id = $2 and sync_config->>'projectFolder' = $3
		), added as (
			insert into project_content_syncs (organization_id, project_id, sync_config)
			select $1, $2, jsonb_build_object('projectFolder', $3::text) where not exists (select 1 from known)
			returning id
		)
		select id from known union all select id from added`,
		scope.OrganizationID, scope.ProjectID, folder).Scan(&syncID))
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
		insert into project_content_sync_runs (sync_id, organization_id, project_id, trigger, status, started_at, completed_at)
		values ($1, $2, $3, 'manual', $4, $5, $5::timestamptz + interval '10 minutes') returning id`,
		syncID, scope.OrganizationID, scope.ProjectID, status, startedAt).Scan(&runID))
	return runID
}

// mustStoreChange stores a version of a file that changes one string in it.
func mustStoreChange(t *testing.T, scope *testenv.Scope, fileID, sourcePath, keyID, runID string, at time.Time) {
	t.Helper()
	version := mustSourceVersion(t, scope, fileID, sourcePath, runID, at)
	mustChangeString(t, scope, keyID, version, sourceChangesTime.Add(-24*time.Hour))
}

func mustSourceChanges(t *testing.T, api *projectAPI, scope *testenv.Scope, query string) sourceChanges {
	t.Helper()
	rec := projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+"/source-changes"+query))
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		SourceChanges sourceChanges `json:"sourceChanges"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	return body.SourceChanges
}

func TestSourceChangesAfterSync(t *testing.T) {
	api, scope := projectTestAPI(t)
	_, err := scope.Pool.Exec(t.Context(), `update projects set target_locales = '["fr", "de"]' where id = $1`, scope.ProjectID)
	require.NoError(t, err)
	before := sourceChangesTime.Add(-24 * time.Hour)
	mustContentSyncRun(t, scope, "succeeded", before)
	runID := mustContentSyncRun(t, scope, "succeeded", sourceChangesTime)
	// A run that failed later does not move the window.
	mustContentSyncRun(t, scope, "failed", sourceChangesTime.Add(time.Hour))

	home := mustEditorCatSourceFile(t, scope, "home.json")
	cart := mustEditorCatSourceFile(t, scope, "cart.json")
	about := mustEditorCatSourceFile(t, scope, "about.json")
	oldVersion := mustSourceVersion(t, scope, home, "home.json", "", before)
	homeVersion := mustSourceVersion(t, scope, home, "home.json", runID, sourceChangesTime.Add(time.Minute))
	cartVersion := mustSourceVersion(t, scope, cart, "cart.json", "", sourceChangesTime.Add(2*time.Minute))
	// The run stored this file again, but no string in it changed.
	mustSourceVersion(t, scope, about, "about.json", runID, sourceChangesTime.Add(time.Minute))
	added := sourceChangesTime.Add(3 * time.Minute)

	same := mustEditorCatKey(t, scope, home, "same", "Not changed")
	mustChangeString(t, scope, same, oldVersion, before)
	mustEditorCatKey(t, scope, about, "about", "About us")
	changed := map[string]string{}
	for _, item := range []struct {
		fileID, versionID, key, text string
		createdAt                    time.Time
	}{
		{home, homeVersion, "home.changed1", "Buy now", before},
		{home, homeVersion, "home.changed2", "Cancel", before},
		{home, homeVersion, "home.new", "Pay later", added},
		{cart, cartVersion, "cart.changed", "Your cart", before},
		{cart, cartVersion, "cart.new", "Empty", added},
	} {
		id := mustEditorCatKey(t, scope, item.fileID, item.key, item.text)
		mustChangeString(t, scope, id, item.versionID, item.createdAt)
		changed[item.key] = id
	}
	hidden := mustEditorCatKey(t, scope, home, "home.hidden", "Hidden")
	mustChangeString(t, scope, hidden, homeVersion, added)
	_, err = scope.Pool.Exec(t.Context(), `update project_translation_keys set is_hidden = true where id = $1`, hidden)
	require.NoError(t, err)

	mustEditorCatTranslation(t, scope, changed["cart.changed"], "fr", "Votre panier", "approved")
	mustEditorCatTranslation(t, scope, changed["cart.new"], "fr", "Vider", "approved")
	// The agent leaves a rejected text and a locked string for a person, so neither is its work.
	mustEditorCatTranslation(t, scope, changed["home.new"], "fr", "Non", "rejected")
	_, err = scope.Pool.Exec(t.Context(), `
		insert into project_cat_segment_locks (organization_id, project_id, target_locale, external_string_id)
		values ($1, $2, 'de', $3), ($1, $2, 'fr', $4)`,
		scope.OrganizationID, scope.ProjectID, changed["cart.new"], changed["cart.changed"])
	require.NoError(t, err)
	outdated := mustEditorCatTranslation(t, scope, changed["home.changed1"], "fr", "Acheter", "needs_review")
	_, err = scope.Pool.Exec(t.Context(), `update project_translations set source_outdated = true where id = $1`, outdated)
	require.NoError(t, err)

	require.Equal(t, sourceChanges{
		Strings:        5,
		NewStrings:     2,
		ChangedStrings: 3,
		Words:          8,
		Files: []sourceChangesFile{
			{SourcePath: "cart.json", NewStrings: 1, ChangedStrings: 1, Words: 3, VersionIDs: []string{cartVersion}, UntranslatedLocales: []string{"de"}},
			{SourcePath: "home.json", NewStrings: 1, ChangedStrings: 2, Words: 5, VersionIDs: []string{homeVersion}, UntranslatedLocales: []string{"fr", "de"}},
		},
		Locales: []sourceChangesLocale{
			{Locale: "fr", UntranslatedStrings: 1, UntranslatedWords: 1, OutdatedStrings: 1},
			{Locale: "de", UntranslatedStrings: 4, UntranslatedWords: 7},
		},
	}, mustSourceChanges(t, api, scope, ""))

	// The editor filter opens exactly those strings.
	where, args := appendEditorCatQueueFilterSQL("where k.organization_id=$1 and k.project_id=$2",
		[]any{scope.OrganizationID, scope.ProjectID}, editorCatQueueQuery{targetLocale: "fr", queueFilter: "changed_since_sync"}, 1, 2)
	require.Len(t, args, 3)
	rows, err := scope.Pool.Query(t.Context(), `select k.key from project_translation_keys k `+where+` order by k.key`, args...)
	require.NoError(t, err)
	var keys []string
	for rows.Next() {
		var key string
		require.NoError(t, rows.Scan(&key))
		keys = append(keys, key)
	}
	require.NoError(t, rows.Err())
	require.Equal(t, []string{"cart.changed", "cart.new", "home.changed1", "home.changed2", "home.new"}, keys)
}

func TestSourceChangesAfterUpload(t *testing.T) {
	api, scope := projectTestAPI(t)
	home := mustEditorCatSourceFile(t, scope, "home.json")
	cart := mustEditorCatSourceFile(t, scope, "cart.json")

	empty := mustSourceChanges(t, api, scope, "")
	require.Zero(t, empty.Strings)
	require.Empty(t, empty.Files)

	first := mustSourceVersion(t, scope, home, "home.json", "batch-1", sourceChangesTime)
	key := mustEditorCatKey(t, scope, home, "title", "Home")
	mustChangeString(t, scope, key, first, sourceChangesTime.Add(time.Second))

	require.True(t, mustSourceChanges(t, api, scope, "").FirstImport)

	// Files uploaded together count together.
	later := sourceChangesTime.Add(time.Hour)
	homeVersion := mustSourceVersion(t, scope, home, "home.json", "batch-2", later)
	cartVersion := mustSourceVersion(t, scope, cart, "cart.json", "batch-2", later.Add(time.Second))
	mustChangeString(t, scope, key, homeVersion, sourceChangesTime.Add(time.Second))
	mustChangeString(t, scope, mustEditorCatKey(t, scope, cart, "title", "Cart"), cartVersion, later.Add(time.Minute))
	changes := mustSourceChanges(t, api, scope, "?branch=main")
	require.Equal(t, 1, changes.NewStrings)
	require.Equal(t, 1, changes.ChangedStrings)
	require.False(t, changes.FirstImport)
	require.Len(t, changes.Files, 2)

	// An upload that changed no string leaves nothing to show.
	mustSourceVersion(t, scope, home, "home.json", "batch-3", later.Add(time.Hour))
	require.Zero(t, mustSourceChanges(t, api, scope, "").Strings)
}

func TestSourceChangesUploadAfterSync(t *testing.T) {
	api, scope := projectTestAPI(t)
	home := mustEditorCatSourceFile(t, scope, "home.json")
	cart := mustEditorCatSourceFile(t, scope, "cart.json")
	homeKey := mustEditorCatKey(t, scope, home, "home", "Home")
	cartKey := mustEditorCatKey(t, scope, cart, "cart", "Cart")
	paths := func() []string {
		paths := []string{}
		for _, file := range mustSourceChanges(t, api, scope, "").Files {
			paths = append(paths, file.SourcePath)
		}
		return paths
	}

	runID := mustContentSyncRun(t, scope, "succeeded", sourceChangesTime)
	mustStoreChange(t, scope, home, "home.json", homeKey, runID, sourceChangesTime.Add(time.Minute))
	require.Equal(t, []string{"home.json"}, paths())

	// A later upload takes over from the sync, and one that changes nothing empties the list.
	mustStoreChange(t, scope, cart, "cart.json", cartKey, "batch-1", sourceChangesTime.Add(time.Hour))
	require.Equal(t, []string{"cart.json"}, paths())
	mustSourceVersion(t, scope, cart, "cart.json", "batch-2", sourceChangesTime.Add(2*time.Hour))
	require.Empty(t, paths())

	// What a failed run stored joins the upload before it.
	failed := mustContentSyncRun(t, scope, "failed", sourceChangesTime.Add(3*time.Hour))
	mustStoreChange(t, scope, home, "home.json", homeKey, failed, sourceChangesTime.Add(3*time.Hour+time.Minute))
	require.Equal(t, []string{"home.json"}, paths())

	// The retry skips that file, as it is stored, so the failed run's changes count with its own.
	retry := mustContentSyncRun(t, scope, "succeeded", sourceChangesTime.Add(4*time.Hour))
	mustStoreChange(t, scope, cart, "cart.json", cartKey, retry, sourceChangesTime.Add(4*time.Hour+time.Minute))
	require.Equal(t, []string{"cart.json", "home.json"}, paths())

	// The next sync that changes nothing leaves nothing to show.
	mustContentSyncRun(t, scope, "succeeded", sourceChangesTime.Add(5*time.Hour))
	require.Empty(t, paths())
}

// Each sync of a project shows what its own last run changed.
func TestSourceChangesOfSeveralSyncs(t *testing.T) {
	api, scope := projectTestAPI(t)
	home := mustEditorCatSourceFile(t, scope, "app/home.json")
	guide := mustEditorCatSourceFile(t, scope, "docs/guide.json")
	homeKey := mustEditorCatKey(t, scope, home, "home", "Home")
	guideKey := mustEditorCatKey(t, scope, guide, "guide", "Guide")
	paths := func() []string {
		paths := []string{}
		for _, file := range mustSourceChanges(t, api, scope, "").Files {
			paths = append(paths, file.SourcePath)
		}
		return paths
	}

	app := mustContentSyncRunOf(t, scope, "app", "succeeded", sourceChangesTime)
	mustStoreChange(t, scope, home, "app/home.json", homeKey, app, sourceChangesTime.Add(time.Minute))
	docs := mustContentSyncRunOf(t, scope, "docs", "succeeded", sourceChangesTime.Add(time.Hour))
	mustStoreChange(t, scope, guide, "docs/guide.json", guideKey, docs, sourceChangesTime.Add(time.Hour+time.Minute))
	require.ElementsMatch(t, []string{"app/home.json", "docs/guide.json"}, paths())

	// A run that brings nothing in clears its own files only.
	mustContentSyncRunOf(t, scope, "docs", "succeeded", sourceChangesTime.Add(2*time.Hour))
	require.Equal(t, []string{"app/home.json"}, paths())
	mustContentSyncRunOf(t, scope, "app", "succeeded", sourceChangesTime.Add(3*time.Hour))
	require.Empty(t, paths())
}

func TestSourceChangesUploadWithoutBatch(t *testing.T) {
	api, scope := projectTestAPI(t)
	keys := map[string]string{}
	files := map[string]string{}
	for _, name := range []string{"a.json", "b.json", "c.json", "old.json"} {
		files[name] = mustEditorCatSourceFile(t, scope, name)
		keys[name] = mustEditorCatKey(t, scope, files[name], name, "Text")
	}
	paths := func() []string {
		paths := []string{}
		for _, file := range mustSourceChanges(t, api, scope, "").Files {
			paths = append(paths, file.SourcePath)
		}
		return paths
	}
	upload := func(name, batch string, after time.Duration) {
		mustStoreChange(t, scope, files[name], name, keys[name], batch, sourceChangesTime.Add(after))
	}

	// The CLI sends one file at a time. The whole push may take longer than a minute.
	upload("old.json", "", 0)
	upload("a.json", "", 10*time.Minute)
	upload("b.json", "", 10*time.Minute+50*time.Second)
	upload("c.json", "", 11*time.Minute+40*time.Second)
	require.Equal(t, []string{"a.json", "b.json", "c.json"}, paths())

	// A sync in between ends the push, and an upload with a batch id stands on its own.
	mustContentSyncRun(t, scope, "succeeded", sourceChangesTime.Add(12*time.Minute))
	require.Empty(t, paths())
	upload("a.json", "", 30*time.Minute)
	upload("b.json", "batch-1", 30*time.Minute+10*time.Second)
	require.Equal(t, []string{"b.json"}, paths())

	// A later push that changes nothing empties the list.
	mustSourceVersion(t, scope, files["c.json"], "c.json", "", sourceChangesTime.Add(40*time.Minute))
	require.Empty(t, paths())
}

func TestSourceChangesOnBranch(t *testing.T) {
	api, scope := projectTestAPI(t)
	// Syncs write to the default branch, so a run says nothing about another branch.
	mustContentSyncRun(t, scope, "succeeded", sourceChangesTime.Add(time.Hour))
	file := mustEditorCatSourceFileOnBranch(t, scope, "home.json", "feature")
	version := mustSourceVersion(t, scope, file, "home.json", "", sourceChangesTime)
	key := mustEditorCatBranchKey(t, scope, file, "feature", "title", "Home")
	mustChangeString(t, scope, key, version, sourceChangesTime.Add(time.Second))

	changes := mustSourceChanges(t, api, scope, "?branch=feature")
	require.Equal(t, 1, changes.NewStrings)
	require.Zero(t, mustSourceChanges(t, api, scope, "").Strings)
}

func TestSourceChangesRequiresNativeProject(t *testing.T) {
	api, scope := projectTestAPI(t)
	_, err := scope.Pool.Exec(t.Context(), `update projects set source = 'external_tms' where id = $1`, scope.ProjectID)
	require.NoError(t, err)
	rec := projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+"/source-changes"))
	require.Equal(t, http.StatusNotFound, rec.Code, rec.Body.String())
	rec = projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+"/source-changes?branch="+strings.Repeat("b", 300)))
	require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
}

func TestEditorCatQueueChangedSinceSync(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	file := mustEditorCatSourceFile(t, scope, "a.json")
	version := mustSourceVersion(t, scope, file, "a.json", "", sourceChangesTime)
	mustEditorCatKey(t, scope, file, "same", "Same")
	mustChangeString(t, scope, mustEditorCatKey(t, scope, file, "changed", "Changed"), version, sourceChangesTime)

	rec := editorCatRequestScope(api, scope, http.MethodGet,
		editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=a.json&targetLocale=fr&queueFilter=changed_since_sync"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Len(t, body.ContentEditorQueue.Segments, 1)
	require.Equal(t, "changed", body.ContentEditorQueue.Segments[0].Key)
}
