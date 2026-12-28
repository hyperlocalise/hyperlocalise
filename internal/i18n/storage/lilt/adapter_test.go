package lilt

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage"
)

const testToken = "secret-token"

// fakeLILT answers as LILT documents its API, with one French and one German project.
type fakeLILT struct {
	t         *testing.T
	projects  []Project
	files     map[int64][]unit
	updates   map[int64]string
	noIDs     bool
	failure   string
	importing int64
}

func newFakeLILT(t *testing.T) (*fakeLILT, *Adapter) {
	t.Helper()
	fake := &fakeLILT{
		t: t,
		projects: []Project{
			{ID: 1, SourceLanguageTag: "en-US", TargetLanguageTag: "fr-FR"},
			{ID: 2, SourceLanguageTag: "en-US", TargetLanguageTag: "de-DE"},
		},
		files:   map[int64][]unit{},
		updates: map[int64]string{},
	}
	server := httptest.NewServer(fake)
	t.Cleanup(server.Close)
	t.Setenv("LILT_API_TOKEN", testToken)
	cfg, err := ParseConfig(json.RawMessage(`{"projectIDs":["1","2"],"pollIntervalMs":1,"maxPolls":3}`))
	if err != nil {
		t.Fatalf("parse config: %v", err)
	}
	client, err := NewHTTPClient(cfg)
	if err != nil {
		t.Fatalf("new client: %v", err)
	}
	client.baseURL = server.URL
	adapter, err := NewWithClient(cfg, client)
	if err != nil {
		t.Fatalf("new adapter: %v", err)
	}
	return fake, adapter
}

func (f *fakeLILT) add(project int, name string, units ...unit) int64 {
	id := int64(100 + len(f.files))
	f.files[id] = units
	f.projects[project].Documents = append(f.projects[project].Documents, Document{ID: id, Name: name, ImportSucceeded: true})
	return id
}

func (f *fakeLILT) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if user, password, ok := r.BasicAuth(); !ok || user != testToken || password != testToken {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}
	body, _ := io.ReadAll(r.Body)
	switch r.Method + " " + r.URL.Path {
	case "GET /projects":
		projects := []Project{}
		for _, project := range f.projects {
			if !strings.Contains(","+r.URL.Query().Get("id")+",", fmt.Sprintf(",%d,", project.ID)) {
				continue
			}
			project.Documents = append([]Document(nil), project.Documents...)
			for i := range project.Documents {
				document := &project.Documents[i]
				if document.ID == f.importing {
					document.ImportInProgress, document.ImportSucceeded = true, false
					f.importing = 0
				} else if f.failure != "" {
					document.ImportSucceeded, document.ImportErrorMessage = false, f.failure
				}
			}
			projects = append(projects, project)
		}
		_ = json.NewEncoder(w).Encode(projects)
	case "POST /documents/files":
		var settings struct {
			Name       string `json:"name"`
			ProjectID  int64  `json:"project_id"`
			AutoAccept *bool  `json:"auto_accept"`
		}
		if err := json.Unmarshal([]byte(r.Header.Get("LILT-API")), &settings); err != nil {
			f.t.Errorf("LILT-API header: %v", err)
		}
		if settings.AutoAccept == nil || *settings.AutoAccept {
			f.t.Error("pushed texts must not be accepted at once")
		}
		units, err := parseXLIFF(body)
		if err != nil {
			f.t.Errorf("uploaded XLIFF: %v", err)
		}
		f.importing = f.add(int(settings.ProjectID-1), settings.Name, units...)
		_ = json.NewEncoder(w).Encode(Document{ID: f.importing, ImportInProgress: true})
	case "GET /documents/files":
		var id int64
		_, _ = fmt.Sscan(r.URL.Query().Get("id"), &id)
		withIDs := r.URL.Query().Get("include_segment_ids") == "true"
		if withIDs && f.noIDs {
			http.Error(w, `{"message":"PII redaction is enabled"}`, http.StatusBadRequest)
			return
		}
		data := string(writeXLIFF("file", "en-US", "fr-FR", f.files[id]))
		if withIDs {
			for i := range f.files[id] {
				data = strings.Replace(data, "<target state", fmt.Sprintf(`<target xmlns:lilt="lilt:xliff-extensions" lilt:segmentId="%d" state`, id*10+int64(i)), 1)
			}
		}
		_, _ = io.WriteString(w, data)
	case "PUT /segments":
		var update struct {
			ID     int64  `json:"id"`
			Target string `json:"target"`
		}
		_ = json.Unmarshal(body, &update)
		f.updates[update.ID] = update.Target
		_, _ = io.WriteString(w, `{}`)
	default:
		f.t.Errorf("unexpected call %s %s", r.Method, r.URL)
		http.NotFound(w, r)
	}
}

