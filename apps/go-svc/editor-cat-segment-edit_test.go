package main

import (
	"encoding/json"
	"net/http"
	"strconv"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentedit"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

const segmentEditTestPath = "brochure.docx"

// mustSegmentEditParagraphs is a Word file with one key per paragraph, in order.
func mustSegmentEditParagraphs(t *testing.T, scope *testenv.Scope, sourcePath string, texts ...string) (string, []string) {
	t.Helper()
	fileID := mustEditorCatSourceFile(t, scope, sourcePath)
	ids := make([]string, len(texts))
	for index, text := range texts {
		ids[index] = mustEditorCatKey(t, scope, fileID, "word/document.xml#"+strconv.Itoa(index+1), text)
		_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set position=$2 where id=$1`, ids[index], index+1)
		require.NoError(t, err)
	}
	return fileID, ids
}

func segmentEditBody(keyID string, offset *int, confirm bool) string {
	body := map[string]any{"sourcePath": segmentEditTestPath, "externalStringId": keyID, "confirmDiscard": confirm}
	if offset != nil {
		body["offset"] = *offset
	}
	out, _ := json.Marshal(body)
	return string(out)
}

func postSegmentEdit(api *editorCatAPI, scope *testenv.Scope, action, keyID string, offset *int, confirm bool) (int, map[string]any) {
	path := editorCatPathFor(scope, "/files/detail/cat/segments/"+keyID+"/"+action)
	rec := editorCatRequestScope(api, scope, http.MethodPost, path, segmentEditBody(keyID, offset, confirm))
	var body map[string]any
	_ = json.Unmarshal(rec.Body.Bytes(), &body)
	return rec.Code, body
}

type segmentEditTestKey struct {
	Key, SourceText string
	Position        int
}

func segmentEditKeys(t *testing.T, scope *testenv.Scope, fileID string) []segmentEditTestKey {
	t.Helper()
	rows, err := scope.Pool.Query(t.Context(), `
        select key, source_text, coalesce(position, 0) from project_translation_keys
        where repository_source_file_id=$1 order by position, key`, fileID)
	require.NoError(t, err)
	defer rows.Close()
	var out []segmentEditTestKey
	for rows.Next() {
		var row segmentEditTestKey
		require.NoError(t, rows.Scan(&row.Key, &row.SourceText, &row.Position))
		out = append(out, row)
	}
	require.NoError(t, rows.Err())
	return out
}

func segmentEditSaved(t *testing.T, scope *testenv.Scope, fileID string) []savedSegmentEdit {
	t.Helper()
	var raw []byte
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select segment_edits from repository_source_files where id=$1`, fileID).Scan(&raw))
	var edits []savedSegmentEdit
	require.NoError(t, json.Unmarshal(raw, &edits))
	return edits
}

