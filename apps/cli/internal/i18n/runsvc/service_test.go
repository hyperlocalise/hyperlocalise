package runsvc

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/apps/cli/internal/i18n/lockfile"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/promptctx"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translator"
	"github.com/hyperlocalise/hyperlocalise/pkg/i18nconfig"
)

func TestRunUsesConfiguredWorkersWhenProvided(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"a":"A","b":"B","c":"C"}`), nil
		case targetPath:
			return []byte(`{}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}
	svc.numCPU = func() int { return 1 }

	var mu sync.Mutex
	active := 0
	maxActive := 0
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		mu.Lock()
		active++
		if active > maxActive {
			maxActive = active
		}
		mu.Unlock()

		time.Sleep(20 * time.Millisecond)

		mu.Lock()
		active--
		mu.Unlock()
		return strings.ToUpper(req.Source), nil
	}

	_, err := svc.Run(context.Background(), Input{Workers: 3})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}
	if maxActive < 2 {
		t.Fatalf("expected parallel execution with explicit workers, max active=%d", maxActive)
	}
}

func TestRunDefaultsWorkersToNumCPUWhenUnset(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"a":"A","b":"B","c":"C"}`), nil
		case targetPath:
			return []byte(`{}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}
	svc.numCPU = func() int { return 1 }

	var mu sync.Mutex
	active := 0
	maxActive := 0
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		mu.Lock()
		active++
		if active > maxActive {
			maxActive = active
		}
		mu.Unlock()

		time.Sleep(20 * time.Millisecond)

		mu.Lock()
		active--
		mu.Unlock()
		return strings.ToUpper(req.Source), nil
	}

	_, err := svc.Run(context.Background(), Input{})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}
	if maxActive != 1 {
		t.Fatalf("expected single worker from numCPU default, max active=%d", maxActive)
	}
}

func TestRunRejectsEnabledRemoteCache(t *testing.T) {
	svc := newTestService()
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig("/tmp/source.json", "/tmp/out.json")
		cfg.Cache.Enabled = true
		cfg.Cache.Endpoint = "dns:///cache.internal:443"
		cfg.Cache.ProjectKeyEnv = "HYPERLOCALISE_CACHE_PROJECT_KEY"
		return &cfg, nil
	}

	_, err := svc.Run(context.Background(), Input{})
	if err == nil {
		t.Fatal("expected error for enabled remote cache")
	}
	if got := err.Error(); got != "remote cache client not yet implemented" {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestRunLegacyProfilePromptMapsToSystemPrompt(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"hello":"Hello"}`), nil
		case targetPath:
			return []byte(`{}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}

	var gotSystemPrompt string
	var gotUserPrompt string
	var gotRuntimeContext string
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		gotSystemPrompt = req.SystemPrompt
		gotUserPrompt = req.UserPrompt
		gotRuntimeContext = req.RuntimeContext
		return "Bonjour", nil
	}

	report, err := svc.Run(context.Background(), Input{})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}
	if !strings.HasPrefix(gotSystemPrompt, "Translate en to fr: Hello") {
		t.Fatalf("expected legacy prompt mapped to system prompt, got %q", gotSystemPrompt)
	}
	if !strings.Contains(gotRuntimeContext, "Entry key: hello") {
		t.Fatalf("expected entry key in runtime context, got %q", gotRuntimeContext)
	}
	if gotUserPrompt != "" {
		t.Fatalf("expected empty user prompt when not configured, got %q", gotUserPrompt)
	}
	if len(report.Warnings) == 0 || !strings.Contains(strings.Join(report.Warnings, "\n"), "legacy_prompt profile=default") {
		t.Fatalf("expected legacy prompt warning, got %+v", report.Warnings)
	}
}

func TestRunSystemPromptOverridesLegacyPrompt(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		profile := cfg.LLM.Profiles["default"]
		profile.SystemPrompt = "System translate {{source}}->{{target}}: {{input}}"
		cfg.LLM.Profiles["default"] = profile
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"hello":"Hello"}`), nil
		case targetPath:
			return []byte(`{}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}

	var gotSystemPrompt string
	var gotRuntimeContext string
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		gotSystemPrompt = req.SystemPrompt
		gotRuntimeContext = req.RuntimeContext
		return "Bonjour", nil
	}

	report, err := svc.Run(context.Background(), Input{})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}
	if !strings.HasPrefix(gotSystemPrompt, "System translate en->fr: Hello") {
		t.Fatalf("expected explicit system prompt precedence, got %q", gotSystemPrompt)
	}
	if !strings.Contains(gotRuntimeContext, "Entry key: hello") {
		t.Fatalf("expected entry key in runtime context, got %q", gotRuntimeContext)
	}
	if strings.Contains(strings.Join(report.Warnings, "\n"), "legacy_prompt profile=default") {
		t.Fatalf("did not expect legacy prompt warning when system_prompt is set, got %+v", report.Warnings)
	}
}

func TestRunPromptAndUserPromptNoLegacyWarningAndUsesUserPrompt(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		profile := cfg.LLM.Profiles["default"]
		profile.UserPrompt = "Custom user {{target}}: {{input}}"
		cfg.LLM.Profiles["default"] = profile
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"hello":"Hello"}`), nil
		case targetPath:
			return []byte(`{}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}

	var gotSystemPrompt string
	var gotUserPrompt string
	var gotRuntimeContext string
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		gotSystemPrompt = req.SystemPrompt
		gotUserPrompt = req.UserPrompt
		gotRuntimeContext = req.RuntimeContext
		return "Bonjour", nil
	}

	report, err := svc.Run(context.Background(), Input{})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}
	if !strings.HasPrefix(gotSystemPrompt, "Translate en to fr: Hello") {
		t.Fatalf("expected legacy prompt to remain system fallback, got %q", gotSystemPrompt)
	}
	if !strings.Contains(gotRuntimeContext, "Entry key: hello") {
		t.Fatalf("expected entry key in runtime context, got %q", gotRuntimeContext)
	}
	if gotUserPrompt != "Custom user fr: Hello" {
		t.Fatalf("expected rendered user prompt, got %q", gotUserPrompt)
	}
	if strings.Contains(strings.Join(report.Warnings, "\n"), "legacy_prompt profile=default") {
		t.Fatalf("did not expect legacy warning when user_prompt is set, got %+v", report.Warnings)
	}
}

func TestRunLegacyPromptWarningDedupesByProfile(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		return &config.I18NConfig{
			Locales: config.LocaleConfig{Source: "en", Targets: []string{"fr"}},
			Buckets: map[string]config.BucketConfig{
				"ui": {
					Files: []config.BucketFileMapping{{From: sourcePath, To: targetPath}},
				},
			},
			Groups: map[string]config.GroupConfig{
				"group_a": {Targets: []string{"fr"}, Buckets: []string{"ui"}},
				"group_b": {Targets: []string{"fr"}, Buckets: []string{"ui"}},
				"group_c": {Targets: []string{"fr"}, Buckets: []string{"ui"}},
			},
			LLM: config.LLMConfig{
				Profiles: map[string]config.LLMProfile{
					"default": {Provider: "openai", Model: "gpt-4.1-mini", Prompt: "default {{input}}"},
					"p1":      {Provider: "openai", Model: "gpt-4.1-mini", Prompt: "p1 {{input}}"},
					"p2":      {Provider: "openai", Model: "gpt-4.1-mini", Prompt: "p2 {{input}}"},
				},
				Rules: []config.LLMRule{
					{Priority: 100, Group: "group_a", Profile: "p1"},
					{Priority: 100, Group: "group_b", Profile: "p1"},
					{Priority: 100, Group: "group_c", Profile: "p2"},
				},
			},
		}, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"a":"A","b":"B"}`), nil
		case targetPath:
			return []byte(`{}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		return "FR(" + req.Source + ")", nil
	}

	report, err := svc.Run(context.Background(), Input{})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}
	warnings := strings.Join(report.Warnings, "\n")
	if !strings.Contains(warnings, "legacy_prompt profile=p1") {
		t.Fatalf("expected p1 warning, got %+v", report.Warnings)
	}
	if !strings.Contains(warnings, "legacy_prompt profile=p2") {
		t.Fatalf("expected p2 warning, got %+v", report.Warnings)
	}
	if strings.Count(warnings, "legacy_prompt profile=p1") != 1 {
		t.Fatalf("expected deduped warning for p1, got %+v", report.Warnings)
	}
	if strings.Count(warnings, "legacy_prompt profile=p2") != 1 {
		t.Fatalf("expected deduped warning for p2, got %+v", report.Warnings)
	}
}

func TestRunReportExecutableOmitsLegacyPromptField(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		profile := cfg.LLM.Profiles["default"]
		profile.SystemPrompt = "System {{input}}"
		profile.UserPrompt = "User {{input}}"
		cfg.LLM.Profiles["default"] = profile
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"hello":"Hello"}`), nil
		case targetPath:
			return []byte(`{}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		return "Bonjour", nil
	}

	report, err := svc.Run(context.Background(), Input{})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}
	if len(report.Executable) != 1 {
		t.Fatalf("expected one executable task, got %d", len(report.Executable))
	}

	raw, err := json.Marshal(report.Executable[0])
	if err != nil {
		t.Fatalf("marshal task json: %v", err)
	}
	var payload map[string]any
	if err := json.Unmarshal(raw, &payload); err != nil {
		t.Fatalf("unmarshal task json: %v", err)
	}
	if _, ok := payload["prompt"]; ok {
		t.Fatalf("expected prompt field removed from task json, got %s", string(raw))
	}
	if _, ok := payload["systemPrompt"]; !ok {
		t.Fatalf("expected systemPrompt field in task json, got %s", string(raw))
	}
	if _, ok := payload["userPrompt"]; !ok {
		t.Fatalf("expected userPrompt field in task json, got %s", string(raw))
	}
}

func TestRunFailsWhenSourceFileMissing(t *testing.T) {
	svc := newTestService()
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig("/tmp/missing.json", "/tmp/out.json")
		return &cfg, nil
	}
	svc.readFile = func(_ string) ([]byte, error) {
		return nil, os.ErrNotExist
	}

	_, err := svc.Run(context.Background(), Input{})
	if err == nil {
		t.Fatalf("expected planning error")
	}
}

func TestRunFailsOnUnsupportedSourceFormat(t *testing.T) {
	svc := newTestService()
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig("/tmp/source.xyz", "/tmp/out.json")
		return &cfg, nil
	}
	svc.readFile = func(_ string) ([]byte, error) {
		return []byte(`hello = "world"`), nil
	}

	_, err := svc.Run(context.Background(), Input{})
	if err == nil || !strings.Contains(err.Error(), "unsupported file extension") {
		t.Fatalf("expected unsupported extension error, got %v", err)
	}
}

func TestResolveProfileRulePriorityWithDefaultFallback(t *testing.T) {
	cfg := testConfig("/tmp/source.json", "/tmp/out.json")
	cfg.LLM.Profiles["fast"] = config.LLMProfile{Provider: "openai", Model: "fast-model", Prompt: "fast {{input}}"}
	cfg.LLM.Rules = []config.LLMRule{
		{Priority: 1, Group: "default", Profile: "default"},
		{Priority: 100, Group: "default", Profile: "fast"},
	}

	profileName, profile, err := resolveProfile(&cfg, "default")
	if err != nil {
		t.Fatalf("resolve profile: %v", err)
	}
	if profileName != "fast" || profile.Model != "fast-model" {
		t.Fatalf("unexpected profile resolved: name=%s model=%s", profileName, profile.Model)
	}

	profileName, profile, err = resolveProfile(&cfg, "unknown")
	if err != nil {
		t.Fatalf("resolve fallback profile: %v", err)
	}
	if profileName != "default" || profile.Model != "gpt-4.1-mini" {
		t.Fatalf("expected default fallback profile, got name=%s model=%s", profileName, profile.Model)
	}
}

func TestRunAppliesLockFilterByTargetAndEntry(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"a":"A","b":"B"}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}
	svc.loadLock = func(_ string) (*lockfile.File, error) {
		return &lockfile.File{RunCompleted: map[string]lockfile.RunCompletion{taskIdentity(targetPath, "a"): {SourceHash: hashSourceText("A")}}}, nil
	}

	report, err := svc.Run(context.Background(), Input{DryRun: true})
	if err != nil {
		t.Fatalf("run dry-run: %v", err)
	}

	if report.PlannedTotal != 2 || report.SkippedByLock != 1 || report.ExecutableTotal != 1 {
		t.Fatalf("unexpected plan totals: %+v", report)
	}
	if len(report.Executable) != 1 || report.Executable[0].EntryKey != "b" {
		t.Fatalf("unexpected executable tasks: %+v", report.Executable)
	}
}

func TestApplyMaxTranslationsLimit(t *testing.T) {
	tasks := []Task{
		{EntryKey: "a"},
		{EntryKey: "b"},
		{EntryKey: "c"},
	}
	limited, deferred := applyMaxTranslationsLimit(tasks, 2)
	if deferred != 1 || len(limited) != 2 || limited[0].EntryKey != "a" || limited[1].EntryKey != "b" {
		t.Fatalf("unexpected limit result: limited=%+v deferred=%d", limited, deferred)
	}
	unlimited, deferred := applyMaxTranslationsLimit(tasks, 0)
	if deferred != 0 || len(unlimited) != 3 {
		t.Fatalf("expected unlimited when max=0, got limited=%d deferred=%d", len(unlimited), deferred)
	}
}

func TestRunMaxTranslationsDefersRemainingAndContinuesWithoutForce(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	files := map[string][]byte{
		sourcePath: []byte(`{"a":"A","b":"B","c":"C"}`),
		targetPath: []byte(`{}`),
	}
	var lockState lockfile.File
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		content, ok := files[path]
		if !ok {
			return nil, os.ErrNotExist
		}
		return content, nil
	}
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		files[path] = append([]byte(nil), content...)
		return nil
	})
	svc.loadLock = func(_ string) (*lockfile.File, error) {
		cloned := lockState
		if cloned.RunCompleted == nil {
			cloned.RunCompleted = map[string]lockfile.RunCompletion{}
		}
		if cloned.RunCheckpoint == nil {
			cloned.RunCheckpoint = map[string]lockfile.RunCheckpoint{}
		}
		return &cloned, nil
	}
	svc.saveLock = func(_ string, f lockfile.File) error {
		lockState = f
		return nil
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		return strings.ToUpper(req.Source), nil
	}

	first, err := svc.Run(context.Background(), Input{MaxTranslations: 2})
	if err != nil {
		t.Fatalf("first page: %v", err)
	}
	if first.ExecutableTotal != 2 || first.DeferredByLimit != 1 || first.Succeeded != 2 {
		t.Fatalf("unexpected first page report: %+v", first)
	}
	if len(first.Executable) != 2 {
		t.Fatalf("expected 2 executable tasks on first page, got %d", len(first.Executable))
	}

	second, err := svc.Run(context.Background(), Input{MaxTranslations: 2})
	if err != nil {
		t.Fatalf("second page: %v", err)
	}
	if second.SkippedByLock != 2 || second.ExecutableTotal != 1 || second.DeferredByLimit != 0 || second.Succeeded != 1 {
		t.Fatalf("unexpected second page report: %+v", second)
	}
	if len(second.Executable) != 1 || second.Executable[0].EntryKey != "c" {
		t.Fatalf("unexpected second page executable: %+v", second.Executable)
	}

	var payload map[string]string
	if err := json.Unmarshal(files[targetPath], &payload); err != nil {
		t.Fatalf("decode target: %v", err)
	}
	if payload["a"] != "A" || payload["b"] != "B" || payload["c"] != "C" {
		t.Fatalf("unexpected merged target after pagination: %+v", payload)
	}
}

func TestRunMaxTranslationsWithForceRedoesHeadOfQueue(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	files := map[string][]byte{
		sourcePath: []byte(`{"a":"A","b":"B","c":"C"}`),
		targetPath: []byte(`{}`),
	}
	var lockState lockfile.File
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		content, ok := files[path]
		if !ok {
			return nil, os.ErrNotExist
		}
		return content, nil
	}
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		files[path] = append([]byte(nil), content...)
		return nil
	})
	svc.loadLock = func(_ string) (*lockfile.File, error) {
		cloned := lockState
		if cloned.RunCompleted == nil {
			cloned.RunCompleted = map[string]lockfile.RunCompletion{}
		}
		if cloned.RunCheckpoint == nil {
			cloned.RunCheckpoint = map[string]lockfile.RunCheckpoint{}
		}
		return &cloned, nil
	}
	svc.saveLock = func(_ string, f lockfile.File) error {
		lockState = f
		return nil
	}
	var translatedMu sync.Mutex
	translated := map[string]int{}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		translatedMu.Lock()
		translated[req.Source]++
		translatedMu.Unlock()
		return strings.ToUpper(req.Source), nil
	}

	if _, err := svc.Run(context.Background(), Input{MaxTranslations: 2}); err != nil {
		t.Fatalf("first page: %v", err)
	}
	second, err := svc.Run(context.Background(), Input{Force: true, MaxTranslations: 2})
	if err != nil {
		t.Fatalf("forced second page: %v", err)
	}
	if second.ExecutableTotal != 2 || second.DeferredByLimit != 1 {
		t.Fatalf("unexpected forced page report: %+v", second)
	}
	if translated["A"] != 2 || translated["B"] != 2 || translated["C"] != 0 {
		t.Fatalf("expected force+limit to redo head keys only, got %+v", translated)
	}
}

func TestRunRejectsNegativeMaxTranslations(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		if path == sourcePath {
			return []byte(`{"a":"A"}`), nil
		}
		return nil, os.ErrNotExist
	}

	_, err := svc.Run(context.Background(), Input{MaxTranslations: -1})
	if err == nil || !strings.Contains(err.Error(), "invalid max translations") {
		t.Fatalf("expected invalid max translations error, got %v", err)
	}
}

func TestRunDoesNotSkipWhenSourceTextChanges(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"hello":"Hello World"}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}
	svc.loadLock = func(_ string) (*lockfile.File, error) {
		return &lockfile.File{RunCompleted: map[string]lockfile.RunCompletion{taskIdentity(targetPath, "hello"): {SourceHash: hashSourceText("Hello")}}}, nil
	}

	report, err := svc.Run(context.Background(), Input{DryRun: true})
	if err != nil {
		t.Fatalf("run dry-run: %v", err)
	}

	if report.SkippedByLock != 0 || report.ExecutableTotal != 1 {
		t.Fatalf("expected changed source to be executable, got %+v", report)
	}
}

