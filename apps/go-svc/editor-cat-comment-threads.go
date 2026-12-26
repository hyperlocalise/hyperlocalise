package main

import (
	"net/http"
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