func segmentEditKeyID(t *testing.T, scope *testenv.Scope, fileID, key string) string {
	t.Helper()
	var id string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select id from project_translation_keys where repository_source_file_id=$1 and key=$2`, fileID, key).Scan(&id))
	return id
}

func intPtr(value int) *int { return &value }

func TestEditorCatSplitSegmentThenJoinItBack(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID, ids := mustSegmentEditParagraphs(t, scope, segmentEditTestPath, "Title", "First sentence. Second sentence.", "Last")

	status, body := postSegmentEdit(api, scope, "split", ids[1], intPtr(len("First sentence. ")), false)
	require.Equal(t, http.StatusOK, status, body)
	require.Len(t, body["segments"], 2)
	require.Equal(t, []segmentEditTestKey{
		{"word/document.xml#1", "Title", 1},
		{"word/document.xml#2#srx.0", "First sentence. ", 2},
		{"word/document.xml#2#srx.1", "Second sentence.", 3},
		{"word/document.xml#3", "Last", 4},
	}, segmentEditKeys(t, scope, fileID))
	require.Equal(t, []savedSegmentEdit{{Kind: "split", Key: "word/document.xml#2", Parts: []string{"First sentence. ", "Second sentence."}}},
		segmentEditSaved(t, scope, fileID))

	// Splitting a sentence again moves the sentences after it up one.
	first := segmentEditKeyID(t, scope, fileID, "word/document.xml#2#srx.0")
	status, body = postSegmentEdit(api, scope, "split", first, intPtr(len("First ")), false)
	require.Equal(t, http.StatusOK, status, body)
	require.Equal(t, []string{"First ", "sentence. ", "Second sentence."}, segmentEditSaved(t, scope, fileID)[0].Parts)
	require.Equal(t, "word/document.xml#2#srx.2", segmentEditKeys(t, scope, fileID)[3].Key)

	// Joining the sentences back leaves the paragraph whole.
	for range 2 {
		status, body = postSegmentEdit(api, scope, "join-next", segmentEditKeyID(t, scope, fileID, "word/document.xml#2#srx.0"), nil, false)
		require.Equal(t, http.StatusOK, status, body)
	}
	require.Equal(t, []segmentEditTestKey{
		{"word/document.xml#1", "Title", 1},
		{"word/document.xml#2", "First sentence. Second sentence.", 2},
		{"word/document.xml#3", "Last", 3},
	}, segmentEditKeys(t, scope, fileID))
	require.Equal(t, []savedSegmentEdit{{Kind: "split", Key: "word/document.xml#2", Parts: []string{"First sentence. Second sentence."}}},
		segmentEditSaved(t, scope, fileID))
}

// Imported segments keep the text they were imported with. A split or join must carry it along,
// or the kept segment reads as edited here and the next split or join is refused.
func TestEditorCatSplitThenJoinAnImportedSegment(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID, ids := mustSegmentEditParagraphs(t, scope, segmentEditTestPath, "First sentence. Second sentence.", "Last")
	_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set imported_source_text=source_text where repository_source_file_id=$1`, fileID)
	require.NoError(t, err)

	status, body := postSegmentEdit(api, scope, "split", ids[0], intPtr(len("First sentence. ")), false)
	require.Equal(t, http.StatusOK, status, body)
	status, body = postSegmentEdit(api, scope, "join-next", segmentEditKeyID(t, scope, fileID, "word/document.xml#1#srx.0"), nil, false)
	require.Equal(t, http.StatusOK, status, body)
	require.Equal(t, []segmentEditTestKey{
		{"word/document.xml#1", "First sentence. Second sentence.", 1},
		{"word/document.xml#2", "Last", 2},
	}, segmentEditKeys(t, scope, fileID))

	// The joined paragraph splits again.
	status, body = postSegmentEdit(api, scope, "split", segmentEditKeyID(t, scope, fileID, "word/document.xml#1"), intPtr(len("First sentence. ")), false)
	require.Equal(t, http.StatusOK, status, body)
}

