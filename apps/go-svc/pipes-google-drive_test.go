package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
	"github.com/workos/workos-go/v11"
)

const (
	driveDocxMIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
	driveDocMIME  = "application/vnd.google-apps.document"
)

// driveHTTPFunc answers each Drive request on its own, for calls that make more than one.
type driveHTTPFunc func(*http.Request) (int, string)

func (fn driveHTTPFunc) Do(req *http.Request) (*http.Response, error) {
	status, body := fn(req)
	return &http.Response{
		StatusCode: status,
		Body:       io.NopCloser(strings.NewReader(body)),
		Header:     make(http.Header),
		Request:    req,
	}, nil
}

var driveTestActor = pipesActor{organizationID: "org", workosOrganizationID: "org_1", workosUserID: "user_1", role: "admin"}

func driveRequest(method, path, body string) *http.Request {
	return httptest.NewRequest(method, path, strings.NewReader(body))
}

func encodeDriveResponse(t *testing.T, value any) string {
	t.Helper()
	encoded, err := json.Marshal(value)
	require.NoError(t, err)
	return string(encoded)
}

// The cases mirror src/lib/google-drive/file-classification.test.ts in the web app.
func TestClassifyGoogleDriveItem(t *testing.T) {
	size := func(value int64) *int64 { return &value }
	tests := []struct {
		label  string
		item   googleDriveItem
		status string
		detail string
	}{
		{"folder", googleDriveItem{name: "en", mimeType: googleDriveFolderMIME, hideTranslationOutputs: true}, "folder", ""},
		{"Google Doc", googleDriveItem{name: "Brief", mimeType: driveDocMIME}, "supported", "docx"},
		{"Google Sheet", googleDriveItem{name: "Budget", mimeType: "application/vnd.google-apps.spreadsheet"}, "supported", "xlsx"},
		{"Google Slides", googleDriveItem{name: "Kickoff", mimeType: "application/vnd.google-apps.presentation"}, "supported", "pptx"},
		{"PDF", googleDriveItem{name: "brief.pdf", mimeType: "application/pdf"}, "supported", "pdf"},
		{"PDF by extension", googleDriveItem{name: "report.pdf", mimeType: "application/octet-stream"}, "supported", "pdf"},
		{"Office file", googleDriveItem{name: "overview.docx", mimeType: driveDocxMIME}, "supported", "docx"},
		{"text file", googleDriveItem{name: "ascii-art.txt", mimeType: "text/plain"}, "supported", "txt"},
		{"text by extension", googleDriveItem{name: "notes.txt", mimeType: "application/octet-stream"}, "supported", "txt"},
		{"text without extension", googleDriveItem{name: "readme", mimeType: "text/plain"}, "supported", "txt"},
		{"text with charset", googleDriveItem{name: "readme", mimeType: "Text/Plain; charset=utf-8"}, "supported", "txt"},
		{"dotfile text", googleDriveItem{name: ".gitignore", mimeType: "text/plain"}, "supported", "txt"},
		{"markdown as text", googleDriveItem{name: "guide.md", mimeType: "text/plain"}, "supported", "markdown"},
		{"captions as text", googleDriveItem{name: "captions.srt", mimeType: "text/plain"}, "supported", "srt"},
		{"upper case extension", googleDriveItem{name: "GUIDE.MD", mimeType: "text/markdown"}, "supported", "markdown"},
		{"prefix output", googleDriveItem{name: "[fr] Report.docx", mimeType: driveDocxMIME, hideTranslationOutputs: true}, "skipped", "translation_output"},
		{"suffix output", googleDriveItem{name: "Report [fr].docx", mimeType: driveDocxMIME, hideTranslationOutputs: true}, "skipped", "translation_output"},
		{"underscore output", googleDriveItem{name: "Report_fr.docx", mimeType: driveDocxMIME, hideTranslationOutputs: true}, "skipped", "translation_output"},
		{"output shown", googleDriveItem{name: "[vi-VN] guide.md", mimeType: "text/markdown"}, "supported", "markdown"},
		{"too large", googleDriveItem{name: "overview.docx", mimeType: driveDocxMIME, size: size(googleDriveMaxFileBytes + 1)}, "skipped", "file_too_large"},
		{"too deep", googleDriveItem{name: "overview.docx", mimeType: driveDocxMIME, folderDepth: googleDriveMaxFolderDepth + 1}, "skipped", "folder_depth_exceeded"},
		{"at both limits", googleDriveItem{name: "overview.docx", mimeType: driveDocxMIME, size: size(googleDriveMaxFileBytes), folderDepth: googleDriveMaxFolderDepth}, "supported", "docx"},
		{"Google Form", googleDriveItem{name: "Survey", mimeType: "application/vnd.google-apps.form"}, "skipped", "unsupported_google_app"},
		{"shortcut", googleDriveItem{name: "Brief", mimeType: "application/vnd.google-apps.shortcut"}, "skipped", "unsupported_shortcut"},
		{"archive by extension", googleDriveItem{name: "all.tar.gz", mimeType: "application/gzip"}, "skipped", "unsupported_archive"},
		{"archive by type", googleDriveItem{name: "all", mimeType: "application/zip"}, "skipped", "unsupported_archive"},
		{"unknown extension", googleDriveItem{name: "song.mp3", mimeType: "audio/mpeg"}, "skipped", "unsupported_extension"},
		{"no extension", googleDriveItem{name: "song", mimeType: "audio/mpeg"}, "skipped", "unsupported_extension"},
	}
	for _, tt := range tests {
		t.Run(tt.label, func(t *testing.T) {
			got := classifyGoogleDriveItem(tt.item)
			require.Equal(t, tt.status, got.Status)
			require.Equal(t, tt.detail, got.IngestFormat+got.Reason)
		})
	}
}

