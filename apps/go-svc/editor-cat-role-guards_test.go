package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestEditorCatActorApproveAndManageRoles(t *testing.T) {
	for _, tc := range []struct {
		role              string
		approve, manage   bool
		reviewApproveFull bool
	}{
		{"admin", true, true, true},
		{"localization_manager", true, true, true},
		{"reviewer", true, false, true},
		{"developer", false, false, false},
		{"translator", false, false, false},
		{"member", false, false, false},
	} {
		actor := editorCatActor{Role: tc.role}
		require.Equal(t, tc.approve, actor.CanApproveLocale("fr"), tc.role)
		require.Equal(t, tc.manage, actor.CanManageSegments(), tc.role)
		require.Equal(t, tc.reviewApproveFull, actor.CanReviewApprove(), tc.role)
	}
	require.False(t, editorCatActor{Role: "admin", Vendor: true}.CanManageSegments(), "a vendor never manages strings")
	require.False(t, editorCatActor{Role: "reviewer", Vendor: true}.CanApproveLocale("fr"), "a vendor outside a task never approves")
}

func TestEditorCatTranslatorCannotApproveOrManageStrings(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	mustEditorCatTranslation(t, scope, keyID, "fr", "Bonjour", "draft")
	imageFileID := mustEditorCatSourceFile(t, scope, "hero.png")
	_, err := scope.Pool.Exec(t.Context(), `
        insert into project_image_variants (
            organization_id, project_id, repository_source_file_id, source_path, target_locale, status
        ) values ($1, $2, $3, 'hero.png', 'fr', 'draft')`,
		scope.OrganizationID, scope.ProjectID, imageFileID)
	require.NoError(t, err)
	editorCatGiveTask(t, scope, "fr")

	for _, tc := range []struct {
		name, method, path, body string
	}{
		{
			"save and approve", http.MethodPost, "/files/detail/cat/translations",
			`{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"` + keyID + `","text":"Salut","approve":true}`,
		},
		{
			"approve status", http.MethodPatch, "/files/detail/cat/translations/status",
			`{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"` + keyID + `","status":"approved"}`,
		},
		{
			"hide", http.MethodPost, "/files/detail/cat/strings/hidden",
			`{"sourcePath":"a.json","externalStringIds":["` + keyID + `"],"isHidden":true}`,
		},
		{
			"lock", http.MethodPost, "/files/detail/cat/strings/locked",
			`{"sourcePath":"a.json","targetLocale":"fr","externalStringIds":["` + keyID + `"],"isLocked":true}`,
		},
		{
			"unlock", http.MethodPost, "/files/detail/cat/strings/locked",
			`{"sourcePath":"a.json","targetLocale":"fr","externalStringIds":["` + keyID + `"],"isLocked":false}`,
		},
		{
			"max length", http.MethodPost, "/files/detail/cat/segments/" + keyID + "/max-length",
			`{"sourcePath":"a.json","externalStringId":"` + keyID + `","maxLength":80}`,
		},
		{
			"max length of several strings", http.MethodPost, "/files/detail/cat/strings/max-length",
			`{"sourcePath":"a.json","externalStringIds":["` + keyID + `"],"maxLength":80}`,
		},
		{
			"delete comments of several strings", http.MethodPost, "/files/detail/cat/strings/comments/delete",
			`{"sourcePath":"a.json","targetLocale":"fr","externalStringIds":["` + keyID + `"],"onlyResolved":false}`,
		},
		{
			"approve image", http.MethodPatch, "/files/detail/cat/images/status",
			`{"sourcePath":"hero.png","targetLocale":"fr","status":"approved"}`,
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			rec := editorCatRequestScope(api, scope, tc.method, editorCatPathFor(scope, tc.path), tc.body)
			require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
		})
	}

	var status string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select status::text from project_translations where translation_key_id=$1 and target_locale='fr'`, keyID).Scan(&status))
	require.Equal(t, "draft", status)

	t.Run("plain save still works", func(t *testing.T) {
		editorCatSave(t, api, scope, keyID, "Salut")
	})
}

func TestEditorCatQueueReportsApproveAndManageRights(t *testing.T) {
	for _, tc := range []struct {
		role    string
		approve bool
		manage  bool
	}{
		{"translator", false, false},
		{"developer", false, false},
		{"reviewer", true, false},
		{"localization_manager", true, true},
		{"admin", true, true},
	} {
		t.Run(tc.role, func(t *testing.T) {
			api, scope := editorCatTestAPI(t, tc.role)
			fileID := mustEditorCatSourceFile(t, scope, "a.json")
			mustEditorCatKey(t, scope, fileID, "hello", "Hello")
			rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=a.json&targetLocale=fr"), "")
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			var body struct {
				ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
			}
			require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
			require.True(t, body.ContentEditorQueue.CanEditTranslations)
			require.Equal(t, tc.approve, body.ContentEditorQueue.CanApproveTranslations)
			require.Equal(t, tc.manage, body.ContentEditorQueue.CanManageStrings)
		})
	}
}

func TestEditorCatRestoreNeverRevivesApproval(t *testing.T) {
	api, scope := editorCatTestAPI(t, "reviewer")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	mustEditorCatTranslation(t, scope, keyID, "fr", "Bonjour", "approved")
	editorCatSave(t, api, scope, keyID, "Salut")
	revisions := editorCatRevisions(t, api, scope, keyID)
	require.Len(t, revisions, 2)
	require.Equal(t, "approved", revisions[1].Status)

	rec := editorCatRequestScope(api, scope, http.MethodPost,
		editorCatPathFor(scope, "/files/detail/cat/segments/"+keyID+"/revisions/"+revisions[1].ID+"/restore"),
		`{"sourcePath":"a.json","targetLocale":"fr"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Translation editorCatTranslation `json:"translation"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, "Bonjour", body.Translation.Text)
	require.Equal(t, "needs_review", body.Translation.Status)

	var reviewedBy *string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select reviewed_by_user_id from project_translations where translation_key_id=$1 and target_locale='fr'`, keyID).Scan(&reviewedBy))
	require.Nil(t, reviewedBy, "the restorer is not stamped as the reviewer")
}

