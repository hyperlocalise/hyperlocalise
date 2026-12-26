package cmd

import (
	"bytes"
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"

	config "github.com/hyperlocalise/hyperlocalise/pkg/i18nconfig"
)

func TestSyncCommonOptionsDefaultToApplyMode(t *testing.T) {
	o := defaultSyncCommonOptions()
	if o.dryRun {
		t.Fatalf("expected sync dry-run default to be false")
	}
}

func TestSyncPullHelpDoesNotExposeManifestFlag(t *testing.T) {
	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"sync", "pull", "--help"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("sync pull help: %v", err)
	}
	help := out.String()
	if strings.Contains(help, "--manifest") {
		t.Fatalf("sync pull help should not expose --manifest flag:\n%s", help)
	}
	if strings.Contains(help, "--force-conflicts") {
		t.Fatalf("sync pull help should not expose --force-conflicts:\n%s", help)
	}
}

func TestSyncPushHelpDoesNotExposeCuratedOverDraftFlag(t *testing.T) {
	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"sync", "push", "--help"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("sync push help: %v", err)
	}
	help := out.String()
	if strings.Contains(help, "--apply-curated-over-draft") {
		t.Fatalf("sync push help should not expose --apply-curated-over-draft:\n%s", help)
	}
}

func TestSyncRequiresHyperlocaliseOrStorageAdapter(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	content := `{
	  "locales": {"source":"en","targets":["fr"]},
	  "buckets": {"json":{"files":[{"from":"lang/{{source}}.json","to":"lang/{{target}}.json"}]}},
	  "groups": {"default":{"targets":["fr"],"buckets":["json"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	for _, args := range [][]string{
		{"sync", "pull", "--config", configPath},
		{"sync", "push", "--config", configPath},
	} {
		cmd := newRootCmd("")
		out := bytes.NewBuffer(nil)
		cmd.SetOut(out)
		cmd.SetErr(out)
		cmd.SetArgs(args)

		err := cmd.Execute()
		if err == nil {
			t.Fatalf("expected %v error without hyperlocalise or storage.adapter", args)
		}
		if !strings.Contains(err.Error(), "hyperlocalise") || !strings.Contains(err.Error(), "storage.adapter") {
			t.Fatalf("%v unexpected error: %v", args, err)
		}
	}
}

func TestSyncNativeRejectsForceConflicts(t *testing.T) {
	t.Setenv("HYPERLOCALISE_API_KEY", "")
	dir := t.TempDir()
	configPath := writeSyncTestConfig(t, dir, `"hyperlocalise": {"project_id": "proj"}`)

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"sync", "push", "--config", configPath, "--force-conflicts"})

	err := cmd.Execute()
	if err == nil {
		t.Fatalf("expected native sync push to reject --force-conflicts")
	}
	if !strings.Contains(err.Error(), "does not support --force-conflicts") {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestSyncBothConfigsNativeWins(t *testing.T) {
	t.Setenv("HYPERLOCALISE_API_KEY", "")
	dir := t.TempDir()
	configPath := writeSyncTestConfig(t, dir, `
	  "hyperlocalise": {"project_id": "proj"},
	  "storage": {"adapter": "not-a-real-adapter", "config": {"projectID": "proj"}}
	`)

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"sync", "pull", "--config", configPath})

	err := cmd.Execute()
	if err == nil {
		t.Fatalf("expected native path error when both configs are set")
	}
	if !strings.Contains(err.Error(), "hyperlocalise api key is required") {
		t.Fatalf("unexpected error: %v", err)
	}
	if strings.Contains(err.Error(), "unknown adapter") {
		t.Fatalf("native path should win over storage.adapter: %v", err)
	}
}

func TestSyncAdapterOnlyUnknownAdapter(t *testing.T) {
	dir := t.TempDir()
	configPath := writeSyncTestConfig(t, dir, `"storage": {"adapter": "not-a-real-adapter", "config": {"projectID": "proj"}}`)

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"sync", "pull", "--config", configPath})

	err := cmd.Execute()
	if err == nil {
		t.Fatalf("expected adapter-only sync to fail for unknown adapter")
	}
	if !strings.Contains(err.Error(), "unknown adapter") {
		t.Fatalf("unexpected error: %v", err)
	}
	if strings.Contains(err.Error(), "hyperlocalise config is required") {
		t.Fatalf("adapter-only path should not require hyperlocalise: %v", err)
	}
}

func TestSyncAdapterOnlyRegistersBuiltins(t *testing.T) {
	t.Setenv("LOKALISE_API_TOKEN", "")
	t.Setenv("HL652_MISSING_LOKALISE_TOKEN", "")
	dir := t.TempDir()
	configPath := writeSyncTestConfig(t, dir, `"storage": {"adapter": "lokalise", "config": {"projectID": "proj", "apiTokenEnv": "HL652_MISSING_LOKALISE_TOKEN"}}`)

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"sync", "push", "--config", configPath})

	err := cmd.Execute()
	if err == nil {
		t.Fatalf("expected lokalise adapter config error")
	}
	if !strings.Contains(err.Error(), "API token is required") {
		t.Fatalf("unexpected error: %v", err)
	}
	if strings.Contains(err.Error(), "unknown adapter") {
		t.Fatalf("lokalise should be registered via RegisterBuiltins: %v", err)
	}
	if strings.Contains(err.Error(), "hyperlocalise config is required") {
		t.Fatalf("adapter-only path should not require hyperlocalise: %v", err)
	}
}

func TestSyncAdapterOnlyAllowsForceConflicts(t *testing.T) {
	dir := t.TempDir()
	configPath := writeSyncTestConfig(t, dir, `"storage": {"adapter": "not-a-real-adapter", "config": {"projectID": "proj"}}`)

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"sync", "push", "--config", configPath, "--force-conflicts"})

	err := cmd.Execute()
	if err == nil {
		t.Fatalf("expected adapter-only sync push to fail after routing")
	}
	if strings.Contains(err.Error(), "does not support --force-conflicts") {
		t.Fatalf("TMS path should accept --force-conflicts: %v", err)
	}
	if !strings.Contains(err.Error(), "unknown adapter") {
		t.Fatalf("unexpected error: %v", err)
	}
}

func writeSyncTestConfig(t *testing.T, dir, extraJSON string) string {
	t.Helper()
	configPath := filepath.Join(dir, "i18n.jsonc")
	content := `{
	  "locales": {"source":"en","targets":["fr"]},
	  "buckets": {"json":{"files":[{"from":"lang/{{source}}.json","to":"lang/{{target}}.json"}]}},
	  "groups": {"default":{"targets":["fr"],"buckets":["json"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate"}}},
	  ` + extraJSON + `
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}
	return configPath
}

func TestHyperlocaliseSyncRecognizesINIFiles(t *testing.T) {
	if got := inferHyperlocaliseFileFormat("locales/en.ini"); got != "ini" {
		t.Fatalf("inferHyperlocaliseFileFormat(.ini) = %q, want ini", got)
	}
	if got := contentTypeForPath("locales/en.ini"); got != "text/plain" {
		t.Fatalf("contentTypeForPath(.ini) = %q, want text/plain", got)
	}
}

func TestHyperlocaliseSyncRecognizesFluentFiles(t *testing.T) {
	if got := inferHyperlocaliseFileFormat("locales/en.ftl"); got != "fluent" {
		t.Fatalf("inferHyperlocaliseFileFormat(.ftl) = %q, want fluent", got)
	}
	if got := contentTypeForPath("locales/en.ftl"); got != "text/plain" {
		t.Fatalf("contentTypeForPath(.ftl) = %q, want text/plain", got)
	}
}

func TestHyperlocaliseSyncRecognizesQtLinguistFiles(t *testing.T) {
	if got := inferHyperlocaliseFileFormat("translations/app_de.ts"); got != "qt-ts" {
		t.Fatalf("inferHyperlocaliseFileFormat(.ts) = %q, want qt-ts", got)
	}
	if got := contentTypeForPath("translations/app_de.ts"); got != "text/xml" {
		t.Fatalf("contentTypeForPath(.ts) = %q, want text/xml", got)
	}
}

func TestHyperlocaliseSyncRecognizesSubtitleFiles(t *testing.T) {
	if got := inferHyperlocaliseFileFormat("captions/en.srt"); got != "srt" {
		t.Fatalf("inferHyperlocaliseFileFormat(.srt) = %q, want srt", got)
	}
	if got := inferHyperlocaliseFileFormat("captions/en.vtt"); got != "vtt" {
		t.Fatalf("inferHyperlocaliseFileFormat(.vtt) = %q, want vtt", got)
	}
	if got := inferHyperlocaliseFileFormat("captions/en.sbv"); got != "sbv" {
		t.Fatalf("inferHyperlocaliseFileFormat(.sbv) = %q, want sbv", got)
	}
	if got := inferHyperlocaliseFileFormat("locales/en.toml"); got != "toml" {
		t.Fatalf("inferHyperlocaliseFileFormat(.toml) = %q, want toml", got)
	}
	if got := inferHyperlocaliseFileFormat("locales/messages.tsv"); got != "tsv" {
		t.Fatalf("inferHyperlocaliseFileFormat(.tsv) = %q, want tsv", got)
	}
	if got := inferHyperlocaliseFileFormat("assets/mark.svg"); got != "svg" {
		t.Fatalf("inferHyperlocaliseFileFormat(.svg) = %q, want svg", got)
	}
	if got := contentTypeForPath("captions/en.srt"); got == "application/octet-stream" {
		t.Fatalf("contentTypeForPath(.srt) = %q, want a text subtitle type", got)
	}
	if got := contentTypeForPath("captions/en.vtt"); got == "application/octet-stream" {
		t.Fatalf("contentTypeForPath(.vtt) = %q, want a text subtitle type", got)
	}
	if got := contentTypeForPath("captions/en.sbv"); got != "text/plain" {
		t.Fatalf("contentTypeForPath(.sbv) = %q, want text/plain", got)
	}
	if got := contentTypeForPath("locales/en.toml"); !strings.HasPrefix(got, "application/toml") {
		t.Fatalf("contentTypeForPath(.toml) = %q, want application/toml", got)
	}
	if got := contentTypeForPath("locales/messages.tsv"); !strings.HasPrefix(got, "text/tab-separated-values") {
		t.Fatalf("contentTypeForPath(.tsv) = %q, want text/tab-separated-values", got)
	}
	if got := contentTypeForPath("assets/mark.svg"); !strings.HasPrefix(got, "image/svg+xml") {
		t.Fatalf("contentTypeForPath(.svg) = %q, want image/svg+xml", got)
	}
}

func TestHyperlocaliseSyncRecognizesImageFiles(t *testing.T) {
	cases := []struct {
		path   string
		format string
	}{
		{path: "assets/banner.png", format: "png"},
		{path: "assets/banner.jpg", format: "jpeg"},
		{path: "assets/banner.jpeg", format: "jpeg"},
		{path: "assets/banner.webp", format: "webp"},
	}
	for _, tc := range cases {
		if got := inferHyperlocaliseFileFormat(tc.path); got != tc.format {
			t.Fatalf("inferHyperlocaliseFileFormat(%q) = %q, want %q", tc.path, got, tc.format)
		}
		if !isHyperlocaliseImageFileFormat(tc.format) {
			t.Fatalf("isHyperlocaliseImageFileFormat(%q) = false, want true", tc.format)
		}
		if !isHyperlocaliseBinaryFileFormat(tc.format) {
			t.Fatalf("isHyperlocaliseBinaryFileFormat(%q) = false, want true", tc.format)
		}
	}
	if isHyperlocaliseImageFileFormat("json") {
		t.Fatalf("isHyperlocaliseImageFileFormat(json) = true, want false")
	}
}

func TestHyperlocaliseSyncRecognizesOfficeFiles(t *testing.T) {
	cases := []struct {
		path   string
		format string
	}{
		{path: "docs/brief.docx", format: "docx"},
		{path: "sheets/rates.xlsx", format: "xlsx"},
		{path: "sheets/legacy.xls", format: "xls"},
		{path: "decks/pitch.pptx", format: "pptx"},
	}
	for _, tc := range cases {
		if got := inferHyperlocaliseFileFormat(tc.path); got != tc.format {
			t.Fatalf("inferHyperlocaliseFileFormat(%q) = %q, want %q", tc.path, got, tc.format)
		}
		if !isHyperlocaliseOfficeFileFormat(tc.format) {
			t.Fatalf("isHyperlocaliseOfficeFileFormat(%q) = false, want true", tc.format)
		}
		if !isHyperlocaliseBinaryFileFormat(tc.format) {
			t.Fatalf("isHyperlocaliseBinaryFileFormat(%q) = false, want true", tc.format)
		}
		if isHyperlocaliseImageFileFormat(tc.format) {
			t.Fatalf("isHyperlocaliseImageFileFormat(%q) = true, want false", tc.format)
		}
	}
	if isHyperlocaliseOfficeFileFormat("json") {
		t.Fatalf("isHyperlocaliseOfficeFileFormat(json) = true, want false")
	}
	if isHyperlocaliseBinaryFileFormat("json") {
		t.Fatalf("isHyperlocaliseBinaryFileFormat(json) = true, want false")
	}
}

func TestHyperlocaliseSyncRecognizesDocumentFiles(t *testing.T) {
	cases := []struct {
		path   string
		format string
	}{
		{path: "docs/intro.md", format: "markdown"},
		{path: "docs/page.mdx", format: "mdx"},
		{path: "docs/guide.adoc", format: "asciidoc"},
		{path: "docs/manual.asciidoc", format: "asciidoc"},
		{path: "docs/notes.asc", format: "asciidoc"},
	}
	for _, tc := range cases {
		if got := inferHyperlocaliseFileFormat(tc.path); got != tc.format {
			t.Fatalf("inferHyperlocaliseFileFormat(%q) = %q, want %q", tc.path, got, tc.format)
		}
		if !isHyperlocaliseDocumentFileFormat(tc.format) {
			t.Fatalf("isHyperlocaliseDocumentFileFormat(%q) = false, want true", tc.format)
		}
		if !isHyperlocaliseWholeFileFormat(tc.format) {
			t.Fatalf("isHyperlocaliseWholeFileFormat(%q) = false, want true", tc.format)
		}
		if isHyperlocaliseBinaryFileFormat(tc.format) {
			t.Fatalf("isHyperlocaliseBinaryFileFormat(%q) = true, want false", tc.format)
		}
	}
	if isHyperlocaliseDocumentFileFormat("json") {
		t.Fatalf("isHyperlocaliseDocumentFileFormat(json) = true, want false")
	}
}

func TestHyperlocalisePullDownloadsTranslationExports(t *testing.T) {
	dir := t.TempDir()
	sourcePath := filepath.Join(dir, "locales", "en.json")
	targetPattern := filepath.Join(dir, "locales", "{{target}}.json")
	targetPath := filepath.Join(dir, "locales", "fr.json")
	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("mkdir source dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o644); err != nil {
		t.Fatalf("write source: %v", err)
	}
	requestedExport := false
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.URL.Path, "/v1/projects/project-1/translations/download") {
			t.Fatalf("unexpected path: %s", r.URL.Path)
		}
		requestedExport = true
		if got := r.URL.Query().Get("sourcePath"); got != "locales/en.json" {
			t.Fatalf("sourcePath = %q, want locales/en.json", got)
		}
		if got := r.URL.Query().Get("locale"); got != "fr" {
			t.Fatalf("locale = %q, want fr", got)
		}
		_, _ = w.Write([]byte("{\n  \"hello\": \"Bonjour\"\n}\n"))
	}))
	defer server.Close()

	rt := &hyperlocaliseSyncRuntime{
		cfg: &config.I18NConfig{
			Locales: config.LocaleConfig{
				Source:  "en",
				Targets: []string{"fr"},
			},
			Buckets: map[string]config.BucketConfig{
				"json": {
					Files: []config.BucketFileMapping{{
						From: "locales/{{source}}.json",
						To:   targetPattern,
					}},
				},
			},
		},
		configRoot: dir,
		projectID:  "project-1",
		client: &hyperlocaliseAPIClient{
			baseURL:    server.URL,
			apiKey:     "test-key",
			httpClient: server.Client(),
		},
	}

	report, err := runHyperlocalisePull(context.Background(), rt, syncCommonOptions{})
	if err != nil {
		t.Fatalf("pull translation export: %v", err)
	}
	if !requestedExport {
		t.Fatalf("expected sync pull to request translation export download")
	}
	if report.PlannedFiles != 1 || report.Downloaded != 1 {
		t.Fatalf("report = %#v, want one downloaded export", report)
	}
	content, err := os.ReadFile(targetPath)
	if err != nil {
		t.Fatalf("read target: %v", err)
	}
	if string(content) != "{\n  \"hello\": \"Bonjour\"\n}\n" {
		t.Fatalf("target content = %q, want reconstructed JSON locale file", string(content))
	}
}

