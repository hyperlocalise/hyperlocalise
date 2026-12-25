package pontoon

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"maps"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage"
)

// fakePontoon has the project shop with the resource web/app.json. It answers in the shapes that a
// Pontoon server gave.
type fakePontoon struct {
	private bool
	keys    []string
	failing string
	// files has the approved translations by language, and suggested the suggestions.
	files     map[string]map[string]any
	suggested map[string]string
	uploads   int
}

func (f *fakePontoon) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Header.Get("Authorization") != "Bearer 1_test" {
		http.Error(w, `{"detail":"Invalid token."}`, http.StatusForbidden)
		return
	}
	switch r.Method + " " + r.URL.Path {
	case "GET /api/v2/projects/shop/":
		_, _ = fmt.Fprint(w, `{"locales":["fr","pt-BR"]}`)
	case "GET /translations/":
		query := r.URL.Query()
		file, ok := f.files[query.Get("code")]
		if !ok || f.private || query.Get("slug") != "shop" || query.Get("part") != "web/app.json" {
			http.Error(w, "<!DOCTYPE html>", http.StatusNotFound)
			return
		}
		_ = json.NewEncoder(w).Encode(file)
	case "POST /api/v2/upload/translations/", "POST /api/v2/upload/suggestions/":
		f.upload(w, r)
	default:
		http.NotFound(w, r)
	}
}

func (f *fakePontoon) upload(w http.ResponseWriter, r *http.Request) {
	f.uploads++
	file, header, err := r.FormFile("uploadfile")
	if err != nil || header.Filename != "app.json" || r.FormValue("project") != "shop" || r.FormValue("resource") != "web/app.json" {
		http.Error(w, "bad form", http.StatusBadRequest)
		return
	}
	data, _ := io.ReadAll(file)
	var texts map[string]string
	if err := json.Unmarshal(data, &texts); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	undefined, failed := [][]string{}, []map[string]any{}
	for _, key := range slices.Sorted(maps.Keys(texts)) {
		switch {
		case !slices.Contains(f.keys, key):
			undefined = append(undefined, []string{key})
		case strings.HasSuffix(r.URL.Path, "/translations/"):
			f.files[r.FormValue("locale")][key] = texts[key]
		case key == f.failing:
			failed = append(failed, map[string]any{"key": []string{key}})
		default:
			f.suggested[key] = texts[key]
		}
	}
	_ = json.NewEncoder(w).Encode(map[string]any{
		"undefined_keys": undefined[:min(len(undefined), 100)], "undefined_keys_count": len(undefined), "failed_checks": failed,
	})
}

func startPontoon(t *testing.T, settings string) (*fakePontoon, storage.StorageAdapter) {
	t.Helper()
	fake := &fakePontoon{
		keys:      []string{"title", "help", "zz.last"},
		files:     map[string]map[string]any{"fr": {}, "pt-BR": {}},
		suggested: map[string]string{},
	}
	server := httptest.NewServer(fake)
	t.Cleanup(server.Close)
	t.Setenv("PONTOON_API_TOKEN", "1_test")
	adapter, err := New(json.RawMessage(fmt.Sprintf(`{"serverURL":%q,"project":"shop","resource":"web/app.json"%s}`, server.URL, settings)))
	if err != nil {
		t.Fatal(err)
	}
	return fake, adapter
}

func french(key, value string) storage.Entry {
	return storage.Entry{Key: key, Locale: "fr", Value: value}
}

func codesOf(warnings []storage.Warning) []string {
	codes := make([]string, 0, len(warnings))
	for _, warning := range warnings {
		codes = append(codes, warning.Code)
	}
	slices.Sort(codes)
	return codes
}

func TestPull(t *testing.T) {
	fake, adapter := startPontoon(t, "")
	fake.files["pt-BR"] = map[string]any{"title": "Carrinho", "help": "", "menu": map[string]string{"open": "Abrir"}}
	result, err := adapter.Pull(context.Background(), storage.PullRequest{Locales: []string{"pt_BR"}})
	if err != nil {
		t.Fatal(err)
	}
	entries := result.Snapshot.Entries
	if len(entries) != 1 || entries[0].Key != "title" || entries[0].Locale != "pt_BR" || entries[0].Value != "Carrinho" {
		t.Errorf("entries = %+v", entries)
	}
	if !slices.Equal(codesOf(result.Warnings), []string{"pontoon_nested"}) {
		t.Errorf("warnings = %+v", result.Warnings)
	}
}

