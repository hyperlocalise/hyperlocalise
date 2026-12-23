package lokalise

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

const pngHeader = "\x89PNG\r\n\x1a\n"

func assertLokaliseBody(t *testing.T, r *http.Request, want string) {
	t.Helper()
	raw, err := io.ReadAll(r.Body)
	if err != nil {
		t.Fatal(err)
	}
	var gotValue, wantValue any
	if err := json.Unmarshal(raw, &gotValue); err != nil {
		t.Errorf("body %q: %v", raw, err)
		return
	}
	if err := json.Unmarshal([]byte(want), &wantValue); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(gotValue, wantValue) {
		t.Errorf("%s %s body = %s, want %s", r.Method, r.URL.Path, raw, want)
	}
}

func TestListTasksPagesAndFilters(t *testing.T) {
	setLimit(t, &lokaliseAdminPageLimit, 1)
	client := newLokaliseTestClient(t, func(w http.ResponseWriter, r *http.Request) {
		query := r.URL.Query()
		if r.URL.Path != "/projects/p:dev/tasks" || query.Get("filter_title") != "Launch" || query.Get("filter_statuses") != "created,in_progress" {
			t.Errorf("request = %s", r.URL)
		}
		if query.Get("page") == "1" {
			_, _ = fmt.Fprint(w, `{"tasks":[{"task_id":7,"title":"Launch","status":"in_progress","progress":40,"due_date":null,"task_type":"translation","languages":[{"language_iso":"fr"}]}]}`)
			return
		}
		_, _ = fmt.Fprint(w, `{"tasks":[]}`)
	})
	got, err := client.ListTasks(context.Background(), TaskListInput{ProjectBranch: ProjectBranch{ProjectID: "p", Branch: "dev"}, Title: " Launch ", Statuses: []string{"created", "in_progress"}})
	want := []Task{{ID: 7, Title: "Launch", Status: "in_progress", Progress: 40, Type: "translation", Languages: []TaskLanguage{{LanguageISO: "fr"}}}}
	if err != nil || !reflect.DeepEqual(got, want) {
		t.Fatalf("tasks = %+v, %v", got, err)
	}
}

func TestCreateTaskPayloads(t *testing.T) {
	project := ProjectBranch{ProjectID: "p"}
	tests := []struct {
		name string
		in   TaskCreateInput
		want string
	}{
		{
			name: "assigned translation",
			in:   TaskCreateInput{ProjectBranch: project, Title: "T", DueDate: "2026-01-31 12:00:00", Type: "translation", KeyIDs: []int64{1, 2}, Languages: []string{"fr", "de"}, Users: []int64{5}, Groups: []int64{9}},
			want: `{"title":"T","due_date":"2026-01-31 12:00:00","keys":[1,2],"task_type":"translation","languages":[{"language_iso":"fr","users":[5],"groups":[9]},{"language_iso":"de","users":[5],"groups":[9]}]}`,
		},
		{
			name: "machine translation",
			in:   TaskCreateInput{ProjectBranch: project, Title: "T", Description: "D", Type: TaskTypeAutomaticTranslation, Engine: "deepl", KeyIDs: []int64{1}, Languages: []string{"fr"}},
			want: `{"title":"T","description":"D","keys":[1],"task_type":"automatic_translation","translation_engine":"deepl","languages":[{"language_iso":"fr"}]}`,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			client := newLokaliseTestClient(t, func(w http.ResponseWriter, r *http.Request) {
				if r.Method != http.MethodPost || r.URL.Path != "/projects/p/tasks" {
					t.Errorf("request = %s %s", r.Method, r.URL)
				}
				assertLokaliseBody(t, r, tt.want)
				_, _ = fmt.Fprint(w, `{"project_id":"p","task":{"task_id":8,"title":"T","status":"created"},"skipped_languages":[]}`)
			})
			task, err := client.CreateTask(context.Background(), tt.in)
			if err != nil || task.ID != 8 || task.Status != "created" {
				t.Fatalf("task = %+v, %v", task, err)
			}
		})
	}
}

