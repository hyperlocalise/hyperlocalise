package cmd

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
)

const tmsPNG = "\x89PNG\r\n\x1a\n"

func tmsNoContent(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusNoContent) }

func tmsDenied(w http.ResponseWriter, _ *http.Request) {
	http.Error(w, "denied", http.StatusForbidden)
}

func assertNoTMSWrites(t *testing.T, writes *[]string) {
	t.Helper()
	if len(*writes) != 0 {
		t.Fatalf("dry runs sent %v", *writes)
	}
}

func lokaliseCollaborationServer(t *testing.T) (string, *[]string) {
	t.Helper()
	t.Setenv("LOKALISE_API_TOKEN", "secret")
	t.Chdir(t.TempDir())
	const (
		task       = `{"task_id":7,"title":"Launch","status":"created","progress":0,"task_type":"translation","languages":[{"language_iso":"fr"},{"language_iso":"de"}]}`
		screenshot = `{"screenshots":[{"screenshot_id":4,"title":"Home","key_ids":[1,2]}]}`
		comment    = `{"comments":[{"comment_id":6,"key_id":3,"comment":"Why?","added_by_email":"a@example.com"}]}`
	)
	return newTMSServer(t, map[string]tmsRoute{
		"GET /projects/p/tasks":                 tmsReply(`{"tasks":[` + task + `]}`),
		"POST /projects/p/tasks":                tmsReply(`{"task":` + task + `}`),
		"PUT /projects/p/tasks/7":               tmsReply(`{"task":` + task + `}`),
		"DELETE /projects/p/tasks/7":            tmsReply(`{"task_deleted":true}`),
		"GET /projects/p/screenshots":           tmsReply(screenshot),
		"POST /projects/p/screenshots":          tmsReply(screenshot),
		"DELETE /projects/p/screenshots/4":      tmsReply(`{"screenshot_deleted":true}`),
		"GET /projects/p/comments":              tmsReply(comment),
		"GET /projects/p/keys/3/comments":       tmsReply(comment),
		"POST /projects/p/keys/3/comments":      tmsReply(comment),
		"DELETE /projects/p/keys/3/comments/6":  tmsReply(`{"comment_deleted":true}`),
		"GET /projects/p:dev/tasks":             tmsReply(`{"tasks":[]}`),
		"GET /projects/denied/tasks":            tmsDenied,
		"GET /projects/denied/screenshots":      tmsDenied,
		"GET /projects/denied/comments":         tmsDenied,
		"PUT /projects/denied/tasks/7":          tmsDenied,
		"POST /projects/denied/screenshots":     tmsDenied,
		"DELETE /projects/denied/tasks/7":       tmsDenied,
		"POST /projects/denied/keys/3/comments": tmsDenied,
	})
}

