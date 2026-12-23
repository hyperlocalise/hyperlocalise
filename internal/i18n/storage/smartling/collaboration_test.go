package smartling

import (
	"context"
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

func assertSmartlingRequest(t *testing.T, r *http.Request, method, body string) {
	t.Helper()
	if r.Method != method {
		t.Errorf("%s method = %s, want %s", r.URL.Path, r.Method, method)
	}
	raw, err := io.ReadAll(r.Body)
	if err != nil {
		t.Fatal(err)
	}
	if body == "" {
		if len(raw) != 0 {
			t.Errorf("%s body = %s, want none", r.URL.Path, raw)
		}
		return
	}
	var got, want any
	if err := json.Unmarshal([]byte(body), &want); err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(raw, &got); err != nil || !reflect.DeepEqual(got, want) {
		t.Errorf("%s body = %s, want %s", r.URL.Path, raw, body)
	}
}

// smartlingRoute checks the method and JSON body, then answers with code and data.
func smartlingRoute(t *testing.T, method, body, code, data string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		assertSmartlingRequest(t, r, method, body)
		_, _ = fmt.Fprintf(w, `{"response":{"code":%q,"data":%s}}`, code, data)
	}
}

func setCollaborationPageLimit(t *testing.T, limit int) {
	t.Helper()
	previous := collaborationPageLimit
	collaborationPageLimit = limit
	t.Cleanup(func() { collaborationPageLimit = previous })
}

func TestSmartlingListJobsPagesAndFilters(t *testing.T) {
	setCollaborationPageLimit(t, 1)
	client := newSmartlingTestServer(t, map[string]http.HandlerFunc{
		"/projects/p/jobs": func(w http.ResponseWriter, r *http.Request) {
			query := r.URL.Query()
			if query.Get("jobName") != "Launch" || !reflect.DeepEqual(query["translationJobStatus"], []string{"DRAFT", "IN_PROGRESS"}) || query.Get("limit") != "1" {
				t.Errorf("query = %s", r.URL.RawQuery)
			}
			if query.Get("offset") == "0" {
				smartlingData(w, `{"totalCount":1,"items":[{"translationJobUid":"j","jobName":"Launch","jobNumber":null,"jobStatus":"DRAFT","dueDate":null,"targetLocaleIds":["fr-FR"]}]}`)
				return
			}
			smartlingData(w, `{"totalCount":1,"items":[]}`)
		},
	})
	got, err := client.ListJobs(context.Background(), JobListInput{ProjectID: "p", Name: "Launch", Statuses: []string{"DRAFT", "IN_PROGRESS"}})
	if err != nil || !reflect.DeepEqual(got, []Job{{UID: "j", Name: "Launch", Status: "DRAFT", TargetLocaleIDs: []string{"fr-FR"}}}) {
		t.Fatalf("jobs = %+v, %v", got, err)
	}
}

