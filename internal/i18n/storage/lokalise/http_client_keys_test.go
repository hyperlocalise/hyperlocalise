package lokalise

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"maps"
	"net/http"
	"slices"
	"strings"
	"sync"
	"testing"
)

func TestListKeysFiltersRequestedLocales(t *testing.T) {
	client, mux, teardown := newLokaliseUploadClientForTest(t)
	defer teardown()

	mux.HandleFunc("/api2/projects/proj-1/keys", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			t.Fatalf("method = %s, want GET", r.Method)
		}
		writeLokaliseJSON(t, w, map[string]any{
			"keys": []map[string]any{
				{
					"key_id":   1,
					"key_name": map[string]string{"web": "hello"},
					"translations": []map[string]string{
						{"language_iso": "en_US", "translation": "Hello"},
						{"language_iso": "fr", "translation": "Bonjour"},
					},
				},
			},
		})
	})

	keys, _, err := client.ListKeys(context.Background(), ListKeysInput{
		ProjectID: "proj-1",
		Locales:   []string{"en-US"},
	})
	if err != nil {
		t.Fatalf("list keys: %v", err)
	}
	if len(keys) != 1 {
		t.Fatalf("expected 1 key translation, got %d", len(keys))
	}
	if keys[0].Locale != "en-US" || keys[0].Value != "Hello" {
		t.Fatalf("unexpected key translation: %+v", keys[0])
	}
}

func TestListKeysReturnsAllLanguagesWhenLocalesEmpty(t *testing.T) {
	client, mux, teardown := newLokaliseUploadClientForTest(t)
	defer teardown()

	mux.HandleFunc("/api2/projects/proj-1/keys", func(w http.ResponseWriter, _ *http.Request) {
		writeLokaliseJSON(t, w, map[string]any{
			"keys": []map[string]any{
				{
					"key_id":   1,
					"key_name": map[string]string{"web": "hello"},
					"translations": []map[string]string{
						{"language_iso": "en_US", "translation": "Hello"},
						{"language_iso": "fr", "translation": "Bonjour"},
					},
				},
			},
		})
	})

	keys, _, err := client.ListKeys(context.Background(), ListKeysInput{ProjectID: "proj-1"})
	if err != nil {
		t.Fatalf("list keys: %v", err)
	}
	if len(keys) != 2 {
		t.Fatalf("expected 2 key translations, got %d", len(keys))
	}
}

func TestUpsertTranslationsChunksCreates(t *testing.T) {
	oldLimit := keysPerUpsertRequest
	keysPerUpsertRequest = 2
	t.Cleanup(func() { keysPerUpsertRequest = oldLimit })

	client, mux, teardown := newLokaliseUploadClientForTest(t)
	defer teardown()

	var createCalls int
	mux.HandleFunc("/api2/projects/proj-1/keys", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			writeLokaliseJSON(t, w, map[string]any{"keys": []any{}})
		case http.MethodPost:
			createCalls++
			var body struct {
				Keys []map[string]any `json:"keys"`
			}
			if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
				t.Fatalf("decode create body: %v", err)
			}
			if len(body.Keys) > 2 {
				t.Fatalf("create chunk size = %d, want at most 2", len(body.Keys))
			}
			writeLokaliseJSON(t, w, map[string]any{"keys": []any{}})
		default:
			t.Fatalf("unexpected method %s", r.Method)
		}
	})

	entries := make([]KeyTranslation, 0, 5)
	for i := 1; i <= 5; i++ {
		entries = append(entries, KeyTranslation{
			Key:    fmt.Sprintf("key.%d", i),
			Locale: "en-US",
			Value:  fmt.Sprintf("value %d", i),
		})
	}

	if _, err := client.UpsertTranslations(context.Background(), UpsertTranslationsInput{
		ProjectID: "proj-1",
		Entries:   entries,
	}); err != nil {
		t.Fatalf("upsert translations: %v", err)
	}
	if createCalls != 3 {
		t.Fatalf("create calls = %d, want 3", createCalls)
	}
}

func TestUpsertTranslationsChunksUpdates(t *testing.T) {
	oldLimit := keysPerUpsertRequest
	keysPerUpsertRequest = 2
	t.Cleanup(func() { keysPerUpsertRequest = oldLimit })

	client, mux, teardown := newLokaliseUploadClientForTest(t)
	defer teardown()

	existing := make([]map[string]any, 0, 5)
	for i := 1; i <= 5; i++ {
		existing = append(existing, map[string]any{
			"key_id":   int64(i),
			"key_name": map[string]string{"web": fmt.Sprintf("key.%d", i)},
		})
	}

	var updateCalls int
	mux.HandleFunc("/api2/projects/proj-1/keys", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			writeLokaliseJSON(t, w, map[string]any{"keys": existing})
		case http.MethodPut:
			updateCalls++
			var body struct {
				Keys []map[string]any `json:"keys"`
			}
			if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
				t.Fatalf("decode update body: %v", err)
			}
			if len(body.Keys) > 2 {
				t.Fatalf("update chunk size = %d, want at most 2", len(body.Keys))
			}
			writeLokaliseJSON(t, w, map[string]any{"keys": []any{}})
		default:
			t.Fatalf("unexpected method %s", r.Method)
		}
	})

	entries := make([]KeyTranslation, 0, 5)
	for i := 1; i <= 5; i++ {
		entries = append(entries, KeyTranslation{
			Key:    fmt.Sprintf("key.%d", i),
			Locale: "en-US",
			Value:  fmt.Sprintf("value %d", i),
		})
	}

	if _, err := client.UpsertTranslations(context.Background(), UpsertTranslationsInput{
		ProjectID: "proj-1",
		Entries:   entries,
	}); err != nil {
		t.Fatalf("upsert translations: %v", err)
	}
	if updateCalls != 3 {
		t.Fatalf("update calls = %d, want 3", updateCalls)
	}
}