func TestHyperlocalisePullWritesEmptyExport(t *testing.T) {
	dir := t.TempDir()
	targetPattern := filepath.Join(dir, "locales", "{{target}}.json")
	targetPath := filepath.Join(dir, "locales", "fr.json")
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("mkdir target dir: %v", err)
	}
	sourcePath := filepath.Join(dir, "locales", "en.json")
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o644); err != nil {
		t.Fatalf("write source: %v", err)
	}

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/v1/projects/project-1/translations/download") {
			_, _ = w.Write([]byte("{}\n"))
			return
		}
		t.Fatalf("unexpected path: %s", r.URL.Path)
	}))
	defer server.Close()

	rt := &hyperlocaliseSyncRuntime{
		cfg: &config.I18NConfig{
			Locales: config.LocaleConfig{
				Source:  "en",
				Targets: []string{"fr"},
			},
			Buckets: map[string]config.BucketConfig{
				"json": {
					Files: []config.BucketFileMapping{{
						From: "locales/{{source}}.json",
						To:   targetPattern,
					}},
				},
			},
		},
		configRoot: dir,
		projectID:  "project-1",
		client: &hyperlocaliseAPIClient{
			baseURL:    server.URL,
			apiKey:     "test-key",
			httpClient: server.Client(),
		},
	}

	report, err := runHyperlocalisePull(context.Background(), rt, syncCommonOptions{})
	if err != nil {
		t.Fatalf("pull empty export: %v", err)
	}
	if report.Downloaded != 1 {
		t.Fatalf("report = %#v, want one downloaded export", report)
	}

	content, err := os.ReadFile(targetPath)
	if err != nil {
		t.Fatalf("read target: %v", err)
	}
	if string(content) != "{}\n" {
		t.Fatalf("target content = %q, want empty export written as-is", string(content))
	}
}

