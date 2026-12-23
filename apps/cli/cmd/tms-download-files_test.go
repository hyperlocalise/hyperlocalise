package cmd

import (
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage/phrase"
)

func TestTMSDownloadWriters(t *testing.T) {
	for name, write := range map[string]func(string, []byte, bool) error{
		"crowdin sources":        writeCrowdinDownloadedSource,
		"lokalise sources":       writeLokaliseDownloadedSource,
		"lokalise translations":  writeLokaliseDownloadedTranslation,
		"phrase sources":         writePhraseDownloadedSource,
		"phrase translations":    writePhraseDownloadedTranslation,
		"smartling sources":      writeSmartlingDownloadedSource,
		"smartling translations": writeSmartlingDownloadedTranslation,
	} {
		t.Run(name, func(t *testing.T) {
			dir := t.TempDir()
			path := filepath.Join(dir, "nested", "fr.json")
			requireContent := func(want string) {
				t.Helper()
				if got, err := os.ReadFile(path); err != nil || string(got) != want {
					t.Fatalf("content = %q, %v, want %q", got, err, want)
				}
			}
			requireErr := func(err error, want string) {
				t.Helper()
				if err == nil || !strings.Contains(err.Error(), want) {
					t.Fatalf("err = %v, want %q", err, want)
				}
			}

			if err := write(path, []byte("one"), false); err != nil {
				t.Fatal(err)
			}
			requireErr(write(path, []byte("two"), false), "already exists; use --force")
			requireContent("one")
			if err := write(path, []byte("two"), true); err != nil {
				t.Fatal(err)
			}
			requireContent("two")

			requireErr(write(dir, nil, true), filepath.Base(dir))
			requireErr(write(filepath.Join(path, "child.json"), nil, true), "fr.json")
			requireContent("two")
			if files, err := os.ReadDir(filepath.Dir(path)); err != nil || len(files) != 1 {
				t.Fatalf("temporary files left behind: %v, %v", files, err)
			}
		})
	}
}

func TestPhraseInitPullTargetFile(t *testing.T) {
	for _, tc := range []struct{ format, source, want string }{
		{"json", "src/en.jsonc", "./locales/<locale_name>.jsonc"},
		{"YAML", "", "./locales/<locale_name>.yml"},
		{"strings", "en", "./locales/<locale_name>.strings"},
		{"", "", "./locales/<locale_name>.json"},
	} {
		if got := phraseInitPullTargetFile(tc.format, tc.source); got != tc.want {
			t.Errorf("%q %q: got %q, want %q", tc.format, tc.source, got, tc.want)
		}
	}
}

func TestDefaultPhraseLocale(t *testing.T) {
	for _, tc := range []struct {
		refs    []phrase.LocaleRef
		want    string
		wantErr string
	}{
		{nil, "", ""},
		{[]phrase.LocaleRef{{ID: "1", Name: "de"}, {ID: "2", Code: "en", Default: true}}, "en", ""},
		{[]phrase.LocaleRef{{ID: "1"}, {ID: "2", Name: "de"}}, "1", ""},
		{[]phrase.LocaleRef{{Default: true}}, "", ""},
		{[]phrase.LocaleRef{{}}, "", ""},
		{[]phrase.LocaleRef{{Name: "a/b", Default: true}}, "", "path separator"},
		{[]phrase.LocaleRef{{Name: ".."}}, "", "directory traversal"},
	} {
		got, err := defaultPhraseLocale(tc.refs)
		if got != tc.want || (err == nil) != (tc.wantErr == "") || (err != nil && !strings.Contains(err.Error(), tc.wantErr)) {
			t.Errorf("%+v: got %q, %v", tc.refs, got, err)
		}
	}
}

func TestSmartlingTranslationMemoryDownloadCommand(t *testing.T) {
	t.Setenv("SMARTLING_USER_SECRET", "secret")
	entries := `{"response":{"code":"SUCCESS","data":{"items":[{"entryUid":"e1","sourceText":"Hello","sourceLocaleId":"en-US","translations":[{"targetLocaleId":"fr-FR","translationText":"Bonjour"}]}]}}}`
	startSyncProvider(t, map[string]http.HandlerFunc{
		"POST /auth-api/v2/authenticate": syncReply(`{"response":{"code":"SUCCESS","data":{"accessToken":"token"}}}`),
		"GET /translation-memory-api/v2/accounts/a/translation-memories/tm/entries": func(w http.ResponseWriter, _ *http.Request) {
			if entries == "" {
				w.WriteHeader(http.StatusForbidden)
			}
			_, _ = io.WriteString(w, entries)
		},
	})
	base := []string{"smartling", "tm", "download", "--account-uid", "a", "--tm-uid", "tm", "--source-language", "en-US", "--user-id", "u"}
	run := func(extra ...string) (string, error) {
		return runTMSCommand(t, append(append([]string{}, base...), extra...)...)
	}
	if out, err := run(); err != nil || !strings.Contains(out, "Hello,Bonjour") {
		t.Fatalf("stdout: %v\n%s", err, out)
	}
	dir := t.TempDir()
	path := filepath.Join(dir, "main.tmx")
	if out, err := run("--format", "tmx", "-o", path); err != nil || !strings.Contains(out, path) {
		t.Fatalf("file: %v\n%s", err, out)
	}
	before, err := os.ReadFile(path)
	if err != nil || !strings.Contains(string(before), "Bonjour") {
		t.Fatalf("tmx = %s, %v", before, err)
	}

	entries = ""
	if _, err := run("--format", "tmx", "-o", path); err == nil {
		t.Fatal("expected the API error")
	}
	after, _ := os.ReadFile(path)
	if files, _ := os.ReadDir(dir); string(after) != string(before) || len(files) != 1 {
		t.Fatalf("a failed download changed the output or left a temporary file: %v", files)
	}
	if _, err := run("--format", "xml"); err == nil {
		t.Fatal("expected an error for an unknown format")
	}
	if _, err := run("-o", filepath.Join(dir, "missing", "x.csv")); err == nil {
		t.Fatal("expected an error for a missing output directory")
	}
}
