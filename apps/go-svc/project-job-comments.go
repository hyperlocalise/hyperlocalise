package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/contenteditor"
	"github.com/hyperlocalise/hyperlocalise/internal/queries"
	"github.com/jackc/pgx/v5"
)

// Comments on a job of ours. Everyone who may open the job's page reads and writes them, a vendor
// included: there is no comment that only the team sees. What only managers may know goes in the
// manager note (project-job-manager-note.go). `/jobs/{jobId}/comments` is another thing: the
// comments of a connected TMS.

const jobCommentMax = 10_000

type jobCommentPerson struct {
	UserID string `json:"userId"`
	// Name is null for a vendor when the person has only an email address.
	Name      *string `json:"name"`
	AvatarURL *string `json:"avatarUrl"`
}

type jobComment struct {
	ID string `json:"id"`
	// ParentID is the first comment of the thread, and null for that one.
	ParentID         *string           `json:"parentId"`
	Body             string            `json:"body"`
	Author           *jobCommentPerson `json:"author"`
	MentionedUserIDs []string          `json:"mentionedUserIds"`
	CreatedAt        time.Time         `json:"createdAt"`
	EditedAt         *time.Time        `json:"editedAt"`
	CanEdit          bool              `json:"canEdit"`
	CanDelete        bool              `json:"canDelete"`
}

type jobCommentBody struct {
	Body             *string  `json:"body"`
	ParentID         *string  `json:"parentId"`
	MentionedUserIDs []string `json:"mentionedUserIds"`
}

func jobCommentNotFound() error {
	return projectFailure(http.StatusNotFound, "comment_not_found", "Comment not found")
}

func (api *projectAPI) jobCommentsHandler(r *http.Request, actor projectActor) (any, int, error) {
	jobID, _, err := api.readableJob(r, actor)
	if err != nil {
		return nil, 0, err
	}
	return api.jobCommentsAnswer(r.Context(), actor, jobID)
}

func (api *projectAPI) jobCommentCreateHandler(r *http.Request, actor projectActor) (any, int, error) {
	job, err := api.commentableJob(r, actor)
	if err != nil {
		return nil, 0, err
	}
	comment, parentID, err := api.jobCommentInput(r, actor, job)
	if err != nil {
		return nil, 0, err
	}
	ctx := r.Context()
	var id string
	err = api.pool.QueryRow(ctx, `
        insert into job_comments (organization_id, job_id, parent_id, author_user_id, body, mentioned_user_ids)
        select $1, $2, $3::uuid, $4, $5, to_jsonb($6::text[])
        where $3::uuid is null or exists (
            select 1 from job_comments c where c.id = $3::uuid and c.job_id = $2 and c.parent_id is null)
        returning id::text`,
		actor.organizationID, job.id, parentID, actor.userID, comment.text, comment.mentioned).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, jobCommentNotFound()
	}
	if err != nil {
		return nil, 0, fmt.Errorf("save job comment: %w", err)
	}
	comment.id, comment.threadID = id, contenteditor.ThreadRootID(parentID, id)
	comment.groups = contenteditor.GroupsMentionedIn(comment.text)
	api.tellAboutJobComment(ctx, actor, job, comment, false)
	return api.jobCommentsAnswer(ctx, actor, job.id)
}

func (api *projectAPI) jobCommentEditHandler(r *http.Request, actor projectActor) (any, int, error) {
	job, err := api.commentableJob(r, actor)
	if err != nil {
		return nil, 0, err
	}
	commentID, before, err := api.jobCommentToChange(r, job)
	if err != nil {
		return nil, 0, err
	}
	if !before.writtenBy(actor) {
		return nil, 0, projectFailure(http.StatusForbidden, "forbidden", "Only the person who wrote this comment can change it")
	}
	comment, _, err := api.jobCommentInput(r, actor, job)
	if err != nil {
		return nil, 0, err
	}
	ctx := r.Context()
	if comment.text != before.text {
		if _, err := api.pool.Exec(ctx, `
            update job_comments set body = $2, mentioned_user_ids = to_jsonb($3::text[]), edited_at = now()
            where id = $1`, commentID, comment.text, comment.mentioned); err != nil {
			return nil, 0, fmt.Errorf("change job comment: %w", err)
		}
		// Everyone else heard of the comment when it was written.
		comment.id, comment.threadID = commentID, contenteditor.ThreadRootID(before.parentID, commentID)
		comment.mentioned = slices.DeleteFunc(comment.mentioned, func(id string) bool { return slices.Contains(before.mentioned, id) })
		comment.groups = contenteditor.GroupsMentionedIn(comment.text).Without(contenteditor.GroupsMentionedIn(before.text))
		api.tellAboutJobComment(ctx, actor, job, comment, true)
	}
	return api.jobCommentsAnswer(ctx, actor, job.id)
}

