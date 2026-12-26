package tmscatalog

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strconv"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

// recordedRequest is a write the mock TMS received.
type recordedRequest struct {
	route string
	body  string
}

type stringsRoutes map[string]any

// stringsTestEditor answers "METHOD /path?query" routes (or "METHOD /path" for
// any query) with their JSON, and an int with that status. It records writes.
func stringsTestEditor(t *testing.T, kind string, routes stringsRoutes) (StringEditor, *[]recordedRequest) {
	t.Helper()
	writes := &[]recordedRequest{}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		route := r.Method + " " + r.URL.Path
		if r.Method != http.MethodGet {
			var body json.RawMessage
			_ = json.NewDecoder(r.Body).Decode(&body)
			*writes = append(*writes, recordedRequest{route, string(body)})
		}
		answer, ok := routes[route+"?"+r.URL.RawQuery]
		if !ok {
			answer, ok = routes[route]
		}
		if status, isStatus := answer.(int); isStatus {
			w.WriteHeader(status)
			_, _ = w.Write([]byte(`{}`))
			return
		}
		if !ok {
			t.Errorf("unexpected request %s %s", r.Method, r.URL)
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(answer.(string)))
	}))
	t.Cleanup(srv.Close)
	editor, err := NewStringEditor(kind, Credentials{BaseURL: srv.URL, HeaderName: "Authorization", HeaderValue: "x"}, srv.Client())
	if err != nil {
		t.Fatal(err)
	}
	return editor, writes
}

func requireWrites(t *testing.T, got []recordedRequest, want ...recordedRequest) {
	t.Helper()
	if len(got) != len(want) {
		t.Fatalf("writes = %+v", got)
	}
	for i := range want {
		var gotBody, wantBody any
		_ = json.Unmarshal([]byte(got[i].body), &gotBody)
		_ = json.Unmarshal([]byte(want[i].body), &wantBody)
		if got[i].route != want[i].route || !reflect.DeepEqual(gotBody, wantBody) {
			t.Errorf("write %d = %+v, want %+v", i, got[i], want[i])
		}
	}
}

func requireInputError(t *testing.T, err error, code string) {
	t.Helper()
	var invalid *StringInputError
	if !errors.As(err, &invalid) || invalid.Code != code {
		t.Fatalf("err = %v, want %s", err, code)
	}
}

func requireTranslation(t *testing.T, got *StringTranslation, err error, text, id string, approved bool) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
	if got == nil || got.Text != text || deref(got.ExternalID) != id || got.Approved != approved {
		t.Fatalf("translation = %+v", got)
	}
}

const (
	crowdinTranslationsRoute = "GET /projects/1/languages/fr/translations"
	crowdinApprovalsRoute    = "GET /projects/1/approvals"
	crowdinTranslationsPatch = "PATCH /projects/1/translations"
	crowdinEmptyList         = `{"data":[]}`
	crowdinTwoTranslations   = `{"data":[
		{"data":{"stringId":5,"contentType":"text/plain","translationId":10,"text":"Bonjour","createdAt":"2026-12-01T10:00:00+00:00"}},
		{"data":{"stringId":5,"contentType":"text/plain","translationId":11,"text":"Salut","createdAt":"2026-12-02T10:00:00+00:00"}}]}`
	crowdinFirstApproved = `{"data":[{"data":{"id":90,"translationId":10,"stringId":5,"languageId":"fr"}}]}`
)

var crowdinRef = StringRef{ProjectID: "1", StringID: "5", Locale: "fr", ResourceID: "7", ResourceType: "file"}

