package main

import (
	"encoding/json"
	"net/http"
	"net/url"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/sourcereview"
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

// sourceApproval is what the service answers to an approval, or to taking one back.
type sourceApproval struct {
	UpdatedIDs []string `json:"updatedIds"`
	ChangedIDs []string `json:"changedIds"`
	ApprovedAt string   `json:"approvedAt"`
}

func postSourceApproval(t *testing.T, api *editorCatAPI, scope *testenv.Scope, payload map[string]any) sourceApproval {
	t.Helper()
	body, err := json.Marshal(payload)
	require.NoError(t, err)
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/strings/source-approved"), string(body))
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var answer sourceApproval
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &answer))
	return answer
}

// approveReadSource approves strings of a.json whose text was read as given, by id. groupPath covers
// the copies of the one string too.
func approveReadSource(t *testing.T, api *editorCatAPI, scope *testenv.Scope, groupPath string, read map[string]string) sourceApproval {
	t.Helper()
	ids, texts := []string{}, []string{}
	for id, text := range read {
		ids, texts = append(ids, id), append(texts, text)
	}
	payload := map[string]any{"sourcePath": "a.json", "externalStringIds": ids, "sourceTexts": texts, "isApproved": true}
	if groupPath != "" {
		payload["group"] = map[string]any{"sourcePath": groupPath}
	}
	return postSourceApproval(t, api, scope, payload)
}

func takeBackSourceApproval(t *testing.T, api *editorCatAPI, scope *testenv.Scope, approval sourceApproval) sourceApproval {
	t.Helper()
	return postSourceApproval(t, api, scope, map[string]any{
		"sourcePath": "a.json", "externalStringIds": approval.UpdatedIDs, "isApproved": false, "approvedAt": approval.ApprovedAt,
	})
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
	approve := func() sourceApproval {
		return approveReadSource(t, api, scope, "", map[string]string{keyID: "Hello"})
	}

	// The blank string has nothing to review.
	pending, total := queue("source_review")
	require.Equal(t, 1, total)
	require.Equal(t, []bool{true}, pending)
	code, body := save("false")
	require.Equal(t, http.StatusConflict, code)
	require.Contains(t, body, `"source_review_pending"`)

	approval := approve()
	require.Equal(t, []string{keyID}, approval.UpdatedIDs)
	require.Empty(t, approve().UpdatedIDs)
	require.Equal(t, scope.UserID, sourceApprover(t, scope, keyID))
	_, total = queue("source_review")
	require.Zero(t, total)
	code, body = save("false")
	require.Equal(t, http.StatusOK, code, body)

	// Sent back to review, the translation stays but cannot be approved.
	require.Equal(t, []string{keyID}, takeBackSourceApproval(t, api, scope, approval).UpdatedIDs)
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
		`{"sourcePath":"a.json","externalStringIds":["`+keyID+`"],"sourceTexts":["Hello"],"isApproved":true}`)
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

	// The merged row shows the approved copy, and says that another one waits.
	pending := func() bool {
		rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=a.json&targetLocale=fr&grouped=true&search=Save"), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			ContentEditorQueue struct {
				Segments []struct {
					ID      string `json:"externalStringId"`
					Pending bool   `json:"sourceReviewPending"`
				} `json:"segments"`
			}
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		require.Len(t, body.ContentEditorQueue.Segments, 1, rec.Body.String())
		require.Equal(t, first, body.ContentEditorQueue.Segments[0].ID)
		return body.ContentEditorQueue.Segments[0].Pending
	}
	require.True(t, pending())

	approval := approveReadSource(t, api, scope, "a.json", map[string]string{first: "Save"})
	require.Equal(t, []string{second}, approval.UpdatedIDs)
	require.Equal(t, scope.UserID, sourceApprover(t, scope, second))
	require.Equal(t, "waits", sourceApprover(t, scope, other))
	require.False(t, pending())

	// Undo takes back that approval only: the copy approved before it stays approved.
	require.Equal(t, []string{second}, takeBackSourceApproval(t, api, scope, sourceApproval{
		UpdatedIDs: []string{first, second}, ApprovedAt: approval.ApprovedAt,
	}).UpdatedIDs)
	require.Equal(t, scope.UserID, sourceApprover(t, scope, first))
	require.Equal(t, "waits", sourceApprover(t, scope, second))
}

