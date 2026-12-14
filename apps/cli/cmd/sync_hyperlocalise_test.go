package cmd

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
	config "github.com/hyperlocalise/hyperlocalise/pkg/i18nconfig"
)

func TestHyperlocaliseDownloadTranslationExportRejectsOversizedResponse(t *testing.T) {
	oldMaxDownloadBytes := hyperlocaliseMaxDownloadBytes
	hyperlocaliseMaxDownloadBytes = 5
	t.Cleanup(func() {
		hyperlocaliseMaxDownloadBytes = oldMaxDownloadBytes
	})

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte("123456"))
	}))
	t.Cleanup(server.Close)

	client := &hyperlocaliseAPIClient{
		apiKey:     "test-key",
		baseURL:    server.URL,
		httpClient: server.Client(),
	}

	content, err := client.downloadTranslationExport(context.Background(), "project-1", "locales/en.json", "fr")
	if err == nil {
		t.Fatalf("expected oversized download error")
	}
	if content != nil {
		t.Fatalf("content = %q, want nil on oversized response", string(content))
	}
	if !strings.Contains(err.Error(), "exceeds maximum size of 5 bytes") {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestHyperlocalisePullWritesImageVariantsDirectly(t *testing.T) {
	dir := t.TempDir()
	wd, err := os.Getwd()
	if err != nil {
		t.Fatalf("getwd: %v", err)
	}
	t.Cleanup(func() {
		_ = os.Chdir(wd)
	})
	if err := os.Chdir(dir); err != nil {
		t.Fatalf("chdir: %v", err)
	}

	sourcePath := "assets/en/banner.png"
	targetPath := "assets/fr/banner.png"
	writePullSourceFile(t, filepath.FromSlash(sourcePath), "source-png-bytes")
	imageBytes := []byte("localized-png-bytes")

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.URL.Path, "/v1/projects/project-1/files/download") {
			t.Fatalf("unexpected path: %s", r.URL.Path)
		}
		if got := r.URL.Query().Get("sourcePath"); got != sourcePath {
			t.Fatalf("sourcePath = %q, want %q", got, sourcePath)
		}
		if got := r.URL.Query().Get("locale"); got != "fr" {
			t.Fatalf("locale = %q, want fr", got)
		}
		_, _ = w.Write(imageBytes)
	}))
	t.Cleanup(server.Close)

	rt := &hyperlocaliseSyncRuntime{
		cfg: &config.I18NConfig{
			Locales: config.LocaleConfig{
				Source:  "en",
				Targets: []string{"fr"},
			},
			Buckets: map[string]config.BucketConfig{
				"images": {
					Files: []config.BucketFileMapping{{
						From: "assets/en/**/*.png",
						To:   "assets/{{target}}/**/*.png",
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
		t.Fatalf("pull image variant: %v", err)
	}
	if report.Downloaded != 1 {
		t.Fatalf("report = %#v, want one downloaded image", report)
	}

	got, err := os.ReadFile(filepath.FromSlash(targetPath))
	if err != nil {
		t.Fatalf("read target image: %v", err)
	}
	if string(got) != string(imageBytes) {
		t.Fatalf("target content = %q, want %q", string(got), string(imageBytes))
	}
}

func TestHyperlocalisePullWritesOfficeVariantsDirectly(t *testing.T) {
	dir := t.TempDir()
	wd, err := os.Getwd()
	if err != nil {
		t.Fatalf("getwd: %v", err)
	}
	t.Cleanup(func() {
		_ = os.Chdir(wd)
	})
	if err := os.Chdir(dir); err != nil {
		t.Fatalf("chdir: %v", err)
	}

	sourcePath := "docs/en/brief.docx"
	targetPath := "docs/fr/brief.docx"
	writePullSourceFile(t, filepath.FromSlash(sourcePath), "source-docx-bytes")
	officeBytes := []byte("localized-docx-bytes")

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.URL.Path, "/v1/projects/project-1/files/download") {
			t.Fatalf("unexpected path: %s", r.URL.Path)
		}
		if got := r.URL.Query().Get("sourcePath"); got != sourcePath {
			t.Fatalf("sourcePath = %q, want %q", got, sourcePath)
		}
		if got := r.URL.Query().Get("locale"); got != "fr" {
			t.Fatalf("locale = %q, want fr", got)
		}
		_, _ = w.Write(officeBytes)
	}))
	t.Cleanup(server.Close)

	rt := &hyperlocaliseSyncRuntime{
		cfg: &config.I18NConfig{
			Locales: config.LocaleConfig{
				Source:  "en",
				Targets: []string{"fr"},
			},
			Buckets: map[string]config.BucketConfig{
				"docs": {
					Files: []config.BucketFileMapping{{
						From: "docs/en/**/*.docx",
						To:   "docs/{{target}}/**/*.docx",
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
		t.Fatalf("pull office variant: %v", err)
	}
	if report.Downloaded != 1 {
		t.Fatalf("report = %#v, want one downloaded office file", report)
	}

	got, err := os.ReadFile(filepath.FromSlash(targetPath))
	if err != nil {
		t.Fatalf("read target office file: %v", err)
	}
	if string(got) != string(officeBytes) {
		t.Fatalf("target content = %q, want %q", string(got), string(officeBytes))
	}
}

func TestHyperlocalisePullWritesMarkdownVariantsDirectly(t *testing.T) {
	dir := t.TempDir()
	wd, err := os.Getwd()
	if err != nil {
		t.Fatalf("getwd: %v", err)
	}
	t.Cleanup(func() {
		_ = os.Chdir(wd)
	})
	if err := os.Chdir(dir); err != nil {
		t.Fatalf("chdir: %v", err)
	}

	sourcePath := "docs/en/intro.md"
	targetPath := "docs/fr/intro.md"
	writePullSourceFile(t, filepath.FromSlash(sourcePath), "# Hello\n")
	markdownBytes := []byte("# Bonjour\n")

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.URL.Path, "/v1/projects/project-1/files/download") {
			t.Fatalf("unexpected path: %s", r.URL.Path)
		}
		if got := r.URL.Query().Get("sourcePath"); got != sourcePath {
			t.Fatalf("sourcePath = %q, want %q", got, sourcePath)
		}
		if got := r.URL.Query().Get("locale"); got != "fr" {
			t.Fatalf("locale = %q, want fr", got)
		}
		_, _ = w.Write(markdownBytes)
	}))
	t.Cleanup(server.Close)

	rt := &hyperlocaliseSyncRuntime{
		cfg: &config.I18NConfig{
			Locales: config.LocaleConfig{
				Source:  "en",
				Targets: []string{"fr"},
			},
			Buckets: map[string]config.BucketConfig{
				"docs": {
					Files: []config.BucketFileMapping{{
						From: "docs/en/**/*.md",
						To:   "docs/{{target}}/**/*.md",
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
		t.Fatalf("pull markdown variant: %v", err)
	}
	if report.Downloaded != 1 {
		t.Fatalf("report = %#v, want one downloaded markdown file", report)
	}

	got, err := os.ReadFile(filepath.FromSlash(targetPath))
	if err != nil {
		t.Fatalf("read target markdown file: %v", err)
	}
	if string(got) != string(markdownBytes) {
		t.Fatalf("target content = %q, want %q", string(got), string(markdownBytes))
	}
}

func TestHyperlocalisePullSkipsMarkdownWhenFileVariantMissing(t *testing.T) {
	dir := t.TempDir()
	wd, err := os.Getwd()
	if err != nil {
		t.Fatalf("getwd: %v", err)
	}
	t.Cleanup(func() {
		_ = os.Chdir(wd)
	})
	if err := os.Chdir(dir); err != nil {
		t.Fatalf("chdir: %v", err)
	}

	sourcePath := "docs/en/intro.md"
	targetPath := "docs/fr/intro.md"
	writePullSourceFile(t, filepath.FromSlash(sourcePath), "# Hello\n\nWorld.\n")

	var filesDownloadCount atomic.Int32
	var translationDownloadCount atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/v1/projects/project-1/files/download") {
			filesDownloadCount.Add(1)
			http.NotFound(w, r)
			return
		}
		if strings.HasPrefix(r.URL.Path, "/v1/projects/project-1/translations/download") {
			translationDownloadCount.Add(1)
			t.Fatalf("unexpected translations/download for missing markdown variant")
			return
		}
		t.Fatalf("unexpected path: %s", r.URL.Path)
	}))
	t.Cleanup(server.Close)

	rt := &hyperlocaliseSyncRuntime{
		cfg: &config.I18NConfig{
			Locales: config.LocaleConfig{
				Source:  "en",
				Targets: []string{"fr"},
			},
			Buckets: map[string]config.BucketConfig{
				"docs": {
					Files: []config.BucketFileMapping{{
						From: "docs/en/**/*.md",
						To:   "docs/{{target}}/**/*.md",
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
		t.Fatalf("pull missing markdown variant: %v", err)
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
	if _, err := os.Stat(filepath.FromSlash(targetPath)); !os.IsNotExist(err) {
		t.Fatalf("stat target = %v, want not exist", err)
	}
}

func TestHyperlocalisePullSkipsMissingImageVariants(t *testing.T) {
	dir := t.TempDir()
	wd, err := os.Getwd()
	if err != nil {
		t.Fatalf("getwd: %v", err)
	}
	t.Cleanup(func() {
		_ = os.Chdir(wd)
	})
	if err := os.Chdir(dir); err != nil {
		t.Fatalf("chdir: %v", err)
	}

	sourcePath := "assets/en/banner.png"
	writePullSourceFile(t, filepath.FromSlash(sourcePath), "source-png-bytes")

	var translationDownloadCount atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/v1/projects/project-1/files/download") {
			http.NotFound(w, r)
			return
		}
		if strings.HasPrefix(r.URL.Path, "/v1/projects/project-1/translations/download") {
			translationDownloadCount.Add(1)
			http.NotFound(w, r)
			return
		}
		t.Fatalf("unexpected path: %s", r.URL.Path)
	}))
	t.Cleanup(server.Close)

	rt := &hyperlocaliseSyncRuntime{
		cfg: &config.I18NConfig{
			Locales: config.LocaleConfig{
				Source:  "en",
				Targets: []string{"fr"},
			},
			Buckets: map[string]config.BucketConfig{
				"images": {
					Files: []config.BucketFileMapping{{
						From: "assets/en/**/*.png",
						To:   "assets/{{target}}/**/*.png",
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
		t.Fatalf("pull missing image variant: %v", err)
	}
	if translationDownloadCount.Load() != 0 {
		t.Fatalf("translations/download count = %d, want 0 for missing image variants", translationDownloadCount.Load())
	}
	if report.Downloaded != 0 || report.Skipped != 1 {
		t.Fatalf("report = %#v, want skipped missing image variant", report)
	}
}

func TestHyperlocalisePushUploadsSourceFileMultipart(t *testing.T) {
	dir := t.TempDir()
	t.Chdir(dir)
	sourceContent := `{"hello":"Hello"}`
	writePushSourceFile(t, "locales/en.json", sourceContent)
	t.Setenv("GITHUB_SHA", "commit-123")
	t.Setenv("GITHUB_RUN_ID", "run-456")

	expectedHash := fmt.Sprintf("%x", sha256.Sum256([]byte(sourceContent)))
	var requestedUpload atomic.Bool
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/files" {
			t.Fatalf("unexpected path: %s", r.URL.Path)
		}
		if r.Method != http.MethodPost {
			t.Fatalf("method = %s, want POST", r.Method)
		}
		if got := r.Header.Get("x-api-key"); got != "test-key" {
			t.Fatalf("x-api-key = %q, want test-key", got)
		}
		if err := r.ParseMultipartForm(1024 * 1024); err != nil {
			t.Fatalf("parse multipart form: %v", err)
		}
		requestedUpload.Store(true)
		if got := r.FormValue("projectId"); got != "project-1" {
			t.Fatalf("projectId = %q, want project-1", got)
		}
		if got := r.FormValue("sourcePath"); got != "locales/en.json" {
			t.Fatalf("sourcePath = %q, want locales/en.json", got)
		}
		if got := r.FormValue("sourceHash"); got != expectedHash {
			t.Fatalf("sourceHash = %q, want %q", got, expectedHash)
		}
		if got := r.FormValue("commitSha"); got != "commit-123" {
			t.Fatalf("commitSha = %q, want commit-123", got)
		}
		if got := r.FormValue("workflowRunId"); got != "run-456" {
			t.Fatalf("workflowRunId = %q, want run-456", got)
		}

		file, header, err := r.FormFile("file")
		if err != nil {
			t.Fatalf("file part: %v", err)
		}
		defer func() { _ = file.Close() }()
		if header.Filename != "en.json" {
			t.Fatalf("filename = %q, want en.json", header.Filename)
		}
		content, err := io.ReadAll(file)
		if err != nil {
			t.Fatalf("read file part: %v", err)
		}
		if string(content) != sourceContent {
			t.Fatalf("file content = %q, want %q", string(content), sourceContent)
		}

		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"file":{"id":"file-1"}}`))
	}))
	t.Cleanup(server.Close)

	rt := newHyperlocalisePushTestRuntime(server, nil)

	report, err := runHyperlocalisePush(context.Background(), rt, syncCommonOptions{})
	if err != nil {
		t.Fatalf("push source file: %v", err)
	}
	if !requestedUpload.Load() {
		t.Fatalf("expected sync push to upload source file")
	}
	if !report.Complete || report.PlannedFiles != 1 || report.UploadedFiles != 1 || report.FailedItems != 0 {
		t.Fatalf("report = %#v, want one complete upload", report)
	}
}

func TestHyperlocalisePushDryRunPlansGlobSourcePaths(t *testing.T) {
	dir := t.TempDir()
	t.Chdir(dir)
	writePushSourceFile(t, "docs/getting-started/quickstart.mdx", "# Quickstart")
	writePushSourceFile(t, "docs/zh-CN/getting-started/quickstart.mdx", "# 快速开始")

	var requestCount atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requestCount.Add(1)
		t.Fail()
	}))
	t.Cleanup(server.Close)

	rt := &hyperlocaliseSyncRuntime{
		cfg: &config.I18NConfig{
			Locales: config.LocaleConfig{
				Source:  "en-US",
				Targets: []string{"zh-CN"},
			},
			Buckets: map[string]config.BucketConfig{
				"docs": {
					Files: []config.BucketFileMapping{{
						From: "docs/**/*.mdx",
						To:   "docs/{{localeDir}}/**/*.mdx",
					}},
				},
			},
		},
		projectID: "project-1",
		client: &hyperlocaliseAPIClient{
			baseURL:    server.URL,
			apiKey:     "test-key",
			httpClient: server.Client(),
		},
	}

	report, err := runHyperlocalisePush(context.Background(), rt, syncCommonOptions{dryRun: true})
	if err != nil {
		t.Fatalf("dry-run push with glob sources: %v", err)
	}
	if requestCount.Load() != 0 {
		t.Fatalf("requestCount = %d, want no upload requests", requestCount.Load())
	}
	if !report.Complete || !report.DryRun || report.PlannedFiles != 1 || report.UploadedFiles != 1 {
		t.Fatalf("report = %#v, want one complete dry-run plan for English docs source", report)
	}
}

func TestPlanHyperlocaliseFilesExpandsBlogMarkdownGlob(t *testing.T) {
	dir := t.TempDir()
	t.Chdir(dir)
	writePushSourceFile(t, "_posts/en/what-is-translation-intelligence.md", "# What is translation intelligence")
	writePushSourceFile(t, "_posts/en/how-to-add-ai-translation.md", "# How to add AI translation")
	writePushSourceFile(t, "_posts/zh-CN/what-is-translation-intelligence.md", "# 什么是翻译智能")

	cfg := &config.I18NConfig{
		Locales: config.LocaleConfig{
			Source:  "en-US",
			Targets: []string{"zh-CN", "de-DE"},
		},
		Buckets: map[string]config.BucketConfig{
			"blog": {
				Files: []config.BucketFileMapping{{
					From: "_posts/en/**/*.md",
					To:   "_posts/{{target}}/**/*.md",
				}},
			},
		},
	}

	plans, err := planHyperlocaliseFiles(cfg, nil, dir)
	if err != nil {
		t.Fatalf("planHyperlocaliseFiles: %v", err)
	}
	if len(plans) != 2 {
		t.Fatalf("len(plans) = %d, want 2 expanded English markdown sources", len(plans))
	}

	bySource := make(map[string]hyperlocaliseFilePlan, len(plans))
	for _, plan := range plans {
		if strings.Contains(plan.SourcePath, "*") {
			t.Fatalf("source path still contains glob tokens: %q", plan.SourcePath)
		}
		if plan.SourceHash == "" {
			t.Fatalf("source hash empty for %q", plan.SourcePath)
		}
		if plan.FileFormat != "markdown" {
			t.Fatalf("fileFormat = %q, want markdown for %q", plan.FileFormat, plan.SourcePath)
		}
		bySource[filepath.ToSlash(plan.SourcePath)] = plan
	}

	first, ok := bySource["_posts/en/how-to-add-ai-translation.md"]
	if !ok {
		t.Fatalf("missing plan for _posts/en/how-to-add-ai-translation.md, got %#v", bySource)
	}
	if got := filepath.ToSlash(first.TargetPaths["zh-CN"]); got != "_posts/zh-CN/how-to-add-ai-translation.md" {
		t.Fatalf("zh-CN target = %q, want _posts/zh-CN/how-to-add-ai-translation.md", got)
	}
	if got := filepath.ToSlash(first.TargetPaths["de-DE"]); got != "_posts/de-DE/how-to-add-ai-translation.md" {
		t.Fatalf("de-DE target = %q, want _posts/de-DE/how-to-add-ai-translation.md", got)
	}

	second, ok := bySource["_posts/en/what-is-translation-intelligence.md"]
	if !ok {
		t.Fatalf("missing plan for _posts/en/what-is-translation-intelligence.md, got %#v", bySource)
	}
	if got := filepath.ToSlash(second.TargetPaths["zh-CN"]); got != "_posts/zh-CN/what-is-translation-intelligence.md" {
		t.Fatalf("zh-CN target = %q, want _posts/zh-CN/what-is-translation-intelligence.md", got)
	}
}

func TestHyperlocalisePushDryRunPlansOfficeSourcePaths(t *testing.T) {
	dir := t.TempDir()
	t.Chdir(dir)
	writePushSourceFile(t, "docs/en/brief.docx", "docx-bytes")
	writePushSourceFile(t, "sheets/en/rates.xlsx", "xlsx-bytes")
	writePushSourceFile(t, "decks/en/pitch.pptx", "pptx-bytes")

	var requestCount atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requestCount.Add(1)
		t.Fail()
	}))
	t.Cleanup(server.Close)

	rt := &hyperlocaliseSyncRuntime{
		cfg: &config.I18NConfig{
			Locales: config.LocaleConfig{
				Source:  "en",
				Targets: []string{"fr"},
			},
			Buckets: map[string]config.BucketConfig{
				"office": {
					Files: []config.BucketFileMapping{
						{From: "docs/en/**/*.docx", To: "docs/{{target}}/**/*.docx"},
						{From: "sheets/en/**/*.xlsx", To: "sheets/{{target}}/**/*.xlsx"},
						{From: "decks/en/**/*.pptx", To: "decks/{{target}}/**/*.pptx"},
					},
				},
			},
		},
		projectID: "project-1",
		client: &hyperlocaliseAPIClient{
			baseURL:    server.URL,
			apiKey:     "test-key",
			httpClient: server.Client(),
		},
	}

	report, err := runHyperlocalisePush(context.Background(), rt, syncCommonOptions{dryRun: true})
	if err != nil {
		t.Fatalf("dry-run push office sources: %v", err)
	}
	if requestCount.Load() != 0 {
		t.Fatalf("requestCount = %d, want no upload requests", requestCount.Load())
	}
	if !report.Complete || !report.DryRun || report.PlannedFiles != 3 || report.UploadedFiles != 3 {
		t.Fatalf("report = %#v, want three complete dry-run office plans", report)
	}
}

func TestHyperlocalisePushDryRunPlansWithoutUploading(t *testing.T) {
	dir := t.TempDir()
	t.Chdir(dir)
	writePushSourceFile(t, "locales/en.json", `{"hello":"Hello"}`)

	var requestCount atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requestCount.Add(1)
		t.Fail()
	}))
	t.Cleanup(server.Close)

	rt := newHyperlocalisePushTestRuntime(server, nil)

	report, err := runHyperlocalisePush(context.Background(), rt, syncCommonOptions{dryRun: true})
	if err != nil {
		t.Fatalf("dry-run push: %v", err)
	}
	if requestCount.Load() != 0 {
		t.Fatalf("requestCount = %d, want no upload requests", requestCount.Load())
	}
	if !report.Complete || !report.DryRun || report.PlannedFiles != 1 || report.UploadedFiles != 1 || report.FailedItems != 0 {
		t.Fatalf("report = %#v, want complete dry-run plan", report)
	}
}

func TestHyperlocalisePushReportsPartialUploadFailure(t *testing.T) {
	dir := t.TempDir()
	t.Chdir(dir)
	writePushSourceFile(t, "locales/en.json", `{"hello":"Hello"}`)
	writePushSourceFile(t, "marketing/en.md", "# Hello")

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/files" {
			t.Fatalf("unexpected path: %s", r.URL.Path)
		}
		if err := r.ParseMultipartForm(1024 * 1024); err != nil {
			t.Fatalf("parse multipart form: %v", err)
		}
		if got := r.FormValue("projectId"); got != "project-1" {
			t.Fatalf("projectId = %q, want project-1", got)
		}
		switch sourcePath := r.FormValue("sourcePath"); sourcePath {
		case "locales/en.json":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"file":{"id":"file-json"}}`))
		case "marketing/en.md":
			http.Error(w, "upload failed", http.StatusInternalServerError)
		default:
			t.Fatalf("unexpected sourcePath: %s", sourcePath)
		}
	}))
	t.Cleanup(server.Close)

	rt := newHyperlocalisePushTestRuntime(server, []config.BucketFileMapping{{
		From: "marketing/{{source}}.md",
		To:   "marketing/{{target}}.md",
	}})

	report, err := runHyperlocalisePush(context.Background(), rt, syncCommonOptions{})
	if err == nil {
		t.Fatalf("expected partial upload failure")
	}
	if !strings.Contains(err.Error(), "hyperlocalise push failed for 1 item(s)") {
		t.Fatalf("error = %v, want failed item count", err)
	}
	if !strings.Contains(err.Error(), "marketing/en.md") {
		t.Fatalf("error = %v, want failed source path", err)
	}
	if report.Complete || report.PlannedFiles != 2 || report.UploadedFiles != 1 || report.FailedItems != 1 {
		t.Fatalf("report = %#v, want one upload and one failed item", report)
	}
}

func TestHyperlocalisePullReconstructsNativeFormats(t *testing.T) {
	cases := []struct {
		name          string
		sourceLocale  string
		targetLocale  string
		sourcePath    string
		targetPath    string
		fromPattern   string
		toPattern     string
		sourceContent string
		translate     func(key, value string) string
		assertNative  func(t *testing.T, content string)
	}{
		{
			name:          "arb",
			sourceLocale:  "en",
			targetLocale:  "fr",
			sourcePath:    "lib/l10n/app_en.arb",
			targetPath:    "lib/l10n/app_fr.arb",
			fromPattern:   "lib/l10n/app_{{source}}.arb",
			toPattern:     "lib/l10n/app_{{target}}.arb",
			sourceContent: `{"@@locale":"en","hello":"Hello","@hello":{"description":"Greeting"}}`,
			translate: func(_, value string) string {
				return strings.ReplaceAll(value, "Hello", "Bonjour")
			},
			assertNative: func(t *testing.T, content string) {
				t.Helper()
				if !strings.Contains(content, `"hello": "Bonjour"`) {
					t.Fatalf("target content = %q, want translated ARB entry", content)
				}
				if strings.Contains(content, `"md.`) {
					t.Fatalf("target should be ARB, got segment JSON: %q", content)
				}
			},
		},
		{
			name:          "po",
			sourceLocale:  "en",
			targetLocale:  "fr",
			sourcePath:    "locales/messages.po",
			targetPath:    "locales/messages.fr.po",
			fromPattern:   "locales/messages.po",
			toPattern:     "locales/messages.{{target}}.po",
			sourceContent: "msgid \"hello\"\nmsgstr \"Hello\"\n",
			translate: func(_, value string) string {
				return strings.ReplaceAll(value, "Hello", "Bonjour")
			},
			assertNative: func(t *testing.T, content string) {
				t.Helper()
				if !strings.Contains(content, `msgstr "Bonjour"`) {
					t.Fatalf("target content = %q, want translated PO msgstr", content)
				}
				if strings.Contains(content, `"md.`) {
					t.Fatalf("target should be PO, got segment JSON: %q", content)
				}
			},
		},
		{
			name:          "html",
			sourceLocale:  "en",
			targetLocale:  "fr",
			sourcePath:    "public/page.html",
			targetPath:    "public/page.fr.html",
			fromPattern:   "public/page.html",
			toPattern:     "public/page.{{target}}.html",
			sourceContent: "<!DOCTYPE html><html><body><p>Hello</p></body></html>",
			translate: func(_, value string) string {
				return strings.ReplaceAll(value, "Hello", "Bonjour")
			},
			assertNative: func(t *testing.T, content string) {
				t.Helper()
				if !strings.Contains(content, ">Bonjour<") {
					t.Fatalf("target content = %q, want translated HTML body", content)
				}
				if strings.Contains(content, `"md.`) {
					t.Fatalf("target should be HTML, got segment JSON: %q", content)
				}
			},
		},
		{
			name:          "fluent",
			sourceLocale:  "en",
			targetLocale:  "fr",
			sourcePath:    "locales/en.ftl",
			targetPath:    "locales/fr.ftl",
			fromPattern:   "locales/{{source}}.ftl",
			toPattern:     "locales/{{target}}.ftl",
			sourceContent: "hello = Hello\n",
			translate: func(_, value string) string {
				return strings.ReplaceAll(value, "Hello", "Bonjour")
			},
			assertNative: func(t *testing.T, content string) {
				t.Helper()
				if !strings.Contains(content, "hello = Bonjour") {
					t.Fatalf("target content = %q, want translated Fluent message", content)
				}
			},
		},
		{
			name:          "properties",
			sourceLocale:  "en",
			targetLocale:  "fr",
			sourcePath:    "locales/messages_en.properties",
			targetPath:    "locales/messages_fr.properties",
			fromPattern:   "locales/messages_{{source}}.properties",
			toPattern:     "locales/messages_{{target}}.properties",
			sourceContent: "hello=Hello\n",
			translate: func(_, value string) string {
				return strings.ReplaceAll(value, "Hello", "Bonjour")
			},
			assertNative: func(t *testing.T, content string) {
				t.Helper()
				if !strings.Contains(content, "hello=Bonjour") {
					t.Fatalf("target content = %q, want translated Java properties entry", content)
				}
			},
		},
		{
			name:          "srt",
			sourceLocale:  "en",
			targetLocale:  "fr",
			sourcePath:    "captions/en.srt",
			targetPath:    "captions/fr.srt",
			fromPattern:   "captions/{{source}}.srt",
			toPattern:     "captions/{{target}}.srt",
			sourceContent: "1\n00:00:00,000 --> 00:00:01,000\nHello\n\n",
			translate: func(_, value string) string {
				return strings.ReplaceAll(value, "Hello", "Bonjour")
			},
			assertNative: func(t *testing.T, content string) {
				t.Helper()
				if !strings.Contains(content, "Bonjour") {
					t.Fatalf("target content = %q, want translated SRT cue", content)
				}
				if !strings.Contains(content, "00:00:00,000 --> 00:00:01,000") {
					t.Fatalf("target content = %q, want preserved SRT timestamp", content)
				}
			},
		},
		{
			name:          "vtt",
			sourceLocale:  "en",
			targetLocale:  "fr",
			sourcePath:    "captions/en.vtt",
			targetPath:    "captions/fr.vtt",
			fromPattern:   "captions/{{source}}.vtt",
			toPattern:     "captions/{{target}}.vtt",
			sourceContent: "WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nHello\n\n",
			translate: func(_, value string) string {
				return strings.ReplaceAll(value, "Hello", "Bonjour")
			},
			assertNative: func(t *testing.T, content string) {
				t.Helper()
				if !strings.HasPrefix(content, "WEBVTT") {
					t.Fatalf("target content = %q, want WEBVTT header", content)
				}
				if !strings.Contains(content, "Bonjour") {
					t.Fatalf("target content = %q, want translated VTT cue", content)
				}
			},
		},
		{
			name:          "strings",
			sourceLocale:  "en",
			targetLocale:  "fr",
			sourcePath:    "ios/en.lproj/Localizable.strings",
			targetPath:    "ios/fr.lproj/Localizable.strings",
			fromPattern:   "ios/{{source}}.lproj/Localizable.strings",
			toPattern:     "ios/{{target}}.lproj/Localizable.strings",
			sourceContent: "\"hello\" = \"Hello\";\n",
			translate: func(_, value string) string {
				return strings.ReplaceAll(value, "Hello", "Bonjour")
			},
			assertNative: func(t *testing.T, content string) {
				t.Helper()
				if !strings.Contains(content, `"hello" = "Bonjour"`) {
					t.Fatalf("target content = %q, want translated Apple strings entry", content)
				}
			},
		},
		{
			name:          "xliff",
			sourceLocale:  "en",
			targetLocale:  "fr",
			sourcePath:    "locales/messages.xlf",
			targetPath:    "locales/messages.fr.xlf",
			fromPattern:   "locales/messages.xlf",
			toPattern:     "locales/messages.{{target}}.xlf",
			sourceContent: `<?xml version="1.0" encoding="UTF-8"?><xliff version="1.2"><file source-language="en" target-language="en"><body><trans-unit id="hello"><source>Hello</source><target>Hello</target></trans-unit></body></file></xliff>`,
			translate: func(_, value string) string {
				return strings.ReplaceAll(value, "Hello", "Bonjour")
			},
			assertNative: func(t *testing.T, content string) {
				t.Helper()
				if !strings.Contains(content, "<target>Bonjour</target>") {
					t.Fatalf("target content = %q, want translated XLIFF target", content)
				}
				if strings.Contains(content, `"md.`) {
					t.Fatalf("target should be XLIFF, got segment JSON: %q", content)
				}
			},
		},
		{
			name:          "csv",
			sourceLocale:  "en",
			targetLocale:  "fr",
			sourcePath:    "locales/messages.csv",
			targetPath:    "locales/messages.fr.csv",
			fromPattern:   "locales/messages.csv",
			toPattern:     "locales/messages.{{target}}.csv",
			sourceContent: "key,value\nhello,Hello\n",
			translate: func(_, value string) string {
				return strings.ReplaceAll(value, "Hello", "Bonjour")
			},
			assertNative: func(t *testing.T, content string) {
				t.Helper()
				if !strings.Contains(content, "hello,Bonjour") {
					t.Fatalf("target content = %q, want translated CSV row", content)
				}
			},
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			runHyperlocalisePullReconstructCase(t, tc)
		})
	}
}

