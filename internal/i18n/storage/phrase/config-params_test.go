package phrase

import (
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

func TestResolveCLIConfigPathOrder(t *testing.T) {
	home, work := t.TempDir(), t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv(defaultPhraseAppConfigEnvVar, "")
	t.Chdir(work)
	if _, err := ResolveCLIConfigPath(" "); err == nil || !strings.Contains(err.Error(), "open phrase config") {
		t.Fatalf("err = %v", err)
	}
	// Each step adds a location that wins over the earlier ones.
	homeConfig := filepath.Join(home, defaultPhraseConfigPath)
	for _, step := range []struct {
		add  func() error
		flag string
		want string
	}{
		{func() error { return os.WriteFile(homeConfig, nil, 0o600) }, "", homeConfig},
		{func() error { return os.WriteFile(defaultPhraseConfigPath, nil, 0o600) }, "", defaultPhraseConfigPath},
		{func() error { return os.Setenv(defaultPhraseAppConfigEnvVar, "env.yml") }, "", "env.yml"},
		{func() error { return nil }, "flag.yml", "flag.yml"},
	} {
		if err := step.add(); err != nil {
			t.Fatal(err)
		}
		if got, err := ResolveCLIConfigPath(step.flag); err != nil || got != step.want {
			t.Fatalf("got %q, %v, want %q", got, err, step.want)
		}
	}
}

func TestExpandCLIFilePath(t *testing.T) {
	mapping := map[string]string{"pt-BR": "pt"}
	for _, tc := range []struct{ pattern, locale, tag, want, wantErr string }{
		{"l/<locale_name>/<tag>.json", "pt-BR", "ui", "l/pt/ui.json", ""},
		{"l/<locale_code>.json", "pt-BR", "", "l/pt-BR.json", ""},
		{"l/<locale_name>.json", "", "", "", "requires a locale"},
		{"l/<locale_code>.json", " ", "", "", "requires a locale"},
		{"l/<tag>.json", "fr", "", "", "requires a tag"},
		{"l/<nope>.json", "fr", "", "", "unsupported placeholder"},
	} {
		got, err := ExpandCLIFilePath(tc.pattern, tc.locale, tc.tag, mapping)
		if got != tc.want || (err == nil) != (tc.wantErr == "") || (err != nil && !strings.Contains(err.Error(), tc.wantErr)) {
			t.Errorf("%q: got %q, %v", tc.pattern, got, err)
		}
	}
	if !HasLocalePlaceholder("<locale_code>") || HasLocalePlaceholder("<tag>") || !HasTagPlaceholder("<tag>") || HasTagPlaceholder("<locale_name>") {
		t.Error("wrong placeholder detection")
	}
	if got := ResolveCLIFilePath("/base", " a/../b.json "); got != filepath.Clean("/base/b.json") {
		t.Errorf("relative path = %q", got)
	}
	if got := ResolveCLIFilePath("/base", "/x/../y.json"); got != filepath.Clean("/y.json") {
		t.Errorf("absolute path = %q", got)
	}
}

func TestCLIConfigParams(t *testing.T) {
	yes, no := true, false
	params := map[string]any{
		"yes": true, "no": " false ", "bad": "maybe", "number": 3,
		"tags": []any{"a", 2}, "list": []string{"b", "c"}, "csv": "d,e",
		"map": map[string]any{"k": "v"}, "anyMap": map[any]any{1: "v"},
	}
	for key, want := range map[string]*bool{"yes": &yes, "no": &no, "bad": nil, "number": nil, "missing": nil} {
		if got := boolParam(params, key); !reflect.DeepEqual(got, want) {
			t.Errorf("boolParam(%s) = %v", key, got)
		}
	}
	for key, want := range map[string][]string{"tags": {"a", "2"}, "list": {"b", "c"}, "csv": {"d", "e"}, "number": nil, "missing": nil} {
		if got := tagsParam(params, key); !reflect.DeepEqual(got, want) {
			t.Errorf("tagsParam(%s) = %v", key, got)
		}
	}
	for key, want := range map[string]map[string]any{"map": {"k": "v"}, "anyMap": {"1": "v"}, "number": nil, "missing": nil} {
		if got := mapParam(params, key); !reflect.DeepEqual(got, want) {
			t.Errorf("mapParam(%s) = %v", key, got)
		}
	}
	for _, tc := range []struct {
		in   any
		want string
	}{{nil, ""}, {1, "1"}, {int64(2), "2"}, {uint64(3), "3"}, {" x ", "x"}, {1.5, "1.5"}} {
		if got := normalizeScalar(tc.in); got != tc.want {
			t.Errorf("normalizeScalar(%v) = %q", tc.in, got)
		}
	}
	if token, err := (CLIConfig{APIToken: " t "}).RequireAPIToken("x"); err != nil || token != "t" {
		t.Errorf("token = %q, %v", token, err)
	}
	if _, err := (CLIConfig{}).RequireAPIToken("phrase pull"); err == nil || !strings.Contains(err.Error(), "phrase pull: API token is required") {
		t.Errorf("err = %v", err)
	}
}