// The cases mirror src/lib/google-drive/translation-filename.test.ts in the web app. Every expected
// value was checked against the browser's Intl.
func TestIsNamedTranslationOutputFile(t *testing.T) {
	tests := map[string]bool{
		"[fr] Report.docx":        true,
		"Report [fr].docx":        true,
		"Report [fr]":             true,
		"Report_fr.docx":          true,
		"Report_pt-BR.docx":       true,
		"[pt_BR] Report.docx":     true,
		"[zh-Hant-TW] Report":     true,
		"  [fr] Report.docx  ":    true,
		"[xyz] Report.docx":       true, // well formed, though no such language exists
		"Report_xyz.docx":         false,
		"Report_fra.docx":         true, // the three-letter code for fr
		"Report_fil.docx":         false,
		"Report_fil-PH.docx":      true,
		"Report_tl.docx":          false,
		"Report_notes.docx":       false,
		"Report_en-notes.docx":    true,
		"Report_final-v2.docx":    false,
		"[draft] Report.docx":     false,
		"[fr]Report.docx":         false,
		"[fr] ":                   false,
		"_fr.docx":                false,
		"en":                      false,
		"fr":                      false,
		"Report.docx":             false,
		"Report_.docx":            false,
		"Report_en-u-ca-buddhist": true,
		"Report_en-u":             false,
		"Report_en-x-a":           true,
	}
	for name, want := range tests {
		require.Equalf(t, want, isNamedTranslationOutputFile(name), "name %q", name)
	}
}

func TestParseDriveLocaleTagRejectsMalformedTags(t *testing.T) {
	for _, raw := range []string{"", "e", "abcd", "en-", "en--US", "en-US-GB", "zh-min-nan", "en-rozaj-rozaj", "en-a-bb-a-cc", "en-123456789"} {
		_, ok := parseDriveLocaleTag(raw)
		require.Falsef(t, ok, "tag %q", raw)
	}
}

