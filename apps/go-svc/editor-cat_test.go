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
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
	"github.com/hyperlocalise/hyperlocalise/internal/keymeta"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

const (
	testEditorCatProjectID    = "project_native_1"
	testEditorCatSourceFileID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
	testEditorCatKeyID        = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
)

func editorCatPath(suffix string) string {
	return "/v1/orgs/acme/projects/" + testEditorCatProjectID + suffix
}

func editorCatPathFor(scope *testenv.Scope, suffix string) string {
	return scope.OrgPath("/projects/" + scope.ProjectID + suffix)
}

func editorCatTestAPI(t testing.TB, role string) (*editorCatAPI, *testenv.Scope) {
	t.Helper()
	scope := testenv.Seed(t, testenv.Options{Role: role, WithProject: true})
	if role == "member" || role == "translator" || role == "reviewer" || role == "developer" {
		scope.MustTeam(t, "default", "Default", "member")
	}
	_, err := scope.Pool.Exec(t.Context(), `update users set first_name='Ada', last_name='Lovelace' where id=$1`, scope.UserID)
	require.NoError(t, err)
	return &editorCatAPI{Pool: scope.Pool, membership: scope.Membership(role)}, scope
}

// editorCatGiveTask gives the scope's user an open task on every string the project has now, in
// the languages. A translator saves only to strings of their open tasks.
func editorCatGiveTask(t *testing.T, scope *testenv.Scope, locales ...string) string {
	t.Helper()
	payload, err := json.Marshal(map[string]any{"targetLocales": locales})
	require.NoError(t, err)
	owner := scope.UserID
	job := mustProjectJob(t, scope, projectJobSeed{kind: "proofread", status: "waiting_for_review", jobType: "keys", inputPayload: string(payload), ownerUserID: &owner})
	_, err = scope.Pool.Exec(t.Context(), `
        insert into translation_job_keys (job_id, translation_key_id)
        select $1, id from project_translation_keys where project_id = $2`, job, scope.ProjectID)
	require.NoError(t, err)
	return job
}

func editorCatRequest(api *editorCatAPI, method, path, body string) *httptest.ResponseRecorder {
	return editorCatRequestAs(api, "user_live", method, path, body)
}

func editorCatRequestAs(api *editorCatAPI, userID, method, path, body string) *httptest.ResponseRecorder {
	mux := http.NewServeMux()
	api.register(mux, stubSessionVerifier{claims: AuthClaims{UserID: userID}})
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.AddCookie(&http.Cookie{Name: workOSSessionCookieName, Value: "session"})
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	return rec
}

func editorCatRequestScope(api *editorCatAPI, scope *testenv.Scope, method, path, body string) *httptest.ResponseRecorder {
	return editorCatRequestAs(api, scope.WorkOSUserID, method, path, body)
}

func mustEditorCatSourceFile(t *testing.T, scope *testenv.Scope, sourcePath string) string {
	t.Helper()
	id := uuid.NewString()
	_, err := scope.Pool.Exec(t.Context(), `
        insert into repository_source_files (id, organization_id, project_id, source_path)
        values ($1, $2, $3, $4)`,
		id, scope.OrganizationID, scope.ProjectID, sourcePath)
	require.NoError(t, err)
	return id
}

func mustEditorCatKey(t *testing.T, scope *testenv.Scope, fileID, key, sourceText string) string {
	t.Helper()
	return mustEditorCatBranchKey(t, scope, fileID, "main", key, sourceText)
}

func mustEditorCatSourceFileOnBranch(t *testing.T, scope *testenv.Scope, sourcePath, branch string) string {
	t.Helper()
	id := uuid.NewString()
	_, err := scope.Pool.Exec(t.Context(), `
        insert into repository_source_files (id, organization_id, project_id, source_path, branch_name)
        values ($1, $2, $3, $4, $5)`,
		id, scope.OrganizationID, scope.ProjectID, sourcePath, branch)
	require.NoError(t, err)
	return id
}

func mustEditorCatBranchKey(t *testing.T, scope *testenv.Scope, fileID, branch, key, sourceText string) string {
	t.Helper()
	id := uuid.NewString()
	_, err := scope.Pool.Exec(t.Context(), `
        insert into project_translation_keys (
            id, organization_id, project_id, repository_source_file_id, branch_name, key, source_text, normalized_source_text
        ) values ($1, $2, $3, $4, $5, $6, $7, $8)`,
		id, scope.OrganizationID, scope.ProjectID, fileID, branch, key, sourceText, strings.ToLower(sourceText))
	require.NoError(t, err)
	return id
}

func mustEditorCatTranslation(t *testing.T, scope *testenv.Scope, keyID, locale, text, status string) string {
	t.Helper()
	id := uuid.NewString()
	_, err := scope.Pool.Exec(t.Context(), `
        insert into project_translations (
            id, organization_id, project_id, translation_key_id, target_locale, text, status
        ) values ($1, $2, $3, $4, $5, $6, $7)`,
		id, scope.OrganizationID, scope.ProjectID, keyID, locale, text, status)
	require.NoError(t, err)
	return id
}

func mustEditorCatComment(t *testing.T, scope *testenv.Scope, keyID, locale, commentType, status, text string) string {
	t.Helper()
	id := uuid.NewString()
	_, err := scope.Pool.Exec(t.Context(), `
        insert into project_translation_comments (
            id, organization_id, project_id, translation_key_id, target_locale, type, status, text, author_user_id
        ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
		id, scope.OrganizationID, scope.ProjectID, keyID, locale, commentType, status, text, scope.UserID)
	require.NoError(t, err)
	return id
}

func TestEditorCatProviderProjectDeferred(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	_, err := scope.Pool.Exec(t.Context(), `update projects set source='external_tms' where id=$1`, scope.ProjectID)
	require.NoError(t, err)
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=locales/en.json&targetLocale=fr"), "")
	require.Equal(t, http.StatusNotImplemented, rec.Code)
	require.Contains(t, rec.Body.String(), "provider_cat_deferred")
}

func TestEditorCatQueueNative(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "locales/en.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=locales/en.json&targetLocale=fr"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, "locales/en.json", body.ContentEditorQueue.SourcePath)
	require.Equal(t, "auto", body.ContentEditorQueue.MessageFormat)
	require.True(t, body.ContentEditorQueue.CanEditTranslations)
	require.Len(t, body.ContentEditorQueue.Segments, 1)
	require.Equal(t, "hello", body.ContentEditorQueue.Segments[0].Key)
	require.Equal(t, keyID, body.ContentEditorQueue.Segments[0].ExternalStringID)
}

func TestEditorCatQueueReturnsPersistedMessageFormat(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "locales/en.json")
	mustEditorCatKey(t, scope, fileID, "hello", "Hello {{name}}")
	_, err := scope.Pool.Exec(t.Context(), `update repository_source_files set message_format='i18next' where id=$1`, fileID)
	require.NoError(t, err)

	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=locales/en.json&targetLocale=fr"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, "i18next", body.ContentEditorQueue.MessageFormat)
}

func TestEditorCatQueueReturnsSourceIngestForEmptyHTML(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "pages/formatting-test.html")
	storedFileID := uuid.NewString()
	_, err := scope.Pool.Exec(t.Context(), `
        insert into stored_files (
            id, organization_id, project_id, role, source_kind,
            storage_provider, storage_key, storage_url, filename, content_type, byte_size, sha256
        ) values ($1, $2, $3, 'source', 'repository_file', 'test', $1, $1, 'formatting-test.html', 'text/html', 10, 'deadbeef')`,
		storedFileID, scope.OrganizationID, scope.ProjectID)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `
        insert into repository_source_file_versions (
            id, repository_source_file_id, organization_id, project_id, source_path, stored_file_id, ingest_state, ingest_error
        ) values ($1, $2, $3, $4, 'pages/formatting-test.html', $5, 'failed', 'sandbox install failed')`,
		uuid.NewString(), fileID, scope.OrganizationID, scope.ProjectID, storedFileID)
	require.NoError(t, err)

	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=pages/formatting-test.html&targetLocale=fr"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, "pages/formatting-test.html", body.ContentEditorQueue.SourcePath)
	require.Len(t, body.ContentEditorQueue.Segments, 1)
	require.Equal(t, fileID, body.ContentEditorQueue.Segments[0].ExternalStringID)
	require.Equal(t, "document", *body.ContentEditorQueue.Segments[0].ContentKind)
	require.Nil(t, body.ContentEditorQueue.DocumentView)
	require.NotNil(t, body.ContentEditorQueue.IngestState)
	require.Equal(t, "failed", *body.ContentEditorQueue.IngestState)
	require.NotNil(t, body.ContentEditorQueue.IngestError)
	require.Equal(t, "sandbox install failed", *body.ContentEditorQueue.IngestError)
}

func TestEditorCatQueueUsesTheSelectedBranchVersion(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	mainFileID := mustEditorCatSourceFile(t, scope, "pages/home.html")
	mainStored := uuid.NewString()
	_, err := scope.Pool.Exec(t.Context(), `
        insert into stored_files (
            id, organization_id, project_id, role, source_kind,
            storage_provider, storage_key, storage_url, filename, content_type, byte_size, sha256
        ) values ($1, $2, $3, 'source', 'repository_file', 'test', $1, $1, 'home.html', 'text/html', 10, 'deadbeef')`,
		mainStored, scope.OrganizationID, scope.ProjectID)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `
        insert into repository_source_file_versions (
            id, repository_source_file_id, organization_id, project_id, source_path, stored_file_id,
            ingest_state, ingest_error, created_at
        ) values ($1, $2, $3, $4, 'pages/home.html', $5, 'failed', 'sandbox install failed', $6)`,
		uuid.NewString(), mainFileID, scope.OrganizationID, scope.ProjectID, mainStored,
		time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC))
	require.NoError(t, err)

	featureFileID := uuid.NewString()
	_, err = scope.Pool.Exec(t.Context(), `
        insert into repository_source_files (id, organization_id, project_id, source_path, branch_name)
        values ($1, $2, $3, 'pages/home.html', 'feature-checkout')`,
		featureFileID, scope.OrganizationID, scope.ProjectID)
	require.NoError(t, err)
	featureStored := uuid.NewString()
	_, err = scope.Pool.Exec(t.Context(), `
        insert into stored_files (
            id, organization_id, project_id, role, source_kind,
            storage_provider, storage_key, storage_url, filename, content_type, byte_size, sha256
        ) values ($1, $2, $3, 'source', 'repository_file', 'test', $1, $1, 'home.html', 'text/html', 10, 'cafebabe')`,
		featureStored, scope.OrganizationID, scope.ProjectID)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `
        insert into repository_source_file_versions (
            id, repository_source_file_id, organization_id, project_id, source_path, stored_file_id,
            ingest_state, created_at
        ) values ($1, $2, $3, $4, 'pages/home.html', $5, 'ingested', $6)`,
		uuid.NewString(), featureFileID, scope.OrganizationID, scope.ProjectID, featureStored,
		time.Date(2026, 1, 2, 0, 0, 0, 0, time.UTC))
	require.NoError(t, err)

	mainRec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=pages/home.html&targetLocale=fr&branch=main"), "")
	require.Equal(t, http.StatusOK, mainRec.Code, mainRec.Body.String())
	var mainBody struct {
		ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
	}
	require.NoError(t, json.Unmarshal(mainRec.Body.Bytes(), &mainBody))
	require.NotNil(t, mainBody.ContentEditorQueue.IngestState)
	require.Equal(t, "failed", *mainBody.ContentEditorQueue.IngestState)
	require.NotNil(t, mainBody.ContentEditorQueue.IngestError)
	require.Equal(t, "sandbox install failed", *mainBody.ContentEditorQueue.IngestError)

	featureRec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=pages/home.html&targetLocale=fr&branch=feature-checkout"), "")
	require.Equal(t, http.StatusOK, featureRec.Code, featureRec.Body.String())
	var featureBody struct {
		ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
	}
	require.NoError(t, json.Unmarshal(featureRec.Body.Bytes(), &featureBody))
	require.NotNil(t, featureBody.ContentEditorQueue.IngestState)
	require.Equal(t, "ingested", *featureBody.ContentEditorQueue.IngestState)
	require.Nil(t, featureBody.ContentEditorQueue.IngestError)
}

func TestEditorCatQueueOmitsIntercomCalloutFences(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "intercom/help/article.md")
	mustEditorCatKey(t, scope, fileID, "md.Paragraph[4]/line[0]", ":::callout backgroundColor=\"#feedaf80\"\nborderColor=\"#fbc91633\"")
	mustEditorCatKey(t, scope, fileID, "md.Paragraph[4]/line[1]", "For a public article to be enabled for Fin")
	mustEditorCatKey(t, scope, fileID, "md.Paragraph[4]/line[2]", ":::")
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=intercom/help/article.md&targetLocale=de-DE"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, 1, body.ContentEditorQueue.Pagination.TotalCount)
	require.Len(t, body.ContentEditorQueue.Segments, 1)
	require.Equal(t, "md.Paragraph[4]/line[1]", body.ContentEditorQueue.Segments[0].Key)
}

func TestEditorCatMemberCannotMutate(t *testing.T) {
	routes := []struct {
		name, method, path, body string
	}{
		{"save", http.MethodPost, "/files/detail/cat/translations", `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"` + testEditorCatKeyID + `","text":"Bonjour"}`},
		{"status", http.MethodPatch, "/files/detail/cat/translations/status", `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"` + testEditorCatKeyID + `","status":"approved"}`},
		{"comment", http.MethodPost, "/files/detail/cat/comments", `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"` + testEditorCatKeyID + `","text":"Note"}`},
		{"hidden", http.MethodPost, "/files/detail/cat/strings/hidden", `{"sourcePath":"a.json","externalStringIds":["` + testEditorCatKeyID + `"],"isHidden":true}`},
		{"locked", http.MethodPost, "/files/detail/cat/strings/locked", `{"sourcePath":"a.json","targetLocale":"fr","externalStringIds":["` + testEditorCatKeyID + `"],"isLocked":true}`},
		{"image-status", http.MethodPatch, "/files/detail/cat/images/status", `{"sourcePath":"hero.png","targetLocale":"fr","status":"approved"}`},
	}
	for _, route := range routes {
		t.Run(route.name, func(t *testing.T) {
			api, scope := editorCatTestAPI(t, "member")
			rec := editorCatRequestScope(api, scope, route.method, editorCatPathFor(scope, route.path), route.body)
			require.Equal(t, http.StatusForbidden, rec.Code)
		})
	}
}

func TestProjectFileStringSourceTextHashTrimsWhitespace(t *testing.T) {
	require.Equal(t, projectFileStringSourceTextHash("Hello"), projectFileStringSourceTextHash("  Hello \n"))
	require.NotEqual(t, projectFileStringSourceTextHash("Hello"), projectFileStringSourceTextHash("Hello world"))
}

func TestEditorCatCachedStringContext(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	_, err := scope.Pool.Exec(t.Context(), `
        insert into project_file_string_repository_contexts (
            organization_id, project_id, source_path, string_key, repository_full_name, source_text_hash, summary
        ) values ($1, $2, 'a.json', 'hello', 'acme/app', $3, 'Looks up the repository key.')`,
		scope.OrganizationID, scope.ProjectID, projectFileStringSourceTextHash("Hello"))
	require.NoError(t, err)
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/string-context"), `{"sourcePath":"a.json","key":"hello","text":"Hello","context":null,"cachedOnly":true}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "Looks up the repository key.")
}