func TestHyperlocalisePullFallsBackToExportWithoutLocalSource(t *testing.T) {
	dir := t.TempDir()
	targetPattern := filepath.Join(dir, "locales", "{{target}}.json")
	targetPath := filepath.Join(dir, "locales", "fr.json")
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("mkdir target dir: %v", err)
	}

	exportBody := []byte("{\n  \"hello\": \"Bonjour\"\n}\n")
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/v1/projects/project-1/translations/download") {
			_, _ = w.Write(exportBody)
			return
		}
		t.Fatalf("unexpected path: %s", r.URL.Path)
	}))
	defer server.Close()

	rt := &hyperlocaliseSyncRuntime{
		cfg: &config.I18NConfig{
			Locales: config.LocaleConfig{
				Source:  "en",
				Targets: []string{"fr"},
			},
			Buckets: map[string]config.BucketConfig{
				"json": {
					Files: []config.BucketFileMapping{{
						From: "locales/{{source}}.json",
						To:   targetPattern,
					}},
				},
			},
		},
		configRoot: dir,
		projectID:  "project-1",
		client: &hyperlocaliseAPIClient{
			baseURL:    server.URL,
			apiKey:     "test-key",
			httpClient: server.Client(),
		},
	}

	report, err := runHyperlocalisePull(context.Background(), rt, syncCommonOptions{})
	if err != nil {
		t.Fatalf("pull without local source: %v", err)
	}
	if report.Downloaded != 1 {
		t.Fatalf("report = %#v, want one downloaded export", report)
	}

	content, err := os.ReadFile(targetPath)
	if err != nil {
		t.Fatalf("read target: %v", err)
	}
	if string(content) != string(exportBody) {
		t.Fatalf("target content = %q, want downloaded export fallback", string(content))
	}
}

