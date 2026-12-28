package main

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"net/url"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
	"github.com/xuri/excelize/v2"
)

func editorCatTranslationDownloadPath(scope *testenv.Scope, sourcePath, locale string) string {
	query := url.Values{}
	if sourcePath != "" {
		query.Set("sourcePath", sourcePath)
	}
	if locale != "" {
		query.Set("locale", locale)
	}
	suffix := "/files/translations/download"
	if encoded := query.Encode(); encoded != "" {
		suffix += "?" + encoded
	}
	return editorCatPathFor(scope, suffix)
}

func mustEditorCatHTMLSource(t *testing.T, api *editorCatAPI, scope *testenv.Scope, sourcePath string, html []byte) string {
	t.Helper()
	return mustEditorCatStoredSource(t, api, scope, sourcePath, html, "text/html")
}

// mustEditorCatStoredSource adds a source file whose latest version stores content.
func mustEditorCatStoredSource(t *testing.T, api *editorCatAPI, scope *testenv.Scope, sourcePath string, content []byte, contentType string) string {
	t.Helper()
	return mustEditorCatStoredSourceOnBranch(t, api, scope, sourcePath, "main", content, contentType)
}

// mustEditorCatStoredSourceOnBranch adds a source file on a version branch whose latest
// version stores content.
func mustEditorCatStoredSourceOnBranch(t *testing.T, api *editorCatAPI, scope *testenv.Scope, sourcePath, branch string, content []byte, contentType string) string {
	t.Helper()
	if api.objects == nil {
		api.objects = visualContextObjectRegistry(t)
	}
	fileID := mustEditorCatSourceFileOnBranch(t, scope, sourcePath, branch)
	storedFileID := "file_" + uuid.NewString()
	key := "editor-cat-html/" + storedFileID
	_, _, err := api.objects.Put(t.Context(), objectstore.PutInput{
		Key: key, Body: bytes.NewReader(content), Size: int64(len(content)), ContentType: contentType,
	})
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `
        insert into stored_files (
            id, organization_id, project_id, role, source_kind,
            storage_provider, storage_key, storage_url, filename, content_type, byte_size, sha256
        ) values ($1,$2,$3,'source','repository_file','r2-primary',$4,$4,$5,$7,$6,'deadbeef')`,
		storedFileID, scope.OrganizationID, scope.ProjectID, key, sourcePath, len(content), contentType)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `
        insert into repository_source_file_versions (
            repository_source_file_id, organization_id, project_id, source_path, stored_file_id
        ) values ($1,$2,$3,$4,$5)`,
		fileID, scope.OrganizationID, scope.ProjectID, sourcePath, storedFileID)
	require.NoError(t, err)
	return fileID
}

