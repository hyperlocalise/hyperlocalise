package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

// Reference files of a job: a brief, a layout or an older translation that the people doing the job
// read. They are not translated and no model gets them. Everyone who can open the job's page can
// download them, a vendor included. A job shows the files of every step linked to it, so a reviewer
// has what the translator had, also when the review was made or linked later. A file is saved on each
// step there is when it is added, so it stays when one of them is deleted.

const (
	jobReferenceFilesMax = 20
	// jobReferenceJobsMax is how many jobs one request may name.
	jobReferenceJobsMax = 1000
	// jobReferenceStepsMax bounds how far the steps linked to a job are followed each way.
	jobReferenceStepsMax = 20
)

type jobReferenceFile struct {
	ID          string    `json:"id"`
	Filename    string    `json:"filename"`
	ContentType string    `json:"contentType"`
	ByteSize    int64     `json:"byteSize"`
	AddedAt     time.Time `json:"addedAt"`
	// AddedBy is left out for a vendor, who does not see who works in the workspace.
	AddedBy   *jobReferenceFileAdder `json:"addedBy"`
	CanRemove bool                   `json:"canRemove"`
	// Opens is null for everyone who may not manage the job.
	Opens []jobReferenceFileOpen `json:"opens"`
}

type jobReferenceFileAdder struct {
	UserID    string  `json:"userId"`
	Name      string  `json:"name"`
	AvatarURL *string `json:"avatarUrl"`
}

type jobReferenceFilesAddBody struct {
	UploadID string   `json:"uploadId"`
	JobIDs   []string `json:"jobIds"`
}

// jobPagesVisibleSQL is true for a native job j whose page the actor may open, with its arguments:
// the team rule, or their own open or waiting task whatever the project's team, or an unclaimed task
// they may claim. A vendor has only the last two, and the tasks of a vendor team they manage: a team
// they were left in gives them nothing.
func jobPagesVisibleSQL(actor projectActor) (string, []any) {
	if actor.isVendor() {
		return vendorVisibleJobSQL(1, 2), []any{actor.organizationID, actor.userID}
	}
	return "(" + overviewJobsVisibleSQL() + " or " + ownedFileTaskSQL(1, 3, true) + " or " + availableTaskSQL(1, 3) + ")",
		[]any{actor.organizationID, actor.canReadAllTeams(), actor.userID}
}

// jobPageScope is one of the jobs of jobPagesVisibleSQL.
func jobPageScope(actor projectActor, jobID string) jobScope {
	visible, args := jobPagesVisibleSQL(actor)
	args = append(args, jobID)
	return jobScope{where: visible + " and j.id = $" + strconv.Itoa(len(args)), args: args}
}

// jobReferenceFilesHandler lists a job's reference files. Open to vendors.
func (api *projectAPI) jobReferenceFilesHandler(r *http.Request, actor projectActor) (any, int, error) {
	jobID, createdBy, err := api.readableJob(r, actor)
	if err != nil {
		return nil, 0, err
	}
	rows, err := api.pool.Query(r.Context(), `
        with recursive `+jobStepsSQL(1)+`, attached as (
            select distinct on (a.stored_file_id) a.stored_file_id, a.created_at, a.added_by_user_id
            from job_reference_files a
            where a.job_id in (select id from linked) and a.organization_id = $2
            order by a.stored_file_id, a.created_at
        )
        select f.id, f.filename, f.content_type, f.byte_size, a.created_at, a.added_by_user_id::text,
            coalesce(nullif(trim(concat_ws(' ', u.first_name, u.last_name)), ''), u.email), u.avatar_url
        from attached a
        join stored_files f on f.id = a.stored_file_id
        left join users u on u.id = a.added_by_user_id
        order by a.created_at, f.filename, f.id`, []string{jobID}, actor.organizationID)
	if err != nil {
		return nil, 0, fmt.Errorf("list job reference files: %w", err)
	}
	files, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (jobReferenceFile, error) {
		var file jobReferenceFile
		var addedByID, name, avatarURL *string
		err := row.Scan(&file.ID, &file.Filename, &file.ContentType, &file.ByteSize, &file.AddedAt, &addedByID, &name, &avatarURL)
		file.CanRemove = mayRemoveJobReferenceFile(actor, createdBy, addedByID)
		if addedByID != nil && name != nil && !actor.isVendor() {
			file.AddedBy = &jobReferenceFileAdder{UserID: *addedByID, Name: *name, AvatarURL: avatarURL}
		}
		return file, err
	})
	if err != nil {
		return nil, 0, fmt.Errorf("read job reference files: %w", err)
	}
	if actor.mayManageJob(createdBy) {
		if err := api.addJobReferenceFileOpens(r.Context(), actor.organizationID, jobID, files); err != nil {
			return nil, 0, err
		}
	}
	return map[string]any{"files": files}, http.StatusOK, nil
}