func TestHyperlocalisePullSkipsMarkdownWithoutStoredVariant(t *testing.T) {
	dir := t.TempDir()
	wd, err := os.Getwd()
	if err != nil {
		t.Fatalf("getwd: %v", err)
	}
	t.Cleanup(func() {
		_ = os.Chdir(wd)
	})
	if err := os.Chdir(dir); err != nil {
		t.Fatalf("chdir project dir: %v", err)
	}

	sourcePath := "_posts/en/hello.md"
	targetPattern := "_posts/{{target}}/hello.md"
	targetPath := "_posts/de-DE/hello.md"
	sourceMarkdown := "# Hello\n\nWorld.\n"
	writePullSourceFile(t, sourcePath, sourceMarkdown)

	var filesDownloadCount atomic.Int32
	var translationDownloadCount atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case strings.HasPrefix(r.URL.Path, "/v1/projects/project-1/files/download"):
			filesDownloadCount.Add(1)
			http.NotFound(w, r)
			return
		case strings.HasPrefix(r.URL.Path, "/v1/projects/project-1/translations/download"):
			translationDownloadCount.Add(1)
			t.Fatalf("unexpected translations/download for missing markdown variant")
			return
		default:
			t.Fatalf("unexpected path: %s", r.URL.Path)
		}
	}))
	defer server.Close()

	rt := &hyperlocaliseSyncRuntime{
		cfg: &config.I18NConfig{
			Locales: config.LocaleConfig{
				Source:  "en",
				Targets: []string{"de-DE"},
			},
			Buckets: map[string]config.BucketConfig{
				"markdown": {
					Files: []config.BucketFileMapping{{
						From: sourcePath,
						To:   targetPattern,
					}},
				},
			},
		},
		configRoot: dir,
		projectID:  "project-1",
		client: &hyperlocaliseAPIClient{
			baseURL:    server.URL,
			apiKey:     "test-key",
			httpClient: server.Client(),
		},
	}

	report, err := runHyperlocalisePull(context.Background(), rt, syncCommonOptions{allowMissing: true})
	if err != nil {
		t.Fatalf("pull empty native export: %v", err)
	}
	if filesDownloadCount.Load() != 1 {
		t.Fatalf("files/download count = %d, want 1", filesDownloadCount.Load())
	}
	if translationDownloadCount.Load() != 0 {
		t.Fatalf("translations/download count = %d, want 0", translationDownloadCount.Load())
	}
	if report.Downloaded != 0 || report.Skipped != 1 {
		t.Fatalf("report = %#v, want skipped missing markdown variant", report)
	}
	if _, err := os.Stat(targetPath); !os.IsNotExist(err) {
		t.Fatalf("stat target = %v, want not exist", err)
	}
}

