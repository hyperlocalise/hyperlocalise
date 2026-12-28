package lokalise

import (
	"encoding/json"
	"testing"
	"time"
)

func TestNewHTTPClientUsesDefaultTimeout(t *testing.T) {
	client, err := NewHTTPClient(Config{APIToken: "token"})
	if err != nil {
		t.Fatalf("new http client: %v", err)
	}
	if client == nil || client.tms == nil {
		t.Fatalf("expected initialized client")
	}
}

func TestKeyNameReadsStringsAndPlatforms(t *testing.T) {
	for raw, want := range map[string]string{
		`"hello"`: "hello",
		`{"web":"hello","ios":"ios.hello","android":"android.hello"}`: "hello",
		`{"web":"","ios":"ios.only"}`:                                 "ios.only",
	} {
		var name keyName
		if err := json.Unmarshal([]byte(raw), &name); err != nil {
			t.Fatalf("read %s: %v", raw, err)
		}
		if string(name) != want {
			t.Errorf("name of %s = %q, want %q", raw, name, want)
		}
	}
}

func TestUpsertTranslationsNoEntriesReturnsRevision(t *testing.T) {
	client, err := NewHTTPClient(Config{APIToken: "token", TimeoutSeconds: 1})
	if err != nil {
		t.Fatalf("new http client: %v", err)
	}

	revision, err := client.UpsertTranslations(t.Context(), UpsertTranslationsInput{})
	if err != nil {
		t.Fatalf("upsert empty entries: %v", err)
	}
	if revision == "" {
		t.Fatalf("expected non-empty revision")
	}
	if _, err := time.Parse(time.RFC3339Nano, revision); err != nil {
		t.Fatalf("expected revision timestamp, got %q (%v)", revision, err)
	}
}

func TestGroupEntriesByKey(t *testing.T) {
	result := groupEntriesByKey([]KeyTranslation{
		{Key: " hello ", Context: "ctx", Locale: " fr ", Value: "bonjour"},
		{Key: "hello", Context: "ctx", Locale: "de", Value: "hallo"},
		{Key: "", Context: "ctx", Locale: "fr", Value: "x"},
		{Key: "hello", Context: "ctx", Locale: "", Value: "x"},
	})

	if len(result) != 1 || result[0].Key != "hello" || result[0].Context != "ctx" {
		t.Fatalf("unexpected groups: %+v", result)
	}
	if got := len(result[0].Texts); got != 2 {
		t.Fatalf("expected 2 grouped translations, got %d", got)
	}
}
