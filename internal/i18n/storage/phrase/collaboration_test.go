package phrase

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

const pngHeader = "\x89PNG\r\n\x1a\n"

func collaborationProject(branch string) ProjectInput {
	return ProjectInput{ProjectID: "p", APIToken: "secret", Branch: branch}
}

func phraseReply(status int, body string) http.HandlerFunc {
	return func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(status)
		_, _ = fmt.Fprint(w, body)
	}
}

func assertPhraseBody(t *testing.T, r *http.Request, want map[string]any) {
	t.Helper()
	if got := decodePhraseBody(t, r); !reflect.DeepEqual(got, want) {
		t.Errorf("%s %s body = %v, want %v", r.Method, r.URL.Path, got, want)
	}
}

func assertPhraseBranch(t *testing.T, r *http.Request) {
	t.Helper()
	if got := r.URL.Query().Get("branch"); got != "dev" {
		t.Errorf("%s %s branch = %q", r.Method, r.URL.Path, got)
	}
}

func TestPhraseJobLifecycle(t *testing.T) {
	client := newPhraseTestClient(t, map[string]http.HandlerFunc{
		"GET /projects/p/jobs": func(w http.ResponseWriter, r *http.Request) {
			assertPhraseBranch(t, r)
			if got := r.URL.Query().Get("state"); got != "draft" {
				t.Errorf("state = %q", got)
			}
			_, _ = fmt.Fprint(w, `[{"id":"j","name":"Launch","state":"draft","due_date":null}]`)
		},
		"POST /projects/p/jobs": func(w http.ResponseWriter, r *http.Request) {
			assertPhraseBody(t, r, map[string]any{
				"name": "Launch", "branch": "dev", "source_locale_id": "s", "briefing": "B", "due_date": "2026-01-31T17:00:00Z",
				"ticket_url": "https://t/1", "tags": []any{"a"}, "translation_key_ids": []any{"k"}, "target_locale_ids": []any{"l"}, "autotranslate": true,
			})
			phraseReply(http.StatusCreated, `{"id":"j","name":"Launch","state":"draft"}`)(w, r)
		},
		"POST /projects/p/jobs/j/start": func(w http.ResponseWriter, r *http.Request) {
			assertPhraseBody(t, r, map[string]any{"branch": "dev"})
			_, _ = fmt.Fprint(w, `{"id":"j","state":"in_progress"}`)
		},
		"POST /projects/p/jobs/j/complete": func(w http.ResponseWriter, r *http.Request) {
			assertPhraseBody(t, r, map[string]any{"branch": "dev"})
			_, _ = fmt.Fprint(w, `{"id":"j","state":"completed"}`)
		},
		"DELETE /projects/p/jobs/j": func(w http.ResponseWriter, r *http.Request) {
			assertPhraseBranch(t, r)
			w.WriteHeader(http.StatusNoContent)
		},
	})
	ctx := context.Background()
	in := collaborationProject("dev")
	if got, err := client.ListJobs(ctx, in, "draft"); err != nil || !reflect.DeepEqual(got, []Job{{ID: "j", Name: "Launch", State: "draft"}}) {
		t.Fatalf("list = %+v, %v", got, err)
	}
	job, err := client.CreateJob(ctx, JobCreateInput{
		ProjectInput: in, Name: " Launch ", SourceLocaleID: "s", Briefing: "B", DueDate: "2026-01-31T17:00:00Z", TicketURL: "https://t/1",
		Tags: []string{"a"}, KeyIDs: []string{"k"}, TargetLocaleIDs: []string{"l"}, AutoTranslate: true,
	})
	if err != nil || job.ID != "j" {
		t.Fatalf("create = %+v, %v", job, err)
	}
	if job, err = client.StartJob(ctx, in, "j"); err != nil || job.State != "in_progress" {
		t.Fatalf("start = %+v, %v", job, err)
	}
	if job, err = client.CompleteJob(ctx, in, "j"); err != nil || job.State != "completed" {
		t.Fatalf("complete = %+v, %v", job, err)
	}
	if err := client.DeleteJob(ctx, in, "j"); err != nil {
		t.Fatal(err)
	}
}

