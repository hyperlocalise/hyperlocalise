package main

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

// The manager note of a job: what admins and localization managers tell each other about it, such as
// the budget or the real deadline. Nobody else may learn that there is one: not a vendor, not the
// job's creator when they are no manager, and no API key or agent, also when a manager owns it. So it
// has a table of its own, which only this file reads, and saving it leaves no trace in the job's
// events, webhooks or activity log.

type jobManagerNote struct {
	// Text is empty when the job has no note.
	Text string `json:"text"`
	// Version is what the next save sends as baseVersion. It is 0 until the first save.
	Version   int                   `json:"version"`
	UpdatedAt *time.Time            `json:"updatedAt"`
	UpdatedBy *jobManagerNoteWriter `json:"updatedBy"`
}

type jobManagerNoteWriter struct {
	UserID    string  `json:"userId"`
	Name      string  `json:"name"`
	AvatarURL *string `json:"avatarUrl"`
}

type jobManagerNoteBody struct {
	Text        *string `json:"text"`
	BaseVersion *int    `json:"baseVersion"`
}

// managerNoteJob is the native job a request names and its project, for a manager.
func (api *projectAPI) managerNoteJob(r *http.Request, actor projectActor) (string, *string, error) {
	// Refused before the job is looked up, so the answer is the same with and without a note.
	if !actor.canManageAnyJob() || actor.credentialID != "" {
		return "", nil, projectForbidden()
	}
	jobID, ok := jobIDParam(r.PathValue("jobId"))
	if !ok {
		return "", nil, projectJobNotFound()
	}
	scope := orgJobScope(actor, jobID, false)
	var projectID *string
	err := api.pool.QueryRow(r.Context(), `select j.project_id from jobs j where `+scope.where+`
        and not exists (select 1 from external_job_details e where e.job_id = j.id)`, scope.args...).Scan(&projectID)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil, projectJobNotFound()
	}
	if err != nil {
		return "", nil, fmt.Errorf("read job of manager note: %w", err)
	}
	return jobID, projectID, nil
}

func (api *projectAPI) jobManagerNoteHandler(r *http.Request, actor projectActor) (any, int, error) {
	jobID, _, err := api.managerNoteJob(r, actor)
	if err != nil {
		return nil, 0, err
	}
	return api.jobManagerNoteAnswer(r.Context(), actor, jobID)
}

// jobManagerNoteSaveHandler saves the note, or removes it when the text is empty. Two managers
// writing at once: the second save is refused, so nobody's text is replaced without them knowing.
func (api *projectAPI) jobManagerNoteSaveHandler(r *http.Request, actor projectActor) (any, int, error) {
	jobID, projectID, err := api.managerNoteJob(r, actor)
	if err != nil {
		return nil, 0, err
	}
	var body jobManagerNoteBody
	if err := decodeProjectBody(r, &body); err != nil {
		return nil, 0, err
	}
	if body.Text == nil || body.BaseVersion == nil || *body.BaseVersion < 0 {
		return nil, 0, invalidJobBody("text and baseVersion are required")
	}
	// PostgreSQL can't store a null character.
	text := strings.TrimSpace(strings.ReplaceAll(*body.Text, "\x00", ""))
	if utf16Length(text) > jobDescriptionMax {
		return nil, 0, invalidJobBody("The note must be 20,000 characters or fewer")
	}
	ctx := r.Context()
	if projectID != nil {
		if err := refuseArchivedProject(ctx, api.pool, *projectID); err != nil {
			return nil, 0, err
		}
	}
	query := `update job_manager_notes set body = $3, version = version + 1, updated_by_user_id = $4, updated_at = now()
        where job_id = $1 and organization_id = $2 and version = $5`
	args := []any{jobID, actor.organizationID, text, actor.userID, *body.BaseVersion}
	if *body.BaseVersion == 0 {
		query = `insert into job_manager_notes (job_id, organization_id, body, updated_by_user_id)
            select id, organization_id, $3, $4 from jobs where id = $1 and organization_id = $2
            on conflict (job_id) do nothing`
		args = args[:4]
	}
	saved, err := api.pool.Exec(ctx, query, args...)
	if err != nil {
		return nil, 0, fmt.Errorf("save manager note: %w", err)
	}
	if saved.RowsAffected() == 0 {
		return nil, 0, projectFailure(http.StatusConflict, "manager_note_changed", "Someone changed this note since you opened it")
	}
	return api.jobManagerNoteAnswer(ctx, actor, jobID)
}

func (api *projectAPI) jobManagerNoteAnswer(ctx context.Context, actor projectActor, jobID string) (any, int, error) {
	var note jobManagerNote
	var userID, name, avatarURL *string
	err := api.pool.QueryRow(ctx, `
        select n.body, n.version, n.updated_at, u.id::text,
            coalesce(nullif(trim(concat_ws(' ', u.first_name, u.last_name)), ''), u.email), u.avatar_url
        from job_manager_notes n
        left join users u on u.id = n.updated_by_user_id
        where n.job_id = $1 and n.organization_id = $2`, jobID, actor.organizationID).
		Scan(&note.Text, &note.Version, &note.UpdatedAt, &userID, &name, &avatarURL)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, fmt.Errorf("read manager note: %w", err)
	}
	if userID != nil && name != nil {
		note.UpdatedBy = &jobManagerNoteWriter{UserID: *userID, Name: *name, AvatarURL: avatarURL}
	}
	return map[string]any{"note": note}, http.StatusOK, nil
}