func TestSmartlingJobLifecycle(t *testing.T) {
	client := newSmartlingTestServer(t, map[string]http.HandlerFunc{
		"/projects/p/jobs": smartlingRoute(t, http.MethodPost,
			`{"jobName":"Launch","description":"D","dueDate":"2026-01-31T17:00:00Z","referenceNumber":"R","targetLocaleIds":["fr-FR"]}`,
			"SUCCESS", `{"translationJobUid":"j","jobName":"Launch","jobStatus":"DRAFT"}`),
		"/projects/p/jobs/j/file/add":  smartlingRoute(t, http.MethodPost, `{"fileUri":"en.json","targetLocaleIds":["fr-FR"]}`, "SUCCESS", `{"successCount":3,"failCount":0}`),
		"/projects/p/jobs/j2/file/add": smartlingRoute(t, http.MethodPost, `{"fileUri":"en.json"}`, "ACCEPTED", `{"message":"m","processUid":"pr","url":"u"}`),
		"/projects/p/jobs/j3/file/add": smartlingRoute(t, http.MethodPost, `{"fileUri":"en.json"}`, "SUCCESS", `{"successCount":1,"failCount":2}`),
		"/projects/p/jobs/j/authorize": smartlingRoute(t, http.MethodPost, `{}`, "SUCCESS", `null`),
		"/projects/p/jobs/j/cancel":    smartlingRoute(t, http.MethodPost, `{"reason":"late"}`, "SUCCESS", `null`),
	})
	ctx := context.Background()
	job, err := client.CreateJob(ctx, JobCreateInput{ProjectID: "p", Name: " Launch ", Description: "D", DueDate: "2026-01-31T17:00:00Z", ReferenceNumber: "R", TargetLocaleIDs: []string{"fr-FR"}})
	if err != nil || job.UID != "j" {
		t.Fatalf("create = %+v, %v", job, err)
	}
	if got, err := client.AddJobFile(ctx, JobFileInput{ProjectID: "p", JobUID: "j", FileURI: "en.json", TargetLocaleIDs: []string{"fr-FR"}}); err != nil || got.SuccessCount != 3 {
		t.Fatalf("add = %+v, %v", got, err)
	}
	if got, err := client.AddJobFile(ctx, JobFileInput{ProjectID: "p", JobUID: "j2", FileURI: "en.json"}); err != nil || got.ProcessUID != "pr" {
		t.Fatalf("async add = %+v, %v", got, err)
	}
	if _, err := client.AddJobFile(ctx, JobFileInput{ProjectID: "p", JobUID: "j3", FileURI: "en.json"}); err == nil || !strings.Contains(err.Error(), "could not add 2 strings") {
		t.Fatalf("err = %v", err)
	}
	if err := client.AuthorizeJob(ctx, "p", "j"); err != nil {
		t.Fatal(err)
	}
	if err := client.CancelJob(ctx, "p", "j", " late "); err != nil {
		t.Fatal(err)
	}
}

func TestSmartlingIssues(t *testing.T) {
	setCollaborationPageLimit(t, 1)
	const issue = `{"issueUid":"i","issueNumber":4,"issueText":"Why?","issueStateCode":"OPENED","issueTypeCode":"SOURCE","issueSubTypeCode":"CLARIFICATION","issueSeverityLevelCode":"LOW","string":{"hashcode":"h","localeId":"fr-FR"}}`
	listed := 0
	client := newSmartlingTestServer(t, map[string]http.HandlerFunc{
		"/projects/p/issues/list": func(w http.ResponseWriter, r *http.Request) {
			assertSmartlingRequest(t, r, http.MethodPost, fmt.Sprintf(`{"limit":1,"offset":%d,"issueStateCodes":["OPENED"],"stringFilter":{"hashcodes":["h"]}}`, listed))
			listed++
			if listed == 1 {
				smartlingData(w, `{"items":[`+issue+`]}`)
				return
			}
			smartlingData(w, `{"items":[]}`)
		},
		"/projects/p/issues": smartlingRoute(t, http.MethodPost,
			`{"issueText":"Why?","issueTypeCode":"SOURCE","issueSubTypeCode":"CLARIFICATION","issueSeverityLevelCode":"LOW","string":{"hashcode":"h","localeId":"fr-FR"}}`, "SUCCESS", issue),
		"/projects/p/issues/i/state":    smartlingRoute(t, http.MethodPut, `{"issueStateCode":"RESOLVED"}`, "SUCCESS", `{"issueStateCode":"RESOLVED","reopened":false}`),
		"/projects/p/issues/i/comments": smartlingRoute(t, http.MethodPost, `{"commentText":"Fixed"}`, "SUCCESS", `{"issueCommentUid":"c","commentText":"Fixed"}`),
	})
	ctx := context.Background()
	want := Issue{UID: "i", Number: 4, Text: "Why?", State: "OPENED", Type: "SOURCE", SubType: "CLARIFICATION", Severity: "LOW"}
	want.String.Hashcode, want.String.LocaleID = "h", "fr-FR"
	if got, err := client.ListIssues(ctx, IssueListInput{ProjectID: "p", States: []string{"OPENED"}, Hashcodes: []string{"h"}}); err != nil || !reflect.DeepEqual(got, []Issue{want}) {
		t.Fatalf("list = %+v, %v", got, err)
	}
	if got, err := client.CreateIssue(ctx, IssueCreateInput{ProjectID: "p", Text: "Why?", Type: "SOURCE", SubType: "CLARIFICATION", Severity: "LOW", Hashcode: "h", LocaleID: "fr-FR"}); err != nil || got != want {
		t.Fatalf("create = %+v, %v", got, err)
	}
	if err := client.SetIssueState(ctx, "p", "i", "RESOLVED"); err != nil {
		t.Fatal(err)
	}
	if got, err := client.CreateIssueComment(ctx, "p", "i", "Fixed"); err != nil || got.UID != "c" {
		t.Fatalf("comment = %+v, %v", got, err)
	}
}

