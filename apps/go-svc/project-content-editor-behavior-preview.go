package main

import (
	"context"
	"fmt"
	"net/http"

	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
)

func (api *projectAPI) contentEditorBehaviorPreviewHandler(r *http.Request, actor projectActor) (any, int, error) {
	if !actor.canManageContentEditorBehavior() {
		return nil, 0, projectForbidden()
	}

	projectID, err := normalizedNativeProjectID(r.PathValue("projectId"))
	if err != nil {
		return nil, 0, err
	}

	preview, err := api.contentEditorBehaviorPreview(r.Context(), actor, projectID)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"preview": preview}, http.StatusOK, nil
}

func (api *projectAPI) contentEditorBehaviorPreview(
	ctx context.Context,
	actor projectActor,
	projectID string,
) (map[string]int, error) {
	var exists bool
	var groups, affectedOccurrences int
	err := api.pool.QueryRow(ctx, `
		with project as (
			select p.id, p.organization_id
			from projects p
			where p.id = $1 and p.organization_id = $2 and p.source = 'native'
				and `+formatQaProjectTeamAccessSQL(3, 4, 2)+`
		),
		duplicate_groups as (
			select count(*) as occurrences
			from project_translation_keys k
			join project p on p.id = k.project_id and p.organization_id = k.organization_id
			-- Counted as the editor merges strings on the default branch: strings the file no
			-- longer has and strings in hidden files are not copies, and a media URL only matches
			-- itself.
			where k.branch_name = $5 and k.hidden_by_sync_at is null and `+editorCatExcludeCalloutFenceSQL("k")+`
				and not exists (
					select 1 from repository_source_files f
					where f.id = k.repository_source_file_id and f.is_hidden
				)
			group by `+editorCatGroupIdentitySQL("k")+`
			having count(*) > 1
		)
		select exists(select 1 from project),
			coalesce((select count(*)::int from duplicate_groups), 0),
			coalesce((select sum(occurrences)::int from duplicate_groups), 0)
		`,
		projectID,
		actor.organizationID,
		actor.canReadAllTeams(),
		actor.userID,
		nativeproject.DefaultBranchName,
	).Scan(&exists, &groups, &affectedOccurrences)
	if err != nil {
		return nil, fmt.Errorf("preview native project content editor grouping: %w", err)
	}
	if !exists {
		return nil, projectNotFound()
	}
	return map[string]int{"groups": groups, "affectedOccurrences": affectedOccurrences}, nil
}
