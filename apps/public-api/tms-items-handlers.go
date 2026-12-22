package main

import (
	"errors"
	"net/http"
	"strings"
	"unicode/utf8"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
)

const (
	// maxGlossaryTermLength matches go-svc's term limit. go-svc counts UTF-16 units; runes are
	// never more than those.
	maxGlossaryTermLength = 1000
	maxGlossaryTextLength = 10_000
	maxMemoryTextBytes    = 100_000
	maxMemoryContextBytes = 1_000
)

var tmsItemErrorResponses = []storeErrorResponse{
	{errGlossaryTermNotFound, http.StatusNotFound, "glossary_term_not_found", "Glossary term not found"},
	{errGlossaryConceptNotFound, http.StatusNotFound, "glossary_concept_not_found", "Glossary concept not found"},
	{errGlossaryTermExists, http.StatusConflict, "glossary_term_exists", "The concept already has this term in this locale"},
	{errGlossaryConceptNeedsTerm, http.StatusBadRequest, "invalid_body", "Without conceptId, the term starts a new concept and must be in the glossary's source locale"},
	{errGlossaryNotNative, http.StatusConflict, "glossary_not_native", "Live provider glossaries are edited in the provider"},
	{errGlossaryWriteForbidden, http.StatusForbidden, "forbidden", "The token owner cannot edit this glossary"},
	{errGlossaryProposalsDisabled, http.StatusForbidden, "glossary_proposals_disabled", "This glossary does not accept proposals"},
	{errMemoryEntryNotFound, http.StatusNotFound, "translation_memory_entry_not_found", "Translation memory entry not found"},
}

func writeTMSItemError(w http.ResponseWriter, err error, operation string) {
	for _, response := range tmsItemErrorResponses {
		if errors.Is(err, response.err) {
			writeError(w, response.status, response.code, response.message)
			return
		}
	}
	writeMemoryInterchangeError(w, err, operation)
}

// createGlossaryTerm adds one term to a native glossary: to an existing concept with conceptId, or
// as the source term of a new concept.
func (s apiServer) createGlossaryTerm(w http.ResponseWriter, r *http.Request, glossaryID string) {
	p, ok := s.authenticateWithStore(w, r, "glossaries:write")
	if !ok {
		return
	}
	var body struct {
		ConceptID     *string `json:"conceptId"`
		Locale        string  `json:"locale"`
		Term          string  `json:"term"`
		Description   string  `json:"description"`
		Note          string  `json:"note"`
		PartOfSpeech  string  `json:"partOfSpeech"`
		Status        string  `json:"status"`
		CaseSensitive bool    `json:"caseSensitive"`
		Forbidden     bool    `json:"forbidden"`
		Definition    string  `json:"definition"`
		Subject       string  `json:"subject"`
	}
	if !decodeJSONBody(w, r, &body) {
		return
	}
	input := glossaryTermCreate{
		ConceptID:     trimmedOrNil(body.ConceptID),
		Locale:        strings.TrimSpace(body.Locale),
		Term:          strings.TrimSpace(body.Term),
		Description:   body.Description,
		Note:          body.Note,
		PartOfSpeech:  strings.TrimSpace(body.PartOfSpeech),
		Status:        body.Status,
		CaseSensitive: body.CaseSensitive,
		Forbidden:     body.Forbidden,
		Definition:    body.Definition,
		Subject:       strings.TrimSpace(body.Subject),
	}
	if input.Status == "" {
		input.Status = "preferred"
	}
	textFieldsValid := utf8.RuneCountInString(input.Description) <= maxGlossaryTextLength &&
		utf8.RuneCountInString(input.Note) <= maxGlossaryTextLength &&
		utf8.RuneCountInString(input.Definition) <= maxGlossaryTextLength &&
		len(input.PartOfSpeech) <= 64 && len(input.Subject) <= 256
	if input.Locale == "" || len(input.Locale) > maxLocaleLength || input.Term == "" ||
		utf8.RuneCountInString(input.Term) > maxGlossaryTermLength || !member(input.Status, glossaryTermStatuses...) || !textFieldsValid {
		writeError(w, http.StatusBadRequest, "invalid_body",
			"locale and term are required; status must be preferred, admitted, draft, or obsolete")
		return
	}
	term, err := s.store.createGlossaryTerm(r.Context(), p, glossaryID, input)
	if err != nil {
		writeTMSItemError(w, err, "create glossary term")
		return
	}
	writeJSON(w, http.StatusCreated, struct {
		Term glossaryTerm `json:"term"`
	}{term})
}

