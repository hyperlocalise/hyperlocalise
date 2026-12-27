package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/keymeta"
	"github.com/hyperlocalise/hyperlocalise/internal/sourcereview"
	"github.com/hyperlocalise/hyperlocalise/internal/sourcetext"
	"github.com/hyperlocalise/hyperlocalise/internal/translationorigin"
)

const (
	maxRequestBodyBytes     = 256 * 1024
	maxTranslationTextBytes = 100_000
	maxSourceTextBytes      = 100_000
	maxLocaleLength         = 64
	maxStringBatchBodyBytes = 16 << 20
)

var translationStatuses = []string{"draft", "needs_review", "approved", "rejected"}

type storeErrorResponse struct {
	err     error
	status  int
	code    string
	message string
}

var storeErrorResponses = []storeErrorResponse{
	{errScreenshotBranchNotFound, http.StatusNotFound, "branch_not_found", "Branch not found"},
	{errProjectNotFound, http.StatusNotFound, "project_not_found", "Project not found"},
	{errStringNotFound, http.StatusNotFound, "string_not_found", "String not found"},
	{errTranslationNotFound, http.StatusNotFound, "translation_not_found", "Translation not found"},
	{errGlossaryNotFound, http.StatusNotFound, "glossary_not_found", "Glossary not found"},
	{errMemoryNotFound, http.StatusNotFound, "translation_memory_not_found", "Translation memory not found"},
	{errSourceFileNotFound, http.StatusBadRequest, "invalid_file_path", "filePath does not match a project source file"},
	{errProjectNotNative, http.StatusConflict, "project_not_native", "Strings of external TMS projects are managed in the provider"},
	{errStringKeyConflict, http.StatusConflict, "string_key_conflict", "A string with this key already exists"},
	{errLocaleNotInProject, http.StatusBadRequest, "invalid_locale", "Locale is not a target locale of the project"},
	{errSegmentLocked, http.StatusConflict, "segment_locked", "Segment is locked"},
	{errSourceReviewPending, http.StatusConflict, sourcereview.PendingCode, sourcereview.PendingMessage},
	{errSourceTextNotEditable, http.StatusConflict, "source_text_not_editable", "This string's source text comes from its file: the project's 'Allow source text editing' setting is off, the string is hidden, or the file isn't a JSON, JSONC or ARB file uploaded by people or synced from a repository (an integration's file, or one uploaded before that was recorded, isn't editable until uploaded again)"},
	{errSourceTextInvalid, http.StatusBadRequest, "invalid_source_text", "sourceText may not hold control characters U+001E or U+0000"},
	{errSourceTextForbidden, http.StatusForbidden, "source_text_forbidden", "Only admins, localization managers and developers can change the source text of strings in files"},
	{errTranslationTooLong, http.StatusUnprocessableEntity, "translation_too_long", "Translation exceeds the string max length"},
	{errQAMustFixFailed, http.StatusUnprocessableEntity, "qa_must_fix_failed", "Translation fails a QA check the project requires fixing"},
	{errApprovalForbidden, http.StatusForbidden, "forbidden", "Missing required permission: translations:approve"},
	{errLocaleForbidden, http.StatusForbidden, "locale_forbidden", "This project is shared with you for other languages"},
	{errOutsideAssignedTask, http.StatusForbidden, "outside_assigned_task", "This string is not part of an open job of yours in this language"},
	{errProtectedBranch, http.StatusConflict, "protected_branch", "This branch is protected"},
	{errTooManyCustomMetadata, http.StatusBadRequest, "invalid_custom_metadata", "A string can hold at most 50 customMetadata keys"},
}

// write answers with the response. A 5xx also puts its cause on the access line.
func (e storeErrorResponse) write(w http.ResponseWriter, err error, operation string) {
	if e.status >= http.StatusInternalServerError {
		logRequestFailure(w, "store_request_failed", operation, err)
	}
	writeError(w, e.status, e.code, e.message)
}

func writeStoreError(w http.ResponseWriter, err error, operation string) {
	for _, response := range storeErrorResponses {
		if errors.Is(err, response.err) {
			writeError(w, response.status, response.code, response.message)
			return
		}
	}
	logRequestFailure(w, "store_request_failed", operation, err)
	writeError(w, http.StatusServiceUnavailable, "service_unavailable", "Resource storage is temporarily unavailable")
}

