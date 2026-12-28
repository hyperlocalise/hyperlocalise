package main

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

type editorCatConcordanceSearchResponse struct {
	TranslationMemoryEntries []editorCatTmSearchEntry         `json:"translationMemoryEntries"`
	GlossaryTerms            []editorCatGlossarySearchTerm    `json:"glossaryTerms"`
	TranslatedStrings        []editorCatTranslatedStringMatch `json:"translatedStrings"`
}

func searchEditorCatConcordance(t *testing.T, api *editorCatAPI, scope *testenv.Scope, body string) (int, editorCatConcordanceSearchResponse) {
	t.Helper()
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/concordance-search"), body)
	var got editorCatConcordanceSearchResponse
	if rec.Code == http.StatusOK {
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &got))
	}
	return rec.Code, got
}

func searchEditorCatTm(t *testing.T, api *editorCatAPI, scope *testenv.Scope, body string) (int, []editorCatTmSearchEntry) {
	t.Helper()
	code, got := searchEditorCatConcordance(t, api, scope, body)
	return code, got.TranslationMemoryEntries
}

func editorCatTmSearchTargets(entries []editorCatTmSearchEntry) []string {
	targets := make([]string, 0, len(entries))
	for _, entry := range entries {
		targets = append(targets, entry.TargetText)
	}
	return targets
}

func TestEditorCatTmSearchFindsPhrasesInSourceOrTarget(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	memoryID := scope.MustMemory(t, "", "Product TM")
	mustAttachMemory(t, scope, scope.ProjectID, memoryID)
	saveID := mustMemoryEntry(t, scope, memoryID, "en", "fr", "Save your changes", "Enregistrez vos modifications")
	mustMemoryEntry(t, scope, memoryID, "en", "fr", "100% done", "Terminé à 100 %")
	mustMemoryEntry(t, scope, memoryID, "en", "fr", "保存して続行", "Enregistrer et continuer")
	mustMemoryEntry(t, scope, memoryID, "en", "de", "Save your changes", "Änderungen speichern")
	_, err := scope.Pool.Exec(t.Context(), `update users set first_name='Ada', last_name='Lovelace' where id=$1`, scope.UserID)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `update memory_entries set modified_by_user_id=$2 where id=$1`, saveID, scope.UserID)
	require.NoError(t, err)

	code, entries := searchEditorCatTm(t, api, scope, `{"sourceLocale":"en","targetLocale":"fr","query":"your chan"}`)
	require.Equal(t, http.StatusOK, code)
	require.Equal(t, []string{"Enregistrez vos modifications"}, editorCatTmSearchTargets(entries))
	require.Equal(t, "Product TM", entries[0].MemoryName)
	require.Equal(t, "fr", entries[0].TargetLocale)
	require.NotEmpty(t, entries[0].UpdatedAt)
	require.NotNil(t, entries[0].ModifiedByName)
	require.Equal(t, "Ada Lovelace", *entries[0].ModifiedByName)

	_, entries = searchEditorCatTm(t, api, scope, `{"sourceLocale":"en","targetLocale":"fr","query":"vos modif","scope":"source"}`)
	require.Empty(t, entries)
	_, entries = searchEditorCatTm(t, api, scope, `{"sourceLocale":"en","targetLocale":"fr","query":"VOS MODIF","scope":"target"}`)
	require.Len(t, entries, 1)

	// LIKE wildcards are matched literally, and unspaced scripts match inside a word.
	_, entries = searchEditorCatTm(t, api, scope, `{"sourceLocale":"en","targetLocale":"fr","query":"100%"}`)
	require.Equal(t, []string{"Terminé à 100 %"}, editorCatTmSearchTargets(entries))
	_, entries = searchEditorCatTm(t, api, scope, `{"sourceLocale":"en","targetLocale":"fr","query":"_"}`)
	require.Empty(t, entries)
	_, entries = searchEditorCatTm(t, api, scope, `{"sourceLocale":"en","targetLocale":"fr","query":"して続"}`)
	require.Equal(t, []string{"Enregistrer et continuer"}, editorCatTmSearchTargets(entries))
}

