package phrase

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

func TestListTranslationMemoriesPages(t *testing.T) {
	client := newPhraseTestClient(t, map[string]http.HandlerFunc{
		"GET /v2/transMemories": func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Query().Get("name") != "main" {
				t.Errorf("query = %s", r.URL.RawQuery)
			}
			page := r.URL.Query().Get("pageNumber")
			_, _ = fmt.Fprintf(w, `{"totalPages":2,"content":[{"uid":"u%s","name":"TM","sourceLang":"en","targetLangs":["fr","de"]}]}`, page)
		},
	})
	got, err := client.ListTranslationMemories(context.Background(), "secret", " main ")
	want := []TranslationMemorySummary{
		{UID: "u0", Name: "TM", SourceLanguage: "en", TargetLanguages: []string{"fr", "de"}},
		{UID: "u1", Name: "TM", SourceLanguage: "en", TargetLanguages: []string{"fr", "de"}},
	}
	if err != nil || !reflect.DeepEqual(got, want) {
		t.Fatalf("memories = %+v, %v", got, err)
	}
}

func TestCreateTranslationMemory(t *testing.T) {
	client := newPhraseTestClient(t, map[string]http.HandlerFunc{
		"POST /v1/transMemories": func(w http.ResponseWriter, r *http.Request) {
			want := map[string]any{"name": "TM", "sourceLang": "en", "targetLangs": []any{"fr"}, "note": "hi"}
			if got := decodePhraseBody(t, r); !reflect.DeepEqual(got, want) {
				t.Errorf("body = %v", got)
			}
			w.WriteHeader(http.StatusCreated)
			_, _ = fmt.Fprint(w, `{"uid":"u","name":"TM"}`)
		},
	})
	in := TranslationMemoryCreateInput{APIToken: "secret", Name: "TM", SourceLanguage: "en", TargetLanguages: []string{"fr"}, Note: "hi"}
	got, err := client.CreateTranslationMemory(context.Background(), in)
	if err != nil || got.UID != "u" {
		t.Fatalf("memory = %+v, %v", got, err)
	}
	for want, change := range map[string]func(*TranslationMemoryCreateInput){
		"name is required":            func(in *TranslationMemoryCreateInput) { in.Name = " " },
		"source language is required": func(in *TranslationMemoryCreateInput) { in.SourceLanguage = "" },
		"at least one target":         func(in *TranslationMemoryCreateInput) { in.TargetLanguages = nil },
	} {
		bad := in
		change(&bad)
		if _, err := client.CreateTranslationMemory(context.Background(), bad); err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("err = %v, want %q", err, want)
		}
	}
}

func TestUploadTranslationMemoryTMX(t *testing.T) {
	path := filepath.Join(t.TempDir(), "my mémoire.tmx")
	if err := os.WriteFile(path, []byte("<tmx/>"), 0o600); err != nil {
		t.Fatal(err)
	}
	reply := `{"asyncRequest":{"id":"77"}}`
	client := newPhraseTestClient(t, map[string]http.HandlerFunc{
		"POST /v2/transMemories/u/import": func(w http.ResponseWriter, r *http.Request) {
			if got, want := r.Header.Get("Content-Disposition"), "attachment; filename*=UTF-8''my%20m%C3%A9moire.tmx"; got != want {
				t.Errorf("Content-Disposition = %q, want %q", got, want)
			}
			if got := r.Header.Get("Content-Type"); got != "application/octet-stream" {
				t.Errorf("Content-Type = %q", got)
			}
			if body, _ := io.ReadAll(r.Body); string(body) != "<tmx/>" {
				t.Errorf("body = %q", body)
			}
			_, _ = fmt.Fprint(w, reply)
		},
	})
	in := TranslationMemoryUploadInput{APIToken: "secret", TranslationMemoryID: "u", FilePath: path}
	id, err := client.UploadTranslationMemoryTMX(context.Background(), in)
	if err != nil || id != "77" {
		t.Fatalf("id = %q, %v", id, err)
	}
	reply = `{}`
	if _, err := client.UploadTranslationMemoryTMX(context.Background(), in); err == nil || !strings.Contains(err.Error(), "no async request id") {
		t.Fatalf("err = %v", err)
	}

	empty := filepath.Join(t.TempDir(), "empty.tmx")
	if err := os.WriteFile(empty, nil, 0o600); err != nil {
		t.Fatal(err)
	}
	for file, want := range map[string]string{"a.csv": "must be a .tmx file", "missing.tmx": "no such file", empty: "is empty"} {
		in.FilePath = file
		if _, err := client.UploadTranslationMemoryTMX(context.Background(), in); err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("file %q: err = %v, want %q", file, err, want)
		}
	}
	in.TranslationMemoryID = ""
	if _, err := client.UploadTranslationMemoryTMX(context.Background(), in); err == nil || !strings.Contains(err.Error(), "translation memory id is required") {
		t.Fatalf("err = %v", err)
	}
}

func TestWaitForTranslationMemoryUpload(t *testing.T) {
	setPollInterval(t)
	replies := []string{`{"asyncResponse":null}`, `{"asyncResponse":{"errorCode":null}}`}
	client := newPhraseTestClient(t, map[string]http.HandlerFunc{
		"GET /v1/async/77": func(w http.ResponseWriter, _ *http.Request) {
			_, _ = fmt.Fprint(w, replies[0])
			if len(replies) > 1 {
				replies = replies[1:]
			}
		},
	})
	if err := client.WaitForTranslationMemoryUpload(context.Background(), "secret", "77"); err != nil {
		t.Fatalf("wait: %v", err)
	}
	replies = []string{`{"asyncResponse":{"errorCode":"BAD_TMX","errorDesc":"broken file"}}`}
	if err := client.WaitForTranslationMemoryUpload(context.Background(), "secret", "77"); err == nil || !strings.Contains(err.Error(), "BAD_TMX broken file") {
		t.Fatalf("err = %v", err)
	}
	replies = []string{`{"asyncResponse":null}`}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Millisecond)
	defer cancel()
	if err := client.WaitForTranslationMemoryUpload(ctx, "secret", "77"); err == nil {
		t.Fatal("expected a timeout error")
	}
}