func TestEditorCatTranslationDownload(t *testing.T) {
	html := []byte("<html><body><p>Hello</p></body></html>")

	t.Run("writes translated HTML for a keyed file", func(t *testing.T) {
		api, scope := editorCatTestAPI(t, "translator")
		fileID := mustEditorCatHTMLSource(t, api, scope, "pages/home.html", html)
		keyID := mustEditorCatKey(t, scope, fileID, "html.body.p", "Hello")
		mustEditorCatTranslation(t, scope, keyID, "fr", "Bonjour", "approved")

		rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatTranslationDownloadPath(scope, "pages/home.html", "fr"), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.Equal(t, "text/html; charset=utf-8", rec.Header().Get("Content-Type"))
		require.Contains(t, rec.Header().Get("Content-Disposition"), "home.html")
		require.Contains(t, rec.Body.String(), "Bonjour")
		require.NotContains(t, rec.Body.String(), "Hello")
	})

	t.Run("lets members download generated HTML", func(t *testing.T) {
		api, scope := editorCatTestAPI(t, "member")
		fileID := mustEditorCatHTMLSource(t, api, scope, "pages/home.html", html)
		keyID := mustEditorCatKey(t, scope, fileID, "html.body.p", "Hello")
		mustEditorCatTranslation(t, scope, keyID, "fr", "Bonjour", "approved")

		rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatTranslationDownloadPath(scope, "pages/home.html", "fr"), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), "Bonjour")
	})

	t.Run("skips rejected translations and keeps source text", func(t *testing.T) {
		api, scope := editorCatTestAPI(t, "translator")
		fileID := mustEditorCatHTMLSource(t, api, scope, "pages/home.html", html)
		keyID := mustEditorCatKey(t, scope, fileID, "html.body.p", "Hello")
		mustEditorCatTranslation(t, scope, keyID, "fr", "Bonjour", "rejected")

		rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatTranslationDownloadPath(scope, "pages/home.html", "fr"), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), "Hello")
		require.NotContains(t, rec.Body.String(), "Bonjour")
	})

	t.Run("hides a file with no translation keys", func(t *testing.T) {
		api, scope := editorCatTestAPI(t, "translator")
		mustEditorCatHTMLSource(t, api, scope, "pages/home.html", html)

		rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatTranslationDownloadPath(scope, "pages/home.html", "fr"), "")
		requireEditorCatError(t, rec, http.StatusNotFound, "source_file_not_found")
	})

	t.Run("rejects missing query params and unsupported sources", func(t *testing.T) {
		api, scope := editorCatTestAPI(t, "translator")
		mustEditorCatSourceFile(t, scope, "locales/en.json")

		rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatTranslationDownloadPath(scope, "", "fr"), "")
		requireEditorCatError(t, rec, http.StatusBadRequest, "invalid_project_payload")

		rec = editorCatRequestScope(api, scope, http.MethodGet, editorCatTranslationDownloadPath(scope, "pages/home.html", ""), "")
		requireEditorCatError(t, rec, http.StatusBadRequest, "invalid_project_payload")

		rec = editorCatRequestScope(api, scope, http.MethodGet, editorCatTranslationDownloadPath(scope, "locales/en.json", "fr"), "")
		requireEditorCatError(t, rec, http.StatusNotFound, "source_file_not_found")

		rec = editorCatRequestScope(api, scope, http.MethodGet, editorCatTranslationDownloadPath(scope, "pages/missing.html", "fr"), "")
		requireEditorCatError(t, rec, http.StatusNotFound, "source_file_not_found")
	})

	t.Run("reads the file from the requested branch", func(t *testing.T) {
		api, scope := editorCatTestAPI(t, "translator")
		_, err := scope.Pool.Exec(t.Context(), `
            insert into project_branches (organization_id, project_id, name)
            values ($1, $2, 'feature')`, scope.OrganizationID, scope.ProjectID)
		require.NoError(t, err)
		mainID := mustEditorCatHTMLSource(t, api, scope, "pages/home.html", html)
		mainKey := mustEditorCatKey(t, scope, mainID, "html.body.p", "Hello")
		mustEditorCatTranslation(t, scope, mainKey, "fr", "Bonjour", "approved")
		featureID := mustEditorCatStoredSourceOnBranch(t, api, scope, "pages/home.html", "feature", html, "text/html")
		featureKey := mustEditorCatBranchKey(t, scope, featureID, "feature", "html.body.p", "Hello")
		mustEditorCatTranslation(t, scope, featureKey, "fr", "Salut", "approved")

		path := editorCatTranslationDownloadPath(scope, "pages/home.html", "fr")
		rec := editorCatRequestScope(api, scope, http.MethodGet, path+"&branch=feature", "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), "Salut")
		require.NotContains(t, rec.Body.String(), "Bonjour")

		rec = editorCatRequestScope(api, scope, http.MethodGet, path+"&branch=", "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), "Bonjour")

		rec = editorCatRequestScope(api, scope, http.MethodGet, path+"&branch=missing", "")
		requireEditorCatError(t, rec, http.StatusNotFound, "branch_not_found")

		rec = editorCatRequestScope(api, scope, http.MethodGet, path+"&branch=-bad", "")
		requireEditorCatError(t, rec, http.StatusBadRequest, "invalid_branch_name")
	})

	t.Run("hides another workspace's project", func(t *testing.T) {
		api, scope := editorCatTestAPI(t, "translator")
		_, foreignScope := editorCatTestAPI(t, "translator")

		rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(foreignScope, "/files/translations/download?sourcePath=pages/home.html&locale=fr"), "")
		requireEditorCatError(t, rec, http.StatusForbidden, "organization_access_denied")

		rec = editorCatRequestScope(api, scope, http.MethodGet, "/v1/orgs/"+scope.Slug+"/projects/"+foreignScope.ProjectID+"/files/translations/download?sourcePath=pages/home.html&locale=fr", "")
		requireEditorCatError(t, rec, http.StatusNotFound, "project_not_found")
	})
}