func TestEditorCatUndoRefusesSomeoneElsesOperation(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileA := mustEditorCatSourceFile(t, scope, "a.json")
	fileB := mustEditorCatSourceFile(t, scope, "b.json")
	first := mustEditorCatKey(t, scope, fileA, "member.a", "Member")
	mustEditorCatKey(t, scope, fileB, "member.b", "Member")
	mustEditorCatTranslation(t, scope, first, "fr", "Adhérent", "draft")

	body := `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"` + first + `","text":"Membre","group":{"sourcePath":"*","sourcePaths":["a.json","b.json"]}}`
	editorCatGiveTask(t, scope, "fr")
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"), body)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var operationID string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select distinct operation_id from project_translation_revisions where project_id=$1 and operation_id is not null`, scope.ProjectID).Scan(&operationID))
	// A translator can't save over an approved translation, so stand in for one a reviewer
	// replaced earlier: the text the operation replaced was approved.
	_, err := scope.Pool.Exec(t.Context(), `update project_translation_revisions set status='approved' where translation_key_id=$1 and operation_id is null and text='Adhérent'`, first)
	require.NoError(t, err)

	// The same operation written by a job (no person) is not the translator's to undo.
	_, err = scope.Pool.Exec(t.Context(), `update project_translation_revisions set actor_user_id=null where operation_id=$1`, operationID)
	require.NoError(t, err)
	undoPath := editorCatPathFor(scope, "/files/detail/cat/operations/"+url.PathEscape(operationID)+"/undo")
	rec = editorCatRequestScope(api, scope, http.MethodPost, undoPath, "")
	require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())

	// Their own operation is undone, but the approval it replaced comes back for review only.
	_, err = scope.Pool.Exec(t.Context(), `update project_translation_revisions set actor_user_id=$2 where operation_id=$1`, operationID, scope.UserID)
	require.NoError(t, err)
	rec = editorCatRequestScope(api, scope, http.MethodPost, undoPath, "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var text, status string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select text, status::text from project_translations where translation_key_id=$1 and target_locale='fr'`, first).Scan(&text, &status))
	require.Equal(t, "Adhérent", text)
	require.Equal(t, "needs_review", status)
}

