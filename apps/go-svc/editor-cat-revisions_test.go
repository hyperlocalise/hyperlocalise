package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strconv"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/testenv"
	"github.com/stretchr/testify/require"
)

type editorCatRevisionsResponse struct {
	Revisions  []editorCatRevisionView `json:"revisions"`
	NextCursor *string                 `json:"nextCursor"`
}

func editorCatSave(t *testing.T, api *editorCatAPI, scope *testenv.Scope, keyID, text string) {
	t.Helper()
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"),
		`{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"`+keyID+`","text":"`+text+`"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
}

func editorCatRevisions(t *testing.T, api *editorCatAPI, scope *testenv.Scope, keyID string) []editorCatRevisionView {
	t.Helper()
	rec := editorCatRequestScope(api, scope, http.MethodGet,
		editorCatPathFor(scope, "/files/detail/cat/segments/"+keyID+"/revisions?sourcePath=a.json&targetLocale=fr"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body editorCatRevisionsResponse
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	return body.Revisions
}

func TestFilterEditorCatActivityEventTypes(t *testing.T) {
	allowed := []string{"string_segment_translation_updated", "string_segment_approved", "string_segment_locked"}

	selected, err := filterEditorCatActivityEventTypes(allowed, nil)
	require.NoError(t, err)
	require.Equal(t, allowed, selected)

	selected, err = filterEditorCatActivityEventTypes(allowed, []string{"string_segment_locked,string_segment_approved", "string_segment_locked"})
	require.NoError(t, err)
	require.Equal(t, []string{"string_segment_approved", "string_segment_locked"}, selected)

	_, err = filterEditorCatActivityEventTypes(allowed, []string{"member_invited"})
	require.Error(t, err)
}

func TestEditorCatSaveRecordsRevisionsWithBaseline(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	mustEditorCatTranslation(t, scope, keyID, "fr", "Salut", "draft")

	editorCatGiveTask(t, scope, "fr")
	editorCatSave(t, api, scope, keyID, "Bonjour")
	editorCatSave(t, api, scope, keyID, "Bonjour")

	revisions := editorCatRevisions(t, api, scope, keyID)
	require.Len(t, revisions, 2, "an unchanged save records nothing")
	require.Equal(t, "Bonjour", revisions[0].Text)
	require.True(t, revisions[0].IsCurrent)
	require.Equal(t, "user", revisions[0].Actor.Kind)
	require.Equal(t, "Ada Lovelace", revisions[0].Actor.DisplayName)
	require.Equal(t, "Salut", revisions[1].Text, "the pre-history text is kept as a baseline")
	require.False(t, revisions[1].IsCurrent)

	// The unchanged second save still logs an activity event, without a revisionId, so pick the
	// event that carries one: two rows and no order would make the result depend on the planner.
	var revisionIDs []string
	rows, err := scope.Pool.Query(t.Context(), `select payload->>'revisionId' from organization_activity_events where target_id=$1 and event_type='string_segment_translation_updated' and payload ? 'revisionId'`, keyID)
	require.NoError(t, err)
	for rows.Next() {
		var id string
		require.NoError(t, rows.Scan(&id))
		revisionIDs = append(revisionIDs, id)
	}
	require.NoError(t, rows.Err())
	require.Equal(t, []string{revisions[0].ID}, revisionIDs)
}

func TestEditorCatRestoreRevision(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	editorCatGiveTask(t, scope, "fr")
	editorCatSave(t, api, scope, keyID, "Bonjour")
	editorCatSave(t, api, scope, keyID, "Salut")
	revisions := editorCatRevisions(t, api, scope, keyID)
	require.Len(t, revisions, 2)
	current, original := revisions[0], revisions[1]

	restorePath := editorCatPathFor(scope, "/files/detail/cat/segments/"+keyID+"/revisions/"+original.ID+"/restore")
	stale := editorCatRequestScope(api, scope, http.MethodPost, restorePath,
		`{"sourcePath":"a.json","targetLocale":"fr","expectedCurrentRevisionId":"`+original.ID+`"}`)
	require.Equal(t, http.StatusConflict, stale.Code, stale.Body.String())

	rec := editorCatRequestScope(api, scope, http.MethodPost, restorePath,
		`{"sourcePath":"a.json","targetLocale":"fr","expectedCurrentRevisionId":"`+current.ID+`"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Translation editorCatTranslation `json:"translation"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, "Bonjour", body.Translation.Text)

	revisions = editorCatRevisions(t, api, scope, keyID)
	require.Len(t, revisions, 3)
	require.Equal(t, "Bonjour", revisions[0].Text)
	require.NotNil(t, revisions[0].RestoredFromRevisionID)
	require.Equal(t, original.ID, *revisions[0].RestoredFromRevisionID)

	var restoredFrom string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select payload->>'restoredFromRevisionId' from organization_activity_events where target_id=$1 and payload ? 'restoredFromRevisionId'`, keyID).Scan(&restoredFrom))
	require.Equal(t, original.ID, restoredFrom)
}