func TestEditorCatTranslationDownloadGrantLocales(t *testing.T) {
	html := []byte("<html><body><p>Hello</p></body></html>")
	api, scope := editorCatTestAPI(t, "translator")
	// The project belongs to a team the translator is not in; a grant shares French only.
	theirs := scope.MustTeam(t, "theirs", "Theirs", "")
	_, err := scope.Pool.Exec(t.Context(), `update projects set team_id=$2 where id=$1`, scope.ProjectID, theirs)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `
        insert into project_access_grants (organization_id, project_id, user_id, role, locales)
        values ($1, $2, $3, 'translator', '{fr}')`, scope.OrganizationID, scope.ProjectID, scope.UserID)
	require.NoError(t, err)
	fileID := mustEditorCatHTMLSource(t, api, scope, "pages/home.html", html)
	keyID := mustEditorCatKey(t, scope, fileID, "html.body.p", "Hello")
	mustEditorCatTranslation(t, scope, keyID, "fr", "Bonjour", "approved")
	mustEditorCatTranslation(t, scope, keyID, "de", "Hallo", "approved")

	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatTranslationDownloadPath(scope, "pages/home.html", "fr"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "Bonjour")

	rec = editorCatRequestScope(api, scope, http.MethodGet, editorCatTranslationDownloadPath(scope, "pages/home.html", "de"), "")
	requireEditorCatError(t, rec, http.StatusForbidden, "forbidden")
	require.NotContains(t, rec.Body.String(), "Hallo")
}

func TestEditorCatTranslationDownloadWritesWorkbookThroughImportSettings(t *testing.T) {
	workbook := excelize.NewFile()
	defer func() { _ = workbook.Close() }()
	for cell, value := range map[string]string{
		"A1": "Welcome back", "K1": "Ancien accueil", "T1": "Home banner",
		"A2": "Log in", "K2": "Ancienne connexion", "T2": "Button",
	} {
		require.NoError(t, workbook.SetCellStr("Sheet1", cell, value))
	}
	buffer, err := workbook.WriteToBuffer()
	require.NoError(t, err)

	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatStoredSource(t, api, scope, "copy/strings.xlsx", buffer.Bytes(),
		"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
	_, err = scope.Pool.Exec(t.Context(), `update repository_source_files set import_settings=$2 where id=$1`, fileID,
		`{"excel":{"firstLineContainsHeader":false,"columns":{"source":0,"context":19,"targets":{"fr":10}}}}`)
	require.NoError(t, err)
	keyID := mustEditorCatKey(t, scope, fileID, "Sheet1!1:1", "Welcome back")
	mustEditorCatTranslation(t, scope, keyID, "fr", "Bon retour", "approved")

	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatTranslationDownloadPath(scope, "copy/strings.xlsx", "fr"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())

	written, err := excelize.OpenReader(bytes.NewReader(rec.Body.Bytes()))
	require.NoError(t, err)
	defer func() { _ = written.Close() }()
	for cell, want := range map[string]string{
		"A1": "Welcome back", "K1": "Bon retour", "T1": "Home banner",
		"A2": "Log in", "K2": "Ancienne connexion",
	} {
		got, err := written.GetCellValue("Sheet1", cell)
		require.NoError(t, err)
		require.Equal(t, want, got, cell)
	}
}

func TestEditorCatTranslationDownloadOwningTeamLocales(t *testing.T) {
	html := []byte("<html><body><p>Hello</p></body></html>")
	api, scope := editorCatTestAPI(t, "translator")
	// The translator is in the owning team, which the project limits to French.
	_, err := scope.Pool.Exec(t.Context(), `update projects set owning_team_locales='{fr}' where id=$1`, scope.ProjectID)
	require.NoError(t, err)
	fileID := mustEditorCatHTMLSource(t, api, scope, "pages/home.html", html)
	keyID := mustEditorCatKey(t, scope, fileID, "html.body.p", "Hello")
	mustEditorCatTranslation(t, scope, keyID, "fr", "Bonjour", "approved")
	mustEditorCatTranslation(t, scope, keyID, "de", "Hallo", "approved")

	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatTranslationDownloadPath(scope, "pages/home.html", "fr"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "Bonjour")

	rec = editorCatRequestScope(api, scope, http.MethodGet, editorCatTranslationDownloadPath(scope, "pages/home.html", "de"), "")
	requireEditorCatError(t, rec, http.StatusForbidden, "forbidden")

	// A grant for German adds to the owning team's languages.
	_, err = scope.Pool.Exec(t.Context(), `
        insert into project_access_grants (organization_id, project_id, user_id, role, locales)
        values ($1, $2, $3, 'viewer', '{de}')`, scope.OrganizationID, scope.ProjectID, scope.UserID)
	require.NoError(t, err)
	rec = editorCatRequestScope(api, scope, http.MethodGet, editorCatTranslationDownloadPath(scope, "pages/home.html", "de"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "Hallo")
}

// mustEditorCatSavedTarget saves a translated copy of a whole file for a language, stored at
// savedAt.
func mustEditorCatSavedTarget(t *testing.T, api *editorCatAPI, scope *testenv.Scope, fileID, sourcePath, locale string, content []byte, savedAt time.Time) {
	t.Helper()
	storedFileID := "file_" + uuid.NewString()
	key := "editor-cat-saved/" + storedFileID
	_, _, err := api.objects.Put(t.Context(), objectstore.PutInput{
		Key: key, Body: bytes.NewReader(content), Size: int64(len(content)), ContentType: "text/markdown",
	})
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `
        insert into stored_files (
            id, organization_id, project_id, role, source_kind,
            storage_provider, storage_key, storage_url, filename, content_type, byte_size, sha256, created_at
        ) values ($1,$2,$3,'source','repository_file','r2-primary',$4,$4,$5,'text/markdown',$6,'deadbeef',$7)`,
		storedFileID, scope.OrganizationID, scope.ProjectID, key, sourcePath, len(content), savedAt)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `
        insert into project_image_variants (
            organization_id, project_id, repository_source_file_id, source_path, target_locale, status, stored_file_id
        ) values ($1, $2, $3, $4, $5, 'draft', $6)`,
		scope.OrganizationID, scope.ProjectID, fileID, sourcePath, locale, storedFileID)
	require.NoError(t, err)
}

