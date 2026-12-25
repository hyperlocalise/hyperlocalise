package main

import (
	"context"
	"encoding/json"
	"net/http"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/authz"
	"github.com/stretchr/testify/require"
)

type fakeProjectLookupStore struct {
	lookupErr         error
	lookupProjectID   string
	lookupFileID      string
	sourceFileFilters sourceFileFilters
	sourceFiles       []projectSourceFile
	contentSyncs      []projectContentSync
	movedSourcePath   string
}

func (s *fakeProjectLookupStore) moveSourceFile(_ context.Context, _ principal, projectID, fileID, sourcePath string) (projectSourceFile, error) {
	s.lookupProjectID, s.lookupFileID, s.movedSourcePath = projectID, fileID, sourcePath
	return projectSourceFile{ID: fileID, Path: sourcePath, PlaceholderPatterns: []string{}}, s.lookupErr
}

func (s *fakeProjectLookupStore) listSourceFiles(_ context.Context, _ principal, projectID string, filters sourceFileFilters) ([]projectSourceFile, int, error) {
	s.lookupProjectID, s.sourceFileFilters = projectID, filters
	return s.sourceFiles, len(s.sourceFiles), s.lookupErr
}

func (s *fakeProjectLookupStore) getSourceFile(_ context.Context, _ principal, projectID, fileID string) (projectSourceFile, error) {
	s.lookupProjectID, s.lookupFileID = projectID, fileID
	return projectSourceFile{ID: fileID, Path: "en.json", PlaceholderPatterns: []string{}}, s.lookupErr
}

func (s *fakeProjectLookupStore) listProjectContentSyncs(_ context.Context, _ principal, projectID string) ([]projectContentSync, error) {
	s.lookupProjectID = projectID
	return s.contentSyncs, s.lookupErr
}