// jobCommentDeleteHandler deletes a comment for good. The replies to a thread's first comment go
// with it, and so do the notifications, which quote them.
func (api *projectAPI) jobCommentDeleteHandler(r *http.Request, actor projectActor) (any, int, error) {
	job, err := api.commentableJob(r, actor)
	if err != nil {
		return nil, 0, err
	}
	commentID, comment, err := api.jobCommentToChange(r, job)
	if err != nil {
		return nil, 0, err
	}
	if !comment.writtenBy(actor) && !actor.canManageAnyJob() {
		return nil, 0, projectFailure(http.StatusForbidden, "forbidden", "Only the person who wrote this comment or a manager can delete it")
	}
	ctx := r.Context()
	err = pgx.BeginFunc(ctx, api.pool, func(tx pgx.Tx) error {
		// Locked first, so that no reply is added while the thread goes.
		if _, err := tx.Exec(ctx, `select 1 from job_comments where id = $1 for update`, commentID); err != nil {
			return err
		}
		rows, err := tx.Query(ctx, `delete from job_comments where id = $1 or parent_id = $1 returning id::text`, commentID)
		if err != nil {
			return err
		}
		deleted, err := pgx.CollectRows(rows, pgx.RowTo[string])
		if err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `delete from issue_notifications where job_id = $1 and payload->>'commentId' = any($2::text[])`, job.id, deleted)
		return err
	})
	if err != nil {
		return nil, 0, fmt.Errorf("delete job comment: %w", err)
	}
	return api.jobCommentsAnswer(ctx, actor, job.id)
}

type commentedJob struct {
	id, title string
	projectID *string
}

// commentableJob is the job a request writes a comment on, if the actor may.
func (api *projectAPI) commentableJob(r *http.Request, actor projectActor) (commentedJob, error) {
	// A comment is a person's words. An API key or an agent would write in its maker's name.
	if actor.credentialID != "" {
		return commentedJob{}, projectForbidden()
	}
	jobID, _, err := api.readableJob(r, actor)
	if err != nil {
		return commentedJob{}, err
	}
	var job declinedTask
	if err := api.pool.QueryRow(r.Context(), `
        select j.kind::text, j.project_id, j.input_payload->'metadata'->>'title', j.input_payload->'targetLocales'
        from jobs j where j.id = $1 and j.organization_id = $2`, jobID, actor.organizationID).
		Scan(&job.kind, &job.projectID, &job.title, &job.locales); err != nil {
		return commentedJob{}, fmt.Errorf("read job of comment: %w", err)
	}
	if job.projectID != nil {
		if err := refuseArchivedProject(r.Context(), api.pool, *job.projectID); err != nil {
			return commentedJob{}, err
		}
	}
	return commentedJob{id: jobID, title: job.notificationTitle(), projectID: job.projectID}, nil
}

// writtenJobComment is what someone wrote, and whom it is for.
type writtenJobComment struct {
	id, threadID, text string
	mentioned          []string
	groups             contenteditor.MentionedGroups
}

func (api *projectAPI) jobCommentInput(r *http.Request, actor projectActor, job commentedJob) (writtenJobComment, *string, error) {
	var body jobCommentBody
	if err := decodeProjectBody(r, &body); err != nil {
		return writtenJobComment{}, nil, err
	}
	comment := writtenJobComment{mentioned: contenteditor.NormalizeMentionIDs(body.MentionedUserIDs)}
	if body.Body != nil {
		// PostgreSQL can't store a null character.
		comment.text = strings.TrimSpace(strings.ReplaceAll(*body.Body, "\x00", ""))
	}
	if comment.text == "" {
		return writtenJobComment{}, nil, invalidJobBody("Write a comment first")
	}
	if utf16Length(comment.text) > jobCommentMax {
		return writtenJobComment{}, nil, invalidJobBody("The comment must be 10,000 characters or fewer")
	}
	if body.ParentID != nil && uuid.Validate(*body.ParentID) != nil {
		return writtenJobComment{}, nil, jobCommentNotFound()
	}
	if actor.isVendor() && len(comment.mentioned) > 0 {
		// A vendor reaches the people on the job, and nobody else in the workspace.
		people, err := api.jobCommentPeople(r.Context(), actor, job.id)
		if err != nil {
			return writtenJobComment{}, nil, err
		}
		comment.mentioned = slices.DeleteFunc(comment.mentioned, func(id string) bool {
			return !slices.ContainsFunc(people, func(person jobCommentPerson) bool { return person.UserID == id })
		})
	}
	return comment, body.ParentID, nil
}