// runHyperlocalisePullOne pulls one file from source to target from a server that
// answers with body. It returns the query the CLI sent and the target file it wrote.
func runHyperlocalisePullOne(t *testing.T, sourcePath, targetPattern, targetPath, source, existingTarget, body string) (url.Values, string) {
	t.Helper()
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
	writePullSourceFile(t, filepath.FromSlash(sourcePath), source)
	if existingTarget != "" {
		writePullSourceFile(t, filepath.FromSlash(targetPath), existingTarget)
	}

	var query url.Values
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.URL.Path, "/v1/projects/project-1/translations/download") {
			t.Fatalf("unexpected path: %s", r.URL.Path)
		}
		query = r.URL.Query()
		_, _ = w.Write([]byte(body))
	}))
	t.Cleanup(server.Close)

	rt := &hyperlocaliseSyncRuntime{
		cfg: &config.I18NConfig{
			Locales: config.LocaleConfig{Source: "en", Targets: []string{"fr"}},
			Buckets: map[string]config.BucketConfig{
				"strings": {
					Files: []config.BucketFileMapping{{From: sourcePath, To: targetPattern}},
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
		t.Fatalf("pull: %v", err)
	}
	if report.Downloaded != 1 {
		t.Fatalf("report = %#v, want one download", report)
	}
	got, err := os.ReadFile(filepath.FromSlash(targetPath))
	if err != nil {
		t.Fatalf("read target: %v", err)
	}
	return query, string(got)
}

func TestRunHyperlocalisePullWritesJSONAsDownloaded(t *testing.T) {
	source := "{\n  \"zeta\": \"Last\",\n  \"alpha\": {\n    \"title\": \"First\"\n  }\n}\n"
	rendered := "{\n  \"zeta\": \"Dernier\",\n  \"alpha\": {\n    \"title\": \"Premier\"\n  }\n}\n"
	// The existing target's order would put alpha first; the downloaded file's order wins.
	existing := "{\n  \"alpha\": {\n    \"title\": \"Ancien\"\n  },\n  \"zeta\": \"Ancien\"\n}\n"

	query, got := runHyperlocalisePullOne(t, "lang/en.json", "lang/{{target}}.json", "lang/fr.json", source, existing, rendered)

	if len(query) != 2 || query.Get("sourcePath") != "lang/en.json" || query.Get("locale") != "fr" {
		t.Fatalf("query = %v, want only sourcePath and locale", query)
	}
	if got != rendered {
		t.Fatalf("target = %q, want the downloaded file %q", got, rendered)
	}
}

func TestRunHyperlocalisePullWritesNonJSONFileAsDownloaded(t *testing.T) {
	source := "greeting: Hello\n"
	rendered := "greeting: Bonjour\n"

	_, got := runHyperlocalisePullOne(t, "lang/en.yaml", "lang/{{target}}.yaml", "lang/fr.yaml", source, "", rendered)

	if got != rendered {
		t.Fatalf("target = %q, want the downloaded file %q", got, rendered)
	}
}

func TestRunHyperlocalisePullRebuildsNonJSONFileFromOlderServerEntries(t *testing.T) {
	source := "greeting: Hello\n"

	_, got := runHyperlocalisePullOne(t, "lang/en.yaml", "lang/{{target}}.yaml", "lang/fr.yaml", source, "", `{"greeting": "Bonjour"}`)

	if got != "greeting: Bonjour\n" {
		t.Fatalf("target = %q, want YAML rebuilt from the local source", got)
	}
}

func TestRunHyperlocalisePullWritesReconstructedHTMLExport(t *testing.T) {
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

	sourcePath := "public/page.html"
	targetPath := "public/page.fr.html"
	writePullSourceFile(t, filepath.FromSlash(sourcePath), "<p>Hello</p>")
	exported := []byte("<td>&nbsp;</td><p>Bonjour</p>")

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.URL.Path, "/v1/projects/project-1/translations/download") {
			t.Fatalf("unexpected path: %s", r.URL.Path)
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = w.Write(exported)
	}))
	t.Cleanup(server.Close)

	rt := &hyperlocaliseSyncRuntime{
		cfg: &config.I18NConfig{
			Locales: config.LocaleConfig{Source: "en", Targets: []string{"fr"}},
			Buckets: map[string]config.BucketConfig{
				"html": {
					Files: []config.BucketFileMapping{{
						From: "public/page.html",
						To:   "public/page.{{target}}.html",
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
		t.Fatalf("pull reconstructed HTML: %v", err)
	}
	if report.Downloaded != 1 {
		t.Fatalf("report = %#v, want one downloaded export", report)
	}

	got, err := os.ReadFile(filepath.FromSlash(targetPath))
	if err != nil {
		t.Fatalf("read target: %v", err)
	}
	if string(got) != string(exported) {
		t.Fatalf("target = %q, want reconstructed HTML", got)
	}
}

type hyperlocalisePullReconstructCase struct {
	name          string
	sourceLocale  string
	targetLocale  string
	sourcePath    string
	targetPath    string
	fromPattern   string
	toPattern     string
	sourceContent string
	translate     func(key, value string) string
	assertNative  func(t *testing.T, content string)
}

func runHyperlocalisePullReconstructCase(t *testing.T, tc hyperlocalisePullReconstructCase) {
	t.Helper()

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

	writePullSourceFile(t, filepath.FromSlash(tc.sourcePath), tc.sourceContent)

	strategy := translationfileparser.NewDefaultStrategy()
	entries, err := strategy.Parse(tc.sourcePath, []byte(tc.sourceContent))
	if err != nil {
		t.Fatalf("parse %s source: %v", tc.name, err)
	}
	prefilled := make(map[string]string, len(entries))
	for key, value := range entries {
		prefilled[key] = tc.translate(key, value)
	}
	prefilledJSON, err := json.Marshal(prefilled)
	if err != nil {
		t.Fatalf("marshal prefilled entries: %v", err)
	}

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.URL.Path, "/v1/projects/project-1/translations/download") {
			t.Fatalf("unexpected path: %s", r.URL.Path)
		}
		if got := r.URL.Query().Get("sourcePath"); got != filepath.ToSlash(tc.sourcePath) {
			t.Fatalf("sourcePath = %q, want %q", got, tc.sourcePath)
		}
		if got := r.URL.Query().Get("locale"); got != tc.targetLocale {
			t.Fatalf("locale = %q, want %q", got, tc.targetLocale)
		}
		_, _ = w.Write(prefilledJSON)
	}))
	t.Cleanup(server.Close)

	rt := &hyperlocaliseSyncRuntime{
		cfg: &config.I18NConfig{
			Locales: config.LocaleConfig{
				Source:  tc.sourceLocale,
				Targets: []string{tc.targetLocale},
			},
			Buckets: map[string]config.BucketConfig{
				tc.name: {
					Files: []config.BucketFileMapping{{
						From: tc.fromPattern,
						To:   tc.toPattern,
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
		t.Fatalf("pull %s export: %v", tc.name, err)
	}
	if report.Downloaded != 1 {
		t.Fatalf("report = %#v, want one downloaded export", report)
	}

	targetContent, err := os.ReadFile(filepath.FromSlash(tc.targetPath))
	if err != nil {
		t.Fatalf("read %s target: %v", tc.name, err)
	}
	tc.assertNative(t, string(targetContent))
}

func writePullSourceFile(t *testing.T, path string, content string) {
	t.Helper()

	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatalf("mkdir source dir: %v", err)
	}
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		t.Fatalf("write source file: %v", err)
	}
}

func newHyperlocalisePushTestRuntime(server *httptest.Server, extraFiles []config.BucketFileMapping) *hyperlocaliseSyncRuntime {
	files := []config.BucketFileMapping{{
		From: "locales/{{source}}.json",
		To:   "locales/{{target}}.json",
	}}
	files = append(files, extraFiles...)

	configRoot, err := os.Getwd()
	if err != nil {
		configRoot = ""
	}

	return &hyperlocaliseSyncRuntime{
		cfg: &config.I18NConfig{
			Locales: config.LocaleConfig{
				Source:  "en",
				Targets: []string{"fr"},
			},
			Buckets: map[string]config.BucketConfig{
				"source": {
					Files: files,
				},
			},
		},
		configRoot: configRoot,
		projectID:  "project-1",
		client: &hyperlocaliseAPIClient{
			baseURL:    server.URL,
			apiKey:     "test-key",
			httpClient: server.Client(),
		},
	}
}

func writePushSourceFile(t *testing.T, path string, content string) {
	t.Helper()

	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatalf("mkdir source dir: %v", err)
	}
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		t.Fatalf("write source file: %v", err)
	}
}

func TestHyperlocaliseCloudAliasRoundTrip(t *testing.T) {
	for _, extension := range []string{"json", "png"} {
		t.Run(extension, func(t *testing.T) {
			root := t.TempDir()
			source := "apps/web/lang/en." + extension
			cloud := "lang/en." + extension
			original := `{"hello":"Hello"}`
			translated := `{"hello":"Bonjour"}`
			writePushSourceFile(t, filepath.Join(root, source), original)
			var uploads, downloads atomic.Int32
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.Method == http.MethodPost {
					if err := r.ParseMultipartForm(1024 * 1024); err != nil {
						t.Error(err)
						return
					}
					if got := r.FormValue("sourcePath"); got != cloud {
						t.Errorf("cloud path = %q, want %q", got, cloud)
					}
					file, _, err := r.FormFile("file")
					if err != nil {
						t.Error(err)
						return
					}
					defer func() { _ = file.Close() }()
					content, err := io.ReadAll(file)
					if err != nil || string(content) != original {
						t.Errorf("uploaded local content = %q, err = %v", content, err)
					}
					uploads.Add(1)
					_, _ = w.Write([]byte(`{"file":{"id":"existing-file"}}`))
					return
				}
				if got := r.URL.Query().Get("sourcePath"); got != cloud {
					t.Errorf("download cloud path = %q, want %q", got, cloud)
				}
				downloads.Add(1)
				_, _ = w.Write([]byte(translated))
			}))
			defer server.Close()
			rt := newHyperlocalisePushTestRuntime(server, nil)
			rt.configRoot = root
			rt.cfg.Buckets["source"] = config.BucketConfig{Files: []config.BucketFileMapping{{
				From:      "apps/web/lang/{{source}}." + extension,
				To:        "apps/web/lang/{{target}}." + extension,
				CloudPath: "lang/{{source}}." + extension,
			}}}
			if _, err := runHyperlocalisePush(t.Context(), rt, syncCommonOptions{}); err != nil {
				t.Fatal(err)
			}
			if _, err := runHyperlocalisePull(t.Context(), rt, syncCommonOptions{}); err != nil {
				t.Fatal(err)
			}
			content, err := os.ReadFile(filepath.Join(root, "apps/web/lang/fr."+extension))
			if err != nil || !strings.Contains(string(content), "Bonjour") {
				t.Fatalf("local translation = %q, err = %v", content, err)
			}
			if uploads.Load() != 1 || downloads.Load() != 1 {
				t.Fatalf("uploads = %d, downloads = %d", uploads.Load(), downloads.Load())
			}
		})
	}
}

