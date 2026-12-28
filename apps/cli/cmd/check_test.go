package cmd

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/apps/cli/internal/i18n/runsvc"
	"github.com/hyperlocalise/hyperlocalise/apps/cli/internal/progressui"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/htmltagparity"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
)

func TestCheckCommandPrefixIDAlignsSourceAndTargetKeys(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{
  "src.components.app-header.title": "Dashboard",
  "src.components.app-header.cta": "Create project"
}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte(`{
  "title": "Tableau de bord",
  "cta": "Créer un projet"
}`), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}
	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"check", "--config", configPath, "--prefix-id"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("check command with --prefix-id: %v", err)
	}
	if !strings.Contains(out.String(), "No problems.") {
		t.Fatalf("expected no-findings stylish output, got %q", out.String())
	}
}

func TestCheckCommandResolvesPathsRelativeToConfigDirectory(t *testing.T) {
	repoRoot := t.TempDir()
	projectDir := filepath.Join(repoRoot, "nested-app")
	configPath := filepath.Join(projectDir, "i18n.jsonc")
	sourcePath := filepath.Join(projectDir, "src", "locales", "en", "common.json")
	targetPath := filepath.Join(projectDir, "src", "locales", "fr", "common.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte(`{"hello":"Bonjour"}`), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}
	writeCheckConfigWithMappings(t, configPath, []checkConfigMapping{
		{source: "src/locales/en/common.json", target: "src/locales/fr/common.json"},
	}, []string{"fr"})

	otherCWD := t.TempDir()
	t.Chdir(otherCWD)

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"check", "--config", configPath})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("check command from repo root with nested config: %v", err)
	}
	if !strings.Contains(out.String(), "No problems.") {
		t.Fatalf("expected no-findings stylish output, got %q", out.String())
	}
}

func TestCheckDiffStdinMatchesConfigRelativeSourcePaths(t *testing.T) {
	configPath, _, targetPath := setupNestedConfigLocaleProject(t)
	if err := os.WriteFile(targetPath, []byte("{\n  \"hello\": \"\"\n}\n"), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}

	otherCWD := t.TempDir()
	t.Chdir(otherCWD)

	report := executeCheckJSON(t, configPath, unifiedDiffForPath("src/locales/fr/common.json", `@@ -1,3 +1,3 @@
 {
-  "hello": "Bonjour"
+  "hello": ""
 }
`), "--diff-stdin", "--no-fail", "--check", checkNotLocalized)

	if len(report.Findings) != 1 || report.Findings[0].Key != "hello" {
		t.Fatalf("expected diff-stdin to match config-relative target path, got %+v", report.Findings)
	}
}

func TestCheckCommandWithoutFindingsWritesEmptyListInJSON(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "en.json")
	targetPath := filepath.Join(dir, "fr.json")
	for _, path := range []string{sourcePath, targetPath} {
		if err := os.WriteFile(path, []byte(`{"title":"Menu 1"}`), 0o600); err != nil {
			t.Fatalf("write %s: %v", path, err)
		}
	}
	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"check", "--config", configPath, "--check", checkNotLocalized, "--format", "json"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("check command: %v\noutput=%s", err, out.String())
	}
	if !strings.Contains(out.String(), `"findings": []`) {
		t.Fatalf("expected an empty list of findings, got %s", out.String())
	}
}

func TestCheckCommandWithoutPrefixIDReportsPrefixedSourceMismatch(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"src.components.app-header.title":"Dashboard"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte(`{"title":"Tableau de bord"}`), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}
	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"check", "--config", configPath, "--format", "json", "--no-fail"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("check command without --prefix-id: %v", err)
	}
	var report checkReport
	if err := json.Unmarshal(out.Bytes(), &report); err != nil {
		t.Fatalf("parse json output: %v\noutput=%s", err, out.String())
	}
	assertFindingType(t, report.Findings, checkNotLocalized)
	assertFindingType(t, report.Findings, checkOrphanedKey)
}

func TestCheckCommandPrefixIDDiffStdinStripsSourceKeys(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte("{\n  \"src.components.app-header.title\": \"Dashboard\",\n  \"src.components.app-header.cta\": \"Create project\"\n}\n"), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte("{\n  \"title\": \"\",\n  \"cta\": \"Créer un projet\"\n}\n"), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}
	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	report := executeCheckJSON(t, configPath, unifiedDiffForPath(sourcePath, `@@ -1,4 +1,4 @@
 {
-  "src.components.app-header.title": "Old",
+  "src.components.app-header.title": "Dashboard",
   "src.components.app-header.cta": "Create project"
 }
`), "--diff-stdin", "--no-fail", "--prefix-id")

	if len(report.Findings) != 1 {
		t.Fatalf("expected 1 diff-scoped finding for stripped title key, got %+v", report.Findings)
	}
	if report.Findings[0].Key != "title" || report.Findings[0].Type != checkNotLocalized {
		t.Fatalf("unexpected finding: %+v", report.Findings[0])
	}
}

func TestNormalizeCheckSourceEntriesRejectsPrefixIDCollisions(t *testing.T) {
	entries := map[string]string{
		"src.foo.app-header.button.label": "Save settings",
		"src.bar.app-header.button.label": "Start trial",
	}
	_, _, err := normalizeCheckSourceEntries(entries, packPrefixIndex{}, false)
	if err == nil {
		t.Fatalf("expected prefix-id collision error")
	}
	assertPackPrefixIDCollisionError(t, err, "src.bar.app-header.button.label", "src.foo.app-header.button.label", "button.label")
}

func TestNormalizeCheckSourceEntriesIgnoresPrefixIDCollisions(t *testing.T) {
	entries := map[string]string{
		"src.foo.app-header.button.label": "Save settings",
		"src.bar.app-header.button.label": "Start trial",
	}
	got, packedToSource, err := normalizeCheckSourceEntries(entries, packPrefixIndex{}, true)
	if err != nil {
		t.Fatalf("normalizeCheckSourceEntries: %v", err)
	}
	want := map[string]string{
		"button.label": "Start trial",
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("normalized entries = %#v, want %#v", got, want)
	}
	if packedToSource["button.label"] != "src.bar.app-header.button.label" {
		t.Fatalf("packedToSource = %#v, want first sorted source id kept", packedToSource)
	}
}

func TestNormalizeCheckChangedKeysIgnoresPrefixIDCollisions(t *testing.T) {
	changed := map[string]struct{}{
		"src.foo.app-header.button.label": {},
		"src.bar.app-header.button.label": {},
	}
	got, err := normalizeCheckChangedKeys(changed, packPrefixIndex{}, true)
	if err != nil {
		t.Fatalf("normalizeCheckChangedKeys: %v", err)
	}
	want := map[string]struct{}{
		"button.label": {},
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("normalized changed keys = %#v, want %#v", got, want)
	}
}

func TestCheckCommandPrefixIDRejectsCollisions(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{
  "src.foo.button.label": "Save settings",
  "src.bar.button.label": "Start trial"
}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte(`{"label":"Enregistrer"}`), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}
	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"check", "--config", configPath, "--prefix-id"})

	err := cmd.Execute()
	if err == nil {
		t.Fatalf("expected prefix-id collision error")
	}
	assertPackPrefixIDCollisionError(t, err, "src.bar.button.label", "src.foo.button.label", "label")
}

func TestCheckCommandPrefixIDIgnoresDuplicateID(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{
  "src.foo.button.label": "Save settings",
  "src.bar.button.label": "Start trial"
}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte(`{"label":"Enregistrer"}`), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}
	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"check", "--config", configPath, "--prefix-id", "--ignore-duplicate-id"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("check command with --ignore-duplicate-id: %v", err)
	}
	if !strings.Contains(out.String(), "No problems.") {
		t.Fatalf("expected no-findings stylish output, got %q", out.String())
	}
}

func TestStripCheckPrefixIDMatchesPackFallback(t *testing.T) {
	got := stripCheckPrefixID("button.label", packPrefixIndex{})
	if got != "label" {
		t.Fatalf("stripCheckPrefixID() = %q, want %q", got, "label")
	}
}

func TestStripCheckPrefixIDStripsLastSegmentWithoutHyphenatedPrefix(t *testing.T) {
	got := stripCheckPrefixID("src.components.appheader.title", packPrefixIndex{})
	if got != "title" {
		t.Fatalf("stripCheckPrefixID() = %q, want %q", got, "title")
	}
}

func TestNormalizeCheckChangedKeysRejectsPrefixIDCollisions(t *testing.T) {
	changed := map[string]struct{}{
		"src.foo.app-header.button.label": {},
		"src.bar.app-header.button.label": {},
	}
	_, err := normalizeCheckChangedKeys(changed, packPrefixIndex{}, false)
	if err == nil {
		t.Fatalf("expected prefix-id collision error")
	}
	assertPackPrefixIDCollisionError(t, err, "src.bar.app-header.button.label", "src.foo.app-header.button.label", "button.label")
}

func TestCheckFixPrefixIDUsesOriginalSourceEntryKey(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"src.components.app-header.title":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte(`{"title":""}`), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}
	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	orig := runCheckFixSvc
	t.Cleanup(func() { runCheckFixSvc = orig })
	var captured runsvc.Input
	runCheckFixSvc = func(ctx context.Context, in runsvc.Input) (runsvc.Report, error) {
		captured = in
		return runsvc.Report{}, nil
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"check", "--config", configPath, "--prefix-id", "--fix", "--fix-dry-run", "--no-fail", "--format", "json"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("check --fix --prefix-id --fix-dry-run: %v", err)
	}
	if len(captured.FixTargets) != 1 {
		t.Fatalf("expected 1 fix target, got %+v", captured.FixTargets)
	}
	if captured.FixTargets[0].EntryKey != "src.components.app-header.title" {
		t.Fatalf("expected original source entry key, got %+v", captured.FixTargets[0])
	}
}

