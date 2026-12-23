package cmd

import (
	"fmt"
	"io"
	"net/http"
	"os"
	"slices"
	"strings"
	"testing"
)

func phraseAdminServer(t *testing.T) (string, *[]string) {
	t.Setenv("PHRASE_API_TOKEN", "secret")
	t.Chdir(t.TempDir())
	return newTMSServer(t, map[string]tmsRoute{
		"GET /projects":                                      tmsReply(`[{"id":"p","name":"App","main_format":"json"}]`),
		"GET /projects/p/locales":                            tmsReply(`[{"id":"l1","name":"fr","code":"fr-FR"},{"id":"l2","name":"de","code":"de-DE"}]`),
		"GET /projects/p/locales/l1":                         tmsReply(`{"statistics":{"keys_total_count":2}}`),
		"GET /projects/p/locales/l2":                         tmsReply(`{"statistics":{"keys_total_count":2,"keys_untranslated_count":1}}`),
		"GET /projects/p/branches":                           tmsReply(`[{"name":"feature","state":"success"}]`),
		"POST /projects/p/branches":                          tmsReply(`{"name":"new","state":"creating_branch"}`),
		"DELETE /projects/p/branches/feature":                func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusNoContent) },
		"GET /projects/p/keys":                               tmsReply(`[{"id":"k","name":"home.title","tags":["a","b"]}]`),
		"GET /accounts/a/glossaries":                         tmsReply(`[{"id":"g","name":"Brand","terms_count":2}]`),
		"POST /accounts/a/glossaries":                        tmsReply(`{"id":"n","name":"New"}`),
		"GET /accounts/a/glossaries/g/terms":                 tmsReply(`[{"id":"t","term":"Acme"}]`),
		"POST /accounts/a/glossaries/g/terms":                tmsReply(`{"id":"c","term":"cart"}`),
		"POST /accounts/a/glossaries/g/terms/c/translations": tmsReply(`{}`),
		"GET /v2/transMemories":                              tmsReply(`{"totalPages":1,"content":[{"uid":"u","name":"Main","sourceLang":"en","targetLangs":["fr","de"]}]}`),
		"POST /v1/transMemories":                             tmsReply(`{"uid":"u2","name":"New"}`),
		"POST /v2/transMemories/u/import":                    tmsReply(`{"asyncRequest":{"id":"77"}}`),
		"GET /v1/async/77":                                   tmsReply(`{"asyncResponse":{}}`),
	})
}

func TestPhraseAdminCommands(t *testing.T) {
	url, _ := phraseAdminServer(t)
	glossary := writeTMSFile(t, "g.csv", "source_term,translation_locale,translated_term\nAcme,,\ncart,fr,panier\n")
	tmx := writeTMSFile(t, "main.tmx", "<tmx/>")
	const status = "locale=fr code=fr-FR percent=100 keys=2 untranslated=0 unverified=0\n"
	runTMSCases(t, []string{"--api-base-url", url}, []tmsCommandCase{
		{name: "projects list", args: []string{"phrase", "projects", "list"}, want: "id=p name=App main_format=json\n"},
		{name: "glossary list", args: []string{"phrase", "glossary", "list", "--account-id", "a"}, want: "id=g name=Brand terms=2\n"},
		{name: "glossary create", args: []string{"phrase", "glossary", "create", "--account-id", "a", "--name", "New"}, want: "id=n name=New\n"},
		{name: "glossary upload", args: []string{"phrase", "glossary", "upload", "--account-id", "a", "--glossary-id", "g", "--input", glossary}, want: "action=phrase-glossary-upload glossary_id=g terms_created=1 translations_created=1 skipped=1\n"},
		{name: "tm list", args: []string{"phrase", "tm", "list"}, want: "id=u name=Main source_language=en target_languages=fr,de\n"},
		{name: "tm create", args: []string{"phrase", "tm", "create", "--name", "New", "--source-language", "en", "-l", "fr"}, want: "id=u2 name=New\n"},
		{name: "tm upload", args: []string{"phrase", "tm", "upload", "--tm-id", "u", "--input", tmx}, want: "action=phrase-tm-upload tm_id=u import_id=77 state=started\n"},
		{name: "tm upload wait", args: []string{"phrase", "tm", "upload", "--tm-id", "u", "--input", tmx, "--wait"}, want: "action=phrase-tm-upload tm_id=u import_id=77 state=finished\n"},
		{name: "tm upload bad timeout", args: []string{"phrase", "tm", "upload", "--tm-id", "u", "--input", tmx, "--wait", "--wait-timeout", "0s"}, wantErr: "--wait-timeout must be greater than 0"},
	})
	runTMSCases(t, []string{"--api-base-url", url, "--project-id", "p"}, []tmsCommandCase{
		{name: "status", args: []string{"phrase", "status"}, want: status + "locale=de code=de-DE percent=50 keys=2 untranslated=1 unverified=0\n"},
		{name: "status gate fails", args: []string{"phrase", "status", "--fail-if-incomplete"}, want: status + "locale=de code=de-DE percent=50 keys=2 untranslated=1 unverified=0\n", wantErr: "translations are not complete"},
		{name: "status gate passes", args: []string{"phrase", "status", "--fail-if-incomplete", "-l", "fr-FR"}, want: status},
		{name: "branches list", args: []string{"phrase", "branches", "list"}, want: "name=feature state=success merged_at=\n"},
		{name: "branches create", args: []string{"phrase", "branches", "create", "--name", "new", "--base", "feature"}, want: "name=new state=creating_branch\n"},
		{name: "branches delete", args: []string{"phrase", "branches", "delete", "--name", "feature"}, want: "deleted name=feature\n"},
		{name: "branches delete blank", args: []string{"phrase", "branches", "delete", "--name", " "}, wantErr: "--name is required"},
		{name: "branches delete dry run unknown", args: []string{"phrase", "branches", "delete", "--name", "feat", "--dry-run"}, wantErr: "not found"},
		{name: "keys list", args: []string{"phrase", "keys", "list", "--query", "tags:a"}, want: "id=k key=home.title plural=false tags=a,b\n"},
	})
}

