package crowdin

import (
	"context"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

// crowdinItem and crowdinItems wrap values the way every Crowdin response does.
func crowdinItem(value map[string]any) map[string]any { return map[string]any{"data": value} }

func crowdinItems(values ...map[string]any) map[string]any {
	rows := make([]any, 0, len(values))
	for _, value := range values {
		rows = append(rows, crowdinItem(value))
	}
	return map[string]any{"data": rows}
}

func stubBranch(t *testing.T, mux *http.ServeMux) {
	t.Helper()
	mux.HandleFunc("/api/v2/projects/123/branches", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(t, w, crowdinItems(map[string]any{"id": 9, "name": "dev"}))
	})
}

func TestCrowdinListTasks(t *testing.T) {
	client, mux, teardown := newCrowdinHTTPClientForTest(t)
	defer teardown()
	mux.HandleFunc("/api/v2/projects/123/tasks", func(w http.ResponseWriter, r *http.Request) {
		assertRequest(t, r, http.MethodGet, "/api/v2/projects/123/tasks?limit=500&status=todo%2Cin_progress")
		writeJSON(t, w, crowdinItems(map[string]any{
			"id": 2, "title": "Launch", "status": "todo", "targetLanguageId": "fr", "deadline": nil,
			"progress": map[string]any{"total": 10, "done": 4, "percent": 40},
		}))
	})
	got, err := client.ListTasks(context.Background(), "123", []string{"todo", "in_progress"})
	if err != nil || !reflect.DeepEqual(got, []Task{{ID: 2, Title: "Launch", Status: "todo", LanguageID: "fr", Percent: 40}}) {
		t.Fatalf("tasks = %+v, %v", got, err)
	}
}

func TestCrowdinCreateTaskScopes(t *testing.T) {
	base := TaskCreateInput{ProjectID: "123", Title: " Launch ", Language: "fr", Type: "translate"}
	tests := []struct {
		name   string
		change func(*TaskCreateInput)
		want   map[string]any
	}{
		{"files", func(in *TaskCreateInput) {
			in.FilePaths, in.Description, in.Deadline = []string{"/src/messages.json"}, "D", "2026-01-31T17:00:00+00:00"
		}, map[string]any{"title": "Launch", "languageId": "fr", "type": 0, "fileIds": []int{17}, "description": "D", "deadline": "2026-01-31T17:00:00+00:00"}},
		{
			"strings", func(in *TaskCreateInput) { in.StringIDs, in.Type = []int{4, 5}, "proofread" },
			map[string]any{"title": "Launch", "languageId": "fr", "type": 1, "stringIds": []int{4, 5}},
		},
		{
			"branch", func(in *TaskCreateInput) { in.Branch = "dev" },
			map[string]any{"title": "Launch", "languageId": "fr", "type": 0, "branchIds": []int{9}},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			client, mux, teardown := newCrowdinHTTPClientForTest(t)
			defer teardown()
			stubResolveFrench(t, mux)
			stubBranch(t, mux)
			stubProjectFiles(t, mux, []ProjectFile{{ID: 17, Name: "messages.json", Path: "/src/messages.json"}})
			mux.HandleFunc("/api/v2/projects/123/tasks", func(w http.ResponseWriter, r *http.Request) {
				assertJSONBody(t, r, tt.want)
				w.WriteHeader(http.StatusCreated)
				writeJSON(t, w, crowdinItem(map[string]any{"id": 2, "title": "Launch", "status": "todo"}))
			})
			in := base
			tt.change(&in)
			if got, err := client.CreateTask(context.Background(), in); err != nil || got.ID != 2 {
				t.Fatalf("task = %+v, %v", got, err)
			}
		})
	}
}

