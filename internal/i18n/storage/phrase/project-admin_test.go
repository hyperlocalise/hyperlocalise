package phrase

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

func newPhraseTestClient(t *testing.T, routes map[string]http.HandlerFunc) *HTTPClient {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		handler, ok := routes[r.Method+" "+r.URL.Path]
		if !ok {
			t.Errorf("unexpected %s %s", r.Method, r.URL)
			http.NotFound(w, r)
			return
		}
		if got := r.Header.Get("Authorization"); !strings.HasSuffix(got, "secret") {
			t.Errorf("Authorization = %q", got)
		}
		handler(w, r)
	}))
	t.Cleanup(server.Close)
	client, err := NewHTTPClientWithBaseURL(Config{}, server.URL, server.Client())
	if err != nil {
		t.Fatalf("NewHTTPClientWithBaseURL: %v", err)
	}
	return client
}

func decodePhraseBody(t *testing.T, r *http.Request) map[string]any {
	t.Helper()
	var body map[string]any
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		t.Errorf("decode body: %v", err)
	}
	return body
}

func TestListProjectsPages(t *testing.T) {
	client := newPhraseTestClient(t, map[string]http.HandlerFunc{
		"GET /projects": func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Query().Get("page") == "2" {
				_, _ = fmt.Fprint(w, `[{"id":"last","name":"Last","slug":"last","main_format":"json"}]`)
				return
			}
			page := make([]ProjectListItem, defaultPageSize)
			writePhraseJSON(t, w, page)
		},
	})
	got, err := client.ListProjects(context.Background(), "secret")
	if err != nil {
		t.Fatalf("ListProjects: %v", err)
	}
	if len(got) != defaultPageSize+1 || got[defaultPageSize] != (ProjectListItem{ID: "last", Name: "Last", Slug: "last", MainFormat: "json"}) {
		t.Fatalf("got %d projects, last %+v", len(got), got[len(got)-1])
	}
}

func TestGetProjectStatus(t *testing.T) {
	details := func(stats string) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if got := r.URL.Query().Get("branch"); got != "feature" {
				t.Errorf("branch = %q", got)
			}
			_, _ = fmt.Fprintf(w, `{"id":"x","statistics":%s}`, stats)
		}
	}
	client := newPhraseTestClient(t, map[string]http.HandlerFunc{
		"GET /projects/p/locales": func(w http.ResponseWriter, _ *http.Request) {
			_, _ = fmt.Fprint(w, `[{"id":"l1","name":"en","code":"en","default":true},{"id":"l2","name":"French","code":"fr-FR"},{"id":"l3","name":"empty","code":"de"}]`)
		},
		"GET /projects/p/locales/l1": details(`{"keys_total_count":4,"keys_untranslated_count":0,"translations_unverified_count":0,"words_total_count":9,"missing_words_count":0}`),
		"GET /projects/p/locales/l2": details(`{"keys_total_count":1000,"keys_untranslated_count":1,"translations_unverified_count":2,"words_total_count":9,"missing_words_count":3}`),
		"GET /projects/p/locales/l3": details(`null`),
	})
	in := ProjectStatusInput{ProjectInput: ProjectInput{ProjectID: "p", APIToken: "secret", Branch: "feature"}, Locales: []string{"en", "FR-fr", "l2"}}
	got, err := client.GetProjectStatus(context.Background(), in)
	if err != nil {
		t.Fatalf("GetProjectStatus: %v", err)
	}
	want := []LocaleProgress{
		{ID: "l1", Name: "en", Code: "en", KeysTotal: 4, WordsTotal: 9, TranslationPercent: 100},
		{ID: "l2", Name: "French", Code: "fr-FR", KeysTotal: 1000, KeysUntranslated: 1, Unverified: 2, WordsTotal: 9, WordsMissing: 3, TranslationPercent: 99},
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("status = %+v, want %+v", got, want)
	}
	if !got[0].Complete() || got[1].Complete() {
		t.Fatal("only en is complete")
	}

	in.Locales = []string{"es"}
	if _, err := client.GetProjectStatus(context.Background(), in); err == nil || !strings.Contains(err.Error(), `locale "es" not found`) {
		t.Fatalf("err = %v", err)
	}
	in.Locales = nil
	if _, err := client.GetProjectStatus(context.Background(), in); err == nil || !strings.Contains(err.Error(), "no statistics") {
		t.Fatalf("err = %v", err)
	}
}