func TestEditorCatCachedStringContextRejectsStaleHash(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	_, err := scope.Pool.Exec(t.Context(), `
        insert into project_file_string_repository_contexts (
            organization_id, project_id, source_path, string_key, repository_full_name, source_text_hash, summary
        ) values ($1, $2, 'a.json', 'hello', 'acme/app', $3, 'Looks up the repository key.')`,
		scope.OrganizationID, scope.ProjectID, projectFileStringSourceTextHash("Hello"))
	require.NoError(t, err)
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/string-context"), `{"sourcePath":"a.json","key":"hello","text":"Hello world","context":null,"cachedOnly":true}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"summary":null`)
}

func TestEditorCatCachedStringContextIgnoresNotFoundAndOtherBranches(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	_, err := scope.Pool.Exec(t.Context(), `
        insert into project_file_string_repository_contexts (
            organization_id, project_id, branch_name, source_path, string_key, repository_full_name, source_text_hash, summary, status
        ) values
            ($1, $2, 'main', 'a.json', 'hello', 'acme/app', $3, 'Searched src/ and found nothing.', 'not_found'),
            ($1, $2, 'release', 'a.json', 'hello', 'acme/app', $3, 'Release branch context.', 'found')`,
		scope.OrganizationID, scope.ProjectID, projectFileStringSourceTextHash("Hello"))
	require.NoError(t, err)

	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/string-context"), `{"sourcePath":"a.json","key":"hello","text":"Hello","context":null,"cachedOnly":true}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"summary":null`)

	rec = editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/string-context"), `{"sourcePath":"a.json","branchName":"release","key":"hello","text":"Hello","context":null,"cachedOnly":true}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "Release branch context.")
}

func TestEditorCatCachedStringContextMiss(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/string-context"), `{"sourcePath":"a.json","key":"hello","text":"Hello","context":null,"cachedOnly":true}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"summary":null`)
}

func TestEditorCatFreshStringContextDeferred(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/string-context"), `{"sourcePath":"a.json","key":"hello","text":"Hello"}`)
	require.Equal(t, http.StatusNotImplemented, rec.Code)
	require.Contains(t, rec.Body.String(), "string_context_deferred")
}

func TestEditorCatLockedSaveConflict(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	_, err := scope.Pool.Exec(t.Context(), `
        insert into project_cat_segment_locks (organization_id, project_id, target_locale, external_string_id, locked_by_user_id)
        values ($1, $2, 'fr', $3, $4)`,
		scope.OrganizationID, scope.ProjectID, keyID, scope.UserID)
	require.NoError(t, err)
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"), `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"`+keyID+`","text":"Bonjour"}`)
	require.Equal(t, http.StatusConflict, rec.Code)
	require.Contains(t, rec.Body.String(), "cat_segment_locked")
}

func TestParseEditorCatQueueQuery(t *testing.T) {
	query, err := parseEditorCatQueueQuery(map[string][]string{
		"sourcePath":   {"locales/en.json"},
		"targetLocale": {"fr-FR"},
		"limit":        {"25"},
		"queueFilter":  {"untranslated"},
		"sourcePaths":  {"a.json, b.json, a.json"},
	})
	require.NoError(t, err)
	require.Equal(t, 25, query.limit)
	require.Equal(t, "untranslated", query.queueFilter)
	require.Equal(t, "main", query.branch)
	require.Equal(t, []string{"a.json", "b.json"}, query.sourcePaths)
	notHidden, err := parseEditorCatQueueQuery(map[string][]string{
		"sourcePath": {"a.json"}, "targetLocale": {"fr"}, "queueFilter": {"not_hidden"},
	})
	require.NoError(t, err)
	require.Equal(t, "not_hidden", notHidden.queueFilter)
	withExtras, err := parseEditorCatQueueQuery(map[string][]string{
		"sourcePath":           {"a.json"},
		"targetLocale":         {"fr"},
		"queueFilter":          {"qa_issues"},
		"queueFilterQualifier": {"spelling"},
		"queueAdvanced":        {`{"stringType":"icu","visibility":"hidden"}`},
	})
	require.NoError(t, err)
	require.Equal(t, "spelling", withExtras.queueFilterQualifier)
	require.Equal(t, "icu", withExtras.advancedFilter.StringType)
	require.Equal(t, "hidden", withExtras.advancedFilter.Visibility)
	origin, err := parseEditorCatQueueQuery(map[string][]string{
		"sourcePath":           {"a.json"},
		"targetLocale":         {"fr"},
		"queueFilter":          {"origin"},
		"queueFilterQualifier": {"machine_post_edited"},
	})
	require.NoError(t, err)
	require.Equal(t, "origin", origin.queueFilter)
	require.Equal(t, "machine_post_edited", origin.queueFilterQualifier)
	originDropped, err := parseEditorCatQueueQuery(map[string][]string{
		"sourcePath":           {"a.json"},
		"targetLocale":         {"fr"},
		"queueFilter":          {"origin"},
		"queueFilterQualifier": {"spelling"},
	})
	require.NoError(t, err)
	require.Empty(t, originDropped.queueFilterQualifier)
	originIgnoredOnQa, err := parseEditorCatQueueQuery(map[string][]string{
		"sourcePath":           {"a.json"},
		"targetLocale":         {"fr"},
		"queueFilter":          {"qa_issues"},
		"queueFilterQualifier": {"human"},
	})
	require.NoError(t, err)
	require.Empty(t, originIgnoredOnQa.queueFilterQualifier)
	impossibleDate, err := parseEditorCatQueueQuery(map[string][]string{
		"sourcePath":    {"a.json"},
		"targetLocale":  {"fr"},
		"queueAdvanced": {`{"addedFrom":"2026-02-31","stringType":"icu"}`},
	})
	require.NoError(t, err)
	require.Equal(t, "", impossibleDate.advancedFilter.AddedFrom)
	require.Equal(t, "icu", impossibleDate.advancedFilter.StringType)
	onlyImpossibleDate, err := parseEditorCatQueueQuery(map[string][]string{
		"sourcePath":    {"a.json"},
		"targetLocale":  {"fr"},
		"queueAdvanced": {`{"updatedTo":"2026-02-29"}`},
	})
	require.NoError(t, err)
	require.Nil(t, onlyImpossibleDate.advancedFilter)
	leapDay, err := parseEditorCatQueueQuery(map[string][]string{
		"sourcePath":    {"a.json"},
		"targetLocale":  {"fr"},
		"queueAdvanced": {`{"addedFrom":"2024-02-29"}`},
	})
	require.NoError(t, err)
	require.Equal(t, "2024-02-29", leapDay.advancedFilter.AddedFrom)
	_, err = parseEditorCatQueueQuery(map[string][]string{"sourcePath": {"a.json"}})
	require.Error(t, err)
	_, err = parseEditorCatQueueQuery(map[string][]string{
		"sourcePath": {"a.json"}, "targetLocale": {"fr"}, "queueFilter": {"nope"},
	})
	require.Error(t, err)
	_, err = parseEditorCatQueueQuery(map[string][]string{
		"sourcePath": {"a.json"}, "targetLocale": {"fr"}, "queueSort": {"alpha"},
	})
	require.Error(t, err)
	_, err = parseEditorCatQueueQuery(map[string][]string{
		"sourcePath": {"a.json"}, "targetLocale": {"fr"}, "search": {strings.Repeat("x", editorCatMaxSearchLen+1)},
	})
	require.Error(t, err)
	// The limit counts characters, not bytes: 256 emoji are 1024 bytes and still accepted.
	longEmoji, err := parseEditorCatQueueQuery(map[string][]string{
		"sourcePath": {"a.json"}, "targetLocale": {"fr"}, "search": {strings.Repeat("🛒", editorCatMaxSearchLen)},
	})
	require.NoError(t, err)
	require.Equal(t, strings.Repeat("🛒", editorCatMaxSearchLen), longEmoji.search)
	_, err = parseEditorCatQueueQuery(map[string][]string{
		"sourcePath": {"a.json"}, "targetLocale": {"fr"}, "search": {strings.Repeat("é", editorCatMaxSearchLen+1)},
	})
	require.Error(t, err)
	tooLongBranch, err := parseEditorCatQueueQuery(map[string][]string{
		"sourcePath": {"a.json"}, "targetLocale": {"fr"}, "branch": {strings.Repeat("x", 129)},
	})
	require.Error(t, err)
	require.Empty(t, tooLongBranch.branch)
	maxBranch, err := parseEditorCatQueueQuery(map[string][]string{
		"sourcePath": {"a.json"}, "targetLocale": {"fr"}, "branch": {strings.Repeat("x", 128)},
	})
	require.NoError(t, err)
	require.Equal(t, strings.Repeat("x", 128), maxBranch.branch)
}

