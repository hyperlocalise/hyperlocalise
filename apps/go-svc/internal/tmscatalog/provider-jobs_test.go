package tmscatalog

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
	"time"
)

func jobTestServer(t *testing.T, routes map[string]func(w http.ResponseWriter, r *http.Request)) *httptest.Server {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if route, ok := routes[r.Method+" "+r.URL.Path]; ok {
			route(w, r)
			return
		}
		t.Errorf("unexpected request %s %s", r.Method, r.URL)
		http.NotFound(w, r)
	}))
	t.Cleanup(srv.Close)
	return srv
}

func jobTestJSON(t *testing.T, w http.ResponseWriter, body any) {
	t.Helper()
	if err := json.NewEncoder(w).Encode(body); err != nil {
		t.Error(err)
	}
}

// The shape of the task object in developers.lokalise.com/reference/tasks-object.
func lokaliseTaskFixture(id int, status string, completedAt int64) map[string]any {
	task := map[string]any{
		"task_id": id, "title": "Join the dark side", "description": "Attend to these keys, please.",
		"status": status, "progress": 50, "task_type": "review",
		"due_date": "2026-12-31 12:00:00 (Etc/UTC)", "due_date_timestamp": 1798718400,
		"keys_count": 2, "words_count": 10, "source_language_iso": "en",
		"created_at": "2026-12-10 04:04:58 (Etc/UTC)", "created_at_timestamp": 1796875498,
		"completed_at": nil, "completed_at_timestamp": nil,
		"languages": []any{map[string]any{
			"language_iso": "fi", "status": "in_progress", "progress": 50, "keys": []int{11212, 11241},
			"users": []any{map[string]any{"user_id": 421, "email": "jdoe@mycompany.com", "fullname": "John Doe"}},
		}},
	}
	if completedAt > 0 {
		task["completed_at"] = time.Unix(completedAt, 0).UTC().Format(lokaliseTimeLayout)
		task["completed_at_timestamp"] = completedAt
	}
	return task
}

func TestLokaliseListsOpenAndRecentTasks(t *testing.T) {
	t.Parallel()
	recent := time.Now().Add(-24 * time.Hour).Unix()
	old := time.Now().Add(-60 * 24 * time.Hour).Unix()
	srv := jobTestServer(t, map[string]func(http.ResponseWriter, *http.Request){
		"GET /projects/p.1/tasks": func(w http.ResponseWriter, r *http.Request) {
			switch r.URL.Query().Get("filter_statuses") {
			case "created,queued,in_progress":
				jobTestJSON(t, w, map[string]any{"project_id": "p.1", "tasks": []any{lokaliseTaskFixture(1, "in_progress", 0)}})
			case "completed":
				jobTestJSON(t, w, map[string]any{"project_id": "p.1", "tasks": []any{
					lokaliseTaskFixture(1, "completed", recent),
					lokaliseTaskFixture(2, "completed", recent),
					lokaliseTaskFixture(3, "completed", old),
				}})
			default:
				t.Errorf("filter_statuses = %q", r.URL.Query().Get("filter_statuses"))
			}
		},
	})
	operator, err := NewJobOperator("lokalise", Credentials{BaseURL: srv.URL, HeaderName: "X-Api-Token", HeaderValue: "x"}, srv.Client())
	if err != nil {
		t.Fatal(err)
	}
	tasks, err := operator.ListTasks(t.Context(), "p.1", TaskListOptions{})
	if err != nil {
		t.Fatal(err)
	}
	ids := []string{}
	for _, task := range tasks {
		ids = append(ids, task.ExternalID)
	}
	if !reflect.DeepEqual(ids, []string{"1", "2"}) {
		t.Fatalf("ids = %v", ids)
	}
	task := tasks[0]
	if task.Kind != "review" || MapJobStatus("lokalise", task.Status) != "running" {
		t.Fatalf("kind, status = %q, %q", task.Kind, task.Status)
	}
	if deref(task.DueDate) != "2026-12-31T12:00:00.000Z" || deref(task.CreatedAt) != "2026-12-10T04:04:58.000Z" {
		t.Fatalf("due, created = %q, %q", deref(task.DueDate), deref(task.CreatedAt))
	}
	if !reflect.DeepEqual(task.TargetLocales, []string{"fi"}) || !reflect.DeepEqual(task.AssignedUsers, []string{"John Doe"}) || !reflect.DeepEqual(task.AssigneeIDs, []string{"jdoe@mycompany.com"}) {
		t.Fatalf("locales, users, ids = %v, %v, %v", task.TargetLocales, task.AssignedUsers, task.AssigneeIDs)
	}
	if deref(task.URL) != "https://app.lokalise.com/project/p.1/?task=1" {
		t.Fatalf("url = %q", deref(task.URL))
	}
}

