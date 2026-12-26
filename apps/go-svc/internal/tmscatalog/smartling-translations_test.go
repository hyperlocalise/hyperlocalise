package tmscatalog

import (
	"io"
	"net/http"
	"reflect"
	"strings"
	"testing"
)

func smartlingData(data any) map[string]any {
	return map[string]any{"response": map[string]any{"code": "SUCCESS", "data": data}}
}

func TestSmartlingSaveTranslationsImportsOnlyTheChangedKeys(t *testing.T) {
	t.Parallel()
	tests := map[string]struct {
		fileType, source string
		strings          []map[string]any
		writes           []TranslationWrite
		imported         []string
		absent           []string
		failed           []string
	}{
		"json": {
			fileType: "json",
			source:   `{"home":{"title":"Welcome","body":"Read more"},"nav":{"back":"Back"},"action":{"back":"Back"}}`,
			strings: []map[string]any{
				{"hashcode": "h1", "stringText": "Welcome"},
				{"hashcode": "h2", "stringText": "Read more"},
				{"hashcode": "h3", "stringText": "Back", "keys": []map[string]any{{"key": "/nav/back", "fileUri": "app"}}},
				{"hashcode": "h4", "stringText": "Back", "keys": []map[string]any{{"key": "/action/back", "fileUri": "app"}}},
			},
			writes:   []TranslationWrite{{"h1", "Bienvenue"}, {"h3", "Retour"}, {"gone", "x"}},
			imported: []string{`"title": "Bienvenue"`, `"back": "Retour"`},
			absent:   []string{"Read more", "Back", "action", "Welcome"},
			failed:   []string{"gone"},
		},
		"properties": {
			fileType: "javaProperties",
			source:   "a=Hello\nb=Bye\n",
			strings:  []map[string]any{{"hashcode": "h1", "stringText": "Hello"}, {"hashcode": "h2", "stringText": "Bye"}},
			writes:   []TranslationWrite{{"h1", "Bonjour"}},
			imported: []string{"a=Bonjour"},
			absent:   []string{"Bye", "Hello"},
		},
		"ios": {
			fileType: "ios",
			source:   "\"say \\\"hi\\\"\" = \"Hello\";\n\"b\" = \"Bye\";\n",
			strings:  []map[string]any{{"hashcode": "h1", "stringText": "Hello"}, {"hashcode": "h2", "stringText": "Bye"}},
			writes:   []TranslationWrite{{"h1", "Dis \"salut\""}},
			imported: []string{`"say \"hi\"" = "Dis \"salut\"";`},
			absent:   []string{"Bye"},
		},
		"android": {
			fileType: "android",
			source:   "<resources><string name=\"a\">Hello</string><string name=\"b\">Bye</string></resources>",
			strings:  []map[string]any{{"hashcode": "h1", "stringText": "Hello"}, {"hashcode": "h2", "stringText": "Bye"}},
			writes:   []TranslationWrite{{"h1", "L'heure & <vous>"}},
			imported: []string{`<string name="a">`, `&amp;`},
			absent:   []string{"Bye", `name="b"`},
		},
		"arb": {
			fileType: "arb",
			source:   `{"@@locale":"en","a":"Hello","b":"Bye"}`,
			strings:  []map[string]any{{"hashcode": "h1", "stringText": "Hello"}, {"hashcode": "h2", "stringText": "Bye"}},
			writes:   []TranslationWrite{{"h1", "Bonjour"}},
			imported: []string{`"a": "Bonjour"`},
			absent:   []string{"Bye"},
		},
	}
	for name, test := range tests {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			content := ""
			srv := jobTestServer(t, map[string]func(http.ResponseWriter, *http.Request){
				"GET /files-api/v2/projects/p1/file/status": func(w http.ResponseWriter, _ *http.Request) {
					jobTestJSON(t, w, smartlingData(map[string]any{"fileUri": "app", "fileType": test.fileType}))
				},
				"GET /files-api/v2/projects/p1/file": func(w http.ResponseWriter, _ *http.Request) {
					_, _ = io.WriteString(w, test.source)
				},
				"GET /strings-api/v2/projects/p1/source-strings": func(w http.ResponseWriter, _ *http.Request) {
					jobTestJSON(t, w, smartlingData(map[string]any{"items": test.strings}))
				},
				"POST /files-api/v2/projects/p1/locales/fr-FR/file/import": func(w http.ResponseWriter, r *http.Request) {
					for field, want := range map[string]string{"fileUri": "app", "translationState": "POST_TRANSLATION", "overwrite": "true"} {
						if got := r.FormValue(field); got != want {
							t.Errorf("%s = %q", field, got)
						}
					}
					file, _, err := r.FormFile("file")
					if err != nil {
						t.Error(err)
						return
					}
					raw, _ := io.ReadAll(file)
					content = string(raw)
					jobTestJSON(t, w, smartlingData(map[string]any{"stringCount": 1, "wordCount": 1, "translationImportErrors": []any{}}))
				},
			})
			writer, err := NewTranslationWriter("smartling", Credentials{BaseURL: srv.URL, HeaderName: "Authorization", HeaderValue: "x"}, srv.Client())
			if err != nil {
				t.Fatal(err)
			}
			failures, err := writer.SaveTranslations(t.Context(), "p1", "app", "fr-FR", test.writes)
			if err != nil {
				t.Fatal(err)
			}
			var failed []string
			for _, failure := range failures {
				failed = append(failed, failure.StringID)
			}
			if !reflect.DeepEqual(failed, test.failed) {
				t.Fatalf("failures = %v", failures)
			}
			for _, want := range test.imported {
				if !strings.Contains(content, want) {
					t.Errorf("import file lacks %q:\n%s", want, content)
				}
			}
			for _, unwanted := range test.absent {
				if strings.Contains(content, unwanted) {
					t.Errorf("import file holds %q:\n%s", unwanted, content)
				}
			}
		})
	}
}

