package main

import (
	"errors"
	"net/http"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/operations"
)

// branchErrorResponses maps nativeproject branch error codes, with the same statuses as go-svc's
// branch routes.
var branchErrorResponses = map[string]struct {
	status  int
	message string
}{
	"invalid_branch_name":        {http.StatusBadRequest, "Enter a valid branch name"},
	"branch_not_found":           {http.StatusNotFound, "Branch not found"},
	"protected_branch":           {http.StatusConflict, "This branch is protected"},
	"cannot_merge_into_self":     {http.StatusBadRequest, "Choose a different branch to merge into"},
	"cannot_merge_merged_branch": {http.StatusConflict, "This branch is already merged"},
	"branch_busy":                {http.StatusConflict, "Strings on these branches keep changing. Nothing was merged. Try again in a moment"},
	"has_child_branches":         {http.StatusConflict, "Merge or delete child branches first"},
	"default_branch_required":    {http.StatusBadRequest, "The default branch is required"},
	nativeproject.ArchivedCode:   {http.StatusConflict, nativeproject.ArchivedMessage},
}

func writeBranchStoreError(w http.ResponseWriter, err error, operation string) {
	if code, ok := nativeproject.AsError(err); ok {
		if response, known := branchErrorResponses[code]; known {
			writeError(w, response.status, code, response.message)
			return
		}
		writeError(w, http.StatusBadRequest, code, "Invalid branch request")
		return
	}
	writeStoreError(w, err, operation)
}

// branchPathParams reads the project and branch from the path. A branch name with a slash is
// sent URL-encoded (release%2F2026-12), which the router keeps in one segment.
func branchPathParams(w http.ResponseWriter, r *http.Request) (string, string, bool) {
	projectID, ok := pathID(w, r, "projectId")
	if !ok {
		return "", "", false
	}
	name := nativeproject.NormalizeBranchName(r.PathValue("branchName"))
	if !nativeproject.ValidBranchName(name) {
		writeError(w, http.StatusBadRequest, "invalid_branch_name", "Enter a valid branch name")
		return "", "", false
	}
	return projectID, name, true
}

// optionalBranchName reads an optional target branch name, nil when blank.
func optionalBranchName(raw *string) (*string, bool) {
	if raw == nil || strings.TrimSpace(*raw) == "" {
		return nil, true
	}
	if !nativeproject.ValidBranchName(*raw) {
		return nil, false
	}
	name := nativeproject.NormalizeBranchName(*raw)
	return &name, true
}

// projectBranches lists a native project's version branches, default first, merged ones included.
func (s apiServer) projectBranches(w http.ResponseWriter, r *http.Request) {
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
	// The default page holds 100 branches, so callers written before pagination see every branch
	// of all but the largest projects.
	page, valid := parsePagination(w, r.URL.Query(), 100)
	if !valid {
		return
	}
	branches, err := s.store.listProjectBranches(r.Context(), p, projectID)
	if err != nil {
		writeBranchStoreError(w, err, "list branches")
		return
	}
	branches, page = pageOf(branches, page)
	writeJSON(w, http.StatusOK, struct {
		Branches   []nativeproject.BranchRecord `json:"branches"`
		Pagination pagination                   `json:"pagination"`
	}{branches, page})
}

// projectBranch reads one version branch's state.
func (s apiServer) projectBranch(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodGet) {
		return
	}
	projectID, name, ok := branchPathParams(w, r)
	if !ok {
		return
	}
	p, ok := s.authenticateWithStore(w, r, "projects:read")
	if !ok {
		return
	}
	branch, err := s.store.getProjectBranch(r.Context(), p, projectID, name)
	if err != nil {
		writeBranchStoreError(w, err, "get branch")
		return
	}
	writeJSON(w, http.StatusOK, struct {
		Branch nativeproject.BranchRecord `json:"branch"`
	}{branch})
}

// projectBranchMergePreview lists the strings a merge would write: onto targetName, or the
// branch's parent when targetName is omitted.
func (s apiServer) projectBranchMergePreview(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodGet) {
		return
	}
	projectID, name, ok := branchPathParams(w, r)
	if !ok {
		return
	}
	p, ok := s.authenticateWithStore(w, r, "projects:read")
	if !ok {
		return
	}
	raw := r.URL.Query().Get("targetName")
	target, valid := optionalBranchName(&raw)
	if !valid {
		writeError(w, http.StatusBadRequest, "invalid_branch_name", "Enter a valid branch name")
		return
	}
	changes, err := s.store.previewBranchMerge(r.Context(), p, projectID, name, target)
	if err != nil {
		writeBranchStoreError(w, err, "preview branch merge")
		return
	}
	writeJSON(w, http.StatusOK, struct {
		Changes []nativeproject.MergeChange `json:"changes"`
	}{changes})
}

// projectBranchMerge merges a version branch onto its parent or targetName, as Merge does in the
// app, and returns the branch merged into.
func (s apiServer) projectBranchMerge(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodPost) {
		return
	}
	projectID, name, ok := branchPathParams(w, r)
	if !ok {
		return
	}
	p, ok := s.authenticateWithStore(w, r, "projects:write")
	if !ok {
		return
	}
	var body struct {
		TargetName  *string `json:"targetName"`
		Strategy    string  `json:"strategy"`
		DeleteAfter *bool   `json:"deleteAfter"`
		// PropagateRemovals hides on the target the keys the branch removed.
		PropagateRemovals bool `json:"propagateRemovals"`
	}
	if !decodeJSONBody(w, r, &body) {
		return
	}
	if !nativeproject.ValidStrategy(body.Strategy) {
		writeError(w, http.StatusBadRequest, "invalid_body", "strategy must be use_branch or use_base")
		return
	}
	target, valid := optionalBranchName(body.TargetName)
	if !valid {
		writeError(w, http.StatusBadRequest, "invalid_branch_name", "Enter a valid branch name")
		return
	}
	merge := branchMerge{
		TargetName:  target,
		Strategy:    body.Strategy,
		DeleteAfter: body.DeleteAfter,

		PropagateRemovals: body.PropagateRemovals,
	}
	// The key counts only for a client that asks for an operation, because a repeated request is
	// answered with one.
	key := ""
	if operations.Asked(r) {
		if key, ok = operationKey(w, r); !ok {
			return
		}
		operation, replayed, err := s.store.startBranchMerge(r.Context(), p, projectID, name, merge, key)
		switch {
		case err == nil:
			writeOperationStarted(w, operation, replayed)
			return
		case !errors.Is(err, errNoOperations):
			writeBranchMergeError(w, err, "start branch merge")
			return
		}
	}
	branch, earlier, err := s.store.mergeProjectBranch(r.Context(), p, projectID, name, merge, key)
	if err != nil {
		writeBranchMergeError(w, err, "merge branch")
		return
	}
	if earlier != nil {
		writeOperationStarted(w, *earlier, true)
		return
	}
	writeJSON(w, http.StatusOK, struct {
		Branch nativeproject.BranchRecord `json:"branch"`
	}{branch})
}
