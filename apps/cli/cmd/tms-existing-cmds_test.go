package cmd

import (
	"context"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage/lokalise"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage/smartling"
)

// These writers back `download` for each TMS. They must create directories, refuse to replace a
// file without --force, and replace it with --force.
func TestTMSDownloadWritersProtectExistingFiles(t *testing.T) {
	writers := map[string]func(path string, content []byte, force bool) error{
		"crowdin file download":           writeCrowdinFileDownload,
		"crowdin download sources":        writeCrowdinDownloadedSource,
		"lokalise download sources":       writeLokaliseDownloadedSource,
		"phrase download sources":         writePhraseDownloadedSource,
		"phrase download translations":    writePhraseDownloadedTranslation,
		"smartling download sources":      writeSmartlingDownloadedSource,
		"smartling download translations": writeSmartlingDownloadedTranslation,
	}
	for name, write := range writers {
		t.Run(name, func(t *testing.T) {
			path := filepath.Join(t.TempDir(), "nested", "dir", "out.json")
			read := func() string {
				content, err := os.ReadFile(path)
				if err != nil {
					t.Fatal(err)
				}
				return string(content)
			}
			if err := write(path, []byte("one"), false); err != nil {
				t.Fatalf("first write: %v", err)
			}
			if err := write(path, []byte("two"), false); err == nil || !strings.Contains(err.Error(), "--force") {
				t.Fatalf("err = %v, want a --force hint", err)
			}
			if got := read(); got != "one" {
				t.Fatalf("content = %q after a refused write", got)
			}
			if err := write(path, []byte("two"), true); err != nil {
				t.Fatalf("forced write: %v", err)
			}
			if got := read(); got != "two" {
				t.Fatalf("content = %q after a forced write", got)
			}
			if err := write(filepath.Dir(path), []byte("x"), true); err == nil {
				t.Fatal("expected an error when the output is a directory")
			}
			entries, err := os.ReadDir(filepath.Dir(path))
			if err != nil || len(entries) != 1 {
				t.Fatalf("directory has %d entries, %v; want no temporary files", len(entries), err)
			}
		})
	}
}

func TestPhraseConfigValidateReportsConfig(t *testing.T) {
	path := writeTMSFile(t, ".phrase.yml", "phrase:\n  project_id: p\n  file_format: json\n  push:\n    sources:\n      - file: ./en.json\n  pull:\n    targets:\n      - file: ./%locale%.json\n      - file: ./de.json\n        params:\n          locale_id: de\n")
	got, err := runTMSCommand(t, "phrase", "config", "validate", "--config", path)
	if err != nil || !strings.Contains(got, "config="+path+" push_sources=1 pull_targets=2 file_format=json") {
		t.Fatalf("got %q, %v", got, err)
	}
	if _, err := runTMSCommand(t, "phrase", "config", "validate", "--config", "missing.yml"); err == nil {
		t.Fatal("expected an error for a missing config")
	}
}

// push and pull expand <locale_name> to every project locale, and use the default locale for a path
// without a placeholder.
func TestPhrasePushAndPullResolveLocalesFromProject(t *testing.T) {
	dir := t.TempDir()
	t.Chdir(dir)
	t.Setenv("PHRASE_API_TOKEN", "secret")
	for _, name := range []string{"en.json", "fr.json", "base-1.json", "base-2.json"} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte("{}"), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	config := `phrase:
  project_id: p
  file_format: json
  push:
    sources:
      - file: ./<locale_name>.json
      - file: ./base-*.json
  pull:
    targets:
      - file: ./out/<locale_name>.json
      - file: ./out/source.json
      - file: ./out/<locale_name>-<tag>.json
        params:
          tags: web,ios
`
	if err := os.WriteFile(".phrase.yml", []byte(config), 0o600); err != nil {
		t.Fatal(err)
	}

	var uploads []string
	download := tmsReply(`{"a":"b"}`)
	url, _ := newTMSServer(t, map[string]tmsRoute{
		"GET /projects/p/locales":             tmsReply(`[{"id":"1","name":"fr","code":"fr"},{"id":"2","name":"en","code":"en","default":true}]`),
		"GET /projects/p/locales/fr/download": download,
		"GET /projects/p/locales/en/download": download,
		"POST /projects/p/uploads": func(w http.ResponseWriter, r *http.Request) {
			if err := r.ParseMultipartForm(1 << 20); err != nil {
				t.Errorf("parse form: %v", err)
				return
			}
			uploads = append(uploads, r.FormValue("locale_id")+" "+r.MultipartForm.File["file"][0].Filename)
			tmsReply(`{"id":"u","state":"success"}`)(w, r)
		},
	})

	if _, err := runTMSCommand(t, "phrase", "push", "--api-base-url", url); err != nil {
		t.Fatalf("push: %v", err)
	}
	slices.Sort(uploads)
	if want := []string{"en base-1.json", "en base-2.json", "en en.json", "fr fr.json"}; !slices.Equal(uploads, want) {
		t.Fatalf("uploads = %q, want %q", uploads, want)
	}

	if _, err := runTMSCommand(t, "phrase", "pull", "--api-base-url", url); err != nil {
		t.Fatalf("pull: %v", err)
	}
	entries, err := os.ReadDir("out")
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, entry := range entries {
		names = append(names, entry.Name())
	}
	if want := []string{"en-ios.json", "en-web.json", "en.json", "fr-ios.json", "fr-web.json", "fr.json", "source.json"}; !slices.Equal(names, want) {
		t.Fatalf("pulled = %q, want %q", names, want)
	}
}

