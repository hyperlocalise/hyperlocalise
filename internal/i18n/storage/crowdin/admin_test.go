package crowdin

import (
	"context"
	"net/http"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

func TestListProjectsPages(t *testing.T) {
	client, mux, teardown := newCrowdinHTTPClientForTest(t)
	defer teardown()

	mux.HandleFunc("/api/v2/projects", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			t.Errorf("method = %s", r.Method)
		}
		var data []any
		switch offset := r.URL.Query().Get("offset"); offset {
		case "":
			for i := 1; i <= pageLimit; i++ {
				data = append(data, map[string]any{"data": map[string]any{"id": i, "name": "p"}})
			}
		case "500":
			data = append(data, map[string]any{"data": map[string]any{
				"id": 501, "name": "Last", "identifier": "last", "sourceLanguageId": "en", "targetLanguageIds": []string{"fr", "de"},
			}})
		default:
			t.Errorf("offset = %q", offset)
		}
		writeJSON(t, w, map[string]any{"data": data})
	})

	got, err := client.ListProjects(context.Background())
	if err != nil {
		t.Fatalf("ListProjects: %v", err)
	}
	want := ProjectSummary{ID: 501, Name: "Last", Identifier: "last", SourceLanguageID: "en", TargetLanguageIDs: []string{"fr", "de"}}
	if len(got) != 501 || !reflect.DeepEqual(got[500], want) {
		t.Fatalf("got %d projects, last %+v", len(got), got[len(got)-1])
	}
}

func TestFindAndDeleteBranch(t *testing.T) {
	client, mux, teardown := newCrowdinHTTPClientForTest(t)
	defer teardown()

	deleted := false
	mux.HandleFunc("/api/v2/projects/123/branches", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(t, w, map[string]any{"data": []any{
			map[string]any{"data": map[string]any{"id": 8, "name": "feature-2"}},
			map[string]any{"data": map[string]any{"id": 9, "name": "feature"}},
		}})
	})
	mux.HandleFunc("/api/v2/projects/123/branches/9", func(w http.ResponseWriter, r *http.Request) {
		assertRequest(t, r, http.MethodDelete, "/api/v2/projects/123/branches/9")
		deleted = true
		w.WriteHeader(http.StatusNoContent)
	})

	branch, err := client.FindBranch(context.Background(), "123", " feature ")
	if err != nil || branch.ID != 9 {
		t.Fatalf("FindBranch = %+v, %v; want the exact match", branch, err)
	}
	if err := client.DeleteBranch(context.Background(), "123", branch.ID); err != nil {
		t.Fatalf("DeleteBranch: %v", err)
	}
	if !deleted {
		t.Fatal("DELETE was not sent")
	}
	if _, err := client.FindBranch(context.Background(), "123", "feat"); err == nil || !strings.Contains(err.Error(), `"feat" not found`) {
		t.Fatalf("err = %v, want not found for a partial name", err)
	}
	if _, err := client.FindBranch(context.Background(), "123", " "); err == nil {
		t.Fatal("expected an error for an empty name")
	}
	if err := client.DeleteBranch(context.Background(), "123", 0); err == nil {
		t.Fatal("expected an error for branch id 0")
	}
	if err := client.DeleteBranch(context.Background(), "abc", 9); err == nil {
		t.Fatal("expected an error for a bad project id")
	}
}

func TestCreateGlossaryAndTranslationMemory(t *testing.T) {
	client, mux, teardown := newCrowdinHTTPClientForTest(t)
	defer teardown()

	mux.HandleFunc("/api/v2/glossaries", func(w http.ResponseWriter, r *http.Request) {
		assertRequest(t, r, http.MethodPost, "/api/v2/glossaries")
		assertJSONBody(t, r, map[string]any{"name": "Brand", "languageId": "en"})
		writeJSON(t, w, map[string]any{"data": map[string]any{"id": 4, "name": "Brand"}})
	})
	mux.HandleFunc("/api/v2/tms", func(w http.ResponseWriter, r *http.Request) {
		assertRequest(t, r, http.MethodPost, "/api/v2/tms")
		assertJSONBody(t, r, map[string]any{"name": "Main", "languageId": "en"})
		writeJSON(t, w, map[string]any{"data": map[string]any{"id": 5, "name": "Main"}})
	})

	glossary, err := client.CreateGlossary(context.Background(), " Brand ", " en ")
	if err != nil || glossary != (GlossarySummary{ID: 4, Name: "Brand"}) {
		t.Fatalf("CreateGlossary = %+v, %v", glossary, err)
	}
	memory, err := client.CreateTranslationMemory(context.Background(), "Main", "en")
	if err != nil || memory != (TranslationMemorySummary{ID: 5, Name: "Main"}) {
		t.Fatalf("CreateTranslationMemory = %+v, %v", memory, err)
	}
	if _, err := client.CreateGlossary(context.Background(), " ", "en"); err == nil || !strings.Contains(err.Error(), "name is required") {
		t.Fatalf("err = %v", err)
	}
	if _, err := client.CreateTranslationMemory(context.Background(), "Main", " "); err == nil || !strings.Contains(err.Error(), "language is required") {
		t.Fatalf("err = %v", err)
	}
}