func TestParseGoogleDriveChildrenQuery(t *testing.T) {
	query, err := parseGoogleDriveChildrenQuery(url.Values{
		"folderId": {" folder "}, "driveId": {"root"}, "includeFiles": {"true"}, "showTranslations": {"true"}, "depth": {"10"}, "pageToken": {" next "},
	})
	require.NoError(t, err)
	require.Equal(t, googleDriveChildrenQuery{folderID: "folder", pageToken: "next", includeFiles: true, showTranslations: true, depth: 10}, query)

	query, err = parseGoogleDriveChildrenQuery(url.Values{"folderId": {"root"}, "driveId": {"drive-1"}})
	require.NoError(t, err)
	require.Equal(t, googleDriveChildrenQuery{folderID: "root", driveID: "drive-1"}, query)

	for _, values := range []url.Values{
		{},
		{"folderId": {"  "}},
		{"folderId": {"root"}, "includeFiles": {"yes"}},
		{"folderId": {"root"}, "showTranslations": {"yes"}},
		{"folderId": {"root"}, "showTranslations": {""}},
		{"folderId": {"root"}, "depth": {"-1"}},
		{"folderId": {"root"}, "depth": {"11"}},
		{"folderId": {"root"}, "depth": {"1.5"}},
	} {
		_, err := parseGoogleDriveChildrenQuery(values)
		requirePipesFailure(t, err, http.StatusBadRequest, "invalid_query")
	}
}

func TestEscapeGoogleDriveQueryEscapesBackslashes(t *testing.T) {
	require.Equal(t, `a\\\' or name=\'x`, escapeGoogleDriveQuery(`a\' or name='x`))
}

func TestListGoogleDriveChildren(t *testing.T) {
	files := encodeDriveResponse(t, map[string]any{
		"nextPageToken": "page-2",
		"files": []map[string]any{
			{"id": "folder-en", "name": "en", "mimeType": googleDriveFolderMIME, "modifiedTime": "2026-01-02T03:04:05.000Z"},
			{"id": "file-prefix", "name": "[vi-VN] overview.docx", "mimeType": driveDocxMIME, "size": "100"},
			{"id": "doc", "name": " Brief ", "mimeType": driveDocMIME},
			{"id": "zip", "name": "all.zip", "mimeType": "application/zip", "size": "2048"},
			{"id": "", "name": "No id", "mimeType": driveDocMIME},
			{"id": "no-name", "mimeType": driveDocMIME},
		},
	})
	var sent url.Values
	api := &pipesAPI{accounts: &stubPipesAccounts{}, driveHTTP: driveHTTPFunc(func(req *http.Request) (int, string) {
		require.Equal(t, "Bearer drive-token", req.Header.Get("Authorization"))
		sent = req.URL.Query()
		return http.StatusOK, files
	})}

	value, status, err := api.listGoogleDriveChildren(driveRequest(http.MethodGet, "/?folderId=o%27folder&driveId=drive-9&includeFiles=true&depth=2&pageToken=page-1", ""), driveTestActor)
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, status)
	require.JSONEq(t, `{
		"items": [
			{"id":"folder-en","name":"en","mimeType":"application/vnd.google-apps.folder","size":null,
			 "modifiedTime":"2026-01-02T03:04:05.000Z","isFolder":true,"classification":{"status":"folder"}},
			{"id":"doc","name":"Brief","mimeType":"application/vnd.google-apps.document","size":null,
			 "modifiedTime":null,"isFolder":false,"classification":{"status":"supported","ingestFormat":"docx"}},
			{"id":"zip","name":"all.zip","mimeType":"application/zip","size":2048,
			 "modifiedTime":null,"isFolder":false,"classification":{"status":"skipped","reason":"unsupported_archive"}}
		],
		"nextPageToken": "page-2",
		"truncated": false
	}`, encodeDriveResponse(t, value))
	require.Equal(t, `'o\'folder' in parents and trashed=false`, sent.Get("q"))
	require.Equal(t, "drive", sent.Get("corpora"))
	require.Equal(t, "drive-9", sent.Get("driveId"))
	require.Equal(t, "page-1", sent.Get("pageToken"))
	require.Equal(t, "true", sent.Get("includeItemsFromAllDrives"))

	value, _, err = api.listGoogleDriveChildren(driveRequest(http.MethodGet, "/?folderId=root&driveId=root&includeFiles=true&showTranslations=true", ""), driveTestActor)
	require.NoError(t, err)
	items := value.(map[string]any)["items"].([]googleDriveChild)
	require.Len(t, items, 4)
	require.Equal(t, googleDriveClassification{Status: "supported", IngestFormat: "docx"}, items[1].Classification)
	require.Equal(t, "user", sent.Get("corpora"))
	require.False(t, sent.Has("driveId"))
}