// jobReferenceFileDownloadHandler gives a short-lived link to one file. Open to vendors.
func (api *projectAPI) jobReferenceFileDownloadHandler(r *http.Request, actor projectActor) (any, int, error) {
	if api.storedFiles == nil {
		return nil, 0, projectFailure(http.StatusServiceUnavailable, "object_storage_unavailable", "Object storage is unavailable")
	}
	jobID, _, err := api.readableJob(r, actor)
	if err != nil {
		return nil, 0, err
	}
	fileID := strings.TrimSpace(r.PathValue("fileId"))
	var attached bool
	if err := api.pool.QueryRow(r.Context(), `with recursive `+jobStepsSQL(1)+`
        select exists (select 1 from job_reference_files
            where job_id in (select id from linked) and stored_file_id = $2 and organization_id = $3)`,
		[]string{jobID}, fileID, actor.organizationID).Scan(&attached); err != nil {
		return nil, 0, fmt.Errorf("check job reference file: %w", err)
	}
	if !attached {
		return nil, 0, storedFileNotFound()
	}
	record, err := api.storedFiles.Load(r.Context(), actor.organizationID, fileID)
	if errors.Is(err, errStoredFileNotFound) {
		return nil, 0, storedFileNotFound()
	}
	if err != nil {
		return nil, 0, err
	}
	link, status, err := api.storedFileLink(r.Context(), record, 0)
	if err != nil {
		return nil, 0, err
	}
	api.logJobReferenceFileOpen(r.Context(), actor, jobID, record)
	return link, status, nil
}

// projectJobReferenceFilesAddHandler puts one uploaded file on jobs of a project, and on the steps
// linked to them. New job sends every job it made; a job's page sends that job.
func (api *projectAPI) projectJobReferenceFilesAddHandler(r *http.Request, actor projectActor) (any, int, error) {
	if !actor.canWriteJobs() {
		return nil, 0, projectForbidden()
	}
	projectID, _, err := api.managedWorkflowProject(r, actor)
	if err != nil {
		return nil, 0, err
	}
	var body jobReferenceFilesAddBody
	if err := decodeProjectBody(r, &body); err != nil {
		return nil, 0, err
	}
	if len(body.JobIDs) == 0 || len(body.JobIDs) > jobReferenceJobsMax {
		return nil, 0, invalidJobBody(fmt.Sprintf("jobIds takes 1 to %d jobs", jobReferenceJobsMax))
	}
	if api.storedFiles == nil {
		return nil, 0, projectFailure(http.StatusServiceUnavailable, "object_storage_unavailable", "Object storage is unavailable")
	}
	ctx := r.Context()
	if err := refuseArchivedProject(ctx, api.pool, projectID); err != nil {
		return nil, 0, err
	}
	upload, err := api.storedFiles.claimUpload(ctx, body.UploadID, uploadExpectation{
		OrganizationID: actor.organizationID, UserID: actor.userID, Purpose: uploadPurposeJobReference, ProjectID: projectID,
	})
	if err != nil {
		return nil, 0, uploadClaimFailure(err)
	}

	record, err := api.storedFiles.storeClaimedUpload(ctx, upload, storedFileCreateInput{Role: "reference", SourceKind: "editor_upload"})
	if err != nil {
		return nil, 0, uploadClaimFailure(err)
	}
	if err := api.addJobReferenceFile(ctx, actor, projectID, record.ID, body.JobIDs); err != nil {
		api.removeStoredFile(record)
		return nil, 0, err
	}
	return map[string]any{"file": map[string]any{
		"id": record.ID, "filename": record.Filename, "contentType": record.ContentType, "byteSize": record.ByteSize,
	}}, http.StatusCreated, nil
}