func TestEditorCatRestoreRevisionRejectsLockedSegment(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	editorCatGiveTask(t, scope, "fr")
	editorCatSave(t, api, scope, keyID, "Bonjour")
	editorCatSave(t, api, scope, keyID, "Salut")
	revisions := editorCatRevisions(t, api, scope, keyID)
	require.Len(t, revisions, 2)
	_, err := scope.Pool.Exec(t.Context(), `insert into project_cat_segment_locks(organization_id,project_id,target_locale,external_string_id,locked_by_user_id) values($1,$2,'fr',$3,$4)`, scope.OrganizationID, scope.ProjectID, keyID, scope.UserID)
	require.NoError(t, err)

	rec := editorCatRequestScope(api, scope, http.MethodPost,
		editorCatPathFor(scope, "/files/detail/cat/segments/"+keyID+"/revisions/"+revisions[1].ID+"/restore"),
		`{"sourcePath":"a.json","targetLocale":"fr"}`)
	require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "cat_segment_locked")
}

func TestEditorCatBaselineOfJobTranslationHasNoOperation(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	translationID := mustEditorCatTranslation(t, scope, keyID, "fr", "Salut", "needs_review")
	_, err := scope.Pool.Exec(t.Context(), `update project_translations set provenance='translation_job' where id=$1`, translationID)
	require.NoError(t, err)

	editorCatGiveTask(t, scope, "fr")
	editorCatSave(t, api, scope, keyID, "Bonjour")

	var baselineOperations int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(operation_id) from project_translation_revisions where translation_id=$1 and text='Salut'`, translationID).Scan(&baselineOperations))
	require.Zero(t, baselineOperations, "a baseline belongs to no operation, so undo can return to it")
}

func TestEditorCatRestoreRevisionRequiresEditor(t *testing.T) {
	api, scope := editorCatTestAPI(t, "member")
	rec := editorCatRequestScope(api, scope, http.MethodPost,
		editorCatPathFor(scope, "/files/detail/cat/segments/"+testEditorCatKeyID+"/revisions/"+testEditorCatKeyID+"/restore"),
		`{"sourcePath":"a.json","targetLocale":"fr"}`)
	require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
}

func TestEditorCatUndoGroupedSave(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileA := mustEditorCatSourceFile(t, scope, "a.json")
	fileB := mustEditorCatSourceFile(t, scope, "b.json")
	first := mustEditorCatKey(t, scope, fileA, "member.a", "Member")
	second := mustEditorCatKey(t, scope, fileB, "member.b", "Member")
	mustEditorCatTranslation(t, scope, first, "fr", "Adhérent", "draft")

	body := `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"` + first + `","text":"Membre","group":{"sourcePath":"*","sourcePaths":["a.json","b.json"]}}`
	editorCatGiveTask(t, scope, "fr")
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"), body)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())

	var operationID string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select distinct operation_id from project_translation_revisions where project_id=$1 and operation_id is not null`, scope.ProjectID).Scan(&operationID))

	rec = editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/operations/"+url.PathEscape(operationID)+"/undo"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var undo struct {
		RestoredCount       int `json:"restoredCount"`
		SkippedChangedCount int `json:"skippedChangedCount"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &undo))
	require.Equal(t, 2, undo.RestoredCount)
	require.Zero(t, undo.SkippedChangedCount)

	text := func(keyID string) string {
		var value string
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select text from project_translations where translation_key_id=$1 and target_locale='fr'`, keyID).Scan(&value))
		return value
	}
	require.Equal(t, "Adhérent", text(first), "an existing translation returns to its earlier text")
	require.Equal(t, "", text(second), "a translation the operation created becomes untranslated")

	rec = editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/operations/"+url.PathEscape(operationID)+"/undo"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &undo))
	require.Zero(t, undo.RestoredCount)
	require.Equal(t, 2, undo.SkippedChangedCount, "a second undo leaves strings changed since the operation")
}

