package main

import (
	"encoding/json"
	"net/http"
	"testing"

	pb "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/stretchr/testify/require"
)

type staleDetails struct {
	Error   string `json:"error"`
	Details struct {
		ExternalStringID string `json:"externalStringId"`
		Text             string `json:"text"`
		Status           string `json:"status"`
		ChangedByName    string `json:"changedByName"`
		ChangedCopies    int    `json:"changedCopies"`
		Copies           int    `json:"copies"`
		SourceText       string `json:"sourceText"`
	} `json:"details"`
}

func (c clash) refused(t *testing.T, fields string) staleDetails {
	t.Helper()
	recorder := c.save(fields)
	require.Equal(t, http.StatusConflict, recorder.Code, recorder.Body)
	var body staleDetails
	require.NoError(t, json.Unmarshal(recorder.Body.Bytes(), &body))
	return body
}

func (c clash) nameActor(t *testing.T) {
	t.Helper()
	_, err := c.scope.Pool.Exec(t.Context(), `update users set first_name='Ada', last_name='Lovelace' where id=$1`, c.scope.UserID)
	require.NoError(t, err)
}

func TestSaveSaysWhoseTextItLostTo(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	c := newClash(t, api, scope, mustEditorCatSourceFile(t, scope, "a.json"), "Hello")
	c.nameActor(t)
	require.Equal(t, http.StatusOK, c.save(`"text":"Bonjour","approve":true,"baseVersion":0`).Code)
	refused := c.refused(t, `"text":"Salut","baseVersion":0`)
	require.Equal(t, "stale_base", refused.Error)
	require.Equal(t, []any{c.keyID, "Bonjour", "approved", "Ada Lovelace", 1, 1}, []any{
		refused.Details.ExternalStringID, refused.Details.Text, refused.Details.Status,
		refused.Details.ChangedByName, refused.Details.ChangedCopies, refused.Details.Copies,
	})
}

