package localstore

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/apps/cli/internal/i18n/syncsvc"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage"
	"github.com/hyperlocalise/hyperlocalise/pkg/i18nconfig"
)

func TestJSONStoreReadSnapshotWithoutMetadata(t *testing.T) {
	dir := t.TempDir()
	langDir := filepath.Join(dir, "lang")
	if err := os.MkdirAll(langDir, 0o755); err != nil {
		t.Fatalf("mkdir lang dir: %v", err)
	}
	if err := os.WriteFile(filepath.Join(langDir, "fr.json"), []byte("{\"hello\":\"bonjour\"}\n"), 0o644); err != nil {
		t.Fatalf("write locale file: %v", err)
	}

	store := mustNewStore(t, filepath.Join(dir, "lang", "[locale].json"))
	snap, err := store.ReadSnapshot(context.Background(), syncsvc.LocalReadRequest{Locales: []string{"fr"}})
	if err != nil {
		t.Fatalf("read snapshot: %v", err)
	}
	if got := len(snap.Entries); got != 1 {
		t.Fatalf("expected 1 entry, got %d", got)
	}
	if got := snap.Entries[0].Provenance.Origin; got != storage.OriginUnknown {
		t.Fatalf("expected origin unknown, got %q", got)
	}
}

func TestJSONStoreApplyPullWritesMetadataSidecar(t *testing.T) {
	dir := t.TempDir()
	store := mustNewStore(t, filepath.Join(dir, "lang", "[locale].json"))

	_, err := store.ApplyPull(context.Background(), syncsvc.ApplyPullPlan{
		Creates: []storage.Entry{{
			Key:    "hello",
			Locale: "fr",
			Value:  "bonjour",
			Provenance: storage.EntryProvenance{
				Origin: storage.OriginHuman,
				State:  storage.StateCurated,
			},
		}},
	})
	if err != nil {
		t.Fatalf("apply pull: %v", err)
	}

	metaPath := filepath.Join(dir, "lang", "fr.meta.json")
	content, err := os.ReadFile(metaPath)
	if err != nil {
		t.Fatalf("read metadata sidecar: %v", err)
	}

	var meta map[string]map[string]any
	if err := json.Unmarshal(content, &meta); err != nil {
		t.Fatalf("decode metadata sidecar: %v", err)
	}
	if len(meta) != 1 {
		t.Fatalf("expected 1 metadata entry, got %d", len(meta))
	}
}

func TestJSONStoreBuildPushSnapshotUsesSameReadPath(t *testing.T) {
	dir := t.TempDir()
	langDir := filepath.Join(dir, "lang")
	if err := os.MkdirAll(langDir, 0o755); err != nil {
		t.Fatalf("mkdir lang dir: %v", err)
	}
	if err := os.WriteFile(filepath.Join(langDir, "fr.json"), []byte("{\"hello\":\"bonjour\"}\n"), 0o644); err != nil {
		t.Fatalf("write locale file: %v", err)
	}

	store := mustNewStore(t, filepath.Join(dir, "lang", "[locale].json"))
	snap, err := store.BuildPushSnapshot(context.Background(), syncsvc.LocalReadRequest{Locales: []string{"fr"}})
	if err != nil {
		t.Fatalf("build push snapshot: %v", err)
	}
	if got := len(snap.Entries); got != 1 {
		t.Fatalf("expected 1 entry, got %d", got)
	}
	if got := snap.Entries[0].Value; got != "bonjour" {
		t.Fatalf("unexpected value: %q", got)
	}
}

