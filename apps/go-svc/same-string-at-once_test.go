package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"sync"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// clashRounds is how often each pair of requests runs, so that each one is first in some rounds.
const clashRounds = 12

// clash is one string that two people have open at the same version.
type clash struct {
	api           *editorCatAPI
	scope         *testenv.Scope
	keyID, source string
}

type clashState struct {
	Text, Status string
	Revisions    []string
}

func newClash(t *testing.T, api *editorCatAPI, scope *testenv.Scope, fileID, source string) clash {
	t.Helper()
	return clash{api: api, scope: scope, keyID: mustEditorCatKey(t, scope, fileID, "key."+source, source), source: source}
}

func (c clash) send(method, path, fields string) *httptest.ResponseRecorder {
	return editorCatRequestScope(c.api, c.scope, method, editorCatPathFor(c.scope, "/files/detail/cat"+path),
		`{"sourcePath":"a.json","targetLocale":"fr"`+fields+`}`)
}

func (c clash) save(fields string) *httptest.ResponseRecorder {
	return c.send(http.MethodPost, "/translations", `,"externalStringId":"`+c.keyID+`",`+fields)
}

// state is what the string has now: at most one translation, and its history from the oldest.
func (c clash) state(t *testing.T) clashState {
	t.Helper()
	var state clashState
	require.NoError(t, c.scope.Pool.QueryRow(t.Context(), `
		select t.text, t.status, array(
			select r.text from project_translation_revisions r
			where r.translation_key_id = t.translation_key_id and r.target_locale = t.target_locale
			order by r.created_at, r.id)
		from project_translations t where t.translation_key_id = $1 and t.target_locale = 'fr'`, c.keyID).
		Scan(&state.Text, &state.Status, &state.Revisions))
	return state
}

// atOnce sends both requests at the same time and returns the answers.
func atOnce(first, second func() *httptest.ResponseRecorder) (a, b *httptest.ResponseRecorder) {
	var group sync.WaitGroup
	group.Go(func() { a = first() })
	group.Go(func() { b = second() })
	group.Wait()
	return a, b
}

// requireOneWins checks that one request saved and the other was told that the string changed.
func requireOneWins(t *testing.T, a, b *httptest.ResponseRecorder) (firstWon bool) {
	t.Helper()
	require.ElementsMatch(t, []int{http.StatusOK, http.StatusConflict}, []int{a.Code, b.Code}, "%s\n%s", a.Body, b.Body)
	return a.Code == http.StatusOK
}

func clashSource(round int) string {
	return "Text " + string(rune('A'+round))
}

func TestFirstSavesOfAStringAtOnceKeepOne(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	for round := range clashRounds {
		c := newClash(t, api, scope, fileID, clashSource(round))
		a, b := atOnce(
			func() *httptest.ResponseRecorder { return c.save(`"text":"Ada","baseVersion":0`) },
			func() *httptest.ResponseRecorder { return c.save(`"text":"Grace","baseVersion":0`) },
		)
		want := "Grace"
		if requireOneWins(t, a, b) {
			want = "Ada"
		}
		require.Equal(t, clashState{Text: want, Status: c.state(t).Status, Revisions: []string{want}}, c.state(t))
	}
}

// One person restores an earlier text while another saves a new one.
func TestSaveAndRestoreAtOnceKeepOne(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	for round := range clashRounds {
		c := newClash(t, api, scope, fileID, clashSource(round))
		editorCatSave(t, api, scope, c.keyID, "Un")
		editorCatSave(t, api, scope, c.keyID, "Deux")
		history := editorCatRevisions(t, api, scope, c.keyID)
		require.Len(t, history, 2)
		version := translationVersion(t, scope, c.keyID)
		save, restore := atOnce(
			func() *httptest.ResponseRecorder { return c.save(`"text":"Trois","baseVersion":` + version) },
			func() *httptest.ResponseRecorder {
				return c.send(http.MethodPost, "/segments/"+c.keyID+"/revisions/"+history[1].ID+"/restore",
					`,"expectedCurrentRevisionId":"`+history[0].ID+`"`)
			},
		)
		want := "Un"
		if requireOneWins(t, save, restore) {
			want = "Trois"
		}
		state := c.state(t)
		require.Equal(t, want, state.Text)
		require.Equal(t, []string{"Un", "Deux", want}, state.Revisions)
	}
}

// One person approves a string while another saves a new text. The memory must never hold a text
// that nobody approved.
func TestSaveAndApproveAtOnce(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	_, err := scope.Pool.Exec(t.Context(), `update projects set source_locale='en' where id=$1`, scope.ProjectID)
	require.NoError(t, err)
	memoryID := seedApprovalMemory(t, scope, "Project TM", "active", 0, true)
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	for round := range clashRounds {
		c := newClash(t, api, scope, fileID, clashSource(round))
		editorCatSave(t, api, scope, c.keyID, "Un")
		version := translationVersion(t, scope, c.keyID)
		save, approve := atOnce(
			func() *httptest.ResponseRecorder { return c.save(`"text":"Deux","baseVersion":` + version) },
			func() *httptest.ResponseRecorder {
				return c.send(http.MethodPatch, "/translations/status", `,"externalStringId":"`+c.keyID+`","status":"approved"`)
			},
		)
		require.Equal(t, http.StatusOK, approve.Code, approve.Body)
		state := c.state(t)
		approved := ""
		for _, unit := range approvalMemoryUnits(t, scope, memoryID) {
			if unit.sourceText == c.source {
				approved = unit.targetText
			}
		}
		if save.Code == http.StatusConflict {
			require.Equal(t, "Un", state.Text)
			require.Equal(t, "approved", state.Status)
			require.Equal(t, "Un", approved)
			continue
		}
		require.Equal(t, http.StatusOK, save.Code, save.Body)
		require.Equal(t, "Deux", state.Text)
		if state.Status == "approved" {
			require.Equal(t, "Deux", approved)
		} else {
			require.Equal(t, "Un", approved)
		}
	}
}

