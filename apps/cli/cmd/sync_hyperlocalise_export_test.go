package cmd

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	config "github.com/hyperlocalise/hyperlocalise/pkg/i18nconfig"
)

func newExportTestRuntime(t *testing.T, server *httptest.Server, cfg *config.I18NConfig) *hyperlocaliseSyncRuntime {
	t.Helper()
	dir, err := os.Getwd()
	if err != nil {
		t.Fatalf("getwd: %v", err)
	}
	return &hyperlocaliseSyncRuntime{
		cfg:        cfg,
		configRoot: dir,
		projectID:  "project-1",
		client: &hyperlocaliseAPIClient{
			baseURL:    server.URL,
			apiKey:     "test-key",
			httpClient: server.Client(),
		},
	}
}

func jsonBucketConfig(targets []string, to string) *config.I18NConfig {
	return &config.I18NConfig{
		Locales: config.LocaleConfig{Source: "en", Targets: targets},
		Buckets: map[string]config.BucketConfig{
			"json": {Files: []config.BucketFileMapping{{From: "locales/{{source}}/*.json", To: to}}},
		},
	}
}

func TestHyperlocalisePullSendsExportOptions(t *testing.T) {
	t.Chdir(t.TempDir())
	writePullSourceFile(t, "locales/en/app.json", `{"a":"A"}`)
	writePullSourceFile(t, "docs/en/guide.png", "png")

	var translationRequests, variantRequests atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		switch r.URL.Path {
		case "/v1/projects/project-1/translations/download":
			translationRequests.Add(1)
			for key, want := range map[string]string{
				"branch": "release-1", "approvedOnly": "true", "skipUntranslatedStrings": "true", "skipUntranslatedFiles": "true", "locale": "fr",
			} {
				if got := q.Get(key); got != want {
					t.Errorf("%s = %q, want %q", key, got, want)
				}
			}
			_, _ = w.Write([]byte(`{"a":"Fr"}`))
		case "/v1/projects/project-1/files/download":
			variantRequests.Add(1)
			if got := q.Get("branch"); got != "release-1" {
				t.Errorf("variant branch = %q, want release-1", got)
			}
			if q.Has("approvedOnly") {
				t.Errorf("variant download should not send approvedOnly")
			}
			_, _ = w.Write([]byte("fr-png"))
		default:
			t.Errorf("unexpected path %s", r.URL.Path)
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(server.Close)

	cfg := jsonBucketConfig([]string{"fr"}, "locales/{{target}}/*.json")
	cfg.Buckets["images"] = config.BucketConfig{Files: []config.BucketFileMapping{{From: "docs/{{source}}/*.png", To: "docs/{{target}}/*.png"}}}
	rt := newExportTestRuntime(t, server, cfg)

	report, err := runHyperlocalisePull(context.Background(), rt, syncCommonOptions{
		branch:      "release-1",
		concurrency: 4,
		export:      hyperlocaliseExportFlags{approvedOnly: true, skipUntranslatedStrings: true, skipUntranslatedFiles: true},
	})
	if err != nil {
		t.Fatalf("pull: %v", err)
	}
	if report.Downloaded != 2 || translationRequests.Load() != 1 || variantRequests.Load() != 1 {
		t.Fatalf("report = %#v, translation requests = %d, variant requests = %d", report, translationRequests.Load(), variantRequests.Load())
	}
}

func TestHyperlocalisePullOmitsDefaultExportOptions(t *testing.T) {
	t.Chdir(t.TempDir())
	writePullSourceFile(t, "locales/en/app.json", `{"a":"A"}`)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		for _, key := range []string{"branch", "approvedOnly", "skipUntranslatedStrings", "skipUntranslatedFiles"} {
			if r.URL.Query().Has(key) {
				t.Errorf("unexpected query param %s", key)
			}
		}
		_, _ = w.Write([]byte(`{"a":"Fr"}`))
	}))
	t.Cleanup(server.Close)

	rt := newExportTestRuntime(t, server, jsonBucketConfig([]string{"fr"}, "locales/{{target}}/*.json"))
	if _, err := runHyperlocalisePull(context.Background(), rt, syncCommonOptions{}); err != nil {
		t.Fatalf("pull: %v", err)
	}
}

