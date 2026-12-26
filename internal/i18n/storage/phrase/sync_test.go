package phrase

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"reflect"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage"
)

const phraseSyncLocales = `[{"id":"l-fr","name":"French","code":"fr"},{"id":"l-de","name":"de","code":"de-DE"}]`

func phraseBody(body string) http.HandlerFunc {
	return func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = fmt.Fprint(w, body)
	}
}

func TestListStringsReadsTranslationsByLocale(t *testing.T) {
	client := newPhraseTestClient(t, map[string]http.HandlerFunc{
		"GET /projects/p/locales": phraseBody(phraseSyncLocales),
		"GET /projects/p/locales/l-fr/translations": phraseBody(`[
			{"id":"t1","content":"Bonjour","key":{"id":"k1","name":"hello"},"locale":{"id":"l-fr","name":"French"}},
			{"id":"t2","content":"un","plural_suffix":"one","key":{"id":"k2","name":"items"}}]`),
		"GET /projects/p/locales/l-de/translations": phraseBody(`[{"id":"t3","content":"Hallo","key":{"id":"k1","name":"hello"}}]`),
	})
	for _, tc := range []struct {
		requested []string
		want      []StringTranslation
	}{
		{[]string{"fr"}, []StringTranslation{{Key: "hello", Locale: "fr", Value: "Bonjour"}}},
		{[]string{"l-fr"}, []StringTranslation{{Key: "hello", Locale: "l-fr", Value: "Bonjour"}}},
		{nil, []StringTranslation{{Key: "hello", Locale: "French", Value: "Bonjour"}, {Key: "hello", Locale: "de", Value: "Hallo"}}},
	} {
		got, _, err := client.ListStrings(context.Background(), ListStringsInput{ProjectID: "p", APIToken: "secret", Locales: tc.requested})
		if err != nil || !reflect.DeepEqual(got, tc.want) {
			t.Errorf("%v: got %+v, %v", tc.requested, got, err)
		}
	}
	if _, _, err := client.ListStrings(context.Background(), ListStringsInput{ProjectID: "p", APIToken: "secret", Locales: []string{"it"}}); err == nil || !strings.Contains(err.Error(), `locale "it" not found`) {
		t.Fatalf("err = %v", err)
	}
}

func TestUpsertStringsUpdatesOrCreates(t *testing.T) {
	var writes []string
	record := func(reply string) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			writes = append(writes, fmt.Sprintf("%s %s %v", r.Method, r.URL.Path, decodePhraseBody(t, r)))
			if len(writes) == 4 {
				http.Error(w, `{"message":"bad"}`, http.StatusUnprocessableEntity)
				return
			}
			_, _ = fmt.Fprint(w, reply)
		}
	}
	client := newPhraseTestClient(t, map[string]http.HandlerFunc{
		"GET /projects/p/locales":                   phraseBody(phraseSyncLocales),
		"GET /projects/p/locales/l-fr/translations": phraseBody(`[{"id":"t1","content":"Salut","key":{"id":"k1","name":"hello"}}]`),
		"GET /projects/p/keys":                      phraseBody(`[{"id":"k1","name":"hello","description":"greeting"}]`),
		"POST /projects/p/keys":                     record(`{"id":"k2","name":"cart"}`),
		"POST /projects/p/translations":             record(`{"id":"t2"}`),
		"PATCH /projects/p/translations/t1":         record(`{"id":"t1"}`),
	})
	_, err := client.UpsertStrings(context.Background(), UpsertStringsInput{ProjectID: "p", APIToken: "secret", Entries: []StringTranslation{
		{Key: "hello", Locale: "fr", Value: "Bonjour"},
		{Key: "cart", Locale: "fr", Value: "Panier"},
		{Key: "cart", Locale: "fr", Value: "fails"},
	}})
	want := []string{
		"PATCH /projects/p/translations/t1 map[content:Bonjour]",
		"POST /projects/p/keys map[name:cart]",
		"POST /projects/p/translations map[content:Panier key_id:k2 locale_id:l-fr]",
		"POST /projects/p/translations map[content:fails key_id:k2 locale_id:l-fr]",
	}
	if !reflect.DeepEqual(writes, want) {
		t.Fatalf("writes = %q, want %q", writes, want)
	}
	if sent := sentIndexesFromError(err); err == nil || !reflect.DeepEqual(sent, []int{0, 1}) {
		t.Fatalf("sent = %v, err = %v", sent, err)
	}
}