func TestRunTranslatesOnlyModifiedKeyForJSONWithLockState(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"title":"Title","cta":"New CTA"}`), nil
		case targetPath:
			return []byte(`{"title":"Titre","cta":"Ancien CTA"}`), nil
		default:
			return nil, os.ErrNotExist
		}
	}
	svc.loadLock = func(_ string) (*lockfile.File, error) {
		return &lockfile.File{RunCompleted: map[string]lockfile.RunCompletion{
			taskIdentity(targetPath, "title"): {SourceHash: hashSourceText("Title")},
			taskIdentity(targetPath, "cta"):   {SourceHash: hashSourceText("Old CTA")},
		}}, nil
	}

	var translated []string
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		translated = append(translated, req.Source)
		return "Nouvel CTA", nil
	}

	var written []byte
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		if path != targetPath {
			t.Fatalf("unexpected write path %q", path)
		}
		written = append([]byte(nil), content...)
		return nil
	})

	report, err := svc.Run(context.Background(), Input{})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}
	if report.SkippedByLock != 1 || report.ExecutableTotal != 1 {
		t.Fatalf("expected one lock skip and one executable task, got %+v", report)
	}
	if len(translated) != 1 || translated[0] != "New CTA" {
		t.Fatalf("expected only modified key translation call, got %v", translated)
	}

	var payload map[string]string
	if err := json.Unmarshal(written, &payload); err != nil {
		t.Fatalf("decode written json: %v", err)
	}
	if payload["title"] != "Titre" {
		t.Fatalf("expected unchanged key preserved, got %q", payload["title"])
	}
	if payload["cta"] != "Nouvel CTA" {
		t.Fatalf("expected modified key translated, got %q", payload["cta"])
	}
}

func TestRunForceBypassesLockFilter(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"a":"A","b":"B"}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}
	svc.loadLock = func(_ string) (*lockfile.File, error) {
		return &lockfile.File{
			RunCompleted: map[string]lockfile.RunCompletion{
				taskIdentity(targetPath, "a"): {SourceHash: hashSourceText("A")},
				taskIdentity(targetPath, "b"): {SourceHash: hashSourceText("B")},
			},
		}, nil
	}

	report, err := svc.Run(context.Background(), Input{DryRun: true, Force: true})
	if err != nil {
		t.Fatalf("run dry-run force: %v", err)
	}

	if report.PlannedTotal != 2 || report.SkippedByLock != 0 || report.ExecutableTotal != 2 {
		t.Fatalf("expected force run to execute all tasks, got %+v", report)
	}
	if len(report.Skipped) != 0 {
		t.Fatalf("expected no skipped tasks with force, got %+v", report.Skipped)
	}
}

func TestRunDryRunSkipsWrites(t *testing.T) {
	writeCount := 0
	lockSaveCount := 0

	svc := newTestService()
	svc.writeFile = serialWriteFile(func(_ string, _ []byte) error {
		writeCount++
		return nil
	})
	svc.saveLock = func(_ string, _ lockfile.File) error {
		lockSaveCount++
		return nil
	}

	_, err := svc.Run(context.Background(), Input{DryRun: true})
	if err != nil {
		t.Fatalf("run dry-run: %v", err)
	}
	if writeCount != 0 {
		t.Fatalf("expected no writes in dry-run, got %d", writeCount)
	}
	if lockSaveCount != 0 {
		t.Fatalf("expected no lock writes in dry-run, got %d", lockSaveCount)
	}
}

func TestRunEmitsPlannedAndCompletedEventsInDryRun(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"a":"A","b":"B"}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}

	events := make([]Event, 0, 4)
	report, err := svc.Run(context.Background(), Input{
		DryRun: true,
		OnEvent: func(event Event) {
			events = append(events, event)
		},
	})
	if err != nil {
		t.Fatalf("run dry-run with events: %v", err)
	}
	if report.ExecutableTotal != 2 {
		t.Fatalf("unexpected executable total: %+v", report)
	}
	if len(events) < 3 {
		t.Fatalf("expected at least 3 events, got %d", len(events))
	}
	if events[0].Kind != EventPhase || events[0].Phase != PhasePlanning {
		t.Fatalf("unexpected first event: %+v", events[0])
	}

	foundPlanned := false
	foundCompleted := false
	for _, event := range events {
		if event.Kind == EventPlanned {
			foundPlanned = true
			if event.PlannedTotal != 2 || event.ExecutableTotal != 2 || event.SkippedByLock != 0 {
				t.Fatalf("unexpected planned event payload: %+v", event)
			}
		}
		if event.Kind == EventCompleted {
			foundCompleted = true
		}
	}
	if !foundPlanned {
		t.Fatalf("expected planned event, got %+v", events)
	}
	if !foundCompleted {
		t.Fatalf("expected completed event, got %+v", events)
	}
}

func TestRunNoExecutableDoesNotEmitExecutingPhaseWithoutPruneCandidates(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"a":"A"}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}
	svc.loadLock = func(_ string) (*lockfile.File, error) {
		return &lockfile.File{
			RunCompleted: map[string]lockfile.RunCompletion{
				taskIdentity(targetPath, "a"): {SourceHash: hashSourceText("A")},
			},
		}, nil
	}
	svc.translate = func(_ context.Context, _ translator.Request) (string, error) {
		t.Fatalf("did not expect translation call with zero executable tasks")
		return "", nil
	}

	events := make([]Event, 0, 4)
	report, err := svc.Run(context.Background(), Input{
		OnEvent: func(event Event) {
			events = append(events, event)
		},
	})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}
	if report.ExecutableTotal != 0 {
		t.Fatalf("expected zero executable tasks, got %+v", report)
	}
	for _, event := range events {
		if event.Kind == EventPhase && event.Phase == PhaseExecuting {
			t.Fatalf("did not expect %q phase event, got %+v", PhaseExecuting, events)
		}
	}
}

func TestRunNoExecutableDoesNotEmitExecutingPhaseWithPruneCandidates(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"hello":"Hello"}`), nil
		case targetPath:
			return []byte(`{"hello":"Bonjour","legacy":"Legacy"}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}
	svc.loadLock = func(_ string) (*lockfile.File, error) {
		return &lockfile.File{
			RunCompleted: map[string]lockfile.RunCompletion{
				taskIdentity(targetPath, "hello"): {SourceHash: hashSourceText("Hello")},
			},
		}, nil
	}
	svc.translate = func(_ context.Context, _ translator.Request) (string, error) {
		t.Fatalf("did not expect translation call with zero executable tasks")
		return "", nil
	}

	events := make([]Event, 0, 8)
	report, err := svc.Run(context.Background(), Input{
		Prune: true,
		OnEvent: func(event Event) {
			events = append(events, event)
		},
	})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}
	if report.ExecutableTotal != 0 {
		t.Fatalf("expected zero executable tasks, got %+v", report)
	}
	if len(report.PruneCandidates) != 1 {
		t.Fatalf("expected one prune candidate, got %+v", report.PruneCandidates)
	}

	foundScanningPrune := false
	foundFinalizing := false
	for _, event := range events {
		if event.Kind != EventPhase {
			continue
		}
		if event.Phase == PhaseExecuting {
			t.Fatalf("did not expect %q phase event, got %+v", PhaseExecuting, events)
		}
		if event.Phase == PhaseScanningPrune {
			foundScanningPrune = true
		}
		if event.Phase == PhaseFinalizingOutput {
			foundFinalizing = true
		}
	}
	if !foundScanningPrune {
		t.Fatalf("expected %q phase event, got %+v", PhaseScanningPrune, events)
	}
	if !foundFinalizing {
		t.Fatalf("expected %q phase event, got %+v", PhaseFinalizingOutput, events)
	}
}

func TestRunEmitsTaskDoneEventsForSuccessAndFailure(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"ok":"hello","bad":"boom"}`), nil
		case targetPath:
			return []byte(`{}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}
	svc.translate = func(ctx context.Context, req translator.Request) (string, error) {
		if req.Source == "boom" {
			return "", errors.New("translation failed")
		}
		translator.SetUsage(ctx, translator.Usage{PromptTokens: 7, CompletionTokens: 2, TotalTokens: 9})
		return strings.ToUpper(req.Source), nil
	}

	events := make([]Event, 0, 8)
	report, err := svc.Run(context.Background(), Input{
		Workers: 1,
		OnEvent: func(event Event) {
			events = append(events, event)
		},
	})
	if err != nil {
		t.Fatalf("run with events: %v", err)
	}
	if report.Succeeded != 1 || report.Failed != 1 {
		t.Fatalf("unexpected execution report: %+v", report)
	}

	success := 0
	failure := 0
	completedSeen := false
	maxTotalTokensSeen := 0
	for _, event := range events {
		if event.Kind == EventTaskDone {
			if event.TotalTokens > maxTotalTokensSeen {
				maxTotalTokensSeen = event.TotalTokens
			}
			if event.TaskSucceeded {
				success++
			} else {
				failure++
				if event.TotalTokens > 9 {
					t.Fatalf("unexpected cumulative token usage on failure event: %+v", event)
				}
			}
		}
		if event.Kind == EventCompleted {
			completedSeen = true
			if event.Succeeded != 1 || event.Failed != 1 {
				t.Fatalf("unexpected completed event: %+v", event)
			}
			if event.PromptTokens != 7 || event.CompletionTokens != 2 || event.TotalTokens != 9 {
				t.Fatalf("unexpected token totals on completed event: %+v", event)
			}
		}
	}
	if success != 1 || failure != 1 {
		t.Fatalf("unexpected task done events success=%d failure=%d events=%+v", success, failure, events)
	}
	if !completedSeen {
		t.Fatalf("expected completed event, got %+v", events)
	}
	if maxTotalTokensSeen != 9 {
		t.Fatalf("expected cumulative task event tokens to reach 9, got %d events=%+v", maxTotalTokensSeen, events)
	}
}

func TestRunContinueOnErrorReturnsPartialFailureReport(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	lockState := &lockfile.File{LocaleStates: map[string]lockfile.LocaleCheckpoint{}, RunCompleted: map[string]lockfile.RunCompletion{}}
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.loadLock = func(_ string) (*lockfile.File, error) {
		return lockState, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"ok":"hello","bad":"boom"}`), nil
		case targetPath:
			return []byte(`{"existing":"v"}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		if req.Source == "boom" {
			return "", errors.New("translation failed")
		}
		return strings.ToUpper(req.Source), nil
	}

	var written []byte
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		if path != targetPath {
			t.Fatalf("unexpected write path %q", path)
		}
		written = append([]byte(nil), content...)
		return nil
	})

	report, err := svc.Run(context.Background(), Input{})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}
	if report.Succeeded != 1 || report.Failed != 1 {
		t.Fatalf("unexpected execution totals: %+v", report)
	}
	if report.PersistedToLock != 0 {
		t.Fatalf("expected lock rollback for failed target, got persisted=%d", report.PersistedToLock)
	}
	if len(report.Failures) != 1 || report.Failures[0].EntryKey != "bad" {
		t.Fatalf("unexpected failures: %+v", report.Failures)
	}
	if len(lockState.RunCompleted) != 0 {
		t.Fatalf("expected no completed lock entries for failed target, got %+v", lockState.RunCompleted)
	}

	var payload map[string]any
	if err := json.Unmarshal(written, &payload); err != nil {
		t.Fatalf("decode written payload: %v", err)
	}
	if payload["ok"] != "HELLO" {
		t.Fatalf("expected translated key to be written, got %+v", payload)
	}
	if payload["existing"] != "v" {
		t.Fatalf("expected existing key preserved, got %+v", payload)
	}
}

func TestRunKeepCompletedOnFailureResumesOnlyFailedKey(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	files := map[string][]byte{
		sourcePath: []byte(`{"ok":"hello","bad":"boom"}`),
		targetPath: []byte(`{"existing":"v"}`),
	}
	var lockState lockfile.File
	failBoom := true
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		content, ok := files[path]
		if !ok {
			return nil, os.ErrNotExist
		}
		return content, nil
	}
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		files[path] = append([]byte(nil), content...)
		return nil
	})
	svc.loadLock = func(_ string) (*lockfile.File, error) {
		cloned := lockState
		if cloned.RunCompleted == nil {
			cloned.RunCompleted = map[string]lockfile.RunCompletion{}
		}
		if cloned.RunCheckpoint == nil {
			cloned.RunCheckpoint = map[string]lockfile.RunCheckpoint{}
		}
		return &cloned, nil
	}
	svc.saveLock = func(_ string, f lockfile.File) error {
		lockState = f
		return nil
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		if req.Source == "boom" && failBoom {
			return "", errors.New("translation failed")
		}
		return strings.ToUpper(req.Source), nil
	}

	first, err := svc.Run(context.Background(), Input{KeepCompletedOnFailure: true})
	if err != nil {
		t.Fatalf("first run: %v", err)
	}
	if first.Succeeded != 1 || first.Failed != 1 || first.PersistedToLock != 1 {
		t.Fatalf("unexpected first run report: %+v", first)
	}

	failBoom = false
	second, err := svc.Run(context.Background(), Input{KeepCompletedOnFailure: true})
	if err != nil {
		t.Fatalf("second run: %v", err)
	}
	if second.SkippedByLock != 1 || second.ExecutableTotal != 1 || second.Succeeded != 1 || second.Failed != 0 {
		t.Fatalf("expected resume of only the failed key, got %+v", second)
	}
}

func TestRunKeepCompletedOnFailureRollsBackLockWhenFinalizeWriteFails(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	lockState := &lockfile.File{LocaleStates: map[string]lockfile.LocaleCheckpoint{}, RunCompleted: map[string]lockfile.RunCompletion{}}
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.loadLock = func(_ string) (*lockfile.File, error) {
		return lockState, nil
	}
	svc.saveLock = func(_ string, f lockfile.File) error {
		*lockState = f
		return nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"ok":"hello","bad":"boom"}`), nil
		case targetPath:
			return []byte(`{"existing":"v"}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		if req.Source == "boom" {
			return "", errors.New("translation failed")
		}
		return strings.ToUpper(req.Source), nil
	}
	svc.writeFile = serialWriteFile(func(path string, _ []byte) error {
		if path == targetPath {
			return errors.New("disk full")
		}
		return nil
	})

	report, err := svc.Run(context.Background(), Input{KeepCompletedOnFailure: true})
	if err == nil {
		t.Fatal("expected finalize write failure")
	}
	if report.Succeeded != 1 || report.Failed != 1 {
		t.Fatalf("unexpected execution totals: %+v", report)
	}
	if len(lockState.RunCompleted) != 0 {
		t.Fatalf("expected lock rollback after failed write, got %+v", lockState.RunCompleted)
	}
}

func TestRunKeepCompletedOnFailureRollsBackLaterUnwrittenTargets(t *testing.T) {
	svc := newTestService()
	sourceA := "/tmp/source-a.json"
	sourceB := "/tmp/source-b.json"
	targetA := "/tmp/out-a.json"
	targetB := "/tmp/out-b.json"
	lockState := &lockfile.File{LocaleStates: map[string]lockfile.LocaleCheckpoint{}, RunCompleted: map[string]lockfile.RunCompletion{}}
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourceA, targetA)
		cfg.Buckets["ui"] = config.BucketConfig{
			Files: []config.BucketFileMapping{
				{From: sourceA, To: targetA},
				{From: sourceB, To: targetB},
			},
		}
		return &cfg, nil
	}
	svc.loadLock = func(_ string) (*lockfile.File, error) {
		return lockState, nil
	}
	svc.saveLock = func(_ string, f lockfile.File) error {
		*lockState = f
		return nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourceA:
			return []byte(`{"ok":"hello","bad":"boom"}`), nil
		case sourceB:
			return []byte(`{"ok":"world","bad":"boom"}`), nil
		case targetA, targetB:
			return []byte(`{}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		if req.Source == "boom" {
			return "", errors.New("translation failed")
		}
		return strings.ToUpper(req.Source), nil
	}
	svc.writeFile = serialWriteFile(func(path string, _ []byte) error {
		if path == targetA {
			return errors.New("disk full")
		}
		return nil
	})

	report, err := svc.Run(context.Background(), Input{KeepCompletedOnFailure: true, Workers: 1})
	if err == nil {
		t.Fatal("expected finalize write failure")
	}
	if report.Succeeded != 2 || report.Failed != 2 {
		t.Fatalf("unexpected execution totals: %+v", report)
	}
	if _, ok := lockState.RunCompleted[taskIdentity(targetA, "ok")]; ok {
		t.Fatalf("expected failed target lock entry to be rolled back, got %+v", lockState.RunCompleted)
	}
	if _, ok := lockState.RunCompleted[taskIdentity(targetB, "ok")]; ok {
		t.Fatalf("expected later unwritten target lock entry to be rolled back, got %+v", lockState.RunCompleted)
	}
}

func TestRunKeepCompletedOnFailurePreservesPriorLockEntriesWhenFinalizeWriteFails(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	files := map[string][]byte{
		sourcePath: []byte(`{"ok":"hello","bad":"boom","worse":"explode"}`),
		targetPath: []byte(`{"existing":"v"}`),
	}
	var lockState lockfile.File
	failBoom := true
	failExplode := true
	failWrite := false
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		content, ok := files[path]
		if !ok {
			return nil, os.ErrNotExist
		}
		return content, nil
	}
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		if failWrite && path == targetPath {
			return errors.New("disk full")
		}
		files[path] = append([]byte(nil), content...)
		return nil
	})
	svc.loadLock = func(_ string) (*lockfile.File, error) {
		cloned := lockState
		if cloned.RunCompleted == nil {
			cloned.RunCompleted = map[string]lockfile.RunCompletion{}
		}
		if cloned.RunCheckpoint == nil {
			cloned.RunCheckpoint = map[string]lockfile.RunCheckpoint{}
		}
		return &cloned, nil
	}
	svc.saveLock = func(_ string, f lockfile.File) error {
		lockState = f
		return nil
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		if req.Source == "boom" && failBoom {
			return "", errors.New("translation failed")
		}
		if req.Source == "explode" && failExplode {
			return "", errors.New("translation failed")
		}
		return strings.ToUpper(req.Source), nil
	}

	first, err := svc.Run(context.Background(), Input{KeepCompletedOnFailure: true})
	if err != nil {
		t.Fatalf("first run: %v", err)
	}
	if first.Succeeded != 1 || first.Failed != 2 || first.PersistedToLock != 1 {
		t.Fatalf("unexpected first run report: %+v", first)
	}
	priorID := taskIdentity(targetPath, "ok")
	if _, ok := lockState.RunCompleted[priorID]; !ok {
		t.Fatalf("expected first-run success to stay completed, got %+v", lockState.RunCompleted)
	}

	failBoom = false
	failWrite = true
	_, err = svc.Run(context.Background(), Input{KeepCompletedOnFailure: true})
	if err == nil {
		t.Fatal("expected second-run finalize write failure")
	}
	if _, ok := lockState.RunCompleted[priorID]; !ok {
		t.Fatalf("expected prior completed key to survive failed write, got %+v", lockState.RunCompleted)
	}
	if _, ok := lockState.RunCompleted[taskIdentity(targetPath, "bad")]; ok {
		t.Fatalf("expected this-run key to be rolled back after failed write, got %+v", lockState.RunCompleted)
	}

	failWrite = false
	failExplode = false
	third, err := svc.Run(context.Background(), Input{KeepCompletedOnFailure: true})
	if err != nil {
		t.Fatalf("third run: %v", err)
	}
	if third.SkippedByLock != 1 || third.ExecutableTotal != 2 || third.Succeeded != 2 || third.Failed != 0 {
		t.Fatalf("expected resume of only the unfinished keys, got %+v", third)
	}
}

func TestRunLockWriterBatchesAndFlushesOnShutdown(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"a":"A","b":"B","c":"C"}`), nil
		case targetPath:
			return []byte(`{}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}

	lockWrites := 0
	seenSizes := []int{}
	lastCheckpointSize := -1
	lastActiveRunID := ""
	svc.saveLock = func(_ string, f lockfile.File) error {
		lockWrites++
		seenSizes = append(seenSizes, len(f.RunCompleted))
		lastCheckpointSize = len(f.RunCheckpoint)
		lastActiveRunID = f.ActiveRunID
		for identity, completion := range f.RunCompleted {
			if completion.SourceHash == "" {
				t.Fatalf("expected source hash persisted for %s", identity)
			}
		}
		return nil
	}

	report, err := svc.Run(context.Background(), Input{})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}
	if report.Succeeded != 3 || report.PersistedToLock != 3 {
		t.Fatalf("unexpected lock persistence totals: %+v", report)
	}
	if lockWrites != 2 {
		t.Fatalf("expected one progress write plus one checkpoint cleanup write, got %d", lockWrites)
	}
	if seenSizes[len(seenSizes)-1] != 3 {
		t.Fatalf("expected final lock map size 3, got %v", seenSizes)
	}
	if lastCheckpointSize != 0 || lastActiveRunID != "" {
		t.Fatalf("expected checkpoints cleared after successful run, got run_checkpoint=%d active_run_id=%q", lastCheckpointSize, lastActiveRunID)
	}
}

func TestRunLockWriterFlushesPendingEntriesOnCancel(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"a":"A","b":"B"}`), nil
		case targetPath:
			return []byte(`{}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}

	lockWrites := 0
	svc.saveLock = func(_ string, f lockfile.File) error {
		lockWrites++
		for identity, completion := range f.RunCompleted {
			if completion.SourceHash == "" {
				t.Fatalf("expected source hash persisted for %s", identity)
			}
		}
		return nil
	}

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	var cancelOnce sync.Once
	report, err := svc.Run(ctx, Input{
		Workers: 1,
		OnEvent: func(e Event) {
			if e.Kind == EventTaskDone && e.TaskSucceeded {
				cancelOnce.Do(cancel)
			}
		},
	})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}
	if report.PersistedToLock == 0 {
		t.Fatalf("expected cancel flush to persist at least one lock entry, got %+v", report)
	}
	if report.PersistedToLock != report.Succeeded {
		t.Fatalf("expected persisted entries to match successful tasks after cancel flush, got %+v", report)
	}
	if lockWrites != 2 {
		t.Fatalf("expected cancel flush plus checkpoint cleanup write, got %d writes", lockWrites)
	}
}

func TestRunLockWriterFlushesWhenBatchSizeReached(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.lockPersistBatchSize = 2
	svc.lockPersistFlushInterval = time.Hour
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"a":"A","b":"B","c":"C","d":"D","e":"E"}`), nil
		case targetPath:
			return []byte(`{}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}

	lockWrites := 0
	seenSizes := []int{}
	svc.saveLock = func(_ string, f lockfile.File) error {
		lockWrites++
		seenSizes = append(seenSizes, len(f.RunCompleted))
		return nil
	}

	report, err := svc.Run(context.Background(), Input{Workers: 1})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}
	if report.Succeeded != 5 || report.PersistedToLock != 5 {
		t.Fatalf("unexpected lock persistence totals: %+v", report)
	}
	if lockWrites != 4 {
		t.Fatalf("expected flushes at batch 2,4 plus final target flush and checkpoint cleanup, got %d", lockWrites)
	}
	if len(seenSizes) != 4 || seenSizes[0] != 2 || seenSizes[1] != 4 || seenSizes[2] != 5 || seenSizes[3] != 5 {
		t.Fatalf("unexpected lock snapshot sizes: %v", seenSizes)
	}
}

// A slow target write must not stop the lock writer from taking other completions: the second
// target's file has to land while the first one is still being written.
func TestRunLockWriterDoesNotWaitOnTargetWrites(t *testing.T) {
	svc := newTestService()
	sources := map[string]string{
		"/tmp/a.json": `{"a":"A"}`,
		"/tmp/b.json": `{"b":"B"}`,
	}
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig("/tmp/a.json", "/tmp/a-out.json")
		bucket := cfg.Buckets["ui"]
		bucket.Files = append(bucket.Files, config.BucketFileMapping{From: "/tmp/b.json", To: "/tmp/b-out.json"})
		cfg.Buckets["ui"] = bucket
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		if content, ok := sources[path]; ok {
			return []byte(content), nil
		}
		if strings.HasSuffix(path, "-out.json") {
			return []byte(`{}`), nil
		}
		return nil, filepath.ErrBadPattern
	}

	var (
		mu           sync.Mutex
		writes       []string
		secondLanded = make(chan struct{})
	)
	svc.writeFile = func(path string, _ []byte) error {
		mu.Lock()
		writes = append(writes, path)
		first := len(writes) == 1
		mu.Unlock()
		if !first {
			close(secondLanded)
			return nil
		}
		select {
		case <-secondLanded:
			return nil
		case <-time.After(5 * time.Second):
			return errors.New("second target never written while the first write was in progress")
		}
	}

	report, err := svc.Run(context.Background(), Input{Workers: 1})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}
	if report.Succeeded != 2 || report.Failed != 0 {
		t.Fatalf("unexpected report: %+v", report)
	}
	mu.Lock()
	defer mu.Unlock()
	if len(writes) != 2 {
		t.Fatalf("expected both targets written, got %v", writes)
	}
}

func TestRunLockWriterFlushesOnTickerInterval(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.lockPersistBatchSize = 100
	svc.lockPersistFlushInterval = 5 * time.Millisecond
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"a":"A","b":"B","c":"C"}`), nil
		case targetPath:
			return []byte(`{}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		time.Sleep(20 * time.Millisecond)
		return strings.ToUpper(req.Source), nil
	}

	lockWrites := 0
	svc.saveLock = func(_ string, _ lockfile.File) error {
		lockWrites++
		return nil
	}

	report, err := svc.Run(context.Background(), Input{Workers: 1})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}
	if report.Succeeded != 3 || report.PersistedToLock != 3 {
		t.Fatalf("unexpected lock persistence totals: %+v", report)
	}
	if lockWrites < 2 {
		t.Fatalf("expected at least one ticker-triggered flush plus final flush, got %d", lockWrites)
	}
}

func TestRunRetriesRetryableTranslateErrors(t *testing.T) {
	svc := newTestService()
	attempts := 0
	sleeps := 0
	originalSleep := sleepWithContext
	t.Cleanup(func() { sleepWithContext = originalSleep })
	sleepWithContext = func(ctx context.Context, _ time.Duration) error {
		sleeps++
		select {
		case <-ctx.Done():
			return ctx.Err()
		default:
			return nil
		}
	}

	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		attempts++
		if attempts < 3 {
			return "", errors.New("status code 429")
		}
		return strings.ToUpper(req.Source), nil
	}

	report, err := svc.Run(context.Background(), Input{Workers: 1})
	if err != nil {
		t.Fatalf("run with retryable failures: %v", err)
	}
	if report.Succeeded != 1 || report.Failed != 0 {
		t.Fatalf("unexpected report: %+v", report)
	}
	if attempts != 3 {
		t.Fatalf("expected 3 translate attempts, got %d", attempts)
	}
	if sleeps != 2 {
		t.Fatalf("expected 2 retry sleeps, got %d", sleeps)
	}
}

func TestRunResumesFromCheckpointAfterInterruptedRun(t *testing.T) {
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	aID := taskIdentity(targetPath, "a")
	now := time.Unix(1700000000, 0).UTC()
	lockState := &lockfile.File{
		LocaleStates: map[string]lockfile.LocaleCheckpoint{},
		ActiveRunID:  "run_1",
		RunCompleted: map[string]lockfile.RunCompletion{
			aID: {SourceHash: hashSourceText("A")},
		},
		RunCheckpoint: map[string]lockfile.RunCheckpoint{
			aID: {RunID: "run_1", TargetPath: targetPath, SourcePath: sourcePath, TargetLocale: "fr", EntryKey: "a", Value: "a", SourceHash: hashSourceText("A"), UpdatedAt: now},
		},
	}

	svc := newTestService()
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.loadLock = func(_ string) (*lockfile.File, error) { return lockState, nil }
	svc.saveLock = func(_ string, f lockfile.File) error {
		*lockState = f
		return nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"a":"A","b":"B"}`), nil
		case targetPath:
			return []byte(`{}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}

	translateCalls := 0
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		translateCalls++
		return strings.ToLower(req.Source), nil
	}

	var written []byte
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		if path != targetPath {
			t.Fatalf("unexpected write path %q", path)
		}
		written = append([]byte(nil), content...)
		return nil
	})

	report, err := svc.Run(context.Background(), Input{Workers: 1})
	if err != nil {
		t.Fatalf("resume run: %v", err)
	}
	if report.SkippedByLock != 1 || report.Succeeded != 1 {
		t.Fatalf("unexpected resume report: %+v", report)
	}
	if translateCalls != 1 {
		t.Fatalf("expected exactly one fresh translation after resume, got %d", translateCalls)
	}

	var payload map[string]any
	if err := json.Unmarshal(written, &payload); err != nil {
		t.Fatalf("decode resumed output: %v", err)
	}
	if payload["a"] != "a" || payload["b"] != "b" {
		t.Fatalf("expected resumed file to include checkpoint and new entries, got %+v", payload)
	}
}