func TestCheckCommandNoFindings(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello {name}"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte(`{"hello":"Bonjour {name}"}`), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}

	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"check", "--config", configPath})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("check command without findings: %v", err)
	}
	if !strings.Contains(out.String(), "No problems.") {
		t.Fatalf("expected no-findings stylish output, got %q", out.String())
	}
}

func TestCheckCommandPHPArrayLocaleNoFindings(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "resources", "lang", "en", "messages.php")
	targetPath := filepath.Join(dir, "resources", "lang", "fr", "messages.php")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}
	source := `<?php
return [
    'auth' => ['failed' => 'These credentials do not match our records.'],
    'welcome' => 'Welcome, :name!',
];
`
	target := `<?php
return [
    'auth' => ['failed' => 'Ces identifiants ne correspondent pas a nos dossiers.'],
    'welcome' => 'Bienvenue, :name!',
];
`
	if err := os.WriteFile(sourcePath, []byte(source), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte(target), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}

	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"check", "--config", configPath})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("check command without findings: %v", err)
	}
	if !strings.Contains(out.String(), "No problems.") {
		t.Fatalf("expected no-findings stylish output, got %q", out.String())
	}
}

func TestCheckCommandRecognizesFluentFiles(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en.ftl")
	targetPath := filepath.Join(dir, "dist", "fr.ftl")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte("hello = Hello { $name }\n"), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte("hello = Bonjour { $name }\n"), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}

	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"check", "--config", configPath})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("check command fluent: %v", err)
	}
	if !strings.Contains(out.String(), "No problems.") {
		t.Fatalf("expected no-findings stylish output, got %q", out.String())
	}
}

func TestCheckCommandRecognizesSubtitleFiles(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en.srt")
	targetPath := filepath.Join(dir, "dist", "fr.srt")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte("1\n00:00:00,000 --> 00:00:01,000\nHello\n"), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte("1\n00:00:00,000 --> 00:00:01,000\nBonjour\n"), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}

	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"check", "--config", configPath})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("check command srt: %v", err)
	}
	if !strings.Contains(out.String(), "No problems.") {
		t.Fatalf("expected no-findings stylish output, got %q", out.String())
	}
}

func TestCheckCommandAndroidXMLResourcesNoFindings(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "app", "src", "main", "res", "values", "strings.xml")
	targetPath := filepath.Join(dir, "app", "src", "main", "res", "values-fr", "strings.xml")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}
	source := `<?xml version="1.0" encoding="utf-8"?>
<resources>
  <string name="welcome">Hello %1$s</string>
  <plurals name="item_count">
    <item quantity="one">%d item</item>
    <item quantity="other">%d items</item>
  </plurals>
</resources>
`
	target := `<?xml version="1.0" encoding="utf-8"?>
<resources>
  <string name="welcome">Bonjour %1$s</string>
  <plurals name="item_count">
    <item quantity="one">%d article</item>
    <item quantity="other">%d articles</item>
  </plurals>
</resources>
`
	if err := os.WriteFile(sourcePath, []byte(source), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte(target), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}

	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"check", "--config", configPath, "--format", "json"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("check command android xml: %v", err)
	}

	var report checkReport
	if err := json.Unmarshal(out.Bytes(), &report); err != nil {
		t.Fatalf("parse json output: %v\noutput=%s", err, out.String())
	}
	if report.Summary.Total != 0 {
		t.Fatalf("expected no Android XML findings, got %+v", report)
	}
}

func TestCheckCommandChecksYAMLContent(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.yaml")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.yaml")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte("hello: Hello {name}\nhome:\n  title: Welcome\n"), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte("hello: Bonjour {name}\nhome:\n  title: Accueil\n"), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}

	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"check", "--config", configPath, "--format", "json", "--no-fail"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("check command yaml: %v", err)
	}
	var report checkReport
	if err := json.Unmarshal(out.Bytes(), &report); err != nil {
		t.Fatalf("parse json output: %v\noutput=%s", err, out.String())
	}
	if report.Summary.Total != 0 {
		t.Fatalf("expected no YAML findings, got %+v", report)
	}
}

func TestCheckCommandJSONReportIncludesDefaultFindings(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	frTargetPath := filepath.Join(dir, "dist", "fr", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(frTargetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{
	  "hello": "Hello {name}",
	  "html": "<strong>Hello</strong>",
	  "same": "Keep me",
	  "icu": "{count, plural, one {# file} other {# files}}",
	  "trim": "Needs text"
	}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(frTargetPath, []byte(`{
	  "hello": "Bonjour",
	  "html": "<em>Bonjour</em>",
	  "same": "Keep me",
	  "icu": "{count, select, one {# file}}",
	  "trim": "   ",
	  "extra": "orphan"
	}`), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}

	writeCheckConfig(t, configPath, sourcePath, filepath.Join(dir, "dist", "[locale]", "strings.json"), []string{"fr", "de"})

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"check", "--config", configPath, "--format", "json", "--no-fail"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("check command: %v", err)
	}

	var report checkReport
	if err := json.Unmarshal(out.Bytes(), &report); err != nil {
		t.Fatalf("parse json output: %v\noutput=%s", err, out.String())
	}
	if report.Summary.Total == 0 {
		t.Fatalf("expected findings, got none")
	}
	assertFindingType(t, report.Findings, checkMissingTargetFile)
	assertFindingType(t, report.Findings, checkNotLocalized)
	assertFindingType(t, report.Findings, checkSameAsSource)
	assertFindingType(t, report.Findings, checkOrphanedKey)
	assertFindingType(t, report.Findings, checkPlaceholder)
	assertFindingType(t, report.Findings, checkHTMLTag)
	assertFindingType(t, report.Findings, checkICUShape)
	if report.Summary.ByCheck[checkMissingTargetFile] != 1 {
		t.Fatalf("expected one missing target file finding, got %+v", report.Summary.ByCheck)
	}
	if report.Summary.BySeverity[checkSeverityError] == 0 {
		t.Fatalf("expected error severity counts, got %+v", report.Summary.BySeverity)
	}
	if report.Summary.BySeverity[checkSeverityWarning] == 0 {
		t.Fatalf("expected warning severity counts (e.g. same_as_source), got %+v", report.Summary.BySeverity)
	}
	for _, finding := range report.Findings {
		if finding.Severity == "" {
			t.Fatalf("expected severity on finding: %+v", finding)
		}
		if finding.AnnotationFile == "" || finding.AnnotationLine == 0 {
			t.Fatalf("expected annotation location on finding: %+v", finding)
		}
	}
}

func TestCheckCommandRecognizesINIFiles(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "locales", "en-US", "messages.ini")
	targetPath := filepath.Join(dir, "locales", "fr-FR", "messages.ini")

	for _, path := range []string{sourcePath, targetPath} {
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatalf("create dir for %s: %v", path, err)
		}
	}
	if err := os.WriteFile(sourcePath, []byte("[Home]\nwelcome.message=Hello {0}\n"), 0o600); err != nil {
		t.Fatalf("write source ini: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte("[Home]\nwelcome.message=Bonjour\nextra=Ancien\n"), 0o600); err != nil {
		t.Fatalf("write target ini: %v", err)
	}
	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr-FR"})

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"check", "--config", configPath, "--format", "json", "--no-fail"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("check command: %v", err)
	}
	var report checkReport
	if err := json.Unmarshal(out.Bytes(), &report); err != nil {
		t.Fatalf("parse json output: %v\noutput=%s", err, out.String())
	}
	assertFindingType(t, report.Findings, checkPlaceholder)
	assertFindingType(t, report.Findings, checkOrphanedKey)
}