func TestEditorCatRoles(t *testing.T) {
	require.False(t, editorCatActor{Role: "member"}.CanEdit())
	require.True(t, editorCatActor{Role: "translator"}.CanEdit())
	require.True(t, editorCatActor{Role: "developer"}.CanEdit())
	require.True(t, editorCatActor{Role: "reviewer"}.CanReviewApprove())
	require.False(t, editorCatActor{Role: "translator"}.CanReviewApprove())
	require.False(t, editorCatActor{Role: "guest"}.CanRead())
	require.True(t, editorCatActor{Role: "member"}.CanRead())
	require.False(t, editorCatActor{Role: "translator"}.CanWriteProjectTeam())
	require.True(t, editorCatActor{Role: "localization_manager"}.CanManageGlossaries())
	for _, tc := range []struct {
		role string
		ok   bool
	}{
		{"admin", true},
		{"localization_manager", true},
		{"developer", true},
		{"translator", false},
		{"reviewer", false},
		{"member", false},
		{"guest", false},
	} {
		require.Equal(t, tc.ok, editorCatActor{Role: tc.role}.CanEditKeyDetails(), tc.role)
	}
}

func TestEditorCatWholeFileKind(t *testing.T) {
	require.Equal(t, editorCatKindImage, editorCatSourceKind("hero.png"))
	require.Equal(t, editorCatKindVideo, editorCatSourceKind("clip.mp4"))
	require.Equal(t, editorCatKindOffice, editorCatSourceKind("brief.docx"))
	require.Equal(t, editorCatKindDocument, editorCatSourceKind("readme.md"))
	require.Equal(t, editorCatKindDocument, editorCatSourceKind("guide.adoc"))
	require.Equal(t, editorCatKindDocument, editorCatSourceKind("page.html"))
	require.Equal(t, editorCatKindDocument, editorCatSourceKind("page.htm"))
	require.Equal(t, editorCatKindText, editorCatSourceKind("locales/en.json"))
	require.True(t, looksLikeEditorCatImageURL("https://cdn.example.com/a.png"))
	require.False(t, looksLikeEditorCatImageURL("HTTP://example.com/image.png"))
	require.False(t, looksLikeEditorCatImageURL("not a url"))
	require.True(t, looksLikeEditorCatVideoURL("https://cdn.example.com/a.mp4"))
	require.True(t, isEditorCatAllFiles("*"))
	require.True(t, isEditorCatWholeFile("hero.png"))
	require.True(t, isEditorCatBinaryWholeFile("hero.png"))
	require.False(t, isEditorCatBinaryWholeFile("readme.md"))
	require.True(t, isEditorCatDocument("readme.md"))
	require.True(t, isEditorCatDocument("page.html"))
	require.False(t, isEditorCatBinaryWholeFile("page.html"))
	require.Equal(t, editorCatKindText, editorCatTargetKind("readme.md", testEditorCatKeyID))
	require.Equal(t, editorCatKindDocument, editorCatTargetKind("readme.md", "binary:readme.md"))
	require.Equal(t, testEditorCatSourceFileID, binaryEditorCatStringID(testEditorCatSourceFileID, "hero.png"))
	require.Equal(t, "binary:hero.png", binaryEditorCatStringID("", "hero.png"))
	require.Equal(t, "en.json", filenameFromSourcePath("locales/en.json"))
	require.Equal(t, `\%\_\\\\`, escapeEditorCatIlike(`%_\\`))
	require.Equal(t, "image_url", editorCatMetadataContentKind([]byte(`{"contentKind":"image_url"}`)))
	require.Equal(t, "", editorCatMetadataContentKind([]byte(`{"contentKind":"text"}`)))
}

func TestEditorCatUnavailableWithoutPool(t *testing.T) {
	rec := editorCatRequest(&editorCatAPI{}, http.MethodGet, editorCatPath("/files/detail/cat/queue?sourcePath=a.json&targetLocale=fr"), "")
	require.Equal(t, http.StatusServiceUnavailable, rec.Code)
	require.Contains(t, rec.Body.String(), "editor_unavailable")
}

func TestEditorCatGuestCannotRead(t *testing.T) {
	api, scope := editorCatTestAPI(t, "guest")
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=a.json&targetLocale=fr"), "")
	require.Equal(t, http.StatusForbidden, rec.Code)
}

func TestEditorCatProjectNotFound(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	rec := editorCatRequestScope(api, scope, http.MethodGet, scope.OrgPath("/projects/missing-project/files/detail/cat/queue?sourcePath=a.json&targetLocale=fr"), "")
	require.Equal(t, http.StatusNotFound, rec.Code)
	require.Contains(t, rec.Body.String(), "project_not_found")
}

func TestEditorCatQueueMissingTargetLocale(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=locales/en.json"), "")
	require.Equal(t, http.StatusBadRequest, rec.Code)
	require.Contains(t, rec.Body.String(), "invalid_project_payload")
}

func TestEditorCatFileNative(t *testing.T) {
	api, scope := editorCatTestAPI(t, "member")
	fileID := mustEditorCatSourceFile(t, scope, "locales/en.json")
	mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat?sourcePath=locales/en.json&targetLocale=fr"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		ContentEditorFile editorCatQueueFile `json:"contentEditorFile"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.False(t, body.ContentEditorFile.CanEditTranslations)
	require.Equal(t, "hello", body.ContentEditorFile.Segments[0].Key)
}

func TestEditorCatQueueAllFiles(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "locales/en.json")
	mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=*&targetLocale=fr"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, "*", body.ContentEditorQueue.SourcePath)
	require.Equal(t, "All Files", body.ContentEditorQueue.Filename)
	require.NotNil(t, body.ContentEditorQueue.Segments[0].SourcePath)
	require.Equal(t, "locales/en.json", *body.ContentEditorQueue.Segments[0].SourcePath)
}