func TestEditorCatSaveReturnsDatabaseVersion(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	editorCatGiveTask(t, scope, "fr")

	save := func(text string) editorCatTranslation {
		t.Helper()
		rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"),
			`{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"`+keyID+`","text":"`+text+`"}`)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			Translation editorCatTranslation `json:"translation"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		require.NotNil(t, body.Translation.Version)
		require.NotNil(t, body.Translation.Revision)
		require.Equal(t, strconv.FormatInt(*body.Translation.Version, 10), *body.Translation.Revision,
			"revision mirrors version until clients move")
		return body.Translation
	}

	created := save("Bonjour")
	require.EqualValues(t, 1, *created.Version, "an insert starts at version 1")
	updated := save("Salut")
	require.EqualValues(t, 2, *updated.Version, "every update bumps the version")

	var before, after int64
	var beforeRevision string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
        select (payload->>'beforeVersion')::bigint, (payload->>'afterVersion')::bigint, payload->>'beforeRevision'
        from organization_activity_events
        where target_id=$1 and event_type='string_segment_translation_updated' and payload ? 'beforeVersion'`, keyID,
	).Scan(&before, &after, &beforeRevision))
	require.EqualValues(t, 1, before)
	require.EqualValues(t, 2, after)
	require.Equal(t, "1", beforeRevision)
}

func TestEditorCatSaveRefusesStaleBaseVersion(t *testing.T) {
	api, scope := editorCatTestAPI(t, "reviewer")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	mustEditorCatTranslation(t, scope, keyID, "fr", "Bonjour", "draft")
	path := editorCatPathFor(scope, "/files/detail/cat/translations")
	save := func(text, base string) *httptest.ResponseRecorder {
		body := `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"` + keyID + `","text":"` + text + `","approve":true`
		if base != "" {
			body += `,"baseVersion":` + base
		}
		return editorCatRequestScope(api, scope, http.MethodPost, path, body+`}`)
	}
	read := func() (text, status string) {
		require.NoError(t, scope.Pool.QueryRow(t.Context(),
			`select text, status::text from project_translations where translation_key_id=$1 and target_locale='fr'`, keyID,
		).Scan(&text, &status))
		return text, status
	}

	// Someone saves after the reviewer loaded version 1.
	editorCatSave(t, api, scope, keyID, "Salut")

	rec := save("Bonjour", "1")
	require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "stale_base")
	text, status := read()
	require.Equal(t, "Salut", text, "the newer text is kept")
	require.Equal(t, "draft", status, "nothing is approved")

	rec = save("Bonjour", "0")
	require.Equal(t, http.StatusConflict, rec.Code, "a client that saw no translation is stale too")

	rec = save("Bonjour", "-1")
	require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())

	// Approving the text that is there is not stale, whatever version the client saw.
	rec = save("Salut", "1")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	text, status = read()
	require.Equal(t, "Salut", text)
	require.Equal(t, "approved", status)

	// Older clients send no base version and save as before.
	rec = save("Coucou", "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
}

