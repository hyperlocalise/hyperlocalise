package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/authz"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// Job templates (src/lib/projects/job-templates in the web app): saved chains of translate,
// post-edit and proofread steps. Every member reads them and workspace managers change them.
// Applying a template is a job route (project-job-template-apply.go): go-svc checks the member
// and project, and the web app makes the jobs.
const (
	jobTemplateReadCapability  = "workspace:read"
	jobTemplateWriteCapability = "workspace:update"
	jobTemplateInvalidPayload  = "invalid_job_template_payload"
	jobTemplateStepOrderCode   = "invalid_job_template_step_order"
	jobTemplateMaxSteps        = 10
	jobTemplateMaxAudience     = 20
	jobTemplateMaxRoles        = 10
	jobTemplateNameMaxLength   = 120
	jobTemplateDescMaxLength   = 2000
	jobTemplateTitleMaxLength  = 120
	jobTemplateUserIDMaxLength = 128
	jobTemplateMaxDueInHours   = 24 * 365
	jobTemplateMaxClaimHours   = 24 * 30
	jobTemplateNameConstraint  = "job_templates_organization_id_name_key"
)

var jobTemplateStepIDPattern = regexp.MustCompile(`^[a-z0-9_]{1,32}$`)

func (api *settingsAPI) registerJobTemplates(route func(string, string, settingsHandler)) {
	path := orgRoutePrefix + "/job-templates"
	route("GET "+path, jobTemplateReadCapability, api.listJobTemplates)
	route("POST "+path, jobTemplateWriteCapability, api.createJobTemplate)
	route("GET "+path+"/{templateId}", jobTemplateReadCapability, api.getJobTemplate)
	route("PATCH "+path+"/{templateId}", jobTemplateWriteCapability, api.updateJobTemplate)
	route("POST "+path+"/{templateId}/archive", jobTemplateWriteCapability, api.archiveJobTemplate)
	route("POST "+path+"/{templateId}/restore", jobTemplateWriteCapability, api.restoreJobTemplate)
}

type jobTemplateRecord struct {
	ID          string          `json:"id"`
	Name        string          `json:"name"`
	Description string          `json:"description"`
	Revision    int             `json:"revision"`
	Head        string          `json:"head"`
	Steps       json.RawMessage `json:"steps"`
	ArchivedAt  *string         `json:"archivedAt"`
	CreatedAt   string          `json:"createdAt"`
	UpdatedAt   string          `json:"updatedAt"`
}

// jobTemplateStep is a step as saved: fields the body left out stay out, as the web app saves them.
type jobTemplateStep struct {
	ID                string                `json:"id"`
	Step              string                `json:"step"`
	Title             *string               `json:"title,omitempty"`
	Assignment        jobTemplateAssignment `json:"assignment"`
	DueInHours        *int                  `json:"dueInHours,omitempty"`
	DifferentReviewer *string               `json:"differentReviewer,omitempty"`
	ClaimWithinHours  *int                  `json:"claimWithinHours,omitempty"`
}

type jobTemplateAssignment struct {
	Mode         string                `json:"mode"`
	WorkosUserID string                `json:"workosUserId,omitempty"`
	Audience     []jobTemplateAudience `json:"audience,omitempty"`
	Strategy     string                `json:"strategy,omitempty"`
}

type jobTemplateAudience struct {
	Kind         string   `json:"kind"`
	WorkosUserID string   `json:"workosUserId,omitempty"`
	TeamID       string   `json:"teamId,omitempty"`
	Roles        []string `json:"roles,omitempty"`
}

// The body as sent. Numbers decode as float64 so a fraction is refused rather than truncated.
type jobTemplateStepBody struct {
	ID                *string                   `json:"id"`
	Step              *string                   `json:"step"`
	Title             *string                   `json:"title"`
	Assignment        *jobTemplateAssignmentRaw `json:"assignment"`
	DueInHours        *float64                  `json:"dueInHours"`
	DifferentReviewer *string                   `json:"differentReviewer"`
	ClaimWithinHours  *float64                  `json:"claimWithinHours"`
}

type jobTemplateAssignmentRaw struct {
	Mode         *string                   `json:"mode"`
	WorkosUserID *string                   `json:"workosUserId"`
	Audience     *[]jobTemplateAudienceRaw `json:"audience"`
	Strategy     *string                   `json:"strategy"`
}