func TestRunSkipsCompletedLocaleBatchAndFlushesFromCheckpoint(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	aID := taskIdentity(targetPath, "a")
	bID := taskIdentity(targetPath, "b")
	now := time.Unix(1700000000, 0).UTC()

	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"a":"A","b":"B"}`), nil
		case targetPath:
			return nil, os.ErrNotExist
		default:
			return nil, filepath.ErrBadPattern
		}
	}
	svc.loadLock = func(_ string) (*lockfile.File, error) {
		return &lockfile.File{
			LocaleStates: map[string]lockfile.LocaleCheckpoint{},
			ActiveRunID:  "run_1",
			RunCompleted: map[string]lockfile.RunCompletion{
				aID: {SourceHash: hashSourceText("A")},
				bID: {SourceHash: hashSourceText("B")},
			},
			RunCheckpoint: map[string]lockfile.RunCheckpoint{
				aID: {RunID: "run_1", TargetPath: targetPath, SourcePath: sourcePath, TargetLocale: "fr", EntryKey: "a", Value: "aa", SourceHash: hashSourceText("A"), UpdatedAt: now},
				bID: {RunID: "run_1", TargetPath: targetPath, SourcePath: sourcePath, TargetLocale: "fr", EntryKey: "b", Value: "bb", SourceHash: hashSourceText("B"), UpdatedAt: now},
			},
		}, nil
	}
	svc.translate = func(_ context.Context, _ translator.Request) (string, error) {
		return "", errors.New("translate should not be called for completed batch")
	}

	var written []byte
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		if path != targetPath {
			t.Fatalf("unexpected write path %q", path)
		}
		written = append([]byte(nil), content...)
		return nil
	})

	report, err := svc.Run(context.Background(), Input{Workers: 1})
	if err != nil {
		t.Fatalf("run from checkpoint batch: %v", err)
	}
	if report.ExecutableTotal != 0 || report.SkippedByLock != 2 {
		t.Fatalf("expected fully skipped executable set, got %+v", report)
	}

	var payload map[string]any
	if err := json.Unmarshal(written, &payload); err != nil {
		t.Fatalf("decode checkpoint output: %v", err)
	}
	if payload["a"] != "aa" || payload["b"] != "bb" {
		t.Fatalf("expected checkpoint values to be flushed, got %+v", payload)
	}
}

func TestRunMigratesLegacyCompletedLockEntriesOnSkip(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	entryID := taskIdentity(targetPath, "hello")

	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"hello":"Hello"}`), nil
		case targetPath:
			return []byte(`{}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}

	lockState := &lockfile.File{
		LocaleStates: map[string]lockfile.LocaleCheckpoint{},
		RunCompleted: map[string]lockfile.RunCompletion{
			entryID: {SourceHash: hashSourceText("Hello")},
		},
		RunCheckpoint: map[string]lockfile.RunCheckpoint{},
	}
	svc.loadLock = func(_ string) (*lockfile.File, error) { return lockState, nil }

	saveCalls := 0
	var saved lockfile.File
	svc.saveLock = func(_ string, f lockfile.File) error {
		saveCalls++
		saved = f
		return nil
	}
	svc.translate = func(_ context.Context, _ translator.Request) (string, error) {
		t.Fatal("translate should not be called for migrated lock skip")
		return "", nil
	}

	report, err := svc.Run(context.Background(), Input{})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}
	if report.SkippedByLock != 1 || report.ExecutableTotal != 0 {
		t.Fatalf("unexpected report: %+v", report)
	}
	if saveCalls != 1 {
		t.Fatalf("expected one migration save, got %d", saveCalls)
	}
	completion, ok := saved.RunCompleted[entryID]
	if !ok {
		t.Fatalf("expected migrated completion entry, got %+v", saved.RunCompleted)
	}
	if completion.TaskHash == "" {
		t.Fatalf("expected migrated task hash, got %+v", completion)
	}
}

func TestRunPrefillOnlyPersistsLockfile(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	entryID := taskIdentity(targetPath, "hello")

	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"hello":"Hello"}`), nil
		case targetPath:
			return []byte(`{}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}
	svc.translate = func(_ context.Context, _ translator.Request) (string, error) {
		t.Fatal("translate should not be called for prefill-only run")
		return "", nil
	}

	var written []byte
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		if path != targetPath {
			t.Fatalf("unexpected write path %q", path)
		}
		written = append([]byte(nil), content...)
		return nil
	})

	saveCalls := 0
	var saved lockfile.File
	svc.saveLock = func(_ string, f lockfile.File) error {
		saveCalls++
		saved = f
		return nil
	}

	report, err := svc.Run(context.Background(), Input{
		Force:             true,
		PrefilledByLocale: map[string]map[string]string{"fr": {"hello": "Bonjour"}},
	})
	if err != nil {
		t.Fatalf("prefill-only run: %v", err)
	}
	if report.SkippedByLock != 1 || report.ExecutableTotal != 0 {
		t.Fatalf("unexpected report: %+v", report)
	}
	if saveCalls == 0 {
		t.Fatal("expected lockfile write for prefill-only run")
	}
	completion, ok := saved.RunCompleted[entryID]
	if !ok {
		t.Fatalf("expected prefilled completion %q, got %+v", entryID, saved.RunCompleted)
	}
	if completion.SourceHash == "" || completion.TaskHash == "" {
		t.Fatalf("expected source and task hashes, got %+v", completion)
	}

	var payload map[string]any
	if err := json.Unmarshal(written, &payload); err != nil {
		t.Fatalf("decode prefilled output: %v", err)
	}
	if payload["hello"] != "Bonjour" {
		t.Fatalf("expected prefilled output, got %+v", payload)
	}
}

func TestRunDryRunDoesNotMigrateLegacyCompletedLockEntries(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	entryID := taskIdentity(targetPath, "hello")

	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"hello":"Hello"}`), nil
		case targetPath:
			return []byte(`{}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}
	svc.loadLock = func(_ string) (*lockfile.File, error) {
		return &lockfile.File{
			LocaleStates: map[string]lockfile.LocaleCheckpoint{},
			RunCompleted: map[string]lockfile.RunCompletion{
				entryID: {SourceHash: hashSourceText("Hello")},
			},
			RunCheckpoint: map[string]lockfile.RunCheckpoint{},
		}, nil
	}
	svc.saveLock = func(_ string, _ lockfile.File) error {
		t.Fatal("saveLock should not be called during dry run")
		return nil
	}
	svc.translate = func(_ context.Context, _ translator.Request) (string, error) {
		t.Fatal("translate should not be called during dry-run skip")
		return "", nil
	}

	report, err := svc.Run(context.Background(), Input{DryRun: true})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}
	if report.SkippedByLock != 1 || report.ExecutableTotal != 0 {
		t.Fatalf("unexpected report: %+v", report)
	}
}

func TestRunFailsWhenCheckpointStagingConflicts(t *testing.T) {
	svc := newTestService()
	sourceAPath := "/tmp/source-a.json"
	sourceBPath := "/tmp/source-b.json"
	targetPath := "/tmp/out.json"
	aID := taskIdentity(targetPath, "a")
	bID := taskIdentity(targetPath, "b")
	now := time.Unix(1700000000, 0).UTC()

	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := config.I18NConfig{
			Locales: config.LocaleConfig{Source: "en", Targets: []string{"fr"}},
			Buckets: map[string]config.BucketConfig{
				"ui": {
					Files: []config.BucketFileMapping{
						{From: sourceAPath, To: targetPath},
						{From: sourceBPath, To: targetPath},
					},
				},
			},
			Groups: map[string]config.GroupConfig{
				"default": {Targets: []string{"fr"}, Buckets: []string{"ui"}},
			},
			LLM: config.LLMConfig{Profiles: map[string]config.LLMProfile{
				"default": {
					Provider: "openai",
					Model:    "gpt-4.1-mini",
					Prompt:   "Translate {{source}} to {{target}}: {{input}}",
				},
			}},
		}
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourceAPath:
			return []byte(`{"a":"A"}`), nil
		case sourceBPath:
			return []byte(`{"b":"B"}`), nil
		case targetPath:
			return []byte(`{}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}
	svc.loadLock = func(_ string) (*lockfile.File, error) {
		return &lockfile.File{
			LocaleStates: map[string]lockfile.LocaleCheckpoint{},
			ActiveRunID:  "run_1",
			RunCompleted: map[string]lockfile.RunCompletion{
				aID: {SourceHash: hashSourceText("A")},
				bID: {SourceHash: hashSourceText("B")},
			},
			RunCheckpoint: map[string]lockfile.RunCheckpoint{
				aID: {RunID: "run_1", TargetPath: targetPath, SourcePath: sourceAPath, TargetLocale: "fr", EntryKey: "a", Value: "aa", SourceHash: hashSourceText("A"), UpdatedAt: now},
				bID: {RunID: "run_1", TargetPath: targetPath, SourcePath: sourceBPath, TargetLocale: "fr", EntryKey: "b", Value: "bb", SourceHash: hashSourceText("B"), UpdatedAt: now},
			},
		}, nil
	}
	svc.translate = func(_ context.Context, _ translator.Request) (string, error) {
		return "", errors.New("translate should not be called when everything is lock-skipped")
	}
	svc.writeFile = serialWriteFile(func(_ string, _ []byte) error {
		t.Fatalf("write should not be called on checkpoint staging conflict")
		return nil
	})

	_, err := svc.Run(context.Background(), Input{Workers: 1})
	if err == nil {
		t.Fatalf("expected conflict error")
	}
	if !strings.Contains(err.Error(), "stage checkpoint output") || !strings.Contains(err.Error(), "output staging conflict") {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestRunWritesMarkdownUsingSourceTemplateWhenTargetMissing(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.md"
	targetPath := "/tmp/out.md"
	source := "---\ntitle: Welcome\n---\n\n# Heading\n\nHello `code` and [docs](https://example.com).\n\n```js\nconsole.log('x')\n```\n"

	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(source), nil
		default:
			return nil, os.ErrNotExist
		}
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		return "FR(" + req.Source + ")", nil
	}

	var written []byte
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		if path != targetPath {
			t.Fatalf("unexpected write path %q", path)
		}
		written = append([]byte(nil), content...)
		return nil
	})

	_, err := svc.Run(context.Background(), Input{})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}

	out := string(written)
	if !strings.Contains(out, "title: FR(Welcome)") {
		t.Fatalf("expected frontmatter title translated, got %q", out)
	}
	if !strings.Contains(out, "```js") || !strings.Contains(out, "console.log('x')") {
		t.Fatalf("expected code fence preserved, got %q", out)
	}
	if !strings.Contains(out, "https://example.com") {
		t.Fatalf("expected link destination preserved, got %q", out)
	}
	if !strings.Contains(out, "FR(Heading)") || !strings.Contains(out, "FR(Hello `code` and [docs](https://example.com).)") {
		t.Fatalf("expected markdown text translated, got %q", out)
	}
}

func TestRunMarkdownParityScopeRetryFixesFlush(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.md"
	targetPath := "/tmp/out.md"
	source := "Para line one\nline two\n"

	keys, err := translationfileparser.MarkdownParser{}.Parse([]byte(source))
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	nKeys := len(keys)
	if nKeys < 1 {
		t.Fatalf("expected at least one markdown key, got %d", nKeys)
	}

	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(source), nil
		default:
			return nil, os.ErrNotExist
		}
	}
	var calls atomic.Int32
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		if int(calls.Add(1)) <= nKeys {
			return req.Source + "\n\n# Injected\n", nil
		}
		return "FIXED_SEGMENT", nil
	}
	var written []byte
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		if path != targetPath {
			t.Fatalf("unexpected write path %q", path)
		}
		written = append([]byte(nil), content...)
		return nil
	})

	_, err = svc.Run(context.Background(), Input{Workers: 1})
	if err != nil {
		t.Fatalf("run: %v", err)
	}
	if !strings.Contains(string(written), "FIXED_SEGMENT") {
		t.Fatalf("expected retried translation in output, got %q", string(written))
	}
	if strings.Contains(string(written), "# Injected") {
		t.Fatalf("did not expect injected heading after retry, got %q", string(written))
	}
}

func TestRunReportsMarkdownPlaceholderFallbackWarningsFromEarlyTargetFlush(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.md"
	targetPath := "/tmp/out.md"
	source := "Open [docs](https://example.com/source-docs) and inspect <Badge text=\"beta\" />.\n"

	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(source), nil
		case targetPath:
			return nil, os.ErrNotExist
		default:
			return nil, os.ErrNotExist
		}
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		return strings.Replace(req.Source, "HLMDPH_", "NOTPH_", 1), nil
	}

	var written []byte
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		if path != targetPath {
			t.Fatalf("unexpected write path %q", path)
		}
		written = append([]byte(nil), content...)
		return nil
	})

	report, err := svc.Run(context.Background(), Input{Workers: 1})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}

	// Corrupted HLMDPH tokens fail segment validation (retries + correction rounds) before flush,
	// so the bad translation never reaches marshal fallback.
	if report.Failed != 1 {
		t.Fatalf("expected 1 failed task from markdown placeholder corruption, got failed=%d report=%+v", report.Failed, report)
	}
	if len(written) != 0 {
		t.Fatalf("expected no write when translation tasks fail validation, got %q", string(written))
	}
	if len(report.Failures) != 1 {
		t.Fatalf("expected 1 failure detail, got %+v", report.Failures)
	}
	reason := strings.ToLower(report.Failures[0].Reason)
	if !strings.Contains(reason, "placeholder") && !strings.Contains(reason, "validation") {
		t.Fatalf("expected failure reason about validation or placeholder, got %q", report.Failures[0].Reason)
	}
}

func TestRunWritesMDXUsingSourceTemplateWhenTargetMissing(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.mdx"
	targetPath := "/tmp/out.mdx"
	source := "---\ntitle: Welcome\n---\n\nimport Tabs from '@theme/Tabs'\n\n<Tabs defaultValue=\"first\">\n  <Tab value=\"first\" label=\"First\">Run command.</Tab>\n</Tabs>\n"

	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(source), nil
		default:
			return nil, os.ErrNotExist
		}
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		return "FR(" + req.Source + ")", nil
	}

	var written []byte
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		if path != targetPath {
			t.Fatalf("unexpected write path %q", path)
		}
		written = append([]byte(nil), content...)
		return nil
	})

	_, err := svc.Run(context.Background(), Input{})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}

	out := string(written)
	if !strings.Contains(out, "import Tabs") {
		t.Fatalf("expected import statement preserved, got %q", out)
	}
	if !strings.Contains(out, "defaultValue=\"first\"") || !strings.Contains(out, "label=\"First\"") {
		t.Fatalf("expected component attributes preserved, got %q", out)
	}
	if !strings.Contains(out, "FR(Run command.)") {
		t.Fatalf("expected prose translated, got %q", out)
	}
}

func TestRunWritesLiquidUsingSourceTemplateWhenTargetMissing(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.liquid"
	targetPath := "/tmp/out.liquid"
	source := `<section>
  <h1>Welcome back</h1>
  <p>Hello {{ customer.first_name }}.</p>
  {{ 'header.navigation.home' | t }}
</section>
`

	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(source), nil
		default:
			return nil, os.ErrNotExist
		}
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		return "FR(" + req.Source + ")", nil
	}

	var written []byte
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		if path != targetPath {
			t.Fatalf("unexpected write path %q", path)
		}
		written = append([]byte(nil), content...)
		return nil
	})

	_, err := svc.Run(context.Background(), Input{})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}

	out := string(written)
	if !strings.Contains(out, "<h1>FR(Welcome back)</h1>") {
		t.Fatalf("expected heading translated, got %q", out)
	}
	if !strings.Contains(out, "{{ customer.first_name }}") {
		t.Fatalf("expected Liquid variable preserved, got %q", out)
	}
	if !strings.Contains(out, "{{ 'header.navigation.home' | t }}") {
		t.Fatalf("expected Shopify translation call preserved, got %q", out)
	}
	if strings.Contains(out, "FR({{ 'header.navigation.home' | t }})") {
		t.Fatalf("did not expect Shopify translation key call translated, got %q", out)
	}
}

func TestRunWritesJSTSLocaleModuleUsingSourceTemplateWhenTargetMissing(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.ts"
	targetPath := "/tmp/out.ts"
	source := `import type { Messages } from "./types";

// Landing page copy.
export const messages: Messages = {
  home: {
    title: "Welcome {name}",
    cta: 'Start now',
  },
  legal: ` + "`Terms & conditions`" + `,
} as const;
`

	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(source), nil
		default:
			return nil, os.ErrNotExist
		}
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		return "FR(" + req.Source + ")", nil
	}

	var written []byte
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		if path != targetPath {
			t.Fatalf("unexpected write path %q", path)
		}
		written = append([]byte(nil), content...)
		return nil
	})

	report, err := svc.Run(context.Background(), Input{Workers: 1})
	if err != nil {
		t.Fatalf("run js/ts execution: %v", err)
	}
	if report.Failed != 0 || report.ExecutableTotal != 3 || report.Succeeded != 3 {
		t.Fatalf("unexpected js/ts run report: %+v", report)
	}

	out := string(written)
	for _, want := range []string{
		`import type { Messages } from "./types";`,
		`// Landing page copy.`,
		`export const messages: Messages = {`,
		`title: "FR(Welcome {name})"`,
		`cta: 'FR(Start now)'`,
		"`FR(Terms & conditions)`",
		"} as const;",
	} {
		if !strings.Contains(out, want) {
			t.Fatalf("expected JS/TS output to contain %q, got %q", want, out)
		}
	}
}

func TestRunDryRunPlansJSTSLocaleModuleKeys(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.ts"
	targetPath := "/tmp/out.ts"
	source := `export default {
  home: {
    title: "Welcome {name}",
    cta: "Start now",
  },
};`

	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(source), nil
		default:
			return nil, os.ErrNotExist
		}
	}

	report, err := svc.Run(context.Background(), Input{DryRun: true})
	if err != nil {
		t.Fatalf("run dry-run: %v", err)
	}
	if report.ExecutableTotal != 2 || len(report.Executable) != 2 {
		t.Fatalf("expected two JS/TS tasks, got %+v", report)
	}
	got := map[string]string{}
	for _, task := range report.Executable {
		got[task.EntryKey] = task.SourceText
	}
	if got["home.title"] != "Welcome {name}" || got["home.cta"] != "Start now" {
		t.Fatalf("unexpected JS/TS dry-run tasks: %#v", got)
	}
}

func TestRunJSTSValidationRejectsMissingPlaceholder(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.ts"
	targetPath := "/tmp/out.ts"
	source := `export default { title: "Welcome {name}" };`

	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(source), nil
		default:
			return nil, os.ErrNotExist
		}
	}
	svc.translate = func(_ context.Context, _ translator.Request) (string, error) {
		return "Bienvenue", nil
	}
	svc.writeFile = serialWriteFile(func(_ string, _ []byte) error {
		t.Fatal("write should not be called when JS/TS placeholder validation fails")
		return nil
	})

	report, err := svc.Run(context.Background(), Input{Workers: 1})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}
	if report.Failed != 1 || report.Succeeded != 0 {
		t.Fatalf("expected failed task from JS/TS placeholder validation, got %+v", report)
	}
	if len(report.Failures) != 1 || !strings.Contains(strings.ToLower(report.Failures[0].Reason), "placeholder") {
		t.Fatalf("expected placeholder failure, got %+v", report.Failures)
	}
}

func TestRunWritesRealisticLiquidTemplateForMultipleLocales(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.liquid"
	targetPattern := "/tmp/out/{{target}}/section.liquid"
	source := realisticLiquidRunFixture()

	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPattern)
		cfg.Locales.Targets = []string{"fr", "es"}
		cfg.Groups["default"] = config.GroupConfig{
			Targets: []string{"fr", "es"},
			Buckets: []string{"ui"},
		}
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch filepath.ToSlash(path) {
		case sourcePath:
			return []byte(source), nil
		default:
			return nil, os.ErrNotExist
		}
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		trimmed := strings.TrimSpace(req.Source)
		if trimmed == "" {
			return req.Source, nil
		}
		core := strings.ToUpper(req.TargetLanguage) + "(" + strings.Join(strings.Fields(trimmed), " ") + ")"
		start := strings.Index(req.Source, trimmed)
		end := start + len(trimmed)
		return req.Source[:start] + core + req.Source[end:], nil
	}

	written := map[string]string{}
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		written[filepath.ToSlash(path)] = string(content)
		return nil
	})

	report, err := svc.Run(context.Background(), Input{Workers: 1})
	if err != nil {
		t.Fatalf("run liquid e2e: %v", err)
	}
	expectedSucceeded := 4 * 2
	if report.Failed != 0 || report.ExecutableTotal != expectedSucceeded || report.Succeeded != expectedSucceeded {
		t.Fatalf("unexpected liquid run report: %+v", report)
	}
	if len(written) != 2 {
		t.Fatalf("expected two target writes, got %d: %v", len(written), written)
	}

	for _, tc := range []struct {
		locale string
		prefix string
	}{
		{locale: "fr", prefix: "FR"},
		{locale: "es", prefix: "ES"},
	} {
		out := written["/tmp/out/"+tc.locale+"/section.liquid"]
		if out == "" {
			t.Fatalf("missing written output for %s: %v", tc.locale, written)
		}
		if !strings.Contains(out, tc.prefix+"(Welcome back, {{ customer.first_name }}!)") {
			t.Fatalf("expected translated greeting with Liquid output preserved for %s, got %q", tc.locale, out)
		}
		if !strings.Contains(out, tc.prefix+"(Welcome to the shop)") {
			t.Fatalf("expected translated else branch for %s, got %q", tc.locale, out)
		}
		if !strings.Contains(out, tc.prefix+"(Checkout now)") {
			t.Fatalf("expected capture body translated for %s, got %q", tc.locale, out)
		}
		if !strings.Contains(out, tc.prefix+"(Add {{ product.title }} to cart)") {
			t.Fatalf("expected product button text translated for %s, got %q", tc.locale, out)
		}
		assertLiquidRunOutputPreserved(t, out)
	}
}

func TestRunDryRunPlansLiquidSourceCopyNotTranslationKeys(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.liquid"
	targetPath := "/tmp/out.liquid"
	source := `<p>Hello {{ customer.first_name }}.</p>
{{ 'header.navigation.home' | t }}
`

	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(source), nil
		default:
			return nil, os.ErrNotExist
		}
	}

	report, err := svc.Run(context.Background(), Input{DryRun: true})
	if err != nil {
		t.Fatalf("run dry-run: %v", err)
	}
	if report.ExecutableTotal != 1 || len(report.Executable) != 1 {
		t.Fatalf("expected one Liquid task, got %+v", report)
	}
	task := report.Executable[0]
	if !strings.HasPrefix(task.EntryKey, "liquid.") {
		t.Fatalf("expected liquid entry key, got %q", task.EntryKey)
	}
	if !strings.Contains(task.SourceText, "Hello") || !strings.Contains(task.SourceText, "HLLQPH_") {
		t.Fatalf("expected visible source copy with protected Liquid placeholder, got %q", task.SourceText)
	}
	if strings.Contains(task.SourceText, "header.navigation.home") {
		t.Fatalf("did not expect Shopify locale key call to become source text, got %q", task.SourceText)
	}
}

func TestRunLiquidValidationRejectsMissingPlaceholder(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.liquid"
	targetPath := "/tmp/out.liquid"
	source := `<p>Hello {{ customer.first_name }}.</p>`

	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(source), nil
		default:
			return nil, os.ErrNotExist
		}
	}
	svc.translate = func(_ context.Context, _ translator.Request) (string, error) {
		return "Bonjour.", nil
	}
	svc.writeFile = serialWriteFile(func(_ string, _ []byte) error {
		t.Fatal("write should not be called when Liquid placeholder validation fails")
		return nil
	})

	report, err := svc.Run(context.Background(), Input{Workers: 1})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}
	if report.Failed != 1 {
		t.Fatalf("expected failed task from Liquid placeholder validation, got failed=%d report=%+v", report.Failed, report)
	}
	if len(report.Failures) != 1 || !strings.Contains(strings.ToLower(report.Failures[0].Reason), "liquid internal placeholder") {
		t.Fatalf("expected Liquid placeholder failure, got %+v", report.Failures)
	}
}

func TestRunLiquidExistingTargetFallbackPreservesOldSegmentsAndTranslatesNewOnes(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.liquid"
	targetPath := "/tmp/out.liquid"
	source := []byte(`<section>
  <h1>Welcome back</h1>
  <p>Hello {{ customer.first_name }}.</p>
  <p>New arrivals are ready.</p>
</section>
`)
	target := []byte(`<section>
  <h1>Bienvenue</h1>
  <p>Bonjour {{ customer.first_name }}.</p>
</section>
`)

	entries, err := translationfileparser.LiquidParser{}.Parse(source)
	if err != nil {
		t.Fatalf("parse liquid source: %v", err)
	}
	newKey := liquidKeyForSourceText(t, entries, "New arrivals are ready.")

	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return source, nil
		case targetPath:
			return target, nil
		default:
			return nil, os.ErrNotExist
		}
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		return "FR(" + req.Source + ")", nil
	}

	var written []byte
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		if path != targetPath {
			t.Fatalf("unexpected write path %q", path)
		}
		written = append([]byte(nil), content...)
		return nil
	})

	report, err := svc.Run(context.Background(), Input{
		Workers: 1,
		FixTargets: []FixTarget{{
			SourcePath:   sourcePath,
			TargetPath:   targetPath,
			TargetLocale: "fr",
			EntryKey:     newKey,
		}},
	})
	if err != nil {
		t.Fatalf("run liquid target fallback: %v", err)
	}
	if report.Failed != 0 || report.Succeeded != 1 {
		t.Fatalf("unexpected target fallback report: %+v", report)
	}

	out := string(written)
	if !strings.Contains(out, "<h1>Bienvenue</h1>") {
		t.Fatalf("expected existing target heading preserved, got %q", out)
	}
	if !strings.Contains(out, "<p>Bonjour {{ customer.first_name }}.</p>") {
		t.Fatalf("expected existing target paragraph preserved, got %q", out)
	}
	if !strings.Contains(out, "<p>FR(New arrivals are ready.)</p>") {
		t.Fatalf("expected new source segment translated, got %q", out)
	}
	if strings.Contains(out, "FR(Welcome back)") || strings.Contains(out, "FR(Hello") {
		t.Fatalf("expected old target segments preserved without retranslation, got %q", out)
	}
}

func TestRunLiquidSkipsCompletedEntriesAndFlushesCheckpointedTemplate(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.liquid"
	targetPath := "/tmp/out.liquid"
	source := []byte(`<section>
  <h1>Welcome back</h1>
  <p>Checkout now</p>
</section>
`)
	entries, err := translationfileparser.LiquidParser{}.Parse(source)
	if err != nil {
		t.Fatalf("parse liquid source: %v", err)
	}

	now := time.Unix(1700000000, 0).UTC()
	completed := make(map[string]lockfile.RunCompletion, len(entries))
	checkpoint := make(map[string]lockfile.RunCheckpoint, len(entries))
	for key, value := range entries {
		id := taskIdentity(targetPath, key)
		translated := "FR(" + value + ")"
		completed[id] = lockfile.RunCompletion{SourceHash: hashSourceText(value)}
		checkpoint[id] = lockfile.RunCheckpoint{
			RunID:        "run_1",
			TargetPath:   targetPath,
			SourcePath:   sourcePath,
			TargetLocale: "fr",
			EntryKey:     key,
			Value:        translated,
			SourceHash:   hashSourceText(value),
			UpdatedAt:    now,
		}
	}

	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.loadLock = func(_ string) (*lockfile.File, error) {
		return &lockfile.File{
			LocaleStates:  map[string]lockfile.LocaleCheckpoint{},
			ActiveRunID:   "run_1",
			RunCompleted:  completed,
			RunCheckpoint: checkpoint,
		}, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return source, nil
		default:
			return nil, os.ErrNotExist
		}
	}
	svc.translate = func(_ context.Context, _ translator.Request) (string, error) {
		return "", errors.New("translate should not be called for completed liquid entries")
	}

	var written []byte
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		if path != targetPath {
			t.Fatalf("unexpected write path %q", path)
		}
		written = append([]byte(nil), content...)
		return nil
	})

	report, err := svc.Run(context.Background(), Input{Workers: 1})
	if err != nil {
		t.Fatalf("run liquid from checkpoint: %v", err)
	}
	if report.ExecutableTotal != 0 || report.SkippedByLock != len(entries) {
		t.Fatalf("expected all liquid entries skipped by lock, got %+v", report)
	}

	out := string(written)
	if !strings.Contains(out, "<h1>FR(Welcome back)</h1>") || !strings.Contains(out, "<p>FR(Checkout now)</p>") {
		t.Fatalf("expected checkpointed liquid translations flushed, got %q", out)
	}
}