func TestCrowdinStringTranslationPrefersApprovedThenNewest(t *testing.T) {
	t.Parallel()
	editor, _ := stringsTestEditor(t, "crowdin", stringsRoutes{crowdinTranslationsRoute: crowdinTwoTranslations, crowdinApprovalsRoute: crowdinFirstApproved})
	got, err := editor.StringTranslation(t.Context(), crowdinRef)
	requireTranslation(t, got, err, "Bonjour", "10", true)

	editor, _ = stringsTestEditor(t, "crowdin", stringsRoutes{crowdinTranslationsRoute: crowdinTwoTranslations, crowdinApprovalsRoute: crowdinEmptyList})
	got, err = editor.StringTranslation(t.Context(), crowdinRef)
	requireTranslation(t, got, err, "Salut", "11", false)

	editor, _ = stringsTestEditor(t, "crowdin", stringsRoutes{crowdinTranslationsRoute: crowdinEmptyList, crowdinApprovalsRoute: crowdinEmptyList})
	if got, err := editor.StringTranslation(t.Context(), crowdinRef); got != nil || err != nil {
		t.Fatalf("translation, err = %+v, %v", got, err)
	}
	_, err = editor.StringTranslation(t.Context(), StringRef{ProjectID: "1", StringID: "x", Locale: "fr"})
	requireInputError(t, err, "invalid_crowdin_project_or_string_id")
}

func TestCrowdinSaveStringTranslation(t *testing.T) {
	t.Parallel()
	for name, test := range map[string]struct {
		text                    string
		translations, approvals string
		routes                  stringsRoutes
		savedID                 string
		writes                  []recordedRequest
	}{
		"adds the first": {
			text: "Coucou", translations: crowdinEmptyList, approvals: crowdinEmptyList, savedID: "12",
			routes: stringsRoutes{"POST /projects/1/translations": `{"data":{"id":12,"text":"Coucou"}}`},
			writes: []recordedRequest{{"POST /projects/1/translations", `{"stringId":5,"languageId":"fr","text":"Coucou"}`}},
		},
		"edits an unapproved one": {
			text: "Coucou", translations: crowdinTwoTranslations, approvals: crowdinEmptyList, savedID: "11",
			routes: stringsRoutes{crowdinTranslationsPatch: `{"data":[{"data":{"id":11,"text":"Coucou"}}]}`},
			writes: []recordedRequest{{crowdinTranslationsPatch, `[{"op":"replace","path":"/11","value":{"text":"Coucou"}}]`}},
		},
		"replaces an approved one": {
			text: "Coucou", translations: crowdinTwoTranslations, approvals: crowdinFirstApproved, savedID: "12",
			routes: stringsRoutes{crowdinTranslationsPatch: `{"data":[{"data":{"id":10,"text":"Bonjour"}},{"data":{"id":12,"text":"Coucou"}}]}`},
			writes: []recordedRequest{{crowdinTranslationsPatch, `[{"op":"remove","path":"/10"},{"op":"add","path":"/-","value":{"stringId":5,"languageId":"fr","text":"Coucou"}}]`}},
		},
		"empty text removes it": {
			text: " ", translations: crowdinTwoTranslations, approvals: crowdinFirstApproved,
			routes: stringsRoutes{"DELETE /projects/1/approvals/90": http.StatusNoContent, "DELETE /projects/1/translations/10": http.StatusNoContent},
			writes: []recordedRequest{{"DELETE /projects/1/approvals/90", ""}, {"DELETE /projects/1/translations/10", ""}},
		},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			test.routes[crowdinTranslationsRoute], test.routes[crowdinApprovalsRoute] = test.translations, test.approvals
			editor, writes := stringsTestEditor(t, "crowdin", test.routes)
			got, err := editor.SaveStringTranslation(t.Context(), crowdinRef, test.text)
			requireTranslation(t, got, err, strings.TrimSpace(test.text), test.savedID, false)
			requireWrites(t, *writes, test.writes...)
		})
	}

	editor, _ := stringsTestEditor(t, "crowdin", stringsRoutes{
		crowdinTranslationsRoute: crowdinEmptyList, crowdinApprovalsRoute: crowdinEmptyList, "POST /projects/1/translations": http.StatusForbidden,
	})
	_, err := editor.SaveStringTranslation(t.Context(), crowdinRef, "Coucou")
	requireInputError(t, err, "crowdin_translation_update_rejected")

	// The removed translation alone doesn't show that the new one was saved.
	editor, _ = stringsTestEditor(t, "crowdin", stringsRoutes{
		crowdinTranslationsRoute: crowdinTwoTranslations, crowdinApprovalsRoute: crowdinFirstApproved,
		crowdinTranslationsPatch: `{"data":[{"data":{"id":10,"text":"Bonjour"}}]}`,
	})
	if got, err := editor.SaveStringTranslation(t.Context(), crowdinRef, "Coucou"); !providerStatus(err, http.StatusBadGateway) {
		t.Fatalf("saved, err = %+v, %v", got, err)
	}
}

