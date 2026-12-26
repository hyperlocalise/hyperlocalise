package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

type knowledgeFilesFixture struct {
	*automationFixture
	store        objectstore.Store
	automationID string
	path         string
}

func newKnowledgeFilesFixture(t *testing.T) *knowledgeFilesFixture {
	t.Helper()
	testenv.Require(t)
	t.Setenv("WORKOS_COOKIE_PASSWORD", strings.Repeat("a", 32))
	f := &knowledgeFilesFixture{automationFixture: newAutomationFixture(t, "admin")}
	f.api.storedFiles, f.store, _ = newStoredFileTestService(t, f.scope.Pool)
	f.api.knowledgeText = newAutomationKnowledgeExtractor()
	t.Cleanup(func() { _ = f.api.knowledgeText.Close() })
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `
        insert into workspace_automations (organization_id, name, instructions, trigger_config, repository_target, tool_config)
        values ($1, 'Answer refunds', 'Answer.', '{"mode":"manual"}', '{"kind":"none"}', '{}') returning id::text`,
		f.scope.OrganizationID).Scan(&f.automationID))
	f.path = f.scope.OrgPath("/automations/" + f.automationID + "/knowledge-files")
	return f
}

// upload puts a file where a browser's signed upload would, and gives its uploadId.
func (f *knowledgeFilesFixture) upload(t *testing.T, filename, content string, overrides func(*uploadToken)) string {
	t.Helper()
	key := "staged/" + uuid.NewString()
	putStoredFileTestObject(t, f.store, key, content)
	_, uploadID := uploadTestToken(t, func(token *uploadToken) {
		token.Nonce, token.Key, token.Size = uuid.NewString(), key, int64(len(content))
		token.OrganizationID, token.UserID, token.ProjectID = f.scope.OrganizationID, f.scope.UserID, ""
		token.Purpose, token.Filename, token.ContentType = uploadPurposeAutomationFile, filename, "text/plain"
		token.ExpiresAt = time.Now().Add(time.Hour).Unix()
		if overrides != nil {
			overrides(token)
		}
	})
	return `{"uploadId":"` + uploadID + `"}`
}

func (f *knowledgeFilesFixture) storedFiles(t *testing.T) int {
	t.Helper()
	var count int
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(),
		`select count(*) from stored_files where organization_id = $1 and source_kind = 'automation_knowledge'`,
		f.scope.OrganizationID).Scan(&count))
	return count
}

func TestAutomationKnowledgeFiles(t *testing.T) {
	f := newKnowledgeFilesFixture(t)

	added := f.request(http.MethodPost, f.path, f.upload(t, "Refunds.TXT", "Refunds take 5 días.", nil))
	require.Equal(t, http.StatusCreated, added.Code, added.Body.String())
	var answer struct {
		KnowledgeFile automationKnowledgeFile `json:"knowledgeFile"`
	}
	require.NoError(t, json.Unmarshal(added.Body.Bytes(), &answer))
	require.Equal(t, "Refunds.TXT", answer.KnowledgeFile.Filename)
	require.Equal(t, 20, answer.KnowledgeFile.ExtractedCharacterCount)
	require.EqualValues(t, 21, answer.KnowledgeFile.ByteSize)

	var text string
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(),
		`select extracted_text from workspace_automation_knowledge_files where id = $1`, answer.KnowledgeFile.ID).Scan(&text))
	require.Equal(t, "Refunds take 5 días.", text)

	list := f.request(http.MethodGet, f.path, "")
	require.Equal(t, http.StatusOK, list.Code)
	require.Contains(t, list.Body.String(), `"filename":"Refunds.TXT"`)
	require.NotContains(t, list.Body.String(), "días")

	require.Equal(t, http.StatusNoContent, f.request(http.MethodDelete, f.path+"/"+answer.KnowledgeFile.ID, "").Code)
	require.Equal(t, http.StatusNotFound, f.request(http.MethodDelete, f.path+"/"+answer.KnowledgeFile.ID, "").Code)
	require.JSONEq(t, `{"knowledgeFiles":[]}`, f.request(http.MethodGet, f.path, "").Body.String())
	require.Zero(t, f.storedFiles(t))
}

func TestAutomationKnowledgeFileWithoutTextIsKept(t *testing.T) {
	f := newKnowledgeFilesFixture(t)
	added := f.request(http.MethodPost, f.path, f.upload(t, "empty.md", "   \n", nil))
	require.Equal(t, http.StatusCreated, added.Code, added.Body.String())
	require.Contains(t, added.Body.String(), `"extractedCharacterCount":0`)
}

func TestAutomationKnowledgeFileRefusals(t *testing.T) {
	f := newKnowledgeFilesFixture(t)
	for _, tc := range []struct {
		name, body string
		status     int
		code       string
	}{
		{"file type", f.upload(t, "logo.svg", "<svg/>", nil), 400, "unsupported_knowledge_file"},
		{"not what its name says", f.upload(t, "notes.pdf", "\x00\x01\x02\x03", nil), 400, "unsupported_knowledge_file"},
		{"upload for something else", f.upload(t, "a.txt", "text", func(token *uploadToken) { token.Purpose = uploadPurposeConversation }), 400, "invalid_upload"},
		{"another person's upload", f.upload(t, "a.txt", "text", func(token *uploadToken) { token.UserID = uuid.NewString() }), 400, "invalid_upload"},
		{"no upload", `{}`, 400, "invalid_upload"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got := f.request(http.MethodPost, f.path, tc.body)
			require.Equal(t, tc.status, got.Code, got.Body.String())
			require.Contains(t, got.Body.String(), tc.code)
		})
	}
	require.Zero(t, f.storedFiles(t), "a refused file is not kept")

	other := f.scope.OrgPath("/automations/" + uuid.NewString() + "/knowledge-files")
	require.Equal(t, http.StatusNotFound, f.request(http.MethodGet, other, "").Code)
}

func TestAutomationKnowledgeFileLimit(t *testing.T) {
	f := newKnowledgeFilesFixture(t)
	for i := range automationKnowledgeMaxFiles {
		got := f.request(http.MethodPost, f.path, f.upload(t, fmt.Sprintf("%d.txt", i), "text", nil))
		require.Equal(t, http.StatusCreated, got.Code, got.Body.String())
	}
	got := f.request(http.MethodPost, f.path, f.upload(t, "one-more.txt", "text", nil))
	require.Equal(t, http.StatusConflict, got.Code)
	require.Contains(t, got.Body.String(), "knowledge_file_limit_reached")
	require.Equal(t, automationKnowledgeMaxFiles, f.storedFiles(t))
}
