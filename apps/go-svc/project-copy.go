package main

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/projecttemplate"
)

// Copying a project makes a new project with another one's settings, attachments and, if asked, the
// people it is shared with. Files, translations, jobs and connections stay behind.

// projectCopyInput turns a request with copyFromProjectId into a native project, and returns the ID
// of the project it copies. The actor must be able to manage that project's settings.
func (api *projectAPI) projectCopyInput(ctx context.Context, actor projectActor, req createProjectRequest) (nativeproject.Input, string, error) {
	if req.TemplateID != nil {
		return nativeproject.Input{}, "", projectFailure(http.StatusBadRequest, "invalid_project_payload",
			"Start a project from a template or from another project, not both")
	}
	sourceID, err := normalizedNativeProjectID(*req.CopyFromProjectID)
	if err != nil {
		return nativeproject.Input{}, "", err
	}
	if err := api.requireReadableNativeProject(ctx, actor, sourceID); err != nil {
		return nativeproject.Input{}, "", err
	}
	if _, err := api.requireProjectManagement(ctx, actor, sourceID); err != nil {
		return nativeproject.Input{}, "", err
	}
	if req.CopyAccess {
		mayShare, err := api.mayShareProject(ctx, actor, sourceID)
		if err != nil {
			return nativeproject.Input{}, "", err
		}
		if !mayShare {
			return nativeproject.Input{}, "", projectFailure(http.StatusForbidden, "project_access_copy_forbidden",
				"Only people who can share this project can copy who it is shared with")
		}
	}
	fields, err := projecttemplate.FromProject(ctx, api.pool, actor.organizationID, sourceID, req.Name)
	if errors.Is(err, projecttemplate.ErrNotFound) {
		return nativeproject.Input{}, "", projectNotFound()
	}
	if err != nil {
		return nativeproject.Input{}, "", err
	}
	override := projecttemplate.ProjectRequest{
		Name:               req.Name,
		Description:        req.Description,
		TranslationContext: req.TranslationContext,
		TeamID:             req.TeamID,
	}
	if strings.TrimSpace(req.SourceLocale) != "" {
		override.SourceLocale = &req.SourceLocale
	}
	if req.TargetLocales != nil {
		override.TargetLocales = &req.TargetLocales
	}
	input, err := projecttemplate.ProjectInputFromFields(fields, override)
	var validation projecttemplate.ValidationError
	if errors.As(err, &validation) {
		return nativeproject.Input{}, "", projectFailureDetails(http.StatusBadRequest, "invalid_project_payload",
			validation.Message, map[string]any{"field": validation.Field})
	}
	return input, sourceID, err
}

// mayShareProject follows manageableGrantProject: admins and localization managers share any
// project, and a manager of the owning team shares that team's.
func (api *projectAPI) mayShareProject(ctx context.Context, actor projectActor, projectID string) (bool, error) {
	if actor.canReadAllTeams() {
		return true, nil
	}
	var allowed bool
	if err := api.pool.QueryRow(ctx, `
		select exists (
			select 1 from projects p
			join teams t on t.organization_id = p.organization_id
				and (t.id = p.team_id or (p.team_id is null and t.slug = 'default'))
			join team_memberships m on m.team_id = t.id
			where p.id = $1 and p.organization_id = $2 and m.user_id = $3 and m.role = 'manager'
		)`, projectID, actor.organizationID, actor.userID).Scan(&allowed); err != nil {
		return false, fmt.Errorf("check project sharing: %w", err)
	}
	return allowed, nil
}