func TestSmartlingSaveTranslationsReportsWhatWasNotImported(t *testing.T) {
	t.Parallel()
	for name, test := range map[string]struct {
		held   string
		failed int
	}{"already has it": {"Bonjour", 0}, "matched no key": {"Salut", 1}} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			srv := jobTestServer(t, map[string]func(http.ResponseWriter, *http.Request){
				"GET /files-api/v2/projects/p1/file/status": func(w http.ResponseWriter, _ *http.Request) {
					jobTestJSON(t, w, smartlingData(map[string]any{"fileType": "json"}))
				},
				"GET /files-api/v2/projects/p1/file": func(w http.ResponseWriter, _ *http.Request) {
					_, _ = io.WriteString(w, `{"a":"Hello"}`)
				},
				"GET /strings-api/v2/projects/p1/source-strings": func(w http.ResponseWriter, _ *http.Request) {
					jobTestJSON(t, w, smartlingData(map[string]any{"items": []any{map[string]any{"hashcode": "h1", "stringText": "Hello"}}}))
				},
				"POST /files-api/v2/projects/p1/locales/fr-FR/file/import": func(w http.ResponseWriter, _ *http.Request) {
					jobTestJSON(t, w, smartlingData(map[string]any{"stringCount": 0}))
				},
				"GET /strings-api/v2/projects/p1/translations": func(w http.ResponseWriter, _ *http.Request) {
					jobTestJSON(t, w, smartlingData(map[string]any{"items": []any{map[string]any{
						"hashcode": "h1", "translations": []any{map[string]any{"translation": test.held}},
					}}}))
				},
			})
			writer, err := NewTranslationWriter("smartling", Credentials{BaseURL: srv.URL, HeaderName: "Authorization", HeaderValue: "x"}, srv.Client())
			if err != nil {
				t.Fatal(err)
			}
			failures, err := writer.SaveTranslations(t.Context(), "p1", "app", "fr-FR", []TranslationWrite{{"h1", "Bonjour"}})
			if err != nil || len(failures) != test.failed {
				t.Fatalf("failures, err = %v, %v", failures, err)
			}
		})
	}
}

func TestSmartlingSaveTranslationsRefusesOtherFileTypes(t *testing.T) {
	t.Parallel()
	srv := jobTestServer(t, map[string]func(http.ResponseWriter, *http.Request){
		"GET /files-api/v2/projects/p1/file/status": func(w http.ResponseWriter, _ *http.Request) {
			jobTestJSON(t, w, smartlingData(map[string]any{"fileType": "docx"}))
		},
	})
	writer, err := NewTranslationWriter("smartling", Credentials{BaseURL: srv.URL, HeaderName: "Authorization", HeaderValue: "x"}, srv.Client())
	if err != nil {
		t.Fatal(err)
	}
	if _, err := writer.SaveTranslations(t.Context(), "p1", "app", "fr-FR", []TranslationWrite{{"h1", "Bonjour"}}); err == nil || !strings.Contains(err.Error(), "docx") {
		t.Fatalf("err = %v", err)
	}
}