func (api *projectAPI) addJobReferenceFile(ctx context.Context, actor projectActor, projectID, fileID string, jobIDs []string) error {
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	withSteps, err := lockJobsWithSteps(ctx, tx, actor.organizationID, projectID, jobIDs)
	if err != nil {
		return err
	}
	// Counted as a job's page shows them: with the files of the steps linked to it.
	var full bool
	if err := tx.QueryRow(ctx, `with recursive `+jobStepsSQL(1)+`
        select exists (select 1 from linked join job_reference_files a on a.job_id = linked.id
            group by linked.root having count(distinct a.stored_file_id) >= $2)`, jobIDs, jobReferenceFilesMax).Scan(&full); err != nil {
		return fmt.Errorf("count job reference files: %w", err)
	}
	if full {
		return projectFailure(http.StatusConflict, "too_many_reference_files",
			fmt.Sprintf("A job can have up to %d reference files", jobReferenceFilesMax))
	}
	if _, err := tx.Exec(ctx, `insert into job_reference_files (organization_id, job_id, stored_file_id, added_by_user_id)
        select $1, id, $3, $4 from unnest($2::text[]) as id`, actor.organizationID, withSteps, fileID, actor.userID); err != nil {
		return fmt.Errorf("add job reference file: %w", err)
	}
	return tx.Commit(ctx)
}

// jobReferenceFileRemoveHandler takes a file off a job and the steps linked to it, for a manager,
// the job's creator or whoever added the file. The file itself goes with its last job.
func (api *projectAPI) jobReferenceFileRemoveHandler(r *http.Request, actor projectActor) (any, int, error) {
	jobID, err := api.orgJobAction(r, actor)
	if err != nil {
		return nil, 0, err
	}
	ctx := r.Context()
	scope := orgJobScope(actor, jobID, false)
	if err := api.requireManagedProjectJob(ctx, actor, scope, false); err != nil {
		return nil, 0, err
	}
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	fileID := strings.TrimSpace(r.PathValue("fileId"))
	var projectID, createdBy *string
	err = tx.QueryRow(ctx, `select j.project_id, j.created_by_user_id::text from jobs j where `+scope.where, scope.args...).
		Scan(&projectID, &createdBy)
	if errors.Is(err, pgx.ErrNoRows) || err == nil && projectID == nil {
		return nil, 0, projectJobNotFound()
	}
	if err != nil {
		return nil, 0, fmt.Errorf("read job of reference file: %w", err)
	}
	jobIDs, err := lockJobsWithSteps(ctx, tx, actor.organizationID, *projectID, []string{jobID})
	if err != nil {
		return nil, 0, err
	}
	var addedBy *string
	err = tx.QueryRow(ctx, `select added_by_user_id::text from job_reference_files
        where stored_file_id = $1 and job_id = any($2::text[]) order by created_at limit 1`, fileID, jobIDs).Scan(&addedBy)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, storedFileNotFound()
	}
	if err != nil {
		return nil, 0, fmt.Errorf("read job reference file: %w", err)
	}
	if !mayRemoveJobReferenceFile(actor, createdBy, addedBy) {
		return nil, 0, projectFailure(http.StatusForbidden, "forbidden", "Only managers, the job's creator or whoever added the file can remove it")
	}
	if _, err := tx.Exec(ctx, `delete from job_reference_files where stored_file_id = $1 and job_id = any($2::text[])`,
		fileID, jobIDs); err != nil {
		return nil, 0, fmt.Errorf("remove job reference file: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, err
	}
	api.removeUnusedReferenceFiles(ctx, actor.organizationID, []string{fileID})
	return nil, http.StatusNoContent, nil
}

func mayRemoveJobReferenceFile(actor projectActor, jobCreatedBy, addedBy *string) bool {
	return actor.mayManageJob(jobCreatedBy) ||
		!actor.isVendor() && actor.canWriteJobs() && addedBy != nil && *addedBy == actor.userID
}

// readableJob is the native job a request names, if the actor may open its page, and who made it.
func (api *projectAPI) readableJob(r *http.Request, actor projectActor) (string, *string, error) {
	jobID, ok := jobIDParam(r.PathValue("jobId"))
	if !ok {
		return "", nil, projectJobNotFound()
	}
	scope := jobPageScope(actor, jobID)
	var createdBy *string
	err := api.pool.QueryRow(r.Context(), `select j.created_by_user_id::text from jobs j where `+scope.where+`
        and not exists (select 1 from external_job_details e where e.job_id = j.id)`, scope.args...).Scan(&createdBy)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil, projectJobNotFound()
	}
	if err != nil {
		return "", nil, fmt.Errorf("read job: %w", err)
	}
	return jobID, createdBy, nil
}