func TestCheckCommandRecognizesRESWFiles(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "Strings", "en-US", "Resources.resw")
	targetPath := filepath.Join(dir, "Strings", "fr-FR", "Resources.resw")

	for _, path := range []string{sourcePath, targetPath} {
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatalf("create dir for %s: %v", path, err)
		}
	}
	if err := os.WriteFile(sourcePath, []byte(`<?xml version="1.0" encoding="utf-8"?>
<root>
  <data name="welcome.message" xml:space="preserve">
    <value>Hello {0}</value>
  </data>
</root>`), 0o600); err != nil {
		t.Fatalf("write source resw: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte(`<?xml version="1.0" encoding="utf-8"?>
<root>
  <data name="welcome.message" xml:space="preserve">
    <value>Bonjour</value>
  </data>
  <data name="extra" xml:space="preserve">
    <value>Ancien</value>
  </data>
</root>`), 0o600); err != nil {
		t.Fatalf("write target resw: %v", err)
	}
	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr-FR"})

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"check", "--config", configPath, "--format", "json", "--no-fail"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("check command: %v", err)
	}
	var report checkReport
	if err := json.Unmarshal(out.Bytes(), &report); err != nil {
		t.Fatalf("parse json output: %v\noutput=%s", err, out.String())
	}
	assertFindingType(t, report.Findings, checkPlaceholder)
	assertFindingType(t, report.Findings, checkOrphanedKey)
}

func TestCheckCommandRecognizesQtLinguistFiles(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "translations", "app_en.ts")
	targetPath := filepath.Join(dir, "translations", "app_fr.ts")

	for _, path := range []string{sourcePath, targetPath} {
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatalf("create dir for %s: %v", path, err)
		}
	}
	if err := os.WriteFile(sourcePath, []byte(`<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE TS>
<TS version="2.1" language="en_US">
<context>
    <name>MainWindow</name>
    <message>
        <source>Hello %1</source>
        <translation>Hello %1</translation>
    </message>
</context>
</TS>`), 0o600); err != nil {
		t.Fatalf("write source qt ts: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte(`<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE TS>
<TS version="2.1" language="fr_FR">
<context>
    <name>MainWindow</name>
    <message>
        <source>Hello %1</source>
        <translation>Bonjour</translation>
    </message>
    <message>
        <source>Extra</source>
        <translation>Ancien</translation>
    </message>
</context>
</TS>`), 0o600); err != nil {
		t.Fatalf("write target qt ts: %v", err)
	}
	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr-FR"})

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"check", "--config", configPath, "--format", "json", "--no-fail"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("check command: %v", err)
	}
	var report checkReport
	if err := json.Unmarshal(out.Bytes(), &report); err != nil {
		t.Fatalf("parse json output: %v\noutput=%s", err, out.String())
	}
	assertFindingType(t, report.Findings, checkPlaceholder)
	assertFindingType(t, report.Findings, checkOrphanedKey)
}

func TestCheckCommandPropertiesFileRecognized(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "messages.properties")
	targetPath := filepath.Join(dir, "dist", "fr", "messages.properties")

	for _, path := range []string{sourcePath, targetPath} {
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatalf("create dir for %s: %v", path, err)
		}
	}
	if err := os.WriteFile(sourcePath, []byte("welcome.message=Hello {0}\n"), 0o600); err != nil {
		t.Fatalf("write source properties: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte("welcome.message=Bonjour\nextra=Ancien\n"), 0o600); err != nil {
		t.Fatalf("write target properties: %v", err)
	}
	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"check", "--config", configPath, "--format", "json", "--no-fail"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("check command: %v", err)
	}
	var report checkReport
	if err := json.Unmarshal(out.Bytes(), &report); err != nil {
		t.Fatalf("parse json output: %v\noutput=%s", err, out.String())
	}
	assertFindingType(t, report.Findings, checkPlaceholder)
	assertFindingType(t, report.Findings, checkOrphanedKey)
}

func TestCheckCommandEscapedCharMismatch(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{
  "included": "Included",
  "createdJob": "Created job",
  "addToBoard": "Unable to add to Board",
  "ok": "Save"
}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte(`{
  "included": "Inclus\\tgranted",
  "createdJob": "已创建工作\tjob",
  "addToBoard": "Không thể thêm vào Bảng\tl",
  "ok": "Enregistrer"
}`), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}
	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"check", "--config", configPath, "--format", "json", "--no-fail", "--check", checkEscapedChar})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("check command: %v", err)
	}
	var report checkReport
	if err := json.Unmarshal(out.Bytes(), &report); err != nil {
		t.Fatalf("parse json output: %v\noutput=%s", err, out.String())
	}
	if len(report.Findings) != 3 {
		t.Fatalf("expected 3 escaped-char findings, got %+v", report.Findings)
	}
	for _, finding := range report.Findings {
		if finding.Type != checkEscapedChar {
			t.Fatalf("unexpected finding type: %+v", finding)
		}
		if finding.Severity != checkSeverityWarning {
			t.Fatalf("expected warning severity, got %+v", finding)
		}
		if !strings.Contains(finding.Message, `\t`) {
			t.Fatalf("expected \\t in message, got %+v", finding)
		}
	}
}

func TestCollectEntryCheckFindingsEscapedCharMismatch(t *testing.T) {
	findings := collectEntryCheckFindings(
		context.Background(),
		&checkLocationResolver{},
		"ui",
		"fr",
		"source.json",
		"target.json",
		map[string]string{
			"included": "Included",
			"ok":       "Save",
		},
		map[string]string{
			"included": "Inclus\\tgranted",
			"ok":       "Enregistrer",
		},
		map[string]struct{}{
			checkEscapedChar: {},
		},
		checkSelection{},
	)

	if len(findings) != 1 {
		t.Fatalf("expected 1 finding, got %+v", findings)
	}
	if findings[0].Type != checkEscapedChar || findings[0].Severity != checkSeverityWarning {
		t.Fatalf("unexpected finding: %+v", findings[0])
	}
	if findings[0].Key != "included" {
		t.Fatalf("expected included key, got %+v", findings[0])
	}
	if !strings.Contains(findings[0].Message, `\t`) {
		t.Fatalf("expected \\t in message, got %q", findings[0].Message)
	}
}

func TestCollectEntryCheckFindingsDecodedControlChars(t *testing.T) {
	findings := collectEntryCheckFindings(
		context.Background(),
		&checkLocationResolver{},
		"ui",
		"fr",
		"source.json",
		"target.json",
		map[string]string{
			"included": "Included",
		},
		map[string]string{
			"included": "Inclus\u0000granted",
		},
		map[string]struct{}{
			checkEscapedChar: {},
		},
		checkSelection{},
	)

	if len(findings) != 1 {
		t.Fatalf("expected 1 finding, got %+v", findings)
	}
	if findings[0].Type != checkEscapedChar {
		t.Fatalf("unexpected finding: %+v", findings[0])
	}
	if !strings.Contains(findings[0].Message, `\u0000`) {
		t.Fatalf("expected \\u0000 in message, got %q", findings[0].Message)
	}
}

func TestCollectEntryCheckFindingsSkipsRedundantChecksForWhitespaceOnlyNotLocalizedValues(t *testing.T) {
	findings := collectEntryCheckFindings(
		context.Background(),
		&checkLocationResolver{},
		"ui",
		"fr",
		"source.json",
		"target.json",
		map[string]string{"html": "<strong>Hello</strong>"},
		map[string]string{"html": "   "},
		map[string]struct{}{
			checkNotLocalized:   {},
			checkWhitespaceOnly: {},
			checkHTMLTag:        {},
		},
		checkSelection{},
	)

	if len(findings) != 1 {
		t.Fatalf("expected 1 finding, got %+v", findings)
	}
	if findings[0].Type != checkNotLocalized {
		t.Fatalf("expected %q finding, got %+v", checkNotLocalized, findings)
	}
}

func TestCheckCommandJSONOutputFileMatchesStdout(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")
	outputPath := filepath.Join(dir, "report.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte(`{"hello":""}`), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}

	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"check", "--config", configPath, "--format", "json", "--no-fail", "--output-file", outputPath})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("check command json output-file: %v", err)
	}
	content, err := os.ReadFile(outputPath)
	if err != nil {
		t.Fatalf("read output file: %v", err)
	}
	if got, want := string(content), out.String(); got != want {
		t.Fatalf("output file mismatch\n got: %s\nwant: %s", got, want)
	}
	var report checkReport
	if err := json.Unmarshal(content, &report); err != nil {
		t.Fatalf("parse output file json: %v", err)
	}
	assertFindingType(t, report.Findings, checkNotLocalized)
	if len(report.Findings) == 0 {
		t.Fatalf("expected at least one finding in output file report")
	}
	if report.Findings[0].AnnotationLine == 0 || report.Findings[0].AnnotationFile == "" {
		t.Fatalf("expected annotation location in output file report: %+v", report.Findings[0])
	}
}

func TestCheckCommandJSONReportFlagWritesJSONAndStylishStdout(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")
	jsonPath := filepath.Join(dir, "report.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte(`{"hello":""}`), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}

	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"check", "--config", configPath, "--no-fail", "--json-report", jsonPath})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("check command json-report: %v", err)
	}
	stdout := out.String()
	if strings.HasPrefix(strings.TrimSpace(stdout), "{") {
		t.Fatalf("expected stylish stdout, got json: %q", stdout)
	}
	if !strings.Contains(stdout, "not_localized") {
		t.Fatalf("expected not_localized rule id in stylish stdout: %q", stdout)
	}

	data, err := os.ReadFile(jsonPath)
	if err != nil {
		t.Fatalf("read json report: %v", err)
	}
	var report checkReport
	if err := json.Unmarshal(data, &report); err != nil {
		t.Fatalf("parse json report: %v", err)
	}
	assertFindingType(t, report.Findings, checkNotLocalized)
	if len(report.Findings) == 0 {
		t.Fatalf("expected at least one finding in json report")
	}
	if report.Findings[0].AnnotationLine == 0 || report.Findings[0].AnnotationFile == "" {
		t.Fatalf("expected annotation in json report: %+v", report.Findings[0])
	}
}

func TestCheckCommandWritesTextReportAndCanSkipFailure(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")
	reportPath := filepath.Join(dir, "report.txt")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}

	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"check", "--config", configPath, "--format", "text", "--no-fail", "--output-file", reportPath})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("check command with no-fail: %v", err)
	}
	content, err := os.ReadFile(reportPath)
	if err != nil {
		t.Fatalf("read report file: %v", err)
	}
	if got := string(content); !strings.Contains(got, "[same_as_source]") {
		t.Fatalf("expected same_as_source section, got %q", got)
	}
	if !strings.Contains(out.String(), "Summary: total=1") {
		t.Fatalf("expected summary in stdout, got %q", out.String())
	}
}

func TestCheckCommandFailsWithoutNoFailWhenFindingsExist(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}

	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	cmd := newRootCmd("")
	cmd.SetArgs([]string{"check", "--config", configPath})
	err := cmd.Execute()
	if err == nil {
		t.Fatalf("expected findings to fail command")
	}
	if !strings.Contains(err.Error(), errCheckFindings.Error()) {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestCheckCommandQuietOmitsWarningsAndExitsZero(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")
	jsonReportPath := filepath.Join(dir, "report.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}

	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"check", "--config", configPath, "--format", "json", "--quiet", "--json-report", jsonReportPath})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("check --quiet with warnings only: %v", err)
	}
	var report checkReport
	if err := json.Unmarshal(out.Bytes(), &report); err != nil {
		t.Fatalf("parse json: %v\n%s", err, out.String())
	}
	if report.Summary.Total != 0 {
		t.Fatalf("expected no findings in quiet output, got total=%d", report.Summary.Total)
	}
	data, err := os.ReadFile(jsonReportPath)
	if err != nil {
		t.Fatalf("read json report: %v", err)
	}
	if err := json.Unmarshal(data, &report); err != nil {
		t.Fatalf("parse json report file: %v", err)
	}
	if report.Summary.Total != 0 {
		t.Fatalf("expected no findings in --json-report with --quiet, got total=%d", report.Summary.Total)
	}
}

func TestCheckCommandQuietStillFailsOnErrors(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte(`{"hello":""}`), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}

	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(io.Discard)
	cmd.SetArgs([]string{"check", "--config", configPath, "--format", "json", "--quiet"})

	err := cmd.Execute()
	if err == nil {
		t.Fatalf("expected error for not_localized even with --quiet")
	}
	if !errors.Is(err, errCheckFindings) {
		t.Fatalf("unexpected error: %v", err)
	}
	var report checkReport
	if err := json.Unmarshal(out.Bytes(), &report); err != nil {
		t.Fatalf("parse json: %v", err)
	}
	if report.Summary.Total == 0 {
		t.Fatalf("expected error findings in output, got none")
	}
	assertFindingType(t, report.Findings, checkNotLocalized)
}

func TestCheckCommandFiltersByBucketAndLocale(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	uiSourcePath := filepath.Join(dir, "content", "en", "ui.json")
	docsSourcePath := filepath.Join(dir, "content", "en", "docs.json")
	uiFrTargetPath := filepath.Join(dir, "dist", "fr", "ui.json")
	uiDeTargetPath := filepath.Join(dir, "dist", "de", "ui.json")
	docsFrTargetPath := filepath.Join(dir, "dist", "fr", "docs.json")
	docsDeTargetPath := filepath.Join(dir, "dist", "de", "docs.json")

	for _, path := range []string{uiSourcePath, docsSourcePath, uiFrTargetPath, uiDeTargetPath, docsFrTargetPath, docsDeTargetPath} {
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatalf("create dir for %s: %v", path, err)
		}
	}
	if err := os.WriteFile(uiSourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write ui source: %v", err)
	}
	if err := os.WriteFile(docsSourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write docs source: %v", err)
	}
	if err := os.WriteFile(uiDeTargetPath, []byte(`{"hello":"Hallo"}`), 0o600); err != nil {
		t.Fatalf("write ui de target: %v", err)
	}
	if err := os.WriteFile(docsFrTargetPath, []byte(`{"hello":"Bonjour"}`), 0o600); err != nil {
		t.Fatalf("write docs fr target: %v", err)
	}
	if err := os.WriteFile(docsDeTargetPath, []byte(`{"hello":"Hallo"}`), 0o600); err != nil {
		t.Fatalf("write docs de target: %v", err)
	}

	content := `{
	  "locales": {"source":"en","targets":["fr","de"]},
	  "buckets": {
	    "ui":{"files":[{"from":"` + filepath.ToSlash(uiSourcePath) + `","to":"` + filepath.ToSlash(filepath.Join(dir, "dist", "[locale]", "ui.json")) + `"}]},
	    "docs":{"files":[{"from":"` + filepath.ToSlash(docsSourcePath) + `","to":"` + filepath.ToSlash(filepath.Join(dir, "dist", "[locale]", "docs.json")) + `"}]}
	  },
	  "groups": {"default":{"targets":["fr","de"],"buckets":["ui","docs"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"check", "--config", configPath, "--bucket", "ui", "--locale", "fr", "--check", checkMissingTargetFile, "--format", "json", "--no-fail"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("check command with filters: %v", err)
	}
	var report checkReport
	if err := json.Unmarshal(out.Bytes(), &report); err != nil {
		t.Fatalf("parse filtered json output: %v", err)
	}
	if report.Summary.Total != 1 {
		t.Fatalf("expected one finding, got %+v", report)
	}
	finding := report.Findings[0]
	if finding.Bucket != "ui" || finding.Locale != "fr" || finding.Type != checkMissingTargetFile {
		t.Fatalf("unexpected finding: %+v", finding)
	}
	if finding.AnnotationFile == "" || finding.AnnotationLine == 0 {
		t.Fatalf("expected annotation location: %+v", finding)
	}
}

func TestCheckCommandFiltersByFileAndKey(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	oneSourcePath := filepath.Join(dir, "content", "en", "one.json")
	twoSourcePath := filepath.Join(dir, "content", "en", "two.json")
	oneTargetPath := filepath.Join(dir, "dist", "fr", "one.json")
	twoTargetPath := filepath.Join(dir, "dist", "fr", "two.json")

	for _, path := range []string{oneSourcePath, twoSourcePath, oneTargetPath, twoTargetPath} {
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatalf("create dir for %s: %v", path, err)
		}
	}
	if err := os.WriteFile(oneSourcePath, []byte(`{"hello":"Hello","cta":"Submit"}`), 0o600); err != nil {
		t.Fatalf("write first source: %v", err)
	}
	if err := os.WriteFile(twoSourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write second source: %v", err)
	}
	if err := os.WriteFile(oneTargetPath, []byte(`{"hello":"Bonjour","cta":""}`), 0o600); err != nil {
		t.Fatalf("write first target: %v", err)
	}
	if err := os.WriteFile(twoTargetPath, []byte(`{"hello":""}`), 0o600); err != nil {
		t.Fatalf("write second target: %v", err)
	}

	content := `{
	  "locales": {"source":"en","targets":["fr"]},
	  "buckets": {
	    "ui":{"files":[{"from":"` + filepath.ToSlash(oneSourcePath) + `","to":"` + filepath.ToSlash(filepath.Join(dir, "dist", "[locale]", "one.json")) + `"}]},
	    "docs":{"files":[{"from":"` + filepath.ToSlash(twoSourcePath) + `","to":"` + filepath.ToSlash(filepath.Join(dir, "dist", "[locale]", "two.json")) + `"}]}
	  },
	  "groups": {"default":{"targets":["fr"],"buckets":["ui","docs"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"check", "--config", configPath, "--file", oneSourcePath, "--key", "cta", "--check", checkNotLocalized, "--format", "json", "--no-fail"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("check command with --file and --key filters: %v", err)
	}
	var report checkReport
	if err := json.Unmarshal(out.Bytes(), &report); err != nil {
		t.Fatalf("parse filtered json output: %v", err)
	}
	if report.Summary.Total != 1 {
		t.Fatalf("expected one finding, got %+v", report)
	}
	finding := report.Findings[0]
	if finding.SourceFile != oneSourcePath || finding.Key != "cta" || finding.Type != checkNotLocalized {
		t.Fatalf("unexpected finding with file/key filters: %+v", finding)
	}
}

func TestCheckCommandFiltersByRelativeFilePath(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "one.json")
	targetPath := filepath.Join(dir, "dist", "fr", "one.json")

	for _, path := range []string{sourcePath, targetPath} {
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatalf("create dir for %s: %v", path, err)
		}
	}
	if err := os.WriteFile(sourcePath, []byte(`{"cta":"Submit"}`), 0o600); err != nil {
		t.Fatalf("write source: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte(`{"cta":""}`), 0o600); err != nil {
		t.Fatalf("write target: %v", err)
	}

	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	wd, err := os.Getwd()
	if err != nil {
		t.Fatalf("get working directory: %v", err)
	}
	relSourcePath, err := filepath.Rel(wd, sourcePath)
	if err != nil {
		t.Fatalf("build relative source path: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"check", "--config", configPath, "--file", relSourcePath, "--key", "cta", "--check", checkNotLocalized, "--format", "json", "--no-fail"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("check command with relative --file path: %v", err)
	}
	var report checkReport
	if err := json.Unmarshal(out.Bytes(), &report); err != nil {
		t.Fatalf("parse filtered json output: %v", err)
	}
	if report.Summary.Total != 1 {
		t.Fatalf("expected one finding, got %+v", report)
	}
}

func TestCheckCommandChecksMDXContent(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "page.mdx")
	targetPath := filepath.Join(dir, "dist", "fr", "page.mdx")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`# Welcome

Hello {name}
`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte(`# Welcome

Bonjour
`), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}

	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"check", "--config", configPath, "--format", "json", "--no-fail"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("check command mdx: %v", err)
	}

	var report checkReport
	if err := json.Unmarshal(out.Bytes(), &report); err != nil {
		t.Fatalf("parse mdx json output: %v\noutput=%s", err, out.String())
	}
	assertFindingType(t, report.Findings, checkSameAsSource)

	hasMDXFinding := false
	for _, finding := range report.Findings {
		if finding.SourceFile == sourcePath && finding.TargetFile == targetPath {
			hasMDXFinding = true
			break
		}
	}
	if !hasMDXFinding {
		t.Fatalf("expected mdx findings for source=%q target=%q, got %+v", sourcePath, targetPath, report.Findings)
	}
	for _, finding := range report.Findings {
		if finding.AnnotationFile == "" || finding.AnnotationLine == 0 {
			t.Fatalf("expected mdx annotation location: %+v", finding)
		}
	}
}

func TestCheckCommandChecksJSTSLocaleModuleContent(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "messages.ts")
	targetPath := filepath.Join(dir, "dist", "fr", "messages.ts")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`export default {
  title: "Welcome",
  cta: "Checkout",
};
`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte(`export default {
  title: "Welcome",
  cta: "",
};
`), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}

	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"check", "--config", configPath, "--format", "json", "--no-fail"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("check command js/ts: %v", err)
	}

	var report checkReport
	if err := json.Unmarshal(out.Bytes(), &report); err != nil {
		t.Fatalf("parse js/ts json output: %v\noutput=%s", err, out.String())
	}
	assertFindingType(t, report.Findings, checkSameAsSource)
	assertFindingType(t, report.Findings, checkNotLocalized)

	got := map[string]checkFinding{}
	for _, finding := range report.Findings {
		if filepath.ToSlash(finding.SourceFile) == filepath.ToSlash(sourcePath) && filepath.ToSlash(finding.TargetFile) == filepath.ToSlash(targetPath) {
			got[finding.Key] = finding
		}
	}
	if got["title"].Type != checkSameAsSource || got["cta"].Type != checkNotLocalized {
		t.Fatalf("expected JS/TS findings for title and cta, got %+v", report.Findings)
	}
}

func TestCheckCommandChecksGenericXMLContent(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "messages.xml")
	targetPath := filepath.Join(dir, "dist", "fr", "messages.xml")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}
	source := `<locale><section id="home"><string name="title">Welcome back, {name}</string></section></locale>`
	target := `<locale><section id="home"><string name="title">Bienvenue</string></section></locale>`
	if err := os.WriteFile(sourcePath, []byte(source), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte(target), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}
	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"check", "--config", configPath, "--format", "json", "--no-fail"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("check command xml: %v", err)
	}
	var report checkReport
	if err := json.Unmarshal(out.Bytes(), &report); err != nil {
		t.Fatalf("parse xml check json output: %v\noutput=%s", err, out.String())
	}
	assertFindingType(t, report.Findings, checkPlaceholder)
	foundXMLFinding := false
	for _, finding := range report.Findings {
		if filepath.Clean(finding.SourceFile) == filepath.Clean(sourcePath) && filepath.Clean(finding.TargetFile) == filepath.Clean(targetPath) && finding.Key == "home.title" {
			foundXMLFinding = true
			break
		}
	}
	if !foundXMLFinding {
		t.Fatalf("expected xml placeholder finding for home.title, got %+v", report.Findings)
	}
}

func TestCheckCommandMDXSkipsICUParityAndUsesASTParity(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "page.mdx")
	targetPath := filepath.Join(dir, "dist", "fr", "page.mdx")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}

	t.Run("same markdown ast does not emit markdown_ast findings", func(t *testing.T) {
		if err := os.WriteFile(sourcePath, []byte(`# Welcome

Hello {name}
`), 0o600); err != nil {
			t.Fatalf("write source file: %v", err)
		}
		if err := os.WriteFile(targetPath, []byte(`# Bienvenue

Bonjour
`), 0o600); err != nil {
			t.Fatalf("write target file: %v", err)
		}
		writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

		cmd := newRootCmd("")
		out := bytes.NewBuffer(nil)
		cmd.SetOut(out)
		cmd.SetErr(out)
		cmd.SetArgs([]string{"check", "--config", configPath, "--check", checkMarkdownAST, "--format", "json", "--no-fail"})

		if err := cmd.Execute(); err != nil {
			t.Fatalf("check command mdx same ast: %v", err)
		}
		var report checkReport
		if err := json.Unmarshal(out.Bytes(), &report); err != nil {
			t.Fatalf("parse json output: %v\noutput=%s", err, out.String())
		}
		if len(report.Findings) != 0 {
			t.Fatalf("expected no markdown_ast findings for mdx ast match, got %+v", report.Findings)
		}
	})

	t.Run("ast drift emits markdown_ast_mismatch finding with annotation", func(t *testing.T) {
		if err := os.WriteFile(sourcePath, []byte(`# Welcome

Hello world.
`), 0o600); err != nil {
			t.Fatalf("write source file: %v", err)
		}
		if err := os.WriteFile(targetPath, []byte(`Bonjour monde.
`), 0o600); err != nil {
			t.Fatalf("write target file: %v", err)
		}
		writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

		cmd := newRootCmd("")
		out := bytes.NewBuffer(nil)
		cmd.SetOut(out)
		cmd.SetErr(out)
		cmd.SetArgs([]string{"check", "--config", configPath, "--check", checkMarkdownAST, "--format", "json", "--no-fail"})

		if err := cmd.Execute(); err != nil {
			t.Fatalf("check command mdx ast drift: %v", err)
		}
		var report checkReport
		if err := json.Unmarshal(out.Bytes(), &report); err != nil {
			t.Fatalf("parse json output: %v\noutput=%s", err, out.String())
		}
		if len(report.Findings) == 0 {
			t.Fatalf("expected ast parity finding")
		}
		if report.Findings[0].Type != checkMarkdownAST || !strings.Contains(report.Findings[0].Message, "markdown AST parity mismatch") {
			t.Fatalf("unexpected finding: %+v", report.Findings[0])
		}
		if report.Findings[0].AnnotationFile == "" || report.Findings[0].AnnotationLine == 0 {
			t.Fatalf("expected annotation on ast parity finding: %+v", report.Findings[0])
		}
	})

	t.Run("placeholder plus markdown_ast does not emit per-entry icu invariants for mdx", func(t *testing.T) {
		if err := os.WriteFile(sourcePath, []byte(`# Welcome

Hello {name}
`), 0o600); err != nil {
			t.Fatalf("write source file: %v", err)
		}
		if err := os.WriteFile(targetPath, []byte(`# Bienvenue

Bonjour
`), 0o600); err != nil {
			t.Fatalf("write target file: %v", err)
		}
		writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

		cmd := newRootCmd("")
		out := bytes.NewBuffer(nil)
		cmd.SetOut(out)
		cmd.SetErr(out)
		cmd.SetArgs([]string{"check", "--config", configPath, "--check", checkPlaceholder, "--check", checkMarkdownAST, "--format", "json", "--no-fail"})

		if err := cmd.Execute(); err != nil {
			t.Fatalf("check command mdx with placeholder+markdown_ast: %v", err)
		}
		var report checkReport
		if err := json.Unmarshal(out.Bytes(), &report); err != nil {
			t.Fatalf("parse json output: %v\noutput=%s", err, out.String())
		}
		for _, finding := range report.Findings {
			if finding.Type == checkICUShape && strings.Contains(finding.Message, "ICU parity mismatch") {
				t.Fatalf("unexpected mdx ICU parity finding: %+v", finding)
			}
		}
	})
}

func TestCheckCommandUnreachablePluralAndLocaleSpecificCategories(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "messages", "en.json")
	targetPath := filepath.Join(dir, "messages", "ja.json")
	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"count":"{count, plural, one {# file} other {# files}}"}`), 0o600); err != nil {
		t.Fatalf("write source: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte(`{"count":"{count, plural, one {# 件} other {# 件}}"}`), 0o600); err != nil {
		t.Fatalf("write target: %v", err)
	}
	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"ja"})

	report := executeCheckJSON(t, configPath, "", "--no-fail")
	assertFindingType(t, report.Findings, checkUnreachablePlural)
	for _, finding := range report.Findings {
		if finding.Type == checkUnreachablePlural && finding.Severity != checkSeverityWarning {
			t.Fatalf("unreachable plural should be a warning: %+v", finding)
		}
		if finding.Type == checkICUShape {
			t.Fatalf("did not expect icu_shape_mismatch for ja one/other: %+v", finding)
		}
	}

	if err := os.WriteFile(targetPath, []byte(`{"count":"{count, plural, other {# 件}}"}`), 0o600); err != nil {
		t.Fatalf("write other-only target: %v", err)
	}
	report = executeCheckJSON(t, configPath, "", "--no-fail")
	for _, finding := range report.Findings {
		if finding.Type == checkUnreachablePlural || finding.Type == checkICUShape {
			t.Fatalf("other-only ja should pass: %+v", finding)
		}
	}
}

func TestResolveEnabledChecks(t *testing.T) {
	t.Run("includes override excludes", func(t *testing.T) {
		stderr := os.Stderr
		r, w, err := os.Pipe()
		if err != nil {
			t.Fatalf("os.Pipe: %v", err)
		}
		os.Stderr = w
		defer func() {
			os.Stderr = stderr
		}()

		got, err := resolveEnabledChecks([]string{checkOrphanedKey, checkMissingTargetFile}, []string{checkOrphanedKey})
		if err != nil {
			t.Fatalf("resolveEnabledChecks: %v", err)
		}
		if err := w.Close(); err != nil {
			t.Fatalf("close stderr writer: %v", err)
		}
		warning, err := io.ReadAll(r)
		if err != nil {
			t.Fatalf("read warning: %v", err)
		}
		want := []string{checkOrphanedKey, checkMissingTargetFile}
		if !reflect.DeepEqual(got, want) {
			t.Fatalf("resolveEnabledChecks() = %v, want %v", got, want)
		}
		if !strings.Contains(string(warning), "--exclude-check is ignored when --check is provided") {
			t.Fatalf("expected warning, got %q", string(warning))
		}
	})

	t.Run("exclude removes defaults", func(t *testing.T) {
		got, err := resolveEnabledChecks(nil, []string{checkHTMLTag, checkICUShape})
		if err != nil {
			t.Fatalf("resolveEnabledChecks: %v", err)
		}
		if slices.Contains(got, checkHTMLTag) || slices.Contains(got, checkICUShape) {
			t.Fatalf("excluded checks still enabled: %v", got)
		}
	})

	t.Run("unknown include errors", func(t *testing.T) {
		_, err := resolveEnabledChecks([]string{"unknown"}, nil)
		if err == nil || !strings.Contains(err.Error(), `unknown check "unknown"`) {
			t.Fatalf("unexpected error: %v", err)
		}
	})

	t.Run("unknown exclude errors", func(t *testing.T) {
		_, err := resolveEnabledChecks(nil, []string{"unknown"})
		if err == nil || !strings.Contains(err.Error(), `unknown exclude-check "unknown"`) {
			t.Fatalf("unexpected error: %v", err)
		}
	})

	t.Run("all excluded errors", func(t *testing.T) {
		_, err := resolveEnabledChecks(nil, slices.Clone(allCheckTypes))
		if err == nil || !strings.Contains(err.Error(), "no checks enabled") {
			t.Fatalf("unexpected error: %v", err)
		}
	})
}

func TestReadCheckTargetEntries(t *testing.T) {
	parser := translationfileparser.NewDefaultStrategy()
	dir := t.TempDir()
	sourcePath := filepath.Join(dir, "source.json")
	missingTargetPath := filepath.Join(dir, "missing.json")
	invalidTargetPath := filepath.Join(dir, "invalid.json")

	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(invalidTargetPath, []byte(`{"hello":`), 0o600); err != nil {
		t.Fatalf("write invalid target file: %v", err)
	}

	t.Run("missing target returns false without error", func(t *testing.T) {
		entries, exists, err := readCheckTargetEntries(parser, newCheckFileCache(), sourcePath, missingTargetPath, "fr")
		if err != nil {
			t.Fatalf("readCheckTargetEntries: %v", err)
		}
		if exists {
			t.Fatalf("expected target to be missing")
		}
		if entries != nil {
			t.Fatalf("expected nil entries for missing target, got %+v", entries)
		}
	})

	t.Run("parse error is returned", func(t *testing.T) {
		_, _, err := readCheckTargetEntries(parser, newCheckFileCache(), sourcePath, invalidTargetPath, "fr")
		if err == nil {
			t.Fatalf("expected parse error")
		}
	})
}

func TestCheckHelperFunctions(t *testing.T) {
	t.Run("hasCheck", func(t *testing.T) {
		checks := map[string]struct{}{checkICUShape: {}}
		if !hasCheck(checks, checkICUShape) {
			t.Fatalf("expected hasCheck true")
		}
		if hasCheck(checks, checkPlaceholder) {
			t.Fatalf("expected hasCheck false")
		}
	})

	t.Run("severityForCheck", func(t *testing.T) {
		if got := severityForCheck(checkSameAsSource); got != checkSeverityWarning {
			t.Fatalf("same_as_source severity: %q", got)
		}
		if got := severityForCheck(checkEscapedChar); got != checkSeverityWarning {
			t.Fatalf("escaped_char_mismatch severity: %q", got)
		}
		if got := severityForCheck(checkNotLocalized); got != checkSeverityError {
			t.Fatalf("not_localized severity: %q", got)
		}
	})

	t.Run("validateCheckInvariant", func(t *testing.T) {
		candidate := storage.Entry{Value: "Hello"}
		baseline := storage.Entry{Value: "Hello {name}"}
		diags := validateCheckInvariant(candidate, baseline)
		if len(diags) == 0 || !strings.Contains(diags[0], "placeholder parity mismatch") {
			t.Fatalf("expected placeholder mismatch, got %v", diags)
		}

		candidate = storage.Entry{Value: "{count, plural, one {# file} other {# files}"}
		baseline = storage.Entry{Value: "Hello"}
		diags = validateCheckInvariant(candidate, baseline)
		if len(diags) == 0 || !strings.Contains(diags[0], "invalid ICU/braces structure") {
			t.Fatalf("expected invalid ICU diagnostic, got %v", diags)
		}
	})

	t.Run("missing or empty target helpers", func(t *testing.T) {
		cases := []struct {
			name       string
			source     string
			target     string
			hasTarget  bool
			want       bool
			wantReason string
		}{
			{name: "missing key", source: "Hello", hasTarget: false, want: true, wantReason: "target key is missing"},
			{name: "empty value", source: "Hello", target: "", hasTarget: true, want: true, wantReason: "target value is empty"},
		}
		negativeCases := []struct {
			name      string
			source    string
			target    string
			hasTarget bool
		}{
			{name: "localized", source: "Hello", target: "Bonjour", hasTarget: true},
		}
		for _, tt := range cases {
			t.Run(tt.name, func(t *testing.T) {
				if got := isMissingOrEmptyTarget(tt.source, tt.target, tt.hasTarget); got != tt.want {
					t.Fatalf("isMissingOrEmptyTarget() = %v, want %v", got, tt.want)
				}
				if got := describeNotLocalized(tt.source, tt.target, tt.hasTarget); got != tt.wantReason {
					t.Fatalf("describeNotLocalized() = %q, want %q", got, tt.wantReason)
				}
			})
		}
		for _, tt := range negativeCases {
			t.Run(tt.name, func(t *testing.T) {
				if isMissingOrEmptyTarget(tt.source, tt.target, tt.hasTarget) {
					t.Fatalf("expected false for %s", tt.name)
				}
			})
		}
	})

	t.Run("same as source helpers", func(t *testing.T) {
		cases := []struct {
			name      string
			source    string
			target    string
			hasTarget bool
			want      bool
		}{
			{name: "missing key", source: "Hello", hasTarget: false, want: false},
			{name: "empty value", source: "Hello", target: "", hasTarget: true, want: false},
			{name: "source match", source: "Hello", target: "Hello", hasTarget: true, want: true},
			{name: "trim match", source: " Hello ", target: "Hello", hasTarget: true, want: true},
			{name: "localized", source: "Hello", target: "Bonjour", hasTarget: true, want: false},
			{name: "empty source no match", source: "", target: "", hasTarget: true, want: false},
		}
		for _, tt := range cases {
			t.Run(tt.name, func(t *testing.T) {
				if got := isSameAsSourceText(tt.source, tt.target, tt.hasTarget); got != tt.want {
					t.Fatalf("isSameAsSourceText() = %v, want %v", got, tt.want)
				}
			})
		}
		if got := describeSameAsSource(); got != "target value matches source" {
			t.Fatalf("describeSameAsSource() = %q", got)
		}
	})

	t.Run("normalize html tags", func(t *testing.T) {
		got := htmltagparity.NormalizedTagNames([]string{"<Strong class=\"x\">", "</Strong>", "<Badge text=\"x\" />"})
		want := []string{"strong", "/strong", "badge"}
		if !reflect.DeepEqual(got, want) {
			t.Fatalf("NormalizedTagNames() = %v, want %v", got, want)
		}
	})
}

func TestSortAndRenderCheckReportHelpers(t *testing.T) {
	findings := []checkFinding{
		{Type: checkWhitespaceOnly, Severity: checkSeverityWarning, Bucket: "b", Locale: "fr", SourceFile: "z", TargetFile: "z", Key: "b", AnnotationFile: "z", AnnotationLine: 3},
		{Type: checkSameAsSource, Severity: checkSeverityWarning, Bucket: "a", Locale: "de", SourceFile: "a", TargetFile: "a", Key: "same", AnnotationFile: "a", AnnotationLine: 4},
		{Type: checkNotLocalized, Severity: checkSeverityError, Bucket: "a", Locale: "de", SourceFile: "a", TargetFile: "a", Key: "a", AnnotationFile: "a", AnnotationLine: 2},
		{Type: checkNotLocalized, Severity: checkSeverityError, Bucket: "a", Locale: "de", SourceFile: "a", TargetFile: "a", Key: "0", AnnotationFile: "a", AnnotationLine: 1},
	}
	sortCheckFindings(findings)
	if findings[0].Type != checkNotLocalized || findings[0].Key != "0" {
		t.Fatalf("unexpected sort order: %+v", findings)
	}

	report := checkReport{Checks: []string{checkNotLocalized, checkSameAsSource, checkWhitespaceOnly}, Findings: findings, Summary: summarizeCheckFindings(findings)}
	textPayload, err := renderCheckReport(report, "text")
	if err != nil {
		t.Fatalf("renderCheckReport(text): %v", err)
	}
	if !strings.Contains(string(textPayload), "[not_localized]") || !strings.Contains(string(textPayload), "[same_as_source]") || !strings.Contains(string(textPayload), "By severity:") {
		t.Fatalf("unexpected text payload: %q", string(textPayload))
	}

	jsonPayload, err := renderCheckReport(report, "json")
	if err != nil {
		t.Fatalf("renderCheckReport(json): %v", err)
	}
	var decoded checkReport
	if err := json.Unmarshal(jsonPayload, &decoded); err != nil {
		t.Fatalf("json payload should decode: %v", err)
	}

	stylishPayload, err := renderCheckReport(report, "stylish")
	if err != nil {
		t.Fatalf("renderCheckReport(stylish): %v", err)
	}
	stylishStr := string(stylishPayload)
	if !strings.Contains(stylishStr, "not_localized") || !strings.Contains(stylishStr, "same_as_source") || !strings.Contains(stylishStr, "✖") {
		t.Fatalf("unexpected stylish payload: %q", stylishStr)
	}

	if _, err := renderCheckReport(report, "yaml"); err == nil || !strings.Contains(err.Error(), "unsupported output format") {
		t.Fatalf("expected unsupported format error, got %v", err)
	}
}

func TestWriteCheckTextAndSummaryMapErrors(t *testing.T) {
	writer := failingWriter{}
	report := checkReport{Checks: []string{checkNotLocalized}, Summary: checkSummary{}}
	if err := writeCheckText(writer, report); err == nil {
		t.Fatalf("expected writeCheckText error")
	}
	if err := writeCheckSummaryMap(writer, "By check", map[string]int{"a": 1}); err == nil {
		t.Fatalf("expected writeCheckSummaryMap error")
	}
}

func TestCheckCommandDiffStdinScopesChangedSourceKeyOnly(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte("{\n  \"hello\": \"Hello {name}\",\n  \"html\": \"<strong>Hello</strong>\"\n}\n"), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte("{\n  \"hello\": \"\",\n  \"html\": \"<em>Bonjour</em>\"\n}\n"), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}
	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	report := executeCheckJSON(t, configPath, unifiedDiffForPath(sourcePath, `@@ -1,4 +1,4 @@
 {
-  "hello": "Hi {name}",
+  "hello": "Hello {name}",
   "html": "<strong>Hello</strong>"
 }
`), "--diff-stdin", "--no-fail")

	if len(report.Findings) != 2 {
		t.Fatalf("expected 2 diff-scoped findings for the changed key, got %+v", report.Findings)
	}
	for _, finding := range report.Findings {
		if finding.Key != "hello" {
			t.Fatalf("expected only changed key findings, got %+v", report.Findings)
		}
		if finding.Type == checkHTMLTag {
			t.Fatalf("expected unchanged html key to stay out of scope, got %+v", report.Findings)
		}
	}
}

func TestCheckCommandDiffStdinTargetFileMapsBackToSourceKey(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte("{\n  \"hello\": \"Hello\",\n  \"bye\": \"Bye\"\n}\n"), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte("{\n  \"hello\": \"\",\n  \"bye\": \"Au revoir\"\n}\n"), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}
	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	report := executeCheckJSON(t, configPath, unifiedDiffForPath(targetPath, `@@ -1,4 +1,4 @@
 {
-  "hello": "Bonjour",
+  "hello": "",
   "bye": "Au revoir"
 }
`), "--diff-stdin", "--no-fail")

	if len(report.Findings) != 1 {
		t.Fatalf("expected 1 finding, got %+v", report.Findings)
	}
	finding := report.Findings[0]
	if finding.SourceFile != sourcePath || finding.TargetFile != targetPath || finding.Key != "hello" {
		t.Fatalf("unexpected source/target mapping: %+v", finding)
	}
}

