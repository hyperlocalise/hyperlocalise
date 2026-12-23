package lokalise

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
)

func newLokaliseTestClient(t *testing.T, handler http.HandlerFunc) *HTTPClient {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if got := r.Header.Get("X-Api-Token"); got != "secret" {
			t.Errorf("X-Api-Token = %q", got)
		}
		handler(w, r)
	}))
	t.Cleanup(server.Close)
	client, err := NewHTTPClient(Config{APIToken: "secret", APIBaseURL: server.URL})
	if err != nil {
		t.Fatalf("NewHTTPClient: %v", err)
	}
	return client
}

func setLimit(t *testing.T, limit *int, value int) {
	t.Helper()
	previous := *limit
	*limit = value
	t.Cleanup(func() { *limit = previous })
}

func TestListProjectsPages(t *testing.T) {
	setLimit(t, &lokaliseAdminPageLimit, 2)
	var pages []string
	client := newLokaliseTestClient(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/projects" || r.URL.Query().Get("limit") != "2" {
			t.Errorf("request = %s", r.URL)
		}
		pages = append(pages, r.URL.Query().Get("page"))
		if r.URL.Query().Get("page") == "1" {
			_, _ = fmt.Fprint(w, `{"projects":[{"project_id":"a","name":"A","team_id":7,"base_language_iso":"en"},{"project_id":"b","name":"B"}]}`)
			return
		}
		_, _ = fmt.Fprint(w, `{"projects":[{"project_id":"c","name":"C"}]}`)
	})
	got, err := client.ListProjects(context.Background())
	if err != nil {
		t.Fatalf("ListProjects: %v", err)
	}
	want := []ProjectListItem{{ProjectID: "a", Name: "A", TeamID: 7, BaseLanguageISO: "en"}, {ProjectID: "b", Name: "B"}, {ProjectID: "c", Name: "C"}}
	if !reflect.DeepEqual(got, want) || !reflect.DeepEqual(pages, []string{"1", "2"}) {
		t.Fatalf("projects = %+v, pages = %v", got, pages)
	}
}

func TestGetProjectStatus(t *testing.T) {
	client := newLokaliseTestClient(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.EscapedPath() != "/projects/123.abc:feature%2Fx" && r.URL.Path != "/projects/123.abc:feature/x" {
			t.Errorf("path = %s", r.URL.EscapedPath())
		}
		_, _ = fmt.Fprint(w, `{"statistics":{"languages":[{"language_iso":"fr","progress":80,"words_to_do":12}]}}`)
	})
	got, err := client.GetProjectStatus(context.Background(), ProjectStatusInput{ProjectID: "123.abc", Branch: "feature/x"})
	if err != nil {
		t.Fatalf("GetProjectStatus: %v", err)
	}
	if want := []LanguageProgress{{LanguageISO: "fr", Progress: 80, WordsToDo: 12}}; !reflect.DeepEqual(got, want) {
		t.Fatalf("status = %+v", got)
	}
}

func TestGetProjectStatusRequiresStatistics(t *testing.T) {
	client := newLokaliseTestClient(t, func(w http.ResponseWriter, _ *http.Request) { _, _ = fmt.Fprint(w, `{}`) })
	if _, err := client.GetProjectStatus(context.Background(), ProjectStatusInput{ProjectID: "p"}); err == nil || !strings.Contains(err.Error(), "no statistics") {
		t.Fatalf("err = %v", err)
	}
}