func realisticLiquidRunFixture() string {
	return `<section class="account-summary">
  {% if customer %}
    <h1>Welcome back, {{ customer.first_name }}!</h1>
  {% else %}
    <h1>Welcome to the shop</h1>
  {% endif %}

  {% capture cta_text %}
    Checkout now
  {% endcapture %}

  <a href="{{ routes.cart_url }}" class="button" {% if cart.item_count == 0 %} aria-disabled="true"{% endif %}>
    {{ cta_text }}
  </a>

  <ul>
    {% for product in collections.frontpage.products %}
      <li>
        <span>{{ product.title }}</span>
        <button type="button" data-product-id="{{ product.id }}">
          Add {{ product.title }} to cart
        </button>
      </li>
    {% endfor %}
  </ul>

  {{ 'general.accessibility.skip_to_content' | t }}

  {% comment %}
    <p>Do not translate this comment</p>
  {% endcomment %}
  {% raw %}
    <p>Do not translate raw {{ token }}</p>
  {% endraw %}
  {% schema %}
  {"name": "Account summary", "settings": [{"type": "text", "id": "heading", "label": "Heading"}]}
  {% endschema %}
  {% javascript %}
    console.log("Do not translate js");
  {% endjavascript %}
  {% stylesheet %}
    .account-summary::before { content: "Do not translate css"; }
  {% endstylesheet %}
</section>
`
}

func assertLiquidRunOutputPreserved(t *testing.T, out string) {
	t.Helper()
	for _, want := range []string{
		"{% if customer %}",
		"{% endif %}",
		"{% if cart.item_count == 0 %} aria-disabled=\"true\"{% endif %}",
		"{% for product in collections.frontpage.products %}",
		"{% endfor %}",
		"{{ 'general.accessibility.skip_to_content' | t }}",
		"<p>Do not translate this comment</p>",
		"<p>Do not translate raw {{ token }}</p>",
		`{"name": "Account summary", "settings": [{"type": "text", "id": "heading", "label": "Heading"}]}`,
		`console.log("Do not translate js");`,
		`.account-summary::before { content: "Do not translate css"; }`,
	} {
		if !strings.Contains(out, want) {
			t.Fatalf("expected output to preserve %q, got %q", want, out)
		}
	}
	if strings.Contains(out, "FR(Do not translate") || strings.Contains(out, "ES(Do not translate") || strings.Contains(out, "FR(Account summary") || strings.Contains(out, "ES(Account summary") {
		t.Fatalf("expected skipped Liquid regions to remain untranslated, got %q", out)
	}
}

func liquidKeyForSourceText(t *testing.T, entries map[string]string, sourceText string) string {
	t.Helper()
	for key, value := range entries {
		if value == sourceText {
			return key
		}
	}
	t.Fatalf("expected source text %q in liquid entries %#v", sourceText, entries)
	return ""
}

func TestRunWritesXLIFFWithInsertedUnitWhenExistingTargetPresent(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.xlf"
	targetPath := "/tmp/out.xlf"
	source := `<?xml version="1.0" encoding="UTF-8"?>
<xliff version="1.2">
  <file source-language="en" target-language="fr" datatype="plaintext" original="messages">
    <body>
      <trans-unit id="old">
        <source>Old text</source>
        <target>Old text</target>
      </trans-unit>
      <trans-unit id="new">
        <source>New text</source>
        <target>New text</target>
      </trans-unit>
    </body>
  </file>
</xliff>`
	target := `<?xml version="1.0" encoding="UTF-8"?>
<xliff version="1.2">
  <file source-language="en" target-language="fr" datatype="plaintext" original="messages">
    <body>
      <trans-unit id="old">
        <source>Old text</source>
        <target>Ancien texte</target>
      </trans-unit>
    </body>
  </file>
</xliff>`

	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(source), nil
		case targetPath:
			return []byte(target), nil
		default:
			return nil, os.ErrNotExist
		}
	}
	svc.loadLock = func(_ string) (*lockfile.File, error) {
		return &lockfile.File{RunCompleted: map[string]lockfile.RunCompletion{
			taskIdentity(targetPath, "old"): {SourceHash: hashSourceText("Old text")},
		}}, nil
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		if req.Source != "New text" {
			t.Fatalf("unexpected translation request: %q", req.Source)
		}
		return "Nouveau texte", nil
	}

	var written []byte
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		if path != targetPath {
			t.Fatalf("unexpected write path %q", path)
		}
		written = append([]byte(nil), content...)
		return nil
	})

	_, err := svc.Run(context.Background(), Input{})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}

	out := string(written)
	if !strings.Contains(out, "<trans-unit id=\"old\">") || !strings.Contains(out, "<target>Ancien texte</target>") {
		t.Fatalf("expected old translated unit preserved, got %q", out)
	}
	if !strings.Contains(out, "<trans-unit id=\"new\">") || !strings.Contains(out, "<target>Nouveau texte</target>") {
		t.Fatalf("expected inserted unit translated, got %q", out)
	}
}

func TestRunWritesPOWithInsertedEntryWhenExistingTargetPresent(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.po"
	targetPath := "/tmp/out.po"
	source := `msgid ""
msgstr ""
"Project-Id-Version: test\n"

msgid "old"
msgstr "Old text"

msgid "new"
msgstr "New text"
`
	target := `msgid ""
msgstr ""
"Project-Id-Version: test\n"

msgid "old"
msgstr "Ancien texte"
`

	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(source), nil
		case targetPath:
			return []byte(target), nil
		default:
			return nil, os.ErrNotExist
		}
	}
	svc.loadLock = func(_ string) (*lockfile.File, error) {
		return &lockfile.File{RunCompleted: map[string]lockfile.RunCompletion{
			taskIdentity(targetPath, "old"): {SourceHash: hashSourceText("Old text")},
		}}, nil
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		if req.Source != "New text" {
			t.Fatalf("unexpected translation request: %q", req.Source)
		}
		return "Nouveau texte", nil
	}

	var written []byte
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		if path != targetPath {
			t.Fatalf("unexpected write path %q", path)
		}
		written = append([]byte(nil), content...)
		return nil
	})

	_, err := svc.Run(context.Background(), Input{})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}

	out := string(written)
	if !strings.Contains(out, "msgid \"old\"\nmsgstr \"Ancien texte\"") {
		t.Fatalf("expected old translated entry preserved, got %q", out)
	}
	if !strings.Contains(out, "msgid \"new\"\nmsgstr \"Nouveau texte\"") {
		t.Fatalf("expected inserted entry translated, got %q", out)
	}
}

func TestRunWritesMarkdownWithInsertedSectionWhenExistingTargetPresent(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.md"
	targetPath := "/tmp/out.md"
	source := "# Guide\n\nExisting intro.\n\nNew section added.\n\nExisting outro.\n"
	target := "# Guide\n\nIntro existant.\n\nConclusion existante.\n"

	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(source), nil
		case targetPath:
			return []byte(target), nil
		default:
			return nil, os.ErrNotExist
		}
	}

	sourceEntries, err := (translationfileparser.MarkdownParser{}).Parse([]byte(source))
	if err != nil {
		t.Fatalf("parse source: %v", err)
	}
	var newSectionKey, newSectionText string
	for key, value := range sourceEntries {
		if strings.TrimSpace(value) == "New section added." {
			newSectionKey = key
			newSectionText = value
			break
		}
	}
	if newSectionKey == "" {
		t.Fatalf("expected key for inserted source section")
	}

	svc.loadLock = func(_ string) (*lockfile.File, error) {
		completed := map[string]lockfile.RunCompletion{}
		for key, value := range sourceEntries {
			if key == newSectionKey {
				continue
			}
			completed[taskIdentity(targetPath, key)] = lockfile.RunCompletion{SourceHash: hashSourceText(value)}
		}
		return &lockfile.File{RunCompleted: completed}, nil
	}

	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		if req.Source != newSectionText {
			t.Fatalf("unexpected translation request for skipped entry: %q", req.Source)
		}
		return "Nouvelle section ajoutee.", nil
	}

	var written []byte
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		if path != targetPath {
			t.Fatalf("unexpected write path %q", path)
		}
		written = append([]byte(nil), content...)
		return nil
	})

	_, err = svc.Run(context.Background(), Input{})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}

	out := string(written)
	if !strings.Contains(out, "Intro existant.") {
		t.Fatalf("expected existing translated intro preserved, got %q", out)
	}
	if !strings.Contains(out, "Nouvelle section ajoutee.") {
		t.Fatalf("expected inserted section translated, got %q", out)
	}
	if !strings.Contains(out, "Conclusion existante.") {
		t.Fatalf("expected existing translated outro preserved, got %q", out)
	}
}

func TestRunMarkdownInsertionSkipsFollowingLegacyTaskHashEntries(t *testing.T) {
	sourcePath := "/tmp/source.md"
	targetPath := "/tmp/out.md"
	sourceBefore := "# Guide\n\nExisting intro.\n\nExisting outro.\n"
	sourceAfter := "# Guide\n\nExisting intro.\n\nNew section added.\n\nExisting outro.\n"
	targetBefore := "# Guide\n\nIntro existant.\n\nConclusion existante.\n"
	cfg := testConfig(sourcePath, targetPath)

	planner := newTestService()
	planner.readFile = func(path string) ([]byte, error) {
		if path == sourcePath {
			return []byte(sourceBefore), nil
		}
		return nil, os.ErrNotExist
	}
	beforeTasks, _, err := planner.planTasks(&cfg, "", "", nil, nil, nil, nil)
	if err != nil {
		t.Fatalf("plan before tasks: %v", err)
	}
	if len(beforeTasks) == 0 {
		t.Fatalf("expected markdown tasks before insertion")
	}

	completed := map[string]lockfile.RunCompletion{}
	for _, task := range beforeTasks {
		completed[taskIdentity(task.TargetPath, task.EntryKey)] = lockfile.RunCompletion{
			SourceHash: taskLockSourceHash(task),
			TaskHash:   legacyContextSensitiveLockTaskHash(task),
		}
	}
	lockState := &lockfile.File{RunCompleted: completed}

	svc := newTestService()
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		return &cfg, nil
	}
	svc.loadLock = func(_ string) (*lockfile.File, error) { return lockState, nil }
	svc.saveLock = func(_ string, f lockfile.File) error {
		*lockState = f
		return nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(sourceAfter), nil
		case targetPath:
			return []byte(targetBefore), nil
		default:
			return nil, os.ErrNotExist
		}
	}

	var translated []string
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		translated = append(translated, req.Source)
		if req.Source != "New section added." {
			t.Fatalf("unexpected translation request for unchanged markdown entry: %q", req.Source)
		}
		return "Nouvelle section ajoutee.", nil
	}

	var written []byte
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		if path != targetPath {
			t.Fatalf("unexpected write path %q", path)
		}
		written = append([]byte(nil), content...)
		return nil
	})

	report, err := svc.Run(context.Background(), Input{Workers: 1})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}
	if report.SkippedByLock != len(beforeTasks) || report.ExecutableTotal != 1 || report.Succeeded != 1 {
		t.Fatalf("expected only inserted markdown section to execute, got %+v", report)
	}
	if len(translated) != 1 || translated[0] != "New section added." {
		t.Fatalf("expected one translation call for inserted section, got %v", translated)
	}

	out := string(written)
	for _, want := range []string{"Intro existant.", "Nouvelle section ajoutee.", "Conclusion existante."} {
		if !strings.Contains(out, want) {
			t.Fatalf("expected output to contain %q, got %q", want, out)
		}
	}

	afterPlanner := newTestService()
	afterPlanner.readFile = func(path string) ([]byte, error) {
		if path == sourcePath {
			return []byte(sourceAfter), nil
		}
		return nil, os.ErrNotExist
	}
	afterTasks, _, err := afterPlanner.planTasks(&cfg, "", "", nil, nil, nil, nil)
	if err != nil {
		t.Fatalf("plan after tasks: %v", err)
	}
	var outroTask Task
	for _, task := range afterTasks {
		if task.SourceText == "Existing outro." {
			outroTask = task
			break
		}
	}
	if outroTask.EntryKey == "" {
		t.Fatalf("expected task for unchanged trailing markdown section")
	}
	completion := lockState.RunCompleted[taskIdentity(targetPath, outroTask.EntryKey)]
	if got, want := completion.TaskHash, lockTaskHash(outroTask); got != want {
		t.Fatalf("expected trailing section lock hash migrated to %q, got %q", want, got)
	}
}

func TestRunWritesAppleStringsUsingSourceTemplateWhenTargetMissing(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.strings"
	targetPath := "/tmp/out.strings"
	source := `/* Greeting */
"hello" = "Hello";
"multiline" = "First\nSecond";
`

	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(source), nil
		default:
			return nil, os.ErrNotExist
		}
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		if req.Source == "First\nSecond" {
			return "Premier\nDeuxieme", nil
		}
		return "FR(" + req.Source + ")", nil
	}

	var written []byte
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		if path != targetPath {
			t.Fatalf("unexpected write path %q", path)
		}
		written = append([]byte(nil), content...)
		return nil
	})

	_, err := svc.Run(context.Background(), Input{})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}

	out := string(written)
	if !strings.Contains(out, "/* Greeting */") {
		t.Fatalf("expected comment preserved, got %q", out)
	}
	if !strings.Contains(out, `"hello" = "FR(Hello)";`) {
		t.Fatalf("expected greeting translated, got %q", out)
	}
	if !strings.Contains(out, `"multiline" = "Premier\nDeuxieme";`) {
		t.Fatalf("expected multiline translation escaped, got %q", out)
	}
}

func TestRunWritesPHPArrayLocaleUsingSourceTemplateWhenTargetMissing(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.php"
	targetPath := "/tmp/out.php"
	source := `<?php

return [
    // Authentication copy.
    'auth' => [
        'failed' => 'These credentials do not match our records.',
    ],
    'items' => [
        'one' => ':count item',
        'other' => ':count items',
    ],
];
`

	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(source), nil
		default:
			return nil, os.ErrNotExist
		}
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		switch req.Source {
		case "These credentials do not match our records.":
			return "Ces identifiants ne correspondent pas a nos dossiers.", nil
		case ":count item":
			return ":count element", nil
		case ":count items":
			return ":count elements", nil
		default:
			t.Fatalf("unexpected translation request: %q", req.Source)
			return "", nil
		}
	}

	var written []byte
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		if path != targetPath {
			t.Fatalf("unexpected write path %q", path)
		}
		written = append([]byte(nil), content...)
		return nil
	})

	_, err := svc.Run(context.Background(), Input{})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}

	out := string(written)
	for _, needle := range []string{
		"// Authentication copy.",
		"'failed' => 'Ces identifiants ne correspondent pas a nos dossiers.'",
		"'one' => ':count element'",
		"'other' => ':count elements'",
	} {
		if !strings.Contains(out, needle) {
			t.Fatalf("expected PHP output to contain %q, got:\n%s", needle, out)
		}
	}
}

func TestRunWritesAppleStringsWithInsertedKeyWhenExistingTargetPresent(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.strings"
	targetPath := "/tmp/out.strings"
	source := `"old" = "Old text";
"new" = "New text";
`
	target := `"old" = "Ancien texte";
`

	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(source), nil
		case targetPath:
			return []byte(target), nil
		default:
			return nil, os.ErrNotExist
		}
	}
	svc.loadLock = func(_ string) (*lockfile.File, error) {
		return &lockfile.File{RunCompleted: map[string]lockfile.RunCompletion{
			taskIdentity(targetPath, "old"): {SourceHash: hashSourceText("Old text")},
		}}, nil
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		if req.Source != "New text" {
			t.Fatalf("unexpected translation request: %q", req.Source)
		}
		return "Nouveau texte", nil
	}

	var written []byte
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		if path != targetPath {
			t.Fatalf("unexpected write path %q", path)
		}
		written = append([]byte(nil), content...)
		return nil
	})

	_, err := svc.Run(context.Background(), Input{})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}

	out := string(written)
	if !strings.Contains(out, `"old" = "Ancien texte";`) {
		t.Fatalf("expected old translated key preserved, got %q", out)
	}
	if !strings.Contains(out, `"new" = "Nouveau texte";`) {
		t.Fatalf("expected inserted key translated, got %q", out)
	}
}

func TestRunWritesAppleStringsdictUsingSourceTemplateWhenTargetMissing(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.stringsdict"
	targetPath := "/tmp/out.stringsdict"
	source := `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0">
<dict>
  <key>item_count</key>
  <dict>
    <key>NSStringLocalizedFormatKey</key>
    <string>%#@items@</string>
    <key>items</key>
    <dict>
      <key>one</key>
      <string>%d item</string>
      <key>other</key>
      <string>%d items</string>
    </dict>
  </dict>
</dict>
</plist>
`

	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(source), nil
		default:
			return nil, os.ErrNotExist
		}
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		switch req.Source {
		case "%d item":
			return "%d article", nil
		case "%d items":
			return "%d articles", nil
		case "%#@items@", "NSStringPluralRuleType", "d":
			t.Fatalf("metadata string %q must not be translated", req.Source)
			return "", nil
		default:
			return req.Source, nil
		}
	}

	var written []byte
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		if path != targetPath {
			t.Fatalf("unexpected write path %q", path)
		}
		written = append([]byte(nil), content...)
		return nil
	})

	_, err := svc.Run(context.Background(), Input{})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}

	out := string(written)
	if !strings.Contains(out, "<string>%#@items@</string>") {
		t.Fatalf("expected format placeholder preserved, got %q", out)
	}
	if !strings.Contains(out, "<string>%d article</string>") {
		t.Fatalf("expected one plural category translated, got %q", out)
	}
	if !strings.Contains(out, "<string>%d articles</string>") {
		t.Fatalf("expected other plural category translated, got %q", out)
	}
}

func TestRunWritesAppleStringsdictWithInsertedKeyWhenExistingTargetPresent(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.stringsdict"
	targetPath := "/tmp/out.stringsdict"
	source := `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0">
<dict>
  <key>old</key>
  <string>Old text</string>
  <key>new</key>
  <string>New text</string>
</dict>
</plist>
`
	target := `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0">
<dict>
  <key>old</key>
  <string>Ancien texte</string>
</dict>
</plist>
`

	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(source), nil
		case targetPath:
			return []byte(target), nil
		default:
			return nil, os.ErrNotExist
		}
	}
	svc.loadLock = func(_ string) (*lockfile.File, error) {
		return &lockfile.File{RunCompleted: map[string]lockfile.RunCompletion{
			taskIdentity(targetPath, "old"): {SourceHash: hashSourceText("Old text")},
		}}, nil
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		if req.Source != "New text" {
			t.Fatalf("unexpected translation request: %q", req.Source)
		}
		return "Nouveau texte", nil
	}

	var written []byte
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		if path != targetPath {
			t.Fatalf("unexpected write path %q", path)
		}
		written = append([]byte(nil), content...)
		return nil
	})

	_, err := svc.Run(context.Background(), Input{})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}

	out := string(written)
	if !strings.Contains(out, "<key>old</key>\n  <string>Ancien texte</string>") {
		t.Fatalf("expected old translated key preserved, got %q", out)
	}
	if !strings.Contains(out, "<key>new</key>\n  <string>Nouveau texte</string>") {
		t.Fatalf("expected inserted key translated, got %q", out)
	}
}

func TestRunWritesAndroidXMLResourcesUsingSourceTemplate(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/app/src/main/res/values/strings.xml"
	targetPath := "/tmp/app/src/main/res/values-fr/strings.xml"
	source := `<?xml version="1.0" encoding="utf-8"?>
<resources xmlns:xliff="urn:oasis:names:tc:xliff:document:1.2">
  <!-- keep comment -->
  <string name="welcome" formatted="true">Hello <xliff:g id="user">%1$s</xliff:g></string>
  <string name="debug_only" translatable="false">Debug only</string>
  <plurals name="item_count">
    <item quantity="one">%d item</item>
    <item quantity="other">%d items</item>
  </plurals>
</resources>
`

	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(source), nil
		default:
			return nil, os.ErrNotExist
		}
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		switch req.Source {
		case `Hello <xliff:g id="user">%1$s</xliff:g>`:
			return `Bonjour <xliff:g id="user">%1$s</xliff:g>`, nil
		case "%d item":
			return "%d article", nil
		case "%d items":
			return "%d articles", nil
		case "Debug only":
			t.Fatalf("translatable=false Android string must not be translated")
			return "", nil
		default:
			return req.Source, nil
		}
	}

	var written []byte
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		if path != targetPath {
			t.Fatalf("unexpected write path %q", path)
		}
		written = append([]byte(nil), content...)
		return nil
	})

	_, err := svc.Run(context.Background(), Input{})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}

	out := string(written)
	for _, want := range []string{
		"<!-- keep comment -->",
		`formatted="true"`,
		`<string name="debug_only" translatable="false">Debug only</string>`,
		`Bonjour <xliff:g id="user">%1$s</xliff:g>`,
		`<item quantity="one">%d article</item>`,
		`<item quantity="other">%d articles</item>`,
	} {
		if !strings.Contains(out, want) {
			t.Fatalf("expected Android XML output to contain %q, got %q", want, out)
		}
	}
}

func TestRunWritesCSVUsingSourceTemplateWhenTargetMissing(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.csv"
	targetPath := "/tmp/out.csv"
	source := "key,source,target\nhello,Hello,Hello\n"

	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(source), nil
		default:
			return nil, os.ErrNotExist
		}
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		return "FR(" + req.Source + ")", nil
	}

	var written []byte
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		if path != targetPath {
			t.Fatalf("unexpected write path %q", path)
		}
		written = append([]byte(nil), content...)
		return nil
	})

	_, err := svc.Run(context.Background(), Input{})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}

	out := string(written)
	if !strings.Contains(out, "key,source,target") {
		t.Fatalf("expected csv headers preserved, got %q", out)
	}
	if !strings.Contains(out, "hello,Hello,FR(Hello)") {
		t.Fatalf("expected csv translation written to target column, got %q", out)
	}
}

func TestRunWritesCSVPerLocaleLayoutIntoTargetLocaleColumn(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.csv"
	targetPath := "/tmp/out.csv"
	source := "id,en,fr,notes\nhello,Hello,Hello,shared note\nbye,Goodbye,Goodbye,legacy note\n"
	target := "id,en,fr,notes\nhello,Hello,Salut,shared note\nbye,Goodbye,Au revoir,legacy note\n"

	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(source), nil
		case targetPath:
			return []byte(target), nil
		default:
			return nil, os.ErrNotExist
		}
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		if req.Source == "Hello" {
			return "Bonjour", nil
		}
		if req.Source == "Goodbye" {
			return "Au revoir", nil
		}
		return "", errors.New("unexpected source text")
	}

	var written []byte
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		if path != targetPath {
			t.Fatalf("unexpected write path %q", path)
		}
		written = append([]byte(nil), content...)
		return nil
	})

	_, err := svc.Run(context.Background(), Input{})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}

	out := string(written)
	if !strings.Contains(out, "id,en,fr,notes") {
		t.Fatalf("expected csv headers preserved, got %q", out)
	}
	if !strings.Contains(out, "hello,Hello,Bonjour,shared note") {
		t.Fatalf("expected fr column update for hello row, got %q", out)
	}
	if !strings.Contains(out, "bye,Goodbye,Au revoir,legacy note") {
		t.Fatalf("expected fr column update for bye row, got %q", out)
	}
	if strings.Contains(out, "hello,Bonjour,Salut,shared note") || strings.Contains(out, "bye,Au revoir,Goodbye,legacy note") {
		t.Fatalf("expected non-target columns untouched, got %q", out)
	}
}

func TestRunReadsTSVSourceLocaleWhenItIsNotTheFirstValueColumn(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.tsv"
	targetPath := "/tmp/out.tsv"
	source := "id\tfr\ten\nhello\tBonjour\tHello\n"

	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(source), nil
		default:
			return nil, os.ErrNotExist
		}
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		if req.Source != "Hello" {
			return "", errors.New("unexpected source text " + req.Source)
		}
		return "Salut", nil
	}

	var written []byte
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		if path != targetPath {
			t.Fatalf("unexpected write path %q", path)
		}
		written = append([]byte(nil), content...)
		return nil
	})

	_, err := svc.Run(context.Background(), Input{})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}

	out := string(written)
	if !strings.Contains(out, "hello\tSalut\tHello") {
		t.Fatalf("expected English source and French target column, got %q", out)
	}
}

func TestRunPreservesExistingCSVTargetLocaleValuesForUnchangedKeys(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.csv"
	targetPath := "/tmp/out.csv"
	source := "id,en,fr,notes\nhello,Hello,Hello,shared note\nbye,Goodbye,Goodbye,legacy note\n"
	target := "id,en,fr,notes\nhello,Hello,Salut,shared note\nbye,Goodbye,Au revoir,legacy note\n"

	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(source), nil
		case targetPath:
			return []byte(target), nil
		default:
			return nil, os.ErrNotExist
		}
	}
	svc.loadLock = func(_ string) (*lockfile.File, error) {
		return &lockfile.File{RunCompleted: map[string]lockfile.RunCompletion{
			taskIdentity(targetPath, "bye"): {SourceHash: hashSourceText("Goodbye")},
		}}, nil
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		if req.Source != "Hello" {
			t.Fatalf("unexpected translation source: %q", req.Source)
		}
		return "Bonjour", nil
	}

	var written []byte
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		if path != targetPath {
			t.Fatalf("unexpected write path %q", path)
		}
		written = append([]byte(nil), content...)
		return nil
	})

	_, err := svc.Run(context.Background(), Input{})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}

	out := string(written)
	if !strings.Contains(out, "hello,Hello,Bonjour,shared note") {
		t.Fatalf("expected translated hello row in fr column, got %q", out)
	}
	if !strings.Contains(out, "bye,Goodbye,Au revoir,legacy note") {
		t.Fatalf("expected existing fr value for locked key preserved, got %q", out)
	}
	if strings.Contains(out, "bye,Goodbye,Goodbye,legacy note") {
		t.Fatalf("expected run not to overwrite fr with source-column value, got %q", out)
	}
}

