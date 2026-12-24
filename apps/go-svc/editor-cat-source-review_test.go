package main

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func requireSourceReview(t *testing.T, scope *testenv.Scope) {
	t.Helper()
	_, err := scope.Pool.Exec(t.Context(), `update projects set source_review_required=true, source_text_editable=true where id=$1`, scope.ProjectID)
	require.NoError(t, err)
}

func approveSourceText(t *testing.T, scope *testenv.Scope, keyID string) {
	t.Helper()
	_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set source_approved_at=now(), source_approved_by_user_id=$2 where id=$1`, keyID, scope.UserID)
	require.NoError(t, err)
}

// sourceApprover is who approved a string's source text: a user id, "nobody named" or "waits".
func sourceApprover(t *testing.T, scope *testenv.Scope, keyID string) string {
	t.Helper()
	var approver string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
        select case when source_approved_at is null then 'waits' else coalesce(source_approved_by_user_id::text, 'nobody named') end
        from project_translation_keys where id=$1`, keyID).Scan(&approver))
	return approver
}

func TestSourceReviewHoldsTranslationUntilApproved(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	requireSourceReview(t, scope)
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	mustEditorCatKey(t, scope, fileID, "empty", " ")
	queue := func(filter string) (pending []bool, total int) {
		rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=a.json&targetLocale=fr&queueFilter="+filter), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			ContentEditorQueue struct {
				Segments []struct {
					SourceReviewPending bool `json:"sourceReviewPending"`
				} `json:"segments"`
			}
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		for _, segment := range body.ContentEditorQueue.Segments {
			pending = append(pending, segment.SourceReviewPending)
		}
		return pending, len(pending)
	}
	save := func(approve string) (int, string) {
		rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"),
			`{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"`+keyID+`","text":"Bonjour","approve":`+approve+`}`)
		return rec.Code, rec.Body.String()
	}
	approve := func(isApproved string) string {
		rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/strings/source-approved"),
			`{"sourcePath":"a.json","externalStringIds":["`+keyID+`"],"isApproved":`+isApproved+`}`)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		return rec.Body.String()
	}

	// The blank string has nothing to review.
	pending, total := queue("source_review")
	require.Equal(t, 1, total)
	require.Equal(t, []bool{true}, pending)
	code, body := save("false")
	require.Equal(t, http.StatusConflict, code)
	require.Contains(t, body, `"source_review_pending"`)

	require.Contains(t, approve("true"), `"updatedCount":1`)
	require.Contains(t, approve("true"), `"updatedCount":0`)
	require.Equal(t, scope.UserID, sourceApprover(t, scope, keyID))
	_, total = queue("source_review")
	require.Zero(t, total)
	code, body = save("false")
	require.Equal(t, http.StatusOK, code, body)

	// Sent back to review, the translation stays but cannot be approved.
	require.Contains(t, approve("false"), `"updatedCount":1`)
	rec := editorCatRequestScope(api, scope, http.MethodPatch, editorCatPathFor(scope, "/files/detail/cat/translations/status"),
		`{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"`+keyID+`","status":"approved"}`)
	require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"source_review_pending"`)

	// Without the setting nothing waits.
	_, err := scope.Pool.Exec(t.Context(), `update projects set source_review_required=false where id=$1`, scope.ProjectID)
	require.NoError(t, err)
	code, body = save("true")
	require.Equal(t, http.StatusOK, code, body)
	rec = editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/strings/source-approved"),
		`{"sourcePath":"a.json","externalStringIds":["`+keyID+`"],"isApproved":true}`)
	require.Equal(t, http.StatusConflict, rec.Code)
	require.Contains(t, rec.Body.String(), `"source_review_off"`)
}

func TestSourceReviewApprovalFollowsTheText(t *testing.T) {
	api, scope := editorCatTestAPI(t, "developer")
	requireSourceReview(t, scope)
	fileID := mustEditorCatImportedFile(t, scope, "a.json", "files_page")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Helo")

	// Correcting the text in the editor approves it.
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/segments/"+keyID+"/source-text"),
		editorCatSourceTextBody(keyID, "Hello", false))
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Equal(t, scope.UserID, sourceApprover(t, scope, keyID))

	// An upload that changes only the spaces around it keeps the approval; new text needs a new one.
	upload := func(text string) {
		_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set source_text=$2 where id=$1`, keyID, text)
		require.NoError(t, err)
	}
	upload("Hello\n")
	require.Equal(t, scope.UserID, sourceApprover(t, scope, keyID))
	upload("Hello there")
	require.Equal(t, "waits", sourceApprover(t, scope, keyID))
}