func TestEditorCatJoinParagraphsThenSplitAtTheJoinPoint(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID, ids := mustSegmentEditParagraphs(t, scope, segmentEditTestPath, "The quick brown fox", "jumps over", "the lazy dog.")

	for range 2 {
		status, body := postSegmentEdit(api, scope, "join-next", segmentEditKeyID(t, scope, fileID, segmentEditKeys(t, scope, fileID)[0].Key), nil, false)
		require.Equal(t, http.StatusOK, status, body)
	}
	keys := []string{"word/document.xml#1", "word/document.xml#2", "word/document.xml#3"}
	texts := []string{"The quick brown fox", "jumps over", "the lazy dog."}
	require.Equal(t, []segmentEditTestKey{{segmentedit.JoinKey(keys), segmentedit.JoinText(texts), 1}}, segmentEditKeys(t, scope, fileID))
	require.Equal(t, []savedSegmentEdit{{Kind: "join", Keys: keys, Texts: texts}}, segmentEditSaved(t, scope, fileID))
	joinedID := segmentEditKeyID(t, scope, fileID, segmentedit.JoinKey(keys))
	var tags []byte
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select inline_tags from project_translation_keys where id=$1`, joinedID).Scan(&tags))
	require.JSONEq(t, `{"HLJNPH_0_1":"¶","HLJNPH_0_2":"¶"}`, string(tags))

	// A joined segment splits only at a join point.
	status, body := postSegmentEdit(api, scope, "split", joinedID, intPtr(4), false)
	require.Equal(t, http.StatusConflict, status, body)
	require.Equal(t, "split_inside_joined_segment", body["error"])

	// Right after the second marker: the last paragraph comes apart, the first two stay joined.
	joined := segmentedit.JoinText(texts)
	afterSecond := segmentedit.JoinMarkerSpans(joined)[1][1]
	status, body = postSegmentEdit(api, scope, "split", joinedID, intPtr(afterSecond), false)
	require.Equal(t, http.StatusOK, status, body)
	require.Equal(t, []segmentEditTestKey{
		{segmentedit.JoinKey(keys[:2]), segmentedit.JoinText(texts[:2]), 1},
		{"word/document.xml#3", "the lazy dog.", 2},
	}, segmentEditKeys(t, scope, fileID))
	require.Equal(t, []savedSegmentEdit{{Kind: "join", Keys: keys[:2], Texts: texts[:2]}}, segmentEditSaved(t, scope, fileID))
	_ = ids
}

func TestEditorCatJoinPreservesIDsTranslationsCommentsAndHistory(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	fileID, ids := mustSegmentEditParagraphs(t, scope, segmentEditTestPath, "The quick brown fox", "jumps over the lazy dog.")
	// fr: only next is translated (approved -> needs_review + source_outdated)
	mustEditorCatTranslation(t, scope, ids[1], "fr", "saute par-dessus le chien.", "approved")
	// de: only current is translated (draft -> stays draft + source_outdated)
	mustEditorCatTranslation(t, scope, ids[0], "de", "Der schnelle braune Fuchs", "draft")
	// es: both translated and approved -> stays approved, not outdated
	mustEditorCatTranslation(t, scope, ids[0], "es", "El zorro marrón", "approved")
	mustEditorCatTranslation(t, scope, ids[1], "es", "salta sobre el perro.", "approved")
	// it: both translated with mixed statuses (approved + draft -> draft)
	mustEditorCatTranslation(t, scope, ids[0], "it", "La volpe marrone", "approved")
	mustEditorCatTranslation(t, scope, ids[1], "it", "salta sul cane.", "draft")

	mustEditorCatComment(t, scope, ids[0], "fr", "comment", "open", "Comment on first")
	mustEditorCatComment(t, scope, ids[1], "fr", "comment", "open", "Comment on second")

	status, body := postSegmentEdit(api, scope, "join-next", ids[0], nil, false)
	require.Equal(t, http.StatusOK, status, body)
	require.Equal(t, []any{ids[1]}, body["removedExternalStringIds"])
	segments := body["segments"].([]any)
	require.Len(t, segments, 1)
	require.Equal(t, ids[0], segments[0].(map[string]any)["externalStringId"], "leading segment keeps its ID")
	require.Len(t, segmentEditKeys(t, scope, fileID), 1)

	type trState struct {
		text           string
		status         string
		sourceOutdated bool
		revCount       int
	}
	loadTr := func(keyID, locale string) trState {
		var s trState
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `
            select t.text, t.status::text, t.source_outdated,
                (select count(*)::int from project_translation_revisions r where r.translation_id=t.id)
            from project_translations t
            where t.translation_key_id=$1 and t.target_locale=$2`, keyID, locale).Scan(&s.text, &s.status, &s.sourceOutdated, &s.revCount))
		return s
	}

	m1 := segmentedit.JoinMarker(1)
	fr := loadTr(ids[0], "fr")
	require.Equal(t, m1+"saute par-dessus le chien.", fr.text)
	require.Equal(t, "needs_review", fr.status)
	require.True(t, fr.sourceOutdated)
	require.Equal(t, 2, fr.revCount, "baseline + join revision")

	de := loadTr(ids[0], "de")
	require.Equal(t, "Der schnelle braune Fuchs"+m1, de.text)
	require.Equal(t, "draft", de.status)
	require.True(t, de.sourceOutdated)
	require.Equal(t, 2, de.revCount)

	es := loadTr(ids[0], "es")
	require.Equal(t, "El zorro marrón"+m1+"salta sobre el perro.", es.text)
	require.Equal(t, "approved", es.status)
	require.False(t, es.sourceOutdated)
	require.Equal(t, 3, es.revCount, "left baseline + right baseline + join revision")

	it := loadTr(ids[0], "it")
	require.Equal(t, "La volpe marrone"+m1+"salta sul cane.", it.text)
	require.Equal(t, "draft", it.status)
	require.False(t, it.sourceOutdated)
	require.Equal(t, 3, it.revCount)

	var comments []string
	rows, err := scope.Pool.Query(t.Context(), `
        select text from project_translation_comments
        where translation_key_id=$1 order by text`, ids[0])
	require.NoError(t, err)
	defer rows.Close()
	for rows.Next() {
		var bodyText string
		require.NoError(t, rows.Scan(&bodyText))
		comments = append(comments, bodyText)
	}
	require.Equal(t, []string{"Comment on first", "Comment on second"}, comments)
}

func TestEditorCatSplitPreservesIDsTranslationsCommentsAndHistory(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	_, ids := mustSegmentEditParagraphs(t, scope, segmentEditTestPath, "First sentence. Second sentence.")
	mustEditorCatTranslation(t, scope, ids[0], "fr", "Première phrase. Deuxième phrase.", "approved")
	mustEditorCatTranslation(t, scope, ids[0], "de", "Erster Satz. Zweiter Satz.", "draft")
	mustEditorCatComment(t, scope, ids[0], "fr", "comment", "open", "Keep this comment")

	status, body := postSegmentEdit(api, scope, "split", ids[0], intPtr(len("First sentence. ")), false)
	require.Equal(t, http.StatusOK, status, body)
	require.Empty(t, body["removedExternalStringIds"])
	segments := body["segments"].([]any)
	require.Len(t, segments, 2)
	firstID := segments[0].(map[string]any)["externalStringId"].(string)
	secondID := segments[1].(map[string]any)["externalStringId"].(string)
	require.Equal(t, ids[0], firstID, "first split part keeps original ID")
	require.NotEqual(t, ids[0], secondID)

	var frText, frStatus string
	var frOutdated bool
	var frRevs int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
        select t.text, t.status::text, t.source_outdated,
            (select count(*)::int from project_translation_revisions r where r.translation_id=t.id)
        from project_translations t where t.translation_key_id=$1 and t.target_locale='fr'`, firstID).Scan(&frText, &frStatus, &frOutdated, &frRevs))
	require.Equal(t, "Première phrase. Deuxième phrase.", frText)
	require.Equal(t, "needs_review", frStatus)
	require.True(t, frOutdated)
	require.Equal(t, 2, frRevs, "approved baseline + split downgrade revision")

	var deText, deStatus string
	var deOutdated bool
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
        select text, status::text, source_outdated
        from project_translations where translation_key_id=$1 and target_locale='de'`, firstID).Scan(&deText, &deStatus, &deOutdated))
	require.Equal(t, "Erster Satz. Zweiter Satz.", deText)
	require.Equal(t, "draft", deStatus)
	require.True(t, deOutdated)

	var secondTrCount int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
        select count(*)::int from project_translations where translation_key_id=$1`, secondID).Scan(&secondTrCount))
	require.Zero(t, secondTrCount)

	var commentCount int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
        select count(*)::int from project_translation_comments where translation_key_id=$1`, firstID).Scan(&commentCount))
	require.Equal(t, 1, commentCount)

	// Joining the SRX spans back concatenates translations without join markers and keeps ID.
	mustEditorCatTranslation(t, scope, secondID, "de", " Zweiter Teil.", "draft")
	mustEditorCatComment(t, scope, secondID, "de", "comment", "open", "Second part comment")
	_, err := scope.Pool.Exec(t.Context(), `
        insert into project_translation_alternatives (organization_id, project_id, translation_key_id, target_locale, text)
        values ($1, $2, $3, 'de', 'Zweiter Abschnitt.')`, scope.OrganizationID, scope.ProjectID, secondID)
	require.NoError(t, err)
	status, body = postSegmentEdit(api, scope, "join-next", firstID, nil, false)
	require.Equal(t, http.StatusOK, status, body)
	require.Equal(t, []any{secondID}, body["removedExternalStringIds"])
	require.Equal(t, firstID, body["segments"].([]any)[0].(map[string]any)["externalStringId"])

	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
        select text from project_translations where translation_key_id=$1 and target_locale='de'`, firstID).Scan(&deText))
	require.Equal(t, "Erster Satz. Zweiter Satz. Zweiter Teil.", deText)
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
        select count(*)::int from project_translation_comments where translation_key_id=$1`, firstID).Scan(&commentCount))
	require.Equal(t, 2, commentCount)
	var alternative string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
        select text from project_translation_alternatives where translation_key_id=$1 and target_locale='de'`, firstID).Scan(&alternative))
	require.Equal(t, "Zweiter Abschnitt.", alternative)
}

