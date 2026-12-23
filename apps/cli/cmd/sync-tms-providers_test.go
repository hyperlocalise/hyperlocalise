package cmd

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// startSyncProvider serves routes in place of the provider's fixed API host.
func startSyncProvider(t *testing.T, routes map[string]http.HandlerFunc) {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		handler, ok := routes[r.Method+" "+r.URL.Path]
		if !ok {
			t.Errorf("unexpected %s %s", r.Method, r.URL)
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		handler(w, r)
	}))
	t.Cleanup(server.Close)
	redirectDefaultTransport(t, server)
}

func syncReply(body string) http.HandlerFunc {
	return func(w http.ResponseWriter, _ *http.Request) { _, _ = io.WriteString(w, body) }
}

func writeSyncProject(t *testing.T, adapter, storageConfig, locale string) (configPath, localePath string) {
	t.Helper()
	dir := t.TempDir()
	configPath, localePath = filepath.Join(dir, "i18n.jsonc"), filepath.Join(dir, "lang", "fr.json")
	config := `{
	  "locales": {"source":"en","targets":["fr"]},
	  "buckets": {"json":{"files":[{"from":"lang/{{source}}.json","to":"lang/{{target}}.json"}]}},
	  "groups": {"default":{"targets":["fr"],"buckets":["json"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate"}}},
	  "storage": {"adapter":"` + adapter + `","config":` + storageConfig + `}
	}`
	if err := os.MkdirAll(filepath.Dir(localePath), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(configPath, []byte(config), 0o600); err != nil {
		t.Fatal(err)
	}
	if locale != "" {
		if err := os.WriteFile(localePath, []byte(locale), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	return configPath, localePath
}

func requireSyncedLocale(t *testing.T, path, key, want string) {
	t.Helper()
	content, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read locale: %v", err)
	}
	var values map[string]string
	if err := json.Unmarshal(content, &values); err != nil || values[key] != want {
		t.Fatalf("locale file = %s, %v", content, err)
	}
}

func TestSyncPhraseStrings(t *testing.T) {
	t.Setenv("PHRASE_API_TOKEN", "secret")
	const hello = `{"id":"t1","content":"Bonjour","key":{"id":"k1","name":"hello"},"locale":{"id":"l1","name":"fr"}}`
	translations := "[" + hello + "]"
	routes := map[string]http.HandlerFunc{
		"GET /v2/projects/p/locales": syncReply(`[{"id":"l1","name":"fr","code":"fr"}]`),
		// The local JSON store rejects entries with a context, so the description must not become one.
		"GET /v2/projects/p/keys":                    syncReply(`[{"id":"k1","name":"hello","description":"A greeting"}]`),
		"GET /v2/projects/p/locales/l1/translations": func(w http.ResponseWriter, _ *http.Request) { _, _ = io.WriteString(w, translations) },
		"POST /v2/projects/p/keys":                   syncReply(`{"id":"k2","name":"cart"}`),
		"POST /v2/projects/p/translations": func(w http.ResponseWriter, r *http.Request) {
			body, _ := io.ReadAll(r.Body)
			if string(body) != `{"content":"Panier","key_id":"k2","locale_id":"l1"}` {
				t.Errorf("body = %s", body)
			}
			translations = "[" + hello + `,{"id":"t2","content":"Panier","key":{"id":"k2","name":"cart"}}]`
			_, _ = io.WriteString(w, `{"id":"t2"}`)
		},
	}
	startSyncProvider(t, routes)
	configPath, localePath := writeSyncProject(t, "phrase", `{"projectID":"p"}`, "")
	if out, err := runSyncCobra(t, "sync", "pull", "--config", configPath); err != nil || !strings.Contains(out, "creates=1") {
		t.Fatalf("pull: %v\n%s", err, out)
	}
	requireSyncedLocale(t, localePath, "hello", "Bonjour")

	configPath, _ = writeSyncProject(t, "phrase", `{"projectID":"p"}`, `{"hello":"Bonjour","cart":"Panier"}`)
	if out, err := runSyncCobra(t, "sync", "push", "--config", configPath); err != nil || !strings.Contains(out, "creates=1 updates=0 unchanged=1 conflicts=0 applied=1") {
		t.Fatalf("push: %v\n%s", err, out)
	}
}

func TestSyncSmartling(t *testing.T) {
	t.Setenv("SMARTLING_USER_SECRET", "secret")
	content := `{"hello":"Bonjour"}`
	startSyncProvider(t, map[string]http.HandlerFunc{
		"POST /auth-api/v2/authenticate": syncReply(`{"response":{"code":"SUCCESS","data":{"accessToken":"token","expiresIn":480}}}`),
		"GET /strings-api/v2/projects/p/translations": func(w http.ResponseWriter, r *http.Request) {
			if got := r.URL.Query().Get("fileUri"); got != "app.json" {
				t.Errorf("fileUri = %q", got)
			}
			_, _ = io.WriteString(w, `{"response":{"code":"SUCCESS","data":{"totalCount":1,"items":[{"keys":[{"fileUri":"app.json","key":"hello"}],"parsedStringText":"Hello","translations":[{"translation":"Bonjour"}]}]}}}`)
		},
		"GET /files-api/v2/projects/p/locales/fr/file": func(w http.ResponseWriter, _ *http.Request) { _, _ = io.WriteString(w, content) },
		"POST /files-api/v2/projects/p/locales/fr/file/import": func(w http.ResponseWriter, r *http.Request) {
			file, _, err := r.FormFile("file")
			if err != nil {
				t.Errorf("form file: %v", err)
				return
			}
			defer func() { _ = file.Close() }()
			body, _ := io.ReadAll(file)
			if strings.TrimSpace(string(body)) != `{"cart":"Panier"}` {
				t.Errorf("import = %s", body)
			}
			content = `{"hello":"Bonjour","cart":"Panier"}`
			_, _ = io.WriteString(w, `{"response":{"code":"SUCCESS","data":{"wordCount":1,"stringCount":1,"translationImportErrors":[]}}}`)
		},
	})
	const local = `{"hello":"Bonjour","cart":"Panier"}`
	stringsMode := `{"projectID":"p","userIdentifier":"u","fileURI":"app.json"}`
	configPath, localePath := writeSyncProject(t, "smartling", stringsMode, "")
	if out, err := runSyncCobra(t, "sync", "pull", "--config", configPath); err != nil {
		t.Fatalf("pull: %v\n%s", err, out)
	}
	requireSyncedLocale(t, localePath, "hello", "Bonjour")

	configPath, _ = writeSyncProject(t, "smartling", stringsMode, local)
	if out, err := runSyncCobra(t, "sync", "push", "--config", configPath); err == nil || !strings.Contains(err.Error(), "no API to write single translations") {
		t.Fatalf("strings push: %v\n%s", err, out)
	}

	configPath, _ = writeSyncProject(t, "smartling", `{"projectID":"p","userIdentifier":"u","mode":"files","fileURI":"app.json"}`, local)
	if out, err := runSyncCobra(t, "sync", "push", "--config", configPath); err != nil || !strings.Contains(out, "applied=1") {
		t.Fatalf("files push: %v\n%s", err, out)
	}
}
