package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/hyperlocalise/hyperlocalise/internal/customfield"
	"github.com/hyperlocalise/hyperlocalise/internal/languagelog"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/projecttemplate"
	"github.com/hyperlocalise/hyperlocalise/internal/sourcereview"
	"github.com/hyperlocalise/hyperlocalise/internal/synctag"
)

const (
	projectBodyLimit = 256 << 10

	// Matches hyperlocalise-web maxProjectFileUploadBytes for decoded source file bytes.
	projectFileUploadMaxBytes = 25 << 20
	// largeStringFileMaxBytes is the limit for the file types of largeStringFileExtensions, when the
	// browser sends the file straight to storage.
	largeStringFileMaxBytes = 50 << 20
	// Base64 JSON for a max-size file, plus metadata fields.
	projectFileUploadBodyLimit = projectFileUploadMaxBytes*4/3 + 64<<10

	projectLocalFallbackLimit = 1

	maxProjectNameLength               = 200
	maxProjectDescriptionLength        = 10_000
	maxProjectTranslationContextLength = 20_000
)

func invalidProjectPayload() error {
	return projectFailure(400, "invalid_project_payload", "Invalid project payload")
}

func invalidProjectTeam() error {
	return projectFailure(400, "invalid_project_payload", "Invalid project payload")
}

func projectPayloadTooLarge() error {
	return projectFailure(http.StatusRequestEntityTooLarge, "payload_too_large", "Request body exceeds maximum allowed size")
}

func workspaceResourceLimitReached() error {
	return projectFailure(409, "workspace_resource_limit_reached", "Project limit reached for your current plan.")
}

func workspaceResourceLimitCheckFailed() error {
	return projectFailure(503, "workspace_resource_limit_check_failed", "Unable to verify project limits. Try again later.")
}

func decodeProjectBody(r *http.Request, target any) error {
	decoder := json.NewDecoder(r.Body)
	if err := decoder.Decode(target); err != nil {
		if isRequestBodyTooLarge(err) {
			return projectPayloadTooLarge()
		}
		return invalidProjectPayload()
	}
	var extra any
	if err := decoder.Decode(&extra); err != io.EOF {
		if isRequestBodyTooLarge(err) {
			return projectPayloadTooLarge()
		}
		return invalidProjectPayload()
	}
	return nil
}

type createProjectRequest struct {
	Name               string   `json:"name"`
	Description        *string  `json:"description"`
	TranslationContext *string  `json:"translationContext"`
	TeamID             *string  `json:"teamId"`
	SourceLocale       string   `json:"sourceLocale"`
	TargetLocales      []string `json:"targetLocales"`
	// TemplateID starts the project from a project template. Fields left out come from it.
	TemplateID *string `json:"templateId"`
	// CopyFromProjectID starts the project with another project's settings, without its content.
	// Fields left out come from that project. Not with TemplateID.
	CopyFromProjectID *string `json:"copyFromProjectId"`
	// CopyAccess also shares the copy with the teams and people the other project is shared with.
	CopyAccess bool `json:"copyAccess"`
	// DueAt is when the whole project is due. Templates and copied projects never supply it.
	DueAt *string `json:"dueAt"`
	// CustomFields are values of the workspace's own fields, by field id or key. They win over
	// the ones a copied project has.
	CustomFields map[string]json.RawMessage `json:"customFields"`
}

type projectCreateInput struct {
	name               string
	description        string
	translationContext string
	teamID             *string
	sourceLocale       string
	targetLocales      []string
}

func (req createProjectRequest) validate() (projectCreateInput, error) {
	name := trimDictionaryInput(req.Name)
	if name == "" || utf16Length(name) > maxProjectNameLength {
		return projectCreateInput{}, invalidProjectPayload()
	}

	description := ""
	if req.Description != nil {
		description = *req.Description
		if utf16Length(description) > maxProjectDescriptionLength {
			return projectCreateInput{}, invalidProjectPayload()
		}
	}

	translationContext := ""
	if req.TranslationContext != nil {
		translationContext = *req.TranslationContext
		if utf16Length(translationContext) > maxProjectTranslationContextLength {
			return projectCreateInput{}, invalidProjectPayload()
		}
	}

	sourceLocale, ok := parseCanonicalLocale(req.SourceLocale)
	if !ok {
		return projectCreateInput{}, invalidProjectPayload()
	}

	targetLocales, err := normalizeProjectTargetLocales(req.TargetLocales)
	if err != nil {
		return projectCreateInput{}, err
	}

	if sourceLocaleInTargets(sourceLocale, targetLocales) {
		return projectCreateInput{}, invalidProjectPayload()
	}

	var teamID *string
	if req.TeamID != nil {
		trimmed := strings.TrimSpace(*req.TeamID)
		if _, err := uuid.Parse(trimmed); err != nil {
			return projectCreateInput{}, invalidProjectPayload()
		}
		teamID = &trimmed
	}

	return projectCreateInput{
		name:               name,
		description:        description,
		translationContext: translationContext,
		teamID:             teamID,
		sourceLocale:       sourceLocale,
		targetLocales:      targetLocales,
	}, nil
}

