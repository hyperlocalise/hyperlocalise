package lokalise

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"reflect"
	"strings"
	"testing"
)

type glossaryUploadServer struct {
	existing string
	reply    string
	batches  [][]glossaryTermCreate
}

func (s *glossaryUploadServer) handler(t *testing.T) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		switch r.Method + " " + r.URL.Path {
		case "GET /projects/p/languages":
			if r.URL.Query().Get("page") != "1" && r.URL.Query().Get("page") != "" {
				_, _ = fmt.Fprint(w, `{"languages":[]}`)
				return
			}
			_, _ = fmt.Fprint(w, `{"languages":[{"lang_id":597,"lang_iso":"fr","lang_name":"French"},{"lang_id":600,"lang_iso":"pt_BR","lang_name":"Portuguese"}]}`)
		case "GET /projects/p/glossary-terms":
			_, _ = fmt.Fprintf(w, `{"data":[%s],"meta":{"count":1,"limit":500,"cursor":0,"hasMore":false,"nextCursor":null}}`, s.existing)
		case "POST /projects/p/glossary-terms":
			var body struct {
				Terms []glossaryTermCreate `json:"terms"`
			}
			if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
				t.Errorf("decode: %v", err)
			}
			s.batches = append(s.batches, body.Terms)
			if s.reply != "" {
				_, _ = fmt.Fprint(w, s.reply)
				return
			}
			data := make([]map[string]any, len(body.Terms))
			for idx, term := range body.Terms {
				data[idx] = map[string]any{"id": idx + 1, "term": term.Term}
			}
			writeLokaliseJSON(t, w, map[string]any{"data": data})
		default:
			t.Errorf("unexpected %s %s", r.Method, r.URL)
		}
	}
}

func TestUploadGlossaryCSVAddsOnlyNewTerms(t *testing.T) {
	server := &glossaryUploadServer{existing: `{"id":1,"term":"Acme"}`}
	client := newLokaliseTestClient(t, server.handler(t))
	csv := "term;description;casesensitive;translatable;forbidden;tags;fr;fr_description;pt_BR\n" +
		"Acme;Changed;yes;no;no;;;;\n" +
		"cart;Basket;yes;;no;shop, ui;panier;Un panier;\n"

	got, err := client.UploadGlossaryCSV(context.Background(), GlossaryUploadInput{ProjectID: "p"}, strings.NewReader(csv))
	if err != nil {
		t.Fatalf("UploadGlossaryCSV: %v", err)
	}
	if got != (GlossaryUploadResult{Created: 1, Skipped: 1}) {
		t.Fatalf("result = %+v", got)
	}
	want := [][]glossaryTermCreate{{{
		Term: "cart", Description: "Basket", CaseSensitive: true, Translatable: true, Tags: []string{"shop", "ui"},
		Translations: []glossaryTranslationCreate{{LanguageID: 597, Translation: "panier", Description: "Un panier"}},
	}}}
	if !reflect.DeepEqual(server.batches, want) {
		t.Fatalf("sent = %+v, want %+v", server.batches, want)
	}
}

func TestUploadGlossaryCSVKeepsSpacesInText(t *testing.T) {
	server := &glossaryUploadServer{}
	client := newLokaliseTestClient(t, server.handler(t))
	csv := "term;description;fr;fr_description;pt_BR\n cart ; Basket ; panier ; Un panier ;   \n"
	if _, err := client.UploadGlossaryCSV(context.Background(), GlossaryUploadInput{ProjectID: "p"}, strings.NewReader(csv)); err != nil {
		t.Fatalf("UploadGlossaryCSV: %v", err)
	}
	if len(server.batches) != 1 || len(server.batches[0]) != 1 {
		t.Fatalf("sent = %+v", server.batches)
	}
	got := server.batches[0][0]
	want := []glossaryTranslationCreate{{LanguageID: 597, Translation: " panier ", Description: " Un panier "}}
	if got.Term != " cart " || got.Description != " Basket " || !reflect.DeepEqual(got.Translations, want) {
		t.Fatalf("sent = %+v", got)
	}
	if _, err := client.UploadGlossaryCSV(context.Background(), GlossaryUploadInput{ProjectID: "p"}, strings.NewReader("term;description\n  ;x\n")); err == nil || !strings.Contains(err.Error(), "row 2") {
		t.Fatalf("blank term err = %v", err)
	}
}

func TestUploadGlossaryCSVDryRunAndBatches(t *testing.T) {
	setLimit(t, &glossaryUploadBatchSize, 2)
	server := &glossaryUploadServer{}
	client := newLokaliseTestClient(t, server.handler(t))
	csv := "term\na\nb\nc\n"

	got, err := client.UploadGlossaryCSV(context.Background(), GlossaryUploadInput{ProjectID: "p", DryRun: true}, strings.NewReader(csv))
	if err != nil || got.Created != 3 || len(server.batches) != 0 {
		t.Fatalf("dry run = %+v, %v, sent %d batches", got, err, len(server.batches))
	}
	got, err = client.UploadGlossaryCSV(context.Background(), GlossaryUploadInput{ProjectID: "p"}, strings.NewReader(csv))
	if err != nil || got.Created != 3 || len(server.batches) != 2 {
		t.Fatalf("upload = %+v, %v, sent %d batches", got, err, len(server.batches))
	}
}