type jobTemplateAudienceRaw struct {
	Kind         *string   `json:"kind"`
	WorkosUserID *string   `json:"workosUserId"`
	TeamID       *string   `json:"teamId"`
	Roles        *[]string `json:"roles"`
}

type jobTemplateCreateBody struct {
	Name        *string                `json:"name"`
	Description *string                `json:"description"`
	Head        *string                `json:"head"`
	Steps       *[]jobTemplateStepBody `json:"steps"`
}

type jobTemplateUpdateBody struct {
	Name             optionalField[string]                `json:"name"`
	Description      optionalField[string]                `json:"description"`
	Head             optionalField[string]                `json:"head"`
	Steps            optionalField[[]jobTemplateStepBody] `json:"steps"`
	ExpectedRevision *float64                             `json:"expectedRevision"`
}

func jobTemplatePayloadError(message string) error {
	return settingsFailureDetails(http.StatusBadRequest, jobTemplateInvalidPayload, "Job template payload is invalid.",
		map[string]any{"formErrors": []string{message}, "fieldErrors": map[string]any{}})
}

func jobTemplateNotFound() error {
	return settingsFailure(http.StatusNotFound, "job_template_not_found", "Job template not found.")
}

func jobTemplateNameTaken() error {
	return settingsFailure(http.StatusConflict, "job_template_name_taken", "Another job template has this name.")
}

func jobTemplateRevisionConflict(revision int) error {
	return settingsFailureDetails(http.StatusConflict, "job_template_revision_conflict",
		"Someone saved this template since you opened it. Reload it and try again.",
		map[string]any{"revision": revision})
}

func jobTemplatePathID(r *http.Request) (string, error) {
	id, err := uuid.Parse(r.PathValue("templateId"))
	if err != nil {
		return "", settingsBadRequest("invalid_job_template_id", "Job template id must be a UUID")
	}
	return id.String(), nil
}

const jobTemplateColumns = `id::text, name, description, revision, head, steps, archived_at, created_at, updated_at`

func scanJobTemplate(row pgx.Row) (jobTemplateRecord, error) {
	var record jobTemplateRecord
	var steps []byte
	var archivedAt *time.Time
	var createdAt, updatedAt time.Time
	if err := row.Scan(&record.ID, &record.Name, &record.Description, &record.Revision, &record.Head,
		&steps, &archivedAt, &createdAt, &updatedAt); err != nil {
		return record, err
	}
	if len(steps) == 0 {
		steps = []byte("[]")
	}
	record.Steps = json.RawMessage(steps)
	if archivedAt != nil {
		formatted := formatTeamTime(*archivedAt)
		record.ArchivedAt = &formatted
	}
	record.CreatedAt = formatTeamTime(createdAt)
	record.UpdatedAt = formatTeamTime(updatedAt)
	return record, nil
}

func isJobTemplateNameTaken(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}

func (api *settingsAPI) listJobTemplates(r *http.Request, actor organizationActor) (any, int, error) {
	includeArchived := r.URL.Query().Get("includeArchived") == "true"
	rows, err := api.pool.Query(r.Context(), `select `+jobTemplateColumns+` from job_templates
		where organization_id = $1 and ($2 or archived_at is null)
		order by name asc`, actor.OrganizationID, includeArchived)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	items := make([]jobTemplateRecord, 0)
	for rows.Next() {
		item, scanErr := scanJobTemplate(rows)
		if scanErr != nil {
			return nil, 0, scanErr
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	return map[string]any{"jobTemplates": items}, http.StatusOK, nil
}

func (api *settingsAPI) loadJobTemplate(r *http.Request, organizationID, templateID string) (jobTemplateRecord, error) {
	record, err := scanJobTemplate(api.pool.QueryRow(r.Context(), `select `+jobTemplateColumns+`
		from job_templates where organization_id = $1 and id = $2`, organizationID, templateID))
	if errors.Is(err, pgx.ErrNoRows) {
		return record, jobTemplateNotFound()
	}
	return record, err
}

func (api *settingsAPI) getJobTemplate(r *http.Request, actor organizationActor) (any, int, error) {
	templateID, err := jobTemplatePathID(r)
	if err != nil {
		return nil, 0, err
	}
	record, err := api.loadJobTemplate(r, actor.OrganizationID, templateID)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"jobTemplate": record}, http.StatusOK, nil
}

func (api *settingsAPI) createJobTemplate(r *http.Request, actor organizationActor) (any, int, error) {
	var body jobTemplateCreateBody
	if err := decodeSettingsBody(r, &body, jobTemplateInvalidPayload); err != nil {
		return nil, 0, err
	}
	if body.Name == nil {
		return nil, 0, jobTemplatePayloadError("name is required")
	}
	name, err := parseJobTemplateName(*body.Name)
	if err != nil {
		return nil, 0, err
	}
	description := ""
	if body.Description != nil {
		if description, err = parseJobTemplateDescription(*body.Description); err != nil {
			return nil, 0, err
		}
	}
	head := "none"
	if body.Head != nil {
		if head, err = parseJobTemplateHead(*body.Head); err != nil {
			return nil, 0, err
		}
	}
	if body.Steps == nil {
		return nil, 0, jobTemplatePayloadError("steps is required")
	}
	steps, err := parseJobTemplateSteps(*body.Steps)
	if err != nil {
		return nil, 0, err
	}
	if err := checkJobTemplateStepOrder(head, steps); err != nil {
		return nil, 0, err
	}
	if err := api.checkJobTemplateSteps(r, actor.OrganizationID, steps); err != nil {
		return nil, 0, err
	}
	stepsJSON, err := json.Marshal(steps)
	if err != nil {
		return nil, 0, err
	}
	record, err := scanJobTemplate(api.pool.QueryRow(r.Context(), `insert into job_templates
		(organization_id, created_by_user_id, updated_by_user_id, name, description, head, steps)
		values ($1, $2, $2, $3, $4, $5, $6::jsonb)
		returning `+jobTemplateColumns,
		actor.OrganizationID, actor.UserID, name, description, head, string(stepsJSON)))
	if isJobTemplateNameTaken(err) {
		return nil, 0, jobTemplateNameTaken()
	}
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"jobTemplate": record}, http.StatusCreated, nil
}