// One person saves a text to every identical string while another saves one of them. A save to a
// group has no base version, so it goes through, and the other person's text stays in the history.
func TestGroupSaveAndSaveAtOnceLoseNoText(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	fileA := mustEditorCatSourceFile(t, scope, "a.json")
	fileB := mustEditorCatSourceFile(t, scope, "b.json")
	for round := range clashRounds {
		c := newClash(t, api, scope, fileA, clashSource(round))
		twin := clash{api: api, scope: scope, keyID: mustEditorCatKey(t, scope, fileB, "twin."+c.source, c.source)}
		editorCatSave(t, api, scope, c.keyID, "Un")
		version := translationVersion(t, scope, c.keyID)
		save, group := atOnce(
			func() *httptest.ResponseRecorder { return c.save(`"text":"Deux","baseVersion":` + version) },
			func() *httptest.ResponseRecorder {
				return c.save(`"text":"Tous","group":{"sourcePath":"*","sourcePaths":["a.json","b.json"]}`)
			},
		)
		require.Equal(t, http.StatusOK, group.Code, group.Body)
		want := []string{"Un", "Tous"}
		if save.Code == http.StatusOK {
			want = []string{"Un", "Deux", "Tous"}
		} else {
			require.Equal(t, http.StatusConflict, save.Code, save.Body)
		}
		state := c.state(t)
		require.Equal(t, "Tous", state.Text)
		require.Equal(t, want, state.Revisions)
		require.Equal(t, "Tous", twin.state(t).Text)
	}
}

// One person undoes a save to a group while another saves one of its strings. The undo leaves
// alone what changed since.
func TestUndoAndSaveAtOnceKeepOne(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	fileA := mustEditorCatSourceFile(t, scope, "a.json")
	fileB := mustEditorCatSourceFile(t, scope, "b.json")
	for round := range clashRounds {
		c := newClash(t, api, scope, fileA, clashSource(round))
		mustEditorCatKey(t, scope, fileB, "twin."+c.source, c.source)
		editorCatSave(t, api, scope, c.keyID, "Un")
		rec := c.save(`"text":"Tous","group":{"sourcePath":"*","sourcePaths":["a.json","b.json"]}`)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body)
		var operationID string
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `
			select operation_id from project_translation_revisions where translation_key_id = $1 and operation_id is not null`,
			c.keyID).Scan(&operationID))
		version := translationVersion(t, scope, c.keyID)
		save, undo := atOnce(
			func() *httptest.ResponseRecorder { return c.save(`"text":"Deux","baseVersion":` + version) },
			func() *httptest.ResponseRecorder {
				return c.send(http.MethodPost, "/operations/"+url.PathEscape(operationID)+"/undo", "")
			},
		)
		require.Equal(t, http.StatusOK, undo.Code, undo.Body)
		var undone struct {
			SkippedChangedCount int `json:"skippedChangedCount"`
		}
		require.NoError(t, json.Unmarshal(undo.Body.Bytes(), &undone))
		if save.Code == http.StatusOK {
			require.Equal(t, 1, undone.SkippedChangedCount)
			require.Equal(t, "Deux", c.state(t).Text)
		} else {
			require.Equal(t, http.StatusConflict, save.Code, save.Body)
			require.Zero(t, undone.SkippedChangedCount)
			require.Equal(t, "Un", c.state(t).Text)
		}
	}
}

// One person replaces a word in many strings while another saves one of them. The replace works
// on the text it finds after the save, or the save is told that the string changed.
func TestReplaceAndSaveAtOnceLoseNoText(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	for round := range clashRounds {
		c := newClash(t, api, scope, fileID, clashSource(round))
		editorCatSave(t, api, scope, c.keyID, "Le panier")
		version := translationVersion(t, scope, c.keyID)
		save, replace := atOnce(
			func() *httptest.ResponseRecorder {
				return c.save(`"text":"Votre panier est vide","baseVersion":` + version)
			},
			func() *httptest.ResponseRecorder {
				return c.send(http.MethodPost, "/replace", `,"find":"panier","replace":"chariot","externalStringIds":["`+c.keyID+`"]`)
			},
		)
		require.Equal(t, http.StatusOK, replace.Code, replace.Body)
		state := c.state(t)
		if save.Code == http.StatusOK {
			require.Contains(t, state.Revisions, "Votre panier est vide")
			require.Equal(t, "Votre chariot est vide", state.Text)
		} else {
			require.Equal(t, http.StatusConflict, save.Code, save.Body)
			require.Equal(t, "Le chariot", state.Text)
		}
	}
}

func translationVersion(t *testing.T, scope *testenv.Scope, keyID string) string {
	t.Helper()
	var version string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
		select version::text from project_translations where translation_key_id = $1 and target_locale = 'fr'`, keyID).Scan(&version))
	return version
}