func TestEditorCatRefusesMustFixFailures(t *testing.T) {
	api, scope := editorCatTestAPI(t, "reviewer")
	_, err := scope.Pool.Exec(t.Context(), `update projects set qa_check_policy=$2::jsonb where id=$1`,
		scope.ProjectID, `{"placeholder_mismatch":{"enabled":true,"severity":"error","dismissible":false}}`)
	require.NoError(t, err)
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello {name}")
	save := func(text string, approve bool) *httptest.ResponseRecorder {
		body := `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"` + keyID + `","text":"` + text + `"`
		if approve {
			body += `,"approve":true`
		}
		return editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"), body+`}`)
	}

	rec := save("Bonjour", true)
	require.Equal(t, http.StatusUnprocessableEntity, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "qa_must_fix_failed")
	rec = save("Bonjour", false)
	require.Equal(t, http.StatusUnprocessableEntity, rec.Code, "a draft save is held to the same rule")

	// A broken translation written before the policy cannot be approved either.
	mustEditorCatTranslation(t, scope, keyID, "fr", "Bonjour", "needs_review")
	rec = editorCatRequestScope(api, scope, http.MethodPatch, editorCatPathFor(scope, "/files/detail/cat/translations/status"),
		`{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"`+keyID+`","status":"approved"}`)
	require.Equal(t, http.StatusUnprocessableEntity, rec.Code, rec.Body.String())

	rec = save("Bonjour {name}", true)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
}

func TestEditorCatRefusesToApproveEmptyText(t *testing.T) {
	api, scope := editorCatTestAPI(t, "reviewer")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	path := editorCatPathFor(scope, "/files/detail/cat/translations")
	body := func(text string) string {
		return `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"` + keyID + `","text":"` + text + `","approve":true}`
	}

	for _, text := range []string{"", "   "} {
		rec := editorCatRequestScope(api, scope, http.MethodPost, path, body(text))
		require.Equal(t, http.StatusUnprocessableEntity, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), "cat_translation_empty")
	}
	var count int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from project_translations where translation_key_id=$1`, keyID).Scan(&count))
	require.Zero(t, count, "nothing is written for a refused approval")

	// An empty translation saved earlier cannot be approved through the status route either.
	mustEditorCatTranslation(t, scope, keyID, "fr", "", "draft")
	rec := editorCatRequestScope(api, scope, http.MethodPatch, editorCatPathFor(scope, "/files/detail/cat/translations/status"),
		`{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"`+keyID+`","status":"approved"}`)
	require.Equal(t, http.StatusUnprocessableEntity, rec.Code, rec.Body.String())
	var status string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select status::text from project_translations where translation_key_id=$1 and target_locale='fr'`, keyID).Scan(&status))
	require.Equal(t, "draft", status)

	rec = editorCatRequestScope(api, scope, http.MethodPost, path, body("Bonjour"))
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
}

