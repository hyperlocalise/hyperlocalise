package cmd

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"testing"

	crowdinstorage "github.com/hyperlocalise/hyperlocalise/internal/i18n/storage/crowdin"
)

type fakeCrowdinAdminClient struct {
	calls []string
	err   error
}

func (f *fakeCrowdinAdminClient) record(format string, args ...any) error {
	f.calls = append(f.calls, fmt.Sprintf(format, args...))
	return f.err
}

func (f *fakeCrowdinAdminClient) ListProjects(context.Context) ([]crowdinstorage.ProjectSummary, error) {
	return []crowdinstorage.ProjectSummary{{ID: 1, Name: "App", Identifier: "app", SourceLanguageID: "en", TargetLanguageIDs: []string{"fr", "de"}}}, f.record("projects")
}

func (f *fakeCrowdinAdminClient) FindBranch(_ context.Context, projectID, name string) (crowdinstorage.Branch, error) {
	return crowdinstorage.Branch{ID: 9, Name: name}, f.record("find %s %s", projectID, name)
}

func (f *fakeCrowdinAdminClient) DeleteBranch(_ context.Context, projectID string, id int) error {
	return f.record("delete %s %d", projectID, id)
}

func (f *fakeCrowdinAdminClient) CreateGlossary(_ context.Context, name, language string) (crowdinstorage.GlossarySummary, error) {
	return crowdinstorage.GlossarySummary{ID: 4, Name: name}, f.record("glossary %s %s", name, language)
}

func (f *fakeCrowdinAdminClient) CreateTranslationMemory(_ context.Context, name, language string) (crowdinstorage.TranslationMemorySummary, error) {
	return crowdinstorage.TranslationMemorySummary{ID: 5, Name: name}, f.record("tm %s %s", name, language)
}

func useFakeCrowdinAdminClient(t *testing.T, err error) *fakeCrowdinAdminClient {
	t.Helper()
	fake := &fakeCrowdinAdminClient{err: err}
	previous := newCrowdinAdminClient
	newCrowdinAdminClient = func(cfg crowdinstorage.Config) (crowdinAdminClient, error) {
		if cfg.APIToken != "secret" {
			t.Errorf("token = %q", cfg.APIToken)
		}
		return fake, nil
	}
	t.Cleanup(func() { newCrowdinAdminClient = previous })
	return fake
}

func TestCrowdinAdminCommands(t *testing.T) {
	dir := t.TempDir()
	t.Chdir(dir)
	writeMinimalCrowdinConfig(t, dir)
	fake := useFakeCrowdinAdminClient(t, nil)
	runTMSCases(t, nil, []tmsCommandCase{
		{name: "project list", args: []string{"crowdin", "project", "list"}, want: "id=1 name=App identifier=app source_language=en target_languages=fr,de\n"},
		{name: "branch delete dry run", args: []string{"crowdin", "branch", "delete", "--name", "old", "--dry-run"}, want: "dry-run action=crowdin-branch-delete id=9 name=old\n"},
		{name: "branch delete", args: []string{"crowdin", "branch", "delete", "--name", "old"}, want: "deleted id=9 name=old\n"},
		{name: "glossary create", args: []string{"crowdin", "glossary", "create", "--name", "Brand", "--language", "en"}, want: "id=4 name=Brand\n"},
		{name: "tm create", args: []string{"crowdin", "tm", "create", "--name", "Main", "--language", "en"}, want: "id=5 name=Main\n"},
		{name: "branch delete without name", args: []string{"crowdin", "branch", "delete"}, wantErr: `"name" not set`},
	})
	want := []string{"projects", "find 123 old", "find 123 old", "delete 123 9", "glossary Brand en", "tm Main en"}
	if !slices.Equal(fake.calls, want) {
		t.Fatalf("calls = %q, want %q", fake.calls, want)
	}
}