func TestLokaliseTimeWithoutTimestamp(t *testing.T) {
	t.Parallel()
	raw := "2026-12-10 04:04:58 (Etc/UTC)"
	if got := deref(lokaliseTimestamp(nil, &raw)); got != "2026-12-10T04:04:58.000Z" {
		t.Fatalf("timestamp = %q", got)
	}
	empty := ""
	if lokaliseTimestamp(nil, &empty) != nil || lokaliseTimestamp(nil, nil) != nil {
		t.Fatal("an empty date should be nil")
	}
}

func TestLokaliseTaskComments(t *testing.T) {
	t.Parallel()
	srv := jobTestServer(t, map[string]func(http.ResponseWriter, *http.Request){
		"GET /projects/p.1/tasks/1": func(w http.ResponseWriter, _ *http.Request) {
			jobTestJSON(t, w, map[string]any{"project_id": "p.1", "task": lokaliseTaskFixture(1, "in_progress", 0)})
		},
		"GET /projects/p.1/tasks/2": func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(http.StatusNotFound)
			jobTestJSON(t, w, map[string]any{"error": map[string]any{"message": "Not found", "code": 404}})
		},
		"GET /projects/p.1/comments": func(w http.ResponseWriter, _ *http.Request) {
			comment := func(id, key int) map[string]any {
				return map[string]any{
					"comment_id": id, "key_id": key, "comment": " Check this ", "added_by": 420,
					"added_by_email": "commenter@mycompany.com", "added_at": "2026-12-10 04:04:58 (Etc/UTC)", "added_at_timestamp": 1796875498,
				}
			}
			jobTestJSON(t, w, map[string]any{"project_id": "p.1", "comments": []any{comment(1, 11212), comment(2, 999)}})
		},
	})
	client := newLokalise(Credentials{BaseURL: srv.URL, HeaderName: "X-Api-Token", HeaderValue: "x"}, srv.Client())
	comments, err := client.ListTaskComments(t.Context(), "p.1", "1")
	if err != nil {
		t.Fatal(err)
	}
	want := []TaskComment{{ID: "1", UserID: "420", TaskID: "1", Text: "Check this", CreatedAt: "2026-12-10T04:04:58.000Z", UpdatedAt: "2026-12-10T04:04:58.000Z"}}
	if !reflect.DeepEqual(comments, want) {
		t.Fatalf("comments = %#v", comments)
	}
	for _, id := range []string{"2", "not-a-number"} {
		missing, err := client.ListTaskComments(t.Context(), "p.1", id)
		if err != nil || missing != nil {
			t.Fatalf("task %s: comments, err = %v, %v", id, missing, err)
		}
	}
}

func TestLokaliseLocaleReadiness(t *testing.T) {
	t.Parallel()
	key := func(hidden bool, translation string, reviewed, unverified bool) map[string]any {
		return map[string]any{
			"key_id": 1, "is_hidden": hidden, "is_archived": false,
			"translations": []any{map[string]any{"language_iso": "fr", "translation": translation, "is_reviewed": reviewed, "is_unverified": unverified}},
		}
	}
	srv := jobTestServer(t, map[string]func(http.ResponseWriter, *http.Request){
		"GET /projects/p.1/languages": func(w http.ResponseWriter, _ *http.Request) {
			jobTestJSON(t, w, map[string]any{"languages": []any{
				map[string]any{"lang_id": 640, "lang_iso": "en"}, map[string]any{"lang_id": 673, "lang_iso": "fr"},
			}})
		},
		"GET /projects/p.1/keys": func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Query().Get("include_translations") != "1" {
				t.Errorf("include_translations = %q", r.URL.Query().Get("include_translations"))
			}
			jobTestJSON(t, w, map[string]any{"keys": []any{
				key(false, "Bonjour", true, false), key(false, "Salut", true, true), key(false, "Merci", false, false),
				key(false, "", false, false), key(true, "Hidden", true, false),
			}})
		},
	})
	client := newLokalise(Credentials{BaseURL: srv.URL, HeaderName: "X-Api-Token", HeaderValue: "x"}, srv.Client())
	got, err := client.LocaleReadiness(t.Context(), "p.1", "fr")
	if err != nil {
		t.Fatal(err)
	}
	counts := Counts{Total: 4, Translated: 3, Approved: 1}
	want := map[string]LocaleReadiness{"fr": {TranslationProgress: 75, ApprovalProgress: 25, Words: counts, Phrases: counts}}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("readiness = %#v", got)
	}
}

