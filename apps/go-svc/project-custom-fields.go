package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/customfield"
	"github.com/jackc/pgx/v5"
)

// Values of the workspace's own fields on projects and jobs. Project and job answers carry them
// as customFieldValues, by field id; a vendor never gets them. One route sets them, on one
// project or job or on many picked in a list.

const (
	maxCustomFieldTargets = 100
	// maxJobFieldFilters is the most field values one jobs list is narrowed to.
	maxJobFieldFilters = 50
	// noFieldValue, in place of a value, asks for jobs without one.
	noFieldValue = "none"
)

// jobFieldFilter is one field a jobs list is narrowed by: any of its values, as stored, or none.
type jobFieldFilter struct {
	fieldID string
	values  []string
	empty   bool
}

// parseJobFieldFilters reads `field=<field id>:<value>`, which may repeat. A value is an option id,
// true, false or none. Values of one field widen the list and fields narrow it.
func parseJobFieldFilters(raw []string) ([]jobFieldFilter, bool) {
	if len(raw) > maxJobFieldFilters {
		return nil, false
	}
	var filters []jobFieldFilter
	for _, entry := range raw {
		fieldID, value, found := strings.Cut(entry, ":")
		if !found || !isUUID36(fieldID) || value == "" || len(value) > jobParamMaxLength {
			return nil, false
		}
		at := slices.IndexFunc(filters, func(f jobFieldFilter) bool { return f.fieldID == fieldID })
		if at < 0 {
			filters = append(filters, jobFieldFilter{fieldID: fieldID})
			at = len(filters) - 1
		}
		if value == noFieldValue {
			filters[at].empty = true
		} else {
			filters[at].values = append(filters[at].values, value)
		}
	}
	return filters, true
}

// jobFieldSort orders a jobs list by one field: `sortField=<field id>`, with a `-` before it for
// the other way round.
type jobFieldSort struct {
	fieldID    string
	descending bool
}

func parseJobFieldSort(raw string) (*jobFieldSort, bool) {
	if raw == "" {
		return nil, true
	}
	id, descending := strings.CutPrefix(raw, "-")
	if !isUUID36(id) {
		return nil, false
	}
	return &jobFieldSort{fieldID: id, descending: descending}, true
}

// sql matches jobs (aliased j) by the filter, with its parameters at the given places.
func (f jobFieldFilter) sql(fieldParam, valuesParam int) string {
	value := fmt.Sprintf(`exists (select 1 from job_custom_field_values fv
                where fv.job_id = j.id and fv.field_id = $%d::uuid
                    and (fv.value ?| $%d::text[] or fv.value #>> '{}' = any($%d::text[])))`,
		fieldParam, valuesParam, valuesParam)
	if !f.empty {
		return value
	}
	return "(" + value + fmt.Sprintf(` or not exists (select 1 from job_custom_field_values fv
                where fv.job_id = j.id and fv.field_id = $%d::uuid))`, fieldParam)
}

// orderSQL orders jobs (aliased j) by the field: numbers by amount, choices in their list's order,
// the rest as text. Jobs without a value stay last either way.
func (s jobFieldSort) orderSQL(fieldParam int) string {
	direction := "asc"
	if s.descending {
		direction = "desc"
	}
	from := fmt.Sprintf(` from job_custom_field_values fv where fv.job_id = j.id and fv.field_id = $%d::uuid)`, fieldParam)
	return `(select case jsonb_typeof(fv.value)
                when 'number' then (fv.value #>> '{}')::numeric
                when 'boolean' then (fv.value = 'true'::jsonb)::int
                else (select min(o.position) from custom_field_options o
                    where o.field_id = fv.field_id and fv.value ? o.id::text) end` + from + " " + direction + ` nulls last,
            (select lower(fv.value #>> '{}')` + from + " " + direction + ` nulls last,
            ` + jobListOrderSQL(false)
}

// attachJobCustomFields gives each job its values. A vendor's jobs lose them again in
// redactJobForVendor.
func (api *projectAPI) attachJobCustomFields(ctx context.Context, organizationID string, jobs []jobWithProjectRecord) error {
	ids := make([]string, len(jobs))
	for i := range jobs {
		ids[i] = jobs[i].ID
	}
	values, err := customfield.ValuesByID(ctx, api.pool, customfield.Jobs, organizationID, ids)
	if err != nil {
		return err
	}
	for i := range jobs {
		jobs[i].CustomFieldValues = values[jobs[i].ID]
	}
	return nil
}

func projectCustomFieldError(err error) error {
	status, code, message, field := customFieldFailure(err)
	if code == "" {
		return err
	}
	if field != "" {
		return projectFailureDetails(status, code, message, map[string]any{"field": field})
	}
	return projectFailure(status, code, message)
}

type customFieldValuesBody struct {
	Target       string                     `json:"target"`
	IDs          []string                   `json:"ids"`
	CustomFields map[string]json.RawMessage `json:"customFields"`
}