func TestLokaliseCollaborationCommands(t *testing.T) {
	url, _ := lokaliseCollaborationServer(t)
	image := writeTMSFile(t, "home.png", tmsPNG)
	const task = "id=7 title=Launch type=translation status=created progress=0 locales=fr,de\n"
	const comment = "id=6 key_id=3 author=a@example.com text=\"Why?\"\n"
	runTMSCases(t, []string{"--api-base-url", url, "--project-id", "p"}, []tmsCommandCase{
		{name: "tasks list", args: []string{"lokalise", "tasks", "list", "--status", "created"}, want: task},
		{name: "tasks list on a branch", args: []string{"lokalise", "tasks", "list", "--branch", "dev", "--output", "json"}, want: "[]\n"},
		{name: "tasks create", args: []string{"lokalise", "tasks", "create", "--title", "Launch", "--key-id", "1,2", "-l", "fr,de", "--user-id", "5"}, want: task},
		{name: "tasks create with an engine but no type", args: []string{"lokalise", "tasks", "create", "--title", "Launch", "--key-id", "1", "-l", "fr", "--engine", "ai"}, wantErr: "needs task type automatic_translation"},
		{name: "tasks close", args: []string{"lokalise", "tasks", "close", "--task-id", "7"}, want: "closed id=7\n"},
		{name: "tasks delete", args: []string{"lokalise", "tasks", "delete", "--task-id", "7"}, want: "deleted id=7\n"},
		{name: "tasks delete without id", args: []string{"lokalise", "tasks", "delete"}, wantErr: `"task-id" not set`},
		{name: "screenshots list", args: []string{"lokalise", "screenshots", "list"}, want: "id=4 title=Home keys=2\n"},
		{name: "screenshots upload", args: []string{"lokalise", "screenshots", "upload", "--file", image, "--key-id", "1,2"}, want: "id=4 title=Home keys=2\n"},
		{name: "screenshots delete", args: []string{"lokalise", "screenshots", "delete", "--screenshot-id", "4"}, want: "deleted id=4\n"},
		{name: "comments list", args: []string{"lokalise", "comments", "list"}, want: comment},
		{name: "comments create", args: []string{"lokalise", "comments", "create", "--key-id", "3", "--text", "Why?"}, want: comment},
		{name: "comments delete", args: []string{"lokalise", "comments", "delete", "--key-id", "3", "--comment-id", "6"}, want: "deleted id=6\n"},
	})
	runTMSCases(t, []string{"--api-base-url", url, "--project-id", "denied"}, []tmsCommandCase{
		{name: "tasks list denied", args: []string{"lokalise", "tasks", "list"}, wantErr: "denied"},
		{name: "tasks close denied", args: []string{"lokalise", "tasks", "close", "--task-id", "7"}, wantErr: "denied"},
		{name: "tasks delete denied", args: []string{"lokalise", "tasks", "delete", "--task-id", "7"}, wantErr: "denied"},
		{name: "tasks delete dry run denied", args: []string{"lokalise", "tasks", "delete", "--task-id", "7", "--dry-run"}, wantErr: "denied"},
		{name: "screenshots list denied", args: []string{"lokalise", "screenshots", "list"}, wantErr: "denied"},
		{name: "screenshots upload denied", args: []string{"lokalise", "screenshots", "upload", "--file", image}, wantErr: "denied"},
		{name: "comments list denied", args: []string{"lokalise", "comments", "list"}, wantErr: "denied"},
		{name: "comments create denied", args: []string{"lokalise", "comments", "create", "--key-id", "3", "--text", "a"}, wantErr: "denied"},
	})
}

func TestLokaliseCollaborationDryRunsDoNotWrite(t *testing.T) {
	url, writes := lokaliseCollaborationServer(t)
	runTMSCases(t, []string{"--api-base-url", url, "--project-id", "p", "--dry-run"}, []tmsCommandCase{
		{name: "task", args: []string{"lokalise", "tasks", "delete", "--task-id", "7"}, want: "dry-run action=lokalise-tasks-delete id=7\n"},
		{name: "unknown task", args: []string{"lokalise", "tasks", "delete", "--task-id", "8"}, wantErr: "id 8 not found"},
		{name: "screenshot", args: []string{"lokalise", "screenshots", "delete", "--screenshot-id", "4"}, want: "dry-run action=lokalise-screenshots-delete id=4\n"},
		{name: "comment", args: []string{"lokalise", "comments", "delete", "--key-id", "3", "--comment-id", "6"}, want: "dry-run action=lokalise-comments-delete id=6\n"},
	})
	assertNoTMSWrites(t, writes)
}

func TestCollaborationCommandsNeedCredentials(t *testing.T) {
	t.Chdir(t.TempDir())
	for _, name := range []string{"LOKALISE_API_TOKEN", "PHRASE_API_TOKEN", "SMARTLING_USER_IDENTIFIER", "SMARTLING_USER_SECRET", "CROWDIN_PERSONAL_TOKEN", "CROWDIN_PROJECT_ID"} {
		t.Setenv(name, "")
	}
	for _, args := range [][]string{
		{"lokalise", "tasks", "list", "--project-id", "p"},
		{"phrase", "jobs", "list", "--project-id", "p"},
		{"smartling", "jobs", "list", "--project-id", "p"},
		{"smartling", "mt", "translate", "--account-uid", "a", "--source-locale", "en", "-l", "fr", "--text", "a"},
		{"crowdin", "task", "list"},
		{"crowdin", "mt", "list"},
	} {
		if out, err := runTMSCommand(t, args...); err == nil || out != "" {
			t.Errorf("%v: output %q, err %v", args, out, err)
		}
	}
}

