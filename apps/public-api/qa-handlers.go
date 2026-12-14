package main

import (
	"errors"
	"net/http"
	"strings"
)

func writeQAStoreError(w http.ResponseWriter, err error, operation string) {
	if errors.Is(err, errQARunNotFound) {
		writeError(w, http.StatusNotFound, "qa_run_not_found", "QA run not found")
		return
	}
	writeStoreError(w, err, operation)
}

// projectQASettings reads the project's QA check policy and scan cadence.
func (s apiServer) projectQASettings(w http.ResponseWriter, r *http.Request) {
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
	settings, err := s.store.getProjectQASettings(r.Context(), p, projectID)
	if err != nil {
		writeQAStoreError(w, err, "get qa settings")
		return
	}
	writeJSON(w, http.StatusOK, struct {
		Settings projectQASettings `json:"settings"`
	}{settings})
}

// projectQARuns lists the project's QA scans, newest first.
func (s apiServer) projectQARuns(w http.ResponseWriter, r *http.Request) {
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
	page, valid := parsePagination(w, r.URL.Query(), 25)
	if !valid {
		return
	}
	runs, total, err := s.store.listQARuns(r.Context(), p, projectID, page.Limit, page.Offset)
	if err != nil {
		writeQAStoreError(w, err, "list qa runs")
		return
	}
	page.Total = total
	writeJSON(w, http.StatusOK, struct {
		Runs       []qaRun    `json:"runs"`
		Pagination pagination `json:"pagination"`
	}{runs, page})
}

func (s apiServer) projectQARun(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodGet) {
		return
	}
	projectID, ok := pathID(w, r, "projectId")
	if !ok {
		return
	}
	runID, ok := pathID(w, r, "runId")
	if !ok {
		return
	}
	p, ok := s.authenticateWithStore(w, r, "projects:read")
	if !ok {
		return
	}
	run, err := s.store.getQARun(r.Context(), p, projectID, runID)
	if err != nil {
		writeQAStoreError(w, err, "get qa run")
		return
	}
	writeJSON(w, http.StatusOK, struct {
		Run qaRun `json:"run"`
	}{run})
}

// projectQAFindings lists one scan's findings, by default the open ones of the latest successful
// scan of the whole project that still apply to the current text: what a release gate checks.
func (s apiServer) projectQAFindings(w http.ResponseWriter, r *http.Request) {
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
	filters := qaFindingFilters{
		RunID:     strings.TrimSpace(values.Get("runId")),
		Status:    values.Get("status"),
		Severity:  values.Get("severity"),
		Locale:    strings.TrimSpace(values.Get("locale")),
		CheckType: strings.TrimSpace(values.Get("checkType")),
		Limit:     page.Limit,
		Offset:    page.Offset,
	}
	if filters.Status == "" {
		filters.Status = "open"
	}
	includeOutdated := values.Get("includeOutdated")
	filters.IncludeOutdated = includeOutdated == "true"
	if !member(filters.Status, "open", "ignored", "resolved", "all") || !member(filters.Severity, "", "error", "warning") ||
		!member(includeOutdated, "", "true", "false") || len(filters.RunID) > 64 ||
		len(filters.Locale) > maxLocaleLength || len(filters.CheckType) > 64 {
		writeError(w, http.StatusBadRequest, "invalid_query", "One or more query filters are invalid")
		return
	}
	findings, total, runID, err := s.store.listQAFindings(r.Context(), p, projectID, filters)
	if err != nil {
		writeQAStoreError(w, err, "list qa findings")
		return
	}
	page.Total = total
	var run *string
	if runID != "" {
		run = &runID
	}
	writeJSON(w, http.StatusOK, struct {
		RunID      *string     `json:"runId"`
		Findings   []qaFinding `json:"findings"`
		Pagination pagination  `json:"pagination"`
	}{run, findings, page})
}
