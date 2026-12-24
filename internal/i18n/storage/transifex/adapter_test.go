package transifex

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

const resourceID = "o:acme:p:shop:r:web"

// fakeTransifex has one resource. Its answers follow the API reference. Nobody has compared them with
// the real service.
type fakeTransifex struct {
	t       *testing.T
	address string
	format  string
	// sources has the source strings by key, as the API writes the key.
	sources map[string]sourceString
	// texts has the translations by language and key, as the source file or the API writes the key.
	texts     map[string]map[string]string
	polls     int
	uploadErr string
	batches   []int
}

func (f *fakeTransifex) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if path, ok := strings.CutPrefix(r.URL.Path, "/files/"); ok {
		if r.Header.Get("Authorization") != "" {
			f.t.Error("the token went to the file storage")
		}
		_ = json.NewEncoder(w).Encode(f.texts[path])
		return
	}
	if r.Header.Get("Authorization") != "Bearer 1/test" {
		http.Error(w, `{"errors":[{"code":"not_authenticated"}]}`, http.StatusUnauthorized)
		return
	}
	answer := func(status int, value any) {
		w.WriteHeader(status)
		_ = json.NewEncoder(w).Encode(value)
	}
	var body struct {
		Data json.RawMessage `json:"data"`
	}
	if r.Method != http.MethodGet {
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			answer(http.StatusBadRequest, err.Error())
			return
		}
	}
	page, more := r.URL.Query().Get("page[cursor]"), ""
	switch r.Method + " " + r.URL.Path {
	case "GET /resources/" + resourceID:
		answer(200, map[string]any{"data": map[string]any{"relationships": map[string]any{
			"i18n_format": map[string]any{"data": map[string]string{"type": "i18n_formats", "id": f.format}},
		}}})
	case "GET /projects/o:acme:p:shop/languages":
		answer(200, map[string]any{"data": []map[string]string{{"id": "l:fr"}, {"id": "l:pt_BR"}}, "links": map[string]any{"next": nil}})
	case "GET /resource_strings":
		keys := sortedKeys(f.sources)
		if page == "" && len(keys) > 1 {
			more = f.address + "/resource_strings?page[cursor]=2"
			keys = keys[:1]
		} else if page != "" {
			keys = keys[1:]
		}
		answer(200, map[string]any{"data": f.sourceObjects(keys), "links": map[string]any{"next": more}})
	case "GET /resource_translations":
		language := strings.TrimPrefix(r.URL.Query().Get("filter[language]"), "l:")
		data := []map[string]any{}
		for _, key := range sortedKeys(f.sources) {
			var strings any
			if text := f.texts[language][key]; text != "" {
				strings = map[string]string{"other": text}
			}
			data = append(data, map[string]any{
				"id":            sourceID(key) + ":l:" + language,
				"attributes":    map[string]any{"strings": strings},
				"relationships": map[string]any{"resource_string": map[string]any{"data": map[string]string{"id": sourceID(key)}}},
			})
		}
		answer(200, map[string]any{"data": data, "included": f.sourceObjects(sortedKeys(f.sources))})
	case "POST /resource_strings":
		var items []struct {
			Attributes sourceString `json:"attributes"`
		}
		f.decode(r, body.Data, &items)
		keys := []string{}
		for _, item := range items {
			f.sources[item.Attributes.Key] = item.Attributes
			keys = append(keys, item.Attributes.Key)
		}
		answer(200, map[string]any{"data": f.sourceObjects(keys)})
	case "PATCH /resource_translations":
		var items []struct {
			ID         string       `json:"id"`
			Attributes sourceString `json:"attributes"`
		}
		f.decode(r, body.Data, &items)
		f.batches = append(f.batches, len(items))
		for _, item := range items {
			id, language, _ := strings.Cut(item.ID, ":l:")
			for key := range f.sources {
				if sourceID(key) == id {
					f.texts[language][key] = item.Attributes.Strings["other"]
				}
			}
		}
		answer(200, map[string]any{"data": []any{}})
	case "POST /resource_translations_async_downloads", "POST /resource_translations_async_uploads":
		var job object
		if err := json.Unmarshal(body.Data, &job); err != nil {
			f.t.Error(err)
		}
		language := strings.TrimPrefix(job.related("language"), "l:")
		var attributes struct {
			Content, Mode string
		}
		_ = json.Unmarshal(job.Attributes, &attributes)
		if strings.HasSuffix(r.URL.Path, "downloads") {
			if attributes.Mode != "onlytranslated" {
				f.t.Errorf("download mode %q", attributes.Mode)
			}
		} else if f.uploadErr == "" {
			var texts map[string]string
			if err := json.Unmarshal([]byte(attributes.Content), &texts); err != nil {
				f.t.Error(err)
			}
			f.texts[language] = texts
		}
		answer(202, map[string]any{"data": map[string]any{"id": language, "attributes": map[string]string{"status": "pending"}}})
	default:
		f.job(w, r, answer)
	}
}