func phraseCollaborationServer(t *testing.T) (string, *[]string) {
	t.Helper()
	t.Setenv("PHRASE_API_TOKEN", "secret")
	t.Chdir(t.TempDir())
	const (
		job        = `{"id":"j","name":"Launch","state":"draft","due_date":"2026-01-31T17:00:00Z"}`
		screenshot = `{"id":"s","name":"Home","markers_count":2}`
		comment    = `{"id":"c","message":"Why?","user":{"username":"ann"}}`
	)
	routes := map[string]tmsRoute{
		"GET /projects/p/jobs":                 tmsReply("[" + job + "]"),
		"POST /projects/p/jobs":                tmsReply(job),
		"POST /projects/p/jobs/j/start":        tmsReply(job),
		"POST /projects/p/jobs/j/complete":     tmsReply(job),
		"DELETE /projects/p/jobs/j":            tmsNoContent,
		"GET /projects/p/screenshots":          tmsReply("[" + screenshot + "]"),
		"POST /projects/p/screenshots":         tmsReply(screenshot),
		"DELETE /projects/p/screenshots/s":     tmsNoContent,
		"GET /projects/p/keys/k/comments":      tmsReply("[" + comment + "]"),
		"POST /projects/p/keys/k/comments":     tmsReply(comment),
		"DELETE /projects/p/keys/k/comments/c": tmsNoContent,
		"POST /projects/p/pre_translations":    tmsReply(`{"id":"r","status":"pending"}`),
		"GET /projects/p/pre_translations/r":   tmsReply(`{"id":"r","status":"success"}`),
	}
	for _, route := range []string{
		"GET /projects/x/jobs", "POST /projects/x/jobs", "POST /projects/x/jobs/j/start", "GET /projects/x/screenshots", "POST /projects/x/screenshots",
		"GET /projects/x/keys/k/comments", "POST /projects/x/keys/k/comments", "POST /projects/x/pre_translations",
	} {
		routes[route] = tmsDenied
	}
	return newTMSServer(t, routes)
}