func TestSourceReviewApprovesCopiesOfAGroup(t *testing.T) {
	api, scope := editorCatTestAPI(t, "localization_manager")
	requireSourceReview(t, scope)
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	first := mustEditorCatKey(t, scope, fileID, "one", "Save")
	second := mustEditorCatKey(t, scope, fileID, "two", "Save")
	other := mustEditorCatKey(t, scope, fileID, "three", "Cancel")

	// A grouped save leaves the copy that waits alone.
	approveSourceText(t, scope, first)
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"),
		`{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"`+first+`","text":"Enregistrer","group":{"sourcePath":"a.json"}}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var translated []string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select array_agg(translation_key_id::text) from project_translations where project_id=$1`, scope.ProjectID).Scan(&translated))
	require.Equal(t, []string{first}, translated)

	rec = editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/strings/source-approved"),
		`{"sourcePath":"a.json","externalStringIds":["`+first+`"],"isApproved":true,"group":{"sourcePath":"a.json"}}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Equal(t, scope.UserID, sourceApprover(t, scope, second))
	require.Equal(t, "waits", sourceApprover(t, scope, other))
}

func TestSourceReviewNeedsARoleThatMayEditSourceText(t *testing.T) {
	api, scope := editorCatTestAPI(t, "reviewer")
	requireSourceReview(t, scope)
	keyID := mustEditorCatKey(t, scope, mustEditorCatSourceFile(t, scope, "a.json"), "hello", "Hello")
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/strings/source-approved"),
		`{"sourcePath":"a.json","externalStringIds":["`+keyID+`"],"isApproved":true}`)
	require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
}

func TestSourceReviewSplitAndJoinKeepTheApproval(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	requireSourceReview(t, scope)
	fileID, ids := mustSegmentEditParagraphs(t, scope, segmentEditTestPath, "One. Two.", "Three")
	approveSourceText(t, scope, ids[0])
	status, body := postSegmentEdit(api, scope, "split", ids[0], intPtr(len("One. ")), false)
	require.Equal(t, http.StatusOK, status, body)
	first := segmentEditKeyID(t, scope, fileID, "word/document.xml#1#srx.0")
	second := segmentEditKeyID(t, scope, fileID, "word/document.xml#1#srx.1")
	require.Equal(t, scope.UserID, sourceApprover(t, scope, first))
	require.Equal(t, scope.UserID, sourceApprover(t, scope, second))

	// Joined with a part that waits, the whole waits.
	_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set source_approved_at=null where id=$1`, second)
	require.NoError(t, err)
	status, body = postSegmentEdit(api, scope, "join-next", first, nil, true)
	require.Equal(t, http.StatusOK, status, body)
	require.Equal(t, "waits", sourceApprover(t, scope, segmentEditKeyID(t, scope, fileID, "word/document.xml#1")))
}

