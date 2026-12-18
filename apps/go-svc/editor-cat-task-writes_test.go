package main

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestWritesOnlyThroughTasksIsForTranslators(t *testing.T) {
	for role, want := range map[string]bool{
		"translator":           true,
		"reviewer":             false,
		"developer":            false,
		"localization_manager": false,
		"admin":                false,
	} {
		if got := (editorCatActor{role: role}).writesOnlyThroughTasks(); got != want {
			t.Errorf("%s: writesOnlyThroughTasks() = %v, want %v", role, got, want)
		}
	}
}

func TestTranslatorTaskKeysLeaveOtherRolesAlone(t *testing.T) {
	// No database: a role whose writes are not held to tasks never asks.
	actor := editorCatActor{role: "reviewer", organizationID: "org", userID: "user"}
	keys := []string{"5b8f8c35-6a40-4d0f-9e43-0f5c1c4c2c11", "a6c7b1a2-2f6b-4a67-a9c3-8d1b6d2e4f00"}
	if err := requireTranslatorTaskKeys(context.Background(), nil, actor, "project", "fr-FR", keys); err != nil {
		t.Fatalf("requireTranslatorTaskKeys: %v", err)
	}
	kept, err := holdTranslatorSaveToTasks(context.Background(), nil, actor, "project", "fr-FR", keys[0], keys)
	if err != nil {
		t.Fatalf("holdTranslatorSaveToTasks: %v", err)
	}
	if len(kept) != len(keys) {
		t.Fatalf("kept %v, want every key", kept)
	}
}

func TestTranslatorTaskKeysRefuseKeysThatAreNotStrings(t *testing.T) {
	// A file-backed segment id is no string of a task: nothing to ask, and it is refused.
	actor := editorCatActor{role: "translator", organizationID: "org", userID: "user"}
	err := requireTranslatorTaskKeys(context.Background(), nil, actor, "project", "fr-FR", []string{"image:app.png"})
	var failure *editorCatError
	if !errors.As(err, &failure) || failure.status != 403 || failure.code != "outside_assigned_task" {
		t.Fatalf("err = %v, want 403 outside_assigned_task", err)
	}
}

func TestEditorCatTranslatorSavesOnlyToTheirOpenTasks(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	file := mustEditorCatSourceFile(t, scope, "a.json")
	inTask := mustEditorCatKey(t, scope, file, "in.task", "Cart")
	outside := mustEditorCatKey(t, scope, file, "outside", "Checkout")
	task := mustProjectJob(t, scope, projectJobSeed{
		kind: "proofread", status: "waiting_for_review", jobType: "keys",
		inputPayload: `{"targetLocales":["fr-FR"]}`, ownerUserID: &scope.UserID,
	})
	_, err := scope.Pool.Exec(t.Context(), `insert into translation_job_keys (job_id, translation_key_id) values ($1, $2)`, task, inTask)
	require.NoError(t, err)
	save := func(keyID, locale string) *httptest.ResponseRecorder {
		return editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"),
			`{"sourcePath":"a.json","targetLocale":"`+locale+`","externalStringId":"`+keyID+`","text":"Panier"}`)
	}

	rec := save(inTask, "fr_fr")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())

	for name, tc := range map[string]struct{ keyID, locale string }{
		"a string outside the task":  {outside, "fr-FR"},
		"the task's string in de-DE": {inTask, "de-DE"},
	} {
		rec := save(tc.keyID, tc.locale)
		require.Equal(t, http.StatusForbidden, rec.Code, name)
		require.Contains(t, rec.Body.String(), "outside_assigned_task", name)
	}

	// Once the task is done, its strings are closed to the translator.
	_, err = scope.Pool.Exec(t.Context(), `update jobs set status = 'succeeded' where id = $1`, task)
	require.NoError(t, err)
	rec = save(inTask, "fr-FR")
	require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
}

func TestEditorCatManagersEditOutsideTasks(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	file := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, file, "hello", "Hello")
	editorCatSave(t, api, scope, keyID, "Bonjour")
}
