package main

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/testenv"
	"github.com/stretchr/testify/require"
)

func TestProjectBranchesCreateSyncMergeAndDelete(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}
	ctx := t.Context()

	list := projectMutationRequest(api, scope, http.MethodGet, scope.OrgPath("/projects/"+scope.ProjectID+"/branches"), nil)
	require.Equal(t, http.StatusOK, list.Code, list.Body.String())
	var listed struct {
		CanManage bool `json:"canManage"`
		Branches  []struct {
			Name      string `json:"name"`
			IsDefault bool   `json:"isDefault"`
		} `json:"branches"`
	}
	require.NoError(t, json.Unmarshal(list.Body.Bytes(), &listed))
	require.True(t, listed.CanManage)
	require.Equal(t, "main", listed.Branches[0].Name)
	require.True(t, listed.Branches[0].IsDefault)

	_, err := scope.Pool.Exec(ctx, `
		insert into repository_source_files (organization_id, project_id, source_path, branch_name)
		values ($1, $2, 'lang/en.json', 'main')`, scope.OrganizationID, scope.ProjectID)
	require.NoError(t, err)
	var fileID string
	require.NoError(t, scope.Pool.QueryRow(ctx, `
		select id::text from repository_source_files where project_id = $1 and branch_name = 'main'`,
		scope.ProjectID).Scan(&fileID))
	storedID := "file_" + fileID
	_, err = scope.Pool.Exec(ctx, `
		insert into stored_files (
			id, organization_id, role, source_kind, storage_provider, storage_key, storage_url,
			filename, content_type, byte_size, sha256
		) values ($1, $2, 'source', 'repository_file', 'test', $1, $1, 'en.json', 'application/json', 2, 'x')`,
		storedID, scope.OrganizationID)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(ctx, `
		with version as (
			insert into repository_source_file_versions (
				organization_id, project_id, repository_source_file_id, source_path, stored_file_id, source_hash
			) values ($1, $2, $3, 'lang/en.json', $4, 'sha256:x')
			returning id
		)
		update repository_source_files
		set reconciled_source_file_version_id = (select id from version)
		where id = $3`,
		scope.OrganizationID, scope.ProjectID, fileID, storedID)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(ctx, `
		insert into project_translation_keys (
			organization_id, project_id, repository_source_file_id, key, branch_name, source_text, normalized_source_text
		) values ($1, $2, $3, 'greeting', 'main', 'Hello', 'hello')`,
		scope.OrganizationID, scope.ProjectID, fileID)
	require.NoError(t, err)

	created := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects/"+scope.ProjectID+"/branches"), map[string]any{
		"name": "feature-checkout", "title": "Checkout", "baseBranchName": "main",
	})
	require.Equal(t, http.StatusCreated, created.Code, created.Body.String())

	var clonedReconciled bool
	require.NoError(t, scope.Pool.QueryRow(ctx, `
		select reconciled_source_file_version_id is not null
		from repository_source_files
		where project_id = $1 and branch_name = 'feature-checkout'`, scope.ProjectID).Scan(&clonedReconciled))
	require.True(t, clonedReconciled, "clone keeps the reconciled source version")

	var featureKeys int
	require.NoError(t, scope.Pool.QueryRow(ctx, `
		select count(*) from project_translation_keys where project_id = $1 and branch_name = 'feature-checkout'`,
		scope.ProjectID).Scan(&featureKeys))
	require.Equal(t, 1, featureKeys)

	_, err = scope.Pool.Exec(ctx, `
		update project_translation_keys set source_text = 'Hi'
		where project_id = $1 and branch_name = 'feature-checkout'`, scope.ProjectID)
	require.NoError(t, err)
	// Main changed the same text since the branch point: both sides changed it.
	_, err = scope.Pool.Exec(ctx, `
		update project_translation_keys set source_text = 'Hello'
		where project_id = $1 and branch_name = 'main'`, scope.ProjectID)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(ctx, `
		update project_translation_keys set branch_base_source_text = 'Hey'
		where project_id = $1 and branch_name = 'feature-checkout'`, scope.ProjectID)
	require.NoError(t, err)

	preview := projectMutationRequest(api, scope, http.MethodGet, scope.OrgPath("/projects/"+scope.ProjectID+"/branches/feature-checkout/merge"), nil)
	require.Equal(t, http.StatusOK, preview.Code, preview.Body.String())
	require.Contains(t, preview.Body.String(), `"kind":"conflicted"`)

	kept := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects/"+scope.ProjectID+"/branches/feature-checkout/merge"), map[string]any{
		"strategy": "use_base",
	})
	require.Equal(t, http.StatusOK, kept.Code, kept.Body.String())
	var mainText string
	require.NoError(t, scope.Pool.QueryRow(ctx, `
		select source_text from project_translation_keys where project_id = $1 and branch_name = 'main'`,
		scope.ProjectID).Scan(&mainText))
	require.Equal(t, "Hello", mainText, "use_base leaves the parent source text")

	again := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects/"+scope.ProjectID+"/branches"), map[string]any{
		"name": "release-ios", "baseBranchName": "main",
	})
	require.Equal(t, http.StatusCreated, again.Code, again.Body.String())
	_, err = scope.Pool.Exec(ctx, `
		insert into project_translation_keys (
			organization_id, project_id, key, branch_name, source_text, normalized_source_text
		) values ($1, $2, 'new_key', 'release-ios', 'New', 'new')`, scope.OrganizationID, scope.ProjectID)
	require.NoError(t, err)
	merged := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects/"+scope.ProjectID+"/branches/release-ios/merge"), map[string]any{
		"strategy": "use_branch",
	})
	require.Equal(t, http.StatusOK, merged.Code, merged.Body.String())
	var added int
	var addedNormalized string
	require.NoError(t, scope.Pool.QueryRow(ctx, `
		select count(*), coalesce(max(normalized_source_text), '')
		from project_translation_keys
		where project_id = $1 and branch_name = 'main' and key = 'new_key'`, scope.ProjectID).Scan(&added, &addedNormalized))
	require.Equal(t, 1, added)
	require.Equal(t, "new", addedNormalized)

	child := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects/"+scope.ProjectID+"/branches"), map[string]any{
		"name": "child", "baseBranchName": "main", "clone": false,
	})
	require.Equal(t, http.StatusCreated, child.Code, child.Body.String())
	var childID string
	require.NoError(t, scope.Pool.QueryRow(ctx, `
		select id::text from project_branches where project_id = $1 and name = 'child'`, scope.ProjectID).Scan(&childID))
	_, err = scope.Pool.Exec(ctx, `
		insert into project_branches (organization_id, project_id, name, base_branch_id)
		values ($1, $2, 'grandchild', $3)`, scope.OrganizationID, scope.ProjectID, childID)
	require.NoError(t, err)
	blocked := projectMutationRequest(api, scope, http.MethodDelete, scope.OrgPath("/projects/"+scope.ProjectID+"/branches/child"), nil)
	require.Equal(t, http.StatusConflict, blocked.Code, blocked.Body.String())
	require.Contains(t, blocked.Body.String(), "cannot_delete_with_children")

	protected := projectMutationRequest(api, scope, http.MethodPatch, scope.OrgPath("/projects/"+scope.ProjectID+"/branches/main"), map[string]any{
		"isProtected": true,
	})
	require.Equal(t, http.StatusOK, protected.Code, protected.Body.String())
	upload := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects/"+scope.ProjectID+"/files"), map[string]any{
		"branch":     "main",
		"sourcePath": "lang/en.json",
	})
	require.Equal(t, http.StatusConflict, upload.Code, upload.Body.String())
	require.Contains(t, upload.Body.String(), "protected_branch")

	// Translation import writes the named branch, so protected main still
	// blocks default-branch imports and a missing branch does not skip that check.
	imported := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects/"+scope.ProjectID+"/files/translations/import"), map[string]any{
		"sourcePath": "lang/en.json",
		"locale":     "fr",
	})
	require.Equal(t, http.StatusConflict, imported.Code, imported.Body.String())
	require.Contains(t, imported.Body.String(), "protected_branch")
	importedMain := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects/"+scope.ProjectID+"/files/translations/import"), map[string]any{
		"branch":     "main",
		"sourcePath": "lang/en.json",
		"locale":     "fr",
	})
	require.Equal(t, http.StatusConflict, importedMain.Code, importedMain.Body.String())
	require.Contains(t, importedMain.Body.String(), "protected_branch")
	importedMissing := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects/"+scope.ProjectID+"/files/translations/import"), map[string]any{
		"branch":     "feature-checkout",
		"sourcePath": "lang/en.json",
		"locale":     "fr",
	})
	require.Equal(t, http.StatusNotFound, importedMissing.Code, importedMissing.Body.String())
	require.Contains(t, importedMissing.Body.String(), "branch_not_found")

	translated := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects/"+scope.ProjectID+"/files/translate"), map[string]any{
		"sourcePath": "lang/en.json",
		"locales":    []string{"fr"},
	})
	require.Equal(t, http.StatusConflict, translated.Code, translated.Body.String())
	require.Contains(t, translated.Body.String(), "protected_branch")
	createdJob := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects/"+scope.ProjectID+"/jobs"), map[string]any{
		"fileIds":       []string{"lang/en.json"},
		"targetLocales": []string{"fr"},
		"title":         "Translate app",
	})
	require.Equal(t, http.StatusConflict, createdJob.Code, createdJob.Body.String())
	require.Contains(t, createdJob.Body.String(), "protected_branch")

	settings := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects/"+scope.ProjectID+"/files/settings"), map[string]any{
		"sourcePath": "lang/en.json",
		"kind":       "import",
		"settings":   map[string]any{},
	})
	require.Equal(t, http.StatusConflict, settings.Code, settings.Body.String())
	require.Contains(t, settings.Body.String(), "protected_branch")

	longTitle := projectMutationRequest(api, scope, http.MethodPatch, scope.OrgPath("/projects/"+scope.ProjectID+"/branches/main"), map[string]any{
		"title": strings.Repeat("a", 257),
	})
	require.Equal(t, http.StatusBadRequest, longTitle.Code, longTitle.Body.String())
	require.Contains(t, longTitle.Body.String(), "invalid_branch_title")
}

