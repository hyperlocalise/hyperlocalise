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