func TestBranchLifecycle(t *testing.T) {
	client := newLokaliseTestClient(t, func(w http.ResponseWriter, r *http.Request) {
		switch r.Method + " " + r.URL.Path {
		case "GET /projects/p/branches":
			_, _ = fmt.Fprint(w, `{"branches":[{"branch_id":1,"name":"feature-2"},{"branch_id":2,"name":"feature"}]}`)
		case "POST /projects/p/branches":
			var body map[string]string
			if err := json.NewDecoder(r.Body).Decode(&body); err != nil || !reflect.DeepEqual(body, map[string]string{"name": "new"}) {
				t.Errorf("body = %v, %v", body, err)
			}
			_, _ = fmt.Fprint(w, `{"project_id":"p","branch":{"branch_id":3,"name":"new"}}`)
		case "DELETE /projects/p/branches/2":
			_, _ = fmt.Fprint(w, `{"project_id":"p","branch_deleted":true}`)
		case "DELETE /projects/p/branches/9":
			_, _ = fmt.Fprint(w, `{"project_id":"p","branch_deleted":false}`)
		default:
			t.Errorf("unexpected %s %s", r.Method, r.URL)
		}
	})
	ctx := context.Background()
	created, err := client.CreateBranch(ctx, "p", " new ")
	if err != nil || created != (Branch{ID: 3, Name: "new"}) {
		t.Fatalf("CreateBranch = %+v, %v", created, err)
	}
	found, err := client.FindBranch(ctx, "p", "feature")
	if err != nil || found.ID != 2 {
		t.Fatalf("FindBranch = %+v, %v; want the exact match", found, err)
	}
	if err := client.DeleteBranch(ctx, "p", found.ID); err != nil {
		t.Fatalf("DeleteBranch: %v", err)
	}
	if err := client.DeleteBranch(ctx, "p", 9); err == nil || !strings.Contains(err.Error(), "did not delete") {
		t.Fatalf("err = %v, want an error when Lokalise reports no deletion", err)
	}
	if err := client.DeleteBranch(ctx, "p", 0); err == nil {
		t.Fatal("expected an error for branch id 0")
	}
	if _, err := client.FindBranch(ctx, "p", "feat"); err == nil || !strings.Contains(err.Error(), "not found") {
		t.Fatalf("err = %v", err)
	}
	for _, call := range []func() error{
		func() error { _, err := client.FindBranch(ctx, "p", " "); return err },
		func() error { _, err := client.CreateBranch(ctx, "p", " "); return err },
	} {
		if err := call(); err == nil || !strings.Contains(err.Error(), "name is required") {
			t.Fatalf("err = %v", err)
		}
	}
}

func TestListProjectKeysFollowsCursor(t *testing.T) {
	calls := 0
	client := newLokaliseTestClient(t, func(w http.ResponseWriter, r *http.Request) {
		calls++
		query := r.URL.Query()
		if query.Get("pagination") != "cursor" || query.Get("filter_keys") != "home.title,cta" || query.Get("filter_filenames") != "en.json" {
			t.Errorf("query = %s", r.URL.RawQuery)
		}
		if query.Get("cursor") == "" {
			w.Header().Set("X-Pagination-Next-Cursor", "next")
			_, _ = fmt.Fprint(w, `{"keys":[{"key_id":1,"key_name":{"ios":"a","android":"b","web":"home.title","other":"c"},"filenames":{"ios":"","android":"","web":"en.json","other":""},"description":"Title","platforms":["web"],"tags":["home"]}]}`)
			return
		}
		_, _ = fmt.Fprint(w, `{"keys":[{"key_id":2,"key_name":"cta","filenames":"en.json"}]}`)
	})
	got, err := client.ListProjectKeys(context.Background(), KeyListInput{ProjectID: "p", Keys: []string{"home.title", "cta"}, Filenames: []string{"en.json"}})
	if err != nil {
		t.Fatalf("ListProjectKeys: %v", err)
	}
	want := []KeyListItem{
		{ID: 1, Name: "home.title", Description: "Title", Filename: "en.json", Platforms: []string{"web"}, Tags: []string{"home"}},
		{ID: 2, Name: "cta", Filename: "en.json"},
	}
	if !reflect.DeepEqual(got, want) || calls != 2 {
		t.Fatalf("keys = %+v, calls = %d", got, calls)
	}
}