func TestProjectBranchWritesForbidMembers(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "member", WithProject: true})
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("member")}
	rec := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects/"+scope.ProjectID+"/branches"), map[string]any{
		"name": "feature",
	})
	require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
}

func TestProjectBranchSyncCopiesParentAndKeepsUseBaseConflicts(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}
	ctx := t.Context()

	_, err := scope.Pool.Exec(ctx, `
		insert into repository_source_files (organization_id, project_id, source_path, branch_name)
		values ($1, $2, 'lang/en.json', 'main')`, scope.OrganizationID, scope.ProjectID)
	require.NoError(t, err)
	var fileID string
	require.NoError(t, scope.Pool.QueryRow(ctx, `
		select id::text from repository_source_files where project_id = $1 and branch_name = 'main'`,
		scope.ProjectID).Scan(&fileID))
	_, err = scope.Pool.Exec(ctx, `
		insert into project_translation_keys (
			organization_id, project_id, repository_source_file_id, key, branch_name, source_text, normalized_source_text
		) values ($1, $2, $3, 'greeting', 'main', 'Hello', 'hello')`,
		scope.OrganizationID, scope.ProjectID, fileID)
	require.NoError(t, err)

	created := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects/"+scope.ProjectID+"/branches"), map[string]any{
		"name": "feature-checkout", "baseBranchName": "main",
	})
	require.Equal(t, http.StatusCreated, created.Code, created.Body.String())

	_, err = scope.Pool.Exec(ctx, `
		update project_translation_keys set source_text = 'Hello there', normalized_source_text = 'hello there'
		where project_id = $1 and branch_name = 'main' and key = 'greeting'`, scope.ProjectID)
	require.NoError(t, err)
	// The branch changed it too, so the sync has a conflict to keep.
	_, err = scope.Pool.Exec(ctx, `
		update project_translation_keys set source_text = 'Hi', normalized_source_text = 'hi'
		where project_id = $1 and branch_name = 'feature-checkout' and key = 'greeting'`, scope.ProjectID)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(ctx, `
		insert into project_translation_keys (
			organization_id, project_id, repository_source_file_id, key, branch_name, source_text, normalized_source_text
		) values ($1, $2, $3, 'farewell', 'main', 'Goodbye', 'goodbye')`,
		scope.OrganizationID, scope.ProjectID, fileID)
	require.NoError(t, err)

	kept := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects/"+scope.ProjectID+"/branches/feature-checkout/sync"), map[string]any{
		"strategy": "use_base",
	})
	require.Equal(t, http.StatusOK, kept.Code, kept.Body.String())
	require.Contains(t, kept.Body.String(), `"lastSyncedAt"`)
	require.NotContains(t, kept.Body.String(), `"lastSyncedAt":null`)

	var greeting, farewell string
	require.NoError(t, scope.Pool.QueryRow(ctx, `
		select coalesce(max(source_text) filter (where key = 'greeting'), ''),
			coalesce(max(source_text) filter (where key = 'farewell'), '')
		from project_translation_keys
		where project_id = $1 and branch_name = 'feature-checkout'`, scope.ProjectID).Scan(&greeting, &farewell))
	require.Equal(t, "Hi", greeting, "use_base keeps the branch's side of a conflict")
	require.Equal(t, "Goodbye", farewell)

	// The sync made the parent's text the base, so the branch's edit now reads as its own change.
	var base string
	require.NoError(t, scope.Pool.QueryRow(ctx, `
		select branch_base_source_text from project_translation_keys
		where project_id = $1 and branch_name = 'feature-checkout' and key = 'greeting'`,
		scope.ProjectID).Scan(&base))
	require.Equal(t, "Hello there", base)
	// Put the base back to the branch point to raise the conflict again for use_branch.
	_, err = scope.Pool.Exec(ctx, `
		update project_translation_keys set branch_base_source_text = 'Hello'
		where project_id = $1 and branch_name = 'feature-checkout' and key = 'greeting'`, scope.ProjectID)
	require.NoError(t, err)

	resolved := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects/"+scope.ProjectID+"/branches/feature-checkout/sync"), map[string]any{
		"strategy": "use_branch",
	})
	require.Equal(t, http.StatusOK, resolved.Code, resolved.Body.String())
	require.NoError(t, scope.Pool.QueryRow(ctx, `
		select source_text from project_translation_keys
		where project_id = $1 and branch_name = 'feature-checkout' and key = 'greeting'`,
		scope.ProjectID).Scan(&greeting))
	require.Equal(t, "Hello there", greeting)
}