func TestEditorCatUnjoinSplitsTranslationsAtJoinMarkerAndShiftsMarkers(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	_, ids := mustSegmentEditParagraphs(t, scope, segmentEditTestPath, "One", "Two", "Three")
	mustEditorCatTranslation(t, scope, ids[0], "fr", "Un", "approved")
	mustEditorCatTranslation(t, scope, ids[1], "fr", "Deux", "approved")
	mustEditorCatTranslation(t, scope, ids[2], "fr", "Trois", "approved")

	// Join 1+2, then join (1+2)+3.
	status, body := postSegmentEdit(api, scope, "join-next", ids[0], nil, false)
	require.Equal(t, http.StatusOK, status, body)
	status, body = postSegmentEdit(api, scope, "join-next", ids[0], nil, false)
	require.Equal(t, http.StatusOK, status, body)

	// Also add a German translation missing the join markers to test fallback.
	mustEditorCatTranslation(t, scope, ids[0], "de", "Eins Zwei Drei", "approved")

	// Split right after the first marker: "One" on left, "Two¶Three" on right (with marker re-indexed to 1).
	joinedSource := segmentedit.JoinText([]string{"One", "Two", "Three"})
	afterFirst := segmentedit.JoinMarkerSpans(joinedSource)[0][1]
	status, body = postSegmentEdit(api, scope, "split", ids[0], intPtr(afterFirst), false)
	require.Equal(t, http.StatusOK, status, body)
	segments := body["segments"].([]any)
	require.Len(t, segments, 2)
	leftID := segments[0].(map[string]any)["externalStringId"].(string)
	rightID := segments[1].(map[string]any)["externalStringId"].(string)
	require.Equal(t, ids[0], leftID)

	var frLeft, frRight, frRightStatus string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select text from project_translations where translation_key_id=$1 and target_locale='fr'`, leftID).Scan(&frLeft))
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select text, status::text from project_translations where translation_key_id=$1 and target_locale='fr'`, rightID).Scan(&frRight, &frRightStatus))
	require.Equal(t, "Un", frLeft)
	require.Equal(t, "Deux"+segmentedit.JoinMarker(1)+"Trois", frRight)
	require.Equal(t, "approved", frRightStatus)

	// Fallback locale (missing markers): kept full translation on left, marked outdated, right empty.
	var deLeft, deStatus string
	var deOutdated bool
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select text, status::text, source_outdated from project_translations where translation_key_id=$1 and target_locale='de'`, leftID).Scan(&deLeft, &deStatus, &deOutdated))
	require.Equal(t, "Eins Zwei Drei", deLeft)
	require.Equal(t, "needs_review", deStatus)
	require.True(t, deOutdated)
	var deRightCount int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*)::int from project_translations where translation_key_id=$1 and target_locale='de'`, rightID).Scan(&deRightCount))
	require.Zero(t, deRightCount)
}