func TestRunReturnsFatalErrorWhenLockWriteFails(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"a":"A"}`), nil
		case targetPath:
			return []byte(`{}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}
	svc.saveLock = func(_ string, _ lockfile.File) error {
		return errors.New("disk full")
	}

	writeCount := 0
	svc.writeFile = serialWriteFile(func(_ string, _ []byte) error {
		writeCount++
		return nil
	})

	_, err := svc.Run(context.Background(), Input{})
	if err == nil || !strings.Contains(err.Error(), "persist lock state") {
		t.Fatalf("expected fatal lock persistence error, got %v", err)
	}
	if writeCount != 0 {
		t.Fatalf("expected no output flush on fatal lock error, got %d writes", writeCount)
	}
}

func TestRunDryRunReportsPruneCandidates(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"hello":"Hello","nested.title":"Title"}`), nil
		case targetPath:
			return []byte(`{"hello":"Bonjour","nested":{"title":"Titre","old":"Ancien"},"legacy":"Legacy"}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}

	report, err := svc.Run(context.Background(), Input{DryRun: true, Prune: true})
	if err != nil {
		t.Fatalf("run dry-run prune: %v", err)
	}
	if len(report.PruneCandidates) != 2 {
		t.Fatalf("expected 2 prune candidates, got %+v", report.PruneCandidates)
	}
	if report.PruneCandidates[0].EntryKey != "legacy" || report.PruneCandidates[1].EntryKey != "nested.old" {
		t.Fatalf("unexpected prune candidates ordering: %+v", report.PruneCandidates)
	}
}

func TestRunPruneWithZeroCandidatesAndNoExecutableDoesNotFail(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"hello":"Hello"}`), nil
		case targetPath:
			return []byte(`{"hello":"Bonjour"}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}
	svc.loadLock = func(_ string) (*lockfile.File, error) {
		return &lockfile.File{
			RunCompleted: map[string]lockfile.RunCompletion{
				taskIdentity(targetPath, "hello"): {SourceHash: hashSourceText("Hello")},
			},
		}, nil
	}
	svc.translate = func(_ context.Context, _ translator.Request) (string, error) {
		t.Fatalf("did not expect translation call with zero executable tasks")
		return "", nil
	}
	svc.writeFile = serialWriteFile(func(_ string, _ []byte) error {
		t.Fatalf("did not expect writes when no prune candidates exist")
		return nil
	})

	report, err := svc.Run(context.Background(), Input{Prune: true})
	if err != nil {
		t.Fatalf("run prune with zero candidates: %v", err)
	}
	if len(report.PruneCandidates) != 0 {
		t.Fatalf("expected zero prune candidates, got %+v", report.PruneCandidates)
	}
	if report.PruneApplied != 0 {
		t.Fatalf("expected prune_applied=0, got %+v", report)
	}
}

func TestNormalizeTargetLocalesRejectsEmptyValuesWithoutPlanningPrefix(t *testing.T) {
	_, err := normalizeTargetLocales([]string{" ", "de"})
	if err == nil {
		t.Fatalf("expected empty target locale error")
	}
	if err.Error() != "target locale must not be empty" {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestRunPruneRemovesStaleKeysForJSONAndNestedKeys(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"hello":"Hello","nested.title":"Title"}`), nil
		case targetPath:
			return []byte(`{"hello":"Bonjour","nested":{"title":"Titre","old":"Ancien"},"legacy":"Legacy"}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		if req.Source == "Hello" {
			return "Salut", nil
		}
		return "Titre mis à jour", nil
	}

	var written []byte
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		if path != targetPath {
			t.Fatalf("unexpected write path %q", path)
		}
		written = append([]byte(nil), content...)
		return nil
	})

	report, err := svc.Run(context.Background(), Input{Prune: true})
	if err != nil {
		t.Fatalf("run prune: %v", err)
	}
	if report.PruneApplied != 2 {
		t.Fatalf("expected 2 prune deletions applied, got %+v", report)
	}

	var payload map[string]any
	if err := json.Unmarshal(written, &payload); err != nil {
		t.Fatalf("decode written payload: %v", err)
	}
	if _, ok := payload["legacy"]; ok {
		t.Fatalf("expected legacy key pruned, got %+v", payload)
	}
	nested, ok := payload["nested"].(map[string]any)
	if !ok {
		t.Fatalf("expected nested object, got %+v", payload)
	}
	if _, ok := nested["old"]; ok {
		t.Fatalf("expected nested old key pruned, got %+v", nested)
	}
	if nested["title"] != "Titre mis à jour" {
		t.Fatalf("expected nested title preserved and updated, got %+v", nested)
	}
}

func TestRunPruneRemovesStaleLockEntries(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	lockState := &lockfile.File{
		RunCompleted: map[string]lockfile.RunCompletion{
			taskIdentity(targetPath, "hello"):        {SourceHash: hashSourceText("Hello")},
			taskIdentity(targetPath, "nested.title"): {SourceHash: hashSourceText("Title")},
			taskIdentity(targetPath, "legacy"):       {SourceHash: hashSourceText("Legacy")},
			taskIdentity(targetPath, "nested.old"):   {SourceHash: hashSourceText("Old")},
		},
	}
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.loadLock = func(_ string) (*lockfile.File, error) { return lockState, nil }
	svc.saveLock = func(_ string, f lockfile.File) error {
		*lockState = f
		return nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"hello":"Hello","nested.title":"Title"}`), nil
		case targetPath:
			return []byte(`{"hello":"Bonjour","nested":{"title":"Titre","old":"Ancien"},"legacy":"Legacy"}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		if req.Source == "Hello" {
			return "Salut", nil
		}
		return "Titre mis à jour", nil
	}
	svc.writeFile = serialWriteFile(func(_ string, _ []byte) error { return nil })

	_, err := svc.Run(context.Background(), Input{Prune: true})
	if err != nil {
		t.Fatalf("run prune: %v", err)
	}
	if _, ok := lockState.RunCompleted[taskIdentity(targetPath, "legacy")]; ok {
		t.Fatalf("expected legacy lock entry to be pruned, got %+v", lockState.RunCompleted)
	}
	if _, ok := lockState.RunCompleted[taskIdentity(targetPath, "nested.old")]; ok {
		t.Fatalf("expected nested.old lock entry to be pruned, got %+v", lockState.RunCompleted)
	}
	if _, ok := lockState.RunCompleted[taskIdentity(targetPath, "hello")]; !ok {
		t.Fatalf("expected hello lock entry to remain")
	}
}

func TestRunUnscopedPrunesStaleLockWithoutPruneFlag(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	lockState := &lockfile.File{
		RunCompleted: map[string]lockfile.RunCompletion{
			taskIdentity(targetPath, "hello"):  {SourceHash: hashSourceText("Hello")},
			taskIdentity(targetPath, "legacy"): {SourceHash: hashSourceText("Legacy")},
		},
	}
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.loadLock = func(_ string) (*lockfile.File, error) { return lockState, nil }
	svc.saveLock = func(_ string, f lockfile.File) error {
		*lockState = f
		return nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"hello":"Hello"}`), nil
		case targetPath:
			return []byte(`{"hello":"Bonjour","legacy":"Legacy"}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}
	svc.translate = func(_ context.Context, _ translator.Request) (string, error) {
		t.Fatal("did not expect translation when all tasks are lock-skipped")
		return "", nil
	}
	svc.writeFile = serialWriteFile(func(_ string, _ []byte) error {
		t.Fatal("did not expect writes without --prune")
		return nil
	})

	_, err := svc.Run(context.Background(), Input{})
	if err != nil {
		t.Fatalf("run: %v", err)
	}
	if _, ok := lockState.RunCompleted[taskIdentity(targetPath, "legacy")]; ok {
		t.Fatalf("expected stale legacy lock entry to be pruned, got %+v", lockState.RunCompleted)
	}
	if _, ok := lockState.RunCompleted[taskIdentity(targetPath, "hello")]; !ok {
		t.Fatalf("expected hello lock entry to remain")
	}
}

func TestRunScopedDoesNotPruneLockOutsideScope(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	legacyID := taskIdentity(targetPath, "legacy")
	lockState := &lockfile.File{
		RunCompleted: map[string]lockfile.RunCompletion{
			taskIdentity(targetPath, "hello"): {SourceHash: hashSourceText("Hello")},
			legacyID:                          {SourceHash: hashSourceText("Legacy")},
		},
	}
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.loadLock = func(_ string) (*lockfile.File, error) { return lockState, nil }
	svc.saveLock = func(_ string, f lockfile.File) error {
		*lockState = f
		return nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"hello":"Hello"}`), nil
		case targetPath:
			return []byte(`{"hello":"Bonjour","legacy":"Legacy"}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}
	svc.translate = func(_ context.Context, _ translator.Request) (string, error) {
		t.Fatal("did not expect translation when all tasks are lock-skipped")
		return "", nil
	}

	_, err := svc.Run(context.Background(), Input{Bucket: "ui"})
	if err != nil {
		t.Fatalf("run scoped: %v", err)
	}
	if _, ok := lockState.RunCompleted[legacyID]; !ok {
		t.Fatalf("expected stale lock entry to remain for scoped run, got %+v", lockState.RunCompleted)
	}
}

func TestRunWarnsWhenJSONTargetIsMalformedAndFallsBack(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"hello":"Hello"}`), nil
		case targetPath:
			return []byte(`{"hello":"Bonjour"`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		return "Salut", nil
	}

	var written []byte
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		if path != targetPath {
			t.Fatalf("unexpected write path %q", path)
		}
		written = append([]byte(nil), content...)
		return nil
	})

	report, err := svc.Run(context.Background(), Input{})
	if err != nil {
		t.Fatalf("run: %v", err)
	}
	if len(report.Warnings) == 0 {
		t.Fatalf("expected warning when existing json target is malformed")
	}
	joined := strings.Join(report.Warnings, "\n")
	if !strings.Contains(joined, "malformed") || !strings.Contains(joined, targetPath) {
		t.Fatalf("expected malformed target warning mentioning path, got %+v", report.Warnings)
	}

	var payload map[string]any
	if err := json.Unmarshal(written, &payload); err != nil {
		t.Fatalf("decode written payload: %v", err)
	}
	if payload["hello"] != "Salut" {
		t.Fatalf("expected translation to still succeed via fallback, got %+v", payload)
	}
}

func TestRunPruneSafetyLimitBlocksMassDeletion(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"hello":"Hello"}`), nil
		case targetPath:
			return []byte(`{"hello":"Bonjour","old":"ancien","older":"ancien2"}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}

	_, err := svc.Run(context.Background(), Input{Prune: true, PruneLimit: 1})
	if err == nil || !strings.Contains(err.Error(), "prune safety limit exceeded") {
		t.Fatalf("expected prune safety limit error, got %v", err)
	}
}

func TestRunFiltersTasksByBucket(t *testing.T) {
	svc := newTestService()
	uiSource := "/tmp/ui_source.json"
	uiTarget := "/tmp/ui_out.json"
	marketingSource := "/tmp/marketing_source.json"
	marketingTarget := "/tmp/marketing_out.json"
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(uiSource, uiTarget)
		cfg.Buckets["marketing"] = config.BucketConfig{Files: []config.BucketFileMapping{{From: marketingSource, To: marketingTarget}}}
		cfg.Groups["default"] = config.GroupConfig{Targets: []string{"fr"}, Buckets: []string{"ui", "marketing"}}
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case uiSource:
			return []byte(`{"ui_key":"Hello"}`), nil
		case marketingSource:
			return []byte(`{"mkt_key":"Bonjour"}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}

	report, err := svc.Run(context.Background(), Input{DryRun: true, Bucket: "marketing"})
	if err != nil {
		t.Fatalf("run dry-run: %v", err)
	}
	if report.PlannedTotal != 1 || report.ExecutableTotal != 1 {
		t.Fatalf("expected only one planned task for filtered bucket, got %+v", report)
	}
	if report.Executable[0].EntryKey != "mkt_key" {
		t.Fatalf("unexpected executable task: %+v", report.Executable)
	}
}

func TestRunReturnsErrorForUnknownBucketFilter(t *testing.T) {
	svc := newTestService()

	_, err := svc.Run(context.Background(), Input{DryRun: true, Bucket: "unknown"})
	if err == nil || !strings.Contains(err.Error(), `unknown bucket "unknown"`) {
		t.Fatalf("expected unknown bucket error, got %v", err)
	}
}

