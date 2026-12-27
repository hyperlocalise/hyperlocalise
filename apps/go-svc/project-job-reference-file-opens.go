package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5"
)

// Who opened a job's reference files, so a manager can remind the people who have not. Reading a
// file in the editor and downloading it both ask for its link, in the web app and in Iris, so both
// count. The activity log is the only record: a job's page reads it from there. Only who may manage
// the job sees it (mayManageJob), never a vendor. An API key or agent that opens a file is in the
// activity log, but does not count as its owner reading it.

// jobReferenceFileOpen is a person who has the job or a step linked to it, or who opened the file
// from one of them. Whoever added the file is left out: they know it.
type jobReferenceFileOpen struct {
	UserID    string  `json:"userId"`
	Name      string  `json:"name"`
	AvatarURL *string `json:"avatarUrl"`
	// OnJob is set for a person who has the job or a step linked to it.
	OnJob bool `json:"onJob"`
	// OpenedAt is when they first opened it. It is null only for a person on the job.
	OpenedAt *time.Time `json:"openedAt"`
}

const jobReferenceFileOpenedEvent = "job_reference_file_opened"

// logJobReferenceFileOpen puts the first time a person opens a file of a job in the activity log.
// Later times are left out, because the editor opens a job's only file each time its panel shows.
// They get the file also when this fails.
func (api *projectAPI) logJobReferenceFileOpen(ctx context.Context, actor projectActor, jobID string, file storedFileRecord) {
	actorKind, _ := actor.activityActor()
	var kind string
	var projectID *string
	err := api.pool.QueryRow(ctx, `select j.kind::text, j.project_id from jobs j
        where j.id = $2 and not exists (select 1 from organization_activity_events e
            where e.organization_id = $1 and e.event_type = 'job_reference_file_opened' and e.payload->>'fileId' = $3
                and e.target_id = $2 and e.actor_user_id = $4 and e.actor_kind = $5)`,
		actor.organizationID, jobID, file.ID, actor.userID, actorKind).Scan(&kind, &projectID)
	if errors.Is(err, pgx.ErrNoRows) {
		return
	}
	if err != nil {
		slog.WarnContext(ctx, "look up reference file open failed", "job_id", jobID, "stored_file_id", file.ID, "error", err)
		return
	}
	api.publishJobActivity(ctx, actor, jobReferenceFileOpenedEvent, jobID, kind, projectID,
		map[string]any{"fileId": file.ID, "fileName": file.Filename})
}

// addJobReferenceFileOpens fills in Opens: the people on the job who have not opened the file, then
// everyone who has, the latest first. A person on the job who opened the same file from another job
// has opened it. Someone else counts only when they opened it from this job or a step linked to it,
// because one file can be on many jobs.
func (api *projectAPI) addJobReferenceFileOpens(ctx context.Context, organizationID, jobID string, files []jobReferenceFile) error {
	if len(files) == 0 {
		return nil
	}
	byID := make(map[string]*jobReferenceFile, len(files))
	ids := make([]string, len(files))
	addedBy := make([]*string, len(files))
	for i := range files {
		files[i].Opens = []jobReferenceFileOpen{}
		byID[files[i].ID], ids[i] = &files[i], files[i].ID
		if files[i].AddedBy != nil {
			addedBy[i] = &files[i].AddedBy.UserID
		}
	}
	rows, err := api.pool.Query(ctx, `
        with recursive `+jobStepsSQL(1)+`, people as (
            select distinct j.owner_user_id as user_id from jobs j
            where j.id in (select id from linked) and j.owner_user_id is not null
                and j.assignee_type is distinct from 'agent' and j.status <> 'cancelled'
        ), files as (
            select * from unnest($3::text[], $4::uuid[]) as f(id, added_by)
        ), opened as (
            select e.payload->>'fileId' as file_id, e.actor_user_id as user_id, min(e.created_at) as opened_at,
                bool_or(e.target_id in (select id from linked)) as from_this_job
            from organization_activity_events e
            where e.organization_id = $2 and e.event_type = 'job_reference_file_opened'
                and e.payload->>'fileId' = any($3::text[]) and e.actor_kind = 'user' and e.actor_user_id is not null
            group by 1, 2
        ), opens as (
            select f.id as file_id, p.user_id, true as on_job, o.opened_at
            from files f cross join people p
            left join opened o on o.file_id = f.id and o.user_id = p.user_id
            where p.user_id is distinct from f.added_by
            union all
            select f.id, o.user_id, false, o.opened_at
            from files f join opened o on o.file_id = f.id
            where o.from_this_job and o.user_id is distinct from f.added_by
                and o.user_id not in (select user_id from people)
        )
        select opens.file_id, u.id::text, coalesce(nullif(trim(concat_ws(' ', u.first_name, u.last_name)), ''), u.email),
            u.avatar_url, opens.on_job, opens.opened_at
        from opens join users u on u.id = opens.user_id
        order by opens.opened_at desc nulls first, 3, 2`, []string{jobID}, organizationID, ids, addedBy)
	if err != nil {
		return fmt.Errorf("list reference file opens: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var fileID string
		var open jobReferenceFileOpen
		if err := rows.Scan(&fileID, &open.UserID, &open.Name, &open.AvatarURL, &open.OnJob, &open.OpenedAt); err != nil {
			return fmt.Errorf("read reference file opens: %w", err)
		}
		byID[fileID].Opens = append(byID[fileID].Opens, open)
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("read reference file opens: %w", err)
	}
	return nil
}