func TestCheckCommandDiffStdinScopesKeysPerFile(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourceOne := filepath.Join(dir, "content", "en", "one.json")
	targetOne := filepath.Join(dir, "dist", "fr", "one.json")
	sourceTwo := filepath.Join(dir, "content", "en", "two.json")
	targetTwo := filepath.Join(dir, "dist", "fr", "two.json")

	for _, path := range []string{sourceOne, targetOne, sourceTwo, targetTwo} {
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatalf("create dir for %s: %v", path, err)
		}
	}
	if err := os.WriteFile(sourceOne, []byte("{\n  \"hello\": \"Hello\",\n  \"unused\": \"Still ok\"\n}\n"), 0o600); err != nil {
		t.Fatalf("write source one: %v", err)
	}
	if err := os.WriteFile(targetOne, []byte("{\n  \"hello\": \"\",\n  \"unused\": \"\"\n}\n"), 0o600); err != nil {
		t.Fatalf("write target one: %v", err)
	}
	if err := os.WriteFile(sourceTwo, []byte("{\n  \"bye\": \"Bye\",\n  \"unused\": \"Still ok\"\n}\n"), 0o600); err != nil {
		t.Fatalf("write source two: %v", err)
	}
	if err := os.WriteFile(targetTwo, []byte("{\n  \"bye\": \"\",\n  \"unused\": \"\"\n}\n"), 0o600); err != nil {
		t.Fatalf("write target two: %v", err)
	}
	writeCheckConfigWithMappings(t, configPath, []checkConfigMapping{
		{source: sourceOne, target: targetOne},
		{source: sourceTwo, target: targetTwo},
	}, []string{"fr"})

	diff := unifiedDiffForPath(sourceOne, `@@ -1,4 +1,4 @@
 {
-  "hello": "Hi",
+  "hello": "Hello",
   "unused": "Still ok"
 }
`) + "\n" + unifiedDiffForPath(sourceTwo, `@@ -1 +1 @@
@@ -1,4 +1,4 @@
 {
-  "bye": "Ciao",
+  "bye": "Bye",
   "unused": "Still ok"
 }
`)

	report := executeCheckJSON(t, configPath, diff, "--diff-stdin", "--no-fail")
	if len(report.Findings) != 2 {
		t.Fatalf("expected 2 scoped findings, got %+v", report.Findings)
	}
	got := []string{report.Findings[0].Key, report.Findings[1].Key}
	slices.Sort(got)
	if !reflect.DeepEqual(got, []string{"bye", "hello"}) {
		t.Fatalf("unexpected scoped keys: %+v", got)
	}
}