func TestSourceReviewApprovesOnlyTheTextThatWasRead(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	requireSourceReview(t, scope)
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	same := mustEditorCatKey(t, scope, fileID, "same", "Save\n")
	changed := mustEditorCatKey(t, scope, fileID, "changed", "Delete it all")

	approval := approveReadSource(t, api, scope, "", map[string]string{same: "Save", changed: "Delete it"})
	require.Equal(t, []string{same}, approval.UpdatedIDs)
	require.Equal(t, []string{changed}, approval.ChangedIDs)
	require.Equal(t, "waits", sourceApprover(t, scope, changed))

	// The text that was read must be named.
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/strings/source-approved"),
		`{"sourcePath":"a.json","externalStringIds":["`+changed+`"],"isApproved":true}`)
	require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
}

func TestSourceReviewUndoKeepsALaterApproval(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	requireSourceReview(t, scope)
	keyID := mustEditorCatKey(t, scope, mustEditorCatSourceFile(t, scope, "a.json"), "hello", "Hello")
	first := approveReadSource(t, api, scope, "", map[string]string{keyID: "Hello"})
	_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set source_text='Hello there' where id=$1`, keyID)
	require.NoError(t, err)
	approveReadSource(t, api, scope, "", map[string]string{keyID: "Hello there"})

	require.Empty(t, takeBackSourceApproval(t, api, scope, first).UpdatedIDs)
	require.Equal(t, scope.UserID, sourceApprover(t, scope, keyID))
}

func TestSourceReviewLeavesImagesAndVideosOut(t *testing.T) {
	_, scope := editorCatTestAPI(t, "admin")
	requireSourceReview(t, scope)
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	text := mustEditorCatKey(t, scope, fileID, "text", "See https://example.com/a.png")
	ids := []string{text}
	for name, source := range map[string]string{
		"image": "https://example.com/a.PNG?width=2", "video": "http://example.com/clip.mp4#t=1",
	} {
		ids = append(ids, mustEditorCatKey(t, scope, fileID, name, source))
	}
	marked := mustEditorCatKey(t, scope, fileID, "marked", "/media/hero")
	_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set metadata='{"contentKind":"image_url"}' where id=$1`, marked)
	require.NoError(t, err)

	waiting, err := sourcereview.Awaiting(t.Context(), scope.Pool, scope.ProjectID, append(ids, marked))
	require.NoError(t, err)
	require.Equal(t, map[string]bool{text: true}, waiting)
}

func TestSourceReviewNeedsARoleThatMayEditSourceText(t *testing.T) {
	api, scope := editorCatTestAPI(t, "reviewer")
	requireSourceReview(t, scope)
	keyID := mustEditorCatKey(t, scope, mustEditorCatSourceFile(t, scope, "a.json"), "hello", "Hello")
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/strings/source-approved"),
		`{"sourcePath":"a.json","externalStringIds":["`+keyID+`"],"sourceTexts":["Hello"],"isApproved":true}`)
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
	// Open editors read the strings again, whichever way the setting goes.
	resets := func() (count int) {
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `
            select count(*)::int from sync_changes
            where project_id=$1 and branch_name is null and entity_kind='reset' and reset_family='editor'`, scope.ProjectID).Scan(&count))
		return count
	}
	require.Equal(t, 1, resets())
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

	for range 2 {
		rec = projectMutationRequest(api, scope, http.MethodPatch, project+"/content-editor-behavior", map[string]any{"sourceReviewRequired": false})
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.Equal(t, 2, resets())
	}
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