func TestUpsertTranslationsMapsPushLocaleToUnderscore(t *testing.T) {
	client, mux, teardown := newLokaliseUploadClientForTest(t)
	defer teardown()

	var capturedISO string
	mux.HandleFunc("/api2/projects/proj-1/keys", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			writeLokaliseJSON(t, w, map[string]any{"keys": []any{}})
		case http.MethodPost:
			var body struct {
				Keys []struct {
					Translations []struct {
						LanguageISO string `json:"language_iso"`
					} `json:"translations"`
				} `json:"keys"`
			}
			if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
				t.Fatalf("decode create body: %v", err)
			}
			if len(body.Keys) != 1 || len(body.Keys[0].Translations) != 1 {
				t.Fatalf("unexpected create body: %#v", body)
			}
			capturedISO = body.Keys[0].Translations[0].LanguageISO
			writeLokaliseJSON(t, w, map[string]any{"keys": []any{}})
		default:
			t.Fatalf("unexpected method %s", r.Method)
		}
	})

	if _, err := client.UpsertTranslations(context.Background(), UpsertTranslationsInput{
		ProjectID: "proj-1",
		Entries: []KeyTranslation{{
			Key:    "hello",
			Locale: "en-US",
			Value:  "Hello",
		}},
	}); err != nil {
		t.Fatalf("upsert translations: %v", err)
	}
	if capturedISO != "en_US" {
		t.Fatalf("language_iso = %q, want en_US", capturedISO)
	}
}

func TestGroupEntriesByKeySkipsEmptyValuesAndDeduplicatesLocales(t *testing.T) {
	result := groupEntriesByKey([]KeyTranslation{
		{Key: "hello", Locale: "en-US", Value: "Hello"},
		{Key: "hello", Locale: "en_US", Value: "Updated"},
		{Key: "hello", Locale: "fr", Value: "   "},
		{Key: "empty", Locale: "de", Value: ""},
	})

	if len(result) != 1 || result[0].Key != "hello" {
		t.Fatalf("unexpected groups: %+v", result)
	}
	if got := result[0].Texts; len(got) != 1 || got["en_US"] != "Updated" {
		t.Fatalf("unexpected translations: %+v", got)
	}
}

func TestListKeysUsesDescriptionsOnlyToTellKeysApart(t *testing.T) {
	client, mux, teardown := newLokaliseUploadClientForTest(t)
	defer teardown()

	german := func(text any) []map[string]any {
		return []map[string]any{{"language_iso": "de", "translation": text}}
	}
	mux.HandleFunc("/api2/projects/proj-1/keys", func(w http.ResponseWriter, _ *http.Request) {
		writeLokaliseJSON(t, w, map[string]any{"keys": []map[string]any{
			{"key_id": 1, "key_name": map[string]string{"web": "save"}, "description": "A button", "translations": german(" Speichern ")},
			{"key_id": 2, "key_name": map[string]string{"web": "open"}, "description": "verb", "translations": german("Öffnen")},
			{"key_id": 3, "key_name": map[string]string{"web": "open"}, "description": "adjective", "translations": german("Offen")},
			{"key_id": 4, "key_name": map[string]string{"web": "files"}, "is_plural": true, "translations": german(`{"one":"","other":""}`)},
		}})
	})

	keys, _, err := client.ListKeys(context.Background(), ListKeysInput{ProjectID: "proj-1"})
	if err != nil {
		t.Fatalf("list keys: %v", err)
	}
	want := []KeyTranslation{
		{Key: "save", Locale: "de", Value: " Speichern "},
		{Key: "open", Context: "verb", Locale: "de", Value: "Öffnen"},
		{Key: "open", Context: "adjective", Locale: "de", Value: "Offen"},
	}
	if !slices.Equal(keys, want) {
		t.Fatalf("keys = %+v, want %+v", keys, want)
	}
}

