package main

import (
	"bytes"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"image"
	"image/jpeg"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/previewbundle"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/hyperlocalise/hyperlocalise/internal/visualcapture"
	"github.com/stretchr/testify/require"
)

func visualContextTestMP4Box(name string, payloads ...[]byte) []byte {
	payload := bytes.Join(payloads, nil)
	out := binary.BigEndian.AppendUint32(nil, uint32(len(payload)+8))
	return append(append(out, name...), payload...)
}

// visualContextTestMP4 builds the smallest file the probe accepts. Media makes the content
// of two files differ.
func visualContextTestMP4(durationMs uint32, codec, media string) []byte {
	header := make([]byte, 100)
	binary.BigEndian.PutUint32(header[12:], 1000)
	binary.BigEndian.PutUint32(header[16:], durationMs)
	handler := make([]byte, 24)
	copy(handler[8:], "vide")
	entry := make([]byte, 78)
	binary.BigEndian.PutUint16(entry[24:], 1280)
	binary.BigEndian.PutUint16(entry[26:], 720)
	box := visualContextTestMP4Box
	table := box("stbl", box("stsd", []byte{0, 0, 0, 0, 0, 0, 0, 1}, box(codec, entry)))
	return bytes.Join([][]byte{
		box("ftyp", []byte("isom\x00\x00\x00\x00")),
		box("moov", box("mvhd", header), box("trak", box("mdia", box("hdlr", handler), box("minf", table)))),
		box("mdat", []byte(media)),
	}, nil)
}

type visualContextTestVideo struct {
	content     []byte
	durationMs  int
	query       string
	occurrences string
	finalize    string
}

func registerVisualContextTestVideo(t *testing.T, api *editorCatAPI, scope *testenv.Scope, video visualContextTestVideo) visualContextTestRevision {
	t.Helper()
	body := fmt.Sprintf(`{
        "source":"upload","sourceInstance":"manual","screenId":"walkthrough","locale":"en",
        "viewport":{"width":1280,"height":720},"title":"Walkthrough",
        "asset":{"mediaType":"video","contentType":"video/mp4","contentSha256":%q,"byteSize":%d,"durationMs":%d},
        "occurrences":[%s]}`, visualContextTestSHA(string(video.content)), len(video.content), video.durationMs, video.occurrences)
	rec := editorCatRequestScope(api, scope, http.MethodPost,
		editorCatPathFor(scope, "/files/detail/cat/visual-context/captures/revisions"+video.query), body)
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var revision visualContextTestRevision
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &revision))
	return revision
}

func finalizeVisualContextTestVideo(t *testing.T, api *editorCatAPI, scope *testenv.Scope, video visualContextTestVideo) (visualContextTestRevision, *httptest.ResponseRecorder) {
	t.Helper()
	revision := registerVisualContextTestVideo(t, api, scope, video)
	putVisualContextTestRevisionBytes(t, api, scope, revision.Revision.ID, video.content)
	return revision, editorCatRequestScope(api, scope, http.MethodPost,
		visualContextTestRevisionPath(scope, revision.Revision.ID, "finalize"), video.finalize)
}

func readyVisualContextTestVideo(t *testing.T, api *editorCatAPI, scope *testenv.Scope, video visualContextTestVideo) visualContextTestRevision {
	t.Helper()
	revision, rec := finalizeVisualContextTestVideo(t, api, scope, video)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	return revision
}

func visualContextTestRevisionPath(scope *testenv.Scope, revisionID, suffix string) string {
	return editorCatPathFor(scope, "/files/detail/cat/visual-context/captures/revisions/"+revisionID+"/"+suffix)
}

