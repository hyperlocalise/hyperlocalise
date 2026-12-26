package main

import (
	"errors"
	"net/http"
	"strings"
	"unicode/utf8"

	"github.com/hyperlocalise/hyperlocalise/internal/nativejob"
)

func writeSourceFileStoreError(w http.ResponseWriter, err error, operation string) {
	switch {
	case errors.Is(err, errProjectSourceFileNotFound):
		writeError(w, http.StatusNotFound, "source_file_not_found", "Source file not found")
	case errors.Is(err, errSourcePathTaken):
		writeError(w, http.StatusConflict, "source_path_taken", "Another file is already at that path")
	case errors.Is(err, errSourcePathFormatMismatch):
		writeError(w, http.StatusBadRequest, "source_path_format_mismatch", "The new path must keep the file's format")
	case errors.Is(err, errSourceFileConnectorSynced):
		writeError(w, http.StatusConflict, "source_file_connector_synced", "This file is kept in sync with a connected app, so it can't be renamed or moved here")
	default:
		writeBranchStoreError(w, err, operation)
	}
}

// projectSourceFiles lists a project's tracked source files with their import settings. path and
// branch narrow the list to an exact match.
func (s apiServer) projectSourceFiles(w http.ResponseWriter, r *http.Request) {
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
	filters := sourceFileFilters{
		Branch: strings.TrimSpace(values.Get("branch")),
		Path:   strings.TrimSpace(values.Get("path")),
		Limit:  page.Limit,
		Offset: page.Offset,
	}
	if len(filters.Branch) > 256 || len(filters.Path) > 1024 {
		writeError(w, http.StatusBadRequest, "invalid_query", "One or more query filters are invalid")
		return
	}
	items, total, err := s.store.listSourceFiles(r.Context(), p, projectID, filters)
	if err != nil {
		writeSourceFileStoreError(w, err, "list source files")
		return
	}
	page.Total = total
	writeJSON(w, http.StatusOK, struct {
		SourceFiles []projectSourceFile `json:"sourceFiles"`
		Pagination  pagination          `json:"pagination"`
	}{items, page})
}

// projectSourceFile reads one tracked source file and its import settings, moves it to a new path
// with its strings and translations, or deletes it with them.
func (s apiServer) projectSourceFile(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodGet, http.MethodPatch, http.MethodDelete) {
		return
	}
	switch r.Method {
	case http.MethodPatch:
		s.moveProjectSourceFile(w, r)
		return
	case http.MethodDelete:
		s.deleteProjectSourceFile(w, r)
		return
	}
	projectID, ok := pathID(w, r, "projectId")
	if !ok {
		return
	}
	fileID, ok := pathID(w, r, "fileId")
	if !ok {
		return
	}
	p, ok := s.authenticateWithStore(w, r, "strings:read")
	if !ok {
		return
	}
	item, err := s.store.getSourceFile(r.Context(), p, projectID, fileID)
	if err != nil {
		writeSourceFileStoreError(w, err, "get source file")
		return
	}
	writeJSON(w, http.StatusOK, struct {
		SourceFile projectSourceFile `json:"sourceFile"`
	}{item})
}

// maxSourcePathLength matches the upload form's sourcePath limit.
const maxSourcePathLength = 2048

// moveProjectSourceFile renames or moves a source file. Its strings, translations, history and
// comments stay with it, unlike uploading it at the new path and deleting the old one.
func (s apiServer) moveProjectSourceFile(w http.ResponseWriter, r *http.Request) {
	projectID, ok := pathID(w, r, "projectId")
	if !ok {
		return
	}
	fileID, ok := pathID(w, r, "fileId")
	if !ok {
		return
	}
	p, ok := s.authenticateSourceFileWriter(w, r)
	if !ok {
		return
	}
	var body struct {
		SourcePath string `json:"sourcePath"`
	}
	if !decodeJSONBody(w, r, &body) {
		return
	}
	sourcePath := strings.TrimSpace(body.SourcePath)
	if sourcePath == "" || utf8.RuneCountInString(sourcePath) > maxSourcePathLength {
		writeError(w, http.StatusBadRequest, "invalid_source_path", "Send the file's new sourcePath")
		return
	}
	if _, supported := nativejob.FileFormatOf(sourcePath); !supported {
		writeError(w, http.StatusBadRequest, "unsupported_file", "Unsupported source file format")
		return
	}
	item, err := s.store.moveSourceFile(r.Context(), p, projectID, fileID, sourcePath)
	if err != nil {
		writeSourceFileStoreError(w, err, "move source file")
		return
	}
	writeJSON(w, http.StatusOK, struct {
		SourceFile projectSourceFile `json:"sourceFile"`
	}{item})
}

// projectContentSyncRoute reads a project's built-in content syncs and their latest runs. contentSync
// is the first of them, from when a project had one at most.
func (s apiServer) projectContentSyncRoute(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodGet) {
		return
	}
	projectID, ok := pathID(w, r, "projectId")
	if !ok {
		return
	}
	p, ok := s.authenticateWithStore(w, r, "projects:read")
	if !ok {
		return
	}
	syncs, err := s.store.listProjectContentSyncs(r.Context(), p, projectID)
	if err != nil {
		writeStoreError(w, err, "list content syncs")
		return
	}
	first := projectContentSync{Runs: []contentSyncRun{}}
	if len(syncs) > 0 {
		first = syncs[0]
	}
	writeJSON(w, http.StatusOK, struct {
		ContentSync  projectContentSync   `json:"contentSync"`
		ContentSyncs []projectContentSync `json:"contentSyncs"`
	}{first, syncs})
}
