package phrase

import (
	"bytes"
	"context"
	"fmt"
	"net/http"
	"reflect"
	"strings"
	"testing"
)

func TestListAndCreateGlossaries(t *testing.T) {
	client := newPhraseTestClient(t, map[string]http.HandlerFunc{
		"GET /accounts/a/glossaries": func(w http.ResponseWriter, _ *http.Request) {
			_, _ = fmt.Fprint(w, `[{"id":"g","name":"Brand","terms_count":3}]`)
		},
		"POST /accounts/a/glossaries": func(w http.ResponseWriter, r *http.Request) {
			if got := decodePhraseBody(t, r); !reflect.DeepEqual(got, map[string]any{"name": "New", "project_ids": "p1,p2"}) {
				t.Errorf("body = %v", got)
			}
			w.WriteHeader(http.StatusCreated)
			_, _ = fmt.Fprint(w, `{"id":"n","name":"New"}`)
		},
	})
	ctx := context.Background()
	got, err := client.ListGlossaries(ctx, "a", "secret")
	if err != nil || !reflect.DeepEqual(got, []GlossarySummary{{ID: "g", Name: "Brand", TermsCount: 3}}) {
		t.Fatalf("ListGlossaries = %+v, %v", got, err)
	}
	created, err := client.CreateGlossary(ctx, "a", "secret", " New ", []string{"p1", "p2"})
	if err != nil || created.ID != "n" {
		t.Fatalf("CreateGlossary = %+v, %v", created, err)
	}
	if _, err := client.CreateGlossary(ctx, "a", "secret", " ", nil); err == nil || !strings.Contains(err.Error(), "name is required") {
		t.Fatalf("err = %v", err)
	}
	if _, err := client.ListGlossaries(ctx, " ", "secret"); err == nil || !strings.Contains(err.Error(), "account id is required") {
		t.Fatalf("err = %v", err)
	}
}

type phraseGlossaryServer struct {
	existing string
	created  string
	posts    []string
}

func (s *phraseGlossaryServer) client(t *testing.T) *HTTPClient {
	const terms = "/accounts/a/glossaries/g/terms"
	record := func(w http.ResponseWriter, r *http.Request, reply string) {
		s.posts = append(s.posts, fmt.Sprintf("%s %v", strings.TrimPrefix(r.URL.Path, terms), decodePhraseBody(t, r)))
		w.WriteHeader(http.StatusCreated)
		_, _ = fmt.Fprint(w, reply)
	}
	return newPhraseTestClient(t, map[string]http.HandlerFunc{
		"GET " + terms:                        func(w http.ResponseWriter, _ *http.Request) { _, _ = fmt.Fprintf(w, `[%s]`, s.existing) },
		"POST " + terms:                       func(w http.ResponseWriter, r *http.Request) { record(w, r, s.created) },
		"POST " + terms + "/new/translations": func(w http.ResponseWriter, r *http.Request) { record(w, r, `{}`) },
		"POST " + terms + "/old/translations": func(w http.ResponseWriter, r *http.Request) { record(w, r, `{}`) },
	})
}

const phraseGlossaryCSV = "source_term,description,translatable,case_sensitive,translation_locale,translated_term\n" +
	"cart,Basket,true,false,fr,panier\n" +
	"cart,,,,de,Warenkorb\n" +
	"Acme,ignored,,,fr,changed\n" +
	"Acme,,,,de,Acme DE\n" +
	"done,,,,,\n"

func TestUploadGlossaryCSVAddsMissingTermsAndTranslations(t *testing.T) {
	server := &phraseGlossaryServer{
		existing: `{"id":"old","term":"Acme","translations":[{"locale_code":"FR","content":"Acme FR"}]},{"id":"done","term":"done"}`,
		created:  `{"id":"new","term":"cart"}`,
	}
	client := server.client(t)
	in := GlossaryUploadInput{AccountID: "a", GlossaryID: "g", APIToken: "secret", DryRun: true}
	want := GlossaryUploadResult{TermsCreated: 1, TranslationsCreated: 3, Skipped: 1}

	got, err := client.UploadGlossaryCSV(context.Background(), in, strings.NewReader(phraseGlossaryCSV))
	if err != nil || got != want || len(server.posts) != 0 {
		t.Fatalf("dry run = %+v, %v, posts %v", got, err, server.posts)
	}
	in.DryRun = false
	got, err = client.UploadGlossaryCSV(context.Background(), in, strings.NewReader(phraseGlossaryCSV))
	if err != nil || got != want {
		t.Fatalf("upload = %+v, %v", got, err)
	}
	wantPosts := []string{
		" map[case_sensitive:false description:Basket term:cart translatable:true]",
		"/new/translations map[content:panier locale_code:fr]",
		"/new/translations map[content:Warenkorb locale_code:de]",
		"/old/translations map[content:Acme DE locale_code:de]",
	}
	if !reflect.DeepEqual(server.posts, wantPosts) {
		t.Fatalf("posts = %q, want %q", server.posts, wantPosts)
	}
}