func TestHyperlocalisePullSkipsNativeExportWithoutLocalSource(t *testing.T) {
	dir := t.TempDir()
	wd, err := os.Getwd()
	if err != nil {
		t.Fatalf("getwd: %v", err)
	}
	t.Cleanup(func() {
		_ = os.Chdir(wd)
	})
	if err := os.Chdir(dir); err != nil {
		t.Fatalf("chdir project dir: %v", err)
	}

	sourcePath := "_posts/en/hello.md"
	targetPattern := "_posts/{{target}}/hello.md"
	targetPath := "_posts/de-DE/hello.md"
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("mkdir target dir: %v", err)
	}
	existingContent := []byte("# Existing\n")
	if err := os.WriteFile(targetPath, existingContent, 0o644); err != nil {
		t.Fatalf("write existing target: %v", err)
	}

	exportBody := []byte("{\n  \"md.0.heading\": \"Bonjour\"\n}\n")
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case strings.HasPrefix(r.URL.Path, "/v1/projects/project-1/files/download"):
			http.NotFound(w, r)
			return
		case strings.HasPrefix(r.URL.Path, "/v1/projects/project-1/translations/download"):
			_, _ = w.Write(exportBody)
			return
		default:
			t.Fatalf("unexpected path: %s", r.URL.Path)
		}
	}))
	defer server.Close()

	rt := &hyperlocaliseSyncRuntime{
		cfg: &config.I18NConfig{
			Locales: config.LocaleConfig{
				Source:  "en",
				Targets: []string{"de-DE"},
			},
			Buckets: map[string]config.BucketConfig{
				"markdown": {
					Files: []config.BucketFileMapping{{
						From: sourcePath,
						To:   targetPattern,
					}},
				},
			},
		},
		configRoot: dir,
		projectID:  "project-1",
		client: &hyperlocaliseAPIClient{
			baseURL:    server.URL,
			apiKey:     "test-key",
			httpClient: server.Client(),
		},
	}

	report, err := runHyperlocalisePull(context.Background(), rt, syncCommonOptions{allowMissing: true})
	if err != nil {
		t.Fatalf("pull without local source: %v", err)
	}
	if report.Downloaded != 0 || report.Skipped != 1 {
		t.Fatalf("report = %#v, want skipped native export without source", report)
	}

	content, err := os.ReadFile(targetPath)
	if err != nil {
		t.Fatalf("read target: %v", err)
	}
	if string(content) != string(existingContent) {
		t.Fatalf("target content = %q, want existing file preserved", string(content))
	}
}