func TestEditorCatSegmentEditRefusals(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")

	jsonFile := mustEditorCatSourceFile(t, scope, "a.json")
	jsonKey := mustEditorCatKey(t, scope, jsonFile, "hello", "Hello there")
	path := editorCatPathFor(scope, "/files/detail/cat/segments/"+jsonKey+"/split")
	rec := editorCatRequestScope(api, scope, http.MethodPost, path, `{"sourcePath":"a.json","externalStringId":"`+jsonKey+`","offset":5}`)
	require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"segment_edit_unsupported"`)

	fileID, ids := mustSegmentEditParagraphs(t, scope, segmentEditTestPath, "One \x1eHLOXPH_6F30_1\x1fbold\x1eHLOXPH_6330_2\x1f", "Two")
	for name, offset := range map[string]int{
		"inside a placeholder": len("One \x1eHLOX"),
		"at the start":         0,
		"past the end":         100,
	} {
		status, body := postSegmentEdit(api, scope, "split", ids[0], intPtr(offset), false)
		require.Equal(t, http.StatusBadRequest, status, name)
		require.Equal(t, "invalid_split_offset", body["error"], name)
	}

	status, body := postSegmentEdit(api, scope, "join-next", ids[1], nil, false)
	require.Equal(t, http.StatusConflict, status, body)
	require.Equal(t, "segment_edit_no_next", body["error"])

	_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set imported_source_text='Zwei' where id=$1`, ids[1])
	require.NoError(t, err)
	status, body = postSegmentEdit(api, scope, "join-next", ids[0], nil, false)
	require.Equal(t, http.StatusConflict, status, body)
	require.Equal(t, "segment_source_edited", body["error"])
	require.Len(t, segmentEditKeys(t, scope, fileID), 2)
}