func TestEditorCatStatusRefusesStaleBaseVersion(t *testing.T) {
	api, scope := editorCatTestAPI(t, "reviewer")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	mustEditorCatTranslation(t, scope, keyID, "fr", "Bonjour", "draft")
	path := editorCatPathFor(scope, "/files/detail/cat/translations/status")
	approve := func(base string) *httptest.ResponseRecorder {
		body := `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"` + keyID + `","status":"approved"`
		if base != "" {
			body += `,"baseVersion":` + base
		}
		return editorCatRequestScope(api, scope, http.MethodPatch, path, body+`}`)
	}
	status := func() string {
		var value string
		require.NoError(t, scope.Pool.QueryRow(t.Context(),
			`select status::text from project_translations where translation_key_id=$1 and target_locale='fr'`, keyID,
		).Scan(&value))
		return value
	}

	// Someone saves after the reviewer loaded version 1. This route sends no text, so it
	// cannot tell the reviewer saw the same words: any change is stale.
	editorCatSave(t, api, scope, keyID, "Salut")
	rec := approve("1")
	require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "stale_base")
	require.Equal(t, "draft", status(), "nothing is approved")

	require.Equal(t, http.StatusBadRequest, approve("-1").Code)

	rec = approve("2")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Equal(t, "approved", status())

	// Older clients send no base version and change the status as before.
	rec = editorCatRequestScope(api, scope, http.MethodPatch, path,
		`{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"`+keyID+`","status":"needs_review"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
}

// Writers outside go-svc (the web app, the public API) get the version bump from the database.
func TestSyncedTablesBumpVersionOnEveryChange(t *testing.T) {
	_, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	translationID := mustEditorCatTranslation(t, scope, keyID, "fr", "Salut", "draft")
	var commentID, lockID string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
        insert into project_translation_comments(organization_id, project_id, translation_key_id, target_locale, text)
        values ($1, $2, $3, 'fr', 'hi') returning id`, scope.OrganizationID, scope.ProjectID, keyID,
	).Scan(&commentID))
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
        insert into project_cat_segment_locks(organization_id, project_id, target_locale, external_string_id)
        values ($1, $2, 'fr', $3) returning id`, scope.OrganizationID, scope.ProjectID, keyID,
	).Scan(&lockID))

	for _, row := range []struct{ table, id, set string }{
		{"project_translations", translationID, "text='Bonjour'"},
		{"project_translation_keys", keyID, "source_text='Hi'"},
		{"project_translation_comments", commentID, "text='hello'"},
		{"project_cat_segment_locks", lockID, "locked_by_user_id='" + scope.UserID + "'"},
	} {
		version := func(set string) int64 {
			t.Helper()
			var v int64
			require.NoError(t, scope.Pool.QueryRow(t.Context(),
				`update `+row.table+` set `+set+` where id=$1 returning version`, row.id).Scan(&v))
			return v
		}
		require.EqualValues(t, 1, version("updated_at=updated_at"), row.table)
		// A writer cannot set the version itself: the database always takes the stored value + 1.
		require.EqualValues(t, 2, version(row.set+", version=100"), row.table)
		require.EqualValues(t, 2, version(row.set), row.table+": writing the same values is not a change")
		require.EqualValues(t, 2, version("updated_at=now()"), row.table+": updated_at alone is not a change")
		require.EqualValues(t, 2, version("version=7"), row.table+": a writer cannot move the version on its own")
	}
}

// go-svc fills source_word_count on progress reads; that cache write must not look like an edit.
func TestKeyVersionIgnoresSourceWordCount(t *testing.T) {
	_, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello world")

	var version int64
	var words *int
	require.NoError(t, scope.Pool.QueryRow(t.Context(),
		`update project_translation_keys set source_word_count=2 where id=$1 returning version, source_word_count`, keyID,
	).Scan(&version, &words))
	require.EqualValues(t, 1, version)
	require.NotNil(t, words)

	// A source edit still bumps the version, and the other trigger still clears the cached count.
	require.NoError(t, scope.Pool.QueryRow(t.Context(),
		`update project_translation_keys set source_text='Hi' where id=$1 returning version, source_word_count`, keyID,
	).Scan(&version, &words))
	require.EqualValues(t, 2, version)
	require.Nil(t, words)
}