func TestEditorCatTranslatorCannotReplaceApprovedTranslation(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	mustEditorCatTranslation(t, scope, keyID, "fr", "Bonjour", "approved")

	editorCatGiveTask(t, scope, "fr")
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"),
		`{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"`+keyID+`","text":"Salut"}`)
	require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "cat_translation_approved")

	var text, status string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select text, status::text from project_translations where translation_key_id=$1 and target_locale='fr'`, keyID).Scan(&text, &status))
	require.Equal(t, "Bonjour", text)
	require.Equal(t, "approved", status)
}

func TestEditorCatSavingIdenticalTextKeepsStatus(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	mustEditorCatTranslation(t, scope, keyID, "fr", "Bonjour", "approved")

	editorCatGiveTask(t, scope, "fr")
	editorCatSave(t, api, scope, keyID, "Bonjour")

	var status string
	var revisions int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select status::text from project_translations where translation_key_id=$1 and target_locale='fr'`, keyID).Scan(&status))
	require.Equal(t, "approved", status)
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from project_translation_revisions r join project_translations t on t.id=r.translation_id where t.translation_key_id=$1`, keyID).Scan(&revisions))
	require.Zero(t, revisions)
}

func TestEditorCatReviewerCanReplaceApprovedTranslation(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	mustEditorCatTranslation(t, scope, keyID, "fr", "Bonjour", "approved")

	editorCatSave(t, api, scope, keyID, "Salut")

	var text, status string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select text, status::text from project_translations where translation_key_id=$1 and target_locale='fr'`, keyID).Scan(&text, &status))
	require.Equal(t, "Salut", text)
	require.Equal(t, "draft", status)
}

func TestEditorCatImageLanguagesOfSharedProject(t *testing.T) {
	api, scope := editorCatTestAPI(t, "reviewer")
	fileID := mustEditorCatSourceFile(t, scope, "hero.png")
	_, err := scope.Pool.Exec(t.Context(), `
        insert into project_image_variants (
            organization_id, project_id, repository_source_file_id, source_path, target_locale, status
        ) values ($1, $2, $3, 'hero.png', 'fr', 'needs_review'), ($1, $2, $3, 'hero.png', 'de', 'needs_review')`,
		scope.OrganizationID, scope.ProjectID, fileID)
	require.NoError(t, err)
	// The project belongs to a team the reviewer is not in; a grant shares French only.
	theirs := scope.MustTeam(t, "theirs", "Theirs", "")
	_, err = scope.Pool.Exec(t.Context(), `update projects set team_id=$2 where id=$1`, scope.ProjectID, theirs)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `
        insert into project_access_grants (organization_id, project_id, user_id, role, locales)
        values ($1, $2, $3, 'reviewer', '{fr}')`, scope.OrganizationID, scope.ProjectID, scope.UserID)
	require.NoError(t, err)

	approve := func(locale string) *httptest.ResponseRecorder {
		return editorCatRequestScope(api, scope, http.MethodPatch, editorCatPathFor(scope, "/files/detail/cat/images/status"),
			`{"sourcePath":"hero.png","targetLocale":"`+locale+`","status":"approved"}`)
	}
	rec := approve("fr")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	requireEditorCatError(t, approve("de"), http.StatusForbidden, "forbidden")

	rec = editorCatMultipartScope(t, api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/images/upload"),
		map[string]string{"sourcePath": "hero.png", "targetLocale": "de"}, map[string][]byte{"file": []byte("image")}, nil)
	requireEditorCatError(t, rec, http.StatusForbidden, "forbidden")

	statuses := map[string]string{}
	rows, err := scope.Pool.Query(t.Context(), `select target_locale, status from project_image_variants where project_id=$1`, scope.ProjectID)
	require.NoError(t, err)
	defer rows.Close()
	for rows.Next() {
		var locale, status string
		require.NoError(t, rows.Scan(&locale, &status))
		statuses[locale] = status
	}
	require.NoError(t, rows.Err())
	require.Equal(t, map[string]string{"fr": "approved", "de": "needs_review"}, statuses)
}