func TestPlatformValueForPlatforms(t *testing.T) {
	for _, tc := range []struct {
		json      string
		platforms []string
		first     string
		values    map[string]string
	}{
		{`" cta "`, []string{"web", "ios"}, "cta", nil},
		{`{"web":"cta","ios":"cta","android":"other"}`, []string{"ios", "web"}, "cta", nil},
		{`{"web":"cta","ios":"cta_ios"}`, []string{"ios", "web"}, "cta", map[string]string{"web": "cta", "ios": "cta_ios"}},
		{`{"web":"","ios":"en.strings"}`, []string{"web", "ios"}, "en.strings", map[string]string{"web": "", "ios": "en.strings"}},
		{`{"web":"a","ios":"a","android":"a","other":"b"}`, nil, "a", map[string]string{"web": "a", "ios": "a", "android": "a", "other": "b"}},
	} {
		var value platformValue
		if err := json.Unmarshal([]byte(tc.json), &value); err != nil {
			t.Fatalf("%s: %v", tc.json, err)
		}
		if first, values := value.forPlatforms(tc.platforms); first != tc.first || !reflect.DeepEqual(values, tc.values) {
			t.Errorf("%s: got %q, %v", tc.json, first, values)
		}
	}
}

func TestListProjectKeysRejectsRepeatedCursor(t *testing.T) {
	client := newLokaliseTestClient(t, func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("X-Pagination-Next-Cursor", "same")
		_, _ = fmt.Fprint(w, `{"keys":[]}`)
	})
	if _, err := client.ListProjectKeys(context.Background(), KeyListInput{ProjectID: "p"}); err == nil || !strings.Contains(err.Error(), "repeated cursor") {
		t.Fatalf("err = %v", err)
	}
}

func TestAdminCallsValidateAndReturnAPIErrors(t *testing.T) {
	client := newLokaliseTestClient(t, func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusForbidden)
		_, _ = fmt.Fprint(w, `{"error":{"code":403,"message":"Forbidden"}}`)
	})
	ctx := context.Background()
	calls := map[string]func(c *HTTPClient, projectID string) error{
		"status": func(c *HTTPClient, p string) error {
			_, err := c.GetProjectStatus(ctx, ProjectStatusInput{ProjectID: p})
			return err
		},
		"list branches": func(c *HTTPClient, p string) error { _, err := c.ListBranches(ctx, p); return err },
		"create branch": func(c *HTTPClient, p string) error { _, err := c.CreateBranch(ctx, p, "b"); return err },
		"delete branch": func(c *HTTPClient, p string) error { return c.DeleteBranch(ctx, p, 1) },
		"list keys": func(c *HTTPClient, p string) error {
			_, err := c.ListProjectKeys(ctx, KeyListInput{ProjectID: p})
			return err
		},
		"upload glossary": func(c *HTTPClient, p string) error {
			_, err := c.UploadGlossaryCSV(ctx, GlossaryUploadInput{ProjectID: p}, strings.NewReader("term\nAcme\n"))
			return err
		},
	}
	for name, call := range calls {
		if err := call(client, "p"); err == nil || !strings.Contains(err.Error(), "403") && !strings.Contains(err.Error(), "Forbidden") {
			t.Errorf("%s: err = %v, want the API error", name, err)
		}
		if err := call(client, " "); err == nil || !strings.Contains(err.Error(), "project id is required") {
			t.Errorf("%s: err = %v, want a project id error", name, err)
		}
		if err := call(nil, "p"); err == nil || !strings.Contains(err.Error(), "client is nil") {
			t.Errorf("%s: err = %v, want a nil client error", name, err)
		}
	}
	if _, err := client.ListProjects(ctx); err == nil {
		t.Error("ListProjects: expected the API error")
	}
	client.apiToken = ""
	if _, err := client.ListProjects(ctx); err == nil || !strings.Contains(err.Error(), "api token is required") {
		t.Errorf("err = %v, want a token error", err)
	}
}
