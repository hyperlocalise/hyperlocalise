package contenteditor

import (
	"context"
	"errors"
	"net/http"
	"slices"

	"github.com/jackc/pgx/v5"
)

// People follow a string comment thread by writing in it, by being mentioned in it, or because the
// string is theirs and they were told about its first comment. project_translation_comment_followers
// holds what they chose instead: to follow a thread they never wrote in, or to leave one. Followers
// hear of replies and of the thread being resolved. A mention by name reaches everyone, also someone
// who left.

// threadParticipantSQL matches a root comment (aliased c) whose thread the person wrote in or was
// mentioned in. userArg is the position of their id, such as "$1".
func threadParticipantSQL(userArg string) string {
	return `exists (
            select 1 from project_translation_comments m
            where (m.id = c.id or m.parent_id = c.id)
              and (m.author_user_id = ` + userArg + `::uuid or m.mentioned_user_ids ? ` + userArg + `::text)
        )`
}

// FollowedThreads lists the threads of a string or whole file, by their root comment, that the
// person follows in one language.
func (api *Editor) FollowedThreads(ctx context.Context, actor Actor, project Project, target CommentTarget, targetLocale string) ([]string, error) {
	rows, err := api.Pool.Query(ctx, `
        select c.id::text, coalesce(f.following, false), f.following is null, `+threadParticipantSQL("$5")+`
        from project_translation_comments c
        left join project_translation_comment_followers f on f.comment_id = c.id and f.user_id = $5::uuid
        where c.organization_id = $1 and c.project_id = $2 and c.target_locale = $3
          and (c.translation_key_id = $4 or c.repository_source_file_id = $4)
          and c.type = 'comment' and c.parent_id is null
        order by c.created_at`,
		actor.OrganizationID, project.ID, targetLocale, target.SegmentID(), actor.UserID)
	if err != nil {
		return nil, err
	}
	type thread struct {
		ID                                string
		Following, Undecided, Participant bool
	}
	threads, err := pgx.CollectRows(rows, pgx.RowToStructByPos[thread])
	if err != nil {
		return nil, err
	}
	followed := make([]string, 0, len(threads))
	undecided := []string{}
	for _, thread := range threads {
		switch {
		case thread.Following || (thread.Undecided && thread.Participant):
			followed = append(followed, thread.ID)
		case thread.Undecided:
			undecided = append(undecided, thread.ID)
		}
	}
	if len(undecided) == 0 {
		return followed, nil
	}
	worker, err := worksOnString(ctx, api.Pool, stringCommentNotification{
		organizationID: actor.OrganizationID, projectID: project.ID, target: target, targetLocale: targetLocale,
	}, actor.UserID)
	if err != nil || !worker {
		return followed, err
	}
	told, err := threadsToldAbout(ctx, api.Pool, undecided, actor.UserID)
	return append(followed, told...), err
}

// worksOnString says whether the person is one of those told how a thread about the string goes on:
// its translator, or the owner of an open task on it.
func worksOnString(ctx context.Context, db DB, input stringCommentNotification, userID string) (bool, error) {
	translator, err := stringTranslator(ctx, db, input)
	if err != nil || translator == userID {
		return translator == userID, err
	}
	_, fileID, _, err := commentTargetFile(ctx, db, input.target)
	if err != nil {
		return false, err
	}
	tasks, err := openTaskOwners(ctx, db, input, fileID)
	return slices.ContainsFunc(tasks, func(task openStringTask) bool { return task.ownerUserID == userID }), err
}

// threadsToldAbout keeps the threads whose first comment the person was told about because the
// string is theirs.
func threadsToldAbout(ctx context.Context, db DB, rootIDs []string, userID string) ([]string, error) {
	keys := make([]string, 0, 2*len(rootIDs))
	for _, rootID := range rootIDs {
		keys = append(keys, firstCommentDedupeKeys(rootID, userID)...)
	}
	rows, err := db.Query(ctx, `
        select distinct payload->>'commentId' from issue_notifications
        where recipient_user_id = $1 and dedupe_key = any($2::text[])`, userID, keys)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[string])
}

// commentTargetFile reads the string's key, and the file a comment's target is in. The key is empty
// for a whole file.
func commentTargetFile(ctx context.Context, db DB, target CommentTarget) (key, fileID, sourcePath string, err error) {
	if target.KeyID == "" {
		err = db.QueryRow(ctx, `select source_path from repository_source_files where id = $1`, target.FileID).Scan(&sourcePath)
		return "", target.FileID, sourcePath, err
	}
	err = db.QueryRow(ctx, `
        select k.key, coalesce(f.id::text, ''), coalesce(f.source_path, '')
        from project_translation_keys k
        left join repository_source_files f on f.id = k.repository_source_file_id
        where k.id = $1`, target.KeyID).Scan(&key, &fileID, &sourcePath)
	return key, fileID, sourcePath, err
}

// SetThreadFollowed follows or leaves a thread, named by its root comment. sourcePath and
// targetLocale are the file and language the person has open, which the thread must be in.
func (api *Editor) SetThreadFollowed(r *http.Request, actor Actor, project Project, sourcePath, targetLocale, commentID string, following bool) error {
	var segmentID string
	err := api.Pool.QueryRow(r.Context(), `
        select coalesce(translation_key_id, repository_source_file_id)::text
        from project_translation_comments
        where id = $1 and organization_id = $2 and project_id = $3 and target_locale = $4
          and type = 'comment' and parent_id is null`,
		commentID, actor.OrganizationID, project.ID, targetLocale).Scan(&segmentID)
	if errors.Is(err, pgx.ErrNoRows) {
		return Failure(404, "cat_comment_not_found", "Comment not found")
	}
	if err != nil {
		return err
	}
	if _, err := api.RequireCommentTarget(r, actor, project, sourcePath, segmentID); err != nil {
		return err
	}
	_, err = api.Pool.Exec(r.Context(), `
        insert into project_translation_comment_followers (comment_id, user_id, following)
        values ($1, $2, $3)
        on conflict (comment_id, user_id) do update set following = excluded.following, updated_at = now()`,
		commentID, actor.UserID, following)
	return err
}

// threadChoices is who chose to follow the thread, and who left it.
func threadChoices(ctx context.Context, db DB, rootID string) (followers, left []string, err error) {
	rows, err := db.Query(ctx, `
        select user_id::text, following from project_translation_comment_followers where comment_id = $1`, rootID)
	if err != nil {
		return nil, nil, err
	}
	var userID string
	var following bool
	_, err = pgx.ForEachRow(rows, []any{&userID, &following}, func() error {
		if following {
			followers = append(followers, userID)
		} else {
			left = append(left, userID)
		}
		return nil
	})
	return followers, left, err
}