func TestEditorCatTranslationDownloadMarkdown(t *testing.T) {
	source := []byte("# Welcome\n\nRead the guide first.\n")
	saved := []byte("# Bienvenue (saved)\n\nLisez d'abord le guide (saved).\n")
	entries, err := translationfileparser.NewDefaultStrategy().Parse("guide.md", source)
	require.NoError(t, err)
	french := map[string]string{"Welcome": "Bienvenue", "Read the guide first.": "Lisez d'abord le guide."}
	savedAt := time.Now().Add(-time.Hour).Truncate(time.Millisecond)

	// setUp adds the file with a key per paragraph, and a translation for each text in
	// translated, changed at changedAt.
	setUp := func(t *testing.T, translated []string, changedAt time.Time) (*editorCatAPI, *testenv.Scope, string) {
		api, scope := editorCatTestAPI(t, "translator")
		fileID := mustEditorCatStoredSource(t, api, scope, "docs/guide.md", source, "text/markdown")
		for key, text := range entries {
			keyID := mustEditorCatKey(t, scope, fileID, key, text)
			if !slices.Contains(translated, text) {
				continue
			}
			id := mustEditorCatTranslation(t, scope, keyID, "fr", french[text], "draft")
			_, err := scope.Pool.Exec(t.Context(), `update project_translations set updated_at=$2 where id=$1`, id, changedAt)
			require.NoError(t, err)
		}
		return api, scope, fileID
	}
	download := func(api *editorCatAPI, scope *testenv.Scope) string {
		rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatTranslationDownloadPath(scope, "docs/guide.md", "fr"), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.Equal(t, "text/markdown; charset=utf-8", rec.Header().Get("Content-Type"))
		return rec.Body.String()
	}
	all := []string{"Welcome", "Read the guide first."}

	t.Run("writes the strings into the source, keeping untranslated paragraphs", func(t *testing.T) {
		api, scope, _ := setUp(t, []string{"Welcome"}, time.Now())
		require.Equal(t, "# Bienvenue\n\nRead the guide first.\n", download(api, scope))
	})

	t.Run("keeps the saved copy until a string changes after it", func(t *testing.T) {
		api, scope, fileID := setUp(t, all, savedAt.Add(-time.Minute))
		mustEditorCatSavedTarget(t, api, scope, fileID, "docs/guide.md", "fr", saved, savedAt)
		require.Equal(t, string(saved), download(api, scope))
	})

	t.Run("keeps the saved copy while the strings leave paragraphs untranslated", func(t *testing.T) {
		api, scope, fileID := setUp(t, []string{"Welcome"}, savedAt.Add(time.Minute))
		mustEditorCatSavedTarget(t, api, scope, fileID, "docs/guide.md", "fr", saved, savedAt)
		require.Equal(t, string(saved), download(api, scope))
	})

	t.Run("writes the strings once they change after the saved copy and cover the file", func(t *testing.T) {
		api, scope, fileID := setUp(t, all, savedAt.Add(time.Minute))
		mustEditorCatSavedTarget(t, api, scope, fileID, "docs/guide.md", "fr", saved, savedAt)
		require.Equal(t, "# Bienvenue\n\nLisez d'abord le guide.\n", download(api, scope))
	})

	t.Run("serves the saved copy of a file with no strings", func(t *testing.T) {
		api, scope := editorCatTestAPI(t, "translator")
		fileID := mustEditorCatStoredSource(t, api, scope, "docs/guide.md", source, "text/markdown")
		mustEditorCatSavedTarget(t, api, scope, fileID, "docs/guide.md", "fr", saved, savedAt)
		require.Equal(t, string(saved), download(api, scope))
	})
}