func TestUseTranslationAsSourceRejectsProtectedOrForeignDestination(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}
	sourceID := scope.ProjectID
	destID := "project_" + strings.ReplaceAll(uuid.NewString()[:8], "-", "")
	scope.MustProject(t, destID, "Destination")

	listed := projectMutationRequest(api, scope, http.MethodGet, scope.OrgPath("/projects/"+destID+"/branches"), nil)
	require.Equal(t, http.StatusOK, listed.Code, listed.Body.String())
	protected := projectMutationRequest(api, scope, http.MethodPatch, scope.OrgPath("/projects/"+destID+"/branches/main"), map[string]any{
		"isProtected": true,
	})
	require.Equal(t, http.StatusOK, protected.Code, protected.Body.String())

	blocked := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects/"+sourceID+"/files/use-translation-as-source"), map[string]any{
		"destinationProjectId": destID,
		"sourcePath":           "lang/en.json",
		"locale":               "fr",
	})
	require.Equal(t, http.StatusConflict, blocked.Code, blocked.Body.String())
	require.Contains(t, blocked.Body.String(), "protected_branch")

	other := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	foreign := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects/"+sourceID+"/files/use-translation-as-source"), map[string]any{
		"destinationProjectId": other.ProjectID,
		"sourcePath":           "lang/en.json",
		"locale":               "fr",
	})
	require.Equal(t, http.StatusNotFound, foreign.Code, foreign.Body.String())
	require.Contains(t, foreign.Body.String(), "project_not_found")
}