func TestProjectLookupRoutes(t *testing.T) {
	readScopes := authz.EffectivePermissions([]string{"files:read"}, "member")

	t.Run("lists source files with filters", func(t *testing.T) {
		store := &fakeResourceStore{}
		store.sourceFiles = []projectSourceFile{{ID: "file-1", Path: "locales/en.json", Branch: "main", MessageFormat: "icu", PlaceholderPatterns: []string{}}}
		w := sendResource(t, resourcePrincipal(readScopes...), store, http.MethodGet,
			"/v1/projects/project-1/source-files?path=locales/en.json&branch=main&limit=10", "")
		require.Equal(t, http.StatusOK, w.Code, w.Body.String())
		require.Equal(t, "project-1", store.lookupProjectID)
		require.Equal(t, sourceFileFilters{Path: "locales/en.json", Branch: "main", Limit: 10}, store.sourceFileFilters)
		require.Contains(t, w.Body.String(), `"sourceFiles":[{"id":"file-1","path":"locales/en.json","branch":"main","messageFormat":"icu"`)
		require.Contains(t, w.Body.String(), `"pagination":{"offset":0,"limit":10,"total":1}`)
	})

	t.Run("reads one source file", func(t *testing.T) {
		store := &fakeResourceStore{}
		w := sendResource(t, resourcePrincipal(readScopes...), store, http.MethodGet, "/v1/projects/project-1/source-files/file-1", "")
		require.Equal(t, http.StatusOK, w.Code, w.Body.String())
		require.Equal(t, "file-1", store.lookupFileID)
		require.Contains(t, w.Body.String(), `"sourceFile":{"id":"file-1"`)
	})

	t.Run("missing source file", func(t *testing.T) {
		store := &fakeResourceStore{}
		store.lookupErr = errProjectSourceFileNotFound
		w := sendResource(t, resourcePrincipal(readScopes...), store, http.MethodGet, "/v1/projects/project-1/source-files/file-1", "")
		require.Equal(t, http.StatusNotFound, w.Code)
		require.Contains(t, w.Body.String(), `"error":"source_file_not_found"`)
	})

	t.Run("reads the content sync", func(t *testing.T) {
		store := &fakeResourceStore{}
		provider := "gitlab"
		store.contentSyncs = []projectContentSync{{
			Sync: &contentSyncSettings{ID: "sync-1", Provider: &provider, Config: json.RawMessage(`{"provider":"gitlab"}`), Schedule: "daily"},
			Runs: []contentSyncRun{},
		}}
		w := sendResource(t, resourcePrincipal(readScopes...), store, http.MethodGet, "/v1/projects/project-1/content-sync", "")
		require.Equal(t, http.StatusOK, w.Code, w.Body.String())
		require.Contains(t, w.Body.String(), `"contentSync":{"sync":{"id":"sync-1","provider":"gitlab","config":{"provider":"gitlab"},"schedule":"daily"`)
		require.Contains(t, w.Body.String(), `"contentSyncs":[{"sync":{"id":"sync-1"`)
	})

	t.Run("missing project", func(t *testing.T) {
		store := &fakeResourceStore{}
		store.lookupErr = errProjectNotFound
		for _, target := range []string{"/v1/projects/p/source-files", "/v1/projects/p/content-sync"} {
			w := sendResource(t, resourcePrincipal(readScopes...), store, http.MethodGet, target, "")
			require.Equal(t, http.StatusNotFound, w.Code, target)
			require.Contains(t, w.Body.String(), `"error":"project_not_found"`)
		}
	})

	t.Run("requires read scopes", func(t *testing.T) {
		for _, target := range []string{"/v1/projects/p/source-files", "/v1/projects/p/source-files/f", "/v1/projects/p/content-sync"} {
			w := sendResource(t, resourcePrincipal(jobReadScopes...), &fakeResourceStore{}, http.MethodGet, target, "")
			require.Equal(t, http.StatusForbidden, w.Code, target)
		}
	})

	writeScopes := authz.EffectivePermissions([]string{"files:read", "files:write"}, "developer")

	t.Run("moves a source file", func(t *testing.T) {
		store := &fakeResourceStore{}
		w := sendResource(t, resourcePrincipal(writeScopes...), store, http.MethodPatch,
			"/v1/projects/project-1/source-files/file-1", `{"sourcePath":" i18n/en.json "}`)
		require.Equal(t, http.StatusOK, w.Code, w.Body.String())
		require.Equal(t, "file-1", store.lookupFileID)
		require.Equal(t, "i18n/en.json", store.movedSourcePath)
		require.Contains(t, w.Body.String(), `"sourceFile":{"id":"file-1","path":"i18n/en.json"`)
	})

	t.Run("refuses a bad move", func(t *testing.T) {
		for body, code := range map[string]string{
			`{"sourcePath":""}`:             "invalid_source_path",
			`{"sourcePath":"notes.xyz"}`:    "unsupported_file",
			`{"sourcePath":"a.json","x":1}`: "invalid_body",
		} {
			w := sendResource(t, resourcePrincipal(writeScopes...), &fakeResourceStore{}, http.MethodPatch,
				"/v1/projects/p/source-files/f", body)
			require.Equal(t, http.StatusBadRequest, w.Code, body)
			require.Contains(t, w.Body.String(), code, body)
		}
		for err, status := range map[error]int{
			errSourcePathTaken:           http.StatusConflict,
			errSourcePathFormatMismatch:  http.StatusBadRequest,
			errSourceFileConnectorSynced: http.StatusConflict,
			errProjectSourceFileNotFound: http.StatusNotFound,
		} {
			store := &fakeResourceStore{}
			store.lookupErr = err
			w := sendResource(t, resourcePrincipal(writeScopes...), store, http.MethodPatch,
				"/v1/projects/p/source-files/f", `{"sourcePath":"a.json"}`)
			require.Equal(t, status, w.Code, err.Error())
		}
	})

	t.Run("moving needs files:write", func(t *testing.T) {
		w := sendResource(t, resourcePrincipal(readScopes...), &fakeResourceStore{}, http.MethodPatch,
			"/v1/projects/p/source-files/f", `{"sourcePath":"a.json"}`)
		require.Equal(t, http.StatusForbidden, w.Code)
	})

	t.Run("moving needs a role that may change projects", func(t *testing.T) {
		for _, role := range []string{"translator", "reviewer"} {
			store := &fakeResourceStore{}
			scopes := authz.EffectivePermissions([]string{"files:read", "files:write"}, role)
			w := sendResource(t, resourcePrincipal(scopes...), store, http.MethodPatch,
				"/v1/projects/p/source-files/f", `{"sourcePath":"a.json"}`)
			require.Equal(t, http.StatusForbidden, w.Code, role)
			require.Contains(t, w.Body.String(), "projects:write", role)
			require.Empty(t, store.movedSourcePath, role)
		}
	})

	t.Run("rejects invalid filters", func(t *testing.T) {
		long := make([]byte, 1025)
		for i := range long {
			long[i] = 'a'
		}
		w := sendResource(t, resourcePrincipal(readScopes...), &fakeResourceStore{}, http.MethodGet, "/v1/projects/p/source-files?path="+string(long), "")
		require.Equal(t, http.StatusBadRequest, w.Code)
	})
}