func (s apiServer) projectLocales(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodGet) {
		return
	}
	projectID, ok := pathID(w, r, "projectId")
	if !ok {
		return
	}
	p, ok := s.authenticateWithStore(w, r, "strings:read")
	if !ok {
		return
	}
	locales, err := s.store.getProjectLocales(r.Context(), p, projectID)
	if err != nil {
		writeStoreError(w, err, "get project locales")
		return
	}
	writeJSON(w, http.StatusOK, locales)
}

func (s apiServer) projectStrings(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodGet, http.MethodPost) {
		return
	}
	projectID, ok := pathID(w, r, "projectId")
	if !ok {
		return
	}
	if r.Method == http.MethodPost {
		s.createString(w, r, projectID)
		return
	}
	p, ok := s.authenticateWithStore(w, r, "strings:read")
	if !ok {
		return
	}
	values := r.URL.Query()
	page, valid := parsePagination(w, values, 50)
	if !valid {
		return
	}
	keys := values["key"]
	filters := stringFilters{
		Keys:     keys,
		Tags:     values["tag"],
		Search:   strings.TrimSpace(values.Get("search")),
		FilePath: strings.TrimSpace(values.Get("filePath")),
	}
	includeHidden := values.Get("includeHidden")
	filters.IncludeHidden = includeHidden == "true"
	validKeys := len(keys) <= 100
	for _, key := range keys {
		validKeys = validKeys && key != "" && len(key) <= 1000
	}
	if !member(includeHidden, "", "true", "false") || len(filters.Search) > 200 || len(filters.FilePath) > 2048 || !validKeys ||
		!keymeta.ValidTags(filters.Tags, maxTagFilters) {
		writeError(w, http.StatusBadRequest, "invalid_query", "One or more query filters are invalid")
		return
	}
	list := stringCursors(projectID, filters)
	cursor, valid := list.parse(w, values.Get("cursor"), &page)
	if !valid {
		return
	}
	filters.Limit, filters.Offset, filters.Cursor = cursor.limit(page), page.Offset, cursor
	items, total, err := s.store.listStrings(r.Context(), p, projectID, filters)
	if err != nil {
		writeStoreError(w, err, "list strings")
		return
	}
	items, page = list.finish(items, total, page, cursor)
	writeJSON(w, http.StatusOK, struct {
		Strings    []translationString `json:"strings"`
		Pagination pagination          `json:"pagination"`
	}{items, page})
}

type stringCreateBody struct {
	Key        string  `json:"key"`
	SourceText string  `json:"sourceText"`
	Context    *string `json:"context"`
	Type       *string `json:"type"`
	MaxLength  *int    `json:"maxLength"`
	Hidden     bool    `json:"hidden"`
	FilePath   *string `json:"filePath"`
	// CustomMetadata is the caller's own text on the string, by key.
	CustomMetadata map[string]string `json:"customMetadata"`
}

func (s apiServer) createString(w http.ResponseWriter, r *http.Request, projectID string) {
	p, ok := s.authenticateWithStore(w, r, "strings:write")
	if !ok {
		return
	}
	var body stringCreateBody
	if !decodeJSONBody(w, r, &body) {
		return
	}
	input := stringCreate{
		Key:        strings.TrimSpace(body.Key),
		SourceText: strings.TrimSpace(body.SourceText),
		Context:    trimmedOrNil(body.Context),
		Type:       trimmedOrNil(body.Type),
		MaxLength:  body.MaxLength,
		Hidden:     body.Hidden,
		FilePath:   trimmedOrNil(body.FilePath),
		// Custom metadata is kept exactly as sent.
		CustomMetadata: body.CustomMetadata,
	}
	if input.Key == "" || len(input.Key) > 1000 || input.SourceText == "" || len(input.SourceText) > maxSourceTextBytes ||
		!validOptionalText(input.Context, 10_000) || !validOptionalText(input.Type, 64) ||
		!validOptionalText(input.FilePath, 2048) || !validMaxLength(input.MaxLength) || !validCustomMetadata(input.CustomMetadata) {
		writeError(w, http.StatusBadRequest, "invalid_body", "key and sourceText are required; context, type, maxLength, filePath, or customMetadata is invalid")
		return
	}
	if !sourcetext.ValidText(input.SourceText) {
		writeStoreError(w, errSourceTextInvalid, "create string")
		return
	}
	item, err := s.store.createString(r.Context(), p, projectID, input)
	if err != nil {
		writeStoreError(w, err, "create string")
		return
	}
	writeJSON(w, http.StatusCreated, struct {
		String translationString `json:"string"`
	}{item})
}