func TestHyperlocalisePullSkipsUntranslatedFilesAndReportsUnsupportedFormats(t *testing.T) {
	t.Chdir(t.TempDir())
	writePullSourceFile(t, "locales/en/app.json", `{"a":"A"}`)
	writePullSourceFile(t, "locales/en/empty.json", `{"b":"B"}`)
	writePullSourceFile(t, "locales/en/legacy.json", `{"c":"C"}`)

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Query().Get("sourcePath") {
		case "locales/en/empty.json":
			w.WriteHeader(http.StatusNotFound)
			_, _ = w.Write([]byte(`{"error":"file_untranslated"}`))
		case "locales/en/legacy.json":
			w.WriteHeader(http.StatusUnprocessableEntity)
			_, _ = w.Write([]byte(`{"error":"skip_untranslated_strings_unsupported"}`))
		default:
			_, _ = w.Write([]byte(`{"a":"Fr"}`))
		}
	}))
	t.Cleanup(server.Close)

	rt := newExportTestRuntime(t, server, jsonBucketConfig([]string{"fr"}, "locales/{{target}}/*.json"))
	report, err := runHyperlocalisePull(context.Background(), rt, syncCommonOptions{
		concurrency: 2,
		export:      hyperlocaliseExportFlags{skipUntranslatedStrings: true, skipUntranslatedFiles: true},
	})
	if err == nil || !strings.Contains(err.Error(), "locales/en/legacy.json (fr): --skip-untranslated-strings is not supported") {
		t.Fatalf("err = %v, want unsupported-format failure for legacy.json", err)
	}
	if strings.Contains(err.Error(), "empty.json") {
		t.Fatalf("untranslated file should not fail the pull: %v", err)
	}
	if report.Downloaded != 1 || report.Failed != 1 || report.Missing != 0 || report.Skipped != 1 {
		t.Fatalf("report = %#v", report)
	}
	if len(report.Untranslated) != 1 || report.Untranslated[0] != "locales/en/empty.json (fr)" {
		t.Fatalf("untranslated = %#v", report.Untranslated)
	}
	if _, err := os.Stat("locales/fr/empty.json"); !os.IsNotExist(err) {
		t.Fatalf("untranslated file should not be written, stat err = %v", err)
	}
	if _, err := os.Stat("locales/fr/app.json"); err != nil {
		t.Fatalf("translated file should be written: %v", err)
	}
}

func TestHyperlocalisePullFailsOnUnknownBranch(t *testing.T) {
	t.Chdir(t.TempDir())
	writePullSourceFile(t, "locales/en/app.json", `{"a":"A"}`)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNotFound)
		_, _ = w.Write([]byte(`{"error":"branch_not_found"}`))
	}))
	t.Cleanup(server.Close)

	rt := newExportTestRuntime(t, server, jsonBucketConfig([]string{"fr"}, "locales/{{target}}/*.json"))
	_, err := runHyperlocalisePull(context.Background(), rt, syncCommonOptions{branch: "nope", allowMissing: true})
	if err == nil || !strings.Contains(err.Error(), `branch "nope" not found`) {
		t.Fatalf("err = %v, want branch not found", err)
	}
}