// setCustomFieldValuesHandler: `PUT /v1/orgs/{slug}/custom-field-values` sets the same values on
// one or many projects or jobs, by field id or key; null clears one. All are changed or none is.
// Whoever may change the project, and a manager or the job's creator, may set them, also on a
// finished job.
func (api *projectAPI) setCustomFieldValuesHandler(r *http.Request, actor projectActor) (any, int, error) {
	var body customFieldValuesBody
	if err := decodeProjectBody(r, &body); err != nil {
		return nil, 0, err
	}
	ids := make([]string, 0, len(body.IDs))
	for _, raw := range body.IDs {
		if id := strings.TrimSpace(raw); id != "" && !slices.Contains(ids, id) {
			ids = append(ids, id)
		}
	}
	if len(ids) == 0 || len(ids) > maxCustomFieldTargets {
		return nil, 0, projectFailure(http.StatusBadRequest, customFieldInvalidPayload, "Name 1 to 100 projects or jobs")
	}
	var check func(context.Context, pgx.Tx, projectActor, []string) ([]activityLogEventInput, error)
	target := customfield.Projects
	switch body.Target {
	case customfield.UsedOnProject:
		check = api.checkProjectsForFields
	case customfield.UsedOnJob:
		check, target = api.checkJobsForFields, customfield.Jobs
	default:
		return nil, 0, projectFailure(http.StatusBadRequest, customFieldInvalidPayload, "target must be project or job")
	}

	ctx := r.Context()
	var activity []activityLogEventInput
	err := pgx.BeginFunc(ctx, api.pool, func(tx pgx.Tx) error {
		var err error
		if activity, err = check(ctx, tx, actor, ids); err != nil {
			return err
		}
		return customfield.SetValues(ctx, tx, target, actor.organizationID, actor.userID, ids, body.CustomFields)
	})
	if err != nil {
		return nil, 0, projectCustomFieldError(err)
	}
	for _, event := range activity {
		api.publishActivity(ctx, event)
	}
	values, err := customfield.ValuesByID(ctx, api.pool, target, actor.organizationID, ids)
	if err != nil {
		return nil, 0, err
	}
	answer := make(map[string]customfield.StoredValues, len(ids))
	for _, id := range ids {
		answer[id] = customfield.StoredValues{}
		if stored, ok := values[id]; ok {
			answer[id] = stored
		}
	}
	return map[string]any{"values": answer}, http.StatusOK, nil
}

// customFieldActivity lists new values on a project or job in the activity log.
func customFieldActivity(actor projectActor, eventType, targetKind, targetID string, payload map[string]any) activityLogEventInput {
	payload["changedFields"] = []string{"customFields"}
	return activityLogEventInput{
		ActorUserID:    actor.userID,
		EventType:      eventType,
		OrganizationID: actor.organizationID,
		Payload:        payload,
		TargetID:       targetID,
		TargetKind:     targetKind,
	}
}

// checkProjectsForFields locks the projects, and refuses unless the actor may change every one of
// them. updated_at stays: both lists are ordered by it, and a row would jump away from under
// whoever fills in a column.
func (api *projectAPI) checkProjectsForFields(ctx context.Context, tx pgx.Tx, actor projectActor, ids []string) ([]activityLogEventInput, error) {
	if !actor.canMutateProjects() {
		return nil, projectForbidden()
	}
	tag, err := tx.Exec(ctx, `select 1 from projects p
		where p.id = any($1::text[]) and p.organization_id = $2 and p.source = 'native' and `+
		formatProjectManageAccessSQL(3, 4, 2)+` order by p.id for share of p`,
		ids, actor.organizationID, actor.canReadAllTeams(), actor.userID)
	if err != nil {
		return nil, fmt.Errorf("lock projects: %w", err)
	}
	if tag.RowsAffected() != int64(len(ids)) {
		return nil, projectNotFound()
	}
	activity := make([]activityLogEventInput, len(ids))
	for i, id := range ids {
		activity[i] = customFieldActivity(actor, "project_settings_changed", "project", id, map[string]any{"projectId": id})
	}
	return activity, nil
}

// checkJobsForFields is checkProjectsForFields for jobs.
func (api *projectAPI) checkJobsForFields(ctx context.Context, tx pgx.Tx, actor projectActor, ids []string) ([]activityLogEventInput, error) {
	if !actor.canWriteJobs() || actor.isVendor() {
		return nil, projectForbidden()
	}
	rows, err := tx.Query(ctx, `select j.id, j.kind::text, j.project_id, j.created_by_user_id::text from jobs j
		where `+accessibleJobSQL()+` and j.id = any($4::text[]) order by j.id for share of j`,
		actor.organizationID, actor.canReadAllTeams(), actor.userID, ids)
	if err != nil {
		return nil, fmt.Errorf("lock jobs: %w", err)
	}
	type lockedJob struct {
		ID, Kind             string
		ProjectID, CreatedBy *string
	}
	jobs, err := pgx.CollectRows(rows, pgx.RowToStructByPos[lockedJob])
	if err != nil {
		return nil, fmt.Errorf("lock jobs: %w", err)
	}
	if len(jobs) != len(ids) {
		return nil, projectJobNotFound()
	}
	checked := map[string]bool{}
	activity := make([]activityLogEventInput, len(jobs))
	for i, job := range jobs {
		if !actor.mayManageJob(job.CreatedBy) {
			return nil, projectFailure(http.StatusForbidden, "forbidden", "Only managers or the job's creator can change it")
		}
		payload := map[string]any{"jobId": job.ID, "kind": job.Kind}
		if job.ProjectID != nil {
			payload["projectId"] = *job.ProjectID
			if !checked[*job.ProjectID] {
				checked[*job.ProjectID] = true
				if err := holdJobActionToGrants(ctx, tx, actor, actionJob{ProjectID: job.ProjectID}, false); err != nil {
					return nil, err
				}
			}
		}
		activity[i] = customFieldActivity(actor, "job_updated", "job", job.ID, payload)
	}
	return activity, nil
}