func TestBranchCalls(t *testing.T) {
	deleted := ""
	client := newPhraseTestClient(t, map[string]http.HandlerFunc{
		"GET /projects/p/branches": func(w http.ResponseWriter, _ *http.Request) {
			_, _ = fmt.Fprint(w, `[{"name":"feature/x","state":"success","created_at":"2026-01-01T00:00:00Z"}]`)
		},
		"POST /projects/p/branches": func(w http.ResponseWriter, r *http.Request) {
			if got := decodePhraseBody(t, r); !reflect.DeepEqual(got, map[string]any{"name": "new", "base": "main"}) {
				t.Errorf("body = %v", got)
			}
			w.WriteHeader(http.StatusCreated)
			_, _ = fmt.Fprint(w, `{"name":"new","state":"creating_branch"}`)
		},
		"DELETE /projects/p/branches/feature/x": func(w http.ResponseWriter, r *http.Request) {
			deleted = r.URL.EscapedPath()
			w.WriteHeader(http.StatusNoContent)
		},
	})
	ctx := context.Background()
	in := ProjectInput{ProjectID: "p", APIToken: "secret"}
	branches, err := client.ListBranches(ctx, in)
	if err != nil || len(branches) != 1 || branches[0].State != "success" {
		t.Fatalf("ListBranches = %+v, %v", branches, err)
	}
	in.Branch = "new"
	created, err := client.CreateBranch(ctx, in, " main ")
	if err != nil || created != (Branch{Name: "new", State: "creating_branch"}) {
		t.Fatalf("CreateBranch = %+v, %v", created, err)
	}
	in.Branch = "feature/x"
	if err := client.DeleteBranch(ctx, in); err != nil {
		t.Fatalf("DeleteBranch: %v", err)
	}
	if deleted != "/projects/p/branches/feature%2Fx" {
		t.Fatalf("deleted path = %q, want an escaped branch name", deleted)
	}
	in.Branch = " "
	if _, err := client.CreateBranch(ctx, in, ""); err == nil || !strings.Contains(err.Error(), "name is required") {
		t.Fatalf("err = %v", err)
	}
	if err := client.DeleteBranch(ctx, in); err == nil || !strings.Contains(err.Error(), "name is required") {
		t.Fatalf("err = %v", err)
	}
}

func TestListProjectKeys(t *testing.T) {
	client := newPhraseTestClient(t, map[string]http.HandlerFunc{
		"GET /projects/p/keys": func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Query().Get("q") != "tags:home" || r.URL.Query().Get("branch") != "b" {
				t.Errorf("query = %s", r.URL.RawQuery)
			}
			_, _ = fmt.Fprint(w, `[{"id":"k","name":"home.title","description":"Title","plural":true,"tags":["home"]}]`)
		},
	})
	got, err := client.ListProjectKeys(context.Background(), KeyListInput{ProjectInput: ProjectInput{ProjectID: "p", APIToken: "secret", Branch: "b"}, Query: "tags:home"})
	want := []KeyListItem{{ID: "k", Name: "home.title", Description: "Title", Plural: true, Tags: []string{"home"}}}
	if err != nil || !reflect.DeepEqual(got, want) {
		t.Fatalf("keys = %+v, %v", got, err)
	}
}

func TestPhraseAdminCallsValidateAndReturnAPIErrors(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		http.Error(w, `{"message":"Forbidden"}`, http.StatusForbidden)
	}))
	t.Cleanup(server.Close)
	client, err := NewHTTPClientWithBaseURL(Config{}, server.URL, server.Client())
	if err != nil {
		t.Fatal(err)
	}
	tmx := filepath.Join(t.TempDir(), "a.tmx")
	if err := os.WriteFile(tmx, []byte("<tmx/>"), 0o600); err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	project := func(token string) ProjectInput { return ProjectInput{ProjectID: "p", APIToken: token, Branch: "b"} }
	calls := map[string]func(token string) error{
		"projects": func(s string) error { _, err := client.ListProjects(ctx, s); return err },
		"status": func(s string) error {
			_, err := client.GetProjectStatus(ctx, ProjectStatusInput{ProjectInput: project(s)})
			return err
		},
		"list branches": func(s string) error { _, err := client.ListBranches(ctx, project(s)); return err },
		"create branch": func(s string) error { _, err := client.CreateBranch(ctx, project(s), ""); return err },
		"delete branch": func(s string) error { return client.DeleteBranch(ctx, project(s)) },
		"keys": func(s string) error {
			_, err := client.ListProjectKeys(ctx, KeyListInput{ProjectInput: project(s)})
			return err
		},
		"list glossaries": func(s string) error { _, err := client.ListGlossaries(ctx, "a", s); return err },
		"create glossary": func(s string) error { _, err := client.CreateGlossary(ctx, "a", s, "n", nil); return err },
		"upload glossary": func(s string) error {
			_, err := client.UploadGlossaryCSV(ctx, GlossaryUploadInput{AccountID: "a", GlossaryID: "g", APIToken: s}, strings.NewReader("source_term\nx\n"))
			return err
		},
		"list tms": func(s string) error { _, err := client.ListTranslationMemories(ctx, s, ""); return err },
		"create tm": func(s string) error {
			_, err := client.CreateTranslationMemory(ctx, TranslationMemoryCreateInput{APIToken: s, Name: "n", SourceLanguage: "en", TargetLanguages: []string{"fr"}})
			return err
		},
		"upload tm": func(s string) error {
			_, err := client.UploadTranslationMemoryTMX(ctx, TranslationMemoryUploadInput{APIToken: s, TranslationMemoryID: "t", FilePath: tmx})
			return err
		},
	}
	for name, call := range calls {
		if err := call("secret"); err == nil || !strings.Contains(err.Error(), "403") {
			t.Errorf("%s: err = %v, want the API error", name, err)
		}
		if err := call(" "); err == nil || !strings.Contains(err.Error(), "api token is required") {
			t.Errorf("%s: err = %v, want a token error", name, err)
		}
	}
	if _, err := client.ListBranches(ctx, ProjectInput{APIToken: "secret"}); err == nil || !strings.Contains(err.Error(), "project id is required") {
		t.Errorf("err = %v", err)
	}
}

func setPollInterval(t *testing.T) {
	t.Helper()
	previous := phraseTMSUploadPollInterval
	phraseTMSUploadPollInterval = time.Millisecond
	t.Cleanup(func() { phraseTMSUploadPollInterval = previous })
}