func french(key, source, value string) storage.Entry {
	return storage.Entry{Key: key, Locale: "fr", Source: source, Value: value}
}

func valuesOf(entries []storage.Entry) map[string]string {
	values := map[string]string{}
	for _, entry := range entries {
		values[entry.Locale+"/"+entry.Key] = entry.Value
	}
	return values
}

func TestParseConfig(t *testing.T) {
	tests := []struct {
		name, token, config, err string
	}{
		{name: "one project", token: testToken, config: `{"projectID":"1"}`},
		{name: "several projects", token: testToken, config: `{"projectIDs":["1","2"]}`},
		{name: "no token", config: `{"projectID":"1"}`, err: "API token"},
		{name: "no project", token: testToken, config: `{}`, err: "projectID or projectIDs"},
		{name: "not a number", token: testToken, config: `{"projectID":"shop"}`, err: "not a number"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Setenv("LILT_API_TOKEN", tt.token)
			_, err := ParseConfig(json.RawMessage(tt.config))
			if tt.err == "" && err != nil || tt.err != "" && (err == nil || !strings.Contains(err.Error(), tt.err)) {
				t.Fatalf("error = %v, want %q", err, tt.err)
			}
		})
	}
}

func TestPushThenPullKeepsTexts(t *testing.T) {
	fake, adapter := newFakeLILT(t)
	ctx := context.Background()
	entries := []storage.Entry{
		french("title", "Your cart", "Votre panier"),
		french("html", "<b>Pay</b> & go", " <b>Payer</b> & \"partir\"\n{count} "),
		french("same", "OK", "OK"),
		{Key: "title", Locale: "de-DE", Source: "Your cart", Value: "Warenkorb"},
	}
	result, err := adapter.Push(ctx, storage.PushRequest{Entries: entries})
	if err != nil {
		t.Fatalf("push: %v", err)
	}
	if len(result.Applied) != 4 || len(fake.files) != 2 {
		t.Fatalf("applied %v in %d files", result.Applied, len(fake.files))
	}
	pulled, err := adapter.Pull(ctx, storage.PullRequest{Locales: []string{"fr", "de-DE"}})
	if err != nil {
		t.Fatalf("pull: %v", err)
	}
	if got, want := valuesOf(pulled.Snapshot.Entries), valuesOf(entries); !reflect.DeepEqual(got, want) {
		t.Fatalf("pulled %q, want %q", got, want)
	}
}

func TestPushChangesKnownSegmentsAndUploadsTheRest(t *testing.T) {
	fake, adapter := newFakeLILT(t)
	id := fake.add(0, documentPrefix+"old.xliff",
		unit{Key: "title", Source: "Your cart", Target: "Panier"},
		unit{Key: "pay", Source: "Pay", Target: "Payer"},
	)
	result, err := adapter.Push(context.Background(), storage.PushRequest{Entries: []storage.Entry{
		french("title", "Your cart", "Votre panier"),
		french("pay", "Pay now", "Payer maintenant"),
		french("help", "Help", "Aide"),
		french("gone", "", "Perdu"),
		french("", "Empty", "Vide"),
	}})
	if err != nil {
		t.Fatalf("push: %v", err)
	}
	if want := map[int64]string{id * 10: "Votre panier"}; !reflect.DeepEqual(fake.updates, want) {
		t.Fatalf("updates = %v, want %v", fake.updates, want)
	}
	if uploaded := fake.files[id+1]; len(uploaded) != 2 || uploaded[0].Key != "help" || uploaded[1].Key != "pay" {
		t.Fatalf("uploaded %+v", uploaded)
	}
	if len(result.Applied) != 3 || len(result.Skipped) != 2 || len(result.Warnings) != 1 {
		t.Fatalf("result = %+v", result)
	}
}

func TestPushUploadsWhenLILTGivesNoSegmentIDs(t *testing.T) {
	fake, adapter := newFakeLILT(t)
	fake.add(0, documentPrefix+"old.xliff", unit{Key: "title", Source: "Your cart", Target: "Panier"})
	fake.noIDs = true
	if _, err := adapter.Push(context.Background(), storage.PushRequest{Entries: []storage.Entry{french("title", "Your cart", "Votre panier")}}); err != nil {
		t.Fatalf("push: %v", err)
	}
	if len(fake.files) != 2 || len(fake.updates) != 0 {
		t.Fatalf("files = %v, updates = %v", fake.files, fake.updates)
	}
}

