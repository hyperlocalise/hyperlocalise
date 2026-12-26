package main

// conversationReadPredicate expects an `i` interactions alias, $1 organization and $2 user. It is
// go-svc's conversationAccessSQL without workflow approvals, which hold no files: a chat is
// private to the person who started it (the sender of its first user message) and to workspace
// operators; any other conversation is open to the people of its project.
func conversationReadPredicate(actor principal) string {
	readableProject := `EXISTS (
		SELECT 1 FROM projects p WHERE p.id = i.project_id AND ` + readableProjectPredicate(actor) + `
	)`
	return `(i.organization_id = $1 AND (
		` + workspaceOperatorPredicate(actor) + `
		OR (i.source <> 'chat_ui' AND ` + readableProject + `)
		OR (
			i.source = 'chat_ui'
			AND (
				SELECT m.sender_email FROM interaction_messages m
				WHERE m.interaction_id = i.id AND m.sender_type = 'user'
				ORDER BY m.created_at, m.id
				LIMIT 1
			) = (SELECT u.email FROM users u WHERE u.id = $2)
			AND (i.project_id IS NULL OR i.project_id LIKE 'ext:%' OR ` + readableProject + `)
		)
	))`
}

// storedFileConversationOpenPredicate is true when stored file f came from a conversation the
// actor can read. $1 is the organization and $2 the user.
func storedFileConversationOpenPredicate(actor principal) string {
	return `EXISTS (
		SELECT 1 FROM interactions i
		WHERE i.id = f.source_interaction_id AND ` + conversationReadPredicate(actor) + `
	)`
}

// storedFileConversationHiddenPredicate is true when stored file f came from a conversation the
// actor cannot read and may not be opened another way. It is go-svc's
// storedFileConversationHiddenSQL, which explains the cases it leaves to the project and uploader
// rules.
func storedFileConversationHiddenPredicate(actor principal) string {
	return `EXISTS (
		SELECT 1 FROM interactions i
		WHERE i.id = f.source_interaction_id
			-- Null when a chat has no user message yet, so no owner: only operators read it.
			AND NOT coalesce(` + conversationReadPredicate(actor) + `, FALSE)
			AND NOT EXISTS (
				SELECT 1 FROM repository_source_file_versions v
				WHERE v.stored_file_id = f.id AND v.project_id = f.project_id
			)
			AND (
				i.source = 'chat_ui'
				OR (f.project_id IS NULL AND f.created_by_user_id IS DISTINCT FROM $2::uuid)
			)
	)`
}