// The Iris desktop app sends no includeFiles and offers every item as a folder to open or add.
func TestListGoogleDriveChildrenListsOnlyFoldersByDefault(t *testing.T) {
	for _, query := range []string{"folderId=root", "folderId=root&includeFiles=false"} {
		var sent url.Values
		api := &pipesAPI{accounts: &stubPipesAccounts{}, driveHTTP: driveHTTPFunc(func(req *http.Request) (int, string) {
			sent = req.URL.Query()
			return http.StatusOK, `{"files":[]}`
		})}
		_, _, err := api.listGoogleDriveChildren(driveRequest(http.MethodGet, "/?"+query, ""), driveTestActor)
		require.NoError(t, err)
		require.Equal(t, `'root' in parents and trashed=false and mimeType='application/vnd.google-apps.folder'`, sent.Get("q"))
	}
}

func TestListGoogleDriveChildrenFailures(t *testing.T) {
	call := func(api *pipesAPI, query string) error {
		_, _, err := api.listGoogleDriveChildren(driveRequest(http.MethodGet, "/?"+query, ""), driveTestActor)
		return err
	}
	t.Run("invalid query does not reach WorkOS", func(t *testing.T) {
		accounts := &stubPipesAccounts{}
		requirePipesFailure(t, call(&pipesAPI{accounts: accounts}, "depth=1"), http.StatusBadRequest, "invalid_query")
		require.Empty(t, accounts.tokenParams)
	})
	t.Run("not connected", func(t *testing.T) {
		api := &pipesAPI{accounts: &stubPipesAccounts{accessTokenErr: &workos.APIError{StatusCode: http.StatusNotFound}}}
		requirePipesFailure(t, call(api, "folderId=root"), http.StatusNotFound, "pipes_not_connected")
	})
	t.Run("Drive refuses", func(t *testing.T) {
		api := &pipesAPI{accounts: &stubPipesAccounts{}, driveHTTP: &stubDriveHTTP{status: http.StatusForbidden, body: `{}`}}
		requirePipesFailure(t, call(api, "folderId=root"), http.StatusServiceUnavailable, "google_drive_api_error")
	})
	t.Run("unreadable answer", func(t *testing.T) {
		api := &pipesAPI{accounts: &stubPipesAccounts{}, driveHTTP: &stubDriveHTTP{body: `<html>`}}
		requirePipesFailure(t, call(api, "folderId=root"), http.StatusServiceUnavailable, "google_drive_api_error")
	})
	t.Run("API not enabled", func(t *testing.T) {
		api := &pipesAPI{accounts: &stubPipesAccounts{}, driveHTTP: &stubDriveHTTP{
			status: http.StatusForbidden, body: `{"error":{"errors":[{"reason":"accessNotConfigured"}]}}`,
		}}
		requirePipesFailure(t, call(api, "folderId=root"), http.StatusServiceUnavailable, "google_drive_api_not_enabled")
	})
}

func TestGoogleDriveBrowseItemsStopAtTheLimit(t *testing.T) {
	files := make([]googleDriveFile, googleDriveMaxBrowserFiles+5)
	for i := range files {
		files[i] = googleDriveFile{ID: fmt.Sprint(i), Name: "Brief", MimeType: driveDocMIME}
	}
	require.Len(t, googleDriveBrowseItems(files, googleDriveChildrenQuery{}), googleDriveMaxBrowserFiles)
}