func TestJSONStoreBuildPushSnapshotFiltersByKeyPrefix(t *testing.T) {
	dir := t.TempDir()
	langDir := filepath.Join(dir, "lang")
	if err := os.MkdirAll(langDir, 0o755); err != nil {
		t.Fatalf("mkdir lang dir: %v", err)
	}
	if err := os.WriteFile(filepath.Join(langDir, "fr.json"), []byte("{\"checkout.submit\":\"bonjour\",\"marketing.hero\":\"salut\"}\n"), 0o644); err != nil {
		t.Fatalf("write locale file: %v", err)
	}

	store := mustNewStore(t, filepath.Join(dir, "lang", "[locale].json"))
	snap, err := store.BuildPushSnapshot(context.Background(), syncsvc.LocalReadRequest{
		Locales:     []string{"fr"},
		KeyPrefixes: []string{"checkout."},
	})
	if err != nil {
		t.Fatalf("build push snapshot: %v", err)
	}
	if got := len(snap.Entries); got != 1 {
		t.Fatalf("expected 1 entry, got %d", got)
	}
	if got := snap.Entries[0].Key; got != "checkout.submit" {
		t.Fatalf("unexpected key: %q", got)
	}
}

func TestJSONStoreLocaleDirTemplateSupportsSourceRoot(t *testing.T) {
	dir := t.TempDir()
	docsDir := filepath.Join(dir, "docs")
	if err := os.MkdirAll(docsDir, 0o755); err != nil {
		t.Fatalf("mkdir docs dir: %v", err)
	}
	if err := os.WriteFile(filepath.Join(docsDir, "index.json"), []byte("{\"hello\":\"Hello\"}\n"), 0o644); err != nil {
		t.Fatalf("write locale file: %v", err)
	}

	store := mustNewStore(t, filepath.Join(dir, "docs", "{{localeDir}}", "index.json"))
	snap, err := store.ReadSnapshot(context.Background(), syncsvc.LocalReadRequest{Locales: []string{"en"}})
	if err != nil {
		t.Fatalf("read snapshot: %v", err)
	}
	if got := len(snap.Entries); got != 1 {
		t.Fatalf("expected 1 entry, got %d", got)
	}
}

func TestJSONStoreLocaleDirTemplateNormalizesSlashes(t *testing.T) {
	dir := t.TempDir()
	frDir := filepath.Join(dir, "docs", "fr")
	if err := os.MkdirAll(frDir, 0o755); err != nil {
		t.Fatalf("mkdir docs/fr dir: %v", err)
	}
	if err := os.WriteFile(filepath.Join(frDir, "index.json"), []byte("{\"hello\":\"bonjour\"}\n"), 0o644); err != nil {
		t.Fatalf("write locale file: %v", err)
	}

	pattern := filepath.ToSlash(filepath.Join(dir, "docs", "{{localeDir}}", "index.json"))
	pattern = strings.Replace(pattern, "/{{localeDir}}/", "/{{localeDir}}//", 1)
	store := mustNewStore(t, pattern)
	snap, err := store.ReadSnapshot(context.Background(), syncsvc.LocalReadRequest{Locales: []string{"fr"}})
	if err != nil {
		t.Fatalf("read snapshot: %v", err)
	}
	if got := len(snap.Entries); got != 1 {
		t.Fatalf("expected 1 entry, got %d", got)
	}
}

func TestEntryMetaIDStable(t *testing.T) {
	got := entryMetaID("hello", "")
	if want := "hello\x1f"; got != want {
		t.Fatalf("unexpected entry meta id: got %q want %q", got, want)
	}
}

