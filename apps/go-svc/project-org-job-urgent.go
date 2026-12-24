package main

import (
	"context"
	"fmt"
	"net/http"

	"github.com/jackc/pgx/v5"
)

// A manager marks a job as urgent (jobs.is_urgent), or only some of its files
// (jobs.urgent_source_file_ids). Only a job on chosen strings has several files; one that takes
// every string of a file is marked as a whole.

// jobFileUrgency marks one file of a job, by its repository source file id, as urgent or not.
type jobFileUrgency struct {
	id     string
	urgent bool
}

// setSQL is the job's new list of urgent files; idParam names the file's parameter.
func (f jobFileUrgency) setSQL(idParam string) string {
	without := "array_remove(j.urgent_source_file_ids, " + idParam + "::uuid)"
	if f.urgent {
		return "array_append(" + without + ", " + idParam + "::uuid)"
	}
	return without
}

func jobHasFile(ctx context.Context, tx pgx.Tx, jobID, fileID string) (bool, error) {
	var has bool
	if err := tx.QueryRow(ctx, `select exists (
            select 1 from translation_job_keys jk
            join project_translation_keys k on k.id = jk.translation_key_id
            where jk.job_id = $1 and k.repository_source_file_id = $2::uuid)`, jobID, fileID).Scan(&has); err != nil {
		return false, fmt.Errorf("check job file: %w", err)
	}
	return has, nil
}

// jobFile is a file a job on chosen strings has strings of.
type jobFile struct {
	ID          string `json:"id"`
	Path        string `json:"path"`
	Branch      string `json:"branch"`
	StringCount int    `json:"stringCount"`
	Urgent      bool   `json:"urgent"`
}

// loadJobFiles lists the files of a job on chosen strings, urgent ones first. A job on a whole
// file has none: its file is the job's own.
func loadJobFiles(ctx context.Context, db dictionaryDB, organizationID, jobID string) ([]jobFile, error) {
	rows, err := db.Query(ctx, `
        select f.id::text, f.source_path, f.branch_name, count(*)::int as string_count,
            f.id = any(j.urgent_source_file_ids) as urgent
        from jobs j
        join translation_job_keys jk on jk.job_id = j.id
        join project_translation_keys k on k.id = jk.translation_key_id and not k.is_hidden
        join repository_source_files f on f.id = k.repository_source_file_id
        where j.id = $1 and j.organization_id = $2
        group by j.id, f.id
        order by urgent desc, f.source_path, f.id`, jobID, organizationID)
	if err != nil {
		return nil, fmt.Errorf("list job files: %w", err)
	}
	files, err := pgx.CollectRows(rows, pgx.RowToStructByPos[jobFile])
	if err != nil {
		return nil, fmt.Errorf("list job files: %w", err)
	}
	return files, nil
}

// jobUrgentBody marks the job, or with sourceFileId one of its files.
type jobUrgentBody struct {
	Urgent       *bool   `json:"urgent"`
	SourceFileID *string `json:"sourceFileId"`
}

func (b jobUrgentBody) changes() (bulkJobChanges, bool) {
	switch {
	case b.Urgent == nil:
		return bulkJobChanges{}, false
	case b.SourceFileID == nil:
		return bulkJobChanges{urgent: b.Urgent}, true
	case !isUUID36(*b.SourceFileID):
		return bulkJobChanges{}, false
	default:
		return bulkJobChanges{urgentFile: &jobFileUrgency{id: *b.SourceFileID, urgent: *b.Urgent}}, true
	}
}

// orgJobUrgentHandler: `PUT /v1/orgs/{slug}/jobs/{jobId}/urgent` marks an unfinished job, or one of
// its files, as urgent or no longer urgent, for a manager or the job's creator. It answers with the
// fresh job.
func (api *projectAPI) orgJobUrgentHandler(r *http.Request, actor projectActor) (any, int, error) {
	jobID, err := api.orgJobAction(r, actor)
	if err != nil {
		return nil, 0, err
	}
	var body jobUrgentBody
	if err := decodeProjectBody(r, &body); err != nil {
		return nil, 0, err
	}
	changes, ok := body.changes()
	if !ok {
		return nil, 0, projectFailure(http.StatusBadRequest, "invalid_request_body", "Invalid urgent payload")
	}
	if err := api.requireManagedProjectJob(r.Context(), actor, orgJobScope(actor, jobID, false), true); err != nil {
		return nil, 0, err
	}
	if err := api.saveJobChanges(r.Context(), actor, jobID, changes); err != nil {
		return nil, 0, err
	}
	return api.orgJobDetailHandler(r, actor)
}