func (f *fakeTransifex) job(w http.ResponseWriter, r *http.Request, answer func(int, any)) {
	f.polls++
	download, isDownload := strings.CutPrefix(r.URL.Path, "/resource_translations_async_downloads/")
	_, isUpload := strings.CutPrefix(r.URL.Path, "/resource_translations_async_uploads/")
	status := map[string]any{"status": "succeeded"}
	switch {
	case !isDownload && !isUpload:
		http.NotFound(w, r)
		return
	case f.polls%2 == 1:
		status["status"] = "processing"
	case isDownload:
		http.Redirect(w, r, f.address+"/files/"+download, http.StatusSeeOther)
		return
	case f.uploadErr != "":
		status = map[string]any{"status": "failed", "errors": []map[string]string{{"code": "parse_error", "detail": f.uploadErr}}}
	}
	answer(200, map[string]any{"data": map[string]any{"attributes": status}})
}

func (f *fakeTransifex) decode(r *http.Request, data json.RawMessage, out any) {
	if got := r.Header.Get("Content-Type"); got != bulkContentType {
		f.t.Errorf("content type %q", got)
	}
	if err := json.Unmarshal(data, out); err != nil {
		f.t.Error(err)
	}
}

func (f *fakeTransifex) sourceObjects(keys []string) []map[string]any {
	objects := []map[string]any{}
	for _, key := range keys {
		objects = append(objects, map[string]any{"id": sourceID(key), "attributes": f.sources[key]})
	}
	return objects
}

func sourceID(key string) string { return resourceID + ":s:" + fmt.Sprintf("%x", key) }

func sortedKeys(sources map[string]sourceString) []string {
	keys := []string{}
	for key := range sources {
		keys = append(keys, key)
	}
	slices.Sort(keys)
	return keys
}

func one(key, text string) sourceString {
	return sourceString{Key: key, Strings: map[string]string{"other": text}}
}