func loadVisualContextTestVideo(t *testing.T, api *editorCatAPI, scope *testenv.Scope, revisionID, locale string) editorCatVisualContextVideo {
	t.Helper()
	rec := editorCatRequestScope(api, scope, http.MethodGet,
		visualContextTestRevisionPath(scope, revisionID, "video?targetLocale="+locale), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Video editorCatVisualContextVideo `json:"video"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	return body.Video
}

func visualContextTestPoster(t *testing.T) (raw []byte, body string) {
	t.Helper()
	var out bytes.Buffer
	require.NoError(t, jpeg.Encode(&out, image.NewRGBA(image.Rect(0, 0, 16, 9)), nil))
	return out.Bytes(), `{"poster":"` + base64.StdEncoding.EncodeToString(out.Bytes()) + `"}`
}

func mustVisualContextTestSubtitleFile(t *testing.T, api *editorCatAPI, scope *testenv.Scope, fileID, sourcePath, content string) {
	t.Helper()
	storedFileID := "file_" + uuid.NewString()
	key := "editor-cat-test/" + storedFileID
	_, _, err := api.objects.Put(t.Context(), objectstore.PutInput{
		Key: key, Body: bytes.NewReader([]byte(content)), Size: int64(len(content)), ContentType: "text/plain",
	})
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `
        insert into stored_files (
            id, organization_id, project_id, role, source_kind,
            storage_provider, storage_key, storage_url, filename, content_type, byte_size, sha256
        ) values ($1,$2,$3,'source','repository_file','r2-primary',$4,$4,$5,'text/plain',$6,'deadbeef')`,
		storedFileID, scope.OrganizationID, scope.ProjectID, key, sourcePath, len(content))
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `
        insert into repository_source_file_versions (
            repository_source_file_id, organization_id, project_id, source_path, stored_file_id
        ) values ($1,$2,$3,$4,$5)`,
		fileID, scope.OrganizationID, scope.ProjectID, sourcePath, storedFileID)
	require.NoError(t, err)
}

func TestEditorCatVisualContextVideoFinalize(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	api.objects = visualContextObjectRegistry(t)
	poster, finalize := visualContextTestPoster(t)
	content := visualContextTestMP4(8000, "avc1", "take one")
	revision := readyVisualContextTestVideo(t, api, scope, visualContextTestVideo{content: content, durationMs: 8000, finalize: finalize})

	video := loadVisualContextTestVideo(t, api, scope, revision.Revision.ID, "fr")
	require.Equal(t, revision.Capture.ID, video.CaptureID)
	require.Equal(t, 8000, video.DurationMs)
	require.Equal(t, "main", video.BranchName)
	require.Contains(t, video.VideoURL, "video.mp4")
	require.NotNil(t, video.PosterURL)
	require.Contains(t, *video.PosterURL, visualContextPosterObjectName)
	require.Empty(t, video.Ranges)
	require.Nil(t, video.Captions)
	require.Equal(t, []string{}, video.CaptionFiles)

	list := listVisualContextTestCaptures(t, api, scope, "")
	require.Len(t, list.Captures, 1)
	require.Equal(t, visualContextMediaVideo, list.Captures[0].Latest.MediaType)
	require.Equal(t, 8000, *list.Captures[0].Latest.DurationMs)
	require.Contains(t, *list.Captures[0].Latest.ThumbnailURL, visualContextPosterObjectName)

	var videoKey, posterKey string
	require.NoError(t, scope.Pool.QueryRow(t.Context(),
		`select object_key, thumbnail_object_key from project_visual_context_asset_revisions where id=$1`, revision.Revision.ID,
	).Scan(&videoKey, &posterKey))
	stored, ok := readVisualContextTestObject(t, api, posterKey)
	require.True(t, ok)
	require.Equal(t, poster, stored)

	// Deleting the capture removes the video and its poster.
	del := editorCatRequestScope(api, scope, http.MethodDelete,
		editorCatPathFor(scope, "/files/detail/cat/visual-context/captures/"+revision.Capture.ID), "")
	require.Equal(t, http.StatusNoContent, del.Code)
	for _, key := range []string{videoKey, posterKey} {
		_, ok := readVisualContextTestObject(t, api, key)
		require.False(t, ok, key)
	}
}

func TestEditorCatVisualContextVideoRefusesInvalidUploads(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	api.objects = visualContextObjectRegistry(t)
	working := readyVisualContextTestVideo(t, api, scope, visualContextTestVideo{
		content: visualContextTestMP4(8000, "avc1", "works"), durationMs: 8000,
	})
	whole := visualContextTestMP4(8000, "avc1", "cut short")
	for _, test := range []struct {
		name, code string
		content    []byte
	}{
		{"not a video", visualContextVideoNotMP4, []byte("<html>not a video</html>")},
		{"cut short", visualContextVideoDamaged, whole[:len(whole)-4]},
		{"codec", visualContextVideoCodec, visualContextTestMP4(8000, "mp4v", "old codec")},
		{"length", visualContextVideoWrongLength, visualContextTestMP4(60_000, "avc1", "longer")},
	} {
		t.Run(test.name, func(t *testing.T) {
			revision, rec := finalizeVisualContextTestVideo(t, api, scope, visualContextTestVideo{content: test.content, durationMs: 8000, finalize: `{}`})
			require.Equal(t, http.StatusUnprocessableEntity, rec.Code, rec.Body.String())
			var body struct {
				Error   string `json:"error"`
				Details struct {
					Problems []previewbundle.Problem `json:"problems"`
				} `json:"details"`
			}
			require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
			require.Equal(t, "visual_context_video_invalid", body.Error)
			require.Equal(t, test.code, body.Details.Problems[0].Code)

			// The refused bytes are gone, and the last recording that works still shows.
			var key string
			require.NoError(t, scope.Pool.QueryRow(t.Context(),
				`select object_key from project_visual_context_asset_revisions where id=$1`, revision.Revision.ID).Scan(&key))
			_, ok := readVisualContextTestObject(t, api, key)
			require.False(t, ok)
			capture := listVisualContextTestCaptures(t, api, scope, "").Captures[0]
			require.Equal(t, working.Revision.ID, capture.Latest.ID)
			require.Equal(t, test.code, capture.Failure.Problems[0].Code)
			rec = editorCatRequestScope(api, scope, http.MethodGet, visualContextTestRevisionPath(scope, revision.Revision.ID, "video"), "")
			require.Equal(t, http.StatusNotFound, rec.Code)
		})
	}

	t.Run("poster", func(t *testing.T) {
		video := visualContextTestVideo{content: visualContextTestMP4(8000, "avc1", "poster"), durationMs: 8000, finalize: `{"poster":"bm90IGFuIGltYWdl"}`}
		revision, rec := finalizeVisualContextTestVideo(t, api, scope, video)
		require.Equal(t, http.StatusBadRequest, rec.Code)
		require.Contains(t, rec.Body.String(), "visual_context_poster_invalid")
		// The upload is kept, so finalizing without the poster works.
		rec = editorCatRequestScope(api, scope, http.MethodPost, visualContextTestRevisionPath(scope, revision.Revision.ID, "finalize"), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.Nil(t, loadVisualContextTestVideo(t, api, scope, revision.Revision.ID, "fr").PosterURL)
	})

	t.Run("size limit", func(t *testing.T) {
		rec := editorCatRequestScope(api, scope, http.MethodPost,
			editorCatPathFor(scope, "/files/detail/cat/visual-context/captures/revisions"), fmt.Sprintf(`{
            "source":"upload","sourceInstance":"manual","screenId":"big","locale":"en","viewport":{"width":1280,"height":720},
            "asset":{"mediaType":"video","contentType":"video/mp4","contentSha256":%q,"byteSize":%d,"durationMs":1000},
            "occurrences":[]}`, visualContextTestSHA("big"), visualcapture.MaxVideoBytes+1))
		require.Equal(t, http.StatusRequestEntityTooLarge, rec.Code)
	})
}

func TestEditorCatVisualContextVideoRanges(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	api.objects = visualContextObjectRegistry(t)
	file := mustEditorCatSourceFile(t, scope, "locales/en.json")
	cta := mustEditorCatKey(t, scope, file, "cta", "Buy now")
	title := mustEditorCatKey(t, scope, file, "title", "Pricing")
	mustVisualContextBranch(t, scope, "feature")
	branchFile := mustEditorCatSourceFileOnBranch(t, scope, "locales/en.json", "feature")
	branchKey := mustEditorCatBranchKey(t, scope, branchFile, "feature", "cta", "Buy it")
	first := readyVisualContextTestVideo(t, api, scope, visualContextTestVideo{
		content: visualContextTestMP4(8000, "avc1", "one"), durationMs: 8000,
		occurrences: `{"key":"title","startMs":0,"endMs":2000}`,
	})
	path := visualContextTestRevisionPath(scope, first.Revision.ID, "ranges")
	add := func(keyID string, start, end int) *httptest.ResponseRecorder {
		return editorCatRequestScope(api, scope, http.MethodPost, path,
			fmt.Sprintf(`{"translationKeyId":%q,"startMs":%d,"endMs":%d}`, keyID, start, end))
	}
	parse := func(rec *httptest.ResponseRecorder) []editorCatVisualContextVideoRange {
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			Ranges []editorCatVisualContextVideoRange `json:"ranges"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		return body.Ranges
	}

	require.Len(t, parse(add(cta, 6000, 8000)), 2)
	// The same range again is not a second one; the string can be on screen twice.
	require.Len(t, parse(add(cta, 6000, 8000)), 2)
	ranges := parse(add(cta, 1000, 3000))
	require.Len(t, ranges, 3)
	require.Equal(t, []string{title, cta, cta}, []string{ranges[0].TranslationKeyID, ranges[1].TranslationKeyID, ranges[2].TranslationKeyID})
	require.Equal(t, "Buy now", ranges[1].SourceText)

	for _, span := range [][2]int{{-1, 10}, {10, 10}, {20, 10}, {0, 8001}} {
		require.Equal(t, http.StatusBadRequest, add(cta, span[0], span[1]).Code, span)
	}
	require.Equal(t, http.StatusNotFound, add(branchKey, 0, 10).Code, "another branch's string")
	require.Equal(t, http.StatusNotFound, add(uuid.NewString(), 0, 10).Code)

	_, assets := lookupVisualContextTestAssets(t, api, scope, cta)
	require.Len(t, assets, 1)
	require.Len(t, assets[0].Occurrences, 2)
	require.Nil(t, assets[0].CaptionSourcePath)

	// A new take keeps the ranges that fit in it.
	second := readyVisualContextTestVideo(t, api, scope, visualContextTestVideo{
		content: visualContextTestMP4(5000, "avc1", "two"), durationMs: 5000,
	})
	require.Equal(t, first.Capture.ID, second.Capture.ID)
	carried := loadVisualContextTestVideo(t, api, scope, second.Revision.ID, "").Ranges
	require.Len(t, carried, 2)
	require.Equal(t, 2000, carried[0].EndMs)
	require.Equal(t, 3000, carried[1].EndMs)

	removed := editorCatRequestScope(api, scope, http.MethodDelete, path+"/"+ranges[2].ID, "")
	require.Len(t, parse(removed), 2)
	// Another revision's range is not removed through this one.
	require.Len(t, parse(editorCatRequestScope(api, scope, http.MethodDelete, path+"/"+carried[0].ID, "")), 2)
	require.Len(t, loadVisualContextTestVideo(t, api, scope, second.Revision.ID, "").Ranges, 2)

	_, err := scope.Pool.Exec(t.Context(),
		`update project_branches set is_protected = true where project_id = $1 and name = 'main'`, scope.ProjectID)
	require.NoError(t, err)
	require.Equal(t, http.StatusConflict, add(cta, 0, 10).Code)
}

