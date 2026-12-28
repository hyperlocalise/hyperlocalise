package main

import (
	"net/http"
	"slices"

	"github.com/hyperlocalise/hyperlocalise/internal/contenteditor"
)

// String comments in the content editor form one-level threads: a root comment and replies that
// point at it. People can be mentioned, and root comments can be resolved and reopened. Mentions
// and replies notify people in the Inbox (issue_notifications with translation_comment_id).

func (api *editorCatAPI) reopenComment(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if !actor.CanEditAnyLocale() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	commentID, err := parseEditorCatUUID(r.PathValue("commentId"))
	if err != nil {
		return nil, 0, err
	}
	return api.SetCommentThreadResolved(r, actor, project, commentID, false)
}

// commentPlace reads the comment of a request, and the file and language that is open.
func commentPlace(r *http.Request, project editorCatProject) (contenteditor.CommentPlace, error) {
	sourcePath, targetLocale, err := commentThreadPlace(r, project)
	if err != nil {
		return contenteditor.CommentPlace{}, err
	}
	commentID, err := parseEditorCatUUID(r.PathValue("commentId"))
	return contenteditor.CommentPlace{CommentID: commentID, SourcePath: sourcePath, TargetLocale: targetLocale}, err
}

// editComment answers PATCH .../cat/comments/{commentId}?sourcePath=&targetLocale= with the comment.
func (api *editorCatAPI) editComment(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	place, err := commentPlace(r, project)
	if err != nil {
		return nil, 0, err
	}
	var body struct {
		Text             string   `json:"text"`
		MentionedUserIDs []string `json:"mentionedUserIds"`
	}
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	target, err := api.EditComment(r, actor, project, place, contenteditor.CommentChange{
		Text: body.Text, MentionedUserIDs: body.MentionedUserIDs,
	})
	if err != nil {
		return nil, 0, err
	}
	comments, err := api.listSegmentComments(r, actor, project, place.TargetLocale, target.SegmentID())
	if err != nil {
		return nil, 0, err
	}
	index := slices.IndexFunc(comments, func(comment editorCatComment) bool {
		return comment.ExternalCommentID == place.CommentID
	})
	if index < 0 {
		return nil, 0, editorCatFailure(404, "cat_comment_not_found", "Comment not found")
	}
	return map[string]any{"comment": comments[index]}, http.StatusOK, nil
}

// deleteComment answers DELETE .../cat/comments/{commentId}?sourcePath=&targetLocale=. The count
// includes the replies that went with a thread's first comment.
func (api *editorCatAPI) deleteComment(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	place, err := commentPlace(r, project)
	if err != nil {
		return nil, 0, err
	}
	deleted, err := api.DeleteComment(r, actor, project, place)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"deletedCount": deleted}, http.StatusOK, nil
}

// listFollowedThreads answers GET .../cat/segments/{externalStringId}/comments/following?sourcePath=&targetLocale=
// with the root comments of the threads the reader follows.
func (api *editorCatAPI) listFollowedThreads(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	sourcePath, targetLocale, err := commentThreadPlace(r, project)
	if err != nil {
		return nil, 0, err
	}
	target, err := api.RequireCommentTarget(r, actor, project, sourcePath, r.PathValue("externalStringId"))
	if err != nil {
		return nil, 0, err
	}
	followed, err := api.FollowedThreads(r.Context(), actor, project, target, targetLocale)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"followedCommentIds": followed}, http.StatusOK, nil
}

// setThreadFollowed answers PUT and DELETE .../cat/comments/{commentId}/follow?sourcePath=&targetLocale=.
// Everyone who can read a thread may follow it, also without the right to comment.
func (api *editorCatAPI) setThreadFollowed(following bool) func(*http.Request, editorCatActor, editorCatProject) (any, int, error) {
	return func(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
		sourcePath, targetLocale, err := commentThreadPlace(r, project)
		if err != nil {
			return nil, 0, err
		}
		commentID, err := parseEditorCatUUID(r.PathValue("commentId"))
		if err != nil {
			return nil, 0, err
		}
		if err := api.SetThreadFollowed(r, actor, project, sourcePath, targetLocale, commentID, following); err != nil {
			return nil, 0, err
		}
		return map[string]any{"following": following}, http.StatusOK, nil
	}
}

// commentThreadPlace reads the file and language of a request about comment threads.
func commentThreadPlace(r *http.Request, project editorCatProject) (sourcePath, targetLocale string, err error) {
	if err := requireNativeEditorCat(project); err != nil {
		return "", "", err
	}
	query := r.URL.Query()
	sourcePath, err = requireEditorCatQuery(query, "sourcePath", 2048)
	if err != nil {
		return "", "", err
	}
	targetLocale, err = requireEditorCatQuery(query, "targetLocale", 32)
	return sourcePath, targetLocale, err
}
