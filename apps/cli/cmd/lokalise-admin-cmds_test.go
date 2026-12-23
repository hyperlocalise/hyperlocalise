package cmd

import (
	"os"
	"slices"
	"strings"
	"testing"
)

func lokaliseAdminServer(t *testing.T) (string, *[]string) {
	t.Setenv("LOKALISE_API_TOKEN", "secret")
	t.Chdir(t.TempDir())
	return newTMSServer(t, map[string]tmsRoute{
		"GET /projects":                   tmsReply(`{"projects":[{"project_id":"p","name":"App","base_language_iso":"en"}]}`),
		"GET /projects/p":                 tmsReply(`{"statistics":{"languages":[{"language_iso":"fr","progress":100,"words_to_do":0},{"language_iso":"de","progress":80,"words_to_do":5}]}}`),
		"GET /projects/p/branches":        tmsReply(`{"branches":[{"branch_id":2,"name":"feature"}]}`),
		"POST /projects/p/branches":       tmsReply(`{"branch":{"branch_id":3,"name":"new"}}`),
		"DELETE /projects/p/branches/2":   tmsReply(`{"branch_deleted":true}`),
		"GET /projects/p/keys":            tmsReply(`{"keys":[{"key_id":1,"key_name":"home.title","filenames":"en.json","platforms":["web","ios"]},{"key_id":2,"key_name":{"web":"cta","ios":"cta_ios","android":"x"},"filenames":{"web":"en.json","ios":"en.strings"},"platforms":["web","ios"]}]}`),
		"GET /projects/p/languages":       tmsReply(`{"languages":[{"lang_id":597,"lang_iso":"fr"}]}`),
		"GET /projects/p/glossary-terms":  tmsReply(`{"data":[{"id":1,"term":"Acme"}]}`),
		"POST /projects/p/glossary-terms": tmsReply(`{"data":[{"id":2,"term":"cart"}]}`),
	})
}

func TestLokaliseAdminCommands(t *testing.T) {
	url, _ := lokaliseAdminServer(t)
	glossary := writeTMSFile(t, "g.csv", "term,fr\nAcme,Acme\ncart,panier\n")
	runTMSCases(t, []string{"--api-base-url", url}, []tmsCommandCase{
		{name: "projects list", args: []string{"lokalise", "projects", "list"}, want: "id=p name=App base_language=en\n"},
	})
	runTMSCases(t, []string{"--api-base-url", url, "--project-id", "p"}, []tmsCommandCase{
		{name: "status", args: []string{"lokalise", "status"}, want: "locale=fr percent=100 words_to_do=0\nlocale=de percent=80 words_to_do=5\n"},
		{name: "status gate fails", args: []string{"lokalise", "status", "--fail-if-incomplete"}, want: "locale=fr percent=100 words_to_do=0\nlocale=de percent=80 words_to_do=5\n", wantErr: "translations are not complete"},
		{name: "status gate passes", args: []string{"lokalise", "status", "--fail-if-incomplete", "-l", "fr"}, want: "locale=fr percent=100 words_to_do=0\n"},
		{name: "status unknown locale", args: []string{"lokalise", "status", "-l", "es"}, wantErr: `no progress for locale "es"`},
		{name: "branches list", args: []string{"lokalise", "branches", "list"}, want: "id=2 name=feature\n"},
		{name: "branches create", args: []string{"lokalise", "branches", "create", "--name", "new"}, want: "id=3 name=new\n"},
		{name: "branches delete", args: []string{"lokalise", "branches", "delete", "--name", "feature"}, want: "deleted id=2 name=feature\n"},
		{name: "branches delete unknown", args: []string{"lokalise", "branches", "delete", "--name", "feat"}, wantErr: "not found"},
		{name: "keys list", args: []string{"lokalise", "keys", "list"}, want: "id=1 key=home.title filename=en.json platforms=web,ios\nid=2 key=cta filename=en.json platforms=web,ios key.ios=cta_ios key.web=cta filename.ios=en.strings filename.web=en.json\n"},
		{name: "glossary upload", args: []string{"lokalise", "glossary", "upload", "--input", glossary}, want: "action=lokalise-glossary-upload project_id=p terms_created=1 skipped=1\n"},
		{name: "glossary upload missing file", args: []string{"lokalise", "glossary", "upload", "--input", "missing.csv"}, wantErr: "lokalise glossary upload: open missing.csv"},
		{name: "bad output format", args: []string{"lokalise", "branches", "list", "--output", "xml"}, wantErr: "xml"},
	})
}