// jobStepsSQL names the steps linked to each job in the text[] parameter jobIDs, before and after,
// with the job itself, as linked(root, id): root is the job and id a step. It goes after "with recursive".
func jobStepsSQL(jobIDs int) string {
	return fmt.Sprintf(`earlier(root, id, after_job_id, depth) as (
            select j.id, j.id, j.after_job_id, 0 from jobs j where j.id = any($%[1]d::text[])
            union
            select earlier.root, j.id, j.after_job_id, earlier.depth + 1 from earlier join jobs j on j.id = earlier.after_job_id
            where earlier.depth < %[2]d
        ), linked(root, id, depth) as (
            select distinct root, id, 0 from earlier
            union
            select linked.root, j.id, linked.depth + 1 from linked join jobs j on j.after_job_id = linked.id
            where linked.depth < %[2]d
        )`, jobIDs, jobReferenceStepsMax)
}

// keepReferenceFilesOfDeletedJobs saves, on the steps that stay, the files they show only because
// they are linked to a job about to be deleted. Without the link they would lose them.
func keepReferenceFilesOfDeletedJobs(ctx context.Context, tx pgx.Tx, jobIDs []string) error {
	rows, err := tx.Query(ctx, `with recursive `+jobStepsSQL(1)+`
        select distinct id from linked where not (id = any($1::text[]))`, jobIDs)
	if err != nil {
		return fmt.Errorf("list steps of deleted jobs: %w", err)
	}
	staying, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return fmt.Errorf("list steps of deleted jobs: %w", err)
	}
	if len(staying) == 0 {
		return nil
	}
	if _, err := tx.Exec(ctx, `with recursive `+jobStepsSQL(1)+`
        insert into job_reference_files (organization_id, job_id, stored_file_id, added_by_user_id, created_at)
        select distinct on (linked.root, a.stored_file_id) a.organization_id, linked.root, a.stored_file_id, a.added_by_user_id, a.created_at
        from linked join job_reference_files a on a.job_id = linked.id
        order by linked.root, a.stored_file_id, a.created_at
        on conflict do nothing`, staying); err != nil {
		return fmt.Errorf("keep reference files of deleted jobs: %w", err)
	}
	return nil
}

// lockJobsWithSteps locks native jobs of a project and the steps linked to them, before and after,
// and returns their ids. It fails when one of the named jobs is not in the project.
func lockJobsWithSteps(ctx context.Context, tx pgx.Tx, organizationID, projectID string, jobIDs []string) ([]string, error) {
	rows, err := tx.Query(ctx, `
        with recursive `+jobStepsSQL(3)+`
        select j.id from jobs j
        where j.organization_id = $1 and j.project_id = $2 and j.id in (select id from linked)
            and not exists (select 1 from external_job_details e where e.job_id = j.id)
        order by j.id for update of j`, organizationID, projectID, jobIDs)
	if err != nil {
		return nil, fmt.Errorf("lock jobs for reference files: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return nil, fmt.Errorf("lock jobs for reference files: %w", err)
	}
	locked := make(map[string]bool, len(ids))
	for _, id := range ids {
		locked[id] = true
	}
	for _, id := range jobIDs {
		if !locked[id] {
			return nil, projectJobNotFound()
		}
	}
	return ids, nil
}

// removeUnusedReferenceFiles deletes the files that no job has any more. The jobs already changed,
// so a file it cannot delete is only logged.
func (api *projectAPI) removeUnusedReferenceFiles(ctx context.Context, organizationID string, fileIDs []string) {
	if api.storedFiles == nil || len(fileIDs) == 0 {
		return
	}
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), storedFileCleanupTimeout)
	defer cancel()
	rows, err := api.pool.Query(ctx, `delete from stored_files where id = any($1::text[]) and organization_id = $2
        and not exists (select 1 from job_reference_files a where a.stored_file_id = stored_files.id)
        returning id, storage_provider, storage_key`, fileIDs, organizationID)
	var unused []storedFileRecord
	if err == nil {
		unused, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (storedFileRecord, error) {
			record := storedFileRecord{OrganizationID: organizationID}
			err := row.Scan(&record.ID, &record.StorageProvider, &record.StorageKey)
			return record, err
		})
	}
	if err != nil {
		slog.Warn("delete unused reference files failed", "error", err)
		return
	}
	for _, record := range unused {
		if err := api.storedFiles.Delete(ctx, record); err != nil {
			slog.Warn("stored file cleanup failed", "stored_file_id", record.ID, "error", err)
		}
	}
}