func (s apiServer) projectString(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodGet, http.MethodPatch, http.MethodDelete) {
		return
	}
	projectID, ok := pathID(w, r, "projectId")
	if !ok {
		return
	}
	stringID, ok := pathID(w, r, "stringId")
	if !ok {
		return
	}
	permission := "strings:read"
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		permission = "strings:write"
	}
	p, ok := s.authenticateWithStore(w, r, permission)
	if !ok {
		return
	}
	switch r.Method {
	case http.MethodDelete:
		if err := s.store.deleteString(r.Context(), p, projectID, stringID); err != nil {
			writeStoreError(w, err, "delete string")
			return
		}
		w.WriteHeader(http.StatusNoContent)
		return
	case http.MethodPatch:
		var body struct {
			SourceText   *string        `json:"sourceText"`
			Context      optionalString `json:"context"`
			MaxLength    optionalInt    `json:"maxLength"`
			Hidden       *bool          `json:"hidden"`
			KeepApproved bool           `json:"keepApproved"`
			// CustomMetadata is a merge patch: a string sets the key, null removes it.
			CustomMetadata map[string]*string `json:"customMetadata"`
		}
		if !decodeJSONBody(w, r, &body) {
			return
		}
		body.Context.Value = trimmedOrNil(body.Context.Value)
		if body.SourceText != nil {
			trimmed := strings.TrimSpace(*body.SourceText)
			body.SourceText = &trimmed
		}
		empty := body.SourceText == nil && !body.Context.Set && !body.MaxLength.Set && body.Hidden == nil && len(body.CustomMetadata) == 0
		if empty || (body.SourceText != nil && (*body.SourceText == "" || len(*body.SourceText) > maxSourceTextBytes)) ||
			!validOptionalText(body.Context.Value, 10_000) || !validMaxLength(body.MaxLength.Value) ||
			!validCustomMetadataPatch(body.CustomMetadata) {
			writeError(w, http.StatusBadRequest, "invalid_body", "Provide sourceText, context, maxLength, hidden, or customMetadata with valid values")
			return
		}
		item, err := s.store.updateString(r.Context(), p, projectID, stringID, stringPatch(body))
		if err != nil {
			writeStoreError(w, err, "update string")
			return
		}
		writeJSON(w, http.StatusOK, struct {
			String translationString `json:"string"`
		}{item})
	default:
		item, err := s.store.getString(r.Context(), p, projectID, stringID)
		if err != nil {
			writeStoreError(w, err, "get string")
			return
		}
		writeJSON(w, http.StatusOK, struct {
			String translationString `json:"string"`
		}{item})
	}
}

func (s apiServer) stringTranslations(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodGet) {
		return
	}
	projectID, ok := pathID(w, r, "projectId")
	if !ok {
		return
	}
	stringID, ok := pathID(w, r, "stringId")
	if !ok {
		return
	}
	p, ok := s.authenticateWithStore(w, r, "strings:read")
	if !ok {
		return
	}
	items, err := s.store.listStringTranslations(r.Context(), p, projectID, stringID)
	if err != nil {
		writeStoreError(w, err, "list string translations")
		return
	}
	writeJSON(w, http.StatusOK, struct {
		Translations []translationRecord `json:"translations"`
	}{items})
}

