package main

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"net/http"
	"strings"

	"github.com/jackc/pgx/v5"
)

func projectFileStringSourceTextHash(text string) string {
	sum := sha256.Sum256([]byte(strings.TrimSpace(text)))
	return hex.EncodeToString(sum[:])
}

func (api *editorCatAPI) stringContext(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	var body struct {
		SourcePath         string  `json:"sourcePath"`
		RepositoryFullName *string `json:"repositoryFullName"`
		BranchName         *string `json:"branchName"`
		Key                string  `json:"key"`
		Text               string  `json:"text"`
		Context            *string `json:"context"`
		CachedOnly         *bool   `json:"cachedOnly"`
		ForceRefresh       *bool   `json:"forceRefresh"`
	}
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	if !actor.canEdit() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	cachedOnly := body.CachedOnly != nil && *body.CachedOnly
	if !cachedOnly {
		return nil, 0, editorCatVercelDeferred(
			"string_context_deferred",
			"Fresh string-context lookup stays on the Hono route; it runs a Vercel Workflow repository agent",
		)
	}
	sourcePath := trimEditorCat(body.SourcePath)
	key := trimEditorCat(body.Key)
	if sourcePath == "" || key == "" {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	requestedHash := projectFileStringSourceTextHash(body.Text)
	branchName := "main"
	if body.BranchName != nil && trimEditorCat(*body.BranchName) != "" {
		branchName = trimEditorCat(*body.BranchName)
	}
	args := []any{actor.organizationID, project.ID, sourcePath, key, branchName}
	// not_found rows record that an automation searched and found nothing; they are not context.
	sql := `
        select source_text_hash, summary from project_file_string_repository_contexts
        where organization_id=$1 and project_id=$2 and source_path=$3 and string_key=$4
          and branch_name=$5 and status='found'`
	if body.RepositoryFullName != nil && trimEditorCat(*body.RepositoryFullName) != "" {
		args = append(args, trimEditorCat(*body.RepositoryFullName))
		sql += ` and repository_full_name=$6`
	}
	sql += ` order by updated_at desc limit 1`
	var storedHash string
	var summary *string
	err := api.pool.QueryRow(r.Context(), sql, args...).Scan(&storedHash, &summary)
	if errors.Is(err, pgx.ErrNoRows) {
		return map[string]any{"stringContext": map[string]any{"summary": nil, "cached": true}}, 200, nil
	}
	if err != nil {
		return nil, 0, err
	}
	if storedHash != requestedHash {
		return map[string]any{"stringContext": map[string]any{"summary": nil, "cached": true}}, 200, nil
	}
	return map[string]any{"stringContext": map[string]any{"summary": summary, "cached": true}}, 200, nil
}