func TestHyperlocaliseCloudAliasPlanning(t *testing.T) {
	root := t.TempDir()
	writePushSourceFile(t, filepath.Join(root, "apps/web/_posts/en/nested/post.md"), "# Hello")
	cfg := &config.I18NConfig{
		Locales: config.LocaleConfig{Source: "en", Targets: []string{"fr"}},
		Buckets: map[string]config.BucketConfig{"blog": {Files: []config.BucketFileMapping{{
			From: "apps/web/_posts/en/**/*.md", To: "apps/web/_posts/{{target}}/**/*.md", CloudPath: "_posts/en/**/*.md",
		}}}},
	}
	plans, err := planHyperlocaliseFiles(cfg, nil, root)
	if err != nil {
		t.Fatal(err)
	}
	if len(plans) != 1 || plans[0].CloudPath != "_posts/en/nested/post.md" || plans[0].TargetPaths["fr"] != "apps/web/_posts/fr/nested/post.md" {
		t.Fatalf("unexpected plan: %+v", plans)
	}
	writePushSourceFile(t, filepath.Join(root, "other.md"), "# Another")
	cfg.Buckets["other"] = config.BucketConfig{Files: []config.BucketFileMapping{{From: "other.md", To: "fr/other.md", CloudPath: "_posts/en/nested/post.md"}}}
	if _, err := planHyperlocaliseFiles(cfg, nil, root); err == nil || !strings.Contains(err.Error(), "maps to both") {
		t.Fatalf("expected collision error, got %v", err)
	}
	delete(cfg.Buckets, "other")
	cfg.Buckets["blog"] = config.BucketConfig{Files: []config.BucketFileMapping{{From: "apps/web/_posts/en/**/*.md", To: "apps/web/_posts/{{target}}/**/*.md"}}}
	plans, err = planHyperlocaliseFiles(cfg, nil, root)
	if err != nil {
		t.Fatal(err)
	}
	if plans[0].CloudPath != plans[0].SourcePath {
		t.Fatalf("default cloud identity changed: %+v", plans[0])
	}
}

