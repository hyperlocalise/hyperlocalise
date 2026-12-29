package main

import (
	"context"
	"encoding/json"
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
		if got := (editorCatActor{Role: role}).WritesOnlyThroughTasks(); got != want {
			t.Errorf("%s: writesOnlyThroughTasks() = %v, want %v", role, got, want)
		}
	}
}

func TestTranslatorTaskKeysLeaveOtherRolesAlone(t *testing.T) {
	// No database: a role whose writes are not held to tasks never asks.
	actor := editorCatActor{Role: "reviewer", OrganizationID: "org", UserID: "user"}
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
	actor := editorCatActor{Role: "translator", OrganizationID: "org", UserID: "user"}
	err := requireTranslatorTaskKeys(context.Background(), nil, actor, "project", "fr-FR", []string{"image:app.png"})
	var failure *editorCatError
	if !errors.As(err, &failure) || failure.Status != 403 || failure.Code != "outside_assigned_task" {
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

func TestEditorCatQueueMarksStringsOutsideTheTranslatorsTasks(t *testing.T) {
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
	outsideTask := func(locale string) map[string]bool {
		rec := editorCatRequestScope(api, scope, http.MethodGet,
			editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=a.json&targetLocale="+locale), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			ContentEditorQueue struct {
				Segments []struct {
					ExternalStringID string `json:"externalStringId"`
					OutsideTask      *bool  `json:"outsideTask"`
				} `json:"segments"`
			} `json:"contentEditorQueue"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		got := map[string]bool{}
		for _, segment := range body.ContentEditorQueue.Segments {
			got[segment.ExternalStringID] = segment.OutsideTask != nil && *segment.OutsideTask
		}
		return got
	}

	require.Equal(t, map[string]bool{inTask: false, outside: true}, outsideTask("fr-FR"))
	// The task is in French only: in German every string is outside it.
	require.Equal(t, map[string]bool{inTask: true, outside: true}, outsideTask("de-DE"))

	// Once the task is done, its strings are outside too.
	_, err = scope.Pool.Exec(t.Context(), `update jobs set status = 'succeeded' where id = $1`, task)
	require.NoError(t, err)
	require.Equal(t, map[string]bool{inTask: true, outside: true}, outsideTask("fr-FR"))
}

func TestIsEditorCatStringSegment(t *testing.T) {
	kind := func(value string) *string { return &value }
	for _, tc := range []struct {
		kind *string
		want bool
	}{
		{nil, true},
		{kind("text"), true},
		{kind("image_url"), true},
		{kind("video_url"), true},
		{kind("image_file"), false},
		{kind("video_file"), false},
		{kind("office_file"), false},
		{kind("document"), false},
	} {
		name := "nil"
		if tc.kind != nil {
			name = *tc.kind
		}
		if got := isEditorCatStringSegment(editorCatSegment{ContentKind: tc.kind}); got != tc.want {
			t.Errorf("%s: isEditorCatStringSegment() = %v, want %v", name, got, tc.want)
		}
	}
}

func TestEditorCatQueueMarksNothingOutsideTasksForManagers(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	file := mustEditorCatSourceFile(t, scope, "a.json")
	mustEditorCatKey(t, scope, file, "hello", "Hello")
	rec := editorCatRequestScope(api, scope, http.MethodGet,
		editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=a.json&targetLocale=fr-FR"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.NotContains(t, rec.Body.String(), "outsideTask")
}

func TestEditorCatQueueSaysWhoLockedAString(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	file := mustEditorCatSourceFile(t, scope, "a.json")
	byPerson := mustEditorCatKey(t, scope, file, "by.person", "Cart")
	byImport := mustEditorCatKey(t, scope, file, "by.import", "Checkout")
	open := mustEditorCatKey(t, scope, file, "open", "Pay")
	_, err := scope.Pool.Exec(t.Context(), `update users set first_name = 'Mai', last_name = 'Tran' where id = $1`, scope.UserID)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `
        insert into project_cat_segment_locks (organization_id, project_id, target_locale, external_string_id, locked_by_user_id)
        values ($1, $2, 'fr-FR', $3, $5), ($1, $2, 'fr-FR', $4, null)`,
		scope.OrganizationID, scope.ProjectID, byPerson, byImport, scope.UserID)
	require.NoError(t, err)

	rec := editorCatRequestScope(api, scope, http.MethodGet,
		editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=a.json&targetLocale=fr-FR"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	segments := map[string]editorCatSegment{}
	for _, segment := range body.ContentEditorQueue.Segments {
		segments[segment.ExternalStringID] = segment
	}
	require.True(t, *segments[byPerson].IsLocked)
	require.Equal(t, "Mai Tran", segments[byPerson].LockedBy.Name)
	require.NotEmpty(t, segments[byPerson].LockedBy.At)
	require.True(t, *segments[byImport].IsLocked)
	require.Nil(t, segments[byImport].LockedBy)
	require.Nil(t, segments[open].IsLocked)
	require.Nil(t, segments[open].LockedBy)
}

func TestEditorCatImageStringsFollowTheTaskRule(t *testing.T) {
	for role, want := range map[string]int{"translator": http.StatusForbidden, "developer": http.StatusOK, "reviewer": http.StatusOK} {
		t.Run(role, func(t *testing.T) {
			api, scope := editorCatTestAPI(t, role)
			provider := &stubIrisProvider{}
			api.ai = &irisGenerationAPI{provider: provider, meter: &stubIrisMeter{features: true, tokens: true}}
			api.objects = visualContextObjectRegistry(t)
			file := mustEditorCatSourceFile(t, scope, "a.json")
			inTask := mustEditorCatKey(t, scope, file, "in.task", "https://cdn.example/in.png")
			editorCatGiveTask(t, scope, "fr")
			outside := mustEditorCatKey(t, scope, file, "outside", "https://cdn.example/out.png")
			images := editorCatPathFor(scope, "/files/detail/cat/images/")
			upload := func(keyID, locale string) *httptest.ResponseRecorder {
				return editorCatMultipartScope(t, api, scope, http.MethodPost, images+"upload",
					map[string]string{"sourcePath": "a.json", "targetLocale": locale, "externalStringId": keyID},
					map[string][]byte{"file": mustVisualContextPNG(t, 4, 4)}, map[string]string{"file": "a.png"})
			}

			rec := upload(inTask, "fr")
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			for _, rec := range []*httptest.ResponseRecorder{upload(outside, "fr"), upload(inTask, "de")} {
				require.Equal(t, want, rec.Code, rec.Body.String())
				if want != http.StatusOK {
					require.Contains(t, rec.Body.String(), "outside_assigned_task")
				}
			}
			if want != http.StatusOK {
				rec := editorCatRequestScope(api, scope, http.MethodPost, images+"regenerate",
					`{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"`+outside+`"}`)
				requireEditorCatError(t, rec, http.StatusForbidden, "outside_assigned_task")
				require.Zero(t, provider.calls)
			}
		})
	}
}