func lookupVisualContextTestCaptions(t *testing.T, api *editorCatAPI, scope *testenv.Scope, keyID string) []editorCatVisualContextAsset {
	t.Helper()
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/visual-context"),
		`{"sourcePath":"captions/en.srt","externalStringId":"`+keyID+`"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		VisualContext struct {
			Assets []editorCatVisualContextAsset `json:"assets"`
		} `json:"visualContext"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	return body.VisualContext.Assets
}

const visualContextTestSRT = `1
00:00:00,000 --> 00:00:02,000
OK

2
00:00:02,000 --> 00:00:04,000
Open the menu

3
00:00:05,000 --> 00:00:07,000
OK
`

func TestEditorCatVisualContextVideoCaptions(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	api.objects = visualContextObjectRegistry(t)
	file := mustEditorCatSourceFile(t, scope, "captions/en.srt")
	mustEditorCatSourceFile(t, scope, "locales/en.json")
	first := mustEditorCatKey(t, scope, file, "srt.0001", "OK")
	mustEditorCatKey(t, scope, file, "srt.0002", "Open the menu")
	third := mustEditorCatKey(t, scope, file, "srt.0003", "OK")
	_, err := scope.Pool.Exec(t.Context(), `
        insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text)
        values ($1,$2,$3,'fr','D''accord'), ($1,$2,$4,'fr','Valider')`, scope.OrganizationID, scope.ProjectID, first, third)
	require.NoError(t, err)
	_, finalize := visualContextTestPoster(t)
	revision := readyVisualContextTestVideo(t, api, scope, visualContextTestVideo{
		content: visualContextTestMP4(8000, "avc1", "one"), durationMs: 8000, finalize: finalize,
	})
	setCaptions := func(body string) int {
		return editorCatRequestScope(api, scope, http.MethodPut,
			editorCatPathFor(scope, "/files/detail/cat/visual-context/captures/"+revision.Capture.ID+"/captions"), body).Code
	}

	assets := lookupVisualContextTestCaptions(t, api, scope, first)
	require.Empty(t, assets)
	require.Equal(t, http.StatusBadRequest, setCaptions(`{"sourcePath":"locales/en.json"}`))
	require.Equal(t, http.StatusNotFound, setCaptions(`{"sourcePath":"captions/missing.srt"}`))
	require.Equal(t, http.StatusOK, setCaptions(`{"sourcePath":"captions/en.srt"}`))

	// The file's bytes cannot be read: the video still loads.
	video := loadVisualContextTestVideo(t, api, scope, revision.Revision.ID, "fr")
	require.Equal(t, []string{"captions/en.srt"}, video.CaptionFiles)
	require.Equal(t, visualContextCaptionsUnavailable, video.Captions.Status)
	require.Empty(t, video.Captions.Cues)

	mustVisualContextTestSubtitleFile(t, api, scope, file, "captions/en.srt", visualContextTestSRT)
	video = loadVisualContextTestVideo(t, api, scope, revision.Revision.ID, "fr")
	require.Equal(t, visualContextCaptionsReady, video.Captions.Status)
	require.Len(t, video.Captions.Cues, 3)
	// Two cues with the same text keep their own string, times and translation.
	cues := video.Captions.Cues
	require.Equal(t, first, *cues[0].TranslationKeyID)
	require.Equal(t, "D'accord", *cues[0].TargetText)
	require.Equal(t, 0, cues[0].StartMs)
	require.Nil(t, cues[1].TargetText)
	require.Equal(t, third, *cues[2].TranslationKeyID)
	require.Equal(t, "Valider", *cues[2].TargetText)
	require.Equal(t, 5000, cues[2].StartMs)
	require.Empty(t, video.Ranges, "captions are not recorded text")

	// A large file is read to its last cue, and one over the limit is never cut short.
	largeSRT := func(size int) string {
		return "1\n00:00:00,000 --> 00:00:01,000\n" + strings.Repeat("a", size) + "\n\n2\n00:00:02,000 --> 00:00:03,000\nLast\n"
	}
	mustVisualContextTestSubtitleFile(t, api, scope, file, "captions/en.srt", largeSRT(editorCatBodyLimit))
	video = loadVisualContextTestVideo(t, api, scope, revision.Revision.ID, "fr")
	require.Equal(t, visualContextCaptionsReady, video.Captions.Status)
	require.Len(t, video.Captions.Cues, 2)
	mustVisualContextTestSubtitleFile(t, api, scope, file, "captions/en.srt", largeSRT(visualContextCaptionsMaxBytes))
	video = loadVisualContextTestVideo(t, api, scope, revision.Revision.ID, "fr")
	require.Equal(t, visualContextCaptionsUnavailable, video.Captions.Status)
	require.Empty(t, video.Captions.Cues)

	// A caption string finds the video without being on screen in the recording.
	assets = lookupVisualContextTestCaptions(t, api, scope, third)
	require.Len(t, assets, 1)
	require.Equal(t, "captions/en.srt", *assets[0].CaptionSourcePath)
	require.Empty(t, assets[0].Occurrences)
	require.NotNil(t, assets[0].FallbackImageURL, "the poster stands in when the video cannot load")
	require.Contains(t, *assets[0].FallbackImageURL, visualContextPosterObjectName)

	// So does the same file's string on a version branch.
	mustVisualContextBranch(t, scope, "feature")
	branchFile := mustEditorCatSourceFileOnBranch(t, scope, "captions/en.srt", "feature")
	branchKey := mustEditorCatBranchKey(t, scope, branchFile, "feature", "srt.0001", "OK")
	assets = lookupVisualContextTestCaptions(t, api, scope, branchKey)
	require.Len(t, assets, 1)

	// A new recording keeps the captions; null removes them.
	second := readyVisualContextTestVideo(t, api, scope, visualContextTestVideo{
		content: visualContextTestMP4(6000, "avc1", "two"), durationMs: 6000,
	})
	require.NotNil(t, loadVisualContextTestVideo(t, api, scope, second.Revision.ID, "fr").Captions)
	require.Equal(t, http.StatusOK, setCaptions(`{"sourcePath":null}`))
	require.Nil(t, loadVisualContextTestVideo(t, api, scope, second.Revision.ID, "fr").Captions)
}