func TestCollaborationInputErrorsSendNothing(t *testing.T) {
	client := newLokaliseTestClient(t, func(_ http.ResponseWriter, r *http.Request) { t.Errorf("unexpected request %s", r.URL) })
	ctx := context.Background()
	project := ProjectBranch{ProjectID: "p"}
	valid := TaskCreateInput{ProjectBranch: project, Title: "T", KeyIDs: []int64{1}, Languages: []string{"fr"}}
	createTask := func(change func(*TaskCreateInput)) func() error {
		return func() error {
			in := valid
			change(&in)
			_, err := client.CreateTask(ctx, in)
			return err
		}
	}
	text := filepath.Join(t.TempDir(), "a.png")
	if err := os.WriteFile(text, []byte("plain"), 0o600); err != nil {
		t.Fatal(err)
	}
	tests := []struct {
		want string
		run  func() error
	}{
		{"project id is required", func() error { _, err := client.ListTasks(ctx, TaskListInput{}); return err }},
		{"project id is required", createTask(func(in *TaskCreateInput) { in.ProjectID = " " })},
		{"title is required", createTask(func(in *TaskCreateInput) { in.Title = " " })},
		{"key id is required", createTask(func(in *TaskCreateInput) { in.KeyIDs = nil })},
		{"language is required", createTask(func(in *TaskCreateInput) { in.Languages = nil })},
		{`unknown task type "mt"`, createTask(func(in *TaskCreateInput) { in.Type = "mt" })},
		{"cannot have users", createTask(func(in *TaskCreateInput) { in.Type, in.Users = TaskTypeAutomaticTranslation, []int64{1} })},
		{`unknown translation engine "x"`, createTask(func(in *TaskCreateInput) { in.Type, in.Engine = TaskTypeAutomaticTranslation, "x" })},
		{"needs task type", createTask(func(in *TaskCreateInput) { in.Engine = "ai" })},
		{"project id is required", func() error { _, err := client.CloseTask(ctx, ProjectBranch{}, 1); return err }},
		{"task id must be positive", func() error { _, err := client.CloseTask(ctx, project, 0); return err }},
		{"task id must be positive", func() error { return client.DeleteTask(ctx, project, 0) }},
		{"project id is required", func() error { return client.DeleteTask(ctx, ProjectBranch{}, 1) }},
		{"project id is required", func() error { _, err := client.ListScreenshots(ctx, ""); return err }},
		{"project id is required", func() error { _, err := client.UploadScreenshot(ctx, ScreenshotUploadInput{}); return err }},
		{"no such file", func() error {
			_, err := client.UploadScreenshot(ctx, ScreenshotUploadInput{ProjectID: "p", FilePath: text + "x"})
			return err
		}},
		{"not a JPG or PNG", func() error {
			_, err := client.UploadScreenshot(ctx, ScreenshotUploadInput{ProjectID: "p", FilePath: text})
			return err
		}},
		{"project id is required", func() error { _, err := client.ListComments(ctx, ProjectBranch{}, 0); return err }},
		{"project id is required", func() error { _, err := client.CreateComment(ctx, ProjectBranch{}, 1, "a"); return err }},
		{"key id must be positive", func() error { _, err := client.CreateComment(ctx, project, 0, "a"); return err }},
		{"text is required", func() error { _, err := client.CreateComment(ctx, project, 1, " "); return err }},
		{"key id must be positive", func() error { return client.DeleteComment(ctx, project, 0, 1) }},
	}
	for i, tt := range tests {
		if err := tt.run(); err == nil || !strings.Contains(err.Error(), tt.want) {
			t.Errorf("case %d: err = %v, want %q", i, err, tt.want)
		}
	}
}

func TestCloseAndDeleteProjectItems(t *testing.T) {
	client := newLokaliseTestClient(t, func(w http.ResponseWriter, r *http.Request) {
		switch r.Method + " " + r.URL.Path {
		case "PUT /projects/p/tasks/7":
			assertLokaliseBody(t, r, `{"close_task":true}`)
			_, _ = fmt.Fprint(w, `{"task":{"task_id":7,"status":"completed"}}`)
		case "DELETE /projects/p/tasks/7":
			_, _ = fmt.Fprint(w, `{"project_id":"p","task_deleted":true}`)
		case "DELETE /projects/p/screenshots/7":
			_, _ = fmt.Fprint(w, `{"project_id":"p","screenshot_deleted":true}`)
		case "DELETE /projects/p/keys/3/comments/7":
			_, _ = fmt.Fprint(w, `{"project_id":"p","comment_deleted":true}`)
		case "DELETE /projects/p/tasks/8":
			_, _ = fmt.Fprint(w, `{"project_id":"p","task_deleted":false}`)
		case "DELETE /projects/p/tasks/9":
			_, _ = fmt.Fprint(w, `{}`)
		default:
			t.Errorf("unexpected %s %s", r.Method, r.URL)
		}
	})
	ctx := context.Background()
	project := ProjectBranch{ProjectID: "p"}
	if task, err := client.CloseTask(ctx, project, 7); err != nil || task.Status != "completed" {
		t.Fatalf("CloseTask = %+v, %v", task, err)
	}
	for name, err := range map[string]error{
		"task":       client.DeleteTask(ctx, project, 7),
		"screenshot": client.DeleteScreenshot(ctx, "p", 7),
		"comment":    client.DeleteComment(ctx, project, 3, 7),
	} {
		if err != nil {
			t.Errorf("delete %s: %v", name, err)
		}
	}
	for _, id := range []int64{8, 9} {
		if err := client.DeleteTask(ctx, project, id); err == nil || !strings.Contains(err.Error(), "did not delete task") {
			t.Errorf("task %d: err = %v", id, err)
		}
	}
}