func TestEditorCatTranslationDownloadStringAndTextFiles(t *testing.T) {
	for _, tc := range []struct {
		sourcePath, source, want string
	}{
		{"docs/notes.txt", "Hello\n\nGoodbye\n", "Bonjour\n\nGoodbye\n"},
		{"docs/guide.adoc", "Hello\n\nGoodbye\n", "Bonjour\n\nGoodbye\n"},
		{"docs/guide.markdown", "Hello\n\nGoodbye\n", "Bonjour\n\nGoodbye\n"},
		{"locales/en.json", "{\n  \"a\": \"Hello\",\n  \"b\": \"Goodbye\"\n}\n", "{\n  \"a\": \"Bonjour\",\n  \"b\": \"Goodbye\"\n}\n"},
		{"video/captions.srt", "1\n00:00:01,000 --> 00:00:02,000\nHello\n", "1\n00:00:01,000 --> 00:00:02,000\nBonjour\n"},
	} {
		t.Run(tc.sourcePath, func(t *testing.T) {
			api, scope := editorCatTestAPI(t, "translator")
			fileID := mustEditorCatStoredSource(t, api, scope, tc.sourcePath, []byte(tc.source), "text/plain")
			entries, err := translationfileparser.NewDefaultStrategy().Parse(tc.sourcePath, []byte(tc.source))
			require.NoError(t, err)
			for key, text := range entries {
				keyID := mustEditorCatKey(t, scope, fileID, key, text)
				if text == "Hello" {
					mustEditorCatTranslation(t, scope, keyID, "fr", "Bonjour", "draft")
				}
			}
			rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatTranslationDownloadPath(scope, tc.sourcePath, "fr"), "")
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			require.Equal(t, tc.want, rec.Body.String())
		})
	}

	t.Run("answers not found for a format it cannot write", func(t *testing.T) {
		api, scope := editorCatTestAPI(t, "translator")
		fileID := mustEditorCatStoredSource(t, api, scope, "art/welcome.lottie", []byte("PK"), "application/zip")
		mustEditorCatKey(t, scope, fileID, "layers[0].t.d.k[0].s.t", "Hello")
		rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatTranslationDownloadPath(scope, "art/welcome.lottie", "fr"), "")
		requireEditorCatError(t, rec, http.StatusNotFound, "translation_file_unavailable")
	})
}