func TestPhraseAdminDryRunsDoNotWrite(t *testing.T) {
	url, writes := phraseAdminServer(t)
	glossary := writeTMSFile(t, "g.csv", "source_term\nAcme\ncart\n")
	file := writeTMSFile(t, "fr.json", `{}`)
	runTMSCases(t, []string{"--api-base-url", url, "--dry-run"}, []tmsCommandCase{
		{name: "branch", args: []string{"phrase", "branches", "delete", "--project-id", "p", "--name", "feature"}, want: "dry-run action=phrase-branches-delete name=feature\n"},
		{name: "glossary", args: []string{"phrase", "glossary", "upload", "--account-id", "a", "--glossary-id", "g", "--input", glossary}, want: "dry-run action=phrase-glossary-upload glossary_id=g terms_created=1 translations_created=0 skipped=1\n"},
		{name: "translations", args: []string{"phrase", "upload", "translations", "-l", "fr", "--format", "json", "-f", file}, want: "dry-run action=phrase-upload-translations target_locale=fr format=json files=1\n"},
	})
	if len(*writes) != 0 {
		t.Fatalf("dry runs sent %v", *writes)
	}
}

func TestPhraseGlossaryUploadReportsPartialProgress(t *testing.T) {
	t.Setenv("PHRASE_API_TOKEN", "secret")
	url, _ := newTMSServer(t, map[string]tmsRoute{
		"GET /accounts/a/glossaries/g/terms":  tmsReply(`[]`),
		"POST /accounts/a/glossaries/g/terms": tmsReply(`{"id":"c"}`),
		"POST /accounts/a/glossaries/g/terms/c/translations": func(w http.ResponseWriter, _ *http.Request) {
			http.Error(w, `{"message":"bad locale"}`, http.StatusUnprocessableEntity)
		},
	})
	glossary := writeTMSFile(t, "g.csv", "source_term,translation_locale,translated_term\ncart,xx,panier\n")
	_, err := runTMSCommand(t, "phrase", "glossary", "upload", "--api-base-url", url, "--account-id", "a", "--glossary-id", "g", "--input", glossary)
	if err == nil || !strings.Contains(err.Error(), "1 terms and 0 translations were created before the error") {
		t.Fatalf("err = %v", err)
	}
}