// Keys read in the file's order where ingest stored one, and by key after the rest.
func TestEditorCatQueueReadsKeysInFileOrder(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "docs/guide.md")
	for key, position := range map[string]any{"md.p.10": 2, "md.p.2": 1, "md.a": nil, "md.p.1": 3} {
		keyID := mustEditorCatKey(t, scope, fileID, key, key)
		_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set position=$2 where id=$1`, keyID, position)
		require.NoError(t, err)
	}

	for _, sourcePath := range []string{"docs/guide.md", "*"} {
		rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath="+sourcePath+"&targetLocale=fr"), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		keys := make([]string, 0, len(body.ContentEditorQueue.Segments))
		for _, segment := range body.ContentEditorQueue.Segments {
			keys = append(keys, segment.Key)
		}
		require.Equal(t, []string{"md.p.2", "md.p.10", "md.p.1", "md.a"}, keys, sourcePath)
	}
}

func TestEditorCatQueueWholeFile(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "hero.png")
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=hero.png&targetLocale=fr"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, "hero.png", body.ContentEditorQueue.SourcePath)
	require.Equal(t, fileID, body.ContentEditorQueue.Segments[0].ExternalStringID)
	require.Equal(t, "image_file", *body.ContentEditorQueue.Segments[0].ContentKind)
	// A whole file is no string of a task: a translator keeps its controls.
	require.Nil(t, body.ContentEditorQueue.Segments[0].OutsideTask)

	plainRec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=hero.png&targetLocale=fr&queueAdvanced="+url.QueryEscape(`{"stringType":"plain"}`)), "")
	require.Equal(t, http.StatusOK, plainRec.Code, plainRec.Body.String())
	var plainBody struct {
		ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
	}
	require.NoError(t, json.Unmarshal(plainRec.Body.Bytes(), &plainBody))
	require.Empty(t, plainBody.ContentEditorQueue.Segments)

	assetRec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=hero.png&targetLocale=fr&queueAdvanced="+url.QueryEscape(`{"stringType":"asset"}`)), "")
	require.Equal(t, http.StatusOK, assetRec.Code, assetRec.Body.String())
	var assetBody struct {
		ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
	}
	require.NoError(t, json.Unmarshal(assetRec.Body.Bytes(), &assetBody))
	require.Len(t, assetBody.ContentEditorQueue.Segments, 1)
}

func TestEditorCatWholeFileMatchesAdvanced(t *testing.T) {
	image := editorCatWholeFileSubject{
		contentKind: "image_file",
		hasTarget:   true,
		status:      "needs_review",
		createdAt:   time.Date(2026, 3, 2, 15, 0, 0, 0, time.UTC),
		updatedAt:   time.Date(2026, 3, 4, 8, 0, 0, 0, time.UTC),
	}
	require.True(t, editorCatWholeFileMatchesAdvanced(image, nil))
	require.False(t, editorCatWholeFileMatchesAdvanced(image, &editorCatAdvancedFilter{StringType: "plain"}))
	require.True(t, editorCatWholeFileMatchesAdvanced(image, &editorCatAdvancedFilter{StringType: "asset"}))
	office := image
	office.contentKind = "office_file"
	require.False(t, editorCatWholeFileMatchesAdvanced(office, &editorCatAdvancedFilter{StringType: "asset"}))
	require.False(t, editorCatWholeFileMatchesAdvanced(image, &editorCatAdvancedFilter{Visibility: "hidden"}))
	require.True(t, editorCatWholeFileMatchesAdvanced(image, &editorCatAdvancedFilter{Visibility: "visible"}))
	require.False(t, editorCatWholeFileMatchesAdvanced(image, &editorCatAdvancedFilter{TranslationStatus: "untranslated"}))
	require.True(t, editorCatWholeFileMatchesAdvanced(image, &editorCatAdvancedFilter{ApprovalStatus: "not_approved"}))
	require.False(t, editorCatWholeFileMatchesAdvanced(image, &editorCatAdvancedFilter{Comments: "with"}))
	require.True(t, editorCatWholeFileMatchesAdvanced(image, &editorCatAdvancedFilter{AddedFrom: "2026-03-01", AddedTo: "2026-03-02"}))
	require.False(t, editorCatWholeFileMatchesAdvanced(image, &editorCatAdvancedFilter{AddedFrom: "2026-03-03"}))
	require.False(t, editorCatWholeFileMatchesAdvanced(editorCatWholeFileSubject{contentKind: "image_file"}, &editorCatAdvancedFilter{AddedFrom: "2026-03-01"}))
}

func TestEditorCatQueueHTMLKeysAndDocumentView(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "pages/formatting-test.html")
	keyID := mustEditorCatKey(t, scope, fileID, "html.p[0]", "Hello")
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=pages/formatting-test.html&targetLocale=fr"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, "pages/formatting-test.html", body.ContentEditorQueue.SourcePath)
	require.Equal(t, keyID, body.ContentEditorQueue.Segments[0].ExternalStringID)
	require.Equal(t, "html.p[0]", body.ContentEditorQueue.Segments[0].Key)
	require.NotNil(t, body.ContentEditorQueue.DocumentView)
	require.Equal(t, fileID, body.ContentEditorQueue.DocumentView.ExternalStringID)
	require.NotNil(t, body.ContentEditorQueue.DocumentView.TargetAssetURL)
	require.Equal(t,
		"/api/orgs/"+scope.Slug+"/projects/"+scope.ProjectID+"/files/translations/download?sourcePath="+url.QueryEscape("pages/formatting-test.html")+"&locale=fr&preview=true",
		*body.ContentEditorQueue.DocumentView.TargetAssetURL)
}

func TestHasHashedHTMLSegmentKey(t *testing.T) {
	require.True(t, hasHashedHTMLSegmentKey([]editorCatSegment{{Key: "html.0123456789abcdef"}}))
	require.True(t, hasHashedHTMLSegmentKey([]editorCatSegment{{Key: "html.0123456789abcdef.2"}}))
	require.True(t, hasHashedHTMLSegmentKey([]editorCatSegment{{Key: "html.0123456789abcdef#srx.0"}}))
	require.True(t, hasHashedHTMLSegmentKey([]editorCatSegment{{Key: "html.0123456789abcdef.2#srx.1"}}))
	require.False(t, hasHashedHTMLSegmentKey([]editorCatSegment{{Key: "html.p"}}))
	require.False(t, hasHashedHTMLSegmentKey([]editorCatSegment{{Key: "html.body.p"}}))
	require.False(t, hasHashedHTMLSegmentKey(nil))
}

func TestRewriteHashedHTMLSegmentKeysNoopsOnEmpty(t *testing.T) {
	segments := []editorCatSegment{{Key: "html.0123456789abcdef"}}
	rewriteHashedHTMLSegmentKeys(nil, segments)
	require.Equal(t, "html.0123456789abcdef", segments[0].Key)
	rewriteHashedHTMLSegmentKeys([]byte("<p>Hello</p>"), nil)
}

func TestRewriteHashedHTMLQueueKeysNoopsWithoutHashedKeys(t *testing.T) {
	api := &editorCatAPI{}
	segments := []editorCatSegment{{Key: "html.body.p"}}
	got := api.rewriteHashedHTMLQueueKeys(nil, editorCatActor{}, editorCatProject{}, "pages/home.html", segments)
	require.Equal(t, "html.body.p", got[0].Key)
}

func TestRewriteHashedHTMLSegmentKeysUsesTagPath(t *testing.T) {
	content := []byte("<html><body><h1>Welcome</h1><p>Hello world.</p></body></html>")
	mapping := translationfileparser.LegacyHTMLKeyToPathKey(content)
	require.NotEmpty(t, mapping)
	var hashedH1, hashedP string
	for legacy, pathKey := range mapping {
		switch pathKey {
		case "html.body.h1":
			hashedH1 = legacy
		case "html.body.p":
			hashedP = legacy
		}
	}
	require.NotEmpty(t, hashedH1)
	require.NotEmpty(t, hashedP)

	segments := []editorCatSegment{
		{Key: hashedH1, SourceText: "Welcome"},
		{Key: hashedP, SourceText: "Hello world."},
	}
	rewriteHashedHTMLSegmentKeys(content, segments)
	require.Equal(t, "html.body.h1", segments[0].Key)
	require.Equal(t, "html.body.p", segments[1].Key)
}

func TestEditorCatQueueMarkdownKeysAndDocumentView(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "docs/intro.md")
	keyID := mustEditorCatKey(t, scope, fileID, "md.Heading[0]", "Intro")
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=docs/intro.md&targetLocale=fr"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, "docs/intro.md", body.ContentEditorQueue.SourcePath)
	require.Equal(t, keyID, body.ContentEditorQueue.Segments[0].ExternalStringID)
	require.Equal(t, "md.Heading[0]", body.ContentEditorQueue.Segments[0].Key)
	require.NotNil(t, body.ContentEditorQueue.DocumentView)
	require.Equal(t, fileID, body.ContentEditorQueue.DocumentView.ExternalStringID)
}

func TestEditorCatQueueDocumentsShowTheirStrings(t *testing.T) {
	for _, sourcePath := range []string{"docs/a.markdown", "docs/notes.txt", "docs/guide.adoc"} {
		t.Run(sourcePath, func(t *testing.T) {
			api, scope := editorCatTestAPI(t, "translator")
			fileID := mustEditorCatStoredSource(t, api, scope, sourcePath, []byte("Hello"), "text/plain")
			mustEditorCatKey(t, scope, fileID, "p", "Hello")
			view := func() *editorCatDocumentView {
				rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath="+sourcePath+"&targetLocale=fr"), "")
				require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
				var body struct {
					ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
				}
				require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
				require.Nil(t, body.ContentEditorQueue.FilePreview)
				require.NotNil(t, body.ContentEditorQueue.DocumentView)
				require.NotNil(t, body.ContentEditorQueue.DocumentView.TargetAssetURL)
				return body.ContentEditorQueue.DocumentView
			}
			require.Contains(t, *view().TargetAssetURL, "/files/translations/download?")

			mustEditorCatSavedTarget(t, api, scope, fileID, sourcePath, "fr", []byte("Bonjour"), time.Now())
			// An AsciiDoc file is saved whole, so the editor needs the copy it replaces.
			if isEditorCatAsciiDoc(sourcePath) {
				require.Contains(t, *view().TargetAssetURL, "/assets/")
			} else {
				require.Contains(t, *view().TargetAssetURL, "/files/translations/download?")
			}
		})
	}
}

func TestEditorCatQueueStringFilePreview(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	queue := func(sourcePath string) editorCatQueueFile {
		rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath="+sourcePath+"&targetLocale=fr"), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		return body.ContentEditorQueue
	}
	for _, sourcePath := range []string{"copy/strings.csv", "video/captions.srt", "locales/en.json"} {
		fileID := mustEditorCatStoredSource(t, api, scope, sourcePath, []byte("a,b"), "text/plain")
		mustEditorCatKey(t, scope, fileID, "a", "Hello")
		got := queue(sourcePath)
		require.Nil(t, got.DocumentView, sourcePath)
		require.NotNil(t, got.FilePreview, sourcePath)
		require.Contains(t, got.FilePreview.SourceAssetURL, "/assets/")
		require.Contains(t, got.FilePreview.TargetAssetURL, "sourcePath="+url.QueryEscape(sourcePath)+"&locale=fr&preview=true")
	}

	fileID := mustEditorCatSourceFile(t, scope, "locales/no-upload.json")
	mustEditorCatKey(t, scope, fileID, "a", "Hello")
	require.Nil(t, queue("locales/no-upload.json").FilePreview, "the upload was not kept")
}

func TestEditorCatQueueOfficeKeysAndGeneratedFileView(t *testing.T) {
	for _, sourcePath := range []string{"docs/brief.docx", "decks/launch.pptx", "copy/strings.xlsx", "copy/legacy.xls"} {
		t.Run(sourcePath, func(t *testing.T) {
			api, scope := editorCatTestAPI(t, "translator")
			fileID := mustEditorCatSourceFile(t, scope, sourcePath)
			keyID := mustEditorCatKey(t, scope, fileID, "word/document.xml#0", "Welcome")
			rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath="+sourcePath+"&targetLocale=fr"), "")
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			var body struct {
				ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
			}
			require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
			require.Len(t, body.ContentEditorQueue.Segments, 1)
			require.Equal(t, keyID, body.ContentEditorQueue.Segments[0].ExternalStringID)
			require.NotNil(t, body.ContentEditorQueue.DocumentView)
			require.Equal(t, fileID, body.ContentEditorQueue.DocumentView.ExternalStringID)
			require.NotNil(t, body.ContentEditorQueue.DocumentView.TargetAssetURL)
			require.Equal(t,
				"/api/orgs/"+scope.Slug+"/projects/"+scope.ProjectID+"/files/translations/download?sourcePath="+url.QueryEscape(sourcePath)+"&locale=fr&preview=true",
				*body.ContentEditorQueue.DocumentView.TargetAssetURL)

			target := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/segments/"+keyID+"/target?sourcePath="+sourcePath+"&targetLocale=fr"), "")
			require.Equal(t, http.StatusOK, target.Code, target.Body.String())
		})
	}
}

func TestEditorCatQueuePdfKeysAndGeneratedFileView(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	sourcePath := "docs/handbook.pdf"
	fileID := mustEditorCatSourceFile(t, scope, sourcePath)
	keyID := mustEditorCatKey(t, scope, fileID, "page-1#1", "Annual report")
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath="+sourcePath+"&targetLocale=fr"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Len(t, body.ContentEditorQueue.Segments, 1)
	require.Equal(t, keyID, body.ContentEditorQueue.Segments[0].ExternalStringID)
	require.NotNil(t, body.ContentEditorQueue.DocumentView)
	require.Equal(t, fileID, body.ContentEditorQueue.DocumentView.ExternalStringID)
	require.NotNil(t, body.ContentEditorQueue.DocumentView.TargetAssetURL)
	require.Equal(t,
		"/api/orgs/"+scope.Slug+"/projects/"+scope.ProjectID+"/files/translations/download?sourcePath="+url.QueryEscape(sourcePath)+"&locale=fr&preview=true",
		*body.ContentEditorQueue.DocumentView.TargetAssetURL)

	target := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/segments/"+keyID+"/target?sourcePath="+sourcePath+"&targetLocale=fr"), "")
	require.Equal(t, http.StatusOK, target.Code, target.Body.String())
}

func TestEditorCatQueuePdfWithoutKeysHasNoFileView(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	mustEditorCatSourceFile(t, scope, "docs/handbook.pdf")
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=docs/handbook.pdf&targetLocale=fr"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Empty(t, body.ContentEditorQueue.Segments)
	require.Nil(t, body.ContentEditorQueue.DocumentView)
}

func TestEditorCatQueueOfficeWithoutKeysStaysWholeFile(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "docs/brief.docx")
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=docs/brief.docx&targetLocale=fr"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, fileID, body.ContentEditorQueue.Segments[0].ExternalStringID)
	require.Equal(t, "office_file", *body.ContentEditorQueue.Segments[0].ContentKind)
	require.Nil(t, body.ContentEditorQueue.DocumentView)
}

func TestEditorCatQueueMarkdownWithoutKeysFallsBackToDocument(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "docs/intro.md")
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=docs/intro.md&targetLocale=fr"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, fileID, body.ContentEditorQueue.Segments[0].ExternalStringID)
	require.Equal(t, "document", *body.ContentEditorQueue.Segments[0].ContentKind)
	require.Nil(t, body.ContentEditorQueue.DocumentView)
}

func TestEditorCatMarkdownWholeFileTarget(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "docs/intro.md")
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/segments/"+fileID+"/target?sourcePath=docs/intro.md&targetLocale=fr"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"target":null`)
}

func TestEditorCatMarkdownKeyTarget(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "docs/intro.md")
	keyID := mustEditorCatKey(t, scope, fileID, "md.Heading[0]", "Intro")
	mustEditorCatTranslation(t, scope, keyID, "fr", "Intro FR", "draft")
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/segments/"+keyID+"/target?sourcePath=docs/intro.md&targetLocale=fr"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Target *editorCatTranslation `json:"target"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, "Intro FR", body.Target.Text)
}