func startTransifex(t *testing.T, format string) (*fakeTransifex, *Adapter) {
	t.Helper()
	fake := &fakeTransifex{t: t, format: format, sources: map[string]sourceString{}, texts: map[string]map[string]string{"fr": {}, "pt_BR": {}}}
	server := httptest.NewServer(fake)
	t.Cleanup(server.Close)
	fake.address = server.URL
	t.Setenv("TRANSIFEX_API_TOKEN", "1/test")
	cfg, err := ParseConfig(json.RawMessage(`{"organization":"acme","project":"shop","resource":"web","pollIntervalMs":1,"maxPolls":5}`))
	if err != nil {
		t.Fatal(err)
	}
	return fake, newAdapter(cfg, server.URL)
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

func TestFilesPull(t *testing.T) {
	fake, adapter := startTransifex(t, formatJSON)
	fake.texts["fr"] = map[string]string{"home.title": "Accueil", "home.empty": "", "cart": "Panier"}
	result, err := adapter.Pull(context.Background(), storage.PullRequest{Locales: []string{"fr"}, KeyPrefixes: []string{"home."}})
	if err != nil {
		t.Fatal(err)
	}
	if entries := result.Snapshot.Entries; len(entries) != 1 || entries[0].Key != "home.title" || entries[0].Value != "Accueil" {
		t.Fatalf("entries = %+v", entries)
	}
}

func TestFilesPushKeepsTheOtherTranslations(t *testing.T) {
	fake, adapter := startTransifex(t, formatJSON)
	fake.sources = map[string]sourceString{`home\.title`: one(`home\.title`, "Home"), "cart": one("cart", "Cart")}
	fake.texts["fr"] = map[string]string{"cart": "Panier"}
	result, err := adapter.Push(context.Background(), storage.PushRequest{Entries: []storage.Entry{
		french("home.title", "Accueil", "Home"), french("unknown", "Inconnu", "Unknown"),
	}})
	if err != nil {
		t.Fatal(err)
	}
	if got := fake.texts["fr"]; len(got) != 2 || got["home.title"] != "Accueil" || got["cart"] != "Panier" {
		t.Errorf("file = %v", got)
	}
	if len(result.Applied) != 1 || len(result.Skipped) != 1 || !slices.Equal(codesOf(result.Warnings), []string{"transifex_missing_string"}) {
		t.Errorf("result = %+v", result)
	}
}

func TestFilesPushReportsAFailedUpload(t *testing.T) {
	fake, adapter := startTransifex(t, formatJSON)
	fake.sources["cart"] = one("cart", "Cart")
	fake.uploadErr = "line 1 is wrong"
	result, err := adapter.Push(context.Background(), storage.PushRequest{Entries: []storage.Entry{french("cart", "Panier", "Cart")}})
	if err == nil || !strings.Contains(err.Error(), "line 1 is wrong") || len(result.Applied) != 0 {
		t.Fatalf("result = %+v, %v", result, err)
	}
}

func TestStringsPull(t *testing.T) {
	fake, adapter := startTransifex(t, formatFileless)
	fake.sources = map[string]sourceString{
		"title": one("title", "Cart"), "help": one("help", "Help"),
		"items": {Key: "items", Pluralized: true, Strings: map[string]string{"one": "item", "other": "items"}},
	}
	fake.texts["pt_BR"] = map[string]string{"title": "Carrinho", "items": "itens"}
	result, err := adapter.Pull(context.Background(), storage.PullRequest{Locales: []string{"pt-BR"}})
	if err != nil {
		t.Fatal(err)
	}
	if entries := result.Snapshot.Entries; len(entries) != 1 || entries[0].Key != "title" || entries[0].Locale != "pt-BR" || entries[0].Value != "Carrinho" {
		t.Fatalf("entries = %+v", entries)
	}
	if !slices.Equal(codesOf(result.Warnings), []string{"transifex_plural"}) {
		t.Errorf("warnings = %+v", result.Warnings)
	}
}

func TestStringsPush(t *testing.T) {
	fake, adapter := startTransifex(t, formatFileless)
	fake.sources = map[string]sourceString{
		"title": one("title", "Cart"),
		"items": {Key: "items", Pluralized: true, Strings: map[string]string{"one": "item", "other": "items"}},
	}
	entries := []storage.Entry{french("title", "Panier", "My cart"), french("items", "articles", "items"), french("orphan", "Orphelin", "")}
	for i := range maxBulkItems {
		entries = append(entries, french(fmt.Sprintf("new%d", i), fmt.Sprintf("Nouveau %d", i), fmt.Sprintf("New %d", i)))
	}
	result, err := adapter.Push(context.Background(), storage.PushRequest{Entries: entries})
	if err != nil {
		t.Fatal(err)
	}
	if len(result.Applied) != maxBulkItems+1 || len(result.Skipped) != 2 {
		t.Errorf("%d applied, skipped %+v", len(result.Applied), result.Skipped)
	}
	if fake.texts["fr"]["title"] != "Panier" || fake.texts["fr"]["new7"] != "Nouveau 7" || fake.sources["new7"].Strings["other"] != "New 7" {
		t.Errorf("texts = %v", fake.texts["fr"])
	}
	if !slices.Equal(fake.batches, []int{maxBulkItems, 1}) {
		t.Errorf("batches = %v", fake.batches)
	}
	want := []string{"transifex_missing_source_text", "transifex_plural", "transifex_source_differs"}
	if codes := codesOf(result.Warnings); !slices.Equal(codes, want) {
		t.Errorf("warnings = %+v", result.Warnings)
	}
}

func TestOtherFormatsAreRefused(t *testing.T) {
	_, adapter := startTransifex(t, "PO")
	if _, err := adapter.Pull(context.Background(), storage.PullRequest{}); err == nil || !strings.Contains(err.Error(), "format PO") {
		t.Fatalf("err = %v, want the format", err)
	}
}

func TestConfig(t *testing.T) {
	t.Setenv("TRANSIFEX_API_TOKEN", "1/test")
	for _, raw := range []string{
		`{}`, `{"organization":"acme","project":"shop"}`,
		`{"organization":"acme","project":"o:acme:p:shop","resource":"web"}`,
		`{"organization":"acme","project":"shop","resource":"web","apiToken":"x"}`,
	} {
		if _, err := New(json.RawMessage(raw)); err == nil {
			t.Errorf("New(%s) gave no error", raw)
		}
	}
	t.Setenv("TRANSIFEX_API_TOKEN", "")
	if _, err := New(json.RawMessage(`{"organization":"acme","project":"shop","resource":"web"}`)); err == nil || !strings.Contains(err.Error(), "TRANSIFEX_API_TOKEN") {
		t.Errorf("err = %v, want the variable's name", err)
	}
}

func TestUnescapeKey(t *testing.T) {
	for key, want := range map[string]string{`home\.title`: "home.title", `a\\b`: `a\b`, `a\\\.b`: `a\.b`, "plain": "plain"} {
		if got := unescapeKey(key); got != want {
			t.Errorf("unescapeKey(%q) = %q, want %q", key, got, want)
		}
	}
}