func TestUploadGlossaryCSVKeepsSpacesInText(t *testing.T) {
	server := &phraseGlossaryServer{created: `{"id":"new"}`}
	client := server.client(t)
	csv := "source_term,description,translation_locale,translated_term\n cart , Basket , fr , panier \n cart , Basket ,,  \n"
	if _, err := client.UploadGlossaryCSV(context.Background(), GlossaryUploadInput{AccountID: "a", GlossaryID: "g", APIToken: "secret"}, strings.NewReader(csv)); err != nil {
		t.Fatalf("UploadGlossaryCSV: %v", err)
	}
	want := []string{
		" map[description: Basket  term: cart ]",
		"/new/translations map[content: panier  locale_code:fr]",
	}
	if !reflect.DeepEqual(server.posts, want) {
		t.Fatalf("posts = %q, want %q", server.posts, want)
	}
}

func TestUploadGlossaryCSVErrors(t *testing.T) {
	server := &phraseGlossaryServer{created: `{}`}
	client := server.client(t)
	in := GlossaryUploadInput{AccountID: "a", GlossaryID: "g", APIToken: "secret"}
	for csv, want := range map[string]string{
		"term\nx\n":                                                      "csv needs a source_term column",
		"source_term,description\n,x\n":                                  "row 2: source_term is empty",
		"source_term,translatable\nx,no\n":                               "translatable must be true or false",
		"source_term,case_sensitive\nx,?":                                "case_sensitive must be true or false",
		"source_term,translation_locale,translated_term\nx,fr,\n":        "must be set together",
		"source_term,translation_locale,translated_term\nx,fr,a\nx,FR,b": "more than one FR translation",
		"source_term\nx\n":                                               "response has no term id",
	} {
		if _, err := client.UploadGlossaryCSV(context.Background(), in, strings.NewReader(csv)); err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("csv %q: err = %v, want %q", csv, err, want)
		}
	}
	in.GlossaryID = ""
	if _, err := client.UploadGlossaryCSV(context.Background(), in, strings.NewReader("")); err == nil || !strings.Contains(err.Error(), "glossary id is required") {
		t.Fatalf("err = %v", err)
	}
}

// A file that `glossary download` wrote must upload without edits.
func TestGlossaryDownloadCanBeUploaded(t *testing.T) {
	server := &phraseGlossaryServer{
		existing: `{"id":"old","term":"=Acme","description":"Brand","translatable":false,"case_sensitive":true,"translations":[{"locale_code":"fr","content":"Acmé"}]}`,
		created:  `{"id":"new"}`,
	}
	client := server.client(t)
	var file bytes.Buffer
	if _, err := client.WriteGlossaryCSV(context.Background(), GlossaryDownloadInput{AccountID: "a", GlossaryID: "g", APIToken: "secret"}, &file); err != nil {
		t.Fatalf("WriteGlossaryCSV: %v", err)
	}
	server.existing = ""
	if _, err := client.UploadGlossaryCSV(context.Background(), GlossaryUploadInput{AccountID: "a", GlossaryID: "g", APIToken: "secret"}, &file); err != nil {
		t.Fatalf("UploadGlossaryCSV: %v", err)
	}
	want := []string{
		" map[case_sensitive:true description:Brand term:=Acme translatable:false]",
		"/new/translations map[content:Acmé locale_code:fr]",
	}
	if !reflect.DeepEqual(server.posts, want) {
		t.Fatalf("posts = %q, want %q", server.posts, want)
	}
}