func TestCheckCommandDiffStdinSourceAndTargetTogetherKeepAllLocales(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	frTargetPath := filepath.Join(dir, "dist", "fr", "strings.json")
	deTargetPath := filepath.Join(dir, "dist", "de", "strings.json")

	for _, path := range []string{sourcePath, frTargetPath, deTargetPath} {
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatalf("create dir for %s: %v", path, err)
		}
	}
	if err := os.WriteFile(sourcePath, []byte("{\n  \"hello\": \"Hello\"\n}\n"), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(frTargetPath, []byte("{\n  \"hello\": \"\"\n}\n"), 0o600); err != nil {
		t.Fatalf("write fr target file: %v", err)
	}
	if err := os.WriteFile(deTargetPath, []byte("{\n  \"hello\": \"\"\n}\n"), 0o600); err != nil {
		t.Fatalf("write de target file: %v", err)
	}
	writeCheckConfigWithMappings(t, configPath, []checkConfigMapping{{source: sourcePath, target: filepath.Join(dir, "dist", "[locale]", "strings.json")}}, []string{"fr", "de"})

	diff := unifiedDiffForPath(sourcePath, `@@ -1,3 +1,3 @@
 {
-  "hello": "Hi"
+  "hello": "Hello"
 }
`) + "\n" + unifiedDiffForPath(frTargetPath, `@@ -1,3 +1,3 @@
 {
-  "hello": "Bonjour"
+  "hello": ""
 }
`)

	report := executeCheckJSON(t, configPath, diff, "--diff-stdin", "--no-fail")
	if len(report.Findings) != 2 {
		t.Fatalf("expected both locales to remain in scope, got %+v", report.Findings)
	}
	locales := []string{report.Findings[0].Locale, report.Findings[1].Locale}
	slices.Sort(locales)
	if !reflect.DeepEqual(locales, []string{"de", "fr"}) {
		t.Fatalf("unexpected locales after mixed source/target diff: %+v", locales)
	}
}