func TestListGoogleDrives(t *testing.T) {
	call := func(drive googleDriveHTTP) (string, error) {
		api := &pipesAPI{accounts: &stubPipesAccounts{}, driveHTTP: drive}
		value, _, err := api.listGoogleDrives(driveRequest(http.MethodGet, "/", ""), driveTestActor)
		if err != nil {
			return "", err
		}
		return encodeDriveResponse(t, value), nil
	}
	const myDrive = `{"id":"root","name":"My Drive","kind":"my_drive"}`

	t.Run("reads every page", func(t *testing.T) {
		got, err := call(driveHTTPFunc(func(req *http.Request) (int, string) {
			if req.URL.Query().Get("pageToken") == "" {
				return http.StatusOK, `{"nextPageToken":"two","drives":[{"id":"d1","name":"Marketing"},{"id":"d0","name":" "}]}`
			}
			require.Equal(t, "two", req.URL.Query().Get("pageToken"))
			return http.StatusOK, `{"drives":[{"id":"d2","name":"Legal"}]}`
		}))
		require.NoError(t, err)
		require.JSONEq(t, `{"drives":[`+myDrive+`,{"id":"d1","name":"Marketing","kind":"shared_drive"},{"id":"d2","name":"Legal","kind":"shared_drive"}]}`, got)
	})
	t.Run("a narrow scope still lists My Drive", func(t *testing.T) {
		got, err := call(&stubDriveHTTP{status: http.StatusForbidden, body: `{"error":{"errors":[{"reason":"insufficientPermissions"}]}}`})
		require.NoError(t, err)
		require.JSONEq(t, `{"drives":[`+myDrive+`]}`, got)
	})
	t.Run("Drive fails", func(t *testing.T) {
		_, err := call(&stubDriveHTTP{status: http.StatusInternalServerError})
		requirePipesFailure(t, err, http.StatusServiceUnavailable, "google_drive_api_error")
	})
	t.Run("unreadable answer", func(t *testing.T) {
		_, err := call(&stubDriveHTTP{body: `nope`})
		requirePipesFailure(t, err, http.StatusServiceUnavailable, "google_drive_api_error")
	})
	t.Run("needs reauthorization", func(t *testing.T) {
		reason := workos.DataIntegrationAccessTokenResponseErrorNeedsReauthorization
		inactive := false
		api := &pipesAPI{accounts: &stubPipesAccounts{accessToken: &workos.DataIntegrationAccessTokenResponse{Active: &inactive, Error: &reason}}}
		_, _, err := api.listGoogleDrives(driveRequest(http.MethodGet, "/", ""), driveTestActor)
		requirePipesFailure(t, err, http.StatusUnauthorized, "pipes_needs_reauthorization")
	})
}

