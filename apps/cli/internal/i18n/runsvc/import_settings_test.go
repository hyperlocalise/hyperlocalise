package runsvc

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translator"
	"github.com/hyperlocalise/hyperlocalise/pkg/i18nconfig"
)

// Content records in an order that is not alphabetical. The last record is named
// `content`, so its text is at `content.content`.
const contentRecordsSourceJSON = `{
  "zeta_banner": {
    "content": "Trade with zero fees",
    "context": "Banner headline",
    "char_limit": 40
  },
  "alpha_body": {
    "content": "Deposit before Friday.",
    "context": "Banner body text",
    "char_limit": 80
  },
  "content": {
    "content": "Join now",
    "context": "Call to action button",
    "char_limit": 12
  }
}
`

const contentRecordsImportSettings = `{"json":{"keyPaths":["*.content"],"contextFields":["context"],"characterLimitFields":["char_limit"]}}`

func withMappingImportSettings(cfg config.I18NConfig, path string) config.I18NConfig {
	bucket := cfg.Buckets["ui"]
	bucket.Files[0].ImportSettings = path
	cfg.Buckets["ui"] = bucket
	return cfg
}

func contentRecordsService(t *testing.T, sourcePath, targetPath, settingsPath string) (*Service, *[]byte, *sync.Map) {
	t.Helper()
	svc := newTestService()
	svc.loadConfig = func(_ string) (*config.I18NConfig, error) {
		cfg := withMappingImportSettings(testConfig(sourcePath, targetPath), settingsPath)
		return &cfg, nil
	}
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case sourcePath:
			return []byte(contentRecordsSourceJSON), nil
		case settingsPath:
			return []byte(contentRecordsImportSettings), nil
		default:
			return nil, os.ErrNotExist
		}
	}
	contexts := &sync.Map{}
	svc.translate = func(_ context.Context, req translator.Request) (string, error) {
		contexts.Store(req.Source, req.RuntimeContext+"\n"+req.SystemPrompt+"\n"+req.UserPrompt)
		return strings.ToUpper(req.Source), nil
	}
	written := new([]byte)
	svc.writeFile = serialWriteFile(func(path string, content []byte) error {
		if path != targetPath {
			t.Fatalf("unexpected write path %s", path)
		}
		*written = append([]byte(nil), content...)
		return nil
	})
	return svc, written, contexts
}

func TestPlanTasksReadsJSONThroughImportSettings(t *testing.T) {
	sourcePath := "/tmp/records.json"
	settingsPath := "/tmp/records.import-settings.json"
	svc, _, _ := contentRecordsService(t, sourcePath, "/tmp/records.fr.json", settingsPath)
	cfg, _ := svc.loadConfig("")

	tasks, _, err := svc.planTasks(cfg, "", "", nil, nil, nil, nil)
	if err != nil {
		t.Fatalf("plan tasks: %v", err)
	}
	got := map[string]string{}
	for _, task := range tasks {
		got[task.EntryKey] = task.SourceContext
		if task.ImportSettings != settingsPath {
			t.Fatalf("ImportSettings=%q", task.ImportSettings)
		}
	}
	want := map[string]string{
		"zeta_banner.content": "Banner headline\nMaximum length: 40 characters.",
		"alpha_body.content":  "Banner body text\nMaximum length: 80 characters.",
		"content.content":     "Call to action button\nMaximum length: 12 characters.",
	}
	if len(got) != len(want) {
		t.Fatalf("tasks = %#v, want keys of %#v", got, want)
	}
	for key, context := range want {
		if got[key] != context {
			t.Fatalf("context[%q] = %q, want %q", key, got[key], context)
		}
	}
}

func TestRunTranslatesOnlyImportFilteredJSONValuesInSourceOrder(t *testing.T) {
	sourcePath := "/tmp/records.json"
	targetPath := "/tmp/records.fr.json"
	settingsPath := "/tmp/records.import-settings.json"
	svc, written, _ := contentRecordsService(t, sourcePath, targetPath, settingsPath)

	report, err := svc.Run(context.Background(), Input{Workers: 1})
	if err != nil {
		t.Fatalf("run: %v", err)
	}
	if report.PlannedTotal != 3 || report.Succeeded != 3 {
		t.Fatalf("planned/succeeded = %d/%d, want 3/3", report.PlannedTotal, report.Succeeded)
	}

	want := strings.NewReplacer(
		`"Trade with zero fees"`, `"TRADE WITH ZERO FEES"`,
		`"Deposit before Friday."`, `"DEPOSIT BEFORE FRIDAY."`,
		`"Join now"`, `"JOIN NOW"`,
	).Replace(contentRecordsSourceJSON)
	if string(*written) != want {
		t.Fatalf("written:\n%s\nwant:\n%s", *written, want)
	}
}

func TestRunRefusesPruneWithImportSettings(t *testing.T) {
	svc, _, _ := contentRecordsService(t, "/tmp/records.json", "/tmp/records.fr.json", "/tmp/records.import-settings.json")

	_, err := svc.Run(context.Background(), Input{Workers: 1, Prune: true})
	if err == nil || !strings.Contains(err.Error(), "import_settings") {
		t.Fatalf("err = %v, want an import_settings prune error", err)
	}
}

func TestPlanTasksFailsOnMissingImportSettings(t *testing.T) {
	svc, _, _ := contentRecordsService(t, "/tmp/records.json", "/tmp/records.fr.json", "/tmp/records.import-settings.json")
	cfg, _ := svc.loadConfig("")
	cfg = func() *config.I18NConfig {
		next := withMappingImportSettings(*cfg, filepath.Join("/tmp", "missing.json"))
		return &next
	}()

	if _, _, err := svc.planTasks(cfg, "", "", nil, nil, nil, nil); err == nil || !strings.Contains(err.Error(), "import settings") {
		t.Fatalf("err = %v, want a read import settings error", err)
	}
}