func TestCheckCommandDiffStdinIgnoresUnsupportedFileTypes(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")
	unsupportedPath := filepath.Join(dir, "src", "feature.ts")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(unsupportedPath), 0o755); err != nil {
		t.Fatalf("create unsupported dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte("{\n  \"hello\": \"Hello\"\n}\n"), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte("{\n  \"hello\": \"\"\n}\n"), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}
	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	report := executeCheckJSON(t, configPath, unifiedDiffForPath(unsupportedPath, `@@ -1 +1 @@
-const enabled = false;
+const enabled = true;
`), "--diff-stdin", "--no-fail")
	if report.Summary.Total != 0 {
		t.Fatalf("expected unsupported diff path to be ignored, got %+v", report)
	}
}

func TestCheckCommandDiffStdinSkipsNonDiffChecks(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte(`{"hello":"Bonjour","extra":"orphan"}`), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}
	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	report := executeCheckJSON(t, configPath, unifiedDiffForPath(targetPath, `@@ -1 +1 @@
-{"hello":"Bonjour","extra":"orphan-old"}
+{"hello":"Bonjour","extra":"orphan"}
`), "--diff-stdin", "--no-fail", "--check", checkOrphanedKey, "--check", checkMissingTargetFile, "--check", checkMarkdownAST, "--check", checkNotLocalized)

	if report.Summary.Total != 0 {
		t.Fatalf("expected skipped non-diff checks to emit no findings, got %+v", report)
	}
	for _, finding := range report.Findings {
		switch finding.Type {
		case checkMissingTargetFile, checkOrphanedKey, checkMarkdownAST:
			t.Fatalf("unexpected skipped diff-mode finding: %+v", finding)
		}
	}
}