func TestAddGoogleDriveFolderMetadata(t *testing.T) {
	newFolders := func() []googleDriveFolderRecord {
		return []googleDriveFolderRecord{{FolderID: "root"}, {FolderID: "folder"}, {FolderID: "doc"}, {FolderID: "gone"}}
	}
	t.Run("uses what Drive says", func(t *testing.T) {
		api := &pipesAPI{driveHTTP: driveHTTPFunc(func(req *http.Request) (int, string) {
			id := req.URL.Path[strings.LastIndex(req.URL.Path, "/")+1:]
			require.NotEqual(t, "root", id)
			mime := map[string]string{"folder": googleDriveFolderMIME, "doc": driveDocMIME}[id]
			if mime == "" {
				return http.StatusNotFound, `{}`
			}
			return http.StatusOK, fmt.Sprintf(`{"id":%q,"name":"x","mimeType":%q}`, id, mime)
		})}
		folders := newFolders()
		api.addGoogleDriveFolderMetadata(context.Background(), "tok", folders)
		require.Equal(t, googleDriveFolderMIME, *folders[0].MimeType)
		require.True(t, folders[0].IsFolder)
		require.Equal(t, googleDriveFolderMIME, *folders[1].MimeType)
		require.True(t, folders[1].IsFolder)
		require.Equal(t, driveDocMIME, *folders[2].MimeType)
		require.False(t, folders[2].IsFolder)
		require.Nil(t, folders[3].MimeType)
		require.True(t, folders[3].IsFolder)
	})
	t.Run("makes no calls without a token", func(t *testing.T) {
		api := &pipesAPI{driveHTTP: driveHTTPFunc(func(*http.Request) (int, string) {
			t.Error("unexpected Drive call")
			return http.StatusOK, `{}`
		})}
		folders := newFolders()
		api.addGoogleDriveFolderMetadata(context.Background(), "", folders)
		require.NotNil(t, folders[0].MimeType)
		require.Nil(t, folders[1].MimeType)
		require.True(t, folders[1].IsFolder)
	})
	t.Run("bounds concurrency", func(t *testing.T) {
		var running, peak atomic.Int64
		api := &pipesAPI{driveHTTP: driveHTTPFunc(func(*http.Request) (int, string) {
			current := running.Add(1)
			defer running.Add(-1)
			for seen := peak.Load(); current > seen && !peak.CompareAndSwap(seen, current); seen = peak.Load() {
			}
			time.Sleep(2 * time.Millisecond)
			return http.StatusNotFound, `{}`
		})}
		folders := make([]googleDriveFolderRecord, 40)
		for i := range folders {
			folders[i].FolderID = fmt.Sprint(i)
		}
		api.addGoogleDriveFolderMetadata(context.Background(), "tok", folders)
		require.LessOrEqual(t, peak.Load(), int64(googleDriveMetadataConcurrency))
	})
}

func TestAddGoogleDriveFolderFailures(t *testing.T) {
	call := func(drive googleDriveHTTP, accounts *stubPipesAccounts, body string) error {
		api := &pipesAPI{accounts: accounts, driveHTTP: drive}
		_, _, err := api.addGoogleDriveFolder(driveRequest(http.MethodPost, "/", body), driveTestActor)
		return err
	}
	for label, body := range map[string]string{
		"no folder id":           `{"name":"A","pathLabel":"A"}`,
		"blank folder id":        `{"folderId":"  "}`,
		"long name":              fmt.Sprintf(`{"folderId":"f","name":%q}`, strings.Repeat("a", googleDriveMaxFolderNameLength+1)),
		"long path":              fmt.Sprintf(`{"folderId":"f","pathLabel":%q}`, strings.Repeat("a", googleDriveMaxPathLabelLength+1)),
		"folder id not a string": `{"folderId":1}`,
	} {
		t.Run(label, func(t *testing.T) {
			accounts := &stubPipesAccounts{}
			err := call(nil, accounts, body)
			var failure *pipesError
			require.ErrorAs(t, err, &failure)
			require.Equal(t, http.StatusBadRequest, failure.status)
			require.Empty(t, accounts.tokenParams)
		})
	}
	const body = `{"folderId":"f","name":"A","pathLabel":"My Drive/A"}`
	t.Run("not connected", func(t *testing.T) {
		err := call(nil, &stubPipesAccounts{accessTokenErr: &workos.APIError{StatusCode: http.StatusNotFound}}, body)
		requirePipesFailure(t, err, http.StatusNotFound, "pipes_not_connected")
	})
	t.Run("missing in Drive", func(t *testing.T) {
		err := call(&stubDriveHTTP{status: http.StatusNotFound, body: `{}`}, &stubPipesAccounts{}, body)
		requirePipesFailure(t, err, http.StatusNotFound, "google_drive_folder_not_found")
	})
	for label, file := range map[string]string{
		"a file that can't be translated": `{"id":"f","name":"photos.zip","mimeType":"application/zip"}`,
		"a file that is too large":        `{"id":"f","name":"notes.txt","mimeType":"text/plain","size":"104857601"}`,
	} {
		t.Run(label, func(t *testing.T) {
			err := call(&stubDriveHTTP{body: file}, &stubPipesAccounts{}, body)
			requirePipesFailure(t, err, http.StatusBadRequest, "invalid_payload")
		})
	}
	t.Run("incomplete metadata", func(t *testing.T) {
		err := call(&stubDriveHTTP{body: `{"id":"f"}`}, &stubPipesAccounts{}, body)
		requirePipesFailure(t, err, http.StatusServiceUnavailable, "google_drive_api_error")
	})
	t.Run("Drive unreachable", func(t *testing.T) {
		err := call(&stubDriveHTTP{err: errors.New("dial")}, &stubPipesAccounts{}, body)
		requirePipesFailure(t, err, http.StatusServiceUnavailable, "google_drive_api_error")
	})
}