func TestCrowdinStringComments(t *testing.T) {
	t.Parallel()
	const issue = `{"data":{"id":3,"text":"Wrong","languageId":"fr","type":"issue","issueType":"translation_mistake","issueStatus":"%s","createdAt":"2026-12-03T10:00:00+00:00","user":{"username":"ann","fullName":"Ann B"}}}`
	open, resolved := strings.Replace(issue, "%s", "unresolved", 1), strings.Replace(issue, "%s", "resolved", 1)
	editor, writes := stringsTestEditor(t, "crowdin", stringsRoutes{
		"GET /projects/1/comments": `{"data":[
			{"data":{"id":1,"text":"Old","languageId":"fr","type":"comment","createdAt":"2026-12-01T10:00:00+00:00","user":{"username":"bo"}}},
			{"data":{"id":2,"text":"German","languageId":"de","type":"comment","createdAt":"2026-12-02T10:00:00+00:00"}},
			` + open + `,` + resolved + `]}`,
		"POST /projects/1/comments":    open,
		"PATCH /projects/1/comments/3": resolved,
	})
	comments, err := editor.StringComments(t.Context(), crowdinRef)
	if err != nil || len(comments) != 2 || comments[0].ID != "3" || comments[1].ID != "1" {
		t.Fatalf("comments, err = %+v, %v", comments, err)
	}
	if deref(comments[0].Author) != "Ann B" || deref(comments[1].Author) != "bo" || deref(comments[0].Status) != "unresolved" {
		t.Fatalf("comments = %+v", comments)
	}
	if _, err := editor.AddStringComment(t.Context(), crowdinRef, NewStringComment{Text: "Wrong", Issue: true, IssueType: "translation_mistake"}); err != nil {
		t.Fatal(err)
	}
	done, err := editor.ResolveStringComment(t.Context(), "1", "3")
	if err != nil || deref(done.Status) != "resolved" {
		t.Fatalf("resolved, err = %+v, %v", done, err)
	}
	requireWrites(t, *writes,
		recordedRequest{"POST /projects/1/comments", `{"text":"Wrong","stringId":5,"targetLanguageId":"fr","type":"issue","issueType":"translation_mistake"}`},
		recordedRequest{"PATCH /projects/1/comments/3", `[{"op":"replace","path":"/issueStatus","value":"resolved"}]`},
	)
}

func TestCrowdinSetStringsHidden(t *testing.T) {
	t.Parallel()
	editor, writes := stringsTestEditor(t, "crowdin", stringsRoutes{"PATCH /projects/1/strings": crowdinEmptyList})
	updated, err := editor.SetStringsHidden(t.Context(), "1", []string{"5", "6", "5"}, true)
	if err != nil || updated != 2 {
		t.Fatalf("updated, err = %d, %v", updated, err)
	}
	requireWrites(t, *writes, recordedRequest{"PATCH /projects/1/strings", `[{"op":"replace","path":"/5/isHidden","value":true},{"op":"replace","path":"/6/isHidden","value":true}]`})

	editor, _ = stringsTestEditor(t, "crowdin", stringsRoutes{"PATCH /projects/1/strings": http.StatusForbidden})
	_, err = editor.SetStringsHidden(t.Context(), "1", []string{"5"}, true)
	requireInputError(t, err, "crowdin_hidden_strings_forbidden")
}