func TestPhraseUploadTranslations(t *testing.T) {
	t.Setenv("PHRASE_API_TOKEN", "secret")
	t.Chdir(t.TempDir())
	state := "success"
	url, _ := newTMSServer(t, map[string]tmsRoute{
		"POST /projects/p/uploads": func(w http.ResponseWriter, r *http.Request) {
			reader, err := r.MultipartReader()
			if err != nil {
				t.Errorf("multipart: %v", err)
				return
			}
			fields := map[string]string{}
			for {
				part, err := reader.NextPart()
				if err != nil {
					break
				}
				body, _ := io.ReadAll(part)
				fields[part.FormName()] = string(body)
			}
			for name, want := range map[string]string{"locale_id": "fr", "file_format": "json", "branch": "b", "update_translations": "true", "file": `{"a":"b"}`} {
				if fields[name] != want {
					t.Errorf("%s = %q, want %q", name, fields[name], want)
				}
			}
			w.WriteHeader(http.StatusCreated)
			_, _ = fmt.Fprint(w, `{"id":"up","state":"initialized"}`)
		},
		"GET /projects/p/uploads/up": func(w http.ResponseWriter, _ *http.Request) {
			_, _ = fmt.Fprintf(w, `{"id":"up","state":%q,"summary":{"translations_created":1}}`, state)
		},
	})
	file := writeTMSFile(t, "fr.json", `{"a":"b"}`)
	args := []string{"phrase", "upload", "translations", "--api-base-url", url, "--project-id", "p", "-l", "fr", "--format", "json", "-f", file, "--branch", "b", "--update-translations", "--wait"}
	got, err := runTMSCommand(t, args...)
	if err != nil {
		t.Fatalf("execute: %v", err)
	}
	if !strings.Contains(got, "state=success") || !strings.Contains(got, "translations_created=1") || !strings.HasSuffix(got, "action=phrase-upload-translations target_locale=fr processed=1\n") {
		t.Fatalf("output = %q", got)
	}

	state = "error"
	if got, err := runTMSCommand(t, args...); err == nil || !strings.HasPrefix(err.Error(), "phrase upload translations: ") || !strings.Contains(got, "upload_id=up") {
		t.Fatalf("output = %q, err = %v", got, err)
	}
	runTMSCases(t, nil, []tmsCommandCase{
		{name: "no locale", args: []string{"phrase", "upload", "translations"}, wantErr: "--target-locale is required"},
		{name: "no format", args: []string{"phrase", "upload", "translations", "-l", "fr"}, wantErr: "--format is required"},
		{name: "no file", args: []string{"phrase", "upload", "translations", "-l", "fr", "--format", "json"}, wantErr: "at least one --file is required"},
		{name: "directory", args: []string{"phrase", "upload", "translations", "-l", "fr", "--format", "json", "-f", "."}, wantErr: "is a directory"},
		{name: "missing file", args: []string{"phrase", "upload", "translations", "-l", "fr", "--format", "json", "-f", "nope"}, wantErr: "phrase upload translations: stat file"},
	})
}

func TestPhraseProjectCommandsUseConfig(t *testing.T) {
	url, _ := phraseAdminServer(t)
	config := "phrase:\n  access_token: from-config\n  project_id: p\n  host: " + url + "\n  file_format: json\n  push:\n    sources:\n      - file: ./en.json\n"
	if err := os.WriteFile(".phrase.yml", []byte(config), 0o600); err != nil {
		t.Fatal(err)
	}
	for _, args := range [][]string{{"status"}, {"branches", "list"}, {"keys", "list"}, {"locales", "list"}} {
		// A loopback host in the file is rejected, so the flag replaces it.
		args = append(slices.Concat([]string{"phrase"}, args), "--api-base-url", url)
		if _, err := runTMSCommand(t, args...); err != nil {
			t.Errorf("%v: %v", args, err)
		}
	}
	if _, err := runTMSCommand(t, "phrase", "status", "--config", "missing.yml"); err == nil {
		t.Error("expected an error for a config that does not exist")
	}
}

func TestPhraseAdminCommandsRequireProjectAndToken(t *testing.T) {
	url, _ := phraseAdminServer(t)
	projectCommands := [][]string{
		{"status"}, {"branches", "list"}, {"branches", "create", "--name", "a"}, {"branches", "delete", "--name", "a"}, {"keys", "list"}, {"locales", "list"}, {"uploads", "cleanup", "--id", "u"},
	}
	for _, args := range projectCommands {
		args = append(slices.Concat([]string{"phrase"}, args), "--api-base-url", url)
		if _, err := runTMSCommand(t, args...); err == nil || !strings.Contains(err.Error(), "--project-id is required") {
			t.Errorf("%v: err = %v", args, err)
		}
	}
	t.Setenv("PHRASE_API_TOKEN", "")
	for _, args := range append(projectCommands,
		[]string{"projects", "list"},
		[]string{"glossary", "list", "--account-id", "a"},
		[]string{"glossary", "create", "--account-id", "a", "--name", "n"},
		[]string{"tm", "list"},
		[]string{"tm", "create", "--name", "n", "--source-language", "en", "-l", "fr"},
		[]string{"tm", "upload", "--tm-id", "u", "--input", "a.tmx"},
	) {
		args = append([]string{"phrase"}, args...)
		if _, err := runTMSCommand(t, args...); err == nil || !strings.Contains(err.Error(), "API token is required") {
			t.Errorf("%v: err = %v", args, err)
		}
	}
}