func TestPhraseListsJobsFromPhraseStrings(t *testing.T) {
	t.Parallel()
	job := map[string]any{
		"id": "abcd1234", "name": "Welcome message", "briefing": "This is the welcome message.",
		"due_date": "2026-08-15T18:00:00Z", "state": "in_progress", "ticket_url": "https://example.com/it/1234",
		"created_at": "2026-01-28T09:52:53Z", "updated_at": "2026-01-29T09:52:53Z",
	}
	srv := jobTestServer(t, map[string]func(http.ResponseWriter, *http.Request){
		"GET /projects/p1/jobs": func(w http.ResponseWriter, r *http.Request) {
			switch r.URL.Query().Get("state") {
			case "in_progress":
				jobTestJSON(t, w, []any{job})
			case "completed":
				since, err := time.Parse(time.RFC3339, r.URL.Query().Get("updated_since"))
				if err != nil || time.Since(since) < 29*24*time.Hour {
					t.Errorf("updated_since = %q", r.URL.Query().Get("updated_since"))
				}
				jobTestJSON(t, w, []any{})
			default:
				jobTestJSON(t, w, []any{})
			}
		},
		"GET /projects/p1/jobs/abcd1234": func(w http.ResponseWriter, _ *http.Request) {
			detail := map[string]any{
				"source_locale": map[string]any{"id": "l1", "name": "English", "code": "en-GB"},
				"branch":        map[string]any{"name": "feature"},
				"keys":          []any{map[string]any{"id": "k1", "name": "home.index.headline"}},
			}
			for field, value := range job {
				detail[field] = value
			}
			jobTestJSON(t, w, detail)
		},
		"GET /projects/p1/jobs/gone": func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(http.StatusNotFound)
			jobTestJSON(t, w, map[string]any{"message": "Not Found"})
		},
		"GET /projects/p1/jobs/abcd1234/locales": func(w http.ResponseWriter, _ *http.Request) {
			jobTestJSON(t, w, []any{map[string]any{
				"id": "jl1", "locale": map[string]any{"id": "l2", "name": "German", "code": "de-DE"}, "completed": false,
				"users": []any{map[string]any{"id": "u1", "username": "joe.doe", "name": "Joe Doe", "role": "translator"}},
			}})
		},
	})
	credentials := Credentials{BaseURL: srv.URL, HeaderName: "Authorization", HeaderValue: "token x", AuthMode: "api_token"}
	operator, err := NewJobOperator("phrase", credentials, srv.Client())
	if err != nil {
		t.Fatal(err)
	}
	tasks, err := operator.ListTasks(t.Context(), "p1", TaskListOptions{})
	if err != nil {
		t.Fatal(err)
	}
	if len(tasks) != 1 {
		t.Fatalf("tasks = %#v", tasks)
	}
	task := tasks[0]
	if task.ExternalID != "abcd1234" || MapJobStatus("phrase", task.Status) != "running" || deref(task.DueDate) != "2026-08-15T18:00:00Z" || task.CompletedAt != nil {
		t.Fatalf("task = %#v", task)
	}
	if !reflect.DeepEqual(task.TargetLocales, []string{"de-DE"}) || !reflect.DeepEqual(task.AssignedUsers, []string{"Joe Doe"}) {
		t.Fatalf("locales, users = %v, %v", task.TargetLocales, task.AssignedUsers)
	}
	detail, err := operator.GetTask(t.Context(), "p1", "abcd1234")
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(detail.FileIDs, []string{"feature::k1"}) || deref(detail.SourceLanguageID) != "en-GB" {
		t.Fatalf("detail = %#v", detail)
	}
	if gone, err := operator.GetTask(t.Context(), "p1", "gone"); err != nil || gone != nil {
		t.Fatalf("missing job = %v, %v", gone, err)
	}

	credentials.AuthMode = "oauth"
	if _, err := NewJobOperator("phrase", credentials, srv.Client()); !errors.Is(err, ErrUnsupported) {
		t.Fatalf("Phrase TMS err = %v", err)
	}
}