func TestPhraseCollaborationCommands(t *testing.T) {
	url, _ := phraseCollaborationServer(t)
	image := writeTMSFile(t, "home.png", tmsPNG)
	const job = "id=j name=Launch state=draft due_date=2026-01-31T17:00:00Z\n"
	const comment = "id=c author=ann text=\"Why?\"\n"
	runTMSCases(t, []string{"--api-base-url", url, "--project-id", "p"}, []tmsCommandCase{
		{name: "jobs list", args: []string{"phrase", "jobs", "list", "--state", "draft"}, want: job},
		{name: "jobs create", args: []string{"phrase", "jobs", "create", "--name", "Launch", "--due-date", "2026-01-31T17:00:00Z"}, want: job},
		{name: "jobs create bad date", args: []string{"phrase", "jobs", "create", "--name", "Launch", "--due-date", "tomorrow"}, wantErr: "--due-date must look like"},
		{name: "jobs start", args: []string{"phrase", "jobs", "start", "--job-id", "j"}, want: job},
		{name: "jobs complete", args: []string{"phrase", "jobs", "complete", "--job-id", "j"}, want: job},
		{name: "jobs delete", args: []string{"phrase", "jobs", "delete", "--job-id", "j"}, want: "deleted id=j\n"},
		{name: "screenshots list", args: []string{"phrase", "screenshots", "list"}, want: "id=s name=Home markers=2\n"},
		{name: "screenshots upload", args: []string{"phrase", "screenshots", "upload", "--file", image}, want: "id=s name=Home markers=2\n"},
		{name: "screenshots delete", args: []string{"phrase", "screenshots", "delete", "--screenshot-id", "s"}, want: "deleted id=s\n"},
		{name: "comments list", args: []string{"phrase", "comments", "list", "--key-id", "k"}, want: comment},
		{name: "comments create", args: []string{"phrase", "comments", "create", "--key-id", "k", "--text", "Why?"}, want: comment},
		{name: "comments delete", args: []string{"phrase", "comments", "delete", "--key-id", "k", "--comment-id", "c"}, want: "deleted id=c\n"},
		{name: "pre-translate", args: []string{"phrase", "pre-translate", "--id", "l"}, want: "id=r status=pending\n"},
		{name: "pre-translate wait", args: []string{"phrase", "pre-translate", "--type", "job", "--id", "j", "--wait", "--poll-interval", "1ms"}, want: "id=r status=success\n"},
		{name: "pre-translate wait timeout", args: []string{"phrase", "pre-translate", "--id", "l", "--wait", "--wait-timeout", "1ms", "--poll-interval", "1m"}, wantErr: "still pending"},
		{name: "pre-translate bad timeout", args: []string{"phrase", "pre-translate", "--id", "l", "--wait", "--wait-timeout", "0s"}, wantErr: "--wait-timeout must be greater than 0"},
	})
	runTMSCases(t, []string{"--api-base-url", url, "--project-id", "x"}, []tmsCommandCase{
		{name: "jobs list denied", args: []string{"phrase", "jobs", "list"}, wantErr: "denied"},
		{name: "jobs create denied", args: []string{"phrase", "jobs", "create", "--name", "a"}, wantErr: "denied"},
		{name: "jobs start denied", args: []string{"phrase", "jobs", "start", "--job-id", "j"}, wantErr: "denied"},
		{name: "screenshots list denied", args: []string{"phrase", "screenshots", "list"}, wantErr: "denied"},
		{name: "screenshots upload denied", args: []string{"phrase", "screenshots", "upload", "--file", image}, wantErr: "denied"},
		{name: "comments list denied", args: []string{"phrase", "comments", "list", "--key-id", "k"}, wantErr: "denied"},
		{name: "comments create denied", args: []string{"phrase", "comments", "create", "--key-id", "k", "--text", "a"}, wantErr: "denied"},
		{name: "pre-translate denied", args: []string{"phrase", "pre-translate", "--id", "l"}, wantErr: "denied"},
	})
}

func TestPhraseCollaborationDryRunsDoNotWrite(t *testing.T) {
	url, writes := phraseCollaborationServer(t)
	runTMSCases(t, []string{"--api-base-url", url, "--project-id", "p", "--dry-run"}, []tmsCommandCase{
		{name: "job", args: []string{"phrase", "jobs", "delete", "--job-id", "j"}, want: "dry-run action=phrase-jobs-delete id=j\n"},
		{name: "screenshot", args: []string{"phrase", "screenshots", "delete", "--screenshot-id", "s"}, want: "dry-run action=phrase-screenshots-delete id=s\n"},
		{name: "comment", args: []string{"phrase", "comments", "delete", "--key-id", "k", "--comment-id", "c"}, want: "dry-run action=phrase-comments-delete id=c\n"},
	})
	assertNoTMSWrites(t, writes)
}