func TestUpsertTranslationsLeavesTheRestOfAKeyAlone(t *testing.T) {
	client, mux, teardown := newLokaliseUploadClientForTest(t)
	defer teardown()

	sent := map[string]string{}
	mux.HandleFunc("/api2/projects/proj-1/keys", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet {
			writeLokaliseJSON(t, w, map[string]any{"keys": []map[string]any{
				{"key_id": 1, "key_name": map[string]string{"ios": "save"}, "description": "A button"},
				{"key_id": 2, "key_name": map[string]string{"web": "files"}, "is_plural": true},
			}})
			return
		}
		body, err := io.ReadAll(r.Body)
		if err != nil {
			t.Errorf("read body: %v", err)
		}
		sent[r.Method] = string(body)
		writeLokaliseJSON(t, w, map[string]any{"keys": []any{}, "errors": map[string]any{}})
	})

	plural := `{"one":"%d Datei","other":"%d Dateien"}`
	_, err := client.UpsertTranslations(context.Background(), UpsertTranslationsInput{ProjectID: "proj-1", Entries: []KeyTranslation{
		{Key: "save", Locale: "de", Value: "Speichern"},
		{Key: "files", Locale: "de", Value: plural},
		{Key: "days", Locale: "de", Value: plural},
	}})
	if err != nil {
		t.Fatalf("upsert translations: %v", err)
	}
	want := map[string]string{
		http.MethodPut: `{"keys":[{"key_id":2,"translations":[{"language_iso":"de","translation":` + plural + `}]},` +
			`{"key_id":1,"translations":[{"language_iso":"de","translation":"Speichern"}]}]}`,
		http.MethodPost: `{"keys":[{"key_name":"days","platforms":["web"],"is_plural":true,"translations":[{"language_iso":"de","translation":` + plural + `}]}]}`,
	}
	if !maps.Equal(sent, want) {
		t.Fatalf("sent = %v, want %v", sent, want)
	}
}

func TestUpsertTranslationsReportsRefusedKeys(t *testing.T) {
	client, mux, teardown := newLokaliseUploadClientForTest(t)
	defer teardown()

	mux.HandleFunc("/api2/projects/proj-1/keys", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet {
			writeLokaliseJSON(t, w, map[string]any{"keys": []any{}})
			return
		}
		writeLokaliseJSON(t, w, map[string]any{"keys": []any{}, "errors": []map[string]any{
			{"message": "This key name is already taken", "code": 400, "key": map[string]any{"key_name": map[string]string{"web": "save"}}},
		}})
	})

	_, err := client.UpsertTranslations(context.Background(), UpsertTranslationsInput{
		ProjectID: "proj-1", Entries: []KeyTranslation{{Key: "save", Locale: "de", Value: "Speichern"}},
	})
	if err == nil || !strings.Contains(err.Error(), "save: This key name is already taken") {
		t.Fatalf("error = %v, want the refused key and the reason", err)
	}
}

func TestUpsertTranslationsWaitsOutTheRateLimit(t *testing.T) {
	client, mux, teardown := newLokaliseUploadClientForTest(t)
	defer teardown()

	creates := 0
	mux.HandleFunc("/api2/projects/proj-1/keys", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost {
			creates++
			if creates == 1 {
				http.Error(w, `{"error":{"message":"Too many requests","code":429}}`, http.StatusTooManyRequests)
				return
			}
		}
		writeLokaliseJSON(t, w, map[string]any{"keys": []any{}})
	})

	_, err := client.UpsertTranslations(context.Background(), UpsertTranslationsInput{
		ProjectID: "proj-1", Entries: []KeyTranslation{{Key: "save", Locale: "de", Value: "Speichern"}},
	})
	if err != nil || creates != 2 {
		t.Fatalf("creates = %d, error = %v; want a second try that works", creates, err)
	}
}

func TestUpsertTranslationsStopsOnChunkFailure(t *testing.T) {
	oldLimit := keysPerUpsertRequest
	keysPerUpsertRequest = 2
	t.Cleanup(func() { keysPerUpsertRequest = oldLimit })

	client, mux, teardown := newLokaliseUploadClientForTest(t)
	defer teardown()

	var mu sync.Mutex
	createCalls := 0
	mux.HandleFunc("/api2/projects/proj-1/keys", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			writeLokaliseJSON(t, w, map[string]any{"keys": []any{}})
		case http.MethodPost:
			mu.Lock()
			createCalls++
			call := createCalls
			mu.Unlock()
			if call == 2 {
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusBadRequest)
				_, _ = w.Write([]byte(`{"error":{"code":400,"message":"bad chunk"}}`))
				return
			}
			writeLokaliseJSON(t, w, map[string]any{"keys": []any{}})
		default:
			t.Fatalf("unexpected method %s", r.Method)
		}
	})

	entries := make([]KeyTranslation, 0, 5)
	for i := 1; i <= 5; i++ {
		entries = append(entries, KeyTranslation{
			Key:    fmt.Sprintf("key.%d", i),
			Locale: "en-US",
			Value:  fmt.Sprintf("value %d", i),
		})
	}

	_, err := client.UpsertTranslations(context.Background(), UpsertTranslationsInput{
		ProjectID: "proj-1",
		Entries:   entries,
	})
	if err == nil || !strings.Contains(err.Error(), "create keys") {
		t.Fatalf("expected create keys error, got %v", err)
	}
	mu.Lock()
	gotCalls := createCalls
	mu.Unlock()
	if gotCalls != 2 {
		t.Fatalf("create calls = %d, want 2 before failure", gotCalls)
	}
}