func TestPushReportsAFailedImport(t *testing.T) {
	fake, adapter := newFakeLILT(t)
	fake.failure = "no translatable text"
	result, err := adapter.Push(context.Background(), storage.PushRequest{Entries: []storage.Entry{french("title", "Your cart", "Panier")}})
	if err == nil || !strings.Contains(err.Error(), fake.failure) || len(result.Applied) != 0 {
		t.Fatalf("result = %+v, error = %v", result, err)
	}
}

func TestPullTakesTheNewestTextOfOwnDocuments(t *testing.T) {
	fake, adapter := newFakeLILT(t)
	fake.add(0, documentPrefix+"1.xliff", unit{Key: "title", Source: "Cart", Target: "Caddie"}, unit{Key: "help", Source: "Help"})
	fake.add(0, "brochure.xliff", unit{Key: "title", Source: "Brochure", Target: "Dépliant"})
	fake.add(0, documentPrefix+"2.xliff", unit{Key: "title", Source: "Your cart", Target: "Panier"})
	pulled, err := adapter.Pull(context.Background(), storage.PullRequest{Locales: []string{"fr"}})
	if err != nil {
		t.Fatalf("pull: %v", err)
	}
	if got, want := valuesOf(pulled.Snapshot.Entries), map[string]string{"fr/title": "Panier"}; !reflect.DeepEqual(got, want) {
		t.Fatalf("pulled %v, want %v", got, want)
	}
}

func TestPullErrors(t *testing.T) {
	fake, adapter := newFakeLILT(t)
	ctx := context.Background()
	if _, err := adapter.Pull(ctx, storage.PullRequest{Locales: []string{"ja"}}); err == nil || !strings.Contains(err.Error(), "translates to ja") {
		t.Fatalf("missing project: %v", err)
	}
	fake.projects[0].Documents = []Document{{ID: 1, Name: documentPrefix + "1.xliff", IsPretranslating: true}}
	if _, err := adapter.Pull(ctx, storage.PullRequest{Locales: []string{"fr"}}); err == nil || !strings.Contains(err.Error(), "still working") {
		t.Fatalf("busy document: %v", err)
	}
	adapter.client.(*HTTPClient).token = "other"
	if _, err := adapter.Pull(ctx, storage.PullRequest{Locales: []string{"fr"}}); err == nil || !strings.Contains(err.Error(), "status 401") {
		t.Fatalf("wrong token: %v", err)
	}
}

func TestProjectFor(t *testing.T) {
	projects := []Project{
		{ID: 1, TargetLanguageTag: "fr-FR"},
		{ID: 2, TargetLanguage: "de"},
		{ID: 3, TargetLanguageTag: "pt-BR"},
		{ID: 4, TargetLanguageTag: "pt-PT"},
	}
	for locale, want := range map[string]int64{"fr": 1, "fr_FR": 1, "de-AT": 2, "pt-PT": 4, "fr-CA": 0, "pt": 0} {
		project, err := projectFor(projects, locale)
		if project.ID != want || (err == nil) != (want != 0) {
			t.Errorf("%s: project %d, error %v, want %d", locale, project.ID, err, want)
		}
	}
}

func TestParseXLIFFJoinsSentencesAndIgnoresSuggestions(t *testing.T) {
	units, err := parseXLIFF([]byte(`<xliff xmlns:lilt="lilt:xliff-extensions"><file><body>
<trans-unit id="a"><source>One. Two.</source><seg-source><mrk mtype="seg">One.</mrk></seg-source>
<target><mrk mtype="seg" lilt:segmentId="1">Un. </mrk><mrk mtype="seg" lilt:segmentId="2">Deux.</mrk></target>
<alt-trans><source>One</source><target>Autre</target></alt-trans></trans-unit>
<trans-unit id="b"><source>New</source><target state="new">New</target></trans-unit>
</body></file></xliff>`))
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	want := []unit{
		{Key: "a", Source: "One. Two.", Target: "Un. Deux.", SegmentIDs: []int64{1, 2}},
		{Key: "b", Source: "New"},
	}
	if !reflect.DeepEqual(units, want) {
		t.Fatalf("units = %+v", units)
	}
}