func (s apiServer) stringTranslation(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodGet, http.MethodPut, http.MethodDelete) {
		return
	}
	projectID, ok := pathID(w, r, "projectId")
	if !ok {
		return
	}
	stringID, ok := pathID(w, r, "stringId")
	if !ok {
		return
	}
	locale, ok := pathID(w, r, "locale")
	if !ok {
		return
	}
	if len(locale) > maxLocaleLength {
		writeError(w, http.StatusBadRequest, "invalid_locale", "Locale is not a target locale of the project")
		return
	}
	if r.Method == http.MethodDelete {
		s.deleteStringTranslation(w, r, projectID, stringID, locale)
		return
	}
	if r.Method != http.MethodPut {
		p, ok := s.authenticateWithStore(w, r, "strings:read")
		if !ok {
			return
		}
		item, err := s.store.getStringTranslation(r.Context(), p, projectID, stringID, locale)
		if err != nil {
			writeStoreError(w, err, "get translation")
			return
		}
		writeJSON(w, http.StatusOK, struct {
			Translation translationRecord `json:"translation"`
		}{item})
		return
	}
	p, ok := s.authenticateWithStore(w, r, "strings:write")
	if !ok {
		return
	}
	var body struct {
		Text   *string `json:"text"`
		Status string  `json:"status"`
		Origin string  `json:"origin"`
	}
	if !decodeJSONBody(w, r, &body) {
		return
	}
	if body.Status == "" {
		body.Status = "draft"
	}
	if body.Text == nil || len(*body.Text) > maxTranslationTextBytes || !member(body.Status, translationStatuses...) {
		writeError(w, http.StatusBadRequest, "invalid_body", "text is required and status must be draft, needs_review, approved, or rejected")
		return
	}
	if (body.Status == "approved" || body.Status == "rejected") && !contains(p.Permissions, "translations:approve") {
		writeError(w, http.StatusForbidden, "forbidden", "Missing required permission: translations:approve")
		return
	}
	if body.Origin != "" && !translationorigin.Valid(body.Origin) {
		writeError(w, http.StatusBadRequest, "invalid_body", "origin must be machine, machine_post_edited, memory, human, or unknown")
		return
	}
	item, err := s.store.putTranslation(r.Context(), p, projectID, stringID, locale, translationWrite{Text: *body.Text, Status: body.Status, Origin: body.Origin})
	if err != nil {
		writeStoreError(w, err, "save translation")
		return
	}
	writeJSON(w, http.StatusOK, struct {
		Translation translationRecord `json:"translation"`
	}{item})
}

func (s apiServer) projectTranslations(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodGet) {
		return
	}
	projectID, ok := pathID(w, r, "projectId")
	if !ok {
		return
	}
	p, ok := s.authenticateWithStore(w, r, "strings:read")
	if !ok {
		return
	}
	values := r.URL.Query()
	page, valid := parsePagination(w, values, 50)
	if !valid {
		return
	}
	filters := translationFilters{
		Locale: strings.TrimSpace(values.Get("locale")),
		Status: values.Get("status"),
		Origin: values.Get("origin"),
		Keys:   values["key"],
	}
	includeHidden := values.Get("includeHidden")
	filters.IncludeHidden = includeHidden == "true"
	validSince := true
	if since := values.Get("updatedSince"); since != "" {
		parsed, err := time.Parse(time.RFC3339, since)
		filters.UpdatedSince, validSince = &parsed, err == nil
	}
	if !member(includeHidden, "", "true", "false") || len(filters.Locale) > maxLocaleLength ||
		(filters.Status != "" && !member(filters.Status, translationStatuses...)) ||
		(filters.Origin != "" && !translationorigin.Valid(filters.Origin)) ||
		!validKeyNames(filters.Keys, 100) || !validSince {
		writeError(w, http.StatusBadRequest, "invalid_query", "One or more query filters are invalid")
		return
	}
	list := translationCursors(projectID, filters)
	cursor, valid := list.parse(w, values.Get("cursor"), &page)
	if !valid {
		return
	}
	filters.Limit, filters.Offset, filters.Cursor = cursor.limit(page), page.Offset, cursor
	items, total, err := s.store.listTranslations(r.Context(), p, projectID, filters)
	if err != nil {
		writeStoreError(w, err, "list translations")
		return
	}
	items, page = list.finish(items, total, page, cursor)
	writeJSON(w, http.StatusOK, struct {
		Translations []translationRecord `json:"translations"`
		Pagination   pagination          `json:"pagination"`
	}{items, page})
}

func (s apiServer) glossaries(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodGet) {
		return
	}
	p, ok := s.authenticateWithStore(w, r, "glossaries:read")
	if !ok {
		return
	}
	page, valid := parsePagination(w, r.URL.Query(), 25)
	if !valid {
		return
	}
	items, total, err := s.store.listGlossaries(r.Context(), p, page.Limit, page.Offset)
	if err != nil {
		writeStoreError(w, err, "list glossaries")
		return
	}
	page.Total = total
	writeJSON(w, http.StatusOK, struct {
		Glossaries []glossary `json:"glossaries"`
		Pagination pagination `json:"pagination"`
	}{items, page})
}