// Merging a branch moves its jobs to the branch it merged into, so a job still opens its file
// and strings once the merged branch's content is gone.
func TestProjectBranchMergeMovesItsJobs(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}
	ctx := t.Context()

	var mainFileID string
	require.NoError(t, scope.Pool.QueryRow(ctx, `
		insert into repository_source_files (organization_id, project_id, source_path, branch_name)
		values ($1, $2, 'lang/en.json', 'main') returning id::text`,
		scope.OrganizationID, scope.ProjectID).Scan(&mainFileID))
	storedID := "file_" + uuid.NewString()
	_, err := scope.Pool.Exec(ctx, `
		insert into stored_files (
			id, organization_id, role, source_kind, storage_provider, storage_key, storage_url,
			filename, content_type, byte_size, sha256
		) values ($1, $2, 'source', 'repository_file', 'test', $1, $1, 'en.json', 'application/json', 2, 'x')`,
		storedID, scope.OrganizationID)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(ctx, `
		insert into repository_source_file_versions (
			organization_id, project_id, repository_source_file_id, source_path, stored_file_id, source_hash
		) values ($1, $2, $3, 'lang/en.json', $4, 'sha256:x')`,
		scope.OrganizationID, scope.ProjectID, mainFileID, storedID)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(ctx, `
		insert into project_translation_keys (
			organization_id, project_id, repository_source_file_id, key, branch_name, source_text, normalized_source_text
		) values ($1, $2, $3, 'greeting', 'main', 'Hello', 'hello')`,
		scope.OrganizationID, scope.ProjectID, mainFileID)
	require.NoError(t, err)

	created := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects/"+scope.ProjectID+"/branches"), map[string]any{
		"name": "feature", "baseBranchName": "main",
	})
	require.Equal(t, http.StatusCreated, created.Code, created.Body.String())

	var featureVersionID, featureKeyID string
	require.NoError(t, scope.Pool.QueryRow(ctx, `
		select v.id::text from repository_source_file_versions v
		join repository_source_files f on f.id = v.repository_source_file_id
		where f.project_id = $1 and f.branch_name = 'feature'`, scope.ProjectID).Scan(&featureVersionID))
	require.NoError(t, scope.Pool.QueryRow(ctx, `
		select id::text from project_translation_keys where project_id = $1 and branch_name = 'feature'`,
		scope.ProjectID).Scan(&featureKeyID))
	_, err = scope.Pool.Exec(ctx, `
		update project_translation_keys set source_text = 'Hi', normalized_source_text = 'hi' where id = $1`, featureKeyID)
	require.NoError(t, err)

	mustJob := func(jobType string, version *string) string {
		id := "job_" + uuid.NewString()
		_, err := scope.Pool.Exec(ctx, `
			insert into jobs (id, organization_id, project_id, kind, status, input_payload)
			values ($1, $2, $3, 'proofread', 'waiting_for_review',
				jsonb_build_object('sourceFileId', $4::text, 'branch', 'feature', 'targetLocales', '["fr"]'::jsonb))`,
			id, scope.OrganizationID, scope.ProjectID, storedID)
		require.NoError(t, err)
		_, err = scope.Pool.Exec(ctx, `
			insert into translation_job_details (job_id, type, source_file_version_id)
			values ($1, $2::translation_job_type, $3)`, id, jobType, version)
		require.NoError(t, err)
		return id
	}
	fileJob := mustJob("file", &featureVersionID)
	keyJob := mustJob("keys", nil)
	_, err = scope.Pool.Exec(ctx, `insert into translation_job_keys (job_id, translation_key_id) values ($1, $2)`,
		keyJob, featureKeyID)
	require.NoError(t, err)

	merged := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects/"+scope.ProjectID+"/branches/feature/merge"), map[string]any{
		"strategy": "use_branch",
	})
	require.Equal(t, http.StatusOK, merged.Code, merged.Body.String())

	file, err := loadJobTaskFile(ctx, scope.Pool, scope.OrganizationID, fileJob)
	require.NoError(t, err)
	require.Equal(t, &jobTaskFile{SourcePath: "lang/en.json", Branch: "main"}, file)

	var keyBranch, keyText string
	require.NoError(t, scope.Pool.QueryRow(ctx, `
		select k.branch_name, k.source_text
		from translation_job_keys jk join project_translation_keys k on k.id = jk.translation_key_id
		where jk.job_id = $1`, keyJob).Scan(&keyBranch, &keyText))
	require.Equal(t, "main", keyBranch)
	require.Equal(t, "Hi", keyText, "the key job opens the merged text")

	var branches []string
	rows, err := scope.Pool.Query(ctx, `select input_payload->>'branch' from jobs where id = any($1) order by id`,
		[]string{fileJob, keyJob})
	require.NoError(t, err)
	for rows.Next() {
		var branch string
		require.NoError(t, rows.Scan(&branch))
		branches = append(branches, branch)
	}
	require.NoError(t, rows.Err())
	require.Equal(t, []string{"main", "main"}, branches)
}