func TestRunFiltersTasksByGroup(t *testing.T) {
	svc := newTestService()
	sourceA := "/tmp/source_a.json"
	targetA := "/tmp/out_a.json"
	sourceB := "/tmp/source_b.json"
	targetB := "/tmp/out_b.json"
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourceA, targetA)
		cfg.Buckets["marketing"] = config.BucketConfig{
			Files: []config.BucketFileMapping{{From: sourceB, To: targetB}},
		}
		cfg.Groups = map[string]config.GroupConfig{
			"default": {Targets: []string{"fr"}, Buckets: []string{"ui"}},
			"tests":   {Targets: []string{"fr"}, Buckets: []string{"marketing"}},
		}
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourceA:
			return []byte(`{"ui_key":"UI"}`), nil
		case sourceB:
			return []byte(`{"mkt_key":"MKT"}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}

	report, err := svc.Run(context.Background(), Input{DryRun: true, Group: "tests"})
	if err != nil {
		t.Fatalf("run dry-run: %v", err)
	}
	if report.PlannedTotal != 1 || report.ExecutableTotal != 1 {
		t.Fatalf("expected one planned task for filtered group, got %+v", report)
	}
	if report.Executable[0].EntryKey != "mkt_key" {
		t.Fatalf("unexpected executable task: %+v", report.Executable)
	}
}

func TestRunReturnsErrorForUnknownGroupFilter(t *testing.T) {
	svc := newTestService()

	_, err := svc.Run(context.Background(), Input{DryRun: true, Group: "unknown"})
	if err == nil || !strings.Contains(err.Error(), `unknown group "unknown"`) {
		t.Fatalf("expected unknown group error, got %v", err)
	}
}

func TestRunAggregatesTokenUsageByLocaleAndBatch(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/fr_out.json"
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"hello":"Hello"}`), nil
		case "/tmp/fr_out.json":
			return []byte(`{}`), nil
		case "/tmp/es_out.json":
			return []byte(`{}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		cfg.Buckets["ui"] = config.BucketConfig{Files: []config.BucketFileMapping{{From: sourcePath, To: "/tmp/{{target}}_out.json"}}}
		cfg.Groups["default"] = config.GroupConfig{Targets: []string{"fr", "es"}, Buckets: []string{"ui"}}
		return &cfg, nil
	}
	svc.translate = func(ctx context.Context, req translator.Request) (string, error) {
		if req.TargetLanguage == "fr" {
			translator.SetUsage(ctx, translator.Usage{
				InputTokens:       10,
				OutputTokens:      4,
				TotalTokens:       14,
				CachedInputTokens: 2,
				ReasoningTokens:   1,
				TextInputTokens:   10,
				TextOutputTokens:  4,
			})
			return "Bonjour", nil
		}
		translator.SetUsage(ctx, translator.Usage{
			PromptTokens:             6,
			CompletionTokens:         3,
			TotalTokens:              9,
			CachedInputTokens:        1,
			ImageInputTokens:         6,
			AcceptedPredictionTokens: 2,
		})
		return "Hola", nil
	}

	var completed Event
	report, err := svc.Run(context.Background(), Input{OnEvent: func(e Event) {
		if e.Kind == EventCompleted {
			completed = e
		}
	}})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}
	if report.PromptTokens != 16 || report.CompletionTokens != 7 || report.TotalTokens != 23 {
		t.Fatalf("unexpected token totals: %+v", report.TokenUsage)
	}
	if report.InputTokens != 16 || report.OutputTokens != 7 || report.CachedInputTokens != 3 || report.ReasoningTokens != 1 {
		t.Fatalf("unexpected rich token totals: %+v", report.TokenUsage)
	}
	if completed.InputTokens != 16 || completed.OutputTokens != 7 || completed.CachedInputTokens != 3 || completed.ReasoningTokens != 1 || completed.AcceptedPredictionTokens != 2 {
		t.Fatalf("unexpected rich token totals on completed event: %+v", completed)
	}
	if len(report.LocaleUsage) != 2 {
		t.Fatalf("expected 2 locale usage entries, got %+v", report.LocaleUsage)
	}
	if got := report.LocaleUsage["fr"]; got.PromptTokens != 10 || got.CompletionTokens != 4 || got.TotalTokens != 14 || got.CachedInputTokens != 2 || got.ReasoningTokens != 1 {
		t.Fatalf("unexpected fr token usage: %+v", got)
	}
	if got := report.LocaleUsage["es"]; got.PromptTokens != 6 || got.CompletionTokens != 3 || got.TotalTokens != 9 || got.CachedInputTokens != 1 || got.AcceptedPredictionTokens != 2 {
		t.Fatalf("unexpected es token usage: %+v", got)
	}
	if len(report.Batches) != 2 {
		t.Fatalf("expected 2 batch usage entries, got %+v", report.Batches)
	}
	for _, batch := range report.Batches {
		if batch.TargetLocale == "fr" && (batch.CachedInputTokens != 2 || batch.ReasoningTokens != 1) {
			t.Fatalf("unexpected fr batch token usage: %+v", batch.TokenUsage)
		}
		if batch.TargetLocale == "es" && (batch.CachedInputTokens != 1 || batch.AcceptedPredictionTokens != 2) {
			t.Fatalf("unexpected es batch token usage: %+v", batch.TokenUsage)
		}
	}
}

func newTestService() *Service {
	now := time.Unix(1700000000, 0).UTC()
	sourcePath := "/tmp/source.json"

	return &Service{
		loadConfig: func(_ string) (*config.I18NConfig, error) {
			cfg := testConfig(sourcePath, "/tmp/out.json")
			return &cfg, nil
		},
		loadLock: func(_ string) (*lockfile.File, error) {
			return &lockfile.File{LocaleStates: map[string]lockfile.LocaleCheckpoint{}, RunCompleted: map[string]lockfile.RunCompletion{}}, nil
		},
		saveLock: func(_ string, _ lockfile.File) error { return nil },
		readFile: func(path string) ([]byte, error) {
			switch path {
			case sourcePath:
				return []byte(`{"hello":"Hello"}`), nil
			case "/tmp/out.json":
				return []byte(`{}`), nil
			default:
				return nil, filepath.ErrBadPattern
			}
		},
		writeFile: func(_ string, _ []byte) error { return nil },
		translate: func(_ context.Context, req translator.Request) (string, error) {
			return strings.ToUpper(req.Source), nil
		},
		editImage: func(_ context.Context, _ translator.ImageEditRequest) ([]byte, error) {
			return []byte("localized-image"), nil
		},
		newParser: translationfileparser.NewDefaultStrategy,
		now:       func() time.Time { return now },
		numCPU:    func() int { return 2 },

		lockPersistBatchSize:     32,
		lockPersistFlushInterval: 250 * time.Millisecond,
	}
}

func testConfig(sourcePath, targetPath string) config.I18NConfig {
	return config.I18NConfig{
		Locales: config.LocaleConfig{
			Source:  "en",
			Targets: []string{"fr"},
		},
		Buckets: map[string]config.BucketConfig{
			"ui": {
				Files: []config.BucketFileMapping{{
					From: sourcePath,
					To:   targetPath,
				}},
			},
		},
		Groups: map[string]config.GroupConfig{
			"default": {
				Targets: []string{"fr"},
				Buckets: []string{"ui"},
			},
		},
		LLM: config.LLMConfig{
			Profiles: map[string]config.LLMProfile{
				"default": {
					Provider: "openai",
					Model:    "gpt-4.1-mini",
					Prompt:   "Translate {{source}} to {{target}}: {{input}}",
				},
			},
		},
	}
}

func TestPlanTasksUsesImplicitDefaultGroupWhenGroupsOmitted(t *testing.T) {
	dir := t.TempDir()
	sourceUI := filepath.Join(dir, "ui", "en.json")
	sourceDocs := filepath.Join(dir, "docs", "en.json")
	targetUIFR := filepath.Join(dir, "out", "ui", "fr.json")
	targetUIES := filepath.Join(dir, "out", "ui", "es.json")
	targetDocsFR := filepath.Join(dir, "out", "docs", "fr.json")
	targetDocsES := filepath.Join(dir, "out", "docs", "es.json")

	if err := os.MkdirAll(filepath.Dir(sourceUI), 0o755); err != nil {
		t.Fatalf("mkdir ui source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(sourceDocs), 0o755); err != nil {
		t.Fatalf("mkdir docs source dir: %v", err)
	}
	if err := os.WriteFile(sourceUI, []byte(`{"hello":"Hello"}`), 0o644); err != nil {
		t.Fatalf("write ui source: %v", err)
	}
	if err := os.WriteFile(sourceDocs, []byte(`{"doc":"Hello docs"}`), 0o644); err != nil {
		t.Fatalf("write docs source: %v", err)
	}

	configPath := filepath.Join(dir, "i18n.yml")
	configContent := `
locales:
  source: en
  targets:
    - fr
    - es
buckets:
  docs:
    files:
      - from: ` + sourceDocs + `
        to: ` + filepath.Join(dir, "out", "docs", "{{target}}.json") + `
  ui:
    files:
      - from: ` + sourceUI + `
        to: ` + filepath.Join(dir, "out", "ui", "{{target}}.json") + `
llm:
  profiles:
    default:
      provider: openai
      model: gpt-4.1-mini
`
	if err := os.WriteFile(configPath, []byte(configContent), 0o644); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cfg, err := config.Load(configPath)
	if err != nil {
		t.Fatalf("load config: %v", err)
	}

	svc := newTestService()
	svc.readFile = os.ReadFile

	tasks, _, err := svc.planTasks(cfg, "", "", nil, nil, nil, nil)
	if err != nil {
		t.Fatalf("plan tasks: %v", err)
	}
	if got, want := len(tasks), 4; got != want {
		t.Fatalf("task count=%d, want %d", got, want)
	}

	targets := make(map[string]struct{}, len(tasks))
	for _, task := range tasks {
		targets[task.TargetPath] = struct{}{}
	}
	for _, target := range []string{targetUIFR, targetUIES, targetDocsFR, targetDocsES} {
		if _, ok := targets[target]; !ok {
			t.Fatalf("expected planned target %q, got %+v", target, tasks)
		}
	}
}

func TestPlanTasksSkipsEmptySourceText(t *testing.T) {
	dir := t.TempDir()
	sourcePath := filepath.Join(dir, "en.json")
	if err := os.WriteFile(sourcePath, []byte(`{"a":"one","b":"","c":"   "}`), 0o644); err != nil {
		t.Fatalf("write source: %v", err)
	}
	targetPath := filepath.Join(dir, "fr.json")
	cfg := testConfig(sourcePath, targetPath)
	svc := newTestService()
	svc.readFile = os.ReadFile

	tasks, _, err := svc.planTasks(&cfg, "", "", nil, nil, nil, nil)
	if err != nil {
		t.Fatalf("planTasks: %v", err)
	}
	if len(tasks) != 1 {
		t.Fatalf("expected 1 task for the non-empty source, got %d: %+v", len(tasks), tasks)
	}
	if tasks[0].EntryKey != "a" {
		t.Fatalf("entry key=%q, want a", tasks[0].EntryKey)
	}
}

func TestPlanTasksFixTargetsFiltersTasks(t *testing.T) {
	dir := t.TempDir()
	sourcePath := filepath.Join(dir, "en.json")
	if err := os.WriteFile(sourcePath, []byte(`{"a":"one","b":"two"}`), 0o644); err != nil {
		t.Fatalf("write source: %v", err)
	}
	targetPath := filepath.Join(dir, "fr.json")
	configPath := filepath.Join(dir, "i18n.yml")
	configContent := `
locales:
  source: en
  targets:
    - fr
buckets:
  ui:
    files:
      - from: ` + sourcePath + `
        to: ` + targetPath + `
groups:
  default:
    targets: [fr]
    buckets: [ui]
llm:
  profiles:
    default:
      provider: openai
      model: gpt-4.1-mini
`
	if err := os.WriteFile(configPath, []byte(configContent), 0o644); err != nil {
		t.Fatalf("write config: %v", err)
	}
	cfg, err := config.Load(configPath)
	if err != nil {
		t.Fatalf("load config: %v", err)
	}
	svc := newTestService()
	svc.readFile = os.ReadFile

	all, _, err := svc.planTasks(cfg, "", "", nil, nil, nil, nil)
	if err != nil {
		t.Fatalf("planTasks: %v", err)
	}
	if len(all) != 2 {
		t.Fatalf("expected 2 tasks without filter, got %d", len(all))
	}

	filtered, warns, err := svc.planTasks(cfg, "", "", nil, nil, []FixTarget{
		{SourcePath: sourcePath, TargetPath: targetPath, TargetLocale: "fr", EntryKey: "a"},
	}, nil)
	if err != nil {
		t.Fatalf("planTasks with FixTargets: %v", err)
	}
	if len(warns) != 0 {
		t.Fatalf("unexpected warnings: %v", warns)
	}
	if len(filtered) != 1 || filtered[0].EntryKey != "a" {
		t.Fatalf("expected one task for key a, got %+v", filtered)
	}

	_, warns, err = svc.planTasks(cfg, "", "", nil, nil, []FixTarget{
		{SourcePath: sourcePath, TargetPath: targetPath, TargetLocale: "fr", EntryKey: "missing"},
	}, nil)
	if err != nil {
		t.Fatalf("planTasks: %v", err)
	}
	if len(warns) != 1 || !strings.Contains(warns[0], "fix target matched no planned task") {
		t.Fatalf("expected unmatched fix target warning, got %v", warns)
	}
}

func TestPlanTasksFixMarkdownScopesIncludesAllKeys(t *testing.T) {
	dir := t.TempDir()
	sourcePath := filepath.Join(dir, "en.mdx")
	if err := os.WriteFile(sourcePath, []byte(`# Hi

Hello
`), 0o644); err != nil {
		t.Fatalf("write source: %v", err)
	}
	targetPath := filepath.Join(dir, "fr.mdx")
	configPath := filepath.Join(dir, "i18n.yml")
	configContent := `
locales:
  source: en
  targets:
    - fr
buckets:
  ui:
    files:
      - from: ` + sourcePath + `
        to: ` + targetPath + `
groups:
  default:
    targets: [fr]
    buckets: [ui]
llm:
  profiles:
    default:
      provider: openai
      model: gpt-4.1-mini
`
	if err := os.WriteFile(configPath, []byte(configContent), 0o644); err != nil {
		t.Fatalf("write config: %v", err)
	}
	cfg, err := config.Load(configPath)
	if err != nil {
		t.Fatalf("load config: %v", err)
	}
	svc := newTestService()
	svc.readFile = os.ReadFile

	scope := []FixMarkdownScope{
		{SourcePath: sourcePath, TargetPath: targetPath, TargetLocale: "fr"},
	}
	all, _, err := svc.planTasks(cfg, "", "", nil, nil, nil, scope)
	if err != nil {
		t.Fatalf("planTasks: %v", err)
	}
	if len(all) < 2 {
		t.Fatalf("expected at least 2 tasks for full MDX file, got %d", len(all))
	}
	keys := make(map[string]struct{}, len(all))
	for _, task := range all {
		keys[task.EntryKey] = struct{}{}
	}
	if len(keys) < 2 {
		t.Fatalf("expected multiple entry keys, got %v", keys)
	}

	warnsScope := []FixMarkdownScope{
		{SourcePath: sourcePath, TargetPath: filepath.Join(dir, "missing.mdx"), TargetLocale: "fr"},
	}
	_, warns, err := svc.planTasks(cfg, "", "", nil, nil, nil, warnsScope)
	if err != nil {
		t.Fatalf("planTasks: %v", err)
	}
	if len(warns) != 1 || !strings.Contains(warns[0], "fix markdown scope matched no planned task") {
		t.Fatalf("expected unmatched markdown scope warning, got %v", warns)
	}
}

func TestShouldIgnoreSourcePath(t *testing.T) {
	targets := []string{"fr", "es", "zh"}
	if !shouldIgnoreSourcePath("docs/fr/index.mdx", "", targets) {
		t.Fatalf("expected docs/fr/index.mdx to be ignored")
	}
	if !shouldIgnoreSourcePath("docs/es/guides/quickstart.mdx", "", targets) {
		t.Fatalf("expected nested locale path to be ignored")
	}
	if shouldIgnoreSourcePath("docs/index.mdx", "", targets) {
		t.Fatalf("expected root docs source path not to be ignored")
	}
}

func TestResolveSourcePathsWithDoublestar(t *testing.T) {
	dir := t.TempDir()
	if err := os.MkdirAll(filepath.Join(dir, "docs", "nested"), 0o755); err != nil {
		t.Fatalf("mkdir nested docs: %v", err)
	}
	if err := os.WriteFile(filepath.Join(dir, "docs", "index.mdx"), []byte("hi"), 0o644); err != nil {
		t.Fatalf("write root mdx: %v", err)
	}
	if err := os.WriteFile(filepath.Join(dir, "docs", "nested", "guide.mdx"), []byte("hi"), 0o644); err != nil {
		t.Fatalf("write nested mdx: %v", err)
	}

	pattern := filepath.Join(dir, "docs", "**", "*.mdx")
	paths, err := resolveSourcePaths(pattern)
	if err != nil {
		t.Fatalf("resolve source paths: %v", err)
	}
	if len(paths) != 2 {
		t.Fatalf("expected 2 paths, got %d (%v)", len(paths), paths)
	}
}

func TestResolveTargetPathWithDoublestar(t *testing.T) {
	sourcePattern := "docs/**/*.mdx"
	targetPattern := "docs/fr/**/*.mdx"
	sourcePath := "docs/guides/quickstart.mdx"

	got, err := resolveTargetPath(sourcePattern, targetPattern, sourcePath)
	if err != nil {
		t.Fatalf("resolve target path: %v", err)
	}
	if want := "docs/fr/guides/quickstart.mdx"; got != want {
		t.Fatalf("target path = %q, want %q", got, want)
	}
}

func TestResolveTargetPathRequiresDoublestarInTargetWhenSourceHasIt(t *testing.T) {
	_, err := resolveTargetPath("docs/**/*.mdx", "docs/fr/index.mdx", "docs/index.mdx")
	if err == nil || !strings.Contains(err.Error(), "must include glob tokens") {
		t.Fatalf("expected doublestar mapping error, got %v", err)
	}
}

func TestRunCompletedEventParityForEarlyExitAndFatalError(t *testing.T) {
	t.Run("dry run early exit", func(t *testing.T) {
		svc := newTestService()
		sourcePath := "/tmp/source.json"
		targetPath := "/tmp/out.json"
		svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
			cfg := testConfig(sourcePath, targetPath)
			return &cfg, nil
		}
		svc.readFile = func(path string) ([]byte, error) {
			switch path {
			case sourcePath:
				return []byte(`{"a":"A"}`), nil
			default:
				return nil, filepath.ErrBadPattern
			}
		}

		var completed Event
		report, err := svc.Run(context.Background(), Input{DryRun: true, OnEvent: func(e Event) {
			if e.Kind == EventCompleted {
				completed = e
			}
		}})
		if err != nil {
			t.Fatalf("run dry run: %v", err)
		}
		if completed.PlannedTotal != report.PlannedTotal || completed.SkippedByLock != report.SkippedByLock || completed.ExecutableTotal != report.ExecutableTotal {
			t.Fatalf("completed event mismatch: event=%+v report=%+v", completed, report)
		}
	})

	t.Run("fatal error exit", func(t *testing.T) {
		svc := newTestService()
		sourcePath := "/tmp/source.json"
		targetPath := "/tmp/out.json"
		svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
			cfg := testConfig(sourcePath, targetPath)
			return &cfg, nil
		}
		svc.readFile = func(path string) ([]byte, error) {
			switch path {
			case sourcePath:
				return []byte(`{"a":"A"}`), nil
			case targetPath:
				return []byte(`{}`), nil
			default:
				return nil, filepath.ErrBadPattern
			}
		}
		svc.saveLock = func(_ string, _ lockfile.File) error {
			return errors.New("disk full")
		}

		var completed Event
		report, err := svc.Run(context.Background(), Input{OnEvent: func(e Event) {
			if e.Kind == EventCompleted {
				completed = e
			}
		}})
		if err == nil {
			t.Fatalf("expected fatal error")
		}
		if completed.PlannedTotal != report.PlannedTotal || completed.Succeeded != report.Succeeded || completed.Failed != report.Failed || completed.PersistedToLock != report.PersistedToLock {
			t.Fatalf("completed event mismatch: event=%+v report=%+v", completed, report)
		}
	})
}

func TestMarshalTargetFileDispatchParity(t *testing.T) {
	svc := newTestService()
	sourceTemplate := map[string][]byte{
		"/tmp/source.xlf":         []byte(`<?xml version="1.0" encoding="UTF-8"?><xliff version="1.2"><file><body><trans-unit id="hello"><source>Hello</source><target>Hello</target></trans-unit></body></file></xliff>`),
		"/tmp/source.po":          []byte("msgid \"hello\"\nmsgstr \"Hello\"\n"),
		"/tmp/source.md":          []byte("# Hello\n"),
		"/tmp/source.mdx":         []byte("# Hello\n"),
		"/tmp/source.adoc":        []byte("= Hello\n"),
		"/tmp/source.strings":     []byte("\"hello\" = \"Hello\";\n"),
		"/tmp/source.stringsdict": []byte("<?xml version=\"1.0\" encoding=\"UTF-8\"?><plist version=\"1.0\"><dict><key>hello</key><string>Hello</string></dict></plist>"),
		"/tmp/source.xcstrings":   []byte(`{"sourceLanguage":"en","strings":{"hello":{"localizations":{"en":{"stringUnit":{"state":"translated","value":"Hello"}}}}},"version":"1.0"}`),
		"/tmp/source.csv":         []byte("key,source,target\nhello,Hello,Hello\n"),
		"/tmp/source.json":        []byte(`{"hello":"Hello"}`),
		"/tmp/source.arb":         []byte(`{"@@locale":"en","hello":"Hello","@hello":{"description":"Greeting"}}`),
		"/tmp/source.ftl":         []byte("hello = Hello\n"),
		"/tmp/source.liquid":      []byte("<p>Hello</p>\n"),
		"/tmp/source.ts":          []byte(`export default { hello: "Hello" };`),
		"/tmp/source.xml":         []byte(`<locale><message key="hello">Hello</message></locale>`),
		"/tmp/source.resx":        []byte(`<root><data name="hello"><value>Hello</value></data></root>`),
		"/tmp/source.resw":        []byte(`<root><data name="hello"><value>Hello</value></data></root>`),
		"/tmp/source.properties":  []byte("hello=Hello\n"),
		"/tmp/source.ini":         []byte("hello=Hello\n"),
		"/tmp/source.srt":         []byte("1\n00:00:00,000 --> 00:00:01,000\nHello\n"),
		"/tmp/source.vtt":         []byte("WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nHello\n"),
		"/tmp/source.tsv":         []byte("key\tsource\ttarget\nhello\tHello\tHello\n"),
		"/tmp/source.toml":        []byte("hello = \"Hello\"\n"),
		"/tmp/source.sbv":         []byte("0:00:00.000,0:00:01.000\nHello\n"),
		"/tmp/source.svg":         []byte("<svg><text>Hello</text></svg>"),
	}
	svc.readFile = func(path string) ([]byte, error) {
		if b, ok := sourceTemplate[path]; ok {
			return b, nil
		}
		return nil, os.ErrNotExist
	}

	cases := []struct {
		target string
		source string
	}{
		{target: "/tmp/out.xlf", source: "/tmp/source.xlf"},
		{target: "/tmp/out.xlif", source: "/tmp/source.xlf"},
		{target: "/tmp/out.xliff", source: "/tmp/source.xlf"},
		{target: "/tmp/out.po", source: "/tmp/source.po"},
		{target: "/tmp/out.md", source: "/tmp/source.md"},
		{target: "/tmp/out.mdx", source: "/tmp/source.mdx"},
		{target: "/tmp/out.adoc", source: "/tmp/source.adoc"},
		{target: "/tmp/out.strings", source: "/tmp/source.strings"},
		{target: "/tmp/out.stringsdict", source: "/tmp/source.stringsdict"},
		{target: "/tmp/out.xcstrings", source: "/tmp/source.xcstrings"},
		{target: "/tmp/out.csv", source: "/tmp/source.csv"},
		{target: "/tmp/out.json", source: "/tmp/source.json"},
		{target: "/tmp/out.arb", source: "/tmp/source.arb"},
		{target: "/tmp/out.ftl", source: "/tmp/source.ftl"},
		{target: "/tmp/out.liquid", source: "/tmp/source.liquid"},
		{target: "/tmp/out.ts", source: "/tmp/source.ts"},
		{target: "/tmp/out.js", source: "/tmp/source.ts"},
		{target: "/tmp/out.xml", source: "/tmp/source.xml"},
		{target: "/tmp/out.resx", source: "/tmp/source.resx"},
		{target: "/tmp/out.resw", source: "/tmp/source.resw"},
		{target: "/tmp/out.properties", source: "/tmp/source.properties"},
		{target: "/tmp/out.ini", source: "/tmp/source.ini"},
		{target: "/tmp/out.srt", source: "/tmp/source.srt"},
		{target: "/tmp/out.vtt", source: "/tmp/source.vtt"},
		{target: "/tmp/out.tsv", source: "/tmp/source.tsv"},
		{target: "/tmp/out.toml", source: "/tmp/source.toml"},
		{target: "/tmp/out.sbv", source: "/tmp/source.sbv"},
		{target: "/tmp/out.svg", source: "/tmp/source.svg"},
	}

	for _, tc := range cases {
		values := map[string]string{"hello": "Bonjour"}
		ext := strings.ToLower(filepath.Ext(tc.target))
		if ext == ".liquid" || ext == ".srt" || ext == ".vtt" || ext == ".sbv" || ext == ".svg" || ext == ".md" || ext == ".mdx" || ext == ".adoc" {
			entries, err := svc.newParser().Parse(tc.source, sourceTemplate[tc.source])
			if err != nil {
				t.Fatalf("parse %s source: %v", tc.target, err)
			}
			values = map[string]string{}
			for key := range entries {
				values[key] = "Bonjour"
			}
		}
		content, warnings, err := svc.marshalTargetFile(tc.target, tc.source, "en", "fr", values, values, nil)
		if err != nil {
			t.Fatalf("marshal %s: %v", tc.target, err)
		}
		if len(content) == 0 {
			t.Fatalf("marshal %s returned empty content", tc.target)
		}
		if len(warnings) != 0 {
			t.Fatalf("marshal %s returned unexpected warnings: %+v", tc.target, warnings)
		}
	}
}

func TestMarshalGenericXMLTargetPreservesExistingTargetByKey(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.xml"
	targetPath := "/tmp/out.xml"
	source := []byte(`<?xml version="1.0" encoding="UTF-8"?>
<locale code="en-US">
  <section id="home">
    <string name="title">Welcome back</string>
    <body>Browse the catalog</body>
  </section>
</locale>`)
	target := []byte(`<?xml version="1.0" encoding="UTF-8"?>
<locale code="fr-FR">
  <!-- keep target metadata -->
  <section id="home">
    <string name="title">Bon retour</string>
    <body>Ancien catalogue</body>
  </section>
</locale>`)
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return source, nil
		case targetPath:
			return target, nil
		default:
			return nil, os.ErrNotExist
		}
	}

	values := map[string]string{
		"home.title": "Bon retour",
		"home.body":  "Parcourir le catalogue",
	}
	content, warnings, err := svc.marshalTargetFile(targetPath, sourcePath, "en", "fr", values, map[string]string{"home.body": "Parcourir le catalogue"}, nil)
	if err != nil {
		t.Fatalf("marshal xml target: %v", err)
	}
	if len(warnings) != 0 {
		t.Fatalf("unexpected warnings: %+v", warnings)
	}
	out := string(content)
	if !strings.Contains(out, `<locale code="fr-FR">`) || !strings.Contains(out, `<!-- keep target metadata -->`) {
		t.Fatalf("expected existing target structure preserved, got %q", out)
	}
	if !strings.Contains(out, `<string name="title">Bon retour</string>`) {
		t.Fatalf("expected existing target title preserved, got %q", out)
	}
	if !strings.Contains(out, `<body>Parcourir le catalogue</body>`) {
		t.Fatalf("expected staged XML body translation, got %q", out)
	}
}

func TestMarshalGenericXMLTargetRewritesSourceLocaleAttributeOnFirstRun(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.xml"
	targetPath := "/tmp/out.xml"
	source := []byte(`<?xml version="1.0" encoding="UTF-8"?>
<locale locale="en-US" xml:lang="en">
  <message key="hello">Hello</message>
</locale>`)
	svc.readFile = func(path string) ([]byte, error) {
		if path == sourcePath {
			return source, nil
		}
		return nil, os.ErrNotExist
	}

	content, warnings, err := svc.marshalTargetFile(targetPath, sourcePath, "en-US", "fr-FR", map[string]string{"hello": "Bonjour"}, map[string]string{"hello": "Bonjour"}, nil)
	if err != nil {
		t.Fatalf("marshal xml target: %v", err)
	}
	if len(warnings) != 0 {
		t.Fatalf("unexpected warnings: %+v", warnings)
	}
	out := string(content)
	for _, want := range []string{
		`locale="fr-FR"`,
		`xml:lang="fr"`,
		`<message key="hello">Bonjour</message>`,
	} {
		if !strings.Contains(out, want) {
			t.Fatalf("expected %q in XML output, got %q", want, out)
		}
	}
}

func TestMarshalLiquidTargetPreservesExistingTargetByPosition(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.liquid"
	targetPath := "/tmp/out.liquid"
	source := []byte("<h1>Welcome</h1>\n<p>Checkout now.</p>\n")
	target := []byte("<h1>Bienvenue</h1>\n<p>Ancien paiement.</p>\n")
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return source, nil
		case targetPath:
			return target, nil
		default:
			return nil, os.ErrNotExist
		}
	}

	entries, err := translationfileparser.LiquidParser{}.Parse(source)
	if err != nil {
		t.Fatalf("parse liquid source: %v", err)
	}
	var checkoutKey string
	for key, value := range entries {
		if value == "Checkout now." {
			checkoutKey = key
		}
	}
	if checkoutKey == "" {
		t.Fatalf("expected checkout key in %#v", entries)
	}

	content, warnings, err := svc.marshalTargetFile(targetPath, sourcePath, "en", "fr", map[string]string{checkoutKey: "Paiement maintenant."}, map[string]string{checkoutKey: "Paiement maintenant."}, nil)
	if err != nil {
		t.Fatalf("marshal liquid target: %v", err)
	}
	if len(warnings) != 0 {
		t.Fatalf("unexpected warnings: %+v", warnings)
	}

	out := string(content)
	if !strings.Contains(out, "<h1>Bienvenue</h1>") {
		t.Fatalf("expected existing target heading preserved, got %q", out)
	}
	if !strings.Contains(out, "<p>Paiement maintenant.</p>") {
		t.Fatalf("expected staged paragraph translation, got %q", out)
	}
}

func TestMarshalSourceTemplateTargetPrefersTargetTemplateForJSTSWhenAllKeysPresent(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.ts"
	targetPath := "/tmp/out.ts"
	source := []byte(`export default {
  title: "Welcome",
  cta: "Checkout",
};
`)
	target := []byte(`// Existing translator note.
export default {
  title: "Bienvenue",
  cta: "Acheter",
};
`)
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return source, nil
		case targetPath:
			return target, nil
		default:
			return nil, os.ErrNotExist
		}
	}

	content, err := svc.marshalSourceTemplateTarget(".ts", targetPath, sourcePath, "en", "fr", map[string]string{
		"title": "Salut",
		"cta":   "Acheter",
	}, nil)
	if err != nil {
		t.Fatalf("marshal js/ts target: %v", err)
	}
	out := string(content)
	if !strings.Contains(out, "// Existing translator note.") {
		t.Fatalf("expected target template comment preserved, got %q", out)
	}
	if !strings.Contains(out, `title: "Salut"`) || !strings.Contains(out, `cta: "Acheter"`) {
		t.Fatalf("expected values written into target template, got %q", out)
	}
}

func TestMarshalTargetFileJSONPrefersValidTargetTemplateAndPreservesMetadata(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	source := []byte(`{
  "checkout": {
    "title": "Checkout",
    "cta": "Submit order"
  }
}`)
	target := []byte(`{
  "checkout": {
    "title": "Ancien titre",
    "cta": "Ancien bouton",
    "meta": {
      "pinned": true,
      "weight": 2
    }
  },
  "version": 7
}`)
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return source, nil
		case targetPath:
			return target, nil
		default:
			return nil, os.ErrNotExist
		}
	}

	content, _, err := svc.marshalTargetFile(targetPath, sourcePath, "en", "fr", map[string]string{
		"checkout.title":    "Titre caisse",
		"checkout.cta":      "Valider",
		"checkout.subtitle": "Paiement sécurisé",
	}, map[string]string{
		"checkout.title":    "Titre caisse",
		"checkout.cta":      "Valider",
		"checkout.subtitle": "Paiement sécurisé",
	}, nil)
	if err != nil {
		t.Fatalf("marshal target file: %v", err)
	}

	var payload map[string]any
	if err := json.Unmarshal(content, &payload); err != nil {
		t.Fatalf("decode output: %v", err)
	}
	checkout, ok := payload["checkout"].(map[string]any)
	if !ok {
		t.Fatalf("expected checkout object, got %+v", payload["checkout"])
	}
	if checkout["title"] != "Titre caisse" || checkout["cta"] != "Valider" || checkout["subtitle"] != "Paiement sécurisé" {
		t.Fatalf("expected translated strings, got %+v", checkout)
	}
	meta, ok := checkout["meta"].(map[string]any)
	if !ok {
		t.Fatalf("expected checkout.meta object, got %+v", checkout["meta"])
	}
	if meta["pinned"] != true || meta["weight"] != float64(2) {
		t.Fatalf("expected metadata preserved, got %+v", meta)
	}
	if payload["version"] != float64(7) {
		t.Fatalf("expected top-level non-string field preserved, got %+v", payload["version"])
	}
}

func TestMarshalTargetFileJSONFallsBackToSourceTemplateWhenTargetMissingOrUnparsable(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	source := []byte(`{
  "home": {
    "title": "Welcome"
  },
  "meta": {
    "version": 1
  }
}`)
	unparsableTarget := []byte(`{"home":{"title":"Broken"`)

	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return source, nil
		case targetPath:
			return unparsableTarget, nil
		default:
			return nil, os.ErrNotExist
		}
	}

	content, _, err := svc.marshalTargetFile(targetPath, sourcePath, "en", "fr", map[string]string{
		"home.title": "Bienvenue",
	}, map[string]string{
		"home.title": "Bienvenue",
	}, nil)
	if err != nil {
		t.Fatalf("marshal target file with unparsable target: %v", err)
	}

	var payload map[string]any
	if err := json.Unmarshal(content, &payload); err != nil {
		t.Fatalf("decode output: %v", err)
	}
	home, ok := payload["home"].(map[string]any)
	if !ok || home["title"] != "Bienvenue" {
		t.Fatalf("expected translated home.title with source fallback, got %+v", payload["home"])
	}
	meta, ok := payload["meta"].(map[string]any)
	if !ok || meta["version"] != float64(1) {
		t.Fatalf("expected source metadata preserved on fallback, got %+v", payload["meta"])
	}

	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return source, nil
		case targetPath:
			return nil, os.ErrNotExist
		default:
			return nil, os.ErrNotExist
		}
	}
	content, _, err = svc.marshalTargetFile(targetPath, sourcePath, "en", "fr", map[string]string{
		"home.title": "Bienvenue",
	}, map[string]string{
		"home.title": "Bienvenue",
	}, nil)
	if err != nil {
		t.Fatalf("marshal target file with missing target: %v", err)
	}
	if err := json.Unmarshal(content, &payload); err != nil {
		t.Fatalf("decode output (missing target): %v", err)
	}
	home, ok = payload["home"].(map[string]any)
	if !ok || home["title"] != "Bienvenue" {
		t.Fatalf("expected translated home.title with missing-target fallback, got %+v", payload["home"])
	}
}

func TestMarshalTargetFileJSONPruneRemovesStaleStringsAndPreservesNonStrings(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	target := []byte(`{
  "hello": "Bonjour",
  "stale": "Supprimer",
  "nested": {
    "title": "Titre",
    "stale": "Ancien",
    "enabled": true
  },
  "count": 3,
  "flags": ["a", "b"]
}`)
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"hello":"Hello","nested":{"title":"Title"}}`), nil
		case targetPath:
			return target, nil
		default:
			return nil, os.ErrNotExist
		}
	}

	values := map[string]string{
		"hello":        "Salut",
		"nested.title": "Titre mis à jour",
		"rogue":        "Should be dropped",
	}
	pruneKeys := map[string]struct{}{
		"hello":        {},
		"nested.title": {},
	}
	content, _, err := svc.marshalTargetFile(targetPath, sourcePath, "en", "fr", values, values, pruneKeys)
	if err != nil {
		t.Fatalf("marshal target file with prune: %v", err)
	}

	var payload map[string]any
	if err := json.Unmarshal(content, &payload); err != nil {
		t.Fatalf("decode output: %v", err)
	}
	if payload["hello"] != "Salut" {
		t.Fatalf("expected translated hello, got %+v", payload["hello"])
	}
	if _, ok := payload["stale"]; ok {
		t.Fatalf("expected stale top-level string key pruned, got %+v", payload)
	}

	nested, ok := payload["nested"].(map[string]any)
	if !ok {
		t.Fatalf("expected nested object, got %+v", payload["nested"])
	}
	if nested["title"] != "Titre mis à jour" {
		t.Fatalf("expected nested.title updated, got %+v", nested)
	}
	if _, ok := nested["stale"]; ok {
		t.Fatalf("expected nested stale string key pruned, got %+v", nested)
	}
	if nested["enabled"] != true {
		t.Fatalf("expected nested non-string field preserved, got %+v", nested["enabled"])
	}
	if payload["count"] != float64(3) {
		t.Fatalf("expected top-level numeric field preserved, got %+v", payload["count"])
	}
	flags, ok := payload["flags"].([]any)
	if !ok || len(flags) != 2 {
		t.Fatalf("expected top-level array field preserved, got %+v", payload["flags"])
	}
	if _, ok := payload["rogue"]; ok {
		t.Fatalf("expected rogue staged key absent because not in pruneKeys, got %+v", payload)
	}
}