// updateJobTemplate saves a new revision. Fields the body leaves out keep their saved value.
func (api *settingsAPI) updateJobTemplate(r *http.Request, actor organizationActor) (any, int, error) {
	templateID, err := jobTemplatePathID(r)
	if err != nil {
		return nil, 0, err
	}
	var body jobTemplateUpdateBody
	if err := decodeSettingsBody(r, &body, jobTemplateInvalidPayload); err != nil {
		return nil, 0, err
	}
	expected, ok := wholeNumber(body.ExpectedRevision, 1, math.MaxInt32)
	if !ok {
		return nil, 0, jobTemplatePayloadError("expectedRevision must be a whole number of at least 1")
	}
	var name, description, head, stepsJSON *string
	if body.Name.Set {
		if body.Name.Value == nil {
			return nil, 0, jobTemplatePayloadError("name must be text")
		}
		value, parseErr := parseJobTemplateName(*body.Name.Value)
		if parseErr != nil {
			return nil, 0, parseErr
		}
		name = &value
	}
	if body.Description.Set {
		if body.Description.Value == nil {
			return nil, 0, jobTemplatePayloadError("description must be text")
		}
		value, parseErr := parseJobTemplateDescription(*body.Description.Value)
		if parseErr != nil {
			return nil, 0, parseErr
		}
		description = &value
	}
	if body.Head.Set {
		if body.Head.Value == nil {
			return nil, 0, jobTemplatePayloadError("head must be none or ai_translate")
		}
		value, parseErr := parseJobTemplateHead(*body.Head.Value)
		if parseErr != nil {
			return nil, 0, parseErr
		}
		head = &value
	}
	var steps []jobTemplateStep
	if body.Steps.Set {
		if body.Steps.Value == nil {
			return nil, 0, jobTemplatePayloadError("steps must be a list")
		}
		if steps, err = parseJobTemplateSteps(*body.Steps.Value); err != nil {
			return nil, 0, err
		}
	}

	current, err := api.loadJobTemplate(r, actor.OrganizationID, templateID)
	if err != nil {
		return nil, 0, err
	}
	if current.ArchivedAt != nil {
		return nil, 0, settingsFailure(http.StatusConflict, "job_template_archived", "Restore the template to edit it.")
	}
	if current.Revision != expected {
		return nil, 0, jobTemplateRevisionConflict(current.Revision)
	}
	// The head and steps that will be saved, from the body or as saved now.
	nextHead, nextSteps := current.Head, steps
	if head != nil {
		nextHead = *head
	}
	if nextSteps == nil {
		if err := json.Unmarshal(current.Steps, &nextSteps); err != nil {
			return nil, 0, fmt.Errorf("read saved job template steps: %w", err)
		}
	}
	if err := checkJobTemplateStepOrder(nextHead, nextSteps); err != nil {
		return nil, 0, err
	}
	if steps != nil {
		if err := api.checkJobTemplateSteps(r, actor.OrganizationID, steps); err != nil {
			return nil, 0, err
		}
		encoded, marshalErr := json.Marshal(steps)
		if marshalErr != nil {
			return nil, 0, marshalErr
		}
		value := string(encoded)
		stepsJSON = &value
	}
	record, err := scanJobTemplate(api.pool.QueryRow(r.Context(), `update job_templates set
		name = coalesce($4, name),
		description = coalesce($5, description),
		head = coalesce($6, head),
		steps = coalesce($7::jsonb, steps),
		revision = $3 + 1,
		updated_by_user_id = $8,
		updated_at = now()
		where organization_id = $1 and id = $2 and revision = $3
		returning `+jobTemplateColumns,
		actor.OrganizationID, templateID, expected, name, description, head, stepsJSON, actor.UserID))
	if isJobTemplateNameTaken(err) {
		return nil, 0, jobTemplateNameTaken()
	}
	if errors.Is(err, pgx.ErrNoRows) {
		// Someone saved, archived or deleted it between the read and the write.
		latest, loadErr := api.loadJobTemplate(r, actor.OrganizationID, templateID)
		if loadErr != nil {
			return nil, 0, loadErr
		}
		return nil, 0, jobTemplateRevisionConflict(latest.Revision)
	}
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"jobTemplate": record}, http.StatusOK, nil
}

