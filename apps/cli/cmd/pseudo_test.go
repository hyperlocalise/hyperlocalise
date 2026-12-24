package cmd

import (
	"bytes"
	"encoding/json"
	"maps"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const pseudoTestConfig = `locales: {source: en-US, targets: [fr]}
buckets:
  ui: {files: [{from: "loc/{{source}}.json", to: "loc/{{target}}.json"}]}
  docs: {files: [{from: "docs/**/*.md", to: "docs/{{target}}/**/*.md"}]}
  images: {files: [{from: "img/*.png", to: "img/{{target}}/*.png"}]}
llm: {profiles: {default: {provider: openai, model: gpt-5.2}}}
`

func writePseudoTestFiles(t *testing.T, files map[string]string) string {
	t.Helper()
	root := t.TempDir()
	for name, content := range files {
		path := filepath.Join(root, name)
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	return root
}

func runPseudoCmd(t *testing.T, root string, args ...string) (string, error) {
	t.Helper()
	cmd := newRootCmd("")
	var out bytes.Buffer
	cmd.SetOut(&out)
	cmd.SetErr(&bytes.Buffer{})
	cmd.SetArgs(append([]string{"pseudo", "--config", filepath.Join(root, "i18n.yml")}, args...))
	err := cmd.Execute()
	return out.String(), err
}

func readPseudoTestFile(t *testing.T, root, name string) string {
	t.Helper()
	content, err := os.ReadFile(filepath.Join(root, name))
	if err != nil {
		t.Fatal(err)
	}
	return string(content)
}

func TestPseudoWritesEveryTextFile(t *testing.T) {
	t.Setenv("OPENAI_API_KEY", "")
	root := writePseudoTestFiles(t, map[string]string{
		"i18n.yml":       pseudoTestConfig,
		"loc/en-US.json": `{"save": "Save", "count": "{n, plural, one {# file} other {# files}}", "old": "Old"}`,
		"docs/a/b.md":    "# Hello\n\n| A | Bee |\n|---|---|\n| cell | x |\n",
		"img/logo.png":   "not read",
	})

	out, err := runPseudoCmd(t, root, "--output", "json")
	if err != nil {
		t.Fatalf("pseudo: %v", err)
	}
	var report pseudoJSONReport
	if err := json.Unmarshal([]byte(out), &report); err != nil {
		t.Fatalf("decode %q: %v", out, err)
	}
	if report.Locale != "en-XA" || report.Strings != 6 || len(report.Files) != 2 || len(report.SkippedImages) != 1 {
		t.Fatalf("unexpected report: %+v", report)
	}
	locale := readPseudoTestFile(t, root, "loc/en-XA.json")
	for _, want := range []string{`"[Šááṽé]"`, `"[{n, plural, one {# ƒííļé} other {# ƒííļééš}}]"`} {
		if !strings.Contains(locale, want) {
			t.Errorf("en-XA.json lacks %s:\n%s", want, locale)
		}
	}
	if got, want := readPseudoTestFile(t, root, "docs/en-XA/a/b.md"), "# [Ĥééļļóó]\n\n| [Á] | [Ɓééé] |"; !strings.HasPrefix(got, want) {
		t.Errorf("b.md = %q, want prefix %q", got, want)
	}

	// The written files are neither sources nor recorded as translations.
	if matches, _ := filepath.Glob(filepath.Join(root, "*lock*")); len(matches) != 0 {
		t.Errorf("wrote a lockfile: %v", matches)
	}
	if err := os.WriteFile(filepath.Join(root, "loc/en-US.json"), []byte(`{"save": "Keep"}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if out, err = runPseudoCmd(t, root, "--length", "0", "--no-accents"); err != nil {
		t.Fatalf("second pseudo: %v", err)
	}
	if !strings.Contains(out, "files=2 strings=4 dry_run=false") {
		t.Errorf("second run: %s", out)
	}
	locale = readPseudoTestFile(t, root, "loc/en-XA.json")
	if !strings.Contains(locale, `"[Keep]"`) || strings.Contains(locale, "old") {
		t.Errorf("second run left old text:\n%s", locale)
	}
}

func TestPseudoDryRunWritesNothing(t *testing.T) {
	root := writePseudoTestFiles(t, map[string]string{"i18n.yml": pseudoTestConfig, "loc/en-US.json": `{"save": "Save"}`})
	out, err := runPseudoCmd(t, root, "--dry-run", "--bucket", "ui", "--locale", "en-ZZ")
	if err != nil {
		t.Fatalf("pseudo: %v", err)
	}
	if !strings.Contains(out, "would write: ") || !strings.Contains(out, "en-ZZ.json") {
		t.Errorf("unexpected output: %s", out)
	}
	if _, err := os.Stat(filepath.Join(root, "loc/en-ZZ.json")); !os.IsNotExist(err) {
		t.Errorf("dry run wrote the file: %v", err)
	}
}

func TestPseudoNeverOverwritesOtherFiles(t *testing.T) {
	single := func(to string) string {
		return `locales: {source: en, targets: [fr]}
buckets: {ui: {files: [{from: "a.json", to: "` + to + `"}]}}
llm: {profiles: {default: {provider: openai, model: gpt-5.2}}}
`
	}
	for name, tt := range map[string]struct {
		config string
		args   []string
		want   string
	}{
		"target locale":  {single("{{target}}.json"), []string{"--locale", "fr"}, "is in the config"},
		"source locale":  {single("{{target}}.json"), []string{"--locale", "en"}, "is in the config"},
		"shared target":  {single("out.json"), nil, `would overwrite the "fr" translation`},
		"source file":    {single("a.json"), nil, "would overwrite"},
		"path in locale": {single("{{target}}.json"), []string{"--locale", "../x"}, "invalid pseudo-locale"},
		"length":         {single("{{target}}.json"), []string{"--length", "301"}, "between 0 and 300"},
		"output format":  {single("{{target}}.json"), []string{"--output", "xml"}, "unsupported output format"},
		"unknown bucket": {single("{{target}}.json"), []string{"--bucket", "nope"}, "nope"},
		"unknown file":   {single("{{target}}.json"), []string{"--file", "b.json"}, "b.json"},
	} {
		t.Run(name, func(t *testing.T) {
			root := writePseudoTestFiles(t, map[string]string{"i18n.yml": tt.config, "a.json": `{"a": "Save"}`})
			_, err := runPseudoCmd(t, root, tt.args...)
			if err == nil || !strings.Contains(err.Error(), tt.want) {
				t.Fatalf("error = %v, want %q", err, tt.want)
			}
			entries, _ := os.ReadDir(root)
			if len(entries) != 2 || readPseudoTestFile(t, root, "a.json") != `{"a": "Save"}` {
				t.Errorf("files changed: %v", entries)
			}
		})
	}
}

func TestSyncBuildAsksForAPseudoTranslation(t *testing.T) {
	for name, tt := range map[string]struct {
		response string
		wantErr  string
	}{
		"supported":    {`{"build":{"id":"b1","status":"finished","fileCount":1,"pseudo":{"locale":"en-XA","expansionPercent":50,"accents":false,"brackets":true}}}`, ""},
		"older server": {`{"build":{"id":"b1","status":"queued"}}`, "does not support pseudo-translation"},
	} {
		t.Run(name, func(t *testing.T) {
			var body map[string]any
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.Method == http.MethodPost {
					if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
						t.Errorf("decode body: %v", err)
					}
				}
				_, _ = w.Write([]byte(tt.response))
			}))
			t.Cleanup(server.Close)
			rt := &hyperlocaliseSyncRuntime{projectID: "p", client: &hyperlocaliseAPIClient{baseURL: server.URL, apiKey: "k", httpClient: server.Client()}}
			zipPath := filepath.Join(t.TempDir(), "x.zip")

			_, err := runHyperlocaliseBuild(t.Context(), rt, syncBuildOptions{
				zipPath: zipPath, pseudo: true, pseudoText: pseudoTextFlags{length: 50, noAccents: true},
			})
			if tt.wantErr == "" && err != nil || tt.wantErr != "" && (err == nil || !strings.Contains(err.Error(), tt.wantErr)) {
				t.Fatalf("err = %v, want %q", err, tt.wantErr)
			}
			if _, statErr := os.Stat(zipPath); (statErr == nil) != (tt.wantErr == "") {
				t.Errorf("zip: %v", statErr)
			}
			want := map[string]any{"expansionPercent": 50.0, "accents": false, "brackets": true}
			if got, _ := body["pseudo"].(map[string]any); !maps.Equal(got, want) {
				t.Errorf("pseudo = %v, want %v", got, want)
			}
		})
	}
}

func TestSyncBuildRefusesPseudoOptionsWithoutPseudo(t *testing.T) {
	for args, want := range map[string]string{
		"--pseudo-length=50":          "--pseudo-length needs --pseudo",
		"--pseudo --locale=fr":        "[pseudo locale]",
		"--pseudo --pseudo-length=-1": "between 0 and 300",
	} {
		cmd := newRootCmd("")
		cmd.SetOut(&bytes.Buffer{})
		cmd.SetErr(&bytes.Buffer{})
		cmd.SetArgs(append([]string{"sync", "build"}, strings.Fields(args)...))
		if err := cmd.Execute(); err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("%s: err = %v, want %q", args, err, want)
		}
	}
}