func TestLokaliseStrings(t *testing.T) {
	t.Parallel()
	ref := StringRef{ProjectID: "p.1", StringID: "331223", Locale: "PT_br", ResourceType: "file"}
	routes := stringsRoutes{
		"GET /projects/p.1/languages": `{"languages":[{"lang_id":640,"lang_iso":"pt_BR","lang_name":"Portuguese"}]}`,
		"GET /projects/p.1/keys": `{"keys":[{"key_id":331223,"translations":[
			{"translation_id":1,"language_iso":"en","translation":"Hi","is_reviewed":true,"is_unverified":false},
			{"translation_id":2,"language_iso":"pt_BR","translation":"Oi","is_reviewed":true,"is_unverified":false}]}]}`,
		"PUT /projects/p.1/keys":                  `{"keys":[],"errors":[]}`,
		"GET /projects/p.1/keys/331223/comments":  `{"comments":[{"comment_id":44,"key_id":331223,"comment":"Check","added_by":420,"added_by_email":"a@b.co","added_at":"2026-12-10 04:04:58 (Etc/UTC)"}]}`,
		"POST /projects/p.1/keys/331223/comments": `{"comments":[{"comment_id":45,"key_id":331223,"comment":"New","added_by_email":"a@b.co"}]}`,
	}
	editor, writes := stringsTestEditor(t, "lokalise", routes)
	got, err := editor.StringTranslation(t.Context(), ref)
	requireTranslation(t, got, err, "Oi", "2", true)
	got, err = editor.SaveStringTranslation(t.Context(), ref, "Oi")
	requireTranslation(t, got, err, "Oi", "2", true)
	comments, err := editor.StringComments(t.Context(), ref)
	if err != nil || len(comments) != 1 || comments[0].ID != "44" || deref(comments[0].Author) != "a@b.co" {
		t.Fatalf("comments, err = %+v, %v", comments, err)
	}
	if created, err := editor.AddStringComment(t.Context(), ref, NewStringComment{Text: "New"}); err != nil || created.ID != "45" {
		t.Fatalf("created, err = %+v, %v", created, err)
	}
	requireWrites(t, *writes,
		recordedRequest{"PUT /projects/p.1/keys", `{"keys":[{"key_id":331223,"translations":[{"language_iso":"pt_BR","translation":"Oi","is_unverified":false,"is_reviewed":true}]}]}`},
		recordedRequest{"POST /projects/p.1/keys/331223/comments", `{"comments":[{"comment":"New"}]}`},
	)
	if _, err := editor.AddStringComment(t.Context(), ref, NewStringComment{Text: "New", Issue: true}); !errors.Is(err, ErrUnsupported) {
		t.Fatalf("issue err = %v", err)
	}
	ref.Locale = "de"
	_, err = editor.StringTranslation(t.Context(), ref)
	requireInputError(t, err, "lokalise_target_locale_not_found")

	ref.Locale = "pt_BR"
	routes["GET /projects/p.1/keys"] = `{"keys":[{"key_id":331223,"translations":[{"translation_id":2,"language_iso":"pt_BR","translation":{"one": "Dia", "other": "Dias"}}]}]}`
	got, err = editor.StringTranslation(t.Context(), ref)
	requireTranslation(t, got, err, `{"one":"Dia","other":"Dias"}`, "2", false)
	routes["PUT /projects/p.1/keys"] = `{"keys":[],"errors":[{"message":"Key is archived","code":400,"key":{"key_id":331223}}]}`
	_, err = editor.SaveStringTranslation(t.Context(), ref, "Oi")
	requireInputError(t, err, "lokalise_translation_not_saved")
}

func TestLokaliseSavesPluralForms(t *testing.T) {
	t.Parallel()
	const forms = `{"one":"%d jour","other":"%d jours"}`
	ref := StringRef{ProjectID: "p", StringID: "7", Locale: "fr", ResourceType: "file"}
	for name, test := range map[string]struct {
		plural, text, sent string
	}{
		"plural key":     {"true", forms, forms},
		"plain key":      {"false", forms, strconv.Quote(forms)},
		"no plural form": {"true", `{"title":"Jour"}`, strconv.Quote(`{"title":"Jour"}`)},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			editor, writes := stringsTestEditor(t, "lokalise", stringsRoutes{
				"GET /projects/p/languages": `{"languages":[{"lang_id":1,"lang_iso":"fr"}]}`,
				"GET /projects/p/keys":      `{"keys":[{"key_id":7,"is_plural":` + test.plural + `,"translations":[]}]}`,
				"PUT /projects/p/keys":      `{"keys":[{"key_id":7}],"errors":[]}`,
			})
			_, err := editor.SaveStringTranslation(t.Context(), ref, test.text)
			require.NoError(t, err)
			requireWrites(t, *writes, recordedRequest{"PUT /projects/p/keys", `{"keys":[{"key_id":7,"translations":[{"language_iso":"fr","translation":` + test.sent + `,"is_unverified":false,"is_reviewed":true}]}]}`})
		})
	}
}