func TestEditorCatSegmentTarget(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	mustEditorCatTranslation(t, scope, keyID, "fr", "Bonjour", "draft")
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/segments/"+keyID+"/target?sourcePath=a.json&targetLocale=fr"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Target *editorCatTranslation `json:"target"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, "Bonjour", body.Target.Text)
	require.False(t, body.Target.IsApproved)
}

func TestEditorCatSegmentTargetMissing(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/segments/"+keyID+"/target?sourcePath=a.json&targetLocale=fr"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"target":null`)
}

func TestEditorCatSegmentComments(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	mustEditorCatComment(t, scope, keyID, "fr", "comment", "unresolved", "Please check")
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/segments/"+keyID+"/comments?sourcePath=a.json&targetLocale=fr"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Comments []editorCatComment `json:"comments"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Len(t, body.Comments, 1)
	require.Equal(t, "Please check", body.Comments[0].Text)
	require.Equal(t, "Ada Lovelace", *body.Comments[0].Author)
}

func TestEditorCatSaveTranslation(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	editorCatGiveTask(t, scope, "fr")
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"), `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"`+keyID+`","text":"Bonjour"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Translation editorCatTranslation `json:"translation"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, "Bonjour", body.Translation.Text)
	require.Equal(t, "draft", body.Translation.Status)
}

func TestEditorCatUpdateTranslationStatus(t *testing.T) {
	api, scope := editorCatTestAPI(t, "reviewer")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	mustEditorCatTranslation(t, scope, keyID, "fr", "Bonjour", "draft")
	rec := editorCatRequestScope(api, scope, http.MethodPatch, editorCatPathFor(scope, "/files/detail/cat/translations/status"), `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"`+keyID+`","status":"approved"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"isApproved":true`)
}

func TestEditorCatUpdateTranslationStatusPost(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	mustEditorCatTranslation(t, scope, keyID, "fr", "Bonjour", "draft")
	editorCatGiveTask(t, scope, "fr")
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations/status"), `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"`+keyID+`","status":"needs_review"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"status":"needs_review"`)
}

func TestEditorCatUpdateTranslationStatusInvalid(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	rec := editorCatRequestScope(api, scope, http.MethodPatch, editorCatPathFor(scope, "/files/detail/cat/translations/status"), `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"`+testEditorCatKeyID+`","status":"draft"}`)
	require.Equal(t, http.StatusBadRequest, rec.Code)
}

func TestEditorCatSaveComment(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/comments"), `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"`+keyID+`","text":"Looks good"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Comment editorCatComment `json:"comment"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, "Looks good", body.Comment.Text)
	require.Equal(t, "Ada Lovelace", *body.Comment.Author)
}

func TestEditorCatSaveIssueCommentRejected(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/comments"), `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"`+testEditorCatKeyID+`","text":"Broken","type":"issue"}`)
	require.Equal(t, http.StatusBadRequest, rec.Code)
	require.Contains(t, rec.Body.String(), "native_cat_issue_unsupported")
}