func TestCrowdinAccountCommandsNeedNoConfigFile(t *testing.T) {
	dir := t.TempDir()
	t.Chdir(dir)
	t.Setenv("HOME", dir)
	t.Setenv("CROWDIN_PERSONAL_TOKEN", "secret")
	t.Setenv("CROWDIN_PROJECT_ID", "")
	useFakeCrowdinAdminClient(t, nil)
	if got, err := runTMSCommand(t, "crowdin", "project", "list", "--output", "json"); err != nil || !strings.Contains(got, `"identifier": "app"`) {
		t.Fatalf("got %q, %v", got, err)
	}
	if _, err := runTMSCommand(t, "crowdin", "branch", "delete", "--name", "old"); err == nil {
		t.Fatal("branch delete needs a project")
	}
}

func TestCrowdinAdminCommandsReturnAPIErrors(t *testing.T) {
	dir := t.TempDir()
	t.Chdir(dir)
	writeMinimalCrowdinConfig(t, dir)
	useFakeCrowdinAdminClient(t, errors.New("forbidden"))
	for _, args := range [][]string{
		{"project", "list"},
		{"branch", "delete", "--name", "old"},
		{"glossary", "create", "--name", "a", "--language", "en"},
		{"tm", "create", "--name", "a", "--language", "en"},
	} {
		if got, err := runTMSCommand(t, append([]string{"crowdin"}, args...)...); err == nil || got != "" {
			t.Errorf("%v: output %q, err %v", args, got, err)
		}
	}
}

type fakeCrowdinResourceLister struct{ err error }

func (f fakeCrowdinResourceLister) ListGlossaries(context.Context, string) ([]crowdinstorage.GlossarySummary, error) {
	return []crowdinstorage.GlossarySummary{{ID: 4, Name: "Brand"}}, f.err
}

func (f fakeCrowdinResourceLister) ListTranslationMemories(context.Context, string) ([]crowdinstorage.TranslationMemorySummary, error) {
	return []crowdinstorage.TranslationMemorySummary{{ID: 5, Name: "Main"}}, f.err
}

func TestCrowdinGlossaryAndTranslationMemoryList(t *testing.T) {
	dir := t.TempDir()
	t.Chdir(dir)
	writeMinimalCrowdinConfig(t, dir)
	oldGlossary, oldTM := newCrowdinGlossaryLister, newCrowdinTranslationMemoryLister
	t.Cleanup(func() { newCrowdinGlossaryLister, newCrowdinTranslationMemoryLister = oldGlossary, oldTM })
	fake := fakeCrowdinResourceLister{}
	newCrowdinGlossaryLister = func(crowdinstorage.Config) (crowdinGlossaryLister, error) { return fake, nil }
	newCrowdinTranslationMemoryLister = func(crowdinstorage.Config) (crowdinTranslationMemoryLister, error) { return fake, nil }

	runTMSCases(t, nil, []tmsCommandCase{
		{name: "glossary", args: []string{"crowdin", "glossary", "list"}, want: "id=4 name=Brand\n"},
		{name: "tm", args: []string{"crowdin", "tm", "list"}, want: "id=5 name=Main\n"},
		{name: "json", args: []string{"crowdin", "tm", "list", "--output", "json"}, want: "[\n  {\n    \"id\": 5,\n    \"name\": \"Main\"\n  }\n]\n"},
	})
	fake.err = errors.New("forbidden")
	runTMSCases(t, nil, []tmsCommandCase{
		{name: "glossary error", args: []string{"crowdin", "glossary", "list"}, wantErr: "forbidden"},
		{name: "tm error", args: []string{"crowdin", "tm", "list"}, wantErr: "forbidden"},
	})
}

func TestWriteCrowdinStatusReportFormats(t *testing.T) {
	rows := []crowdinstorage.LanguageProgress{{LanguageID: "fr", TranslationProgress: 90, ApprovalProgress: 80}}
	for output, want := range map[string]string{"": "language=fr translation=90 approval=80\n", "TEXT": "language=fr translation=90 approval=80\n"} {
		var out strings.Builder
		if err := writeCrowdinStatusReport(&out, rows, output); err != nil || out.String() != want {
			t.Errorf("output %q: %q, %v", output, out.String(), err)
		}
	}
	var out strings.Builder
	if err := writeCrowdinStatusReport(&out, rows, "json"); err != nil || !strings.Contains(out.String(), "90") {
		t.Errorf("json: %q, %v", out.String(), err)
	}
	if err := writeCrowdinStatusReport(&out, rows, "xml"); err == nil {
		t.Error("expected an error for an unknown format")
	}
}