func TestEditorCatApprovedTranslationNeedsApproveRight(t *testing.T) {
	for _, tc := range []struct {
		role    string
		allowed bool
	}{{"translator", false}, {"developer", false}, {"reviewer", true}} {
		for _, action := range []string{"send back to review", "restore a version"} {
			t.Run(tc.role+" "+action, func(t *testing.T) {
				api, scope := editorCatTestAPI(t, tc.role)
				fileID := mustEditorCatSourceFile(t, scope, "a.json")
				keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
				editorCatGiveTask(t, scope, "fr")
				editorCatSave(t, api, scope, keyID, "Bonjour")
				editorCatSave(t, api, scope, keyID, "Salut")
				revisions := editorCatRevisions(t, api, scope, keyID)
				require.Len(t, revisions, 2)
				_, err := scope.Pool.Exec(t.Context(), `update project_translations set status='approved' where translation_key_id=$1`, keyID)
				require.NoError(t, err)

				method, path := http.MethodPatch, "/files/detail/cat/translations/status"
				body := `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"` + keyID + `","status":"needs_review"}`
				wantText := "Salut"
				if action == "restore a version" {
					method, path = http.MethodPost, "/files/detail/cat/segments/"+keyID+"/revisions/"+revisions[1].ID+"/restore"
					body = `{"sourcePath":"a.json","targetLocale":"fr"}`
					wantText = "Bonjour"
				}
				rec := editorCatRequestScope(api, scope, method, editorCatPathFor(scope, path), body)

				var text, status string
				require.NoError(t, scope.Pool.QueryRow(t.Context(), `select text, status::text from project_translations where translation_key_id=$1 and target_locale='fr'`, keyID).Scan(&text, &status))
				if !tc.allowed {
					require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
					require.Contains(t, rec.Body.String(), "cat_translation_approved")
					require.Equal(t, []string{"Salut", "approved"}, []string{text, status})
					require.Len(t, editorCatRevisions(t, api, scope, keyID), 2)
					return
				}
				require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
				require.Equal(t, wantText, text)
				require.NotEqual(t, "approved", status)
			})
		}
	}
}

func TestEditorCatApprovedImageNeedsApproveRight(t *testing.T) {
	for _, tc := range []struct {
		role    string
		allowed bool
	}{{"translator", false}, {"developer", false}, {"reviewer", true}} {
		for _, action := range []string{"status", "upload", "edit", "regenerate", "upload image string", "regenerate image string"} {
			t.Run(tc.role+" "+action, func(t *testing.T) {
				api, scope := editorCatTestAPI(t, tc.role)
				provider := &stubIrisProvider{outputs: []irisProviderOutput{{Bytes: []byte("png"), ContentType: "image/png"}}}
				api.ai = &irisGenerationAPI{provider: provider, meter: &stubIrisMeter{features: true, tokens: true}}
				api.objects = visualContextObjectRegistry(t)
				png := mustVisualContextPNG(t, 6, 6)
				fileID := mustEditorCatSourceFile(t, scope, "hero.png")
				storedID := mustEditorCatRepositoryImage(t, api, scope, fileID, "hero.png", png)
				mustEditorCatImageVariant(t, scope, fileID, "hero.png", "fr", "approved", storedID)
				stringFileID := mustEditorCatSourceFile(t, scope, "a.json")
				keyID := mustEditorCatKey(t, scope, stringFileID, "hero", "https://cdn.example/hero.png")
				mustEditorCatTranslation(t, scope, keyID, "fr", "https://cdn.example/old.png", "approved")
				editorCatGiveTask(t, scope, "fr")

				images := editorCatPathFor(scope, "/files/detail/cat/images/")
				fields := map[string]string{"sourcePath": "hero.png", "targetLocale": "fr", "force": "true"}
				var rec *httptest.ResponseRecorder
				switch action {
				case "status":
					rec = editorCatRequestScope(api, scope, http.MethodPatch, images+"status", `{"sourcePath":"hero.png","targetLocale":"fr","status":"needs_review"}`)
				case "upload":
					rec = editorCatMultipartScope(t, api, scope, http.MethodPost, images+"upload", fields, map[string][]byte{"file": png}, nil)
				case "edit":
					fields["kind"], fields["instruction"] = "markup", "Brighten"
					rec = editorCatMultipartScope(t, api, scope, http.MethodPost, images+"edit", fields, map[string][]byte{"image": png}, nil)
				case "regenerate":
					rec = editorCatRequestScope(api, scope, http.MethodPost, images+"regenerate", `{"sourcePath":"hero.png","targetLocale":"fr","force":true}`)
				case "upload image string":
					fields["sourcePath"], fields["externalStringId"] = "a.json", keyID
					rec = editorCatMultipartScope(t, api, scope, http.MethodPost, images+"upload", fields, map[string][]byte{"file": png}, map[string]string{"file": "a.png"})
				case "regenerate image string":
					if tc.allowed {
						t.Skip("needs the network to fetch the source image")
					}
					rec = editorCatRequestScope(api, scope, http.MethodPost, images+"regenerate", `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"`+keyID+`","force":true}`)
				}
				if tc.allowed {
					require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
					return
				}
				requireEditorCatError(t, rec, http.StatusConflict, "cat_translation_approved")
				require.Zero(t, provider.calls)
				var status, file, stringStatus, text string
				require.NoError(t, scope.Pool.QueryRow(t.Context(), `select status, stored_file_id from project_image_variants where project_id=$1`, scope.ProjectID).Scan(&status, &file))
				require.NoError(t, scope.Pool.QueryRow(t.Context(), `select status, text from project_translations where translation_key_id=$1`, keyID).Scan(&stringStatus, &text))
				require.Equal(t, []string{"approved", storedID, "approved", "https://cdn.example/old.png"}, []string{status, file, stringStatus, text})
			})
		}
	}
}