func TestEditorCatResolveComment(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	commentID := mustEditorCatComment(t, scope, keyID, "fr", "issue", "unresolved", "Broken")
	rec := editorCatRequestScope(api, scope, http.MethodPatch, editorCatPathFor(scope, "/files/detail/cat/comments/"+commentID+"/resolve"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"status":"resolved"`)
}

func TestEditorCatConcordanceGlossaryMatchesWholeTerms(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	glossaryID := scope.MustGlossary(t, "", "Product terms", "en")
	mustAttachGlossary(t, scope, scope.ProjectID, glossaryID)
	artID := mustGlossaryConcept(t, scope, glossaryID, "Art", "", "")
	mustGlossaryTerm(t, scope, glossaryID, artID, "en", "art")
	mustGlossaryTerm(t, scope, glossaryID, artID, "fr", "art")
	startID := mustGlossaryConcept(t, scope, glossaryID, "Start", "", "")
	mustGlossaryTerm(t, scope, glossaryID, startID, "en", "start")
	mustGlossaryTerm(t, scope, glossaryID, startID, "fr", "démarrer")

	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/concordance"), `{"sourceLocale":"en","targetLocale":"fr","sourceText":"Start the import"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Concordance struct {
			GlossaryTerms []editorCatGlossaryTerm `json:"glossaryTerms"`
		} `json:"concordance"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Len(t, body.Concordance.GlossaryTerms, 1, "\"art\" inside \"Start\" is not the term")
	require.Equal(t, "start", body.Concordance.GlossaryTerms[0].Source)
}

func TestEditorCatConcordance(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	glossaryID := scope.MustGlossary(t, "", "Product terms", "en")
	mustAttachGlossary(t, scope, scope.ProjectID, glossaryID)
	mustSetGlossaryIcon(t, scope, glossaryID, `{"type":"icon","name":"rocket","color":"sky"}`)
	conceptID := mustGlossaryConcept(t, scope, glossaryID, "Save", "", "")
	mustGlossaryTerm(t, scope, glossaryID, conceptID, "en", "Save")
	mustGlossaryTerm(t, scope, glossaryID, conceptID, "fr", "Enregistrer")
	_, err := scope.Pool.Exec(t.Context(), `update glossary_concepts set definition='Keeps the changes', note=E' Only on buttons\n' where id=$1`, conceptID)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `update glossary_terms set note='Never "keep"' where concept_id=$1 and locale='en'`, conceptID)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `update glossary_terms set note='Not "sauvegarder"' where concept_id=$1 and locale='fr'`, conceptID)
	require.NoError(t, err)
	pictureID := "file_" + uuid.NewString()
	_, err = scope.Pool.Exec(t.Context(), `update glossary_concepts set figure=$2 where id=$1`, conceptID, pictureID)
	require.NoError(t, err)
	linkedID := mustGlossaryConcept(t, scope, glossaryID, "continue", "", "")
	mustGlossaryTerm(t, scope, glossaryID, linkedID, "en", "continue")
	_, err = scope.Pool.Exec(t.Context(), `update glossary_concepts set figure='https://example.com/a.png' where id=$1`, linkedID)
	require.NoError(t, err)
	memoryID := scope.MustMemory(t, "", "Product TM")
	mustAttachMemory(t, scope, scope.ProjectID, memoryID)
	entryID := mustMemoryEntry(t, scope, memoryID, "en", "fr", "Click Save to continue", "Cliquez sur Enregistrer pour continuer")
	_, err = scope.Pool.Exec(t.Context(), `update memory_entries set match_score=90 where id=$1`, entryID)
	require.NoError(t, err)
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/concordance"), `{"sourceLocale":"en","targetLocale":"fr","sourceText":"Click Save to continue"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Concordance struct {
			GlossaryTerms            []editorCatGlossaryTerm `json:"glossaryTerms"`
			TranslationMemoryMatches []editorCatMemoryMatch  `json:"translationMemoryMatches"`
		} `json:"concordance"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	// The order of the two depends on how the database sorts capitals.
	terms := map[string]editorCatGlossaryTerm{}
	for _, term := range body.Concordance.GlossaryTerms {
		terms[term.Source] = term
	}
	require.Len(t, body.Concordance.GlossaryTerms, 2)
	require.Contains(t, terms, "Save")
	require.Contains(t, terms, "continue")
	require.Equal(t, "Enregistrer", terms["Save"].Target)
	require.True(t, terms["Save"].Approved)
	require.Equal(t, "Keeps the changes", terms["Save"].Definition)
	require.Equal(t, "Only on buttons", terms["Save"].Note)
	require.Equal(t, `Never "keep"`, terms["Save"].SourceNote)
	require.Equal(t, `Not "sauvegarder"`, terms["Save"].TargetNote)
	require.Equal(t, pictureID, terms["Save"].PictureFileID)
	require.Empty(t, terms["continue"].PictureFileID, "a picture on another site is not shown")
	require.Equal(t, glossaryID, terms["Save"].GlossaryID)
	require.Equal(t, "Product terms", terms["Save"].GlossaryName)
	require.Equal(t, &projectIcon{Type: "icon", Name: "rocket", Color: "sky"}, terms["Save"].GlossaryIcon)
	// The score is computed from the sources, not the stored quality hint.
	require.Equal(t, 100, body.Concordance.TranslationMemoryMatches[0].MatchPercent)
	require.False(t, body.Concordance.TranslationMemoryMatches[0].CanEdit, "editing a shared memory is for managers")
	require.False(t, body.Concordance.TranslationMemoryMatches[0].CanDelete, "deleting from a shared memory is for managers")
	require.Equal(t, &editorCatTmSegmentRef{
		Kind:     "native",
		MemoryID: memoryID,
		EntryID:  entryID,
	}, body.Concordance.TranslationMemoryMatches[0].SegmentRef)
}

// The editor offers to change a term to the people who may change it on the glossary's own page.
func TestEditorCatConcordanceGlossaryCanEdit(t *testing.T) {
	for name, test := range map[string]struct {
		role            string
		org, own, other bool
	}{
		"admin":                {role: "admin", org: true, own: true, other: true},
		"localization manager": {role: "localization_manager", org: true, own: true, other: true},
		"translator":           {role: "translator", own: true},
		"reviewer":             {role: "reviewer"},
	} {
		t.Run(name, func(t *testing.T) {
			api, scope := editorCatTestAPI(t, test.role)
			ownTeam := scope.MustTeam(t, "own", "Own", "member")
			otherTeam := scope.MustTeam(t, "other", "Other", "")
			type seeded struct{ conceptID, sourceID, targetID string }
			seed := map[string]seeded{}
			for _, glossaryID := range []string{
				scope.MustGlossary(t, "", "Org", "en"),
				scope.MustTeamGlossary(t, "", "Own", "en", ownTeam),
				scope.MustTeamGlossary(t, "", "Other", "en", otherTeam),
			} {
				mustAttachGlossary(t, scope, scope.ProjectID, glossaryID)
				conceptID := mustGlossaryConcept(t, scope, glossaryID, "Save", "", "")
				seed[glossaryID] = seeded{
					conceptID: conceptID,
					sourceID:  mustGlossaryTerm(t, scope, glossaryID, conceptID, "en", "Save"),
					targetID:  mustGlossaryTerm(t, scope, glossaryID, conceptID, "fr", "Enregistrer"),
				}
			}

			rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/concordance"), `{"sourceLocale":"en","targetLocale":"fr","sourceText":"Save now"}`)
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			var body struct {
				Concordance struct {
					GlossaryTerms []editorCatGlossaryTerm `json:"glossaryTerms"`
				} `json:"concordance"`
			}
			require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
			canEdit := map[string]bool{}
			for _, term := range body.Concordance.GlossaryTerms {
				canEdit[term.GlossaryName] = term.CanEdit
				want := seed[term.GlossaryID]
				require.Equal(t, want.conceptID, term.ConceptID)
				require.Equal(t, want.sourceID, term.ID)
				require.Equal(t, want.targetID, term.TargetTermID)
			}
			require.Equal(t, test.org, canEdit["Org"])
			require.Equal(t, test.own, canEdit["Own"])
			require.Equal(t, test.other, canEdit["Other"])
		})
	}
}

func TestEditorCatConcordanceCaseAndContext(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	memoryID := scope.MustMemory(t, "", "Product TM")
	mustAttachMemory(t, scope, scope.ProjectID, memoryID)
	mustMemoryEntry(t, scope, memoryID, "en", "fr", "US", "États-Unis")
	mustMemoryEntry(t, scope, memoryID, "en", "fr", "us", "nous")
	for _, unit := range []struct{ segmentKey, context, target string }{
		{"dialog.close", "Button that closes the dialog", "Fermer"},
		{"distance.close", "Adjective: near", "Proche"},
	} {
		_, err := scope.Pool.Exec(t.Context(), `
            insert into memory_entries (
                memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text,
                match_score, provenance, created_by_user_id, metadata
            ) values ($1, 'en', 'fr', 'Close', 'Close', $2, 100, 'manual', $3,
                jsonb_build_object('segmentKey', $4::text, 'context', $5::text))`,
			memoryID, unit.target, scope.UserID, unit.segmentKey, unit.context)
		require.NoError(t, err)
	}
	concordance := func(payload string) []editorCatMemoryMatch {
		t.Helper()
		rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/concordance"), payload)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			Concordance struct {
				TranslationMemoryMatches []editorCatMemoryMatch `json:"translationMemoryMatches"`
			} `json:"concordance"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		return body.Concordance.TranslationMemoryMatches
	}
	scores := func(matches []editorCatMemoryMatch) map[string]int {
		out := make(map[string]int, len(matches))
		for _, match := range matches {
			out[match.TargetText] = match.MatchPercent
		}
		return out
	}

	// "US" and "us" are separate units; the other case is no near-exact match.
	require.Equal(t, map[string]int{"États-Unis": 100},
		scores(concordance(`{"sourceLocale":"en","targetLocale":"fr","sourceText":"US"}`)))
	// The homograph's own context is 101, its other sense an exact 100.
	matches := concordance(`{"sourceLocale":"en","targetLocale":"fr","sourceText":"Close",
		"key":"dialog.close","context":"Button that closes the dialog"}`)
	require.Equal(t, map[string]int{"Fermer": 101, "Proche": 100}, scores(matches))
	require.Equal(t, "Fermer", matches[0].TargetText)
}

// A match that differs only in its numbers comes with the string's own, keeps its score, and says
// what the memory has.
func TestEditorCatConcordanceSwapsNumbersIn(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	memoryID := scope.MustMemory(t, "", "Product TM")
	mustAttachMemory(t, scope, scope.ProjectID, memoryID)
	mustMemoryEntry(t, scope, memoryID, "en", "fr", "Showing 10 of 20 results", "10 résultats sur 20")
	mustMemoryEntry(t, scope, memoryID, "en", "fr", "Showing 10 of 20 files", "10 fichiers sur 20")
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/concordance"),
		`{"sourceLocale":"en","targetLocale":"fr","sourceText":"Showing 25 of 80 results"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Concordance struct {
			TranslationMemoryMatches []editorCatMemoryMatch `json:"translationMemoryMatches"`
		} `json:"concordance"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	matches := body.Concordance.TranslationMemoryMatches
	require.Len(t, matches, 2)
	require.Equal(t, "25 résultats sur 80", matches[0].TargetText)
	require.Equal(t, "10 résultats sur 20", matches[0].OriginalTargetText)
	require.Less(t, matches[0].MatchPercent, 100, "a person still checks it")
	require.Equal(t, "10 fichiers sur 20", matches[1].TargetText, "other words: nothing is swapped")
	require.Empty(t, matches[1].OriginalTargetText)

	// Both matches were suggested, and count once for this person and string.
	require.Eventually(t, func() bool {
		var entries, suggestions int
		err := scope.Pool.QueryRow(t.Context(), `select count(*), coalesce(sum(u.suggested_count), 0)
			from memory_entry_usage u join memory_entries e on e.id=u.memory_entry_id where e.memory_id=$1`, memoryID).Scan(&entries, &suggestions)
		return err == nil && entries == 2 && suggestions == 2
	}, 5*time.Second, 10*time.Millisecond)
}

// The editor offers pending entries as matches, flagged and after an approved one of the same
// score, and never rejected ones.
func TestEditorCatConcordanceFlagsPendingMatches(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	memoryID := scope.MustMemory(t, "", "Imported TM")
	mustAttachMemory(t, scope, scope.ProjectID, memoryID)
	for _, unit := range []struct{ target, status, context string }{
		{"Payer", "pending", ""},
		{"Régler", "approved", "checkout"},
		{"Salaire", "rejected", "hr"},
	} {
		_, err := scope.Pool.Exec(t.Context(), `
            insert into memory_entries (
                memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text,
                match_score, provenance, created_by_user_id, review_status, metadata
            ) values ($1, 'en', 'fr', 'Pay', 'Pay', $2, 100, 'import', $3, $4,
                case when $5::text = '' then '{}'::jsonb else jsonb_build_object('context', $5::text) end)`,
			memoryID, unit.target, scope.UserID, unit.status, unit.context)
		require.NoError(t, err)
	}
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/concordance"),
		`{"sourceLocale":"en","targetLocale":"fr","sourceText":"Pay"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Concordance struct {
			TranslationMemoryMatches []editorCatMemoryMatch `json:"translationMemoryMatches"`
		} `json:"concordance"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	matches := body.Concordance.TranslationMemoryMatches
	require.Len(t, matches, 2)
	require.Equal(t, "Régler", matches[0].TargetText)
	require.False(t, matches[0].NeedsReview)
	require.Equal(t, "Payer", matches[1].TargetText)
	require.True(t, matches[1].NeedsReview)
}

func TestEditorCatSetHidden(t *testing.T) {
	api, scope := editorCatTestAPI(t, "localization_manager")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	hiddenID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	visibleID := mustEditorCatKey(t, scope, fileID, "world", "World")
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/strings/hidden"), `{"sourcePath":"a.json","externalStringIds":["`+hiddenID+`"],"isHidden":true}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"updatedCount":1`)
	require.Contains(t, rec.Body.String(), `"isHidden":true`)

	hiddenQueue := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=a.json&targetLocale=fr&queueFilter=hidden"), "")
	require.Equal(t, http.StatusOK, hiddenQueue.Code, hiddenQueue.Body.String())
	var hiddenBody struct {
		ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
	}
	require.NoError(t, json.Unmarshal(hiddenQueue.Body.Bytes(), &hiddenBody))
	require.Len(t, hiddenBody.ContentEditorQueue.Segments, 1)
	require.Equal(t, hiddenID, hiddenBody.ContentEditorQueue.Segments[0].ExternalStringID)

	visibleQueue := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=a.json&targetLocale=fr&queueFilter=not_hidden"), "")
	require.Equal(t, http.StatusOK, visibleQueue.Code, visibleQueue.Body.String())
	var visibleBody struct {
		ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
	}
	require.NoError(t, json.Unmarshal(visibleQueue.Body.Bytes(), &visibleBody))
	require.Len(t, visibleBody.ContentEditorQueue.Segments, 1)
	require.Equal(t, visibleID, visibleBody.ContentEditorQueue.Segments[0].ExternalStringID)
}

func TestEditorCatSetLocked(t *testing.T) {
	api, scope := editorCatTestAPI(t, "localization_manager")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/strings/locked"), `{"sourcePath":"a.json","targetLocale":"fr","externalStringIds":["`+keyID+`"],"isLocked":true}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"isLocked":true`)
}

func TestEditorCatBulkLockActivityIncludesEverySegment(t *testing.T) {
	api, scope := editorCatTestAPI(t, "localization_manager")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	first := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	second := mustEditorCatKey(t, scope, fileID, "bye", "Bye")
	body := `{"sourcePath":"a.json","targetLocale":"fr","externalStringIds":["` + first + `","` + second + `"],"isLocked":true}`
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/strings/locked"), body)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())

	logs := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/activity-logs?sourcePath=a.json&targetLocale=fr&segmentId="+url.QueryEscape(second)), "")
	require.Equal(t, http.StatusOK, logs.Code, logs.Body.String())
	var listed struct {
		ActivityLogs []activityLogListItem `json:"activityLogs"`
	}
	require.NoError(t, json.Unmarshal(logs.Body.Bytes(), &listed))
	require.Len(t, listed.ActivityLogs, 1)
	require.Equal(t, "string_segment_locked", listed.ActivityLogs[0].EventType)
	require.ElementsMatch(t, []any{first, second}, listed.ActivityLogs[0].Payload["segmentIds"])
}

func TestEditorCatBulkUnlockRecordsOnlyDeletedLocks(t *testing.T) {
	api, scope := editorCatTestAPI(t, "localization_manager")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	openID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	firstLockedID := mustEditorCatKey(t, scope, fileID, "bye", "Bye")
	secondLockedID := mustEditorCatKey(t, scope, fileID, "thanks", "Thanks")
	_, err := scope.Pool.Exec(t.Context(), `
        insert into project_cat_segment_locks (organization_id, project_id, target_locale, external_string_id, locked_by_user_id)
        values ($1, $2, 'fr', $3, $5), ($1, $2, 'fr', $4, $5)`,
		scope.OrganizationID, scope.ProjectID, firstLockedID, secondLockedID, scope.UserID)
	require.NoError(t, err)

	body := `{"sourcePath":"a.json","targetLocale":"fr","externalStringIds":["` + openID + `","` + secondLockedID + `","` + firstLockedID + `"],"isLocked":false}`
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/strings/locked"), body)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"updatedCount":2`)

	openLogs := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/activity-logs?sourcePath=a.json&targetLocale=fr&segmentId="+url.QueryEscape(openID)), "")
	require.Equal(t, http.StatusOK, openLogs.Code, openLogs.Body.String())
	var openListed struct {
		ActivityLogs []activityLogListItem `json:"activityLogs"`
	}
	require.NoError(t, json.Unmarshal(openLogs.Body.Bytes(), &openListed))
	require.Empty(t, openListed.ActivityLogs)

	lockedLogs := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/activity-logs?sourcePath=a.json&targetLocale=fr&segmentId="+url.QueryEscape(firstLockedID)), "")
	require.Equal(t, http.StatusOK, lockedLogs.Code, lockedLogs.Body.String())
	var lockedListed struct {
		ActivityLogs []activityLogListItem `json:"activityLogs"`
	}
	require.NoError(t, json.Unmarshal(lockedLogs.Body.Bytes(), &lockedListed))
	require.Len(t, lockedListed.ActivityLogs, 1)
	require.Equal(t, "string_segment_unlocked", lockedListed.ActivityLogs[0].EventType)
	require.Equal(t, secondLockedID, lockedListed.ActivityLogs[0].Payload["segmentId"])
	require.ElementsMatch(t, []any{secondLockedID, firstLockedID}, lockedListed.ActivityLogs[0].Payload["segmentIds"])
}

func TestEditorCatUnlock(t *testing.T) {
	api, scope := editorCatTestAPI(t, "localization_manager")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	_, err := scope.Pool.Exec(t.Context(), `
        insert into project_cat_segment_locks (organization_id, project_id, target_locale, external_string_id, locked_by_user_id)
        values ($1, $2, 'fr', $3, $4)`,
		scope.OrganizationID, scope.ProjectID, keyID, scope.UserID)
	require.NoError(t, err)
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/strings/locked"), `{"sourcePath":"a.json","targetLocale":"fr","externalStringIds":["`+keyID+`"],"isLocked":false}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"isLocked":false`)
}

func TestEditorCatSetMaxLength(t *testing.T) {
	api, scope := editorCatTestAPI(t, "localization_manager")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/segments/"+keyID+"/max-length"), `{"sourcePath":"a.json","externalStringId":"`+keyID+`","maxLength":80}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"maxLength":80`)
}

func TestEditorCatTreatAsImage(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hero", "https://cdn.example.com/a.png")
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/segments/"+keyID+"/treat-as-image"), `{"sourcePath":"a.json","externalStringId":"`+keyID+`","treatAsImage":true}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"contentKind":"image_url"`)
}

func TestEditorCatUpdateImageStatus(t *testing.T) {
	api, scope := editorCatTestAPI(t, "reviewer")
	fileID := mustEditorCatSourceFile(t, scope, "hero.png")
	_, err := scope.Pool.Exec(t.Context(), `
        insert into project_image_variants (
            organization_id, project_id, repository_source_file_id, source_path, target_locale, status
        ) values ($1, $2, $3, 'hero.png', 'fr', 'draft')`,
		scope.OrganizationID, scope.ProjectID, fileID)
	require.NoError(t, err)
	rec := editorCatRequestScope(api, scope, http.MethodPatch, editorCatPathFor(scope, "/files/detail/cat/images/status"), `{"sourcePath":"hero.png","targetLocale":"fr","status":"approved"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"status":"approved"`)
}

func TestEditorCatActivityLogs(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	created := time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC)
	payload := []byte(`{"fileName":"a.json","name":"a.json","projectId":"` + scope.ProjectID + `","sourcePath":"a.json"}`)
	mustActivityEvent(t, scope, "user", "string_segment_commented", "file", uuid.NewString(), payload, created, &scope.UserID)
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/activity-logs?sourcePath=a.json"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		ActivityLogs []activityLogListItem `json:"activityLogs"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Len(t, body.ActivityLogs, 1)
	require.Equal(t, "string_segment_commented", body.ActivityLogs[0].EventType)
	require.Equal(t, "Ada Lovelace", body.ActivityLogs[0].Actor.DisplayName)
	require.NotNil(t, body.ActivityLogs[0].Target.DisplayName)
	require.Equal(t, "a.json", *body.ActivityLogs[0].Target.DisplayName)
	require.NotNil(t, body.ActivityLogs[0].Target.Href)
	require.Contains(t, *body.ActivityLogs[0].Target.Href, "/files/content-editor?sourcePath=")
}

func TestEditorCatActivityLogsAPIKeyActor(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	credentialID := uuid.NewString()
	_, err := scope.Pool.Exec(t.Context(), `
        insert into organization_api_keys (id, organization_id, name, key_hash, key_prefix, created_by_user_id)
        values ($1, $2, 'CLI deploy', 'hash-cat-cli', 'hl_cat01', $3)`,
		credentialID, scope.OrganizationID, scope.UserID)
	require.NoError(t, err)
	created := time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC)
	payload := []byte(`{"fileName":"a.json","name":"a.json","projectId":"` + scope.ProjectID + `","sourcePath":"a.json"}`)
	_, err = scope.Pool.Exec(t.Context(), `
        insert into organization_activity_events (
            id, organization_id, actor_kind, actor_user_id, actor_credential_id, event_type, target_kind, target_id, payload, created_at
        ) values ($1, $2, 'api_key', $3, $4, 'string_segment_commented', 'file', $5, $6::jsonb, $7)`,
		uuid.NewString(), scope.OrganizationID, scope.UserID, credentialID, uuid.NewString(), payload, created)
	require.NoError(t, err)

	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/activity-logs?sourcePath=a.json"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		ActivityLogs []activityLogListItem `json:"activityLogs"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Len(t, body.ActivityLogs, 1)
	require.Equal(t, "api_key", body.ActivityLogs[0].Actor.Kind)
	require.Equal(t, "Ada Lovelace", body.ActivityLogs[0].Actor.DisplayName)
	require.Equal(t, credentialID, *body.ActivityLogs[0].Actor.CredentialID)
	require.Equal(t, "CLI deploy", *body.ActivityLogs[0].Actor.CredentialName)
	require.Equal(t, "hl_cat01", *body.ActivityLogs[0].Actor.KeyPrefix)
}

func TestEditorCatActivityLogsInvalidCursor(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/activity-logs?sourcePath=a.json&cursor=%25%25%25"), "")
	require.Equal(t, http.StatusBadRequest, rec.Code)
	require.Contains(t, rec.Body.String(), "invalid_activity_log_cursor")
}

func TestFormatEditorCatAuthor(t *testing.T) {
	first := "Ada"
	last := "Lovelace"
	email := "ada@example.com"
	require.Equal(t, "Ada Lovelace", *formatEditorCatAuthor(&first, &last, &email))
	require.Equal(t, "Ada", *formatEditorCatAuthor(&first, nil, &email))
	require.Equal(t, "ada@example.com", *formatEditorCatAuthor(nil, nil, &email))
	require.Nil(t, formatEditorCatAuthor(nil, nil, nil))
}

func TestUniqueEditorCatIDs(t *testing.T) {
	require.Equal(t, []string{"a", "b"}, uniqueEditorCatIDs([]string{" a ", "", "a", "b", "c"}, 2))
	require.Empty(t, uniqueEditorCatIDs(nil, 10))
	require.Empty(t, uniqueEditorCatIDs([]string{"", "  "}, 10))
	upper := "AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA"
	canonical := "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
	require.Equal(t, []string{canonical, "plain"}, uniqueEditorCatIDs([]string{" " + upper + " ", upper, "plain", "plain"}, 10))
}

func TestEditorCatQueueFilterSQL(t *testing.T) {
	const orgN, projectN, localeN = 1, 2, 4

	require.Empty(t, editorCatQueueFilterSQL("all", orgN, projectN, localeN))
	require.Empty(t, editorCatQueueFilterSQL("unknown", orgN, projectN, localeN))
	require.Contains(t, editorCatQueueFilterSQL("machine_translated", orgN, projectN, localeN), "t.provenance in ('translation_job','agent','import')")
	require.Contains(t, editorCatQueueFilterSQL("with_comments", orgN, projectN, localeN), "from project_translation_comments c")

	untranslated := editorCatQueueFilterSQL("untranslated", orgN, projectN, localeN)
	require.Contains(t, untranslated, "not exists (select 1 from project_translations t where")
	require.Contains(t, untranslated, "t.target_locale=$4")
	require.Contains(t, untranslated, "trim(t.text) != ''")
	require.Contains(t, untranslated, "k.is_hidden = false")

	reviewed := editorCatQueueFilterSQL("reviewed", orgN, projectN, localeN)
	require.Contains(t, reviewed, "exists (select 1 from project_translations t where")
	require.Contains(t, reviewed, "t.status='approved'")

	needsReview := editorCatQueueFilterSQL("needs_review", orgN, projectN, localeN)
	require.Contains(t, needsReview, "trim(t.text) != '' and t.status != 'approved'")

	hasIssues := editorCatQueueFilterSQL("has_issues", orgN, projectN, localeN)
	require.Contains(t, hasIssues, "from issue_sheet_issues i")
	require.Contains(t, hasIssues, "i.status in ('open', 'in_progress')")
	require.Contains(t, hasIssues, "from project_translation_comments c")
	require.Contains(t, hasIssues, "c.type='issue' and c.status='unresolved'")
	require.Contains(t, hasIssues, "not exists (select 1 from issue_sheet_issues i where i.linked_comment_id = c.id)")
	require.Contains(t, hasIssues, "i.organization_id=$1")
	require.Contains(t, hasIssues, "i.project_id=$2")
	require.Contains(t, hasIssues, "(i.target_locale = $4 or (i.target_locale is null and i.translation_key_id is not null))")

	qaIssues := editorCatQueueFilterSQL("qa_issues", orgN, projectN, localeN)
	require.Contains(t, qaIssues, "from translation_qa_findings q")
	require.Contains(t, qaIssues, "q.target_locale=$4")
	require.Contains(t, qaIssues, "q.status='open'")
	require.Contains(t, qaIssues, "r.status='succeeded'")
	require.Contains(t, qaIssues, "order by r.completed_at desc nulls last, r.created_at desc")

	require.Equal(t, " and k.is_hidden = true", editorCatQueueFilterSQL("hidden", orgN, projectN, localeN))
	require.Equal(t, " and k.is_hidden = false", editorCatQueueFilterSQL("not_hidden", orgN, projectN, localeN))
	require.True(t, editorCatQueueFilterBindsLocale("untranslated"))
	require.True(t, editorCatQueueFilterBindsLocale("has_issues"))
	require.True(t, editorCatQueueFilterBindsLocale("qa_issues"))
	require.True(t, editorCatQueueFilterBindsLocale("machine_translated"))
	require.True(t, editorCatQueueFilterBindsLocale("origin"))
	require.True(t, editorCatQueueFilterBindsLocale("with_comments"))
	require.False(t, editorCatQueueFilterBindsLocale("all"))
	require.False(t, editorCatQueueFilterBindsLocale("hidden"))
	require.False(t, editorCatQueueFilterBindsLocale("not_hidden"))

	qaSpelling := editorCatPresetFilterSQL(
		editorCatQueueQuery{queueFilter: "qa_issues", queueFilterQualifier: "spelling"},
		orgN, projectN, localeN, &[]any{"org", "project", "de-DE"},
	)
	require.Contains(t, qaSpelling, "q.check_type=$4")

	mtAgent := editorCatPresetFilterSQL(
		editorCatQueueQuery{queueFilter: "machine_translated", queueFilterQualifier: "agent"},
		orgN, projectN, localeN, &[]any{"org", "project", "de-DE"},
	)
	require.Contains(t, mtAgent, "t.provenance=$4")

	originHuman := editorCatPresetFilterSQL(
		editorCatQueueQuery{queueFilter: "origin", queueFilterQualifier: "human"},
		orgN, projectN, localeN, &[]any{"org", "project", "de-DE"},
	)
	require.Contains(t, originHuman, "t.origin::text=$4")
	require.Contains(t, originHuman, "trim(t.text) != ''")

	originAny := editorCatPresetFilterSQL(
		editorCatQueueQuery{queueFilter: "origin"},
		orgN, projectN, localeN, &[]any{"org", "project", "de-DE"},
	)
	require.NotContains(t, originAny, "t.origin::text=")

	advancedSQL := strings.Join(editorCatAdvancedFilterSQL(&editorCatAdvancedFilter{
		AddedFrom:         "2026-01-01",
		StringType:        "icu",
		TranslationStatus: "untranslated",
		Visibility:        "visible",
	}, orgN, projectN, localeN, false, &[]any{"org", "project", "de-DE"}), "")
	require.Contains(t, advancedSQL, "k.created_at >= $4::timestamptz")
	require.Contains(t, advancedSQL, "k.type = 'icu'")
	require.Contains(t, advancedSQL, "k.is_hidden = false")
	require.Contains(t, advancedSQL, "not exists (select 1 from project_translations t where")

	plainSQL := editorCatStringTypeSQL("plain")
	require.Contains(t, plainSQL, "k.type is null")
	require.Contains(t, plainSQL, "k.type = ''")
	require.Contains(t, plainSQL, "'text'")
	require.Contains(t, plainSQL, "'plain'")
	require.Contains(t, plainSQL, "'string'")

	withoutSQL := strings.Join(editorCatAdvancedFilterSQL(&editorCatAdvancedFilter{
		QaIssues: "without",
		Comments: "without",
	}, orgN, projectN, localeN, false, &[]any{"org", "project", "de-DE"}), "")
	require.Contains(t, withoutSQL, " and not exists (\n            select 1 from translation_qa_findings q")
	require.Contains(t, withoutSQL, " and not exists (\n            select 1 from project_translation_comments c")
	require.NotContains(t, withoutSQL, "q.check_type=")
}

func TestEditorCatQueueDefaultFilter(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "lang/en-US.json")
	mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=lang%2Fen-US.json&targetLocale=de-DE&search=&queueFilter=all&queueSort=file_order&limit=20&offset=0"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, "lang/en-US.json", body.ContentEditorQueue.SourcePath)
	require.Len(t, body.ContentEditorQueue.Segments, 1)
	require.NotContains(t, rec.Body.String(), "initialTargets")
}

