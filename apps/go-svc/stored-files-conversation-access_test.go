package main

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/testenv"
	"github.com/stretchr/testify/require"
)

type conversationFileSeed struct {
	projectID, createdBy *string
	interactionID        string
	madeSource           bool
}

func mustConversationFile(t *testing.T, scope *testenv.Scope, seed conversationFileSeed) string {
	t.Helper()
	id := "file_" + uuid.NewString()
	_, err := scope.Pool.Exec(t.Context(), `
        insert into stored_files (id, organization_id, project_id, created_by_user_id, source_interaction_id, role, source_kind,
            storage_provider, storage_key, storage_url, filename, content_type, byte_size, sha256)
        values ($1, $2, $3, $4, $5, 'source', 'chat_upload', 'primary', $1, 'object://primary/' || $1, 'en.json', 'application/json', 2, 'abc')`,
		id, scope.OrganizationID, seed.projectID, seed.createdBy, seed.interactionID)
	require.NoError(t, err)
	if seed.madeSource {
		_, err = scope.Pool.Exec(t.Context(), `
            with source as (
                insert into repository_source_files (organization_id, project_id, source_path)
                values ($1, $2, $3) returning id
            )
            insert into repository_source_file_versions (repository_source_file_id, organization_id, project_id, source_path, stored_file_id)
            select id, $1, $2, $3, $3 from source`,
			scope.OrganizationID, seed.projectID, id)
		require.NoError(t, err)
	}
	return id
}

func TestStoredFileAccessFollowsItsConversation(t *testing.T) {
	other := "teammate@example.com"
	setup := func(t *testing.T, role string) (conversationFixture, func(fileID string) error) {
		f := newConversationFixture(t, role)
		f.scope.MustTeam(t, "default", "Default", "member")
		service, _, _ := newStoredFileTestService(t, f.scope.Pool)
		api := &projectAPI{pool: f.scope.Pool, storedFiles: service}
		actor := projectActor{userID: f.scope.UserID, organizationID: f.scope.OrganizationID, role: role}
		return f, func(fileID string) error {
			r := httptest.NewRequest(http.MethodGet, "/v1/orgs/acme/files/"+fileID+"/download-url", nil)
			r.SetPathValue("fileId", fileID)
			_, _, err := api.storedFileDownloadURLHandler(r, actor)
			return err
		}
	}
	chat := func(t *testing.T, f conversationFixture, source string, projectID *string, sender string) string {
		id := mustConversation(t, f.scope, conversationSeed{source: source, projectID: projectID})
		mustConversationMessage(t, f.scope, id, conversationMessageSeed{text: "hi", senderEmail: &sender})
		return id
	}
	hidden := func(t *testing.T, err error) {
		t.Helper()
		requireProjectFailure(t, err, http.StatusNotFound, "file_not_found")
	}

	t.Run("a member opens the files of their own chat only", func(t *testing.T) {
		f, open := setup(t, "translator")
		project := &f.scope.ProjectID
		for _, projectID := range []*string{project, nil} {
			mine := chat(t, f, "chat_ui", projectID, f.email)
			theirs := chat(t, f, "chat_ui", projectID, other)
			require.NoError(t, open(mustConversationFile(t, f.scope, conversationFileSeed{projectID: projectID, interactionID: mine})))
			hidden(t, open(mustConversationFile(t, f.scope, conversationFileSeed{projectID: projectID, interactionID: theirs})))
			// Uploading into someone else's chat, as a manager once, does not keep it open.
			hidden(t, open(mustConversationFile(t, f.scope, conversationFileSeed{projectID: projectID, interactionID: theirs, createdBy: &f.scope.UserID})))
		}
	})

	t.Run("a chat with no user message has no owner", func(t *testing.T) {
		f, open := setup(t, "translator")
		empty := mustConversation(t, f.scope, conversationSeed{projectID: &f.scope.ProjectID})
		hidden(t, open(mustConversationFile(t, f.scope, conversationFileSeed{projectID: &f.scope.ProjectID, interactionID: empty})))
	})

	t.Run("a manager opens the files of every chat", func(t *testing.T) {
		f, open := setup(t, "localization_manager")
		theirs := chat(t, f, "chat_ui", nil, other)
		require.NoError(t, open(mustConversationFile(t, f.scope, conversationFileSeed{interactionID: theirs})))
	})

	t.Run("a chat file made a source file belongs to its project", func(t *testing.T) {
		f, open := setup(t, "translator")
		project := &f.scope.ProjectID
		theirs := chat(t, f, "chat_ui", project, other)
		file := mustConversationFile(t, f.scope, conversationFileSeed{projectID: project, interactionID: theirs, madeSource: true})
		require.NoError(t, open(file))

		team := f.scope.MustTeam(t, "theirs", "Theirs", "")
		_, err := f.scope.Pool.Exec(t.Context(), `update projects set team_id=$2 where id=$1`, *project, team)
		require.NoError(t, err)
		hidden(t, open(file))
	})

	t.Run("a shared conversation follows its project, or the uploader outside one", func(t *testing.T) {
		f, open := setup(t, "translator")
		project := &f.scope.ProjectID
		inProject := chat(t, f, "slack_agent", project, other)
		loose := chat(t, f, "slack_agent", nil, other)
		require.NoError(t, open(mustConversationFile(t, f.scope, conversationFileSeed{projectID: project, interactionID: inProject})))
		require.NoError(t, open(mustConversationFile(t, f.scope, conversationFileSeed{interactionID: loose, createdBy: &f.scope.UserID})))
		hidden(t, open(mustConversationFile(t, f.scope, conversationFileSeed{interactionID: loose})))
	})
}

func TestLoadJobFilesRefusesAnotherPersonsChatFile(t *testing.T) {
	f := newConversationFixture(t, "translator")
	project := &f.scope.ProjectID
	api := &projectAPI{pool: f.scope.Pool}
	actor := projectActor{userID: f.scope.UserID, organizationID: f.scope.OrganizationID, role: "translator"}
	f.scope.MustTeam(t, "default", "Default", "member")
	mine := mustConversation(t, f.scope, conversationSeed{projectID: project})
	mustConversationMessage(t, f.scope, mine, conversationMessageSeed{text: "hi", senderEmail: &f.email})
	theirs := mustConversation(t, f.scope, conversationSeed{projectID: project})
	mustConversationMessage(t, f.scope, theirs, conversationMessageSeed{text: "hi", senderEmail: ptr("teammate@example.com")})

	files, err := api.loadJobFiles(t.Context(), actor, *project,
		[]string{mustConversationFile(t, f.scope, conversationFileSeed{projectID: project, interactionID: mine})}, "")
	require.NoError(t, err)
	require.Len(t, files, 1)

	_, err = api.loadJobFiles(t.Context(), actor, *project,
		[]string{mustConversationFile(t, f.scope, conversationFileSeed{projectID: project, interactionID: theirs})}, "")
	requireProjectFailure(t, err, http.StatusNotFound, "source_file_not_found")
}