func TestEditorCatPDFTranslationDownload(t *testing.T) {
	const sourcePath = "docs/brochure.pdf"
	pdf, err := translationfileparser.FixtureSingleBlockPDF()
	require.NoError(t, err)
	entries, err := translationfileparser.ReadPDFEntries(pdf)
	require.NoError(t, err)
	require.Len(t, entries, 1)
	setup := func(t *testing.T) (*editorCatAPI, *testenv.Scope, string) {
		api, scope := editorCatTestAPI(t, "translator")
		fileID := mustEditorCatStoredSource(t, api, scope, sourcePath, pdf, "application/pdf")
		return api, scope, mustEditorCatKey(t, scope, fileID, entries[0].Key, entries[0].Text)
	}
	download := func(api *editorCatAPI, scope *testenv.Scope) *httptest.ResponseRecorder {
		return editorCatRequestScope(api, scope, http.MethodGet, editorCatTranslationDownloadPath(scope, sourcePath, "fr"), "")
	}
	text := func(t *testing.T, content []byte) string {
		t.Helper()
		read, err := translationfileparser.ReadPDFEntries(content)
		require.NoError(t, err)
		var out strings.Builder
		for _, entry := range read {
			out.WriteString(entry.Text + "\n")
		}
		return out.String()
	}

	t.Run("writes the translation into the PDF", func(t *testing.T) {
		api, scope, keyID := setup(t)
		mustEditorCatTranslation(t, scope, keyID, "fr", "Bloc de test", "approved")
		rec := download(api, scope)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.Equal(t, "application/pdf", rec.Header().Get("Content-Type"))
		require.Contains(t, rec.Header().Get("Content-Disposition"), "brochure.pdf")
		require.Empty(t, rec.Header().Get("X-Hyperlocalise-Overflow-Keys"))
		require.Contains(t, text(t, rec.Body.Bytes()), "Bloc de test")
		require.NotContains(t, text(t, rec.Body.Bytes()), entries[0].Text)
	})

	t.Run("keeps the source text of a rejected translation", func(t *testing.T) {
		api, scope, keyID := setup(t)
		mustEditorCatTranslation(t, scope, keyID, "fr", "Bloc de test", "rejected")
		rec := download(api, scope)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.Contains(t, text(t, rec.Body.Bytes()), entries[0].Text)
	})

	t.Run("names the text that does not fit", func(t *testing.T) {
		api, scope, keyID := setup(t)
		mustEditorCatTranslation(t, scope, keyID, "fr", strings.Repeat("anticonstitutionnellement ", 40), "approved")
		rec := download(api, scope)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.Equal(t, entries[0].Key, rec.Header().Get("X-Hyperlocalise-Overflow-Keys"))
	})

	t.Run("says when it cannot write the script", func(t *testing.T) {
		api, scope, keyID := setup(t)
		mustEditorCatTranslation(t, scope, keyID, "fr", "مرحبا", "approved")
		requireEditorCatError(t, download(api, scope), http.StatusUnprocessableEntity, "pdf_script_unsupported")
	})

	t.Run("writes a scan as plain pages", func(t *testing.T) {
		scan, err := translationfileparser.FixtureScannedPDF(1)
		require.NoError(t, err)
		api, scope := editorCatTestAPI(t, "translator")
		fileID := mustEditorCatStoredSource(t, api, scope, sourcePath, scan, "application/pdf")
		keyID := mustEditorCatKey(t, scope, fileID, "page-1#1", "Rental agreement")
		mustEditorCatKey(t, scope, fileID, "page-1#2", "Signed in Sydney")
		mustEditorCatTranslation(t, scope, keyID, "fr", "Contrat de location", "approved")
		// The text was read for another copy of the same file, such as one on another branch.
		copyID := "file_copy_" + scope.OrganizationID
		_, err = api.Pool.Exec(t.Context(), `
			insert into stored_files (id, organization_id, project_id, role, source_kind, storage_provider,
				storage_key, storage_url, filename, content_type, byte_size, sha256)
			select $1, f.organization_id, f.project_id, f.role, f.source_kind, f.storage_provider,
				$1, $1, f.filename, f.content_type, f.byte_size, f.sha256
			from stored_files f where f.organization_id = $2 limit 1`, copyID, scope.OrganizationID)
		require.NoError(t, err)
		_, err = api.Pool.Exec(t.Context(), `
			insert into scanned_pdf_texts (stored_file_id, organization_id, sha256, pages)
			select id, organization_id, sha256, '[["Rental agreement", "Signed in Sydney"]]' from stored_files where id = $1`, copyID)
		require.NoError(t, err)
		rec := download(api, scope)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		written := text(t, rec.Body.Bytes())
		require.Contains(t, written, "Contrat de location")
		require.NotContains(t, written, "Rental agreement")
		require.Contains(t, written, "Signed in Sydney")
	})

	t.Run("needs a file with strings and content", func(t *testing.T) {
		api, scope := editorCatTestAPI(t, "translator")
		requireEditorCatError(t, download(api, scope), http.StatusNotFound, "source_file_not_found")
		fileID := mustEditorCatSourceFile(t, scope, sourcePath)
		requireEditorCatError(t, download(api, scope), http.StatusNotFound, "source_file_not_found")
		mustEditorCatKey(t, scope, fileID, entries[0].Key, entries[0].Text)
		requireEditorCatError(t, download(api, scope), http.StatusNotFound, "source_content_not_found")
	})
}