func TestCrowdinScreenshots(t *testing.T) {
	client, mux, teardown := newCrowdinHTTPClientForTest(t)
	defer teardown()
	image := filepath.Join(t.TempDir(), "home.png")
	if err := os.WriteFile(image, []byte("image"), 0o600); err != nil {
		t.Fatal(err)
	}
	stubBranch(t, mux)
	stubProjectFiles(t, mux, []ProjectFile{{ID: 17, Name: "messages.json", Path: "/messages.json"}})
	mux.HandleFunc("/api/v2/storages", func(w http.ResponseWriter, r *http.Request) {
		if got := r.Header.Get("Crowdin-API-FileName"); got != "home.png" {
			t.Errorf("file name = %q", got)
		}
		writeJSON(t, w, crowdinItem(map[string]any{"id": 61, "fileName": "home.png"}))
	})
	row := map[string]any{"id": 3, "name": "home.png", "webUrl": "https://x/3", "tagsCount": 2}
	var wantBody map[string]any
	mux.HandleFunc("/api/v2/projects/123/screenshots", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet {
			writeJSON(t, w, crowdinItems(row))
			return
		}
		assertJSONBody(t, r, wantBody)
		w.WriteHeader(http.StatusCreated)
		writeJSON(t, w, crowdinItem(row))
	})
	ctx := context.Background()
	want := Screenshot{ID: 3, Name: "home.png", URL: "https://x/3", TagsCount: 2}
	for _, tt := range []struct {
		in   ScreenshotUploadInput
		body map[string]any
	}{
		{ScreenshotUploadInput{Name: "Home", Branch: "dev"}, map[string]any{"storageId": 61, "name": "Home"}},
		{ScreenshotUploadInput{AutoTag: true}, map[string]any{"storageId": 61, "name": "home.png", "autoTag": true}},
		{ScreenshotUploadInput{AutoTag: true, FilePath: "messages.json"}, map[string]any{"storageId": 61, "name": "home.png", "autoTag": true, "fileId": 17}},
		{ScreenshotUploadInput{AutoTag: true, Branch: "dev"}, map[string]any{"storageId": 61, "name": "home.png", "autoTag": true, "branchId": 9}},
	} {
		wantBody = tt.body
		tt.in.ProjectID, tt.in.ImagePath = "123", image
		if got, err := client.UploadScreenshot(ctx, tt.in); err != nil || got != want {
			t.Fatalf("upload = %+v, %v", got, err)
		}
	}
	if got, err := client.ListScreenshots(ctx, "123"); err != nil || !reflect.DeepEqual(got, []Screenshot{want}) {
		t.Fatalf("list = %+v, %v", got, err)
	}
}

func TestCrowdinStringComments(t *testing.T) {
	client, mux, teardown := newCrowdinHTTPClientForTest(t)
	defer teardown()
	stubResolveFrench(t, mux)
	row := map[string]any{"id": 5, "stringId": 4, "languageId": "fr", "type": "issue", "issueType": "source_mistake", "issueStatus": "unresolved", "text": "Why?"}
	mux.HandleFunc("/api/v2/projects/123/comments", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet {
			assertRequest(t, r, http.MethodGet, "/api/v2/projects/123/comments?issueStatus=unresolved&limit=500&stringId=4&type=issue")
			writeJSON(t, w, crowdinItems(row))
			return
		}
		assertJSONBody(t, r, map[string]any{"text": "Why?", "stringId": 4, "targetLanguageId": "fr", "type": "issue", "issueType": "source_mistake"})
		w.WriteHeader(http.StatusCreated)
		writeJSON(t, w, crowdinItem(row))
	})
	ctx := context.Background()
	want := StringComment{ID: 5, StringID: 4, LanguageID: "fr", Type: "issue", IssueType: "source_mistake", IssueStatus: "unresolved", Text: "Why?"}
	if got, err := client.ListStringComments(ctx, StringCommentListInput{ProjectID: "123", StringID: 4, Type: "issue", IssueStatus: "unresolved"}); err != nil || !reflect.DeepEqual(got, []StringComment{want}) {
		t.Fatalf("list = %+v, %v", got, err)
	}
	if got, err := client.CreateStringComment(ctx, StringCommentCreateInput{ProjectID: "123", StringID: 4, Language: "fr", Text: "Why?", Type: "issue", IssueType: "source_mistake"}); err != nil || got != want {
		t.Fatalf("create = %+v, %v", got, err)
	}
}

func TestCrowdinListMTEnginesPages(t *testing.T) {
	client, mux, teardown := newCrowdinHTTPClientForTest(t)
	defer teardown()
	mux.HandleFunc("/api/v2/mts", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Get("offset") == "500" {
			writeJSON(t, w, crowdinItems(map[string]any{"id": 501, "name": "DeepL", "type": "deepl", "supportedLanguageIds": []string{"fr"}}))
			return
		}
		page := make([]map[string]any, pageLimit)
		for i := range page {
			page[i] = map[string]any{"id": i + 1}
		}
		writeJSON(t, w, crowdinItems(page...))
	})
	got, err := client.ListMTEngines(context.Background())
	if err != nil || len(got) != 501 || !reflect.DeepEqual(got[500], MTEngine{ID: 501, Name: "DeepL", Type: "deepl", Languages: []string{"fr"}}) {
		t.Fatalf("got %d engines, %v", len(got), err)
	}
}