func TestMarshalTargetFileJSONReturnsBothErrorsWhenTargetAndSourceTemplatesFail(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"source":`), nil
		case targetPath:
			return []byte(`{"target":`), nil
		default:
			return nil, os.ErrNotExist
		}
	}

	_, _, err := svc.marshalTargetFile(targetPath, sourcePath, "en", "fr", map[string]string{"hello": "Salut"}, map[string]string{"hello": "Salut"}, nil)
	if err == nil {
		t.Fatalf("expected marshal error when both templates are invalid")
	}
	if !strings.Contains(err.Error(), "decode template") {
		t.Fatalf("expected target decode error in message, got %v", err)
	}
	if !strings.Contains(err.Error(), "fallback template") {
		t.Fatalf("expected fallback template context in message, got %v", err)
	}
	if !strings.Contains(err.Error(), sourcePath) {
		t.Fatalf("expected source template path in message, got %v", err)
	}
}

func TestMarshalTargetFileFormatJSPruneKeepsValidUntranslatedEntries(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	target := []byte(`{
  "a": {"defaultMessage": "A old", "description": "desc a"},
  "b": {"defaultMessage": "B old", "description": "desc b"},
  "stale": {"defaultMessage": "Stale old", "description": "desc stale"}
}`)
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{
  "a": {"defaultMessage":"A source","description":"src a"},
  "b": {"defaultMessage":"B source","description":"src b"}
}`), nil
		case targetPath:
			return target, nil
		default:
			return nil, os.ErrNotExist
		}
	}

	values := map[string]string{
		"a": "A new",
	}
	pruneKeys := map[string]struct{}{
		"a": {},
		"b": {},
	}
	content, _, err := svc.marshalTargetFile(targetPath, sourcePath, "en", "fr", values, values, pruneKeys)
	if err != nil {
		t.Fatalf("marshal target file formatjs prune: %v", err)
	}

	var payload map[string]map[string]any
	if err := json.Unmarshal(content, &payload); err != nil {
		t.Fatalf("decode output: %v", err)
	}
	if payload["a"]["defaultMessage"] != "A new" {
		t.Fatalf("expected key a updated, got %+v", payload["a"])
	}
	if payload["b"]["defaultMessage"] != "B old" {
		t.Fatalf("expected valid-but-untranslated key b preserved, got %+v", payload["b"])
	}
	if _, ok := payload["stale"]; ok {
		t.Fatalf("expected stale formatjs key pruned, got %+v", payload)
	}
}

func TestMarshalTargetFileReportsMarkdownPlaceholderFallbackWarning(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.md"
	targetPath := "/tmp/out.md"
	source := []byte("Open [docs](https://example.com/source-docs) and inspect <Badge text=\"beta\" />.\n")

	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return source, nil
		case targetPath:
			return nil, os.ErrNotExist
		default:
			return nil, os.ErrNotExist
		}
	}

	entries, err := (translationfileparser.MarkdownParser{}).Parse(source)
	if err != nil {
		t.Fatalf("parse source: %v", err)
	}
	var key, value string
	for k, v := range entries {
		key, value = k, v
	}

	content, warnings, err := svc.marshalTargetFile(targetPath, sourcePath, "en", "fr", map[string]string{key: strings.Replace(value, "HLMDPH_", "NOTPH_", 1)}, map[string]string{key: strings.Replace(value, "HLMDPH_", "NOTPH_", 1)}, nil)
	if err != nil {
		t.Fatalf("marshal markdown target: %v", err)
	}
	if string(content) != string(source) {
		t.Fatalf("expected source markdown fallback content, got %q", string(content))
	}
	if len(warnings) != 1 || !strings.Contains(warnings[0], "fell back to source") {
		t.Fatalf("expected placeholder fallback warning, got %+v", warnings)
	}
}

func TestMarshalSourceTemplateTargetPrefersTargetTemplateForXLIFFWhenAllKeysPresent(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.xlf"
	targetPath := "/tmp/out.xlf"
	source := []byte(`<?xml version="1.0" encoding="UTF-8"?>
<xliff version="1.2">
  <file source-language="en-US" target-language="fr">
    <body>
      <!-- source-note -->
      <trans-unit id="hello"><source>Hello</source><target>Hello</target></trans-unit>
    </body>
  </file>
</xliff>`)
	target := []byte(`<?xml version="1.0" encoding="UTF-8"?>
<xliff version="1.2">
  <file source-language="en-US" target-language="fr">
    <body>
      <!-- target-note -->
      <trans-unit id="hello"><source>Hello</source><target>Bonjour</target></trans-unit>
    </body>
  </file>
</xliff>`)
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return source, nil
		case targetPath:
			return target, nil
		default:
			return nil, os.ErrNotExist
		}
	}

	content, err := svc.marshalSourceTemplateTarget(".xlf", targetPath, sourcePath, "en", "fr", map[string]string{"hello": "Salut"}, nil)
	if err != nil {
		t.Fatalf("marshal source-template target: %v", err)
	}
	out := string(content)
	if !strings.Contains(out, "target-note") || strings.Contains(out, "source-note") {
		t.Fatalf("expected target template metadata preserved, got %q", out)
	}
}

func TestMarshalSourceTemplateTargetPrefersTargetTemplateForPOWhenAllKeysPresent(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.po"
	targetPath := "/tmp/out.po"
	source := []byte(`# source-comment
msgid "hello"
msgstr "Hello"
`)
	target := []byte(`# target-comment
msgid "hello"
msgstr "Bonjour"
`)
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return source, nil
		case targetPath:
			return target, nil
		default:
			return nil, os.ErrNotExist
		}
	}

	content, err := svc.marshalSourceTemplateTarget(".po", targetPath, sourcePath, "en", "fr", map[string]string{"hello": "Salut"}, nil)
	if err != nil {
		t.Fatalf("marshal source-template target: %v", err)
	}
	out := string(content)
	if !strings.Contains(out, "# target-comment") || strings.Contains(out, "# source-comment") {
		t.Fatalf("expected target template comment preserved, got %q", out)
	}
}

func TestMarshalSourceTemplateTargetPrefersTargetTemplateForStringsWhenAllKeysPresent(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.strings"
	targetPath := "/tmp/out.strings"
	source := []byte("/* source-comment */\n\"hello\" = \"Hello\";\n")
	target := []byte("/* target-comment */\n\"hello\" = \"Bonjour\";\n")
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return source, nil
		case targetPath:
			return target, nil
		default:
			return nil, os.ErrNotExist
		}
	}

	content, err := svc.marshalSourceTemplateTarget(".strings", targetPath, sourcePath, "en", "fr", map[string]string{"hello": "Salut"}, nil)
	if err != nil {
		t.Fatalf("marshal source-template target: %v", err)
	}
	out := string(content)
	if !strings.Contains(out, "target-comment") || strings.Contains(out, "source-comment") {
		t.Fatalf("expected target template comment preserved, got %q", out)
	}
}

func TestMarshalSourceTemplateTargetPrefersTargetTemplateForFluentWhenAllKeysPresent(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.ftl"
	targetPath := "/tmp/out.ftl"
	source := []byte("# source-comment\nhello = Hello\n")
	target := []byte("# target-comment\nhello = Bonjour\n")
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return source, nil
		case targetPath:
			return target, nil
		default:
			return nil, os.ErrNotExist
		}
	}

	content, err := svc.marshalSourceTemplateTarget(".ftl", targetPath, sourcePath, "en", "fr", map[string]string{"hello": "Salut"}, nil)
	if err != nil {
		t.Fatalf("marshal source-template target: %v", err)
	}
	out := string(content)
	if !strings.Contains(out, "target-comment") || strings.Contains(out, "source-comment") {
		t.Fatalf("expected target template comment preserved, got %q", out)
	}
	if !strings.Contains(out, "hello = Salut") {
		t.Fatalf("expected fluent value replacement, got %q", out)
	}
}

func TestMarshalSourceTemplateTargetPrefersTargetTemplateForStringsdictWhenAllKeysPresent(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.stringsdict"
	targetPath := "/tmp/out.stringsdict"
	source := []byte(`<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0">
<dict>
  <!-- source-comment -->
  <key>hello</key>
  <string>Hello</string>
</dict>
</plist>`)
	target := []byte(`<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0">
<dict>
  <!-- target-comment -->
  <key>hello</key>
  <string>Bonjour</string>
</dict>
</plist>`)
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return source, nil
		case targetPath:
			return target, nil
		default:
			return nil, os.ErrNotExist
		}
	}

	content, err := svc.marshalSourceTemplateTarget(".stringsdict", targetPath, sourcePath, "en", "fr", map[string]string{"hello": "Salut"}, nil)
	if err != nil {
		t.Fatalf("marshal source-template target: %v", err)
	}
	out := string(content)
	if !strings.Contains(out, "target-comment") || strings.Contains(out, "source-comment") {
		t.Fatalf("expected target template comment preserved, got %q", out)
	}
}

func TestMarshalSourceTemplateTargetPrefersTargetTemplateForARBWhenAllKeysPresent(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.arb"
	targetPath := "/tmp/out.arb"
	source := []byte(`{
  "@@locale": "en",
  "hello": "Hello",
  "@hello": {
    "description": "source-description"
  }
}`)
	target := []byte(`{
  "@@locale": "fr",
  "hello": "Bonjour",
  "@hello": {
    "description": "target-description"
  }
}`)
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return source, nil
		case targetPath:
			return target, nil
		default:
			return nil, os.ErrNotExist
		}
	}

	content, err := svc.marshalSourceTemplateTarget(".arb", targetPath, sourcePath, "en", "fr", map[string]string{"hello": "Salut"}, nil)
	if err != nil {
		t.Fatalf("marshal source-template target: %v", err)
	}

	var payload map[string]any
	if err := json.Unmarshal(content, &payload); err != nil {
		t.Fatalf("decode output arb: %v", err)
	}

	if payload["@@locale"] != "fr" {
		t.Fatalf("expected target locale metadata normalized, got %#v", payload["@@locale"])
	}
	meta, ok := payload["@hello"].(map[string]any)
	if !ok {
		t.Fatalf("expected @hello metadata map, got %#v", payload["@hello"])
	}
	if meta["description"] != "target-description" {
		t.Fatalf("expected target template metadata preserved, got %#v", meta["description"])
	}
}

func TestMarshalSourceTemplateTargetARBAppendsMissingKeysAndCarriesSourceMetadata(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.arb"
	targetPath := "/tmp/out.arb"
	source := []byte(`{
  "@@locale": "en",
  "hello": "Hello",
  "goodbye": "Goodbye",
  "@goodbye": {
    "description": "source-goodbye"
  }
}`)
	target := []byte(`{
  "@@locale": "fr",
  "hello": "Bonjour",
  "@hello": {
    "description": "target-hello"
  }
}`)
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return source, nil
		case targetPath:
			return target, nil
		default:
			return nil, os.ErrNotExist
		}
	}

	content, err := svc.marshalSourceTemplateTarget(".arb", targetPath, sourcePath, "en", "fr", map[string]string{
		"hello":   "Salut",
		"goodbye": "Au revoir",
	}, nil)
	if err != nil {
		t.Fatalf("marshal source-template target: %v", err)
	}

	var payload map[string]any
	if err := json.Unmarshal(content, &payload); err != nil {
		t.Fatalf("decode output arb: %v", err)
	}

	if payload["@@locale"] != "fr" {
		t.Fatalf("expected target @@locale normalized, got %#v", payload["@@locale"])
	}
	meta, ok := payload["@hello"].(map[string]any)
	if !ok {
		t.Fatalf("expected @hello metadata map, got %#v", payload["@hello"])
	}
	if meta["description"] != "target-hello" {
		t.Fatalf("expected target @hello.description preserved, got %#v", meta["description"])
	}
	if payload["goodbye"] != "Au revoir" {
		t.Fatalf("expected missing key appended from values, got %#v", payload["goodbye"])
	}
	goodbyeMeta, ok := payload["@goodbye"].(map[string]any)
	if !ok {
		t.Fatalf("expected missing key metadata carried from source template, got %#v", payload["@goodbye"])
	}
	if goodbyeMeta["description"] != "source-goodbye" {
		t.Fatalf("expected source @goodbye.description preserved for appended key, got %#v", goodbyeMeta["description"])
	}
}

func TestMarshalSourceTemplateTargetARBUsesSourceFallbackWhenTargetInvalid(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.arb"
	targetPath := "/tmp/out.arb"
	source := []byte(`{
  "@@locale": "en",
  "hello": "Hello",
  "@hello": {
    "description": "source-hello"
  }
}`)
	target := []byte(`{
  "@@locale": "fr",
  "hello": 1,
  "@hello": {
    "description": "target-hello"
  }
}`)
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return source, nil
		case targetPath:
			return target, nil
		default:
			return nil, os.ErrNotExist
		}
	}

	content, err := svc.marshalSourceTemplateTarget(".arb", targetPath, sourcePath, "en", "fr", map[string]string{"hello": "Salut"}, nil)
	if err != nil {
		t.Fatalf("marshal source-template target: %v", err)
	}

	var payload map[string]any
	if err := json.Unmarshal(content, &payload); err != nil {
		t.Fatalf("decode output arb: %v", err)
	}

	if payload["@@locale"] != "fr" {
		t.Fatalf("expected target @@locale normalized on fallback, got %#v", payload["@@locale"])
	}
	meta, ok := payload["@hello"].(map[string]any)
	if !ok {
		t.Fatalf("expected @hello metadata map, got %#v", payload["@hello"])
	}
	if meta["description"] != "source-hello" {
		t.Fatalf("expected source @hello.description preserved on fallback, got %#v", meta["description"])
	}
}

func TestMarshalSourceTemplateTargetDeletesRemovedKey(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.po"
	targetPath := "/tmp/out.po"
	source := []byte(`msgid "keep"
msgstr "Keep"
`)
	target := []byte(`# target-comment
msgid "keep"
msgstr "Garder"

msgid "delete_me"
msgstr "Supprimer"
`)
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return source, nil
		case targetPath:
			return target, nil
		default:
			return nil, os.ErrNotExist
		}
	}

	content, err := svc.marshalSourceTemplateTarget(".po", targetPath, sourcePath, "en", "fr", map[string]string{"keep": "Garder"}, nil)
	if err != nil {
		t.Fatalf("marshal source-template target: %v", err)
	}
	out := string(content)
	if strings.Contains(out, `msgid "delete_me"`) {
		t.Fatalf("expected deleted key to be removed, got %q", out)
	}
}

func TestMarshalSourceTemplateTargetDeletesAndInsertsKey(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.po"
	targetPath := "/tmp/out.po"
	source := []byte(`msgid "keep"
msgstr "Keep"

msgid "new_key"
msgstr "New value"
`)
	target := []byte(`# target-comment
msgid "keep"
msgstr "Garder"

msgid "delete_me"
msgstr "Supprimer"
`)
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return source, nil
		case targetPath:
			return target, nil
		default:
			return nil, os.ErrNotExist
		}
	}

	content, err := svc.marshalSourceTemplateTarget(".po", targetPath, sourcePath, "en", "fr", map[string]string{
		"keep":    "Garder",
		"new_key": "Nouvelle valeur",
	}, nil)
	if err != nil {
		t.Fatalf("marshal source-template target: %v", err)
	}
	out := string(content)
	if strings.Contains(out, `msgid "delete_me"`) {
		t.Fatalf("expected deleted key to be removed, got %q", out)
	}
	if !strings.Contains(out, "msgid \"new_key\"\nmsgstr \"Nouvelle valeur\"") {
		t.Fatalf("expected new key inserted and translated, got %q", out)
	}
}

func TestMarshalSourceTemplateTargetFallsBackToSourceWhenTargetParseFails(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.po"
	targetPath := "/tmp/out.po"
	source := []byte(`# source-comment
msgid "keep"
msgstr "Keep"

msgid "new_key"
msgstr "New value"
`)
	target := []byte("this is not valid po content")
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return source, nil
		case targetPath:
			return target, nil
		default:
			return nil, os.ErrNotExist
		}
	}

	content, err := svc.marshalSourceTemplateTarget(".po", targetPath, sourcePath, "en", "fr", map[string]string{
		"keep":    "Garder",
		"new_key": "Nouvelle valeur",
	}, nil)
	if err != nil {
		t.Fatalf("marshal source-template target: %v", err)
	}
	out := string(content)
	if !strings.Contains(out, "# source-comment") {
		t.Fatalf("expected source template fallback on target parse failure, got %q", out)
	}
	if !strings.Contains(out, "msgid \"new_key\"\nmsgstr \"Nouvelle valeur\"") {
		t.Fatalf("expected new key present after fallback, got %q", out)
	}
}

func TestMarshalSourceTemplateTargetDeletesAndInsertsKeyForXLIFF(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.xlf"
	targetPath := "/tmp/out.xlf"
	source := []byte(`<?xml version="1.0" encoding="UTF-8"?>
<xliff version="1.2">
  <file source-language="en-US" target-language="fr">
    <body>
      <trans-unit id="keep"><source>Keep</source><target>Keep</target></trans-unit>
      <trans-unit id="new_key"><source>New value</source><target>New value</target></trans-unit>
    </body>
  </file>
</xliff>`)
	target := []byte(`<?xml version="1.0" encoding="UTF-8"?>
<xliff version="1.2">
  <file source-language="en-US" target-language="fr">
    <body>
      <trans-unit id="keep"><source>Keep</source><target>Garder</target></trans-unit>
      <trans-unit id="delete_me"><source>Delete</source><target>Supprimer</target></trans-unit>
    </body>
  </file>
</xliff>`)
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return source, nil
		case targetPath:
			return target, nil
		default:
			return nil, os.ErrNotExist
		}
	}

	content, err := svc.marshalSourceTemplateTarget(".xlf", targetPath, sourcePath, "en", "fr", map[string]string{
		"keep":    "Garder",
		"new_key": "Nouvelle valeur",
	}, nil)
	if err != nil {
		t.Fatalf("marshal source-template target: %v", err)
	}
	out := string(content)
	if strings.Contains(out, `id="delete_me"`) {
		t.Fatalf("expected deleted unit removed, got %q", out)
	}
	if !strings.Contains(out, `id="new_key"`) || !strings.Contains(out, "<target>Nouvelle valeur</target>") {
		t.Fatalf("expected new unit inserted and translated, got %q", out)
	}
}

func TestMarshalSourceTemplateTargetDeletesAndInsertsKeyForStrings(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.strings"
	targetPath := "/tmp/out.strings"
	source := []byte(`"keep" = "Keep";
"new_key" = "New value";
`)
	target := []byte(`"keep" = "Garder";
"delete_me" = "Supprimer";
`)
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return source, nil
		case targetPath:
			return target, nil
		default:
			return nil, os.ErrNotExist
		}
	}

	content, err := svc.marshalSourceTemplateTarget(".strings", targetPath, sourcePath, "en", "fr", map[string]string{
		"keep":    "Garder",
		"new_key": "Nouvelle valeur",
	}, nil)
	if err != nil {
		t.Fatalf("marshal source-template target: %v", err)
	}
	out := string(content)
	if strings.Contains(out, `"delete_me"`) {
		t.Fatalf("expected deleted key removed, got %q", out)
	}
	if !strings.Contains(out, `"new_key" = "Nouvelle valeur";`) {
		t.Fatalf("expected new key inserted and translated, got %q", out)
	}
}

func TestMarshalSourceTemplateTargetDeletesAndInsertsKeyForStringsdict(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.stringsdict"
	targetPath := "/tmp/out.stringsdict"
	source := []byte(`<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0">
<dict>
  <key>keep</key>
  <string>Keep</string>
  <key>new_key</key>
  <string>New value</string>
</dict>
</plist>`)
	target := []byte(`<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0">
<dict>
  <key>keep</key>
  <string>Garder</string>
  <key>delete_me</key>
  <string>Supprimer</string>
</dict>
</plist>`)
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return source, nil
		case targetPath:
			return target, nil
		default:
			return nil, os.ErrNotExist
		}
	}

	content, err := svc.marshalSourceTemplateTarget(".stringsdict", targetPath, sourcePath, "en", "fr", map[string]string{
		"keep":    "Garder",
		"new_key": "Nouvelle valeur",
	}, nil)
	if err != nil {
		t.Fatalf("marshal source-template target: %v", err)
	}
	out := string(content)
	if strings.Contains(out, "<key>delete_me</key>") {
		t.Fatalf("expected deleted key removed, got %q", out)
	}
	if !strings.Contains(out, "<key>new_key</key>") || !strings.Contains(out, "<string>Nouvelle valeur</string>") {
		t.Fatalf("expected new key inserted and translated, got %q", out)
	}
}

func TestRunPruneRemovesDeletedPOKeys(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.po"
	targetPath := "/tmp/out.po"
	source := `msgid "keep"
msgstr "Keep"
`
	target := `msgid "keep"
msgstr "Garder"

msgid "remove_me"
msgstr "Supprimer"
`

	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(source), nil
		case targetPath:
			return []byte(target), nil
		default:
			return nil, os.ErrNotExist
		}
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		if req.Source != "Keep" {
			t.Fatalf("unexpected source %q", req.Source)
		}
		return "Garder", nil
	}

	var written []byte
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		if path != targetPath {
			t.Fatalf("unexpected write path %q", path)
		}
		written = append([]byte(nil), content...)
		return nil
	})

	report, err := svc.Run(context.Background(), Input{Prune: true})
	if err != nil {
		t.Fatalf("run prune: %v", err)
	}
	if report.PruneApplied == 0 {
		t.Fatalf("expected prune to apply deletions, got %+v", report)
	}
	out := string(written)
	if strings.Contains(out, `msgid "remove_me"`) {
		t.Fatalf("expected removed key pruned, got %q", out)
	}
}

func TestRunPruneRemovesDeletedXLIFFUnits(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.xlf"
	targetPath := "/tmp/out.xlf"
	source := `<?xml version="1.0" encoding="UTF-8"?>
<xliff version="1.2">
  <file source-language="en-US" target-language="fr">
    <body>
      <trans-unit id="keep"><source>Keep</source><target>Keep</target></trans-unit>
    </body>
  </file>
</xliff>`
	target := `<?xml version="1.0" encoding="UTF-8"?>
<xliff version="1.2">
  <file source-language="en-US" target-language="fr">
    <body>
      <trans-unit id="keep"><source>Keep</source><target>Garder</target></trans-unit>
      <trans-unit id="remove_me"><source>Remove</source><target>Supprimer</target></trans-unit>
    </body>
  </file>
</xliff>`

	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(source), nil
		case targetPath:
			return []byte(target), nil
		default:
			return nil, os.ErrNotExist
		}
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		if req.Source != "Keep" {
			t.Fatalf("unexpected source %q", req.Source)
		}
		return "Garder", nil
	}

	var written []byte
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		if path != targetPath {
			t.Fatalf("unexpected write path %q", path)
		}
		written = append([]byte(nil), content...)
		return nil
	})

	report, err := svc.Run(context.Background(), Input{Prune: true})
	if err != nil {
		t.Fatalf("run prune: %v", err)
	}
	if report.PruneApplied == 0 {
		t.Fatalf("expected prune to apply deletions, got %+v", report)
	}
	out := string(written)
	if strings.Contains(out, `id="remove_me"`) {
		t.Fatalf("expected removed unit pruned, got %q", out)
	}
}

func TestRunContinuesWhenOneTargetFileFailsToFlush(t *testing.T) {
	svc := newTestService()
	badSource := "/tmp/bad_source.json"
	goodSource := "/tmp/good_source.json"
	badTarget := "/tmp/bad_out.unsupported"
	goodTarget := "/tmp/good_out.json"

	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(goodSource, goodTarget)
		cfg.Buckets["bad"] = config.BucketConfig{
			Files: []config.BucketFileMapping{{From: badSource, To: badTarget}},
		}
		cfg.Groups["default"] = config.GroupConfig{Targets: []string{"fr"}, Buckets: []string{"bad", "ui"}}
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case badSource:
			return []byte(`{"bad":"Bad"}`), nil
		case goodSource:
			return []byte(`{"good":"Good"}`), nil
		case goodTarget:
			return []byte(`{}`), nil
		default:
			return nil, os.ErrNotExist
		}
	}

	writes := map[string][]byte{}
	var writeMu sync.Mutex
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		writeMu.Lock()
		writes[path] = append([]byte(nil), content...)
		writeMu.Unlock()
		return nil
	})

	report, err := svc.Run(context.Background(), Input{Workers: 1})
	if err != nil {
		t.Fatalf("run: %v", err)
	}
	if report.Failed == 0 {
		t.Fatalf("expected at least one failure for unsupported extension, got %+v", report)
	}

	writeMu.Lock()
	_, wroteBad := writes[badTarget]
	goodContent, wroteGood := writes[goodTarget]
	writeMu.Unlock()
	if wroteBad {
		t.Fatalf("expected bad target not to be flushed")
	}
	if !wroteGood {
		t.Fatalf("expected good target to still flush")
	}
	if !strings.Contains(string(goodContent), "\"good\": \"GOOD\"") {
		t.Fatalf("expected good target content to be written, got %q", string(goodContent))
	}
}

