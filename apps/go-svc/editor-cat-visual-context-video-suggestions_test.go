package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

type visualContextTestScanReply struct {
	Scan        *editorCatVisualContextVideoScan        `json:"scan"`
	Suggestions []editorCatVisualContextVideoSuggestion `json:"suggestions"`
	Ranges      []editorCatVisualContextVideoRange      `json:"ranges"`
	Available   bool                                    `json:"available"`
}

// visualContextTestRecording is a ready ten second recording and the API that scans it.
type visualContextTestRecording struct {
	api       *editorCatAPI
	scope     *testenv.Scope
	publisher *stubVisualContextMatchPublisher
	captureID string
	revision  string
}

func newVisualContextTestRecording(t *testing.T, role string) visualContextTestRecording {
	t.Helper()
	api, scope := editorCatTestAPI(t, role)
	api.objects = visualContextObjectRegistry(t)
	publisher := &stubVisualContextMatchPublisher{}
	api.matchPublisher = publisher
	revision := readyVisualContextTestVideo(t, api, scope, visualContextTestVideo{
		content: visualContextTestMP4(10_000, "avc1", "take one"), durationMs: 10_000,
	})
	return visualContextTestRecording{api: api, scope: scope, publisher: publisher, captureID: revision.Capture.ID, revision: revision.Revision.ID}
}

func (f visualContextTestRecording) request(method, path, body string) *httptest.ResponseRecorder {
	return editorCatRequestScope(f.api, f.scope, method, visualContextTestRevisionPath(f.scope, f.revision, path), body)
}

func (f visualContextTestRecording) reply(t *testing.T, status int, method, path, body string) visualContextTestScanReply {
	t.Helper()
	rec := f.request(method, path, body)
	require.Equal(t, status, rec.Code, rec.Body.String())
	var reply visualContextTestScanReply
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &reply))
	return reply
}

const visualContextTestFrames = `{"frames":[{"startMs":0,"endMs":4000,"byteSize":3},{"startMs":4000,"endMs":10000,"byteSize":4}]}`

func (f visualContextTestRecording) framesKey(t *testing.T) string {
	t.Helper()
	var key string
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(),
		`select object_key from project_visual_context_video_scans where revision_id=$1`, f.revision).Scan(&key))
	return key
}

func (f visualContextTestRecording) putFrames(t *testing.T, content string) string {
	t.Helper()
	key := f.framesKey(t)
	_, _, err := f.api.objects.Put(t.Context(), objectstore.PutInput{
		Key: key, Body: bytes.NewReader([]byte(content)), Size: int64(len(content)), ContentType: "application/octet-stream",
	})
	require.NoError(t, err)
	return key
}

func (f visualContextTestRecording) exec(t *testing.T, sql string, args ...any) {
	t.Helper()
	_, err := f.scope.Pool.Exec(t.Context(), sql, args...)
	require.NoError(t, err)
}

func (f visualContextTestRecording) suggest(t *testing.T, startMs, endMs int, keyIDs ...string) string {
	t.Helper()
	groupID := uuid.NewString()
	for i, keyID := range keyIDs {
		f.exec(t, `insert into project_visual_context_video_suggestions (
                organization_id, project_id, revision_id, group_id, translation_key_id, start_ms, end_ms, confidence
            ) values ($1,$2,$3,$4,$5,$6,$7,$8)`,
			f.scope.OrganizationID, f.scope.ProjectID, f.revision, groupID, keyID, startMs, endMs, 1-float64(i)*0.02)
	}
	return groupID
}