func TestEditorCatTmSearchSkipsUnattachedAndRejectedEntries(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	attached := scope.MustMemory(t, "", "Product TM")
	mustAttachMemory(t, scope, scope.ProjectID, attached)
	rejectedID := mustMemoryEntry(t, scope, attached, "en", "fr", "Hello there", "Salut")
	_, err := scope.Pool.Exec(t.Context(), `update memory_entries set review_status='rejected' where id=$1`, rejectedID)
	require.NoError(t, err)
	mustMemoryEntry(t, scope, scope.MustMemory(t, "", "Other TM"), "en", "fr", "Hello there", "Bonjour")

	code, entries := searchEditorCatTm(t, api, scope, `{"sourceLocale":"en","targetLocale":"fr","query":"Hello"}`)
	require.Equal(t, http.StatusOK, code)
	require.Empty(t, entries)
}

// Pending entries, such as an imported TMX not yet approved, are found but flagged.
func TestEditorCatTmSearchFlagsPendingEntries(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	attached := scope.MustMemory(t, "", "Product TM")
	mustAttachMemory(t, scope, scope.ProjectID, attached)
	pendingID := mustMemoryEntry(t, scope, attached, "en", "fr", "Hello there", "Salut")
	_, err := scope.Pool.Exec(t.Context(), `update memory_entries set review_status='pending' where id=$1`, pendingID)
	require.NoError(t, err)

	code, entries := searchEditorCatTm(t, api, scope, `{"sourceLocale":"en","targetLocale":"fr","query":"Hello"}`)
	require.Equal(t, http.StatusOK, code)
	require.Len(t, entries, 1)
	require.True(t, entries[0].NeedsReview)
}

func TestEditorCatTmSearchRejectsInvalidPayloads(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	for _, body := range []string{
		`{"sourceLocale":"en","targetLocale":"fr","query":"   "}`,
		`{"sourceLocale":"","targetLocale":"fr","query":"Hello"}`,
		`{"sourceLocale":"en","targetLocale":"fr","query":"Hello","scope":"key"}`,
	} {
		code, _ := searchEditorCatTm(t, api, scope, body)
		require.Equal(t, http.StatusBadRequest, code, body)
	}
}

func TestEditorCatConcordanceSearchFindsGlossaryTerms(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	glossaryID := scope.MustGlossary(t, "", "Product terms", "en")
	mustAttachGlossary(t, scope, scope.ProjectID, glossaryID)
	saveID := mustGlossaryConcept(t, scope, glossaryID, "Save", "", "")
	mustGlossaryTerm(t, scope, glossaryID, saveID, "en", "Save draft")
	mustGlossaryTerm(t, scope, glossaryID, saveID, "fr", "Enregistrer le brouillon")
	untranslatedID := mustGlossaryConcept(t, scope, glossaryID, "Dashboard", "", "")
	mustGlossaryTerm(t, scope, glossaryID, untranslatedID, "en", "Dashboard")
	mustSetGlossaryIcon(t, scope, glossaryID, `{"type":"emoji","emoji":"🛒","color":"mint"}`)
	unattached := scope.MustGlossary(t, "", "Other terms", "en")
	otherID := mustGlossaryConcept(t, scope, unattached, "Save", "", "")
	mustGlossaryTerm(t, scope, unattached, otherID, "en", "Save draft")

	_, got := searchEditorCatConcordance(t, api, scope, `{"sourceLocale":"en","targetLocale":"fr","query":"save"}`)
	require.Equal(t, []editorCatGlossarySearchTerm{{
		ConceptID:    saveID,
		GlossaryID:   glossaryID,
		GlossaryName: "Product terms",
		GlossaryIcon: &projectIcon{Type: "emoji", Emoji: "🛒", Color: "mint"},
		SourceTerm:   "Save draft",
		TargetTerm:   "Enregistrer le brouillon",
	}}, got.GlossaryTerms)

	_, got = searchEditorCatConcordance(t, api, scope, `{"sourceLocale":"en","targetLocale":"fr","query":"brouillon","scope":"source"}`)
	require.Empty(t, got.GlossaryTerms)
	_, got = searchEditorCatConcordance(t, api, scope, `{"sourceLocale":"en","targetLocale":"fr","query":"brouillon","scope":"target"}`)
	require.Len(t, got.GlossaryTerms, 1)

	// A term with no translation yet is still found by its source text.
	_, got = searchEditorCatConcordance(t, api, scope, `{"sourceLocale":"en","targetLocale":"fr","query":"dash"}`)
	require.Len(t, got.GlossaryTerms, 1)
	require.Equal(t, "", got.GlossaryTerms[0].TargetTerm)
}