func (api *settingsAPI) archiveJobTemplate(r *http.Request, actor organizationActor) (any, int, error) {
	return api.setJobTemplateArchived(r, actor, true)
}

func (api *settingsAPI) restoreJobTemplate(r *http.Request, actor organizationActor) (any, int, error) {
	return api.setJobTemplateArchived(r, actor, false)
}

// setJobTemplateArchived archives or restores a template. Archiving keeps it readable for the jobs it made.
func (api *settingsAPI) setJobTemplateArchived(r *http.Request, actor organizationActor, archived bool) (any, int, error) {
	templateID, err := jobTemplatePathID(r)
	if err != nil {
		return nil, 0, err
	}
	record, err := scanJobTemplate(api.pool.QueryRow(r.Context(), `update job_templates set
		archived_at = case when $3 then now() else null end,
		updated_by_user_id = $4,
		updated_at = now()
		where organization_id = $1 and id = $2
		returning `+jobTemplateColumns,
		actor.OrganizationID, templateID, archived, actor.UserID))
	if isJobTemplateNameTaken(err) {
		return nil, 0, jobTemplateNameTaken()
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, jobTemplateNotFound()
	}
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"jobTemplate": record}, http.StatusOK, nil
}

func parseJobTemplateName(raw string) (string, error) {
	name := strings.TrimSpace(raw)
	if name == "" || utf8.RuneCountInString(name) > jobTemplateNameMaxLength {
		return "", jobTemplatePayloadError("name must be 1 to 120 characters")
	}
	return name, nil
}

func parseJobTemplateDescription(raw string) (string, error) {
	description := strings.TrimSpace(raw)
	if utf8.RuneCountInString(description) > jobTemplateDescMaxLength {
		return "", jobTemplatePayloadError("description must be at most 2000 characters")
	}
	return description, nil
}

func parseJobTemplateHead(raw string) (string, error) {
	if raw != "none" && raw != "ai_translate" {
		return "", jobTemplatePayloadError("head must be none or ai_translate")
	}
	return raw, nil
}

func wholeNumber(value *float64, low, high int) (int, bool) {
	if value == nil || *value != math.Trunc(*value) || *value < float64(low) || *value > float64(high) {
		return 0, false
	}
	return int(*value), true
}

// checkJobTemplateStepOrder refuses a translate step anywhere but first, or in a template that
// starts with AI translation: a translate task never comes after another job. The same rule as
// jobTemplateStepOrderError in the web app's job-template-types.ts.
func checkJobTemplateStepOrder(head string, steps []jobTemplateStep) error {
	for index, step := range steps {
		if step.Step != "translate" {
			continue
		}
		if index > 0 {
			return settingsFailure(http.StatusBadRequest, jobTemplateStepOrderCode, "A translate step can only be the first step.")
		}
		if head == "ai_translate" {
			return settingsFailure(http.StatusBadRequest, jobTemplateStepOrderCode, "A template that starts with AI translation cannot have a translate step.")
		}
	}
	return nil
}