func TestPullExplainsPrivateProjects(t *testing.T) {
	fake, adapter := startPontoon(t, "")
	fake.private = true
	_, err := adapter.Pull(context.Background(), storage.PullRequest{})
	if err == nil || !strings.Contains(err.Error(), "private") || strings.Contains(err.Error(), "DOCTYPE") {
		t.Fatalf("err = %v, want one about private projects", err)
	}
}

func TestPush(t *testing.T) {
	fake, adapter := startPontoon(t, "")
	fake.files["fr"]["help"] = "Aide"
	result, err := adapter.Push(context.Background(), storage.PushRequest{Entries: []storage.Entry{
		french("title", "Panier"), french("new", "Nouveau"), {Key: "title", Locale: "pt-BR", Value: "Carrinho"},
	}})
	if err != nil {
		t.Fatal(err)
	}
	if fr := fake.files["fr"]; fr["title"] != "Panier" || fr["help"] != "Aide" || fake.files["pt-BR"]["title"] != "Carrinho" {
		t.Errorf("files = %v", fake.files)
	}
	if len(result.Applied) != 2 || len(result.Skipped) != 1 || result.Skipped[0].Key != "new" || fake.uploads != 2 {
		t.Errorf("result = %+v after %d uploads", result, fake.uploads)
	}
	if !slices.Equal(codesOf(result.Warnings), []string{"pontoon_missing_string"}) {
		t.Errorf("warnings = %+v", result.Warnings)
	}
}

// Pontoon names only 100 of the keys that it doesn't know.
func TestPushWithManyUnknownKeys(t *testing.T) {
	_, adapter := startPontoon(t, "")
	entries := []storage.Entry{french("title", "Panier"), french("zz.last", "Fin")}
	for i := range 150 {
		entries = append(entries, french(fmt.Sprintf("unknown%03d", i), "Inconnu"))
	}
	result, err := adapter.Push(context.Background(), storage.PushRequest{Entries: entries})
	if err != nil {
		t.Fatal(err)
	}
	if len(result.Applied) != 2 || len(result.Skipped) != 150 {
		t.Errorf("%d applied, %d skipped", len(result.Applied), len(result.Skipped))
	}
}

func TestPushSuggestions(t *testing.T) {
	fake, adapter := startPontoon(t, `,"uploadAs":"suggestions"`)
	fake.failing = "help"
	result, err := adapter.Push(context.Background(), storage.PushRequest{Entries: []storage.Entry{
		french("title", "Panier"), french("help", "Aide"), french("new", "Nouveau"),
	}})
	if err != nil {
		t.Fatal(err)
	}
	if len(result.Applied) != 0 || len(result.Skipped) != 3 || len(fake.files["fr"]) != 0 || fake.suggested["title"] != "Panier" {
		t.Errorf("result = %+v, suggested %v", result, fake.suggested)
	}
	want := []string{"pontoon_failed_checks", "pontoon_missing_string", "pontoon_suggested"}
	if !slices.Equal(codesOf(result.Warnings), want) {
		t.Errorf("warnings = %+v", result.Warnings)
	}
}

func TestConfig(t *testing.T) {
	t.Setenv("PONTOON_API_TOKEN", "1_test")
	cfg, err := ParseConfig(json.RawMessage(`{"project":"shop","resource":"app.json"}`))
	if err != nil || cfg.ServerURL != defaultServerURL || cfg.UploadAs != uploadTranslations {
		t.Fatalf("config %+v, %v", cfg, err)
	}
	for _, raw := range []string{
		`{}`, `{"project":"shop"}`, `{"project":"shop","resource":"app.ftl"}`,
		`{"project":"shop","resource":"app.json","uploadAs":"drafts"}`, `{"project":"shop","resource":"app.json","apiToken":"x"}`,
	} {
		if _, err := New(json.RawMessage(raw)); err == nil {
			t.Errorf("New(%s) gave no error", raw)
		}
	}
	t.Setenv("PONTOON_API_TOKEN", "")
	if _, err := New(json.RawMessage(`{"project":"shop","resource":"app.json"}`)); err == nil || !strings.Contains(err.Error(), "PONTOON_API_TOKEN") {
		t.Errorf("err = %v, want the variable's name", err)
	}
}