func TestHyperlocalisePullSkipsMissingTranslationExport(t *testing.T) {
	t.Run("no file", func(t *testing.T) {
		testHyperlocalisePullMissingTranslationExport(t, http.NotFound)
	})
	t.Run("locale not in project", func(t *testing.T) {
		testHyperlocalisePullMissingTranslationExport(t, func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusBadRequest)
			_, _ = w.Write([]byte(`{"error":"locale_not_in_project"}`))
		})
	})
}

func testHyperlocalisePullMissingTranslationExport(t *testing.T, respond http.HandlerFunc) {
	t.Helper()
	dir := t.TempDir()
	targetPattern := filepath.Join(dir, "locales", "{{target}}.json")
	targetPath := filepath.Join(dir, "locales", "fr.json")
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("mkdir target dir: %v", err)
	}
	existingContent := []byte(`{"hello":"Existing"}`)
	if err := os.WriteFile(targetPath, existingContent, 0o644); err != nil {
		t.Fatalf("write existing target: %v", err)
	}

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/v1/projects/project-1/translations/download") {
			respond(w, r)
			return
		}
		t.Fatalf("unexpected path: %s", r.URL.Path)
	}))
	defer server.Close()

	rt := &hyperlocaliseSyncRuntime{
		cfg: &config.I18NConfig{
			Locales: config.LocaleConfig{
				Source:  "en",
				Targets: []string{"fr"},
			},
			Buckets: map[string]config.BucketConfig{
				"json": {
					Files: []config.BucketFileMapping{{
						From: "locales/{{source}}.json",
						To:   targetPattern,
					}},
				},
			},
		},
		configRoot: dir,
		projectID:  "project-1",
		client: &hyperlocaliseAPIClient{
			baseURL:    server.URL,
			apiKey:     "test-key",
			httpClient: server.Client(),
		},
	}

	// A missing file fails the pull by default, so CI does not pass with stale targets (HL-1150).
	report, err := runHyperlocalisePull(context.Background(), rt, syncCommonOptions{})
	if err == nil || !strings.Contains(err.Error(), "--allow-missing") {
		t.Fatalf("pull with missing export source err = %v, want missing-file failure", err)
	}
	if report.Complete || report.Missing != 1 {
		t.Fatalf("report = %#v, want incomplete with one missing file", report)
	}

	report, err = runHyperlocalisePull(context.Background(), rt, syncCommonOptions{allowMissing: true})
	if err != nil {
		t.Fatalf("pull with missing export source: %v", err)
	}
	if !report.Complete || report.Missing != 1 {
		t.Fatalf("report = %#v, want complete with one allowed missing file", report)
	}
	if report.Downloaded != 0 || report.Skipped != 1 {
		t.Fatalf("report = %#v, want skipped export without download", report)
	}
	content, err := os.ReadFile(targetPath)
	if err != nil {
		t.Fatalf("read target: %v", err)
	}
	if string(content) != string(existingContent) {
		t.Fatalf("target content = %q, want existing file preserved", string(content))
	}
}