// projectInput turns the request into a native project. Without a template it keeps the original
// validation; with one, the template supplies every field the request leaves out.
func (api *projectAPI) projectInput(r *http.Request, actor projectActor, req createProjectRequest) (nativeproject.Input, string, error) {
	if req.TemplateID == nil {
		input, err := req.validate()
		if err != nil {
			return nativeproject.Input{}, "", err
		}
		return nativeproject.Input{
			Name:               input.name,
			Description:        input.description,
			TranslationContext: input.translationContext,
			SourceLocale:       input.sourceLocale,
			TargetLocales:      input.targetLocales,
			TeamID:             input.teamID,
		}, "", nil
	}
	template, err := projecttemplate.Get(r.Context(), api.pool, actor.organizationID, strings.TrimSpace(*req.TemplateID))
	if err != nil {
		return nativeproject.Input{}, "", projectTemplateFailure(err)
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
	input, err := projecttemplate.ProjectInput(&template, override)
	if err != nil {
		return nativeproject.Input{}, "", projectTemplateFailure(err)
	}
	return input, template.ID, nil
}

var projectResponseColumns = `
	jsonb_build_object(
		'id', p.id,
		'organizationId', p.organization_id,
		'teamId', p.team_id,
		'createdByUserId', p.created_by_user_id,
		'name', p.name,
		'identifier', p.identifier,
		'description', p.description,
		'translationContext', p.translation_context,
		'defaultJobTemplateId', p.default_job_template_id,
		'icon', p.icon,
		'dueAt', p.due_at,
		'source', p.source,
		'externalProviderKind', p.external_provider_kind,
		'externalProjectId', p.external_project_id,
		'sourceLocale', p.source_locale,
		'targetLocales', p.target_locales,
		'externalProjectUrl', p.external_project_url,
		'isActive', p.is_active,
		'lastSyncedAt', p.last_synced_at,
		'lastSyncErrorAt', p.last_sync_error_at,
		'lastSyncErrorMessage', p.last_sync_error_message,
		'createdAt', p.created_at,
		'updatedAt', p.updated_at,
		'openJobCount', coalesce(open_jobs.count, 0),
		'customFieldValues', ` + customfield.ProjectValuesSQL("p.id") + `,
		'sourceLocaleLocked', ` + projectHasContentSQL("p.id") + `
	)`

func (api *projectAPI) fetchProjectResponse(ctx context.Context, organizationID, projectID string) (json.RawMessage, error) {
	var project json.RawMessage
	err := api.pool.QueryRow(ctx, `
		select `+projectResponseColumns+`
		from projects p
		left join (
			select j.project_id, count(*)::int
			from jobs j
			where j.organization_id = $2
				and j.status in ('queued', 'running', 'waiting_for_review')
			group by j.project_id
		) open_jobs on open_jobs.project_id = p.id
		where p.id = $1 and p.organization_id = $2 and p.source = 'native'`,
		projectID, organizationID,
	).Scan(&project)
	if err != nil {
		return nil, err
	}
	return project, nil
}

func (api *projectAPI) createHandler(r *http.Request, actor projectActor) (any, int, error) {
	if !actor.canCreateProjects() {
		return nil, 0, projectForbidden()
	}

	var req createProjectRequest
	if err := decodeProjectBody(r, &req); err != nil {
		return nil, 0, err
	}
	ctx := r.Context()
	var input nativeproject.Input
	var templateID, copiedFromID string
	var err error
	if req.CopyFromProjectID != nil {
		input, copiedFromID, err = api.projectCopyInput(ctx, actor, req)
	} else {
		input, templateID, err = api.projectInput(r, actor, req)
	}
	if err != nil {
		return nil, 0, err
	}
	if input.DueAt, err = parseProjectDueAt(req.DueAt); err != nil {
		return nil, 0, err
	}

	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if _, err := tx.Exec(ctx, `select pg_advisory_xact_lock(hashtextextended($1, 0))`,
		"workspace_resource_limit:"+actor.organizationID+":projects"); err != nil {
		return nil, 0, err
	}

	var projectCount int
	if err := tx.QueryRow(ctx, `select count(*)::int from projects where organization_id=$1 and is_active=true`,
		actor.organizationID).Scan(&projectCount); err != nil {
		return nil, 0, workspaceResourceLimitCheckFailed()
	}
	requestedUsage := projectCount + 1
	if api.autumn == nil {
		if requestedUsage > projectLocalFallbackLimit {
			return nil, 0, workspaceResourceLimitReached()
		}
	} else {
		required := float64(requestedUsage)
		limit, err := api.autumn.Check(ctx, autumn.CheckRequest{
			CustomerID:      actor.organizationID,
			FeatureID:       "projects",
			RequiredBalance: &required,
			WithPreview:     true,
		})
		if err != nil {
			return nil, 0, workspaceResourceLimitCheckFailed()
		}
		if !limit.Allowed {
			return nil, 0, workspaceResourceLimitReached()
		}
	}

	creator := nativeproject.Actor{
		OrganizationID:  actor.organizationID,
		UserID:          actor.userID,
		CanReadAllTeams: actor.canReadAllTeams(),
	}
	createdID, err := nativeproject.Create(ctx, tx, creator, input)
	if err != nil {
		return nil, 0, nativeProjectFailure(err)
	}
	var copiedGrants int64
	if copiedFromID != "" {
		if err := nativeproject.CopySettings(ctx, tx, creator, copiedFromID, createdID); err != nil {
			return nil, 0, err
		}
		if req.CopyAccess {
			if copiedGrants, err = nativeproject.CopyAccessGrants(ctx, tx, creator, copiedFromID, createdID); err != nil {
				return nil, 0, err
			}
		}
	}

	if len(req.CustomFields) > 0 {
		if err := customfield.SetValues(ctx, tx, customfield.Projects, actor.organizationID, actor.userID,
			[]string{createdID}, req.CustomFields); err != nil {
			return nil, 0, projectCustomFieldError(err)
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, 0, err
	}

	payload := projectCreatedPayload(input.Name, createdID, templateID)
	if copiedFromID != "" {
		payload["copiedFromProjectId"] = copiedFromID
		payload["copiedAccessGrants"] = copiedGrants
	}
	api.publishActivity(ctx, activityLogEventInput{
		ActorUserID:    actor.userID,
		EventType:      "project_created",
		OrganizationID: actor.organizationID,
		Payload:        payload,
		TargetID:       createdID,
		TargetKind:     "project",
	})

	project, err := api.fetchProjectResponse(ctx, actor.organizationID, createdID)
	if err != nil {
		return nil, 0, err
	}
	return map[string]json.RawMessage{"project": project}, http.StatusCreated, nil
}

func projectCreatedPayload(name, projectID, templateID string) map[string]any {
	payload := map[string]any{"name": name, "resourceId": projectID, "source": "native"}
	if templateID != "" {
		payload["templateId"] = templateID
	}
	return payload
}

const nativeProjectOwnedWhere = `p.id=$1 and p.organization_id=$2 and p.source='native' and `

type existingProjectSettings struct {
	identifier    string
	sourceLocale  string
	targetLocales []string
	// defaultJobTemplateID is the job template the create-job dialog preselects.
	defaultJobTemplateID *string
}

func (api *projectAPI) loadManagedNativeProjectSettings(ctx context.Context, actor projectActor, projectID string) (existingProjectSettings, error) {
	var settings existingProjectSettings
	var sourceLocale *string
	var targets []byte
	err := api.pool.QueryRow(ctx, `
		select p.identifier, p.source_locale, p.target_locales, p.default_job_template_id::text
		from projects p
		where `+nativeProjectOwnedWhere+formatProjectManageAccessSQL(3, 4, 2),
		projectID, actor.organizationID, actor.canReadAllTeams(), actor.userID,
	).Scan(&settings.identifier, &sourceLocale, &targets, &settings.defaultJobTemplateID)
	if isNoRows(err) {
		return existingProjectSettings{}, projectNotFound()
	}
	if err != nil {
		return existingProjectSettings{}, err
	}
	if sourceLocale != nil {
		settings.sourceLocale = *sourceLocale
	}
	settings.targetLocales = []string{}
	if len(targets) > 0 {
		_ = json.Unmarshal(targets, &settings.targetLocales)
	}
	return settings, nil
}

func (api *projectAPI) lockOwnedNativeProject(ctx context.Context, tx dictionaryDB, actor projectActor, projectID string) error {
	var id string
	err := tx.QueryRow(ctx, `
		select p.id from projects p
		where `+nativeProjectOwnedWhere+formatQaProjectTeamAccessSQL(3, 4, 2)+`
		for update`,
		projectID, actor.organizationID, actor.canReadAllTeams(), actor.userID,
	).Scan(&id)
	if isNoRows(err) {
		return projectNotFound()
	}
	return err
}

func (api *projectAPI) lockAndLoadProjectLocales(ctx context.Context, tx dictionaryDB, actor projectActor, projectID string) (string, []string, error) {
	var sourceLocale *string
	var targets []byte
	err := tx.QueryRow(ctx, `
		select p.source_locale, p.target_locales
		from projects p
		where `+nativeProjectOwnedWhere+formatProjectManageAccessSQL(3, 4, 2)+`
		for update`,
		projectID, actor.organizationID, actor.canReadAllTeams(), actor.userID,
	).Scan(&sourceLocale, &targets)
	if isNoRows(err) {
		return "", nil, projectNotFound()
	}
	if err != nil {
		return "", nil, err
	}
	resolvedSource := ""
	if sourceLocale != nil {
		resolvedSource = *sourceLocale
	}
	resolvedTargets := []string{}
	if len(targets) > 0 {
		_ = json.Unmarshal(targets, &resolvedTargets)
	}
	return resolvedSource, resolvedTargets, nil
}

func appendProjectWriteWhere(args []any, projectID string, actor projectActor) ([]any, string) {
	args = append(args, projectID)
	idIdx := len(args)
	args = append(args, actor.organizationID)
	orgIdx := len(args)
	args = append(args, actor.canReadAllTeams())
	orgWideIdx := len(args)
	args = append(args, actor.userID)
	userIdx := len(args)
	whereClause := fmt.Sprintf("p.id=$%d and p.organization_id=$%d and p.source='native' and ", idIdx, orgIdx) +
		formatProjectManageAccessSQL(orgWideIdx, userIdx, orgIdx)
	return args, whereClause
}

func projectSourceLocaleAttachedGlossaries() error {
	return projectFailure(400, "project_source_locale_attached_glossaries",
		"Cannot change the project source locale while attached glossaries use a different source locale")
}

func hasAttachedGlossarySourceLocaleConflict(ctx context.Context, db dictionaryDB, projectID, sourceLocale string) (bool, error) {
	var found string
	err := db.QueryRow(ctx, `
		select g.id from project_glossaries pg
		join glossaries g on g.id = pg.glossary_id
		where pg.project_id=$1 and g.source_locale<>$2
		limit 1`,
		projectID, sourceLocale).Scan(&found)
	if err == nil {
		return true, nil
	}
	if isNoRows(err) {
		return false, nil
	}
	return false, err
}

func identifierTaken() error {
	return projectFailure(409, "identifier_taken", "This project identifier is already in use")
}

func invalidProjectIdentifier() error {
	return projectFailure(400, "invalid_identifier", "Invalid project identifier")
}

type updateProjectRequest struct {
	name               *string
	description        *string
	translationContext *string
	teamID             *string
	sourceLocale       *string
	targetLocales      *[]string
	identifier         *string
	active             *bool
	// defaultJobTemplate is set when the body names defaultJobTemplateId; its value nil clears it.
	defaultJobTemplate *projecttemplate.Nullable[string]
	// iconSet is true when the body names icon; icon nil then clears it.
	iconSet bool
	icon    *projectIcon
	// dueAtSet is true when the body names dueAt; dueAt nil then clears it.
	dueAtSet bool
	dueAt    *time.Time
}

func decodeUpdateProjectRequest(r *http.Request) (updateProjectRequest, []string, error) {
	var fields map[string]json.RawMessage
	decoder := json.NewDecoder(r.Body)
	if err := decoder.Decode(&fields); err != nil {
		if isRequestBodyTooLarge(err) {
			return updateProjectRequest{}, nil, projectPayloadTooLarge()
		}
		return updateProjectRequest{}, nil, invalidProjectPayload()
	}
	if fields == nil {
		return updateProjectRequest{}, nil, invalidProjectPayload()
	}
	var extra any
	if err := decoder.Decode(&extra); err != io.EOF {
		if isRequestBodyTooLarge(err) {
			return updateProjectRequest{}, nil, projectPayloadTooLarge()
		}
		return updateProjectRequest{}, nil, invalidProjectPayload()
	}

	var req updateProjectRequest
	var changed []string

	if raw, ok := fields["name"]; ok {
		var v string
		if err := json.Unmarshal(raw, &v); err != nil {
			return updateProjectRequest{}, nil, invalidProjectPayload()
		}
		req.name = &v
		changed = append(changed, "name")
	}
	if raw, ok := fields["description"]; ok {
		var v string
		if err := json.Unmarshal(raw, &v); err != nil {
			return updateProjectRequest{}, nil, invalidProjectPayload()
		}
		req.description = &v
		changed = append(changed, "description")
	}
	if raw, ok := fields["translationContext"]; ok {
		var v string
		if err := json.Unmarshal(raw, &v); err != nil {
			return updateProjectRequest{}, nil, invalidProjectPayload()
		}
		req.translationContext = &v
		changed = append(changed, "translationContext")
	}
	if raw, ok := fields["teamId"]; ok {
		var v string
		if err := json.Unmarshal(raw, &v); err != nil {
			return updateProjectRequest{}, nil, invalidProjectPayload()
		}
		if _, err := uuid.Parse(strings.TrimSpace(v)); err != nil {
			return updateProjectRequest{}, nil, invalidProjectPayload()
		}
		req.teamID = &v
		changed = append(changed, "teamId")
	}
	if raw, ok := fields["sourceLocale"]; ok {
		var v string
		if err := json.Unmarshal(raw, &v); err != nil {
			return updateProjectRequest{}, nil, invalidProjectPayload()
		}
		req.sourceLocale = &v
		changed = append(changed, "sourceLocale")
	}
	if raw, ok := fields["targetLocales"]; ok {
		var v []string
		if err := json.Unmarshal(raw, &v); err != nil {
			return updateProjectRequest{}, nil, invalidProjectPayload()
		}
		req.targetLocales = &v
		changed = append(changed, "targetLocales")
	}
	if raw, ok := fields["identifier"]; ok {
		var v string
		if err := json.Unmarshal(raw, &v); err != nil {
			return updateProjectRequest{}, nil, invalidProjectPayload()
		}
		req.identifier = &v
		changed = append(changed, "identifier")
	}
	if raw, ok := fields["defaultJobTemplateId"]; ok {
		var v projecttemplate.Nullable[string]
		if err := json.Unmarshal(raw, &v); err != nil {
			return updateProjectRequest{}, nil, invalidProjectPayload()
		}
		v.Set = true
		req.defaultJobTemplate = &v
		changed = append(changed, "defaultJobTemplateId")
	}
	if raw, ok := fields["icon"]; ok {
		icon, valid := decodeProjectIcon(raw)
		if !valid {
			return updateProjectRequest{}, nil, invalidProjectPayload()
		}
		req.iconSet = true
		req.icon = icon
		changed = append(changed, "icon")
	}
	if raw, ok := fields["dueAt"]; ok {
		var v *string
		if err := json.Unmarshal(raw, &v); err != nil {
			return updateProjectRequest{}, nil, invalidProjectPayload()
		}
		dueAt, err := parseProjectDueAt(v)
		if err != nil {
			return updateProjectRequest{}, nil, err
		}
		req.dueAtSet = true
		req.dueAt = dueAt
		changed = append(changed, "dueAt")
	}
	if raw, ok := fields["active"]; ok {
		var v bool
		if err := json.Unmarshal(raw, &v); err != nil {
			return updateProjectRequest{}, nil, invalidProjectPayload()
		}
		req.active = &v
		changed = append(changed, "active")
	}

	if len(changed) == 0 {
		return updateProjectRequest{}, nil, invalidProjectPayload()
	}
	return req, changed, nil
}

func (api *projectAPI) updateHandler(r *http.Request, actor projectActor) (any, int, error) {
	if !actor.canMutateProjects() {
		return nil, 0, projectForbidden()
	}
	projectID, err := normalizedNativeProjectID(r.PathValue("projectId"))
	if err != nil {
		return nil, 0, err
	}

	req, changedFields, err := decodeUpdateProjectRequest(r)
	if err != nil {
		return nil, 0, err
	}

	ctx := r.Context()
	if err := api.requireReadableNativeProject(ctx, actor, projectID); err != nil {
		return nil, 0, err
	}
	if _, err := api.requireProjectManagement(ctx, actor, projectID); err != nil {
		return nil, 0, err
	}
	existing, err := api.loadManagedNativeProjectSettings(ctx, actor, projectID)
	if err != nil {
		return nil, 0, err
	}

	var args []any
	arg := func(v any) string {
		args = append(args, v)
		return fmt.Sprintf("$%d", len(args))
	}
	var sets []string

	if req.name != nil {
		name := trimDictionaryInput(*req.name)
		if name == "" || utf16Length(name) > maxProjectNameLength {
			return nil, 0, invalidProjectPayload()
		}
		sets = append(sets, "name="+arg(name))
	}
	if req.description != nil {
		if utf16Length(*req.description) > maxProjectDescriptionLength {
			return nil, 0, invalidProjectPayload()
		}
		sets = append(sets, "description="+arg(*req.description))
	}
	if req.translationContext != nil {
		if utf16Length(*req.translationContext) > maxProjectTranslationContextLength {
			return nil, 0, invalidProjectPayload()
		}
		sets = append(sets, "translation_context="+arg(*req.translationContext))
	}
	if req.identifier != nil {
		normalized, ok := normalizeProjectIdentifierInput(*req.identifier)
		if !ok {
			return nil, 0, invalidProjectIdentifier()
		}
		if normalized != existing.identifier {
			taken, err := isProjectIdentifierTaken(ctx, api.pool, actor.organizationID, normalized, projectID)
			if err != nil {
				return nil, 0, err
			}
			if taken {
				return nil, 0, identifierTaken()
			}
		}
		sets = append(sets, "identifier="+arg(normalized))
	}
	if req.teamID != nil {
		// A grant does not let someone hand another team's project over.
		inOwningTeam, err := api.reachesProjectThroughTeam(ctx, actor, projectID)
		if err != nil {
			return nil, 0, err
		}
		if !inOwningTeam {
			return nil, 0, projectGrantForbidden()
		}
		teamID, err := resolveProjectTeam(ctx, api.pool, actor, req.teamID)
		if err != nil {
			return nil, 0, err
		}
		sets = append(sets, "team_id="+arg(teamID))
	}
	if req.active != nil {
		sets = append(sets, "is_active="+arg(*req.active))
	}
	if req.defaultJobTemplate != nil {
		var jobTemplateID *string
		if req.defaultJobTemplate.Value != nil {
			trimmed := strings.TrimSpace(*req.defaultJobTemplate.Value)
			if err := nativeproject.CheckJobTemplate(ctx, api.pool, actor.organizationID, trimmed, existing.defaultJobTemplateID); err != nil {
				return nil, 0, nativeProjectFailure(err)
			}
			jobTemplateID = &trimmed
		}
		sets = append(sets, "default_job_template_id="+arg(jobTemplateID)+"::uuid")
	}

	if req.iconSet {
		var iconJSON *string
		if req.icon != nil {
			encoded, err := json.Marshal(req.icon)
			if err != nil {
				return nil, 0, err
			}
			value := string(encoded)
			iconJSON = &value
		}
		sets = append(sets, "icon="+arg(iconJSON)+"::jsonb")
	}

	if req.dueAtSet {
		sets = append(sets, "due_at="+arg(req.dueAt)+"::timestamptz")
	}

	localeChanging := req.sourceLocale != nil || req.targetLocales != nil

	var rowsAffected int64
	var movedJobs []trackedJobRow
	if localeChanging || req.dueAtSet {
		tx, err := api.pool.Begin(ctx)
		if err != nil {
			return nil, 0, err
		}
		defer func() { _ = tx.Rollback(ctx) }()

		if api.testBeforeLocaleLock != nil {
			api.testBeforeLocaleLock()
		}

		lockedSourceLocale, lockedTargetLocales, err := api.lockAndLoadProjectLocales(ctx, tx, actor, projectID)
		if err != nil {
			return nil, 0, err
		}
		patch, err := normalizeProjectLocalePatch(lockedSourceLocale, lockedTargetLocales, req.sourceLocale, req.targetLocales)
		if err != nil {
			return nil, 0, err
		}
		if patch.sourceLocale != nil && !sameCanonicalLocale(*patch.sourceLocale, lockedSourceLocale) {
			hasContent, err := projectHasContent(ctx, tx, projectID)
			if err != nil {
				return nil, 0, err
			}
			if hasContent {
				return nil, 0, projectSourceLocaleLocked()
			}
		}
		if patch.sourceLocale != nil {
			sets = append(sets, "source_locale="+arg(*patch.sourceLocale))
			conflict, err := hasAttachedGlossarySourceLocaleConflict(ctx, tx, projectID, *patch.sourceLocale)
			if err != nil {
				return nil, 0, err
			}
			if conflict {
				return nil, 0, projectSourceLocaleAttachedGlossaries()
			}
		}
		if patch.targetLocales != nil {
			targetLocalesJSON, jsonErr := json.Marshal(*patch.targetLocales)
			if jsonErr != nil {
				return nil, 0, jsonErr
			}
			sets = append(sets, "target_locales="+arg(targetLocalesJSON)+"::jsonb")
		}

		sets = append(sets, "updated_at=now()")
		setClause := strings.Join(sets, ", ")
		var whereClause string
		args, whereClause = appendProjectWriteWhere(args, projectID, actor)

		if api.testBeforeUpdateWrite != nil {
			api.testBeforeUpdateWrite()
		}

		if req.dueAtSet {
			if movedJobs, err = moveJobsWithProjectDueDate(ctx, tx, actor, projectID, req.dueAt); err != nil {
				return nil, 0, err
			}
		}

		tag, err := tx.Exec(ctx, `update projects p set `+setClause+` where `+whereClause, args...)
		if err != nil {
			if isUniqueViolation(err) {
				return nil, 0, identifierTaken()
			}
			return nil, 0, err
		}
		rowsAffected = tag.RowsAffected()
		if rowsAffected > 0 {
			if patch.sourceLocale != nil && *patch.sourceLocale != lockedSourceLocale {
				log := languagelog.Log{OrganizationID: actor.organizationID, UserID: actor.userID}
				if err := log.Projects(ctx, tx, projectID); err != nil {
					return nil, 0, err
				}
			}
			if err := tx.Commit(ctx); err != nil {
				return nil, 0, err
			}
		}
	} else {
		sets = append(sets, "updated_at=now()")
		setClause := strings.Join(sets, ", ")
		var whereClause string
		args, whereClause = appendProjectWriteWhere(args, projectID, actor)

		if api.testBeforeUpdateWrite != nil {
			api.testBeforeUpdateWrite()
		}

		tag, err := api.pool.Exec(ctx, `update projects p set `+setClause+` where `+whereClause, args...)
		if err != nil {
			if isUniqueViolation(err) {
				return nil, 0, identifierTaken()
			}
			return nil, 0, err
		}
		rowsAffected = tag.RowsAffected()
	}
	if rowsAffected == 0 {
		return nil, 0, projectNotFound()
	}

	project, err := api.fetchProjectResponse(ctx, actor.organizationID, projectID)
	if err != nil {
		return nil, 0, err
	}

	api.publishActivity(ctx, activityLogEventInput{
		ActorUserID:    actor.userID,
		EventType:      "project_settings_changed",
		OrganizationID: actor.organizationID,
		Payload: map[string]any{
			"changedFields": changedFields,
			"projectId":     projectID,
		},
		TargetID:   projectID,
		TargetKind: "project",
	})
	for _, job := range movedJobs {
		api.publishJobActivity(ctx, actor, "job_updated", job.ID, job.Kind, job.ProjectID,
			map[string]any{"changedFields": []string{"dueAt"}})
	}

	return map[string]any{"project": project, "movedJobCount": len(movedJobs)}, http.StatusOK, nil
}

func glossaryTeamProjectRequired() error {
	return projectFailure(403, "glossary_team_project_required", "Team glossaries must attach at least one accessible project")
}

// projectDeleteRequest carries the typed project name that confirms a hard delete.
type projectDeleteRequest struct {
	ConfirmName *string `json:"confirmName"`
}

func projectNameConfirmationMismatch() error {
	return projectFailure(http.StatusBadRequest, "project_name_confirmation_mismatch",
		"Type the project name exactly to confirm deleting the project")
}

// readProjectDeleteConfirmName reads confirmName from the JSON body, or from the
// query string when the request has no body.
func readProjectDeleteConfirmName(r *http.Request) (string, error) {
	if r.Body != nil && r.Body != http.NoBody && r.ContentLength != 0 {
		var req projectDeleteRequest
		if err := decodeProjectBody(r, &req); err != nil {
			return "", err
		}
		if req.ConfirmName != nil {
			return *req.ConfirmName, nil
		}
	}
	return r.URL.Query().Get("confirmName"), nil
}

// projectDeleteConfirmationMatches compares the typed name with the project name,
// ignoring surrounding whitespace only.
func projectDeleteConfirmationMatches(confirmName, projectName string) bool {
	typed := strings.TrimSpace(confirmName)
	return typed != "" && typed == strings.TrimSpace(projectName)
}

func (api *projectAPI) deleteHandler(r *http.Request, actor projectActor) (any, int, error) {
	if !actor.canMutateProjects() {
		return nil, 0, projectForbidden()
	}
	projectID, err := normalizedNativeProjectID(r.PathValue("projectId"))
	if err != nil {
		return nil, 0, err
	}
	confirmName, err := readProjectDeleteConfirmName(r)
	if err != nil {
		return nil, 0, err
	}

	ctx := r.Context()
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	// The delete cascades to the project's strings, whose tombstones name the actor.
	if err := synctag.Tag(ctx, tx, synctag.UserOrSystem(actor.userID)); err != nil {
		return nil, 0, err
	}

	if err := api.lockOwnedNativeProject(ctx, tx, actor, projectID); err != nil {
		return nil, 0, err
	}

	var projectName string
	if err := tx.QueryRow(ctx, `select name from projects where id=$1`, projectID).Scan(&projectName); err != nil {
		if isNoRows(err) {
			return nil, 0, projectNotFound()
		}
		return nil, 0, err
	}
	if !projectDeleteConfirmationMatches(confirmName, projectName) {
		return nil, 0, projectNameConfirmationMismatch()
	}

	glossaryIDs, err := teamGlossariesAttachedToProject(ctx, tx, actor.organizationID, projectID)
	if err != nil {
		return nil, 0, err
	}

	if len(glossaryIDs) > 0 {
		lockRows, err := tx.Query(ctx, `select id from glossaries where id=any($1) for update`, glossaryIDs)
		if err != nil {
			return nil, 0, err
		}
		for lockRows.Next() {
		}
		if err := lockRows.Err(); err != nil {
			lockRows.Close()
			return nil, 0, err
		}
		lockRows.Close()

		if api.testAfterGlossaryLock != nil {
			api.testAfterGlossaryLock()
		}

		for _, glossaryID := range glossaryIDs {
			var nativeCount int
			if err := tx.QueryRow(ctx, `
				select count(*) from project_glossaries pg
				join projects p on p.id = pg.project_id
				where pg.glossary_id=$1 and p.source='native'`,
				glossaryID).Scan(&nativeCount); err != nil {
				return nil, 0, err
			}
			if nativeCount <= 1 {
				return nil, 0, glossaryTeamProjectRequired()
			}
		}
	}

	tag, err := tx.Exec(ctx, `
		delete from projects p
		where `+nativeProjectOwnedWhere+formatQaProjectTeamAccessSQL(3, 4, 2),
		projectID, actor.organizationID, actor.canReadAllTeams(), actor.userID)
	if err != nil {
		return nil, 0, err
	}
	if tag.RowsAffected() == 0 {
		return nil, 0, projectNotFound()
	}
	if _, err := tx.Exec(ctx, `delete from project_pins where organization_id = $1 and project_id = $2`,
		actor.organizationID, projectID); err != nil {
		return nil, 0, fmt.Errorf("delete project pins: %w", err)
	}
	if err := recordActivityEvent(ctx, api.activityLog, "project", tx, activityLogEventInput{
		ActorUserID:    actor.userID,
		EventType:      "project_deleted",
		OrganizationID: actor.organizationID,
		Payload: map[string]any{
			// The project's row is gone, so this is the only name the activity log can show.
			"name":       projectName,
			"resourceId": projectID,
		},
		TargetID:   projectID,
		TargetKind: "project",
	}); err != nil {
		return nil, 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, err
	}

	return nil, http.StatusNoContent, nil
}

func teamGlossariesAttachedToProject(ctx context.Context, db dictionaryDB, organizationID, projectID string) ([]string, error) {
	rows, err := db.Query(ctx, `
		select distinct g.id
		from glossaries g
		join project_glossaries pg on pg.glossary_id = g.id
		join projects p on p.id = pg.project_id
		where pg.project_id=$1 and pg.organization_id=$2
			and g.organization_id=$2 and g.control_level='team' and p.source='native'`,
		projectID, organizationID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}

type updateContentEditorBehaviorRequest struct {
	AutomaticallyGroupIdenticalStrings *bool   `json:"automaticallyGroupIdenticalStrings"`
	ApprovedTranslationsOnSourceChange *string `json:"approvedTranslationsOnSourceChange"`
	DeliveryRequirement                *string `json:"deliveryRequirement"`
	SourceTextEditable                 *bool   `json:"sourceTextEditable"`
	SourceReviewRequired               *bool   `json:"sourceReviewRequired"`
	// Pretranslation changes how translation jobs fill strings before the model runs.
	Pretranslation *nativeproject.PretranslationPatch `json:"pretranslation"`
	// AIDisabled switches AI off for the project. False does not switch it on for a project whose
	// team or workspace has it off.
	AIDisabled *bool `json:"aiDisabled"`
	// LivePreviewURLs replaces the list of staging pages that may show the project's drafts.
	LivePreviewURLs *[]string `json:"livePreviewUrls"`
}

func (api *projectAPI) updateContentEditorBehaviorHandler(r *http.Request, actor projectActor) (any, int, error) {
	if !actor.canManageContentEditorBehavior() {
		return nil, 0, projectForbidden()
	}
	projectID, err := normalizedNativeProjectID(r.PathValue("projectId"))
	if err != nil {
		return nil, 0, err
	}
	var req updateContentEditorBehaviorRequest
	if err := decodeProjectBody(r, &req); err != nil {
		return nil, 0, err
	}
	if req.AutomaticallyGroupIdenticalStrings == nil && req.ApprovedTranslationsOnSourceChange == nil &&
		req.DeliveryRequirement == nil && req.SourceTextEditable == nil && req.AIDisabled == nil &&
		req.SourceReviewRequired == nil && req.LivePreviewURLs == nil && (req.Pretranslation == nil || req.Pretranslation.Empty()) {
		return nil, 0, invalidProjectPayload()
	}
	if value := req.ApprovedTranslationsOnSourceChange; value != nil && *value != "stay_approved" && *value != "needs_review" {
		return nil, 0, invalidProjectPayload()
	}
	if value := req.DeliveryRequirement; value != nil && !nativeproject.ValidDeliveryRequirement(*value) {
		return nil, 0, invalidProjectPayload()
	}
	var livePreviewURLs []string
	if req.LivePreviewURLs != nil {
		if livePreviewURLs, err = normalizeLivePreviewURLs(*req.LivePreviewURLs); err != nil {
			return nil, 0, err
		}
	}

	ctx := r.Context()
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	// Only a grouping change bumps the grouping revision, so open content editors refresh only then.
	if req.AutomaticallyGroupIdenticalStrings != nil {
		if _, err := tx.Exec(ctx, `
			update projects p
			set automatically_group_identical_strings=$3,
				cat_grouping_revision=cat_grouping_revision+1,
				updated_by_user_id=$4,
				updated_at=now()
			where `+nativeProjectOwnedWhere+formatQaProjectTeamAccessSQL(5, 6, 2)+`
				and p.automatically_group_identical_strings is distinct from $3`,
			projectID, actor.organizationID, *req.AutomaticallyGroupIdenticalStrings, actor.userID,
			actor.canReadAllTeams(), actor.userID,
		); err != nil {
			return nil, 0, err
		}
	}
	if req.ApprovedTranslationsOnSourceChange != nil {
		if _, err := tx.Exec(ctx, `
			update projects p
			set approved_translations_on_source_change=$3,
				updated_by_user_id=$4,
				updated_at=now()
			where `+nativeProjectOwnedWhere+formatQaProjectTeamAccessSQL(5, 6, 2)+`
				and p.approved_translations_on_source_change is distinct from $3`,
			projectID, actor.organizationID, *req.ApprovedTranslationsOnSourceChange, actor.userID,
			actor.canReadAllTeams(), actor.userID,
		); err != nil {
			return nil, 0, err
		}
	}
	if req.DeliveryRequirement != nil {
		if _, err := tx.Exec(ctx, `
			update projects p
			set delivery_requirement=$3,
				updated_by_user_id=$4,
				updated_at=now()
			where `+nativeProjectOwnedWhere+formatQaProjectTeamAccessSQL(5, 6, 2)+`
				and p.delivery_requirement is distinct from $3`,
			projectID, actor.organizationID, *req.DeliveryRequirement, actor.userID,
			actor.canReadAllTeams(), actor.userID,
		); err != nil {
			return nil, 0, err
		}
	}
	if req.SourceTextEditable != nil {
		if _, err := tx.Exec(ctx, `
			update projects p
			set source_text_editable=$3,
				updated_by_user_id=$4,
				updated_at=now()
			where `+nativeProjectOwnedWhere+formatQaProjectTeamAccessSQL(5, 6, 2)+`
				and p.source_text_editable is distinct from $3`,
			projectID, actor.organizationID, *req.SourceTextEditable, actor.userID,
			actor.canReadAllTeams(), actor.userID,
		); err != nil {
			return nil, 0, err
		}
	}
	if req.SourceReviewRequired != nil {
		tag, err := tx.Exec(ctx, `
			update projects p
			set source_review_required=$3,
				updated_by_user_id=$4,
				updated_at=now()
			where `+nativeProjectOwnedWhere+formatQaProjectTeamAccessSQL(5, 6, 2)+`
				and p.source_review_required is distinct from $3`,
			projectID, actor.organizationID, *req.SourceReviewRequired, actor.userID,
			actor.canReadAllTeams(), actor.userID,
		)
		if err != nil {
			return nil, 0, err
		}
		if tag.RowsAffected() > 0 {
			if err := synctag.Tag(ctx, tx, synctag.UserOrSystem(actor.userID)); err != nil {
				return nil, 0, err
			}
			if *req.SourceReviewRequired {
				if err := sourcereview.ApproveTranslated(ctx, tx, projectID); err != nil {
					return nil, 0, err
				}
			}
			if err := sourcereview.NotifyEditors(ctx, tx, projectID); err != nil {
				return nil, 0, err
			}
		}
	}
	if req.Pretranslation != nil && !req.Pretranslation.Empty() {
		current, err := loadContentEditorBehavior(ctx, tx, projectID, actor)
		if isNoRows(err) {
			return nil, 0, projectNotFound()
		}
		if err != nil {
			return nil, 0, err
		}
		next := req.Pretranslation.ApplyTo(current.pretranslation)
		if next.Validate() != nil {
			return nil, 0, invalidProjectPayload()
		}
		if _, err := tx.Exec(ctx, `
			update projects p
			set pretranslation_memory_threshold=$3,
				pretranslation_confirm_exact_matches=$4,
				pretranslation_lock_exact_matches=$5,
				pretranslation_ai_fill=$6,
				pretranslation_strict_terminology=$7,
				pretranslation_memory_examples=$11,
				updated_by_user_id=$8,
				updated_at=now()
			where `+nativeProjectOwnedWhere+formatQaProjectTeamAccessSQL(9, 10, 2)+`
				and (p.pretranslation_memory_threshold, p.pretranslation_confirm_exact_matches,
					p.pretranslation_lock_exact_matches, p.pretranslation_ai_fill,
					p.pretranslation_strict_terminology, p.pretranslation_memory_examples)
					is distinct from ($3, $4, $5, $6, $7, $11)`,
			projectID, actor.organizationID, next.MemoryThreshold, next.ConfirmExactMatches,
			next.LockExactMatches, next.AIFill, next.StrictTerminology, actor.userID,
			actor.canReadAllTeams(), actor.userID, next.MemoryExamples,
		); err != nil {
			return nil, 0, err
		}
	}
	aiSwitched := false
	if req.AIDisabled != nil {
		tag, err := tx.Exec(ctx, `
			update projects p
			set ai_disabled=$3,
				updated_by_user_id=$4,
				updated_at=now()
			where `+nativeProjectOwnedWhere+formatQaProjectTeamAccessSQL(5, 6, 2)+`
				and p.ai_disabled is distinct from $3`,
			projectID, actor.organizationID, *req.AIDisabled, actor.userID,
			actor.canReadAllTeams(), actor.userID,
		)
		if err != nil {
			return nil, 0, err
		}
		aiSwitched = tag.RowsAffected() > 0
	}
	livePreviewChanged := false
	if req.LivePreviewURLs != nil {
		encoded, err := json.Marshal(livePreviewURLs)
		if err != nil {
			return nil, 0, err
		}
		tag, err := tx.Exec(ctx, `
			update projects p
			set live_preview_urls=$3::jsonb,
				updated_by_user_id=$4,
				updated_at=now()
			where `+nativeProjectOwnedWhere+formatQaProjectTeamAccessSQL(5, 6, 2)+`
				and p.live_preview_urls is distinct from $3::jsonb`,
			projectID, actor.organizationID, string(encoded), actor.userID,
			actor.canReadAllTeams(), actor.userID,
		)
		if err != nil {
			return nil, 0, err
		}
		livePreviewChanged = tag.RowsAffected() > 0
	}
	behavior, err := loadContentEditorBehavior(ctx, tx, projectID, actor)
	if isNoRows(err) {
		return nil, 0, projectNotFound()
	}
	if err != nil {
		return nil, 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, err
	}
	if aiSwitched {
		api.publishActivity(ctx, activityLogEventInput{
			ActorUserID:    actor.userID,
			EventType:      "project_settings_changed",
			OrganizationID: actor.organizationID,
			Payload: map[string]any{
				"aiDisabled":    behavior.aiDisabled,
				"changedFields": []string{"aiDisabled"},
				"projectId":     projectID,
			},
			TargetID:   projectID,
			TargetKind: "project",
		})
	}
	if livePreviewChanged {
		api.publishActivity(ctx, activityLogEventInput{
			ActorUserID:    actor.userID,
			EventType:      "project_settings_changed",
			OrganizationID: actor.organizationID,
			Payload: map[string]any{
				"changedFields":   []string{"livePreviewUrls"},
				"livePreviewUrls": behavior.livePreviewURLs,
				"projectId":       projectID,
			},
			TargetID:   projectID,
			TargetKind: "project",
		})
	}
	return behavior.response(actor), http.StatusOK, nil
}