// The web app sends a branch name such as "feature/checkout" as one encoded path segment.
func TestProjectBranchRoutesAcceptEncodedSlashInBranchName(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}
	branches := scope.OrgPath("/projects/" + scope.ProjectID + "/branches")

	created := projectMutationRequest(api, scope, http.MethodPost, branches, map[string]any{"name": "feature/checkout"})
	require.Equal(t, http.StatusCreated, created.Code, created.Body.String())

	updated := projectMutationRequest(api, scope, http.MethodPatch, branches+"/feature%2Fcheckout", map[string]any{"isProtected": true})
	require.Equal(t, http.StatusOK, updated.Code, updated.Body.String())
	require.Contains(t, updated.Body.String(), `"name":"feature/checkout"`)
	require.Contains(t, updated.Body.String(), `"isProtected":true`)

	preview := projectMutationRequest(api, scope, http.MethodGet, branches+"/feature%2Fcheckout/merge", nil)
	require.Equal(t, http.StatusOK, preview.Code, preview.Body.String())

	refused := projectMutationRequest(api, scope, http.MethodDelete, branches+"/feature%2Fcheckout", nil)
	require.Equal(t, http.StatusConflict, refused.Code, refused.Body.String())
	require.Contains(t, refused.Body.String(), "protected_branch")

	unprotected := projectMutationRequest(api, scope, http.MethodPatch, branches+"/feature%2Fcheckout", map[string]any{"isProtected": false})
	require.Equal(t, http.StatusOK, unprotected.Code, unprotected.Body.String())
	deleted := projectMutationRequest(api, scope, http.MethodDelete, branches+"/feature%2Fcheckout", nil)
	require.Equal(t, http.StatusNoContent, deleted.Code, deleted.Body.String())
}

// A branch starts with everything its parent has: the order of the strings, the inline tags,
// segments split in the editor, hidden files and strings, and who approved a translation.
func TestProjectBranchCreateCopiesStringOrderEditsAndReviews(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}
	ctx := t.Context()

	var fileID, keyID string
	require.NoError(t, scope.Pool.QueryRow(ctx, `
		insert into repository_source_files (
			organization_id, project_id, source_path, branch_name, segment_edits, is_hidden
		) values ($1, $2, 'guide.md', 'main', '[{"kind":"split","key":"intro","parts":["One. ","Two."]}]', true)
		returning id::text`, scope.OrganizationID, scope.ProjectID).Scan(&fileID))
	require.NoError(t, scope.Pool.QueryRow(ctx, `
		insert into project_translation_keys (
			organization_id, project_id, repository_source_file_id, key, branch_name, source_text,
			normalized_source_text, position, inline_tags, is_hidden, hidden_by_sync_at
		) values ($1, $2, $3, 'intro#srx.1', 'main', 'One. ', 'one.', 7, '{"PH_0":"<b>"}', true, now())
		returning id::text`, scope.OrganizationID, scope.ProjectID, fileID).Scan(&keyID))
	_, err := scope.Pool.Exec(ctx, `
		insert into project_translations (
			organization_id, project_id, translation_key_id, target_locale, text, status, reviewed_by_user_id, reviewed_at
		) values ($1, $2, $3, 'fr', 'Un. ', 'approved', $4, now())`,
		scope.OrganizationID, scope.ProjectID, keyID, scope.UserID)
	require.NoError(t, err)

	created := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects/"+scope.ProjectID+"/branches"), map[string]any{
		"name": "feature",
	})
	require.Equal(t, http.StatusCreated, created.Code, created.Body.String())

	contentOn := func(branch string) string {
		var content string
		require.NoError(t, scope.Pool.QueryRow(ctx, `
			select jsonb_build_object(
				'segmentEdits', f.segment_edits, 'fileHidden', f.is_hidden, 'position', k.position,
				'inlineTags', k.inline_tags, 'hidden', k.is_hidden, 'hiddenBySyncAt', k.hidden_by_sync_at,
				'status', t.status, 'reviewer', t.reviewed_by_user_id, 'reviewedAt', t.reviewed_at
			)::text
			from repository_source_files f
			join project_translation_keys k on k.repository_source_file_id = f.id
			join project_translations t on t.translation_key_id = k.id
			where f.project_id = $1 and f.branch_name = $2`, scope.ProjectID, branch).Scan(&content))
		return content
	}
	main := contentOn("main")
	require.Contains(t, main, scope.UserID)
	require.JSONEq(t, main, contentOn("feature"))
}

func TestProjectFileBranchesHidesInaccessibleProject(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "member", WithProject: true})
	otherTeam := scope.MustTeam(t, "other-team", "Other team", "")
	_, err := scope.Pool.Exec(t.Context(), `update projects set team_id=$1 where id=$2`, otherTeam, scope.ProjectID)
	require.NoError(t, err)
	scope.MustTeam(t, "my-team", "My team", "member")
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("member")}

	rec := projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+"/files/branches"))
	require.Equal(t, http.StatusNotFound, rec.Code, rec.Body.String())
}