func TestPhraseStrings(t *testing.T) {
	t.Parallel()
	const keyPath = "/projects/p1/keys/k1"
	const german = `{"id":"t2","unverified":%s,"excluded":false,"content":"Hallo","state":"translated","locale":{"id":"l2","name":"german","code":"de-DE"}}`
	ref := StringRef{ProjectID: "p1", StringID: "k1", Locale: "de_DE", ResourceID: "feature/a::k1", ResourceType: "key"}
	routes := stringsRoutes{
		"GET /projects/p1/locales":           `[{"id":"l1","name":"english","code":"en"},{"id":"l2","name":"german","code":"de-DE"}]`,
		"GET " + keyPath + "/translations":   `[` + strings.Replace(german, "%s", "false", 1) + `]`,
		"PATCH /projects/p1/translations/t2": strings.Replace(german, "%s", "false", 1),
		"POST /projects/p1/translations":     strings.Replace(german, "%s", "false", 1),
		"GET " + keyPath + "/comments":       `[{"id":"c1","message":"Check","created_at":"2026-12-01T10:00:00Z","user":{"id":"u","username":"ann","name":"Ann"},"locales":[{"id":"l2","name":"german","code":"de-DE"}]}]`,
		"POST " + keyPath + "/comments":      `{"id":"c2","message":"New","created_at":"2026-12-01T10:00:00Z"}`,
	}
	editor, writes := stringsTestEditor(t, "phrase", routes)
	got, err := editor.StringTranslation(t.Context(), ref)
	requireTranslation(t, got, err, "Hallo", "t2", true)
	got, err = editor.SaveStringTranslation(t.Context(), ref, "Hallo")
	requireTranslation(t, got, err, "Hallo", "t2", true)

	routes["GET "+keyPath+"/translations"] = `[` + strings.Replace(german, "%s", "true", 1) + `]`
	got, err = editor.StringTranslation(t.Context(), ref)
	requireTranslation(t, got, err, "Hallo", "t2", false)
	_, err = editor.SaveStringTranslation(t.Context(), ref, "Hallo")
	if err != nil {
		t.Fatal(err)
	}

	routes["GET "+keyPath+"/translations"] = `[{"id":"t1","content":"Hello","locale_name":"english"},{"id":"t2","content":"Hallo","state":"translated","locale_name":"german"}]`
	got, err = editor.StringTranslation(t.Context(), ref)
	requireTranslation(t, got, err, "Hallo", "t2", true)

	routes["GET "+keyPath+"/translations"] = `[]`
	if got, err := editor.StringTranslation(t.Context(), ref); got != nil || err != nil {
		t.Fatalf("translation, err = %+v, %v", got, err)
	}
	_, err = editor.SaveStringTranslation(t.Context(), ref, "Hallo")
	if err != nil {
		t.Fatal(err)
	}

	comments, err := editor.StringComments(t.Context(), ref)
	if err != nil || len(comments) != 1 || comments[0].Text != "Check" || deref(comments[0].Author) != "Ann" {
		t.Fatalf("comments, err = %+v, %v", comments, err)
	}
	if created, err := editor.AddStringComment(t.Context(), ref, NewStringComment{Text: "New"}); err != nil || created.ID != "c2" || deref(created.Locale) != "de_DE" {
		t.Fatalf("created, err = %+v, %v", created, err)
	}
	requireWrites(t, *writes,
		recordedRequest{"PATCH /projects/p1/translations/t2", `{"content":"Hallo","branch":"feature/a"}`},
		recordedRequest{"PATCH /projects/p1/translations/t2", `{"content":"Hallo","branch":"feature/a","unverified":false}`},
		recordedRequest{"POST /projects/p1/translations", `{"content":"Hallo","branch":"feature/a","key_id":"k1","locale_id":"l2"}`},
		recordedRequest{"POST " + keyPath + "/comments", `{"message":"New","branch":"feature/a","locale_ids":["l2"]}`},
	)
	if _, err := editor.ResolveStringComment(t.Context(), "p1", "c1"); !errors.Is(err, ErrUnsupported) {
		t.Fatalf("resolve err = %v", err)
	}
	ref.Locale = "fr"
	_, err = editor.StringTranslation(t.Context(), ref)
	requireInputError(t, err, "phrase_target_locale_not_found")
}