func TestSourceReviewTurnedOnApprovesWhatIsTranslated(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	translated := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	fresh := mustEditorCatKey(t, scope, fileID, "bye", "Bye")
	mustEditorCatTranslation(t, scope, translated, "fr", "Bonjour", "draft")
	project := scope.OrgPath("/projects/" + scope.ProjectID)
	read := func() map[string]any {
		rec := projectRequest(api, scope, project+"/source-review")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body map[string]map[string]any
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		return body["sourceReview"]
	}
	require.Equal(t, map[string]any{"required": false, "waitingCount": 0.0, "blocksTranslation": false, "canReview": false}, read())

	rec := projectMutationRequest(api, scope, http.MethodPatch, project+"/content-editor-behavior", map[string]any{"sourceReviewRequired": true})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"sourceReviewRequired":true`)
	require.Contains(t, rec.Body.String(), `"canReviewSource":true`)
	require.Equal(t, "nobody named", sourceApprover(t, scope, translated))
	require.Equal(t, "waits", sourceApprover(t, scope, fresh))
	// "hello" has French, and no other language is asked for: only the waiting string is left.
	setTargets := func(locales string) {
		_, err := scope.Pool.Exec(t.Context(), `update projects set target_locales=$2::jsonb where id=$1`, scope.ProjectID, locales)
		require.NoError(t, err)
	}
	setTargets(`["fr"]`)
	require.Equal(t, map[string]any{"required": true, "waitingCount": 1.0, "blocksTranslation": true, "canReview": true}, read())
	setTargets(`["fr","de"]`)
	require.Equal(t, map[string]any{"required": true, "waitingCount": 1.0, "blocksTranslation": false, "canReview": true}, read())
}

func TestSourceReviewRefusesAJobWithNothingApproved(t *testing.T) {
	f := newTaskFixture(t, "admin")
	_, err := f.scope.Pool.Exec(t.Context(), `update projects set source_locale='en', target_locales='["fr"]'::jsonb, source_review_required=true where id=$1`, f.scope.ProjectID)
	require.NoError(t, err)
	api := &projectAPI{pool: f.scope.Pool, membership: f.scope.Membership("admin"), autumn: allowingAutumn(t)}
	captureJobActions(t, nil)
	both := `"fileIds":["` + f.path + `","` + f.otherPath + `"],"targetLocales":["fr"]`

	approveSourceText(t, f.scope, f.keyID)
	_, err = createJobs(t, api, f.scope, `{`+both+`,"assignToAgent":true}`)
	requireWorkflowFailure(t, err, http.StatusConflict, "source_review_pending")
	// One job over the strings of both files has something to do, and so does the approved file.
	_, err = createJobs(t, api, f.scope, `{`+both+`,"assignToAgent":true,"scope":"untranslated"}`)
	require.NoError(t, err)
	_, err = createJobs(t, api, f.scope, `{"fileIds":["`+f.path+`"],"targetLocales":["fr"],"assignToAgent":true}`)
	require.NoError(t, err)
}

func TestSourceReviewApprovalMovesWithBranches(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	requireSourceReview(t, scope)
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	approveSourceText(t, scope, mustEditorCatKey(t, scope, fileID, "changed", "One"))
	approveSourceText(t, scope, mustEditorCatKey(t, scope, fileID, "unread", "Two"))
	branches := scope.OrgPath("/projects/" + scope.ProjectID + "/branches")
	rec := projectMutationRequest(api, scope, http.MethodPost, branches, map[string]any{"name": "feature"})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	key := func(branch, name string) string {
		var id string
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select id::text from project_translation_keys where project_id=$1 and branch_name=$2 and key=$3`,
			scope.ProjectID, branch, name).Scan(&id))
		return id
	}
	require.Equal(t, scope.UserID, sourceApprover(t, scope, key("feature", "changed")))

	_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set source_text=source_text||' new', normalized_source_text=normalized_source_text||' new', updated_at=now() where project_id=$1 and branch_name='feature'`, scope.ProjectID)
	require.NoError(t, err)
	require.Equal(t, "waits", sourceApprover(t, scope, key("feature", "changed")))
	approveSourceText(t, scope, key("feature", "changed"))
	rec = projectMutationRequest(api, scope, http.MethodPost, branches+"/feature/merge", map[string]any{"strategy": "use_branch"})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Equal(t, scope.UserID, sourceApprover(t, scope, key("main", "changed")))
	require.Equal(t, "waits", sourceApprover(t, scope, key("main", "unread")))
}