func TestHyperlocalisePullResolvesRelativeTargetAgainstConfigRoot(t *testing.T) {
	wd, err := os.Getwd()
	if err != nil {
		t.Fatalf("getwd: %v", err)
	}
	t.Cleanup(func() {
		_ = os.Chdir(wd)
	})

	projectDir := t.TempDir()
	otherCWD := t.TempDir()
	if err := os.MkdirAll(filepath.Join(projectDir, "locales"), 0o755); err != nil {
		t.Fatalf("mkdir locales: %v", err)
	}
	sourcePath := filepath.Join(projectDir, "locales", "en.json")
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o644); err != nil {
		t.Fatalf("write source: %v", err)
	}
	if err := os.Chdir(otherCWD); err != nil {
		t.Fatalf("chdir away from project: %v", err)
	}

	relativeTarget := filepath.Join("locales", "fr.json")
	writtenPath := filepath.Join(projectDir, relativeTarget)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/v1/projects/project-1/translations/download") {
			_, _ = w.Write([]byte("{\n  \"hello\": \"Bonjour\"\n}\n"))
			return
		}
		t.Fatalf("unexpected path: %s", r.URL.Path)
	}))
	defer server.Close()

	rt := &hyperlocaliseSyncRuntime{
		cfg: &config.I18NConfig{
			Locales: config.LocaleConfig{
				Source:  "en",
				Targets: []string{"fr"},
			},
			Buckets: map[string]config.BucketConfig{
				"json": {
					Files: []config.BucketFileMapping{{
						From: "locales/{{source}}.json",
						To:   "locales/{{target}}.json",
					}},
				},
			},
		},
		configRoot: projectDir,
		projectID:  "project-1",
		client: &hyperlocaliseAPIClient{
			baseURL:    server.URL,
			apiKey:     "test-key",
			httpClient: server.Client(),
		},
	}

	report, err := runHyperlocalisePull(context.Background(), rt, syncCommonOptions{})
	if err != nil {
		t.Fatalf("pull with relative target: %v", err)
	}
	if report.Downloaded != 1 {
		t.Fatalf("report = %#v, want one downloaded file", report)
	}
	content, err := os.ReadFile(writtenPath)
	if err != nil {
		t.Fatalf("read resolved target: %v", err)
	}
	if string(content) != "{\n  \"hello\": \"Bonjour\"\n}\n" {
		t.Fatalf("target content = %q, want reconstructed JSON locale file", string(content))
	}
}

