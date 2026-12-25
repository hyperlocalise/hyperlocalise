package cmd

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/apps/cli/internal/i18n/runsvc"
)

func TestRunDryRunDoesNotWriteTargets(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}

	content := `{
	  "locales": {"source":"en","targets":["fr"]},
	  "buckets": {"ui":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(targetPath) + `"}]}},
	  "groups": {"default":{"targets":["fr"],"buckets":["ui"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--dry-run"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run command dry-run: %v", err)
	}
	if !strings.Contains(out.String(), "dry_run=true") {
		t.Fatalf("expected dry-run output, got %q", out.String())
	}
	if _, err := os.Stat(targetPath); !os.IsNotExist(err) {
		t.Fatalf("expected no target file written in dry-run, stat err=%v", err)
	}
}

func TestRunDryRunRecognizesFluentFiles(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en.ftl")
	targetPath := filepath.Join(dir, "dist", "fr.ftl")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte("hello = Hello { $name }\n"), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}

	content := `{
	  "locales": {"source":"en","targets":["fr"]},
	  "buckets": {"ui":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(targetPath) + `"}]}},
	  "groups": {"default":{"targets":["fr"],"buckets":["ui"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--dry-run"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run command fluent dry-run: %v", err)
	}
	if !strings.Contains(out.String(), "dry_run=true") {
		t.Fatalf("expected dry-run output, got %q", out.String())
	}
	if _, err := os.Stat(targetPath); !os.IsNotExist(err) {
		t.Fatalf("expected no target file written in dry-run, stat err=%v", err)
	}
}

func TestRunDryRunRecognizesSubtitleFiles(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en.srt")
	targetPath := filepath.Join(dir, "dist", "fr.srt")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte("1\n00:00:00,000 --> 00:00:01,000\nHello\n"), 0o600); err != nil {
		t.Fatalf("write source srt: %v", err)
	}

	content := `{
	  "locales": {"source":"en","targets":["fr"]},
	  "buckets": {"ui":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(targetPath) + `"}]}},
	  "groups": {"default":{"targets":["fr"],"buckets":["ui"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--dry-run"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run command srt dry-run: %v", err)
	}
	if !strings.Contains(out.String(), "planned_total=1") || !strings.Contains(out.String(), filepath.ToSlash(targetPath)) {
		t.Fatalf("expected .srt dry-run task, got %q", out.String())
	}
	if _, err := os.Stat(targetPath); !os.IsNotExist(err) {
		t.Fatalf("expected no target file written in dry-run, stat err=%v", err)
	}
}

func TestRunDryRunRecognizesINIFiles(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "locales", "en-US", "messages.ini")
	targetPath := filepath.Join(dir, "locales", "fr-FR", "messages.ini")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte("[Home]\nwelcome=Welcome\n"), 0o600); err != nil {
		t.Fatalf("write source ini: %v", err)
	}

	content := `{
	  "locales": {"source":"en-US","targets":["fr-FR"]},
	  "buckets": {"ui":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(targetPath) + `"}]}},
	  "groups": {"default":{"targets":["fr-FR"],"buckets":["ui"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--dry-run"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run command ini dry-run: %v", err)
	}
	if !strings.Contains(out.String(), "planned_total=1") || !strings.Contains(out.String(), filepath.ToSlash(targetPath)) {
		t.Fatalf("expected .ini dry-run task, got %q", out.String())
	}
	if _, err := os.Stat(targetPath); !os.IsNotExist(err) {
		t.Fatalf("expected no target file written in dry-run, stat err=%v", err)
	}
}

func TestRunDryRunRecognizesRESWFiles(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "Strings", "en-US", "Resources.resw")
	targetPath := filepath.Join(dir, "Strings", "fr-FR", "Resources.resw")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`<?xml version="1.0" encoding="utf-8"?>
<root>
  <data name="Welcome.Text" xml:space="preserve">
    <value>Welcome back</value>
  </data>
</root>`), 0o600); err != nil {
		t.Fatalf("write source resw: %v", err)
	}

	content := `{
	  "locales": {"source":"en-US","targets":["fr-FR"]},
	  "buckets": {"ui":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(targetPath) + `"}]}},
	  "groups": {"default":{"targets":["fr-FR"],"buckets":["ui"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--dry-run"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run command resw dry-run: %v", err)
	}
	if !strings.Contains(out.String(), "planned_total=1") || !strings.Contains(out.String(), filepath.ToSlash(targetPath)) {
		t.Fatalf("expected .resw dry-run task, got %q", out.String())
	}
	if _, err := os.Stat(targetPath); !os.IsNotExist(err) {
		t.Fatalf("expected no target file written in dry-run, stat err=%v", err)
	}
}

func TestRunDryRunRecognizesQtLinguistFiles(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "translations", "app_en.ts")
	targetPath := filepath.Join(dir, "translations", "app_fr.ts")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE TS>
<TS version="2.1" language="en_US">
<context>
    <name>MainWindow</name>
    <message>
        <source>Welcome back</source>
        <translation type="unfinished"></translation>
    </message>