func TestExportFileDownloadsFlatJSONPerLocale(t *testing.T) {
	content := `{"hello":"Bonjour","bye":"Salut"}`
	client := newPhraseTestClient(t, map[string]http.HandlerFunc{
		"GET /projects/p/locales": phraseBody(phraseSyncLocales),
		"GET /projects/p/locales/l-fr/download": func(w http.ResponseWriter, r *http.Request) {
			if got := r.URL.Query().Get("file_format"); got != "simple_json" {
				t.Errorf("file_format = %q", got)
			}
			phraseBody(content)(w, r)
		},
	})
	in := ExportFileInput{ProjectID: "p", APIToken: "secret", Locales: []string{"fr"}, Format: "json"}
	got, _, err := client.ExportFile(context.Background(), in)
	want := []storage.Entry{{Key: "bye", Locale: "fr", Value: "Salut"}, {Key: "hello", Locale: "fr", Value: "Bonjour"}}
	if err != nil || !reflect.DeepEqual(got, want) {
		t.Fatalf("entries = %+v, %v", got, err)
	}
	content = `[]`
	if _, _, err := client.ExportFile(context.Background(), in); err == nil || !strings.Contains(err.Error(), "decode fr file") {
		t.Fatalf("err = %v", err)
	}
	in.Format = "yml"
	if _, _, err := client.ExportFile(context.Background(), in); err == nil || !strings.Contains(err.Error(), `unsupported fileFormat "yml"`) {
		t.Fatalf("err = %v", err)
	}
}

func TestImportFileUploadsPerLocaleAndWaits(t *testing.T) {
	state := "success"
	uploads := map[string]string{}
	client := newPhraseTestClient(t, map[string]http.HandlerFunc{
		"GET /projects/p/locales": phraseBody(phraseSyncLocales),
		"POST /projects/p/uploads": func(w http.ResponseWriter, r *http.Request) {
			file, _, err := r.FormFile("file")
			if err != nil {
				t.Errorf("form file: %v", err)
				return
			}
			defer func() { _ = file.Close() }()
			body, _ := io.ReadAll(file)
			uploads[r.FormValue("locale_id")] = strings.TrimSpace(string(body))
			if r.FormValue("file_format") != "simple_json" || r.FormValue("update_translations") != "true" {
				t.Errorf("form = %v", r.Form)
			}
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusCreated)
			_, _ = fmt.Fprint(w, `{"id":"u1","state":"enqueued"}`)
		},
		"GET /projects/p/uploads/u1": func(w http.ResponseWriter, r *http.Request) {
			phraseBody(fmt.Sprintf(`{"id":"u1","state":%q}`, state))(w, r)
		},
	})
	in := ImportFileInput{ProjectID: "p", APIToken: "secret", Format: "json", Entries: []storage.Entry{
		{Key: "hello", Locale: "fr", Value: "Bonjour"}, {Key: "hello", Locale: "de", Value: "Hallo"}, {Key: "empty", Locale: "de"},
	}}
	if _, err := client.ImportFile(context.Background(), in); err != nil {
		t.Fatalf("ImportFile: %v", err)
	}
	if want := map[string]string{"l-fr": `{"hello":"Bonjour"}`, "l-de": `{"hello":"Hallo"}`}; !reflect.DeepEqual(uploads, want) {
		t.Fatalf("uploads = %v, want %v", uploads, want)
	}
	state = "error"
	if _, err := client.ImportFile(context.Background(), in); err == nil || !strings.Contains(err.Error(), "import de") || !strings.Contains(err.Error(), "failed") {
		t.Fatalf("err = %v", err)
	}
	if _, err := client.ImportFile(context.Background(), ImportFileInput{Format: "json"}); err != nil {
		t.Fatalf("nothing to import: %v", err)
	}
}