func TestHyperlocaliseCloudPathRejectsAPILengthLimit(t *testing.T) {
	root := t.TempDir()
	writePushSourceFile(t, filepath.Join(root, "apps/web/en.json"), `{"hello":"Hello"}`)
	longCloud := strings.Repeat("a", config.MaxCloudSourcePathLength-4) + ".json"
	cfg := &config.I18NConfig{
		Locales: config.LocaleConfig{Source: "en", Targets: []string{"fr"}},
		Buckets: map[string]config.BucketConfig{"web": {Files: []config.BucketFileMapping{{
			From: "apps/web/en.json", To: "apps/web/{{target}}.json", CloudPath: longCloud,
		}}}},
	}
	if err := config.ValidateCloudPathMapping(cfg.Buckets["web"].Files[0]); err != nil {
		t.Fatalf("pattern validation: %v", err)
	}
	_, err := planHyperlocaliseFiles(cfg, nil, root)
	if err == nil || !strings.Contains(err.Error(), "exceeds 2048 characters") {
		t.Fatalf("expected planning length error, got %v", err)
	}
}

func TestHyperlocalisePushUploadsToPublicAPI(t *testing.T) {
	dir := t.TempDir()
	t.Chdir(dir)
	writePushSourceFile(t, "locales/en.json", `{"hello":"Hello"}`)

	web := httptest.NewServer(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
		t.Fatalf("unexpected web API request: %s", r.URL.Path)
	}))
	t.Cleanup(web.Close)
	var publicUploads atomic.Int32
	public := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/files" || r.Method != http.MethodPost {
			t.Fatalf("unexpected request: %s %s", r.Method, r.URL.Path)
		}
		publicUploads.Add(1)
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusCreated)
		_, _ = w.Write([]byte(`{"file":{"id":"file-1","destination":"native"}}`))
	}))
	t.Cleanup(public.Close)

	rt := newHyperlocalisePushTestRuntime(web, nil)
	rt.client.uploadBaseURL = public.URL

	report, err := runHyperlocalisePush(context.Background(), rt, syncCommonOptions{})
	if err != nil {
		t.Fatalf("push source file: %v", err)
	}
	if publicUploads.Load() != 1 || report.UploadedFiles != 1 {
		t.Fatalf("public uploads = %d, report = %#v; want one upload to the public API", publicUploads.Load(), report)
	}
}

