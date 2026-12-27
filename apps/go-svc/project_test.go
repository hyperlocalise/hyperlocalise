package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func projectTestAPI(t *testing.T) (*projectAPI, *testenv.Scope) {
	t.Helper()
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	return &projectAPI{
		pool:       scope.Pool,
		membership: scope.Membership("admin"),
	}, scope
}

func projectRequest(api *projectAPI, scope *testenv.Scope, path string) *httptest.ResponseRecorder {
	mux := http.NewServeMux()
	api.register(mux, stubSessionVerifier{claims: AuthClaims{UserID: scope.WorkOSUserID}})
	req := httptest.NewRequest(http.MethodGet, path, nil)
	req.AddCookie(&http.Cookie{Name: workOSSessionCookieName, Value: "session"})
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	return rec
}

func TestProjectRoutes(t *testing.T) {
	t.Run("lists accessible native projects with open job counts", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		_, err := scope.Pool.Exec(t.Context(), `
            insert into jobs (id, organization_id, project_id, kind, status, input_payload)
            values ($1, $2, $3, 'translation', 'queued', '{}'::jsonb),
                   ($4, $2, $3, 'translation', 'running', '{}'::jsonb)`,
			"job_"+scope.ProjectID+"_1", scope.OrganizationID, scope.ProjectID,
			"job_"+scope.ProjectID+"_2")
		require.NoError(t, err)
		rec := projectRequest(api, scope, scope.OrgPath("/projects"))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			Projects []struct {
				ID           string `json:"id"`
				Name         string `json:"name"`
				OpenJobCount int    `json:"openJobCount"`
			} `json:"projects"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		require.Len(t, body.Projects, 1)
		require.Equal(t, scope.ProjectID, body.Projects[0].ID)
		require.Equal(t, "Project", body.Projects[0].Name)
		require.Equal(t, 2, body.Projects[0].OpenJobCount)
	})

	t.Run("returns a dedicated open job count", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		for i := 1; i <= 3; i++ {
			_, err := scope.Pool.Exec(t.Context(), `
                insert into jobs (id, organization_id, project_id, kind, status, input_payload)
                values ($1, $2, $3, 'translation', 'queued', '{}'::jsonb)`,
				"job_"+scope.ProjectID+"_"+string(rune('0'+i)), scope.OrganizationID, scope.ProjectID)
			require.NoError(t, err)
		}
		rec := projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+"/open-job-count"))
		require.Equal(t, http.StatusOK, rec.Code)
		require.JSONEq(t, `{"openJobCount":3}`, rec.Body.String())
	})

	t.Run("returns content editor behavior and capability", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		_, err := scope.Pool.Exec(t.Context(), `
            update projects set automatically_group_identical_strings=true, cat_grouping_revision=4 where id=$1`,
			scope.ProjectID)
		require.NoError(t, err)
		rec := projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+"/content-editor-behavior"))
		require.Equal(t, http.StatusOK, rec.Code)
		require.JSONEq(t, `{"contentEditorBehavior":{"canReviewSource":false,"sourceReviewRequired":false,"aiDisabled":false,"aiDisabledBy":null,"automaticallyGroupIdenticalStrings":true,"groupingRevision":4,"approvedTranslationsOnSourceChange":"needs_review","deliveryRequirement":"any","livePreviewUrls":[],"sourceTextEditable":false,"canManage":true,"canEditSourceText":false,"canEditKeyDetails":true,"canFindReplace":true,"pretranslation":{"memoryThreshold":100,"confirmExactMatches":false,"lockExactMatches":false,"aiFill":true,"strictTerminology":false,"memoryExamples":false}}}`, rec.Body.String())
	})

	t.Run("lists the latest native repository files", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		rec := projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+"/files"))
		require.Equal(t, http.StatusOK, rec.Code)
		require.JSONEq(t, `{"files":[]}`, rec.Body.String())
	})

	t.Run("flags files with an open job on any upload or on some of their strings", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		uploadedAt := time.Now().Add(-time.Hour)
		addFile := func(sourcePath string) (fileID, versionID string) {
			versionID = mustRepositoryFileVersion(t, api, scope.OrganizationID, scope.ProjectID, sourcePath, sourcePath, uploadedAt)
			require.NoError(t, scope.Pool.QueryRow(t.Context(), `
                select repository_source_file_id from repository_source_file_versions where id = $1`, versionID).Scan(&fileID))
			return fileID, versionID
		}
		addJob := func(status string, createdAt time.Time, versionID, keyID any) {
			jobID := "job_" + uuid.NewString()
			_, err := scope.Pool.Exec(t.Context(), `
                insert into jobs (id, organization_id, project_id, kind, status, input_payload, created_at)
                values ($1, $2, $3, 'translation', $4, '{}'::jsonb, $5)`,
				jobID, scope.OrganizationID, scope.ProjectID, status, createdAt)
			require.NoError(t, err)
			jobType := "file"
			if keyID != nil {
				jobType = "keys"
			}
			_, err = scope.Pool.Exec(t.Context(), `
                insert into translation_job_details (job_id, type, source_file_version_id)
                values ($1, $2, $3)`, jobID, jobType, versionID)
			require.NoError(t, err)
			if keyID != nil {
				_, err = scope.Pool.Exec(t.Context(), `
                    insert into translation_job_keys (job_id, translation_key_id) values ($1, $2)`, jobID, keyID)
				require.NoError(t, err)
			}
		}

		addFile("free.json")

		_, finished := addFile("finished.json")
		addJob("succeeded", uploadedAt, finished, nil)

		stringsFile, _ := addFile("strings.json")
		addJob("waiting_for_review", uploadedAt, nil, mustEditorCatKey(t, scope, stringsFile, "a", "A"))

		finishedStringsFile, _ := addFile("strings-finished.json")
		addJob("cancelled", uploadedAt, nil, mustEditorCatKey(t, scope, finishedStringsFile, "b", "B"))

		// The newest job is done, and an older one is still open.
		_, older := addFile("older-job.json")
		addJob("running", uploadedAt, older, nil)
		addJob("succeeded", uploadedAt.Add(time.Minute), older, nil)

		// The open job was made for the upload before the latest one.
		replacedFile, replaced := addFile("older-upload.json")
		addJob("queued", uploadedAt, replaced, nil)
		_, err := scope.Pool.Exec(t.Context(), `
            insert into repository_source_file_versions (repository_source_file_id, organization_id, project_id, source_path, stored_file_id, created_at)
            select $1, organization_id, project_id, source_path, stored_file_id, now()
            from repository_source_file_versions where id = $2`, replacedFile, replaced)
		require.NoError(t, err)

		rec := projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+"/files"))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			Files []struct {
				SourcePath string `json:"sourcePath"`
				InOpenJob  bool   `json:"inOpenJob"`
			} `json:"files"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		inOpenJob := map[string]bool{}
		for _, file := range body.Files {
			inOpenJob[file.SourcePath] = file.InOpenJob
		}
		require.Equal(t, map[string]bool{
			"free.json":             false,
			"finished.json":         false,
			"strings.json":          true,
			"strings-finished.json": false,
			"older-job.json":        true,
			"older-upload.json":     true,
		}, inOpenJob)
	})

	t.Run("flags files whose strings are all hidden", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		mustProjectFile := func(sourcePath string) string {
			storedFileID := uuid.NewString()
			_, err := scope.Pool.Exec(t.Context(), `
                insert into stored_files (
                    id, organization_id, project_id, role, source_kind,
                    storage_provider, storage_key, storage_url, filename, content_type, byte_size, sha256
                ) values ($1, $2, $3, 'source', 'repository_file', 'test', $1, $1, $4, 'application/json', 2, 'deadbeef')`,
				storedFileID, scope.OrganizationID, scope.ProjectID, sourcePath)
			require.NoError(t, err)
			fileID := mustEditorCatSourceFile(t, scope, sourcePath)
			_, err = scope.Pool.Exec(t.Context(), `
                insert into repository_source_file_versions (repository_source_file_id, organization_id, project_id, source_path, stored_file_id)
                values ($1, $2, $3, $4, $5)`,
				fileID, scope.OrganizationID, scope.ProjectID, sourcePath, storedFileID)
			require.NoError(t, err)
			return fileID
		}
		hideKey := func(keyID string) {
			_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set is_hidden=true where id=$1`, keyID)
			require.NoError(t, err)
		}

		hiddenFileID := mustProjectFile("hidden.json")
		hideKey(mustEditorCatKey(t, scope, hiddenFileID, "a", "A"))
		hideKey(mustEditorCatKey(t, scope, hiddenFileID, "b", "B"))
		mustEditorCatKey(t, scope, hiddenFileID, "fence", ":::")
		mixedFileID := mustProjectFile("mixed.json")
		hideKey(mustEditorCatKey(t, scope, mixedFileID, "a", "A"))
		mustEditorCatKey(t, scope, mixedFileID, "b", "B")
		mustProjectFile("empty.json")

		rec := projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+"/files"))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			Files []struct {
				SourcePath string `json:"sourcePath"`
				IsHidden   bool   `json:"isHidden"`
			} `json:"files"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		hiddenByPath := map[string]bool{}
		for _, file := range body.Files {
			hiddenByPath[file.SourcePath] = file.IsHidden
		}
		require.Equal(t, map[string]bool{"empty.json": false, "hidden.json": true, "mixed.json": false}, hiddenByPath)
	})

	t.Run("derives locale readiness from the file's strings, not its jobs", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		_, err := scope.Pool.Exec(t.Context(), `
            update projects set target_locales='["fr-FR","de-DE","ja-JP","it-IT","es-ES","pt-BR"]'::jsonb
            where id=$1`, scope.ProjectID)
		require.NoError(t, err)

		storedFileID := uuid.NewString()
		_, err = scope.Pool.Exec(t.Context(), `
            insert into stored_files (
                id, organization_id, project_id, role, source_kind,
                storage_provider, storage_key, storage_url, filename, content_type, byte_size, sha256
            ) values ($1, $2, $3, 'source', 'repository_file', 'test', $1, $1, 'home.json', 'application/json', 2, 'deadbeef')`,
			storedFileID, scope.OrganizationID, scope.ProjectID)
		require.NoError(t, err)
		fileID := mustEditorCatSourceFile(t, scope, "home.json")
		versionID := uuid.NewString()
		_, err = scope.Pool.Exec(t.Context(), `
            insert into repository_source_file_versions (id, repository_source_file_id, organization_id, project_id, source_path, stored_file_id)
            values ($1, $2, $3, $4, 'home.json', $5)`,
			versionID, fileID, scope.OrganizationID, scope.ProjectID, storedFileID)
		require.NoError(t, err)

		buy := mustEditorCatKey(t, scope, fileID, "cta.buy", "Buy")
		cancel := mustEditorCatKey(t, scope, fileID, "cta.cancel", "Cancel")
		hidden := mustEditorCatKey(t, scope, fileID, "cta.hidden", "Hidden")
		_, err = scope.Pool.Exec(t.Context(), `update project_translation_keys set is_hidden=true where id=$1`, hidden)
		require.NoError(t, err)
		// A plural form added for locales that use "few" does not count where the locale lacks it.
		few := mustEditorCatKey(t, scope, fileID, "cta.items.few", "Items")
		_, err = scope.Pool.Exec(t.Context(), `
            update project_translation_keys set plural_target_only=true, plural_category='few' where id=$1`, few)
		require.NoError(t, err)
		// Every string approved: ready, even though the latest job for fr-FR failed.
		mustEditorCatTranslation(t, scope, buy, "fr-FR", "Acheter", "approved")
		mustEditorCatTranslation(t, scope, cancel, "fr-FR", "Annuler", "approved")
		// Every string hand-translated, not all approved: needs review, with no job at all.
		mustEditorCatTranslation(t, scope, buy, "de-DE", "Kaufen", "approved")
		mustEditorCatTranslation(t, scope, cancel, "de-DE", "Abbrechen", "draft")
		// Some strings translated.
		mustEditorCatTranslation(t, scope, buy, "ja-JP", "購入", "needs_review")
		// A rejected translation keeps its text but is not translated.
		mustEditorCatTranslation(t, scope, buy, "it-IT", "Compra", "approved")
		mustEditorCatTranslation(t, scope, cancel, "it-IT", "Annulla", "rejected")
		mustEditorCatTranslation(t, scope, buy, "es-ES", "Comprar", "rejected")

		// Other files on the page are counted on their own: one with no strings, and one whose
		// only string is translated in a locale home.json lacks.
		emptyStoredFileID := uuid.NewString()
		_, err = scope.Pool.Exec(t.Context(), `
            insert into stored_files (
                id, organization_id, project_id, role, source_kind,
                storage_provider, storage_key, storage_url, filename, content_type, byte_size, sha256
            ) values ($1, $2, $3, 'source', 'repository_file', 'test', $1, $1, 'empty.json', 'application/json', 2, 'deadbeef')`,
			emptyStoredFileID, scope.OrganizationID, scope.ProjectID)
		require.NoError(t, err)
		emptyFileID := mustEditorCatSourceFile(t, scope, "empty.json")
		_, err = scope.Pool.Exec(t.Context(), `
            insert into repository_source_file_versions (repository_source_file_id, organization_id, project_id, source_path, stored_file_id)
            values ($1, $2, $3, 'empty.json', $4)`,
			emptyFileID, scope.OrganizationID, scope.ProjectID, emptyStoredFileID)
		require.NoError(t, err)
		otherStoredFileID := uuid.NewString()
		_, err = scope.Pool.Exec(t.Context(), `
            insert into stored_files (
                id, organization_id, project_id, role, source_kind,
                storage_provider, storage_key, storage_url, filename, content_type, byte_size, sha256
            ) values ($1, $2, $3, 'source', 'repository_file', 'test', $1, $1, 'other.json', 'application/json', 2, 'deadbeef')`,
			otherStoredFileID, scope.OrganizationID, scope.ProjectID)
		require.NoError(t, err)
		otherFileID := mustEditorCatSourceFile(t, scope, "other.json")
		_, err = scope.Pool.Exec(t.Context(), `
            insert into repository_source_file_versions (repository_source_file_id, organization_id, project_id, source_path, stored_file_id)
            values ($1, $2, $3, 'other.json', $4)`,
			otherFileID, scope.OrganizationID, scope.ProjectID, otherStoredFileID)
		require.NoError(t, err)
		otherKey := mustEditorCatKey(t, scope, otherFileID, "title", "Title")
		mustEditorCatTranslation(t, scope, otherKey, "pt-BR", "Título", "approved")

		jobID := "job_" + uuid.NewString()
		_, err = scope.Pool.Exec(t.Context(), `
            insert into jobs (id, organization_id, project_id, kind, status, input_payload)
            values ($1, $2, $3, 'translation', 'failed', '{"targetLocales":["fr-FR"]}'::jsonb)`,
			jobID, scope.OrganizationID, scope.ProjectID)
		require.NoError(t, err)
		_, err = scope.Pool.Exec(t.Context(), `
            insert into translation_job_details (job_id, type, source_file_version_id)
            values ($1, 'file', $2)`, jobID, versionID)
		require.NoError(t, err)

		rec := projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+"/files"))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			Files []struct {
				SourcePath      string            `json:"sourcePath"`
				LocaleReadiness map[string]string `json:"localeReadiness"`
			} `json:"files"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		readinessByPath := map[string]map[string]string{}
		for _, file := range body.Files {
			readinessByPath[file.SourcePath] = file.LocaleReadiness
		}
		allMissing := map[string]string{
			"fr-FR": "missing", "de-DE": "missing", "ja-JP": "missing",
			"it-IT": "missing", "es-ES": "missing", "pt-BR": "missing",
		}
		require.Equal(t, map[string]map[string]string{
			"home.json": {
				"fr-FR": "ready",
				"de-DE": "needs_review",
				"ja-JP": "in_progress",
				"it-IT": "in_progress",
				"es-ES": "missing",
				"pt-BR": "missing",
			},
			"empty.json": allMissing,
			"other.json": {
				"fr-FR": "missing", "de-DE": "missing", "ja-JP": "missing",
				"it-IT": "missing", "es-ES": "missing", "pt-BR": "ready",
			},
		}, readinessByPath)

		// A new upload of the same file keeps its strings, so readiness stays.
		newStoredFileID := uuid.NewString()
		_, err = scope.Pool.Exec(t.Context(), `
            insert into stored_files (
                id, organization_id, project_id, role, source_kind,
                storage_provider, storage_key, storage_url, filename, content_type, byte_size, sha256
            ) values ($1, $2, $3, 'source', 'repository_file', 'test', $1, $1, 'home.json', 'application/json', 2, 'deadbeef')`,
			newStoredFileID, scope.OrganizationID, scope.ProjectID)
		require.NoError(t, err)
		_, err = scope.Pool.Exec(t.Context(), `
            insert into repository_source_file_versions (repository_source_file_id, organization_id, project_id, source_path, stored_file_id, created_at)
            values ($1, $2, $3, 'home.json', $4, now() + interval '1 minute')`,
			fileID, scope.OrganizationID, scope.ProjectID, newStoredFileID)
		require.NoError(t, err)

		rec = projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+"/files"))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		require.Len(t, body.Files, 3)
		for _, file := range body.Files {
			if file.SourcePath == "home.json" {
				require.Equal(t, "ready", file.LocaleReadiness["fr-FR"])
			}
		}
	})

	t.Run("counts a plural form only in the languages that use it", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		_, err := scope.Pool.Exec(t.Context(), `
            update projects set target_locales = '["fr-FR", "pl-PL"]' where id = $1`, scope.ProjectID)
		require.NoError(t, err)
		versionID := mustRepositoryFileVersion(t, api, scope.OrganizationID, scope.ProjectID, "home.json", "home.json", time.Now())
		var fileID string
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `
            select repository_source_file_id from repository_source_file_versions where id = $1`, versionID).Scan(&fileID))
		title := mustEditorCatKey(t, scope, fileID, "title", "Title")
		few := mustEditorCatKey(t, scope, fileID, "items_few", "Items")
		_, err = scope.Pool.Exec(t.Context(), `
            update project_translation_keys set plural_target_only = true, plural_category = 'few' where id = $1`, few)
		require.NoError(t, err)
		mustEditorCatTranslation(t, scope, title, "fr-FR", "Titre", "approved")
		mustEditorCatTranslation(t, scope, title, "pl-PL", "Tytuł", "approved")
		// French has no "few" form and Japanese is not a target language, so neither row counts.
		mustEditorCatTranslation(t, scope, few, "fr-FR", "Articles", "draft")
		mustEditorCatTranslation(t, scope, title, "ja-JP", "タイトル", "approved")

		for path, name := range map[string]string{
			"/projects/" + scope.ProjectID + "/files": "project files",
			"/workspace-files":                        "workspace files",
		} {
			rec := projectRequest(api, scope, scope.OrgPath(path))
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			var body struct {
				Files []struct {
					LocaleReadiness map[string]string `json:"localeReadiness"`
				} `json:"files"`
			}
			require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
			require.Len(t, body.Files, 1, name)
			require.Equal(t, map[string]string{"fr-FR": "ready", "pl-PL": "in_progress"}, body.Files[0].LocaleReadiness, name)
		}
	})

	t.Run("applies native file filters and pagination in SQL", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		rec := projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+"/files?search=messages&locale=fr&limit=25&offset=10"))
		require.Equal(t, http.StatusOK, rec.Code)
		require.JSONEq(t, `{"files":[]}`, rec.Body.String())
	})

	t.Run("rejects invalid file query parameters", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		rec := projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+"/files?limit=1001"))
		require.Equal(t, http.StatusBadRequest, rec.Code)
		require.JSONEq(t, `{"error":"invalid_project_files_query","message":"Invalid project files query parameters"}`, rec.Body.String())
	})

	t.Run("short-circuits provider-only file filters to an empty list", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		rec := projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+"/files?origin=provider"))
		require.Equal(t, http.StatusOK, rec.Code)
		require.JSONEq(t, `{"files":[]}`, rec.Body.String())
	})

	t.Run("live Crowdin open job counts need a TMS mint", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		rec := projectRequest(api, scope, scope.OrgPath("/projects/ext:crowdin:1/open-job-count"))
		require.Equal(t, http.StatusServiceUnavailable, rec.Code)
		require.Contains(t, rec.Body.String(), `"tms_unavailable"`)
	})
}

func TestProjectActorRoles(t *testing.T) {
	require.True(t, projectActor{role: "admin"}.canReadAllTeams())
	require.True(t, projectActor{role: "localization_manager"}.canReadAllTeams())
	require.False(t, projectActor{role: "member"}.canReadAllTeams())
	require.False(t, projectActor{role: "translator"}.canReadAllTeams())

	require.True(t, projectActor{role: "admin"}.canManageContentEditorBehavior())
	require.True(t, projectActor{role: "localization_manager"}.canManageContentEditorBehavior())
	require.False(t, projectActor{role: "developer"}.canManageContentEditorBehavior())
	require.False(t, projectActor{role: "reviewer"}.canManageContentEditorBehavior())

	require.True(t, projectActor{role: "translator"}.canCreateJobs())
	require.True(t, projectActor{role: "translator"}.canWriteJobs())
	require.False(t, projectActor{role: "member"}.canCreateJobs())
	require.False(t, projectActor{role: "member"}.canWriteJobs())
	require.True(t, projectActor{role: "member"}.canReadJobs())
}

func TestParseProjectFilesQuery(t *testing.T) {
	defaults, err := parseProjectFilesQuery(url.Values{})
	require.NoError(t, err)
	require.Equal(t, projectFilesQuery{limit: projectFilesDefaultLimit}, defaults)

	searchAndLocale, err := parseProjectFilesQuery(url.Values{
		"search": {" messages "},
		"locale": {"fr-FR"},
		"limit":  {"25"},
		"offset": {"10"},
		"origin": {"repository"},
	})
	require.NoError(t, err)
	require.Equal(t, projectFilesQuery{
		limit:  25,
		offset: 10,
		search: "messages",
		locale: "fr-FR",
	}, searchAndLocale)

	for value, skip := range map[string]bool{"": false, "true": false, "false": true} {
		query, parseErr := parseProjectFilesQuery(url.Values{"readiness": {value}})
		require.NoError(t, parseErr, value)
		require.Equal(t, skip, query.skipReadiness, value)
	}

	for _, values := range []url.Values{
		{"origin": {"provider"}},
		{"resourceType": {"key"}},
		{"providerKind": {"crowdin"}},
		{"syncState": {"pending"}},
	} {
		query, parseErr := parseProjectFilesQuery(values)
		require.NoError(t, parseErr, values.Encode())
		require.True(t, query.empty, values.Encode())
	}

	for _, values := range []url.Values{
		{"origin": {"all"}},
		{"resourceType": {"file"}},
		{"providerKind": {"all"}},
		{"syncState": {"all"}},
		{"syncState": {"repository"}},
	} {
		query, parseErr := parseProjectFilesQuery(values)
		require.NoError(t, parseErr, values.Encode())
		require.False(t, query.empty, values.Encode())
	}

	for _, values := range []url.Values{
		{"limit": {"0"}},
		{"limit": {"1001"}},
		{"limit": {"abc"}},
		{"offset": {"-1"}},
		{"offset": {"abc"}},
		{"search": {strings.Repeat("x", 257)}},
		{"locale": {strings.Repeat("y", 33)}},
		{"origin": {"combined"}},
		{"resourceType": {"folder"}},
		{"providerKind": {"memoq"}},
		{"syncState": {strings.Repeat("z", 65)}},
		{"branch": {""}},
		{"branch": {strings.Repeat("b", 257)}},
		{"readiness": {"no"}},
	} {
		_, parseErr := parseProjectFilesQuery(values)
		require.Error(t, parseErr, values.Encode())
		var projectErr *projectError
		require.ErrorAs(t, parseErr, &projectErr)
		require.Equal(t, 400, projectErr.status)
		require.Equal(t, "invalid_project_files_query", projectErr.code)
	}
}

func TestNormalizedNativeProjectID(t *testing.T) {
	id, err := normalizedNativeProjectID("  project_1  ")
	require.NoError(t, err)
	require.Equal(t, "project_1", id)

	_, err = normalizedNativeProjectID("")
	require.Error(t, err)
	_, err = normalizedNativeProjectID("ext:crowdin:1")
	require.Error(t, err)
	_, err = normalizedNativeProjectID(strings.Repeat("p", 257))
	require.Error(t, err)
}
