package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"

	"github.com/hyperlocalise/hyperlocalise/internal/nativejob"
	"github.com/jackc/pgx/v5"
)

// projectJobAddKeysHandler adds chosen strings to an open key job in a project, and answers how
// many were new to it.
func (api *projectAPI) projectJobAddKeysHandler(r *http.Request, actor projectActor) (any, int, error) {
	projectID, projectOK := jobProjectIDParam(r.PathValue("projectId"))
	jobID, jobOK := jobIDParam(r.PathValue("jobId"))
	if !projectOK || !jobOK {
		return nil, 0, projectJobNotFound()
	}
	var body struct {
		StringIDs []string `json:"stringIds"`
	}
	invalid := projectFailure(http.StatusBadRequest, "invalid_job_payload", "Invalid job payload")
	if err := decodeProjectBody(r, &body); err != nil {
		return nil, 0, invalid
	}
	if len(body.StringIDs) == 0 || len(body.StringIDs) > maxKeyJobStrings {
		return nil, 0, invalid
	}
	for _, id := range body.StringIDs {
		if !isUUID36(id) {
			return nil, 0, invalid
		}
	}
	if !actor.canWriteJobs() {
		return nil, 0, projectForbidden()
	}
	added, payload, err := api.addKeyJobStrings(r.Context(), actor, projectID, jobID, body.StringIDs)
	if err != nil {
		return nil, 0, mapJobCreateError(err)
	}
	// Reports counts the new strings too; those it already has are not recorded twice.
	if added > 0 {
		var input struct {
			SourceLocale  any             `json:"sourceLocale"`
			TargetLocales json.RawMessage `json:"targetLocales"`
		}
		_ = json.Unmarshal(payload, &input)
		locales := jobPayloadLocales(input.TargetLocales)
		if source, ok := input.SourceLocale.(string); ok && len(locales) > 0 {
			api.startTaskAnalysis(context.WithoutCancel(r.Context()), actor, projectID, jobID, "review", nil, source, locales)
		}
	}
	return map[string]any{"added": added}, http.StatusOK, nil
}

// addKeyJobStrings links visible strings in the project's files to an open key job. A key job
// holds strings of one branch only, so picked strings of another branch are left out. The job row
// is locked, so two adds at once count the limit correctly.
func (api *projectAPI) addKeyJobStrings(ctx context.Context, actor projectActor, projectID, jobID string, stringIDs []string) (int64, []byte, error) {
	tx, err := api.beginJobTx(ctx)
	if err != nil {
		return 0, nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var status string
	var jobType, recordedBranch *string
	var payload []byte
	var forPeople bool
	err = tx.QueryRow(ctx, `
        select j.status::text, d.type::text, j.input_payload,
            case when jsonb_typeof(j.input_payload->'branch') = 'string' then j.input_payload->>'branch' end,
            (`+taskStepSQL+`) is not null
        from jobs j
        left join translation_job_details d on d.job_id = j.id
        where j.id = $4 and j.project_id = $5 and `+accessibleJobSQL()+`
        for update of j`,
		actor.organizationID, actor.canReadAllTeams(), actor.userID, jobID, projectID,
	).Scan(&status, &jobType, &payload, &recordedBranch, &forPeople)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, nil, projectJobNotFound()
	}
	if err != nil {
		return 0, nil, fmt.Errorf("lock key job: %w", err)
	}
	if jobType == nil || *jobType != "keys" {
		return 0, nil, keyJobNotOpen("not_key_job")
	}
	if status != "waiting_for_review" {
		return 0, nil, keyJobNotOpen("job_not_open")
	}

	branch := nativejob.NormalizeBranchName(stringFromPtr(recordedBranch))
	if branch == "" || branch == "main" {
		// A job made before key jobs recorded a branch is on the branch of the strings it holds.
		if err := tx.QueryRow(ctx, `select coalesce((
            select k.branch_name from translation_job_keys jk
            join project_translation_keys k on k.id = jk.translation_key_id
            where jk.job_id = $1 limit 1), 'main')`, jobID).Scan(&branch); err != nil {
			return 0, nil, fmt.Errorf("read key job branch: %w", err)
		}
	}

	var matched int
	var added int64
	if err := tx.QueryRow(ctx, `
        with visible as (
            select id from project_translation_keys
            where organization_id = $1 and project_id = $2 and not is_hidden
                and repository_source_file_id is not null and branch_name = $3 and id = any($4::uuid[])
        ), added as (
            insert into translation_job_keys (job_id, translation_key_id)
            select $5::text, id from visible
            on conflict do nothing
            returning 1
        )
        select (select count(*) from visible), (select count(*) from added)`,
		actor.organizationID, projectID, branch, stringIDs, jobID).Scan(&matched, &added); err != nil {
		return 0, nil, fmt.Errorf("add key job strings: %w", err)
	}
	if matched == 0 {
		return 0, nil, projectFailure(http.StatusBadRequest, "no_strings_matched", "No visible strings in the project's files match the selection")
	}
	var total int
	if err := tx.QueryRow(ctx, `select count(*) from translation_job_keys where job_id = $1`, jobID).Scan(&total); err != nil {
		return 0, nil, fmt.Errorf("count key job strings: %w", err)
	}
	if total > maxKeyJobStrings {
		return 0, nil, projectFailure(http.StatusBadRequest, "too_many_strings", "A key job holds at most 5,000 strings")
	}
	if forPeople {
		if err := nativejob.RefuseTaskSharingStrings(ctx, tx, actor.organizationID, projectID, jobID); err != nil {
			return 0, nil, err
		}
	}
	if _, err := updateJobsTracked(ctx, tx, actor.userID, `updated_at = now()`, `j.id = $1`, jobID); err != nil {
		return 0, nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return 0, nil, fmt.Errorf("commit key job strings: %w", err)
	}
	return added, payload, nil
}

func keyJobNotOpen(code string) error {
	return projectFailure(http.StatusConflict, code, "Strings can only be added to an open key job")
}