func TestHyperlocalisePullDownloadsConcurrently(t *testing.T) {
	t.Chdir(t.TempDir())
	const files = 6
	for i := range files {
		writePullSourceFile(t, filepath.Join("locales", "en", string(rune('a'+i))+".json"), `{"a":"A"}`)
	}

	var inFlight, maxInFlight atomic.Int32
	var mu sync.Mutex
	release := make(chan struct{})
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		current := inFlight.Add(1)
		mu.Lock()
		if current > maxInFlight.Load() {
			maxInFlight.Store(current)
		}
		if current == 3 {
			close(release)
		}
		mu.Unlock()
		select {
		case <-release:
		case <-time.After(2 * time.Second):
		}
		inFlight.Add(-1)
		_, _ = w.Write([]byte(`{"a":"Fr"}`))
	}))
	t.Cleanup(server.Close)

	rt := newExportTestRuntime(t, server, jsonBucketConfig([]string{"fr"}, "locales/{{target}}/*.json"))
	report, err := runHyperlocalisePull(context.Background(), rt, syncCommonOptions{concurrency: 3})
	if err != nil {
		t.Fatalf("pull: %v", err)
	}
	if report.Downloaded != files {
		t.Fatalf("downloaded = %d, want %d", report.Downloaded, files)
	}
	if got := maxInFlight.Load(); got != 3 {
		t.Fatalf("max concurrent downloads = %d, want 3", got)
	}
}

