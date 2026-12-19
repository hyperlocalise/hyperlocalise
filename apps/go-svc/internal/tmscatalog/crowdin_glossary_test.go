package tmscatalog

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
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
	if glossary.ExternalID != "9" || glossary.Name != "Brand" || glossary.Description != "" || glossary.SourceLanguage != "en" || glossary.TermCount != 3 {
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