func TestPhraseScreenshots(t *testing.T) {
	image := filepath.Join(t.TempDir(), "home.png")
	if err := os.WriteFile(image, []byte(pngHeader), 0o600); err != nil {
		t.Fatal(err)
	}
	const row = `{"id":"s","name":"Home","description":"D","screenshot_url":"https://x/s.png","markers_count":2}`
	client := newPhraseTestClient(t, map[string]http.HandlerFunc{
		"GET /projects/p/screenshots": func(w http.ResponseWriter, r *http.Request) {
			assertPhraseBranch(t, r)
			_, _ = fmt.Fprint(w, "["+row+"]")
		},
		"POST /projects/p/screenshots": func(w http.ResponseWriter, r *http.Request) {
			if r.FormValue("name") != "Home" || r.FormValue("description") != "D" || r.FormValue("branch") != "dev" {
				t.Errorf("form = %v", r.Form)
			}
			file, header, err := r.FormFile("filename")
			if err != nil {
				t.Errorf("filename: %v", err)
				return
			}
			if content, _ := io.ReadAll(file); string(content) != pngHeader || header.Filename != "home.png" {
				t.Errorf("file %q = %q", header.Filename, content)
			}
			phraseReply(http.StatusCreated, row)(w, r)
		},
		"DELETE /projects/p/screenshots/s": phraseReply(http.StatusNoContent, ""),
	})
	ctx := context.Background()
	in := collaborationProject("dev")
	want := Screenshot{ID: "s", Name: "Home", Description: "D", URL: "https://x/s.png", Markers: 2}
	if got, err := client.UploadScreenshot(ctx, ScreenshotUploadInput{ProjectInput: in, FilePath: image, Name: "Home", Description: "D"}); err != nil || got != want {
		t.Fatalf("upload = %+v, %v", got, err)
	}
	if got, err := client.ListScreenshots(ctx, in); err != nil || !reflect.DeepEqual(got, []Screenshot{want}) {
		t.Fatalf("list = %+v, %v", got, err)
	}
	if err := client.DeleteScreenshot(ctx, in, "s"); err != nil {
		t.Fatal(err)
	}
}

func TestPhraseComments(t *testing.T) {
	const row = `{"id":"c","message":"Why?","created_at":"2026-01-01T10:00:00Z","user":{"id":"u","username":"ann"}}`
	client := newPhraseTestClient(t, map[string]http.HandlerFunc{
		"GET /projects/p/keys/k/comments": func(w http.ResponseWriter, r *http.Request) {
			assertPhraseBranch(t, r)
			_, _ = fmt.Fprint(w, "["+row+"]")
		},
		"POST /projects/p/keys/k/comments": func(w http.ResponseWriter, r *http.Request) {
			assertPhraseBody(t, r, map[string]any{"message": "Why?", "branch": "dev", "locale_ids": []any{"l"}})
			phraseReply(http.StatusCreated, row)(w, r)
		},
		"DELETE /projects/p/keys/k/comments/c": func(w http.ResponseWriter, r *http.Request) {
			assertPhraseBranch(t, r)
			w.WriteHeader(http.StatusNoContent)
		},
	})
	ctx := context.Background()
	in := collaborationProject("dev")
	if got, err := client.ListComments(ctx, in, "k"); err != nil || len(got) != 1 || got[0].User.Username != "ann" || got[0].Message != "Why?" {
		t.Fatalf("list = %+v, %v", got, err)
	}
	if got, err := client.CreateComment(ctx, in, "k", "Why?", []string{"l"}); err != nil || got.ID != "c" {
		t.Fatalf("create = %+v, %v", got, err)
	}
	if err := client.DeleteComment(ctx, in, "k", "c"); err != nil {
		t.Fatal(err)
	}
}