func smartlingCollaborationServer(t *testing.T) *[]string {
	t.Helper()
	api := newFakeSmartlingAPI(t)
	writes := &[]string{}
	reply := func(data string) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if r.Method != http.MethodGet {
				*writes = append(*writes, r.Method+" "+r.URL.Path)
			}
			_, _ = fmt.Fprintf(w, `{"response":{"code":"SUCCESS","data":%s}}`, data)
		}
	}
	const (
		job        = `{"translationJobUid":"j","jobName":"Launch","jobStatus":"DRAFT","dueDate":null,"targetLocaleIds":["fr-FR"]}`
		issue      = `{"issueUid":"i","issueText":"Why?","issueStateCode":"OPENED","issueTypeCode":"SOURCE","issueSubTypeCode":"CLARIFICATION","string":{"hashcode":"h","localeId":"fr-FR"}}`
		screenshot = `{"contextUid":"c","name":"Home","contextType":"IMAGE","created":"2026-01-01"}`
	)
	const project = "/projects/p"
	for pattern, data := range map[string]string{
		"GET /jobs-api/v3" + project + "/jobs":                                `{"items":[` + job + `]}`,
		"POST /jobs-api/v3" + project + "/jobs":                               job,
		"POST /jobs-api/v3" + project + "/jobs/j/file/add":                    `{"successCount":3,"failCount":0}`,
		"POST /jobs-api/v3" + project + "/jobs/k/file/add":                    `{"processUid":"pr"}`,
		"POST /jobs-api/v3" + project + "/jobs/j/authorize":                   `null`,
		"POST /jobs-api/v3" + project + "/jobs/j/cancel":                      `null`,
		"POST /issues-api/v2" + project + "/issues/list":                      `{"items":[` + issue + `]}`,
		"POST /issues-api/v2" + project + "/issues":                           issue,
		"POST /issues-api/v2" + project + "/issues/i/comments":                `{"issueCommentUid":"n"}`,
		"PUT /issues-api/v2" + project + "/issues/i/state":                    `{}`,
		"GET /context-api/v2" + project + "/contexts":                         `{"items":[` + screenshot + `]}`,
		"POST /context-api/v2" + project + "/contexts":                        screenshot,
		"POST /context-api/v2" + project + "/contexts/upload-and-match-async": `{"processUid":"pr"}`,
		"DELETE /context-api/v2" + project + "/contexts/c":                    `null`,
		"POST /mt-router-api/v2/accounts/a/smartling-mt":                      `{"items":[{"key":"1","translationText":"Panier"}]}`,
	} {
		api.handle(pattern, reply(data))
	}
	return writes
}

func TestSmartlingCollaborationCommands(t *testing.T) {
	smartlingCollaborationServer(t)
	image := writeTMSFile(t, "home.png", tmsPNG)
	const job = "job_uid=j name=Launch status=DRAFT due_date= locales=fr-FR\n"
	const issue = "issue_uid=i state=OPENED type=SOURCE subtype=CLARIFICATION hashcode=h locale=fr-FR text=\"Why?\"\n"
	const screenshot = "context_uid=c name=Home type=IMAGE created=2026-01-01\n"
	runTMSCases(t, []string{"--project-id", "p"}, []tmsCommandCase{
		{name: "jobs list", args: []string{"smartling", "jobs", "list", "--status", "DRAFT"}, want: job},
		{name: "jobs list bad status", args: []string{"smartling", "jobs", "list", "--status", "OPEN"}, wantErr: `smartling jobs list: unknown status "OPEN"`},
		{name: "jobs create", args: []string{"smartling", "jobs", "create", "--name", "Launch", "-l", "fr-FR"}, want: job},
		{name: "jobs create blank", args: []string{"smartling", "jobs", "create", "--name", " "}, wantErr: "name is required"},
		{name: "jobs add-file", args: []string{"smartling", "jobs", "add-file", "--job-uid", "j", "--file-uri", "en.json"}, want: "job_uid=j file_uri=en.json state=added strings=3\n"},
		{name: "jobs add-file later", args: []string{"smartling", "jobs", "add-file", "--job-uid", "k", "--file-uri", "en.json"}, want: "job_uid=k file_uri=en.json state=accepted process_uid=pr\n"},
		{name: "jobs add-file blank", args: []string{"smartling", "jobs", "add-file", "--job-uid", "j", "--file-uri", " "}, wantErr: "file uri is required"},
		{name: "jobs authorize", args: []string{"smartling", "jobs", "authorize", "--job-uid", "j"}, want: "authorized job_uid=j\n"},
		{name: "jobs authorize blank", args: []string{"smartling", "jobs", "authorize", "--job-uid", " "}, wantErr: "job uid is required"},
		{name: "jobs cancel", args: []string{"smartling", "jobs", "cancel", "--job-uid", "j"}, want: "cancelled job_uid=j\n"},
		{name: "jobs cancel blank", args: []string{"smartling", "jobs", "cancel", "--job-uid", " "}, wantErr: "job uid is required"},
		{name: "issues list", args: []string{"smartling", "issues", "list"}, want: issue},
		{name: "issues list bad state", args: []string{"smartling", "issues", "list", "--state", "x"}, wantErr: "unknown state"},
		{name: "issues create", args: []string{"smartling", "issues", "create", "--text", "Why?", "--hashcode", "h", "-l", "fr-FR"}, want: issue},
		{name: "issues create bad type", args: []string{"smartling", "issues", "create", "--text", "Why?", "--hashcode", "h", "-l", "fr-FR", "--type", "x"}, wantErr: "unknown type"},
		{name: "issues comment", args: []string{"smartling", "issues", "comment", "--issue-uid", "i", "--text", "Fixed"}, want: "comment_uid=n issue_uid=i\n"},
		{name: "issues comment blank", args: []string{"smartling", "issues", "comment", "--issue-uid", "i", "--text", " "}, wantErr: "text is required"},
		{name: "issues resolve", args: []string{"smartling", "issues", "resolve", "--issue-uid", "i"}, want: "issue_uid=i state=RESOLVED\n"},
		{name: "issues reopen", args: []string{"smartling", "issues", "reopen", "--issue-uid", "i"}, want: "issue_uid=i state=OPENED\n"},
		{name: "issues resolve blank", args: []string{"smartling", "issues", "resolve", "--issue-uid", " "}, wantErr: "issue uid is required"},
		{name: "screenshots list", args: []string{"smartling", "screenshots", "list"}, want: screenshot},
		{name: "screenshots upload", args: []string{"smartling", "screenshots", "upload", "--file", image}, want: screenshot},
		{name: "screenshots upload missing", args: []string{"smartling", "screenshots", "upload", "--file", image + "x"}, wantErr: "no such file"},
		{name: "screenshots match", args: []string{"smartling", "screenshots", "upload", "--file", image, "--match", "--file-uri", "en.json"}, want: "state=accepted process_uid=pr\n"},
		{name: "screenshots match missing", args: []string{"smartling", "screenshots", "upload", "--file", image + "x", "--match"}, wantErr: "no such file"},
		{name: "screenshots file uri without match", args: []string{"smartling", "screenshots", "upload", "--file", image, "--file-uri", "en.json"}, wantErr: "--file-uri needs --match"},
		{name: "screenshots delete", args: []string{"smartling", "screenshots", "delete", "--context-uid", "c"}, want: "deleted id=c\n"},
	})
	runTMSCases(t, []string{"--project-id", " "}, []tmsCommandCase{
		{name: "screenshots list without project", args: []string{"smartling", "screenshots", "list"}, wantErr: "project id is required"},
		{name: "jobs cancel dry run without project", args: []string{"smartling", "jobs", "cancel", "--job-uid", "j", "--dry-run"}, wantErr: "project id is required"},
	})
}