func TestSourceReviewReplaceLeavesWaitingStringsAlone(t *testing.T) {
	// A localization manager may approve, so only the review keeps the approved string from being rewritten.
	api, scope := editorCatTestAPI(t, "localization_manager")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	waiting := mustEditorCatKey(t, scope, fileID, "waiting", "Acme waits")
	ready := mustEditorCatKey(t, scope, fileID, "ready", "Acme ready")
	mustEditorCatTranslation(t, scope, waiting, "fr", "Acme attend", "approved")
	mustEditorCatTranslation(t, scope, ready, "fr", "Acme prêt", "approved")
	requireSourceReview(t, scope)
	approveSourceText(t, scope, ready)

	replacePath := editorCatPathFor(scope, "/files/detail/cat/replace")
	rec := editorCatRequestScope(api, scope, http.MethodPost, replacePath+"/preview",
		`{"sourcePath":"a.json","targetLocale":"fr","find":"Acme","replace":"Nova"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var preview editorCatReplacePreviewResponse
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &preview))
	require.Equal(t, 1, preview.ReplaceableCount)
	require.Equal(t, editorCatReplaceSkipped{SourceReview: 1}, preview.Skipped)
	skips := map[string]string{}
	for _, match := range preview.Matches {
		skips[match.ExternalStringID] = match.Skip
	}
	require.Equal(t, map[string]string{waiting: "sourceReview", ready: ""}, skips)

	rec = editorCatRequestScope(api, scope, http.MethodPost, replacePath,
		`{"sourcePath":"a.json","targetLocale":"fr","find":"Acme","replace":"Nova","externalStringIds":["`+waiting+`","`+ready+`"]}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var applied editorCatReplaceApplyResponse
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &applied))
	require.Equal(t, 1, applied.ReplacedCount)
	require.Equal(t, editorCatReplaceSkipped{SourceReview: 1}, applied.Skipped)
	require.Equal(t, "Acme attend", frenchText(t, scope, waiting))
	require.Equal(t, "Nova prêt", frenchText(t, scope, ready))
}

func TestSourceReviewRefusesARestore(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	keyID := mustEditorCatKey(t, scope, mustEditorCatSourceFile(t, scope, "a.json"), "hello", "Hello")
	editorCatSave(t, api, scope, keyID, "Bonjour")
	editorCatSave(t, api, scope, keyID, "Salut")
	revisions := editorCatRevisions(t, api, scope, keyID)
	require.Len(t, revisions, 2)
	requireSourceReview(t, scope)

	restore := func() (int, string) {
		rec := editorCatRequestScope(api, scope, http.MethodPost,
			editorCatPathFor(scope, "/files/detail/cat/segments/"+keyID+"/revisions/"+revisions[1].ID+"/restore"),
			`{"sourcePath":"a.json","targetLocale":"fr"}`)
		return rec.Code, rec.Body.String()
	}
	code, body := restore()
	require.Equal(t, http.StatusConflict, code, body)
	require.Contains(t, body, `"source_review_pending"`)
	require.Equal(t, "Salut", frenchText(t, scope, keyID))

	approveSourceText(t, scope, keyID)
	code, body = restore()
	require.Equal(t, http.StatusOK, code, body)
	require.Equal(t, "Bonjour", frenchText(t, scope, keyID))
}

func TestSourceReviewUndoLeavesWaitingStringsAlone(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	waiting := mustEditorCatKey(t, scope, fileID, "one", "Member")
	ready := mustEditorCatKey(t, scope, fileID, "two", "Member")
	// An undo puts an approval back for a person who may approve.
	mustEditorCatTranslation(t, scope, waiting, "fr", "Adhérent", "approved")
	mustEditorCatTranslation(t, scope, ready, "fr", "Adhérent", "approved")
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"),
		`{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"`+waiting+`","text":"Membre","group":{"sourcePath":"a.json"}}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Equal(t, "Membre", frenchText(t, scope, ready))
	var operationID string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select distinct operation_id from project_translation_revisions where project_id=$1 and operation_id is not null`, scope.ProjectID).Scan(&operationID))
	requireSourceReview(t, scope)
	approveSourceText(t, scope, ready)

	rec = editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/operations/"+url.PathEscape(operationID)+"/undo"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var undo map[string]any
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &undo))
	require.EqualValues(t, 1, undo["restoredCount"])
	require.EqualValues(t, 1, undo["skippedSourceReviewCount"])
	require.Equal(t, "Membre", frenchText(t, scope, waiting))
	require.Equal(t, "Adhérent", frenchText(t, scope, ready))
}

func frenchText(t *testing.T, scope *testenv.Scope, keyID string) string {
	t.Helper()
	var text string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select text from project_translations where translation_key_id=$1 and target_locale='fr'`, keyID).Scan(&text))
	return text
}