func TestLokaliseDryRunsDoNotWrite(t *testing.T) {
	url, writes := lokaliseAdminServer(t)
	glossary := writeTMSFile(t, "g.csv", "term\nAcme\ncart\n")
	runTMSCases(t, []string{"--api-base-url", url, "--project-id", "p", "--dry-run"}, []tmsCommandCase{
		{name: "branch", args: []string{"lokalise", "branches", "delete", "--name", "feature"}, want: "dry-run action=lokalise-branches-delete id=2 name=feature\n"},
		{name: "glossary", args: []string{"lokalise", "glossary", "upload", "--input", glossary}, want: "dry-run action=lokalise-glossary-upload project_id=p terms_created=1 skipped=1\n"},
	})
	if len(*writes) != 0 {
		t.Fatalf("dry runs sent %v", *writes)
	}
}

func TestLokaliseAdminCommandsRequireProjectAndToken(t *testing.T) {
	url, _ := lokaliseAdminServer(t)
	for _, args := range [][]string{
		{"status"}, {"branches", "list"}, {"branches", "create", "--name", "a"}, {"branches", "delete", "--name", "a"}, {"keys", "list"},
	} {
		args = append(slices.Concat([]string{"lokalise"}, args), "--api-base-url", url)
		if _, err := runTMSCommand(t, args...); err == nil || !strings.Contains(err.Error(), "--project-id is required") {
			t.Errorf("%v: err = %v", args, err)
		}
	}
	t.Setenv("LOKALISE_API_TOKEN", "")
	if _, err := runTMSCommand(t, "lokalise", "projects", "list"); err == nil || !strings.Contains(err.Error(), "API token is required") {
		t.Errorf("err = %v", err)
	}
}

func TestLokaliseProjectsListUsesConfigConnection(t *testing.T) {
	url, _ := lokaliseAdminServer(t)
	t.Setenv("LOKALISE_API_TOKEN", "")
	t.Setenv("LOKALISE_TEST_TOKEN", "secret")
	config := func(adapter string) string {
		return `locales: {source: en, targets: [de]}
buckets: {ui: {files: [{from: en.json, to: "{{target}}.json"}]}}
llm: {profiles: {default: {provider: openai, model: test}}}
storage:
  adapter: ` + adapter + `
  config: {projectID: p, apiTokenEnv: LOKALISE_TEST_TOKEN, apiBaseURL: "` + url + `"}
`
	}
	if err := os.WriteFile("i18n.yml", []byte(config("lokalise")), 0o600); err != nil {
		t.Fatal(err)
	}
	got, err := runTMSCommand(t, "lokalise", "projects", "list")
	if err != nil || got != "id=p name=App base_language=en\n" {
		t.Fatalf("got %q, %v", got, err)
	}

	if err := os.WriteFile("i18n.yml", []byte(config("crowdin")), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := runTMSCommand(t, "lokalise", "projects", "list", "--config", "i18n.yml"); err == nil || !strings.Contains(err.Error(), "storage.adapter must be") {
		t.Fatalf("err = %v, want an adapter error for an explicit config", err)
	}
	if _, err := runTMSCommand(t, "lokalise", "projects", "list", "--api-base-url", url, "--token-env", "LOKALISE_TEST_TOKEN"); err != nil {
		t.Fatalf("a default config for another TMS must not block the command: %v", err)
	}
}