func TestPreTranslationWaits(t *testing.T) {
	statuses := []string{`{"id":"r","status":"running"}`, `{"id":"r","status":"success","error":null}`}
	client := newPhraseTestClient(t, map[string]http.HandlerFunc{
		"POST /projects/p/pre_translations": func(w http.ResponseWriter, r *http.Request) {
			assertPhraseBody(t, r, map[string]any{"translatable_type": "locale", "translatable_id": "l"})
			phraseReply(http.StatusAccepted, `{"id":"r","status":"pending"}`)(w, r)
		},
		"GET /projects/p/pre_translations/r": func(w http.ResponseWriter, _ *http.Request) {
			_, _ = fmt.Fprint(w, statuses[0])
			statuses = statuses[1:]
		},
	})
	ctx := context.Background()
	in := collaborationProject("")
	run, err := client.StartPreTranslation(ctx, PreTranslationInput{ProjectInput: in, Type: "locale", ID: " l "})
	if err != nil || run != (PreTranslation{ID: "r", Status: "pending"}) {
		t.Fatalf("start = %+v, %v", run, err)
	}
	if run, err = client.WaitForPreTranslation(ctx, in, run, time.Millisecond); err != nil || run.Status != "success" || len(statuses) != 0 {
		t.Fatalf("wait = %+v, %v; %d statuses left", run, err, len(statuses))
	}
}

func TestPreTranslationWaitFailures(t *testing.T) {
	client := newPhraseTestClient(t, map[string]http.HandlerFunc{
		"GET /projects/p/pre_translations/missing": phraseReply(http.StatusNotFound, `{"message":"not here"}`),
	})
	in := collaborationProject("")
	cancelled, cancel := context.WithCancel(context.Background())
	cancel()
	tests := []struct {
		ctx  context.Context
		run  PreTranslation
		want string
	}{
		{context.Background(), PreTranslation{ID: "r", Status: "error", Error: "no engine"}, "no engine"},
		{context.Background(), PreTranslation{ID: "r", Status: "odd"}, `unknown state "odd"`},
		{context.Background(), PreTranslation{ID: "missing", Status: "running"}, "not here"},
		{cancelled, PreTranslation{ID: "r", Status: "pending"}, "still pending"},
	}
	for _, tt := range tests {
		if _, err := client.WaitForPreTranslation(tt.ctx, in, tt.run, time.Millisecond); err == nil || !strings.Contains(err.Error(), tt.want) {
			t.Errorf("run %+v: err = %v, want %q", tt.run, err, tt.want)
		}
	}
}

func TestPhraseCollaborationInputErrorsSendNothing(t *testing.T) {
	client := newPhraseTestClient(t, nil)
	ctx := context.Background()
	in := collaborationProject("")
	dir := t.TempDir()
	write := func(name, content string) string {
		path := filepath.Join(dir, name)
		if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
		return path
	}
	text := write("text.png", "plain")
	large := write("large.png", pngHeader+strings.Repeat("x", maxPhraseScreenshotBytes))
	upload := func(path string) error {
		_, err := client.UploadScreenshot(ctx, ScreenshotUploadInput{ProjectInput: in, FilePath: path})
		return err
	}
	tests := []struct {
		want string
		err  error
	}{
		{`unknown state "open"`, second(client.ListJobs(ctx, in, "open"))},
		{"name is required", second(client.CreateJob(ctx, JobCreateInput{ProjectInput: in, Name: " "}))},
		{"job id is required", second(client.StartJob(ctx, in, " "))},
		{"job id is required", client.DeleteJob(ctx, in, "")},
		{"no such file", upload(text + "x")},
		{"not a JPEG, GIF or PNG", upload(text)},
		{"larger than 10 MB", upload(large)},
		{"key id is required", second(client.ListComments(ctx, in, ""))},
		{"key id is required", second(client.CreateComment(ctx, in, "", "a", nil))},
		{"message is required", second(client.CreateComment(ctx, in, "k", " ", nil))},
		{"key id is required", client.DeleteComment(ctx, in, "", "c")},
		{"comment id is required", client.DeleteComment(ctx, in, "k", "")},
		{`unknown type "file"`, second(client.StartPreTranslation(ctx, PreTranslationInput{ProjectInput: in, Type: "file", ID: "1"}))},
		{"job id is required", second(client.StartPreTranslation(ctx, PreTranslationInput{ProjectInput: in, Type: "job"}))},
	}
	for i, tt := range tests {
		if tt.err == nil || !strings.Contains(tt.err.Error(), tt.want) {
			t.Errorf("case %d: err = %v, want %q", i, tt.err, tt.want)
		}
	}
	for name, call := range phraseCollaborationCalls(client, ProjectInput{APIToken: "secret"}, text) {
		if err := call(); err == nil || !strings.Contains(err.Error(), "project id is required") {
			t.Errorf("%s without a project: err = %v", name, err)
		}
	}
}

