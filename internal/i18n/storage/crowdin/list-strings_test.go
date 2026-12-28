package crowdin

import (
	"context"
	"fmt"
	"net/http"
	"reflect"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage"
)

func TestListStringsFiltersEntries(t *testing.T) {
	client, mux, closeServer := newCrowdinHTTPClientForTest(t)
	defer closeServer()
	mux.HandleFunc("/api/v2/projects/7/strings", func(w http.ResponseWriter, _ *http.Request) {
		_, _ = fmt.Fprint(w, `{"data":[{"data":{"id":1,"identifier":"home.title","text":"Title","context":"page"}},{"data":{"id":2,"identifier":"cart","text":"Cart"}},{"data":{"id":4,"identifier":"open","text":"Open","context":"verb"}},{"data":{"id":5,"identifier":"open","text":"Open","context":"state"}}]}`)
	})
	mux.HandleFunc("/api/v2/projects/7", func(w http.ResponseWriter, _ *http.Request) {
		_, _ = fmt.Fprint(w, `{"data":{"id":7,"targetLanguageIds":["fr"],"targetLanguages":[{"id":"fr","locale":"fr-FR"}]}}`)
	})
	mux.HandleFunc("/api/v2/languages", func(w http.ResponseWriter, _ *http.Request) {
		_, _ = fmt.Fprint(w, `{"data":[{"data":{"id":"fr","locale":"fr-FR"}}]}`)
	})
	status := http.StatusOK
	mux.HandleFunc("/api/v2/projects/7/languages/fr/translations", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(status)
		_, _ = fmt.Fprint(w, `{"data":[{"data":{"stringId":1,"text":"Titre"}},{"data":{"stringId":2,"text":"Panier"}},{"data":{"stringId":3,"text":"orphan"}},{"data":{"stringId":2,"text":" "}},{"data":{"stringId":4,"text":" Ouvrir "}}]}`)
	})

	in := ListStringsInput{ProjectID: "7", Locales: []string{"fr"}}
	keys := func() []string {
		t.Helper()
		entries, _, err := client.ListStrings(context.Background(), in)
		if err != nil {
			t.Fatalf("ListStrings: %v", err)
		}
		out := []string{}
		for _, entry := range entries {
			out = append(out, entry.Key+"|"+entry.Context+"="+entry.Value)
		}
		return out
	}
	if got, want := keys(), []string{"home.title|=Titre", "cart|=Panier", "open|verb= Ouvrir "}; !reflect.DeepEqual(got, want) {
		t.Fatalf("all = %q, want %q", got, want)
	}
	in.KeyPrefixes = []string{" ", "home."}
	if got, want := keys(), []string{"home.title|=Titre"}; !reflect.DeepEqual(got, want) {
		t.Fatalf("prefix = %q, want %q", got, want)
	}
	in.EntryIDs = []storage.EntryID{{Key: "cart", Locale: "fr"}}
	if got, want := keys(), []string{"cart|=Panier"}; !reflect.DeepEqual(got, want) {
		t.Fatalf("entry ids = %q, want %q", got, want)
	}

	status = http.StatusForbidden
	if _, _, err := client.ListStrings(context.Background(), in); err == nil || !strings.Contains(err.Error(), "list language translations (fr)") {
		t.Fatalf("err = %v", err)
	}
	if _, _, err := client.ListStrings(context.Background(), ListStringsInput{ProjectID: "x"}); err == nil {
		t.Fatal("expected an error for a project ID that is not a number")
	}
}

func TestSupportedCrowdinPlaceholderValue(t *testing.T) {
	mapping := map[string]map[string]string{"two_letters_code": {"pt": "br"}}
	for name, want := range map[string]string{
		"locale": "pt-BR", "language": "pt-BR", "locale_with_underscore": "pt_BR", "two_letters_code": "br",
		"original_file_name": "en.app.json", "file_name": "en.app", "file_extension": "json", "original_path": "src/ui",
	} {
		if got, ok := supportedCrowdinPlaceholderValue(name, "pt-BR", "src/ui/en.app.json", mapping); !ok || got != want {
			t.Errorf("%s = %q, %t, want %q", name, got, ok, want)
		}
	}
	if got, ok := supportedCrowdinPlaceholderValue("original_path", "fr", "en.json", nil); !ok || got != "" {
		t.Errorf("root path = %q, %t", got, ok)
	}
	if _, ok := supportedCrowdinPlaceholderValue("nope", "fr", "en.json", nil); ok {
		t.Error("unknown placeholder must not be supported")
	}
	for in, want := range map[string]string{"": "", "fr": "fr", "zh_Hant": "zh", "-": "-"} {
		if got := twoLetterLocaleCode(in); got != want {
			t.Errorf("twoLetterLocaleCode(%q) = %q, want %q", in, got, want)
		}
	}
}
