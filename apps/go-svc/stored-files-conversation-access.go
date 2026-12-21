package main

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
)

// storedFileConversationAccess is what the conversation a stored file came from says about
// opening the file.
type storedFileConversationAccess string

const (
	// storedFileConversationOpen: the actor can read the conversation, so its files too.
	storedFileConversationOpen storedFileConversationAccess = "open"
	// storedFileConversationHidden: the actor cannot read the conversation.
	storedFileConversationHidden storedFileConversationAccess = "hidden"
	// storedFileConversationNone: the project and uploader rules decide.
	storedFileConversationNone storedFileConversationAccess = "none"
)

// storedFileConversationHiddenSQL is true when stored file f belongs to conversation i and the
// actor may not open it through that conversation. It takes conversationAccessSQL's parameters.
//
// Three cases are left to the project and uploader rules: a file someone made a source file of
// its project, which is project content from then on (the people working on its tasks need it); a
// file of a Slack, email or other shared conversation in a project; and the actor's own upload to
// a shared conversation outside any project. The web app applies the same rule in
// `storedFileConversationAccess` (`src/api/auth/team-access.ts`), and public-api in
// `storedFileConversationHiddenPredicate`.
var storedFileConversationHiddenSQL = `(
            -- Null when a chat has no user message yet, so no owner: nobody but a manager reads it.
            not coalesce(` + conversationAccessSQL + `, false)
            and not exists (
                select 1 from repository_source_file_versions v
                where v.stored_file_id = f.id and v.project_id = f.project_id
            )
            and (
                i.source = 'chat_ui'
                or (f.project_id is null and f.created_by_user_id is distinct from $3::uuid)
            )
        )`

func (api *projectAPI) storedFileConversationAccess(ctx context.Context, actor projectActor, record storedFileRecord) (storedFileConversationAccess, error) {
	if record.SourceInteractionID == nil {
		return storedFileConversationNone, nil
	}
	var access storedFileConversationAccess
	err := api.pool.QueryRow(ctx, `
        select case
            when `+conversationAccessSQL+` then 'open'
            when `+storedFileConversationHiddenSQL+` then 'hidden'
            else 'none' end
        from stored_files f
        join interactions i on i.id = f.source_interaction_id
        where f.id = $4 and f.organization_id = $1`,
		actor.organizationID, actor.canReadAllTeams(), actor.userID, record.ID,
	).Scan(&access)
	if errors.Is(err, pgx.ErrNoRows) {
		return storedFileConversationNone, nil
	}
	if err != nil {
		return "", fmt.Errorf("check stored file conversation: %w", err)
	}
	return access, nil
}
