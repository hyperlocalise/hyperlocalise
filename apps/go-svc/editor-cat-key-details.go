package main

import (
	"errors"
	"net/http"

	"github.com/hyperlocalise/hyperlocalise/internal/keymeta"
	"github.com/hyperlocalise/hyperlocalise/internal/synctag"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// canEditKeyDetails is the projects:write roles, who manage a project's strings. Tags and the
// design link describe the string itself, so translators and reviewers only read them.
func (a editorCatActor) canEditKeyDetails() bool {
	switch a.role {
	case "admin", "localization_manager", "developer":
		return a.grantAllowsManage()
	default:
		return false
	}
}

func (api *editorCatAPI) setTags(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if !actor.canEditKeyDetails() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	var body struct {
		SourcePath        string   `json:"sourcePath"`
		ExternalStringIDs []string `json:"externalStringIds"`
		AddTags           []string `json:"addTags"`
		RemoveTags        []string `json:"removeTags"`
	}
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	ids := uniqueEditorCatIDs(body.ExternalStringIDs, editorCatMaxHiddenBatch)
	if body.AddTags == nil {
		body.AddTags = []string{}
	}
	if body.RemoveTags == nil {
		body.RemoveTags = []string{}
	}
	if len(ids) == 0 || len(body.AddTags)+len(body.RemoveTags) == 0 ||
		!keymeta.ValidTags(body.AddTags, keymeta.MaxTagsPerChange) ||
		!keymeta.ValidTags(body.RemoveTags, keymeta.MaxTagsPerChange) {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	if err := api.rejectProtectedKeys(r.Context(), project.ID, ids); err != nil {
		return nil, 0, err
	}
	tags := keymeta.TagsAfterChangeSQL("tags", 4, 5)
	sql := `update project_translation_keys set tags = ` + tags + `, updated_at=now()
        where organization_id=$1 and project_id=$2 and id = any($3::uuid[]) and tags is distinct from ` + tags
	args := []any{actor.organizationID, project.ID, ids, body.AddTags, body.RemoveTags}
	if !isEditorCatAllFiles(body.SourcePath) {
		args = append(args, trimEditorCat(body.SourcePath))
		sql += editorCatSourcePathScopeSQL("project_translation_keys", 6)
	}
	var tag pgconn.CommandTag
	err := synctag.InTx(r.Context(), api.pool, synctag.UserOrSystem(actor.userID), func(tx pgx.Tx) error {
		var err error
		tag, err = tx.Exec(r.Context(), sql, args...)
		return err
	})
	if err != nil {
		return nil, 0, err
	}
	rows, err := api.pool.Query(r.Context(), `select id::text, tags from project_translation_keys
        where organization_id=$1 and project_id=$2 and id = any($3::uuid[])`,
		actor.organizationID, project.ID, ids)
	if err != nil {
		return nil, 0, err
	}
	segments, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (map[string]any, error) {
		var id string
		var saved []string
		if err := row.Scan(&id, &saved); err != nil {
			return nil, err
		}
		return map[string]any{"externalStringId": id, "tags": saved}, nil
	})
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"updatedCount": tag.RowsAffected(), "segments": segments}, 200, nil
}

func (api *editorCatAPI) setDesignURL(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if !actor.canEditKeyDetails() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	var body struct {
		SourcePath       string  `json:"sourcePath"`
		ExternalStringID string  `json:"externalStringId"`
		DesignURL        *string `json:"designUrl"`
	}
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	if r.PathValue("externalStringId") != trimEditorCat(body.ExternalStringID) {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	var link *string
	if body.DesignURL != nil {
		trimmed := trimEditorCat(*body.DesignURL)
		if trimmed != "" {
			if !keymeta.ValidDesignURL(trimmed) {
				return nil, 0, editorCatFailure(400, "invalid_design_url", "Use an http or https address")
			}
			link = &trimmed
		}
	}
	keyID, err := api.requireTranslationKey(r, actor, project, trimEditorCat(body.SourcePath), body.ExternalStringID)
	if err != nil {
		return nil, 0, editorCatFailure(404, "translation_key_not_found", "Translation key not found")
	}
	if err := api.rejectProtectedKey(r.Context(), project.ID, keyID); err != nil {
		return nil, 0, err
	}
	var saved *string
	err = synctag.InTx(r.Context(), api.pool, synctag.UserOrSystem(actor.userID), func(tx pgx.Tx) error {
		return tx.QueryRow(r.Context(), `
            update project_translation_keys set design_url=$2, updated_at=now()
            where id=$1 returning design_url`, keyID, link).Scan(&saved)
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, editorCatFailure(404, "translation_key_not_found", "Translation key not found")
	}
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"segment": map[string]any{"externalStringId": keyID, "designUrl": saved}}, 200, nil
}

// editorCatKeyContextBody is the request to set or clear (null or blank) a string's context note.
type editorCatKeyContextBody struct {
	SourcePath       string  `json:"sourcePath"`
	ExternalStringID string  `json:"externalStringId"`
	Context          *string `json:"context"`
}

// parseEditorCatKeyContext checks the body against the path's string and answers the note to
// store: nil clears it.
func parseEditorCatKeyContext(pathStringID string, body editorCatKeyContextBody) (*string, error) {
	if pathStringID != trimEditorCat(body.ExternalStringID) {
		return nil, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	if body.Context == nil {
		return nil, nil
	}
	note, ok := keymeta.NormalizeContext(*body.Context)
	if !ok {
		return nil, editorCatFailure(400, "invalid_context", "Context is too long")
	}
	return note, nil
}

// setKeyContext sets the note that tells translators where and how a string is used.
func (api *editorCatAPI) setKeyContext(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if !actor.canEditKeyDetails() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	var body editorCatKeyContextBody
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	note, err := parseEditorCatKeyContext(r.PathValue("externalStringId"), body)
	if err != nil {
		return nil, 0, err
	}
	keyID, err := api.requireTranslationKey(r, actor, project, trimEditorCat(body.SourcePath), body.ExternalStringID)
	if err != nil {
		return nil, 0, editorCatFailure(404, "translation_key_not_found", "Translation key not found")
	}
	if err := api.rejectProtectedKey(r.Context(), project.ID, keyID); err != nil {
		return nil, 0, err
	}
	var saved *string
	err = synctag.InTx(r.Context(), api.pool, synctag.UserOrSystem(actor.userID), func(tx pgx.Tx) error {
		return tx.QueryRow(r.Context(), `
            update project_translation_keys set context=$2, updated_at=now()
            where id=$1 returning context`, keyID, note).Scan(&saved)
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, editorCatFailure(404, "translation_key_not_found", "Translation key not found")
	}
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"segment": map[string]any{"externalStringId": keyID, "context": saved}}, 200, nil
}
