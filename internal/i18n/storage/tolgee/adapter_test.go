package tolgee

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage"
)

// fakeTolgee has one project. It answers in the shapes that the Tolgee server gave in December 2026.
type fakeTolgee struct {
	texts     map[string]map[string]string
	protected map[string]bool
	imports   []importRequest
	queries   []string
}

func (f *fakeTolgee) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Header.Get("X-API-Key") != "tgpak_test" {
		http.Error(w, `{"code":"invalid_project_api_key","params":null}`, http.StatusUnauthorized)
		return
	}
	path := strings.TrimPrefix(r.URL.Path, "/v2/projects")
	switch {
	case r.Method == http.MethodGet && path == "/languages":
		_, _ = fmt.Fprint(w, `{"_embedded":{"languages":[{"tag":"en","base":true},{"tag":"fr-FR"},{"tag":"de"}]}}`)
	case r.Method == http.MethodGet && strings.HasPrefix(path, "/translations/"):
		f.queries = append(f.queries, r.URL.RawQuery)
		answer := map[string]map[string]string{}
		for tag := range strings.SplitSeq(strings.TrimPrefix(path, "/translations/"), ",") {
			answer[tag] = f.texts[tag]
		}
		_ = json.NewEncoder(w).Encode(answer)
	case r.Method == http.MethodPost && path == "/single-step-import-resolvable":
		var body importRequest
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		f.imports = append(f.imports, body)
		conflicts := []map[string]string{}
		for _, key := range body.Keys {
			for tag, translation := range key.Translations {
				if f.protected[key.Name] {
					conflicts = append(conflicts, map[string]string{"keyName": key.Name, "language": tag})
					continue
				}
				f.texts[tag][key.Name] = translation.Text
			}
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"unresolvedConflicts": conflicts})
	default:
		http.NotFound(w, r)
	}
}

func startTolgee(t *testing.T, settings string) (*fakeTolgee, storage.StorageAdapter) {
	t.Helper()
	fake := &fakeTolgee{texts: map[string]map[string]string{"en": {}, "fr-FR": {}, "de": {}}, protected: map[string]bool{}}
	server := httptest.NewServer(fake)
	t.Cleanup(server.Close)
	t.Setenv("TOLGEE_API_KEY", "tgpak_test")
	adapter, err := New(json.RawMessage(fmt.Sprintf(`{"serverURL":%q%s}`, server.URL, settings)))
	if err != nil {
		t.Fatal(err)
	}
	return fake, adapter
}

func french(key, value, source string) storage.Entry {
	return storage.Entry{Key: key, Locale: "fr", Value: value, Source: source}
}

func TestPull(t *testing.T) {
	fake, adapter := startTolgee(t, `,"namespace":"web","branch":"next"`)
	fake.texts["en"]["home.title"] = "Home"
	fake.texts["fr-FR"] = map[string]string{"home.title": "Accueil", "home.empty": "", "cart": "Panier"}

	result, err := adapter.Pull(context.Background(), storage.PullRequest{Locales: []string{"fr"}, KeyPrefixes: []string{"home."}})
	if err != nil {
		t.Fatal(err)
	}
	entries := result.Snapshot.Entries
	if len(entries) != 1 || entries[0].Key != "home.title" || entries[0].Locale != "fr" || entries[0].Value != "Accueil" {
		t.Fatalf("entries = %+v", entries)
	}
	if query := fake.queries[0]; query != "branch=next&ns=web&structureDelimiter=" {
		t.Errorf("query = %s", query)
	}

	result, err = adapter.Pull(context.Background(), storage.PullRequest{})
	if err != nil || len(result.Snapshot.Entries) != 2 {
		t.Fatalf("without locales: %+v, %v, want every language but the base one", result, err)
	}
	if _, err := adapter.Pull(context.Background(), storage.PullRequest{Locales: []string{"ja"}}); err == nil || !strings.Contains(err.Error(), "locale ja") {
		t.Errorf("err = %v, want one about ja", err)
	}
}

