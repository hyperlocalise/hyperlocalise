package smartling

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"
)

// writeGlossaryCSV downloads a glossary that has these entries.
func writeGlossaryCSV(t *testing.T, entries string, languages ...string) string {
	t.Helper()
	client := newSmartlingTestServer(t, map[string]http.HandlerFunc{
		"/accounts/acc/glossaries/gloss": func(w http.ResponseWriter, _ *http.Request) {
			_, _ = fmt.Fprint(w, `{"response":{"code":"SUCCESS","data":{"glossaryUid":"gloss","localeIds":["en-US","de-DE","fr-FR"]}}}`)
		},
		"/accounts/acc/glossaries/gloss/entries/search": func(w http.ResponseWriter, r *http.Request) {
			body, err := io.ReadAll(r.Body)
			if want := `{"localeIds":["en-US","de-DE","fr-FR"],"paging":{"limit":500,"offset":0}}`; err != nil || r.Method != http.MethodPost || string(body) != want {
				t.Errorf("search = %s %s, %v; want POST %s", r.Method, body, err, want)
			}
			_, _ = fmt.Fprintf(w, `{"response":{"code":"SUCCESS","data":{"items":%s}}}`, entries)
		},
	})

	var buf bytes.Buffer
	if _, err := client.WriteGlossaryCSV(context.Background(), GlossaryDownloadRequest{
		AccountUID: "acc", GlossaryUID: "gloss", Languages: languages,
	}, &buf); err != nil {
		t.Fatalf("WriteGlossaryCSV failed: %v", err)
	}
	return buf.String()
}

func TestHTTPClientWriteGlossaryCSV(t *testing.T) {
	const entries = `[
		{"entryUid":"entry-1","definition":"Def 1","partOfSpeech":"NOUN","labelUids":["label-1","label-2"],"translations":[
			{"localeId":"fr-FR","term":"Terme 1","notes":"Note 1"},
			{"localeId":"en-US","term":"Term 1"},
			{"localeId":"de-DE","term":"Begriff 1"}]},
		{"entryUid":"entry-2","archived":true,"translations":[{"localeId":"en-US","term":"Old"}]}
	]`
	header := strings.Join(smartlingGlossaryCSVHeader, ",") + "\n"
	german := `acc,gloss,entry-1,Term 1,Def 1,NOUN,"label-1,label-2",de-DE,Begriff 1,,` + "\n"
	french := `acc,gloss,entry-1,Term 1,Def 1,NOUN,"label-1,label-2",fr-FR,Terme 1,Note 1,` + "\n"

	if got, want := writeGlossaryCSV(t, entries), header+german+french; got != want {
		t.Errorf("all languages = %s, want %s", got, want)
	}
	if got, want := writeGlossaryCSV(t, entries, "fr-FR"), header+french; got != want {
		t.Errorf("French = %s, want %s", got, want)
	}
	// The glossary's first language can be asked for as well.
	english := `acc,gloss,entry-1,Begriff 1,Def 1,NOUN,"label-1,label-2",en-US,Term 1,,` + "\n"
	if got, want := writeGlossaryCSV(t, entries, "en-US"), header+english; got != want {
		t.Errorf("English = %s, want %s", got, want)
	}
}

func TestHTTPClientWriteGlossaryCSVEscapesFormulaPrefixes(t *testing.T) {
	output := writeGlossaryCSV(t, `[{"entryUid":"entry-1","definition":"+bad","labelUids":["@x"],"translations":[{"localeId":"en-US","term":"=evil"}]}]`)
	if !strings.Contains(output, "'=evil") || !strings.Contains(output, "'+bad") || !strings.Contains(output, "'@x") {
		t.Fatalf("expected formula-prefixed cells to be escaped, got: %s", output)
	}
}
