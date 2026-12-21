package main

import (
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/vercelblob"
	"github.com/stretchr/testify/require"
)

func TestStoredFileConversationAccessDatabase(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	key := f.actor.OrganizationID + "/en.json"
	var err error
	f.store.objects, err = objectstore.AddLocation(screenshotObjects(t), vercelblob.LocationID,
		blobServer(t, map[string]string{key: `{}`}), "r2-primary")
	require.NoError(t, err)

	member := f.actor
	member.Role = "translator"
	f.joinDefaultTeam(t, member.UserID)
	var email string
	require.NoError(t, f.pool.QueryRow(ctx, `SELECT email FROM users WHERE id = $1`, member.UserID).Scan(&email))

	insertChat := func(source string, projectID *string, sender string) string {
		id := uuid.NewString()
		f.exec(t, `INSERT INTO interactions (id, organization_id, project_id, source, title) VALUES ($1, $2, $3, $4, 'Chat')`,
			id, f.actor.OrganizationID, projectID, source)
		f.exec(t, `INSERT INTO interaction_messages (interaction_id, sender_type, sender_email, text) VALUES ($1, 'user', $2, 'hi')`, id, sender)
		return id
	}
	insertFile := func(projectID *string, interactionID string) string {
		id := "file_" + uuid.NewString()
		// One object serves every row; the unique index is on provider and key.
		f.exec(t, `DELETE FROM stored_files WHERE storage_key = $1`, key)
		f.exec(t, `INSERT INTO stored_files (id, organization_id, project_id, source_interaction_id, role, source_kind,
				storage_provider, storage_key, storage_url, filename, content_type, byte_size, sha256)
			VALUES ($1, $2, $3, $4, 'source', 'chat_upload', 'vercel_blob', $5, 'https://blob.test/' || $5,
				'en.json', 'application/json', 2, 'abc')`,
			id, f.actor.OrganizationID, projectID, interactionID, key)
		return id
	}
	requireAccess := func(actor principal, fileID string, want bool) {
		t.Helper()
		file, openErr := f.store.openStoredFile(ctx, actor, fileID)
		_, jobErr := loadJobSourceFile(ctx, f.pool, actor, f.project, fileID)
		if !want {
			require.ErrorIs(t, openErr, errStoredFileNotFound)
			require.ErrorIs(t, jobErr, errJobSourceFileNotFound)
			return
		}
		require.NoError(t, openErr)
		require.NoError(t, file.Body.Close())
		require.NoError(t, jobErr)
	}

	for _, projectID := range []*string{&f.project, nil} {
		requireAccess(member, insertFile(projectID, insertChat("chat_ui", projectID, email)), true)
		theirs := insertFile(projectID, insertChat("chat_ui", projectID, "teammate@example.com"))
		requireAccess(member, theirs, false)
		requireAccess(f.actor, theirs, true)
	}
	requireAccess(member, insertFile(&f.project, insertChat("slack_agent", &f.project, "teammate@example.com")), true)
	requireAccess(member, insertFile(nil, insertChat("slack_agent", nil, "teammate@example.com")), false)

	// Made a source file of the project, the chat file is project content.
	promoted := insertFile(&f.project, insertChat("chat_ui", &f.project, "teammate@example.com"))
	f.exec(t, `WITH source AS (
			INSERT INTO repository_source_files (organization_id, project_id, source_path) VALUES ($1, $2, 'en.json') RETURNING id
		)
		INSERT INTO repository_source_file_versions (repository_source_file_id, organization_id, project_id, source_path, stored_file_id)
		SELECT id, $1, $2, 'en.json', $3 FROM source`, f.actor.OrganizationID, f.project, promoted)
	requireAccess(member, promoted, true)
}