func TestEditorCatSegmentEditNeedsEditOnEveryLocale(t *testing.T) {
	api, scope := editorCatTestAPI(t, "member")
	_, ids := mustSegmentEditParagraphs(t, scope, segmentEditTestPath, "One two", "Three")
	status, body := postSegmentEdit(api, scope, "join-next", ids[0], nil, false)
	require.Equal(t, http.StatusForbidden, status, body)
}

func TestUTF16OffsetToByte(t *testing.T) {
	text := "a🎉b" // the emoji is two UTF-16 units and four bytes
	for offset, want := range map[int]int{0: 0, 1: 1, 3: 5, 4: 6} {
		got, ok := utf16OffsetToByte(text, offset)
		require.True(t, ok, offset)
		require.Equal(t, want, got, offset)
	}
	for _, offset := range []int{2, 5, -1} {
		_, ok := utf16OffsetToByte(text, offset)
		require.False(t, ok, offset)
	}
}

func TestEditorCatDownloadSkipsSegmentsTheFileDropped(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID, ids := mustSegmentEditParagraphs(t, scope, segmentEditTestPath, "New sentence.")
	mustEditorCatTranslation(t, scope, ids[0], "fr-FR", "Nouvelle phrase.", "approved")
	var parts []string
	for key, text := range map[string][2]string{
		"word/document.xml#1#srx.0": {"Old ", "Vieille "},
		"word/document.xml#1#srx.1": {"sentence.", "phrase."},
	} {
		id := mustEditorCatKey(t, scope, fileID, key, text[0])
		mustEditorCatTranslation(t, scope, id, "fr-FR", text[1], "approved")
		parts = append(parts, id)
	}
	load := func() string {
		values, _, err := api.loadEditorCatReadyTranslationValues(t.Context(), scope.OrganizationID, scope.ProjectID, fileID, "fr-FR")
		require.NoError(t, err)
		return values["word/document.xml#1"]
	}
	require.Equal(t, "Vieille phrase.", load())

	// An upload whose paragraph changed hides the parts of its old split.
	_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set is_hidden=true, hidden_by_sync_at=now() where id = any($1::uuid[])`, parts)
	require.NoError(t, err)
	require.Equal(t, "Nouvelle phrase.", load())
}

// mustHiddenBySync is a key an earlier upload had and the latest one dropped.
func mustHiddenBySync(t *testing.T, scope *testenv.Scope, fileID, key, text string) {
	t.Helper()
	id := mustEditorCatKey(t, scope, fileID, key, text)
	_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set is_hidden=true, hidden_by_sync_at=now() where id=$1`, id)
	require.NoError(t, err)
}

func TestEditorCatSplitParagraphAnUploadHadSplit(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID, ids := mustSegmentEditParagraphs(t, scope, segmentEditTestPath, "First sentence. Second sentence.")
	// An upload with sentence segmentation, then one without it, left the old sentences hidden.
	mustHiddenBySync(t, scope, fileID, "word/document.xml#1#srx.0", "First sentence. ")
	mustHiddenBySync(t, scope, fileID, "word/document.xml#1#srx.1", "Second sentence.")

	status, body := postSegmentEdit(api, scope, "split", ids[0], intPtr(len("First sentence. ")), false)
	require.Equal(t, http.StatusOK, status, body)
	require.Equal(t, []segmentEditTestKey{
		{"word/document.xml#1#srx.0", "First sentence. ", 1},
		{"word/document.xml#1#srx.1", "Second sentence.", 2},
	}, segmentEditKeys(t, scope, fileID))

	// Joining them back finds the paragraph's key free as well.
	status, body = postSegmentEdit(api, scope, "join-next", segmentEditKeyID(t, scope, fileID, "word/document.xml#1#srx.0"), nil, false)
	require.Equal(t, http.StatusOK, status, body)
	require.Equal(t, []segmentEditTestKey{{"word/document.xml#1", "First sentence. Second sentence.", 1}}, segmentEditKeys(t, scope, fileID))
}