func TestAdminCallsReturnAPIErrors(t *testing.T) {
	client, mux, teardown := newCrowdinHTTPClientForTest(t)
	defer teardown()
	mux.HandleFunc("/", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusForbidden)
		_, _ = w.Write([]byte(`{"error":{"code":403,"message":"Forbidden"}}`))
	})
	ctx := context.Background()
	calls := map[string]func() error{
		"projects":      func() error { _, err := client.ListProjects(ctx); return err },
		"find branch":   func() error { _, err := client.FindBranch(ctx, "123", "main"); return err },
		"delete branch": func() error { return client.DeleteBranch(ctx, "123", 1) },
		"glossary":      func() error { _, err := client.CreateGlossary(ctx, "a", "en"); return err },
		"tm":            func() error { _, err := client.CreateTranslationMemory(ctx, "a", "en"); return err },
	}
	for name, call := range calls {
		if err := call(); err == nil || !strings.Contains(err.Error(), "Forbidden") {
			t.Errorf("%s: err = %v, want the API message", name, err)
		}
	}
}

func TestLoadAccountConfig(t *testing.T) {
	dir := t.TempDir()
	t.Chdir(dir)
	t.Setenv("HOME", dir)
	t.Setenv("CROWDIN_PROJECT_ID", "")
	t.Setenv("CROWDIN_API_TOKEN", "")
	t.Setenv("CROWDIN_BASE_URL", "")
	t.Setenv("CROWDIN_PERSONAL_TOKEN", "")

	if _, err := LoadAccountConfig("", ""); err == nil || !strings.Contains(err.Error(), "api_token is required") {
		t.Fatalf("err = %v, want a token error", err)
	}

	t.Setenv("CROWDIN_PERSONAL_TOKEN", "from-env")
	cfg, err := LoadAccountConfig("", "")
	if err != nil || cfg.APIToken != "from-env" || cfg.ProjectID != "" {
		t.Fatalf("without a config file: %+v, %v", cfg, err)
	}

	if _, err := LoadAccountConfig(filepath.Join(dir, "missing.yml"), ""); err == nil {
		t.Fatal("expected an error for an explicit config path that does not exist")
	}

	content := "api_token: from-file\nbase_url: https://acme.api.crowdin.com\n"
	if err := os.WriteFile(filepath.Join(dir, "crowdin.yml"), []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
	cfg, err = LoadAccountConfig("", "")
	if err != nil || cfg.APIToken != "from-file" || cfg.APIBaseURL != "https://acme.api.crowdin.com" {
		t.Fatalf("with crowdin.yml and no project id: %+v, %v", cfg, err)
	}
}

func TestUploadTranslationFile(t *testing.T) {
	client, mux, teardown := newCrowdinHTTPClientForTest(t)
	defer teardown()
	path := filepath.Join(t.TempDir(), "fr.json")
	if err := os.WriteFile(path, []byte(`{"a":"b"}`), 0o600); err != nil {
		t.Fatal(err)
	}
	mux.HandleFunc("/api/v2/storages", func(w http.ResponseWriter, r *http.Request) {
		if got := r.Header.Get("Crowdin-API-FileName"); got != "fr.json" {
			t.Errorf("file name = %q", got)
		}
		writeJSON(t, w, map[string]any{"data": map[string]any{"id": 61, "fileName": "fr.json"}})
	})
	previousInterval := importPollInterval
	importPollInterval = time.Millisecond
	t.Cleanup(func() { importPollInterval = previousInterval })
	uploaded, finalStatus := false, "finished"
	mux.HandleFunc("/api/v2/projects/123/translations/imports", func(w http.ResponseWriter, r *http.Request) {
		assertJSONBody(t, r, map[string]any{"storageId": 61, "fileId": 17, "languageIds": []any{"fr"}})
		w.WriteHeader(http.StatusAccepted)
		writeJSON(t, w, map[string]any{"data": map[string]any{"identifier": "b5215a34", "status": "created", "progress": 0}})
	})
	mux.HandleFunc("/api/v2/projects/123/translations/imports/b5215a34", func(w http.ResponseWriter, _ *http.Request) {
		uploaded = true
		writeJSON(t, w, map[string]any{"data": map[string]any{"identifier": "b5215a34", "status": finalStatus, "progress": 100}})
	})
	if err := client.UploadTranslationFile(context.Background(), "123", "fr", 17, path); err != nil || !uploaded {
		t.Fatalf("UploadTranslationFile: %v, uploaded %t", err, uploaded)
	}
	finalStatus = "failed"
	if err := client.UploadTranslationFile(context.Background(), "123", "fr", 17, path); err == nil || !strings.Contains(err.Error(), "import failed") {
		t.Fatalf("err = %v, want the failed import", err)
	}
	if err := client.UploadTranslationFile(context.Background(), "x", "fr", 17, path); err == nil {
		t.Fatal("expected an error for a bad project id")
	}
	if err := client.UploadTranslationFile(context.Background(), "123", "fr", 17, path+".missing"); err == nil {
		t.Fatal("expected an error for a missing file")
	}
}