func TestDeleteGoogleDriveFolderRejectsBadID(t *testing.T) {
	req := driveRequest(http.MethodDelete, "/", "")
	req.SetPathValue("folderRecordId", "not-a-uuid")
	_, _, err := (&pipesAPI{}).deleteGoogleDriveFolder(req, driveTestActor)
	requirePipesFailure(t, err, http.StatusBadRequest, "invalid_folder_id")
}

func TestPipesGoogleDriveFolderListOrderAndDetails(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	insert := func(folderID, pathLabel string, age time.Duration) string {
		var id string
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `insert into google_drive_folders
			(organization_id, connected_by_workos_user_id, folder_id, name, path_label, created_at)
			values ($1, $2, $3, $3, $4, $5) returning id::text`,
			scope.OrganizationID, scope.WorkOSUserID, folderID, pathLabel, time.Now().Add(-age)).Scan(&id))
		return id
	}
	insert("newer", "A", time.Minute)
	olderID := insert("older", "Z", time.Hour)
	path := scope.OrgPath("/pipes/google-drive/folders")
	list := func(h *handler) []googleDriveFolderRecord {
		rec := pipesRequest(t, h, scope, http.MethodGet, path, "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			Folders []googleDriveFolderRecord `json:"folders"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		return body.Folders
	}

	drive := &stubDriveHTTP{body: fmt.Sprintf(`{"id":"x","name":"x","mimeType":%q}`, driveDocMIME)}
	h := pipesHandlerWithDrive(scope, "admin", &stubPipesAccounts{}, drive)
	folders := list(h)
	require.Len(t, folders, 2)
	require.Equal(t, "older", folders[0].FolderID, "the first connected comes first")
	require.Equal(t, driveDocMIME, *folders[0].MimeType)
	require.False(t, folders[0].IsFolder)

	disconnected := pipesHandlerWithDrive(scope, "admin", &stubPipesAccounts{
		accessTokenErr: &workos.APIError{StatusCode: http.StatusNotFound},
	}, drive)
	folders = list(disconnected)
	require.Len(t, folders, 2, "saved folders still list when Drive is disconnected")
	require.Nil(t, folders[0].MimeType)
	require.True(t, folders[0].IsFolder)

	rec := pipesRequest(t, h, scope, http.MethodDelete, path+"/"+olderID, "")
	require.Equal(t, http.StatusNoContent, rec.Code, rec.Body.String())
	require.Len(t, list(h), 1)
	rec = pipesRequest(t, h, scope, http.MethodDelete, path+"/"+uuid.NewString(), "")
	require.Equal(t, http.StatusNoContent, rec.Code, "deleting a folder that is gone is not an error")
}

func TestPipesGoogleDriveReadRequiresCapability(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "translator"})
	h := pipesHandler(scope, "translator", &stubPipesAccounts{})
	for _, path := range []string{"drives", "children?folderId=root", "folders"} {
		rec := pipesRequest(t, h, scope, http.MethodGet, scope.OrgPath("/pipes/google-drive/"+path), "")
		requirePipesError(t, rec, http.StatusForbidden, "forbidden")
	}
}
