package main

import (
	"encoding/json"
	"fmt"
	"net/http"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
)

// placeholderPatternsHandler answers with the project's own placeholder patterns, which its files
// use unless they have patterns of their own.
func (api *projectAPI) placeholderPatternsHandler(r *http.Request, actor projectActor) (any, int, error) {
	projectID, err := normalizedNativeProjectID(r.PathValue("projectId"))
	if err != nil {
		return nil, 0, err
	}
	var stored []byte
	err = api.pool.QueryRow(r.Context(), `
		select p.placeholder_patterns
		from projects p
		where `+nativeProjectOwnedWhere+formatQaProjectTeamAccessSQL(3, 4, 2),
		projectID, actor.organizationID, actor.canReadAllTeams(), actor.userID,
	).Scan(&stored)
	if isNoRows(err) {
		return nil, 0, projectNotFound()
	}
	if err != nil {
		return nil, 0, fmt.Errorf("get project placeholder patterns: %w", err)
	}
	return map[string]any{"placeholderPatterns": storedPlaceholderPatterns(stored)}, http.StatusOK, nil
}

// updatePlaceholderPatternsHandler replaces the project's placeholder patterns. Like the content
// editor's behavior they change every file, so only admins and localization managers may.
func (api *projectAPI) updatePlaceholderPatternsHandler(r *http.Request, actor projectActor) (any, int, error) {
	if !actor.canManageContentEditorBehavior() {
		return nil, 0, projectForbidden()
	}
	projectID, err := normalizedNativeProjectID(r.PathValue("projectId"))
	if err != nil {
		return nil, 0, err
	}
	var body struct {
		PlaceholderPatterns *[]string `json:"placeholderPatterns"`
	}
	if err := decodeProjectBody(r, &body); err != nil {
		return nil, 0, err
	}
	if body.PlaceholderPatterns == nil {
		return nil, 0, invalidProjectPayload()
	}
	patterns, err := segmentvalidate.NormalizePlaceholderPatterns(*body.PlaceholderPatterns)
	if err != nil {
		return nil, 0, projectFailure(http.StatusBadRequest, "invalid_placeholder_patterns", err.Error())
	}
	encoded, err := json.Marshal(patterns)
	if err != nil {
		return nil, 0, fmt.Errorf("encode project placeholder patterns: %w", err)
	}
	var stored []byte
	err = api.pool.QueryRow(r.Context(), `
		update projects p
		set placeholder_patterns=$3::jsonb, updated_by_user_id=$4, updated_at=now()
		where `+nativeProjectOwnedWhere+formatQaProjectTeamAccessSQL(5, 4, 2)+`
		returning p.placeholder_patterns`,
		projectID, actor.organizationID, string(encoded), actor.userID, actor.canReadAllTeams(),
	).Scan(&stored)
	if isNoRows(err) {
		return nil, 0, projectNotFound()
	}
	if err != nil {
		return nil, 0, fmt.Errorf("update project placeholder patterns: %w", err)
	}
	return map[string]any{"placeholderPatterns": storedPlaceholderPatterns(stored)}, http.StatusOK, nil
}
