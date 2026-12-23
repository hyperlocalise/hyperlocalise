package tmscatalog

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"
)

func TestCrowdinReadsLiveGlossaryAndConcepts(t *testing.T) {
	t.Parallel()

	mux := http.NewServeMux()
	mux.HandleFunc("/glossaries/9", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, map[string]any{"data": map[string]any{
			"id": 9, "name": "Brand", "description": nil, "languageId": "en", "languageIds": []string{"en", "fr"},
			"terms": 3, "projectIds": []int{4, 5}, "defaultProjectIds": []int{5, 6}, "createdAt": "2026-01-02T03:04:05+00:00",
		}})
	})
	mux.HandleFunc("/glossaries/9/concepts", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, map[string]any{"data": []map[string]any{
			{"data": map[string]any{"id": 1, "subject": "brand", "definition": "Our name", "translatable": false}},
			{"data": map[string]any{"id": 2, "definition": "No terms"}},
		}})
	})
	mux.HandleFunc("/glossaries/9/terms", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, map[string]any{"data": []map[string]any{
			{"data": map[string]any{"id": 10, "conceptId": 1, "languageId": "en", "text": "Acme", "status": "preferred"}},
			{"data": map[string]any{"id": 11, "conceptId": 1, "languageId": "fr", "text": "Acmé"}},
			{"data": map[string]any{"id": 12, "conceptId": 0, "languageId": "en", "text": "Loose"}},
		}})
	})
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)
	provider := newCrowdin(Credentials{BaseURL: srv.URL, HeaderName: "Authorization", HeaderValue: "Bearer token"}, srv.Client())

	glossary, err := provider.GetGlossary(context.Background(), "9")
	if err != nil {
		t.Fatalf("GetGlossary: %v", err)
	}
	if glossary.ExternalID != "9" || glossary.Name != "Brand" || glossary.Description != "" || glossary.SourceLanguage != "en" || glossary.TermCount == nil || *glossary.TermCount != 3 {
		t.Fatalf("glossary = %#v", glossary)
	}
	if got := glossary.ProjectIDs; len(got) != 3 || got[0] != "4" || got[1] != "5" || got[2] != "6" {
		t.Fatalf("project ids = %v, want 4 5 6 without duplicates", got)
	}

	concepts, err := provider.ListGlossaryConcepts(context.Background(), "9")
	if err != nil {
		t.Fatalf("ListGlossaryConcepts: %v", err)
	}
	if len(concepts) != 3 {
		t.Fatalf("concepts = %#v, want 2 listed plus 1 for the loose term", concepts)
	}
	if concepts[0].ExternalID != "1" || concepts[0].Translatable || len(concepts[0].Terms) != 2 || concepts[0].Terms[1].Text != "Acmé" {
		t.Fatalf("first concept = %#v", concepts[0])
	}
	if concepts[1].ExternalID != "2" || !concepts[1].Translatable || concepts[1].Terms == nil || len(concepts[1].Terms) != 0 {
		t.Fatalf("termless concept = %#v", concepts[1])
	}
	if concepts[2].ExternalID != "12" || len(concepts[2].Terms) != 1 || concepts[2].Terms[0].Text != "Loose" {
		t.Fatalf("loose term concept = %#v", concepts[2])
	}
}

func TestCrowdinLiveGlossaryRejectsBadIDAndPassesNotFound(t *testing.T) {
	t.Parallel()

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNotFound)
		writeJSON(w, map[string]any{"error": map[string]any{"message": "Glossary Not Found"}})
	}))
	t.Cleanup(srv.Close)
	provider := newCrowdin(Credentials{BaseURL: srv.URL, HeaderName: "Authorization", HeaderValue: "Bearer token"}, srv.Client())

	if _, err := provider.GetGlossary(context.Background(), "nope"); err == nil {
		t.Fatal("GetGlossary accepted a non-numeric id")
	}
	_, err := provider.GetGlossary(context.Background(), "9")
	var providerErr *ProviderError
	if !errors.As(err, &providerErr) || providerErr.Status != http.StatusNotFound {
		t.Fatalf("GetGlossary error = %v, want a 404 ProviderError", err)
	}
}