func TestHyperlocalisePullRejectsTargetOutsideConfigRoot(t *testing.T) {
	dir := t.TempDir()
	outside := t.TempDir()
	outsideTarget := filepath.Join(outside, "fr.json")

	rt := &hyperlocaliseSyncRuntime{
		configRoot: dir,
		projectID:  "project-1",
		client: &hyperlocaliseAPIClient{
			baseURL:    "http://example.invalid",
			apiKey:     "test-key",
			httpClient: &http.Client{},
		},
	}

	_, err := rt.resolveTargetPath(outsideTarget)
	if err == nil {
		t.Fatalf("expected target path outside config root to be rejected")
	}
	if !strings.Contains(err.Error(), "escapes root") {
		t.Fatalf("error = %v, want root escape rejection", err)
	}
}

func TestHyperlocalisePullReportMarksIncompleteOnFailure(t *testing.T) {
	dir := t.TempDir()
	outside := t.TempDir()
	outsideTarget := filepath.Join(outside, "fr.json")

	rt := &hyperlocaliseSyncRuntime{
		cfg: &config.I18NConfig{
			Locales: config.LocaleConfig{
				Source:  "en",
				Targets: []string{"fr"},
			},
			Buckets: map[string]config.BucketConfig{
				"json": {
					Files: []config.BucketFileMapping{{
						From: "locales/{{source}}.json",
						To:   outsideTarget,
					}},
				},
			},
		},
		configRoot: dir,
		projectID:  "project-1",
		client: &hyperlocaliseAPIClient{
			baseURL:    "http://example.invalid",
			apiKey:     "test-key",
			httpClient: &http.Client{},
		},
	}

	report, err := runHyperlocalisePull(context.Background(), rt, syncCommonOptions{})
	if err == nil {
		t.Fatalf("expected pull to fail")
	}
	if report.Complete {
		t.Fatalf("report.Complete = true, want false on failure")
	}
}