func TestCheckCommandDiffStdinRejectsEmptyAndMalformedInput(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte(`{"hello":"Bonjour"}`), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}
	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	cmd := newRootCmd("")
	cmd.SetOut(io.Discard)
	cmd.SetErr(io.Discard)
	cmd.SetIn(strings.NewReader(""))
	cmd.SetArgs([]string{"check", "--config", configPath, "--diff-stdin", "--no-fail"})
	err := cmd.Execute()
	if err == nil || !strings.Contains(err.Error(), "input is empty") {
		t.Fatalf("expected empty diff error, got %v", err)
	}

	cmd = newRootCmd("")
	cmd.SetOut(io.Discard)
	cmd.SetErr(io.Discard)
	cmd.SetIn(strings.NewReader("not a unified diff"))
	cmd.SetArgs([]string{"check", "--config", configPath, "--diff-stdin", "--no-fail"})
	err = cmd.Execute()
	if err == nil || !strings.Contains(err.Error(), "malformed unified diff") {
		t.Fatalf("expected malformed diff error, got %v", err)
	}
}

func TestCheckCommandDiffStdinRejectsFileFlag(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte(`{"hello":"Bonjour"}`), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}
	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	cmd := newRootCmd("")
	cmd.SetOut(io.Discard)
	cmd.SetErr(io.Discard)
	cmd.SetIn(strings.NewReader(unifiedDiffForPath(sourcePath, `@@ -1 +1 @@
-{"hello":"Hi"}
+{"hello":"Hello"}
`)))
	cmd.SetArgs([]string{"check", "--config", configPath, "--diff-stdin", "--file", sourcePath, "--no-fail"})
	err := cmd.Execute()
	if err == nil || !strings.Contains(err.Error(), "cannot be combined with --file") {
		t.Fatalf("expected --diff-stdin/--file rejection, got %v", err)
	}
}

func TestCheckCommandDiffStdinIntersectsWithKeyFlag(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte("{\n  \"hello\": \"Hello\",\n  \"bye\": \"Bye\"\n}\n"), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte("{\n  \"hello\": \"\",\n  \"bye\": \"\"\n}\n"), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}
	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	report := executeCheckJSON(t, configPath, unifiedDiffForPath(sourcePath, `@@ -1,4 +1,4 @@
 {
   "hello": "Hello",
-  "bye": "Goodbye"
+  "bye": "Bye"
 }
`), "--diff-stdin", "--no-fail", "--key", "bye")

	if len(report.Findings) != 1 || report.Findings[0].Key != "bye" {
		t.Fatalf("expected key intersection to keep only bye, got %+v", report.Findings)
	}
}

type failingWriter struct{}

func (failingWriter) Write([]byte) (int, error) {
	return 0, io.ErrClosedPipe
}