func TestEditorCatVisualContextVideoScanUploadsAndQueues(t *testing.T) {
	f := newVisualContextTestRecording(t, "admin")
	require.Nil(t, f.reply(t, 200, http.MethodGet, "suggestions", "").Scan)

	created := f.reply(t, http.StatusCreated, http.MethodPost, "scans", visualContextTestFrames)
	require.Equal(t, "upload_pending", created.Scan.Status)
	start := "scans/" + created.Scan.ID + "/start"

	// The frames have to be uploaded in full first.
	require.Contains(t, f.request(http.MethodPost, start, "").Body.String(), "visual_context_upload_missing")
	key := f.putFrames(t, "short")
	require.Equal(t, http.StatusConflict, f.request(http.MethodPost, start, "").Code)
	f.api.deleteVisualContextObject(httptest.NewRequest(http.MethodGet, "/", nil), f.api.objects.DefaultLocationID(), key)
	f.putFrames(t, "abcdefg")

	require.Equal(t, "queued", f.reply(t, http.StatusAccepted, http.MethodPost, start, "").Scan.Status)
	require.Equal(t, "queued", f.reply(t, http.StatusAccepted, http.MethodPost, start, "").Scan.Status)
	require.Equal(t, []visualContextMatchMessage{{SchemaVersion: 2, Kind: "video_scan", ProcessID: created.Scan.ID}}, f.publisher.messages)

	// One scan at a time, until it has clearly been lost.
	require.Contains(t, f.request(http.MethodPost, "scans", visualContextTestFrames).Body.String(), "visual_context_scan_in_progress")
	f.exec(t, `update project_visual_context_video_scans set updated_at = now() - interval '6 minutes' where id = $1`, created.Scan.ID)
	stalled := f.reply(t, 200, http.MethodGet, "suggestions", "")
	require.True(t, stalled.Available)
	require.Equal(t, "failed", stalled.Scan.Status)
	require.Equal(t, "timed_out", *stalled.Scan.Error)

	again := f.reply(t, http.StatusCreated, http.MethodPost, "scans", visualContextTestFrames)
	require.NotEqual(t, created.Scan.ID, again.Scan.ID)
	_, kept := readVisualContextTestObject(t, f.api, key)
	require.False(t, kept, "the replaced scan's frames are deleted")
	require.Equal(t, http.StatusNotFound, f.request(http.MethodPost, start, "").Code)

	key = f.putFrames(t, "abcdefg")
	del := editorCatRequestScope(f.api, f.scope, http.MethodDelete,
		editorCatPathFor(f.scope, "/files/detail/cat/visual-context/captures/"+f.captureID), "")
	require.Equal(t, http.StatusNoContent, del.Code)
	_, kept = readVisualContextTestObject(t, f.api, key)
	require.False(t, kept, "deleting the capture deletes its frames")
}

func TestEditorCatVisualContextVideoScanReportsQueueFailure(t *testing.T) {
	f := newVisualContextTestRecording(t, "admin")
	f.publisher.err = errors.New("sqs unavailable")
	created := f.reply(t, http.StatusCreated, http.MethodPost, "scans", visualContextTestFrames)
	f.putFrames(t, "abcdefg")
	started := f.reply(t, http.StatusAccepted, http.MethodPost, "scans/"+created.Scan.ID+"/start", "")
	require.Equal(t, "failed", started.Scan.Status)
	require.Equal(t, "enqueue_failed", *started.Scan.Error)
	f.reply(t, http.StatusCreated, http.MethodPost, "scans", visualContextTestFrames)
}

func TestEditorCatVisualContextVideoScanRefusals(t *testing.T) {
	f := newVisualContextTestRecording(t, "admin")
	many := bytes.Repeat([]byte(`{"startMs":0,"endMs":1,"byteSize":1},`), visualContextScanMaxFrames+1)
	for name, frames := range map[string]string{
		"none":         ``,
		"too many":     string(many[:len(many)-1]),
		"overlap":      `{"startMs":0,"endMs":2000,"byteSize":1},{"startMs":1000,"endMs":3000,"byteSize":1}`,
		"empty time":   `{"startMs":5,"endMs":5,"byteSize":1}`,
		"past the end": `{"startMs":0,"endMs":10001,"byteSize":1}`,
		"too big":      `{"startMs":0,"endMs":1,"byteSize":1048577}`,
	} {
		rec := f.request(http.MethodPost, "scans", `{"frames":[`+frames+`]}`)
		require.Equal(t, http.StatusBadRequest, rec.Code, name)
		require.Contains(t, rec.Body.String(), "visual_context_frames_invalid", name)
	}

	f.exec(t, `update organizations set ai_disabled = true where id = $1`, f.scope.OrganizationID)
	require.Equal(t, http.StatusForbidden, f.request(http.MethodPost, "scans", visualContextTestFrames).Code)
	require.False(t, f.reply(t, 200, http.MethodGet, "suggestions", "").Available)
	f.exec(t, `update organizations set ai_disabled = false where id = $1`, f.scope.OrganizationID)

	f.api.matchPublisher = nil
	require.Equal(t, http.StatusServiceUnavailable, f.request(http.MethodPost, "scans", visualContextTestFrames).Code)
	require.False(t, f.reply(t, 200, http.MethodGet, "suggestions", "").Available)
}