func TestRunWritesFormatJSJSONDefaultMessageOnly(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	source := `{
  "checkout.submit": {
    "defaultMessage": "Submit order",
    "description": "Checkout submit button"
  },
  "home.title": {
    "defaultMessage": "Welcome",
    "description": "Homepage title"
  }
}`

	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(source), nil
		default:
			return nil, os.ErrNotExist
		}
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		return "FR(" + req.Source + ")", nil
	}

	var written []byte
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		if path != targetPath {
			t.Fatalf("unexpected write path %q", path)
		}
		written = append([]byte(nil), content...)
		return nil
	})

	_, err := svc.Run(context.Background(), Input{})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}

	var payload map[string]map[string]any
	if err := json.Unmarshal(written, &payload); err != nil {
		t.Fatalf("decode written payload: %v", err)
	}
	if payload["checkout.submit"]["defaultMessage"] != "FR(Submit order)" {
		t.Fatalf("expected translated checkout.submit defaultMessage, got %+v", payload["checkout.submit"])
	}
	if payload["checkout.submit"]["description"] != "Checkout submit button" {
		t.Fatalf("expected checkout.submit description preserved, got %+v", payload["checkout.submit"])
	}
	if payload["home.title"]["defaultMessage"] != "FR(Welcome)" {
		t.Fatalf("expected translated home.title defaultMessage, got %+v", payload["home.title"])
	}
	if _, ok := payload["checkout"]; ok {
		t.Fatalf("unexpected nested key for dotted id in payload: %+v", payload)
	}
}

func TestRunMixedDefaultMessageJSONUsesStandardNestedMode(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	source := `{
  "meta": {
    "defaultMessage": "Do not treat as FormatJS root",
    "note": "This is nested metadata text"
  },
  "home": {
    "title": "Welcome"
  }
}`

	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(source), nil
		default:
			return nil, os.ErrNotExist
		}
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		return "FR(" + req.Source + ")", nil
	}

	var written []byte
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		if path != targetPath {
			t.Fatalf("unexpected write path %q", path)
		}
		written = append([]byte(nil), content...)
		return nil
	})

	_, err := svc.Run(context.Background(), Input{})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}

	var payload map[string]any
	if err := json.Unmarshal(written, &payload); err != nil {
		t.Fatalf("decode written payload: %v", err)
	}

	meta, ok := payload["meta"].(map[string]any)
	if !ok {
		t.Fatalf("expected nested meta object, got %+v", payload["meta"])
	}
	home, ok := payload["home"].(map[string]any)
	if !ok {
		t.Fatalf("expected nested home object, got %+v", payload["home"])
	}

	if meta["defaultMessage"] != "FR(Do not treat as FormatJS root)" {
		t.Fatalf("expected translated meta.defaultMessage, got %+v", meta)
	}
	if meta["note"] != "FR(This is nested metadata text)" {
		t.Fatalf("expected translated meta.note, got %+v", meta)
	}
	if home["title"] != "FR(Welcome)" {
		t.Fatalf("expected translated home.title, got %+v", home)
	}
}

func TestRunFlushesEachTargetOnceWithMixedTaskOutcomes(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"ok":"hello","bad":"boom"}`), nil
		case targetPath:
			return []byte(`{"existing":"v"}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		if req.Source == "boom" {
			return "", errors.New("translation failed")
		}
		return strings.ToUpper(req.Source), nil
	}

	writes := 0
	svc.writeFile = serialWriteFile(func(path string, _ []byte) error {
		if path != targetPath {
			t.Fatalf("unexpected write path %q", path)
		}
		writes++
		return nil
	})

	report, err := svc.Run(context.Background(), Input{})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}
	if report.Succeeded != 1 || report.Failed != 1 {
		t.Fatalf("unexpected report: %+v", report)
	}
	if writes != 1 {
		t.Fatalf("expected exactly one flush per target, got %d", writes)
	}
}

func TestRunExperimentalContextMemoryGeneratesAndInjectsSharedMemory(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"welcome":"Welcome","bye":"Goodbye"}`), nil
		case targetPath:
			return []byte(`{}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}

	seenTranslationRuntimeContexts := []string{}
	var seenMu sync.Mutex
	svc.translate = func(ctx context.Context, req translator.Request) (string, error) {
		if strings.HasPrefix(req.UserPrompt, "Representative source entries:") {
			translator.SetUsage(ctx, translator.Usage{PromptTokens: 3, CompletionTokens: 2, TotalTokens: 5})
			return "Terminology: keep onboarding terms consistent.", nil
		}
		seenMu.Lock()
		seenTranslationRuntimeContexts = append(seenTranslationRuntimeContexts, req.RuntimeContext)
		seenMu.Unlock()
		translator.SetUsage(ctx, translator.Usage{PromptTokens: 10, CompletionTokens: 1, TotalTokens: 11})
		return "FR(" + req.Source + ")", nil
	}

	report, err := svc.Run(context.Background(), Input{
		ExperimentalContextMemory: true,
		ContextMemoryScope:        ContextMemoryScopeFile,
		ContextMemoryMaxChars:     1200,
	})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}

	if !report.ContextMemoryEnabled {
		t.Fatalf("expected context memory report to be enabled")
	}
	if report.ContextMemoryGenerated != 1 || report.ContextMemoryFallbackGroups != 0 {
		t.Fatalf("unexpected context memory counts: generated=%d fallback=%d", report.ContextMemoryGenerated, report.ContextMemoryFallbackGroups)
	}
	if report.PromptTokens != 23 || report.CompletionTokens != 4 || report.TotalTokens != 27 {
		t.Fatalf("unexpected token totals with context memory: %+v", report.TokenUsage)
	}
	seenMu.Lock()
	defer seenMu.Unlock()
	if len(seenTranslationRuntimeContexts) != 2 {
		t.Fatalf("expected 2 translation requests, got %d", len(seenTranslationRuntimeContexts))
	}
	for _, got := range seenTranslationRuntimeContexts {
		if !strings.Contains(got, "Shared memory:") {
			t.Fatalf("expected shared memory in translation runtime context, got %q", got)
		}
	}
}

func TestRunExperimentalContextMemorySummaryRequestUsesSystemAndUserPrompt(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"welcome":"Welcome","bye":"Goodbye"}`), nil
		case targetPath:
			return []byte(`{}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}

	var summarySystemPrompt string
	var summaryUserPrompt string
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		if strings.HasPrefix(req.UserPrompt, "Representative source entries:") {
			summarySystemPrompt = req.SystemPrompt
			summaryUserPrompt = req.UserPrompt
			return "Shared memory", nil
		}
		return "FR(" + req.Source + ")", nil
	}

	_, err := svc.Run(context.Background(), Input{
		ExperimentalContextMemory: true,
		ContextMemoryScope:        ContextMemoryScopeFile,
		ContextMemoryMaxChars:     1200,
	})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}
	if !strings.Contains(summarySystemPrompt, "Terminology") || !strings.Contains(summarySystemPrompt, "Do-not-translate") {
		t.Fatalf("expected context-memory summary system prompt, got %q", summarySystemPrompt)
	}
	if !strings.Contains(summarySystemPrompt, "Scope metadata: scope=file") {
		t.Fatalf("expected scope metadata in summary system prompt, got %q", summarySystemPrompt)
	}
	if !strings.HasPrefix(summaryUserPrompt, "Representative source entries:") {
		t.Fatalf("expected summary payload in user prompt, got %q", summaryUserPrompt)
	}
}

func TestRunExperimentalContextMemorySummaryIgnoresTranslationUserPromptOverride(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		profile := cfg.LLM.Profiles["default"]
		profile.UserPrompt = "CUSTOM USER OVERRIDE {{input}}"
		cfg.LLM.Profiles["default"] = profile
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"welcome":"Welcome","bye":"Goodbye"}`), nil
		case targetPath:
			return []byte(`{}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}

	var summaryUserPrompt string
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		if strings.HasPrefix(req.UserPrompt, "Representative source entries:") {
			summaryUserPrompt = req.UserPrompt
			return "Shared memory", nil
		}
		return "FR(" + req.Source + ")", nil
	}

	_, err := svc.Run(context.Background(), Input{
		ExperimentalContextMemory: true,
		ContextMemoryScope:        ContextMemoryScopeFile,
		ContextMemoryMaxChars:     1200,
	})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}
	if !strings.HasPrefix(summaryUserPrompt, "Representative source entries:") {
		t.Fatalf("expected summary user prompt template, got %q", summaryUserPrompt)
	}
	if strings.Contains(summaryUserPrompt, "CUSTOM USER OVERRIDE") {
		t.Fatalf("expected summary to ignore translation user prompt override, got %q", summaryUserPrompt)
	}
}

func TestRunExperimentalContextMemorySummaryFailureFallsBack(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"welcome":"Welcome"}`), nil
		case targetPath:
			return []byte(`{}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		if strings.HasPrefix(req.UserPrompt, "Representative source entries:") {
			return "", errors.New("summary unavailable")
		}
		if strings.Contains(req.RuntimeContext, "Shared memory:") {
			t.Fatalf("did not expect shared memory when summary generation fails, got %q", req.RuntimeContext)
		}
		return "FR(" + req.Source + ")", nil
	}

	report, err := svc.Run(context.Background(), Input{
		ExperimentalContextMemory: true,
		ContextMemoryScope:        ContextMemoryScopeFile,
		ContextMemoryMaxChars:     1200,
	})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}

	if report.ContextMemoryGenerated != 0 {
		t.Fatalf("expected no generated context memory, got %d", report.ContextMemoryGenerated)
	}
	if report.ContextMemoryFallbackGroups != 1 {
		t.Fatalf("expected one context memory fallback group, got %d", report.ContextMemoryFallbackGroups)
	}
	if len(report.Warnings) == 0 {
		t.Fatalf("expected warning for context memory generation failure")
	}
	if report.Succeeded != 1 || report.Failed != 0 {
		t.Fatalf("expected translation to continue despite context summary failure, got %+v", report)
	}
}

func TestRunExperimentalContextMemoryUsesConfiguredProviderAndModel(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		cfg.LLM.ContextMemory = &config.LLMContextMemoryProfile{
			Provider: "ollama",
			Model:    "qwen2.5:7b",
		}
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"welcome":"Welcome"}`), nil
		case targetPath:
			return []byte(`{}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}

	contextProvider := ""
	contextModel := ""
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		if strings.HasPrefix(req.Source, "Representative source entries:") {
			contextProvider = req.ModelProvider
			contextModel = req.Model
			return "Terminology: keep onboarding terms consistent.", nil
		}
		return "FR(" + req.Source + ")", nil
	}

	_, err := svc.Run(context.Background(), Input{
		ExperimentalContextMemory: true,
		ContextMemoryScope:        ContextMemoryScopeFile,
		ContextMemoryMaxChars:     1200,
	})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}
	if contextProvider != "ollama" {
		t.Fatalf("expected context memory provider override, got %q", contextProvider)
	}
	if contextModel != "qwen2.5:7b" {
		t.Fatalf("expected context memory model override, got %q", contextModel)
	}
}

func TestRunExperimentalContextMemoryOverrideDoesNotAffectTranslationModel(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		cfg.LLM.ContextMemory = &config.LLMContextMemoryProfile{
			Provider: "ollama",
			Model:    "qwen2.5:7b",
		}
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"welcome":"Welcome"}`), nil
		case targetPath:
			return []byte(`{}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}

	translationProvider := ""
	translationModel := ""
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		if strings.HasPrefix(req.Source, "Representative source entries:") {
			return "Terminology: keep onboarding terms consistent.", nil
		}
		translationProvider = req.ModelProvider
		translationModel = req.Model
		return "FR(" + req.Source + ")", nil
	}

	_, err := svc.Run(context.Background(), Input{
		ExperimentalContextMemory: true,
		ContextMemoryScope:        ContextMemoryScopeFile,
		ContextMemoryMaxChars:     1200,
	})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}
	if translationProvider != "openai" {
		t.Fatalf("expected translation provider from profile, got %q", translationProvider)
	}
	if translationModel != "gpt-4.1-mini" {
		t.Fatalf("expected translation model from profile, got %q", translationModel)
	}
}

func TestRunExperimentalContextMemoryRejectsInvalidScope(t *testing.T) {
	svc := newTestService()
	_, err := svc.Run(context.Background(), Input{
		ExperimentalContextMemory: true,
		ContextMemoryScope:        "invalid",
		DryRun:                    true,
	})
	if err == nil || !strings.Contains(err.Error(), "invalid context memory scope") {
		t.Fatalf("expected invalid context memory scope error, got %v", err)
	}
}

func TestRunExperimentalContextMemoryEmitsPhaseEvent(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"hello":"Hello"}`), nil
		case targetPath:
			return []byte(`{}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		if strings.HasPrefix(req.Source, "Representative source entries:") {
			return "Terminology: keep greeting terms consistent.", nil
		}
		return "FR(" + req.Source + ")", nil
	}

	events := make([]Event, 0, 8)
	_, err := svc.Run(context.Background(), Input{
		ExperimentalContextMemory: true,
		ContextMemoryScope:        ContextMemoryScopeFile,
		OnEvent: func(event Event) {
			events = append(events, event)
		},
	})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}

	foundContextPhase := false
	for _, event := range events {
		if event.Kind == EventPhase && event.Phase == PhaseContextMemory {
			foundContextPhase = true
			break
		}
	}
	if !foundContextPhase {
		t.Fatalf("expected %q phase event, got %+v", PhaseContextMemory, events)
	}
}

func TestRunExperimentalContextMemoryEmitsProgressEvents(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"hello":"Hello","bye":"Bye"}`), nil
		case targetPath:
			return []byte(`{}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		if strings.HasPrefix(req.Source, "Representative source entries:") {
			return "Terminology: keep greeting terms consistent.", nil
		}
		return "FR(" + req.Source + ")", nil
	}

	events := make([]Event, 0, 16)
	_, err := svc.Run(context.Background(), Input{
		ExperimentalContextMemory: true,
		ContextMemoryScope:        ContextMemoryScopeFile,
		OnEvent: func(event Event) {
			events = append(events, event)
		},
	})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}

	progressEvents := 0
	seenTotal := false
	seenCompletion := false
	seenStart := false
	seenDone := false
	seenProgress := false
	seenFileTarget := false
	for _, event := range events {
		if event.Kind != EventContextMemory {
			continue
		}
		progressEvents++
		if event.ContextMemoryTotal > 0 {
			seenTotal = true
		}
		if event.ContextMemoryProcessed == event.ContextMemoryTotal && event.ContextMemoryTotal > 0 {
			seenCompletion = true
		}
		if event.ContextMemoryState == ContextMemoryStateStart {
			seenStart = true
			if strings.HasSuffix(event.TargetPath, "source.json") {
				seenFileTarget = true
			}
		}
		if event.ContextMemoryState == ContextMemoryStateDone {
			seenDone = true
		}
		if event.ContextMemoryState == ContextMemoryStateProgress {
			seenProgress = true
		}
	}
	if progressEvents == 0 {
		t.Fatalf("expected context memory progress events, got %+v", events)
	}
	if !seenTotal {
		t.Fatalf("expected context memory progress to include total groups, got %+v", events)
	}
	if !seenCompletion {
		t.Fatalf("expected context memory progress completion event, got %+v", events)
	}
	if !seenStart || !seenDone {
		t.Fatalf("expected context memory start/done events for list UI, got %+v", events)
	}
	if !seenProgress {
		t.Fatalf("expected context memory progress events, got %+v", events)
	}
	if !seenFileTarget {
		t.Fatalf("expected context memory file target in events, got %+v", events)
	}
}

func TestRunExperimentalContextMemoryBuildsOneContextPerFile(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"hello":"Hello","bye":"Bye"}`), nil
		case targetPath:
			return []byte(`{}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}

	contextBuildCalls := 0
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		if strings.HasPrefix(req.Source, "Representative source entries:") {
			contextBuildCalls++
			return "Terminology: keep greeting terms consistent.", nil
		}
		return "FR(" + req.Source + ")", nil
	}

	_, err := svc.Run(context.Background(), Input{
		ExperimentalContextMemory: true,
		ContextMemoryScope:        ContextMemoryScopeFile,
	})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}
	if contextBuildCalls != 1 {
		t.Fatalf("expected one context-memory build per file, got %d", contextBuildCalls)
	}
}

func TestRunExperimentalContextMemoryIsSharedAcrossLocales(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPattern := "/tmp/out-[locale].json"
	zhPath := "/tmp/out-zh-CN.json"
	viPath := "/tmp/out-vi-VN.json"
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		return &config.I18NConfig{
			Locales: config.LocaleConfig{
				Source:  "en",
				Targets: []string{"zh-CN", "vi-VN"},
			},
			Buckets: map[string]config.BucketConfig{
				"ui": {
					Files: []config.BucketFileMapping{{
						From: sourcePath,
						To:   targetPattern,
					}},
				},
			},
			Groups: map[string]config.GroupConfig{
				"default": {
					Targets: []string{"zh-CN", "vi-VN"},
					Buckets: []string{"ui"},
				},
			},
			LLM: config.LLMConfig{
				Profiles: map[string]config.LLMProfile{
					"default": {
						Provider: "openai",
						Model:    "gpt-4.1-mini",
						Prompt:   "Translate {{source}} to {{target}}: {{input}}",
					},
				},
			},
		}, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(`{"hello":"Hello","bye":"Bye"}`), nil
		case zhPath, viPath:
			return []byte(`{}`), nil
		default:
			return nil, filepath.ErrBadPattern
		}
	}

	var mu sync.Mutex
	contextBuildCalls := 0
	memoryMismatches := 0
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		if strings.HasPrefix(req.UserPrompt, "Representative source entries:") {
			mu.Lock()
			contextBuildCalls++
			mu.Unlock()
			if req.TargetLanguage != "en" {
				t.Fatalf("expected locale-agnostic summary to target source locale, got %q", req.TargetLanguage)
			}
			return "MEMORY(shared)", nil
		}

		if !strings.Contains(req.RuntimeContext, "Shared memory:\nMEMORY(shared)") {
			mu.Lock()
			memoryMismatches++
			mu.Unlock()
		}
		return req.TargetLanguage + "(" + req.Source + ")", nil
	}

	_, err := svc.Run(context.Background(), Input{
		Workers:                   4,
		ExperimentalContextMemory: true,
		ContextMemoryScope:        ContextMemoryScopeFile,
	})
	if err != nil {
		t.Fatalf("run execution: %v", err)
	}

	if contextBuildCalls != 1 {
		t.Fatalf("expected one locale-agnostic context build per scope, got %d", contextBuildCalls)
	}
	if memoryMismatches != 0 {
		t.Fatalf("expected shared locale-agnostic memory context, mismatches=%d", memoryMismatches)
	}
}

func TestRunHTMLSkipsEntityOnlyCells(t *testing.T) {
	dir := t.TempDir()
	sourcePath := filepath.Join(dir, "page.html")
	targetPath := filepath.Join(dir, "fr.html")
	template := []byte(`<table><tr><td>&nbsp;</td><td>Hello</td><td>&amp;</td></tr></table>`)
	if err := os.WriteFile(sourcePath, template, 0o644); err != nil {
		t.Fatalf("write html: %v", err)
	}
	cfg := testConfig(sourcePath, targetPath)
	svc := newTestService()
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) { return &cfg, nil }
	svc.readFile = func(path string) ([]byte, error) {
		if path == sourcePath {
			return os.ReadFile(sourcePath)
		}
		if path == targetPath {
			return nil, os.ErrNotExist
		}
		return nil, filepath.ErrBadPattern
	}
	var translated []string
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		translated = append(translated, req.Source)
		return "Bonjour", nil
	}
	svc.writeFile = serialWriteFile(func(path string, data []byte) error {
		return os.WriteFile(path, data, 0o644)
	})
	svc.numCPU = func() int { return 1 }

	report, err := svc.Run(context.Background(), Input{Workers: 1})
	if err != nil {
		t.Fatalf("run: %v", err)
	}
	if report.Failed != 0 {
		t.Fatalf("unexpected failures: %+v", report.Failures)
	}
	if len(translated) != 1 || translated[0] != "Hello" {
		t.Fatalf("translated=%v, want [Hello]", translated)
	}
	out, err := os.ReadFile(targetPath)
	if err != nil {
		t.Fatalf("read target: %v", err)
	}
	got := string(out)
	if !strings.Contains(got, "&nbsp;") || !strings.Contains(got, "Bonjour") || !strings.Contains(got, "&amp;") {
		t.Fatalf("target=%q", got)
	}
}

func TestRunSmokeMarkdownAndHTMLInOneGroup(t *testing.T) {
	dir := t.TempDir()
	enDir := filepath.Join(dir, "en")
	if err := os.MkdirAll(enDir, 0o755); err != nil {
		t.Fatalf("mkdir: %v", err)
	}
	htmlSrc := filepath.Join(enDir, "page.html")
	mdSrc := filepath.Join(enDir, "doc.md")
	htmlTgt := filepath.Join(dir, "out", "fr", "page.html")
	mdTgt := filepath.Join(dir, "out", "fr", "doc.md")
	if err := os.WriteFile(htmlSrc, []byte("<!DOCTYPE html><html><body><p>Hi</p></body></html>"), 0o644); err != nil {
		t.Fatalf("write html: %v", err)
	}
	if err := os.WriteFile(mdSrc, []byte("# Title\n\nHello.\n"), 0o644); err != nil {
		t.Fatalf("write md: %v", err)
	}

	cfg := testConfig(htmlSrc, htmlTgt)
	cfg.Buckets["ui"] = config.BucketConfig{Files: []config.BucketFileMapping{
		{From: htmlSrc, To: htmlTgt},
		{From: mdSrc, To: mdTgt},
	}}

	svc := newTestService()
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case htmlSrc:
			return os.ReadFile(htmlSrc)
		case mdSrc:
			return os.ReadFile(mdSrc)
		case htmlTgt, mdTgt:
			return nil, os.ErrNotExist
		default:
			return nil, filepath.ErrBadPattern
		}
	}
	var written []string
	svc.writeFile = serialWriteFile(func(path string, _ []byte) error {
		written = append(written, path)
		return nil
	})
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		return "FR(" + req.Source + ")", nil
	}
	svc.numCPU = func() int { return 1 }

	report, err := svc.Run(context.Background(), Input{Workers: 1})
	if err != nil {
		t.Fatalf("run: %v", err)
	}
	if report.Failed != 0 {
		t.Fatalf("unexpected failures: %+v", report.Failures)
	}
	if report.Succeeded < 1 {
		t.Fatalf("expected succeeded tasks, got report=%+v", report)
	}
	if len(written) != 2 {
		t.Fatalf("expected 2 target writes (html+md), got %d: %v", len(written), written)
	}
}

func TestInterleaveTasksByContextKeyAlternatesScopes(t *testing.T) {
	in := []Task{
		{EntryKey: "a1", ContextKey: "file-a"},
		{EntryKey: "a2", ContextKey: "file-a"},
		{EntryKey: "a3", ContextKey: "file-a"},
		{EntryKey: "b1", ContextKey: "file-b"},
		{EntryKey: "b2", ContextKey: "file-b"},
	}
	got := interleaveTasksByContextKey(in)
	keys := make([]string, 0, len(got))
	for _, task := range got {
		keys = append(keys, task.EntryKey)
	}
	want := []string{"a1", "b1", "a2", "b2", "a3"}
	if strings.Join(keys, ",") != strings.Join(want, ",") {
		t.Fatalf("interleaved order = %v, want %v", keys, want)
	}
}

func TestRunShowsTheModelEachStringsExamples(t *testing.T) {
	svc := newTestService()
	sourcePath := "/tmp/source.json"
	targetPath := "/tmp/out.json"
	svc.loadConfig = func(string) (*config.I18NConfig, error) {
		cfg := testConfig(sourcePath, targetPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		if path == sourcePath {
			return []byte(`{"hello":"Hello","bye":"Bye"}`), nil
		}
		return []byte(`{}`), nil
	}
	var mu sync.Mutex
	contexts := map[string]string{}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		mu.Lock()
		defer mu.Unlock()
		contexts[req.Source] = req.RuntimeContext
		return "Bonjour", nil
	}

	if _, err := svc.Run(context.Background(), Input{ExamplesByLocale: map[string]map[string][]promptctx.TranslationExample{
		"fr": {"hello": {{Source: "Hello there", Target: "Bonjour à tous"}}},
		"de": {"bye": {{Source: "Bye now", Target: "Tschüss"}}},
	}}); err != nil {
		t.Fatalf("run execution: %v", err)
	}
	if got := contexts["Hello"]; !strings.HasPrefix(got, "Entry key: hello\n\nApproved translations") || !strings.HasSuffix(got, `- "Hello there" -> "Bonjour à tous"`) {
		t.Fatalf("expected the example after the entry key, got %q", got)
	}
	if got := contexts["Bye"]; got != "Entry key: bye" {
		t.Fatalf("another language's example must not be shown, got %q", got)
	}
}