func TestPhraseBranch(t *testing.T) {
	t.Parallel()
	for want, ref := range map[string]StringRef{
		"feature/a": {ResourceID: "feature/a::k1"},
		"release b": {SourcePath: "branches/release%20b/keys/k1"},
		"":          {ResourceID: "k1", SourcePath: "keys/k1"},
	} {
		if got := phraseBranch(ref); got != want {
			t.Errorf("phraseBranch(%+v) = %q, want %q", ref, got, want)
		}
	}
}

func TestSmartlingStringTranslation(t *testing.T) {
	t.Parallel()
	const path = "GET /strings-api/v2/projects/p1/translations?"
	const scope = "fileUri=app.json&hashcodes=h1&limit=500&offset=0&retrievalType="
	answer := func(text string) string {
		return `{"response":{"code":"SUCCESS","data":{"totalCount":1,"items":[{"hashcode":"h1","stringText":"Hello","targetLocaleId":"fr-FR","workflowStepUid":"w","translations":[{"translation":"` + text + `","modifiedDate":"2026-12-01T10:00:00Z"}]}]}}}`
	}
	for name, ref := range map[string]StringRef{
		"file":                 {ResourceID: "app.json", ResourceType: "file"},
		"key":                  {ResourceID: "app.json::h1", ResourceType: "key"},
		"key without its type": {ResourceID: "app.json::h1", ResourceType: "file"},
		"path":                 {SourcePath: "app.json/keys/h1", ResourceType: "key"},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			ref.ProjectID, ref.StringID, ref.Locale = "p1", "h1", "fr-FR"
			routes := stringsRoutes{
				path + scope + "pending&targetLocaleId=fr-FR":   answer("Salut"),
				path + scope + "published&targetLocaleId=fr-FR": answer("Bonjour"),
			}
			editor, _ := stringsTestEditor(t, "smartling", routes)
			got, err := editor.StringTranslation(t.Context(), ref)
			requireTranslation(t, got, err, "Salut", "h1", false)
			routes[path+scope+"published&targetLocaleId=fr-FR"] = answer("Salut")
			got, err = editor.StringTranslation(t.Context(), ref)
			requireTranslation(t, got, err, "Salut", "h1", true)
		})
	}
}

func TestSmartlingSaveStringTranslationRefusesWhatItCannotSave(t *testing.T) {
	t.Parallel()
	editor, _ := stringsTestEditor(t, "smartling", stringsRoutes{})
	ref := StringRef{ProjectID: "p1", StringID: "h1", Locale: "fr-FR", ResourceType: "key"}
	_, err := editor.SaveStringTranslation(t.Context(), ref, "Salut")
	requireInputError(t, err, "invalid_smartling_string_id")
	ref.ResourceID = "app.json::h1"
	_, err = editor.SaveStringTranslation(t.Context(), ref, " ")
	requireInputError(t, err, "smartling_translation_empty")
}