func (s apiServer) glossaryTerm(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodDelete) {
		return
	}
	glossaryID, ok := pathID(w, r, "glossaryId")
	if !ok {
		return
	}
	termID, ok := pathID(w, r, "termId")
	if !ok {
		return
	}
	p, ok := s.authenticateWithStore(w, r, "glossaries:write")
	if !ok {
		return
	}
	if err := s.store.deleteGlossaryTerm(r.Context(), p, glossaryID, termID); err != nil {
		writeTMSItemError(w, err, "delete glossary term")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// createMemoryEntry adds a translation unit, or replaces the target text of the unit with the same
// source text, locales and context: 201 for a new unit, 200 for a replaced one.
func (s apiServer) createMemoryEntry(w http.ResponseWriter, r *http.Request, memoryID string) {
	p, ok := s.authenticateWithStore(w, r, "translation-memories:write")
	if !ok {
		return
	}
	var body struct {
		SourceLocale string `json:"sourceLocale"`
		TargetLocale string `json:"targetLocale"`
		SourceText   string `json:"sourceText"`
		TargetText   string `json:"targetText"`
		Context      string `json:"context"`
		ReviewStatus string `json:"reviewStatus"`
	}
	if !decodeJSONBody(w, r, &body) {
		return
	}
	input := memoryEntryCreate{
		SourceLocale: strings.TrimSpace(body.SourceLocale),
		TargetLocale: strings.TrimSpace(body.TargetLocale),
		SourceText:   body.SourceText,
		TargetText:   body.TargetText,
		Context:      strings.TrimSpace(body.Context),
		ReviewStatus: body.ReviewStatus,
	}
	if input.ReviewStatus == "" {
		input.ReviewStatus = memoryinterchange.REVIEW_STATUS_APPROVED
	}
	validLocales := input.SourceLocale != "" && input.TargetLocale != "" && input.SourceLocale != input.TargetLocale &&
		len(input.SourceLocale) <= maxLocaleLength && len(input.TargetLocale) <= maxLocaleLength
	validText := strings.TrimSpace(input.SourceText) != "" && strings.TrimSpace(input.TargetText) != "" &&
		len(input.SourceText) <= maxMemoryTextBytes && len(input.TargetText) <= maxMemoryTextBytes &&
		len(input.Context) <= maxMemoryContextBytes
	validStatus := member(input.ReviewStatus, memoryinterchange.REVIEW_STATUS_APPROVED,
		memoryinterchange.REVIEW_STATUS_PENDING, memoryinterchange.REVIEW_STATUS_REJECTED)
	if !validLocales || !validText || !validStatus {
		writeError(w, http.StatusBadRequest, "invalid_body",
			"sourceLocale, targetLocale, sourceText and targetText are required; reviewStatus must be approved, pending, or rejected")
		return
	}
	entry, created, err := s.store.createMemoryEntry(r.Context(), p, memoryID, input)
	if err != nil {
		writeTMSItemError(w, err, "create translation memory entry")
		return
	}
	status := http.StatusOK
	if created {
		status = http.StatusCreated
	}
	writeJSON(w, status, struct {
		Entry memoryEntry `json:"entry"`
	}{entry})
}

func (s apiServer) memoryEntry(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodDelete) {
		return
	}
	memoryID, ok := pathID(w, r, "memoryId")
	if !ok {
		return
	}
	entryID, ok := pathID(w, r, "entryId")
	if !ok {
		return
	}
	p, ok := s.authenticateWithStore(w, r, "translation-memories:write")
	if !ok {
		return
	}
	if err := s.store.deleteMemoryEntry(r.Context(), p, memoryID, entryID); err != nil {
		writeTMSItemError(w, err, "delete translation memory entry")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// deleteStringTranslation removes a string's translation in one locale.
func (s apiServer) deleteStringTranslation(w http.ResponseWriter, r *http.Request, projectID, stringID, locale string) {
	p, ok := s.authenticateWithStore(w, r, "strings:write")
	if !ok {
		return
	}
	if err := s.store.deleteTranslation(r.Context(), p, projectID, stringID, locale); err != nil {
		writeStoreError(w, err, "delete translation")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// deleteProjectSourceFile removes a source file from its branch with its strings and translations.
func (s apiServer) deleteProjectSourceFile(w http.ResponseWriter, r *http.Request) {
	projectID, ok := pathID(w, r, "projectId")
	if !ok {
		return
	}
	fileID, ok := pathID(w, r, "fileId")
	if !ok {
		return
	}
	p, ok := s.authenticateWithStore(w, r, "files:write")
	if !ok {
		return
	}
	if err := s.store.deleteSourceFile(r.Context(), p, projectID, fileID); err != nil {
		writeSourceFileStoreError(w, err, "delete source file")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