func TestSmartlingScreenshots(t *testing.T) {
	image := filepath.Join(t.TempDir(), "home.png")
	if err := os.WriteFile(image, []byte(pngHeader), 0o600); err != nil {
		t.Fatal(err)
	}
	checkForm := func(r *http.Request, name, match string) {
		file, header, err := r.FormFile("content")
		if err != nil {
			t.Errorf("content: %v", err)
			return
		}
		content, _ := io.ReadAll(file)
		if string(content) != pngHeader || header.Filename != "home.png" || r.FormValue("name") != name || r.FormValue("matchParams") != match {
			t.Errorf("file %q, form = %v", header.Filename, r.Form)
		}
	}
	const row = `{"contextUid":"c","name":"Home","contextType":"IMAGE","created":"2026-01-01T10:00:00Z"}`
	client := newSmartlingTestServer(t, map[string]http.HandlerFunc{
		"/projects/p/contexts": func(w http.ResponseWriter, r *http.Request) {
			if r.Method == http.MethodPost {
				checkForm(r, "Home", "")
				smartlingData(w, row)
				return
			}
			query := r.URL.Query()
			if query.Get("type") != "IMAGE" || query.Get("nameFilter") != "Home" {
				t.Errorf("query = %s", r.URL.RawQuery)
			}
			if query.Get("offset") == "" {
				smartlingData(w, `{"offset":"next","items":[`+row+`]}`)
				return
			}
			smartlingData(w, `{"items":[{"contextUid":"d","name":"Home 2","contextType":"IMAGE"}]}`)
		},
		"/projects/p/contexts/upload-and-match-async": func(w http.ResponseWriter, r *http.Request) {
			checkForm(r, "home.png", `{"contentFileUri":"en.json"}`)
			_, _ = fmt.Fprint(w, `{"response":{"code":"ACCEPTED","data":{"processUid":"pr"}}}`)
		},
		"/projects/p/contexts/c": smartlingRoute(t, http.MethodDelete, "", "SUCCESS", "null"),
	})
	ctx := context.Background()
	want := Screenshot{UID: "c", Name: "Home", Type: "IMAGE", Created: "2026-01-01T10:00:00Z"}
	if got, err := client.ListScreenshots(ctx, "p", " Home "); err != nil || len(got) != 2 || got[0] != want || got[1].UID != "d" {
		t.Fatalf("list = %+v, %v", got, err)
	}
	if got, err := client.UploadScreenshot(ctx, ScreenshotUploadInput{ProjectID: "p", FilePath: image, Name: "Home"}); err != nil || got != want {
		t.Fatalf("upload = %+v, %v", got, err)
	}
	if got, err := client.UploadAndMatchScreenshot(ctx, ScreenshotMatchInput{ScreenshotUploadInput: ScreenshotUploadInput{ProjectID: "p", FilePath: image}, FileURI: "en.json"}); err != nil || got != "pr" {
		t.Fatalf("match = %q, %v", got, err)
	}
	if err := client.DeleteScreenshot(ctx, "p", "c"); err != nil {
		t.Fatal(err)
	}
}

func TestSmartlingListScreenshotsStopsOnRepeatedOffset(t *testing.T) {
	client := newSmartlingTestServer(t, map[string]http.HandlerFunc{
		"/projects/p/contexts": func(w http.ResponseWriter, _ *http.Request) {
			smartlingData(w, `{"offset":"same","items":[{"contextUid":"c"}]}`)
		},
	})
	if _, err := client.ListScreenshots(context.Background(), "p", ""); err == nil || !strings.Contains(err.Error(), "repeated offset") {
		t.Fatalf("err = %v", err)
	}
}