func TestSmartlingStringComments(t *testing.T) {
	t.Parallel()
	const issues = "/issues-api/v2/projects/p1/issues"
	issue := func(state string) string {
		return `{"issueUid":"i1","string":{"hashcode":"h1","localeId":"fr-FR"},"createdDate":"2026-12-01T10:00:00Z","issueText":"Wrong","issueTypeCode":"TRANSLATION","issueSubTypeCode":"POOR_TRANSLATION","issueStateCode":"` + state + `"}`
	}
	data := func(value string) string { return `{"response":{"code":"SUCCESS","data":` + value + `}}` }
	editor, writes := stringsTestEditor(t, "smartling", stringsRoutes{
		"POST " + issues + "/list":    data(`{"totalCount":1,"items":[` + issue("OPENED") + `]}`),
		"POST " + issues:              data(issue("OPENED")),
		"PUT " + issues + "/i1/state": data(`{"issueStateCode":"RESOLVED"}`),
		"GET " + issues + "/i1":       data(issue("RESOLVED")),
	})
	ref := StringRef{ProjectID: "p1", StringID: "h1", Locale: "fr-FR"}
	comments, err := editor.StringComments(t.Context(), ref)
	if err != nil || len(comments) != 1 || comments[0].Type != "issue" || deref(comments[0].Status) != "unresolved" || deref(comments[0].Locale) != "fr-FR" {
		t.Fatalf("comments, err = %+v, %v", comments, err)
	}
	if _, err := editor.AddStringComment(t.Context(), ref, NewStringComment{Text: "Wrong", Issue: true, IssueType: "translation_mistake"}); err != nil {
		t.Fatal(err)
	}
	done, err := editor.ResolveStringComment(t.Context(), "p1", "i1")
	if err != nil || done.Text != "Wrong" || deref(done.Status) != "resolved" {
		t.Fatalf("resolved, err = %+v, %v", done, err)
	}
	requireWrites(t, *writes,
		recordedRequest{"POST " + issues + "/list", `{"stringFilter":{"hashcodes":["h1"],"localeIds":["fr-FR"]},"limit":100,"offset":0}`},
		recordedRequest{"POST " + issues, `{"string":{"hashcode":"h1","localeId":"fr-FR"},"issueTypeCode":"TRANSLATION","issueSubTypeCode":"POOR_TRANSLATION","issueText":"Wrong","issueSeverityLevelCode":"MEDIUM"}`},
		recordedRequest{"PUT " + issues + "/i1/state", `{"issueStateCode":"RESOLVED"}`},
	)
}

func TestStringRefResolveFile(t *testing.T) {
	t.Parallel()
	editor, _ := stringsTestEditor(t, "crowdin", stringsRoutes{
		"GET /projects/1":             `{"data":{"id":1,"name":"App","sourceLanguageId":"en","targetLanguageIds":["fr"]}}`,
		"GET /projects/1/files":       `{"data":[{"data":{"id":7,"name":"app.json","path":"/app.json","type":"json"}}]}`,
		"GET /projects/1/branches":    crowdinEmptyList,
		"GET /projects/1/directories": crowdinEmptyList,
	})
	got, err := StringRef{ProjectID: "1", SourcePath: "app.json"}.ResolveFile(t.Context(), "crowdin", editor)
	if err != nil || got.ExternalResourceID != "7" || got.ResourceType != "file" {
		t.Fatalf("ref, err = %+v, %v", got, err)
	}
	if _, err := (StringRef{ProjectID: "1", SourcePath: "gone.json"}).ResolveFile(t.Context(), "crowdin", editor); !errors.Is(err, ErrFileNotFound) {
		t.Fatalf("err = %v", err)
	}
	if _, err := (StringRef{ResourceID: "7", ResourceType: "key"}).ResolveFile(t.Context(), "crowdin", editor); !errors.Is(err, ErrUnsupported) {
		t.Fatalf("err = %v", err)
	}
	for kind, want := range map[string]string{"phrase": "key", "lokalise": "key", "smartling": "file", "crowdin": "file"} {
		if got, err := (StringRef{ResourceID: "7"}).ResolveFile(t.Context(), kind, editor); err != nil || got.ResourceType != want {
			t.Errorf("%s: ref, err = %+v, %v", kind, got, err)
		}
	}
}