func TestEditorCatQueueUntranslatedFirstBindsLocale(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "lang/en-US.json")
	mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=lang/en-US.json&targetLocale=de-DE&queueFilter=untranslated&queueSort=untranslated_first"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Len(t, body.ContentEditorQueue.Segments, 1)
}

func TestEditorCatQueueSortOptionsIntegration(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "lang/en-US.json")
	kBeta := mustEditorCatKey(t, scope, fileID, "beta", "Medium text")
	kAlpha := mustEditorCatKey(t, scope, fileID, "alpha", "Hi")
	kGamma := mustEditorCatKey(t, scope, fileID, "gamma", "A much longer source string")

	ctx := t.Context()
	// Set explicit positions and timestamps so every sort mode produces a distinct order.
	_, err := scope.Pool.Exec(ctx, `
		update project_translation_keys set position=1, created_at=now() - interval '3 days', updated_at=now() - interval '3 days' where id=$1;
	`, kBeta)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(ctx, `
		update project_translation_keys set position=2, created_at=now() - interval '2 days', updated_at=now() - interval '1 day' where id=$1;
	`, kAlpha)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(ctx, `
		update project_translation_keys set position=3, created_at=now() - interval '1 day', updated_at=now() - interval '2 days' where id=$1;
	`, kGamma)
	require.NoError(t, err)

	keysForSort := func(queueSort string) []string {
		t.Helper()
		rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=lang%2Fen-US.json&targetLocale=de-DE&queueFilter=all&queueSort="+queueSort), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		keys := make([]string, 0, len(body.ContentEditorQueue.Segments))
		for _, seg := range body.ContentEditorQueue.Segments {
			keys = append(keys, seg.Key)
		}
		return keys
	}

	require.Equal(t, []string{"beta", "alpha", "gamma"}, keysForSort("file_order"))
	require.Equal(t, []string{"gamma", "alpha", "beta"}, keysForSort("file_order_desc"))
	require.Equal(t, []string{"alpha", "beta", "gamma"}, keysForSort("key_asc"))
	require.Equal(t, []string{"gamma", "beta", "alpha"}, keysForSort("key_desc"))
	require.Equal(t, []string{"alpha", "beta", "gamma"}, keysForSort("source_length_asc"))
	require.Equal(t, []string{"gamma", "beta", "alpha"}, keysForSort("source_length_desc"))
	require.Equal(t, []string{"gamma", "alpha", "beta"}, keysForSort("created_desc"))
	require.Equal(t, []string{"beta", "alpha", "gamma"}, keysForSort("created_asc"))
	require.Equal(t, []string{"alpha", "gamma", "beta"}, keysForSort("updated_desc"))
	require.Equal(t, []string{"beta", "gamma", "alpha"}, keysForSort("updated_asc"))
	require.Equal(t, []string{"beta", "alpha", "gamma"}, keysForSort("qa_issues_desc"))
}

