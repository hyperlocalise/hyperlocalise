package main

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/authz"
	"github.com/stretchr/testify/require"
)

// giveTask makes the user the owner of a job.
func (f dbFixture) giveTask(t *testing.T, jobID, userID string) {
	t.Helper()
	f.exec(t, `UPDATE jobs SET owner_user_id = $2 WHERE id = $1`, jobID, userID)
}

func (f dbFixture) teamMember(t *testing.T, role string) principal {
	t.Helper()
	member := f.member(t, role)
	member.Permissions = authz.EffectivePermissions([]string{"files:read", "files:write"}, role)
	f.joinDefaultTeam(t, member.UserID)
	return member
}

func TestTranslatorWritesOnlyTheStringsOfTheirOpenTasks(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	inside := f.createString(t, "", "inside", "Inside", nil)
	outside := f.createString(t, "", "outside", "Outside", nil)
	f.translation(t, outside.ID, "fr", "Dehors", "draft")
	translator := f.teamMember(t, "translator")
	draft := translationWrite{Text: "Dedans", Status: "draft"}
	put := func(stringID, locale string) error {
		_, err := f.store.putTranslation(ctx, translator, f.project, stringID, locale, draft)
		return err
	}

	// An unknown string is still reported as missing.
	require.ErrorIs(t, put(uuid.NewString(), "fr"), errStringNotFound)
	require.ErrorIs(t, put(inside.ID, "fr"), errOutsideAssignedTask)

	// Someone else's task gives nothing. Their own covers its strings, in its languages.
	job := f.keyJob(t, `["fr"]`, inside.ID)
	f.giveTask(t, job, f.actor.UserID)
	require.ErrorIs(t, put(inside.ID, "fr"), errOutsideAssignedTask)
	f.giveTask(t, job, translator.UserID)
	require.NoError(t, put(inside.ID, "fr"))
	require.ErrorIs(t, put(inside.ID, "de"), errOutsideAssignedTask)
	require.ErrorIs(t, put(outside.ID, "fr"), errOutsideAssignedTask)
	require.ErrorIs(t, f.store.deleteTranslation(ctx, translator, f.project, outside.ID, "fr"), errOutsideAssignedTask)
	kept, err := f.store.getStringTranslation(ctx, f.actor, f.project, outside.ID, "fr")
	require.NoError(t, err)
	require.Equal(t, "Dehors", kept.Text)
	_, err = f.store.getStringTranslation(ctx, f.actor, f.project, inside.ID, "de")
	require.ErrorIs(t, err, errTranslationNotFound)

	// Once the task is done, its strings are outside too.
	f.exec(t, `UPDATE jobs SET status = 'succeeded' WHERE id = $1`, job)
	require.ErrorIs(t, put(inside.ID, "fr"), errOutsideAssignedTask)
	require.ErrorIs(t, f.store.deleteTranslation(ctx, translator, f.project, inside.ID, "fr"), errOutsideAssignedTask)
	f.exec(t, `UPDATE jobs SET status = 'waiting_for_review' WHERE id = $1`, job)
	require.NoError(t, f.store.deleteTranslation(ctx, translator, f.project, inside.ID, "fr"))
}

func TestTranslatorFileTaskCoversEveryStringOfItsFile(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	fileID := f.sourceFile(t, "locales/checkout.json")
	f.sourceFile(t, "locales/home.json")
	checkout := f.createString(t, "locales/checkout.json", "pay", "Pay", nil)
	home := f.createString(t, "locales/home.json", "title", "Home", nil)
	translator := f.teamMember(t, "translator")

	storedFileID := "file_" + uuid.NewString()
	f.exec(t, `INSERT INTO stored_files (id, organization_id, project_id, role, source_kind, storage_provider, storage_key,
			storage_url, filename, content_type, byte_size, sha256)
		VALUES ($1, $2, $3, 'source', 'repository_file', 'vercel_blob', $1, 'https://example.test/file', 'checkout.json',
			'application/json', 2, repeat('0', 64))`, storedFileID, f.actor.OrganizationID, f.project)
	var versionID string
	require.NoError(t, f.pool.QueryRow(ctx, `INSERT INTO repository_source_file_versions
			(repository_source_file_id, organization_id, project_id, source_path, stored_file_id)
		VALUES ($1, $2, $3, 'locales/checkout.json', $4) RETURNING id`,
		fileID, f.actor.OrganizationID, f.project, storedFileID).Scan(&versionID))
	job := "job_" + uuid.NewString()
	f.exec(t, `INSERT INTO jobs (id, organization_id, project_id, owner_user_id, kind, status, input_payload)
		VALUES ($1, $2, $3, $4, 'proofread', 'waiting_for_review',
			jsonb_build_object('sourceFileId', $5::text, 'targetLocales', '["FR"]'::jsonb))`,
		job, f.actor.OrganizationID, f.project, translator.UserID, storedFileID)
	f.exec(t, `INSERT INTO translation_job_details (job_id, type, source_file_version_id) VALUES ($1, 'file', $2)`, job, versionID)

	_, err := f.store.putTranslation(ctx, translator, f.project, checkout.ID, "fr", translationWrite{Text: "Payer", Status: "draft"})
	require.NoError(t, err)
	_, err = f.store.putTranslation(ctx, translator, f.project, home.ID, "fr", translationWrite{Text: "Accueil", Status: "draft"})
	require.ErrorIs(t, err, errOutsideAssignedTask)
}

func TestOtherRolesWriteOutsideTasks(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	item := f.createString(t, "", "home", "Home", nil)
	for _, role := range []string{"developer", "reviewer", "localization_manager"} {
		member := f.teamMember(t, role)
		_, err := f.store.putTranslation(ctx, member, f.project, item.ID, "fr", translationWrite{Text: "Accueil " + role, Status: "draft"})
		require.NoError(t, err, role)
		require.NoError(t, f.store.deleteTranslation(ctx, member, f.project, item.ID, "fr"), role)
	}
}

func TestOutsideAssignedTaskIsForbidden(t *testing.T) {
	recorder := httptest.NewRecorder()
	writeStoreError(recorder, errors.Join(errOutsideAssignedTask), "save translation")
	require.Equal(t, http.StatusForbidden, recorder.Code)
	require.Contains(t, recorder.Body.String(), `"outside_assigned_task"`)
}