type failingLokaliseDiscoveryClient struct{ fakeLokaliseDiscoveryClient }

func (failingLokaliseDiscoveryClient) ListFiles(context.Context, lokalise.FileListInput) ([]lokalise.FileListItem, error) {
	return nil, io.ErrUnexpectedEOF
}

func TestLokaliseFilesListReturnsAPIError(t *testing.T) {
	t.Setenv("LOKALISE_API_TOKEN", "secret")
	previous := newLokaliseDiscoveryClient
	t.Cleanup(func() { newLokaliseDiscoveryClient = previous })
	newLokaliseDiscoveryClient = func(lokalise.Config) (lokaliseDiscoveryClient, error) {
		return &failingLokaliseDiscoveryClient{}, nil
	}
	if got, err := runTMSCommand(t, "lokalise", "files", "list", "--project-id", "p"); err == nil || got != "" {
		t.Fatalf("got %q, %v", got, err)
	}
}

func TestResolveLokaliseGlossaryConfig(t *testing.T) {
	t.Chdir(t.TempDir())
	t.Setenv("LOKALISE_API_TOKEN", "")
	t.Setenv("LOKALISE_TEST_TOKEN", "secret")
	config := `locales: {source: en, targets: [de]}
buckets: {ui: {files: [{from: en.json, to: "{{target}}.json"}]}}
llm: {profiles: {default: {provider: openai, model: test}}}
storage:
  adapter: lokalise
  config: {projectID: from-config, apiTokenEnv: LOKALISE_TEST_TOKEN, timeoutSeconds: 7}
`
	if _, err := resolveLokaliseGlossaryConfig(lokaliseGlossaryDownloadOptions{}); err == nil || !strings.Contains(err.Error(), "--project-id is required") {
		t.Fatalf("err = %v", err)
	}
	for _, tokenEnv := range []string{"", "UNSET_TOKEN"} {
		if _, err := resolveLokaliseGlossaryConfig(lokaliseGlossaryDownloadOptions{projectID: "p", tokenEnv: tokenEnv}); err == nil || !strings.Contains(err.Error(), "API token is required") {
			t.Fatalf("err = %v", err)
		}
	}
	if err := os.WriteFile("i18n.yml", []byte(config), 0o600); err != nil {
		t.Fatal(err)
	}
	cfg, err := resolveLokaliseGlossaryConfig(lokaliseGlossaryDownloadOptions{})
	if err != nil || cfg.ProjectID != "from-config" || cfg.APIToken != "secret" || cfg.TimeoutSeconds != 7 {
		t.Fatalf("cfg = %+v, %v", cfg, err)
	}
	cfg, err = resolveLokaliseGlossaryConfig(lokaliseGlossaryDownloadOptions{projectID: "flag", configPath: "i18n.yml"})
	if err != nil || cfg.ProjectID != "flag" || cfg.APIToken != "secret" {
		t.Fatalf("cfg = %+v, %v; want the flag to win", cfg, err)
	}
	if _, err := resolveLokaliseGlossaryConfig(lokaliseGlossaryDownloadOptions{projectID: "p", configPath: "missing.yml"}); err == nil {
		t.Fatal("expected an error for a missing explicit config")
	}
}

func TestSmartlingDownloadTranslationsAllStopsOnErrors(t *testing.T) {
	files := []smartling.FileListItem{{FileURI: "en.json"}}
	run := func(fake *fakeSmartlingTranslationDownloader, o smartlingDownloadTranslationsOptions) error {
		cmd := newSmartlingDownloadTranslationsCmd()
		cmd.SetOut(io.Discard)
		o.projectID = "123"
		return executeSmartlingDownloadTranslationsAll(cmd, o, nil, "", fake)
	}
	if err := run(&fakeSmartlingTranslationDownloader{}, smartlingDownloadTranslationsOptions{output: t.TempDir()}); err == nil || !strings.Contains(err.Error(), "no files found") {
		t.Fatalf("err = %v", err)
	}
	for _, dryRun := range []bool{true, false} {
		fake := &fakeSmartlingTranslationDownloader{files: files}
		if err := run(fake, smartlingDownloadTranslationsOptions{output: t.TempDir(), dryRun: dryRun}); err == nil {
			t.Fatalf("dryRun=%t: expected an error for a file with no locales", dryRun)
		}
	}
}

func TestSmartlingTMDownloadRejectsBadInput(t *testing.T) {
	t.Setenv("SMARTLING_USER_IDENTIFIER", "")
	t.Setenv("SMARTLING_USER_SECRET", "")
	args := []string{"smartling", "tm", "download", "--account-uid", "a", "--tm-uid", "t", "--source-language", "en", "--target-language", "fr"}
	runTMSCases(t, nil, []tmsCommandCase{
		{name: "format", args: append(slices.Clone(args), "--format", "xlsx"), wantErr: "smartling tm download"},
		{name: "credentials", args: args, wantErr: "smartling tm download"},
	})
}