func TestEditorCatVisualContextVideoAccess(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	api.objects = visualContextObjectRegistry(t)
	file := mustEditorCatSourceFile(t, scope, "locales/en.json")
	key := mustEditorCatKey(t, scope, file, "cta", "Buy now")
	revision := readyVisualContextTestVideo(t, api, scope, visualContextTestVideo{
		content: visualContextTestMP4(8000, "avc1", "one"), durationMs: 8000,
	})

	other, otherScope := editorCatTestAPI(t, "admin")
	other.objects = api.objects
	rec := editorCatRequestScope(other, otherScope, http.MethodGet, visualContextTestRevisionPath(otherScope, revision.Revision.ID, "video"), "")
	require.Equal(t, http.StatusNotFound, rec.Code, "another organization's video")

	// A member reads the project but does not edit it.
	api.membership = scope.Membership("member")
	scope.MustTeam(t, "default", "Default", "member")
	loadVisualContextTestVideo(t, api, scope, revision.Revision.ID, "fr")
	rec = editorCatRequestScope(api, scope, http.MethodPost, visualContextTestRevisionPath(scope, revision.Revision.ID, "ranges"),
		fmt.Sprintf(`{"translationKeyId":%q,"startMs":0,"endMs":10}`, key))
	require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
	rec = editorCatRequestScope(api, scope, http.MethodPut,
		editorCatPathFor(scope, "/files/detail/cat/visual-context/captures/"+revision.Capture.ID+"/captions"), `{"sourcePath":null}`)
	require.Equal(t, http.StatusForbidden, rec.Code)
}