// A merge carries over only what changed on the branch: main's newer translation and approval
// stay, the branch's own change lands with a revision, and the branch's history moves to main.
func TestProjectBranchMergeKeepsNewerMainTranslations(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}
	ctx := t.Context()

	_, err := scope.Pool.Exec(ctx, `
		insert into repository_source_files (organization_id, project_id, source_path, branch_name)
		values ($1, $2, 'lang/en.json', 'main')`, scope.OrganizationID, scope.ProjectID)
	require.NoError(t, err)
	var fileID string
	require.NoError(t, scope.Pool.QueryRow(ctx, `
		select id::text from repository_source_files where project_id = $1 and branch_name = 'main'`,
		scope.ProjectID).Scan(&fileID))
	for _, key := range []string{"greeting", "farewell", "removed"} {
		var keyID string
		require.NoError(t, scope.Pool.QueryRow(ctx, `
			insert into project_translation_keys (
				organization_id, project_id, repository_source_file_id, key, branch_name, source_text, normalized_source_text
			) values ($1, $2, $3, $4, 'main', $4, $4) returning id::text`,
			scope.OrganizationID, scope.ProjectID, fileID, key).Scan(&keyID))
		_, err = scope.Pool.Exec(ctx, `
			insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text, status)
			values ($1, $2, $3, 'fr', $4, 'needs_review')`,
			scope.OrganizationID, scope.ProjectID, keyID, key+" fr")
		require.NoError(t, err)
	}
	created := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects/"+scope.ProjectID+"/branches"), map[string]any{
		"name": "feature", "baseBranchName": "main",
	})
	require.Equal(t, http.StatusCreated, created.Code, created.Body.String())

	translationOn := func(branch, key string) (string, string, string) {
		var id, text, status string
		require.NoError(t, scope.Pool.QueryRow(ctx, `
			select t.id::text, t.text, t.status::text from project_translations t
			join project_translation_keys k on k.id = t.translation_key_id
			where k.project_id = $1 and k.branch_name = $2 and k.key = $3 and t.target_locale = 'fr'`,
			scope.ProjectID, branch, key).Scan(&id, &text, &status))
		return id, text, status
	}
	// Main approves greeting after the branch point; the branch edits farewell and drops removed.
	mainGreeting, _, _ := translationOn("main", "greeting")
	_, err = scope.Pool.Exec(ctx, `update project_translations set status = 'approved', reviewed_at = now() where id = $1`, mainGreeting)
	require.NoError(t, err)
	branchFarewell, _, _ := translationOn("feature", "farewell")
	_, err = scope.Pool.Exec(ctx, `update project_translations set text = 'Au revoir', status = 'draft' where id = $1`, branchFarewell)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(ctx, `
		insert into project_translation_revisions (
			organization_id, project_id, translation_id, translation_key_id, target_locale, text, status, provenance, actor_kind
		) select organization_id, project_id, id, translation_key_id, target_locale, text, status, provenance, 'user'
		from project_translations where id = $1`, branchFarewell)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(ctx, `
		delete from project_translation_keys where project_id = $1 and branch_name = 'feature' and key = 'removed'`, scope.ProjectID)
	require.NoError(t, err)

	preview := projectMutationRequest(api, scope, http.MethodGet, scope.OrgPath("/projects/"+scope.ProjectID+"/branches/feature/merge"), nil)
	require.Equal(t, http.StatusOK, preview.Code, preview.Body.String())
	require.Contains(t, preview.Body.String(), `"kind":"removed"`)
	require.NotContains(t, preview.Body.String(), `"key":"greeting"`, "main's approval is main's change, not the branch's")

	merged := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects/"+scope.ProjectID+"/branches/feature/merge"), map[string]any{
		"strategy": "use_base", "propagateRemovals": true,
	})
	require.Equal(t, http.StatusOK, merged.Code, merged.Body.String())

	_, greetingText, greetingStatus := translationOn("main", "greeting")
	require.Equal(t, "greeting fr", greetingText)
	require.Equal(t, "approved", greetingStatus)
	mainFarewell, farewellText, _ := translationOn("main", "farewell")
	require.Equal(t, "Au revoir", farewellText)

	var revisions int
	require.NoError(t, scope.Pool.QueryRow(ctx, `
		select count(*) from project_translation_revisions where translation_id = $1`, mainFarewell).Scan(&revisions))
	// The baseline, the merge's write, and the branch's own revision moved over.
	require.Equal(t, 3, revisions)

	var hidden bool
	require.NoError(t, scope.Pool.QueryRow(ctx, `
		select is_hidden from project_translation_keys where project_id = $1 and branch_name = 'main' and key = 'removed'`,
		scope.ProjectID).Scan(&hidden))
	require.True(t, hidden)
}