func TestCrowdinGetGlossaryConceptReadsOnlyThatConcept(t *testing.T) {
	t.Parallel()

	terms := []map[string]any{
		{"id": 10, "conceptId": 1, "languageId": "en", "text": "Acme", "status": "preferred"},
		{"id": 11, "conceptId": 1, "languageId": "fr", "text": "Acmé"},
		{"id": 12, "conceptId": 0, "languageId": "en", "text": "Loose"},
		{"id": 13, "conceptId": 7, "languageId": "en", "text": "Orphan"},
	}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /glossaries/9/concepts", func(w http.ResponseWriter, _ *http.Request) {
		t.Error("GetGlossaryConcept listed every concept")
	})
	mux.HandleFunc("GET /glossaries/9/concepts/1", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, map[string]any{"data": map[string]any{"id": 1, "subject": "brand", "translatable": false}})
	})
	mux.HandleFunc("GET /glossaries/9/terms", func(w http.ResponseWriter, r *http.Request) {
		conceptID := r.URL.Query().Get("conceptId")
		if conceptID == "" {
			t.Error("GetGlossaryConcept listed every term")
		}
		page := []map[string]any{}
		for _, term := range terms {
			if conceptID == strconv.Itoa(term["conceptId"].(int)) {
				page = append(page, map[string]any{"data": term})
			}
		}
		writeJSON(w, map[string]any{"data": page})
	})
	mux.HandleFunc("GET /glossaries/9/terms/{termId}", func(w http.ResponseWriter, r *http.Request) {
		for _, term := range terms {
			if r.PathValue("termId") == strconv.Itoa(term["id"].(int)) {
				writeJSON(w, map[string]any{"data": term})
				return
			}
		}
		w.WriteHeader(http.StatusNotFound)
		writeJSON(w, map[string]any{"error": map[string]any{"message": "Term Not Found"}})
	})
	mux.HandleFunc("/", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNotFound)
		writeJSON(w, map[string]any{"error": map[string]any{"message": "Not Found"}})
	})
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)
	provider := newCrowdin(Credentials{BaseURL: srv.URL, HeaderName: "Authorization", HeaderValue: "Bearer token"}, srv.Client())
	ctx := context.Background()

	concept, err := provider.GetGlossaryConcept(ctx, "9", "1")
	if err != nil {
		t.Fatalf("GetGlossaryConcept: %v", err)
	}
	if concept.ExternalID != "1" || concept.Translatable || len(concept.Terms) != 2 || concept.Terms[1].Text != "Acmé" {
		t.Fatalf("concept = %#v", concept)
	}

	orphan, err := provider.GetGlossaryConcept(ctx, "9", "7")
	if err != nil {
		t.Fatalf("GetGlossaryConcept orphan: %v", err)
	}
	if orphan.ExternalID != "7" || !orphan.Translatable || len(orphan.Terms) != 1 || orphan.Terms[0].Text != "Orphan" {
		t.Fatalf("orphan concept = %#v", orphan)
	}

	loose, err := provider.GetGlossaryConcept(ctx, "9", "12")
	if err != nil {
		t.Fatalf("GetGlossaryConcept loose term: %v", err)
	}
	if loose.ExternalID != "12" || len(loose.Terms) != 1 || loose.Terms[0].Text != "Loose" {
		t.Fatalf("loose term concept = %#v", loose)
	}

	for _, conceptID := range []string{"10", "404", "abc", "012"} {
		_, err = provider.GetGlossaryConcept(ctx, "9", conceptID)
		var providerErr *ProviderError
		if !errors.As(err, &providerErr) || providerErr.Status != http.StatusNotFound {
			t.Fatalf("GetGlossaryConcept(%q) error = %v, want a 404 ProviderError", conceptID, err)
		}
	}
}
