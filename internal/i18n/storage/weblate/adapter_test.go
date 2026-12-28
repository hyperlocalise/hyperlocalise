package weblate

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"slices"
	"strconv"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage"
)

// fakeWeblate has the component shop/web/app. It answers in the shapes that Weblate gave.
type fakeWeblate struct {
	template string
	mayAdd   bool
	units    map[string][]unit
	refused  map[int64]bool
	added    []string
	reads    int
}

const componentPath = "shop/web%252Fapp/"

func (f *fakeWeblate) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Header.Get("Authorization") != "Token wlu_test" {
		http.Error(w, `{"errors":[{"code":"authentication_failed"}]}`, http.StatusUnauthorized)
		return
	}
	path := r.URL.EscapedPath()
	answer := func(value any) { _ = json.NewEncoder(w).Encode(value) }
	unitsOf, isUnits := strings.CutPrefix(path, "/api/translations/"+componentPath)
	unitsOf = strings.TrimSuffix(unitsOf, "/units/")
	switch {
	case path == "/api/components/"+componentPath:
		answer(map[string]any{"template": f.template, "source_language": map[string]string{"code": "en"}})
	case path == "/api/components/"+componentPath+"translations/":
		results := []any{}
		for _, code := range []string{"en", "fr", "pt_BR"} {
			results = append(results, map[string]any{"language": map[string]string{"code": code}})
		}
		answer(map[string]any{"next": nil, "results": results})
	case isUnits && r.Method == http.MethodGet:
		// One string on a page, with an address of the next one as it is behind a proxy.
		f.reads++
		page, _ := strconv.Atoi(r.URL.Query().Get("page"))
		body := map[string]any{"next": nil, "results": []unit{}}
		if units := f.units[unitsOf]; page < len(units) {
			body["results"] = units[page : page+1]
			if page+1 < len(units) {
				body["next"] = fmt.Sprintf("http://internal%s?page=%d", path, page+1)
			}
		}
		answer(body)
	case isUnits && r.Method == http.MethodPost:
		var body struct {
			Key   string   `json:"key"`
			Value []string `json:"value"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		f.added = append(f.added, body.Key)
		if !f.mayAdd || unitsOf != "en" {
			http.Error(w, "Adding strings is disabled in the component configuration.", http.StatusForbidden)
			return
		}
		for _, code := range []string{"en", "fr", "pt_BR"} {
			f.units[code] = append(f.units[code], unit{ID: f.nextID(), Context: body.Key, Source: body.Value, Target: []string{""}})
		}
		answer(map[string]any{})
	case strings.HasPrefix(path, "/api/units/") && r.Method == http.MethodPatch:
		id, _ := strconv.ParseInt(strings.Trim(strings.TrimPrefix(path, "/api/units/"), "/"), 10, 64)
		var body unit
		_ = json.NewDecoder(r.Body).Decode(&body)
		if f.refused[id] || body.State != stateTranslated || len(body.Target) != 1 {
			http.Error(w, `{"errors":[{"code":"invalid"}]}`, http.StatusBadRequest)
			return
		}
		for _, units := range f.units {
			for i := range units {
				if units[i].ID == id {
					units[i].Target, units[i].State = body.Target, body.State
				}
			}
		}
		answer(map[string]any{})
	default:
		http.NotFound(w, r)
	}
}

func (f *fakeWeblate) nextID() int64 {
	id := int64(1)
	for _, units := range f.units {
		id += int64(len(units))
	}
	return id
}

func (f *fakeWeblate) target(code, key string) string {
	for _, item := range f.units[code] {
		if item.Context == key {
			return item.Target[0]
		}
	}
	return "no string"
}

func startWeblate(t *testing.T) (*fakeWeblate, storage.StorageAdapter) {
	t.Helper()
	fake := &fakeWeblate{template: "lang/en.json", mayAdd: true, refused: map[int64]bool{}, units: map[string][]unit{
		"fr": {
			{ID: 1, Context: "title", Source: []string{"Cart"}, Target: []string{"Panier"}, State: 20},
			{ID: 2, Context: "help", Source: []string{"Help"}, Target: []string{""}},
			{ID: 3, Context: "items", Source: []string{"%d item", "%d items"}, Target: []string{"%d article", "%d articles"}, State: 20},
			{ID: 4, Context: "brand", Source: []string{"Acme"}, Target: []string{"Acme"}, State: stateReadOnly},
		},
	}}
	server := httptest.NewServer(fake)
	t.Cleanup(server.Close)
	t.Setenv("WEBLATE_API_TOKEN", "wlu_test")
	adapter, err := New(json.RawMessage(fmt.Sprintf(`{"serverURL":%q,"project":"shop","component":"web/app"}`, server.URL)))
	if err != nil {
		t.Fatal(err)
	}
	return fake, adapter
}

func french(key, value, source string) storage.Entry {
	return storage.Entry{Key: key, Locale: "fr", Value: value, Source: source}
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
	fake, adapter := startWeblate(t)
	result, err := adapter.Pull(context.Background(), storage.PullRequest{Locales: []string{"fr-FR"}})
	if err != nil {
		t.Fatal(err)
	}
	entries := result.Snapshot.Entries
	if len(entries) != 2 || entries[0].Key != "brand" || entries[1].Value != "Panier" || entries[1].Locale != "fr-FR" {
		t.Fatalf("entries = %+v", entries)
	}
	if fake.reads != 4 {
		t.Errorf("read %d pages, want 4", fake.reads)
	}
	if codes := codesOf(result.Warnings); !slices.Equal(codes, []string{"weblate_plural"}) {
		t.Errorf("warnings = %+v", result.Warnings)
	}
}

func TestPush(t *testing.T) {
	fake, adapter := startWeblate(t)
	result, err := adapter.Push(context.Background(), storage.PushRequest{Entries: []storage.Entry{
		french("title", "Mon panier", "My cart"), french("new.key", "Nouveau", "New"), french("orphan", "Orphelin", ""),
		french("items", "articles", "items"), french("brand", "Acmé", "Acme"),
		{Key: "new.key", Locale: "pt-BR", Value: "Novo", Source: "New"},
	}})
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range [][3]string{{"fr", "title", "Mon panier"}, {"fr", "new.key", "Nouveau"}, {"pt_BR", "new.key", "Novo"}, {"fr", "brand", "Acme"}} {
		if got := fake.target(want[0], want[1]); got != want[2] {
			t.Errorf("%s %s = %q, want %q", want[0], want[1], got, want[2])
		}
	}
	if !slices.Equal(fake.added, []string{"new.key"}) {
		t.Errorf("added %v, want the new string once for both languages", fake.added)
	}
	if len(result.Applied) != 3 || len(result.Skipped) != 3 {
		t.Errorf("applied %+v, skipped %+v", result.Applied, result.Skipped)
	}
	want := []string{"weblate_missing_source_text", "weblate_plural", "weblate_read_only", "weblate_source_differs"}
	if codes := codesOf(result.Warnings); !slices.Equal(codes, want) {
		t.Errorf("warnings = %+v", result.Warnings)
	}
}

func TestPushGoesOnWhenStringsCannotBeAdded(t *testing.T) {
	fake, adapter := startWeblate(t)
	fake.mayAdd = false
	result, err := adapter.Push(context.Background(), storage.PushRequest{Entries: []storage.Entry{
		french("title", "Mon panier", "Cart"), french("a", "A", "A"), french("b", "B", "B"),
	}})
	if err != nil {
		t.Fatal(err)
	}
	if len(result.Applied) != 1 || len(result.Skipped) != 2 || len(fake.added) != 1 {
		t.Errorf("applied %+v, skipped %+v, asked for %v", result.Applied, result.Skipped, fake.added)
	}
	if len(result.Warnings) != 1 || !strings.Contains(result.Warnings[0].Message, "Adding strings is disabled") {
		t.Errorf("warnings = %+v, want Weblate's reason", result.Warnings)
	}
}

func TestPushFailsWhenWeblateRefusesEverything(t *testing.T) {
	fake, adapter := startWeblate(t)
	fake.refused[1] = true
	result, err := adapter.Push(context.Background(), storage.PushRequest{Entries: []storage.Entry{french("title", "Mon panier", "Cart")}})
	if err == nil || len(result.Skipped) != 1 || !slices.Equal(codesOf(result.Warnings), []string{"weblate_refused"}) {
		t.Fatalf("result %+v, %v", result, err)
	}
}

func TestComponentNeedsKeys(t *testing.T) {
	fake, adapter := startWeblate(t)
	fake.template = ""
	if _, err := adapter.Pull(context.Background(), storage.PullRequest{}); err == nil || !strings.Contains(err.Error(), "monolingual") {
		t.Fatalf("err = %v, want one about the base language file", err)
	}
}

func TestConfig(t *testing.T) {
	t.Setenv("WEBLATE_API_TOKEN", "wlu_test")
	cfg, err := ParseConfig(json.RawMessage(`{"project":"shop","component":"/app/"}`))
	if err != nil || cfg.ServerURL != defaultServerURL || cfg.Component != "app" {
		t.Fatalf("config %+v, %v", cfg, err)
	}
	for _, raw := range []string{`{}`, `{"project":"shop"}`, `{"project":"shop","component":"app","apiToken":"x"}`, `{"project":"shop","component":"app","serverURL":"weblate"}`} {
		if _, err := New(json.RawMessage(raw)); err == nil {
			t.Errorf("New(%s) gave no error", raw)
		}
	}
	t.Setenv("WEBLATE_API_TOKEN", "")
	if _, err := New(json.RawMessage(`{"project":"shop","component":"app"}`)); err == nil || !strings.Contains(err.Error(), "WEBLATE_API_TOKEN") {
		t.Errorf("err = %v, want the variable's name", err)
	}
}
