package main

import (
	"encoding/json"
	"net/http"
	"net/url"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestEditorCatImageComments(t *testing.T) {
	api, scope := editorCatTestAPI(t, "reviewer")
	fileID := mustEditorCatSourceFile(t, scope, "hero.png")
	otherFileID := mustEditorCatSourceFile(t, scope, "footer.png")
	textFileID := mustEditorCatSourceFile(t, scope, "a.json")
	mustEditorCatKey(t, scope, textFileID, "hello", "Hello")

	commentsPath := editorCatPathFor(scope, "/files/detail/cat/comments")
	type comment struct {
		ID         string  `json:"externalCommentId"`
		Text       string  `json:"text"`
		ParentID   *string `json:"parentCommentId"`
		ResolvedAt *string `json:"resolvedAt"`
	}
	post := func(segmentID, sourcePath, text, parentID string) (int, string) {
		t.Helper()
		body := map[string]any{"sourcePath": sourcePath, "targetLocale": "fr-FR", "externalStringId": segmentID, "text": text}
		if parentID != "" {
			body["parentCommentId"] = parentID
		}
		payload, err := json.Marshal(body)
		require.NoError(t, err)
		rec := editorCatRequestScope(api, scope, http.MethodPost, commentsPath, string(payload))
		var out struct {
			Comment comment `json:"comment"`
		}
		_ = json.Unmarshal(rec.Body.Bytes(), &out)
		return rec.Code, out.Comment.ID
	}
	list := func(segmentID, sourcePath, locale string) []comment {
		t.Helper()
		rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope,
			"/files/detail/cat/segments/"+segmentID+"/comments?sourcePath="+sourcePath+"&targetLocale="+locale), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var out struct {
			Comments []comment `json:"comments"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &out))
		return out.Comments
	}
	queuedBy := func(filter string) int {
		t.Helper()
		rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope,
			"/files/detail/cat?sourcePath=hero.png&targetLocale=fr-FR&queueAdvanced="+
				url.QueryEscape(filter)), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var out struct {
			File struct {
				Segments []json.RawMessage `json:"segments"`
			} `json:"contentEditorFile"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &out))
		return len(out.File.Segments)
	}
	queued := func(comments string) int {
		t.Helper()
		return queuedBy(`{"comments":"` + comments + `"}`)
	}

	require.Zero(t, queued("with"))
	require.Equal(t, 1, queued("without"))

	code, rootID := post(fileID, "hero.png", "Is the badge translated?", "")
	require.Equal(t, http.StatusOK, code)
	code, replyID := post(fileID, "hero.png", "It is now", rootID)
	require.Equal(t, http.StatusOK, code)
	require.Equal(t, 1, queued("with"))
	require.Zero(t, queued("without"))
	require.Equal(t, 1, queuedBy(`{"commentText":"BADGE"}`))
	require.Zero(t, queuedBy(`{"commentText":"banner"}`))

	got := list(fileID, "hero.png", "fr-FR")
	require.Len(t, got, 2)
	require.Equal(t, rootID, got[0].ID)
	require.Equal(t, replyID, got[1].ID)
	require.Equal(t, rootID, *got[1].ParentID)
	require.Empty(t, list(fileID, "hero.png", "de-DE"), "a comment belongs to one language")
	require.Empty(t, list(otherFileID, "footer.png", "fr-FR"))

	rec := editorCatRequestScope(api, scope, http.MethodPatch, commentsPath+"/"+rootID+"/resolve", "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.NotNil(t, list(fileID, "hero.png", "fr-FR")[0].ResolvedAt)
	rec = editorCatRequestScope(api, scope, http.MethodPatch, commentsPath+"/"+rootID+"/reopen", "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Nil(t, list(fileID, "hero.png", "fr-FR")[0].ResolvedAt)

	code, _ = post(otherFileID, "footer.png", "Wrong thread", rootID)
	require.Equal(t, http.StatusNotFound, code, "a reply stays on its image")
	code, _ = post(otherFileID, "hero.png", "Wrong path", "")
	require.Equal(t, http.StatusNotFound, code)
	code, _ = post(textFileID, "a.json", "On a file of strings", "")
	require.Equal(t, http.StatusNotFound, code)

	_, foreign := editorCatTestAPI(t, "reviewer")
	foreignFileID := mustEditorCatSourceFile(t, foreign, "hero.png")
	code, _ = post(foreignFileID, "hero.png", "Another workspace's image", "")
	require.Equal(t, http.StatusNotFound, code)

	mustProtectEditorCatMain(t, scope)
	code, _ = post(fileID, "hero.png", "On a protected branch", "")
	require.Equal(t, http.StatusConflict, code)
}

func TestEditorCatImageSourceOutdated(t *testing.T) {
	api, scope := editorCatTestAPI(t, "reviewer")
	api.objects = visualContextObjectRegistry(t)
	fileID := mustEditorCatSourceFile(t, scope, "hero.png")
	storedFileID := mustEditorCatRepositoryImage(t, api, scope, fileID, "hero.png", mustVisualContextPNG(t, 4, 4))
	_, err := scope.Pool.Exec(t.Context(), `
        insert into project_image_variants (
            organization_id, project_id, repository_source_file_id, source_path, target_locale, status, stored_file_id
        ) values ($1,$2,$3,'hero.png','fr-FR','needs_review',$4)`,
		scope.OrganizationID, scope.ProjectID, fileID, storedFileID)
	require.NoError(t, err)
	outdated := func() bool {
		t.Helper()
		rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope,
			"/files/detail/cat/segments/"+fileID+"/target?sourcePath=hero.png&targetLocale=fr-FR"), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var out struct {
			Target struct {
				SourceOutdated bool `json:"sourceOutdated"`
			} `json:"target"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &out))
		return out.Target.SourceOutdated
	}
	mark := func() {
		t.Helper()
		_, err := scope.Pool.Exec(t.Context(), `update project_image_variants set source_outdated=true where project_id=$1`, scope.ProjectID)
		require.NoError(t, err)
	}

	require.False(t, outdated())
	mark()
	require.True(t, outdated())

	rec := editorCatRequestScope(api, scope, http.MethodPatch, editorCatPathFor(scope, "/files/detail/cat/images/status"),
		`{"sourcePath":"hero.png","targetLocale":"fr-FR","status":"approved"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.False(t, outdated(), "approving again confirms the image for the new source")

	_, err = scope.Pool.Exec(t.Context(), `update project_image_variants set status='needs_review' where project_id=$1`, scope.ProjectID)
	require.NoError(t, err)
	mark()
	newStoredFileID := mustEditorCatRepositoryImage(t, api, scope, fileID, "hero.png", mustVisualContextPNG(t, 5, 5))
	_, err = scope.Pool.Exec(t.Context(), `update project_image_variants set stored_file_id=$2 where project_id=$1`, scope.ProjectID, newStoredFileID)
	require.NoError(t, err)
	require.False(t, outdated(), "a new translated image is made for the new source")
}

func TestEditorCatLottieSourceURL(t *testing.T) {
	api, scope := editorCatTestAPI(t, "reviewer")
	api.objects = visualContextObjectRegistry(t)
	const textKey = "layers[0].t.d.k[0].s.t"
	for _, tc := range []struct {
		path string
		keys []string
		want bool
	}{
		{"welcome.json", []string{textKey, "assets[1].layers[2].t.d.k[0].s.t"}, true},
		{"welcome.lottie", []string{textKey}, true},
		{"plain.json", []string{"title"}, false},
		{"mixed.json", []string{textKey, "title"}, false},
	} {
		t.Run(tc.path, func(t *testing.T) {
			fileID := mustEditorCatSourceFile(t, scope, tc.path)
			for _, key := range tc.keys {
				mustEditorCatKey(t, scope, fileID, key, "Hello "+key)
			}
			storedFileID := mustEditorCatRepositoryImage(t, api, scope, fileID, tc.path, []byte(`{"layers":[]}`))
			rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope,
				"/files/detail/cat?sourcePath="+tc.path+"&targetLocale=fr-FR"), "")
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			if tc.want {
				require.Regexp(t, `"lottieSourceUrl":"[^"]*`+storedFileID+`"`, rec.Body.String())
			} else {
				require.NotContains(t, rec.Body.String(), "lottieSourceUrl")
			}
		})
	}
}