func TestSmartlingMachineTranslate(t *testing.T) {
	client := newSmartlingTestServer(t, map[string]http.HandlerFunc{
		"/accounts/a/smartling-mt": smartlingRoute(t, http.MethodPost,
			`{"sourceLocaleId":"en-US","targetLocaleId":"fr-FR","items":[{"key":"1","sourceText":"Cart"}]}`, "SUCCESS", `{"items":[{"key":"1","translationText":"Panier"}]}`),
	})
	got, err := client.MachineTranslate(context.Background(), MTInput{AccountUID: "a", SourceLocaleID: "en-US", TargetLocaleID: "fr-FR", Items: []MTItem{{Key: "1", SourceText: "Cart"}}})
	if err != nil || !reflect.DeepEqual(got, []MTTranslation{{Key: "1", Text: "Panier"}}) {
		t.Fatalf("got %+v, %v", got, err)
	}
}

func second[T any](_ T, err error) error { return err }

func TestSmartlingCollaborationInputErrorsSendNothing(t *testing.T) {
	client := newSmartlingTestServer(t, nil)
	ctx := context.Background()
	text := filepath.Join(t.TempDir(), "a.png")
	if err := os.WriteFile(text, []byte("plain"), 0o600); err != nil {
		t.Fatal(err)
	}
	issue := func(change func(*IssueCreateInput)) error {
		in := IssueCreateInput{ProjectID: "p", Text: "a", Type: "SOURCE", SubType: "CUSTOM", Hashcode: "h", LocaleID: "fr"}
		change(&in)
		return second(client.CreateIssue(ctx, in))
	}
	mt := func(change func(*MTInput)) error {
		in := MTInput{AccountUID: "a", SourceLocaleID: "en", TargetLocaleID: "fr", Items: []MTItem{{Key: "1", SourceText: "a"}}}
		change(&in)
		return second(client.MachineTranslate(ctx, in))
	}
	long := strings.Repeat("a", maxIssueTextLength+1)
	tests := []struct {
		want string
		err  error
	}{
		{"project id is required", second(client.ListJobs(ctx, JobListInput{}))},
		{`unknown status "OPEN"`, second(client.ListJobs(ctx, JobListInput{ProjectID: "p", Statuses: []string{"OPEN"}}))},
		{"project id is required", second(client.CreateJob(ctx, JobCreateInput{Name: "a"}))},
		{"name is required", second(client.CreateJob(ctx, JobCreateInput{ProjectID: "p"}))},
		{"shorter than 170", second(client.CreateJob(ctx, JobCreateInput{ProjectID: "p", Name: strings.Repeat("a", 170)}))},
		{"file uri is required", second(client.AddJobFile(ctx, JobFileInput{ProjectID: "p", JobUID: "j"}))},
		{"project id is required", client.AuthorizeJob(ctx, "", "j")},
		{"job uid is required", client.CancelJob(ctx, "p", "", "")},
		{"project id is required", second(client.ListIssues(ctx, IssueListInput{}))},
		{`unknown state "CLOSED"`, second(client.ListIssues(ctx, IssueListInput{ProjectID: "p", States: []string{"CLOSED"}}))},
		{"hashcode is required", issue(func(in *IssueCreateInput) { in.Hashcode = "" })},
		{"at most 4000", issue(func(in *IssueCreateInput) { in.Text = long })},
		{"unknown type", issue(func(in *IssueCreateInput) { in.Type = "x" })},
		{"unknown subtype", issue(func(in *IssueCreateInput) { in.SubType = "x" })},
		{"unknown severity", issue(func(in *IssueCreateInput) { in.Severity = "x" })},
		{"project id is required", client.SetIssueState(ctx, "", "i", "OPENED")},
		{"issue uid is required", client.SetIssueState(ctx, "p", "", "OPENED")},
		{"unknown state", client.SetIssueState(ctx, "p", "i", "x")},
		{"text is required", second(client.CreateIssueComment(ctx, "p", "i", " "))},
		{"at most 4000", second(client.CreateIssueComment(ctx, "p", "i", long))},
		{"project id is required", second(client.ListScreenshots(ctx, "", ""))},
		{"project id is required", second(client.UploadScreenshot(ctx, ScreenshotUploadInput{}))},
		{"no such file", second(client.UploadScreenshot(ctx, ScreenshotUploadInput{ProjectID: "p", FilePath: text + "x"}))},
		{"is not an image", second(client.UploadAndMatchScreenshot(ctx, ScreenshotMatchInput{ScreenshotUploadInput: ScreenshotUploadInput{ProjectID: "p", FilePath: text}}))},
		{"project id is required", client.DeleteScreenshot(ctx, "", "c")},
		{"context uid is required", client.DeleteScreenshot(ctx, "p", "")},
		{"account uid is required", mt(func(in *MTInput) { in.AccountUID = "" })},
		{"needs 1 to 1000 texts, got 0", mt(func(in *MTInput) { in.Items = nil })},
		{"got 1001", mt(func(in *MTInput) { in.Items = make([]MTItem, 1001) })},
		{"1 to 255 characters", mt(func(in *MTInput) { in.Items[0].Key = "" })},
		{"1 to 65536 bytes", mt(func(in *MTInput) { in.Items[0].SourceText = "" })},
	}
	for i, tt := range tests {
		if tt.err == nil || !strings.Contains(tt.err.Error(), tt.want) {
			t.Errorf("case %d: err = %v, want %q", i, tt.err, tt.want)
		}
	}
}

