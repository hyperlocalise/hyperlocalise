package main

import (
	"os"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/glossaryexport"
)

func TestDecodeTBX_PhraseTBX2ImportsTermsAndForbiddenFlags(t *testing.T) {
	data, err := os.ReadFile(glossaryInterchangeFixturePath("phrase-export.tbx"))
	if err != nil {
		t.Fatal(err)
	}
	concepts, diagnostics, err := decodeTBX(data)
	if err != nil {
		t.Fatalf("decodeTBX() error = %v", err)
	}
	if len(diagnostics) > 0 {
		t.Fatalf("decodeTBX() diagnostics = %v", diagnostics)
	}
	if len(concepts) != 2 {
		t.Fatalf("decodeTBX() concepts = %d, want 2", len(concepts))
	}
	if got := countInterchangeTerms(concepts); got != 5 {
		t.Fatalf("decodeTBX() terms = %d, want 5", got)
	}

	checkout := findInterchangeTerm(t, concepts, "en-US", "Checkout")
	if !checkout.Forbidden && checkout.Status != "preferred" {
		t.Fatalf("Checkout status = %q forbidden = %t, want preferred", checkout.Status, checkout.Forbidden)
	}
	if checkout.Status != "preferred" {
		t.Fatalf("Checkout status = %q, want preferred", checkout.Status)
	}
	if checkout.Forbidden {
		t.Fatalf("Checkout forbidden = true, want false")
	}
	if checkout.PartOfSpeech != "noun" {
		t.Fatalf("Checkout partOfSpeech = %q, want noun", checkout.PartOfSpeech)
	}

	paiement := findInterchangeTerm(t, concepts, "fr-FR", "Paiement")
	if paiement.Status != "admitted" {
		t.Fatalf("Paiement status = %q, want admitted", paiement.Status)
	}
	if paiement.Forbidden {
		t.Fatalf("Paiement forbidden = true, want false")
	}
	// Phrase "Approved" is a reviewed term (HL-1066).
	for _, approved := range []interchangeTerm{checkout, paiement} {
		if approved.ReviewStatus != "approved" {
			t.Fatalf("%s reviewStatus = %q, want approved", approved.Term, approved.ReviewStatus)
		}
	}
	if cart := findInterchangeTerm(t, concepts, "en-US", "Cart"); cart.ReviewStatus != "" {
		t.Fatalf("Cart (New) reviewStatus = %q, want empty", cart.ReviewStatus)
	}

	forbidden := findInterchangeTerm(t, concepts, "de-DE", "Kasse alt")
	if !forbidden.Forbidden {
		t.Fatalf("Kasse alt forbidden = false, want true")
	}

	adminForbidden := findInterchangeTerm(t, concepts, "fr-FR", "Panier interdit")
	if !adminForbidden.Forbidden {
		t.Fatalf("Panier interdit forbidden = false, want true")
	}
}

func TestDecodeTBX_UnreadableEntriesReturnADiagnostic(t *testing.T) {
	data := []byte(`<?xml version="1.0"?><martif type="TBX"><text><body><termEntry id="1"><note>no terms</note></termEntry></body></text></martif>`)
	concepts, diagnostics, err := decodeTBX(data)
	if err != nil {
		t.Fatalf("decodeTBX() error = %v", err)
	}
	if len(concepts) != 0 {
		t.Fatalf("decodeTBX() concepts = %#v, want none", concepts)
	}
	if len(diagnostics) == 0 || !strings.Contains(diagnostics[0], "could not be imported") {
		t.Fatalf("decodeTBX() diagnostics = %v, want an import diagnostic", diagnostics)
	}
}

func findInterchangeTerm(t *testing.T, concepts []interchangeConcept, locale, text string) interchangeTerm {
	t.Helper()
	for _, concept := range concepts {
		for _, term := range concept.Terms {
			if term.Locale == locale && term.Term == text {
				return term
			}
		}
	}
	t.Fatalf("term %s/%s not found", locale, text)
	return interchangeTerm{}
}

func TestDecodeTBX_RoundTripsSharedExportStatusFlags(t *testing.T) {
	want := []glossaryexport.Term{
		{ID: "11111111-1111-4111-8111-111111111111", Locale: "en", Term: "Basket", Status: "preferred", Forbidden: true, ReviewStatus: "approved"},
		{ID: "22222222-2222-4222-8222-222222222222", Locale: "en", Term: "Cart", Status: "admitted", ReviewStatus: "approved"},
		{ID: "66666666-6666-4666-8666-666666666666", Locale: "en", Term: "Bag", Status: "admitted", ReviewStatus: "proposed"},
		{ID: "33333333-3333-4333-8333-333333333333", Locale: "en", Term: "Trolley", Status: "draft", ReviewStatus: "proposed"},
		{ID: "44444444-4444-4444-8444-444444444444", Locale: "en", Term: "Sack", Status: "not_recommended", Forbidden: true, ReviewStatus: "rejected"},
		{ID: "55555555-5555-4555-8555-555555555555", Locale: "en", Term: "Hamper", Status: "obsolete", ReviewStatus: "superseded"},
	}
	data, err := glossaryexport.SerializeTBX("en", "Glossary", []glossaryexport.Concept{{ID: "c1", Terms: want}})
	if err != nil {
		t.Fatalf("SerializeTBX() error = %v", err)
	}
	concepts, diagnostics, err := decodeTBX(data)
	if err != nil || len(diagnostics) > 0 {
		t.Fatalf("decodeTBX() error = %v, diagnostics = %v", err, diagnostics)
	}
	for _, expected := range want {
		got := findInterchangeTerm(t, concepts, expected.Locale, expected.Term)
		if got.ID != expected.ID || got.Status != expected.Status || got.Forbidden != expected.Forbidden || got.ReviewStatus != expected.ReviewStatus {
			t.Errorf("%s: got id=%q status=%q forbidden=%t reviewStatus=%q, want id=%q status=%q forbidden=%t reviewStatus=%q",
				expected.Term, got.ID, got.Status, got.Forbidden, got.ReviewStatus, expected.ID, expected.Status, expected.Forbidden, expected.ReviewStatus)
		}
		if got.Note != "" {
			t.Errorf("%s: note = %q, want labels removed", expected.Term, got.Note)
		}
	}
}