func TestPush(t *testing.T) {
	fake, adapter := startTolgee(t, "")
	fake.texts["en"]["old"] = "Old text"
	fake.protected["locked"] = true

	german := storage.Entry{Key: "title", Locale: "de", Value: "Korb", Source: "Cart"}
	result, err := adapter.Push(context.Background(), storage.PushRequest{Entries: []storage.Entry{
		french("title", "Panier", "Cart"), german, french("old", "Ancien", "New text"), french("locked", "Non", ""),
		french("seats", "{n, plural, offset:1 one {un} other {#}}", ""),
	}})
	if err != nil {
		t.Fatal(err)
	}
	if fake.texts["fr-FR"]["title"] != "Panier" || fake.texts["de"]["title"] != "Korb" || fake.texts["en"]["title"] != "Cart" {
		t.Errorf("texts = %v", fake.texts)
	}
	if fake.texts["en"]["old"] != "Old text" || fake.texts["fr-FR"]["old"] != "Ancien" {
		t.Errorf("old = %q, %q; the source text must stay", fake.texts["en"]["old"], fake.texts["fr-FR"]["old"])
	}
	if len(result.Applied) != 3 {
		t.Errorf("applied = %+v", result.Applied)
	}
	if len(result.Conflicts) != 1 || result.Conflicts[0].Reason != "tolgee_protected_translation" {
		t.Errorf("conflicts = %+v", result.Conflicts)
	}
	if len(result.Skipped) != 1 || result.Skipped[0].Key != "seats" {
		t.Errorf("skipped = %+v", result.Skipped)
	}
	codes := []string{}
	for _, warning := range result.Warnings {
		codes = append(codes, warning.Code)
	}
	slices.Sort(codes)
	if !slices.Equal(codes, []string{"tolgee_plural_offset", "tolgee_source_differs"}) {
		t.Errorf("warnings = %+v", result.Warnings)
	}
}

func TestPushSplitsLargeImports(t *testing.T) {
	fake, adapter := startTolgee(t, "")
	var entries []storage.Entry
	for i := range keysPerRequest + 1 {
		entries = append(entries, french(fmt.Sprintf("key%d", i), "Texte", "Text"))
	}
	result, err := adapter.Push(context.Background(), storage.PushRequest{Entries: entries})
	if err != nil || len(result.Applied) != len(entries) || len(fake.imports) != 2 {
		t.Fatalf("%d applied in %d imports, %v", len(result.Applied), len(fake.imports), err)
	}
}

func TestConfig(t *testing.T) {
	t.Setenv("TOLGEE_API_KEY", "tgpat_person")
	if _, err := New(json.RawMessage(`{}`)); err == nil || !strings.Contains(err.Error(), "projectID") {
		t.Errorf("err = %v; a personal token needs a project", err)
	}
	cfg, err := ParseConfig(json.RawMessage(`{"projectID":"7"}`))
	if err != nil || cfg.ServerURL != defaultServerURL {
		t.Fatalf("config %+v, %v", cfg, err)
	}
	if got := newAdapter(cfg).client.BaseURL; got != "https://app.tolgee.io/v2/projects/7" {
		t.Errorf("address = %s", got)
	}
	t.Setenv("TOLGEE_API_KEY", "")
	if _, err := New(json.RawMessage(`{"projectID":"7"}`)); err == nil || !strings.Contains(err.Error(), "TOLGEE_API_KEY") {
		t.Errorf("err = %v, want the variable's name", err)
	}
}

// The second texts are what Tolgee gave back for the first ones.
func TestNormalText(t *testing.T) {
	adapter := &Adapter{}
	for _, tt := range []struct {
		local, tolgee string
		same          bool
	}{
		{"You have {count, plural, one {# item} other {# items}}.", "{count, plural,\none {You have # item.}\nother {You have # items.}\n}", true},
		{"{count, plural, one {a} few {} other {b}}", "{count, plural,\none {a}\nother {b}\n}", true},
		{"{count, plural, one {a} other {b}}", "{count, plural,\none {a}\nother {c}\n}", false},
		{"{count, plural, one {a} other {b}}", "{total, plural,\none {a}\nother {b}\n}", false},
		{"{count, plural, offset:1 one {a} other {b}}", "{count, plural,\none {a}\nother {b}\n}", false},
		{"{n, plural, other {{at, date, short} {x}}}", "{n, plural,\nother {{at, date, long} {x}}\n}", false},
		{"{n, plural, other {{g, select, male {he} other {they}}}}", "{n, plural,\nother {{g, select, male {he} other {she}}}\n}", false},
		{"Pay {{amount}}", "Pay {{amount}} ", false},
		{"broken {", "broken {", true},
	} {
		if same := adapter.NormalText(tt.local) == adapter.NormalText(tt.tolgee); same != tt.same {
			t.Errorf("%q and %q: same = %t", tt.local, tt.tolgee, same)
		}
	}
	// Sidecar files keep a hash of this text, so it can't change.
	const want = `{"n", plural, offset:0 one {"Il y a "{"x"}} other {"Il y a "#}}`
	if got := adapter.NormalText("Il y a {n, plural, other {#} one {{x}}}"); got != want {
		t.Errorf("NormalText = %s, want %s", got, want)
	}
}