func TestProjectLookupsDatabase(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()

	t.Run("source files carry their import settings", func(t *testing.T) {
		fileID := f.sourceFile(t, "locales/en.json")
		f.sourceFile(t, "docs/en.html")
		f.exec(t, `UPDATE repository_source_files SET message_format = 'icu', placeholder_patterns = '["%\\d+"]'::jsonb,
			import_settings = '{"json":{"keyPathFilter":"ui.*"}}'::jsonb WHERE id = $1`, fileID)

		items, total, err := f.store.listSourceFiles(ctx, f.actor, f.project, sourceFileFilters{Limit: 10})
		require.NoError(t, err)
		require.Equal(t, 2, total)
		require.Equal(t, "docs/en.html", items[0].Path)
		require.Equal(t, []string{}, items[0].PlaceholderPatterns)
		require.Equal(t, "auto", items[0].MessageFormat)

		items, total, err = f.store.listSourceFiles(ctx, f.actor, f.project, sourceFileFilters{Path: "locales/en.json", Branch: "main", Limit: 10})
		require.NoError(t, err)
		require.Equal(t, 1, total)
		require.Equal(t, fileID, items[0].ID)
		require.Equal(t, "icu", items[0].MessageFormat)
		require.Equal(t, []string{`%\d+`}, items[0].PlaceholderPatterns)
		require.JSONEq(t, `{"json":{"keyPathFilter":"ui.*"}}`, string(items[0].ImportSettings))
		require.JSONEq(t, `{"enabled":false,"template":"default"}`, string(items[0].Segmentation))

		item, err := f.store.getSourceFile(ctx, f.actor, f.project, fileID)
		require.NoError(t, err)
		require.Equal(t, "locales/en.json", item.Path)

		_, err = f.store.getSourceFile(ctx, f.actor, f.project, uuid.NewString())
		require.ErrorIs(t, err, errProjectSourceFileNotFound)
		_, err = f.store.getSourceFile(ctx, f.actor, f.project, "not-a-uuid")
		require.ErrorIs(t, err, errProjectSourceFileNotFound)

		outsider := principal{UserID: uuid.NewString(), OrganizationID: f.actor.OrganizationID}
		_, _, err = f.store.listSourceFiles(ctx, outsider, f.project, sourceFileFilters{Limit: 10})
		require.ErrorIs(t, err, errProjectNotFound)
	})

	t.Run("moving a source file keeps its strings and translations", func(t *testing.T) {
		fileID := f.sourceFile(t, "locales/move-me.json")
		item := f.createString(t, "locales/move-me.json", "greeting", "Hello", nil)
		f.insertTranslation(t, item.ID, "fr", "Bonjour", "approved")
		f.sourceFile(t, "locales/taken.json")
		storedID, jobID := "file_"+uuid.NewString(), "job_"+uuid.NewString()
		f.exec(t, `INSERT INTO stored_files (id, organization_id, project_id, role, source_kind, storage_provider,
				storage_key, storage_url, filename, content_type, byte_size, sha256, metadata)
			VALUES ($1, $2, $3, 'source', 'repository_file', 'test', $1, $1, 'move-me.json', 'application/json', 2, 'x',
				'{"sourcePath":"locales/move-me.json"}')`, storedID, f.actor.OrganizationID, f.project)
		f.exec(t, `INSERT INTO repository_source_file_versions (organization_id, project_id, repository_source_file_id, source_path, stored_file_id)
			VALUES ($1, $2, $3, 'locales/move-me.json', $4)`, f.actor.OrganizationID, f.project, fileID, storedID)
		f.exec(t, `INSERT INTO jobs (id, organization_id, project_id, kind, status, input_payload)
			VALUES ($1, $2, $3, 'proofread', 'waiting_for_review',
				'{"metadata":{"title":"Check it","sourcePath":"locales/move-me.json","sourceFilename":"move-me.json"}}')`,
			jobID, f.actor.OrganizationID, f.project)
		f.exec(t, `INSERT INTO translation_job_details (job_id, type, source_file_version_id)
			SELECT $1, 'file', id FROM repository_source_file_versions WHERE stored_file_id = $2`, jobID, storedID)

		moved, err := f.store.moveSourceFile(ctx, f.actor, f.project, fileID, "./i18n//moved.json")
		require.NoError(t, err)
		require.Equal(t, fileID, moved.ID)
		require.Equal(t, "i18n/moved.json", moved.Path)

		// The file's jobs, and the stored file that new jobs read, name it by its new path.
		var jobFile, storedFile string
		require.NoError(t, f.pool.QueryRow(ctx, `SELECT j.input_payload->>'metadata', f.metadata->>'sourcePath'
			FROM jobs j, stored_files f WHERE j.id = $1 AND f.id = $2`, jobID, storedID).Scan(&jobFile, &storedFile))
		require.Equal(t, "i18n/moved.json", storedFile)
		require.JSONEq(t, `{"title":"Check it","sourcePath":"i18n/moved.json","sourceFilename":"moved.json"}`, jobFile)

		var keyFileID, text string
		require.NoError(t, f.pool.QueryRow(ctx, `SELECT k.repository_source_file_id::text, t.text
			FROM project_translation_keys k JOIN project_translations t ON t.translation_key_id = k.id
			WHERE k.id = $1 AND t.target_locale = 'fr'`, item.ID).Scan(&keyFileID, &text))
		require.Equal(t, fileID, keyFileID)
		require.Equal(t, "Bonjour", text)

		_, err = f.store.moveSourceFile(ctx, f.actor, f.project, fileID, "locales/taken.json")
		require.ErrorIs(t, err, errSourcePathTaken)
		_, err = f.store.moveSourceFile(ctx, f.actor, f.project, fileID, "i18n/move-me.yaml")
		require.ErrorIs(t, err, errSourcePathFormatMismatch)
		_, err = f.store.moveSourceFile(ctx, f.actor, f.project, uuid.NewString(), "a.json")
		require.ErrorIs(t, err, errProjectSourceFileNotFound)
		_, err = f.store.moveSourceFile(ctx, f.actor, f.project, "not-a-uuid", "a.json")
		require.ErrorIs(t, err, errProjectSourceFileNotFound)
		_, err = f.store.getSourceFile(ctx, f.actor, f.project, "not-a-uuid")
		require.ErrorIs(t, err, errProjectSourceFileNotFound)
	})

	t.Run("a file a content sync maps cannot move", func(t *testing.T) {
		fileID := f.sourceFile(t, "gdrive/synced.json")
		var automationID string
		require.NoError(t, f.pool.QueryRow(ctx, `INSERT INTO workspace_automations
			(organization_id, project_id, kind, name, instructions)
			VALUES ($1, $2, 'content_sync', 'Drive sync', '') RETURNING id::text`,
			f.actor.OrganizationID, f.project).Scan(&automationID))
		f.exec(t, `INSERT INTO google_drive_file_sync_states (organization_id, automation_id, project_id,
			folder_id, drive_file_id, mime_type, ingest_format, source_path, source_content_hash)
			VALUES ($1, $2, $3, 'folder', 'drive-file', 'application/json', 'json', 'gdrive/synced.json', 'hash')`,
			f.actor.OrganizationID, automationID, f.project)

		_, err := f.store.moveSourceFile(ctx, f.actor, f.project, fileID, "docs/synced.json")
		require.ErrorIs(t, err, errSourceFileConnectorSynced)
		item, err := f.store.getSourceFile(ctx, f.actor, f.project, fileID)
		require.NoError(t, err)
		require.Equal(t, "gdrive/synced.json", item.Path)

		fileID = f.sourceFile(t, "webflow/site/posts/harbour.json")
		f.exec(t, `INSERT INTO webflow_item_sync_states (organization_id, automation_id, site_id, collection_id, item_id, slug, source_hash)
			VALUES ($1, $2, 'site', 'posts', 'item', 'harbour', 'hash')`, f.actor.OrganizationID, automationID)
		_, err = f.store.moveSourceFile(ctx, f.actor, f.project, fileID, "docs/harbour.json")
		require.ErrorIs(t, err, errSourceFileConnectorSynced)
	})

	t.Run("source files without their own patterns use the project's", func(t *testing.T) {
		fileID := f.sourceFile(t, "locales/project-patterns.json")
		f.exec(t, `UPDATE projects SET placeholder_patterns = '["⟦[A-Z]+\\d+⟧"]'::jsonb WHERE id = $1`, f.project)

		item, err := f.store.getSourceFile(ctx, f.actor, f.project, fileID)
		require.NoError(t, err)
		require.Equal(t, []string{`⟦[A-Z]+\d+⟧`}, item.PlaceholderPatterns)

		f.exec(t, `UPDATE repository_source_files SET placeholder_patterns = '[]'::jsonb WHERE id = $1`, fileID)
		item, err = f.store.getSourceFile(ctx, f.actor, f.project, fileID)
		require.NoError(t, err)
		require.Equal(t, []string{}, item.PlaceholderPatterns)
		f.exec(t, `UPDATE projects SET placeholder_patterns = '[]'::jsonb WHERE id = $1`, f.project)
	})

	t.Run("content sync and its latest runs", func(t *testing.T) {
		syncs, err := f.store.listProjectContentSyncs(ctx, f.actor, f.project)
		require.NoError(t, err)
		require.Equal(t, []projectContentSync{}, syncs)

		var syncID string
		require.NoError(t, f.pool.QueryRow(ctx, `INSERT INTO project_content_syncs (organization_id, project_id, sync_config, schedule)
			VALUES ($1, $2, '{"provider":"gitlab","connectionId":"c1","resourceKey":"group/app","projectFolder":"locales"}'::jsonb, 'daily')
			RETURNING id`, f.actor.OrganizationID, f.project).Scan(&syncID))
		f.exec(t, `INSERT INTO project_content_sync_runs (sync_id, organization_id, project_id, trigger, status, summary, completed_at, created_at)
			VALUES ($1, $2, $3, 'scheduled', 'succeeded', '{"pushed":{"pullRequestUrl":"https://gitlab.example.com/mr/1"}}'::jsonb, now(), now() - interval '1 hour')`,
			syncID, f.actor.OrganizationID, f.project)
		f.exec(t, `INSERT INTO project_content_sync_runs (sync_id, organization_id, project_id, trigger, status, summary, error_code, error_message)
			VALUES ($1, $2, $3, 'manual', 'failed', '{"provider":"github"}'::jsonb, 'push_failed', 'GitLab refused the push')`,
			syncID, f.actor.OrganizationID, f.project)

		var busyID string
		require.NoError(t, f.pool.QueryRow(ctx, `INSERT INTO project_content_syncs (organization_id, project_id, sync_config, created_at)
			VALUES ($1, $2, '{"provider":"notion","projectFolder":"notion"}'::jsonb, now() + interval '30 seconds')
			RETURNING id`, f.actor.OrganizationID, f.project).Scan(&busyID))
		f.exec(t, `INSERT INTO project_content_sync_runs (sync_id, organization_id, project_id, trigger, status, error_code, created_at)
			SELECT $1, $2, $3, 'scheduled', 'failed', 'run_' || n, now() - n * interval '1 minute' FROM generate_series(1, 12) n`,
			busyID, f.actor.OrganizationID, f.project)
		f.exec(t, `INSERT INTO project_content_syncs (organization_id, project_id, sync_config, created_at)
			VALUES ($1, $2, '{"provider":"github","projectFolder":"ios"}'::jsonb, now() + interval '1 minute')`,
			f.actor.OrganizationID, f.project)

		syncs, err = f.store.listProjectContentSyncs(ctx, f.actor, f.project)
		require.NoError(t, err)
		require.Len(t, syncs, 3)
		require.Equal(t, "github", *syncs[2].Sync.Provider)
		require.Equal(t, []contentSyncRun{}, syncs[2].Runs)
		require.Len(t, syncs[1].Runs, contentSyncRunLimit)
		require.Equal(t, "run_1", *syncs[1].Runs[0].ErrorCode)
		require.Equal(t, "run_10", *syncs[1].Runs[9].ErrorCode)
		require.Equal(t, "notion", *syncs[1].Runs[0].Provider)
		sync := syncs[0]
		require.NotNil(t, sync.Sync)
		require.Equal(t, syncID, sync.Sync.ID)
		require.Equal(t, "gitlab", *sync.Sync.Provider)
		require.Equal(t, "daily", sync.Sync.Schedule)
		require.Len(t, sync.Runs, 2)
		require.Equal(t, "failed", sync.Runs[0].Status)
		require.Equal(t, "github", *sync.Runs[0].Provider)
		require.Equal(t, "push_failed", *sync.Runs[0].ErrorCode)
		require.Nil(t, sync.Runs[0].PullRequestURL)
		require.Equal(t, "gitlab", *sync.Runs[1].Provider)
		require.Equal(t, "https://gitlab.example.com/mr/1", *sync.Runs[1].PullRequestURL)
	})
}