type savedJobComment struct {
	authorID, parentID *string
	text               string
	mentioned          []string
}

func (comment savedJobComment) writtenBy(actor projectActor) bool {
	return comment.authorID != nil && *comment.authorID == actor.userID
}

func (api *projectAPI) jobCommentToChange(r *http.Request, job commentedJob) (string, savedJobComment, error) {
	id := r.PathValue("commentId")
	if uuid.Validate(id) != nil {
		return "", savedJobComment{}, jobCommentNotFound()
	}
	var comment savedJobComment
	var mentioned []byte
	err := api.pool.QueryRow(r.Context(), `
        select id::text, author_user_id::text, parent_id::text, body, mentioned_user_ids
        from job_comments where id = $1 and job_id = $2`, id, job.id).
		Scan(&id, &comment.authorID, &comment.parentID, &comment.text, &mentioned)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", savedJobComment{}, jobCommentNotFound()
	}
	if err != nil {
		return "", savedJobComment{}, fmt.Errorf("read job comment: %w", err)
	}
	comment.mentioned = contenteditor.DecodeMentionIDs(mentioned)
	return id, comment, nil
}

// jobCommentNameSQL is the name of a user (aliased u) for the actor. A vendor never reads an email address.
func jobCommentNameSQL(actor projectActor) string {
	name := `nullif(trim(concat_ws(' ', u.first_name, u.last_name)), '')`
	if actor.isVendor() {
		return name
	}
	return `coalesce(` + name + `, u.email)`
}

func (api *projectAPI) jobCommentsAnswer(ctx context.Context, actor projectActor, jobID string) (any, int, error) {
	rows, err := api.pool.Query(ctx, `
        select c.id::text, c.parent_id::text, c.body, c.mentioned_user_ids, c.created_at, c.edited_at,
            u.id::text, `+jobCommentNameSQL(actor)+`, u.avatar_url
        from job_comments c
        left join users u on u.id = c.author_user_id
        where c.job_id = $1 and c.organization_id = $2
        order by c.created_at, c.id`, jobID, actor.organizationID)
	if err != nil {
		return nil, 0, fmt.Errorf("list job comments: %w", err)
	}
	isPerson := actor.credentialID == ""
	comments, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (jobComment, error) {
		var comment jobComment
		var mentioned json.RawMessage
		var userID, name, avatarURL *string
		if err := row.Scan(&comment.ID, &comment.ParentID, &comment.Body, &mentioned, &comment.CreatedAt, &comment.EditedAt,
			&userID, &name, &avatarURL); err != nil {
			return comment, err
		}
		comment.MentionedUserIDs = contenteditor.DecodeMentionIDs(mentioned)
		if userID != nil {
			comment.Author = &jobCommentPerson{UserID: *userID, Name: name, AvatarURL: avatarURL}
			comment.CanEdit = isPerson && *userID == actor.userID
		}
		comment.CanDelete = comment.CanEdit || isPerson && actor.canManageAnyJob()
		return comment, nil
	})
	if err != nil {
		return nil, 0, fmt.Errorf("list job comments: %w", err)
	}
	people, err := api.jobCommentPeople(ctx, actor, jobID)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"comments": comments, "people": people}, http.StatusOK, nil
}

// jobCommentReachSQL is true for a membership (aliased m) whose person can open the job (aliased j,
// its project p) from a notification: someone who works on the project, or whoever has the job while
// it is open. Parameter 1 is the organization.
func jobCommentReachSQL() string {
	return `((` + contenteditor.IssueProjectMemberSQL("$1") + `)
            or (` + contenteditor.ActiveOrgMembershipSQL + ` and m.user_id = j.owner_user_id and j.status in ('queued', 'waiting_for_review')))`
}

