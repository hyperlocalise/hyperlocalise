package main

import (
	"encoding/json"
	"fmt"
	"net/http"

	"github.com/hyperlocalise/hyperlocalise/internal/aipolicy"
	"github.com/hyperlocalise/hyperlocalise/internal/customfield"
)

func (api *projectAPI) getHandler(r *http.Request, actor projectActor) (any, int, error) {
	if id, live := parseLiveProjectID(r.PathValue("projectId")); live {
		return api.liveGet(r, actor, id)
	}
	projectID, err := normalizedNativeProjectID(r.PathValue("projectId"))
	if err != nil {
		return nil, 0, err
	}

	var exists bool
	var project json.RawMessage
	var qaPolicy, placeholderPatterns []byte
	var aiDisabledBy aipolicy.DisabledBy
	if err := api.pool.QueryRow(r.Context(), `
		with project as (
			select p.*
			from projects p
			where p.id = $1 and p.organization_id = $2 and p.source = 'native'
				and `+formatProjectReadAccessSQL(3, 4, 2)+`
		)
		select exists(select 1 from project),
			(select jsonb_build_object(
				'id', project.id,
				'organizationId', project.organization_id,
				'teamId', project.team_id,
				'createdByUserId', project.created_by_user_id,
				'name', project.name,
				'identifier', project.identifier,
				'description', project.description,
				'translationContext', project.translation_context,
				'defaultJobTemplateId', project.default_job_template_id,
				'icon', project.icon,
				'dueAt', project.due_at,
				'customFieldValues', `+customfield.ProjectValuesSQL("project.id")+`,
				'source', project.source,
				'externalProviderKind', project.external_provider_kind,
				'externalProjectId', project.external_project_id,
				'sourceLocale', project.source_locale,
				'targetLocales', project.target_locales,
				'externalProjectUrl', project.external_project_url,
				'isActive', project.is_active,
				'lastSyncedAt', project.last_synced_at,
				'lastSyncErrorAt', project.last_sync_error_at,
				'lastSyncErrorMessage', project.last_sync_error_message,
				'createdAt', project.created_at,
				'updatedAt', project.updated_at,
				'openJobCount', coalesce((
					select count(*)::int
					from jobs j
					where j.organization_id = project.organization_id
						and j.project_id = project.id
						and j.status in ('queued', 'running', 'waiting_for_review')
				), 0),
				'sourceLocaleLocked', `+projectHasContentSQL("project.id")+`
			) from project),
			(select qa_check_policy from project),
			(select placeholder_patterns from project),
			coalesce((select `+aipolicy.Level("o", "t", "project")+`
				from project
				join organizations o on o.id = project.organization_id
				left join teams t on t.id = project.team_id), '')
		`,
		projectID,
		actor.organizationID,
		actor.canReadAllTeams(),
		actor.userID,
	).Scan(&exists, &project, &qaPolicy, &placeholderPatterns, &aiDisabledBy); err != nil {
		return nil, 0, fmt.Errorf("get native project detail: %w", err)
	}
	if !exists {
		return nil, 0, projectNotFound()
	}
	// What a check of this project's translations needs. The QA settings route is only for the
	// owning team, but anyone who can read the project can check a translation in it.
	return map[string]any{
		"project": project,
		// The widest switch that has AI off for this project, or null.
		"aiDisabledBy":        aiDisabledBy.JSON(),
		"qaChecks":            qaChecksFromPolicy(qaPolicy),
		"placeholderPatterns": storedPlaceholderPatterns(placeholderPatterns),
	}, http.StatusOK, nil
}