func parseJobTemplateSteps(raw []jobTemplateStepBody) ([]jobTemplateStep, error) {
	if len(raw) < 1 || len(raw) > jobTemplateMaxSteps {
		return nil, jobTemplatePayloadError("A template has 1 to 10 steps")
	}
	steps := make([]jobTemplateStep, 0, len(raw))
	seen := make(map[string]struct{}, len(raw))
	for _, body := range raw {
		step, err := parseJobTemplateStep(body)
		if err != nil {
			return nil, err
		}
		if _, ok := seen[step.ID]; ok {
			return nil, jobTemplatePayloadError("Each step needs its own id")
		}
		seen[step.ID] = struct{}{}
		steps = append(steps, step)
	}
	return steps, nil
}

func parseJobTemplateStep(body jobTemplateStepBody) (jobTemplateStep, error) {
	var step jobTemplateStep
	if body.ID == nil || !jobTemplateStepIDPattern.MatchString(strings.TrimSpace(*body.ID)) {
		return step, jobTemplatePayloadError("Use 1 to 32 lowercase letters, digits or underscores")
	}
	step.ID = strings.TrimSpace(*body.ID)
	if body.Step == nil || (*body.Step != "translate" && *body.Step != "post_edit" && *body.Step != "proofread") {
		return step, jobTemplatePayloadError("step must be translate, post_edit or proofread")
	}
	step.Step = *body.Step
	if body.Title != nil {
		title := strings.TrimSpace(*body.Title)
		if utf8.RuneCountInString(title) > jobTemplateTitleMaxLength {
			return step, jobTemplatePayloadError("title must be at most 120 characters")
		}
		step.Title = &title
	}
	if body.Assignment == nil {
		return step, jobTemplatePayloadError("assignment is required")
	}
	assignment, err := parseJobTemplateAssignment(*body.Assignment)
	if err != nil {
		return step, err
	}
	step.Assignment = assignment
	if body.DueInHours != nil {
		hours, ok := wholeNumber(body.DueInHours, 1, jobTemplateMaxDueInHours)
		if !ok {
			return step, jobTemplatePayloadError("dueInHours must be a whole number from 1 to 8760")
		}
		step.DueInHours = &hours
	}
	if body.DifferentReviewer != nil {
		switch *body.DifferentReviewer {
		case "none", "previous", "all_earlier":
			mode := *body.DifferentReviewer
			step.DifferentReviewer = &mode
		default:
			return step, jobTemplatePayloadError("differentReviewer must be none, previous or all_earlier")
		}
	}
	if body.ClaimWithinHours != nil {
		hours, ok := wholeNumber(body.ClaimWithinHours, 1, jobTemplateMaxClaimHours)
		if !ok {
			return step, jobTemplatePayloadError("claimWithinHours must be a whole number from 1 to 720")
		}
		step.ClaimWithinHours = &hours
	}
	return step, nil
}

func parseJobTemplateAssignment(raw jobTemplateAssignmentRaw) (jobTemplateAssignment, error) {
	if raw.Mode == nil {
		return jobTemplateAssignment{}, jobTemplatePayloadError("assignment mode is required")
	}
	switch *raw.Mode {
	case "direct":
		userID, err := parseJobTemplateUserID(raw.WorkosUserID)
		if err != nil {
			return jobTemplateAssignment{}, err
		}
		return jobTemplateAssignment{Mode: "direct", WorkosUserID: userID}, nil
	case "claim", "auto":
		if raw.Audience == nil || len(*raw.Audience) < 1 || len(*raw.Audience) > jobTemplateMaxAudience {
			return jobTemplateAssignment{}, jobTemplatePayloadError("audience must list 1 to 20 people or teams")
		}
		audience := make([]jobTemplateAudience, 0, len(*raw.Audience))
		for _, row := range *raw.Audience {
			parsed, err := parseJobTemplateAudience(row)
			if err != nil {
				return jobTemplateAssignment{}, err
			}
			audience = append(audience, parsed)
		}
		assignment := jobTemplateAssignment{Mode: *raw.Mode, Audience: audience}
		if *raw.Mode == "auto" {
			assignment.Strategy = "least_busy"
			if raw.Strategy != nil {
				switch *raw.Strategy {
				case "least_busy", "round_robin", "first":
					assignment.Strategy = *raw.Strategy
				default:
					return jobTemplateAssignment{}, jobTemplatePayloadError("strategy must be least_busy, round_robin or first")
				}
			}
		}
		return assignment, nil
	case "unassigned", "at_apply":
		return jobTemplateAssignment{Mode: *raw.Mode}, nil
	}
	return jobTemplateAssignment{}, jobTemplatePayloadError("assignment mode is not supported")
}