func TestJSONStoreReadSnapshotRelativePatternUsesConfigRoot(t *testing.T) {
	configDir := t.TempDir()
	langDir := filepath.Join(configDir, "lang")
	if err := os.MkdirAll(langDir, 0o755); err != nil {
		t.Fatalf("mkdir lang dir: %v", err)
	}
	if err := os.WriteFile(filepath.Join(langDir, "fr.json"), []byte("{\"hello\":\"bonjour\"}\n"), 0o644); err != nil {
		t.Fatalf("write locale file: %v", err)
	}

	t.Chdir(t.TempDir())

	store, err := NewJSONStoreInRoot(&config.I18NConfig{
		Locales: config.LocaleConfig{
			Source:  "en",
			Targets: []string{"fr"},
		},
		Buckets: map[string]config.BucketConfig{
			"json": {
				Files: []config.BucketFileMapping{{
					From: "lang/{{source}}.json",
					To:   "lang/{{target}}.json",
				}},
			},
		},
	}, configDir)
	if err != nil {
		t.Fatalf("new json store: %v", err)
	}

	snap, err := store.ReadSnapshot(context.Background(), syncsvc.LocalReadRequest{Locales: []string{"fr"}})
	if err != nil {
		t.Fatalf("read snapshot: %v", err)
	}
	if got := len(snap.Entries); got != 1 {
		t.Fatalf("expected 1 entry, got %d", got)
	}
	if got := snap.Entries[0].Value; got != "bonjour" {
		t.Fatalf("unexpected value: %q", got)
	}
}

func TestJSONStoreRejectsNonJSONAndGlobMappings(t *testing.T) {
	t.Parallel()
	cfg := func(to string) *config.I18NConfig {
		return &config.I18NConfig{
			Locales: config.LocaleConfig{Source: "en", Targets: []string{"fr"}},
			Buckets: map[string]config.BucketConfig{
				"ui": {Files: []config.BucketFileMapping{{To: to}}},
			},
		}
	}
	if _, err := NewJSONStore(cfg("lang/{{target}}.yaml")); err == nil || !strings.Contains(err.Error(), "flat JSON") {
		t.Fatalf("yaml mapping error = %v", err)
	}
	if _, err := NewJSONStore(cfg("lang/*.json")); err == nil || !strings.Contains(err.Error(), "glob") {
		t.Fatalf("glob mapping error = %v", err)
	}
}

func TestJSONStoreApplyPullRejectsContextualAndDuplicateKeys(t *testing.T) {
	t.Parallel()
	store := mustNewStore(t, filepath.Join(t.TempDir(), "lang", "[locale].json"))
	_, err := store.ApplyPull(context.Background(), syncsvc.ApplyPullPlan{
		Creates: []storage.Entry{
			{Key: "hello", Locale: "fr", Context: "button", Value: "bonjour"},
			{Key: "hello", Locale: "fr", Context: "title", Value: "salut"},
		},
	})
	if err == nil || !strings.Contains(err.Error(), "contextual") {
		t.Fatalf("contextual entries error = %v", err)
	}

	_, err = store.ApplyPull(context.Background(), syncsvc.ApplyPullPlan{
		Creates: []storage.Entry{
			{Key: "hello", Locale: "fr", Value: "bonjour"},
			{Key: "hello", Locale: "fr", Value: "salut"},
		},
	})
	if err == nil || !strings.Contains(err.Error(), "duplicate key") {
		t.Fatalf("duplicate key error = %v", err)
	}
}

func TestJSONStoreApplyPullRejectsUnconfiguredLocale(t *testing.T) {
	store := mustNewStore(t, filepath.Join(t.TempDir(), "lang", "[locale].json"))
	_, err := store.ApplyPull(context.Background(), syncsvc.ApplyPullPlan{
		Creates: []storage.Entry{{
			Key:    "hello",
			Locale: "../../package",
			Value:  "bonjour",
		}},
	})
	if err == nil {
		t.Fatalf("expected unconfigured remote locale to be rejected")
	}
}

func mustNewStore(t *testing.T, pattern string) *JSONStore {
	t.Helper()

	store, err := NewJSONStore(&config.I18NConfig{
		Locales: config.LocaleConfig{
			Source:  "en",
			Targets: []string{"fr"},
		},
		Buckets: map[string]config.BucketConfig{
			"json": {
				Files: []config.BucketFileMapping{{
					From: "lang/en.json",
					To:   pattern,
				}},
			},
		},
		Groups: map[string]config.GroupConfig{
			"default": {
				Targets: []string{"fr"},
				Buckets: []string{"json"},
			},
		},
		LLM: config.LLMConfig{
			Profiles: map[string]config.LLMProfile{
				"default": {
					Provider: "openai",
					Model:    "gpt-4.1-mini",
					Prompt:   "Translate",
				},
			},
		},
	})
	if err != nil {
		t.Fatalf("new json store: %v", err)
	}
	return store
}