func writeCheckConfig(t *testing.T, configPath, sourcePath, targetPath string, locales []string) {
	writeCheckConfigWithMappings(t, configPath, []checkConfigMapping{{source: sourcePath, target: targetPath}}, locales)
}

type checkConfigMapping struct {
	source string
	target string
}

func writeCheckConfigWithMappings(t *testing.T, configPath string, mappings []checkConfigMapping, locales []string) {
	t.Helper()
	quotedLocales := make([]string, 0, len(locales))
	for _, locale := range locales {
		quotedLocales = append(quotedLocales, `"`+locale+`"`)
	}
	fileMappings := make([]string, 0, len(mappings))
	for _, mapping := range mappings {
		fileMappings = append(fileMappings, `{"from":"`+filepath.ToSlash(mapping.source)+`","to":"`+filepath.ToSlash(mapping.target)+`"}`)
	}
	content := `{
	  "locales": {"source":"en","targets":[` + strings.Join(quotedLocales, ",") + `]},
	  "buckets": {"ui":{"files":[` + strings.Join(fileMappings, ",") + `]}},
	  "groups": {"default":{"targets":[` + strings.Join(quotedLocales, ",") + `],"buckets":["ui"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}
}

func executeCheckJSON(t *testing.T, configPath, diff string, extraArgs ...string) checkReport {
	t.Helper()
	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetIn(strings.NewReader(diff))
	args := append([]string{"check", "--config", configPath, "--format", "json"}, extraArgs...)
	cmd.SetArgs(args)
	if err := cmd.Execute(); err != nil {
		t.Fatalf("execute check command: %v", err)
	}
	var report checkReport
	if err := json.Unmarshal(out.Bytes(), &report); err != nil {
		t.Fatalf("parse json output: %v\noutput=%s", err, out.String())
	}
	return report
}

func TestCheckCommandXCStringsReadsRequestedTargetLocale(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "Localizable.xcstrings")
	targetPath := filepath.Join(dir, "dist", "fr", "Localizable.xcstrings")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("mkdir source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("mkdir target dir: %v", err)
	}
	source := `{
  "sourceLanguage": "en",
  "strings": {
    "hello": {
      "localizations": {
        "en": {
          "stringUnit": {
            "state": "translated",
            "value": "Hello"
          }
        }
      }
    }
  },
  "version": "1.0"
}`
	target := `{
  "sourceLanguage": "en",
  "strings": {
    "hello": {
      "localizations": {
        "en": {
          "stringUnit": {
            "state": "translated",
            "value": "Hello"
          }
        },
        "fr": {
          "stringUnit": {
            "state": "new",
            "value": ""
          }
        }
      }
    }
  },
  "version": "1.0"
}`
	if err := os.WriteFile(sourcePath, []byte(source), 0o600); err != nil {
		t.Fatalf("write source xcstrings: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte(target), 0o600); err != nil {
		t.Fatalf("write target xcstrings: %v", err)
	}
	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"check", "--config", configPath, "--check", checkNotLocalized, "--format", "json", "--no-fail"})
	if err := cmd.Execute(); err != nil {
		t.Fatalf("execute check command: %v", err)
	}

	var report checkReport
	if err := json.Unmarshal(out.Bytes(), &report); err != nil {
		t.Fatalf("parse check report: %v\noutput=%s", err, out.String())
	}
	if len(report.Findings) != 1 || report.Findings[0].Key != "hello" || report.Findings[0].Type != checkNotLocalized {
		t.Fatalf("expected not_localized finding for fr xcstrings value, got %+v", report.Findings)
	}
}

func unifiedDiffForPath(path, hunk string) string {
	slashPath := filepath.ToSlash(path)
	return "diff --git a/" + slashPath + " b/" + slashPath + "\n--- a/" + slashPath + "\n+++ b/" + slashPath + "\n" + strings.TrimSuffix(hunk, "\n") + "\n"
}

func assertFindingType(t *testing.T, findings []checkFinding, want string) {
	t.Helper()
	for _, finding := range findings {
		if finding.Type == want {
			return
		}
	}
	t.Fatalf("expected finding type %q in %+v", want, findings)
}

func TestCheckFixDryRunPassesFixTargets(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte(`{"hello":""}`), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}
	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	orig := runCheckFixSvc
	t.Cleanup(func() { runCheckFixSvc = orig })
	var captured runsvc.Input
	var capturedCtx context.Context
	runCheckFixSvc = func(ctx context.Context, in runsvc.Input) (runsvc.Report, error) {
		captured = in
		capturedCtx = ctx
		return runsvc.Report{}, nil
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"check", "--config", configPath, "--fix", "--fix-dry-run", "--no-fail", "--format", "json"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("check --fix --fix-dry-run: %v", err)
	}
	if len(captured.FixTargets) != 1 {
		t.Fatalf("expected 1 fix target, got %+v", captured.FixTargets)
	}
	if captured.FixTargets[0].EntryKey != "hello" || captured.FixTargets[0].TargetLocale != "fr" {
		t.Fatalf("unexpected fix target: %+v", captured.FixTargets[0])
	}
	if !captured.Force || captured.Prune || !captured.DryRun {
		t.Fatalf("unexpected run input: %+v", captured)
	}
	if captured.OnEvent != nil {
		t.Fatalf("expected no OnEvent with ModeAuto on non-TTY stdout")
	}
	if capturedCtx == context.Background() {
		t.Fatalf("expected interruptible context, got context.Background()")
	}
}

func TestFixCommandDryRunPassesScopedFixTarget(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello","bye":"Bye"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte(`{"hello":"","bye":""}`), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}
	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	orig := runCheckFixSvc
	t.Cleanup(func() { runCheckFixSvc = orig })
	var captured runsvc.Input
	runCheckFixSvc = func(ctx context.Context, in runsvc.Input) (runsvc.Report, error) {
		captured = in
		return runsvc.Report{}, nil
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"fix", "--config", configPath, "--file", sourcePath, "--key", "hello", "--locale", "fr", "--fix-dry-run", "--no-fail", "--format", "json"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("fix --fix-dry-run: %v", err)
	}
	if len(captured.FixTargets) != 1 {
		t.Fatalf("expected 1 fix target, got %+v", captured.FixTargets)
	}
	if got := captured.FixTargets[0]; got.SourcePath != sourcePath || got.TargetPath != targetPath || got.TargetLocale != "fr" || got.EntryKey != "hello" {
		t.Fatalf("unexpected fix target: %+v", got)
	}
	if !captured.Force || captured.Prune || !captured.DryRun {
		t.Fatalf("unexpected run input: %+v", captured)
	}
}

func TestFixCommandHelpOmitsFixFlag(t *testing.T) {
	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"fix", "--help"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("fix help: %v", err)
	}
	help := out.String()
	if strings.Contains(help, "\n      --fix ") || strings.Contains(help, "\n      --fix\t") {
		t.Fatalf("expected fix help to omit --fix flag, got %q", help)
	}
	if !strings.Contains(help, "--fix-dry-run") || !strings.Contains(help, "--workers") {
		t.Fatalf("expected fix help to include fix execution flags, got %q", help)
	}
}

func TestCheckFixWiresOnEventWhenProgressModeOn(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte(`{"hello":""}`), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}
	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	origRun := runCheckFixSvc
	origMode := checkFixProgressMode
	t.Cleanup(func() {
		runCheckFixSvc = origRun
		checkFixProgressMode = origMode
	})
	checkFixProgressMode = progressui.ModeOn

	var captured runsvc.Input
	var capturedCtx context.Context
	runCheckFixSvc = func(ctx context.Context, in runsvc.Input) (runsvc.Report, error) {
		captured = in
		capturedCtx = ctx
		return runsvc.Report{}, nil
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"check", "--config", configPath, "--fix", "--fix-dry-run", "--no-fail", "--format", "json"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("check --fix --fix-dry-run: %v", err)
	}
	if captured.OnEvent == nil {
		t.Fatalf("expected OnEvent when checkFixProgressMode is ModeOn")
	}
	if capturedCtx == context.Background() {
		t.Fatalf("expected interruptible context, got context.Background()")
	}
}

func TestCheckFixSkipsOnEventWhenProgressModeOff(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte(`{"hello":""}`), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}
	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	origRun := runCheckFixSvc
	origMode := checkFixProgressMode
	t.Cleanup(func() {
		runCheckFixSvc = origRun
		checkFixProgressMode = origMode
	})
	checkFixProgressMode = progressui.ModeOff

	var captured runsvc.Input
	runCheckFixSvc = func(ctx context.Context, in runsvc.Input) (runsvc.Report, error) {
		captured = in
		return runsvc.Report{}, nil
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"check", "--config", configPath, "--fix", "--fix-dry-run", "--no-fail", "--format", "json"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("check --fix --fix-dry-run: %v", err)
	}
	if captured.OnEvent != nil {
		t.Fatalf("expected no OnEvent when checkFixProgressMode is ModeOff")
	}
}

func TestCheckFixProgressDoesNotPanicWhenRunFails(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte(`{"hello":""}`), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}
	writeCheckConfig(t, configPath, sourcePath, targetPath, []string{"fr"})

	origRun := runCheckFixSvc
	origMode := checkFixProgressMode
	t.Cleanup(func() {
		runCheckFixSvc = origRun
		checkFixProgressMode = origMode
	})
	checkFixProgressMode = progressui.ModeOn

	runCheckFixSvc = func(ctx context.Context, _ runsvc.Input) (runsvc.Report, error) {
		return runsvc.Report{}, errors.New("stub run failure")
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"check", "--config", configPath, "--fix", "--no-fail", "--format", "json"})

	err := cmd.Execute()
	if err == nil {
		t.Fatalf("expected error from runCheckFixSvc")
	}
	if !strings.Contains(err.Error(), "stub run failure") {
		t.Fatalf("unexpected error: %v", err)
	}
}