func parseJobTemplateUserID(raw *string) (string, error) {
	if raw == nil {
		return "", jobTemplatePayloadError("workosUserId is required")
	}
	userID := strings.TrimSpace(*raw)
	if userID == "" || len(userID) > jobTemplateUserIDMaxLength {
		return "", jobTemplatePayloadError("workosUserId must be 1 to 128 characters")
	}
	return userID, nil
}

func parseJobTemplateAudience(raw jobTemplateAudienceRaw) (jobTemplateAudience, error) {
	var row jobTemplateAudience
	if raw.Roles != nil {
		if len(*raw.Roles) > jobTemplateMaxRoles {
			return row, jobTemplatePayloadError("roles may list at most 10 roles")
		}
		for _, role := range *raw.Roles {
			if !isWorkspaceRole(role) {
				return row, jobTemplatePayloadError("roles must be workspace roles")
			}
		}
		row.Roles = append([]string{}, (*raw.Roles)...)
	}
	if raw.Kind == nil {
		return row, jobTemplatePayloadError("audience kind is required")
	}
	switch *raw.Kind {
	case "user":
		userID, err := parseJobTemplateUserID(raw.WorkosUserID)
		if err != nil {
			return row, err
		}
		row.Kind, row.WorkosUserID = "user", userID
	case "team":
		if raw.TeamID == nil {
			return row, jobTemplatePayloadError("teamId is required")
		}
		teamID, err := uuid.Parse(*raw.TeamID)
		if err != nil {
			return row, jobTemplatePayloadError("teamId must be a UUID")
		}
		row.Kind, row.TeamID = "team", teamID.String()
	default:
		return row, jobTemplatePayloadError("audience kind must be user or team")
	}
	return row, nil
}

func isWorkspaceRole(role string) bool {
	for _, known := range authz.Roles {
		if role == known {
			return true
		}
	}
	return false
}

// checkJobTemplateSteps checks that everyone a step names is a member and every team is the
// workspace's, as a task made from the step would. Applying checks again: people leave.
func (api *settingsAPI) checkJobTemplateSteps(r *http.Request, organizationID string, steps []jobTemplateStep) error {
	for _, step := range steps {
		if err := api.checkJobTemplateAssignment(r, organizationID, step.Assignment); err != nil {
			var failure *settingsError
			if errors.As(err, &failure) {
				failure.details = map[string]any{"stepId": step.ID}
			}
			return err
		}
	}
	return nil
}

func (api *settingsAPI) checkJobTemplateAssignment(r *http.Request, organizationID string, assignment jobTemplateAssignment) error {
	var userIDs, teamIDs []string
	switch assignment.Mode {
	case "direct":
		userIDs = []string{assignment.WorkosUserID}
	case "claim", "auto":
		for _, row := range assignment.Audience {
			if row.Kind == "user" {
				userIDs = append(userIDs, row.WorkosUserID)
			} else {
				teamIDs = append(teamIDs, row.TeamID)
			}
		}
	default:
		return nil
	}
	if len(userIDs) > 0 {
		var members int
		if err := api.pool.QueryRow(r.Context(), `select count(distinct u.workos_user_id)
			from users u
			join organization_memberships m on m.user_id = u.id
			where m.organization_id = $1 and u.workos_user_id = any($2::text[])`,
			organizationID, userIDs).Scan(&members); err != nil {
			return err
		}
		if members != countDistinct(userIDs) {
			message := "Every person to assign must be a member of this organization."
			if assignment.Mode == "direct" {
				message = "The assignee must be a member of this organization."
			}
			return settingsBadRequest("assignee_not_found", message)
		}
	}
	if len(teamIDs) > 0 {
		var teams int
		if err := api.pool.QueryRow(r.Context(), `select count(*) from teams
			where organization_id = $1 and id = any($2::uuid[])`,
			organizationID, teamIDs).Scan(&teams); err != nil {
			return err
		}
		if teams != countDistinct(teamIDs) {
			return settingsBadRequest("invalid_task_audience", "Every team must be a team of the workspace")
		}
	}
	return nil
}

func countDistinct(values []string) int {
	seen := make(map[string]struct{}, len(values))
	for _, value := range values {
		seen[value] = struct{}{}
	}
	return len(seen)
}