</context>
</TS>`), 0o600); err != nil {
		t.Fatalf("write source qt ts: %v", err)
	}

	content := `{
	  "locales": {"source":"en-US","targets":["fr-FR"]},
	  "buckets": {"ui":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(targetPath) + `"}]}},
	  "groups": {"default":{"targets":["fr-FR"],"buckets":["ui"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--dry-run"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run command qt ts dry-run: %v", err)
	}
	if !strings.Contains(out.String(), "planned_total=1") || !strings.Contains(out.String(), filepath.ToSlash(targetPath)) {
		t.Fatalf("expected .ts dry-run task, got %q", out.String())
	}
	if _, err := os.Stat(targetPath); !os.IsNotExist(err) {
		t.Fatalf("expected no target file written in dry-run, stat err=%v", err)
	}
}

func TestRunDryRunPropertiesFileRecognized(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "messages.properties")
	targetPath := filepath.Join(dir, "dist", "fr", "messages.properties")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte("# Checkout\nwelcome.message=Hello {0}\n"), 0o600); err != nil {
		t.Fatalf("write source properties: %v", err)
	}

	content := `{
	  "locales": {"source":"en","targets":["fr"]},
	  "buckets": {"ui":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(targetPath) + `"}]}},
	  "groups": {"default":{"targets":["fr"],"buckets":["ui"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--dry-run"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run command properties dry-run: %v", err)
	}
	if !strings.Contains(out.String(), "planned_total=1") || !strings.Contains(out.String(), filepath.ToSlash(targetPath)) {
		t.Fatalf("expected .properties dry-run task, got %q", out.String())
	}
	if _, err := os.Stat(targetPath); !os.IsNotExist(err) {
		t.Fatalf("expected no target file written in dry-run, stat err=%v", err)
	}
}

func TestRunDryRunSupportsYAMLFiles(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.yaml")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.yaml")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte("hello: Hello\nhome:\n  title: Welcome\n"), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}

	content := `{
	  "locales": {"source":"en","targets":["fr"]},
	  "buckets": {"ui":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(filepath.Join(dir, "dist", "[locale]", "strings.yaml")) + `"}]}},
	  "groups": {"default":{"targets":["fr"],"buckets":["ui"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--dry-run"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run command yaml dry-run: %v", err)
	}
	if !strings.Contains(out.String(), "dry_run=true") || !strings.Contains(out.String(), "home.title") {
		t.Fatalf("expected yaml dry-run output, got %q", out.String())
	}
	if _, err := os.Stat(targetPath); !os.IsNotExist(err) {
		t.Fatalf("expected no target file written in dry-run, stat err=%v", err)
	}
}

func TestRunDryRunLiquidReportUsesGeneratedLiquidKeys(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	reportPath := filepath.Join(dir, "report.json")
	sourcePath := filepath.Join(dir, "sections", "header.liquid")
	targetPath := filepath.Join(dir, "dist", "fr", "sections", "header.liquid")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	source := `{% if customer %}
  <p>Hello {{ customer.first_name }}.</p>
{% endif %}
{{ 'header.navigation.home' | t }}
`
	if err := os.WriteFile(sourcePath, []byte(source), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}

	content := `{
	  "locales": {"source":"en","targets":["fr"]},
	  "buckets": {"ui":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(targetPath) + `"}]}},
	  "groups": {"default":{"targets":["fr"],"buckets":["ui"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--dry-run", "--output", reportPath, "--output-detail", "full"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run command liquid dry-run: %v", err)
	}
	if !strings.Contains(out.String(), "dry_run=true") {
		t.Fatalf("expected dry-run output, got %q", out.String())
	}
	if _, err := os.Stat(targetPath); !os.IsNotExist(err) {
		t.Fatalf("expected no target file written in dry-run, stat err=%v", err)
	}

	reportContent, err := os.ReadFile(reportPath)
	if err != nil {
		t.Fatalf("read run report: %v", err)
	}
	var report runsvc.Report
	if err := json.Unmarshal(reportContent, &report); err != nil {
		t.Fatalf("decode run report: %v\n%s", err, reportContent)
	}
	if report.ExecutableTotal != 1 || len(report.Executable) != 1 {
		t.Fatalf("expected one liquid task, got %+v", report)
	}
	task := report.Executable[0]
	if !strings.HasPrefix(task.EntryKey, "liquid.") {
		t.Fatalf("expected generated liquid key, got %q", task.EntryKey)
	}
	if !strings.Contains(task.SourceText, "Hello") || !strings.Contains(task.SourceText, "HLLQPH_") {
		t.Fatalf("expected visible text with protected Liquid placeholder, got %q", task.SourceText)
	}
	if strings.Contains(task.SourceText, "header.navigation.home") || strings.Contains(task.SourceText, "{% if") || strings.Contains(task.SourceText, "{% endif") {
		t.Fatalf("did not expect Shopify locale keys or standalone Liquid tags in source text, got %q", task.SourceText)
	}
}

func TestRunDryRunPHPArrayReportUsesLocaleKeys(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	reportPath := filepath.Join(dir, "report.json")
	sourcePath := filepath.Join(dir, "resources", "lang", "en", "messages.php")
	targetPath := filepath.Join(dir, "resources", "lang", "fr", "messages.php")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	source := `<?php

return [
    'auth' => [
        'failed' => 'These credentials do not match our records.',
    ],
    'items' => [
        'one' => ':count item',
        'other' => ':count items',
    ],
];
`
	if err := os.WriteFile(sourcePath, []byte(source), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}

	content := `{
	  "locales": {"source":"en","targets":["fr"]},
	  "buckets": {"ui":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(targetPath) + `"}]}},
	  "groups": {"default":{"targets":["fr"],"buckets":["ui"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--dry-run", "--output", reportPath, "--output-detail", "full"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run command php dry-run: %v", err)
	}
	if !strings.Contains(out.String(), "dry_run=true") {
		t.Fatalf("expected dry-run output, got %q", out.String())
	}
	if _, err := os.Stat(targetPath); !os.IsNotExist(err) {
		t.Fatalf("expected no target file written in dry-run, stat err=%v", err)
	}

	reportContent, err := os.ReadFile(reportPath)
	if err != nil {
		t.Fatalf("read run report: %v", err)
	}
	var report runsvc.Report
	if err := json.Unmarshal(reportContent, &report); err != nil {
		t.Fatalf("decode run report: %v\n%s", err, reportContent)
	}
	if report.ExecutableTotal != 3 || len(report.Executable) != 3 {
		t.Fatalf("expected three PHP tasks, got %+v", report)
	}
	keys := map[string]struct{}{}
	for _, task := range report.Executable {
		keys[task.EntryKey] = struct{}{}
	}
	for _, key := range []string{"auth.failed", "items.one", "items.other"} {
		if _, ok := keys[key]; !ok {
			t.Fatalf("expected PHP key %q in report, got %+v", key, report.Executable)
		}
	}
}

func TestRunDryRunJSTSReportUsesLocaleModuleKeys(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	reportPath := filepath.Join(dir, "report.json")
	sourcePath := filepath.Join(dir, "locales", "en.ts")
	targetPath := filepath.Join(dir, "locales", "fr.ts")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	source := `export default {
  home: {
    title: "Welcome {name}",
    cta: "Start now",
  },
};`
	if err := os.WriteFile(sourcePath, []byte(source), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}

	content := `{
	  "locales": {"source":"en","targets":["fr"]},
	  "buckets": {"ui":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(targetPath) + `"}]}},
	  "groups": {"default":{"targets":["fr"],"buckets":["ui"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--dry-run", "--output", reportPath, "--output-detail", "full"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run command js/ts dry-run: %v", err)
	}
	if !strings.Contains(out.String(), "dry_run=true") {
		t.Fatalf("expected dry-run output, got %q", out.String())
	}
	if _, err := os.Stat(targetPath); !os.IsNotExist(err) {
		t.Fatalf("expected no target file written in dry-run, stat err=%v", err)
	}

	reportContent, err := os.ReadFile(reportPath)
	if err != nil {
		t.Fatalf("read run report: %v", err)
	}
	var report runsvc.Report
	if err := json.Unmarshal(reportContent, &report); err != nil {
		t.Fatalf("decode run report: %v\n%s", err, reportContent)
	}
	if report.ExecutableTotal != 2 || len(report.Executable) != 2 {
		t.Fatalf("expected two js/ts tasks, got %+v", report)
	}
	got := map[string]string{}
	for _, task := range report.Executable {
		got[task.EntryKey] = task.SourceText
	}
	if got["home.title"] != "Welcome {name}" || got["home.cta"] != "Start now" {
		t.Fatalf("unexpected js/ts tasks: %#v", got)
	}
}

func TestRunDryRunAndroidXMLReportUsesResourceKeys(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	reportPath := filepath.Join(dir, "report.json")
	sourcePath := filepath.Join(dir, "app", "src", "main", "res", "values", "strings.xml")
	targetPath := filepath.Join(dir, "app", "src", "main", "res", "values-fr", "strings.xml")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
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
	if err := os.WriteFile(sourcePath, []byte(source), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}

	content := `{
	  "locales": {"source":"en","targets":["fr"]},
	  "buckets": {"android":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(targetPath) + `"}]}},
	  "groups": {"default":{"targets":["fr"],"buckets":["android"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--dry-run", "--output", reportPath, "--output-detail", "full"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run command android dry-run: %v", err)
	}
	if _, err := os.Stat(targetPath); !os.IsNotExist(err) {
		t.Fatalf("expected no target file written in dry-run, stat err=%v", err)
	}

	reportContent, err := os.ReadFile(reportPath)
	if err != nil {
		t.Fatalf("read run report: %v", err)
	}
	var report runsvc.Report
	if err := json.Unmarshal(reportContent, &report); err != nil {
		t.Fatalf("decode run report: %v\n%s", err, reportContent)
	}
	if report.ExecutableTotal != 3 || len(report.Executable) != 3 {
		t.Fatalf("expected three Android XML tasks, got %+v", report)
	}
	seen := map[string]string{}
	for _, task := range report.Executable {
		seen[task.EntryKey] = task.SourceText
	}
	if seen["welcome"] != "Hello %1$s" || seen["item_count.one"] != "%d item" || seen["item_count.other"] != "%d items" {
		t.Fatalf("unexpected Android XML task entries: %#v", seen)
	}
}

func TestRunDryRunGenericXMLReportsConfiguredEntries(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	reportPath := filepath.Join(dir, "report.json")
	sourcePath := filepath.Join(dir, "locales", "en-US.xml")
	targetPath := filepath.Join(dir, "locales", "fr-FR.xml")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	source := `<?xml version="1.0" encoding="UTF-8"?>
<locale locale="en-US">
  <section id="home">
    <string name="title">Welcome back, {name}</string>
  </section>
  <message key="checkout.cta">Checkout now</message>
</locale>`
	if err := os.WriteFile(sourcePath, []byte(source), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}

	content := `{
	  "locales": {"source":"en-US","targets":["fr-FR"]},
	  "buckets": {"ui":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(targetPath) + `"}]}},
	  "groups": {"default":{"targets":["fr-FR"],"buckets":["ui"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--dry-run", "--output", reportPath, "--output-detail", "full"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run command xml dry-run: %v", err)
	}
	if _, err := os.Stat(targetPath); !os.IsNotExist(err) {
		t.Fatalf("expected no target file written in dry-run, stat err=%v", err)
	}

	reportContent, err := os.ReadFile(reportPath)
	if err != nil {
		t.Fatalf("read run report: %v", err)
	}
	var report runsvc.Report
	if err := json.Unmarshal(reportContent, &report); err != nil {
		t.Fatalf("decode run report: %v\n%s", err, reportContent)
	}
	if report.ExecutableTotal != 2 || len(report.Executable) != 2 {
		t.Fatalf("expected two xml tasks, got %+v", report)
	}
	keys := map[string]string{}
	for _, task := range report.Executable {
		keys[task.EntryKey] = task.SourceText
	}
	if keys["home.title"] != "Welcome back, {name}" || keys["checkout.cta"] != "Checkout now" {
		t.Fatalf("unexpected xml tasks: %#v", keys)
	}
}

func TestRunDryRunWarnsWhenLegacyPromptIsConfigured(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}

	content := `{
	  "locales": {"source":"en","targets":["fr"]},
	  "buckets": {"ui":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(targetPath) + `"}]}},
	  "groups": {"default":{"targets":["fr"],"buckets":["ui"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--dry-run"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run command dry-run: %v", err)
	}
	if !strings.Contains(out.String(), "warning=legacy_prompt profile=default") {
		t.Fatalf("expected legacy prompt warning, got %q", out.String())
	}
	if !strings.Contains(out.String(), `message="llm.profiles.default.prompt is deprecated; migrate to system_prompt and user_prompt"`) {
		t.Fatalf("expected quoted warning message, got %q", out.String())
	}
}

func TestRunDryRunSkipsLegacyWarningWhenNewPromptFieldsAreSet(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}

	content := `{
	  "locales": {"source":"en","targets":["fr"]},
	  "buckets": {"ui":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(targetPath) + `"}]}},
	  "groups": {"default":{"targets":["fr"],"buckets":["ui"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}","system_prompt":"custom system","user_prompt":"custom user"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--dry-run"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run command dry-run: %v", err)
	}
	if strings.Contains(out.String(), "warning=legacy_prompt profile=default") {
		t.Fatalf("expected legacy prompt warning to be suppressed, got %q", out.String())
	}
}

func TestRunDryRunPruneReportsCandidates(t *testing.T) {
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
	if err := os.WriteFile(targetPath, []byte(`{"hello":"Bonjour","old":"Ancien"}`), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}

	content := `{
	  "locales": {"source":"en","targets":["fr"]},
	  "buckets": {"ui":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(targetPath) + `"}]}},
	  "groups": {"default":{"targets":["fr"],"buckets":["ui"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--dry-run", "--prune"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run command dry-run prune: %v", err)
	}
	if !strings.Contains(out.String(), "prune_candidates=1") {
		t.Fatalf("expected prune candidate summary, got %q", out.String())
	}
	if !strings.Contains(out.String(), "prune target=") {
		t.Fatalf("expected prune candidate details, got %q", out.String())
	}
}

func TestRunDryRunPruneFiltersByTargetLocale(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	frTargetPath := filepath.Join(dir, "dist", "fr", "strings.json")
	deTargetPath := filepath.Join(dir, "dist", "de", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(frTargetPath), 0o755); err != nil {
		t.Fatalf("create fr target dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(deTargetPath), 0o755); err != nil {
		t.Fatalf("create de target dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(frTargetPath, []byte(`{"hello":"Bonjour","old":"Ancien"}`), 0o600); err != nil {
		t.Fatalf("write fr target file: %v", err)
	}
	if err := os.WriteFile(deTargetPath, []byte(`{"hello":"Hallo","old":"Alt"}`), 0o600); err != nil {
		t.Fatalf("write de target file: %v", err)
	}

	content := `{
	  "locales": {"source":"en","targets":["fr","de"]},
	  "buckets": {"ui":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(filepath.Join(dir, "dist", "{{target}}", "strings.json")) + `"}]}},
	  "groups": {"default":{"targets":["fr","de"],"buckets":["ui"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--dry-run", "--prune", "--target-locale", "de"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run command dry-run prune filtered target locale: %v", err)
	}
	if !strings.Contains(out.String(), "planned_total=1") {
		t.Fatalf("expected only one planned task, got %q", out.String())
	}
	if !strings.Contains(out.String(), "prune_candidates=1") {
		t.Fatalf("expected one prune candidate, got %q", out.String())
	}
	if !strings.Contains(out.String(), "prune target="+filepath.ToSlash(deTargetPath)+" key=old") {
		t.Fatalf("expected de prune candidate, got %q", out.String())
	}
	if strings.Contains(out.String(), "prune target="+filepath.ToSlash(frTargetPath)+" key=old") {
		t.Fatalf("expected fr prune candidate to be filtered out, got %q", out.String())
	}
}

func TestRunDryRunFiltersByBucket(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	uiSourcePath := filepath.Join(dir, "content", "en", "ui.json")
	uiTargetPath := filepath.Join(dir, "dist", "fr", "ui.json")
	marketingSourcePath := filepath.Join(dir, "content", "en", "marketing.json")
	marketingTargetPath := filepath.Join(dir, "dist", "fr", "marketing.json")

	if err := os.MkdirAll(filepath.Dir(uiSourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.WriteFile(uiSourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write ui source file: %v", err)
	}
	if err := os.WriteFile(marketingSourcePath, []byte(`{"sale":"Sale"}`), 0o600); err != nil {
		t.Fatalf("write marketing source file: %v", err)
	}

	content := `{
	  "locales": {"source":"en","targets":["fr"]},
	  "buckets": {
	    "ui":{"files":[{"from":"` + filepath.ToSlash(uiSourcePath) + `","to":"` + filepath.ToSlash(uiTargetPath) + `"}]},
	    "marketing":{"files":[{"from":"` + filepath.ToSlash(marketingSourcePath) + `","to":"` + filepath.ToSlash(marketingTargetPath) + `"}]}
	  },
	  "groups": {"default":{"targets":["fr"],"buckets":["ui","marketing"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--dry-run", "--bucket", "marketing"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run command dry-run filtered bucket: %v", err)
	}
	if !strings.Contains(out.String(), "planned_total=1") {
		t.Fatalf("expected only one planned task, got %q", out.String())
	}
	if strings.Contains(out.String(), filepath.ToSlash(uiTargetPath)) {
		t.Fatalf("expected ui bucket to be filtered out, got %q", out.String())
	}
	if !strings.Contains(out.String(), filepath.ToSlash(marketingTargetPath)) {
		t.Fatalf("expected marketing bucket task, got %q", out.String())
	}
}

func TestRunDryRunFiltersByGroup(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	uiSourcePath := filepath.Join(dir, "content", "en", "ui.json")
	uiTargetPath := filepath.Join(dir, "dist", "fr", "ui.json")
	marketingSourcePath := filepath.Join(dir, "content", "en", "marketing.json")
	marketingTargetPath := filepath.Join(dir, "dist", "fr", "marketing.json")

	if err := os.MkdirAll(filepath.Dir(uiSourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.WriteFile(uiSourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write ui source file: %v", err)
	}
	if err := os.WriteFile(marketingSourcePath, []byte(`{"sale":"Sale"}`), 0o600); err != nil {
		t.Fatalf("write marketing source file: %v", err)
	}

	content := `{
	  "locales": {"source":"en","targets":["fr"]},
	  "buckets": {
	    "ui":{"files":[{"from":"` + filepath.ToSlash(uiSourcePath) + `","to":"` + filepath.ToSlash(uiTargetPath) + `"}]},
	    "marketing":{"files":[{"from":"` + filepath.ToSlash(marketingSourcePath) + `","to":"` + filepath.ToSlash(marketingTargetPath) + `"}]}
	  },
	  "groups": {
	    "default":{"targets":["fr"],"buckets":["ui"]},
	    "tests":{"targets":["fr"],"buckets":["marketing"]}
	  },
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--dry-run", "--group", "tests"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run command dry-run filtered group: %v", err)
	}
	if !strings.Contains(out.String(), "planned_total=1") {
		t.Fatalf("expected only one planned task, got %q", out.String())
	}
	if strings.Contains(out.String(), filepath.ToSlash(uiTargetPath)) {
		t.Fatalf("expected default group bucket to be filtered out, got %q", out.String())
	}
	if !strings.Contains(out.String(), filepath.ToSlash(marketingTargetPath)) {
		t.Fatalf("expected tests group task, got %q", out.String())
	}
}

type runFileFilterFixture struct {
	configPath          string
	uiSourcePath        string
	marketingSourcePath string
	uiTargetPath        string
	marketingTargetPath string
}

func setupRunFileFilterFixture(t *testing.T) runFileFilterFixture {
	t.Helper()
	dir := t.TempDir()
	fixture := runFileFilterFixture{
		configPath:          filepath.Join(dir, "i18n.jsonc"),
		uiSourcePath:        filepath.Join(dir, "content", "en", "ui.json"),
		marketingSourcePath: filepath.Join(dir, "content", "en", "marketing.json"),
		uiTargetPath:        filepath.Join(dir, "dist", "fr", "ui.json"),
		marketingTargetPath: filepath.Join(dir, "dist", "fr", "marketing.json"),
	}

	if err := os.MkdirAll(filepath.Dir(fixture.uiSourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.WriteFile(fixture.uiSourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write ui source file: %v", err)
	}
	if err := os.WriteFile(fixture.marketingSourcePath, []byte(`{"sale":"Sale"}`), 0o600); err != nil {
		t.Fatalf("write marketing source file: %v", err)
	}

	content := `{
	  "locales": {"source":"en","targets":["fr"]},
	  "buckets": {"ui":{"files":[{"from":"` + filepath.ToSlash(filepath.Join(dir, "content", "en", "*.json")) + `","to":"` + filepath.ToSlash(filepath.Join(dir, "dist", "{{target}}", "*.json")) + `"}]}},
	  "groups": {"default":{"targets":["fr"],"buckets":["ui"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}}
	}`
	if err := os.WriteFile(fixture.configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	return fixture
}

func TestRunDryRunFiltersByFile(t *testing.T) {
	fixture := setupRunFileFilterFixture(t)

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", fixture.configPath, "--dry-run", "--file", fixture.marketingSourcePath})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run command dry-run filtered file: %v", err)
	}
	if !strings.Contains(out.String(), "planned_total=1") {
		t.Fatalf("expected only one planned task, got %q", out.String())
	}
	if strings.Contains(out.String(), filepath.ToSlash(fixture.uiTargetPath)) {
		t.Fatalf("expected ui source file to be filtered out, got %q", out.String())
	}
	if !strings.Contains(out.String(), filepath.ToSlash(fixture.marketingTargetPath)) {
		t.Fatalf("expected marketing source file task, got %q", out.String())
	}
}

func TestRunDryRunRecognizesXCStrings(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "Localizable.xcstrings")
	targetPath := filepath.Join(dir, "dist", "fr", "Localizable.xcstrings")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	source := `{
  "sourceLanguage": "en",
  "strings": {
    "hello": {
      "localizations": {
        "en": {
          "stringUnit": {
            "state": "translated",
            "value": "Hello %@"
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

	content := `{
	  "locales": {"source":"en","targets":["fr"]},
	  "buckets": {"ios":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(filepath.Join(dir, "dist", "{{target}}", "Localizable.xcstrings")) + `"}]}},
	  "groups": {"default":{"targets":["fr"],"buckets":["ios"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--dry-run"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run command dry-run xcstrings: %v", err)
	}
	if got := out.String(); !strings.Contains(got, "planned_total=1") ||
		!strings.Contains(got, filepath.ToSlash(targetPath)) ||
		!strings.Contains(got, "key=hello") {
		t.Fatalf("expected xcstrings dry-run task, got %q", got)
	}
}

func TestRunDryRunFiltersByRepeatedFileFlag(t *testing.T) {
	fixture := setupRunFileFilterFixture(t)

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", fixture.configPath, "--dry-run", "--file", fixture.uiSourcePath, "--file", fixture.marketingSourcePath})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run command dry-run repeated file filter: %v", err)
	}
	if !strings.Contains(out.String(), "planned_total=2") {
		t.Fatalf("expected two planned tasks, got %q", out.String())
	}
	if !strings.Contains(out.String(), filepath.ToSlash(fixture.uiTargetPath)) {
		t.Fatalf("expected ui source file task, got %q", out.String())
	}
	if !strings.Contains(out.String(), filepath.ToSlash(fixture.marketingTargetPath)) {
		t.Fatalf("expected marketing source file task, got %q", out.String())
	}
}

func TestRunDryRunFiltersByCommaSeparatedFileFlag(t *testing.T) {
	fixture := setupRunFileFilterFixture(t)

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", fixture.configPath, "--dry-run", "--file", fixture.uiSourcePath + "," + fixture.marketingSourcePath})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run command dry-run comma-separated file filter: %v", err)
	}
	if !strings.Contains(out.String(), "planned_total=2") {
		t.Fatalf("expected two planned tasks, got %q", out.String())
	}
	if !strings.Contains(out.String(), filepath.ToSlash(fixture.uiTargetPath)) {
		t.Fatalf("expected ui source file task, got %q", out.String())
	}
	if !strings.Contains(out.String(), filepath.ToSlash(fixture.marketingTargetPath)) {
		t.Fatalf("expected marketing source file task, got %q", out.String())
	}
}

func TestRunDryRunFiltersByTargetLocale(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	frTargetPath := filepath.Join(dir, "dist", "fr", "strings.json")
	deTargetPath := filepath.Join(dir, "dist", "de", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}

	content := `{
	  "locales": {"source":"en","targets":["fr","de"]},
	  "buckets": {"ui":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(filepath.Join(dir, "dist", "{{target}}", "strings.json")) + `"}]}},
	  "groups": {"default":{"targets":["fr","de"],"buckets":["ui"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--dry-run", "--locale", "de"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run command dry-run filtered target locale: %v", err)
	}
	if !strings.Contains(out.String(), "planned_total=1") {
		t.Fatalf("expected only one planned task, got %q", out.String())
	}
	if strings.Contains(out.String(), filepath.ToSlash(frTargetPath)) {
		t.Fatalf("expected fr locale to be filtered out, got %q", out.String())
	}
	if !strings.Contains(out.String(), filepath.ToSlash(deTargetPath)) {
		t.Fatalf("expected de locale task, got %q", out.String())
	}
}

func TestRunDryRunMergesLocaleAndTargetLocaleFlags(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	frTargetPath := filepath.Join(dir, "dist", "fr", "strings.json")
	deTargetPath := filepath.Join(dir, "dist", "de", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}

	content := `{
	  "locales": {"source":"en","targets":["fr","de"]},
	  "buckets": {"ui":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(filepath.Join(dir, "dist", "{{target}}", "strings.json")) + `"}]}},
	  "groups": {"default":{"targets":["fr","de"],"buckets":["ui"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--dry-run", "--locale", "fr", "--target-locale", "de"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run command dry-run merged locale flags: %v", err)
	}
	if !strings.Contains(out.String(), "planned_total=2") {
		t.Fatalf("expected two planned tasks, got %q", out.String())
	}
	if !strings.Contains(out.String(), filepath.ToSlash(frTargetPath)) {
		t.Fatalf("expected fr locale task, got %q", out.String())
	}
	if !strings.Contains(out.String(), filepath.ToSlash(deTargetPath)) {
		t.Fatalf("expected de locale task, got %q", out.String())
	}
}

func TestRunDryRunDeduplicatesMergedLocaleFlags(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	deTargetPath := filepath.Join(dir, "dist", "de", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}

	content := `{
	  "locales": {"source":"en","targets":["de"]},
	  "buckets": {"ui":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(filepath.Join(dir, "dist", "{{target}}", "strings.json")) + `"}]}},
	  "groups": {"default":{"targets":["de"],"buckets":["ui"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--dry-run", "--locale", "de", "--target-locale", "de"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run command dry-run deduplicated locale flags: %v", err)
	}
	if !strings.Contains(out.String(), "planned_total=1") {
		t.Fatalf("expected one planned task, got %q", out.String())
	}
	if strings.Count(out.String(), filepath.ToSlash(deTargetPath)) != 1 {
		t.Fatalf("expected de locale planned once, got %q", out.String())
	}
}

func TestRunTargetLocaleRespectsGroupTargets(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}

	content := `{
	  "locales": {"source":"en","targets":["fr","de"]},
	  "buckets": {"ui":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(filepath.Join(dir, "dist", "{{target}}", "strings.json")) + `"}]}},
	  "groups": {
	    "default":{"targets":["fr"],"buckets":["ui"]},
	    "secondary":{"targets":["de"],"buckets":["ui"]}
	  },
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--dry-run", "--group", "default", "--target-locale", "de"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run command dry-run group filtered target locale: %v", err)
	}
	if !strings.Contains(out.String(), "planned_total=0") {
		t.Fatalf("expected no planned tasks when locale is outside group targets, got %q", out.String())
	}
}

func TestRunRejectsUnknownTargetLocale(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}

	content := `{
	  "locales": {"source":"en","targets":["fr"]},
	  "buckets": {"ui":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(targetPath) + `"}]}},
	  "groups": {"default":{"targets":["fr"],"buckets":["ui"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--dry-run", "--target-locale", "de"})

	err := cmd.Execute()
	if err == nil {
		t.Fatalf("expected unknown target locale error")
	}
	if !strings.Contains(err.Error(), `planning tasks: unknown target locale "de"`) {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestRunRejectsEmptyTargetLocale(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}

	content := `{
	  "locales": {"source":"en","targets":["fr"]},
	  "buckets": {"ui":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(targetPath) + `"}]}},
	  "groups": {"default":{"targets":["fr"],"buckets":["ui"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--dry-run", "--target-locale", ""})

	err := cmd.Execute()
	if err == nil {
		t.Fatalf("expected empty target locale error")
	}
	if !strings.Contains(err.Error(), "invalid --locale value: must not be empty") {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestRunRejectsWhitespaceTargetLocale(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}

	content := `{
	  "locales": {"source":"en","targets":["fr"]},
	  "buckets": {"ui":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(targetPath) + `"}]}},
	  "groups": {"default":{"targets":["fr"],"buckets":["ui"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--dry-run", "--target-locale", "   "})

	err := cmd.Execute()
	if err == nil {
		t.Fatalf("expected whitespace target locale error")
	}
	if !strings.Contains(err.Error(), "invalid --locale value: must not be empty") {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestRunRejectsMixedEmptyTargetLocaleValue(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	frTargetPath := filepath.Join(dir, "dist", "fr", "strings.json")
	deTargetPath := filepath.Join(dir, "dist", "de", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}

	content := `{
	  "locales": {"source":"en","targets":["fr","de"]},
	  "buckets": {"ui":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(filepath.Join(dir, "dist", "{{target}}", "strings.json")) + `"}]}},
	  "groups": {"default":{"targets":["fr","de"],"buckets":["ui"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--dry-run", "--target-locale", ",de"})

	err := cmd.Execute()
	if err == nil {
		t.Fatalf("expected mixed empty target locale error")
	}
	if !strings.Contains(err.Error(), "invalid --locale value: must not be empty") {
		t.Fatalf("unexpected error: %v", err)
	}
	if strings.Contains(out.String(), filepath.ToSlash(frTargetPath)) || strings.Contains(out.String(), filepath.ToSlash(deTargetPath)) {
		t.Fatalf("expected run to fail before planning tasks, got %q", out.String())
	}
}

func TestRunRejectsEmptyFileValue(t *testing.T) {
	for _, value := range []string{"", "   ", ",content/en/a.json"} {
		t.Run("file="+value, func(t *testing.T) {
			cmd := newRootCmd("")
			out := bytes.NewBuffer(nil)
			cmd.SetOut(out)
			cmd.SetErr(out)
			cmd.SetArgs([]string{"run", "--dry-run", "--file", value})

			err := cmd.Execute()
			if err == nil {
				t.Fatalf("expected empty file value error")
			}
			if !strings.Contains(err.Error(), "invalid --file value: must not be empty") {
				t.Fatalf("unexpected error: %v", err)
			}
		})
	}
}

func TestRunReturnsErrorForUnknownFile(t *testing.T) {
	fixture := setupRunFileFilterFixture(t)
	missingSourcePath := filepath.Join(filepath.Dir(fixture.uiSourcePath), "missing.json")

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", fixture.configPath, "--dry-run", "--file", missingSourcePath})

	err := cmd.Execute()
	if err == nil {
		t.Fatalf("expected unknown file error")
	}
	if !strings.Contains(err.Error(), `planning tasks: unknown source file "`+missingSourcePath+`"`) {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestSyncInteractiveScopeFlagsClearsTargetLocaleChangedForAllTargets(t *testing.T) {
	originalRunFunc := runFunc
	t.Cleanup(func() { runFunc = originalRunFunc })

	var gotInput runsvc.Input
	runFunc = func(_ context.Context, input runsvc.Input) (runsvc.Report, error) {
		gotInput = input
		return runsvc.Report{}, nil
	}

	cmd := newRunCmd()
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	if err := cmd.Flags().Parse([]string{"--target-locale", "de"}); err != nil {
		t.Fatalf("parse target-locale flag: %v", err)
	}
	syncInteractiveScopeFlags(cmd, runOptions{targetLocales: nil})

	err := executeRun(cmd, runOptions{
		progress:      "off",
		targetLocales: nil,
	})
	if err != nil {
		t.Fatalf("execute run with cleared target locales: %v", err)
	}
	if gotInput.TargetLocales != nil {
		t.Fatalf("expected cleared interactive target locales to remain nil, got %#v", gotInput.TargetLocales)
	}
}

func TestSyncInteractiveScopeFlagsSetsFileChanged(t *testing.T) {
	cmd := newRunCmd()

	syncInteractiveScopeFlags(cmd, runOptions{sourcePaths: []string{"content/en/a.json"}})
	if !cmd.Flags().Changed("file") {
		t.Fatalf("expected file flag to be marked changed when source paths are selected")
	}

	syncInteractiveScopeFlags(cmd, runOptions{})
	if cmd.Flags().Changed("file") {
		t.Fatalf("expected file flag changed state to clear when source paths are cleared")
	}
}

func TestRunRejectsInvalidWorkersValue(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}

	content := `{
	  "locales": {"source":"en","targets":["fr"]},
	  "buckets": {"ui":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(targetPath) + `"}]}},
	  "groups": {"default":{"targets":["fr"],"buckets":["ui"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--workers", "-1"})

	err := cmd.Execute()
	if err == nil {
		t.Fatalf("expected workers validation error")
	}
	if !strings.Contains(err.Error(), "invalid --workers value -1: must be >= 1") {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestRunRejectsInvalidProgressMode(t *testing.T) {
	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--progress", "blob"})

	err := cmd.Execute()
	if err == nil {
		t.Fatalf("expected invalid progress mode error")
	}
	if !strings.Contains(err.Error(), "invalid --progress value") {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestRunReturnsErrorForUnknownBucket(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}

	content := `{
	  "locales": {"source":"en","targets":["fr"]},
	  "buckets": {"ui":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(targetPath) + `"}]}},
	  "groups": {"default":{"targets":["fr"],"buckets":["ui"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--dry-run", "--bucket", "nope"})

	err := cmd.Execute()
	if err == nil {
		t.Fatalf("expected unknown bucket error")
	}
	if !strings.Contains(err.Error(), `unknown bucket "nope"`) {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestRunReturnsErrorForUnknownGroup(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}

	content := `{
	  "locales": {"source":"en","targets":["fr"]},
	  "buckets": {"ui":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(targetPath) + `"}]}},
	  "groups": {"default":{"targets":["fr"],"buckets":["ui"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--dry-run", "--group", "nope"})

	err := cmd.Execute()
	if err == nil {
		t.Fatalf("expected unknown group error")
	}
	if !strings.Contains(err.Error(), `unknown group "nope"`) {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestRunProgressOffSkipsProgressEvents(t *testing.T) {
	originalRunFunc := runFunc
	t.Cleanup(func() { runFunc = originalRunFunc })

	receivedOnEvent := false
	runFunc = func(_ context.Context, input runsvc.Input) (runsvc.Report, error) {
		receivedOnEvent = input.OnEvent != nil
		return runsvc.Report{}, nil
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--progress", "off"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run with progress off: %v", err)
	}
	if receivedOnEvent {
		t.Fatalf("expected no progress callback when --progress=off")
	}
	if strings.Contains(out.String(), "progress ") {
		t.Fatalf("expected no progress output, got %q", out.String())
	}
}

func TestRunForceFlagPlumbedToServiceInput(t *testing.T) {
	originalRunFunc := runFunc
	t.Cleanup(func() { runFunc = originalRunFunc })

	receivedForce := false
	runFunc = func(_ context.Context, input runsvc.Input) (runsvc.Report, error) {
		receivedForce = input.Force
		return runsvc.Report{}, nil
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--force"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run with force: %v", err)
	}
	if !receivedForce {
		t.Fatalf("expected --force to set runsvc.Input.Force")
	}
}

func TestRunKeepCompletedOnFailureFlagPlumbedToServiceInput(t *testing.T) {
	originalRunFunc := runFunc
	t.Cleanup(func() { runFunc = originalRunFunc })

	received := false
	runFunc = func(_ context.Context, input runsvc.Input) (runsvc.Report, error) {
		received = input.KeepCompletedOnFailure
		return runsvc.Report{}, nil
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--keep-completed-on-failure"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run with keep-completed-on-failure: %v", err)
	}
	if !received {
		t.Fatalf("expected --keep-completed-on-failure to set runsvc.Input.KeepCompletedOnFailure")
	}
}

func TestRunMaxTranslationsFlagPlumbedToServiceInput(t *testing.T) {
	originalRunFunc := runFunc
	t.Cleanup(func() { runFunc = originalRunFunc })

	var gotInput runsvc.Input
	runFunc = func(_ context.Context, input runsvc.Input) (runsvc.Report, error) {
		gotInput = input
		return runsvc.Report{DeferredByLimit: 3}, nil
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--max-translations", "1000"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run with max-translations: %v", err)
	}
	if gotInput.MaxTranslations != 1000 {
		t.Fatalf("expected MaxTranslations=1000, got %d", gotInput.MaxTranslations)
	}
	if !strings.Contains(out.String(), "deferred_by_limit=3") {
		t.Fatalf("expected deferred_by_limit in report output, got %q", out.String())
	}
}

func TestRunSRXFlagPlumbedToServiceInput(t *testing.T) {
	originalRunFunc := runFunc
	t.Cleanup(func() { runFunc = originalRunFunc })

	var gotInput runsvc.Input
	runFunc = func(_ context.Context, input runsvc.Input) (runsvc.Report, error) {
		gotInput = input
		return runsvc.Report{}, nil
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--srx", "markdown"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run with srx: %v", err)
	}
	if gotInput.SRX != "markdown" {
		t.Fatalf("expected Input.SRX=markdown, got %q", gotInput.SRX)
	}
}

func TestRunRejectsNegativeMaxTranslationsFlag(t *testing.T) {
	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--max-translations", "-1"})

	err := cmd.Execute()
	if err == nil {
		t.Fatalf("expected invalid max-translations error")
	}
	if !strings.Contains(err.Error(), "invalid --max-translations value") {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestRunExperimentalContextMemoryFlagsPlumbedToServiceInput(t *testing.T) {
	originalRunFunc := runFunc
	t.Cleanup(func() { runFunc = originalRunFunc })

	var gotInput runsvc.Input
	runFunc = func(_ context.Context, input runsvc.Input) (runsvc.Report, error) {
		gotInput = input
		return runsvc.Report{}, nil
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{
		"run",
		"--experimental-context-memory",
		"--context-memory-scope", "bucket",
		"--context-memory-max-chars", "900",
	})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run with context memory flags: %v", err)
	}
	if !gotInput.ExperimentalContextMemory {
		t.Fatalf("expected --experimental-context-memory to set runsvc.Input.ExperimentalContextMemory")
	}
	if gotInput.ContextMemoryScope != runsvc.ContextMemoryScopeBucket {
		t.Fatalf("unexpected context memory scope: %q", gotInput.ContextMemoryScope)
	}
	if gotInput.ContextMemoryMaxChars != 900 {
		t.Fatalf("unexpected context memory max chars: %d", gotInput.ContextMemoryMaxChars)
	}
}

func TestRunRejectsInvalidContextMemoryScope(t *testing.T) {
	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--context-memory-scope", "invalid"})

	err := cmd.Execute()
	if err == nil {
		t.Fatalf("expected invalid context memory scope error")
	}
	if !strings.Contains(err.Error(), "invalid --context-memory-scope value") {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestRunProgressAutoNonTTYKeepsPlainOutput(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}

	content := `{
	  "locales": {"source":"en","targets":["fr"]},
	  "buckets": {"ui":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(targetPath) + `"}]}},
	  "groups": {"default":{"targets":["fr"],"buckets":["ui"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--dry-run", "--progress", "auto"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run command dry-run with progress auto: %v", err)
	}
	if !strings.Contains(out.String(), "dry_run=true") {
		t.Fatalf("expected dry-run output, got %q", out.String())
	}
	if strings.Contains(out.String(), "progress ") {
		t.Fatalf("expected plain dry-run output without progress lines, got %q", out.String())
	}
}

func TestRunAllowsExplicitWorkersSetting(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}

	content := `{
	  "locales": {"source":"en","targets":["fr"]},
	  "buckets": {"ui":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(targetPath) + `"}]}},
	  "groups": {"default":{"targets":["fr"],"buckets":["ui"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--dry-run", "--workers", "1"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run command dry-run with workers: %v", err)
	}
	if !strings.Contains(out.String(), "dry_run=true") {
		t.Fatalf("expected dry-run output, got %q", out.String())
	}
}

func TestRunReturnsErrorOnPartialFailures(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "i18n.jsonc")
	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}

	content := `{
	  "locales": {"source":"en","targets":["fr"]},
	  "buckets": {"ui":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(targetPath) + `"}]}},
	  "groups": {"default":{"targets":["fr"],"buckets":["ui"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini","prompt":"Translate {{input}}"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath})

	err := cmd.Execute()
	if err == nil {
		t.Fatalf("expected run command to return error on failed task")
	}
	if !strings.Contains(err.Error(), "run completed with failures") {
		t.Fatalf("unexpected error: %v", err)
	}
	if !strings.Contains(out.String(), "failed=1") {
		t.Fatalf("expected failed count in output, got %q", out.String())
	}
}

func TestRunWritesMachineReadableArtifact(t *testing.T) {
	originalRunFunc := runFunc
	t.Cleanup(func() { runFunc = originalRunFunc })

	dir := t.TempDir()
	reportPath := filepath.Join(dir, "reports", "run-report.json")
	runFunc = func(_ context.Context, _ runsvc.Input) (runsvc.Report, error) {
		return runsvc.Report{
			PlannedTotal:    2,
			ExecutableTotal: 2,
			Succeeded:       2,
			TokenUsage:      runsvc.TokenUsage{PromptTokens: 123, CompletionTokens: 45, TotalTokens: 168},
			LocaleUsage:     map[string]runsvc.TokenUsage{"fr": {PromptTokens: 100, CompletionTokens: 30, TotalTokens: 130}},
			Batches:         []runsvc.BatchUsage{{TargetLocale: "fr", TargetPath: "dist/fr/strings.json", EntryKey: "hello", TokenUsage: runsvc.TokenUsage{PromptTokens: 100, CompletionTokens: 30, TotalTokens: 130}}},
		}, nil
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--output", reportPath})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run with output artifact: %v", err)
	}

	content, err := os.ReadFile(reportPath)
	if err != nil {
		t.Fatalf("read report artifact: %v", err)
	}
	var payload map[string]any
	if err := json.Unmarshal(content, &payload); err != nil {
		t.Fatalf("decode report artifact: %v", err)
	}
	if payload["totalTokens"] != float64(168) {
		t.Fatalf("expected totalTokens in report artifact, got %+v", payload)
	}
	if payload["inputTokens"] != float64(123) || payload["outputTokens"] != float64(45) || payload["promptTokens"] != float64(123) || payload["completionTokens"] != float64(45) {
		t.Fatalf("expected canonical and compatibility token fields in report artifact, got %+v", payload)
	}
	localeUsage, ok := payload["localeUsage"].(map[string]any)
	if !ok {
		t.Fatalf("expected localeUsage object, got %+v", payload["localeUsage"])
	}
	if _, ok := localeUsage["fr"]; !ok {
		t.Fatalf("expected fr locale usage in report artifact, got %+v", localeUsage)
	}
	if _, ok := payload["batches"]; ok {
		t.Fatalf("default --output-detail is summary; artifact must not include batches, got %+v", payload["batches"])
	}
}

func TestRunWritesMachineReadableArtifactIncludesMTUsage(t *testing.T) {
	originalRunFunc := runFunc
	t.Cleanup(func() { runFunc = originalRunFunc })

	dir := t.TempDir()
	reportPath := filepath.Join(dir, "reports", "run-report.json")
	runFunc = func(_ context.Context, _ runsvc.Input) (runsvc.Report, error) {
		return runsvc.Report{
			PlannedTotal:    2,
			ExecutableTotal: 2,
			Succeeded:       2,
			TokenUsage:      runsvc.TokenUsage{PromptTokens: 100, CompletionTokens: 30, TotalTokens: 130},
			LocaleUsage:     map[string]runsvc.TokenUsage{"fr": {PromptTokens: 100, CompletionTokens: 30, TotalTokens: 130}},
			MTUsage:         runsvc.MTUsage{SourceChars: 40, TranslatedChars: 44, RequestCount: 2, DurationMillis: 150},
			LocaleMTUsage:   map[string]runsvc.MTUsage{"de": {SourceChars: 40, TranslatedChars: 44, RequestCount: 2, DurationMillis: 150}},
			MTUsageByProfile: map[string]runsvc.MTProfileUsage{
				"google-default": {Provider: "google", MTUsage: runsvc.MTUsage{SourceChars: 40, TranslatedChars: 44, RequestCount: 2, DurationMillis: 150}},
			},
			Batches: []runsvc.BatchUsage{
				{TargetLocale: "fr", TargetPath: "dist/fr/strings.json", EntryKey: "hello", TranslationType: "llm", TokenUsage: runsvc.TokenUsage{PromptTokens: 100, CompletionTokens: 30, TotalTokens: 130}},
				{TargetLocale: "de", TargetPath: "dist/de/strings.json", EntryKey: "hello", TranslationType: "mt", MTUsage: runsvc.MTUsage{SourceChars: 40, TranslatedChars: 44}},
			},
		}, nil
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--output", reportPath})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run with output artifact: %v", err)
	}

	content, err := os.ReadFile(reportPath)
	if err != nil {
		t.Fatalf("read report artifact: %v", err)
	}
	var payload map[string]any
	if err := json.Unmarshal(content, &payload); err != nil {
		t.Fatalf("decode report artifact: %v", err)
	}
	if payload["sourceChars"] != float64(40) || payload["translatedChars"] != float64(44) || payload["requestCount"] != float64(2) || payload["durationMs"] != float64(150) {
		t.Fatalf("expected MT usage aggregate fields in summary report artifact, got %+v", payload)
	}
	localeMTUsage, ok := payload["localeMTUsage"].(map[string]any)
	if !ok {
		t.Fatalf("expected localeMTUsage object, got %+v", payload["localeMTUsage"])
	}
	if _, ok := localeMTUsage["de"]; !ok {
		t.Fatalf("expected de locale MT usage in report artifact, got %+v", localeMTUsage)
	}
	byProfile, ok := payload["mtUsageByProfile"].(map[string]any)
	if !ok {
		t.Fatalf("expected mtUsageByProfile object, got %+v", payload["mtUsageByProfile"])
	}
	if _, ok := byProfile["google-default"]; !ok {
		t.Fatalf("expected google-default profile usage in report artifact, got %+v", byProfile)
	}
	if _, ok := payload["batches"]; ok {
		t.Fatalf("default --output-detail is summary; artifact must not include batches, got %+v", payload["batches"])
	}
}

func TestWriteRunReportIncludesRichTokenLineOnlyWhenRelevant(t *testing.T) {
	t.Parallel()

	legacyOnly := bytes.NewBuffer(nil)
	if err := writeRunReport(legacyOnly, runsvc.Report{
		TokenUsage: runsvc.TokenUsage{PromptTokens: 10, CompletionTokens: 4, TotalTokens: 14},
	}, false); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(legacyOnly.String(), "prompt_tokens=10 completion_tokens=4 total_tokens=14") {
		t.Fatalf("missing legacy token line: %q", legacyOnly.String())
	}
	if strings.Contains(legacyOnly.String(), "input_tokens=") {
		t.Fatalf("legacy-only usage should not print rich line: %q", legacyOnly.String())
	}

	rich := bytes.NewBuffer(nil)
	if err := writeRunReport(rich, runsvc.Report{
		TokenUsage: runsvc.TokenUsage{
			InputTokens:       10,
			OutputTokens:      4,
			TotalTokens:       14,
			PromptTokens:      10,
			CompletionTokens:  4,
			CachedInputTokens: 2,
			ReasoningTokens:   1,
		},
	}, false); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(rich.String(), "prompt_tokens=10 completion_tokens=4 total_tokens=14") {
		t.Fatalf("missing legacy token line: %q", rich.String())
	}
	if !strings.Contains(rich.String(), "input_tokens=10 output_tokens=4 cached_input_tokens=2 reasoning_tokens=1") {
		t.Fatalf("missing rich token line: %q", rich.String())
	}
}

func TestRunWritesFullArtifactIncludesBatches(t *testing.T) {
	originalRunFunc := runFunc
	t.Cleanup(func() { runFunc = originalRunFunc })

	dir := t.TempDir()
	reportPath := filepath.Join(dir, "full-report.json")
	runFunc = func(_ context.Context, _ runsvc.Input) (runsvc.Report, error) {
		return runsvc.Report{
			PlannedTotal:    2,
			ExecutableTotal: 2,
			Batches: []runsvc.BatchUsage{
				{TargetLocale: "fr", TargetPath: "/t.json", EntryKey: "k", TranslationType: "llm", TokenUsage: runsvc.TokenUsage{PromptTokens: 1, CompletionTokens: 2, TotalTokens: 3}},
				{TargetLocale: "de", TargetPath: "/u.json", EntryKey: "k2", TranslationType: "mt", MTUsage: runsvc.MTUsage{SourceChars: 5, TranslatedChars: 6}},
			},
		}, nil
	}

	cmd := newRootCmd("")
	cmd.SetOut(bytes.NewBuffer(nil))
	cmd.SetErr(bytes.NewBuffer(nil))
	cmd.SetArgs([]string{"run", "--output", reportPath, "--output-detail", "full"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run with full artifact: %v", err)
	}
	content, err := os.ReadFile(reportPath)
	if err != nil {
		t.Fatalf("read report artifact: %v", err)
	}
	var payload map[string]any
	if err := json.Unmarshal(content, &payload); err != nil {
		t.Fatalf("decode report artifact: %v", err)
	}
	batches, ok := payload["batches"].([]any)
	if !ok || len(batches) != 2 {
		t.Fatalf("full artifact should include both batch rows, got %+v", payload["batches"])
	}
	var sawLLM, sawMT bool
	for _, b := range batches {
		row, ok := b.(map[string]any)
		if !ok {
			t.Fatalf("unexpected batch row shape: %+v", b)
		}
		switch row["translationType"] {
		case "llm":
			sawLLM = true
		case "mt":
			sawMT = true
			if row["sourceChars"] != float64(5) || row["translatedChars"] != float64(6) {
				t.Fatalf("mt batch row missing MT usage fields: %+v", row)
			}
		}
	}
	if !sawLLM || !sawMT {
		t.Fatalf("expected one llm and one mt batch row, got %+v", batches)
	}
}

func TestRunInvalidOutputDetailError(t *testing.T) {
	cmd := newRootCmd("")
	cmd.SetOut(bytes.NewBuffer(nil))
	cmd.SetErr(bytes.NewBuffer(nil))
	cmd.SetArgs([]string{"run", "--output-detail", "bogus"})
	err := cmd.Execute()
	if err == nil || !strings.Contains(strings.ToLower(err.Error()), "invalid") {
		t.Fatalf("expected invalid --output-detail error, got %v", err)
	}
}

func TestRunWritesSummaryArtifactOmitsHeavyFields(t *testing.T) {
	originalRunFunc := runFunc
	t.Cleanup(func() { runFunc = originalRunFunc })

	dir := t.TempDir()
	reportPath := filepath.Join(dir, "summary-report.json")
	runFunc = func(_ context.Context, _ runsvc.Input) (runsvc.Report, error) {
		return runsvc.Report{
			PlannedTotal:    1,
			ExecutableTotal: 1,
			Executable: []runsvc.Task{
				{SourceLocale: "en", TargetLocale: "fr", SourcePath: "/s.json", TargetPath: "/t.json", EntryKey: "k", SourceText: "SECRET_SOURCE_BODY", ProfileName: "p"},
			},
			Batches:         []runsvc.BatchUsage{{TargetLocale: "fr", TargetPath: "/t.json", EntryKey: "k", TokenUsage: runsvc.TokenUsage{PromptTokens: 1, CompletionTokens: 2, TotalTokens: 3}}},
			PruneCandidates: []runsvc.PruneCandidate{{TargetPath: "/stale.json", EntryKey: "old"}},
		}, nil
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--output", reportPath})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run with summary artifact: %v", err)
	}

	content, err := os.ReadFile(reportPath)
	if err != nil {
		t.Fatalf("read report artifact: %v", err)
	}
	if strings.Contains(string(content), "SECRET_SOURCE_BODY") {
		t.Fatalf("summary artifact must not include source text")
	}
	var payload map[string]any
	if err := json.Unmarshal(content, &payload); err != nil {
		t.Fatalf("decode report artifact: %v", err)
	}
	if _, ok := payload["batches"]; ok {
		t.Fatalf("summary artifact must omit batches, got %+v", payload["batches"])
	}
	if _, ok := payload["executable"]; ok {
		t.Fatalf("summary artifact must omit executable list, got %v", payload["executable"])
	}
	if _, ok := payload["skipped"]; ok {
		t.Fatalf("summary artifact must omit skipped list, got %v", payload["skipped"])
	}
	if _, ok := payload["pruneCandidates"]; ok {
		t.Fatalf("summary artifact must omit pruneCandidates, got %v", payload["pruneCandidates"])
	}
	if got, ok := payload["pruneCandidateCount"].(float64); !ok || got != 1 {
		t.Fatalf("expected pruneCandidateCount=1, got %v", payload["pruneCandidateCount"])
	}
}

func TestLoadPrefilledEntriesFlatAndLocaleKeyed(t *testing.T) {
	dir := t.TempDir()

	flatPath := filepath.Join(dir, "flat.json")
	if err := os.WriteFile(flatPath, []byte(`{"hello":"bonjour"}`), 0o600); err != nil {
		t.Fatalf("write flat: %v", err)
	}
	flat, err := loadPrefilledEntries(flatPath)
	if err != nil {
		t.Fatalf("load flat: %v", err)
	}
	if len(flat.ByLocale) != 0 || flat.Flat["hello"] != "bonjour" {
		t.Fatalf("unexpected flat load: %+v", flat)
	}

	nestedPath := filepath.Join(dir, "nested.json")
	if err := os.WriteFile(nestedPath, []byte(`{"fr":{"hello":"bonjour"},"de":{"hello":"hallo"}}`), 0o600); err != nil {
		t.Fatalf("write nested: %v", err)
	}
	nested, err := loadPrefilledEntries(nestedPath)
	if err != nil {
		t.Fatalf("load nested: %v", err)
	}
	if len(nested.Flat) != 0 || nested.ByLocale["fr"]["hello"] != "bonjour" || nested.ByLocale["de"]["hello"] != "hallo" {
		t.Fatalf("unexpected nested load: %+v", nested)
	}

	mixedPath := filepath.Join(dir, "mixed.json")
	if err := os.WriteFile(mixedPath, []byte(`{"hello":"bonjour","fr":{"bye":"au revoir"}}`), 0o600); err != nil {
		t.Fatalf("write mixed: %v", err)
	}
	if _, err := loadPrefilledEntries(mixedPath); err == nil || !strings.Contains(err.Error(), "mixed") {
		t.Fatalf("expected mixed shape error, got %v", err)
	}
}

func TestRunDryRunResolvesPathsRelativeToConfigDirectory(t *testing.T) {
	configPath, _, targetPath := setupNestedConfigLocaleProject(t)
	if err := os.Remove(targetPath); err != nil {
		t.Fatalf("remove target before dry-run: %v", err)
	}

	otherCWD := t.TempDir()
	t.Chdir(otherCWD)

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--dry-run"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run command dry-run from foreign cwd with nested config: %v", err)
	}
	if !strings.Contains(out.String(), "dry_run=true") {
		t.Fatalf("expected dry-run output, got %q", out.String())
	}
	if _, statErr := os.Stat(targetPath); !os.IsNotExist(statErr) {
		t.Fatalf("expected no target file written in dry-run, stat err=%v", statErr)
	}
}

func TestRunDryRunFileFilterResolvesRelativeToConfigDirectory(t *testing.T) {
	configPath, _, targetPath := setupNestedConfigLocaleProject(t)
	if err := os.Remove(targetPath); err != nil && !os.IsNotExist(err) {
		t.Fatalf("remove target before dry-run: %v", err)
	}

	otherCWD := t.TempDir()
	t.Chdir(otherCWD)

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--dry-run", "--file", "src/locales/en/common.json"})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run command dry-run with relative --file from foreign cwd: %v", err)
	}
	if !strings.Contains(out.String(), "dry_run=true") {
		t.Fatalf("expected dry-run output, got %q", out.String())
	}
}

func newFakeGoogleTranslateServer(t *testing.T, requests *atomic.Int64) *httptest.Server {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if requests != nil {
			requests.Add(1)
		}
		var body struct {
			Q []string `json:"q"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		type translation struct {
			TranslatedText string `json:"translatedText"`
		}
		translations := make([]translation, len(body.Q))
		for i, q := range body.Q {
			translations[i] = translation{TranslatedText: strings.ToUpper(q)}
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"data": map[string]any{"translations": translations},
		})
	}))
	t.Cleanup(srv.Close)
	return srv
}

func newFakeOllamaChatServer(t *testing.T, content string) *httptest.Server {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{
			"id": "chatcmpl-test",
			"object": "chat.completion",
			"choices": [{"index": 0, "message": {"role": "assistant", "content": "` + content + `"}, "finish_reason": "stop"}],
			"usage": {"prompt_tokens": 12, "completion_tokens": 3, "total_tokens": 15}
		}`))
	}))
	t.Cleanup(srv.Close)
	return srv
}

func TestRunMTOnlyConfigTranslatesViaGoogle(t *testing.T) {
	dir := t.TempDir()
	t.Chdir(dir)

	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")
	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}

	const apiKeyEnv = "TEST_RUN_MT_ONLY_GOOGLE_API_KEY"
	t.Setenv(apiKeyEnv, "sentinel-google-key")

	var requests atomic.Int64
	server := newFakeGoogleTranslateServer(t, &requests)

	configPath := filepath.Join(dir, "i18n.jsonc")
	content := `{
	  "locales": {"source":"en","targets":["fr"]},
	  "buckets": {"ui":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(targetPath) + `"}]}},
	  "groups": {"default":{"targets":["fr"],"buckets":["ui"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini"}}},
	  "mt": {"profiles":{"google_default":{"provider":"google","api_key_env":"` + apiKeyEnv + `","base_url":"` + server.URL + `"}}},
	  "translation": {"default":{"type":"mt","profile":"google_default"}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	reportPath := filepath.Join(dir, "report.json")

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--output", reportPath})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run mt-only config: %v (output=%s)", err, out.String())
	}
	if !strings.Contains(out.String(), "succeeded=1 failed=0") {
		t.Fatalf("expected one succeeded task, got %q", out.String())
	}
	if got := requests.Load(); got != 1 {
		t.Fatalf("expected exactly 1 request to the fake Google server, got %d", got)
	}

	targetContent, err := os.ReadFile(targetPath)
	if err != nil {
		t.Fatalf("read target file: %v", err)
	}
	if !strings.Contains(string(targetContent), "HELLO") {
		t.Fatalf("expected MT-translated content in target file, got %q", string(targetContent))
	}

	lockPath := filepath.Join(dir, ".hyperlocalise.lock.json")
	if _, statErr := os.Stat(lockPath); statErr != nil {
		t.Fatalf("expected lock file to be created: %v", statErr)
	}

	reportBytes, err := os.ReadFile(reportPath)
	if err != nil {
		t.Fatalf("read report artifact: %v", err)
	}
	var payload map[string]any
	if err := json.Unmarshal(reportBytes, &payload); err != nil {
		t.Fatalf("decode report artifact: %v", err)
	}
	if payload["sourceChars"] != float64(5) || payload["translatedChars"] != float64(5) || payload["requestCount"] != float64(1) {
		t.Fatalf("expected run-level MT usage aggregate (sourceChars/translatedChars/requestCount), got %+v", payload)
	}
	byProfile, ok := payload["mtUsageByProfile"].(map[string]any)
	if !ok {
		t.Fatalf("expected mtUsageByProfile in report artifact, got %+v", payload)
	}
	googleUsage, ok := byProfile["google_default"].(map[string]any)
	if !ok {
		t.Fatalf("expected google_default profile usage in mtUsageByProfile, got %+v", byProfile)
	}
	if googleUsage["provider"] != "google" || googleUsage["sourceChars"] != float64(5) || googleUsage["translatedChars"] != float64(5) || googleUsage["requestCount"] != float64(1) {
		t.Fatalf("expected google_default usage to carry provider identity and counts, got %+v", googleUsage)
	}
	localeUsage, ok := payload["localeMTUsage"].(map[string]any)
	if !ok {
		t.Fatalf("expected localeMTUsage in report artifact, got %+v", payload)
	}
	if _, ok := localeUsage["fr"]; !ok {
		t.Fatalf("expected fr locale MT usage, got %+v", localeUsage)
	}
	if payload["promptTokens"] != float64(0) || payload["completionTokens"] != float64(0) || payload["totalTokens"] != float64(0) {
		t.Fatalf("expected zero LLM token usage for an MT-only run, got %+v", payload)
	}

	out2 := bytes.NewBuffer(nil)
	cmd2 := newRootCmd("")
	cmd2.SetOut(out2)
	cmd2.SetErr(out2)
	cmd2.SetArgs([]string{"run", "--config", configPath})
	if err := cmd2.Execute(); err != nil {
		t.Fatalf("second run (lock reuse): %v (output=%s)", err, out2.String())
	}
	if !strings.Contains(out2.String(), "skipped_by_lock=1") {
		t.Fatalf("expected second run to skip via lock reuse, got %q", out2.String())
	}
	if got := requests.Load(); got != 1 {
		t.Fatalf("expected no additional request to the fake Google server on lock reuse, got %d total", got)
	}
}

func TestRunMixedMTAndLLMConfig(t *testing.T) {
	dir := t.TempDir()
	t.Chdir(dir)

	mtSourcePath := filepath.Join(dir, "content", "ui", "en.json")
	mtTargetPath := filepath.Join(dir, "dist", "ui", "fr.json")
	llmSourcePath := filepath.Join(dir, "content", "docs", "en.json")
	llmTargetPath := filepath.Join(dir, "dist", "docs", "fr.json")
	for _, p := range []string{mtSourcePath, llmSourcePath} {
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			t.Fatalf("create source dir for %s: %v", p, err)
		}
	}
	if err := os.WriteFile(mtSourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write mt source file: %v", err)
	}
	if err := os.WriteFile(llmSourcePath, []byte(`{"greeting":"Hi there"}`), 0o600); err != nil {
		t.Fatalf("write llm source file: %v", err)
	}

	const apiKeyEnv = "TEST_RUN_MIXED_GOOGLE_API_KEY"
	t.Setenv(apiKeyEnv, "sentinel-google-key")
	googleServer := newFakeGoogleTranslateServer(t, nil)

	ollamaServer := newFakeOllamaChatServer(t, "BONJOUR-LLM")
	t.Setenv("OLLAMA_BASE_URL", ollamaServer.URL)
	t.Setenv("OLLAMA_API_KEY", "sentinel-ollama-key")

	configPath := filepath.Join(dir, "i18n.jsonc")
	content := `{
	  "locales": {"source":"en","targets":["fr"]},
	  "buckets": {
	    "ui": {"files":[{"from":"` + filepath.ToSlash(mtSourcePath) + `","to":"` + filepath.ToSlash(mtTargetPath) + `"}]},
	    "docs": {"files":[{"from":"` + filepath.ToSlash(llmSourcePath) + `","to":"` + filepath.ToSlash(llmTargetPath) + `"}]}
	  },
	  "groups": {
	    "mt-group": {"targets":["fr"],"buckets":["ui"]},
	    "llm-group": {"targets":["fr"],"buckets":["docs"]}
	  },
	  "llm": {"profiles":{"default":{"provider":"ollama","model":"test-model"}}},
	  "mt": {"profiles":{"google_default":{"provider":"google","api_key_env":"` + apiKeyEnv + `","base_url":"` + googleServer.URL + `"}}},
	  "translation": {
	    "default": {"type":"llm","profile":"default"},
	    "rules": [{"priority":100,"group":"mt-group","type":"mt","profile":"google_default"}]
	  }
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	reportPath := filepath.Join(dir, "report.json")

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--output", reportPath})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run mixed mt/llm config: %v (output=%s)", err, out.String())
	}
	if !strings.Contains(out.String(), "succeeded=2 failed=0") {
		t.Fatalf("expected both tasks to succeed, got %q", out.String())
	}

	mtContent, err := os.ReadFile(mtTargetPath)
	if err != nil {
		t.Fatalf("read mt target file: %v", err)
	}
	if !strings.Contains(string(mtContent), "HELLO") {
		t.Fatalf("expected MT-translated content in mt target file, got %q", string(mtContent))
	}
	llmContent, err := os.ReadFile(llmTargetPath)
	if err != nil {
		t.Fatalf("read llm target file: %v", err)
	}
	if !strings.Contains(string(llmContent), "BONJOUR-LLM") {
		t.Fatalf("expected LLM-translated content in llm target file, got %q", string(llmContent))
	}

	reportBytes, err := os.ReadFile(reportPath)
	if err != nil {
		t.Fatalf("read report artifact: %v", err)
	}
	var payload map[string]any
	if err := json.Unmarshal(reportBytes, &payload); err != nil {
		t.Fatalf("decode report artifact: %v", err)
	}

	if payload["promptTokens"] != float64(12) || payload["completionTokens"] != float64(3) || payload["totalTokens"] != float64(15) {
		t.Fatalf("expected LLM token usage from the ollama task, got %+v", payload)
	}
	if payload["sourceChars"] != float64(5) || payload["translatedChars"] != float64(5) || payload["requestCount"] != float64(1) {
		t.Fatalf("expected MT usage aggregate from the mt task, got %+v", payload)
	}
	byProfile, ok := payload["mtUsageByProfile"].(map[string]any)
	if !ok {
		t.Fatalf("expected mtUsageByProfile in report artifact, got %+v", payload)
	}
	googleUsage, ok := byProfile["google_default"].(map[string]any)
	if !ok {
		t.Fatalf("expected google_default profile usage in mtUsageByProfile, got %+v", byProfile)
	}
	if googleUsage["provider"] != "google" || googleUsage["sourceChars"] != float64(5) || googleUsage["translatedChars"] != float64(5) {
		t.Fatalf("expected google_default usage to carry provider identity and counts, got %+v", googleUsage)
	}
	if payload["sourceChars"] == payload["totalTokens"] {
		t.Fatalf("sanity check collided: sourceChars and totalTokens should be independently derived, got %+v", payload)
	}
}

func TestRunMissingMTCredentialFailsSafely(t *testing.T) {
	dir := t.TempDir()
	t.Chdir(dir)

	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")
	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}

	const missingEnv = "TEST_RUN_MISSING_MT_CREDENTIAL_GOOGLE_API_KEY"
	if _, ok := os.LookupEnv(missingEnv); ok {
		t.Fatalf("precondition failed: %s must not be set in the test environment", missingEnv)
	}

	configPath := filepath.Join(dir, "i18n.jsonc")
	content := `{
	  "locales": {"source":"en","targets":["fr"]},
	  "buckets": {"ui":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(targetPath) + `"}]}},
	  "groups": {"default":{"targets":["fr"],"buckets":["ui"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini"}}},
	  "mt": {"profiles":{"google_default":{"provider":"google","api_key_env":"` + missingEnv + `","base_url":"https://mt.example.invalid"}}},
	  "translation": {"default":{"type":"mt","profile":"google_default"}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath})

	err := cmd.Execute()
	if err == nil {
		t.Fatalf("expected run to fail when the MT credential env var is unset")
	}
	if !strings.Contains(err.Error(), missingEnv) {
		t.Fatalf("expected error to identify the missing env var %q, got %v", missingEnv, err)
	}
	if !strings.Contains(err.Error(), "is not set") {
		t.Fatalf("expected error to explain the env var is not set, got %v", err)
	}
	if _, statErr := os.Stat(targetPath); !os.IsNotExist(statErr) {
		t.Fatalf("expected no target file written when the run fails before execution, stat err=%v", statErr)
	}
}

func TestRunDeepLProfileRejectsNonStandardBaseURL(t *testing.T) {
	dir := t.TempDir()
	t.Chdir(dir)

	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")
	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}

	const apiKeyEnv = "TEST_RUN_DEEPL_BAD_BASE_URL_API_KEY"
	t.Setenv(apiKeyEnv, "sentinel-deepl-key")

	configPath := filepath.Join(dir, "i18n.jsonc")
	content := `{
	  "locales": {"source":"en","targets":["fr"]},
	  "buckets": {"ui":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(targetPath) + `"}]}},
	  "groups": {"default":{"targets":["fr"],"buckets":["ui"]}},
	  "llm": {"profiles":{"default":{"provider":"openai","model":"gpt-4.1-mini"}}},
	  "mt": {"profiles":{"deepl_default":{"provider":"deepl","api_key_env":"` + apiKeyEnv + `","base_url":"https://mt.example.invalid"}}},
	  "translation": {"default":{"type":"mt","profile":"deepl_default"}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath})

	err := cmd.Execute()
	if err == nil {
		t.Fatalf("expected run to fail for a non-standard DeepL base_url")
	}
	if !strings.Contains(err.Error(), "must be the DeepL Free or Pro base URL") {
		t.Fatalf("expected DeepL base_url validation error, got %v", err)
	}
	if _, statErr := os.Stat(targetPath); !os.IsNotExist(statErr) {
		t.Fatalf("expected no target file written when the run fails before execution, stat err=%v", statErr)
	}
}

func TestRunLegacyLLMOnlyConfigUnchanged(t *testing.T) {
	dir := t.TempDir()
	t.Chdir(dir)

	sourcePath := filepath.Join(dir, "content", "en", "strings.json")
	targetPath := filepath.Join(dir, "dist", "fr", "strings.json")
	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}

	ollamaServer := newFakeOllamaChatServer(t, "BONJOUR-LEGACY")
	t.Setenv("OLLAMA_BASE_URL", ollamaServer.URL)
	t.Setenv("OLLAMA_API_KEY", "sentinel-ollama-key")

	configPath := filepath.Join(dir, "i18n.jsonc")
	content := `{
	  "locales": {"source":"en","targets":["fr"]},
	  "buckets": {"ui":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(targetPath) + `"}]}},
	  "groups": {"default":{"targets":["fr"],"buckets":["ui"]}},
	  "llm": {"profiles":{"default":{"provider":"ollama","model":"test-model"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	reportPath := filepath.Join(dir, "report.json")

	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--output", reportPath})

	if err := cmd.Execute(); err != nil {
		t.Fatalf("run legacy llm-only config: %v (output=%s)", err, out.String())
	}
	if !strings.Contains(out.String(), "succeeded=1 failed=0") {
		t.Fatalf("expected one succeeded task, got %q", out.String())
	}

	targetContent, err := os.ReadFile(targetPath)
	if err != nil {
		t.Fatalf("read target file: %v", err)
	}
	if !strings.Contains(string(targetContent), "BONJOUR-LEGACY") {
		t.Fatalf("expected LLM-translated content in target file, got %q", string(targetContent))
	}

	reportBytes, err := os.ReadFile(reportPath)
	if err != nil {
		t.Fatalf("read report artifact: %v", err)
	}
	var payload map[string]any
	if err := json.Unmarshal(reportBytes, &payload); err != nil {
		t.Fatalf("decode report artifact: %v", err)
	}
	if payload["promptTokens"] != float64(12) || payload["completionTokens"] != float64(3) || payload["totalTokens"] != float64(15) {
		t.Fatalf("expected LLM token usage unchanged from the legacy path, got %+v", payload)
	}
	for _, field := range []string{"sourceChars", "translatedChars", "requestCount", "durationMs", "localeMTUsage", "mtUsageByProfile"} {
		if _, ok := payload[field]; ok {
			t.Fatalf("expected no MT usage field %q for an all-legacy-LLM run, got %+v", field, payload)
		}
	}
}

func TestWriteRunEntriesArtifact(t *testing.T) {
	path := filepath.Join(t.TempDir(), "out", "entries.json")
	entries := &runsvc.EntriesResult{
		SchemaVersion: runsvc.EntriesResultSchemaVersion,
		Files: []runsvc.EntriesResultFile{{
			Source: "en/page.html",
			Target: "fr/page.html",
			Locale: "fr",
			Entries: []runsvc.EntryResult{
				{Key: "html.p", Status: runsvc.EntryStatusTranslated, Value: "<b>Bonjour</b> & co"},
				{Key: "html.p.2", Status: runsvc.EntryStatusFailed, Error: &runsvc.EntryResultError{Code: runsvc.EntryErrorValidationFailed}},
			},
		}},
	}
	if err := writeRunEntriesArtifact(path, entries); err != nil {
		t.Fatalf("write: %v", err)
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read: %v", err)
	}
	if !strings.Contains(string(raw), `"value": "<b>Bonjour</b> & co"`) {
		t.Fatalf("values must not be HTML-escaped: %s", raw)
	}
	var got runsvc.EntriesResult
	if err := json.Unmarshal(raw, &got); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if got.SchemaVersion != runsvc.EntriesResultSchemaVersion || len(got.Files) != 1 || len(got.Files[0].Entries) != 2 || got.Files[0].Entries[1].Error.Code != runsvc.EntryErrorValidationFailed {
		t.Fatalf("decoded = %+v", got)
	}

	// A run that produced no result still leaves a valid, empty document.
	if err := writeRunEntriesArtifact(path, nil); err != nil {
		t.Fatalf("write empty: %v", err)
	}
	raw, err = os.ReadFile(path)
	if err != nil {
		t.Fatalf("read empty: %v", err)
	}
	if !strings.Contains(string(raw), `"files": []`) {
		t.Fatalf("empty document = %s", raw)
	}
}

func TestRunOutputEntriesWrittenWhenRunFails(t *testing.T) {
	dir := t.TempDir()
	t.Chdir(dir)
	sourcePath := filepath.Join(dir, "content", "en", "page.html")
	targetPath := filepath.Join(dir, "dist", "fr", "page.html")
	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	page := `<html><body><p>Get the <b>app</b>.</p><p>2026</p><img src="a.png" alt="App Store"></body></html>`
	if err := os.WriteFile(sourcePath, []byte(page), 0o600); err != nil {
		t.Fatalf("write source: %v", err)
	}
	// The model answers every request the same way, dropping the <b> placeholder.
	server := newFakeOllamaChatServer(t, "BONJOUR")
	t.Setenv("OLLAMA_BASE_URL", server.URL)
	t.Setenv("OLLAMA_API_KEY", "sentinel-ollama-key")
	configPath := filepath.Join(dir, "i18n.jsonc")
	content := `{
	  "locales": {"source":"en","targets":["fr"]},
	  "buckets": {"web":{"files":[{"from":"` + filepath.ToSlash(sourcePath) + `","to":"` + filepath.ToSlash(targetPath) + `"}]}},
	  "groups": {"default":{"targets":["fr"],"buckets":["web"]}},
	  "llm": {"profiles":{"default":{"provider":"ollama","model":"test-model"}}}
	}`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	entriesPath := filepath.Join(dir, "out", "entries.json")
	cmd := newRootCmd("")
	out := bytes.NewBuffer(nil)
	cmd.SetOut(out)
	cmd.SetErr(out)
	cmd.SetArgs([]string{"run", "--config", configPath, "--progress", "off", "--output-entries", entriesPath})
	if err := cmd.Execute(); err == nil {
		t.Fatalf("expected the run to fail, output=%s", out.String())
	}

	raw, err := os.ReadFile(entriesPath)
	if err != nil {
		t.Fatalf("entries file not written on a failed run: %v", err)
	}
	var result runsvc.EntriesResult
	if err := json.Unmarshal(raw, &result); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if result.SchemaVersion != runsvc.EntriesResultSchemaVersion || len(result.Files) != 1 {
		t.Fatalf("result = %s", raw)
	}
	file := result.Files[0]
	if file.Locale != "fr" || file.Source != "content/en/page.html" || file.Target != "dist/fr/page.html" {
		t.Fatalf("file = %+v", file)
	}
	got := map[string]runsvc.EntryResult{}
	for _, entry := range file.Entries {
		got[entry.Key] = entry
	}
	if sentence := got["html.body.p"]; sentence.Status != runsvc.EntryStatusFailed || sentence.Error == nil || sentence.Error.Code != runsvc.EntryErrorValidationFailed {
		t.Fatalf("sentence = %+v (%s)", sentence, raw)
	}
	if year := got["html.body.p.2"]; year.Status != runsvc.EntryStatusCopied || year.Value != "2026" {
		t.Fatalf("2026 = %+v (%s)", year, raw)
	}
	if alt := got["html.body.img.alt"]; alt.Status != runsvc.EntryStatusTranslated || alt.Value != "BONJOUR" {
		t.Fatalf("alt = %+v (%s)", alt, raw)
	}
}

// The --output-entries document is a contract with other programs. The golden file
// tests/hl-run/entries-v1.json fixes every field name, its order and how values are escaped; the
// web app parses the same file. A change here needs a schema decision.
func TestRunEntriesArtifactGolden(t *testing.T) {
	entries := &runsvc.EntriesResult{
		SchemaVersion: runsvc.EntriesResultSchemaVersion,
		Files: []runsvc.EntriesResultFile{{
			Source: "content/en/page.html",
			Target: "dist/fr/page.html",
			Locale: "fr",
			Entries: []runsvc.EntryResult{
				{Key: "html.body.p", Status: runsvc.EntryStatusTranslated, Value: "Obtenez l'\x1eHLHTPH_0420179F52CD_0\x1fapp\x1eHLHTPH_8D478171BE62_1\x1f & <co>"},
				{Key: "html.body.p.2", Status: runsvc.EntryStatusReused, Value: "Télécharger"},
				{Key: "html.body.p.3", Status: runsvc.EntryStatusCopied, Value: "2026"},
				{Key: "html.body.p.4", Status: runsvc.EntryStatusFailed, Error: &runsvc.EntryResultError{Code: runsvc.EntryErrorRenderFallback, Message: "the file was written with the source text"}},
				{Key: "html.body.p.5", Status: runsvc.EntryStatusPending},
				{Key: "html.body.p.6", Status: runsvc.EntryStatusSkipped},
				{Key: "html.body.p.7", Status: runsvc.EntryStatusFailed, Error: &runsvc.EntryResultError{Code: runsvc.EntryErrorTranslationFailed, Reason: "model_rate_limited", Message: "429"}},
			},
		}},
		UnusedPrefills:   []runsvc.UnusedPrefills{{Keys: []string{"html.old"}}, {Locale: "fr", Keys: []string{"html.p.3"}}},
		RejectedPrefills: []runsvc.UnusedPrefills{{Locale: "fr", Keys: []string{"html.body.p"}}},
	}
	path := filepath.Join(t.TempDir(), "entries.json")
	if err := writeRunEntriesArtifact(path, entries); err != nil {
		t.Fatalf("write: %v", err)
	}
	got, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	// Shared with the web app's reader (src/lib/translation/hl-run-entries.test.ts).
	wantBytes, err := os.ReadFile(filepath.Join("..", "..", "..", "tests", "hl-run", "entries-v1.json"))
	if err != nil {
		t.Fatal(err)
	}
	want := string(wantBytes)
	if string(got) != want {
		t.Fatalf("entries document changed:\n%s", got)
	}
}

// Statuses and error codes are part of the contract too.
func TestRunEntriesContractValues(t *testing.T) {
	statuses := []string{runsvc.EntryStatusTranslated, runsvc.EntryStatusReused, runsvc.EntryStatusCopied, runsvc.EntryStatusFailed, runsvc.EntryStatusPending, runsvc.EntryStatusSkipped}
	if got := strings.Join(statuses, ","); got != "translated,reused,copied,failed,pending,skipped" {
		t.Fatalf("statuses = %s", got)
	}
	codes := []string{runsvc.EntryErrorValidationFailed, runsvc.EntryErrorTranslationFailed, runsvc.EntryErrorRenderFallback, runsvc.EntryErrorWriteFailed, runsvc.EntryErrorNotWritten}
	if got := strings.Join(codes, ","); got != "validation_failed,translation_failed,render_fallback,write_failed,not_written" {
		t.Fatalf("codes = %s", got)
	}
	if runsvc.EntriesResultSchemaVersion != 1 {
		t.Fatalf("schema version = %d", runsvc.EntriesResultSchemaVersion)
	}
}

func TestRunShowsTheModelTheExamplesFile(t *testing.T) {
	path := filepath.Join(t.TempDir(), "examples.json")
	if err := os.WriteFile(path, []byte(`{"fr":{"hello":[{"source":"Hello there","target":"Bonjour à tous"}]}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	examples, err := loadExamples(path)
	if err != nil || examples["fr"]["hello"][0].Target != "Bonjour à tous" {
		t.Fatalf("got %+v %v", examples, err)
	}
	if examples, err := loadExamples(""); err != nil || examples != nil {
		t.Fatalf("no file: got %+v %v", examples, err)
	}
	if err := os.WriteFile(path, []byte(`{"fr":"hello"}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := loadExamples(path); err == nil || !strings.Contains(err.Error(), "--examples") {
		t.Fatalf("a broken file must name the flag, got %v", err)
	}
}