func (s apiServer) glossary(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodGet) {
		return
	}
	glossaryID, ok := pathID(w, r, "glossaryId")
	if !ok {
		return
	}
	p, ok := s.authenticateWithStore(w, r, "glossaries:read")
	if !ok {
		return
	}
	item, err := s.store.getGlossary(r.Context(), p, glossaryID)
	if err != nil {
		writeStoreError(w, err, "get glossary")
		return
	}
	writeJSON(w, http.StatusOK, struct {
		Glossary glossary `json:"glossary"`
	}{item})
}

func (s apiServer) glossaryTerms(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodGet, http.MethodPost) {
		return
	}
	glossaryID, ok := pathID(w, r, "glossaryId")
	if !ok {
		return
	}
	if r.Method == http.MethodPost {
		s.createGlossaryTerm(w, r, glossaryID)
		return
	}
	p, ok := s.authenticateWithStore(w, r, "glossaries:read")
	if !ok {
		return
	}
	values := r.URL.Query()
	page, valid := parsePagination(w, values, 50)
	if !valid {
		return
	}
	filters := glossaryTermFilters{
		Locale: strings.TrimSpace(values.Get("locale")),
		Search: strings.TrimSpace(values.Get("search")),
		Limit:  page.Limit,
		Offset: page.Offset,
	}
	if len(filters.Locale) > maxLocaleLength || len(filters.Search) > 200 {
		writeError(w, http.StatusBadRequest, "invalid_query", "One or more query filters are invalid")
		return
	}
	items, total, err := s.store.listGlossaryTerms(r.Context(), p, glossaryID, filters)
	if err != nil {
		writeStoreError(w, err, "list glossary terms")
		return
	}
	page.Total = total
	writeJSON(w, http.StatusOK, struct {
		Terms      []glossaryTerm `json:"terms"`
		Pagination pagination     `json:"pagination"`
	}{items, page})
}

func (s apiServer) memories(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodGet) {
		return
	}
	p, ok := s.authenticateWithStore(w, r, "translation-memories:read")
	if !ok {
		return
	}
	page, valid := parsePagination(w, r.URL.Query(), 25)
	if !valid {
		return
	}
	items, total, err := s.store.listMemories(r.Context(), p, page.Limit, page.Offset)
	if err != nil {
		writeStoreError(w, err, "list translation memories")
		return
	}
	page.Total = total
	writeJSON(w, http.StatusOK, struct {
		TranslationMemories []translationMemory `json:"translationMemories"`
		Pagination          pagination          `json:"pagination"`
	}{items, page})
}

func (s apiServer) memory(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodGet) {
		return
	}
	memoryID, ok := pathID(w, r, "memoryId")
	if !ok {
		return
	}
	p, ok := s.authenticateWithStore(w, r, "translation-memories:read")
	if !ok {
		return
	}
	item, err := s.store.getMemory(r.Context(), p, memoryID)
	if err != nil {
		writeStoreError(w, err, "get translation memory")
		return
	}
	writeJSON(w, http.StatusOK, struct {
		TranslationMemory translationMemory `json:"translationMemory"`
	}{item})
}

func (s apiServer) memoryEntries(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodGet, http.MethodPost) {
		return
	}
	memoryID, ok := pathID(w, r, "memoryId")
	if !ok {
		return
	}
	if r.Method == http.MethodPost {
		s.createMemoryEntry(w, r, memoryID)
		return
	}
	p, ok := s.authenticateWithStore(w, r, "translation-memories:read")
	if !ok {
		return
	}
	values := r.URL.Query()
	page, valid := parsePagination(w, values, 50)
	if !valid {
		return
	}
	filters := memoryEntryFilters{
		SourceLocale: strings.TrimSpace(values.Get("sourceLocale")),
		TargetLocale: strings.TrimSpace(values.Get("targetLocale")),
		Search:       strings.TrimSpace(values.Get("search")),
	}
	if len(filters.SourceLocale) > maxLocaleLength || len(filters.TargetLocale) > maxLocaleLength || len(filters.Search) > 200 {
		writeError(w, http.StatusBadRequest, "invalid_query", "One or more query filters are invalid")
		return
	}
	list := memoryEntryCursors(memoryID, filters)
	cursor, valid := list.parse(w, values.Get("cursor"), &page)
	if !valid {
		return
	}
	filters.Limit, filters.Offset, filters.Cursor = cursor.limit(page), page.Offset, cursor
	items, total, err := s.store.listMemoryEntries(r.Context(), p, memoryID, filters)
	if err != nil {
		writeStoreError(w, err, "list translation memory entries")
		return
	}
	items, page = list.finish(items, total, page, cursor)
	writeJSON(w, http.StatusOK, struct {
		Entries    []memoryEntry `json:"entries"`
		Pagination pagination    `json:"pagination"`
	}{items, page})
}