func TestHyperlocalisePullAppliesLocaleMappingToTargetPaths(t *testing.T) {
	t.Chdir(t.TempDir())
	writePullSourceFile(t, "locales/en/app.json", `{"a":"A"}`)

	var projectRequests atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/v1/projects/project-1":
			projectRequests.Add(1)
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"project":{"id":"project-1","localeCodeMapping":{"pt-BR":"pt_BR","zh-Hans":"zh-CN"}}}`))
		case "/v1/projects/project-1/translations/download":
			_, _ = w.Write([]byte(`{"a":"` + r.URL.Query().Get("locale") + `"}`))
		default:
			t.Errorf("unexpected path %s", r.URL.Path)
		}
	}))
	t.Cleanup(server.Close)

	cfg := jsonBucketConfig([]string{"pt-BR", "zh-Hans", "fr"}, "locales/{{target}}/{{androidCode}}/*.json")
	cfg.Locales.Mapping = map[string]string{"zh-Hans": "zh_Hans_override"}
	rt := newExportTestRuntime(t, server, cfg)
	rt.fetchProjectLocaleMapping = true

	report, err := runHyperlocalisePull(context.Background(), rt, syncCommonOptions{concurrency: 2})
	if err != nil {
		t.Fatalf("pull: %v", err)
	}
	if report.Downloaded != 3 || projectRequests.Load() != 1 {
		t.Fatalf("report = %#v, project requests = %d", report, projectRequests.Load())
	}
	for path, locale := range map[string]string{
		"locales/pt_BR/pt-rBR/app.json":               "pt-BR",
		"locales/zh_Hans_override/b+zh+Hans/app.json": "zh-Hans",
		"locales/fr/fr/app.json":                      "fr",
	} {
		content, err := os.ReadFile(path)
		if err != nil {
			t.Fatalf("read %s: %v", path, err)
		}
		if string(content) != `{"a":"`+locale+`"}` {
			t.Fatalf("%s = %s, want API locale %s", path, content, locale)
		}
	}
}

func TestHyperlocaliseProjectLocaleMappingRejectsDotSegmentCodes(t *testing.T) {
	for _, code := range []string{".", "..", "a..b", "pt/BR"} {
		t.Run(code, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				_, _ = w.Write([]byte(`{"project":{"id":"project-1","localeCodeMapping":{"pt-BR":"` + code + `"}}}`))
			}))
			t.Cleanup(server.Close)
			rt := &hyperlocaliseSyncRuntime{
				client:                    &hyperlocaliseAPIClient{baseURL: server.URL, apiKey: "k", httpClient: server.Client()},
				projectID:                 "project-1",
				fetchProjectLocaleMapping: true,
			}
			if mapping, err := rt.localeMapping(context.Background()); err == nil {
				t.Fatalf("expected an error for code %q, got mapping %#v", code, mapping)
			}
		})
	}
}

func TestHyperlocaliseProjectLocaleMappingToleratesMissingRouteAndField(t *testing.T) {
	for name, handler := range map[string]http.HandlerFunc{
		"missing route": func(w http.ResponseWriter, _ *http.Request) { http.NotFound(w, nil) },
		"missing field": func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte(`{"project":{"id":"project-1"}}`)) },
	} {
		t.Run(name, func(t *testing.T) {
			server := httptest.NewServer(handler)
			t.Cleanup(server.Close)
			client := &hyperlocaliseAPIClient{baseURL: server.URL, apiKey: "k", httpClient: server.Client()}
			mapping, err := client.getProjectLocaleMapping(context.Background(), "project-1")
			if err != nil || len(mapping) != 0 {
				t.Fatalf("mapping = %#v, err = %v", mapping, err)
			}
		})
	}
}

func TestHyperlocaliseBuildPollsAndDownloadsZip(t *testing.T) {
	dir := t.TempDir()
	oldInterval := hyperlocalisePollInterval
	hyperlocalisePollInterval = time.Millisecond
	t.Cleanup(func() { hyperlocalisePollInterval = oldInterval })

	var polls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch {
		case r.Method == http.MethodPost && r.URL.Path == "/v1/projects/project-1/translations/builds":
			var body map[string]any
			if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
				t.Errorf("decode body: %v", err)
			}
			if body["branch"] != "release" || body["approvedOnly"] != true || body["skipUntranslatedFiles"] != true ||
				body["pathTemplate"] != "{{androidCode}}/{{sourceName}}{{sourceExt}}" {
				t.Errorf("unexpected build body %#v", body)
			}
			if locales, _ := body["locales"].([]any); len(locales) != 1 || locales[0] != "fr" {
				t.Errorf("locales = %#v", body["locales"])
			}
			w.WriteHeader(http.StatusAccepted)
			_, _ = w.Write([]byte(`{"build":{"id":"build-1","status":"queued"}}`))
		case r.Method == http.MethodGet && r.URL.Path == "/v1/projects/project-1/translations/builds/build-1":
			if polls.Add(1) < 2 {
				_, _ = w.Write([]byte(`{"build":{"id":"build-1","status":"running"}}`))
				return
			}
			_, _ = w.Write([]byte(`{"build":{"id":"build-1","status":"finished","fileCount":2,"skipped":[{"sourcePath":"a.json","locale":"fr","reason":"file_untranslated"}],"failures":[]}}`))
		case r.URL.Path == "/v1/projects/project-1/translations/builds/build-1/download":
			w.Header().Set("Content-Type", "application/zip")
			_, _ = w.Write([]byte("PK-zip"))
		default:
			t.Errorf("unexpected %s %s", r.Method, r.URL.Path)
		}
	}))
	t.Cleanup(server.Close)

	rt := &hyperlocaliseSyncRuntime{projectID: "project-1", client: &hyperlocaliseAPIClient{baseURL: server.URL, apiKey: "k", httpClient: server.Client()}}
	zipPath := filepath.Join(dir, "out", "translations.zip")
	report, err := runHyperlocaliseBuild(context.Background(), rt, syncBuildOptions{
		locales:      []string{"fr"},
		branch:       "release",
		export:       hyperlocaliseExportFlags{approvedOnly: true, skipUntranslatedFiles: true},
		pathTemplate: "{{androidCode}}/{{sourceName}}{{sourceExt}}",
		zipPath:      zipPath,
		timeout:      time.Minute,
	})
	if err != nil {
		t.Fatalf("build: %v", err)
	}
	if !report.Complete || report.FileCount != 2 || len(report.Skipped) != 1 || report.Zip != zipPath {
		t.Fatalf("report = %#v", report)
	}
	content, err := os.ReadFile(zipPath)
	if err != nil || string(content) != "PK-zip" {
		t.Fatalf("zip = %q, err = %v", content, err)
	}

	var out strings.Builder
	if err := writeHyperlocaliseBuildReport(&out, report, "text"); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(out.String(), "skipped: a.json (fr): file_untranslated") {
		t.Fatalf("text report = %q", out.String())
	}
}

func TestHyperlocaliseBuildReportsFailedBuild(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "/download") {
			t.Errorf("failed build should not be downloaded")
		}
		w.WriteHeader(http.StatusAccepted)
		_, _ = w.Write([]byte(`{"build":{"id":"build-1","status":"failed","error":"render crashed"}}`))
	}))
	t.Cleanup(server.Close)

	rt := &hyperlocaliseSyncRuntime{projectID: "project-1", client: &hyperlocaliseAPIClient{baseURL: server.URL, apiKey: "k", httpClient: server.Client()}}
	report, err := runHyperlocaliseBuild(context.Background(), rt, syncBuildOptions{zipPath: filepath.Join(t.TempDir(), "x.zip")})
	if err == nil || !strings.Contains(err.Error(), "render crashed") || report.Complete {
		t.Fatalf("report = %#v, err = %v", report, err)
	}
}

func TestHyperlocalisePushUploadsExistingTranslations(t *testing.T) {
	t.Chdir(t.TempDir())
	oldInterval := hyperlocalisePollInterval
	hyperlocalisePollInterval = time.Millisecond
	t.Cleanup(func() { hyperlocalisePollInterval = oldInterval })

	writePushSourceFile(t, "locales/en/app.json", `{"a":"A"}`)
	writePushSourceFile(t, "locales/pt_BR/app.json", `{"a":"Pt"}`)
	// fr has no local translation and is not uploaded.

	var mu sync.Mutex
	var imports []map[string]string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch {
		case r.URL.Path == "/v1/projects/project-1":
			_, _ = w.Write([]byte(`{"project":{"localeCodeMapping":{"pt-BR":"pt_BR"}}}`))
		case r.URL.Path == "/v1/files":
			if err := r.ParseMultipartForm(1 << 20); err != nil {
				t.Errorf("parse: %v", err)
			}
			if got := r.FormValue("branch"); got != "feature" {
				t.Errorf("source upload branch = %q", got)
			}
			_, _ = w.Write([]byte(`{"file":{"id":"file-1"}}`))
		case r.Method == http.MethodPost && r.URL.Path == "/v1/projects/project-1/translations/imports":
			if err := r.ParseMultipartForm(1 << 20); err != nil {
				t.Errorf("parse: %v", err)
			}
			file, _, err := r.FormFile("file")
			if err != nil {
				t.Errorf("file: %v", err)
				return
			}
			content, _ := io.ReadAll(file)
			_ = file.Close()
			mu.Lock()
			imports = append(imports, map[string]string{
				"sourcePath": r.FormValue("sourcePath"), "locale": r.FormValue("locale"), "branch": r.FormValue("branch"),
				"status": r.FormValue("status"), "allowEqualToSource": r.FormValue("allowEqualToSource"),
				"overwriteApproved": r.FormValue("overwriteApproved"), "file": string(content),
			})
			mu.Unlock()
			w.WriteHeader(http.StatusAccepted)
			_, _ = w.Write([]byte(`{"import":{"id":"import-1","status":"queued"}}`))
		case r.Method == http.MethodGet && r.URL.Path == "/v1/projects/project-1/translations/imports/import-1":
			_, _ = w.Write([]byte(`{"import":{"id":"import-1","status":"finished"}}`))
		default:
			t.Errorf("unexpected %s %s", r.Method, r.URL.Path)
		}
	}))
	t.Cleanup(server.Close)

	rt := newExportTestRuntime(t, server, jsonBucketConfig([]string{"pt-BR", "fr"}, "locales/{{target}}/*.json"))
	rt.fetchProjectLocaleMapping = true
	report, err := runHyperlocalisePush(context.Background(), rt, syncCommonOptions{
		branch: "feature",
		translations: hyperlocaliseTranslationUploadFlags{
			enabled: true, importStatus: hyperlocaliseImportStatusApproved, overwriteApproved: true, wait: true, waitTimeout: time.Minute,
		},
	})
	if err != nil {
		t.Fatalf("push: %v", err)
	}
	if len(imports) != 1 {
		t.Fatalf("imports = %#v, want one", imports)
	}
	want := map[string]string{
		"sourcePath": "locales/en/app.json", "locale": "pt-BR", "branch": "feature", "status": "approved",
		"allowEqualToSource": "false", "overwriteApproved": "true", "file": `{"a":"Pt"}`,
	}
	for key, value := range want {
		if imports[0][key] != value {
			t.Errorf("import %s = %q, want %q", key, imports[0][key], value)
		}
	}
	if len(report.Translations) != 1 || report.Translations[0].Status != "finished" || report.Translations[0].Path != "locales/pt_BR/app.json" {
		t.Fatalf("translations = %#v", report.Translations)
	}
}

func TestHyperlocalisePushReportsFailedTranslationImport(t *testing.T) {
	t.Chdir(t.TempDir())
	writePushSourceFile(t, "locales/en/app.json", `{"a":"A"}`)
	writePushSourceFile(t, "locales/fr/app.json", `{"a":"Fr"}`)

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/v1/files" {
			_, _ = w.Write([]byte(`{"file":{"id":"file-1"}}`))
			return
		}
		w.WriteHeader(http.StatusBadRequest)
		_, _ = w.Write([]byte(`{"error":"translation_file_format_mismatch"}`))
	}))
	t.Cleanup(server.Close)

	rt := newExportTestRuntime(t, server, jsonBucketConfig([]string{"fr"}, "locales/{{target}}/*.json"))
	report, err := runHyperlocalisePush(context.Background(), rt, syncCommonOptions{
		translations: hyperlocaliseTranslationUploadFlags{enabled: true, importStatus: hyperlocaliseImportStatusNeedsReview},
	})
	if err == nil || !strings.Contains(err.Error(), "translation_file_format_mismatch") {
		t.Fatalf("err = %v", err)
	}
	if report.UploadedFiles != 1 || report.FailedItems != 1 || len(report.Translations) != 1 || report.Translations[0].Status != "failed" {
		t.Fatalf("report = %#v", report)
	}
}

func TestHyperlocaliseDryRunPullToleratesUnauthorizedLocaleMapping(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusUnauthorized)
		_, _ = w.Write([]byte(`{"error":"unauthorized","message":"Invalid or revoked API key"}`))
	}))
	t.Cleanup(server.Close)
	newRuntime := func() *hyperlocaliseSyncRuntime {
		return &hyperlocaliseSyncRuntime{
			cfg: &config.I18NConfig{
				Locales: config.LocaleConfig{
					Source:  "en-US",
					Targets: []string{"pt-BR"},
					Mapping: map[string]string{"pt-BR": "pt"},
				},
			},
			client:                    &hyperlocaliseAPIClient{baseURL: server.URL, apiKey: "k", httpClient: server.Client()},
			projectID:                 "project-1",
			fetchProjectLocaleMapping: true,
		}
	}

	mapping, warnings, err := newRuntime().planningLocaleMapping(context.Background(), true)
	if err != nil {
		t.Fatalf("dry run: %v", err)
	}
	if mapping["pt-BR"] != "pt" || len(mapping) != 1 {
		t.Fatalf("mapping = %#v, want locales.mapping fallback", mapping)
	}
	if len(warnings) != 1 || !strings.Contains(warnings[0], "401") {
		t.Fatalf("warnings = %#v, want one 401 warning", warnings)
	}

	if _, _, err := newRuntime().planningLocaleMapping(context.Background(), false); err == nil {
		t.Fatal("expected a real run to fail on 401")
	}
}