func TestEditorCatVisualContextSuggestionsAcceptCorrectDismiss(t *testing.T) {
	f := newVisualContextTestRecording(t, "admin")
	fileID := mustEditorCatSourceFile(t, f.scope, "locales/en.json")
	save := mustEditorCatKey(t, f.scope, fileID, "a.save", "Save")
	saveToo := mustEditorCatKey(t, f.scope, fileID, "b.save", "Save")
	title := mustEditorCatKey(t, f.scope, fileID, "title", "Your profile")
	other := mustEditorCatKey(t, f.scope, fileID, "other", "Your profiles")

	ambiguous := f.suggest(t, 1000, 3000, save, saveToo)
	wrong := f.suggest(t, 0, 5000, title)
	clear := f.suggest(t, 6000, 9000, title)
	noise := f.suggest(t, 9000, 9500, other)

	listed := f.reply(t, 200, http.MethodGet, "suggestions", "").Suggestions
	require.Len(t, listed, 4)
	require.Equal(t, wrong, listed[0].ID)
	require.Equal(t, ambiguous, listed[1].ID)
	require.Equal(t, []string{save, saveToo}, []string{listed[1].Candidates[0].TranslationKeyID, listed[1].Candidates[1].TranslationKeyID})
	require.Equal(t, "locales/en.json", *listed[1].Candidates[0].SourcePath)

	accept := func(items ...string) string {
		return `{"suggestions":[` + string(bytes.Join(func() (parts [][]byte) {
			for _, item := range items {
				parts = append(parts, []byte(item))
			}
			return parts
		}(), []byte(","))) + `]}`
	}
	item := func(id, keyID string, startMs, endMs int) string {
		return fmt.Sprintf(`{"id":%q,"translationKeyId":%q,"startMs":%d,"endMs":%d}`, id, keyID, startMs, endMs)
	}

	// Nothing is saved when one part of the request is wrong.
	require.Equal(t, 400, f.request(http.MethodPost, "suggestions/accept", accept(item(clear, title, 6000, 9000), item(wrong, title, 0, 10_001))).Code)
	require.Equal(t, 404, f.request(http.MethodPost, "suggestions/accept", accept(item(clear, uuid.NewString(), 6000, 9000))).Code)
	require.Equal(t, 409, f.request(http.MethodPost, "suggestions/accept", accept(item(clear, title, 6000, 9000), item(uuid.NewString(), title, 0, 1))).Code)
	require.Empty(t, loadVisualContextTestVideo(t, f.api, f.scope, f.revision, "fr").Ranges)

	// Two at once: one as suggested, one with another string and times.
	accepted := f.reply(t, 200, http.MethodPost, "suggestions/accept",
		accept(item(ambiguous, saveToo, 1000, 3000), item(wrong, other, 500, 4500)))
	require.Len(t, accepted.Suggestions, 2)
	require.Len(t, accepted.Ranges, 2)
	require.Equal(t, other, accepted.Ranges[0].TranslationKeyID)
	require.Equal(t, 500, accepted.Ranges[0].StartMs)
	require.Equal(t, saveToo, accepted.Ranges[1].TranslationKeyID)

	// Accepting twice is refused, and a range that exists is not added again.
	require.Contains(t, f.request(http.MethodPost, "suggestions/accept", accept(item(ambiguous, save, 1000, 3000))).Body.String(),
		"visual_context_suggestions_changed")
	require.Len(t, f.reply(t, 200, http.MethodPost, "suggestions/accept", accept(item(clear, saveToo, 1000, 3000))).Ranges, 2)

	dismissed := f.reply(t, 200, http.MethodDelete, "suggestions/"+noise, "")
	require.Empty(t, dismissed.Suggestions)
	require.Len(t, dismissed.Ranges, 2)
	require.Equal(t, 409, f.request(http.MethodDelete, "suggestions/"+uuid.NewString(), "").Code)
}

func TestEditorCatVisualContextSuggestionsProtectedBranch(t *testing.T) {
	f := newVisualContextTestRecording(t, "admin")
	fileID := mustEditorCatSourceFile(t, f.scope, "locales/en.json")
	keyID := mustEditorCatKey(t, f.scope, fileID, "title", "Title")
	suggestion := f.suggest(t, 0, 1000, keyID)
	f.exec(t, `insert into project_branches (organization_id, project_id, name, is_default, is_protected) values ($1, $2, 'main', true, true)
        on conflict (project_id, name) where status = 'active' do update set is_protected = true`, f.scope.OrganizationID, f.scope.ProjectID)
	require.Equal(t, 409, f.request(http.MethodPost, "scans", visualContextTestFrames).Code)
	require.Equal(t, 409, f.request(http.MethodDelete, "suggestions/"+suggestion, "").Code)
}

func TestEditorCatVisualContextDeletingBranchReturnsScanFrames(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	api.objects = visualContextObjectRegistry(t)
	api.matchPublisher = &stubVisualContextMatchPublisher{}
	mustVisualContextBranch(t, scope, "feature")
	revision := readyVisualContextTestVideo(t, api, scope, visualContextTestVideo{
		content: visualContextTestMP4(10_000, "avc1", "branch"), durationMs: 10_000, query: "?branch=feature",
	})
	f := visualContextTestRecording{api: api, scope: scope, captureID: revision.Capture.ID, revision: revision.Revision.ID}
	f.reply(t, http.StatusCreated, http.MethodPost, "scans", visualContextTestFrames)
	key := f.framesKey(t)
	removed, err := nativeproject.DeleteBranch(t.Context(), scope.Pool, scope.ProjectID, "feature", "")
	require.NoError(t, err)
	require.Contains(t, removed, nativeproject.ScreenshotObject{Location: api.objects.DefaultLocationID(), Key: key})
}