func TestCrowdinDeleteCollaborationItems(t *testing.T) {
	client, mux, teardown := newCrowdinHTTPClientForTest(t)
	defer teardown()
	var deleted []string
	mux.HandleFunc("/api/v2/projects/123/", func(w http.ResponseWriter, r *http.Request) {
		deleted = append(deleted, r.Method+" "+r.URL.Path)
		w.WriteHeader(http.StatusNoContent)
	})
	ctx := context.Background()
	for _, remove := range []func(context.Context, string, int) error{client.DeleteTask, client.DeleteScreenshot, client.DeleteStringComment} {
		if err := remove(ctx, "123", 7); err != nil {
			t.Error(err)
		}
		if err := remove(ctx, "123", 0); err == nil || !strings.Contains(err.Error(), "id must be positive") {
			t.Errorf("err = %v", err)
		}
		if err := remove(ctx, "abc", 7); err == nil {
			t.Error("expected an error for a bad project id")
		}
	}
	want := []string{"DELETE /api/v2/projects/123/tasks/7", "DELETE /api/v2/projects/123/screenshots/7", "DELETE /api/v2/projects/123/comments/7"}
	if !reflect.DeepEqual(deleted, want) {
		t.Fatalf("deleted = %v", deleted)
	}
}

func second[T any](_ T, err error) error { return err }

func TestCrowdinCollaborationInputErrors(t *testing.T) {
	client, mux, teardown := newCrowdinHTTPClientForTest(t)
	defer teardown()
	stubResolveFrench(t, mux)
	stubBranch(t, mux)
	stubProjectFiles(t, mux, nil)
	ctx := context.Background()
	task := func(change func(*TaskCreateInput)) error {
		in := TaskCreateInput{ProjectID: "123", Title: "T", Language: "fr", Type: "translate", StringIDs: []int{1}}
		change(&in)
		return second(client.CreateTask(ctx, in))
	}
	comment := func(change func(*StringCommentCreateInput)) error {
		in := StringCommentCreateInput{ProjectID: "123", StringID: 1, Language: "fr", Text: "a"}
		change(&in)
		return second(client.CreateStringComment(ctx, in))
	}
	var none *HTTPClient
	tests := []struct {
		want string
		err  error
	}{
		{"client is nil", second(none.ListTasks(ctx, "123", nil))},
		{"client is nil", second(none.ListMTEngines(ctx))},
		{"unknown status", second(client.ListTasks(ctx, "123", []string{"open"}))},
		{"unknown type", task(func(in *TaskCreateInput) { in.Type = "review" })},
		{"title is required", task(func(in *TaskCreateInput) { in.Title = " " })},
		{"language is required", task(func(in *TaskCreateInput) { in.Language = " " })},
		{"not both", task(func(in *TaskCreateInput) { in.FilePaths = []string{"a.json"} })},
		{"a file, string id or branch is required", task(func(in *TaskCreateInput) { in.StringIDs = nil })},
		{"a.json", task(func(in *TaskCreateInput) { in.StringIDs, in.FilePaths = nil, []string{"a.json"} })},
		{`branch "old" not found`, task(func(in *TaskCreateInput) { in.StringIDs, in.Branch = nil, "old" })},
		{"must be a .jpg", second(client.UploadScreenshot(ctx, ScreenshotUploadInput{ProjectID: "123", ImagePath: "a.txt"}))},
		{"only be used with auto-tag", second(client.UploadScreenshot(ctx, ScreenshotUploadInput{ProjectID: "123", ImagePath: "a.png", FilePath: "a.json"}))},
		{"a.json", second(client.UploadScreenshot(ctx, ScreenshotUploadInput{ProjectID: "123", ImagePath: "a.png", FilePath: "a.json", AutoTag: true}))},
		{`branch "old" not found`, second(client.UploadScreenshot(ctx, ScreenshotUploadInput{ProjectID: "123", ImagePath: "a.png", Branch: "old", AutoTag: true}))},
		{"open local file", second(client.UploadScreenshot(ctx, ScreenshotUploadInput{ProjectID: "123", ImagePath: "missing.png"}))},
		{"unknown type", second(client.ListStringComments(ctx, StringCommentListInput{ProjectID: "123", Type: "x"}))},
		{"unknown issue status", second(client.ListStringComments(ctx, StringCommentListInput{ProjectID: "123", IssueStatus: "x"}))},
		{"needs type issue", second(client.ListStringComments(ctx, StringCommentListInput{ProjectID: "123", Type: "comment", IssueStatus: "resolved"}))},
		{"string id must be positive", comment(func(in *StringCommentCreateInput) { in.StringID = 0 })},
		{"text is required", comment(func(in *StringCommentCreateInput) { in.Text = " " })},
		{"language is required", comment(func(in *StringCommentCreateInput) { in.Language = "" })},
		{"unknown type", comment(func(in *StringCommentCreateInput) { in.Type = "x" })},
		{"unknown issue type", comment(func(in *StringCommentCreateInput) { in.Type, in.IssueType = "issue", "x" })},
		{"needs type issue", comment(func(in *StringCommentCreateInput) { in.IssueType = "source_mistake" })},
	}
	for i, tt := range tests {
		if tt.err == nil || !strings.Contains(tt.err.Error(), tt.want) {
			t.Errorf("case %d: err = %v, want %q", i, tt.err, tt.want)
		}
	}
}