// An approval made after the route's check still refuses the write.
func TestEditorCatApprovalDuringAnImageSave(t *testing.T) {
	api, scope := editorCatTestAPI(t, "developer")
	fileID := mustEditorCatSourceFile(t, scope, "hero.png")
	api.objects = visualContextObjectRegistry(t)
	storedID := mustEditorCatRepositoryImage(t, api, scope, fileID, "hero.png", mustVisualContextPNG(t, 6, 6))
	mustEditorCatImageVariant(t, scope, fileID, "hero.png", "fr", "approved", storedID)
	keyID := mustEditorCatKey(t, scope, mustEditorCatSourceFile(t, scope, "a.json"), "hero", "https://cdn.example/hero.png")
	mustEditorCatTranslation(t, scope, keyID, "fr", "https://cdn.example/old.png", "approved")
	_, err := scope.Pool.Exec(t.Context(), `
        insert into project_video_variants (organization_id, project_id, source_path, target_locale, status)
        values ($1, $2, 'intro.mp4', 'fr', 'approved')`, scope.OrganizationID, scope.ProjectID)
	require.NoError(t, err)

	req := httptest.NewRequest(http.MethodPost, "/", nil).WithContext(t.Context())
	actor := editorCatActor{OrganizationID: scope.OrganizationID, UserID: scope.UserID, Role: "developer"}
	project := editorCatProject{ID: scope.ProjectID}
	_, _, imageErr := api.updateEditorCatImageVariantStored(req, actor, project, "hero.png", "fr", fileID, "file_new", "needs_review", "manual", true, nil)
	_, _, videoErr := api.updateEditorCatVideoVariantStored(req, actor, project, "intro.mp4", "fr", "", "file_new", "needs_review", "manual", true, nil)
	_, _, stringErr := api.upsertImageUrlTranslation(req, actor, project, keyID, "fr", "https://cdn.example/new.png", "file_new", nil)
	for _, err := range []error{imageErr, videoErr, stringErr} {
		var failure *editorCatError
		require.ErrorAs(t, err, &failure)
		require.Equal(t, "cat_translation_approved", failure.Code)
	}

	// Someone who may approve has to ask for it too: they started before the approval.
	actor.Role = "admin"
	save := func(force bool) (errs []error) {
		_, _, imageErr := api.updateEditorCatImageVariantStored(req, actor, project, "hero.png", "fr", fileID, storedID, "needs_review", "agent", force, nil)
		_, _, videoErr := api.updateEditorCatVideoVariantStored(req, actor, project, "intro.mp4", "fr", "", storedID, "needs_review", "manual", force, nil)
		return []error{imageErr, videoErr}
	}
	for _, err := range save(false) {
		var failure *editorCatError
		require.ErrorAs(t, err, &failure)
		require.Equal(t, "approved_locked", failure.Code)
	}
	for _, err := range save(true) {
		require.NoError(t, err)
	}
}