// jobCommentPeople is whom a comment may mention because of this job: whoever has it, and everyone
// who wrote here. The clients add the people of the project for someone who works on it.
func (api *projectAPI) jobCommentPeople(ctx context.Context, actor projectActor, jobID string) ([]jobCommentPerson, error) {
	rows, err := api.pool.Query(ctx, `
        select u.id::text, `+jobCommentNameSQL(actor)+` as name, u.avatar_url
        from jobs j
        join projects p on p.id = j.project_id
        join organization_memberships m on m.organization_id = j.organization_id
        join users u on u.id = m.user_id
        where j.organization_id = $1 and j.id = $2 and m.user_id <> $3
            and (m.user_id = j.owner_user_id or exists (
                select 1 from job_comments c where c.job_id = j.id and c.author_user_id = m.user_id))
            and `+jobCommentReachSQL()+`
        order by name nulls last, u.id`, actor.organizationID, jobID, actor.userID)
	if err != nil {
		return nil, fmt.Errorf("list people of job comments: %w", err)
	}
	people, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (person jobCommentPerson, err error) {
		return person, row.Scan(&person.UserID, &person.Name, &person.AvatarURL)
	})
	if err != nil {
		return nil, fmt.Errorf("list people of job comments: %w", err)
	}
	return people, nil
}

// tellAboutJobComment puts the comment in the Inbox of the people it is for: those it mentions, and
// whoever has the job, made it or took part in its comments. The comment is saved already, so a
// failure here is logged and does not fail the request. A job without a project has no Inbox entry.
func (api *projectAPI) tellAboutJobComment(ctx context.Context, actor projectActor, job commentedJob, comment writtenJobComment, onlyMentioned bool) {
	if job.projectID == nil {
		return
	}
	if err := api.sendJobCommentNotifications(ctx, actor, job, comment, onlyMentioned); err != nil {
		slog.WarnContext(ctx, "job_comment_notifications_failed", "organization_id", actor.organizationID, "job_id", job.id, "error", err)
	}
}

func (api *projectAPI) sendJobCommentNotifications(ctx context.Context, actor projectActor, job commentedJob, comment writtenJobComment, onlyMentioned bool) error {
	groups := comment.groups
	if actor.isVendor() {
		groups = contenteditor.MentionedGroups{}
	}
	members, err := groups.Members(ctx, api.pool, actor.organizationID, *job.projectID)
	if err != nil {
		return err
	}
	rows, err := api.pool.Query(ctx, `
        with told as (
            select m.user_id, m.role,
                coalesce(m.user_id = any($4::text[]::uuid[]) or ($5 and m.user_id = j.owner_user_id), false) as mentioned,
                (m.user_id = j.owner_user_id
                    or m.user_id = coalesce(j.created_by_user_id, (
                        select vw.author_user_id from visual_workflows vw
                        where vw.organization_id = j.organization_id
                            and vw.id::text = j.input_payload->'metadata'->>'visualWorkflowId'))
                    or exists (select 1 from job_comments c
                        where c.job_id = j.id and (c.author_user_id = m.user_id or c.mentioned_user_ids ? m.user_id::text))) as on_job
            from jobs j
            join projects p on p.id = j.project_id
            join organization_memberships m on m.organization_id = j.organization_id
            where j.organization_id = $1 and j.id = $2 and m.user_id <> $3
                and `+jobCommentReachSQL()+`
        )
        select user_id::text, mentioned from told
        where mentioned or (not $6 and (on_job or (
            -- Nobody is on the job yet, so a manager has to hear of it. A manager who writes knows.
            $7 and role = 'localization_manager' and not exists (select 1 from told t where t.mentioned or t.on_job))))
        order by user_id`,
		actor.organizationID, job.id, actor.userID, append(comment.mentioned, members...), groups.Everyone,
		onlyMentioned, !actor.canManageAnyJob())
	if err != nil {
		return err
	}
	payload := map[string]any{
		"issueTitle":      job.title,
		"projectId":       *job.projectID,
		"commentId":       comment.id,
		"commentExcerpt":  contenteditor.CommentExcerpt(comment.text),
		"threadCommentId": comment.threadID,
	}
	notifications, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (queries.Notification, error) {
		notification := queries.Notification{
			OrganizationID: actor.organizationID, ProjectID: *job.projectID, JobID: job.id,
			Type: "comment", ActorUserID: actor.userID, Payload: payload, DedupeKey: "job_comment:" + comment.id,
		}
		var mentioned bool
		if err := row.Scan(&notification.RecipientID, &mentioned); err != nil {
			return notification, err
		}
		if mentioned {
			notification.Type = "mentioned"
		}
		return notification, nil
	})
	if err != nil {
		return err
	}
	return queries.Send(ctx, api.pool, notifications)
}