func TestEditorCatQueueHiddenStringsExcludedFromUntranslated(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "lang/en-US.json")
	kHidden := mustEditorCatKey(t, scope, fileID, "hidden_untranslated", "Hidden")
	kApproved := mustEditorCatKey(t, scope, fileID, "approved", "Approved")
	kNeedsReview := mustEditorCatKey(t, scope, fileID, "needs_review", "Needs review")
	kUntranslated := mustEditorCatKey(t, scope, fileID, "untranslated", "Untranslated")

	ctx := t.Context()
	for i, id := range []string{kHidden, kApproved, kNeedsReview, kUntranslated} {
		_, err := scope.Pool.Exec(ctx, `update project_translation_keys set position=$1 where id=$2`, i+1, id)
		require.NoError(t, err)
	}
	// Manually hide kHidden (hidden_by_sync_at remains null so it stays in the All queue).
	_, err := scope.Pool.Exec(ctx, `update project_translation_keys set is_hidden=true where id=$1`, kHidden)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(ctx, `
		insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text, status)
		values ($1, $2, $3, 'de-DE', 'Genehmigt', 'approved'),
		       ($1, $2, $4, 'de-DE', 'Zu pruefen', 'draft')
	`, scope.OrganizationID, scope.ProjectID, kApproved, kNeedsReview)
	require.NoError(t, err)

	keysForQuery := func(params string) []string {
		t.Helper()
		rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=lang%2Fen-US.json&targetLocale=de-DE&"+params), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		keys := make([]string, 0, len(body.ContentEditorQueue.Segments))
		for _, seg := range body.ContentEditorQueue.Segments {
			keys = append(keys, seg.Key)
		}
		return keys
	}

	require.Equal(t, []string{"untranslated", "needs_review", "approved", "hidden_untranslated"}, keysForQuery("queueFilter=all&queueSort=untranslated_first"))
	require.Equal(t, []string{"untranslated"}, keysForQuery("queueFilter=untranslated"))
	require.Equal(t, []string{"untranslated"}, keysForQuery("queueFilter=all&queueAdvanced=%7B%22translationStatus%22%3A%22untranslated%22%7D"))
	require.Equal(t, []string{"hidden_untranslated"}, keysForQuery("queueFilter=hidden&queueAdvanced=%7B%22translationStatus%22%3A%22untranslated%22%7D"))
	require.Equal(t, []string{"hidden_untranslated"}, keysForQuery("queueFilter=all&queueAdvanced=%7B%22translationStatus%22%3A%22untranslated%22%2C%22visibility%22%3A%22hidden%22%7D"))
}

func TestEditorCatSetTags(t *testing.T) {
	api, scope := editorCatTestAPI(t, "developer")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	first := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	second := mustEditorCatKey(t, scope, fileID, "bye", "Bye")
	path := editorCatPathFor(scope, "/files/detail/cat/strings/tags")

	rec := editorCatRequestScope(api, scope, http.MethodPost, path, `{"sourcePath":"a.json","externalStringIds":["`+first+`","`+second+`"],"addTags":["release-7","checkout"]}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"updatedCount":2`)
	require.Contains(t, rec.Body.String(), `"tags":["checkout","release-7"]`)

	rec = editorCatRequestScope(api, scope, http.MethodPost, path, `{"sourcePath":"a.json","externalStringIds":["`+first+`"],"addTags":["release-7"],"removeTags":["checkout"]}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"updatedCount":1`)

	queue := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=a.json&targetLocale=fr&queueFilter=all"), "")
	require.Equal(t, http.StatusOK, queue.Code, queue.Body.String())
	var body struct {
		ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
	}
	require.NoError(t, json.Unmarshal(queue.Body.Bytes(), &body))
	tags := map[string][]string{}
	for _, segment := range body.ContentEditorQueue.Segments {
		tags[segment.ExternalStringID] = segment.Tags
	}
	require.Equal(t, []string{"release-7"}, tags[first])
	require.Equal(t, []string{"checkout", "release-7"}, tags[second])

	for _, invalid := range []string{
		`{"sourcePath":"a.json","externalStringIds":["` + first + `"],"addTags":["has space"]}`,
		`{"sourcePath":"a.json","externalStringIds":["` + first + `"]}`,
		`{"sourcePath":"a.json","externalStringIds":[],"addTags":["a"]}`,
	} {
		rec = editorCatRequestScope(api, scope, http.MethodPost, path, invalid)
		require.Equal(t, http.StatusBadRequest, rec.Code, invalid)
	}
}

func TestEditorCatSetTagsNeedsProjectsWrite(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/strings/tags"), `{"sourcePath":"a.json","externalStringIds":["`+keyID+`"],"addTags":["a"]}`)
	require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
	rec = editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/segments/"+keyID+"/design-url"), `{"sourcePath":"a.json","externalStringId":"`+keyID+`","designUrl":"https://example.com"}`)
	require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
	rec = editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/segments/"+keyID+"/context"), `{"sourcePath":"a.json","externalStringId":"`+keyID+`","context":"Checkout button"}`)
	require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
}

func TestEditorCatSetKeyContext(t *testing.T) {
	api, scope := editorCatTestAPI(t, "localization_manager")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	path := editorCatPathFor(scope, "/files/detail/cat/segments/"+keyID+"/context")

	rec := editorCatRequestScope(api, scope, http.MethodPost, path, `{"sourcePath":"a.json","externalStringId":"`+keyID+`","context":"  Checkout button  "}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"context":"Checkout button"`)

	queue := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=a.json&targetLocale=fr&queueFilter=all"), "")
	require.Equal(t, http.StatusOK, queue.Code, queue.Body.String())
	require.Contains(t, queue.Body.String(), `"context":"Checkout button"`)

	rec = editorCatRequestScope(api, scope, http.MethodPost, path, `{"sourcePath":"a.json","externalStringId":"`+keyID+`","context":"`+strings.Repeat("a", keymeta.MaxContextLength+1)+`"}`)
	require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `invalid_context`)

	rec = editorCatRequestScope(api, scope, http.MethodPost, path, `{"sourcePath":"a.json","externalStringId":"`+keyID+`","context":null}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"context":null`)
}

func TestEditorCatSetDesignURL(t *testing.T) {
	api, scope := editorCatTestAPI(t, "localization_manager")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	path := editorCatPathFor(scope, "/files/detail/cat/segments/"+keyID+"/design-url")

	rec := editorCatRequestScope(api, scope, http.MethodPost, path, `{"sourcePath":"a.json","externalStringId":"`+keyID+`","designUrl":" https://www.figma.com/file/abc?node-id=1 "}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"designUrl":"https://www.figma.com/file/abc?node-id=1"`)

	rec = editorCatRequestScope(api, scope, http.MethodPost, path, `{"sourcePath":"a.json","externalStringId":"`+keyID+`","designUrl":"javascript:alert(1)"}`)
	require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())

	rec = editorCatRequestScope(api, scope, http.MethodPost, path, `{"sourcePath":"a.json","externalStringId":"`+keyID+`","designUrl":null}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"designUrl":null`)
}

func TestEditorCatQueueSendsEachRowsTargetStatus(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "locales/en.json")
	mustEditorCatKey(t, scope, fileID, "a.missing", "Missing")
	blankID := mustEditorCatKey(t, scope, fileID, "b.blank", "Blank")
	draftID := mustEditorCatKey(t, scope, fileID, "c.draft", "Draft")
	approvedID := mustEditorCatKey(t, scope, fileID, "d.approved", "Approved")
	otherID := mustEditorCatKey(t, scope, fileID, "e.other", "Other language")
	mustEditorCatTranslation(t, scope, blankID, "fr", "  ", "draft")
	mustEditorCatTranslation(t, scope, draftID, "fr", "Brouillon", "draft")
	mustEditorCatTranslation(t, scope, approvedID, "fr", "Approuvé", "approved")
	mustEditorCatTranslation(t, scope, otherID, "de", "Andere", "approved")

	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=locales/en.json&targetLocale=fr"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	statuses := map[string]string{}
	for _, segment := range body.ContentEditorQueue.Segments {
		require.NotNil(t, segment.TargetStatus, segment.Key)
		statuses[segment.Key] = *segment.TargetStatus
	}
	require.Equal(t, map[string]string{
		"a.missing":  "untranslated",
		"b.blank":    "untranslated",
		"c.draft":    "translated",
		"d.approved": "approved",
		"e.other":    "untranslated",
	}, statuses)
}