func TestCrowdinCollaborationReturnsAPIErrors(t *testing.T) {
	client, mux, teardown := newCrowdinHTTPClientForTest(t)
	defer teardown()
	stubResolveFrench(t, mux)
	image := filepath.Join(t.TempDir(), "home.png")
	if err := os.WriteFile(image, []byte("image"), 0o600); err != nil {
		t.Fatal(err)
	}
	mux.HandleFunc("/api/v2/storages", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(t, w, crowdinItem(map[string]any{"id": 61}))
	})
	denied := func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusForbidden)
		_, _ = fmt.Fprint(w, `{"error":{"message":"denied","code":403}}`)
	}
	mux.HandleFunc("/api/v2/projects/123/", denied)
	mux.HandleFunc("/api/v2/mts", denied)
	ctx := context.Background()
	for name, err := range map[string]error{
		"task list":         second(client.ListTasks(ctx, "123", nil)),
		"task create":       second(client.CreateTask(ctx, TaskCreateInput{ProjectID: "123", Title: "T", Language: "fr", Type: "translate", StringIDs: []int{1}})),
		"task delete":       client.DeleteTask(ctx, "123", 1),
		"screenshot list":   second(client.ListScreenshots(ctx, "123")),
		"screenshot upload": second(client.UploadScreenshot(ctx, ScreenshotUploadInput{ProjectID: "123", ImagePath: image})),
		"screenshot delete": client.DeleteScreenshot(ctx, "123", 1),
		"comment list":      second(client.ListStringComments(ctx, StringCommentListInput{ProjectID: "123"})),
		"comment create":    second(client.CreateStringComment(ctx, StringCommentCreateInput{ProjectID: "123", StringID: 1, Language: "fr", Text: "a"})),
		"comment delete":    client.DeleteStringComment(ctx, "123", 1),
		"mt list":           second(client.ListMTEngines(ctx)),
	} {
		if err == nil || !strings.HasPrefix(err.Error(), "crowdin "+name+": ") || !strings.Contains(err.Error(), "denied") {
			t.Errorf("%s: err = %v", name, err)
		}
	}
}

func TestApplyPreTranslationWithMTEngine(t *testing.T) {
	client, mux, teardown := newCrowdinHTTPClientForTest(t)
	defer teardown()
	stubResolveFrench(t, mux)
	mux.HandleFunc("/api/v2/projects/123/pre-translations", func(w http.ResponseWriter, r *http.Request) {
		assertJSONBody(t, r, map[string]any{"languageIds": []string{"fr"}, "directoryIds": []int{8}, "method": "mt", "engineId": 12})
		w.WriteHeader(http.StatusAccepted)
		writeJSON(t, w, crowdinItem(map[string]any{"identifier": "pre-1", "status": "finished", "progress": 100}))
	})
	got, err := client.ApplyPreTranslationAndWait(context.Background(), PreTranslationInput{ProjectID: "123", Languages: []string{"fr"}, DirectoryID: 8, EngineID: 12})
	if err != nil || got.Status != "finished" {
		t.Fatalf("result = %+v, %v", got, err)
	}
}