func TestHyperlocalisePushFallsBackForProjectsOfAnotherTMS(t *testing.T) {
	dir := t.TempDir()
	t.Chdir(dir)
	sourceContent := `{"hello":"Hello"}`
	writePushSourceFile(t, "locales/en.json", sourceContent)

	var webUploads atomic.Int32
	web := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/files" {
			t.Fatalf("unexpected path: %s", r.URL.Path)
		}
		if err := r.ParseMultipartForm(1024 * 1024); err != nil {
			t.Fatalf("parse multipart form: %v", err)
		}
		file, _, err := r.FormFile("file")
		if err != nil {
			t.Fatalf("file part: %v", err)
		}
		defer func() { _ = file.Close() }()
		content, _ := io.ReadAll(file)
		if string(content) != sourceContent || r.FormValue("projectId") != "project-1" {
			t.Fatalf("retried upload lost its body: %q", content)
		}
		webUploads.Add(1)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"file":{"id":"file-1"}}`))
	}))
	t.Cleanup(web.Close)
	public := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusConflict)
		_, _ = w.Write([]byte(`{"error":"project_not_native","message":"Uploads through the API are for native projects"}`))
	}))
	t.Cleanup(public.Close)

	rt := newHyperlocalisePushTestRuntime(web, nil)
	rt.client.uploadBaseURL = public.URL

	report, err := runHyperlocalisePush(context.Background(), rt, syncCommonOptions{})
	if err != nil {
		t.Fatalf("push source file: %v", err)
	}
	if webUploads.Load() != 1 || report.UploadedFiles != 1 {
		t.Fatalf("web uploads = %d, report = %#v; want the upload retried on the web API", webUploads.Load(), report)
	}
}

func TestHyperlocalisePushDoesNotRetryOtherConflicts(t *testing.T) {
	dir := t.TempDir()
	t.Chdir(dir)
	writePushSourceFile(t, "locales/en.json", `{"hello":"Hello"}`)

	web := httptest.NewServer(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
		t.Fatalf("unexpected web API request: %s", r.URL.Path)
	}))
	t.Cleanup(web.Close)
	public := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusConflict)
		_, _ = w.Write([]byte(`{"error":"protected_branch"}`))
	}))
	t.Cleanup(public.Close)

	rt := newHyperlocalisePushTestRuntime(web, nil)
	rt.client.uploadBaseURL = public.URL

	report, err := runHyperlocalisePush(context.Background(), rt, syncCommonOptions{})
	if err == nil || !strings.Contains(err.Error(), "protected_branch") {
		t.Fatalf("err = %v, want the protected_branch conflict", err)
	}
	if report.FailedItems != 1 {
		t.Fatalf("report = %#v, want one failed item", report)
	}
}
