package contenteditor

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"slices"

	"github.com/hyperlocalise/hyperlocalise/internal/synctag"
	"github.com/jackc/pgx/v5"
)

// CommentPlace names a comment and the file and language the person has open, which it must be in.
type CommentPlace struct {
	CommentID, SourcePath, TargetLocale string
}

// CommentChange is the new text of a comment, with everyone it now mentions.
type CommentChange struct {
	Text             string
	MentionedUserIDs []string
}

type storedComment struct {
	commentType, text      string
	authorUserID, parentID *string
	mentionedUserIDs       []string
	target                 CommentTarget
}

func errCommentNotFound() error {
	return Failure(404, "cat_comment_not_found", "Comment not found")
}

// loadCommentToChange reads a comment that is about to be changed or deleted, after checking that
// the person can open its string and that its branch takes changes.
func (api *Editor) loadCommentToChange(r *http.Request, actor Actor, project Project, place CommentPlace) (storedComment, error) {
	var comment storedComment
	var mentionedRaw []byte
	err := api.Pool.QueryRow(r.Context(), `
        select type, text, author_user_id::text, parent_id::text, mentioned_user_ids,
            coalesce(translation_key_id::text, ''), coalesce(repository_source_file_id::text, '')
        from project_translation_comments
        where id = $1 and organization_id = $2 and project_id = $3 and target_locale = $4`,
		place.CommentID, actor.OrganizationID, project.ID, place.TargetLocale,
	).Scan(&comment.commentType, &comment.text, &comment.authorUserID, &comment.parentID, &mentionedRaw,
		&comment.target.KeyID, &comment.target.FileID)
	if errors.Is(err, pgx.ErrNoRows) {
		return comment, errCommentNotFound()
	}
	if err != nil {
		return comment, err
	}
	comment.mentionedUserIDs = DecodeMentionIDs(mentionedRaw)
	if _, err := api.RequireCommentTarget(r, actor, project, place.SourcePath, comment.target.SegmentID()); err != nil {
		return comment, err
	}
	return comment, api.rejectProtectedCommentTarget(r.Context(), project.ID, comment.target)
}

// EditComment gives a comment new words, which only its author may do, and tells the people it did
// not mention before. It returns what the comment is about.
func (api *Editor) EditComment(r *http.Request, actor Actor, project Project, place CommentPlace, change CommentChange) (CommentTarget, error) {
	text := Trim(change.Text)
	if text == "" || len(text) > maxCommentLength {
		return CommentTarget{}, Failure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	before, err := api.loadCommentToChange(r, actor, project, place)
	if err != nil {
		return CommentTarget{}, err
	}
	if !actor.CanEditComment(before.commentType, before.authorUserID, place.TargetLocale) {
		return CommentTarget{}, Failure(403, "forbidden", "Only the person who wrote this comment can change it")
	}
	mentioned := NormalizeMentionIDs(change.MentionedUserIDs)
	mentionedJSON, err := json.Marshal(mentioned)
	if err != nil {
		return CommentTarget{}, err
	}
	err = synctag.InTx(r.Context(), api.Pool, actor.syncTags(), func(tx pgx.Tx) error {
		changed, err := tx.Exec(r.Context(), `
            update project_translation_comments
            set text = $2, mentioned_user_ids = $3::jsonb, updated_at = now(),
                edited_at = case when text = $2 then edited_at else now() end
            where id = $1`, place.CommentID, text, string(mentionedJSON))
		if err == nil && changed.RowsAffected() == 0 {
			return errCommentNotFound()
		}
		return err
	})
	if err != nil {
		return CommentTarget{}, err
	}

	newlyMentioned := slices.DeleteFunc(slices.Clone(mentioned), func(id string) bool {
		return slices.Contains(before.mentionedUserIDs, id)
	})
	groups := MentionedGroups{}
	if !actor.IsVendor() {
		groups = GroupsMentionedIn(text).Without(GroupsMentionedIn(before.text))
	}
	if len(newlyMentioned) > 0 || groups.Everyone || len(groups.TeamIDs) > 0 {
		api.notifyStringComment(r, stringCommentNotification{
			organizationID:   actor.OrganizationID,
			projectID:        project.ID,
			actorUserID:      actor.UserID,
			commentID:        place.CommentID,
			threadRootID:     ThreadRootID(before.parentID, place.CommentID),
			target:           before.target,
			targetLocale:     place.TargetLocale,
			text:             text,
			mentionedUserIDs: newlyMentioned,
			mentionedGroups:  groups,
			onlyMentioned:    true,
		})
	}
	return before.target, nil
}

// DeleteComment deletes a comment for good. The replies to a thread's first comment go with it.
// It returns how many comments are gone.
func (api *Editor) DeleteComment(r *http.Request, actor Actor, project Project, place CommentPlace) (int, error) {
	comment, err := api.loadCommentToChange(r, actor, project, place)
	if err != nil {
		return 0, err
	}
	if !actor.CanDeleteComment(comment.commentType, comment.authorUserID, place.TargetLocale) {
		return 0, Failure(403, "forbidden", "Only the person who wrote this comment or a manager can delete it")
	}
	var deleted []string
	err = synctag.InTx(r.Context(), api.Pool, actor.syncTags(), func(tx pgx.Tx) error {
		// Locked first, so that no reply is added while the thread goes.
		if _, err := tx.Exec(r.Context(), `
            select 1 from project_translation_comments where id = $1 for update`, place.CommentID); err != nil {
			return err
		}
		rows, err := tx.Query(r.Context(), `
            delete from project_translation_comments where id = $1 or parent_id = $1
            returning id::text`, place.CommentID)
		if err != nil {
			return err
		}
		if deleted, err = pgx.CollectRows(rows, pgx.RowTo[string]); err != nil {
			return err
		}
		if len(deleted) == 0 {
			return errCommentNotFound()
		}
		return DeleteCommentNotifications(r.Context(), tx, actor.OrganizationID, project.ID, deleted)
	})
	if err != nil {
		return 0, err
	}
	api.RecordSegmentActivity(r, actor, project, SegmentActivity{
		EventType:    "string_segment_comments_deleted",
		SegmentID:    comment.target.SegmentID(),
		SourcePath:   place.SourcePath,
		TargetLocale: place.TargetLocale,
	})
	return len(deleted), nil
}

// DeleteCommentNotifications deletes the notifications about deleted comments that do not go with
// them. One for someone who opens the string from their task belongs to that task, and quotes the
// comment.
func DeleteCommentNotifications(ctx context.Context, tx pgx.Tx, organizationID, projectID string, commentIDs []string) error {
	_, err := tx.Exec(ctx, `
        delete from issue_notifications n
        using jobs j
        where j.organization_id=$1 and j.project_id=$2 and n.job_id = j.id
            and n.payload->>'commentId' = any($3::text[])`,
		organizationID, projectID, commentIDs)
	return err
}