func TestEditorCatSegmentEditIgnoresSentencesAnUploadDropped(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, segmentEditTestPath)
	for index, text := range []string{"One. ", "Two three."} {
		id := mustEditorCatKey(t, scope, fileID, "word/document.xml#1#srx."+strconv.Itoa(index), text)
		_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set position=$2 where id=$1`, id, index+1)
		require.NoError(t, err)
	}
	// The paragraph had three sentences before the latest upload.
	mustHiddenBySync(t, scope, fileID, "word/document.xml#1#srx.2", "Four.")

	second := segmentEditKeyID(t, scope, fileID, "word/document.xml#1#srx.1")
	status, body := postSegmentEdit(api, scope, "split", second, intPtr(len("Two ")), false)
	require.Equal(t, http.StatusOK, status, body)
	require.Equal(t, []segmentEditTestKey{
		{"word/document.xml#1#srx.0", "One. ", 1},
		{"word/document.xml#1#srx.1", "Two ", 2},
		{"word/document.xml#1#srx.2", "three.", 3},
	}, segmentEditKeys(t, scope, fileID))
	require.Equal(t, []string{"One. ", "Two ", "three."}, segmentEditSaved(t, scope, fileID)[0].Parts)

	status, body = postSegmentEdit(api, scope, "join-next", segmentEditKeyID(t, scope, fileID, "word/document.xml#1#srx.0"), nil, false)
	require.Equal(t, http.StatusOK, status, body)
	require.Equal(t, []string{"One. Two ", "three."}, segmentEditSaved(t, scope, fileID)[0].Parts)
}

func TestJoinSentenceTranslations(t *testing.T) {
	cases := []struct {
		name                                       string
		leftSource, rightSource, left, right, want string
	}{
		{"right source leads with space", "Hello.", " World.", "Bonjour.", "Monde.", "Bonjour. Monde."},
		{"left source trails a space", "Hello. ", "World.", "Bonjour.", "Monde.", "Bonjour. Monde."},
		{"left translation keeps the space", "Hello. ", "World.", "Bonjour. ", "Monde.", "Bonjour. Monde."},
		{"right translation keeps the space", "Hello.", " World.", "Bonjour.", " Monde.", "Bonjour. Monde."},
		{"no space in source", "你好。", "世界。", "Hello.", "World.", "Hello.World."},
		{"left translation empty", "Hello.", " World.", "", "Monde.", "Monde."},
		{"right translation empty", "Hello.", " World.", "Bonjour.", "", "Bonjour."},
		{"source gap is kept as is", "Hello.\n", "World.", "Bonjour.", "Monde.", "Bonjour.\nMonde."},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			require.Equal(t, tc.want, joinSentenceTranslations(tc.leftSource, tc.rightSource, tc.left, tc.right))
		})
	}
}

func TestEditorCatJoinSentencesKeepsTheSpaceBetweenTranslations(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	fileID, ids := mustSegmentEditParagraphs(t, scope, segmentEditTestPath, "Hello. World.")

	status, body := postSegmentEdit(api, scope, "split", ids[0], intPtr(len("Hello.")), false)
	require.Equal(t, http.StatusOK, status, body)
	rightID := segmentEditKeyID(t, scope, fileID, "word/document.xml#1#srx.1")
	require.Equal(t, " World.", segmentEditKeys(t, scope, fileID)[1].SourceText)
	mustEditorCatTranslation(t, scope, ids[0], "fr", "Bonjour.", "approved")
	mustEditorCatTranslation(t, scope, rightID, "fr", "Monde.", "approved")

	status, body = postSegmentEdit(api, scope, "join-next", ids[0], nil, false)
	require.Equal(t, http.StatusOK, status, body)
	require.Equal(t, []segmentEditTestKey{{"word/document.xml#1", "Hello. World.", 1}}, segmentEditKeys(t, scope, fileID))

	var text, trStatus string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
        select text, status::text from project_translations
        where translation_key_id=$1 and target_locale='fr'`, ids[0]).Scan(&text, &trStatus))
	require.Equal(t, "Bonjour. Monde.", text)
	require.Equal(t, "approved", trStatus)
}