func (s apiServer) authenticateWithStore(w http.ResponseWriter, r *http.Request, permission string) (principal, bool) {
	p, ok := s.authenticate(w, r, permission)
	if !ok {
		return principal{}, false
	}
	if s.store == nil {
		writeError(w, http.StatusServiceUnavailable, "service_unavailable", "Resource storage is unavailable")
		return principal{}, false
	}
	return p, true
}

// authenticateSourceFileWriter admits a key that may write files and whose owner's role may change
// projects: admins, localization managers and developers. Source files are the project's content,
// so the app holds uploading, moving and deleting them to the same roles.
func (s apiServer) authenticateSourceFileWriter(w http.ResponseWriter, r *http.Request) (principal, bool) {
	p, ok := s.authenticateWithStore(w, r, "files:write")
	if !ok {
		return principal{}, false
	}
	if !contains(p.Permissions, "projects:write") {
		writeError(w, http.StatusForbidden, "forbidden", "Missing required role permission: projects:write")
		return principal{}, false
	}
	return p, true
}

// allowMethods accepts the listed methods, and HEAD wherever GET is allowed.
func allowMethods(w http.ResponseWriter, r *http.Request, methods ...string) bool {
	allowed := make([]string, 0, len(methods)+1)
	for _, method := range methods {
		allowed = append(allowed, method)
		if method == http.MethodGet {
			allowed = append(allowed, http.MethodHead)
		}
	}
	if contains(allowed, r.Method) {
		return true
	}
	allow := strings.Join(allowed, ", ")
	w.Header().Set("Allow", allow)
	writeError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Use "+allow)
	return false
}

func pathID(w http.ResponseWriter, r *http.Request, name string) (string, bool) {
	value := r.PathValue(name)
	if value == "" || len(value) > 128 {
		writeError(w, http.StatusNotFound, "not_found", "Route not found")
		return "", false
	}
	return value, true
}

func decodeJSONBody(w http.ResponseWriter, r *http.Request, dst any) bool {
	return decodeJSONBodyLimit(w, r, dst, maxRequestBodyBytes)
}

func decodeJSONBodyLimit(w http.ResponseWriter, r *http.Request, dst any, limit int64) bool {
	mediaType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || mediaType != "application/json" {
		writeError(w, http.StatusUnsupportedMediaType, "unsupported_media_type", "Use Content-Type: application/json")
		return false
	}
	raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, limit))
	if err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			writeError(w, http.StatusRequestEntityTooLarge, "body_too_large", "Request body is too large")
			return false
		}
		writeError(w, http.StatusBadRequest, "invalid_body", "Request body must be a valid JSON object")
		return false
	}
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(dst); err != nil {
		writeDecodeError(w, err, dst, raw)
		return false
	}
	if err := decoder.Decode(&struct{}{}); !errors.Is(err, io.EOF) {
		writeError(w, http.StatusBadRequest, "invalid_body", "Request body must contain a single JSON object")
		return false
	}
	return true
}

// optionalString tells an omitted field from an explicit null.
type optionalString struct {
	Set   bool
	Value *string
}

func (o *optionalString) UnmarshalJSON(data []byte) error {
	o.Set = true
	return json.Unmarshal(data, &o.Value)
}

// optionalInt tells an omitted field from an explicit null.
type optionalInt struct {
	Set   bool
	Value *int
}

func (o *optionalInt) UnmarshalJSON(data []byte) error {
	o.Set = true
	return json.Unmarshal(data, &o.Value)
}

func trimmedOrNil(value *string) *string {
	if value == nil {
		return nil
	}
	trimmed := strings.TrimSpace(*value)
	if trimmed == "" {
		return nil
	}
	return &trimmed
}

func validOptionalText(value *string, maxLength int) bool {
	return value == nil || len(*value) <= maxLength
}

func validMaxLength(value *int) bool {
	return value == nil || (*value >= 1 && *value <= 100_000)
}