// Text typed for the old source must not be saved or approved as a translation of the new one.
func TestSaveIsRefusedWhenItsSourceChanged(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	c := newClash(t, api, scope, mustEditorCatSourceFile(t, scope, "a.json"), "Save 20%")
	setSource := func(text string) {
		_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set source_text=$2 where id=$1`, c.keyID, text)
		require.NoError(t, err)
	}
	setSource("Save 30%")
	for _, translated := range []bool{false, true} {
		base := "0"
		if translated {
			// Marking the translation outdated moves its version, which is not why this is refused.
			require.Equal(t, http.StatusOK, c.save(`"text":"30 % de remise"`).Code)
			base = translationVersion(t, scope, c.keyID)
			_, err := scope.Pool.Exec(t.Context(), `update project_translations set source_outdated=true where translation_key_id=$1`, c.keyID)
			require.NoError(t, err)
		}
		refused := c.refused(t, `"text":"20 % de remise","approve":true,"baseSourceText":"Save 20%","baseVersion":`+base)
		require.Equal(t, "source_changed", refused.Error)
		require.Equal(t, "Save 30%", refused.Details.SourceText)
	}
	status := func(source string) *json.RawMessage {
		recorder := c.send(http.MethodPatch, "/translations/status", `,"externalStringId":"`+c.keyID+`","status":"approved","baseSourceText":"`+source+`"`)
		body := json.RawMessage(recorder.Body.Bytes())
		if recorder.Code == http.StatusOK {
			return nil
		}
		return &body
	}
	require.Contains(t, string(*status("Save 20%")), "source_changed")
	require.Equal(t, clashState{Text: "30 % de remise", Status: "draft", Revisions: []string{"30 % de remise"}}, c.state(t))

	// Surrounding whitespace is not a change.
	setSource("Save 30% ")
	require.Nil(t, status("Save 30%"))
	require.Equal(t, http.StatusOK, c.save(`"text":"30 %","baseSourceText":"Save 30%","baseVersion":`+translationVersion(t, scope, c.keyID)).Code)
}

func TestGroupSaveIsRefusedOverUnseenCopies(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	first := newClash(t, api, scope, mustEditorCatSourceFile(t, scope, "a.json"), "Hello")
	first.nameActor(t)
	second, third := first, first
	fileB := mustEditorCatSourceFile(t, scope, "b.json")
	second.keyID = mustEditorCatKey(t, scope, fileB, "copy-1", "Hello")
	third.keyID = mustEditorCatKey(t, scope, fileB, "copy-2", "Hello")
	group := func(texts, base string) string {
		return `,"baseVersion":` + base + `,"group":{"sourcePath":"*","baseTexts":` + texts + `}`
	}
	saveCopy := func(c clash, text string) {
		t.Helper()
		recorder := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"),
			`{"sourcePath":"b.json","targetLocale":"fr","externalStringId":"`+c.keyID+`","text":"`+text+`","approve":true}`)
		require.Equal(t, http.StatusOK, recorder.Code, recorder.Body)
	}
	texts := func() []string { return []string{first.state(t).Text, second.state(t).Text, third.state(t).Text} }

	require.Equal(t, http.StatusOK, first.save(`"text":"Salut"`+group(`[]`, "0")).Code)
	seen := translationVersion(t, scope, first.keyID)
	saveCopy(second, "Bonjour")
	saveCopy(third, "Bonjour")

	refused := first.refused(t, `"text":"Allô"`+group(`["Salut"]`, seen))
	require.Equal(t, "stale_base", refused.Error)
	require.Contains(t, []string{second.keyID, third.keyID}, refused.Details.ExternalStringID)
	require.Equal(t, []any{"Bonjour", "approved", "Ada Lovelace", 2, 3}, []any{
		refused.Details.Text, refused.Details.Status, refused.Details.ChangedByName, refused.Details.ChangedCopies, refused.Details.Copies,
	})
	require.Equal(t, []string{"Salut", "Bonjour", "Bonjour"}, texts(), "no copy is written")

	// Taking their text, or keeping one's own after seeing theirs, goes through.
	require.Equal(t, http.StatusOK, first.save(`"text":"Bonjour"`+group(`["Salut"]`, seen)).Code)
	require.Equal(t, []string{"approved", "approved"}, []string{second.state(t).Status, third.state(t).Status})
	seen = translationVersion(t, scope, first.keyID)
	require.Equal(t, http.StatusOK, first.save(`"text":"Allô"`+group(`["Bonjour"]`, seen)).Code)
	require.Equal(t, []string{"Allô", "Allô", "Allô"}, texts())

	// The row the person saved from is held to its version, and older clients still replace all.
	require.Equal(t, 3, first.refused(t, `"text":"Coucou"`+group(`["Bonjour"]`, seen)).Details.ChangedCopies)
	require.Equal(t, http.StatusOK, first.save(`"text":"Coucou","group":{"sourcePath":"*"}`).Code)
	require.Equal(t, []string{"Coucou", "Coucou", "Coucou"}, texts())
}

func TestHarmoniaRefusesWhatThePersonDidNotSee(t *testing.T) {
	f := newTaskFixture(t, "admin")
	_, err := f.scope.Pool.Exec(t.Context(), `update users set first_name='Ada', last_name='Lovelace' where id=$1`, f.scope.UserID)
	require.NoError(t, err)
	var fileID string
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select repository_source_file_id::text from project_translation_keys where id=$1`, f.otherKey).Scan(&fileID))
	copyID := mustEditorCatKey(t, f.scope, fileID, "greeting-copy", "Hello")
	require.NotNil(t, f.pushMutations(t, "admin", syncSave(copyID, "Bonjour", 1, 0)).Results[0].GetApplied())

	group := syncSave(f.keyID, "Salut", 2, 0)
	group.GetSaveTranslation().Group = &pb.SaveGroup{SourcePath: "*", Base: &pb.SaveGroupBase{}}
	rejected := f.pushMutations(t, "admin", group).Results[0].GetRejected()
	require.Equal(t, pb.RejectReason_REJECT_REASON_CONFLICT, rejected.GetReason())
	require.Equal(t, []any{"Bonjour", copyID, "Ada Lovelace", int32(1), int32(2)}, []any{
		rejected.GetCurrent().GetTranslation().GetText(), rejected.GetCurrent().GetTranslation().GetKeyId(),
		rejected.GetChangedByName(), rejected.GetChangedCopies(), rejected.GetCopies(),
	})

	old := "Hi"
	save, status := syncSave(f.keyID, "Salut", 3, 0), syncStatus(copyID, pb.TranslationStatus_TRANSLATION_STATUS_APPROVED, 4, 1)
	save.GetSaveTranslation().BaseSourceText = &old
	status.GetSetTranslationStatus().BaseSourceText = &old
	for _, result := range f.pushMutations(t, "admin", save, status).Results {
		require.Equal(t, pb.RejectReason_REJECT_REASON_SOURCE_CHANGED, result.GetRejected().GetReason(), result.String())
	}
}