func TestSmartlingUpdateKeepsTheRestOfTheJob(t *testing.T) {
	t.Parallel()
	job := map[string]any{
		"translationJobUid": "job-1", "jobName": "French launch", "jobStatus": "IN_PROGRESS",
		"description": "Homepage strings", "dueDate": "2026-11-21T11:51:17Z", "referenceNumber": "ref-1",
		"callbackUrl": "https://example.com/hook", "callbackMethod": "GET",
		"customFields": []any{map[string]any{"fieldUid": "f1", "fieldName": "Team", "fieldValue": "Web"}},
	}
	reply := func(w http.ResponseWriter, data any) {
		jobTestJSON(t, w, map[string]any{"response": map[string]any{"code": "SUCCESS", "data": data}})
	}
	var sent map[string]any
	srv := jobTestServer(t, map[string]func(http.ResponseWriter, *http.Request){
		"GET /jobs-api/v3/projects/p1/jobs/job-1": func(w http.ResponseWriter, _ *http.Request) { reply(w, job) },
		"PUT /jobs-api/v3/projects/p1/jobs/job-1": func(w http.ResponseWriter, r *http.Request) {
			if err := json.NewDecoder(r.Body).Decode(&sent); err != nil {
				t.Error(err)
			}
			reply(w, job)
		},
		"GET /projects-api/v2/projects/p1": func(w http.ResponseWriter, _ *http.Request) {
			reply(w, map[string]any{"accountUid": "a1", "projectId": "p1", "projectName": "Marketing"})
		},
	})
	client := newSmartling(Credentials{BaseURL: srv.URL, HeaderName: "Authorization", HeaderValue: "Bearer x", AccountID: "a1"}, srv.Client())
	title := "Renamed"
	if _, err := client.UpdateTask(t.Context(), "p1", "job-1", TaskUpdate{Title: &title}); err != nil {
		t.Fatal(err)
	}
	want := map[string]any{
		"jobName": "Renamed", "description": "Homepage strings", "dueDate": "2026-11-21T11:51:17Z",
		"referenceNumber": "ref-1", "callbackUrl": "https://example.com/hook", "callbackMethod": "GET",
		"customFields": []any{map[string]any{"fieldUid": "f1", "fieldValue": "Web"}},
	}
	if !reflect.DeepEqual(sent, want) {
		t.Fatalf("PUT body = %#v", sent)
	}
}

func TestCrowdinDueDateAndLocaleReadiness(t *testing.T) {
	t.Parallel()
	var patches []map[string]any
	srv := jobTestServer(t, map[string]func(http.ResponseWriter, *http.Request){
		"PATCH /projects/7/tasks/10": func(w http.ResponseWriter, r *http.Request) {
			if err := json.NewDecoder(r.Body).Decode(&patches); err != nil {
				t.Error(err)
			}
			jobTestJSON(t, w, map[string]any{"data": map[string]any{"id": 10, "projectId": 7, "status": "todo", "deadline": "2026-12-01T00:00:00+00:00"}})
		},
		"GET /projects/7/languages/progress": func(w http.ResponseWriter, r *http.Request) {
			if !strings.Contains(r.URL.RawQuery, "languageIds=fr") {
				t.Errorf("query = %q", r.URL.RawQuery)
			}
			counts := map[string]any{"total": 10, "translated": 5, "approved": 2}
			jobTestJSON(t, w, map[string]any{"data": []any{map[string]any{"data": map[string]any{
				"languageId": "fr", "words": counts, "phrases": counts, "translationProgress": 50, "approvalProgress": 20,
			}}}})
		},
	})
	client := newCrowdin(Credentials{BaseURL: srv.URL, HeaderName: "Authorization", HeaderValue: "Bearer x"}, srv.Client())
	due := "2026-12-01T00:00:00Z"
	if _, err := client.UpdateTask(t.Context(), "7", "10", TaskUpdate{DueDate: &due}); err != nil {
		t.Fatal(err)
	}
	if want := []map[string]any{{"op": "replace", "path": "/deadline", "value": due}}; !reflect.DeepEqual(patches, want) {
		t.Fatalf("patches = %#v", patches)
	}
	readiness, err := client.LocaleReadiness(t.Context(), "7", "fr")
	if err != nil {
		t.Fatal(err)
	}
	counts := Counts{Total: 10, Translated: 5, Approved: 2}
	if want := map[string]LocaleReadiness{"fr": {TranslationProgress: 50, ApprovalProgress: 20, Words: counts, Phrases: counts}}; !reflect.DeepEqual(readiness, want) {
		t.Fatalf("readiness = %#v", readiness)
	}
}