func TestSmartlingMTTranslate(t *testing.T) {
	smartlingCollaborationServer(t)
	runTMSCases(t, []string{"--account-uid", "a", "--source-locale", "en-US", "-l", "fr-FR"}, []tmsCommandCase{
		{name: "text", args: []string{"smartling", "mt", "translate", "--text", "Cart"}, want: "key=1 text=\"Panier\"\n"},
		{name: "input", args: []string{"smartling", "mt", "translate", "--input", writeTMSFile(t, "a.json", `{"b":"Cart","a":"Home"}`)}, want: "key=1 text=\"Panier\"\n"},
		{name: "bad input", args: []string{"smartling", "mt", "translate", "--input", writeTMSFile(t, "b.json", `["Cart"]`)}, wantErr: "must hold one JSON object"},
		{name: "missing input", args: []string{"smartling", "mt", "translate", "--input", "missing.json"}, wantErr: "missing.json"},
		{name: "blank text", args: []string{"smartling", "mt", "translate", "--text", ""}, wantErr: "must have 1 to 65536 bytes"},
		{name: "no text", args: []string{"smartling", "mt", "translate"}, wantErr: "at least one of the flags"},
		{name: "both", args: []string{"smartling", "mt", "translate", "--text", "a", "--input", "a.json"}, wantErr: "none of the others can be"},
	})
	items, err := smartlingMTItems("x", nil, writeTMSFile(t, "a.json", `{"b":"Cart","a":"Home"}`))
	if err != nil || len(items) != 2 || items[0].Key != "a" || items[1].SourceText != "Cart" {
		t.Fatalf("items = %+v, %v", items, err)
	}
}