// Both sides reword a string and one side also translates it. The translation was written for that
// side's source text, so it follows the choice made for the source text.
func TestProjectBranchTranslationFollowsItsConflictedSourceText(t *testing.T) {
	testenv.Require(t)

	for _, tc := range []struct {
		name       string
		translated string
		action     string
		strategy   string
		receiver   string
		wantSource string
		wantText   string
	}{
		{"merge keeps the parent", "feature", "merge", "use_base", "main", "Order total", "Total général"},
		{"merge keeps the branch", "feature", "merge", "use_branch", "main", "Amount due", "Montant dû"},
		{"sync keeps the branch", "main", "sync", "use_base", "feature", "Amount due", "Total général"},
		{"sync takes the parent", "main", "sync", "use_branch", "feature", "Order total", "Montant dû"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
			api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}
			ctx := t.Context()
			branchesPath := scope.OrgPath("/projects/" + scope.ProjectID + "/branches")

			var keyID string
			require.NoError(t, scope.Pool.QueryRow(ctx, `
				insert into project_translation_keys (
					organization_id, project_id, key, branch_name, source_text, normalized_source_text
				) values ($1, $2, 'total', 'main', 'Grand total', 'grand total') returning id::text`,
				scope.OrganizationID, scope.ProjectID).Scan(&keyID))
			_, err := scope.Pool.Exec(ctx, `
				insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text, status)
				values ($1, $2, $3, 'fr', 'Total général', 'needs_review')`,
				scope.OrganizationID, scope.ProjectID, keyID)
			require.NoError(t, err)
			created := projectMutationRequest(api, scope, http.MethodPost, branchesPath, map[string]any{
				"name": "feature", "baseBranchName": "main",
			})
			require.Equal(t, http.StatusCreated, created.Code, created.Body.String())

			for branch, sourceText := range map[string]string{"main": "Order total", "feature": "Amount due"} {
				_, err = scope.Pool.Exec(ctx, `
					update project_translation_keys set source_text = $3, normalized_source_text = lower($3::text)
					where project_id = $1 and branch_name = $2`, scope.ProjectID, branch, sourceText)
				require.NoError(t, err)
			}
			_, err = scope.Pool.Exec(ctx, `
				update project_translations t set text = 'Montant dû'
				from project_translation_keys k
				where k.id = t.translation_key_id and k.project_id = $1 and k.branch_name = $2`,
				scope.ProjectID, tc.translated)
			require.NoError(t, err)

			done := projectMutationRequest(api, scope, http.MethodPost, branchesPath+"/feature/"+tc.action, map[string]any{
				"strategy": tc.strategy,
			})
			require.Equal(t, http.StatusOK, done.Code, done.Body.String())

			var source, text string
			require.NoError(t, scope.Pool.QueryRow(ctx, `
				select k.source_text, t.text from project_translation_keys k
				join project_translations t on t.translation_key_id = k.id and t.target_locale = 'fr'
				where k.project_id = $1 and k.branch_name = $2`, scope.ProjectID, tc.receiver).Scan(&source, &text))
			require.Equal(t, tc.wantSource, source)
			require.Equal(t, tc.wantText, text)
		})
	}
}

func TestProjectBranchMergeKeepsLockedSegmentsAndSendsApprovedToReview(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}
	ctx := t.Context()

	_, err := scope.Pool.Exec(ctx, `
		update projects set approved_translations_on_source_change = 'needs_review' where id = $1`, scope.ProjectID)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(ctx, `
		insert into repository_source_files (organization_id, project_id, source_path, branch_name)
		values ($1, $2, 'lang/en.json', 'main')`, scope.OrganizationID, scope.ProjectID)
	require.NoError(t, err)
	var fileID, mainKey string
	require.NoError(t, scope.Pool.QueryRow(ctx, `
		select id::text from repository_source_files where project_id = $1 and branch_name = 'main'`,
		scope.ProjectID).Scan(&fileID))
	require.NoError(t, scope.Pool.QueryRow(ctx, `
		insert into project_translation_keys (
			organization_id, project_id, repository_source_file_id, key, branch_name, source_text, normalized_source_text
		) values ($1, $2, $3, 'greeting', 'main', 'Hello', 'hello') returning id::text`,
		scope.OrganizationID, scope.ProjectID, fileID).Scan(&mainKey))
	for _, locale := range []string{"fr", "de", "es"} {
		_, err = scope.Pool.Exec(ctx, `
			insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text, status, reviewed_at)
			values ($1, $2, $3, $4, $5, 'approved', now())`,
			scope.OrganizationID, scope.ProjectID, mainKey, locale, "Hello "+locale)
		require.NoError(t, err)
	}
	created := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects/"+scope.ProjectID+"/branches"), map[string]any{
		"name": "feature", "baseBranchName": "main",
	})
	require.Equal(t, http.StatusCreated, created.Code, created.Body.String())

	// The branch changes the source and both the fr and de translations. On main, fr is locked.
	_, err = scope.Pool.Exec(ctx, `
		update project_translation_keys set source_text = 'Hello there', normalized_source_text = 'hello there'
		where project_id = $1 and branch_name = 'feature'`, scope.ProjectID)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(ctx, `
		update project_translations t set text = t.text || ' (new)', status = 'draft'
		from project_translation_keys k
		where k.id = t.translation_key_id and k.project_id = $1 and k.branch_name = 'feature'
			and t.target_locale in ('fr', 'de')`, scope.ProjectID)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(ctx, `
		insert into project_cat_segment_locks (organization_id, project_id, target_locale, external_string_id)
		values ($1, $2, 'fr', $3)`, scope.OrganizationID, scope.ProjectID, mainKey)
	require.NoError(t, err)

	merged := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects/"+scope.ProjectID+"/branches/feature/merge"), map[string]any{
		"strategy": "use_branch",
	})
	require.Equal(t, http.StatusOK, merged.Code, merged.Body.String())

	translation := func(locale string) (string, string, bool) {
		var text, status string
		var outdated bool
		require.NoError(t, scope.Pool.QueryRow(ctx, `
			select text, status::text, source_outdated from project_translations
			where translation_key_id = $1 and target_locale = $2`, mainKey, locale).Scan(&text, &status, &outdated))
		return text, status, outdated
	}
	var source string
	require.NoError(t, scope.Pool.QueryRow(ctx, `
		select source_text from project_translation_keys where id = $1`, mainKey).Scan(&source))
	require.Equal(t, "Hello there", source)

	frText, frStatus, frOutdated := translation("fr")
	require.Equal(t, "Hello fr", frText, "a locked segment keeps main's translation")
	require.Equal(t, "approved", frStatus, "a locked segment stays approved")
	require.True(t, frOutdated)

	deText, deStatus, _ := translation("de")
	require.Equal(t, "Hello de (new)", deText, "the branch's translation is carried over")
	require.Equal(t, "draft", deStatus)

	esText, esStatus, esOutdated := translation("es")
	require.Equal(t, "Hello es", esText)
	require.Equal(t, "needs_review", esStatus, "an approved translation goes to review after a source change")
	require.True(t, esOutdated)
	var esRevisions int
	require.NoError(t, scope.Pool.QueryRow(ctx, `
		select count(*) from project_translation_revisions r
		join project_translations t on t.id = r.translation_id
		where t.translation_key_id = $1 and t.target_locale = 'es'`, mainKey).Scan(&esRevisions))
	require.Equal(t, 2, esRevisions, "a baseline and the move to review")
}

