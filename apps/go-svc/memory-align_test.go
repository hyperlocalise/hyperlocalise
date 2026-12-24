package main

import (
	"bytes"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/filealign"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

type alignTestFile struct{ name, content string }

func alignRequest(t *testing.T, api *memoryAPI, scope *testenv.Scope, memoryID string, source, target alignTestFile, fields map[string]string) *httptest.ResponseRecorder {
	t.Helper()
	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	for field, file := range map[string]alignTestFile{"source": source, "target": target} {
		part, err := writer.CreateFormFile(field, file.name)
		require.NoError(t, err)
		_, err = part.Write([]byte(file.content))
		require.NoError(t, err)
	}
	for name, value := range fields {
		require.NoError(t, writer.WriteField(name, value))
	}
	require.NoError(t, writer.Close())

	mux := http.NewServeMux()
	api.register(mux, stubSessionVerifier{claims: AuthClaims{UserID: scope.WorkOSUserID}})
	req := httptest.NewRequest(http.MethodPost, scope.OrgPath("/translation-memories/"+memoryID+"/entries/align"), &body)
	req.Header.Set("Content-Type", writer.FormDataContentType())
	req.AddCookie(&http.Cookie{Name: workOSSessionCookieName, Value: "session"})
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	return rec
}

func TestAlignMemoryFiles(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	memoryID := createAlignTestMemory(t, api, scope)
	locales := map[string]string{"sourceLocale": "en_US", "targetLocale": "fr-FR"}
	en := alignTestFile{"en.json", `{"title":"Welcome"}`}

	rec := alignRequest(t, api, scope, memoryID, en, alignTestFile{"fr.json", `{"title":"Bienvenue"}`}, locales)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var answer struct {
		SourceLocale string          `json:"sourceLocale"`
		Rows         []filealign.Row `json:"rows"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &answer))
	require.Equal(t, "en-US", answer.SourceLocale)
	require.Equal(t, []filealign.Row{{Key: "title", Source: "Welcome", Target: "Bienvenue"}}, answer.Rows)
	var entries int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from memory_entries where memory_id=$1`, memoryID).Scan(&entries))
	require.Zero(t, entries, "aligning saves nothing")

	// Larger than the limit of the other memory routes, which send JSON.
	large := alignTestFile{"fr.json", `{"title":"` + strings.Repeat("a", memoryBodyLimit+1) + `"}`}
	require.Equal(t, http.StatusOK, alignRequest(t, api, scope, memoryID, en, large, locales).Code)

	for name, test := range map[string]struct {
		target alignTestFile
		fields map[string]string
		status int
		code   string
	}{
		"too large":        {alignTestFile{"fr.json", strings.Repeat(" ", memoryAlignMaxFileBytes+1)}, locales, 413, "memory_align_file_too_large"},
		"different kinds":  {alignTestFile{"fr.md", "Bienvenue"}, locales, 422, "memory_align_different_kinds"},
		"unsupported":      {alignTestFile{"fr.exe", "x"}, locales, 422, "memory_align_unsupported"},
		"damaged":          {alignTestFile{"fr.json", "{"}, locales, 422, "memory_align_unreadable"},
		"no text":          {alignTestFile{"fr.json", "{}"}, locales, 422, "memory_align_no_text"},
		"no language":      {alignTestFile{"fr.json", "{}"}, map[string]string{"sourceLocale": "en-US"}, 400, "invalid_locale"},
		"same language":    {alignTestFile{"fr.json", "{}"}, map[string]string{"sourceLocale": "en-US", "targetLocale": "en-us"}, 400, "memory_align_same_locale"},
		"unknown splitter": {alignTestFile{"fr.json", "{}"}, map[string]string{"sourceLocale": "en-US", "targetLocale": "fr", "segmentation": "word"}, 400, "invalid_memory_payload"},
	} {
		t.Run(name, func(t *testing.T) {
			rec := alignRequest(t, api, scope, memoryID, en, test.target, test.fields)
			require.Equal(t, test.status, rec.Code, rec.Body.String())
			require.Contains(t, rec.Body.String(), test.code)
		})
	}
}

func TestAlignMemoryFilesNeedsImportAccess(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	memoryID := createAlignTestMemory(t, api, scope)
	api.membership = scope.Membership("translator")
	rec := alignRequest(t, api, scope, memoryID,
		alignTestFile{"en.json", `{"a":"Welcome"}`}, alignTestFile{"fr.json", `{"a":"Bienvenue"}`},
		map[string]string{"sourceLocale": "en-US", "targetLocale": "fr-FR"})
	require.Contains(t, []int{http.StatusForbidden, http.StatusNotFound}, rec.Code, rec.Body.String())
}

func createAlignTestMemory(t *testing.T, api *memoryAPI, scope *testenv.Scope) string {
	t.Helper()
	rec := memoryRequest(api, scope, http.MethodPost, scope.OrgPath("/translation-memories"), `{"name":"Old guides"}`)
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var created struct {
		Memory struct {
			ID string `json:"id"`
		} `json:"memory"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &created))
	require.NotEmpty(t, created.Memory.ID, rec.Body.String())
	return created.Memory.ID
}