func TestSmartlingCollaborationDryRunsDoNotWrite(t *testing.T) {
	writes := smartlingCollaborationServer(t)
	runTMSCases(t, []string{"--project-id", "p", "--dry-run"}, []tmsCommandCase{
		{name: "job", args: []string{"smartling", "jobs", "cancel", "--job-uid", "j"}, want: "dry-run action=smartling-jobs-cancel job_uid=j\n"},
		{name: "unknown job", args: []string{"smartling", "jobs", "cancel", "--job-uid", "z"}, wantErr: "job z not found"},
		{name: "screenshot", args: []string{"smartling", "screenshots", "delete", "--context-uid", "c"}, want: "dry-run action=smartling-screenshots-delete id=c\n"},
	})
	assertNoTMSWrites(t, writes)
}

func crowdinCollaborationServer(t *testing.T, override map[string]tmsRoute) *[]string {
	t.Helper()
	dir := t.TempDir()
	t.Chdir(dir)
	writeMinimalCrowdinConfig(t, dir)
	item := func(value string) tmsRoute { return tmsReply(`{"data":` + value + `}`) }
	list := func(value string) tmsRoute { return tmsReply(`{"data":[{"data":` + value + `}]}`) }
	const (
		project    = "/api/v2/projects/123"
		task       = `{"id":2,"title":"Launch","status":"todo","targetLanguageId":"fr","progress":{"percent":40}}`
		screenshot = `{"id":3,"name":"home.png","tagsCount":2}`
		comment    = `{"id":5,"stringId":4,"languageId":"fr","type":"comment","text":"Why?"}`
	)
	routes := map[string]tmsRoute{
		"GET " + project:                        item(`{"id":123,"targetLanguageIds":["fr"]}`),
		"GET /api/v2/languages":                 list(`{"id":"fr","locale":"fr-FR"}`),
		"GET " + project + "/tasks":             list(task),
		"POST " + project + "/tasks":            item(task),
		"DELETE " + project + "/tasks/2":        tmsNoContent,
		"POST /api/v2/storages":                 item(`{"id":61}`),
		"GET " + project + "/screenshots":       list(screenshot),
		"POST " + project + "/screenshots":      item(screenshot),
		"DELETE " + project + "/screenshots/3":  tmsNoContent,
		"GET " + project + "/comments":          list(comment),
		"POST " + project + "/comments":         item(comment),
		"DELETE " + project + "/comments/5":     tmsNoContent,
		"GET /api/v2/mts":                       list(`{"id":12,"name":"DeepL","type":"deepl"}`),
		"POST " + project + "/pre-translations": item(`{"identifier":"pre","status":"finished","progress":100}`),
	}
	for route, handler := range override {
		routes[route] = handler
	}
	writes := &[]string{}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		key := r.Method + " " + r.URL.Path
		if r.Method != http.MethodGet {
			*writes = append(*writes, key)
		}
		w.Header().Set("Content-Type", "application/json")
		handler, ok := routes[key]
		if !ok {
			t.Errorf("unexpected request %s", key)
			http.NotFound(w, r)
			return
		}
		handler(w, r)
	}))
	t.Cleanup(server.Close)
	redirectDefaultTransport(t, server)
	return writes
}