// Strings and files a merge or sync adds keep their place in the file and what ingest and the
// editor recorded for them, and a reworded string takes the inline tags of its new text.
func TestProjectBranchMergeAndSyncKeepStringOrderAndTags(t *testing.T) {
	testenv.Require(t)
	for _, tc := range []struct{ action, from, to string }{
		{"merge", "feature", "main"},
		{"sync", "main", "feature"},
	} {
		t.Run(tc.action, func(t *testing.T) {
			scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
			api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}
			ctx := t.Context()
			branches := scope.OrgPath("/projects/" + scope.ProjectID + "/branches")
			addFile := func(branch, path, edits string, hidden bool) {
				_, err := scope.Pool.Exec(ctx, `
					insert into repository_source_files (
						organization_id, project_id, source_path, branch_name, segment_edits, is_hidden
					) values ($1, $2, $3, $4, $5::jsonb, $6)`,
					scope.OrganizationID, scope.ProjectID, path, branch, edits, hidden)
				require.NoError(t, err)
			}
			addKey := func(branch, path, key string, position int) {
				_, err := scope.Pool.Exec(ctx, `
					insert into project_translation_keys (
						organization_id, project_id, repository_source_file_id, key, branch_name, source_text,
						normalized_source_text, imported_source_text, position, inline_tags, design_url, metadata
					)
					select $1, $2, id, $5, $4, $5, $5, $5, $6, '{"PH_0":"<b>"}', 'https://example.test/design', '{"note":"kept"}'
					from repository_source_files
					where project_id = $2 and source_path = $3 and branch_name = $4`,
					scope.OrganizationID, scope.ProjectID, path, branch, key, position)
				require.NoError(t, err)
			}
			addFile("main", "guide.md", "[]", false)
			addKey("main", "guide.md", "zebra", 1)
			addKey("main", "guide.md", "apple", 2)
			created := projectMutationRequest(api, scope, http.MethodPost, branches, map[string]any{"name": "feature"})
			require.Equal(t, http.StatusCreated, created.Code, created.Body.String())

			// One side adds a string between the two, rewords the last, and adds a file.
			_, err := scope.Pool.Exec(ctx, `
				update project_translation_keys
				set position = 3, source_text = 'pear', normalized_source_text = 'pear', inline_tags = '{"PH_0":"<i>"}'
				where project_id = $1 and branch_name = $2 and key = 'apple'`, scope.ProjectID, tc.from)
			require.NoError(t, err)
			addKey(tc.from, "guide.md", "middle", 2)
			const edits = `[{"kind":"split","key":"intro","parts":["One. ","Two."]}]`
			addFile(tc.from, "new.md", edits, true)
			addKey(tc.from, "new.md", "intro#srx.2", 2)
			addKey(tc.from, "new.md", "intro#srx.1", 1)

			applied := projectMutationRequest(api, scope, http.MethodPost, branches+"/feature/"+tc.action, map[string]any{"strategy": "use_base"})
			require.Equal(t, http.StatusOK, applied.Code, applied.Body.String())

			var got string
			require.NoError(t, scope.Pool.QueryRow(ctx, `
				select string_agg(
					concat_ws('|', f.source_path, k.position, k.key, k.source_text, k.imported_source_text,
						k.inline_tags->>'PH_0', k.design_url, k.metadata->>'note'),
					E'\n' order by f.source_path, k.position)
				from project_translation_keys k
				join repository_source_files f on f.id = k.repository_source_file_id
				where f.project_id = $1 and f.branch_name = $2`, scope.ProjectID, tc.to).Scan(&got))
			require.Equal(t, strings.Join([]string{
				"guide.md|1|zebra|zebra|zebra|<b>|https://example.test/design|kept",
				"guide.md|2|middle|middle|middle|<b>|https://example.test/design|kept",
				"guide.md|3|apple|pear|apple|<i>|https://example.test/design|kept",
				"new.md|1|intro#srx.1|intro#srx.1|intro#srx.1|<b>|https://example.test/design|kept",
				"new.md|2|intro#srx.2|intro#srx.2|intro#srx.2|<b>|https://example.test/design|kept",
			}, "\n"), got)

			var newFileEdits string
			var newFileHidden bool
			require.NoError(t, scope.Pool.QueryRow(ctx, `
				select segment_edits::text, is_hidden from repository_source_files
				where project_id = $1 and branch_name = $2 and source_path = 'new.md'`,
				scope.ProjectID, tc.to).Scan(&newFileEdits, &newFileHidden))
			require.JSONEq(t, edits, newFileEdits)
			require.True(t, newFileHidden)
		})
	}
}