func TestUploadGlossaryCSVReportsRejectedTerms(t *testing.T) {
	for reply, want := range map[string]string{
		`{"data":[],"errors":[{"message":"term is too long","code":400}]}`:                               "term is too long",
		`{"data":[],"meta":{"count":1,"created":0,"limit":500},"errors":{"message":"glossary is full"}}`: "glossary is full",
		`{"data":[],"errors":{"0":"term is reserved"}}`:                                                  "term is reserved",
		`{"data":[],"errors":{}}`: "created 0 of 1 terms",
		`{"data":[]}`:             "created 0 of 1 terms",
	} {
		server := &glossaryUploadServer{reply: reply}
		client := newLokaliseTestClient(t, server.handler(t))
		_, err := client.UploadGlossaryCSV(context.Background(), GlossaryUploadInput{ProjectID: "p"}, strings.NewReader("term\na\n"))
		if err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("err = %v, want %q", err, want)
		}
	}
}

func TestUploadGlossaryCSVRejectsBadFiles(t *testing.T) {
	server := &glossaryUploadServer{}
	client := newLokaliseTestClient(t, server.handler(t))
	for csv, want := range map[string]string{
		"":                                   "",
		"name\na\n":                          "csv needs a term column",
		"term,xx\na,b\n":                     `column "xx" is not a glossary column or a project language`,
		"term,description\n,b\n":             "row 2: term is empty",
		"term\na\na\n":                       "appears more than once",
		"term,translatable\na,maybe\n":       "translatable must be yes or no",
		"term,forbidden\na,maybe\n":          "forbidden must be yes or no",
		"term,casesensitive\na,maybe\n":      "casesensitive must be yes or no",
		"term,forbidden,translatable\na,1,0": "both forbidden and non-translatable",
	} {
		_, err := client.UploadGlossaryCSV(context.Background(), GlossaryUploadInput{ProjectID: "p"}, strings.NewReader(csv))
		if err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("csv %q: err = %v, want %q", csv, err, want)
		}
	}
	if len(server.batches) != 0 {
		t.Fatalf("a rejected file sent %d batches", len(server.batches))
	}
}

// A file that `glossary download` wrote must upload without edits.
func TestGlossaryDownloadCanBeUploaded(t *testing.T) {
	server := &glossaryUploadServer{existing: `{"id":1,"term":"=Acme","description":"Brand","caseSensitive":true,"translatable":true,"forbidden":false,"tags":["brand"],"translations":[{"langId":597,"translation":"Acmé","description":""}]}`}
	client := newLokaliseTestClient(t, server.handler(t))
	var file bytes.Buffer
	if _, err := client.WriteGlossaryCSV(context.Background(), GlossaryDownloadInput{ProjectID: "p"}, &file); err != nil {
		t.Fatalf("WriteGlossaryCSV: %v", err)
	}
	server.existing = ""
	if _, err := client.UploadGlossaryCSV(context.Background(), GlossaryUploadInput{ProjectID: "p"}, &file); err != nil {
		t.Fatalf("UploadGlossaryCSV: %v", err)
	}
	want := [][]glossaryTermCreate{{{
		Term: "=Acme", Description: "Brand", CaseSensitive: true, Translatable: true, Tags: []string{"brand"},
		Translations: []glossaryTranslationCreate{{LanguageID: 597, Translation: "Acmé"}},
	}}}
	if !reflect.DeepEqual(server.batches, want) {
		t.Fatalf("sent = %+v, want %+v", server.batches, want)
	}
}

func TestListGlossaryTermsFollowsNumericMetaCursor(t *testing.T) {
	var cursors []string
	client := newLokaliseTestClient(t, func(w http.ResponseWriter, r *http.Request) {
		cursors = append(cursors, r.URL.Query().Get("cursor"))
		if len(cursors) == 1 {
			_, _ = fmt.Fprint(w, `{"data":[{"id":1,"term":"a"}],"meta":{"count":1,"limit":500,"cursor":0,"hasMore":true,"nextCursor":5489103}}`)
			return
		}
		_, _ = fmt.Fprint(w, `{"data":[{"id":2,"term":"b"}],"meta":{"count":1,"limit":500,"cursor":5489103,"hasMore":false}}`)
	})
	terms, err := client.listGlossaryTerms(context.Background(), "p")
	if err != nil || len(terms) != 2 {
		t.Fatalf("terms = %+v, %v", terms, err)
	}
	if want := []string{"", "5489103"}; !reflect.DeepEqual(cursors, want) {
		t.Fatalf("cursors = %q, want %q", cursors, want)
	}
}