func second[T any](_ T, err error) error { return err }

func phraseCollaborationCalls(client *HTTPClient, in ProjectInput, image string) map[string]func() error {
	ctx := context.Background()
	return map[string]func() error{
		"jobs list":        func() error { return second(client.ListJobs(ctx, in, "")) },
		"jobs create":      func() error { return second(client.CreateJob(ctx, JobCreateInput{ProjectInput: in, Name: "a"})) },
		"jobs start":       func() error { return second(client.StartJob(ctx, in, "x")) },
		"jobs complete":    func() error { return second(client.CompleteJob(ctx, in, "x")) },
		"jobs delete":      func() error { return client.DeleteJob(ctx, in, "x") },
		"screenshots list": func() error { return second(client.ListScreenshots(ctx, in)) },
		"screenshots upload": func() error {
			return second(client.UploadScreenshot(ctx, ScreenshotUploadInput{ProjectInput: in, FilePath: image}))
		},
		"screenshots delete": func() error { return client.DeleteScreenshot(ctx, in, "x") },
		"comments list":      func() error { return second(client.ListComments(ctx, in, "x")) },
		"comments create":    func() error { return second(client.CreateComment(ctx, in, "x", "a", nil)) },
		"comments delete":    func() error { return client.DeleteComment(ctx, in, "x", "x") },
		"pre-translate": func() error {
			return second(client.StartPreTranslation(ctx, PreTranslationInput{ProjectInput: in, Type: "job", ID: "x"}))
		},
	}
}

func TestPhraseCollaborationReturnsAPIErrors(t *testing.T) {
	image := filepath.Join(t.TempDir(), "home.png")
	if err := os.WriteFile(image, []byte(pngHeader), 0o600); err != nil {
		t.Fatal(err)
	}
	denied := phraseReply(http.StatusForbidden, `{"message":"denied"}`)
	routes := map[string]http.HandlerFunc{}
	for _, route := range []string{
		"GET /projects/p/jobs", "POST /projects/p/jobs", "POST /projects/p/jobs/x/start", "POST /projects/p/jobs/x/complete", "DELETE /projects/p/jobs/x",
		"GET /projects/p/screenshots", "POST /projects/p/screenshots", "DELETE /projects/p/screenshots/x",
		"GET /projects/p/keys/x/comments", "POST /projects/p/keys/x/comments", "DELETE /projects/p/keys/x/comments/x",
		"POST /projects/p/pre_translations",
	} {
		routes[route] = denied
	}
	client := newPhraseTestClient(t, routes)
	for name, call := range phraseCollaborationCalls(client, collaborationProject(""), image) {
		if err := call(); err == nil || !strings.HasPrefix(err.Error(), "phrase "+name+": ") || !strings.Contains(err.Error(), "denied") {
			t.Errorf("%s: err = %v", name, err)
		}
	}
	routes["POST /projects/p/pre_translations"] = phraseReply(http.StatusAccepted, `{}`)
	if _, err := client.StartPreTranslation(context.Background(), PreTranslationInput{ProjectInput: collaborationProject(""), Type: "job", ID: "x"}); err == nil || !strings.Contains(err.Error(), "no pre-translation id") {
		t.Errorf("err = %v", err)
	}
}