func TestJSONStoreRecordSyncedKeepsProvenanceAndLocaleFile(t *testing.T) {
	dir := t.TempDir()
	store := mustNewStore(t, filepath.Join(dir, "lang", "[locale].json"))
	ctx := context.Background()
	localePath := filepath.Join(dir, "lang", "fr.json")
	metaPath := filepath.Join(dir, "lang", "fr.meta.json")
	if err := os.MkdirAll(filepath.Dir(localePath), 0o755); err != nil {
		t.Fatal(err)
	}
	const locale = `{"hello": "bonjour", "bye": "salut"}`
	const meta = `{"hello\u001f": {"provenance": {"origin": "llm", "state": "draft"}}}`
	for path, content := range map[string]string{localePath: locale, metaPath: meta} {
		if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
	}

	req := syncsvc.LocalReadRequest{Locales: []string{"fr"}}
	before, err := store.ReadSnapshot(ctx, req)
	if err != nil {
		t.Fatalf("read: %v", err)
	}
	if err := store.RecordSynced(ctx, before.Entries); err != nil {
		t.Fatalf("record: %v", err)
	}

	after, err := store.ReadSnapshot(ctx, req)
	if err != nil {
		t.Fatalf("read again: %v", err)
	}
	if len(after.Entries) != 2 {
		t.Fatalf("entries = %+v", after.Entries)
	}
	for _, entry := range after.Entries {
		if entry.SyncedHash != syncsvc.SyncedHash(entry.Value) {
			t.Errorf("%s: synced hash = %q", entry.Key, entry.SyncedHash)
		}
		if entry.Key == "hello" && entry.Provenance.Origin != storage.OriginLLM {
			t.Errorf("provenance was lost: %+v", entry.Provenance)
		}
	}
	content, err := os.ReadFile(localePath)
	if err != nil || string(content) != locale {
		t.Fatalf("locale file changed: %s (%v)", content, err)
	}
	sidecar, err := os.ReadFile(metaPath)
	if err != nil || strings.Contains(string(sidecar), "salut") {
		t.Fatalf("unexpected sidecar: %s (%v)", sidecar, err)
	}
}

func TestJSONStoreReadSnapshotGivesSourceTexts(t *testing.T) {
	root := t.TempDir()
	write := func(name, content string) {
		t.Helper()
		if err := os.WriteFile(filepath.Join(root, name), []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	store, err := NewJSONStoreInRoot(&config.I18NConfig{
		Locales: config.LocaleConfig{Source: "en", Targets: []string{"fr"}},
		Buckets: map[string]config.BucketConfig{"app": {Files: []config.BucketFileMapping{{From: "{{source}}.json", To: "{{target}}.json"}}}},
	}, root)
	if err != nil {
		t.Fatalf("new store: %v", err)
	}
	write("fr.json", `{"title": "Panier", "old": "Vieux"}`)
	// The source file is optional for other TMSs, so a nested one is no error.
	for source, want := range map[string]string{
		`{"title": "Cart"}`:            "Cart",
		`{"title": {"short": "Cart"}}`: "",
	} {
		write("en.json", source)
		snapshot, err := store.ReadSnapshot(context.Background(), syncsvc.LocalReadRequest{})
		if err != nil {
			t.Fatalf("read: %v", err)
		}
		for _, entry := range snapshot.Entries {
			if entry.Key == "title" && entry.Source != want || entry.Key == "old" && entry.Source != "" {
				t.Errorf("%s: %s has source %q", source, entry.Key, entry.Source)
			}
		}
	}
}