func TestEditorCatConcordanceSearchFindsTranslatedStrings(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	saveKey := mustEditorCatKey(t, scope, fileID, "save", "Save your changes")
	mustEditorCatTranslation(t, scope, saveKey, "fr", "Enregistrez vos modifications", "approved")
	mustEditorCatTranslation(t, scope, saveKey, "de", "Änderungen speichern", "approved")
	// The same string and translation on another branch is one result.
	branchFileID := mustEditorCatSourceFileOnBranch(t, scope, "a.json", "feature")
	branchKey := mustEditorCatBranchKey(t, scope, branchFileID, "feature", "save", "Save your changes")
	mustEditorCatTranslation(t, scope, branchKey, "fr", "Enregistrez vos modifications", "draft")
	untranslated := mustEditorCatKey(t, scope, fileID, "cancel", "Cancel your changes")
	mustEditorCatTranslation(t, scope, untranslated, "fr", "  ", "draft")
	hidden := mustEditorCatKey(t, scope, fileID, "hidden", "Hidden changes")
	mustEditorCatTranslation(t, scope, hidden, "fr", "Modifications masquées", "approved")
	_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set is_hidden=true where id=$1`, hidden)
	require.NoError(t, err)
	welcome := mustEditorCatKey(t, scope, fileID, "greeting.title", "Welcome")
	mustEditorCatTranslation(t, scope, welcome, "fr", "Bienvenue", "approved")

	_, got := searchEditorCatConcordance(t, api, scope, `{"sourceLocale":"en","targetLocale":"fr","query":"changes"}`)
	require.Len(t, got.TranslatedStrings, 1)
	require.Equal(t, "Save your changes", got.TranslatedStrings[0].SourceText)
	require.Equal(t, "Enregistrez vos modifications", got.TranslatedStrings[0].TargetText)
	require.Equal(t, "save", got.TranslatedStrings[0].Key)

	_, got = searchEditorCatConcordance(t, api, scope, `{"sourceLocale":"en","targetLocale":"fr","query":"vos modif","scope":"source"}`)
	require.Empty(t, got.TranslatedStrings)
	_, got = searchEditorCatConcordance(t, api, scope, `{"sourceLocale":"en","targetLocale":"fr","query":"vos modif","scope":"target"}`)
	require.Len(t, got.TranslatedStrings, 1)
	// The key name alone is not a source text match.
	_, got = searchEditorCatConcordance(t, api, scope, `{"sourceLocale":"en","targetLocale":"fr","query":"greeting","scope":"source"}`)
	require.Empty(t, got.TranslatedStrings)
	_, got = searchEditorCatConcordance(t, api, scope, `{"sourceLocale":"en","targetLocale":"fr","query":"Welcome","scope":"source"}`)
	require.Len(t, got.TranslatedStrings, 1)
}

func TestEditorCatTmSearchUsesFullText(t *testing.T) {
	require.True(t, editorCatTmSearchUsesFullText("Save your changes"))
	require.True(t, editorCatTmSearchUsesFullText("Enregistrez à 100"))
	require.False(t, editorCatTmSearchUsesFullText("100%"))
	require.False(t, editorCatTmSearchUsesFullText("e.g."))
	require.False(t, editorCatTmSearchUsesFullText("保存"))
	require.False(t, editorCatTmSearchUsesFullText("   "))
}
