package main

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func memoryPartTexts(text string) []string {
	texts := []string{}
	for _, part := range memoryStringParts(text) {
		texts = append(texts, part.text)
	}
	return texts
}

func TestMemoryStringParts(t *testing.T) {
	// Runs of two words or more, without the whole string.
	require.Equal(t, []string{"Save your", "your changes"}, memoryPartTexts("Save your changes"))
	require.Empty(t, memoryPartTexts("Save"))
	require.Empty(t, memoryPartTexts(""))
	// A part can also end with the punctuation after it.
	require.Subset(t, memoryPartTexts("Payment failed. Try again!"),
		[]string{"Payment failed", "Payment failed.", "Try again", "Try again!"})
	// Languages written without spaces, and characters outside the basic plane.
	require.Contains(t, memoryPartTexts("変更を保存しますか"), "変更を")
	require.Contains(t, memoryPartTexts("🎉 Save your changes"), "Save your")
	require.Less(t, len(memoryPartTexts(strings.Repeat("word ", 5000))), 10_000)
}

func editorCatFragments(t *testing.T, api *editorCatAPI, scope *testenv.Scope, sourceText string) []editorCatMemoryFragment {
	t.Helper()
	payload, err := json.Marshal(map[string]string{"sourceLocale": "en-US", "targetLocale": "fr-FR", "sourceText": sourceText})
	require.NoError(t, err)
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/concordance"), string(payload))
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Concordance struct {
			Fragments []editorCatMemoryFragment `json:"translationMemoryFragments"`
		} `json:"concordance"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.NotNil(t, body.Concordance.Fragments)
	return body.Concordance.Fragments
}

func fragmentTargets(fragments []editorCatMemoryFragment) []string {
	targets := []string{}
	for _, fragment := range fragments {
		targets = append(targets, fragment.TargetText)
	}
	return targets
}

func TestEditorCatMemoryFragments(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	memoryID := scope.MustMemory(t, "", "Product TM")
	mustAttachMemory(t, scope, scope.ProjectID, memoryID)
	add := func(source, target, targetLocale, reviewStatus string) {
		id := mustMemoryEntry(t, scope, memoryID, "en-US", targetLocale, source, target)
		_, err := scope.Pool.Exec(t.Context(), `update memory_entries set review_status = $2 where id = $1`, id, reviewStatus)
		require.NoError(t, err)
	}
	add("review the invoice", "vérifiez la facture", "fr-FR", "approved")
	add("the invoice", "la facture", "fr-FR", "approved")
	add("Payment failed.", "Le paiement a échoué.", "fr-FR", "approved")
	add("Payment", "Paiement", "fr-FR", "approved")
	add("Terms of use", "Conditions d’utilisation", "fr-FR", "approved")
	add("PRIVACY policy", "Politique", "fr-FR", "approved")
	add("late fee", "frais de retard", "fr-FR", "pending")
	add("a warning", "un avis", "fr-FR", "rejected")
	add("a warning", "eine Warnung", "de-DE", "approved")
	add("Pay the invoice today", "Payez la facture aujourd’hui", "fr-FR", "approved")

	// The longest parts that do not overlap, in the order of the string.
	require.Equal(t, []string{"Le paiement a échoué.", "vérifiez la facture"},
		fragmentTargets(editorCatFragments(t, api, scope, "Payment failed. Please review the invoice and pay again.")))
	// Another case is accepted in the first letter only.
	require.Equal(t, []string{"Conditions d’utilisation"},
		fragmentTargets(editorCatFragments(t, api, scope, "Read the terms of use and the privacy policy")))
	// A pending entry is flagged. Rejected ones and other languages are left out.
	fragments := editorCatFragments(t, api, scope, "After that you get a warning and a late fee")
	require.Equal(t, []string{"frais de retard"}, fragmentTargets(fragments))
	require.True(t, fragments[0].NeedsReview)
	require.Equal(t, "Product TM", fragments[0].ContextLabel)
	// Nothing beside an exact match.
	require.Empty(t, editorCatFragments(t, api, scope, "Pay the invoice today"))

	// An approved entry comes before a newer pending one for the same part.
	add("due date", "date d’échéance", "fr-FR", "approved")
	secondID := scope.MustMemory(t, "", "Imported TM")
	mustAttachMemory(t, scope, scope.ProjectID, secondID)
	pending := mustMemoryEntry(t, scope, secondID, "en-US", "fr-FR", "due date", "échéance")
	_, err := scope.Pool.Exec(t.Context(), `update memory_entries set review_status = 'pending', updated_at = now() + interval '1 day' where id = $1`, pending)
	require.NoError(t, err)
	require.Equal(t, []string{"date d’échéance"},
		fragmentTargets(editorCatFragments(t, api, scope, "Check the due date first")))

	_, err = scope.Pool.Exec(t.Context(), `update memories set status = 'archived' where id = $1`, memoryID)
	require.NoError(t, err)
	require.Empty(t, editorCatFragments(t, api, scope, "Send the invoice now please"))
}