func TestScreenshotUploadAndList(t *testing.T) {
	image := filepath.Join(t.TempDir(), "home.png")
	if err := os.WriteFile(image, []byte(pngHeader), 0o600); err != nil {
		t.Fatal(err)
	}
	created := `{"project_id":"p","screenshots":[{"screenshot_id":4,"title":"Home","url":"https://x/4.png","key_ids":[1],"screenshot_tags":["ui"]}]}`
	reply := created
	client := newLokaliseTestClient(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/projects/p/screenshots" {
			t.Errorf("path = %s", r.URL.Path)
		}
		if r.Method == http.MethodPost {
			assertLokaliseBody(t, r, `{"screenshots":[{"data":"data:image/png;base64,`+base64.StdEncoding.EncodeToString([]byte(pngHeader))+`","title":"Home","description":"D","ocr":false,"key_ids":[1],"tags":["ui"]}]}`)
		}
		_, _ = fmt.Fprint(w, reply)
	})
	want := Screenshot{ID: 4, Title: "Home", URL: "https://x/4.png", KeyIDs: []int64{1}, Tags: []string{"ui"}}
	in := ScreenshotUploadInput{ProjectID: "p", FilePath: image, Title: "Home", Description: "D", KeyIDs: []int64{1}, Tags: []string{"ui"}}
	if got, err := client.UploadScreenshot(context.Background(), in); err != nil || !reflect.DeepEqual(got, want) {
		t.Fatalf("upload = %+v, %v", got, err)
	}
	if got, err := client.ListScreenshots(context.Background(), "p"); err != nil || !reflect.DeepEqual(got, []Screenshot{want}) {
		t.Fatalf("list = %+v, %v", got, err)
	}
	reply = `{"screenshots":[],"errors":[{"message":"too large"}]}`
	if _, err := client.UploadScreenshot(context.Background(), in); err == nil || !strings.Contains(err.Error(), "too large") {
		t.Fatalf("err = %v, want the API's reason", err)
	}
}

func TestCommentListAndCreate(t *testing.T) {
	const comment = `{"comments":[{"comment_id":6,"key_id":3,"comment":"Why?","added_by_email":"a@example.com","added_at":"2026-01-01 10:00:00 (Etc/UTC)"}]}`
	var paths []string
	client := newLokaliseTestClient(t, func(w http.ResponseWriter, r *http.Request) {
		paths = append(paths, r.Method+" "+r.URL.Path)
		if r.Method == http.MethodPost {
			assertLokaliseBody(t, r, `{"comments":[{"comment":"Why?"}]}`)
		}
		_, _ = fmt.Fprint(w, comment)
	})
	ctx := context.Background()
	project := ProjectBranch{ProjectID: "p"}
	want := Comment{ID: 6, KeyID: 3, Text: "Why?", AddedBy: "a@example.com", AddedAt: "2026-01-01 10:00:00 (Etc/UTC)"}
	for _, keyID := range []int64{0, 3} {
		if got, err := client.ListComments(ctx, project, keyID); err != nil || !reflect.DeepEqual(got, []Comment{want}) {
			t.Fatalf("list = %+v, %v", got, err)
		}
	}
	if got, err := client.CreateComment(ctx, project, 3, "Why?"); err != nil || got != want {
		t.Fatalf("create = %+v, %v", got, err)
	}
	if !reflect.DeepEqual(paths, []string{"GET /projects/p/comments", "GET /projects/p/keys/3/comments", "POST /projects/p/keys/3/comments"}) {
		t.Fatalf("paths = %v", paths)
	}
}

func TestCollaborationReturnsAPIErrors(t *testing.T) {
	image := filepath.Join(t.TempDir(), "home.png")
	if err := os.WriteFile(image, []byte(pngHeader), 0o600); err != nil {
		t.Fatal(err)
	}
	status := http.StatusForbidden
	client := newLokaliseTestClient(t, func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(status)
		_, _ = fmt.Fprint(w, `{"error":{"message":"denied","code":403}}`)
	})
	ctx := context.Background()
	project := ProjectBranch{ProjectID: "p"}
	calls := map[string]func() error{
		"tasks create": func() error {
			_, err := client.CreateTask(ctx, TaskCreateInput{ProjectBranch: project, Title: "T", KeyIDs: []int64{1}, Languages: []string{"fr"}})
			return err
		},
		"comments create":  func() error { _, err := client.CreateComment(ctx, project, 1, "a"); return err },
		"tasks list":       func() error { _, err := client.ListTasks(ctx, TaskListInput{ProjectBranch: project}); return err },
		"tasks close":      func() error { _, err := client.CloseTask(ctx, project, 1); return err },
		"tasks delete":     func() error { return client.DeleteTask(ctx, project, 1) },
		"screenshots list": func() error { _, err := client.ListScreenshots(ctx, "p"); return err },
		"screenshots upload": func() error {
			_, err := client.UploadScreenshot(ctx, ScreenshotUploadInput{ProjectID: "p", FilePath: image})
			return err
		},
		"comments list": func() error { _, err := client.ListComments(ctx, project, 0); return err },
	}
	for name, call := range calls {
		if err := call(); err == nil || !strings.HasPrefix(err.Error(), "lokalise "+name+": ") {
			t.Errorf("%s: err = %v", name, err)
		}
	}
	status = http.StatusOK
	for _, name := range []string{"tasks create", "comments create"} {
		if err := calls[name](); err == nil || !strings.Contains(err.Error(), "response has no") {
			t.Errorf("%s with an empty response: err = %v", name, err)
		}
	}
}