func TestCrowdinCollaborationCommands(t *testing.T) {
	crowdinCollaborationServer(t, nil)
	image := writeTMSFile(t, "home.png", tmsPNG)
	const task = "id=2 title=Launch status=todo language=fr percent=40 deadline=\n"
	const comment = "id=5 string_id=4 language=fr type=comment issue_type= issue_status= text=\"Why?\"\n"
	runTMSCases(t, nil, []tmsCommandCase{
		{name: "task list", args: []string{"crowdin", "task", "list", "--status", "todo"}, want: task},
		{name: "task create", args: []string{"crowdin", "task", "create", "--title", "Launch", "-l", "fr", "--string-id", "4"}, want: task},
		{name: "task create without content", args: []string{"crowdin", "task", "create", "--title", "Launch", "-l", "fr"}, wantErr: "a file, string id or branch is required"},
		{name: "task delete", args: []string{"crowdin", "task", "delete", "--id", "2"}, want: "deleted id=2\n"},
		{name: "screenshot list", args: []string{"crowdin", "screenshot", "list"}, want: "id=3 name=home.png tags=2\n"},
		{name: "screenshot upload", args: []string{"crowdin", "screenshot", "upload", "--image", image, "--auto-tag"}, want: "id=3 name=home.png tags=2\n"},
		{name: "screenshot upload wrong type", args: []string{"crowdin", "screenshot", "upload", "--image", "a.txt"}, wantErr: "must be a .jpg"},
		{name: "screenshot delete", args: []string{"crowdin", "screenshot", "delete", "--id", "3"}, want: "deleted id=3\n"},
		{name: "comment list", args: []string{"crowdin", "comment", "list", "--string-id", "4"}, want: comment},
		{name: "comment list bad type", args: []string{"crowdin", "comment", "list", "--type", "x"}, wantErr: "unknown type"},
		{name: "comment create", args: []string{"crowdin", "comment", "create", "--string-id", "4", "-l", "fr", "--text", "Why?"}, want: comment},
		{name: "comment create bad type", args: []string{"crowdin", "comment", "create", "--string-id", "4", "-l", "fr", "--text", "Why?", "--type", "x"}, wantErr: "unknown type"},
		{name: "comment delete", args: []string{"crowdin", "comment", "delete", "--id", "5"}, want: "deleted id=5\n"},
		{name: "mt list", args: []string{"crowdin", "mt", "list"}, want: "id=12 name=DeepL type=deepl\n"},
		{name: "auto-translate mt", args: []string{"crowdin", "auto-translate", "-l", "fr", "--directory-id", "8", "--method", "MT", "--engine-id", "12"}, want: "pre-translated status=finished progress=100 identifier=pre\n"},
		{name: "auto-translate mt with a tm flag", args: []string{"crowdin", "auto-translate", "-l", "fr", "--directory-id", "8", "--method", "mt", "--engine-id", "12", "--duplicate-translations"}, wantErr: "--duplicate-translations works only with --method tm"},
		{name: "auto-translate tm with an engine", args: []string{"crowdin", "auto-translate", "-l", "fr", "--directory-id", "8", "--engine-id", "12"}, wantErr: "--engine-id needs --method mt"},
		{name: "auto-translate unknown method", args: []string{"crowdin", "auto-translate", "-l", "fr", "--directory-id", "8", "--method", "ai"}, wantErr: "use tm or mt"},
	})
}

func TestCrowdinCollaborationDryRunsDoNotWrite(t *testing.T) {
	writes := crowdinCollaborationServer(t, nil)
	runTMSCases(t, []string{"--dry-run"}, []tmsCommandCase{
		{name: "task", args: []string{"crowdin", "task", "delete", "--id", "2"}, want: "dry-run action=crowdin-task-delete id=2\n"},
		{name: "screenshot", args: []string{"crowdin", "screenshot", "delete", "--id", "3"}, want: "dry-run action=crowdin-screenshot-delete id=3\n"},
		{name: "comment", args: []string{"crowdin", "comment", "delete", "--id", "5"}, want: "dry-run action=crowdin-comment-delete id=5\n"},
	})
	assertNoTMSWrites(t, writes)
}

func TestCrowdinCollaborationCommandsReturnAPIErrors(t *testing.T) {
	denied := func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusForbidden)
		_, _ = fmt.Fprint(w, `{"error":{"message":"denied","code":403}}`)
	}
	const project = "/api/v2/projects/123"
	crowdinCollaborationServer(t, map[string]tmsRoute{
		"GET " + project + "/tasks": denied, "GET " + project + "/screenshots": denied, "GET /api/v2/mts": denied,
	})
	for _, args := range [][]string{{"task", "list"}, {"screenshot", "list"}, {"mt", "list"}} {
		if out, err := runTMSCommand(t, slices.Concat([]string{"crowdin"}, args)...); err == nil || out != "" || !strings.Contains(err.Error(), "denied") {
			t.Errorf("%v: output %q, err %v", args, out, err)
		}
	}
}