func TestSmartlingCollaborationReturnsAPIErrors(t *testing.T) {
	image := filepath.Join(t.TempDir(), "home.png")
	if err := os.WriteFile(image, []byte(pngHeader), 0o600); err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	for _, tt := range []struct {
		name    string
		handler http.HandlerFunc
		want    string
	}{
		{"status", func(w http.ResponseWriter, _ *http.Request) { http.Error(w, "denied", http.StatusForbidden) }, "denied"},
		{"code", func(w http.ResponseWriter, _ *http.Request) {
			_, _ = fmt.Fprint(w, `{"response":{"code":"VALIDATION_ERROR","data":null}}`)
		}, "VALIDATION_ERROR"},
	} {
		routes := map[string]http.HandlerFunc{}
		for _, path := range []string{
			"/projects/p/jobs", "/projects/p/jobs/x/file/add", "/projects/p/jobs/x/authorize", "/projects/p/issues", "/projects/p/issues/list",
			"/projects/p/issues/x/state", "/projects/p/issues/x/comments", "/projects/p/contexts", "/projects/p/contexts/x",
			"/projects/p/contexts/upload-and-match-async", "/accounts/a/smartling-mt",
		} {
			routes[path] = tt.handler
		}
		client := newSmartlingTestServer(t, routes)
		for name, err := range map[string]error{
			"jobs list":        second(client.ListJobs(ctx, JobListInput{ProjectID: "p"})),
			"jobs create":      second(client.CreateJob(ctx, JobCreateInput{ProjectID: "p", Name: "a"})),
			"jobs add-file":    second(client.AddJobFile(ctx, JobFileInput{ProjectID: "p", JobUID: "x", FileURI: "f"})),
			"jobs authorize":   client.AuthorizeJob(ctx, "p", "x"),
			"issues list":      second(client.ListIssues(ctx, IssueListInput{ProjectID: "p"})),
			"issues create":    second(client.CreateIssue(ctx, IssueCreateInput{ProjectID: "p", Text: "a", Type: "SOURCE", SubType: "CUSTOM", Hashcode: "h", LocaleID: "fr"})),
			"issues state":     client.SetIssueState(ctx, "p", "x", "OPENED"),
			"issues comment":   second(client.CreateIssueComment(ctx, "p", "x", "a")),
			"screenshots list": second(client.ListScreenshots(ctx, "p", "")),
			"screenshots upload": second(client.UploadAndMatchScreenshot(ctx, ScreenshotMatchInput{
				ScreenshotUploadInput: ScreenshotUploadInput{ProjectID: "p", FilePath: image},
			})),
			"screenshots delete": client.DeleteScreenshot(ctx, "p", "x"),
			"mt translate":       second(client.MachineTranslate(ctx, MTInput{AccountUID: "a", SourceLocaleID: "en", TargetLocaleID: "fr", Items: []MTItem{{Key: "1", SourceText: "a"}}})),
		} {
			if err == nil || !strings.HasPrefix(err.Error(), "smartling "+name+": ") || !strings.Contains(err.Error(), tt.want) {
				t.Errorf("%s, %s: err = %v", tt.name, name, err)
			}
		}
	}
}
